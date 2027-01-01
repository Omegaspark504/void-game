// Camera motion blur by depth reprojection.
//
// Each pixel's world position is rebuilt from the depth buffer and projected with last frame's
// camera; the screen-space difference is the motion vector, and colour is averaged along it.
// Pixels closer than `nearMask` (the player's ship rides with the camera) are left sharp and are
// never smeared into their neighbours. Blur length is normalised to 60 fps so it looks the
// same at any frame rate, and large camera jumps (coordinate rebases, scene changes) are skipped.
import { Effect, EffectAttribute } from 'postprocessing';
import { Matrix4, Uniform, Vector3 } from 'three';

const fragmentShader = /* glsl */ `
  uniform mat4 uInvProj;
  uniform mat4 uCamWorld;
  uniform mat4 uPrevViewProj;
  uniform float uStrength;
  uniform float uNear;
  uniform float uMaxLen;

  float vgIGN(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }

  void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
    outputColor = inputColor;
    if (uStrength <= 0.0) return;

    vec4 view = uInvProj * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
    view /= view.w;
    float dist = -view.z;
    float mask = smoothstep(uNear, uNear * 1.7, dist);
    if (mask <= 0.0) return;

    vec4 prev = uPrevViewProj * (uCamWorld * view);
    if (prev.w <= 0.0) return;
    vec2 prevUv = prev.xy / prev.w * 0.5 + 0.5;
    vec2 vel = (uv - prevUv) * uStrength * mask;
    float len = length(vel);
    if (len > uMaxLen) vel *= uMaxLen / len;
    if (length(vel * resolution) < 1.0) return;

    vec3 acc = inputColor.rgb;
    float wsum = 1.0;
    float jitter = vgIGN(gl_FragCoord.xy) - 0.5;
    for (int i = 0; i < SAMPLES; i++) {
      float t = (float(i) + 0.5 + jitter) / float(SAMPLES) - 0.5;
      vec2 suv = uv + vel * t;
      if (suv.x < 0.0 || suv.y < 0.0 || suv.x > 1.0 || suv.y > 1.0) continue;
      // keep the near ship from bleeding into the background
      float sd = -getViewZ(readDepth(suv));
      float w = smoothstep(uNear, uNear * 1.4, sd);
      acc += texture2D(inputBuffer, suv).rgb * w;
      wsum += w;
    }
    outputColor = vec4(acc / wsum, inputColor.a);
  }
`;

const tmp = new Matrix4();
const lastPos = new Vector3();

export class MotionBlurEffect extends Effect {
  constructor(camera, { samples = 8, strength = 0.5, nearMask = 24, maxLength = 0.03 } = {}) {
    super('MotionBlurEffect', fragmentShader, {
      attributes: EffectAttribute.DEPTH | EffectAttribute.CONVOLUTION,
      defines: new Map([['SAMPLES', String(samples)]]),
      uniforms: new Map([
        ['uInvProj', new Uniform(new Matrix4())],
        ['uCamWorld', new Uniform(new Matrix4())],
        ['uPrevViewProj', new Uniform(new Matrix4())],
        ['uStrength', new Uniform(0)],
        ['uNear', new Uniform(nearMask)],
        ['uMaxLen', new Uniform(maxLength)],
      ]),
    });
    this.camera = camera;
    this.shutter = strength;
    this.prevViewProj = new Matrix4();
    this.hasPrev = false;
  }

  update(renderer, inputBuffer, deltaTime = 1 / 60) {
    const cam = this.camera;
    if (!cam) return;
    const u = this.uniforms;
    cam.updateMatrixWorld();
    const curViewProj = tmp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const jumped = !this.hasPrev || lastPos.distanceToSquared(cam.position) > 40 * 40 || deltaTime > 0.1;
    u.get('uInvProj').value.copy(cam.projectionMatrixInverse);
    u.get('uCamWorld').value.copy(cam.matrixWorld);
    u.get('uPrevViewProj').value.copy(this.prevViewProj);
    // normalise to a 60 fps exposure so slow frames don't produce longer smears
    const norm = (1 / 60) / Math.max(1 / 240, deltaTime);
    u.get('uStrength').value = jumped ? 0 : this.shutter * norm;
    this.prevViewProj.copy(curViewProj);
    lastPos.copy(cam.position);
    this.hasPrev = true;
  }
}
