import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { world } from '../../systems/world';
import { coach } from '../../systems/onboarding';
import { makeAsteroidGeometry, makeRockMaterial, makeIceMaterial, makeOreMaterial } from './proceduralAssets';

const PER_MESH = 90;
const VARIANTS = 3;
const o = new THREE.Object3D();
const c = new THREE.Color();

// Three sculpted shapes x three materials (rock / ice / ore) = nine instanced meshes.
// Each casts and receives the sun's soft shadows.
// "Yellow paint" fallback: when the player has been out of boost fuel for a while, the
// nearest rocks get a soft pulsing gold halo (gold = the boost bar's colour).
const MARKERS = 3;
function FuelMarkers() {
  const geo = useMemo(() => new THREE.PlaneGeometry(2, 2), []);
  // a soft glowing ring drawn in the shader: no hard edges, no corners
  const mats = useMemo(() => Array.from({ length: MARKERS }, () => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
    uniforms: { uOpacity: { value: 0 }, uColor: { value: new THREE.Color('#ffc83a') } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform float uOpacity; uniform vec3 uColor; varying vec2 vUv; void main(){ float r = length(vUv); float ring = exp(-pow((r - 0.78) * 9.0, 2.0)); float halo = smoothstep(1.0, 0.55, r) * 0.18; gl_FragColor = vec4(uColor * (ring + halo) * uOpacity, 1.0); }',
  })), []);
  const refs = useRef([]);
  useEffect(() => () => { geo.dispose(); mats.forEach((m) => m.dispose()); }, [geo, mats]);
  useFrame(({ camera, clock }) => {
    const t = clock.elapsedTime;
    for (let i = 0; i < MARKERS; i++) {
      const m = refs.current[i];
      if (!m) continue;
      const a = coach.paint[i];
      m.visible = !!a && world.asteroids.includes(a);
      if (!m.visible) continue;
      const pulse = 0.5 + 0.5 * Math.sin(t * 5 - i);
      m.position.set(a.x, a.y, a.z);
      m.quaternion.copy(camera.quaternion);
      m.scale.setScalar(a.r * (1.5 + 0.12 * pulse));
      mats[i].uniforms.uOpacity.value = 0.35 + 0.35 * pulse;
    }
  });
  return mats.map((mat, i) => <mesh key={i} ref={(el) => (refs.current[i] = el)} geometry={geo} material={mat} visible={false} frustumCulled={false} />);
}

export default function AsteroidManager() {
  const refs = useRef([]);
  const geos = useMemo(() => [11, 23, 37].map((s) => makeAsteroidGeometry(s, 4)), []);
  const mats = useMemo(() => [makeRockMaterial(), makeIceMaterial(), makeOreMaterial()], []);
  useEffect(() => () => { geos.forEach((g) => g.dispose()); mats.forEach((m) => m.dispose()); }, [geos, mats]);

  useFrame((state) => {
    mats[2].userData.uTime.value = state.clock.elapsedTime;
    const counts = new Array(VARIANTS * mats.length).fill(0);
    for (const a of world.asteroids) {
      const slot = (a.kind || 0) * VARIANTS + a.variant;
      const mesh = refs.current[slot];
      const i = counts[slot];
      if (!mesh || i >= PER_MESH) continue;
      o.position.set(a.x, a.y, a.z);
      o.rotation.set(a.rx, a.ry, a.rzRot);
      o.scale.set(a.r * a.sx, a.r * a.sy, a.r * a.sz);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      const f = a.flash > 0 ? 2.6 : a.tint;
      c.setRGB(f, f * (a.flash > 0 ? 0.85 : 0.97), f * (a.flash > 0 ? 0.7 : 0.94));
      mesh.setColorAt(i, c);
      counts[slot]++;
    }
    refs.current.forEach((mesh, slot) => {
      if (!mesh) return;
      mesh.count = counts[slot];
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    });
  });

  const meshes = [];
  mats.forEach((mat, k) => geos.forEach((g, v) => {
    const slot = k * VARIANTS + v;
    meshes.push(
      <instancedMesh key={slot} ref={(el) => {
        refs.current[slot] = el;
        if (el && !el.instanceColor) el.setColorAt(0, c.set('#ffffff'));
      }} args={[g, mat, PER_MESH]} frustumCulled={false} castShadow receiveShadow />,
    );
  }));
  meshes.push(<FuelMarkers key="fuel-markers" />);
  return meshes;
}
