// Player-ship livery. The Interceptor's coloured panels are painted orange in its base
// colour texture (every saturated texel is orange; the rest is grey metal), so we recolour
// them in the shader: detect orange texels, replace the colour, keep the original shading.
import * as THREE from 'three';

export const PAINTS = [
  { id: 'factory', name: 'FACTORY', hex: null, swatch: '#d9822b' },
  { id: 'arctic', name: 'ARCTIC', hex: '#e9eef3' },
  { id: 'graphite', name: 'GRAPHITE', hex: '#3b4049' },
  { id: 'crimson', name: 'CRIMSON', hex: '#c51f2f' },
  { id: 'cobalt', name: 'COBALT', hex: '#2a5bd8' },
  { id: 'cyan', name: 'CYAN', hex: '#22c4e3' },
  { id: 'emerald', name: 'EMERALD', hex: '#1f9e58' },
  { id: 'violet', name: 'VIOLET', hex: '#7b3fd8' },
  { id: 'gold', name: 'GOLD', hex: '#d8a823' },
];

// Shared by every patched material so one update recolours the menu, hangar and in-game ship.
const uniforms = {
  uPaint: { value: new THREE.Vector3(1, 0.5, 0.2) }, // sRGB 0..1
  uPaintOn: { value: 0 },
};

export function setPaint(hex) {
  if (!hex || !/^#[0-9a-f]{6}$/i.test(hex)) {
    uniforms.uPaintOn.value = 0;
    return;
  }
  const n = parseInt(hex.slice(1), 16);
  uniforms.uPaint.value.set(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
  uniforms.uPaintOn.value = 1;
}

const PAINT_GLSL = /* glsl */ `
  #include <map_fragment>
  if (uPaintOn > 0.5) {
    vec3 srgb = pow(max(diffuseColor.rgb, vec3(0.0)), vec3(1.0 / 2.2));
    float mx = max(srgb.r, max(srgb.g, srgb.b));
    float mn = min(srgb.r, min(srgb.g, srgb.b));
    float ch = mx - mn;
    float sat = mx > 0.001 ? ch / mx : 0.0;
    float hue = (ch > 0.0001 && mx == srgb.r) ? mod(60.0 * (srgb.g - srgb.b) / ch, 360.0) : 999.0;
    float hueMask = smoothstep(2.0, 12.0, hue) * (1.0 - smoothstep(48.0, 60.0, hue));
    float mask = smoothstep(0.22, 0.42, sat) * hueMask * smoothstep(0.08, 0.16, mx);
    // 0.488 = average luma of the factory orange, so shading and wear carry over.
    float shade = dot(srgb, vec3(0.299, 0.587, 0.114)) / 0.488;
    vec3 painted = pow(clamp(uPaint * shade, 0.0, 1.0), vec3(2.2));
    diffuseColor.rgb = mix(diffuseColor.rgb, painted, mask);
  }
`;

export function applyPaint(material) {
  if (!material.map) return;
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uPaint = uniforms.uPaint;
    shader.uniforms.uPaintOn = uniforms.uPaintOn;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uPaint;\nuniform float uPaintOn;')
      .replace('#include <map_fragment>', PAINT_GLSL);
  };
  material.customProgramCacheKey = () => 'ship-paint';
  material.needsUpdate = true;
}
