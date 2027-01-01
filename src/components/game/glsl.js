// Shared GLSL snippets.
export const NOISE_GLSL = /* glsl */ `
  vec3 hash3(vec3 p){ p = vec3(dot(p,vec3(127.1,311.7,74.7)), dot(p,vec3(269.5,183.3,246.1)), dot(p,vec3(113.5,271.9,124.6))); return -1.0 + 2.0*fract(sin(p)*43758.5453123); }
  float noise(vec3 p){
    vec3 i = floor(p); vec3 f = fract(p); vec3 u = f*f*(3.0-2.0*f);
    return mix(mix(mix(dot(hash3(i+vec3(0,0,0)),f-vec3(0,0,0)), dot(hash3(i+vec3(1,0,0)),f-vec3(1,0,0)),u.x),
                   mix(dot(hash3(i+vec3(0,1,0)),f-vec3(0,1,0)), dot(hash3(i+vec3(1,1,0)),f-vec3(1,1,0)),u.x),u.y),
               mix(mix(dot(hash3(i+vec3(0,0,1)),f-vec3(0,0,1)), dot(hash3(i+vec3(1,0,1)),f-vec3(1,0,1)),u.x),
                   mix(dot(hash3(i+vec3(0,1,1)),f-vec3(0,1,1)), dot(hash3(i+vec3(1,1,1)),f-vec3(1,1,1)),u.x),u.y),u.z);
  }
  float fbm(vec3 p){ float v=0.0; float a=0.5; for(int i=0;i<6;i++){ v+=a*noise(p); p*=2.02; a*=0.5; } return v; }
`;

// Sky colour for a view direction: deep-space gradient, coloured nebula, filaments, dust lanes
// and a warm glow toward the sun. Shared by the visible sky and the reflection environment.
export const NEBULA_GLSL = /* glsl */ `
  vec3 nebulaColor(vec3 d, float t){
    vec3 col = mix(vec3(0.003,0.006,0.016), vec3(0.008,0.014,0.035), smoothstep(-0.6,0.8,d.y));
    float n1 = fbm(d*2.2 + vec3(0.0,0.0,t*0.002));
    float n2 = fbm(d*4.5 + vec3(5.2,1.3,2.0));
    float bx = (d.y + 0.25*d.x - 0.05)*2.6; float band = exp(-bx*bx);
    float neb = smoothstep(-0.05, 0.6, n1 + band*0.35) * (0.4 + 0.6*band);
    vec3 purple = vec3(0.20,0.06,0.32);
    vec3 blue = vec3(0.03,0.16,0.38);
    vec3 teal = vec3(0.02,0.30,0.36);
    vec3 nc = mix(purple, blue, smoothstep(-0.3,0.4,n2));
    nc = mix(nc, teal, smoothstep(0.25,0.6,n2*n1*2.0+0.2));
    col += nc * neb * 0.55;
    float fil = pow(max(0.0, 1.0 - abs(n2*2.2)), 10.0) * neb;
    col += vec3(0.35,0.55,0.9) * fil * 0.35;
    vec3 sunDir = normalize(vec3(-0.45,0.42,-0.79));
    float sun = max(0.0, dot(d, sunDir));
    col += vec3(1.0,0.62,0.35) * pow(sun, 40.0) * 0.45 + vec3(0.9,0.5,0.3) * pow(sun, 6.0) * 0.06;
    col *= 1.0 - smoothstep(0.1,0.5, fbm(d*7.0+3.0)) * 0.55 * band;
    return col;
  }
`;
