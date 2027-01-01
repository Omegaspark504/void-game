// Roguelite upgrades: weighted rarity rolls, stack limits and build-compatibility filtering.

export const RARITY = {
  common: { label: 'COMMON', weight: 62, tier: 0 },
  rare: { label: 'RARE', weight: 28, tier: 1 },
  epic: { label: 'EPIC', weight: 10, tier: 2 },
};

const pct = (v) => `${Math.round(v * 100)}%`;

// value[tier] scales with rarity. rarities: which rarities this upgrade can roll at.
export const UPGRADES = {
  rapidFire: {
    name: 'RAPID FIRE', icon: 'Zap', rarities: ['common', 'rare', 'epic'], maxStacks: 6,
    value: [0.15, 0.25, 0.4],
    describe: (v) => `Primary cannons cycle ${pct(v)} faster.`,
    apply: (s, v) => { s.fireRate *= 1 + v; },
  },
  twinCannons: {
    name: 'TWIN CANNONS', icon: 'Crosshair', rarities: ['rare', 'epic'], maxStacks: 2,
    value: [1, 1, 1],
    describe: (v, s) => (s.guns <= 1 ? 'Fire from both wing cannons simultaneously.' : 'Adds a third, centre-line cannon.'),
    apply: (s) => { s.guns = Math.min(3, s.guns + 1); },
    compatible: (s) => s.guns < 3,
  },
  plasmaDamage: {
    name: 'PLASMA DAMAGE', icon: 'Flame', rarities: ['common', 'rare', 'epic'], maxStacks: 6,
    value: [0.2, 0.35, 0.55],
    describe: (v) => `Bolts deal ${pct(v)} more damage.`,
    apply: (s, v) => { s.damage *= 1 + v; },
  },
  reinforcedHull: {
    name: 'REINFORCED HULL', icon: 'ShieldPlus', rarities: ['common', 'rare', 'epic'], maxStacks: 5,
    value: [20, 35, 50],
    describe: (v) => `+${v} maximum hull and repairs ${v} hull now.`,
    apply: (s, v, p) => { s.maxHull += v; if (p) p.hull = Math.min(s.maxHull, p.hull + v); },
  },
  energyShield: {
    name: 'ENERGY SHIELD', icon: 'Shield', rarities: ['common', 'rare', 'epic'], maxStacks: 5,
    value: [20, 35, 50],
    describe: (v) => `+${v} shield capacity, fully recharged.`,
    apply: (s, v, p) => { s.maxShield += v; if (p) p.shield = s.maxShield; },
  },
  magnetCore: {
    name: 'MAGNET CORE', icon: 'Magnet', rarities: ['rare', 'epic'], maxStacks: 3,
    value: [1, 1, 2],
    describe: (v, s) => `Pulls power-ups in from ${(s.magnet + v) * 14 + 5}m away.`,
    apply: (s, v) => { s.magnet = Math.min(4, s.magnet + v); },
    compatible: (s) => s.magnet < 4,
  },
  overdrive: {
    name: 'OVERDRIVE', icon: 'Gauge', rarities: ['common', 'rare', 'epic'], maxStacks: 4,
    value: [0.08, 0.14, 0.2],
    describe: (v) => `+${pct(v)} manoeuvre and boost speed, faster boost recharge.`,
    apply: (s, v) => { s.speed *= 1 + v; s.boost *= 1 + v; },
  },
  criticalStrike: {
    name: 'CRITICAL STRIKE', icon: 'Target', rarities: ['common', 'rare', 'epic'], maxStacks: 5,
    value: [0.08, 0.12, 0.18],
    describe: (v) => `+${pct(v)} chance for bolts to deal double damage.`,
    apply: (s, v) => { s.crit = Math.min(0.6, s.crit + v); },
    compatible: (s) => s.crit < 0.6,
  },
};

export function stackCount(taken, id) {
  return taken.filter((t) => t.id === id).length;
}

function isAvailable(id, stats, taken) {
  const u = UPGRADES[id];
  if (stackCount(taken, id) >= u.maxStacks) return false;
  if (u.compatible && !u.compatible(stats)) return false;
  return true;
}

function rollRarity() {
  const total = Object.values(RARITY).reduce((a, r) => a + r.weight, 0);
  let x = Math.random() * total;
  for (const [k, r] of Object.entries(RARITY)) {
    x -= r.weight;
    if (x <= 0) return k;
  }
  return 'common';
}

export function rollOffers(stats, taken, count = 3) {
  const offers = [];
  const used = new Set();
  let guard = 0;
  while (offers.length < count && guard++ < 200) {
    const rarity = rollRarity();
    const pool = Object.keys(UPGRADES).filter(
      (id) => !used.has(id) && isAvailable(id, stats, taken) && UPGRADES[id].rarities.includes(rarity),
    );
    if (!pool.length) continue;
    const id = pool[(Math.random() * pool.length) | 0];
    used.add(id);
    const u = UPGRADES[id];
    const v = u.value[RARITY[rarity].tier];
    offers.push({ id, rarity, value: v, name: u.name, icon: u.icon, description: u.describe(v, stats), stacks: stackCount(taken, id) });
  }
  return offers;
}

export function applyUpgrade(stats, offer, player) {
  UPGRADES[offer.id].apply(stats, offer.value, player);
}
