// Browser storage belongs to a confirmed server/account pair. Never infer ownership
// of old unscoped records from the next account that happens to sign in.
const PREFIX = 'dnd:v2:';
const ARCHIVE_KEY = PREFIX + 'legacy-archive';
let identity = { server: null, account: null };

export function canonicalServer(value) {
  let input = String(value || '').trim();
  if (!input) return '';
  if (!/^[a-z][a-z\d+.-]*:\/\//i.test(input)) input = 'http://' + input;
  try {
    const url = new URL(input);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) return '';
    return url.origin + url.pathname.replace(/\/+$/, '');
  } catch { return ''; }
}

export function sessionStorageKey(server) {
  const base = canonicalServer(server);
  return base ? PREFIX + JSON.stringify(['session', base]) : null;
}

export function accountStorageKey(kind, server, account) {
  const base = canonicalServer(server);
  if (!base || typeof account !== 'string' || !account) return null;
  return PREFIX + JSON.stringify([kind, base, account]);
}

export function setStorageIdentity(server, account) {
  identity = { server: canonicalServer(server) || null, account: typeof account === 'string' && account ? account : null };
}

export function activeStorageKey(kind) {
  return accountStorageKey(kind, identity.server, identity.account);
}

export function readSession(server) {
  try {
    const key = sessionStorageKey(server);
    const value = key && JSON.parse(localStorage.getItem(key) || 'null');
    if (!value || typeof value.token !== 'string' || !value.token) return {};
    return { token: value.token, account: typeof value.account === 'string' ? value.account : null, name: typeof value.name === 'string' ? value.name : '' };
  } catch { return {}; }
}

export function writeSession(server, session) {
  const key = sessionStorageKey(server);
  if (!key) return;
  try {
    if (session?.token) localStorage.setItem(key, JSON.stringify(session));
    else localStorage.removeItem(key);
  } catch { /* A blocked storage API must not prevent an in-memory session. */ }
}

export function getLegacyArchive() {
  try {
    const value = JSON.parse(localStorage.getItem(ARCHIVE_KEY) || 'null');
    return value?.version === 1 && value.records && typeof value.records === 'object' ? value : null;
  } catch { return null; }
}

export function archiveLegacyStorage() {
  try {
    const archive = getLegacyArchive() || { version: 1, archivedAt: new Date().toISOString(), records: {} };
    const keys = new Set(['dnd_roster']);
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith('dnd_cards:')) keys.add(key);
    }
    for (const key of keys) {
      const raw = localStorage.getItem(key);
      if (raw !== null && !Object.hasOwn(archive.records, key)) archive.records[key] = raw;
    }
    if (Object.keys(archive.records).length) localStorage.setItem(ARCHIVE_KEY, JSON.stringify(archive));
    // Original records remain intact as an additional recovery copy. Old tokens
    // have no trustworthy server binding, so require a fresh login instead.
    localStorage.removeItem('dnd_token');
    localStorage.removeItem('dnd_account');
    localStorage.removeItem('dnd_name');
  } catch { /* Originals are untouched if storage is full or unavailable. */ }
}
