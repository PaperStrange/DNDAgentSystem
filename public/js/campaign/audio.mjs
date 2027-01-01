import { campaignMedia } from './media.mjs';
import { newMoments, stepSeconds } from './moments.mjs';

// No sound downloads or AudioContext until the player opts in. Keep the audio
// engine independent of camera, language, visual style and DOM rebuilds.
const key = 'lantern-road.sound.v1';
const defaults = { muted: true, music: .55, effects: .72 };
const volume = (value, fallback) => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : fallback;
export function soundPreferences(values, base = defaults) {
  return {
    muted: typeof values?.muted === 'boolean' ? values.muted : base.muted,
    music: volume(values?.music, base.music),
    effects: volume(values?.effects, base.effects),
  };
}

export function soundCues(previous, game) {
  const { events, arrival } = newMoments(previous, game);
  const cues = [];
  let movement = 0;
  for (const { key, args } of events) {
    if (key === 'rules.move' && args?.to && args.distanceFeet > 0 && movement < 9) {
      const wood = game.map?.rows[args.to.y]?.[args.to.x] === '=';
      cues.push({ sound: wood ? 'wood' : 'step', delay: movement++ * stepSeconds });
    } else if (['rules.attack', 'rules.attack-roll'].includes(key)) {
      cues.push({ sound: 'swing', delay: .01 });
    } else if (key === 'rules.damage' && args?.amount > 0) {
      cues.push({ sound: 'impact', delay: .17 });
    } else if (['rules.spell-cast', 'rules.heal', 'rules.second-wind'].includes(key)) {
      cues.push({ sound: 'spell', delay: .01 });
    } else if (key === 'story.choice') {
      cues.push({ sound: args?.targetId === 'p0-lamp' ? 'lamp' : 'choice', delay: .01 });
    }
  }
  const result = cues.slice(0, 12);
  if (arrival) result.push({ sound: 'arrival', delay: .44 });
  return result;
}

function createMix(context) {
  const gain = (node, level) => {
    const bus = context.createGain();
    bus.gain.value = level;
    bus.connect(node);
    return bus;
  };
  const master = gain(context.destination, 0);
  const effects = gain(master, 0);
  const beds = { road: gain(master, 0), river: gain(effects, 0), fire: gain(effects, 0) };
  const controller = new AbortController();
  const noise = context.createBuffer(1, context.sampleRate * .5, context.sampleRate);
  const samples = noise.getChannelData(0);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
  let loaded = 0, arrivals = 0;
  const smooth = (bus, level, duration = .08) => {
    bus.gain.setTargetAtTime(level, context.currentTime, duration);
  };
  for (const [name, bed] of Object.entries(beds)) {
    fetch(campaignMedia('/assets/campaign/sound/' + name + '.mp3'), { signal: controller.signal })
      .then(response => {
        if (!response.ok) throw new Error('Missing sound');
        return response.arrayBuffer();
      })
      .then(bytes => context.decodeAudioData(bytes))
      .then(buffer => {
        if (controller.signal.aborted) return;
        const source = context.createBufferSource();
        source.buffer = buffer;
        source.loop = true;
        source.connect(bed);
        source.start();
        loaded++;
      })
      .catch(() => {}); // Missing sound never blocks a turn, even offline.
  }

  function voice(source, at, level, length, filter) {
    const env = gain(effects, .0001);
    env.gain.setValueAtTime(.0001, at);
    env.gain.exponentialRampToValueAtTime(level, at + .009);
    env.gain.exponentialRampToValueAtTime(.0001, at + length);
    if (filter) source.connect(filter).connect(env);
    else source.connect(env);
    source.start(at);
    source.stop(at + length + .01);
  }
  function tone(hz, at, level, length, to = hz) {
    const oscillator = context.createOscillator();
    oscillator.frequency.setValueAtTime(hz, at);
    oscillator.frequency.exponentialRampToValueAtTime(to, at + length * .6);
    voice(oscillator, at, level, length);
  }
  function rustle(hz, at, level, length, to = hz) {
    const source = context.createBufferSource();
    source.buffer = noise;
    source.playbackRate.value = .85 + Math.random() * .25;
    const band = context.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.setValueAtTime(hz, at);
    band.frequency.exponentialRampToValueAtTime(to, at + length);
    voice(source, at, level, length, band);
  }
  function bell(hz, at, level, length) {
    for (const [ratio, amplitude, decay] of [[1, 1, 1], [2.012, .5, .7], [2.98, .17, .42], [4.19, .12, .25]]) {
      tone(hz * ratio, at, level * amplitude, length * decay);
    }
  }
  function cue({ sound, delay }) {
    if (context.state !== 'running' || document.hidden) return;
    const at = context.currentTime + delay;
    switch (sound) {
      case 'wood':
      case 'step':
        tone(sound === 'wood' ? 235 : 124, at, .068, .13, 60);
        rustle(sound === 'wood' ? 935 : 1250, at, .12, .13, 310);
        break;
      case 'swing': rustle(390, at, .25, .26, 3900); break;
      case 'impact':
        tone(189, at, .17, .22, 43);
        rustle(2040, at, .25, .19, 480);
        bell(935, at, .028, .43);
        break;
      case 'choice': bell(587.33, at, .041, .64); break;
      case 'lamp': bell(880, at, .065, 1.7); break;
      case 'spell':
        for (const [i, hz] of [440, 587.33, 880, 1174.66].entries()) bell(hz, at + i * .07, .036, 1.1);
        break;
      case 'arrival':
        arrivals++;
        bell(293.66, at, .15, 3.9);
        for (const [i, hz] of [440, 587.33, 739.99, 880, 1174.66].entries()) bell(hz, at + .65 + i * .18, .046, 2.4);
        break;
    }
  }
  return {
    mix(settings, game) {
      smooth(master, settings.muted || document.hidden ? 0 : .83, .025);
      smooth(effects, settings.effects);
      smooth(beds.road, settings.music * (game?.phase === 'combat' ? .48 : .75), .3);
      const pos = game?.me?.position, camp = game?.map?.camp;
      const distance = pos && camp ? Math.hypot(pos.x - camp.x, pos.y - camp.y) : 0;
      smooth(beds.fire, game?.phase === 'camp' ? .8 : .85 / (1 + distance * .35), .4);
      smooth(beds.river, !game || game.episode?.id === 'crossing-light' ? .63 : .08, .55);
    },
    cue,
    resume() { if (context.state !== 'running') context.resume().catch(() => {}); },
    status: () => ({ state: context.state, loaded, arrivals }),
    dispose() { controller.abort(); context.close().catch(() => {}); },
  };
}

let settings = defaults, engine = null, current = null, campaign = null;
try { settings = soundPreferences(JSON.parse(localStorage.getItem(key))); } catch {}
function unlock() {
  if (settings.muted || !globalThis.AudioContext) return;
  try {
    engine ??= createMix(new AudioContext());
    engine.resume();
    engine.mix(settings, current);
  } catch {} // A device without audio still supports the complete campaign.
}
export const soundtrack = {
  preferences: () => ({ ...settings }),
  set(values) {
    settings = soundPreferences(values, settings);
    try { localStorage.setItem(key, JSON.stringify(settings)); } catch {}
    if (settings.muted) engine?.mix(settings, current);
    else unlock();
  },
  sync(game, id) {
    if (engine && !settings.muted && campaign === id) {
      for (const cue of soundCues(current, game)) engine.cue(cue);
    }
    current = game;
    campaign = id;
    engine?.mix(settings, current);
  },
  resume: unlock,
  stop() {
    engine?.dispose();
    engine = null;
    current = campaign = null;
  },
  diagnostics: () => engine?.status() || { state: 'silent', loaded: 0, arrivals: 0 },
};

if (typeof window !== 'undefined') {
  const gesture = () => { if (!engine || engine.status().state !== 'running') unlock(); };
  window.addEventListener('pointerup', gesture, { passive: true });
  window.addEventListener('keydown', gesture);
  window.addEventListener('pagehide', () => soundtrack.stop());
  document.addEventListener('visibilitychange', () => engine?.mix(settings, current));
}
