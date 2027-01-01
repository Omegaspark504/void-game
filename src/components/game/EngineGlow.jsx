import { useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { getGlowTexture } from './proceduralAssets';

// Engine exhaust: an additive flame cone plus a hot core sprite. `power` (0..2) is read
// each frame through the getter so the parent never re-renders.
const flameGeo = new THREE.ConeGeometry(0.42, 1, 18, 1, true);
flameGeo.translate(0, 0.5, 0);
flameGeo.rotateX(Math.PI / 2); // wide at the nozzle (z=0), tip trails behind at +Z

export function makeFlameMaterial(color) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    uniforms: { uColor: { value: new THREE.Color(color) }, uTime: { value: 0 }, uPower: { value: 1 } },
    vertexShader: /* glsl */ `varying vec2 vUv; varying float vZ; void main(){ vUv = uv; vZ = position.z; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);} `,
    fragmentShader: /* glsl */ `varying vec2 vUv; varying float vZ; uniform vec3 uColor; uniform float uTime; uniform float uPower;
      void main(){ float along = clamp(vZ, 0.0, 1.0);
        float flick = 0.88 + 0.12*sin(uTime*60.0 + vUv.x*30.0);
        // shock bands that scroll down the plume, stronger under boost
        float bands = 1.0 + 0.18 * smoothstep(0.8, 2.0, uPower) * sin(along*38.0 - uTime*55.0);
        float a = pow(1.0 - along, 1.8) * flick * bands;
        // small hot core at the nozzle, then saturated engine colour deepening toward the tail
        vec3 hot = vec3(0.82, 0.94, 1.0);
        vec3 deep = uColor * vec3(0.55, 0.75, 1.0);
        vec3 c = mix(hot, uColor, smoothstep(0.0, 0.16, along));
        c = mix(c, deep, smoothstep(0.35, 1.0, along));
        gl_FragColor = vec4(c * a * (0.5 + uPower * 0.2), a * 0.7); }`,
  });
}

// compact: a short nozzle flame, for ships whose long exhaust is drawn by EngineTrail
export default function EngineGlow({ position, color = '#4fd2ff', scale = 1, getPower, light = false, compact = false }) {
  const flame = useRef();
  const core = useRef();
  const lightRef = useRef();
  const mat = useMemo(() => makeFlameMaterial(color), [color]);
  const spriteMat = useMemo(() => new THREE.SpriteMaterial({ map: getGlowTexture(), color, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.45 }), [color]);
  useFrame((_, dt) => {
    const p = getPower ? getPower() : 1;
    mat.uniforms.uTime.value += dt;
    mat.uniforms.uPower.value = p;
    const flick = 0.92 + Math.random() * 0.16;
    const w = scale * (0.82 + p * (compact ? 0.05 : 0.07));
    const len = compact ? 1.1 + p * 1.3 : 1.2 + p * 2.5;
    flame.current.scale.set(w, w, scale * len * flick);
    core.current.scale.setScalar(scale * (0.8 + p * 0.22) * flick);
    if (lightRef.current) lightRef.current.intensity = 1.5 + p * 3;
  });
  return (
    <group position={position}>
      <mesh ref={flame} geometry={flameGeo} material={mat} />
      <sprite ref={core} material={spriteMat} />
      {light && <pointLight ref={lightRef} color={color} distance={10} decay={2} position={[0, 0, 1.5]} />}
    </group>
  );
}
