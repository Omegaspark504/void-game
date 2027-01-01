import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { world } from '../../systems/world';
import { useGameStore } from '../../store/gameStore';
import { audio } from '../../systems/AudioSystem';
import { normalizeModel } from './models';

// Space creatures: harmless background life. Every minute or so one glides in from
// behind, overtaking the ship off to one side, eases down to cruise alongside you for a
// few seconds, then banks outward and swoops up and away into the distance.
// No collisions, no gameplay effect.
// "Creature Evolution #1 / #2" by alexalbinyana (Sketchfab), CC BY 4.0, credited in Settings.

const KINDS = [
  { url: '/models/creature1.glb', length: 84, eye: '#8ff7ff', rim: '#5fd4ff' },
  { url: '/models/creature2.glb', length: 92, eye: '#ffbb55', rim: '#ff9a5c' },
];
KINDS.forEach((k) => useGLTF.preload(k.url));

const FIRST_AT = 30; // seconds into a run
const GAP = [55, 95]; // seconds between encounters
const ENTER = 4.2, GLIDE = 3.2, LEAVE = 3.4;
// Each creature's call. It starts `lead` seconds BEFORE the creature comes into view,
// faint and low, and swells in (fadeIn ms) with its pitch rising from rate0 to rate as the
// creature closes in (Doppler), so you hear it coming from far away. It fades out over the
// swoop. The drone's loud stretches start at 0, 11 and 20 s into the file; the shriek is
// short, so its lead is short. Both stay pitched down, which makes them sound bigger.
const VOICE = [
  // the shriek is only ~5 s long, so it cries out again once it's alongside (recall)
  { name: 'creatureShriek', lead: 1.4, offsets: [0], fadeIn: 2400, rate0: 0.7, rate: 0.8, recall: true },
  { name: 'creatureDrone', lead: 3.5, offsets: [0, 11, 20], fadeIn: 5500, rate0: 0.72, rate: 0.86 },
];
const HOLD_RZ = -100; // how far ahead of the ship it cruises
const START_RZ = 130; // where it enters, behind the camera
const PARK_Z = 5000; // inactive creatures wait far behind the camera (culled, but compiled)

const rand = (a, b) => a + Math.random() * (b - a);
const easeOut = (x) => 1 - (1 - x) ** 3;
const ramp = (x) => Math.min(1, Math.max(0, x));

// Bake every mesh's transform into float geometry in the model's own frame, so a vertex
// shader can bend the body along its length (the GLB nests meshes under scaled, rotated
// nodes and stores quantized positions).
function bake(scene) {
  scene.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(scene.matrixWorld).invert();
  const out = new THREE.Group();
  const m = new THREE.Matrix4();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    m.multiplyMatrices(inv, o.matrixWorld);
    const g = new THREE.BufferGeometry();
    for (const [name, attr] of Object.entries(o.geometry.attributes)) {
      if (name === 'tangent') continue; // rebuilt from derivatives
      const n = attr.count, size = attr.itemSize;
      const arr = new Float32Array(n * size);
      for (let i = 0; i < n; i++) for (let c = 0; c < size; c++) arr[i * size + c] = attr.getComponent(i, c);
      g.setAttribute(name, new THREE.BufferAttribute(arr, size));
    }
    if (o.geometry.index) g.setIndex(o.geometry.index.clone());
    g.applyMatrix4(m);
    g.computeBoundingSphere();
    out.add(new THREE.Mesh(g, o.material));
  });
  return out;
}

// soft bioluminescent rim so the creature reads against dark space (and never looks
// like an enemy ship)
const RIM_GLSL = /* glsl */ `
  #include <emissivemap_fragment>
  float rimK = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), 2.4);
  totalEmissiveRadiance += uRimColor * rimK * uRimStr;
`;

const SWIM_GLSL = /* glsl */ `
  #include <begin_vertex>
  // head at +z (model frame): the wave grows toward the tail
  float tail = clamp(0.6 - position.z * 0.6, 0.0, 1.3);
  transformed.x += sin(position.z * 3.4 - uSwimT * 2.6) * uSwimAmp * tail * tail;
  transformed.y += sin(position.z * 2.2 - uSwimT * 1.8 + 1.3) * uSwimAmp * 0.35 * tail;
`;

function useCreature(kind) {
  const { scene } = useGLTF(kind.url);
  return useMemo(() => {
    const swim = { t: { value: 0 }, amp: { value: 0.05 }, rimStr: { value: 0.8 }, rimColor: { value: new THREE.Color(kind.rim) } };
    const eyes = [];
    const model = normalizeModel(bake(scene), { length: kind.length, rotationY: Math.PI }, {
      cloneMaterials: true,
      shadows: false,
      tweak: (mat) => {
        if (mat.name === 'Material') { // the eyes
          mat.color.set('#05070a');
          mat.emissive = new THREE.Color(kind.eye);
          mat.emissiveIntensity = 1.4;
          mat.roughness = 0.2;
          eyes.push(mat);
        } else {
          mat.color.multiplyScalar(1.45); // the source textures are very dark
          if (mat.emissiveMap) { mat.emissive = new THREE.Color(kind.rim); mat.emissiveIntensity = 1.6; }
        }
        mat.onBeforeCompile = (sh) => {
          sh.uniforms.uSwimT = swim.t;
          sh.uniforms.uSwimAmp = swim.amp;
          sh.uniforms.uRimStr = swim.rimStr;
          sh.uniforms.uRimColor = swim.rimColor;
          sh.vertexShader = `uniform float uSwimT;\nuniform float uSwimAmp;\n${sh.vertexShader.replace('#include <begin_vertex>', SWIM_GLSL)}`;
          sh.fragmentShader = `uniform float uRimStr;\nuniform vec3 uRimColor;\n${sh.fragmentShader.replace('#include <emissivemap_fragment>', RIM_GLSL)}`;
        };
        mat.customProgramCacheKey = () => `creature-swim-${mat.name}`;
        return mat;
      },
    });
    return { model, swim, eyes };
  }, [scene, kind]);
}

function Creature({ kind, slot, state }) {
  const { model, swim, eyes } = useCreature(kind);
  const ref = useRef();
  useEffect(() => () => model.traverse((o) => { if (o.isMesh) { o.geometry.dispose(); o.material.dispose(); } }), [model]);

  useFrame(() => {
    const g = ref.current;
    const p = world.player;
    if (!g || !p) return;
    const c = state.current.active;
    if (!c || c.kind !== slot || c.phase === 'distant') {
      g.position.set(0, 0, p.pos.z + PARK_Z);
      return;
    }
    g.position.set(c.x, c.y, p.pos.z + c.rz);
    g.rotation.set(c.pitch, c.yaw, c.roll, 'YXZ');
    g.scale.setScalar(c.scale);
    swim.t.value = c.swimT;
    swim.amp.value = c.swimAmp;
    eyes.forEach((m) => { m.emissiveIntensity = 2.2; });
    swim.rimStr.value = 0.9 * c.scale;
  });

  return <group ref={ref}><primitive object={model} /></group>;
}

export default function Creatures() {
  const state = useRef({ active: null, next: FIRST_AT, lastT: 0, kind: Math.floor(Math.random() * KINDS.length) });
  // stop any call still sounding when the game world goes away
  useEffect(() => () => { audio.stopVoice(state.current.active?.voice); }, []);

  useFrame((_, rawDt) => {
    const p = world.player;
    if (!p) return;
    const s = state.current;
    const now = world.time;
    if (now < s.lastT - 1) { audio.stopVoice(s.active?.voice); s.active = null; s.next = FIRST_AT; } // a new run started
    s.lastT = now;
    const phase = useGameStore.getState().phase;
    const running = phase === 'playing';
    const dt = running ? Math.min(rawDt, 0.05) : 0;

    // the creature's call: freezes with the game on pause / upgrade, dies away on game over
    const c0 = s.active;
    if (c0?.voice) {
      if (phase === 'gameover' || !p.alive) { audio.fadeVoice(c0.voice, 1200); c0.voice = null; }
      else if (running !== c0.voiceOn) { c0.voiceOn = running; audio.pauseVoice(c0.voice, !running); }
    }

    if (!s.active) {
      const nextKind = (s.kind + 1) % KINDS.length;
      const vs = VOICE[nextKind];
      // begin while it's still out of sight: only its call arrives first
      if (running && p.alive && !world.boss && now >= s.next - vs.lead) {
        s.kind = nextKind;
        const side = p.pos.x > 0 ? -1 : 1; // the side you're not on, so it's in view
        s.active = {
          kind: s.kind, side, phase: 'distant', pt: 0,
          x: side * rand(74, 82), y: rand(12, 18), x0: 0, y0: 0, rz: START_RZ,
          yaw: 0, pitch: 0, roll: 0, scale: 1, swimT: 0, swimAmp: 0.08,
          age: 0, voiceOn: true,
          voice: audio.startVoice(vs.name, {
            offset: vs.offsets[Math.floor(Math.random() * vs.offsets.length)], fadeIn: vs.fadeIn, pan: side * 0.2, rate: vs.rate0,
          }),
        };
      }
      return;
    }

    const c = s.active;
    c.pt += dt;
    c.age += dt;
    // approach: pitch rises and the sound moves out to its side as it closes in
    if (c.voice && c.phase !== 'leave') {
      const vs = VOICE[c.kind];
      const k = ramp(c.age / (vs.lead + ENTER));
      audio.tuneVoice(c.voice, { rate: vs.rate0 + (vs.rate - vs.rate0) * k, pan: c.side * (0.2 + 0.3 * k) });
    }

    if (c.phase === 'distant') {
      if (c.pt >= VOICE[c.kind].lead) { c.phase = 'enter'; c.pt = 0; }
    } else if (c.phase === 'enter') {
      // overtakes from behind, then eases down to your speed
      const k = ramp(c.pt / ENTER);
      c.rz = START_RZ + (HOLD_RZ - START_RZ) * easeOut(k);
      c.roll = Math.sin(c.pt * 0.9) * 0.06 - c.side * 0.1 * (1 - k);
      c.yaw = c.side * 0.1 * (1 - k); // slight angle in from the side
      c.swimAmp = 0.11 - 0.06 * k;
      c.swimT += dt * (2.2 - k);
      if (c.pt >= ENTER) {
        c.phase = 'glide'; c.pt = 0;
        const vs = VOICE[c.kind];
        if (vs.recall && p.alive) {
          c.voice = audio.startVoice(vs.name, { offset: 0, fadeIn: 200, pan: c.side * 0.5, rate: vs.rate * 0.96 });
          c.voiceOn = true;
        }
      }
    } else if (c.phase === 'glide') {
      // cruises alongside, facing the way you're both going
      c.rz = HOLD_RZ + Math.sin(c.pt * 0.8) * 2.5;
      c.yaw = Math.sin(c.pt * 0.6) * 0.03;
      c.pitch = Math.sin(c.pt * 0.9) * 0.025;
      c.roll = Math.sin(c.pt * 0.7) * 0.05;
      c.swimAmp = 0.05;
      c.swimT += dt * 1.2;
      if (c.pt >= GLIDE) {
        c.phase = 'leave'; c.pt = 0; c.x0 = c.x; c.y0 = c.y; c.rz0 = c.rz;
        audio.fadeVoice(c.voice, LEAVE * 1000); // the call trails off as it swoops away
        c.voice = null;
      }
    } else {
      // swoop: banks outward and climbs on a curve, nose along its path, accelerating away
      const u = c.pt;
      c.x = c.x0 + c.side * 30 * u * u;
      c.y = c.y0 + 14 * u * u;
      c.rz = c.rz0 - 22 * u - 85 * u * u;
      const vx = c.side * 60 * u, vy = 28 * u, vz = -22 - 170 * u;
      c.yaw = Math.atan2(-vx, -vz);
      c.pitch = Math.atan2(vy, Math.hypot(vx, vz));
      c.roll = -c.side * 0.55 * ramp(u / 0.8);
      c.swimAmp = 0.07 + 0.12 * ramp(u / 1.0);
      c.swimT += dt * (2 + u * 2.4);
      c.scale = 1 - ramp((u - (LEAVE - 0.7)) / 0.7);
      if (u >= LEAVE) {
        s.active = null;
        s.next = now + rand(GAP[0], GAP[1]);
      }
    }
  });

  return KINDS.map((k, i) => <Creature key={k.url} kind={k} slot={i} state={state} />);
}
