import { Suspense, useMemo, useRef, useEffect } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { QUALITY } from '../../config/gameConfig';
import { makeAsteroidGeometry, getRockNormalTexture, getGlowTexture } from './proceduralAssets';
import { NOISE_GLSL, NEBULA_GLSL } from './glsl';
import Planets from './Planets';

// Where the environment is "centred". The game loop sets it to the player; menus drift it.
// dir: which way along z we travel (-1 = into the screen, as in the game; +1 = toward the viewer)
export const envFocus = { pos: new THREE.Vector3(), speed: 20, boosting: false, dir: -1 };

// Single key-light direction shared by the sky glow, sun sprite, planets and scene lights.
export const SUN_DIR = new THREE.Vector3(-0.45, 0.42, -0.79).normalize();

const wrap = (v, min, len) => ((((v - min) % len) + len) % len) + min;

// The sun as a real mesh: drawn as the hot disc and used as the light source for the
// volumetric god-ray pass (which needs a transparent, non-depth-writing mesh).
export const sunMesh = new THREE.Mesh(
  new THREE.SphereGeometry(1, 24, 16),
  new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 5.2, 4.2), transparent: true, depthWrite: false, toneMapped: false, fog: false }),
);
sunMesh.scale.setScalar(26);


function Nebula() {
  const ref = useRef();
  const mat = useMemo(() => new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: /* glsl */ `
      varying vec3 vDir; uniform float uTime;
      ${NOISE_GLSL}
      ${NEBULA_GLSL}
      void main(){ gl_FragColor = vec4(nebulaColor(normalize(vDir), uTime), 1.0); }`,
  }), []);
  useFrame(({ camera }, dt) => {
    ref.current.position.copy(camera.position);
    mat.uniforms.uTime.value += dt;
  });
  useEffect(() => () => mat.dispose(), [mat]);
  return (
    <mesh ref={ref} material={mat} renderOrder={-10} frustumCulled={false}>
      <sphereGeometry args={[2400, 48, 32]} />
    </mesh>
  );
}

function Stars({ count }) {
  const ref = useRef();
  const { geo, mat } = useMemo(() => {
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const u = Math.random() * 2 - 1, th = Math.random() * Math.PI * 2, r = Math.sqrt(1 - u * u);
      const band = Math.random() < 0.45;
      const y = band ? (Math.random() - 0.5) * 0.35 : u;
      const rr = band ? Math.sqrt(1 - y * y) : r;
      const R = 1500 + Math.random() * 600;
      pos.set([rr * Math.cos(th) * R, y * R, rr * Math.sin(th) * R], i * 3);
      const t = Math.random();
      c.set(t < 0.6 ? '#dfe9ff' : t < 0.8 ? '#a9c8ff' : t < 0.93 ? '#fff1d6' : '#ffc9a3');
      col.set([c.r, c.g, c.b], i * 3);
      size[i] = Math.pow(Math.random(), 6) * 7 + 1.2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('size', new THREE.BufferAttribute(size, 1));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uPixel: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float size; varying vec3 vColor; varying float vTw; uniform float uTime; uniform float uPixel;
        void main(){ vColor = color; vTw = 0.75 + 0.25*sin(uTime*2.0 + position.x*0.37 + position.y*0.11);
          vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * uPixel; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        varying vec3 vColor; varying float vTw;
        void main(){ vec2 p = gl_PointCoord - 0.5; float d = length(p); float a = smoothstep(0.5, 0.0, d); a = a*a;
          gl_FragColor = vec4(vColor * vTw * 1.4, a); }`,
      vertexColors: true,
    });
    return { geo: g, mat: m };
  }, [count]);
  const { gl } = useThree();
  useFrame(({ camera }, dt) => {
    ref.current.position.copy(camera.position);
    mat.uniforms.uTime.value += dt;
    mat.uniforms.uPixel.value = Math.min(2, gl.getPixelRatio());
  });
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  return <points ref={ref} geometry={geo} material={mat} frustumCulled={false} renderOrder={-9} />;
}

// The local star: hot core, wide glow and a thin anamorphic streak, all caught by bloom.
function Sun() {
  const ref = useRef();
  const mats = useMemo(() => {
    const tex = getGlowTexture();
    const mk = (color, opacity) => new THREE.SpriteMaterial({ map: tex, color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity, toneMapped: false, fog: false });
    return { core: mk(new THREE.Color(4, 3.6, 3.1), 1), glow: mk(new THREE.Color(1.4, 0.75, 0.42), 0.55), halo: mk(new THREE.Color(0.5, 0.32, 0.25), 0.35), streak: mk(new THREE.Color(1.1, 0.8, 0.62), 0.5) };
  }, []);
  useEffect(() => () => Object.values(mats).forEach((m) => m.dispose()), [mats]);
  useFrame(({ camera }) => ref.current.position.copy(camera.position).addScaledVector(SUN_DIR, 1900));
  return (
    <group ref={ref} renderOrder={-7}>
      <sprite material={mats.halo} scale={900} />
      <sprite material={mats.glow} scale={320} />
      <primitive object={sunMesh} />
      <sprite material={mats.core} scale={70} />
      <sprite material={mats.streak} scale={[1700, 14, 1]} />
    </group>
  );
}

const DUST_LEN = 400;
function SpaceDust({ count }) {
  const { geo, seeds } = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const pos = new Float32Array(count * 6);
    const col = new Float32Array(count * 6);
    const seeds = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      seeds[i * 3] = (Math.random() - 0.5) * 170;
      seeds[i * 3 + 1] = (Math.random() - 0.5) * 100;
      seeds[i * 3 + 2] = Math.random() * DUST_LEN;
      const b = 0.25 + Math.random() * 0.5;
      col.set([b * 0.7, b * 0.85, b, 0, 0, 0], i * 6);
    }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return { geo: g, seeds };
  }, [count]);
  const mat = useMemo(() => new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }), []);
  useFrame(() => {
    const f = envFocus.pos;
    const pos = geo.attributes.position.array;
    const streak = Math.max(0.4, envFocus.speed * (envFocus.boosting ? 0.11 : 0.05));
    for (let i = 0; i < count; i++) {
      const x = seeds[i * 3];
      const y = seeds[i * 3 + 1];
      const z = f.z + wrap(seeds[i * 3 + 2] - f.z, -DUST_LEN + 30, DUST_LEN);
      pos[i * 6] = x; pos[i * 6 + 1] = y; pos[i * 6 + 2] = z;
      pos[i * 6 + 3] = x; pos[i * 6 + 4] = y; pos[i * 6 + 5] = z + streak * envFocus.dir;
    }
    geo.attributes.position.needsUpdate = true;
  });
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  return <lineSegments geometry={geo} material={mat} frustumCulled={false} />;
}

const DEBRIS_LEN = 500;
function Debris({ count }) {
  const ref = useRef();
  const data = useMemo(() => Array.from({ length: count }, () => {
    const side = Math.random() < 0.5 ? -1 : 1;
    return {
      // Kept outside the flight corridor so pieces never sweep across the chase camera.
      x: side * (62 + Math.random() * 110), y: (Math.random() - 0.5) * 140, z: Math.random() * DEBRIS_LEN,
      s: 0.15 + Math.pow(Math.random(), 3) * 1.4, rx: Math.random() * 6, ry: Math.random() * 6, wx: Math.random() - 0.5, wy: Math.random() - 0.5,
    };
  }), [count]);
  const geo = useMemo(() => new THREE.DodecahedronGeometry(1, 0), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: '#3c4048', roughness: 0.55, metalness: 0.7, flatShading: true }), []);
  const m4 = useMemo(() => new THREE.Object3D(), []);
  useFrame((_, dt) => {
    const f = envFocus.pos;
    data.forEach((d, i) => {
      d.rx += d.wx * dt; d.ry += d.wy * dt;
      m4.position.set(d.x, d.y, f.z + wrap(d.z - f.z, -DEBRIS_LEN + 40, DEBRIS_LEN));
      m4.rotation.set(d.rx, d.ry, 0);
      m4.scale.set(d.s, d.s * 0.6, d.s * 1.3);
      m4.updateMatrix();
      ref.current.setMatrixAt(i, m4.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  });
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  return <instancedMesh ref={ref} args={[geo, mat, count]} frustumCulled={false} />;
}

const FIELD_LEN = 1000;
function DistantRocks() {
  const ref = useRef();
  const count = 46;
  const geo = useMemo(() => makeAsteroidGeometry(77, 3), []);
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, color: '#8a8580', roughness: 0.95, metalness: 0.05, normalMap: getRockNormalTexture(), normalScale: new THREE.Vector2(1.6, 1.6) }), []);
  const data = useMemo(() => Array.from({ length: count }, () => {
    const side = Math.random() < 0.5 ? -1 : 1;
    return { x: side * (240 + Math.random() * 380), y: (Math.random() - 0.5) * 320, z: Math.random() * FIELD_LEN, s: 8 + Math.random() * 30, r: Math.random() * 6, w: (Math.random() - 0.5) * 0.1 };
  }), []);
  const o = useMemo(() => new THREE.Object3D(), []);
  useFrame((_, dt) => {
    const f = envFocus.pos;
    data.forEach((d, i) => {
      d.r += d.w * dt;
      o.position.set(d.x, d.y, f.z + wrap(d.z - f.z, -FIELD_LEN + 80, FIELD_LEN));
      o.rotation.set(d.r, d.r * 0.7, 0);
      o.scale.set(d.s, d.s * 0.8, d.s);
      o.updateMatrix();
      ref.current.setMatrixAt(i, o.matrix);
    });
    ref.current.instanceMatrix.needsUpdate = true;
  });
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);
  return <instancedMesh ref={ref} args={[geo, mat, count]} frustumCulled={false} />;
}

// Image-based lighting captured from the actual sky (nebula, sun, cool fill), so ship metal
// reflects the space around it instead of a generic studio. Rendered once into a PMREM.
function SkyEnvironment() {
  const { gl, scene } = useThree();
  useEffect(() => {
    const envScene = new THREE.Scene();
    const mat = new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false,
      uniforms: { uSun: { value: SUN_DIR.clone() } },
      vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: /* glsl */ `
        varying vec3 vDir; uniform vec3 uSun;
        ${NOISE_GLSL}
        ${NEBULA_GLSL}
        void main(){
          vec3 d = normalize(vDir);
          vec3 col = nebulaColor(d, 0.0) * 3.2;
          float s = max(dot(d, uSun), 0.0);
          col += vec3(1.0,0.84,0.66) * (pow(s, 700.0) * 45.0 + pow(s, 14.0) * 0.8 + pow(s, 3.0) * 0.1);
          vec3 fd = normalize(vec3(0.3, 0.55, 0.78));
          col += vec3(0.32,0.48,0.75) * pow(max(dot(d, fd), 0.0), 2.5) * 0.32;
          col += vec3(0.05,0.035,0.065) * smoothstep(0.2, -0.8, d.y);
          gl_FragColor = vec4(col, 1.0);
        }`,
    });
    const geo = new THREE.SphereGeometry(50, 64, 32);
    envScene.add(new THREE.Mesh(geo, mat));
    const pmrem = new THREE.PMREMGenerator(gl);
    const rt = pmrem.fromScene(envScene, 0, 0.1, 100);
    scene.environment = rt.texture;
    scene.environmentIntensity = 0.85;
    geo.dispose();
    mat.dispose();
    return () => { rt.dispose(); pmrem.dispose(); scene.environment = null; };
  }, [gl, scene]);
  return null;
}

// Key light from the sun. It follows the focus point so its shadow camera always covers the
// play space around the player (slightly ahead, where incoming objects are).
function SunLight({ shadowSize }) {
  const light = useRef();
  const target = useMemo(() => new THREE.Object3D(), []);
  useEffect(() => { if (light.current) light.current.target = target; }, [target, shadowSize]);
  useFrame(() => {
    const f = envFocus.pos;
    target.position.set(f.x, f.y, f.z - 30);
    target.updateMatrixWorld();
    if (light.current) light.current.position.copy(target.position).addScaledVector(SUN_DIR, 220);
  });
  const size = shadowSize || 512;
  return (
    <>
      <primitive object={target} />
      <directionalLight
        key={shadowSize}
        ref={light}
        intensity={2.8}
        color="#ffe0c0"
        castShadow={shadowSize > 0}
        shadow-mapSize={[size, size]}
        shadow-bias={-0.0003}
        shadow-normalBias={0.05}
        shadow-radius={shadowSize >= 2048 ? 4 : 2.5}
      >
        <orthographicCamera attach="shadow-camera" args={[-55, 55, 55, -55, 1, 420]} />
      </directionalLight>
    </>
  );
}

export default function SpaceEnvironment({ quality = 'high' }) {
  const q = QUALITY[quality] || QUALITY.high;
  return (
    <>
      <SkyEnvironment />
      <Nebula />
      <Stars count={q.stars} />
      <Sun />
      <Suspense fallback={null}><Planets sunDir={SUN_DIR} /></Suspense>
      <SpaceDust count={q.dust} />
      <Debris count={q.debris} />
      <DistantRocks />
      <ambientLight intensity={0.18} color="#5a6f9a" />
      <hemisphereLight args={['#6d8fd0', '#120a18', 0.38]} />
      {/* sun (ahead, upper-left) gives warm rim highlights; a cool fill from behind keeps ships readable */}
      <SunLight shadowSize={q.shadows} />
      <directionalLight position={[25, 45, 70]} intensity={1.25} color="#cfe4ff" />
      <directionalLight position={[-50, -10, 40]} intensity={0.7} color="#3fa8ff" />
    </>
  );
}
