// Badge artwork for upgrades and the Nova ability (originals in /logos). Each has the
// colour its soft glow uses, picked from the badge itself.
import rapidFire from '../../assets/icons/rapid_fire.png';
import twinCannons from '../../assets/icons/twin_cannons.png';
import plasmaDamage from '../../assets/icons/plasma_damage.png';
import reinforcedHull from '../../assets/icons/reinforced_hull.png';
import energyShield from '../../assets/icons/energy_shield.png';
import magnetCore from '../../assets/icons/magnet_core.png';
import overdrive from '../../assets/icons/overdrive.png';
import criticalStrike from '../../assets/icons/critical_strike.png';
import nova from '../../assets/icons/nova.png';

export const UPGRADE_ICONS = {
  rapidFire: { src: rapidFire, glow: '#ffc24a' },
  twinCannons: { src: twinCannons, glow: '#3fb6ff' },
  plasmaDamage: { src: plasmaDamage, glow: '#b86bff' },
  reinforcedHull: { src: reinforcedHull, glow: '#5aa8ff' },
  energyShield: { src: energyShield, glow: '#4cb8ff' },
  magnetCore: { src: magnetCore, glow: '#6fc3ff' },
  overdrive: { src: overdrive, glow: '#ff9d3a' },
  criticalStrike: { src: criticalStrike, glow: '#ff4d5e' },
};

export const NOVA_ICON = { src: nova, glow: '#b07cff' };

// preload so the art is decoded before the first upgrade screen / HUD appears
[...Object.values(UPGRADE_ICONS), NOVA_ICON].forEach(({ src }) => { const img = new Image(); img.src = src; });
