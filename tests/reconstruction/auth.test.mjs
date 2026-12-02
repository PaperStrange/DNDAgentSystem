import test from 'node:test';
import assert from 'node:assert/strict';
import { createAccountService } from '../../server/account-service.mjs';
import { AuthLimiter } from '../../server/auth-limiter.mjs';

function memoryStore() {
  let data = {};
  return {
    failWrites: false,
    readJson: (key, fallback) => structuredClone(data[key] ?? fallback),
    writeJson(key, value) {
      if (this.failWrites) throw new Error('Disk full');
      data[key] = structuredClone(value);
    },
    transaction(fn) {
      const before = structuredClone(data);
      try { return fn(); } catch (error) { data = before; throw error; }
    },
  };
}

test('password hashing yields to gameplay timers and remains compatible with login', async () => {
  const store = memoryStore();
  const service = createAccountService(store);
  let completed = false;
  const registration = service.registerAccount('player1', 'password1').then(result => { completed = true; return result; });
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(completed, false, 'scrypt must not finish synchronously on the event loop');
  assert.deepEqual(await registration, { ok: true });
  assert.deepEqual(await service.verifyAccount('player1', 'password1'), { ok: true });
  assert.match((await service.verifyAccount('player1', 'bad-password')).err, /密码不正确/);
  const rec = store.readJson('accounts', {}).player1;
  assert.match(rec.hash, /^[0-9a-f]{64}$/);
  assert.notEqual(rec.hash, 'password1');
});

test('concurrent registration preserves both distinct accounts and refuses a duplicate', async () => {
  const store = memoryStore();
  const service = createAccountService(store);
  const results = await Promise.all([
    service.registerAccount('player1', 'first-password'),
    service.registerAccount('player2', 'second-password'),
    service.registerAccount('player1', 'different-password'),
  ]);
  assert.equal(results.filter(result => result.ok).length, 2);
  assert.equal(results.filter(result => /已被注册/.test(result.err)).length, 1);
  assert.deepEqual(Object.keys(store.readJson('accounts', {})).sort(), ['player1', 'player2']);
});

test('failed storage commit cannot report successful registration', async () => {
  const store = memoryStore();
  store.failWrites = true;
  const service = createAccountService(store);
  assert.equal((await service.registerAccount('player1', 'password1')).code, 'STORAGE_ERROR');
  assert.deepEqual(store.readJson('accounts', {}), {});
});

test('corrupt account records fail closed and prototype names are ordinary account keys', async () => {
  const store = memoryStore();
  const service = createAccountService(store);
  store.writeJson('accounts', { broken: { salt: 'bad', hash: 'bad' } });
  assert.equal((await service.verifyAccount('broken', 'password')).code, 'STORAGE_ERROR');
  assert.deepEqual(await service.registerAccount('__proto__', 'password'), { ok: true });
  assert.deepEqual(await service.verifyAccount('__proto__', 'password'), { ok: true });
  assert.equal((await service.registerAccount('player1', 'x'.repeat(65))).ok, undefined);
});

test('authentication limits survive socket changes and expire after the window', () => {
  let now = 0;
  const limiter = new AuthLimiter({ now: () => now, windowMs: 100, ipLimit: 2, accountLimit: 2 });
  limiter.begin({ ip: 'first', account: 'player1' }).release();
  limiter.begin({ ip: 'first', account: 'player2' }).release();
  assert.equal(limiter.begin({ ip: 'first', account: 'player3' }).code, 'AUTH_RATE_LIMIT');
  limiter.begin({ ip: 'second', account: 'player1' }).release();
  assert.equal(limiter.begin({ ip: 'third', account: 'player1' }).code, 'AUTH_RATE_LIMIT');
  now = 100;
  limiter.begin({ ip: 'first', account: 'player1' }).release();
  assert.equal(limiter.active, 0);
});

test('password work and rate-limit bookkeeping are bounded without a pending queue', () => {
  let now = 0;
  const limiter = new AuthLimiter({ now: () => now, windowMs: 100, maxConcurrent: 1, maxBuckets: 2 });
  const active = limiter.begin({ ip: 'first', account: 'player1' });
  assert.equal(limiter.begin({ ip: 'second', account: 'player2' }).code, 'AUTH_BUSY');
  assert.equal(limiter.active, 1);
  active.release();
  active.release();
  assert.equal(limiter.active, 0);
  limiter.begin({ ip: 'second', account: 'player2' }).release();
  assert.equal(limiter.begin({ ip: 'third', account: 'player3' }).code, 'AUTH_BUSY');
  assert.equal(limiter.ips.size, 2);
  now = 100;
  limiter.begin({ ip: 'third', account: 'player3' }).release();
  assert.equal(limiter.ips.size, 1);
});
