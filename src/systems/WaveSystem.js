import { world } from './world';
import { ASTEROID, SCORE, UPGRADE_WAVES_IN_CYCLE } from '../config/gameConfig';
import { spawnAsteroid, spawnBoss, spawnEnemy } from './SpawnSystem';
import { addBonus } from './ScoreSystem';
import { rollOffers } from './UpgradeSystem';
import { audio } from './AudioSystem';
import { useGameStore } from '../store/gameStore';

const TITLES = ['ASTEROID FIELD', 'FIRST CONTACT', 'HOSTILE SWARM', 'INTERCEPTOR WING', 'ELITE ENCOUNTER'];
const rand = (a, b) => a + Math.random() * (b - a);

// The opening of a fresh run teaches by layout instead of text (offsets are from the
// player's position when each rock spawns; rocks take ~6 s to arrive):
//  1. rocks straight down the crosshair: firing is the obvious answer, and the shield
//     safely absorbs a miss;
//  2. rocks off to the sides: aim and steer;
//  3. one big rock: it splits;
//  4. a tight cluster of gold ore: the gold motes they release fill the gold boost bar,
//     which starts part-empty for exactly this reason.
const OPENING = [
  ...[0, 1.3, 2.6, 3.9].map((t) => ({ t, size: 'small', x: 0, y: 0 })),
  { t: 6.5, size: 'small', x: -13, y: 3 }, { t: 7.3, size: 'small', x: 13, y: -3 },
  { t: 8.4, size: 'small', x: -15, y: -5 }, { t: 9.2, size: 'small', x: 15, y: 5 },
  { t: 11.5, size: 'large', x: 0, y: 1 },
  ...[[-4, 2], [3, 3], [0, -2], [-2, -4], [5, -1], [-6, -1]].map(([x, y], k) => ({ t: 16 + k * 0.25, size: 'small', x, y, kind: 2 })),
  { t: 21, size: 'large', x: -14, y: 0, kind: 2 }, { t: 22, size: 'large', x: 14, y: 0 },
];

// Builds the spawn plan for wave n. Every fifth wave is an elite encounter; after it the
// next THREAT LEVEL begins: a clear step up in enemy toughness, aggression, numbers and
// spawn rate, on top of a gentle ramp from wave to wave inside each level.
// (Kill rewards scale up alongside, see CombatSystem / POWERUP.)
export function waveDefinition(n) {
  const cycle = Math.floor((n - 1) / 5);
  const type = ((n - 1) % 5) + 1;
  const w = n - 1;
  const c = cycle;
  const diff = {
    hp: 1 + 0.08 * w + 0.35 * c,
    speed: Math.min(1.9, 1 + 0.025 * w + 0.07 * c),
    fire: Math.min(2.8, 1 + 0.045 * w + 0.17 * c),
    damage: Math.min(2.4, 1 + 0.035 * w + 0.13 * c),
  };
  const sp = 1 + 0.22 * c; // spawn frequency
  const streams = [];
  const rocks = (size, count, interval, delay = 0) => streams.push({ kind: 'asteroid', size, count, interval: interval / sp, delay });
  const ships = (types, count, interval, maxAlive, mods = {}, delay = 0) =>
    streams.push({ kind: 'enemy', types, count, interval: interval / sp, maxAlive: Math.min(9, maxAlive), mods, delay });

  switch (type) {
    case 1:
      if (c === 0) {
        streams.push({ kind: 'script', events: OPENING, count: OPENING.length, delay: 0 });
        rocks('small', 10, 1.1, 26);
        rocks('large', 2, 6, 28);
      } else {
        rocks('small', 20 + 4 * c, 0.85);
        rocks('large', 3 + c, 5, 3);
        ships(['wraith'], 2 + c, 5, 1 + c, { speed: 0.9 }, 6); // no quiet waves once the threat rises
      }
      break;
    case 2:
      rocks('small', 14 + 3 * c, 1.1);
      rocks('large', 4 + c, 4.5, 2);
      ships(c > 0 ? ['wraith', 'raider'] : ['wraith'], 4 + 2 * c, 4.2, 2 + c, { speed: 0.85, fire: 0.8 }, 3);
      break;
    case 3:
      rocks('small', 18 + 3 * c, 0.9);
      rocks('large', 7 + c, 3.2, 1);
      ships(['wraith', 'raider'], 6 + 2 * c, 3.2, 3 + c, { speed: 1.05 }, 2);
      break;
    case 4:
      rocks('small', 8 + 2 * c, 2.2);
      rocks('large', 3 + c, 6, 4);
      ships(['wraith', 'raider'], 10 + 3 * c, 1.7, 5 + c, { fire: 1.05 }, 1.5);
      break;
    default:
      streams.push({ kind: 'boss', count: 1, interval: 1, delay: 1.5 });
      rocks('small', 10 + 2 * c, 3.5, 6);
      rocks('large', 2 + c, 9, 10);
      break;
  }
  streams.forEach((s) => { s.spawned = 0; s.nextT = s.delay; s.elapsed = 0; });
  return { n, cycle, type, diff, streams, title: TITLES[type - 1] };
}

export function startWave(n) {
  const def = waveDefinition(n);
  world.wave = { ...def, phase: 'intro', timer: def.type === 5 ? 3.6 : 3 };
  world.diff = def.diff;
  const store = useGameStore.getState();
  // a new threat level: resupply before it starts (shields full, a solid hull repair)
  if (def.type === 1 && def.cycle > 0) {
    const p = world.player;
    p.shield = world.stats.maxShield;
    p.hull = Math.min(world.stats.maxHull, p.hull + world.stats.maxHull * 0.3);
  }
  const threat = def.cycle > 0 ? ` · THREAT LEVEL ${def.cycle + 1}` : '';
  if (def.type === 5) {
    // no banner yet: the field goes quiet and something ominous swells in. The WARNING
    // (banner + siren) comes when the Elite itself appears (spawnBoss).
    audio.omenStart();
  } else {
    store.showBanner(`WAVE ${n}`, threat.replace(' · ', ''), 'wave');
  }
  // Checkpoint: CONTINUE resumes from the start of this wave.
  const p = world.player;
  store.writeSave({
    wave: n, score: world.score, stats: { ...world.stats }, taken: store.takenUpgrades,
    hull: p.hull, shield: p.shield, run: { ...world.run }, maxCombo: world.maxCombo,
    ship: world.shipId, savedAt: Date.now(),
  });
}

export function updateWave(dt) {
  const w = world.wave;
  if (!w) return;
  if (w.phase === 'intro') {
    w.timer -= dt;
    if (w.timer <= 0) w.phase = 'active';
    return;
  }
  if (w.phase === 'active') {
    let pending = false;
    for (const s of w.streams) {
      if (s.spawned >= s.count) continue;
      pending = true;
      if (s.kind === 'script') {
        s.elapsed += dt;
        const P = world.player.pos;
        while (s.spawned < s.count && s.events[s.spawned].t <= s.elapsed) {
          const ev = s.events[s.spawned++];
          spawnAsteroid(ev.size, {
            x: P.x + ev.x, y: P.y + ev.y, z: P.z - ASTEROID.spawnDistance,
            vx: 0, vy: 0, vz: 6, kind: ev.kind ?? 0,
          });
        }
        continue;
      }
      s.nextT -= dt;
      if (s.nextT > 0) continue;
      if (s.kind === 'asteroid') {
        spawnAsteroid(s.size);
      } else if (s.kind === 'enemy') {
        if (world.enemies.length >= s.maxAlive) { s.nextT = 0.4; continue; }
        const type = s.types[(Math.random() * s.types.length) | 0];
        if (!spawnEnemy(type, s.mods)) { s.nextT = 0.4; continue; }
      } else if (s.kind === 'boss') {
        spawnBoss();
      }
      s.spawned++;
      s.nextT = s.interval * rand(0.6, 1.4);
    }
    // Asteroid streams in the elite wave stop once the elite is gone.
    if (w.type === 5 && !world.boss && w.streams[0].spawned > 0) {
      w.streams.forEach((s) => { s.spawned = s.count; });
      pending = false;
    }
    if (!pending && world.enemies.length === 0 && !world.boss && world.asteroids.length === 0) {
      w.phase = 'clear';
      w.timer = 2.6;
      world.run.wavesCleared++;
      addBonus(SCORE.waveBonus);
      useGameStore.getState().showBanner(`WAVE ${w.n} CLEARED`, `+${SCORE.waveBonus} BONUS`, 'clear');
      audio.play('waveComplete');
      audio.omenStop(1500); // never leave the Elite's build hanging past its wave
    }
    return;
  }
  if (w.phase === 'clear') {
    w.timer -= dt;
    if (w.timer > 0) return;
    const store = useGameStore.getState();
    if (UPGRADE_WAVES_IN_CYCLE.includes(w.n % 5)) {
      const offers = rollOffers(world.stats, store.takenUpgrades);
      if (offers.length) {
        w.phase = 'upgrade';
        store.clearBanner();
        store.offerUpgrades(offers);
        return;
      }
    }
    startWave(w.n + 1);
  }
}
