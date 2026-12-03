// Optional presentation only. Authored bilingual engine logs are always the
// fallback; no model result can mutate characters, dice, goals or rewards.
import { createHash } from 'node:crypto';
import { chat, llmAvailable } from '../llm.mjs';
import { getEpisode, localizedText } from './content.mjs';
import { assert, validId, integer } from '../pilot/common.mjs';

const KINDS = new Map([['episode-start', 'episode.start'], ['encounter-start', 'encounter.start'], ['episode-complete', 'episode.complete']]);
const hash = value => createHash('sha256').update(value).digest('hex');
const campaignKey = id => 'campaign:' + id;
const jobKey = id => 'pilot:narration:' + id;
const normalizeLocale = value => value === 'zh-CN' ? 'zh-CN' : 'en';

export function narrationFallback(record, kind) {
  const key = KINDS.get(kind);
  const entry = record?.game?.chronicle?.findLast(line => line.key === key && !line.privateTo);
  if (entry?.text) return structuredClone(entry.text);
  const chapter = getEpisode(record?.game?.episodeIndex);
  if (kind === 'episode-start' && chapter?.intro) return structuredClone(chapter.intro);
  return { en: 'The shared ember glows while the party considers the road ahead.', 'zh-CN': '共守的火种轻轻发亮，队伍思量着前方的道路。' };
}

function sceneMatches(record, job) {
  return record?.game && record.version === job.version && record.game.episodeIndex === job.episodeIndex &&
    normalizeLocale(record.narrationLocale) === job.locale && record.members?.some(member => member.active);
}

function promptFor(record, kind) {
  const chapter = getEpisode(record.game.episodeIndex);
  const language = normalizeLocale(record.narrationLocale);
  const publicFacts = { episode: localizedText(chapter?.title, language), moment: kind,
    phase: record.game.phase, place: localizedText(chapter?.place || chapter?.title, language),
    establishedNarration: localizedText(narrationFallback(record, kind), language) };
  return [
    { role: 'system', content: 'You provide optional descriptive narration for an authoritative cooperative fantasy game. '
      + 'Write one brief atmospheric paragraph in ' + (language === 'zh-CN' ? 'Simplified Chinese, at most 160 Chinese characters.' : 'English, at most 80 words.')
      + ' Use only the supplied public facts. Never decide actions, invent rewards, change health, announce dice outcomes, reveal private objectives, or add new quest facts. '
      + 'Use plain text without markup. The engine has already decided all mechanics.' },
    { role: 'user', content: JSON.stringify(publicFacts) },
  ];
}

export function createCampaignNarrator({ storage, pilot, runMutation = fn => Promise.resolve(storage.transaction(fn)),
  provider = chat, available = llmAvailable, onChange = () => {}, now = Date.now,
  maxOutputTokens = 256, maxInputTokens = 8192, maxCostCents = 2, timeoutMs = 12000, maxConcurrent = 4 } = {}) {
  assert(storage && pilot?.usage, 'MISSING_NARRATION_SERVICES', 'Narration requires durable campaign storage and a usage ledger.');
  for (const [key, value] of Object.entries({ maxOutputTokens, maxInputTokens, maxCostCents, timeoutMs, maxConcurrent })) {
    assert(integer(value, key === 'maxCostCents' ? 0 : 1), 'INVALID_NARRATION_LIMIT', 'Invalid narration limit: ' + key);
  }
  function accessAllowed(record) {
    if (!record?.game) return false;
    if (record.game.episodeIndex === 0) return true;
    const host = record.members?.find(member => member.id === record.hostId && member.active) || record.members?.find(member => member.active);
    return !!host && pilot.getCampaignAccess(host.account, record.id).allowed;
  }
  const current = new Map();
  let inFlight = 0;
  function invalidate(campaignId, state = null) {
    const pending = current.get(campaignId);
    if (pending && (!state || state.version !== pending.version || state.episodeIndex !== pending.episodeIndex)) pending.controller.abort('stale-campaign');
  }
  async function perform(trigger, controller) {
    const initial = storage.readJson(campaignKey(trigger.campaignId), null);
    const fallback = narrationFallback(initial, trigger.kind);
    if (!available() || inFlight >= maxConcurrent) return { status: 'fallback', reason: !available() ? 'offline' : 'busy', text: fallback };
    const prepared = await runMutation(() => {
      const record = storage.readJson(campaignKey(trigger.campaignId), null);
      const job = { id: 'nar_' + hash(trigger.campaignId + ':' + trigger.version + ':' + trigger.kind), campaignId: trigger.campaignId,
        version: trigger.version, episodeIndex: trigger.episodeIndex, locale: normalizeLocale(record?.narrationLocale), kind: trigger.kind, createdAt: now(), status: 'prepared' };
      if (!sceneMatches(record, job) || controller.signal.aborted) return { skipped: 'stale' };
      if (!accessAllowed(record)) return { skipped: 'access-revoked' };
      if (storage.readJson(jobKey(job.id), null)) return { skipped: 'duplicate' };
      const messages = promptFor(record, trigger.kind);
      // UTF-8 bytes plus framing deliberately overestimate input tokens. They
      // are reservations, never presented as measured provider usage.
      const estimatedInput = messages.reduce((total, message) => total + Buffer.byteLength(message.content, 'utf8') + 32, 8);
      if (estimatedInput > maxInputTokens) return { skipped: 'input-limit' };
      const reservation = pilot.usage.reserve(job.campaignId, job.id, { maxTokens: estimatedInput + maxOutputTokens, maxCostCents, purpose: 'narration' });
      if (!reservation.ok || reservation.duplicate) return { skipped: reservation.code || 'duplicate' };
      storage.writeJson(jobKey(job.id), job);
      const index = storage.readJson('pilot:narration-index', []);
      storage.writeJson('pilot:narration-index', [...index, job.id]);
      return { job, messages };
    });
    if (!prepared.job) return { status: 'fallback', reason: prepared.skipped, text: fallback };
    const { job, messages } = prepared;
    const dispatched = await runMutation(() => {
      const record = storage.readJson(campaignKey(job.campaignId), null);
      if (!sceneMatches(record, job) || !accessAllowed(record) || controller.signal.aborted || inFlight >= maxConcurrent) {
        pilot.usage.cancel(job.campaignId, job.id, { knownUnbilled: true });
        storage.writeJson(jobKey(job.id), { ...job, status: 'cancelled-before-dispatch' });
        return false;
      }
      storage.writeJson(jobKey(job.id), { ...job, status: 'dispatched', dispatchedAt: now() });
      return true;
    });
    if (!dispatched) return { status: 'fallback', reason: 'stale', text: fallback };

    // This awaited provider call is intentionally outside runMutation. A slow
    // model cannot hold SQLite locks or stop other parties' turns.
    inFlight++;
    let timer, onAbort;
    const transport = Promise.resolve().then(() => provider(messages, { maxTokens: maxOutputTokens, includeUsage: true,
      timeoutMs, temperature: 0.7, signal: controller.signal })).catch(() => null);
    transport.finally(() => { inFlight--; });
    const deadline = new Promise(resolve => {
      onAbort = () => resolve(null);
      controller.signal.addEventListener('abort', onAbort, { once: true });
      timer = setTimeout(() => { controller.abort('timeout'); resolve(null); }, timeoutMs);
      if (controller.signal.aborted) resolve(null);
    });
    const result = await Promise.race([transport, deadline]);
    clearTimeout(timer); controller.signal.removeEventListener('abort', onAbort);
    const completed = await runMutation(() => {
      const measured = result?.usage;
      if (integer(measured?.inputTokens) && integer(measured?.outputTokens)) {
        pilot.usage.settle(job.campaignId, job.id, { inputTokens: measured.inputTokens, outputTokens: measured.outputTokens,
          costCents: integer(measured.costCents) ? measured.costCents : null });
      } else pilot.usage.cancel(job.campaignId, job.id, { knownUnbilled: false });
      const record = storage.readJson(campaignKey(job.campaignId), null);
      const validText = typeof result?.text === 'string' && result.text.trim().length > 0 &&
        result.text.length <= 800 && Buffer.byteLength(result.text, 'utf8') <= maxOutputTokens * 4 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(result.text);
      if (controller.signal.aborted || !sceneMatches(record, job) || !accessAllowed(record) || !validText) {
        storage.writeJson(jobKey(job.id), { ...job, status: 'fallback', finishedAt: now(), reason: controller.signal.aborted ? 'cancelled' : !sceneMatches(record, job) ? 'stale' : !accessAllowed(record) ? 'access-revoked' : 'invalid-provider-output' });
        return { appended: false };
      }
      const text = result.text.trim();
      const bilingual = { ...fallback, [job.locale]: text };
      record.game.chronicle.push({ id: ++record.game.logSequence, at: record.game.worldTimeMinutes,
        key: 'narration.ai', args: {}, text: bilingual, source: 'ai', locale: job.locale, requestId: job.id });
      record.version++; record.updatedAt = now();
      storage.writeJson(campaignKey(job.campaignId), record);
      storage.writeJson(jobKey(job.id), { ...job, status: 'appended', finishedAt: now(), appliedVersion: record.version });
      return { appended: true, version: record.version };
    });
    if (completed.appended) await onChange(job.campaignId);
    return { status: completed.appended ? 'narrated' : 'fallback', requestId: job.id, ...completed };
  }
  function schedule(trigger) {
    assert(trigger && validId(trigger.campaignId) && integer(trigger.version) && integer(trigger.episodeIndex, 0, 3) && KINDS.has(trigger.kind),
      'INVALID_NARRATION_TRIGGER', 'Narration requires a committed campaign milestone.');
    const prior = current.get(trigger.campaignId);
    if (prior && prior.version === trigger.version && prior.kind === trigger.kind && prior.episodeIndex === trigger.episodeIndex) return prior.promise;
    invalidate(trigger.campaignId);
    const controller = new AbortController();
    const work = { ...trigger, controller };
    const promise = perform(trigger, controller).finally(() => { if (current.get(trigger.campaignId) === work) current.delete(trigger.campaignId); });
    work.promise = promise; current.set(trigger.campaignId, work);
    return promise;
  }
  async function recoverPending() {
    return runMutation(() => {
      let recovered = 0;
      for (const id of storage.readJson('pilot:narration-index', [])) {
        const job = storage.readJson(jobKey(id), null);
        if (!job || !['prepared', 'dispatched'].includes(job.status)) continue;
        pilot.usage.cancel(job.campaignId, id, { knownUnbilled: job.status === 'prepared' });
        storage.writeJson(jobKey(id), { ...job, status: 'interrupted', finishedAt: now() }); recovered++;
      }
      return { recovered };
    });
  }
  return { schedule, invalidate, recoverPending };
}
