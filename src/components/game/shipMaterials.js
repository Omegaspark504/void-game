// Material upgrades applied to the loaded GLB ships.
import * as THREE from 'three';
import { applyPaint } from './shipPaint';
import { addRimLight } from './proceduralAssets';

// Standard -> Physical, keeping every texture and value, so the hull can take a clear coat.
export function toPhysical(m) {
  if (m.isMeshPhysicalMaterial || !m.isMeshStandardMaterial) return m;
  const p = new THREE.MeshPhysicalMaterial();
  THREE.MeshStandardMaterial.prototype.copy.call(p, m);
  p.defines = { STANDARD: '', PHYSICAL: '' };
  return p;
}

// Player ship: lacquered panels (clear coat over the PBR metal), HDR emissive lights that
// bloom, and the user's chosen panel paint.
export function playerShipTweak(m) {
  const p = toPhysical(m);
  if (p.isMeshPhysicalMaterial) {
    p.clearcoat = 0.4;
    p.clearcoatRoughness = 0.26;
    p.envMapIntensity = 1.25;
  }
  if (p.emissiveMap) p.emissiveIntensity = 2.6;
  applyPaint(p);
  return p;
}

// Alien hulls: their own light strips become hot HDR red; plain hulls get a faint red wash.
export function alienTweak(m) {
  if (!m.emissive) return m;
  if (m.emissiveMap) {
    m.emissive.set('#ff5040');
    m.emissiveIntensity = 2.4;
  } else {
    m.emissive.set('#5a0a0a');
    m.emissiveIntensity = 0.35;
  }
  m.envMapIntensity = 1.0;
  // hostile red fresnel outline so fighters read clearly against dark space
  if (!m.transparent) addRimLight(m, '#ff3020', 0.9, 2.2);
  return m;
}
