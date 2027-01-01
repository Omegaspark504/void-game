import { world } from './world';
import { ASTEROID, FEEL, NOVA, PLAYER, POWERUP, SCORE } from '../config/gameConfig';
import { prdRoll } from './fairRandom';
import { learn, noteRefuel } from './onboarding';
import { addKill, loseCombo } from './ScoreSystem';
import { freeEnemySlot, maybeDrop, spawnAsteroid, spawnPowerup, maybeRareOrb } from './SpawnSystem';
import { camFx, emitStreak, explosion, flash, floatText, hitstop, ring, rockBurst, screenFx, shake, sparks, emit, PALETTE } from './effects';
import { audio } from './AudioSystem';
import { useGameStore } from '../store/gameStore';

const rand = (a, b) => a + Math.random() * (b - a);
const carry = () => [0, 0, -world.player.speed * 0.85];

// Rolls critical hits (pseudo-random, so no long crit droughts) and returns final damage.
function rollDamage(base) {
  const crit = prdRoll(world.prd, 'crit', world.stats.crit);
  return { dmg: crit ? base * 2 : base, crit };
}

function registerHit(crit, x, y, z) {
  world.run.hits++;
  screenFx.hitmarker = 1;
  screenFx.crit = crit;
  audio.play('hit', { volume: crit ? 1.2 : 0.8, rate: crit ? 1.4 : 1 + Math.random() * 0.2 });
  sparks(x, y, z, crit ? ['#fff3a0', '#ffffff'] : ['#8ff0ff', '#ffffff'], crit ? 12 : 6, 24, carry());
  if (crit) floatText(x, y, z - world.player.pos.z, 'CRIT', '#ffe36a');
}

// ---------------- player ----------------
// sx, sy, srz: where the hit came from (x/y world, z relative to the player), so the
// shield can ripple from the actual impact point.
export function damagePlayer(amount, sx, sy, srz) {
  const p = world.player;
  if (!p.alive || p.invuln > 0) return;
  const P = p.pos;
  let dx = sx !== undefined ? sx - P.x : (Math.random() - 0.5) * 2;
  let dy = sy !== undefined ? sy - P.y : (Math.random() - 0.5);
  let dz = srz !== undefined ? srz : -3;
  const dl = Math.hypot(dx, dy, dz) || 1;
  dx /= dl; dy /= dl; dz /= dl;
  p.invuln = PLAYER.invulnAfterHit;
  p.lastHit = world.time;
  loseCombo(p.shield > 0);
  let rest = amount * world.diff.damage;
  if (p.shield > 0) {
    const absorbed = Math.min(p.shield, rest);
    p.shield -= absorbed;
    rest -= absorbed;
    screenFx.shield = 1;
    audio.play('shieldHit');
    p.impacts.unshift({ x: dx, y: dy, z: dz, t: world.time });
    if (p.impacts.length > 4) p.impacts.length = 4;
    sparks(P.x + dx * 3, P.y + dy * 1.6, P.z + dz * 3.4, ['#8ff4ff', '#ffffff'], 10, 16, [0, 0, -p.speed]);
    shake(0.12 + Math.min(0.25, absorbed / 40));
    if (p.shield <= 0) {
      // Shield-break grace: the hit that pops the shield never spills into the hull,
      // and a brief window follows to get clear.
      rest = 0;
      p.invuln = FEEL.shieldBreakGrace;
      p.shieldBreakT = world.time;
      ring(P.x, P.y, P.z, 11, 0.45, '#9fefff', 0.1);
      flash(P.x, P.y, P.z, 6, '#8fe8ff', 14, 0.3);
      audio.play('shieldHit', { rate: 0.6, volume: 1.2 });
    }
  }
  if (rest > 0) {
    p.hull = Math.max(0, p.hull - rest);
    p.hitFlash = 1;
    screenFx.damage = 1;
    audio.play('playerHit');
    shake(0.2 + Math.min(0.3, rest / 40));
    sparks(p.pos.x, p.pos.y, p.pos.z, ['#ffb070', '#ff5030', '#ffffff'], 18, 20, [0, 0, -p.speed]);
  }
  if (p.hull <= 0) killPlayer();
}

function killPlayer() {
  const p = world.player;
  p.alive = false;
  audio.omenStop(1500);
  world.dying = { t: 0, nextBlast: 0 };
  world.timeScale = 0.45;
  world.lockTarget = null;
  hitstop(FEEL.hitstop.death);
  explosion(p.pos.x, p.pos.y, p.pos.z, 2.6, 'fire', [0, 0, -p.speed * 0.5]);
  ring(p.pos.x, p.pos.y, p.pos.z, 30, 1.4, '#9fe8ff', 0.08);
  flash(p.pos.x, p.pos.y, p.pos.z, 14, '#ffd0a0', 30, 0.8);
  shake(1);
  audio.play('explosionBig', { rate: 0.7, volume: 1.2 });
  useGameStore.getState().setPhase('dying');
}

// ---------------- enemies ----------------
export function hitEnemy(e, base, hx, hy, hz) {
  const { dmg, crit } = rollDamage(base);
  e.hp -= dmg;
  e.flash = 0.09;
  registerHit(crit, hx, hy, hz);
  if (e.hp <= 0) killEnemy(e);
}

export function killEnemy(e, silent = false) {
  const i = world.enemies.indexOf(e);
  if (i < 0) return;
  world.enemies.splice(i, 1);
  freeEnemySlot(e);
  if (e.hum) { audio.stopTracked(e.hum, 150); e.hum = null; }
  if (world.lockTarget === e) world.lockTarget = null;
  const P = world.player.pos;
  const z = P.z + e.rz;
  explosion(e.x, e.y, z, 1.35, 'enemy', carry());
  if (silent) return;
  world.run.enemies++;
  addKill(SCORE.alienFighter, e.x, e.y, e.rz, '#ffd08a');
  audio.play('explosionBig', { volume: 0.8 });
  shake(0.18);
  camFx.fovPunch += 0.6;
  hitstop(FEEL.hitstop.fighterKill);
  const threat = world.wave?.cycle ?? 0;
  const dropped = maybeDrop(Math.min(0.6, POWERUP.dropChance.fighter * (1 + POWERUP.dropPerThreat * threat)), e.x, e.y, e.rz, 'fighter');
  if (!dropped) maybeRareOrb(POWERUP.rareOrbChance, e.x, e.y, e.rz);
  // salvage from the wreck: a little boost fuel, hull and shield
  const p = world.player;
  refuelBoost({ x: e.x, y: e.y, z, r: 2 }, PLAYER.boostPerFighter);
  if (p.alive) {
    const sv = POWERUP.salvage;
    p.hull = Math.min(world.stats.maxHull, p.hull + sv.hull + sv.perThreat * threat);
    p.shield = Math.min(world.stats.maxShield, p.shield + sv.shield + sv.perThreat * 2 * threat);
  }
}

export function hitBoss(base, hx, hy, hz) {
  const b = world.boss;
  if (!b || b.state !== 'fight') return;
  const { dmg, crit } = rollDamage(base);
  b.hp -= dmg;
  b.flash = 0.07;
  registerHit(crit, hx, hy, hz);
  if (b.hp <= 0) {
    b.hp = 0;
    b.state = 'dying';
    b.deathT = 0;
    world.eShots.length = 0;
    audio.play('explosionBig', { rate: 0.8 });
    shake(0.6);
    hitstop(FEEL.hitstop.bossKill);
  }
}

export function finishBoss() {
  const b = world.boss;
  const P = world.player.pos;
  const z = P.z + b.rz;
  explosion(b.x, b.y, z, 4.5, 'enemy', carry());
  explosion(b.x - 12, b.y, z + 3, 3, 'fire', carry());
  explosion(b.x + 12, b.y, z + 3, 3, 'fire', carry());
  ring(b.x, b.y, z, 70, 1.6, '#ff9a60', 0.06);
  ring(b.x, b.y, z, 45, 1.1, '#ffe0b0', 0.1);
  flash(b.x, b.y, z, 30, '#ffb080', 60, 1.0);
  shake(1);
  audio.play('explosionBig', { rate: 0.55, volume: 1.4 });
  audio.play('nova', { rate: 0.7, volume: 0.6 });
  world.run.enemies++;
  addKill(SCORE.elite, b.x, b.y, b.rz, '#ffb86a');
  floatText(b.x, b.y + 6, b.rz, 'ELITE DESTROYED', '#ffcf7a', true);
  for (let k = 0; k < 3; k++) spawnPowerup(b.x + rand(-8, 8), b.y + rand(-4, 4), b.rz + 10, k === 0 ? 'repair' : undefined);
  if (world.boss?.hum) audio.stopTracked(world.boss.hum, 300);
  world.boss = null;
}

// ---------------- asteroids ----------------
export function hitAsteroid(a, base, hx, hy, hz) {
  const { dmg, crit } = rollDamage(base);
  a.hp -= dmg;
  a.flash = 0.08;
  registerHit(crit, hx, hy, hz);
  if (a.hp <= 0) destroyAsteroid(a, true);
}

// Boost fuel comes from destroyed asteroids, plus a little from enemy ships (Overdrive
// upgrades raise the yield).
// Gold motes fly from the rock into the ship so the rule is shown, not told.
function refuelBoost(a, amount) {
  const p = world.player;
  if (!p?.alive || p.boost >= 100) return;
  const before = p.boost;
  p.boost = Math.min(100, p.boost + amount * (world.stats.boost || 1));
  noteRefuel(before);
  const P = p.pos;
  const n = 5 + Math.round(amount / 4);
  const dist = Math.hypot(P.x - a.x, P.y - a.y, P.z - a.z);
  for (let k = 0; k < n; k++) {
    const life = Math.min(0.8, 0.26 + dist / 520) + Math.random() * 0.14;
    const sx = a.x + rand(-a.r, a.r) * 0.6, sy = a.y + rand(-a.r, a.r) * 0.6, sz = a.z + rand(-a.r, a.r) * 0.6;
    const tz = P.z - p.speed * life + 2;
    emitStreak(sx, sy, sz, (P.x - sx) / life, (P.y - 0.3 - sy) / life, (tz - sz) / life, '#ffd25a', 0.22, life, 0);
  }
}

export function destroyAsteroid(a, byPlayer, allowSplit = true) {
  const i = world.asteroids.indexOf(a);
  if (i < 0) return;
  world.asteroids.splice(i, 1);
  const P = world.player.pos;
  const large = a.size === 'large';
  rockBurst(a.x, a.y, a.z, large ? 2.2 : 1, [a.vx, a.vy, a.vz], a.kind || 0);
  audio.play(large ? 'explosionBig' : 'explosionSmall', { volume: large ? 0.55 : 0.7 });
  if (!byPlayer) return;
  world.run.asteroids++;
  refuelBoost(a, (large ? PLAYER.boostPerLargeAsteroid : PLAYER.boostPerSmallAsteroid) * (a.kind === 2 ? PLAYER.oreFuelBonus : 1));
  addKill(large ? SCORE.largeAsteroid : SCORE.smallAsteroid, a.x, a.y, a.z - P.z, '#cfe9ff');
  if (large) { shake(0.16); hitstop(FEEL.hitstop.largeRock); }
  maybeDrop((large ? POWERUP.dropChance.large : POWERUP.dropChance.small) * (1 + POWERUP.dropPerThreat * (world.wave?.cycle ?? 0)), a.x, a.y, a.z - P.z, large ? 'large' : 'small');
  if (large && allowSplit) {
    const n = ASTEROID.large.children;
    for (let k = 0; k < n; k++) {
      const ang = (k / n) * Math.PI * 2 + Math.random();
      spawnAsteroid('small', {
        x: a.x + Math.cos(ang) * a.r * 0.5, y: a.y + Math.sin(ang) * a.r * 0.5, z: a.z,
        vx: a.vx + Math.cos(ang) * rand(7, 13), vy: a.vy + Math.sin(ang) * rand(6, 11), vz: a.vz + rand(-4, 4),
        r: rand(1.4, 2.2),
        kind: a.kind,
      });
    }
  }
}

// ---------------- special ability ----------------
export function novaBlast() {
  const p = world.player;
  if (!p.alive || p.novaCd > 0) return false;
  p.novaCd = NOVA.cooldown;
  learn('nova');
  hitstop(FEEL.hitstop.nova);
  const P = p.pos;
  // arcs: lightning jumps from the ship to everything the blast catches (filled in below)
  world.novaFx = { t: 0, life: 1.1, arcs: [], seq: (world.novaFx?.seq ?? 0) + 1 };
  // one crisp leading ring and a soft trailing one
  ring(P.x, P.y, P.z, NOVA.radius, 0.75, '#e8fbff', 0.022);
  ring(P.x, P.y, P.z, NOVA.radius * 0.8, 1.05, '#5fc8ff', 0.09);
  // core: a hard white-blue flash and a wider violet bloom that lingers
  flash(P.x, P.y, P.z, 30, '#e0f8ff', 30, 0.32);
  flash(P.x, P.y, P.z, 9, '#8f7bff', 80, 0.9);
  // plasma discharge: long thin streaks radiating out (carried along with the ship)
  for (let k = 0; k < 90; k++) {
    const th = Math.random() * Math.PI * 2;
    const ph = rand(-0.5, 0.5);
    const s = rand(95, 185);
    const dx = Math.cos(th) * Math.cos(ph), dy = Math.sin(th) * Math.cos(ph), dz = Math.sin(ph);
    emitStreak(P.x + dx * 2, P.y + dy * 2, P.z + dz * 2, dx * s, dy * s, dz * s - p.speed,
      PALETTE.nova[(Math.random() * 4) | 0], rand(0.1, 0.2), rand(0.3, 0.55), 3.4);
  }
  // a few slow embers left hanging where it went off
  for (let k = 0; k < 28; k++) {
    const th = Math.random() * Math.PI * 2;
    const s = rand(12, 38);
    emit(P.x, P.y, P.z, Math.cos(th) * s, Math.sin(th) * s, rand(-8, 8) - p.speed * 0.9, '#bff4ff', rand(0.35, 0.7), rand(0.6, 1.1), 1.8);
  }
  shake(0.7);
  camFx.fovPunch += 3;
  screenFx.nova = 1;
  audio.play('nova');

  const r2 = NOVA.radius * NOVA.radius;
  [...world.enemies].forEach((e) => {
    const dx = e.x - P.x, dy = e.y - P.y, dz = e.rz;
    if (dx * dx + dy * dy + dz * dz < r2) {
      world.novaFx.arcs.push({ x: e.x, y: e.y, rz: e.rz, w: 1 });
      e.hp -= NOVA.damage;
      e.flash = 0.15;
      if (e.hp <= 0) killEnemy(e);
    }
  });
  [...world.asteroids].forEach((a) => {
    const dx = a.x - P.x, dy = a.y - P.y, dz = a.z - P.z;
    if (dx * dx + dy * dy + dz * dz < (NOVA.radius + a.r) ** 2) {
      if (a.size === 'large' && world.novaFx.arcs.length < 6) world.novaFx.arcs.push({ x: a.x, y: a.y, rz: a.z - P.z, w: 0.6 });
      destroyAsteroid(a, true, false);
    }
  });
  const b = world.boss;
  if (b && b.state === 'fight') {
    const dx = b.x - P.x, dy = b.y - P.y, dz = b.rz;
    if (Math.sqrt(dx * dx + dy * dy + dz * dz) < NOVA.radius + b.r) {
      world.novaFx.arcs.push({ x: b.x, y: b.y, rz: b.rz, w: 1.6 });
      hitBoss(NOVA.damage, b.x, b.y, P.z + b.rz);
    }
  }
  world.eShots = world.eShots.filter((s) => {
    const dx = s.x - P.x, dy = s.y - P.y, dz = s.rz;
    return dx * dx + dy * dy + dz * dz > r2;
  });
  return true;
}

// ---------------- power-ups ----------------
export const POWER_INFO = {
  repair: { label: 'HULL REPAIR', color: '#5dff9e' },
  shield: { label: 'SHIELD RECHARGE', color: '#5cd6ff' },
  rapid: { label: 'RAPID FIRE', color: '#ffd45c' },
  multi: { label: 'MULTI SHOT', color: '#ff8cf0' },
  nova: { label: 'NOVA CHARGE', color: '#a59bff' },
};

export function collectPowerup(pu) {
  const p = world.player;
  const s = world.stats;
  switch (pu.kind) {
    case 'repair': p.hull = Math.min(s.maxHull, p.hull + s.maxHull * 0.35); break;
    case 'shield': p.shield = s.maxShield; break;
    case 'rapid': p.buffs.rapid = POWERUP.tempDuration; break;
    case 'multi': p.buffs.multi = POWERUP.tempDuration; break;
    case 'nova': p.novaCd = 0; break;
    default: break;
  }
  const info = POWER_INFO[pu.kind];
  floatText(p.pos.x, p.pos.y + 3, -8, info.label, info.color, true);
  sparks(p.pos.x, p.pos.y, p.pos.z, [info.color, '#ffffff'], 20, 18, [0, 0, -p.speed]);
  audio.play('powerup');
}
