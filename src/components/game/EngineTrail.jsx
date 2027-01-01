import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { world } from '../../systems/world';
import { PLAYER } from '../../config/gameConfig';
import { launchBoost } from '../../systems/launch';

// Engine light streaks: one camera-facing ribbon per engine, drawn through the engine's
// recent positions in world space, so it bends behind the ship as it strafes and banks.
// Its length follows the ship's speed: a stub when slowing, longer as you accelerate,
// longest on boost. No loose particles: just the clean streak.

const MAX = 64; // samples kept per engine
// Lengths are in world units and capped well short of the follow camera
// (15.5 units behind the ship, 20 on boost).
// SLOW is at minimum speed, FAST at full boost; everything in between is interpolated.
const SLOW = { len: 0.9, width: 0.15, alpha: 0.5 };
const FAST = { len: 8.5, width: 0.3, alpha: 1 };
const MAX_AGE = 0.5; // seconds; older samples are dropped (e.g. while paused)

const vert = /* glsl */ `
  attribute vec2 aUv;
  varying vec2 vUv;
  void main() {
    vUv = aUv;
    gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.0);
  }
`;
const frag = /* glsl */ `
  uniform vec3 uColor; uniform float uBoost; uniform float uAlpha; uniform float uTime;
  varying vec2 vUv;
  void main() {
    float t = vUv.x;            // 0 at the nozzle, 1 at the tail
    float s = abs(vUv.y);       // 0 on the centre line, 1 at the edge
    float edge = 1.0 - s * s;
    float core = exp(-s * s * 9.0);
    float fade = pow(1.0 - t, 1.35);
    float flick = 0.93 + 0.07 * sin(t * 30.0 - uTime * 46.0);
    vec3 hot = vec3(0.86, 0.96, 1.0);
    vec3 col = mix(uColor, hot, core * (1.0 - t) * 0.85);
    float a = edge * fade * flick * uAlpha;
    gl_FragColor = vec4(col * a * (1.2 + 1.0 * uBoost), a);
  }
`;

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const view = new THREE.Vector3();
const side = new THREE.Vector3();

function makeTrail(color) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(MAX * 2 * 3);
  const uv = new Float32Array(MAX * 2 * 2);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('aUv', new THREE.BufferAttribute(uv, 2).setUsage(THREE.DynamicDrawUsage));
  const idx = [];
  for (let i = 0; i < MAX - 1; i++) {
    const a = i * 2, b = a + 1, c = a + 2, d = a + 3;
    idx.push(a, b, c, b, d, c);
  }
  geo.setIndex(idx);
  geo.setDrawRange(0, 0);
  const mat = new THREE.ShaderMaterial({
    vertexShader: vert, fragmentShader: frag,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uBoost: { value: 0 }, uAlpha: { value: 0 }, uTime: { value: 0 } },
  });
  // ring buffer of samples: x, y, z, time
  return { geo, mat, pos, uv, hist: new Float32Array(MAX * 4), head: 0, count: 0 };
}

// getEngines(outArray, time) fills world positions of each engine nozzle for this frame;
// getPower() is the same engine power the flame uses (2 = boosting).
export default function EngineTrail({ engineCount, getEngines, getPower, getAlive, color = '#47c9ff' }) {
  const trails = useMemo(() => Array.from({ length: engineCount }, () => makeTrail(color)), [engineCount, color]);
  const points = useMemo(() => Array.from({ length: engineCount }, () => new THREE.Vector3()), [engineCount]);
  const boost = useRef(0);

  useEffect(() => {
    const onRebase = (dz) => trails.forEach((tr) => { for (let i = 0; i < MAX; i++) tr.hist[i * 4 + 2] += dz; });
    world.rebaseListeners.add(onRebase);
    return () => {
      world.rebaseListeners.delete(onRebase);
      trails.forEach((tr) => { tr.geo.dispose(); tr.mat.dispose(); });
    };
  }, [trails]);

  useFrame(({ camera, clock }, dt) => {
    const now = clock.elapsedTime;
    const power = getPower();
    const alive = getAlive();
    // 0 at minimum speed, 1 at boost speed (the sim already eases speed changes);
    // a short extra ease keeps the streak from twitching
    const speed = world.player?.speed ?? PLAYER.cruiseSpeed;
    const k = Math.max(launchBoost(), Math.min(1, Math.max(0, (speed - PLAYER.minSpeed) / (PLAYER.boostSpeed - PLAYER.minSpeed))));
    boost.current += (k - boost.current) * (1 - Math.exp(-dt * 10));
    const b = boost.current;
    const maxLen = SLOW.len + (FAST.len - SLOW.len) * Math.pow(b, 0.85);
    const width = SLOW.width + (FAST.width - SLOW.width) * b;
    const fuel = Math.min(1, power / 1.2); // dims with fuel, like the flame
    const alpha = (SLOW.alpha + (FAST.alpha - SLOW.alpha) * b) * (power >= 2 ? 1 : fuel);
    if (alive) getEngines(points, now);

    trails.forEach((tr, ei) => {
      tr.mat.uniforms.uTime.value = now;
      tr.mat.uniforms.uBoost.value = b;
      tr.mat.uniforms.uAlpha.value = alpha;
      if (alive) {
        const p = points[ei];
        tr.head = (tr.head + 1) % MAX;
        const h = tr.head * 4;
        tr.hist[h] = p.x; tr.hist[h + 1] = p.y; tr.hist[h + 2] = p.z; tr.hist[h + 3] = now;
        tr.count = Math.min(MAX, tr.count + 1);
      }
      // walk back from the newest sample until the streak reaches its length
      const pts = tr.pts || (tr.pts = new Float32Array(MAX * 4)); // x, y, z, t (0..1 along)
      let n = 0;
      let cum = 0;
      for (let k = 0; k < tr.count; k++) {
        const j = ((tr.head - k + MAX) % MAX) * 4;
        if (now - tr.hist[j + 3] > MAX_AGE) break;
        let x = tr.hist[j], y = tr.hist[j + 1], z = tr.hist[j + 2];
        if (n > 0) {
          const o = (n - 1) * 4;
          const dx = x - pts[o], dy = y - pts[o + 1], dz = z - pts[o + 2];
          const seg = Math.hypot(dx, dy, dz);
          if (seg > 30) break; // a jump (new run, respawn): don't bridge it
          if (cum + seg >= maxLen) {
            // clip the last segment so the streak ends exactly at maxLen
            const f = seg > 1e-6 ? (maxLen - cum) / seg : 0;
            x = pts[o] + dx * f; y = pts[o + 1] + dy * f; z = pts[o + 2] + dz * f;
            cum = maxLen;
          } else cum += seg;
        }
        const o = n * 4;
        pts[o] = x; pts[o + 1] = y; pts[o + 2] = z; pts[o + 3] = cum / maxLen;
        n++;
        if (cum >= maxLen) break;
      }
      if (n < 2) { tr.geo.setDrawRange(0, 0); return; }
      for (let k = 0; k < n; k++) {
        const o = k * 4, op = Math.max(0, k - 1) * 4, on = Math.min(n - 1, k + 1) * 4;
        tmpA.set(pts[o], pts[o + 1], pts[o + 2]);
        tmpB.set(pts[op] - pts[on], pts[op + 1] - pts[on + 1], pts[op + 2] - pts[on + 2]);
        view.copy(camera.position).sub(tmpA);
        side.crossVectors(tmpB, view);
        const len = side.length();
        if (len > 1e-6) side.multiplyScalar(1 / len); else side.set(1, 0, 0);
        const t = pts[o + 3];
        const w = width * (0.25 + 0.75 * Math.sqrt(1 - t));
        const v = k * 6;
        tr.pos[v] = tmpA.x + side.x * w; tr.pos[v + 1] = tmpA.y + side.y * w; tr.pos[v + 2] = tmpA.z + side.z * w;
        tr.pos[v + 3] = tmpA.x - side.x * w; tr.pos[v + 4] = tmpA.y - side.y * w; tr.pos[v + 5] = tmpA.z - side.z * w;
        const u = k * 4;
        tr.uv[u] = t; tr.uv[u + 1] = 1;
        tr.uv[u + 2] = t; tr.uv[u + 3] = -1;
      }
      tr.geo.attributes.position.needsUpdate = true;
      tr.geo.attributes.aUv.needsUpdate = true;
      tr.geo.setDrawRange(0, (n - 1) * 6);
    });
  });

  return trails.map((tr, i) => (
    <mesh key={i} geometry={tr.geo} material={tr.mat} frustumCulled={false} renderOrder={2} />
  ));
}
