// GLB loading + normalisation. Every model is centred, scaled to a target length and
// rotated so its nose points down -Z, letting gameplay code ignore per-asset quirks.
import * as THREE from 'three';
import { useGLTF } from '@react-three/drei';
import { useMemo } from 'react';
import { SHIPS, ENEMY_MODELS } from '../../config/gameConfig';

export function preloadModels() {
  Object.values(SHIPS).forEach((s) => useGLTF.preload(s.model));
  Object.values(ENEMY_MODELS).forEach((m) => useGLTF.preload(m.model));
}

// `tweak(material, mesh)` may adjust a material in place or return a replacement.
export function normalizeModel(scene, { length, rotationY = 0, rotationZ = 0 }, { cloneMaterials = false, tweak, shadows = true } = {}) {
  const root = scene.clone(true);
  const inner = new THREE.Group();
  inner.add(root);
  inner.rotation.set(0, rotationY, rotationZ); // roll (Z) corrects models authored tilted
  const wrapper = new THREE.Group();
  wrapper.add(inner);
  wrapper.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(inner);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  const k = length / size.z;
  inner.scale.setScalar(k);
  inner.position.copy(center).multiplyScalar(-k);
  root.traverse((o) => {
    if (!o.isMesh) return;
    o.frustumCulled = true;
    if (cloneMaterials) o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone();
    const list = Array.isArray(o.material) ? o.material : [o.material];
    const out = list.map((m0) => {
      m0.envMapIntensity = 1.1;
      const m = (tweak && tweak(m0, o)) || m0;
      // baselines used by setFlash, captured after tweaks
      m.userData.baseEmissive = m.emissive ? m.emissive.clone() : null;
      m.userData.baseEmissiveIntensity = m.emissiveIntensity ?? 1;
      m.userData.baseEmissiveMap = m.emissiveMap || null;
      return m;
    });
    o.material = Array.isArray(o.material) ? out : out[0];
    // opaque hull parts cast and receive the sun's soft shadows; glass/canopies don't
    const opaque = out.every((m) => !m.transparent);
    o.castShadow = shadows && opaque;
    o.receiveShadow = shadows;
  });
  wrapper.userData.size = size.multiplyScalar(k);
  return wrapper;
}

export function useShipModel(def, opts) {
  const { scene } = useGLTF(def.model);
  return useMemo(() => normalizeModel(scene, def, opts), [scene, def]); // eslint-disable-line react-hooks/exhaustive-deps
}

// Sets a hit flash (0..1) on every material of a model whose materials were cloned.
const WHITE = new THREE.Color('#ffffff');
function materialsOf(object) {
  if (!object.userData.mats) {
    const list = [];
    object.traverse((o) => {
      if (o.isMesh) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.emissive && list.push(m));
    });
    object.userData.mats = list;
  }
  return object.userData.mats;
}

// A 1x1 white emissive map: swapping a material's emissive map for this (instead of
// removing it) gives a full-body flash without changing the shader program, so the first
// hit never stalls on a shader compile.
const FLASH_MAP = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
FLASH_MAP.colorSpace = THREE.SRGBColorSpace;
FLASH_MAP.needsUpdate = true;

export function setFlash(object, amount, color = WHITE) {
  const on = amount > 0;
  if (!on && !object.userData.flashing) return;
  object.userData.flashing = on;
  for (const m of materialsOf(object)) {
    if (on) {
      if (m.emissiveMap) m.emissiveMap = FLASH_MAP;
      m.emissive.copy(color);
      m.emissiveIntensity = amount * 1.6;
    } else {
      if (m.emissiveMap !== m.userData.baseEmissiveMap) m.emissiveMap = m.userData.baseEmissiveMap;
      if (m.userData.baseEmissive) m.emissive.copy(m.userData.baseEmissive);
      m.emissiveIntensity = m.userData.baseEmissiveIntensity;
    }
  }
}
