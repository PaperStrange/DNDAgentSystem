#!/usr/bin/env node
import { readFile } from 'node:fs/promises';

const [origin, command, argument] = process.argv.slice(2);
if (!origin || !['apply', 'metrics', 'pending-usage'].includes(command) || !process.env.DND_PILOT_ADMIN_TOKEN) {
  console.error('Usage: DND_PILOT_ADMIN_TOKEN=... node tools/pilot-operations.mjs ORIGIN apply JSON_FILE | metrics | pending-usage CAMPAIGN_ID');
  process.exitCode = 2;
} else {
  try {
    const base = new URL(origin);
    if (base.pathname !== '/' || base.search || base.hash || base.username || base.password ||
      !(base.protocol === 'https:' || (base.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(base.hostname)))) throw new Error('Use an HTTPS origin or explicit localhost origin.');
    let path = '/api/pilot/metrics', body;
    if (command === 'apply') {
      body = await readFile(argument, 'utf8'); JSON.parse(body); path = '/api/pilot/operations';
    }
    if (command === 'pending-usage') path = '/api/pilot/usage-pending?campaignId=' + encodeURIComponent(argument || '');
    const response = await fetch(new URL(path, base), { method: body ? 'POST' : 'GET', body,
      headers: { Authorization: 'Bearer ' + process.env.DND_PILOT_ADMIN_TOKEN, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      redirect: 'error', signal: AbortSignal.timeout(15000) });
    const result = await response.json();
    console.log(JSON.stringify(result, null, 2));
    if (!response.ok) process.exitCode = 1;
  } catch (error) { console.error(error.message); process.exitCode = 1; }
}
