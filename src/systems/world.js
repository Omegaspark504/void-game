import { audio } from './AudioSystem';
// The mutable simulation state. Rendering components read from it every frame;
// React only receives throttled snapshots (see simulation.syncHud) to avoid re-renders.
//
// Frames of reference:
//  * The player flies toward -Z. player.pos is in world space.
//  * Asteroids, debris and particles are world-static (the player flies past them).
//  * Enemies, the elite, projectiles, power-ups and floating text store `rz`, a Z offset
//    relative to the player, so their behaviour is independent of player speed.
import * as THREE from 'three';
import { SHIPS, NOVA, PLAYER } from '../config/gameConfig';

export const world = {
  time: 0,
  timeScale: 1,
  shipId: 'interceptor',
  player: null,
  stats: null,
  asteroids: [],
  enemies: [],
  boss: null,
  pShots: [],
  eShots: [],
  powerups: [],
  wave: null,
  score: 0,
  combo: 0,
  comboTimer: 0,
  multiplier: 1,
  maxCombo: 0,
  run: { enemies: 0, asteroids: 0, wavesCleared: 0, shots: 0, hits: 0 },
  diff: { hp: 1, speed: 1, fire: 1, damage: 1 },
  aim: new THREE.Vector3(),
  aimRel: new THREE.Vector3(),
  lockTarget: null,
  assistTarget: null,
  slots: { wraith: [], raider: [] },
  muzzle: [0, 0, 0],
  novaFx: null,
  dying: null,
  hudTimer: 0,
  prd: {},
  pity: { sinceRepair: 0 },
  rebaseListeners: new Set(),
};

export function baseStats(shipId) {
  const s = SHIPS[shipId]?.stats || SHIPS.interceptor.stats;
  return { maxHull: s.maxHull, maxShield: s.maxShield, fireRate: s.fireRate, damage: s.damage, guns: 1, crit: 0, magnet: 0, speed: s.speed, boost: s.boost };
}

export function resetWorld(shipId, saved) {
  world.shipId = SHIPS[shipId] ? shipId : 'interceptor';
  world.time = 0;
  world.timeScale = 1;
  world.stats = saved?.stats ? { ...saved.stats } : baseStats(world.shipId);
  world.player = {
    pos: new THREE.Vector3(0, 0, 0),
    vx: 0,
    vy: 0,
    speed: 30,
    hull: saved?.hull ?? world.stats.maxHull,
    shield: saved?.shield ?? world.stats.maxShield,
    boost: saved ? 60 : PLAYER.startBoost,
    boosting: false,
    fireCd: 0,
    gunToggle: 0,
    novaCd: saved ? 0 : NOVA.cooldown * 0.35,
    invuln: 0,
    lastHit: -99,
    alive: true,
    bank: 0,
    pitch: 0,
    yaw: 0,
    hitFlash: 0,
    buffs: { rapid: 0, multi: 0 },
    impacts: [],
    shieldBreakT: -99,
    rechargeT: -99,
    prevShield: 1,
  };
  world.asteroids.length = 0;
  audio.stopAll('alienHum'); // engine hums of the last run's ships
  audio.omenStop(0);
  world.enemies.length = 0;
  world.boss = null;
  world.pShots.length = 0;
  world.eShots.length = 0;
  world.powerups.length = 0;
  world.slots = { wraith: [], raider: [] };
  world.score = saved?.score ?? 0;
  world.combo = 0;
  world.comboTimer = 0;
  world.multiplier = 1;
  world.maxCombo = saved?.maxCombo ?? 0;
  world.run = saved?.run ? { ...saved.run } : { enemies: 0, asteroids: 0, wavesCleared: 0, shots: 0, hits: 0 };
  world.lockTarget = null;
  world.assistTarget = null;
  world.muzzle = [0, 0, 0];
  world.novaFx = null;
  world.dying = null;
  world.wave = null;
  world.hudTimer = 0;
  world.prd = {};
  world.pity = { sinceRepair: 0 };
  world.aim.set(0, 0, -150);
  world.aimRel.set(0, 0, -150);
}

export function rebase(dz) {
  world.player.pos.z += dz;
  world.asteroids.forEach((a) => (a.z += dz));
  world.aim.z += dz;
  world.rebaseListeners.forEach((fn) => fn(dz));
}
