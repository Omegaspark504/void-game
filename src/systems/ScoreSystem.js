import { world } from './world';
import { COMBO } from '../config/gameConfig';
import { floatText } from './effects';
import { audio } from './AudioSystem';

const TOP = COMBO.tiers.length - 1;

export function tierIndex(combo) {
  let i = 0;
  while (i < TOP && combo >= COMBO.tiers[i + 1][0]) i++;
  return i;
}
export const comboWindow = (combo) => COMBO.window + (COMBO.minWindow - COMBO.window) * (tierIndex(combo) / TOP);

export function addKill(base, x, y, rz, color = '#e8fbff') {
  const before = tierIndex(world.combo);
  world.combo += 1;
  const tier = tierIndex(world.combo);
  world.comboTimer = comboWindow(world.combo);
  world.maxCombo = Math.max(world.maxCombo, world.combo);
  world.multiplier = COMBO.tiers[tier][1];
  if (tier > before) audio.play('comboUp', { rate: 0.9 + tier * 0.07 });
  const pts = Math.round(base * world.multiplier);
  world.score += pts;
  floatText(x, y, rz, `+${pts}`, color, base >= 100);
  return pts;
}

export function addBonus(pts) {
  world.score += pts;
}

export function resetCombo() {
  world.combo = 0;
  world.multiplier = 1;
  world.comboTimer = 0;
}

// Getting hit: the shield soaks part of the penalty, the hull takes all of it.
export function loseCombo(shielded) {
  if (world.combo <= 0) return;
  if (!shielded) { resetCombo(); return; }
  world.combo = Math.floor(world.combo * COMBO.shieldHitKeep);
  if (world.combo <= 0) { resetCombo(); return; }
  world.multiplier = COMBO.tiers[tierIndex(world.combo)][1];
  world.comboTimer = Math.max(world.comboTimer, comboWindow(world.combo) * 0.5);
}

export function updateCombo(dt) {
  if (world.combo <= 0) return;
  world.comboTimer -= dt;
  if (world.comboTimer <= 0) resetCombo();
}
