// Procedural geometry and textures shared by the environment and asteroid renderers.
import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NOISE_GLSL } from './glsl';

// 3D value noise (deterministic, cheap) used to sculpt asteroid geometry.
function hash(x, y, z, seed) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647 + seed * 144269) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function smooth(t) { return t * t * (3 - 2 * t); }
export function noise3(x, y, z, seed = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = smooth(x - xi), yf = smooth(y - yi), zf = smooth(z - zi);
  let v = 0;
  for (let dx = 0; dx < 2; dx++) for (let dy = 0; dy < 2; dy++) for (let dz = 0; dz < 2; dz++) {
    const w = (dx ? xf : 1 - xf) * (dy ? yf : 1 - yf) * (dz ? zf : 1 - zf);
    v += w * hash(xi + dx, yi + dy, zi + dz, seed);
  }
  return v;
}
function fbm(x, y, z, seed, oct = 4) {
  let a = 0.5, f = 1, v = 0;
  for (let i = 0; i < oct; i++) { v += a * noise3(x * f, y * f, z * f, seed + i * 17); a *= 0.5; f *= 2.03; }
  return v;
}

export function makeAsteroidGeometry(seed, detail = 4) {
  // Merge the icosphere's duplicated vertices so normals come out smooth, not faceted.
  let geo = new THREE.IcosahedronGeometry(1, detail);
  geo.deleteAttribute('normal');
  geo.deleteAttribute('uv');
  geo = mergeVertices(geo);
  const pos = geo.attributes.position;
  const uvs = new Float32Array(pos.count * 2);
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  // A few crater centres per rock
  const craters = Array.from({ length: 6 }, (_, i) => new THREE.Vector3(hash(i, 1, 2, seed) - 0.5, hash(i, 3, 4, seed) - 0.5, hash(i, 5, 6, seed) - 0.5).normalize());
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).normalize();
    let r = 0.78 + fbm(v.x * 1.6 + seed, v.y * 1.6, v.z * 1.6, seed) * 0.5;
    r += (fbm(v.x * 6, v.y * 6, v.z * 6, seed + 9, 3) - 0.5) * 0.12;
    for (const c of craters) {
      const d = v.distanceTo(c);
      if (d < 0.45) r -= Math.cos((d / 0.45) * Math.PI * 0.5) * 0.09;
    }
    v.multiplyScalar(r);
    pos.setXYZ(i, v.x, v.y, v.z);
    const n = v.clone().normalize();
    uvs[i * 2] = Math.atan2(n.z, n.x) / (Math.PI * 2) + 0.5;
    uvs[i * 2 + 1] = Math.asin(Math.max(-1, Math.min(1, n.y))) / Math.PI + 0.5;
    const shade = 0.16 + fbm(v.x * 3, v.y * 3, v.z * 3, seed + 3, 3) * 0.34;
    const mineral = fbm(v.x * 9, v.y * 9, v.z * 9, seed + 11, 2);
    const warm = 0.04 + mineral * 0.06;
    colors[i * 3] = shade * (1 + warm);
    colors[i * 3 + 1] = shade * 0.93;
    colors[i * 3 + 2] = shade * (0.86 - warm * 0.5);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.computeVertexNormals();
  return geo;
}

// Tileable-looking rock detail texture used as a bump/roughness map.
let rockTex = null;
export function getRockTexture() {
  if (rockTex) return rockTex;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const nx = x / size, ny = y / size;
    const n = fbm(nx * 8, ny * 8, 0.5, 4, 5) * 0.7 + noise3(nx * 40, ny * 40, 1, 2) * 0.3;
    const val = Math.floor(n * 255);
    const k = (y * size + x) * 4;
    img.data[k] = img.data[k + 1] = img.data[k + 2] = val;
    img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  rockTex = new THREE.CanvasTexture(c);
  rockTex.wrapS = rockTex.wrapT = THREE.RepeatWrapping;
  rockTex.repeat.set(2, 2);
  return rockTex;
}

// Rock surface detail as a tangent-space normal map. (Used instead of a bump map: three's
// bump-map shader can normalise a zero vector on grazing pixels, producing NaNs that the
// bloom pass smears into flickering black blocks. The normal-map path is guarded.)
let rockNormal = null;
export function getRockNormalTexture() {
  if (rockNormal) return rockNormal;
  const size = 256;
  const h = new Float32Array(size * size);
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const nx = x / size, ny = y / size;
    // ridged + crater-ish detail
    const base = fbm(nx * 8, ny * 8, 0.5, 4, 5);
    const ridge = 1 - Math.abs(noise3(nx * 22, ny * 22, 3, 7) * 2 - 1);
    h[y * size + x] = base * 0.75 + ridge * 0.18 + noise3(nx * 64, ny * 64, 1, 2) * 0.07;
  }
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const img = g.createImageData(size, size);
  const at = (x, y) => h[((y + size) % size) * size + ((x + size) % size)];
  const strength = 5;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const dx = (at(x + 1, y) - at(x - 1, y)) * strength;
    const dy = (at(x, y + 1) - at(x, y - 1)) * strength;
    const len = Math.hypot(dx, dy, 1);
    const k = (y * size + x) * 4;
    img.data[k] = ((-dx / len) * 0.5 + 0.5) * 255;
    img.data[k + 1] = ((dy / len) * 0.5 + 0.5) * 255;
    img.data[k + 2] = ((1 / len) * 0.5 + 0.5) * 255;
    img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  rockNormal = new THREE.CanvasTexture(c);
  rockNormal.wrapS = rockNormal.wrapT = THREE.RepeatWrapping;
  rockNormal.repeat.set(2, 2);
  return rockNormal;
}

// Soft round sprite for glows.
let glowTex = null;
export function getGlowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.2, 'rgba(255,255,255,0.65)');
  grd.addColorStop(0.5, 'rgba(255,255,255,0.15)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  glowTex = new THREE.CanvasTexture(c);
  return glowTex;
}

// Adds a cool fresnel rim to a standard material (keeps silhouettes readable in dark space).
export function addRimLight(material, color = '#5d8fc7', strength = 0.55, power = 3.0) {
  const c = new THREE.Color(color);
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uRimColor = { value: c };
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRimColor;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float rimF = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), ${power.toFixed(1)});
        totalEmissiveRadiance += uRimColor * rimF * ${strength.toFixed(2)};`);
  };
  material.customProgramCacheKey = () => `rim-${color}-${strength}-${power}`;
  return material;
}

// ---------------------------------------------------------------------------------------------
// Asteroid materials. Three kinds share the sculpted geometry and rock normal map:
//   rock — dusty basalt with a cool fresnel rim
//   ice  — glossy blue ice with fake subsurface scattering (sunlight glows through thin edges)
//   ore  — dark metallic rock threaded with pulsing molten veins (emissive, caught by bloom)
// ---------------------------------------------------------------------------------------------

const RIM_GLSL = (color, strength, power) => /* glsl */ `
  float rimF = pow(1.0 - clamp(dot(normal, normalize(vViewPosition)), 0.0, 1.0), ${power.toFixed(1)});
  totalEmissiveRadiance += vec3(${color.r.toFixed(3)}, ${color.g.toFixed(3)}, ${color.b.toFixed(3)}) * rimF * ${strength.toFixed(2)};
`;

export function makeRockMaterial() {
  return addRimLight(new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.92, metalness: 0.08,
    normalMap: getRockNormalTexture(), normalScale: new THREE.Vector2(1.4, 1.4), roughnessMap: getRockTexture(),
  }), '#5a86b8', 0.45);
}

export function makeIceMaterial() {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.2, metalness: 0.0,
    normalMap: getRockNormalTexture(), normalScale: new THREE.Vector2(0.55, 0.55),
  });
  const rim = new THREE.Color('#6fd0ff');
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSSS = { value: new THREE.Color('#4cb8ff') };
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uSSS;')
      // recolour the rock shading into ice: deep blue in crevices, pale frost on the faces
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        float iceL = clamp((diffuseColor.g - 0.12) * 2.6, 0.0, 3.0);
        diffuseColor.rgb = mix(vec3(0.16, 0.33, 0.5), vec3(0.78, 0.9, 0.98), clamp(iceL, 0.0, 1.0)) * max(1.0, iceL);`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${RIM_GLSL(rim, 0.6, 2.5)}`)
      // subsurface: light entering from behind exits toward the viewer, strongest at thin rims
      .replace('#include <lights_fragment_end>', /* glsl */ `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        for (int i = 0; i < NUM_DIR_LIGHTS; i++) {
          vec3 sL = directionalLights[i].direction;
          vec3 sH = normalize(sL + normal * 0.45);
          float back = pow(saturate(dot(geometryViewDir, -sH)), 3.0) * 1.5;
          float wrapL = saturate((dot(normal, sL) + 0.6) / 1.6) * 0.16;
          reflectedLight.directDiffuse += uSSS * (back + wrapL) * directionalLights[i].color;
        }
        #endif`);
  };
  m.customProgramCacheKey = () => 'asteroid-ice';
  return m;
}

export function makeOreMaterial() {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true, color: '#8a8078', roughness: 0.55, metalness: 0.45,
    normalMap: getRockNormalTexture(), normalScale: new THREE.Vector2(1.2, 1.2), roughnessMap: getRockTexture(),
  });
  const rim = new THREE.Color('#7a5a48');
  const uTime = { value: 0 };
  m.userData.uTime = uTime;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = uTime;
    sh.uniforms.uVein = { value: new THREE.Color('#ff9a32') };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vObjPos;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvObjPos = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime;\nuniform vec3 uVein;\nvarying vec3 vObjPos;\n${NOISE_GLSL}`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        ${RIM_GLSL(rim, 0.3, 3.0)}
        // veins are thin iso-lines of 3D noise in object space, so they stay fixed to the rock
        float vn = noise(vObjPos * 2.4) + 0.5 * noise(vObjPos * 4.8 + 3.1);
        float vein = 1.0 - smoothstep(0.012, 0.045, abs(vn));
        float fine = 1.0 - smoothstep(0.0, 0.03, abs(noise(vObjPos * 7.0 + 7.0)));
        float pulse = 0.75 + 0.25 * sin(uTime * 2.2 + vObjPos.y * 4.0 + vObjPos.x * 2.0);
        totalEmissiveRadiance += uVein * (vein + fine * 0.45) * pulse * 3.2;`);
  };
  m.customProgramCacheKey = () => 'asteroid-ore';
  return m;
}
