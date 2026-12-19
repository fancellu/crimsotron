export const FULLSCREEN_VERT = /* glsl */ `#version 300 es
precision highp float;
in vec2 aPos;
out vec2 vUv;
void main() {
  vUv = aPos * 0.5 + 0.5;
  gl_Position = vec4(aPos, 0.0, 1.0);
}
`;

export const BLOOM_BLUR_FRAG = /* glsl */ `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uDir;
uniform vec2 uTexelSize;
in vec2 vUv;
out vec4 fragColor;

void main() {
  // 9-tap Gaussian-ish separable blur for lush neon phosphor bloom
  vec3 sum = texture(uTex, vUv).rgb * 0.227027;
  vec2 o1 = uDir * uTexelSize * 1.384615;
  vec2 o2 = uDir * uTexelSize * 3.230769;
  vec2 o3 = uDir * uTexelSize * 5.1;
  sum += texture(uTex, vUv + o1).rgb * 0.24;
  sum += texture(uTex, vUv - o1).rgb * 0.24;
  sum += texture(uTex, vUv + o2).rgb * 0.12;
  sum += texture(uTex, vUv - o2).rgb * 0.12;
  sum += texture(uTex, vUv + o3).rgb * 0.04;
  sum += texture(uTex, vUv - o3).rgb * 0.04;
  fragColor = vec4(sum, 1.0);
}
`;

export const COMPOSITE_FRAG = /* glsl */ `#version 300 es
precision highp float;

uniform sampler2D uSceneTex;
uniform sampler2D uBloomTex;
uniform vec2 uResolution;
uniform vec2 uSceneSize;
uniform float uTime;
uniform int uCrtMode; // 0 = Raw Clean, 1 = Sharp + Bloom, 2 = CRT Arcade
uniform float uTimeSlow;
uniform float uDamageFlash;
uniform float uLowHp;
uniform int uShockwaveCount;
uniform vec4 uShockwaves[8]; // xy = uv pos, z = radius (uv), w = strength
uniform int uLightCount;
uniform vec4 uLightPosRad[16]; // xy = uv pos, z = radius (uv), w = intensity
uniform vec3 uLightCol[16];

in vec2 vUv;
out vec4 fragColor;

vec2 crtCurve(vec2 uv) {
  vec2 c = uv * 2.0 - 1.0;
  vec2 offset = abs(c.yx) / vec2(5.2, 4.4);
  c = c + c * offset * offset;
  return c * 0.5 + 0.5;
}

void main() {
  vec2 uv = vUv;
  if (uCrtMode == 2) {
    uv = crtCurve(uv);
    if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) {
      fragColor = vec4(0.02, 0.02, 0.04, 1.0);
      return;
    }
  }

  float aspect = uResolution.x / max(1.0, uResolution.y);
  vec2 distort = vec2(0.0);
  float chromatic = 0.0;

  // Radial UV shockwave warp from EMP blasts, combos, and boss deaths
  for (int i = 0; i < 8; i++) {
    if (i >= uShockwaveCount) break;
    vec4 sw = uShockwaves[i];
    vec2 diff = uv - sw.xy;
    vec2 adiff = vec2(diff.x * aspect, diff.y);
    float d = length(adiff);
    float band = 0.055;
    float edge = 1.0 - smoothstep(0.0, band, abs(d - sw.z));
    if (edge > 0.001 && d > 0.0001) {
      vec2 dir = normalize(diff);
      float wave = sin((d - sw.z) * 55.0) * edge * sw.w;
      distort += dir * wave;
      chromatic += edge * sw.w * 0.35;
    }
  }

  // Subtle time-slow wave distortion
  if (uTimeSlow > 0.01) {
    distort.x += sin(uv.y * 42.0 + uTime * 6.0) * 0.0018 * uTimeSlow;
    chromatic += 0.0022 * uTimeSlow;
  }

  vec2 sUv = clamp(uv + distort, 0.0, 1.0);

  // Sample crisp pixel scene (NEAREST) with optional chromatic split
  vec3 sceneCol;
  if (chromatic > 0.0002) {
    vec2 cOff = vec2(chromatic, 0.0);
    sceneCol.r = texture(uSceneTex, clamp(sUv + cOff, 0.0, 1.0)).r;
    sceneCol.g = texture(uSceneTex, sUv).g;
    sceneCol.b = texture(uSceneTex, clamp(sUv - cOff, 0.0, 1.0)).b;
  } else {
    sceneCol = texture(uSceneTex, sUv).rgb;
  }

  // Dynamic 2D additive lighting
  vec3 lightAccum = vec3(0.0);
  if (uCrtMode >= 1) {
    for (int i = 0; i < 16; i++) {
      if (i >= uLightCount) break;
      vec4 lp = uLightPosRad[i];
      vec2 ld = vec2((sUv.x - lp.x) * aspect, sUv.y - lp.y);
      float dist = length(ld);
      float atten = clamp(1.0 - dist / max(0.01, lp.z), 0.0, 1.0);
      atten = atten * atten;
      lightAccum += uLightCol[i] * atten * lp.w;
    }
    sceneCol += sceneCol * lightAccum * 0.85 + lightAccum * 0.06;
  }

  // Bloom glow compositing
  vec3 color = sceneCol;
  if (uCrtMode >= 1) {
    vec3 bloom = texture(uBloomTex, sUv).rgb;
    color += bloom * (uCrtMode == 2 ? 0.92 : 0.78);
  }

  // Chrono Time-Slow violet/cyan tint
  if (uTimeSlow > 0.01) {
    vec3 chronoTint = vec3(0.72, 0.62, 1.16);
    float shimmer = 0.96 + 0.04 * sin(uv.y * 120.0 - uTime * 8.0);
    color = mix(color, color * chronoTint * shimmer, uTimeSlow * 0.55);
  }

  // CRT Arcade scanlines & RGB aperture grille
  if (uCrtMode == 2) {
    float scan = sin(uv.y * uSceneSize.y * 3.14159265 * 2.0);
    float scanMul = 0.91 + 0.09 * scan;
    color *= scanMul;

    float maskPhase = fract(gl_FragCoord.x / 3.0);
    vec3 grille = vec3(
      maskPhase < 0.333 ? 1.05 : 0.95,
      (maskPhase >= 0.333 && maskPhase < 0.666) ? 1.05 : 0.95,
      maskPhase >= 0.666 ? 1.05 : 0.95
    );
    color *= grille;

    // Gentle arcade vignette
    vec2 vc = uv * 2.0 - 1.0;
    float vig = clamp(1.0 - dot(vc, vc) * 0.24, 0.45, 1.0);
    color *= vig;
  } else if (uCrtMode == 1) {
    vec2 vc = uv * 2.0 - 1.0;
    color *= clamp(1.0 - dot(vc, vc) * 0.12, 0.75, 1.0);
  }

  // Damage flash & pulsing low-HP edge vignette
  if (uDamageFlash > 0.001) {
    color = mix(color, vec3(1.0, 0.14, 0.22), uDamageFlash * 0.45);
  }
  if (uLowHp > 0.01) {
    vec2 vc = uv * 2.0 - 1.0;
    float edge = smoothstep(0.45, 1.35, length(vc));
    float pulse = 0.55 + 0.45 * sin(uTime * 9.0);
    color = mix(color, vec3(0.95, 0.06, 0.16), edge * uLowHp * pulse * 0.5);
  }

  // Soft shoulder tone curve so bright explosions stay vivid
  color = color / (1.0 + color * 0.12);
  fragColor = vec4(clamp(color, 0.0, 1.0), 1.0);
}
`;
