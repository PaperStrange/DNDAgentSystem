// Cross-platform local showcase. Keep account-backed saves and the two
// anonymous, temporary previews separate. No paid model calls by default.
process.env.DND_SOLO_PREVIEW = '1';
process.env.DND_ART_LAB = '1';
process.env.DND_OFFLINE ??= '1';
await import('../server/index.mjs');
