import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { once } from 'node:events';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fixture } from './_fixture.mjs';

const execute = promisify(execFile);
test('operator CLI submits real HTTP evidence idempotently and reads persisted reports without exposing its admin secret', async t => {
  const token = 'test-operator-secret';
  const f = fixture(t, { isAdmin: req => req.headers.authorization === 'Bearer ' + token });
  const server = createServer((req, res) => f.service.handleHttp(req, res));
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const directory = await mkdtemp(join(tmpdir(), 'pilot-operator-http-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  const file = join(directory, 'evidence.json');
  await writeFile(file, JSON.stringify({ id: 'real-http-invoice', kind: 'cost', category: 'hosting', amountCents: 120, evidenceRef: 'invoice-accepted' }));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const run = (...args) => execute(process.execPath, ['tools/pilot-operations.mjs', origin, ...args], { env: { ...process.env, DND_PILOT_ADMIN_TOKEN: token } });
  const first = await run('apply', file);
  assert.equal(JSON.parse(first.stdout).recorded, true);
  assert.ok(!first.stdout.includes(token) && !first.stderr.includes(token));
  assert.equal(JSON.parse((await run('apply', file)).stdout).duplicate, true);
  assert.equal(JSON.parse((await run('metrics')).stdout).costsCents.hosting, 120);
  await assert.rejects(execute(process.execPath, ['tools/pilot-operations.mjs', origin, 'metrics'], {
    env: { ...process.env, DND_PILOT_ADMIN_TOKEN: 'invalid' },
  }), error => error.code === 1 && JSON.parse(error.stdout).code === 'FORBIDDEN');
});
