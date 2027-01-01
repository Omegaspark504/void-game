// Filmic tone mapping + colour grade in one pass.
//
// The scene renders to a half-float (HDR) buffer, and postprocessing's EffectMaterial does not
// apply the renderer's tone mapping, so this effect does it explicitly (ACES fitted curve) and
// then grades in display space: split toning (cool shadows, warm highlights), an S-curve,
// lift/gamma/gain, vibrance, plus gameplay-driven moods (low hull, boost).
import { Effect } from 'postprocessing';
import { Uniform, Vector3 } from 'three';

const fragmentShader = /* glsl */ `
  uniform float uExposure;
  uniform float uContrast;
  uniform float uSaturation;
  uniform float uVibrance;
  uniform vec3 uLift;
  uniform vec3 uGamma;
  uniform vec3 uGain;
  uniform vec3 uShadowTint;
  uniform vec3 uHighlightTint;
  uniform float uDanger;
  uniform float uBoost;

  vec3 vgRRT(vec3 v) {
    vec3 a = v * (v + 0.0245786) - 0.000090537;
    vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
    return a / b;
  }
  vec3 vgACES(vec3 c) {
    const mat3 inM = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
    const mat3 outM = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
    c = inM * (c / 0.6);
    c = vgRRT(c);
    return clamp(outM * c, 0.0, 1.0);
  }

  void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
    vec3 hdr = max(inputColor.rgb, vec3(0.0)) * uExposure * (1.0 + uBoost * 0.08);
    vec3 c = vgACES(hdr);

    // grade in a perceptual (gamma) space
    vec3 g = pow(c, vec3(1.0 / 2.2));
    const vec3 W = vec3(0.2126, 0.7152, 0.0722);
    float l = dot(g, W);

    // split toning
    float sh = 1.0 - smoothstep(0.0, 0.45, l);
    float hi = smoothstep(0.5, 1.0, l);
    g += uShadowTint * sh * 0.07 + uHighlightTint * hi * 0.06;

    // S-curve contrast around mid grey
    g = clamp(g, 0.0, 1.0);
    vec3 s = g * g * (3.0 - 2.0 * g);
    g = mix(g, s, uContrast);

    // lift / gamma / gain
    g = uGain * (g + uLift * (1.0 - g));
    g = pow(max(g, vec3(0.0)), 1.0 / uGamma);

    // saturation with vibrance (boost muted colours more than saturated ones)
    l = dot(g, W);
    float chroma = max(g.r, max(g.g, g.b)) - min(g.r, min(g.g, g.b));
    float satK = uSaturation * (1.0 + uVibrance * (1.0 - chroma));
    g = mix(vec3(l), g, satK);

    // low hull: drain colour and push toward a red alarm tint
    g = mix(g, vec3(l) * vec3(1.25, 0.72, 0.68), uDanger * 0.45);

    outputColor = vec4(pow(max(g, vec3(0.0)), vec3(2.2)), inputColor.a);
  }
`;

export class ColorGradeEffect extends Effect {
  constructor({
    exposure = 1.0,
    contrast = 0.22,
    saturation = 1.06,
    vibrance = 0.18,
    lift = [0.0, 0.004, 0.012],
    gamma = [1.0, 1.0, 1.02],
    gain = [1.0, 0.99, 0.97],
    shadowTint = [-0.25, 0.1, 0.45],
    highlightTint = [0.5, 0.22, -0.15],
  } = {}) {
    super('ColorGradeEffect', fragmentShader, {
      uniforms: new Map([
        ['uExposure', new Uniform(exposure)],
        ['uContrast', new Uniform(contrast)],
        ['uSaturation', new Uniform(saturation)],
        ['uVibrance', new Uniform(vibrance)],
        ['uLift', new Uniform(new Vector3(...lift))],
        ['uGamma', new Uniform(new Vector3(...gamma))],
        ['uGain', new Uniform(new Vector3(...gain))],
        ['uShadowTint', new Uniform(new Vector3(...shadowTint))],
        ['uHighlightTint', new Uniform(new Vector3(...highlightTint))],
        ['uDanger', new Uniform(0)],
        ['uBoost', new Uniform(0)],
      ]),
    });
  }

  set danger(v) { this.uniforms.get('uDanger').value = v; }
  set boost(v) { this.uniforms.get('uBoost').value = v; }
}
