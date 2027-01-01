import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { world } from '../../systems/world';
import { POWER_INFO } from '../../systems/CombatSystem';
import { getGlowTexture } from './proceduralAssets';

const MAX = 10;

// Glowing, rotating, bobbing collectibles. A small pool of meshes is reused.
export default function PowerUpManager() {
  const items = useRef([]);
  const res = useMemo(() => {
    const core = new THREE.OctahedronGeometry(0.9, 0);
    const shell = new THREE.IcosahedronGeometry(1.5, 1);
    const ring = new THREE.TorusGeometry(2.1, 0.07, 8, 48);
    const colors = Object.fromEntries(Object.entries(POWER_INFO).map(([k, v]) => [k, new THREE.Color(v.color)]));
    return { core, shell, ring, colors };
  }, []);
  const slots = useMemo(() => Array.from({ length: MAX }, () => ({
    coreMat: new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }),
    shellMat: new THREE.MeshBasicMaterial({ color: '#ffffff', wireframe: true, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    ringMat: new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
    glowMat: new THREE.SpriteMaterial({ map: getGlowTexture(), color: '#ffffff', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.8 }),
    // tall light pillar so pickups pop out of busy backgrounds
    beamMat: new THREE.SpriteMaterial({ map: getGlowTexture(), color: '#ffffff', blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5, toneMapped: false }),
  })), []);
  useEffect(() => () => {
    res.core.dispose(); res.shell.dispose(); res.ring.dispose();
    slots.forEach((s) => Object.values(s).forEach((m) => m.dispose()));
  }, [res, slots]);

  useFrame(() => {
    const P = world.player?.pos;
    if (!P) return;
    for (let i = 0; i < MAX; i++) {
      const g = items.current[i];
      if (!g) continue;
      const u = world.powerups[i];
      g.visible = !!u;
      if (!u) continue;
      const col = res.colors[u.kind];
      const s = slots[i];
      s.coreMat.color.copy(col).multiplyScalar(2.2);
      s.shellMat.color.copy(col).multiplyScalar(1.4);
      s.ringMat.color.copy(col).multiplyScalar(1.6);
      s.glowMat.color.copy(col);
      s.beamMat.color.copy(col).multiplyScalar(1.3);
      const fade = u.life < 3 ? 0.4 + 0.6 * Math.abs(Math.sin(u.t * 10)) : 1;
      const beat = 0.85 + 0.15 * Math.sin(u.t * 6);
      s.glowMat.opacity = 0.85 * fade;
      s.beamMat.opacity = 0.5 * fade * beat;
      g.position.set(u.x, u.y + Math.sin(u.t * 2.4) * 0.6, P.z + u.rz);
      const [core, shell, ring, glow] = g.children;
      glow.scale.setScalar(7.5 + 1.2 * Math.sin(u.t * 6));
      core.rotation.set(u.t * 1.6, u.t * 2.2, 0);
      shell.rotation.set(-u.t * 0.7, u.t * 0.5, 0);
      ring.rotation.set(Math.PI / 2 + Math.sin(u.t) * 0.4, 0, u.t * 1.5);
    }
  });

  return slots.map((s, i) => (
    <group key={i} ref={(el) => (items.current[i] = el)} visible={false}>
      <mesh geometry={res.core} material={s.coreMat} />
      <mesh geometry={res.shell} material={s.shellMat} />
      <mesh geometry={res.ring} material={s.ringMat} />
      <sprite material={s.glowMat} scale={7} />
      <sprite material={s.beamMat} scale={[1.6, 26, 1]} />
    </group>
  ));
}
