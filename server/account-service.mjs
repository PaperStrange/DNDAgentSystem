import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const deriveKey = promisify(scrypt);
export const USERNAME_RULE = '用户名需2~20位，可用字母/数字/中文/下划线/连字符';
export const PASSWORD_RULE = '密码长度需4~64位';
const validName = (name) => /^[\w\u4e00-\u9fa5-]{2,20}$/.test(name);
const storageError = () => ({ err: '账户存储暂时不可用，请稍后重试；更改未保存', code: 'STORAGE_ERROR' });

export function createAccountService(store) {
  function load() {
    const db = store.readJson('accounts', {});
    if (!db || typeof db !== 'object' || Array.isArray(db)) throw new Error('Invalid account store');
    return db;
  }

  async function registerAccount(username, password) {
    const name = typeof username === 'string' ? username.trim() : '';
    if (!validName(name)) return { err: USERNAME_RULE };
    if (typeof password !== 'string' || password.length < 4 || password.length > 64) return { err: PASSWORD_RULE };
    try {
      if (Object.hasOwn(load(), name)) return { err: '该用户名已被注册，请直接登录或换一个名字' };
      const salt = randomBytes(16).toString('hex');
      const hash = (await deriveKey(password, salt, 32)).toString('hex');
      // Re-read after the asynchronous hash. Concurrent registrations may have
      // committed in the meantime; never overwrite them or lose their accounts.
      return store.transaction(() => {
        const db = load();
        if (Object.hasOwn(db, name)) return { err: '该用户名已被注册，请直接登录或换一个名字' };
        Object.defineProperty(db, name, { value: { salt, hash, createdAt: Date.now() }, enumerable: true, writable: true, configurable: true });
        store.writeJson('accounts', db);
        return { ok: true };
      });
    } catch {
      return storageError();
    }
  }

  async function verifyAccount(username, password) {
    const name = typeof username === 'string' ? username.trim() : '';
    if (!validName(name)) return { err: USERNAME_RULE };
    if (typeof password !== 'string' || password.length < 4 || password.length > 64) return { err: PASSWORD_RULE };
    try {
      const db = load();
      if (!Object.hasOwn(db, name)) return { err: '账号不存在，请先注册' };
      const rec = db[name];
      if (!rec || !/^[a-f0-9]{32}$/.test(rec.salt) || !/^[a-f0-9]{64}$/.test(rec.hash)) throw new Error('Invalid account record');
      const hash = await deriveKey(password, rec.salt, 32);
      if (!timingSafeEqual(hash, Buffer.from(rec.hash, 'hex'))) return { err: '密码不正确，请重试' };
      return { ok: true };
    } catch {
      return storageError();
    }
  }

  return { registerAccount, verifyAccount };
}
