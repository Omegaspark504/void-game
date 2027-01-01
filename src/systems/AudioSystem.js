// Procedurally synthesised sound effects plus a streamed soundtrack, played through Howler.
// Sounds are rendered once into WAV blobs on first user interaction, so no audio assets
// are needed and the browser autoplay policy is respected.
import { Howl, Howler } from 'howler';

const RATE = 22050;
let ready = false;
let sounds = {};
// The soundtrack is a plain <audio> element we drive directly. Howler's streaming mode
// queues volume changes while a track is starting and can drop them, which let music
// play even with the Music slider at 0.
let track = null;
let fadeTimer = null;
// "Hitman" by Kevin MacLeod (incompetech.com), licensed CC BY 4.0. Credited in Settings.
const SOUNDTRACK = '/audio/soundtrack.mp3';
// Recorded effects that replace a synthesised design of the same name.
const FILE_SOUNDS = {
  laser: '/audio/laser.mp3',
  // enemies fire the same beam as the player, pitched lower so you can tell them apart
  enemyShot: '/audio/laser.mp3',
  // alien engine hum: a seamless loop cut from the alien-ship recording. Each nearby enemy
  // ship (and the Elite, pitched way down) hums on it until it's destroyed.
  alienHum: '/audio/alien-hum.wav',
  // asteroid breaks and every ship explosion (fighters, the elite, the player)
  explosionSmall: '/audio/explosion.mp3',
  explosionBig: '/audio/explosion.mp3',
  // the Elite's warning siren (with the WARNING banner, and again when it enrages)
  bossWarn: '/audio/boss-warning.mp3',
};
// Pitch offsets for shared files: small blasts sound lighter than ship kills.
const PITCH = { explosionSmall: 1.22, enemyShot: 0.8 };
const LOOPING = new Set(['alienHum']);
// Long one-shot "voices" (the space creatures' calls): started, panned and faded under
// script control rather than fired and forgotten like the effects above.
const VOICES = {
  creatureDrone: { src: '/audio/creature-drone.m4a', format: 'm4a', base: 1.0 }, // pre-boosted ~9 dB
  creatureShriek: { src: '/audio/creature-shriek.mp3', base: 0.95 },
  // the ominous build as the Elite approaches (22 s, pre-levelled so it swells)
  bossOmen: { src: '/audio/boss-omen.m4a', format: 'm4a', base: 1.0 },
};
let omen = null; // the playing omen voice
let duck = 1; // music level multiplier: the soundtrack sinks under the omen
// Low-hull alarm: three sweeps of a siren, looped, sped up as the hull gets closer to zero.
const ALARM = { src: '/audio/alarm.wav', base: 0.32 };
let alarm = null;
let alarmId = null;
let alarmOn = false;
const voices = {};
// The ship's engine: a 30 s loop of a cockpit-ambience rumble (saturated so it carries on
// small speakers) layered with a synthesised thruster hiss. Its
// playback rate follows flight speed, so it rises in pitch and tempo as you speed up.
// (WAV rather than mp3/aac: compressed formats pad the ends and click when looped.)
const ENGINE = { src: '/audio/engine.wav', base: 0.19 };
let engine = null;
let engineId = null;
let engineLevel = 0;
let engineRate = 1;
let engineFading = false;
let current = null;
let vol = { master: 0.8, music: 0.55, sfx: 0.75 };
const lastPlayed = {};

// ---------- tiny synth helpers ----------
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function render(duration, fn, seed = 1) {
  const n = Math.floor(duration * RATE);
  const out = new Float32Array(n);
  const rand = rng(seed);
  const state = {};
  for (let i = 0; i < n; i++) out[i] = fn(i / RATE, i, rand, state, duration);
  return out;
}

function toWavUrl(samples) {
  const n = samples.length;
  const buf = new ArrayBuffer(44 + n * 2);
  const v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, RATE, true); v.setUint32(28, RATE * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, n * 2, true);
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(samples[i]));
  const g = peak > 0.98 ? 0.98 / peak : 1;
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, samples[i] * g)) * 32767, true);
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }));
}

const env = (t, a, d) => (t < a ? t / a : Math.exp(-(t - a) / d));
const lp = (st, key, x, k) => (st[key] = (st[key] || 0) + (x - (st[key] || 0)) * k);

// ---------- sound designs ----------
const designs = {
  laser: () => render(0.16, (t, i, r, s) => {
    s.ph = (s.ph || 0) + (1500 * Math.exp(-t * 22) + 260) / RATE;
    const sq = (s.ph % 1) < 0.5 ? 1 : -1;
    return lp(s, 'a', sq * 0.5 + Math.sin(s.ph * 6.283) * 0.5, 0.35) * env(t, 0.002, 0.045) * 0.55;
  }, 2),
  enemyShot: () => render(0.22, (t, i, r, s) => {
    s.ph = (s.ph || 0) + (520 * Math.exp(-t * 9) + 140) / RATE;
    const saw = (s.ph % 1) * 2 - 1;
    return lp(s, 'a', saw, 0.25) * env(t, 0.004, 0.07) * 0.45;
  }, 3),
  // Enemy wind-up: a rising, trembling whine that ends right as the shot leaves.
  charge: () => render(0.5, (t, i, r, s) => {
    const k = t / 0.5;
    s.ph = (s.ph || 0) + (340 + 1250 * k * k) / RATE;
    const trem = 0.6 + 0.4 * Math.sin(t * 6.283 * (18 + 30 * k));
    const a = Math.min(1, t / 0.06) * Math.min(1, (0.5 - t) / 0.03) * (0.35 + 0.65 * k);
    return (Math.sin(s.ph * 6.283) * 0.55 + Math.sin(s.ph * 6.283 * 2.01) * 0.2 + lp(s, 'n', r() * 2 - 1, 0.2) * 0.12 * k) * trem * a * 0.6;
  }, 18),
  // Elite wind-up: a deep growl that climbs into a hot hum.
  bossCharge: () => render(0.95, (t, i, r, s) => {
    const k = t / 0.95;
    s.ph = (s.ph || 0) + (70 + 260 * k * k) / RATE;
    const saw = (s.ph % 1) * 2 - 1;
    const body = lp(s, 'b', saw, 0.12 + 0.3 * k);
    const hum = Math.sin(s.ph * 6.283 * 3) * 0.25 * k;
    const a = Math.min(1, t / 0.1) * Math.min(1, (0.95 - t) / 0.05) * (0.4 + 0.6 * k);
    return (body * 0.7 + hum) * a * 0.8;
  }, 19),
  hit: () => render(0.07, (t, i, r, s) => lp(s, 'a', r() * 2 - 1, 0.6) * env(t, 0.001, 0.015) * 0.5 + Math.sin(t * 2400 * 6.283) * env(t, 0.001, 0.02) * 0.3, 4),
  explosionSmall: () => render(0.7, (t, i, r, s) => {
    const n = r() * 2 - 1;
    const k = 0.05 + 0.3 * Math.exp(-t * 8);
    return lp(s, 'a', n, k) * env(t, 0.003, 0.16) * 1.1 + Math.sin(t * 6.283 * (70 - t * 40)) * env(t, 0.002, 0.12) * 0.5;
  }, 5),
  explosionBig: () => render(1.5, (t, i, r, s) => {
    const n = r() * 2 - 1;
    const k = 0.03 + 0.25 * Math.exp(-t * 5);
    const crackle = r() > 0.995 - t * 0.004 ? (r() * 2 - 1) * Math.exp(-t * 3) : 0;
    return lp(s, 'a', n, k) * env(t, 0.004, 0.38) * 1.2 + Math.sin(t * 6.283 * (55 - t * 25)) * env(t, 0.003, 0.35) * 0.8 + crackle * 0.4;
  }, 6),
  playerHit: () => render(0.42, (t, i, r, s) => {
    const n = r() * 2 - 1;
    return lp(s, 'a', n, 0.2) * env(t, 0.002, 0.08) * 0.9 + Math.sin(t * 6.283 * 90) * env(t, 0.002, 0.14) * 0.8 + Math.sign(Math.sin(t * 6.283 * 180)) * env(t, 0.002, 0.05) * 0.2;
  }, 7),
  shieldHit: () => render(0.38, (t, i, r, s) => {
    const f = 880 + Math.sin(t * 6.283 * 32) * 120;
    s.ph = (s.ph || 0) + f / RATE;
    return (Math.sin(s.ph * 6.283) * 0.5 + Math.sin(s.ph * 6.283 * 1.5) * 0.25) * env(t, 0.003, 0.1) * 0.55 + lp(s, 'n', r() * 2 - 1, 0.5) * env(t, 0.001, 0.02) * 0.3;
  }, 8),
  boost: () => render(0.9, (t, i, r, s) => {
    const k = 0.02 + 0.25 * Math.min(1, t / 0.5);
    return lp(s, 'a', r() * 2 - 1, k) * Math.sin(Math.min(1, t / 0.9) * Math.PI) * 0.8 + Math.sin(t * 6.283 * (60 + t * 90)) * env(t, 0.1, 0.4) * 0.35;
  }, 9),
  nova: () => render(2.2, (t, i, r, s) => {
    s.ph = (s.ph || 0) + (40 + 600 * Math.exp(-t * 2.5)) / RATE;
    const tone = Math.sin(s.ph * 6.283) * 0.6 + Math.sin(s.ph * 6.283 * 2.01) * 0.25;
    const k = 0.02 + 0.3 * Math.exp(-t * 2);
    return tone * env(t, 0.02, 0.6) + lp(s, 'a', r() * 2 - 1, k) * env(t, 0.01, 0.5) * 0.9;
  }, 10),
  powerup: () => render(0.5, (t) => {
    const notes = [659, 880, 1175, 1568];
    const idx = Math.min(3, Math.floor(t / 0.07));
    const lt = t - idx * 0.07;
    return Math.sin(t * 6.283 * notes[idx]) * env(lt, 0.003, 0.09) * 0.45 + Math.sin(t * 6.283 * notes[idx] * 2) * env(lt, 0.003, 0.05) * 0.12;
  }, 11),
  waveComplete: () => render(1.6, (t) => {
    const notes = [392, 523, 659, 784, 1046];
    let v = 0;
    notes.forEach((f, k) => {
      const lt = t - k * 0.11;
      if (lt > 0) v += (Math.sin(lt * 6.283 * f) + Math.sin(lt * 6.283 * f * 1.003) * 0.6) * env(lt, 0.01, 0.5) * 0.16;
    });
    return v;
  }, 12),
  bossWarn: () => render(2.4, (t) => {
    const seg = Math.floor(t / 0.4) % 2;
    const f = seg ? 330 : 247;
    const gate = (t % 0.4) < 0.34 ? 1 : 0;
    return (Math.sign(Math.sin(t * 6.283 * f)) * 0.25 + Math.sin(t * 6.283 * f * 0.5) * 0.4) * gate * Math.min(1, (2.4 - t) * 3) * 0.6;
  }, 13),
  gameOver: () => render(3.2, (t, i, r, s) => {
    const f = 220 * Math.pow(0.5, t / 1.6);
    s.ph = (s.ph || 0) + f / RATE;
    s.ph2 = (s.ph2 || 0) + (f * 1.5) / RATE;
    return (Math.sin(s.ph * 6.283) * 0.5 + Math.sin(s.ph2 * 6.283) * 0.3) * env(t, 0.05, 1.3) * 0.7;
  }, 14),
  uiHover: () => render(0.06, (t) => Math.sin(t * 6.283 * 2200) * env(t, 0.001, 0.015) * 0.18, 15),
  uiClick: () => render(0.16, (t) => (Math.sin(t * 6.283 * 1320) * 0.4 + Math.sin(t * 6.283 * 660) * 0.3) * env(t, 0.002, 0.045) * 0.6, 16),
  // distant whale-like call for the space creatures: a slow falling moan with vibrato
  creatureCall: () => render(2.8, (t, i, r, s) => {
    const f = 150 - 55 * Math.min(1, t / 2.2) + Math.sin(t * 5.5) * 3;
    s.ph = (s.ph || 0) + f / RATE;
    s.ph2 = (s.ph2 || 0) + (f * 2.72) / RATE;
    const body = Math.sin(s.ph * 6.283) * 0.6 + Math.sin(s.ph * 6.283 * 2) * 0.2 + Math.sin(s.ph2 * 6.283) * 0.14;
    const swell = Math.min(1, t / 0.5) * Math.max(0, 1 - Math.max(0, t - 1.6) / 1.2);
    return (body + lp(s, 'a', r() * 2 - 1, 0.03) * 0.25) * swell * 0.55;
  }, 19),
  comboUp: () => render(0.42, (t) => {
    const f = t < 0.06 ? 988 : 1480;
    const lt = t < 0.06 ? t : t - 0.06;
    return (Math.sin(t * 6.283 * f) * 0.5 + Math.sin(t * 6.283 * f * 2.0) * 0.14 + Math.sin(t * 6.283 * f * 1.5) * 0.12) * env(lt, 0.002, t < 0.06 ? 0.04 : 0.16) * 0.55;
  }, 18),
  lock: () => render(0.18, (t) => Math.sin(t * 6.283 * (t < 0.07 ? 1600 : 2100)) * env(t % 0.07, 0.002, 0.03) * 0.3, 17),
};

const POOL = { charge: 6, laser: 12, enemyShot: 10, alienHum: 6, hit: 8, explosionSmall: 10, explosionBig: 8, shieldHit: 4, playerHit: 4 };
const BASE = {
  laser: 0.6, enemyShot: 0.38, alienHum: 0.5, hit: 0.35, explosionSmall: 0.7, explosionBig: 0.95, playerHit: 0.75,
  shieldHit: 0.55, boost: 0.5, nova: 0.9, powerup: 0.6, waveComplete: 0.6, bossWarn: 0.8, gameOver: 0.75,
  uiHover: 0.35, uiClick: 0.45, lock: 0.5, comboUp: 0.5, creatureCall: 0.32, charge: 0.2, bossCharge: 0.55,
};
const MIN_GAP = { charge: 0.09, laser: 0.035, enemyShot: 0.05, hit: 0.03, explosionSmall: 0.04 };

// Ramps the soundtrack toward its target volume. A target of 0 pauses it outright, so
// with Music (or Master) at 0 nothing plays at all.
function rampMusic(ms) {
  if (!track) return;
  clearInterval(fadeTimer);
  const target = audio.musicTarget();
  if (target > 0.0005 && track.paused) track.play().catch(() => {});
  const from = track.volume;
  const t0 = performance.now();
  const step = () => {
    const k = ms <= 0 ? 1 : Math.min(1, (performance.now() - t0) / ms);
    track.volume = Math.max(0, Math.min(1, from + (target - from) * k));
    if (k >= 1) {
      clearInterval(fadeTimer);
      fadeTimer = null;
      if (target <= 0.0005) track.pause();
    }
  };
  step();
  fadeTimer = setInterval(step, 30);
}

// Ambient layers: tense tracks that drift in over the soundtrack now and then during a
// run (never replacing it). One at a time, picked at random (never the same one twice in a
// row), faded in and out, and following the Music slider. len = the useful length in seconds.
const LAYERS = [
  { src: '/audio/layers/suspense-drone.mp3', len: 39, gain: 0.7 },
  { src: '/audio/layers/danger-situation.mp3', len: 16.9, gain: 0.75 },
  { src: '/audio/layers/space-danger.m4a', len: 17, gain: 0.85 },
];
const LAYER_FIRST = [25, 50]; // seconds into a run before the first one
const LAYER_GAP = [40, 90]; // seconds of plain soundtrack between layers
const LAYER_FADE = 3;
let layer = null; // { el, def, t0, idx }
let lastLayer = -1;
let nextLayerAt = null;
let layerLevel = 1; // eases to 0 when leaving a run so the layer fades rather than cuts
const rnd = (a, b) => a + Math.random() * (b - a);
function stopLayer() {
  if (!layer) return;
  layer.el.pause();
  layer.el.src = '';
  layer = null;
}
function layerTick() {
  const now = performance.now() / 1000;
  const inRun = current === 'game' && audio.musicTarget() > 0.0005 && !document.hidden && !omen;
  layerLevel += ((inRun ? 1 : 0) - layerLevel) * 0.08;
  if (!inRun) {
    nextLayerAt = null;
    if (layer && layerLevel < 0.02) stopLayer();
  } else if (nextLayerAt === null) {
    nextLayerAt = now + rnd(...(layer ? LAYER_GAP : LAYER_FIRST));
  }
  if (inRun && !layer && now >= nextLayerAt) {
    let idx = Math.floor(Math.random() * LAYERS.length);
    if (idx === lastLayer) idx = (idx + 1) % LAYERS.length;
    lastLayer = idx;
    const el = new Audio(LAYERS[idx].src);
    el.volume = 0;
    el.play().catch(() => {});
    layer = { el, def: LAYERS[idx], t0: now };
  }
  if (!layer) return;
  const t = now - layer.t0;
  if (t >= layer.def.len || layer.el.ended) {
    stopLayer();
    nextLayerAt = now + rnd(...LAYER_GAP);
    return;
  }
  const env = Math.min(1, t / LAYER_FADE, (layer.def.len - t) / LAYER_FADE);
  // musicTarget already carries Master x Music; layers sit a touch under the soundtrack
  const v = audio.musicTarget() * 1.6 * layer.def.gain * Math.max(0, env) * layerLevel;
  layer.el.volume = Math.max(0, Math.min(1, v));
}

export const audio = {
  init() {
    if (ready) return;
    ready = true;
    // every synthesised design, plus recorded sounds that have no synth version
    for (const name of new Set([...Object.keys(designs), ...Object.keys(FILE_SOUNDS)])) {
      const src = FILE_SOUNDS[name] ? [FILE_SOUNDS[name]] : [toWavUrl(designs[name]())];
      const format = FILE_SOUNDS[name] ? FILE_SOUNDS[name].split('.').pop() : 'wav';
      sounds[name] = new Howl({ src, format: [format], loop: LOOPING.has(name), pool: POOL[name] || 3, volume: BASE[name] });
    }
    engine = new Howl({ src: [ENGINE.src], format: ['wav'], loop: true, volume: 0 });
    for (const [name, v] of Object.entries(VOICES)) voices[name] = new Howl({ src: [v.src], format: [v.format || 'mp3'], pool: 2, volume: 0 });
    alarm = new Howl({ src: [ALARM.src], format: ['wav'], loop: true, volume: 0 });
    // Streamed rather than decoded whole into memory.
    track = new Audio(SOUNDTRACK);
    track.loop = true;
    track.preload = 'auto';
    track.volume = 0;
    audio.setVolumes(vol);
    if (current) audio.playMusic(current);
    setInterval(layerTick, 100);
  },

  get ready() {
    return ready;
  },

  setVolumes({ master, music: m, sfx }) {
    vol = { master, music: m, sfx };
    Howler.volume(master);
    rampMusic(120); // follow the sliders almost immediately
  },

  // One soundtrack plays continuously across menu and game, a little quieter in menus.
  // Master applies too, since the element is outside Howler's global volume.
  musicTarget() {
    if (!current) return 0;
    return Math.min(1, vol.master * 0.5 * vol.music * (current === 'game' ? 1 : 0.75) * duck);
  },

  play(name, { volume = 1, rate, pan } = {}) {
    if (!ready || !sounds[name]) return;
    const now = performance.now() / 1000;
    if (MIN_GAP[name] && now - (lastPlayed[name] || 0) < MIN_GAP[name]) return;
    lastPlayed[name] = now;
    const s = sounds[name];
    const id = s.play();
    s.volume(BASE[name] * vol.sfx * volume, id);
    s.rate((rate ?? 0.92 + Math.random() * 0.16) * (PITCH[name] ?? 1), id);
    if (pan) s.stereo(Math.max(-1, Math.min(1, pan)), id);
  },

  // Start a voice: fades in over fadeIn ms from `offset` seconds into the file, panned
  // -1 (left) .. 1 (right). Returns a handle for fadeVoice / pauseVoice, or null.
  startVoice(name, { offset = 0, fadeIn = 1500, pan = 0, volume = 1, rate = 1 } = {}) {
    const h = voices[name];
    if (!ready || !h) return null;
    const id = h.play();
    h.rate(rate, id);
    const target = VOICES[name].base * vol.sfx * volume;
    h.seek(offset, id);
    h.stereo(pan, id);
    h.volume(0, id);
    h.fade(0, target, fadeIn, id);
    return { name, id };
  },
  // Fade a voice out over ms, then stop it.
  fadeVoice(v, ms = 2500) {
    const h = v && voices[v.name];
    if (!h || !h.playing(v.id)) { if (h) h.stop(v.id); return; }
    h.fade(h.volume(v.id), 0, ms, v.id);
    h.once('fade', () => h.stop(v.id), v.id);
  },
  tuneVoice(v, { rate, pan }) {
    const h = v && voices[v.name];
    if (!h || !h.playing(v.id)) return;
    if (rate !== undefined) h.rate(rate, v.id);
    if (pan !== undefined) h.stereo(pan, v.id);
  },
  pauseVoice(v, paused) {
    const h = v && voices[v.name];
    if (!h) return;
    if (paused) { if (h.playing(v.id)) h.pause(v.id); } else if (!h.playing(v.id) && h.seek(v.id) > 0) h.play(v.id);
  },
  stopVoice(v) {
    const h = v && voices[v.name];
    if (h) h.stop(v.id);
  },

  // Elite approach: the omen swells in and the soundtrack sinks beneath it.
  omenStart() {
    if (!ready) return;
    if (omen) audio.stopVoice(omen);
    omen = audio.startVoice('bossOmen', { fadeIn: 1200, rate: 1 });
    duck = 0.3;
    rampMusic(2500);
  },
  // Let it go (when the fight starts, the player dies, or the run ends): fade it and bring
  // the soundtrack back up.
  omenStop(ms = 3500) {
    if (omen) { if (ms > 0) audio.fadeVoice(omen, ms); else audio.stopVoice(omen); }
    omen = null;
    if (duck !== 1) { duck = 1; rampMusic(Math.max(ms, 400) + 1500); }
  },
  omenPause(paused) {
    if (omen) audio.pauseVoice(omen, paused);
  },

  // Engine hum. setEngine(rate, level) each frame while flying (level 0..~1.2 scales its
  // loudness); engineOff(ms) fades it out and pauses it (menus, pause, game over).
  setEngine(rate, level = 1) {
    if (!ready || !engine) return;
    engineFading = false; // a volume() call below also cancels any fade-out in progress
    if (engineId === null || !engine.playing(engineId)) {
      if (engineId === null) { engineId = engine.play(); engine.seek(Math.random() * 28, engineId); }
      else engine.play(engineId);
      engine.volume(0, engineId);
      engineLevel = 0;
      engineRate = 0;
    }
    if (Math.abs(rate - engineRate) > 0.003) { engineRate = rate; engine.rate(rate, engineId); }
    // ease the loudness so starts and boosts swell in rather than jump
    engineLevel += (level - engineLevel) * 0.08;
    engine.volume(ENGINE.base * vol.sfx * engineLevel, engineId);
  },
  engineOff(ms = 400) {
    if (engineFading || !engine || engineId === null || !engine.playing(engineId)) return;
    const id = engineId;
    engineFading = true;
    engineLevel = 0;
    engine.fade(engine.volume(id), 0, ms, id);
    engine.once('fade', () => { if (engineFading) { engineFading = false; engine.pause(id); } }, id);
  },

  // Tracked effect: a recorded sound whose volume, pitch and pan are steered every frame,
  // so a ship's hum can start faint and far away and swell as it closes in.
  startTracked(name, { volume = 0, rate = 1, pan = 0 } = {}) {
    const s = sounds[name];
    if (!ready || !s) return null;
    const id = s.play();
    s.volume(BASE[name] * vol.sfx * volume, id);
    s.rate(rate * (PITCH[name] ?? 1), id);
    s.stereo(Math.max(-1, Math.min(1, pan)), id);
    return { name, id };
  },
  tuneTracked(h, { volume, rate, pan }) {
    const s = h && sounds[h.name];
    if (!s || !s.playing(h.id)) return false;
    if (volume !== undefined) s.volume(BASE[h.name] * vol.sfx * volume, h.id);
    if (rate !== undefined) s.rate(rate * (PITCH[h.name] ?? 1), h.id);
    if (pan !== undefined) s.stereo(Math.max(-1, Math.min(1, pan)), h.id);
    return true;
  },
  stopTracked(h, ms = 300) {
    const s = h && sounds[h.name];
    if (!s) return;
    if (!s.playing(h.id)) { s.stop(h.id); return; }
    s.fade(s.volume(h.id), 0, ms, h.id);
    s.once('fade', () => s.stop(h.id), h.id);
  },
  // pause / resume every copy of a looping sound (the game paused, the upgrade screen)
  pauseAll(name, paused) {
    const s = sounds[name];
    if (!s) return;
    for (const x of s._sounds) {
      if (paused && !x._paused) { s.pause(x._id); x._heldByPause = true; }
      else if (!paused && x._heldByPause) { x._heldByPause = false; s.play(x._id); }
    }
  },
  stopAll(name) {
    const s = sounds[name];
    if (s) { s.stop(); for (const x of s._sounds) x._heldByPause = false; }
  },

  // Low-hull alarm: setAlarm(true, rate) each frame while it should sound, false to stop.
  setAlarm(on, rate = 1) {
    if (!ready || !alarm) return;
    if (on) {
      if (!alarmOn) {
        alarmOn = true;
        if (alarmId === null) alarmId = alarm.play(); else { alarm.seek(0, alarmId); alarm.play(alarmId); }
        alarm.fade(0, ALARM.base * vol.sfx, 250, alarmId);
      }
      alarm.rate(rate, alarmId);
    } else if (alarmOn) {
      alarmOn = false;
      const id = alarmId;
      alarm.fade(alarm.volume(id), 0, 450, id);
      alarm.once('fade', () => { if (!alarmOn) alarm.pause(id); }, id);
    }
  },

  playMusic(name) {
    if (current === name && track && !track.paused) return;
    current = name;
    rampMusic(1500); // no-op until init() runs after the first user interaction
  },
};
