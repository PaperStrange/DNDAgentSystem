import { validateCampaignAction } from '../../shared/campaign-contract.mjs';

// The temporary preview has its own in-memory session. Never persist its bearer
// token or include it in campaign snapshots, invitation URLs or WebSocket messages.
export function createSoloClient(fetcher = fetch) {
  let token = '', current = null;
  async function features(server) {
    if (!server || server !== location.origin) return false;
    try {
      const response = await fetcher('/api/campaign-features', { cache: 'no-store', credentials: 'omit', redirect: 'error' });
      return response.ok && (await response.json()).solo === true;
    } catch { return false; }
  }
  function clear() {
    token = '';
    current?.abort();
    current = null;
  }
  async function run(op, { uiLocale, memberId, action } = {}) {
    if (current) return null;
    if (op !== 'create' && !token) return { ok: false, code: 'SESSION_NOT_FOUND' };
    if (op === 'act' && !validateCampaignAction(action)) return { ok: false, code: 'INVALID_ACTION' };
    const body = { op, uiLocale };
    if (op !== 'create') body.sessionId = token;
    if (op === 'select' || op === 'act') body.memberId = memberId;
    if (op === 'act') body.action = action;
    const controller = new AbortController();
    current = controller;
    const timeout = setTimeout(() => controller.abort(), 12_000);
    try {
      const response = await fetcher('/api/solo', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'omit',
        cache: 'no-store', redirect: 'error', signal: controller.signal, body: JSON.stringify(body),
      });
      const { ok, sessionId, view, message, code } = await response.json();
      if (current !== controller) return null;
      if (response.ok && ok && sessionId && view?.solo && view?.campaign && view?.game) {
        token = sessionId;
        return { ok: true, view };
      }
      if (code === 'SESSION_NOT_FOUND') token = '';
      return { ok: false, code, message, view: view?.solo ? view : undefined };
    } catch {
      // A timed-out command might have changed the active hero. The caller
      // can read the committed snapshot with refresh without resending it.
      return current === controller ? { ok: false, code: 'SOLO_OFFLINE' } : null;
    } finally {
      clearTimeout(timeout);
      if (current === controller) current = null;
    }
  }
  return { features, run, clear, get busy() { return !!current; }, get active() { return !!token; } };
}
