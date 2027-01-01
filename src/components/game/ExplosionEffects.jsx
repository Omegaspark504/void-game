import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { useFrame, useThree } from '@react-three/fiber';
import { particles, rings, flashes, fireballs, streaks, chunks, chunkCfg, MAX_PARTICLES, MAX_STREAKS } from '../../systems/effects';
import { NOISE_GLSL } from './glsl';
import { world } from '../../systems/world';
import { NOVA, QUALITY } from '../../config/gameConfig';
import { getGlowTexture } from './proceduralAssets';

const RING_POOL = 24;
const FLASH_POOL = 16;
const LIGHT_POOL = 4;

function Particles({ quality }) {
  const { gl } = useThree();
  const limit = (QUALITY[quality] || QUALITY.high).particles;
  useEffect(() => {
    particles.limit = Math.min(MAX_PARTICLES, limit);
    particles.cursor = 0;
  }, [limit]);
  const { geo, mat } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(particles.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(particles.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(particles.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(particles.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, vertexColors: true,
      uniforms: { uScale: { value: 400 } },
      vertexShader: /* glsl */ `attribute float size; attribute float alpha; varying vec3 vC; varying float vA; uniform float uScale;
        void main(){ vC = color; vA = alpha; vec4 mv = modelViewMatrix*vec4(position,1.0);
          gl_PointSize = alpha > 0.0 ? size * uScale / max(0.1, -mv.z) : 0.0; gl_Position = projectionMatrix*mv; }`,
      fragmentShader: /* glsl */ `varying vec3 vC; varying float vA;
        void main(){ float d = length(gl_PointCoord-0.5); float a = smoothstep(0.5,0.0,d); a *= a * vA; if (a < 0.004) discard;
          gl_FragColor = vec4(vC * (1.0 + vA*1.6), a); }`,
    });
    return { geo: g, mat: m };
  }, []);
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  useFrame(({ size }) => {
    const p = particles;
    for (let i = 0; i < p.limit; i++) {
      const l = p.life[i];
      p.alpha[i] = l > 0 ? Math.min(1, l / p.maxLife[i] * 1.4) : 0;
    }
    mat.uniforms.uScale.value = size.height * Math.min(2, gl.getPixelRatio()) * 0.6;
    const n = p.limit;
    geo.setDrawRange(0, n);
    ['position', 'color', 'size', 'alpha'].forEach((k) => { geo.attributes[k].needsUpdate = true; });
  });
  return <points geometry={geo} material={mat} frustumCulled={false} />;
}

// Sparks as camera-facing ribbons stretched along their velocity: bright head, fading tail.
function Streaks({ quality }) {
  const limit = Math.min(MAX_STREAKS, (QUALITY[quality] || QUALITY.high).streaks);
  useEffect(() => {
    streaks.limit = limit;
    streaks.cursor = 0;
    streaks.life.fill(0);
    streaks.alpha.fill(0);
  }, [limit]);
  const { geo, mat } = useMemo(() => {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([0, -1, 0, 1, -1, 0, 1, 1, 0, 0, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const inst = (arr, n) => new THREE.InstancedBufferAttribute(arr, n).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', inst(streaks.pos, 3));
    g.setAttribute('iVel', inst(streaks.vel, 3));
    g.setAttribute('iCol', inst(streaks.col, 3));
    g.setAttribute('iWidth', inst(streaks.width, 1));
    g.setAttribute('iAlpha', inst(streaks.alpha, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      uniforms: { uStretch: { value: 0.05 } },
      vertexShader: /* glsl */ `
        attribute vec3 iPos; attribute vec3 iVel; attribute vec3 iCol; attribute float iWidth; attribute float iAlpha;
        uniform float uStretch; varying vec3 vC; varying vec2 vUv; varying float vA;
        void main(){
          vA = iAlpha; vC = iCol; vUv = position.xy;
          if (iAlpha <= 0.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          vec3 h = (modelViewMatrix * vec4(iPos, 1.0)).xyz;
          vec3 v = (modelViewMatrix * vec4(iVel, 0.0)).xyz;
          float vl = length(v);
          vec3 dir = vl > 1e-4 ? v / vl : vec3(0.0, 1.0, 0.0);
          float len = max(iWidth * 3.0, vl * uStretch * (0.35 + 0.65 * iAlpha));
          vec3 side = cross(dir, normalize(h));
          float sl = length(side);
          side = sl > 1e-4 ? side / sl : vec3(1.0, 0.0, 0.0);
          vec3 p = mix(h, h - dir * len, position.x) + side * position.y * iWidth * (1.0 - position.x * 0.7);
          gl_Position = projectionMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC; varying vec2 vUv; varying float vA;
        void main(){
          float across = 1.0 - abs(vUv.y);
          float a = across * across * (1.0 - vUv.x * 0.9) * vA;
          if (a < 0.003) discard;
          gl_FragColor = vec4(vC * (1.6 + vA * 2.4), a);
        }`,
    });
    return { geo: g, mat: m };
  }, []);
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  useFrame(() => {
    geo.instanceCount = streaks.limit;
    ['iPos', 'iVel', 'iCol', 'iWidth', 'iAlpha'].forEach((k) => { geo.attributes[k].needsUpdate = true; });
  });
  return <mesh geometry={geo} material={mat} frustumCulled={false} renderOrder={3} />;
}

// Solid tumbling fragments from destroyed rocks and ships, lit by the scene.
const CHUNK_COLORS = ['#6e645a', '#a8cfe6', '#5a504a', '#7c828c'];
function Chunks({ quality }) {
  const ref = useRef();
  const limit = (QUALITY[quality] || QUALITY.high).chunks;
  useEffect(() => { chunkCfg.limit = limit; }, [limit]);
  const geo = useMemo(() => new THREE.DodecahedronGeometry(1, 0), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, metalness: 0.25, flatShading: true }), []);
  const colors = useMemo(() => CHUNK_COLORS.map((c) => new THREE.Color(c)), []);
  const o = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  useFrame(() => {
    const mesh = ref.current;
    const n = Math.min(chunks.length, 160);
    for (let i = 0; i < n; i++) {
      const c = chunks[i];
      const fade = Math.min(1, (c.life - c.t) / (c.life * 0.3));
      o.position.set(c.x, c.y, c.z);
      o.rotation.set(c.rx, c.ry, c.rz);
      o.scale.set(c.sx * fade, c.sy * fade, c.sz * fade);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      mesh.setColorAt(i, colors[c.kind] || colors[0]);
    }
    mesh.count = n;
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  });
  return <instancedMesh ref={ref} args={[geo, mat, 160]} frustumCulled={false} />;
}

function Rings() {
  const meshes = useRef([]);
  const geo = useMemo(() => new THREE.RingGeometry(0.9, 1, 96, 1), []);
  const mats = useMemo(() => Array.from({ length: RING_POOL }, () => new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false })), []);
  useEffect(() => () => { geo.dispose(); mats.forEach((m) => m.dispose()); }, [geo, mats]);
  useFrame(({ camera }) => {
    for (let i = 0; i < RING_POOL; i++) {
      const m = meshes.current[i];
      const r = rings[i];
      m.visible = !!r;
      if (!r) continue;
      const k = r.t / r.life;
      const ease = 1 - Math.pow(1 - k, 3);
      const R = Math.max(0.01, r.maxR * ease);
      m.position.set(r.x, r.y, r.z);
      m.quaternion.copy(camera.quaternion);
      m.scale.setScalar(R);
      mats[i].color.set(r.color).multiplyScalar(2 * (1 - k));
      mats[i].opacity = 1 - k;
    }
  });
  return mats.map((mat, i) => <mesh key={i} ref={(el) => (meshes.current[i] = el)} geometry={geo} material={mat} visible={false} />);
}

function Flashes() {
  const sprites = useRef([]);
  const lights = useRef([]);
  const mats = useMemo(() => Array.from({ length: FLASH_POOL }, () => new THREE.SpriteMaterial({ map: getGlowTexture(), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false })), []);
  useEffect(() => () => mats.forEach((m) => m.dispose()), [mats]);
  useFrame(() => {
    for (let i = 0; i < FLASH_POOL; i++) {
      const s = sprites.current[i];
      const f = flashes[flashes.length - 1 - i];
      s.visible = !!f;
      if (!f) continue;
      const k = f.t / f.life;
      s.position.set(f.x, f.y, f.z);
      s.scale.setScalar(f.size * (0.6 + k * 0.8));
      mats[i].color.set(f.color).multiplyScalar(1.5);
      mats[i].opacity = (1 - k) * (1 - k);
    }
    for (let i = 0; i < LIGHT_POOL; i++) {
      const l = lights.current[i];
      const f = flashes[flashes.length - 1 - i];
      if (!f) { l.intensity = 0; continue; }
      const k = f.t / f.life;
      l.position.set(f.x, f.y, f.z);
      l.color.set(f.color);
      l.intensity = f.intensity * 60 * (1 - k);
      l.distance = f.size * 5;
    }
  });
  return (
    <>
      {mats.map((m, i) => <sprite key={i} ref={(el) => (sprites.current[i] = el)} material={m} visible={false} />)}
      {Array.from({ length: LIGHT_POOL }, (_, i) => <pointLight key={i} ref={(el) => (lights.current[i] = el)} intensity={0} decay={1.8} />)}
    </>
  );
}

// Volumetric-looking fireballs and smoke: camera-facing quads shaded with animated
// noise and a heat colour ramp. Fire is additive; smoke uses normal blending.
const FIRE_POOL = 40;
const fireVert = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`;
const fireFrag = /* glsl */ `
  varying vec2 vUv; uniform float uAge; uniform float uSeed; uniform float uSmoke; uniform float uOpacity;
  ${NOISE_GLSL}
  void main(){
    vec2 p = vUv*2.0-1.0; float r = length(p);
    float n = fbm(vec3(p*2.2, uSeed + uAge*1.8)) * 0.5 + 0.5;
    float n2 = fbm(vec3(p*5.0 + 3.1, uSeed*1.7 - uAge*2.5)) * 0.5 + 0.5;
    float radius = mix(0.35, 0.95, sqrt(uAge));
    float body = smoothstep(radius, radius - 0.45, r + (n - 0.5) * 0.55);
    if (uSmoke > 0.5) {
      float a = body * (0.55 * (1.0 - uAge)) * (0.6 + 0.4*n2) * uOpacity;
      vec3 c = mix(vec3(0.05,0.045,0.05), vec3(0.16,0.13,0.12), n2);
      gl_FragColor = vec4(c, a);
      return;
    }
    float heat = clamp((1.0 - uAge*1.25) * (1.25 - r) + (n2 - 0.5) * 0.6, 0.0, 1.0);
    vec3 c = mix(vec3(0.35,0.03,0.0), vec3(1.0,0.32,0.04), smoothstep(0.0,0.35,heat));
    c = mix(c, vec3(1.0,0.78,0.35), smoothstep(0.35,0.7,heat));
    c = mix(c, vec3(1.0,0.97,0.88), smoothstep(0.7,1.0,heat));
    float a = body * smoothstep(1.0, 0.55, uAge) * uOpacity;
    gl_FragColor = vec4(c * a * (1.0 + heat * 2.2), a);
  }`;

function Fireballs() {
  const meshes = useRef([]);
  const geo = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  const mats = useMemo(() => Array.from({ length: FIRE_POOL }, () => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, toneMapped: false,
    uniforms: { uAge: { value: 0 }, uSeed: { value: 0 }, uSmoke: { value: 0 }, uOpacity: { value: 1 } },
    vertexShader: fireVert, fragmentShader: fireFrag,
  })), []);
  useEffect(() => () => { geo.dispose(); mats.forEach((m) => m.dispose()); }, [geo, mats]);
  useFrame(({ camera }) => {
    for (let i = 0; i < FIRE_POOL; i++) {
      const m = meshes.current[i];
      const f = fireballs[i];
      m.visible = !!f;
      if (!f) continue;
      const k = Math.min(1, f.t / f.life);
      const mat = mats[i];
      const smoke = f.smoke ? 1 : 0;
      if (mat.uniforms.uSmoke.value !== smoke) {
        mat.uniforms.uSmoke.value = smoke;
        mat.blending = smoke ? THREE.NormalBlending : THREE.AdditiveBlending; // render state only
      }
      mat.uniforms.uAge.value = k;
      mat.uniforms.uSeed.value = f.seed;
      m.position.set(f.x, f.y, f.z);
      // fade quads that get very close to the camera so they never fill the screen
      const dist = camera.position.distanceTo(m.position);
      mat.uniforms.uOpacity.value = Math.min(1, Math.max(0, (dist - 3) / 8));
      m.quaternion.copy(camera.quaternion);
      m.renderOrder = smoke ? 1 : 2;
      m.scale.setScalar(f.size * (smoke ? 0.8 + k * 1.2 : 0.7 + k * 0.6));
    }
  });
  return mats.map((mat, i) => <mesh key={i} ref={(el) => (meshes.current[i] = el)} geometry={geo} material={mat} visible={false} frustumCulled={false} />);
}

// Expanding energy shell for NOVA BLAST: a thin fresnel skin crawling with electric
// filaments, bright at its leading edge and burning out as it grows.
function NovaShell() {
  const ref = useRef();
  const mat = useMemo(() => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uK: { value: 0 }, uT: { value: 0 } },
    vertexShader: /* glsl */ `varying vec3 vN; varying vec3 vV; varying vec3 vP;
      void main(){ vec4 wp = modelMatrix*vec4(position,1.0); vN = normalize(mat3(modelMatrix)*normal); vV = normalize(cameraPosition-wp.xyz); vP = position; gl_Position = projectionMatrix*viewMatrix*wp; }`,
    fragmentShader: /* glsl */ `varying vec3 vN; varying vec3 vV; varying vec3 vP; uniform float uK; uniform float uT;
      float hash(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float noise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
        return mix(mix(mix(hash(i),hash(i+vec3(1,0,0)),f.x), mix(hash(i+vec3(0,1,0)),hash(i+vec3(1,1,0)),f.x),f.y),
                   mix(mix(hash(i+vec3(0,0,1)),hash(i+vec3(1,0,1)),f.x), mix(hash(i+vec3(0,1,1)),hash(i+vec3(1,1,1)),f.x),f.y), f.z); }
      void main(){
        float facing = abs(dot(vN, vV));
        float rim = pow(1.0 - facing, 2.2);
        // electric filaments: thin ridges where warped noise crosses 0.5
        vec3 q = vP*3.2 + vec3(0.0, 0.0, uT*1.5);
        float n = noise(q + 1.7*noise(q*1.9 - uT*2.0));
        float fil = 1.0 - smoothstep(0.0, 0.055, abs(n - 0.5));
        float fade = pow(1.0 - uK, 1.6);
        float edge = smoothstep(0.35, 0.95, 1.0 - facing);
        float a = (rim*0.8 + fil*edge*0.9) * fade;
        vec3 col = mix(vec3(0.75,0.95,1.0), vec3(0.55,0.45,1.0), uK) * (1.0 + fil*1.5);
        gl_FragColor = vec4(col*a*1.9, a);
      }`,
  }), []);
  useEffect(() => () => mat.dispose(), [mat]);
  useFrame((_, dt) => {
    const n = world.novaFx;
    const P = world.player?.pos;
    ref.current.visible = !!n && !!P;
    if (!n || !P) return;
    const k = Math.min(1, n.t / n.life);
    mat.uniforms.uK.value = k;
    mat.uniforms.uT.value += dt;
    ref.current.position.copy(P);
    ref.current.scale.setScalar(Math.max(0.1, NOVA.radius * (1 - Math.pow(1 - k, 3))));
  });
  return (
    <mesh ref={ref} material={mat} visible={false}>
      <sphereGeometry args={[1, 64, 40]} />
    </mesh>
  );
}

// Lightning from the ship to each target the Nova hit: jagged fat lines that re-strike
// a few times and flicker out over ~0.45 s.
const ARC_POOL = 8, ARC_PTS = 11, ARC_LIFE = 0.4;
function NovaArcs() {
  const size = useThree((s) => s.size);
  const arcs = useMemo(() => Array.from({ length: ARC_POOL }, (_, i) => {
    const geo = new LineGeometry();
    geo.setPositions(new Float32Array(ARC_PTS * 3));
    const mat = new LineMaterial({ color: i % 3 === 0 ? 0xffffff : 0xa8ecff, linewidth: 2.6, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const line = new Line2(geo, mat);
    line.frustumCulled = false;
    line.visible = false;
    return line;
  }), []);
  useEffect(() => () => arcs.forEach((l) => { l.geometry.dispose(); l.material.dispose(); }), [arcs]);
  useEffect(() => { arcs.forEach((l) => l.material.resolution.set(size.width, size.height)); }, [arcs, size]);
  const state = useRef({ seq: 0, restrike: 0 });
  const pts = useMemo(() => new Float32Array(ARC_PTS * 3), []);
  useFrame((_, dt) => {
    const n = world.novaFx;
    const P = world.player?.pos;
    const st = state.current;
    const live = n && P && n.t < ARC_LIFE;
    if (!live) { arcs.forEach((l) => { l.visible = false; }); return; }
    st.restrike -= dt;
    const strike = n.seq !== st.seq || st.restrike <= 0;
    if (n.seq !== st.seq) st.seq = n.seq;
    if (strike) st.restrike = 0.05 + Math.random() * 0.04;
    const fade = 1 - n.t / ARC_LIFE;
    arcs.forEach((l, i) => {
      const tgt = n.arcs[i];
      if (!tgt) { l.visible = false; return; }
      l.visible = true;
      l.material.opacity = Math.min(1, fade * 1.4) * (0.55 + 0.45 * Math.random()) * Math.min(1, tgt.w + 0.3);
      l.material.linewidth = 1.2 + 1.3 * tgt.w * fade;
      if (!strike) return;
      // jagged bolt: straight line plus random kinks, biggest in the middle
      const ex = tgt.x, ey = tgt.y, ez = P.z + tgt.rz;
      const len = Math.hypot(ex - P.x, ey - P.y, ez - P.z);
      const amp = Math.min(2.6, len * 0.035);
      for (let k = 0; k < ARC_PTS; k++) {
        const u = k / (ARC_PTS - 1);
        const env = Math.sin(u * Math.PI);
        pts[k * 3] = P.x + (ex - P.x) * u + (Math.random() - 0.5) * 2 * amp * env;
        pts[k * 3 + 1] = P.y + (ey - P.y) * u + (Math.random() - 0.5) * 2 * amp * env;
        pts[k * 3 + 2] = P.z + (ez - P.z) * u + (Math.random() - 0.5) * amp * env;
      }
      l.geometry.setPositions(pts);
    });
  });
  return arcs.map((l, i) => <primitive key={i} object={l} />);
}

export default function ExplosionEffects({ quality }) {
  return (
    <>
      <Particles quality={quality} />
      <Streaks quality={quality} />
      <Chunks quality={quality} />
      <Fireballs />
      <Rings />
      <Flashes />
      <NovaShell />
      <NovaArcs />
    </>
  );
}
