import { world } from './world';
import { ASTEROID, BOUNDS, ENEMY, ELITE, POWERUP } from '../config/gameConfig';
import { prdRoll } from './fairRandom';
import { audio } from './AudioSystem';
import { useGameStore } from '../store/gameStore';

export const SLOT_COUNT = 10;
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];

export function spawnAsteroid(size, opts = {}) {
  const P = world.player.pos;
  const cfg = ASTEROID[size];
  const r = opts.r ?? rand(cfg.radius[0], cfg.radius[1]);
  const aimed = Math.random() < 0.4;
  const x = opts.x ?? (aimed ? P.x + rand(-9, 9) : rand(-BOUNDS.x - 12, BOUNDS.x + 12));
  const y = opts.y ?? (aimed ? P.y + rand(-6, 6) : rand(-BOUNDS.y - 8, BOUNDS.y + 8));
  const z = opts.z ?? P.z - ASTEROID.spawnDistance - rand(0, 80);
  // Asteroids are the boost fuel source, so they toughen much more slowly than enemies.
  const hp = cfg.hp * (size === 'large' ? r / 5 : 1) * (1 + (world.diff.hp - 1) * 0.4);
  const a = {
    size, r, x, y, z,
    vx: opts.vx ?? rand(-3, 3),
    vy: opts.vy ?? rand(-2, 2),
    vz: opts.vz ?? rand(0, 16) * world.diff.speed,
    hp, maxHp: hp,
    variant: (Math.random() * 3) | 0,
    // 0 rock, 1 ice, 2 ore (visual only)
    kind: opts.kind ?? (Math.random() < 0.7 ? 0 : Math.random() < 0.6 ? 1 : 2),
    rx: Math.random() * 6.28, ry: Math.random() * 6.28, rzRot: Math.random() * 6.28,
    wx: rand(-1, 1), wy: rand(-1, 1), wz: rand(-0.6, 0.6),
    sx: rand(0.82, 1.18), sy: rand(0.75, 1.1), sz: rand(0.85, 1.2),
    flash: 0,
    tint: rand(0.75, 1.15),
  };
  world.asteroids.push(a);
  return a;
}

export function spawnEnemy(type, mods = {}) {
  const slots = world.slots[type];
  let slot = -1;
  for (let i = 0; i < SLOT_COUNT; i++) if (!slots[i]) { slot = i; break; }
  if (slot < 0) return null;
  const cfg = ENEMY[type];
  const hp = cfg.hp * world.diff.hp * (mods.hp ?? 1);
  const e = {
    type, slot, cfg,
    x: rand(-BOUNDS.x, BOUNDS.x), y: rand(-BOUNDS.y * 0.8, BOUNDS.y * 0.8),
    rz: -ENEMY.spawnDistance - rand(0, 70),
    vx: 0, vy: 0, hp, maxHp: hp, r: cfg.radius,
    t: rand(0, 20), state: 'enter',
    hold: rand(ENEMY.holdDistance[0], ENEMY.holdDistance[1]),
    pattern: pick(['weave', 'orbit', 'strafe']),
    cx: rand(-20, 20), cy: rand(-10, 10), f1: rand(0.5, 1.1), f2: rand(0.4, 0.9), ax: rand(8, 18), ay: rand(4, 9),
    w: rand(0.5, 0.9) * (Math.random() < 0.5 ? -1 : 1), R: rand(14, 24), ph: rand(0, 6.28),
    tx: 0, ty: 0, retarget: 0,
    fireCd: rand(1.2, 2.8), burstLeft: 0, burstCd: 0,
    diveT: rand(6, 12), diving: 0,
    flash: 0, bank: 0,
    speedMul: cfg.speed * world.diff.speed * (mods.speed ?? 1),
    fireMul: world.diff.fire * (mods.fire ?? 1),
  };
  slots[slot] = e;
  world.enemies.push(e);
  // engine hum pitch (raiders a little higher); the hum itself is handed out in updateEnemies
  e.humPitch = (type === 'raider' ? 1.12 : 0.94) + rand(-0.05, 0.05);
  e.hum = null;
  e.humVol = 0;
  return e;
}

export function freeEnemySlot(e) {
  if (world.slots[e.type][e.slot] === e) world.slots[e.type][e.slot] = null;
}

export function spawnBoss() {
  const hp = ELITE.hp * world.diff.hp;
  // its own random sway: start phase, direction and rhythm, so it can open on either side
  const sway = { ph: rand(0, Math.PI * 2), ph2: rand(0, Math.PI * 2), dir: Math.random() < 0.5 ? -1 : 1, f: rand(0.26, 0.4), f2: rand(0.55, 0.85) };
  const x0 = Math.sin(sway.ph) * 22 * sway.dir + Math.sin(sway.ph2) * 6;
  world.boss = {
    x: x0, y: 3, rz: -560, vx: 0, vy: 0, sway,
    hp, maxHp: hp, r: ELITE.radius,
    t: 0, state: 'enter',
    pattern: 0, patternT: 0, shotT: 0, angle: 0,
    phase2: false, escorts: false, flash: 0, deathT: 0, nextBlast: 0,
  };
  // something huge coming in: a deep hum that grows from far away (steered in updateBoss)
  world.boss.hum = audio.startTracked('alienHum', { volume: 0.05, rate: 0.45, pan: x0 / 80 });
  // ...and the warning the moment it shows up
  const cycle = world.wave?.cycle ?? 0;
  useGameStore.getState().showBanner('WARNING', `ELITE INBOUND${cycle > 0 ? ` · THREAT LEVEL ${cycle + 1}` : ''}`, 'boss');
  audio.play('bossWarn', { rate: 1 });
  return world.boss;
}

const POWER_KINDS = Object.keys(POWERUP.weights);
// Drops lean toward what the player needs right now, with a pity timer on repairs.
function rollPowerKind() {
  const p = world.player;
  const s = world.stats;
  const hullFrac = p.hull / s.maxHull;
  const pity = world.pity;
  if (hullFrac < 0.35 && pity.sinceRepair >= 2) { pity.sinceRepair = 0; return 'repair'; }
  const w = { ...POWERUP.weights };
  w.repair *= hullFrac > 0.95 ? 0.25 : 1 + 3 * (1 - hullFrac);
  const shieldFrac = p.shield / s.maxShield;
  w.shield *= shieldFrac > 0.95 ? 0.25 : 1 + 2 * (1 - shieldFrac);
  if (p.novaCd <= 0) w.nova *= 0.15;
  const total = POWER_KINDS.reduce((a, k) => a + w[k], 0);
  let x = Math.random() * total;
  let kind = 'repair';
  for (const k of POWER_KINDS) {
    x -= w[k];
    if (x <= 0) { kind = k; break; }
  }
  pity.sinceRepair = kind === 'repair' ? 0 : pity.sinceRepair + 1;
  return kind;
}

export function spawnPowerup(x, y, rz, kind = rollPowerKind()) {
  if (world.powerups.length > 8) return;
  world.powerups.push({ kind, x, y, rz: Math.min(rz, -20), t: Math.random() * 6, life: POWERUP.life, vx: rand(-3, 3), vy: rand(-2, 2) });
}

// Pseudo-random per source, so drops arrive steadily instead of in droughts and clumps.
export function maybeDrop(chance, x, y, rz, source = 'misc') {
  if (!prdRoll(world.prd, source, chance)) return false;
  spawnPowerup(x, y, rz);
  return true;
}

// Rare bonus orb from a fighter wreck: a repair or a shield, whichever you're lower on.
export function maybeRareOrb(chance, x, y, rz) {
  if (Math.random() >= chance) return;
  const p = world.player, s = world.stats;
  const hullFrac = p.hull / s.maxHull, shieldFrac = p.shield / s.maxShield;
  const kind = hullFrac < shieldFrac || (hullFrac === shieldFrac && Math.random() < 0.5) ? 'repair' : 'shield';
  spawnPowerup(x, y, rz, kind);
}
