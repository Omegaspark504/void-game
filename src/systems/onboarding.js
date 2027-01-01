// Invisible tutorial support. The game teaches through layout first (see the scripted
// opening of wave 1 in WaveSystem); this "coach" only steps in when a player seems stuck:
//   1. a world-space cue (gold markers on nearby asteroids when out of boost fuel),
//   2. and only if that fails, one short text hint.
// Anything the player has already done once is remembered and never hinted again.
import { world } from './world';
import { PLAYER } from '../config/gameConfig';

const KEY = 'void.learned';
let learned = {};
try { learned = JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { learned = {}; }

export function learn(flag) {
  if (learned[flag]) return;
  learned[flag] = true;
  try { localStorage.setItem(KEY, JSON.stringify(learned)); } catch { /* storage full or blocked */ }
}

export const coach = {
  hint: null, // short text shown by the HUD, or null
  paint: [], // asteroids to highlight with gold "fuel" markers
  starve: 0, // seconds spent unable to boost
  sinceBoost: 0,
  novaIdle: 0,
  lockIdle: 0,
  activeT: 0,
  shown: null,
  shownT: 0,
  cooldown: {},
  lowRefuels: 0,
};

export function resetCoach() {
  coach.hint = null;
  coach.paint.length = 0;
  coach.starve = 0;
  coach.sinceBoost = 0;
  coach.novaIdle = 0;
  coach.lockIdle = 0;
  coach.activeT = 0;
  coach.shown = null;
  coach.shownT = 0;
  coach.cooldown = {};
  coach.lowRefuels = 0;
}

// Called when asteroid fuel is collected. A few refuels from a low tank count as "learned".
export function noteRefuel(before) {
  if (before < 50 && ++coach.lowRefuels >= 4) learn('refuel');
}

const HINTS = {
  fire: 'HOLD LEFT MOUSE · FIRE',
  refuel: 'BREAK ASTEROIDS · REFUEL BOOST',
  boost: 'HOLD SPACE · BOOST',
  nova: 'PRESS Q · NOVA BLAST',
  lock: 'RIGHT CLICK · TARGET LOCK',
};

function want(flag, cond) {
  return cond && !learned[flag] && !(coach.cooldown[flag] > 0);
}

export function updateCoach(dt, enabled) {
  const p = world.player;
  const w = world.wave;
  if (!p?.alive || !w) { coach.hint = null; coach.paint.length = 0; return; }
  const active = w.phase === 'active';
  if (active) coach.activeT += dt;
  for (const k in coach.cooldown) coach.cooldown[k] -= dt;

  // Fuel starvation: yellow-paint the nearest rocks ahead, then fall back to text.
  const starving = p.boost < PLAYER.boostMinToStart && !p.boosting;
  coach.starve = starving ? coach.starve + dt : 0;
  coach.paint.length = 0;
  const paintAfter = learned.refuel ? 30 : 14;
  if (coach.starve > paintAfter) {
    const P = p.pos;
    const near = [];
    for (const a of world.asteroids) {
      const dz = P.z - a.z;
      if (dz > 25 && dz < 260) near.push([Math.hypot(a.x - P.x, a.y - P.y, dz * 0.5), a]);
    }
    near.sort((x, y) => x[0] - y[0]);
    for (let i = 0; i < Math.min(3, near.length); i++) coach.paint.push(near[i][1]);
  }

  coach.sinceBoost = p.boosting ? 0 : coach.sinceBoost + dt;
  coach.novaIdle = p.novaCd <= 0 && (world.enemies.length > 0 || world.boss) ? coach.novaIdle + dt : 0;
  coach.lockIdle = world.boss || world.enemies.length >= 3 ? coach.lockIdle + dt : 0;

  // At most one text hint, and only after the world-space cue had its chance.
  let next = null;
  if (enabled) {
    if (want('fire', active && coach.activeT > 9 && world.run.shots === 0)) next = 'fire';
    else if (want('refuel', coach.starve > 26)) next = 'refuel';
    else if (want('boost', active && coach.activeT > 45 && coach.sinceBoost > 45 && p.boost > 60)) next = 'boost';
    else if (want('nova', coach.novaIdle > 22)) next = 'nova';
    else if (want('lock', coach.lockIdle > 30 && w.n >= 3)) next = 'lock';
  }
  if (coach.shown && (learned[coach.shown] || (coach.shownT += dt) > 7)) {
    coach.cooldown[coach.shown] = 40; // let them try before nagging again
    coach.shown = null;
  }
  if (!coach.shown && next) { coach.shown = next; coach.shownT = 0; }
  coach.hint = coach.shown ? HINTS[coach.shown] : null;
}
