import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { world } from '../../systems/world';

// Plasma shield. Domain-warped 3D noise drifts over an ellipsoid and is drawn as
// thin glowing filaments (where the noise crosses zero), cyan shading into violet.
// Additive and dim in the middle, so the ship always reads clearly through it.
//  * idle: a faint fresnel rim and slow-flowing filaments, brightest at the edges
//  * impact: a ripple spreads from the hit point and whips the filaments up
//  * low shield: the plasma goes patchy and stutters
//  * break: the plasma flares and burns away in noisy holes
//  * recharge: a wave of plasma sweeps from tail to nose
const MAX_IMPACTS = 4;
const IMPACT_LIFE = 0.75;

const makeGeometry = () => new THREE.IcosahedronGeometry(1, 5);

const vertexShader = /* glsl */ `
  uniform vec3 uScale;
  varying vec3 vDir;
  varying vec3 vN;
  varying vec3 vV;
  void main() {
    vDir = normalize(position);
    vec4 wp = modelMatrix * vec4(position, 1.0);
    // inverse-transpose for the ellipsoid scale: (R*S) * S^-2 * n == R * S^-1 * n
    vN = normalize(mat3(modelMatrix) * (normal / (uScale * uScale)));
    vV = normalize(cameraPosition - wp.xyz);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

const fragmentShader = /* glsl */ `
  uniform float uTime;
  uniform float uIdle;
  uniform float uLow;
  uniform float uBreak;
  uniform float uRecharge;
  uniform vec4 uImpacts[${MAX_IMPACTS}];
  uniform vec3 uColA;
  uniform vec3 uColB;
  varying vec3 vDir;
  varying vec3 vN;
  varying vec3 vV;

  // 3D simplex noise (Ashima Arts / Stefan Gustavson, MIT)
  vec3 mod289(vec3 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 mod289(vec4 x) { return x - floor(x * (1.0 / 289.0)) * 289.0; }
  vec4 permute(vec4 x) { return mod289(((x * 34.0) + 1.0) * x); }
  vec4 taylorInvSqrt(vec4 r) { return 1.79284291400159 - 0.85373472095314 * r; }
  float snoise(vec3 v) {
    const vec2 C = vec2(1.0 / 6.0, 1.0 / 3.0);
    const vec4 D = vec4(0.0, 0.5, 1.0, 2.0);
    vec3 i = floor(v + dot(v, C.yyy));
    vec3 x0 = v - i + dot(i, C.xxx);
    vec3 g = step(x0.yzx, x0.xyz);
    vec3 l = 1.0 - g;
    vec3 i1 = min(g.xyz, l.zxy);
    vec3 i2 = max(g.xyz, l.zxy);
    vec3 x1 = x0 - i1 + C.xxx;
    vec3 x2 = x0 - i2 + C.yyy;
    vec3 x3 = x0 - D.yyy;
    i = mod289(i);
    vec4 p = permute(permute(permute(i.z + vec4(0.0, i1.z, i2.z, 1.0)) + i.y + vec4(0.0, i1.y, i2.y, 1.0)) + i.x + vec4(0.0, i1.x, i2.x, 1.0));
    vec3 ns = 0.142857142857 * D.wyz - D.xzx;
    vec4 j = p - 49.0 * floor(p * ns.z * ns.z);
    vec4 x_ = floor(j * ns.z);
    vec4 y_ = floor(j - 7.0 * x_);
    vec4 x = x_ * ns.x + ns.yyyy;
    vec4 y = y_ * ns.x + ns.yyyy;
    vec4 h = 1.0 - abs(x) - abs(y);
    vec4 b0 = vec4(x.xy, y.xy);
    vec4 b1 = vec4(x.zw, y.zw);
    vec4 s0 = floor(b0) * 2.0 + 1.0;
    vec4 s1 = floor(b1) * 2.0 + 1.0;
    vec4 sh = -step(h, vec4(0.0));
    vec4 a0 = b0.xzyw + s0.xzyw * sh.xxyy;
    vec4 a1 = b1.xzyw + s1.xzyw * sh.zzww;
    vec3 p0 = vec3(a0.xy, h.x);
    vec3 p1 = vec3(a0.zw, h.y);
    vec3 p2 = vec3(a1.xy, h.z);
    vec3 p3 = vec3(a1.zw, h.w);
    vec4 norm = taylorInvSqrt(vec4(dot(p0, p0), dot(p1, p1), dot(p2, p2), dot(p3, p3)));
    p0 *= norm.x; p1 *= norm.y; p2 *= norm.z; p3 *= norm.w;
    vec4 m = max(0.6 - vec4(dot(x0, x0), dot(x1, x1), dot(x2, x2), dot(x3, x3)), 0.0);
    m = m * m;
    return 42.0 * dot(m * m, vec4(dot(p0, x0), dot(p1, x1), dot(p2, x2), dot(p3, x3)));
  }

  void main() {
    vec3 dir = normalize(vDir);
    float t = uTime;
    vec3 p = dir * 2.1;

    // domain warp -> flowing plasma
    vec3 q = vec3(
      snoise(p + vec3(0.0, 0.0, t * 0.32)),
      snoise(p + vec3(5.2, 1.3, -t * 0.27)),
      snoise(p + vec3(1.7, 9.2, t * 0.22))
    );
    float n = snoise(p * 1.5 + q * 1.25 + vec3(0.0, t * 0.45, 0.0));
    float n2 = snoise(p * 3.2 + q * 0.7 - vec3(t * 0.6, 0.0, t * 0.3));
    float aaN = fwidth(n) + 1e-4;
    float aaN2 = fwidth(n2) + 1e-4;
    float fil = 1.0 - smoothstep(0.0, 0.06 + aaN, abs(n));     // main filaments
    float fil2 = 1.0 - smoothstep(0.0, 0.035 + aaN2, abs(n2)); // fine secondary strands
    float body = 0.5 + 0.5 * n;

    float facing = abs(dot(normalize(vN), normalize(vV)));
    float fres = pow(1.0 - facing, 3.0);
    float back = gl_FrontFacing ? 1.0 : 0.1;
    // the middle of the bubble (where the ship is) stays almost clear
    float clearView = 0.08 + 0.92 * smoothstep(0.25, 0.95, 1.0 - facing);
    float along = (1.0 - dir.z) * 0.5; // 0 at the tail, 1 at the nose

    float pulse = 0.75 + 0.25 * sin(t * 1.7 + q.x * 3.0);
    float idle = fres * 0.11
      + (fil * 0.2 + fil2 * 0.09) * (0.2 + 0.8 * fres) * clearView * pulse
      + body * body * body * 0.025 * clearView;

    // low shield: patchy and stuttering
    float stutter = step(0.5, fract(sin(floor(t * 14.0) * 12.9898) * 43758.5453));
    float patchy = smoothstep(-0.15, 0.35, snoise(p * 1.8 + vec3(t * 2.2)));
    float alive = 1.0 - uLow * (0.55 * patchy + 0.35 * stutter);
    float a = idle * uIdle * alive;
    float hot = 0.0;

    // impacts
    for (int i = 0; i < ${MAX_IMPACTS}; i++) {
      vec4 im = uImpacts[i];
      if (im.w >= 1.0) continue;
      float d = acos(clamp(dot(dir, im.xyz), -1.0, 1.0));
      float fade = 1.0 - im.w;
      float r = im.w * 2.3;
      float ring = exp(-pow((d - r) * 6.0, 2.0)) * fade;
      float lit = (1.0 - smoothstep(r - 0.4, r + 0.02, d)) * fade * fade;
      float core = exp(-d * 6.0) * fade * fade * fade;
      a += (ring * (0.08 + 0.7 * fil + 0.3 * fil2) + lit * (0.02 + 0.4 * fil)) * clearView + core * 0.55;
      hot += core * 0.45 + ring * fil * 0.3 * clearView;
    }

    // break: flare, then burn away in noisy holes
    if (uBreak >= 0.0) {
      float k = uBreak;
      float keep = smoothstep(k * 1.3 - 0.25, k * 1.3 - 0.05, body);
      float burnEdge = keep * (1.0 - smoothstep(k * 1.3 - 0.05, k * 1.3 + 0.1, body));
      float flare = (1.0 - k) * (1.0 - k);
      a += (keep * (0.06 + 0.7 * fil) * flare + burnEdge * 0.6 * (1.0 - k)) * clearView;
      hot += burnEdge * 0.5 * (1.0 - k) * clearView;
    }

    // recharge sweep
    if (uRecharge >= 0.0) {
      float front = uRecharge * 1.5 - 0.2;
      float wave = exp(-pow((along - front) * 8.0, 2.0)) * (1.0 - uRecharge);
      a += wave * (0.05 + 0.8 * fil + 0.3 * fil2) * clearView;
      hot += wave * fil * 0.2 * clearView;
    }

    vec3 tint = mix(uColA, uColB, smoothstep(-0.4, 0.6, q.x + 0.4 * n2));
    vec3 col = (tint * a + vec3(0.88, 0.95, 1.0) * hot * 0.6) * 0.62;
    gl_FragColor = vec4(col * back, 1.0);
  }
`;

const wDir = new THREE.Vector3();
const invQ = new THREE.Quaternion();

export default function ShieldField({ scale }) {
  const mesh = useRef();
  const geo = useMemo(makeGeometry, []);
  const mat = useMemo(() => new THREE.ShaderMaterial({
    vertexShader, fragmentShader,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
    uniforms: {
      uTime: { value: 0 }, uIdle: { value: 0 }, uLow: { value: 0 }, uBreak: { value: -1 }, uRecharge: { value: -1 },
      uImpacts: { value: Array.from({ length: MAX_IMPACTS }, () => new THREE.Vector4(0, 0, 1, 2)) },
      uColA: { value: new THREE.Color(0.28, 0.8, 1.0) },
      uColB: { value: new THREE.Color(0.62, 0.38, 1.0) },
      uScale: { value: new THREE.Vector3(...scale) },
    },
  }), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { mat.uniforms.uScale.value.set(...scale); }, [mat, scale]);
  useEffect(() => () => { geo.dispose(); mat.dispose(); }, [geo, mat]);

  useFrame((_, dt) => {
    const p = world.player;
    const m = mesh.current;
    if (!p || !m) return;
    const u = mat.uniforms;
    u.uTime.value += dt;
    const frac = p.shield / world.stats.maxShield;
    u.uIdle.value = frac > 0.005 ? 0.28 + 0.32 * frac : 0;
    u.uLow.value = frac > 0.005 && frac < 0.3 ? 1 - frac / 0.3 : 0;
    const now = world.time;
    const br = (now - (p.shieldBreakT ?? -99)) / 1.0;
    u.uBreak.value = br >= 0 && br < 1 ? br : -1;
    const rc = (now - (p.rechargeT ?? -99)) / 1.1;
    u.uRecharge.value = rc >= 0 && rc < 1 ? rc : -1;

    // impact directions: world space -> this ellipsoid's local unit-sphere space
    m.getWorldQuaternion(invQ).invert();
    let active = false;
    const imps = p.impacts || [];
    for (let i = 0; i < MAX_IMPACTS; i++) {
      const v = u.uImpacts.value[i];
      const im = imps[i];
      const age = im ? (now - im.t) / IMPACT_LIFE : 2;
      if (age < 0 || age >= 1) { v.w = 2; continue; }
      wDir.set(im.x, im.y, im.z).applyQuaternion(invQ).divide(m.scale).normalize();
      v.set(wDir.x, wDir.y, wDir.z, age);
      active = true;
    }
    m.visible = p.alive && (u.uIdle.value > 0 || active || u.uBreak.value >= 0 || u.uRecharge.value >= 0);
  });

  return <mesh ref={mesh} geometry={geo} material={mat} scale={scale} frustumCulled={false} renderOrder={3} />;
}
