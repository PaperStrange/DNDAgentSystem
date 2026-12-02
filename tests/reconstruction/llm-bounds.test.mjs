import test from 'node:test';
import assert from 'node:assert/strict';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { config } from '../../server/config.mjs';
import { chat, getLlmUsage, extractJson } from '../../server/llm.mjs';

const input = [{ role: 'user', content: 'Describe a warm campfire.' }];
const response = (text = 'The embers glow.', usage) => new Response(JSON.stringify({
  choices: [{ message: { content: text } }], ...(usage ? { usage } : {}),
}), { status: 200 });
const deferred = () => {
  let resolve;
  const promise = new Promise(r => { resolve = r; });
  return { promise, resolve };
};

function setup(t, overrides = {}) {
  const original = config.llm;
  config.llm = { baseURL: 'https://provider.invalid/v1', apiKey: 'test-secret-must-not-appear', model: 'test',
    timeoutMs: 1000, maxConcurrent: 1, maxQueued: 1, maxInputTokens: 1024,
    maxOutputTokens: 64, maxResponseBytes: 1024, maxTimeoutMs: 2000, ...overrides };
  t.after(async () => {
    for (let i = 0; i < 10 && (getLlmUsage().active || getLlmUsage().queued); i++) await nextTurn();
    assert.equal(getLlmUsage().active, 0, 'all underlying operations must finish');
    assert.equal(getLlmUsage().queued, 0, 'all queue entries must be removed');
    config.llm = original;
  });
  return getLlmUsage();
}

test('successful requests send bounded output tokens and record only aggregate usage', async t => {
  const before = setup(t);
  let request;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    request = { url, ...options, body: JSON.parse(options.body) };
    return response(' A quiet fire. ', { prompt_tokens: 12, completion_tokens: 4, total_tokens: 16 });
  });
  assert.deepEqual(await chat(input, { maxTokens: 999999, json: true }), { text: 'A quiet fire.' });
  assert.equal(request.body.max_tokens, 64);
  assert.equal(request.body.response_format.type, 'json_object');
  assert.equal(request.redirect, 'error');
  const usage = getLlmUsage();
  assert.equal(usage.succeeded - before.succeeded, 1);
  assert.equal(usage.providerInputTokens - before.providerInputTokens, 12);
  assert.equal(usage.providerOutputTokens - before.providerOutputTokens, 4);
  assert.equal(usage.providerTotalTokens - before.providerTotalTokens, 16);
  assert.equal(JSON.stringify(usage).includes('test-secret'), false);
  usage.succeeded = -1;
  assert.notEqual(getLlmUsage().succeeded, -1);
});

test('concurrent requests are bounded, queued FIFO, and overload immediately falls back', async t => {
  const before = setup(t);
  const first = deferred();
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (_url, options) => {
    calls.push(JSON.parse(options.body).messages[0].content);
    return calls.length === 1 ? first.promise : response();
  });
  const a = chat([{ role: 'user', content: 'first' }]);
  const b = chat([{ role: 'user', content: 'second' }]);
  assert.equal(await chat([{ role: 'user', content: 'overflow' }]), null);
  assert.equal(getLlmUsage().active, 1);
  assert.equal(getLlmUsage().queued, 1);
  assert.deepEqual(calls, ['first']);
  first.resolve(response());
  assert.ok(await a);
  assert.ok(await b);
  assert.deepEqual(calls, ['first', 'second']);
  assert.equal(getLlmUsage().overloaded - before.overloaded, 1);
});

test('queue waiting consumes the request timeout and expires without starting a fetch', async t => {
  const before = setup(t);
  const first = deferred();
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => { calls++; return first.promise; });
  const a = chat(input);
  const b = chat(input, { timeoutMs: 15 });
  assert.equal(await b, null);
  assert.equal(calls, 1);
  assert.equal(getLlmUsage().queued, 0);
  assert.equal(getLlmUsage().timedOut - before.timedOut, 1);
  first.resolve(response());
  await a;
});

test('caller cancellation removes a queued job before transport starts', async t => {
  const before = setup(t);
  const first = deferred();
  let calls = 0;
  t.mock.method(globalThis, 'fetch', async () => { calls++; return first.promise; });
  const a = chat(input);
  const controller = new AbortController();
  const b = chat(input, { signal: controller.signal });
  controller.abort();
  assert.equal(await b, null);
  assert.equal(getLlmUsage().queued, 0);
  first.resolve(response());
  await a;
  assert.equal(calls, 1);
  assert.equal(getLlmUsage().cancelled - before.cancelled, 1);
});

test('cancellation before an allocated job starts does not invoke transport', async t => {
  setup(t);
  const fetch = t.mock.method(globalThis, 'fetch', async () => response());
  const controller = new AbortController();
  const pending = chat(input, { signal: controller.signal });
  controller.abort();
  assert.equal(await pending, null);
  await nextTurn();
  assert.equal(fetch.mock.callCount(), 0);
});

test('active cancellation returns promptly while retaining its concurrency permit until transport settles', async t => {
  setup(t, { maxQueued: 0 });
  const transport = deferred();
  let fetchSignal;
  t.mock.method(globalThis, 'fetch', async (_url, options) => { fetchSignal = options.signal; return transport.promise; });
  const controller = new AbortController();
  const a = chat(input, { signal: controller.signal });
  await nextTurn();
  controller.abort();
  assert.equal(await a, null);
  assert.equal(fetchSignal.aborted, true);
  assert.equal(getLlmUsage().active, 1);
  assert.equal(await chat(input), null);
  transport.resolve(response());
  await nextTurn();
  assert.equal(getLlmUsage().active, 0);
});

test('deadline is capped by configuration even when callers request a longer timeout', async t => {
  const before = setup(t, { maxTimeoutMs: 15 });
  let aborted = false;
  t.mock.method(globalThis, 'fetch', async (_url, options) => new Promise((_resolve, reject) => {
    options.signal.addEventListener('abort', () => { aborted = true; reject(new Error('aborted')); });
  }));
  assert.equal(await chat(input, { timeoutMs: 999999 }), null);
  assert.equal(aborted, true);
  assert.equal(getLlmUsage().timedOut - before.timedOut, 1);
});

test('oversized, malformed, pre-aborted and offline calls never reach the provider', async t => {
  const before = setup(t, { maxInputTokens: 64 });
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('must not be called'); });
  assert.equal(await chat([{ role: 'user', content: '界'.repeat(100) }]), null);
  assert.equal(await chat([{ role: 'tool', content: 'unsupported' }]), null);
  assert.equal(await chat([{ role: 'user', content: { text: 'invalid' } }]), null);
  assert.equal(await chat(null), null);
  const controller = new AbortController();
  controller.abort();
  assert.equal(await chat(input, { signal: controller.signal }), null);
  config.llm.apiKey = '';
  assert.equal(await chat(input), null);
  assert.equal(fetch.mock.callCount(), 0);
  const after = getLlmUsage();
  assert.equal(after.rejectedInput - before.rejectedInput, 4);
  assert.equal(after.cancelled - before.cancelled, 1);
  assert.equal(after.disabled - before.disabled, 1);
});

test('chunked responses are capped during streaming and their reader is cancelled', async t => {
  setup(t, { maxResponseBytes: 128 });
  let cancelled = false;
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    pull(controller) { controller.enqueue(new Uint8Array(100)); },
    cancel() { cancelled = true; },
  })));
  assert.equal(await chat(input), null);
  assert.equal(cancelled, true);
});

test('oversized declared responses are rejected without reading the body', async t => {
  setup(t, { maxResponseBytes: 128 });
  let cancelled = false;
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    cancel() { cancelled = true; },
  }), { headers: { 'content-length': '99999' } }));
  assert.equal(await chat(input), null);
  assert.equal(cancelled, true);
});

test('cancellation during body streaming unblocks the response reader', async t => {
  setup(t);
  let cancelled = false;
  t.mock.method(globalThis, 'fetch', async () => new Response(new ReadableStream({
    cancel() { cancelled = true; },
  })));
  const controller = new AbortController();
  const result = chat(input, { signal: controller.signal });
  await nextTurn();
  controller.abort();
  assert.equal(await result, null);
  await nextTurn();
  assert.equal(cancelled, true);
});

test('provider errors, malformed output, token overages and network errors use fallback without logging bodies', async t => {
  setup(t);
  const failures = [
    () => new Response('SECRET_PROVIDER_ERROR', { status: 429 }),
    () => new Response('{ invalid JSON'),
    () => new Response(JSON.stringify({ choices: [] })),
    () => response(''),
    () => response('x'.repeat(257)),
    () => response('brief', { completion_tokens: 65 }),
    () => { throw new Error('SECRET_NETWORK_DETAILS'); },
  ];
  const log = t.mock.method(console, 'warn', () => {});
  t.mock.method(globalThis, 'fetch', async () => failures.shift()());
  for (let i = 0; i < 7; i++) {
    assert.equal(await chat(input), null);
    await nextTurn();
  }
  assert.equal(log.mock.callCount(), 0);
});

test('usage counters reject malformed counts and saturate without precision loss', async t => {
  const before = setup(t);
  t.mock.method(globalThis, 'fetch', async () => response('ok', {
    prompt_tokens: Number.MAX_SAFE_INTEGER, completion_tokens: -1, total_tokens: '100',
  }));
  assert.ok(await chat(input));
  await nextTurn();
  assert.ok(await chat(input));
  const after = getLlmUsage();
  assert.equal(after.providerInputTokens, Number.MAX_SAFE_INTEGER);
  assert.equal(after.providerOutputTokens, before.providerOutputTokens);
  assert.equal(after.providerTotalTokens, before.providerTotalTokens);
});

test('JSON extraction tolerates fenced responses and rejects non-text payloads', () => {
  assert.deepEqual(extractJson('```json\n{"ok":true}\n```'), { ok: true });
  assert.equal(extractJson({ text: '{}' }), null);
  assert.equal(extractJson('not json'), null);
});
