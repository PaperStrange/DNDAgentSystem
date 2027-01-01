// Browser entry for the self-contained edition. Keep the same requests,
// validation, turn handoff and viewer projections as the hosted solo preview.
import { createArtLab } from '../server/campaign/art-lab.mjs';
import { mountCampaignApp } from '../public/js/campaign/app.mjs';
import { createSoloClient } from '../public/js/campaign/solo.mjs';
import { soundtrack } from '../public/js/campaign/audio.mjs';

let preview;
const client = createSoloClient(async (url, request) => {
  if (url !== '/api/solo') throw new Error('Only solo play is available in this edition');
  const message = JSON.parse(request.body);
  if (message.op === 'create') preview = createArtLab({ solo: true, maxSessions: 1 });
  const { status, body } = preview.dispatch(message);
  return { ok: status === 200, json: async () => structuredClone(body) };
});

const root = document.querySelector('[data-portable]');
const attribution = document.getElementById('attribution').textContent;
window.__campaignApp = mountCampaignApp(root, {}, { client, attribution });
window.__campaignApp.audioDiagnostics = () => soundtrack.diagnostics();
