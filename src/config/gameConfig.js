// Central tuning file. Every gameplay number lives here so balance can be adjusted in one place.

export const VERSION = 'v1.0.0';

export const BOUNDS = { x: 38, y: 22 };

export const PLAYER = {
  radius: 1.9,
  cruiseSpeed: 46,
  maxSpeed: 72,
  minSpeed: 24,
  boostSpeed: 118,
  boostDrain: 30, // per second
  // Boost never regenerates on its own: it is refuelled only by breaking asteroids.
  boostPerSmallAsteroid: 7,
  boostPerLargeAsteroid: 16,
  boostPerFighter: 10, // a little fuel from each enemy ship you destroy
  oreFuelBonus: 1.6, // gold-veined ore rocks give extra fuel
  startBoost: 35, // runs start part-empty so the first rocks visibly refuel the bar
  boostMinToStart: 10,
  strafeSpeed: 30,
  steerSpeed: 26,
  mouseDeadzone: 0.06,
  shieldRegenDelay: 4.5,
  shieldRegenRate: 7,
  invulnAfterHit: 0.35,
  projectileSpeed: 430,
  projectileLife: 1.15,
  projectileRadius: 0.55,
  aimDepth: 150,
  aimAssistPx: 70,
};

export const NOVA = { cooldown: 18, radius: 58, damage: 260 };

// Chain multiplier. Each [kills, multiplier] pair is a tier; early tiers come quickly so
// the multiplier gets going, later ones ask for a real streak. Asteroids are hard to hit,
// so the window to land the next kill is generous, tightening a little as the tier rises.
export const COMBO = {
  tiers: [[0, 1], [2, 1.5], [4, 2], [7, 2.5], [10, 3], [14, 4], [19, 5], [25, 6], [32, 8]],
  window: 4.6,      // seconds to land the next kill at the lowest tier
  minWindow: 3.4,   // ... and at the top tier
  shieldHitKeep: 0.5, // a hit on the shield halves the chain; a hit on the hull ends it
};

export const SCORE = {
  smallAsteroid: 10,
  largeAsteroid: 25,
  alienFighter: 100,
  elite: 250,
  waveBonus: 200,
};

export const ASTEROID = {
  large: { radius: [4.2, 6.2], hp: 55, damage: 28, children: 3 },
  small: { radius: [1.3, 2.1], hp: 12, damage: 12 },
  spawnDistance: 380,
};

export const ENEMY = {
  spawnDistance: 430,
  // Fighters close in to knife-fighting range ahead of the player, then dive even closer.
  holdDistance: [30, 58],
  diveDistance: 17,
  fireMinDistance: 11,
  maxLateralSpeed: 42,
  aimLead: 0.85,
  // When the player's crosshair sits on a fighter while firing, it jinks sideways.
  evade: { impulse: 46, cooldown: [1.4, 2.8], chance: 0.75 },
  // telegraph: seconds of visible/audible charge-up before each shot or burst
  wraith: { hp: 85, radius: 6.2, speed: 1.0, fireInterval: 2.0, shotSpeed: 92, damage: 9, burst: 1, contactDamage: 28, telegraph: 0.5 },
  raider: { hp: 70, radius: 5.6, speed: 1.15, fireInterval: 2.5, shotSpeed: 84, damage: 6, burst: 3, contactDamage: 24, telegraph: 0.55 },
};

export const ELITE = { hp: 1500, radius: 14, holdDistance: 105, shotSpeed: 50, damage: 10 };

export const POWERUP = {
  collectRadius: 4.5,
  magnetRangePerLevel: 14,
  life: 16,
  driftSpeed: 14,
  tempDuration: 10,
  dropChance: { small: 0.03, large: 0.11, fighter: 0.28 },
  dropPerThreat: 0.25, // drop chances grow 25% per threat level
  // salvage: every fighter kill patches the hull and tops up the shield a little,
  // more at higher threat levels
  salvage: { hull: 2, shield: 5, perThreat: 1 },
  // a rare extra repair or shield orb from a fighter kill (when no other drop fell)
  rareOrbChance: 0.06,
  weights: { repair: 24, shield: 24, rapid: 18, multi: 16, nova: 14 },
};

// Game feel: freeze frames, attack wind-ups, input forgiveness.
export const FEEL = {
  hitstop: { fighterKill: 0.055, largeRock: 0.03, nova: 0.06, bossPhase: 0.12, bossKill: 0.2, death: 0.14 },
  hitstopGap: 0.14, // small freezes closer together than this are skipped so rapid kills never stutter
  telegraphMin: 0.38, // wind-ups never get shorter than this, however hard the wave
  bossTelegraph: 0.9,
  inputBuffer: 0.18, // Q pressed this long before Nova is ready still fires
  shieldBreakGrace: 0.6,
  // Low-hull alarm: the screen border pulses red at a steady fast tempo (seconds per beat).
  lowHull: { threshold: 0.35, beat: 0.4, alarmRate: [1.45, 1.75] }, // siren speed at the threshold .. near zero
  // Low shield: a soft mustard ambient glow breathes around the border until it breaks.
  lowShield: { threshold: 0.3, breath: 1.7 }, // the hit that breaks the shield never spills into the hull
};

export const UPGRADE_WAVES_IN_CYCLE = [2, 4, 0]; // wave % 5

// The player's ship. rotationY turns the model so its nose points down -Z (the flight direction).
export const PLAYER_SHIP_ID = 'interceptor';
export const SHIPS = {
  interceptor: {
    id: 'interceptor',
    name: 'VX-7 INTERCEPTOR',
    role: 'Balanced strike fighter',
    model: '/models/elite.glb',
    rotationY: Math.PI,
    length: 7.2,
    stats: { maxHull: 100, maxShield: 100, fireRate: 8, damage: 10, speed: 1, boost: 1 },
    engines: [[-1.32, -0.42, 3.15], [1.32, -0.42, 3.15]],
    guns: [[-1.55, -0.3, -1.6], [1.55, -0.3, -1.6]],
  },
};

export const ENEMY_MODELS = {
  wraith: { model: '/models/fighter.glb', rotationY: Math.PI, length: 14.5 },
  raider: { model: '/models/raider.glb', rotationY: 0, length: 13 },
  elite: { model: '/models/dvergr.glb', rotationY: Math.PI, length: 36 },
};

export const QUALITY = {
  // dpr is the maximum render scale; it is lowered automatically if the frame rate drops.
  // shadows: shadow-map size (0 = off). ao: screen-space ambient occlusion. godRays: volumetric
  // sun shafts (sample count, 0 = off). blurSamples: motion-blur taps (0 = off).
  // reflector: hangar deck reflection resolution (0 = plain glossy deck).
  low: { dpr: 1, bloom: false, smaa: false, shadows: 0, ao: false, godRays: 0, blurSamples: 0, reflector: 0, streaks: 700, chunks: 40, stars: 2500, dust: 250, debris: 40, particles: 2500 },
  medium: { dpr: 1, bloom: true, smaa: true, shadows: 1024, ao: false, godRays: 36, blurSamples: 6, reflector: 512, streaks: 1200, chunks: 80, stars: 5000, dust: 450, debris: 80, particles: 4000 },
  high: { dpr: 1.5, bloom: true, smaa: true, shadows: 2048, ao: true, godRays: 60, blurSamples: 10, reflector: 1024, streaks: 2000, chunks: 120, stars: 8000, dust: 650, debris: 120, particles: 6000 },
};
