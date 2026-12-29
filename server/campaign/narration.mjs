// Optional presentation only. Authored bilingual engine logs are always the
// fallback; no model result can mutate characters, dice, goals or rewards.
import { createHash } from 'node:crypto';
import { chat, llmAvailable } from '../llm.mjs';
import { getEpisode, localizedText, reedwakeReplies } from './content.mjs';
import { assert, validId, integer } from '../pilot/common.mjs';

const KINDS = new Map([['episode-start', 'episode.start'], ['encounter-start', 'encounter.start'], ['episode-complete', 'episode.complete']]);
const DIALOGUE = 'npc-dialogue';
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
    normalizeLocale(record.narrationLocale) === job.locale && record.members?.some(member => member.active) &&
    (job.kind !== DIALOGUE || !!dialogueContext(record, job.eventId));
}

// Reconstruct eligible lines from server content at each commit boundary.
// Never send player-authored names, saved prose, account IDs or private goals.
function dialogueContext(record, eventId) {
  const game = record?.game;
  if (game?.episodeIndex !== 0 || game.phase !== 'exploration') return null;
  const entry = game.chronicle?.find(event => event.id === eventId);
  if (entry?.key !== 'story.choice' || !entry.reply || entry.privateTo || entry.privateFor) return null;
  const { targetId, choiceId } = entry.args || {};
  const interaction = game.interactions?.find(item => item.targetId === targetId && item.choiceId === choiceId);
  if (!interaction || !record.members?.some(member => member.active && member.id === interaction.memberId)) return null;
  const chapter = getEpisode(0, game.contentRevision ?? 1);
  const npc = chapter.npcs.find(site => site.id === targetId);
  const choice = npc?.choices.find(option => option.id === choiceId);
  if (!choice) return null;
  const lines = reedwakeReplies(game, targetId, choiceId);
  // A stale choice from a different story context cannot be reinterpreted.
  if (!lines.some(line => line.text.en === entry.reply.en && line.text['zh-CN'] === entry.reply['zh-CN'])) return null;
  return { entry, npc, choice, lines };
}

function dialoguePrompt(record, { npc, choice, lines }) {
  const language = normalizeLocale(record.narrationLocale);
  const local = text => localizedText(text, language);
  const charter = record.game.decisions['road-charter'];
  const facts = {
    speaker: local(npc.name), question: local(npc.dialogue), response: local(choice.text),
    promise: ['share', 'steward'].includes(charter) ? charter : null,
    carryingEmber: !!record.game.supplies.shared_ember,
    options: lines.map(line => ({ lineId: line.id, text: local(line.text) })),
  };
  return [
    { role: 'system', content: 'Select the reply that best fits this exchange at Reedwake ferry. Use one listed lineId. Return only JSON of the form {"lineId":"chosen-id"}.' },
    { role: 'user', content: JSON.stringify(facts) },
  ];
}

function selectLine(text, lines) {
  // This one-property grammar also rejects duplicate keys, markdown wrappers
  // and extra fields that a permissive JSON parser might quietly discard.
  const match = /^[ \r\n\t]*\{[ \r\n\t]*"lineId"[ \r\n\t]*:[ \r\n\t]*"([a-z][a-z0-9-]{0,63})"[ \r\n\t]*\}[ \r\n\t]*$/.exec(text);
  return match && lines.find(line => line.id === match[1]);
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
  maxOutputTokens = 256, maxInputTokens = 8192, maxCostCents = 2, timeoutMs = 12000, maxConcurrent = 4,
  npcDialogue = false } = {}) {
  assert(storage && pilot?.usage, 'MISSING_NARRATION_SERVICES', 'Narration requires durable campaign storage and a usage ledger.');
  for (const [key, value] of Object.entries({ maxOutputTokens, maxInputTokens, maxCostCents, timeoutMs, maxConcurrent })) {
    assert(integer(value, key === 'maxCostCents' ? 0 : 1), 'INVALID_NARRATION_LIMIT', 'Invalid narration limit: ' + key);
  }
  function accessAllowed(record, dialogue) {
    if (!record?.game) return false;
    if (!dialogue && record.game.episodeIndex === 0) return true;
    const host = record.members?.find(member => member.id === record.hostId && member.active) || record.members?.find(member => member.active);
    if (!host) return false;
    const access = pilot.getCampaignAccess(host.account, record.id);
    if (dialogue) return record.game.episodeIndex === 0 &&
      (access.allowed || ['payment-required', 'purchase-unavailable'].includes(access.reason));
    return access.allowed;
  }
  const current = new Map(), activeDialogues = new Set();
  let inFlight = 0;
  function invalidate(campaignId, state = null) {
    const pending = current.get(campaignId);
    if (pending && (!state || state.version !== pending.version || state.episodeIndex !== pending.episodeIndex)) pending.controller.abort('stale-campaign');
  }
  async function perform(trigger, controller) {
    const dialogue = trigger.kind === DIALOGUE;
    const inputLimit = dialogue ? Math.min(maxInputTokens, 2048) : maxInputTokens;
    const outputLimit = dialogue ? Math.min(maxOutputTokens, 96) : maxOutputTokens;
    const timeout = dialogue ? Math.min(timeoutMs, 4000) : timeoutMs;
    const initial = storage.readJson(campaignKey(trigger.campaignId), null);
    const fallback = dialogue ? dialogueContext(initial, trigger.eventId)?.entry.reply : narrationFallback(initial, trigger.kind);
    if (dialogue && !npcDialogue) return { status: 'fallback', reason: 'disabled', text: fallback };
    if (!available()) return { status: 'fallback', reason: 'offline', text: fallback };
    if (inFlight >= maxConcurrent || dialogue && activeDialogues.has(trigger.campaignId)) return { status: 'fallback', reason: 'busy', text: fallback };
    const prepared = await runMutation(() => {
      const record = storage.readJson(campaignKey(trigger.campaignId), null);
      const id = dialogue ? 'npc_' + hash(trigger.campaignId + ':' + trigger.eventId)
        : 'nar_' + hash(trigger.campaignId + ':' + trigger.version + ':' + trigger.kind);
      const job = { id, campaignId: trigger.campaignId, ...(dialogue ? { eventId: trigger.eventId } : {}),
        version: trigger.version, episodeIndex: trigger.episodeIndex, locale: normalizeLocale(record?.narrationLocale), kind: trigger.kind, createdAt: now(), status: 'prepared' };
      if (!sceneMatches(record, job) || controller.signal.aborted) return { skipped: 'stale' };
      if (!accessAllowed(record, dialogue)) return { skipped: 'access-revoked' };
      if (storage.readJson(jobKey(job.id), null)) return { skipped: 'duplicate' };
      const context = dialogue && dialogueContext(record, job.eventId);
      const dialogueKey = 'pilot:dialogue:' + job.campaignId;
      const speakers = dialogue && storage.readJson(dialogueKey, []);
      if (dialogue && (speakers.length >= 2 || speakers.includes(context.npc.id))) return { skipped: 'dialogue-limit' };
      const messages = dialogue ? dialoguePrompt(record, context) : promptFor(record, trigger.kind);
      // UTF-8 bytes plus framing deliberately overestimate input tokens. They
      // are reservations, never presented as measured provider usage.
      const estimatedInput = messages.reduce((total, message) => total + Buffer.byteLength(message.content, 'utf8') + 32, 8);
      if (estimatedInput > inputLimit) return { skipped: 'input-limit' };
      const reservation = pilot.usage.reserve(job.campaignId, job.id, { maxTokens: estimatedInput + outputLimit, maxCostCents, purpose: dialogue ? 'dialogue' : 'narration' });
      if (!reservation.ok || reservation.duplicate) return { skipped: reservation.code || 'duplicate' };
      if (dialogue) storage.writeJson(dialogueKey, [...speakers, context.npc.id]);
      storage.writeJson(jobKey(job.id), job);
      const index = storage.readJson('pilot:narration-index', []);
      storage.writeJson('pilot:narration-index', [...index, job.id]);
      return { job, messages };
    });
    if (!prepared.job) return { status: 'fallback', reason: prepared.skipped, text: fallback };
    const { job, messages } = prepared;
    const dispatched = await runMutation(() => {
      const record = storage.readJson(campaignKey(job.campaignId), null);
      if (!sceneMatches(record, job) || !accessAllowed(record, dialogue) || controller.signal.aborted || inFlight >= maxConcurrent ||
          dialogue && activeDialogues.has(job.campaignId)) {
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
    if (dialogue) activeDialogues.add(job.campaignId);
    let timer, onAbort;
    const transport = Promise.resolve().then(() => provider(messages, { maxTokens: outputLimit, includeUsage: true,
      timeoutMs: timeout, temperature: dialogue ? 0 : 0.7, json: dialogue, signal: controller.signal })).catch(() => null);
    transport.finally(() => { inFlight--; if (dialogue) activeDialogues.delete(job.campaignId); });
    const deadline = new Promise(resolve => {
      onAbort = () => resolve(null);
      controller.signal.addEventListener('abort', onAbort, { once: true });
      timer = setTimeout(() => { controller.abort('timeout'); resolve(null); }, timeout);
      if (controller.signal.aborted) resolve(null);
    });
    const result = await Promise.race([transport, deadline]);
    clearTimeout(timer); controller.signal.removeEventListener('abort', onAbort);
    const completed = await runMutation(() => {
      const measured = result?.usage;
      const validUsage = integer(measured?.inputTokens) && integer(measured?.outputTokens) &&
        integer(measured.inputTokens + measured.outputTokens);
      if (validUsage) {
        pilot.usage.settle(job.campaignId, job.id, { inputTokens: measured.inputTokens, outputTokens: measured.outputTokens,
          costCents: integer(measured.costCents) ? measured.costCents : null });
      } else pilot.usage.cancel(job.campaignId, job.id, { knownUnbilled: false });
      const record = storage.readJson(campaignKey(job.campaignId), null);
      const validText = typeof result?.text === 'string' && result.text.trim().length > 0 &&
        result.text.length <= 800 && Buffer.byteLength(result.text, 'utf8') <= outputLimit * 4 && !/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(result.text);
      const context = dialogue && dialogueContext(record, job.eventId);
      const line = context && validText && selectLine(result.text, context.lines);
      const overBudget = validUsage && (measured.outputTokens > outputLimit || measured.inputTokens > inputLimit);
      const reason = controller.signal.aborted ? 'cancelled' : !sceneMatches(record, job) ? 'stale'
        : !accessAllowed(record, dialogue) ? 'access-revoked'
        : !validText || dialogue && (!line || overBudget) ? 'invalid-provider-output' : null;
      if (reason) {
        storage.writeJson(jobKey(job.id), { ...job, status: 'fallback', finishedAt: now(), reason });
        return { appended: false };
      }
      if (dialogue) {
        const changed = context.entry.reply.en !== line.text.en || context.entry.reply['zh-CN'] !== line.text['zh-CN'];
        if (changed) {
          context.entry.reply = line.text;
          record.version++; record.updatedAt = now();
          storage.writeJson(campaignKey(job.campaignId), record);
        }
        storage.writeJson(jobKey(job.id), { ...job, status: 'selected', lineId: line.id, finishedAt: now(), appliedVersion: record.version });
        return { selected: true, changed, appended: false, version: record.version };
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
    if (completed.appended || completed.changed) await onChange(job.campaignId);
    return { status: completed.appended ? 'narrated' : completed.selected ? 'selected' : 'fallback', requestId: job.id, ...completed };
  }
  function schedule(trigger) {
    assert(trigger && validId(trigger.campaignId) && integer(trigger.version) && integer(trigger.episodeIndex, 0, 3) &&
      (KINDS.has(trigger.kind) || trigger.kind === DIALOGUE && trigger.episodeIndex === 0 && integer(trigger.eventId, 1)),
      'INVALID_NARRATION_TRIGGER', 'Narration requires a committed campaign milestone.');
    const prior = current.get(trigger.campaignId);
    if (prior && prior.version === trigger.version && prior.kind === trigger.kind && prior.episodeIndex === trigger.episodeIndex && prior.eventId === trigger.eventId) return prior.promise;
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
