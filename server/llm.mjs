// Bounded OpenAI-compatible narration client. Every failure returns null so the
// caller can use its deterministic fallback. Prompts and credentials are never logged.
import { config, llmEnabled } from './config.mjs';

export const LLM_DEFAULT_LIMITS = Object.freeze({
  maxConcurrent: 2, maxQueued: 16, maxInputTokens: 16384, maxOutputTokens: 2048,
  maxResponseBytes: 128 * 1024, maxTimeoutMs: 60000,
});
const counters = {
  requested: 0, started: 0, succeeded: 0, failed: 0, disabled: 0,
  rejectedInput: 0, overloaded: 0, cancelled: 0, timedOut: 0,
  estimatedInputTokens: 0, outputBytes: 0, usageReports: 0,
  providerInputTokens: 0, providerOutputTokens: 0, providerTotalTokens: 0,
};
let active = 0;
const queue = [];
const increment = (key, amount = 1) => {
  if (Number.isSafeInteger(amount) && amount >= 0) {
    counters[key] = Math.min(Number.MAX_SAFE_INTEGER, counters[key] + amount);
  }
};
const bounded = (value, fallback, min, max) => Number.isSafeInteger(value) && value >= min
  ? Math.min(value, max) : Math.min(fallback, max);

// Optional config.llm limits have hard ceilings, including when a config file is
// accidentally set to Infinity or an unexpectedly large value.
function limits() {
  const c = config.llm || {};
  return {
    maxConcurrent: bounded(c.maxConcurrent, LLM_DEFAULT_LIMITS.maxConcurrent, 1, 8),
    maxQueued: bounded(c.maxQueued, LLM_DEFAULT_LIMITS.maxQueued, 0, 64),
    maxInputTokens: bounded(c.maxInputTokens, LLM_DEFAULT_LIMITS.maxInputTokens, 1, 65536),
    maxOutputTokens: bounded(c.maxOutputTokens, LLM_DEFAULT_LIMITS.maxOutputTokens, 1, 8192),
    maxResponseBytes: bounded(c.maxResponseBytes, LLM_DEFAULT_LIMITS.maxResponseBytes, 128, 1024 * 1024),
    maxTimeoutMs: bounded(c.maxTimeoutMs, LLM_DEFAULT_LIMITS.maxTimeoutMs, 1, 120000),
  };
}

export function llmAvailable() { return llmEnabled(); }

// Aggregate process-local counters only. These are operational measurements, not
// a billing ledger: provider token counts are recorded only when supplied.
export function getLlmUsage() { return { ...counters, active, queued: queue.length }; }

function prepareMessages(messages, budget) {
  if (!Array.isArray(messages) || !messages.length || messages.length > 64) return null;
  let estimate = 8;
  const safe = [];
  for (const message of messages) {
    if (!message || !['system', 'user', 'assistant'].includes(message.role) || typeof message.content !== 'string') return null;
    // No provider-specific tokenizer is installed. UTF-8 bytes plus framing are
    // a deliberately conservative token budget, not a measured token count.
    estimate += Buffer.byteLength(message.content, 'utf8') + Buffer.byteLength(message.role, 'utf8') + 16;
    if (estimate > budget) return null;
    safe.push({ role: message.role, content: message.content });
  }
  return { messages: safe, estimate };
}

function cancelBody(response) {
  try { Promise.resolve(response.body?.cancel()).catch(() => {}); } catch { /* already locked/closed */ }
}

async function readJsonBounded(response, byteLimit, signal) {
  const declared = Number(response.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > byteLimit) {
    cancelBody(response);
    throw new Error('response-too-large');
  }
  const reader = response.body?.getReader();
  if (!reader) throw new Error('empty-response');
  const cancel = () => { Promise.resolve(reader.cancel()).catch(() => {}); };
  signal.addEventListener('abort', cancel, { once: true });
  const chunks = [];
  let size = 0;
  try {
    while (true) {
      if (signal.aborted) throw new Error('cancelled');
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > byteLimit) { cancel(); throw new Error('response-too-large'); }
      chunks.push(Buffer.from(value));
    }
    if (signal.aborted) throw new Error('cancelled');
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks, size)));
  } finally {
    signal.removeEventListener('abort', cancel);
    reader.releaseLock();
  }
}

function recordUsage(usage) {
  if (!usage || typeof usage !== 'object') return;
  const valid = n => Number.isSafeInteger(n) && n >= 0;
  if (![usage.prompt_tokens, usage.completion_tokens, usage.total_tokens].some(valid)) return;
  increment('usageReports');
  if (valid(usage.prompt_tokens)) increment('providerInputTokens', usage.prompt_tokens);
  if (valid(usage.completion_tokens)) increment('providerOutputTokens', usage.completion_tokens);
  if (valid(usage.total_tokens)) increment('providerTotalTokens', usage.total_tokens);
}

async function execute(job) {
  const { settings, body, controller, maxResponseBytes, maxTokens } = job;
  const response = await fetch(settings.baseURL.replace(/\/$/, '') + '/chat/completions', {
    method: 'POST', redirect: 'error',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + settings.apiKey },
    body: JSON.stringify(body), signal: controller.signal,
  });
  if (controller.signal.aborted || !response.ok) { cancelBody(response); return null; }
  const data = await readJsonBounded(response, maxResponseBytes, controller.signal);
  recordUsage(data?.usage);
  const content = data?.choices?.[0]?.message?.content;
  if (typeof content !== 'string' || !content.trim()) return null;
  const text = content.trim();
  const outputBytes = Buffer.byteLength(text, 'utf8');
  // max_tokens is the provider token limit. Independently cap local text bytes,
  // and reject reported token overages even if a provider ignores that limit.
  if (outputBytes > maxTokens * 4 || data?.usage?.completion_tokens > maxTokens) return null;
  increment('outputBytes', outputBytes);
  const validUsage = Number.isSafeInteger(data?.usage?.prompt_tokens) && data.usage.prompt_tokens >= 0 &&
    Number.isSafeInteger(data?.usage?.completion_tokens) && data.usage.completion_tokens >= 0;
  return { text, ...(job.includeUsage ? { usage: validUsage ? { inputTokens: data.usage.prompt_tokens, outputTokens: data.usage.completion_tokens } : null } : {}) };
}

function pump() {
  while (active < limits().maxConcurrent && queue.length) {
    const job = queue.shift();
    if (job.settled) continue;
    active++;
    increment('started');
    increment('estimatedInputTokens', job.estimate);
    // Keep the permit until the underlying operation actually settles, even if
    // a broken transport ignores AbortSignal. Callers still receive null at their
    // deadline; cancellation cannot create unbounded background fetches.
    Promise.resolve().then(() => job.settled || job.controller.signal.aborted ? null : execute(job)).then(
      result => job.finish(result, result ? 'succeeded' : 'failed'),
      () => job.finish(null, 'failed'),
    ).finally(() => { active--; pump(); });
  }
}

export function chat(messages, { temperature, timeoutMs, json = false, signal, maxTokens, includeUsage = false } = {}) {
  increment('requested');
  if (!llmAvailable()) { increment('disabled'); return Promise.resolve(null); }
  const cap = limits();
  const prepared = prepareMessages(messages, cap.maxInputTokens);
  if (!prepared || (signal && (typeof signal.addEventListener !== 'function' || typeof signal.removeEventListener !== 'function' || typeof signal.aborted !== 'boolean'))) {
    increment('rejectedInput'); return Promise.resolve(null);
  }
  if (signal?.aborted) { increment('cancelled'); return Promise.resolve(null); }
  if (active >= cap.maxConcurrent && queue.length >= cap.maxQueued) {
    increment('overloaded'); return Promise.resolve(null);
  }
  const outputLimit = bounded(maxTokens, cap.maxOutputTokens, 1, cap.maxOutputTokens);
  const timeout = bounded(timeoutMs, bounded(config.llm.timeoutMs, 45000, 1, cap.maxTimeoutMs), 1, cap.maxTimeoutMs);
  const chosenTemperature = temperature ?? config.llm.temperature;
  return new Promise(resolve => {
    const controller = new AbortController();
    const job = {
      settings: { baseURL: String(config.llm.baseURL), apiKey: String(config.llm.apiKey) },
      body: { model: config.llm.model, messages: prepared.messages, max_tokens: outputLimit,
        temperature: Number.isFinite(chosenTemperature) ? Math.max(0, Math.min(2, chosenTemperature)) : 0.8,
        ...(json ? { response_format: { type: 'json_object' } } : {}) },
      estimate: prepared.estimate, controller, maxResponseBytes: cap.maxResponseBytes,
      maxTokens: outputLimit, includeUsage: includeUsage === true, settled: false,
      finish(result, outcome) {
        if (job.settled) return;
        job.settled = true;
        clearTimeout(timer);
        signal?.removeEventListener('abort', onAbort);
        const queuedIndex = queue.indexOf(job);
        if (queuedIndex !== -1) queue.splice(queuedIndex, 1);
        increment(outcome);
        resolve(result);
      },
    };
    const abort = outcome => { controller.abort(); job.finish(null, outcome); };
    const onAbort = () => abort('cancelled');
    const timer = setTimeout(() => abort('timedOut'), timeout);
    signal?.addEventListener('abort', onAbort, { once: true });
    queue.push(job);
    pump();
  });
}

export function extractJson(text) {
  if (typeof text !== 'string' || !text) return null;
  let s = text.trim();
  const fence = s.match(/\`\`\`(?:json)?\s*([\s\S]*?)\`\`\`/);
  if (fence) s = fence[1].trim();
  const start = s.indexOf('{'), end = s.lastIndexOf('}');
  if (start >= 0 && end > start) s = s.slice(start, end + 1);
  try { return JSON.parse(s); } catch { return null; }
}
