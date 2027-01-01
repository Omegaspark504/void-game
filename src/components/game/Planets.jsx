import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { useGameStore } from '../../store/gameStore';
import { world } from '../../systems/world';

// Background planets from "Various Planets" by feivelyn (Sketchfab, CC BY 4.0).
// They use their own shader: bright all round with only soft shading toward the sun,
// a glowing atmosphere rim, an even outer glow, a ring, drifting clouds, and glowing lava.
const URL = '/models/planets.glb';
useGLTF.preload(URL);

// atmo: rim and glow colour; ring: ring tint; seed varies the ring's band pattern
const LOOK = {
  continental: { atmo: '#6fb6ff', atmoStr: 1.4, glow: 1.0, ring: '#c3d2e6', seed: 1.3 },
  gas: { atmo: '#ffcf9a', atmoStr: 1.1, glow: 0.9, ring: '#dcbb8e', seed: 4.1 },
  lava: { atmo: '#ff6a3a', atmoStr: 1.2, glow: 1.0, ring: '#b07a5c', seed: 7.7, emissive: 1.8 },
  frozen: { atmo: '#cfeeff', atmoStr: 1.3, glow: 0.95, ring: '#e2efff', seed: 2.6 },
  smac: { atmo: '#9cf7d6', atmoStr: 1.2, glow: 0.9, ring: '#a6dcc8', seed: 5.4 },
  barren: { atmo: '#d8c3a8', atmoStr: 0.6, glow: 0.55, ring: '#bcaa90', seed: 9.2 },
};
// ring extent, in planet radii
const RING_IN = 1.32;
const RING_OUT = 2.2;
// how far the outer glow reaches, in planet radii
const GLOW_REACH = 2.0;
const IDS = Object.keys(LOOK);
// one world per 5-wave loop; the menus show the first loop's worlds, so starting a
// run keeps the same sky and the first change comes at wave 6
const ORDER = ['gas', 'lava', 'frozen', 'smac', 'barren', 'continental'];

// main planet and a distant second body, both centred on the camera like a skybox
const SLOTS = [
// open: how far the ring is opened toward the camera (degrees, 0 = edge-on line);
// roll: how much the ring is tilted on screen (degrees)
  { position: [1150, 420, -1750], radius: 280, open: 27, roll: -22, spin: 0.004 },
  { position: [-1250, -260, -1700], radius: 80, open: 32, roll: 18, spin: 0.006 },
];

const vert = /* glsl */ `
  #ifdef HAS_TANGENT
  attribute vec4 tangent;
  varying vec3 vT;
  varying vec3 vB;
  #endif
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vN = normalize(mat3(modelMatrix) * normal);
    #ifdef HAS_TANGENT
    vT = normalize(mat3(modelMatrix) * tangent.xyz);
    vB = cross(vN, vT) * tangent.w;
    #endif
    vV = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const frag = /* glsl */ `
  uniform sampler2D map;
  #ifdef HAS_NORMAL
  uniform sampler2D normalMap;
  #endif
  #ifdef HAS_EMISSIVE
  uniform sampler2D emissiveMap;
  uniform float uEmissive;
  #endif
  uniform vec3 uSun;
  uniform vec3 uAtmo;
  uniform float uAtmoStr;
  uniform float uOpacity;
  #ifdef HAS_TANGENT
  varying vec3 vT;
  varying vec3 vB;
  #endif
  varying vec2 vUv;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vec4 tex = texture2D(map, vUv);
    vec3 Ng = normalize(vN);
    vec3 N = Ng;
    #if defined(HAS_NORMAL) && defined(HAS_TANGENT)
    vec3 nm = texture2D(normalMap, vUv).xyz * 2.0 - 1.0;
    N = normalize(normalize(vT) * nm.x + normalize(vB) * nm.y + Ng * nm.z);
    #endif
    vec3 V = normalize(vV);
    float ndl = max(dot(N, uSun), 0.0);
        vec3 col = tex.rgb * (0.62 + 0.55 * ndl);
    #ifdef HAS_EMISSIVE
    col += texture2D(emissiveMap, vUv).rgb * uEmissive;
    #endif
    float alpha = 1.0;
    #ifdef IS_CLOUD
    alpha = tex.a;
    #else
    // atmosphere scattering on the lit limb
    float fres = pow(1.0 - max(dot(Ng, V), 0.0), 2.6);
    col += uAtmo * fres * 1.3 * uAtmoStr;
    #endif
    gl_FragColor = vec4(col, alpha * uOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

// The camera always sits at the same offset from a background planet, so its axis
// can be set from that view: the ring opens by \`open\` degrees toward the camera and
// leans by \`roll\` on screen. Returns the rotation taking +Y onto that axis.
function axisFor(slot) {
  const v = new THREE.Vector3(...slot.position).negate().normalize(); // planet -> camera
  const up = new THREE.Vector3(0, 1, 0);
  const u = up.sub(v.clone().multiplyScalar(up.dot(v))).normalize();
  const r = THREE.MathUtils.degToRad(slot.roll);
  const w = new THREE.Vector3().crossVectors(v, u);
  u.multiplyScalar(Math.cos(r)).addScaledVector(w, Math.sin(r));
  const o = THREE.MathUtils.degToRad(slot.open);
  const n = v.multiplyScalar(Math.sin(o)).addScaledVector(u, Math.cos(o)).normalize();
  return new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), n);
}
const AXES = SLOTS.map(axisFor);

// Saturn-style ring: banded dust with a Cassini-like gap, lit by the sun from either
// face, with the planet's shadow falling across it.
const ringVert = /* glsl */ `
  varying float vR; varying vec3 vW;
  void main() {
    vR = length(position.xy);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vW = wp.xyz;
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const ringFrag = /* glsl */ `
  uniform vec3 uColor; uniform vec3 uSun; uniform vec3 uNormal; uniform vec3 uCenter;
  uniform float uRadius; uniform float uSeed; uniform float uOpacity;
  varying float vR; varying vec3 vW;
  float h(float x) { return fract(sin(x * 127.1 + uSeed * 31.7) * 43758.5453); }
  float bandNoise(float x) { float i = floor(x); float f = fract(x); return mix(h(i), h(i + 1.0), f * f * (3.0 - 2.0 * f)); }
  void main() {
    float t = (vR - ${RING_IN.toFixed(2)}) / ${(RING_OUT - RING_IN).toFixed(2)};
    if (t < 0.0 || t > 1.0) discard;
    // many thin bands of varying density, a darker inner zone and one clear gap
    float d = 0.35 + 0.65 * bandNoise(t * 46.0);
    d *= 0.6 + 0.4 * bandNoise(t * 13.0 + 3.0);
    d *= mix(0.45, 1.0, smoothstep(0.0, 0.3, t));
    d *= 1.0 - 0.9 * (smoothstep(0.56, 0.58, t) - smoothstep(0.62, 0.64, t));
    float edge = smoothstep(0.0, 0.04, t) * (1.0 - smoothstep(0.9, 1.0, t));
    float a = d * edge * 0.8;
    // sunlight on either face, plus a faint forward-scatter
    float lit = 0.8 + 0.2 * abs(dot(uNormal, uSun));
    // planet shadow: is the sun blocked on the way from this point?
    vec3 v = uCenter - vW;
    float along = dot(v, uSun);
    float miss = length(v - uSun * along);
    float shadow = along > 0.0 ? smoothstep(uRadius * 0.96, uRadius * 1.04, miss) : 1.0;
    vec3 col = uColor * 1.05 * lit * mix(0.55, 1.0, shadow);
    gl_FragColor = vec4(col, a * uOpacity);
  }
`;

// Soft glow around the planet: a camera-facing card, hidden inside the disc by the
// planet itself, bright at the limb (it blooms) and fading out, strongest toward the sun.
const glowVert = /* glsl */ `
  varying vec2 vUv; varying vec3 vDir;
  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vDir = normalize(wp.xyz - modelMatrix[3].xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;
const glowFrag = /* glsl */ `
  uniform vec3 uColor; uniform vec3 uSun; uniform float uStr; uniform float uOpacity;
  varying vec2 vUv; varying vec3 vDir;
  void main() {
    float d = length(vUv - 0.5) * 2.0 * ${GLOW_REACH.toFixed(1)};
    if (d < 0.98 || d > ${GLOW_REACH.toFixed(1)}) discard;
    float x = max(d - 1.0, 0.0);
    float g = exp(-x * 5.0) * 0.95 + exp(-x * 1.8) * 0.3;
    g *= 1.0 - smoothstep(${(GLOW_REACH * 0.6).toFixed(2)}, ${GLOW_REACH.toFixed(1)}, d);
    gl_FragColor = vec4(uColor * g * uStr * uOpacity, 1.0);
  }
`;

// Splits the model into planets by material name (planet_<id>, planet_<id>_cloud...).
function buildLibrary(scene) {
  scene.updateMatrixWorld(true);
  const lib = {};
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const name = (o.material?.name || '').toLowerCase();
    const m = name.match(/planet_(smac|gas|continental|frozen|lava|barren)/);
    if (!m) return;
    const id = m[1];
    lib[id] = lib[id] || { surface: null, clouds: [] };
    const part = { geometry: o.geometry, matrix: o.matrixWorld.clone(), material: o.material };
    if (name.includes('cloud')) lib[id].clouds.push(part);
    else lib[id].surface = part;
  });
  const box = new THREE.Box3();
  for (const id of Object.keys(lib)) {
    const s = lib[id].surface;
    if (!s) { delete lib[id]; continue; }
    s.geometry.computeBoundingBox();
    box.copy(s.geometry.boundingBox).applyMatrix4(s.matrix);
    lib[id].center = box.getCenter(new THREE.Vector3());
    lib[id].radius = box.getSize(new THREE.Vector3()).x / 2;
  }
  return lib;
}

function makeMaterial(part, look, sun, cloud) {
  const src = part.material;
  const defines = {};
  if (part.geometry.attributes.tangent) defines.HAS_TANGENT = '';
  if (src.normalMap) defines.HAS_NORMAL = '';
  if (src.emissiveMap && look.emissive) defines.HAS_EMISSIVE = '';
  if (cloud) defines.IS_CLOUD = '';
  return new THREE.ShaderMaterial({
    defines,
    vertexShader: vert,
    fragmentShader: frag,
    transparent: true,
    depthWrite: !cloud,
    uniforms: {
      map: { value: src.map },
      normalMap: { value: src.normalMap },
      emissiveMap: { value: src.emissiveMap },
      uEmissive: { value: look.emissive || 0 },
      uSun: { value: sun },
      uAtmo: { value: new THREE.Color(look.atmo) },
      uAtmoStr: { value: look.atmoStr },
      uOpacity: { value: 0 },
    },
  });
}

function Planet({ data, look, sun, mats, cloudRef }) {
  const { surface, clouds, center } = data;
  const offset = [-center.x, -center.y, -center.z];
  return (
    <>
      <group position={offset}>
        <mesh geometry={surface.geometry} material={mats.surface} matrixAutoUpdate={false} matrix={surface.matrix} renderOrder={-8} />
      </group>
      <group ref={cloudRef}>
        <group position={offset}>
          {clouds.map((c, i) => (
            <mesh key={i} geometry={c.geometry} material={mats.clouds[i]} matrixAutoUpdate={false} matrix={c.matrix} renderOrder={-7} />
          ))}
        </group>
      </group>
    </>
  );
}

export default function Planets({ sunDir }) {
  const { scene } = useGLTF(URL);
  const lib = useMemo(() => buildLibrary(scene), [scene]);
  const screen = useGameStore((s) => s.screen);
  const root = useRef();
  const sun = useMemo(() => sunDir.clone(), [sunDir]);

  // per slot, a material set for every planet so swapping is just a visibility change
  const sets = useMemo(() => SLOTS.map(() => Object.fromEntries(IDS.filter((id) => lib[id]).map((id) => {
    const look = LOOK[id];
    const d = lib[id];
    return [id, {
      surface: makeMaterial(d.surface, look, sun, false),
      clouds: d.clouds.map((c) => makeMaterial(c, look, sun, true)),
    }];
  }))), [lib, sun]);
  useEffect(() => () => sets.forEach((set) => Object.values(set).forEach((m) => {
    m.surface.dispose(); m.clouds.forEach((c) => c.dispose());
  })), [sets]);

  // one ring and one glow per slot, re-tinted when the slot's planet changes
  const extras = useMemo(() => SLOTS.map(() => ({
    ring: new THREE.ShaderMaterial({
      vertexShader: ringVert, fragmentShader: ringFrag, side: THREE.DoubleSide,
      transparent: true, depthWrite: false,
      uniforms: {
        uColor: { value: new THREE.Color() }, uSun: { value: sun }, uNormal: { value: new THREE.Vector3(0, 1, 0) },
        uCenter: { value: new THREE.Vector3() }, uRadius: { value: 1 }, uSeed: { value: 0 }, uOpacity: { value: 0 },
      },
    }),
    glow: new THREE.ShaderMaterial({
      vertexShader: glowVert, fragmentShader: glowFrag,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      uniforms: { uColor: { value: new THREE.Color() }, uSun: { value: sun }, uStr: { value: 1 }, uOpacity: { value: 0 } },
    }),
  })), [sun]);
  useEffect(() => () => extras.forEach((e) => { e.ring.dispose(); e.glow.dispose(); }), [extras]);
  const ringRefs = useRef([]);
  const glowRefs = useRef([]);
  const shown = useRef(SLOTS.map(() => null));

  const groups = useRef(SLOTS.map(() => ({})));
  const cloudRefs = useRef(SLOTS.map(() => ({})));
  const spinRefs = useRef([]);
  const state = useRef(SLOTS.map(() => ({ current: null, alpha: 0 })));

  useFrame(({ camera }, dt) => {
    root.current.position.copy(camera.position);
    const cycle = screen === 'game' ? world.wave?.cycle ?? 0 : 0;
    const want = [ORDER[cycle % ORDER.length], ORDER[(cycle + 3) % ORDER.length]];
    SLOTS.forEach((slot, si) => {
      const st = state.current[si];
      const target = lib[want[si]] ? want[si] : IDS.find((id) => lib[id]);
      // cross-fade: fade the old world out, swap, fade the new one in
      if (st.current !== target) {
        st.alpha -= dt / 1.2;
        if (st.alpha <= 0 || st.current === null) { st.current = target; st.alpha = 0; }
      } else {
        st.alpha = Math.min(1, st.alpha + dt / 1.5);
      }
      for (const id of Object.keys(groups.current[si])) {
        const g = groups.current[si][id];
        if (!g) continue;
        const on = id === st.current;
        g.visible = on;
        if (!on) continue;
        const m = sets[si][id];
        m.surface.uniforms.uOpacity.value = st.alpha;
        m.clouds.forEach((c) => { c.uniforms.uOpacity.value = st.alpha; });
        const cr = cloudRefs.current[si][id];
        if (cr) cr.rotation.y += dt * slot.spin * 0.8; // clouds drift a little faster than the ground
      }
      const sp = spinRefs.current[si];
      if (sp) sp.rotation.y += dt * slot.spin;

      // ring and glow follow the slot's current planet
      const ex = extras[si];
      const look = LOOK[st.current];
      if (look && shown.current[si] !== st.current) {
        shown.current[si] = st.current;
        ex.ring.uniforms.uColor.value.set(look.ring);
        ex.ring.uniforms.uSeed.value = look.seed;
        ex.glow.uniforms.uColor.value.set(look.atmo);
        ex.glow.uniforms.uStr.value = look.glow;
      }
      ex.ring.uniforms.uOpacity.value = st.alpha;
      ex.glow.uniforms.uOpacity.value = st.alpha;
      const ring = ringRefs.current[si];
      if (ring) {
        ring.updateWorldMatrix(true, false);
        ex.ring.uniforms.uNormal.value.set(0, 0, 1).transformDirection(ring.matrixWorld);
        ring.getWorldPosition(ex.ring.uniforms.uCenter.value);
        ex.ring.uniforms.uRadius.value = slot.radius;
      }
      const glow = glowRefs.current[si];
      if (glow) glow.quaternion.copy(camera.quaternion);
    });
  });

  return (
    <group ref={root}>
      {SLOTS.map((slot, si) => (
        <group key={si}>
        <mesh ref={(el) => (glowRefs.current[si] = el)} position={slot.position} material={extras[si].glow}
          scale={slot.radius * 2 * GLOW_REACH} renderOrder={-4}>
          <planeGeometry args={[1, 1]} />
        </mesh>
        <group position={slot.position} quaternion={AXES[si]}>
          <mesh ref={(el) => (ringRefs.current[si] = el)} rotation-x={-Math.PI / 2} scale={slot.radius}
            material={extras[si].ring} renderOrder={-5}>
            <ringGeometry args={[RING_IN, RING_OUT, 192, 1]} />
          </mesh>
          <group ref={(el) => (spinRefs.current[si] = el)}>
            {Object.keys(sets[si]).map((id) => (
              <group key={id} ref={(el) => (groups.current[si][id] = el)} scale={slot.radius / lib[id].radius} visible={false}>
                <Planet data={lib[id]} look={LOOK[id]} sun={sun} mats={sets[si][id]} cloudRef={(el) => (cloudRefs.current[si][id] = el)} />
              </group>
            ))}
          </group>
        </group>
        </group>
      ))}
    </group>
  );
}
