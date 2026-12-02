// Explicit tags for every compound value avoid collisions with user text/objects.
export function encodeState(value, omit = new Set()) {
  if (value === null || typeof value !== 'object') return value;
  if (value instanceof Map) return { type: 'map', values: [...value].map(([k, v]) => [encodeState(k), encodeState(v)]) };
  if (value instanceof Set) return { type: 'set', values: [...value].map(v => encodeState(v)) };
  if (Array.isArray(value)) return { type: 'array', values: value.map(v => encodeState(v)) };
  return { type: 'object', values: Object.entries(value)
    .filter(([k, v]) => !omit.has(k) && typeof v !== 'function' && v !== undefined)
    .map(([k, v]) => [k, encodeState(v)]) };
}

export function decodeState(value) {
  if (value === null || typeof value !== 'object') return value;
  if (!Array.isArray(value.values)) throw new Error('Invalid saved state');
  if (value.type === 'map') return new Map(value.values.map(([k, v]) => [decodeState(k), decodeState(v)]));
  if (value.type === 'set') return new Set(value.values.map(decodeState));
  if (value.type === 'array') return value.values.map(decodeState);
  if (value.type === 'object') return Object.fromEntries(value.values.map(([k, v]) => [k, decodeState(v)]));
  throw new Error('Unsupported saved state type');
}
