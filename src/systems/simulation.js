// Per-frame game simulation. Called from <GameLoop/> with delta time; it never touches React.
import * as THREE from 'three';
import { world, rebase } from './world';
import { BOUNDS, ELITE, ENEMY, FEEL, NOVA, PLAYER, POWERUP, SHIPS } from '../config/gameConfig';
import { input, axis } from './input';
import { segmentSphere, sphereHit } from './CollisionSystem';
import { collectPowerup, damagePlayer, destroyAsteroid, finishBoss, hitAsteroid, hitBoss, hitEnemy, killEnemy, novaBlast } from './CombatSystem';
import { updateCombo, comboWindow } from './ScoreSystem';
import { spawnEnemy } from './SpawnSystem';
import { startWave, updateWave } from './WaveSystem';
import { camFx, emit, emitStreak, explosion, fireball, flash, hitstop, ring, shake, shiftEffects, timeFx, updateEffects } from './effects';
import { coach, learn, resetCoach, updateCoach } from './onboarding';
import { audio } from './AudioSystem';
import { applyUpgrade } from './UpgradeSystem';
import { useGameStore } from '../store/gameStore';

const MAX_HUMS = 4; // enemy engine hums playing at once
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const damp = (k, dt) => 1 - Math.exp(-k * dt);
const raycaster = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const v3 = new THREE.Vector3();

// Elite hit volumes relative to its centre (model is 36 long and nearly as wide, ~10 tall).
const BOSS_SPHERES = [[0, 0, 0, 10], [-12, 0, 2, 7], [12, 0, 2, 7], [0, 1.5, -12, 6.5], [0, 1, 12, 6]];

export function beginRun(saved) {
  timeFx.stop = 0;
  resetCoach();
  startWave(saved?.wave ?? 1);
}

export function chooseUpgrade(offer) {
  applyUpgrade(world.stats, offer, world.player);
  audio.play('powerup', { rate: 0.8 });
  if (world.wave) startWave(world.wave.n + 1);
}

// ---------------------------------------------------------------------------
export function updateSimulation(rawDt, camera, settings) {
  // Hitstop: everything holds still for a few frames (the camera keeps shaking).
  if (timeFx.stop > 0) {
    timeFx.stop -= rawDt;
    return;
  }
  const dt = rawDt * world.timeScale;
  world.time += dt;
  const p = world.player;

  if (p.alive) {
    updatePlayer(dt, settings);
    updateAim(camera);
    updateWeapons(dt);
  } else {
    updateDeath(rawDt, dt);
  }
  updateAsteroids(dt);
  updateEnemies(dt);
  updateBoss(dt);
  updatePlayerShots(dt);
  updateEnemyShots(dt);
  updatePowerups(dt);
  updateCombo(dt);
  if (p.alive) updateWave(dt);
  updateCoach(dt, settings.showControls !== false);
  updateEffects(dt);
  if (world.novaFx) {
    world.novaFx.t += dt;
    if (world.novaFx.t > world.novaFx.life) world.novaFx = null;
  }
  for (let i = 0; i < 3; i++) world.muzzle[i] = Math.max(0, world.muzzle[i] - dt * 14);

  // Keep coordinates small so float precision never degrades on long runs.
  if (p.pos.z < -4000) {
    rebase(4000);
    shiftEffects(4000);
  }

  world.hudTimer -= rawDt;
  if (world.hudTimer <= 0) {
    world.hudTimer = 0.08;
    syncHud();
  }
}

// ---------------------------------------------------------------------------
function deadzone(v) {
  const d = PLAYER.mouseDeadzone;
  if (Math.abs(v) < d) return 0;
  return (Math.sign(v) * (Math.abs(v) - d)) / (1 - d);
}

function updatePlayer(dt, settings) {
  const p = world.player;
  const s = world.stats;
  const a = axis();
  const sens = settings.sensitivity ?? 1;
  const mx = deadzone(input.mouse.x);
  const my = deadzone(input.mouse.y);

  const targetVx = (a.x * PLAYER.strafeSpeed + mx * PLAYER.steerSpeed * sens) * s.speed;
  const targetVy = my * PLAYER.steerSpeed * 0.8 * sens * s.speed;
  p.vx += (targetVx - p.vx) * damp(5, dt);
  p.vy += (targetVy - p.vy) * damp(5, dt);
  p.pos.x += p.vx * dt;
  p.pos.y += p.vy * dt;
  if (Math.abs(p.pos.x) > BOUNDS.x) { p.pos.x = Math.sign(p.pos.x) * BOUNDS.x; p.vx *= 0.3; }
  if (Math.abs(p.pos.y) > BOUNDS.y) { p.pos.y = Math.sign(p.pos.y) * BOUNDS.y; p.vy *= 0.3; }

  // Boost
  const wantBoost = a.boost && p.boost > 0;
  const startBoost = !p.boosting && wantBoost && p.boost >= PLAYER.boostMinToStart;
  if (startBoost) {
    p.boosting = true;
    learn('boost');
    audio.play('boost');
    camFx.fovPunch += 2;
    shake(0.1);
  } else if (p.boosting && !wantBoost) {
    p.boosting = false;
  }
  input.boostQueued = false;
  if (p.boosting) {
    p.boost = Math.max(0, p.boost - PLAYER.boostDrain * dt);
    if (p.boost <= 0) p.boosting = false;
  }
  // No passive regeneration: boost is refuelled only by breaking asteroids (CombatSystem).

  const target = p.boosting
    ? PLAYER.boostSpeed * s.boost
    : a.fwd > 0 ? PLAYER.maxSpeed * s.speed : a.fwd < 0 ? PLAYER.minSpeed : PLAYER.cruiseSpeed * s.speed;
  p.speed += (target - p.speed) * damp(p.boosting ? 3.2 : 1.6, dt);
  p.pos.z -= p.speed * dt;

  p.bank += (clamp(-p.vx / 30, -1, 1) * 0.65 - p.bank) * damp(6, dt);
  p.pitch += (clamp(p.vy / 30, -1, 1) * 0.22 - p.pitch) * damp(6, dt);

  // Timers
  p.invuln = Math.max(0, p.invuln - dt);
  p.hitFlash = Math.max(0, p.hitFlash - dt * 3);
  p.novaCd = Math.max(0, p.novaCd - dt);
  p.buffs.rapid = Math.max(0, p.buffs.rapid - dt);
  p.buffs.multi = Math.max(0, p.buffs.multi - dt);
  if (world.time - p.lastHit > PLAYER.shieldRegenDelay && p.shield < s.maxShield) {
    p.shield = Math.min(s.maxShield, p.shield + PLAYER.shieldRegenRate * dt);
  }
  // shield coming back online (regen or pickup): play the recharge sweep
  if ((p.prevShield ?? 1) <= 0 && p.shield > 0) p.rechargeT = world.time;
  p.prevShield = p.shield;

  // Damage you can see on the ship itself: smoke when hurt, fire and sparks when critical.
  const hullFrac = p.hull / s.maxHull;
  if (hullFrac < 0.55) {
    p.smokeT = (p.smokeT ?? 0) - dt;
    if (p.smokeT <= 0) {
      p.smokeT = hullFrac < 0.3 ? 0.16 : 0.3;
      const ox = rand(-1.6, 1.6), oz = rand(-0.5, 2.5);
      fireball(p.pos.x + ox, p.pos.y + rand(0, 0.6), p.pos.z + oz, rand(0.7, 1.1) * (hullFrac < 0.3 ? 1.3 : 1), 0.9, [p.vx * 0.2, 1.5, -p.speed * 0.55], true);
    }
    if (hullFrac < 0.3) {
      if (Math.random() < 0.35) emit(p.pos.x + rand(-1.4, 1.4), p.pos.y + rand(-0.2, 0.5), p.pos.z + rand(-0.5, 2.5), rand(-2, 2), rand(0, 3), -p.speed * 0.8 + rand(4, 10), Math.random() < 0.5 ? '#ff8a3a' : '#ffcf6a', 0.7, 0.25, 1);
      if (Math.random() < 0.06) {
        for (let k = 0; k < 4; k++) emitStreak(p.pos.x + rand(-1.2, 1.2), p.pos.y, p.pos.z + rand(0, 2), rand(-14, 14), rand(-4, 10), -p.speed + rand(-8, 8), '#ffd890', 0.07, 0.3);
      }
    }
  }

  // Nova with an input buffer: a press shortly before it is ready still fires.
  if (input.novaQueued) {
    input.novaQueued = false;
    if (p.novaCd <= FEEL.inputBuffer) input.novaBuffer = FEEL.inputBuffer;
    else audio.play('uiHover', { rate: 0.5 });
  }
  if (input.novaBuffer > 0) {
    if (novaBlast()) input.novaBuffer = 0;
    else input.novaBuffer -= dt;
  }
}

function screenDistance(x, y, z, camera) {
  v3.set(x, y, z).project(camera);
  if (v3.z > 1) return Infinity;
  const dx = (v3.x - input.mouse.x) * window.innerWidth * 0.5;
  const dy = (v3.y - input.mouse.y) * window.innerHeight * 0.5;
  return Math.hypot(dx, dy);
}

function updateAim(camera) {
  const p = world.player;
  const P = p.pos;
  ndc.set(input.mouse.x, input.mouse.y);
  raycaster.setFromCamera(ndc, camera);
  const o = raycaster.ray.origin;
  const d = raycaster.ray.direction;
  const targetZ = P.z - PLAYER.aimDepth;
  const t = d.z < -1e-4 ? (targetZ - o.z) / d.z : PLAYER.aimDepth;
  world.aim.copy(o).addScaledVector(d, t);

  // Target lock (right click toggles)
  if (input.lockQueued) {
    input.lockQueued = false;
    if (world.lockTarget) {
      world.lockTarget = null;
    } else {
      let best = null;
      let bestD = 170;
      const candidates = world.boss && world.boss.state === 'fight' ? [...world.enemies, world.boss] : world.enemies;
      for (const e of candidates) {
        const sd = screenDistance(e.x, e.y, P.z + e.rz, camera);
        if (sd < bestD) { bestD = sd; best = e; }
      }
      world.lockTarget = best;
      if (best) { audio.play('lock', { rate: 1 }); learn('lock'); }
    }
  }
  const lt = world.lockTarget;
  if (lt && (lt.hp <= 0 || lt.rz > -8 || (lt === world.boss && lt.state !== 'fight') || (lt !== world.boss && !world.enemies.includes(lt)))) {
    world.lockTarget = null;
  }

  // Soft aim assist toward the target nearest the reticle
  world.assistTarget = null;
  if (!world.lockTarget) {
    let bestD = PLAYER.aimAssistPx;
    for (const e of world.enemies) {
      const sd = screenDistance(e.x, e.y, P.z + e.rz, camera);
      if (sd < bestD) { bestD = sd; world.assistTarget = e; }
    }
  }
  const tgt = world.lockTarget || world.assistTarget;
  if (tgt) world.aim.set(tgt.x + (tgt.vx || 0) * 0.08, tgt.y + (tgt.vy || 0) * 0.08, P.z + tgt.rz);
  world.aimRel.set(world.aim.x, world.aim.y, world.aim.z - P.z);
}

function updateWeapons(dt) {
  const p = world.player;
  const s = world.stats;
  p.fireCd -= dt;
  if (!input.fire || p.fireCd > 0) return;
  const rate = s.fireRate * (p.buffs.rapid > 0 ? 1.7 : 1);
  p.fireCd += 1 / rate;
  if (p.fireCd < 0) p.fireCd = 0;

  const ship = SHIPS[world.shipId];
  const muzzles = [];
  if (s.guns === 1) {
    p.gunToggle ^= 1;
    muzzles.push(p.gunToggle);
  } else {
    muzzles.push(0, 1);
    if (s.guns >= 3) muzzles.push(2);
  }
  const spreads = p.buffs.multi > 0 ? [0, -0.045, 0.045] : [0];
  const A = world.aimRel;
  for (const m of muzzles) {
    const g = m === 2 ? [0, -0.5, ship.guns[0][2] - 0.6] : ship.guns[m];
    const gx = p.pos.x + g[0] * Math.cos(p.bank);
    const gy = p.pos.y + g[1] - g[0] * Math.sin(p.bank);
    const gz = g[2];
    let dx = A.x - gx, dy = A.y - gy, dz = A.z - gz;
    const len = Math.hypot(dx, dy, dz) || 1;
    dx /= len; dy /= len; dz /= len;
    for (const sp of spreads) {
      const c = Math.cos(sp), sn = Math.sin(sp);
      const vx = dx * c - dz * sn;
      const vz = dx * sn + dz * c;
      const sv = PLAYER.projectileSpeed;
      world.pShots.push({ x: gx, y: gy, rz: gz, px: gx, py: gy, prz: gz, pPz: p.pos.z, vx: vx * sv, vy: dy * sv, vz: vz * sv, life: PLAYER.projectileLife, dmg: s.damage });
      world.run.shots++;
    }
    world.muzzle[m] = 1;
    emit(gx, gy, p.pos.z + gz, dx * 12, dy * 12, -p.speed + dz * 12, '#bff6ff', 1.4, 0.06, 2);
  }
  camFx.kick += 0.05;
  if (world.run.shots < 40) learn('fire');
  audio.play('laser', { volume: p.buffs.multi > 0 ? 0.8 : 1 });
}

// ---------------------------------------------------------------------------
function updateAsteroids(dt) {
  const p = world.player;
  const P = p.pos;
  for (let i = world.asteroids.length - 1; i >= 0; i--) {
    const a = world.asteroids[i];
    a.x += a.vx * dt;
    a.y += a.vy * dt;
    a.z += a.vz * dt;
    a.rx += a.wx * dt; a.ry += a.wy * dt; a.rzRot += a.wz * dt;
    a.flash = Math.max(0, a.flash - dt);
    if (a.z > P.z + 11) { world.asteroids.splice(i, 1); continue; }
    if (p.alive && sphereHit(a.x, a.y, a.z, a.r * 0.82, P.x, P.y, P.z, PLAYER.radius)) {
      damagePlayer(a.size === 'large' ? 28 : 12, a.x, a.y, a.z - P.z);
      destroyAsteroid(a, false);
    }
  }
}

function enemyFire(e) {
  const p = world.player;
  const P = p.pos;
  const cfg = e.cfg;
  const speed = cfg.shotSpeed * (0.9 + 0.1 * world.diff.speed);
  const dist = Math.hypot(P.x - e.x, P.y - e.y, e.rz);
  const lead = (dist / speed) * ENEMY.aimLead;
  let dx = P.x + p.vx * lead - e.x + rand(-1, 1);
  let dy = P.y + p.vy * lead - e.y + rand(-0.7, 0.7);
  let dz = -e.rz;
  const len = Math.hypot(dx, dy, dz) || 1;
  dx /= len; dy /= len; dz /= len;
  const oz = e.rz + e.r;
  world.eShots.push({ x: e.x, y: e.y, rz: oz, px: e.x, py: e.y, prz: oz, vx: dx * speed, vy: dy * speed, vz: dz * speed, life: 7, dmg: cfg.damage, r: 0.75, big: false });
  emit(e.x, e.y, P.z + oz, 0, 0, -p.speed, '#ff7a40', 2.2, 0.12, 1);
  audio.play('enemyShot', { volume: clamp(1.4 - dist / 260, 0.25, 1) });
}

function updateEnemies(dt) {
  const p = world.player;
  const P = p.pos;
  for (let i = world.enemies.length - 1; i >= 0; i--) {
    const e = world.enemies[i];
    e.t += dt;
    e.flash = Math.max(0, e.flash - dt);
    // Depth: approach to a holding distance, with occasional diving attack runs.
    let targetRz = -e.hold;
    if (e.state === 'engage') {
      if (e.diving > 0) { e.diving -= dt; targetRz = -ENEMY.diveDistance; }
      else { e.diveT -= dt; if (e.diveT <= 0) { e.diving = rand(1.8, 3); e.diveT = rand(5, 10); } }
    }
    const zRate = (e.state === 'enter' ? 110 : e.diving > 0 ? 45 : 28) * e.speedMul;
    e.rz += clamp(targetRz - e.rz, -zRate * dt, zRate * dt);
    if (e.state === 'enter' && Math.abs(e.rz - targetRz) < 6) e.state = 'engage';
    if (e.hum) {
      // approaching: faint and low far off, louder with the pitch rising (Doppler) as it
      // rushes in. Fighting: keeps humming, louder the closer it comes, until destroyed.
      let vol, rate;
      if (e.state === 'enter') {
        const k = clamp(1 - (-e.rz - e.hold) / (ENEMY.spawnDistance + 40 - e.hold), 0, 1);
        vol = 0.04 + 0.96 * k * k;
        rate = e.humPitch * (0.8 + 0.22 * k);
      } else {
        const near = clamp((75 + e.rz) / 55, 0, 1); // 0 at 75 units away .. 1 at 20
        vol = 0.45 + 0.45 * near;
        rate = e.humPitch * (e.diving > 0 ? 1.06 : 1);
      }
      e.humVol += (vol - e.humVol) * Math.min(1, dt * 4); // also fades a newly assigned hum in
      e.humRate = (e.humRate ?? rate) + (rate - (e.humRate ?? rate)) * Math.min(1, dt * 3);
      if (!audio.tuneTracked(e.hum, { volume: e.humVol, rate: e.humRate, pan: (e.x - P.x) / 60 })) e.hum = null;
    }

    // Lateral movement pattern
    e.retarget -= dt;
    if (e.pattern === 'weave') {
      if (e.retarget <= 0) { e.cx = clamp(P.x + rand(-25, 25), -BOUNDS.x, BOUNDS.x); e.cy = rand(-12, 12); e.retarget = rand(4, 7); }
      e.tx = e.cx + Math.sin(e.t * e.f1) * e.ax;
      e.ty = e.cy + Math.cos(e.t * e.f2) * e.ay;
    } else if (e.pattern === 'orbit') {
      e.tx = P.x * 0.6 + Math.cos(e.t * e.w + e.ph) * e.R;
      e.ty = P.y * 0.6 + Math.sin(e.t * e.w + e.ph) * e.R * 0.55;
    } else if (e.retarget <= 0) {
      e.tx = clamp(P.x + rand(-30, 30), -BOUNDS.x - 8, BOUNDS.x + 8);
      e.ty = clamp(P.y + rand(-14, 14), -BOUNDS.y, BOUNDS.y);
      e.retarget = rand(1.3, 2.6);
    }
    // Evasion: if the player is firing with the crosshair over this fighter, break sideways.
    e.evadeCd = (e.evadeCd ?? rand(0.5, 1.5)) - dt;
    if (input.fire && p.alive && e.state === 'engage' && e.evadeCd <= 0 && world.aimRel.z < -1) {
      const t = e.rz / world.aimRel.z;
      const ax = P.x + (world.aimRel.x - P.x) * t;
      const ay = P.y + (world.aimRel.y - P.y) * t;
      if (Math.abs(e.x - ax) < e.r * 2.2 && Math.abs(e.y - ay) < e.r * 2.2) {
        e.evadeCd = rand(ENEMY.evade.cooldown[0], ENEMY.evade.cooldown[1]) / Math.sqrt(e.speedMul);
        if (Math.random() < ENEMY.evade.chance) {
          const dir = e.x > ax ? 1 : e.x < ax ? -1 : (Math.random() < 0.5 ? -1 : 1);
          e.vx += dir * ENEMY.evade.impulse * e.speedMul;
          e.vy += rand(-0.5, 0.5) * ENEMY.evade.impulse * 0.6;
          e.tx = clamp(e.x + dir * rand(12, 20), -BOUNDS.x - 8, BOUNDS.x + 8);
          e.retarget = Math.max(e.retarget, 0.8);
        }
      }
    }
    const k = 3.2 * e.speedMul;
    e.vx += ((e.tx - e.x) * k - e.vx * 2.4) * dt;
    e.vy += ((e.ty - e.y) * k - e.vy * 2.4) * dt;
    const vmax = ENEMY.maxLateralSpeed * e.speedMul * (e.evadeCd > 0.9 * ENEMY.evade.cooldown[0] ? 1.4 : 1);
    const vl = Math.hypot(e.vx, e.vy);
    if (vl > vmax) { e.vx *= vmax / vl; e.vy *= vmax / vl; }
    e.x += e.vx * dt;
    e.y += e.vy * dt;
    e.bank += (clamp(-e.vx / 30, -1, 1) * 0.8 - e.bank) * damp(5, dt);

    // Weapons: every shot or burst is telegraphed by a visible, audible charge-up.
    if (p.alive && e.state === 'engage' && e.rz < -ENEMY.fireMinDistance) {
      if (e.burstLeft > 0) {
        e.burstCd -= dt;
        if (e.burstCd <= 0) { enemyFire(e); e.burstLeft--; e.burstCd = 0.13; }
      } else if (e.charge > 0) {
        e.charge -= dt;
        if (e.charge <= 0) { e.charge = 0; e.burstLeft = e.cfg.burst; e.burstCd = 0; }
      } else {
        e.fireCd -= dt;
        if (e.fireCd <= 0) {
          e.chargeMax = e.charge = Math.max(FEEL.telegraphMin, e.cfg.telegraph / Math.sqrt(e.fireMul));
          e.fireCd = (e.cfg.fireInterval * rand(0.75, 1.3)) / e.fireMul;
          const d = Math.hypot(P.x - e.x, P.y - e.y, e.rz);
          audio.play('charge', { volume: clamp(1.3 - d / 180, 0.25, 1), rate: (e.type === 'raider' ? 1.12 : 0.95) / e.charge * 0.5 });
        }
      }
    } else if (e.charge > 0) {
      e.charge = 0; // lost its firing position: the wind-up is cancelled, not fired
    }
    // Engine glow trail
    if (Math.random() < 0.5) emit(e.x + rand(-0.4, 0.4), e.y + rand(-0.3, 0.3), P.z + e.rz - e.r * 0.9, 0, 0, -p.speed - rand(4, 12), '#ff4a3a', 1.1, 0.2, 0.5);

    if (p.alive && sphereHit(e.x, e.y, e.rz, e.r * 0.8, P.x, P.y, 0, PLAYER.radius)) {
      damagePlayer(e.cfg.contactDamage, e.x, e.y, e.rz);
      killEnemy(e);
    }
  }
  // Hand engine hums to up to MAX_HUMS ships: incoming ones first (so you hear them arrive
  // from far away), then the closest. A hum stays with its ship until it's destroyed.
  let humming = 0;
  for (const e of world.enemies) if (e.hum) humming++;
  if (humming < MAX_HUMS) {
    const wanting = world.enemies.filter((e) => !e.hum).sort((a, b) => (a.state === 'enter') - (b.state === 'enter') || a.rz - b.rz).reverse();
    for (const e of wanting) {
      if (humming >= MAX_HUMS) break;
      e.humVol = 0;
      e.hum = audio.startTracked('alienHum', { volume: 0, rate: e.humPitch * 0.8, pan: (e.x - P.x) / 60 });
      if (e.hum) humming++;
    }
  }
}

function bossShot(b, ox, oy, dx, dy, dz, speed, big = false) {
  const len = Math.hypot(dx, dy, dz) || 1;
  const oz = b.rz + 16;
  world.eShots.push({ x: b.x + ox, y: b.y + oy, rz: oz, px: b.x + ox, py: b.y + oy, prz: oz, vx: (dx / len) * speed, vy: (dy / len) * speed, vz: (dz / len) * speed, life: 9, dmg: ELITE.damage * (big ? 1.4 : 1), r: big ? 1.3 : 0.9, big });
}

const BOSS_PATTERNS = ['fan', 'spiral', 'barrage', 'ring'];
function updateBoss(dt) {
  const b = world.boss;
  if (!b) return;
  const p = world.player;
  const P = p.pos;
  b.t += dt;
  b.flash = Math.max(0, b.flash - dt);
  const sw = b.sway;
  b.tx = sw ? Math.sin(b.t * sw.f + sw.ph) * 22 * sw.dir + Math.sin(b.t * sw.f2 + sw.ph2) * 6 : Math.sin(b.t * 0.33) * 20;
  b.ty = 3 + Math.sin(b.t * 0.51) * 8;
  b.vx += ((b.tx - b.x) * 1.4 - b.vx * 1.6) * dt;
  b.vy += ((b.ty - b.y) * 1.4 - b.vy * 1.6) * dt;
  b.x += b.vx * dt;
  b.y += b.vy * dt;

  if (b.state === 'enter') {
    b.rz = Math.min(-ELITE.holdDistance, b.rz + 85 * dt);
    if (b.hum) {
      const k = clamp(1 - (-b.rz - ELITE.holdDistance) / (560 - ELITE.holdDistance), 0, 1);
      if (!audio.tuneTracked(b.hum, { volume: 0.05 + 1.55 * k * k, rate: 0.45 + 0.13 * k, pan: (b.x - P.x) / 80 })) b.hum = null;
    }
    if (b.rz >= -ELITE.holdDistance - 0.5) {
      b.state = 'fight';
      audio.omenStop(4000); // the build gives way to the fight (its hum carries on)
      b.patternT = 1.2 + FEEL.bossTelegraph;
      b.shotT = b.tele = b.teleMax = FEEL.bossTelegraph;
      audio.play('bossCharge');
    }
    return;
  }
  // its deep hum carries on through the fight, settling a little quieter
  if (b.hum && b.state === 'fight') audio.tuneTracked(b.hum, { volume: 1.05, rate: b.phase2 ? 0.62 : 0.58, pan: (b.x - P.x) / 80 });
  if (b.state === 'dying') {
    if (b.hum) { audio.stopTracked(b.hum, 2500); b.hum = null; } // dies away with it
    b.deathT += dt;
    b.rz -= 6 * dt;
    b.nextBlast -= dt;
    if (b.nextBlast <= 0) {
      b.nextBlast = 0.11;
      explosion(b.x + rand(-15, 15), b.y + rand(-3, 5), P.z + b.rz + rand(-13, 13), rand(0.9, 1.8), Math.random() < 0.5 ? 'enemy' : 'fire', [0, 0, -p.speed * 0.9]);
      audio.play('explosionSmall', { volume: 0.8 });
      shake(0.1);
    }
    if (b.deathT > 2.6) finishBoss();
    return;
  }

  // Phase 2 at half health: faster patterns plus an escort wing.
  if (!b.phase2 && b.hp < b.maxHp * 0.5) {
    b.phase2 = true;
    useGameStore.getState().showBanner('ELITE ENRAGED', 'ESCORT WING INBOUND', 'boss');
    audio.play('bossWarn', { volume: 0.6, rate: 1.06 });
    flash(b.x, b.y, P.z + b.rz, 12, '#ff5040', 30, 0.6);
    ring(b.x, b.y, P.z + b.rz, 40, 1, '#ff6a50', 0.08);
    hitstop(FEEL.hitstop.bossPhase);
    shake(0.4);
    for (let k = 0; k < 2 + world.wave.cycle; k++) spawnEnemy(k % 2 ? 'raider' : 'wraith');
  }
  if (!p.alive) return;

  const fast = b.phase2 ? 0.7 : 1;
  const count = b.phase2 ? 4 : 3;
  b.tele = Math.max(0, (b.tele || 0) - dt);
  b.patternT -= dt;
  if (b.patternT <= 0) {
    // Wind-up between patterns: the core flares and a charge sound rises before firing.
    const tele = FEEL.bossTelegraph * (b.phase2 ? 0.8 : 1);
    b.pattern = (b.pattern + 1) % count;
    b.patternT = (b.phase2 ? 3.6 : 4.4) + tele;
    b.shotT = b.tele = b.teleMax = tele;
    b.angle = Math.random() * 6.28;
    audio.play('bossCharge', { rate: b.phase2 ? 1.15 : 1 });
  }
  b.shotT -= dt;
  if (b.shotT > 0) return;
  const speed = ELITE.shotSpeed * (0.9 + 0.1 * world.diff.speed);
  const toX = P.x - b.x, toY = P.y - b.y, toZ = -b.rz;
  switch (BOSS_PATTERNS[b.pattern]) {
    case 'fan': {
      const n = b.phase2 ? 13 : 9;
      const base = Math.atan2(toX, toZ);
      for (let k = 0; k < n; k++) {
        const ang = base + (k / (n - 1) - 0.5) * 0.9;
        bossShot(b, 0, 0, Math.sin(ang), toY / toZ, Math.cos(ang), speed);
      }
      audio.play('enemyShot', { rate: 0.7, volume: 1 });
      b.shotT = 0.95 * fast;
      break;
    }
    case 'spiral': {
      for (const off of [0, Math.PI]) {
        const a = b.angle + off;
        bossShot(b, 0, 0, toX / toZ + Math.cos(a) * 0.42, toY / toZ + Math.sin(a) * 0.3, 1, speed * 0.95);
      }
      b.angle += 0.34;
      if (Math.random() < 0.35) audio.play('enemyShot', { rate: 0.9, volume: 0.5 });
      b.shotT = 0.075 * fast;
      break;
    }
    case 'barrage': {
      const side = (b.barrageSide = -(b.barrageSide || 1));
      const lead = (Math.hypot(toX, toY, toZ) / (speed * 1.35)) * 0.6;
      bossShot(b, side * 7, -1, P.x + p.vx * lead - (b.x + side * 7), P.y + p.vy * lead - b.y + 1, toZ, speed * 1.35, true);
      audio.play('enemyShot', { rate: 0.6, volume: 0.9 });
      b.shotT = 0.17 * fast;
      break;
    }
    default: {
      const n = 18;
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2 + b.angle;
        bossShot(b, 0, 0, toX / toZ + Math.cos(a) * 0.5, toY / toZ + Math.sin(a) * 0.36, 1, speed * 0.8, k % 3 === 0);
      }
      b.angle += 0.17;
      audio.play('enemyShot', { rate: 0.5, volume: 1 });
      b.shotT = 1.1;
      break;
    }
  }
}

// ---------------------------------------------------------------------------
function updatePlayerShots(dt) {
  const P = world.player.pos;
  const shots = world.pShots;
  const pr = PLAYER.projectileRadius;
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i];
    s.px = s.x; s.py = s.y; s.prz = s.rz;
    const prevPz = s.pPz;
    s.x += s.vx * dt; s.y += s.vy * dt; s.rz += s.vz * dt;
    s.pPz = P.z;
    s.life -= dt;
    let hit = false;
    for (const e of world.enemies) {
      if (segmentSphere(s.px, s.py, s.prz, s.x, s.y, s.rz, e.x, e.y, e.rz, e.r + pr)) {
        hitEnemy(e, s.dmg, s.x, s.y, P.z + s.rz);
        hit = true;
        break;
      }
    }
    const b = world.boss;
    if (!hit && b && b.state !== 'dying') {
      for (const [ox, oy, oz, r] of BOSS_SPHERES) {
        if (segmentSphere(s.px, s.py, s.prz, s.x, s.y, s.rz, b.x + ox, b.y + oy, b.rz + oz, r + pr)) {
          if (b.state === 'fight') hitBoss(s.dmg, s.x, s.y, P.z + s.rz);
          hit = true;
          break;
        }
      }
    }
    if (!hit) {
      // Asteroids are world-static: test in world space.
      const z0 = s.prz + prevPz, z1 = s.rz + P.z;
      for (const a of world.asteroids) {
        if (segmentSphere(s.px, s.py, z0, s.x, s.y, z1, a.x, a.y, a.z, a.r + pr)) {
          hitAsteroid(a, s.dmg, s.x, s.y, z1);
          hit = true;
          break;
        }
      }
    }
    if (hit || s.life <= 0) shots.splice(i, 1);
  }
}

function updateEnemyShots(dt) {
  const p = world.player;
  const P = p.pos;
  const shots = world.eShots;
  for (let i = shots.length - 1; i >= 0; i--) {
    const s = shots[i];
    s.px = s.x; s.py = s.y; s.prz = s.rz;
    s.x += s.vx * dt; s.y += s.vy * dt; s.rz += s.vz * dt;
    s.life -= dt;
    if (p.alive && segmentSphere(s.px, s.py, s.prz, s.x, s.y, s.rz, P.x, P.y, 0, PLAYER.radius + s.r)) {
      damagePlayer(s.dmg, s.px, s.py, s.prz);
      shots.splice(i, 1);
      continue;
    }
    if (s.life <= 0 || s.rz > 6) shots.splice(i, 1);
  }
}

function updatePowerups(dt) {
  const p = world.player;
  const P = p.pos;
  const range = world.stats.magnet > 0 ? world.stats.magnet * POWERUP.magnetRangePerLevel + 5 : 0;
  for (let i = world.powerups.length - 1; i >= 0; i--) {
    const u = world.powerups[i];
    u.t += dt;
    u.life -= dt;
    u.vx *= Math.exp(-dt); u.vy *= Math.exp(-dt);
    u.x += u.vx * dt; u.y += u.vy * dt;
    u.rz += POWERUP.driftSpeed * dt;
    const dx = P.x - u.x, dy = P.y - u.y, dz = -u.rz;
    const d = Math.hypot(dx, dy, dz);
    if (p.alive && range > 0 && d < range) {
      const pull = (60 * dt) / Math.max(d, 0.001);
      u.x += dx * pull; u.y += dy * pull; u.rz += dz * pull;
    }
    if (p.alive && d < POWERUP.collectRadius + PLAYER.radius) {
      collectPowerup(u);
      world.powerups.splice(i, 1);
      continue;
    }
    if (u.life <= 0 || u.rz > 14) world.powerups.splice(i, 1);
  }
}

function updateDeath(rawDt, dt) {
  const p = world.player;
  const d = world.dying;
  d.t += rawDt;
  p.speed *= Math.exp(-dt * 0.8);
  p.pos.z -= p.speed * dt;
  d.nextBlast -= rawDt;
  if (d.t < 1.4 && d.nextBlast <= 0) {
    d.nextBlast = 0.18;
    explosion(p.pos.x + rand(-3, 3), p.pos.y + rand(-2, 2), p.pos.z + rand(-3, 3), rand(0.8, 1.6), 'fire', [0, 0, -p.speed * 0.6]);
    audio.play('explosionSmall');
  }
  if (d.t > 1.2 && !d.sounded) {
    d.sounded = true;
    audio.play('gameOver');
  }
  if (d.t > 3.2 && !d.done) {
    d.done = true;
    syncHud();
    useGameStore.getState().finishRun({
      score: world.score,
      wavesSurvived: world.run.wavesCleared,
      reachedWave: world.wave?.n ?? 1,
      enemies: world.run.enemies,
      asteroids: world.run.asteroids,
      maxCombo: world.maxCombo,
      accuracy: world.run.shots ? world.run.hits / world.run.shots : 0,
      ship: world.shipId,
    });
  }
}

// ---------------------------------------------------------------------------
// How far through the current wave's spawns we are (1 once it's cleared).
function waveProgress() {
  const w = world.wave;
  if (!w) return 0;
  if (w.phase === 'intro') return 0;
  if (w.phase !== 'active') return 1;
  let done = 0, total = 0;
  for (const s of w.streams) { done += Math.min(s.spawned, s.count); total += s.count; }
  return total ? done / total : 0;
}

export function syncHud() {
  const p = world.player;
  const s = world.stats;
  const b = world.boss;
  let status = 'NOMINAL';
  if (!p.alive) status = 'CRITICAL FAILURE';
  else if (p.hull < s.maxHull * 0.3) status = 'HULL CRITICAL';
  else if (p.shield <= 0.5) status = 'SHIELDS DOWN';
  else if (p.boosting) status = 'AFTERBURNER';
  useGameStore.getState().setHud({
    hull: p.hull, maxHull: s.maxHull, shield: p.shield, maxShield: s.maxShield,
    boost: p.boost, boosting: p.boosting, speed: p.speed,
    score: world.score, combo: world.combo, multiplier: world.multiplier,
    comboTime: world.combo > 0 ? world.comboTimer : 0,
    comboWindow: comboWindow(world.combo),
    wave: world.wave?.n ?? 1,
    waveProg: waveProgress(),
    novaReady: 1 - p.novaCd / NOVA.cooldown, novaSeconds: p.novaCd,
    fireRate: s.fireRate * (p.buffs.rapid > 0 ? 1.7 : 1), damage: s.damage, guns: s.guns, crit: s.crit,
    rapid: p.buffs.rapid, multi: p.buffs.multi, status,
    boss: b ? { hp: b.hp / b.maxHp, phase2: b.phase2, state: b.state } : null,
    locked: !!world.lockTarget,
    hint: coach.hint,
  });
}
