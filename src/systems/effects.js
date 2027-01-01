// Pooled visual effects: GPU-friendly particle buffer, shockwave rings, flashes,
// floating score text and camera trauma. The simulation writes here; render components read.
import * as THREE from 'three';

export const MAX_PARTICLES = 6000;

export const particles = {
  count: MAX_PARTICLES,
  limit: MAX_PARTICLES, // reduced by graphics quality
  pos: new Float32Array(MAX_PARTICLES * 3),
  vel: new Float32Array(MAX_PARTICLES * 3),
  col: new Float32Array(MAX_PARTICLES * 3),
  size: new Float32Array(MAX_PARTICLES),
  life: new Float32Array(MAX_PARTICLES), // remaining
  maxLife: new Float32Array(MAX_PARTICLES),
  alpha: new Float32Array(MAX_PARTICLES),
  drag: new Float32Array(MAX_PARTICLES),
  cursor: 0,
};

// Velocity-stretched sparks (drawn as camera-facing ribbons along their motion).
export const MAX_STREAKS = 2000;
export const streaks = {
  limit: MAX_STREAKS,
  pos: new Float32Array(MAX_STREAKS * 3),
  vel: new Float32Array(MAX_STREAKS * 3),
  col: new Float32Array(MAX_STREAKS * 3),
  width: new Float32Array(MAX_STREAKS),
  life: new Float32Array(MAX_STREAKS),
  maxLife: new Float32Array(MAX_STREAKS),
  alpha: new Float32Array(MAX_STREAKS),
  drag: new Float32Array(MAX_STREAKS),
  cursor: 0,
};

// Tumbling solid debris (rock fragments, hull plates). kind: 0 rock, 1 ice, 2 ore, 3 metal.
export const chunks = []; // { x,y,z, vx,vy,vz, rx,ry,rz, wx,wy,wz, sx,sy,sz, t, life, kind }
export const chunkCfg = { limit: 120 };

const tmpColor = new THREE.Color();

export function emit(x, y, z, vx, vy, vz, color, size, life, drag = 1.5) {
  const p = particles;
  const i = p.cursor;
  p.cursor = (p.cursor + 1) % p.limit;
  const i3 = i * 3;
  p.pos[i3] = x; p.pos[i3 + 1] = y; p.pos[i3 + 2] = z;
  p.vel[i3] = vx; p.vel[i3 + 1] = vy; p.vel[i3 + 2] = vz;
  tmpColor.set(color);
  p.col[i3] = tmpColor.r; p.col[i3 + 1] = tmpColor.g; p.col[i3 + 2] = tmpColor.b;
  p.size[i] = size;
  p.life[i] = life;
  p.maxLife[i] = life;
  p.drag[i] = drag;
}

const rand = (a, b) => a + Math.random() * (b - a);

export function emitStreak(x, y, z, vx, vy, vz, color, width, life, drag = 2.4) {
  const s = streaks;
  const i = s.cursor;
  s.cursor = (s.cursor + 1) % s.limit;
  const i3 = i * 3;
  s.pos[i3] = x; s.pos[i3 + 1] = y; s.pos[i3 + 2] = z;
  s.vel[i3] = vx; s.vel[i3 + 1] = vy; s.vel[i3 + 2] = vz;
  tmpColor.set(color);
  s.col[i3] = tmpColor.r; s.col[i3 + 1] = tmpColor.g; s.col[i3 + 2] = tmpColor.b;
  s.width[i] = width;
  s.life[i] = life;
  s.maxLife[i] = life;
  s.drag[i] = drag;
}

function streakBurst(x, y, z, n, speed, colors, width, life, carry = [0, 0, 0], drag = 2.4) {
  for (let k = 0; k < n; k++) {
    const u = Math.random() * 2 - 1;
    const th = Math.random() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    const s = speed * (0.35 + Math.random() * 0.65);
    emitStreak(x, y, z, r * Math.cos(th) * s + carry[0], r * Math.sin(th) * s + carry[1], u * s + carry[2],
      colors[(Math.random() * colors.length) | 0], width * rand(0.6, 1.2), life * rand(0.6, 1.2), drag);
  }
}

export function debrisChunks(x, y, z, n, speed, size, carry = [0, 0, 0], kind = 0) {
  for (let k = 0; k < n; k++) {
    const u = Math.random() * 2 - 1;
    const th = Math.random() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    const s = speed * (0.3 + Math.random() * 0.7);
    const sz = size * rand(0.4, 1.1);
    chunks.push({
      x, y, z,
      vx: r * Math.cos(th) * s + carry[0], vy: r * Math.sin(th) * s + carry[1], vz: u * s + carry[2],
      rx: Math.random() * 6.28, ry: Math.random() * 6.28, rz: Math.random() * 6.28,
      wx: rand(-5, 5), wy: rand(-5, 5), wz: rand(-5, 5),
      sx: sz * rand(0.7, 1.3), sy: sz * rand(0.4, 0.9), sz: sz * rand(0.7, 1.4),
      t: 0, life: rand(1.6, 2.8), kind,
    });
  }
  while (chunks.length > chunkCfg.limit) chunks.shift();
}

function burst(x, y, z, n, speed, colors, size, life, carry = [0, 0, 0], drag = 1.6) {
  for (let k = 0; k < n; k++) {
    const u = Math.random() * 2 - 1;
    const th = Math.random() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    const s = speed * (0.25 + Math.random() * 0.75);
    emit(x, y, z, r * Math.cos(th) * s + carry[0], r * Math.sin(th) * s + carry[1], u * s + carry[2],
      colors[(Math.random() * colors.length) | 0], size * rand(0.6, 1.3), life * rand(0.6, 1.2), drag);
  }
}

export const PALETTE = {
  fire: ['#ffd27a', '#ff9a3c', '#ff5a1f', '#ffe9b0'],
  enemy: ['#ff6a3a', '#ff2e4d', '#ffb45a', '#ffd9a0'],
  cyan: ['#7fe8ff', '#33c6ff', '#d8f7ff'],
  rock: ['#8a7b6c', '#5e544b', '#b5a28c'],
  nova: ['#9ff3ff', '#5bc8ff', '#ffffff', '#8f7bff'],
  green: ['#8dffb5', '#3cff8a'],
};

// ----- rings, flashes, floating text, camera -----
export const rings = []; // { x,y,z, r, maxR, t, life, color, thick, axis }
export const flashes = []; // { x,y,z, t, life, intensity, color, size }
export const floaters = []; // { x,y,rz, text, color, t, life, big } — z is relative to the player
export const fireballs = []; // { x,y,z, vx,vy,vz, size, t, life, seed, smoke }
export const camFx = { trauma: 0, kick: 0, fovPunch: 0 };
export const screenFx = { damage: 0, shield: 0, hitmarker: 0, crit: false, nova: 0 };

export function ring(x, y, z, maxR, life, color, thick = 0.15, facing = 'camera') {
  rings.push({ x, y, z, r: 0, maxR, t: 0, life, color, thick, facing });
  if (rings.length > 24) rings.shift();
}

export function flash(x, y, z, intensity, color, size = 10, life = 0.35) {
  flashes.push({ x, y, z, t: 0, life, intensity, color, size });
  if (flashes.length > 16) flashes.shift();
}

export function floatText(x, y, z, text, color = '#ffffff', big = false) {
  floaters.push({ x, y, z, text, color, t: 0, life: big ? 1.6 : 1.1, big });
  if (floaters.length > 20) floaters.shift();
}

// Hitstop: freeze the simulation for a few frames on heavy impacts. The camera keeps
// shaking during the freeze, which is what sells the weight of the hit.
export const timeFx = { stop: 0, lastAt: -1 };
export function hitstop(seconds, gap = 0.14) {
  const now = performance.now() / 1000;
  if (seconds < 0.1 && now - timeFx.lastAt < gap) return;
  timeFx.lastAt = now;
  timeFx.stop = Math.max(timeFx.stop, seconds);
}

export function shake(amount) {
  camFx.trauma = Math.min(1, camFx.trauma + amount);
}

export function fireball(x, y, z, size, life, carry = [0, 0, 0], smoke = false) {
  fireballs.push({ x, y, z, vx: carry[0], vy: carry[1], vz: carry[2], size, t: 0, life, seed: Math.random() * 100, smoke });
  if (fireballs.length > 40) fireballs.shift();
}

export function explosion(x, y, z, scale = 1, kind = 'fire', carry) {
  const pal = PALETTE[kind] || PALETTE.fire;
  const c = carry || [0, 0, 0];
  fireball(x, y, z, 7 * scale, 0.7 + 0.15 * scale, c);
  if (scale > 1.2) fireball(x + rand(-1, 1) * scale, y + rand(-1, 1) * scale, z, 5 * scale, 0.9, c);
  fireball(x, y, z, 9 * scale, 1.5 + 0.3 * scale, [c[0] * 0.9, c[1] * 0.9 + 1.5, c[2] * 0.9], true);
  burst(x, y, z, Math.round(40 * scale), 26 * scale, pal, 2.4 * scale, 0.9, carry, 1.8);
  streakBurst(x, y, z, Math.round(26 * scale), 75 * scale, ['#ffffff', '#ffe9c0', '#ffc070'], 0.16 * scale, 0.55, carry, 2.4);
  debrisChunks(x, y, z, Math.round(5 * scale), 16 * scale, 0.45 * scale, carry, 3);
  burst(x, y, z, Math.round(14 * scale), 9 * scale, ['#3a3430', '#26211e', '#4d4038'], 3.4 * scale, 1.6, carry, 0.8);
  flash(x, y, z, 6 * scale, kind === 'enemy' ? '#ff7a45' : '#ffb070', 9 * scale, 0.32 + 0.1 * scale);
  ring(x, y, z, 9 * scale, 0.55, kind === 'enemy' ? '#ff8a50' : '#ffc890', 0.12);
}

const ROCK_DUST = [PALETTE.rock, ['#bfe6ff', '#7cc4ec', '#e8f6ff'], ['#7a6a5e', '#4d443d', '#ffb347']];
const ROCK_SPARK = [PALETTE.fire, ['#d8f4ff', '#8fdcff', '#ffffff'], ['#ffb347', '#ff8a2a', '#ffe0a0']];

export function rockBurst(x, y, z, scale = 1, carry, kind = 0) {
  burst(x, y, z, Math.round(26 * scale), 18 * scale, ROCK_DUST[kind] || PALETTE.rock, 1.9 * scale, 1.1, carry, 1.2);
  burst(x, y, z, Math.round(6 * scale), 30 * scale, ROCK_SPARK[kind] || PALETTE.fire, 1.4 * scale, 0.45, carry, 2.2);
  streakBurst(x, y, z, Math.round(14 * scale), 42 * scale, ROCK_SPARK[kind] || PALETTE.fire, 0.12 * scale, 0.5, carry, 2.2);
  debrisChunks(x, y, z, Math.round(5 * scale), 11 * scale, 0.55 * scale, carry, kind);
  fireball(x, y, z, 5 * scale, 1.3 + 0.3 * scale, carry, true);
  if (scale > 1.5) fireball(x, y, z, 4 * scale, 0.5, carry);
  flash(x, y, z, 3 * scale, '#ffb070', 6 * scale, 0.22);
}

export function sparks(x, y, z, color, n = 8, speed = 22, carry) {
  const pal = Array.isArray(color) ? color : [color, '#ffffff'];
  burst(x, y, z, Math.ceil(n * 0.5), speed, pal, 0.9, 0.3, carry, 3);
  streakBurst(x, y, z, n, speed * 1.9, pal, 0.07, 0.32, carry, 3);
}

export function resetEffects() {
  particles.life.fill(0);
  streaks.life.fill(0);
  streaks.alpha.fill(0);
  chunks.length = 0;
  rings.length = 0;
  flashes.length = 0;
  fireballs.length = 0;
  floaters.length = 0;
  camFx.trauma = 0;
  camFx.kick = 0;
  camFx.fovPunch = 0;
  Object.assign(screenFx, { damage: 0, shield: 0, hitmarker: 0, crit: false, nova: 0 });
}

export function updateEffects(dt) {
  const p = particles;
  for (let i = 0; i < p.limit; i++) {
    if (p.life[i] <= 0) continue;
    p.life[i] -= dt;
    const i3 = i * 3;
    const d = Math.exp(-p.drag[i] * dt);
    p.vel[i3] *= d; p.vel[i3 + 1] *= d; p.vel[i3 + 2] *= d;
    p.pos[i3] += p.vel[i3] * dt;
    p.pos[i3 + 1] += p.vel[i3 + 1] * dt;
    p.pos[i3 + 2] += p.vel[i3 + 2] * dt;
  }
  const s = streaks;
  for (let i = 0; i < s.limit; i++) {
    if (s.life[i] <= 0) { s.alpha[i] = 0; continue; }
    s.life[i] -= dt;
    const i3 = i * 3;
    const d = Math.exp(-s.drag[i] * dt);
    s.vel[i3] *= d; s.vel[i3 + 1] *= d; s.vel[i3 + 2] *= d;
    s.pos[i3] += s.vel[i3] * dt;
    s.pos[i3 + 1] += s.vel[i3 + 1] * dt;
    s.pos[i3 + 2] += s.vel[i3 + 2] * dt;
    s.alpha[i] = s.life[i] > 0 ? Math.min(1, (s.life[i] / s.maxLife[i]) * 1.3) : 0;
  }
  for (let i = chunks.length - 1; i >= 0; i--) {
    const c = chunks[i];
    c.t += dt;
    if (c.t >= c.life) { chunks.splice(i, 1); continue; }
    const d = Math.exp(-0.5 * dt);
    c.vx *= d; c.vy *= d; c.vz *= d;
    c.x += c.vx * dt; c.y += c.vy * dt; c.z += c.vz * dt;
    c.rx += c.wx * dt; c.ry += c.wy * dt; c.rz += c.wz * dt;
  }
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i];
    r.t += dt;
    if (r.t >= r.life) rings.splice(i, 1);
  }
  for (let i = flashes.length - 1; i >= 0; i--) {
    flashes[i].t += dt;
    if (flashes[i].t >= flashes[i].life) flashes.splice(i, 1);
  }
  for (let i = fireballs.length - 1; i >= 0; i--) {
    const f = fireballs[i];
    f.t += dt;
    const d = Math.exp(-dt * 0.6);
    f.vx *= d; f.vy *= d; f.vz *= d;
    f.x += f.vx * dt; f.y += f.vy * dt; f.z += f.vz * dt;
    if (f.t >= f.life) fireballs.splice(i, 1);
  }
  for (let i = floaters.length - 1; i >= 0; i--) {
    floaters[i].t += dt;
    if (floaters[i].t >= floaters[i].life) floaters.splice(i, 1);
  }
  camFx.trauma = Math.max(0, camFx.trauma - dt * 1.4);
  camFx.kick *= Math.exp(-dt * 14);
  camFx.fovPunch *= Math.exp(-dt * 4);
  screenFx.damage = Math.max(0, screenFx.damage - dt * 2.2);
  screenFx.shield = Math.max(0, screenFx.shield - dt * 2.8);
  screenFx.hitmarker = Math.max(0, screenFx.hitmarker - dt * 6);
  screenFx.nova = Math.max(0, screenFx.nova - dt * 1.5);
}

export function shiftEffects(dz) {
  const p = particles;
  for (let i = 0; i < p.limit; i++) p.pos[i * 3 + 2] += dz;
  rings.forEach((r) => (r.z += dz));
  flashes.forEach((f) => (f.z += dz));
  fireballs.forEach((f) => (f.z += dz));
  for (let i = 0; i < streaks.limit; i++) streaks.pos[i * 3 + 2] += dz;
  chunks.forEach((c) => (c.z += dz));
}
