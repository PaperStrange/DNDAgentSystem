export class PilotError extends Error {
  constructor(code, message, status = 400) { super(message); this.code = code; this.status = status; }
}
export const fail = (code, message, status) => { throw new PilotError(code, message, status); };
export const assert = (condition, code, message, status) => { if (!condition) fail(code, message, status); };
export const validId = value => typeof value === 'string' && /^[a-zA-Z0-9_.:-]{1,160}$/.test(value);
export const integer = (value, min = 0, max = Number.MAX_SAFE_INTEGER) => Number.isSafeInteger(value) && value >= min && value <= max;
export const accountKey = value => typeof value === 'string' && value.length >= 2 && value.length <= 80;
export const dictionary = value => Object.assign(Object.create(null), value || {});

export function jsonBody(raw) {
  let body;
  try { body = JSON.parse(raw.toString('utf8')); } catch { fail('INVALID_JSON', 'The request must contain valid JSON.'); }
  assert(body && typeof body === 'object' && !Array.isArray(body), 'INVALID_JSON', 'Expected a JSON object.');
  return body;
}

export async function readBody(req, maxBytes = 256 * 1024) {
  const chunks = []; let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    assert(size <= maxBytes, 'PAYLOAD_TOO_LARGE', 'Request body is too large.', 413);
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

export function sendJson(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
  res.end(JSON.stringify(value));
}
