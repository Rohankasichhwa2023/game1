// skyGlsl.js — the sky as a piece of shader code, for MEDIUM and HIGH (gfx.js):
// the same sky overhead (sky.js), in the water (waterMat.js) and in the windows
// (surface.js), so they agree.
//
// It reads the SurfU block (surface.js fills it in once a frame) and one
// picture, a noise that repeats:
//   r  billows (the clouds' shapes)   g  finer billows   b  wisps   a  ripples
// This file is imported by surface.js, which everything else stands on: it
// imports nothing itself.
export const SURFU = `
layout(std140) uniform SurfU {
  vec4 sfSun;   // toward the sun, its share of the light on flat ground
  vec4 sfCol;   // the sun's light
  vec4 sfSky;   // the sky's colour at the horizon, and the time (s)
  vec4 sfTop;   // its colour overhead, and how much it's day (0 to 1)
};
`;
// (no semicolons in the comments: see surface.js's strip)
export const SKY = `
uniform highp sampler2D skyNoise;
vec3 skyAir(vec3 d) {
  float up = max(d.y, 0.0);
  vec3 c = mix(sfSky.rgb, sfTop.rgb, 1.0 - exp(-up * 3.4));
  // paler round the sun, and toward the horizon below it
  float s = max(dot(d, sfSun.xyz), 0.0), low = 1.0 - smoothstep(0.1, 0.55, sfSun.y);
  c += sfTop.w * sfCol.rgb * (0.10 * s * s * s * s + 0.22 * pow(s, 28.0) + 0.35 * low * pow(s, 9.0) * exp(-up * 5.0)) * smoothstep(-0.02, 0.12, d.y + 0.1 * low);
  return c;
}
// one look at the clouds: for reflections
vec3 skySeen(vec3 d) {
  vec3 c = skyAir(d);
  if (d.y > 0.02) {
    vec2 p = d.xz / (d.y + 0.12) * 0.16 + sfSky.w * vec2(0.00045, 0.0002);
    float n = textureLod(skyNoise, p, 1.0).r;
    c = mix(c, sfTop.w * mix(vec3(0.62, 0.66, 0.72), vec3(0.94), smoothstep(0.5, 0.75, n)), smoothstep(0.5, 0.68, n) * 0.8 * smoothstep(0.02, 0.16, d.y) * sfTop.w);
  }
  return c;
}
`;
let noise = null;
export function skyNoise(scene, aniso = 8) {
  if (noise) return noise;
  const N = 512, out = new Uint8Array(N * N * 4);
  let q = 9127;
  const R = () => { q = (Math.imul(q, 1664525) + 1013904223) | 0; return (q >>> 8) / 16777216; };
  // smooth noise that repeats every `n` cells
  const perlin = (n) => {
    const g = Float32Array.from({ length: n * n * 2 }, (_, i) => 0);
    for (let i = 0; i < n * n; i++) { const a = R() * 6.2832; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); }
    const k = n / N, ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
    return (x, y) => {
      const u = x * k, v = y * k, i = Math.floor(u), j = Math.floor(v), fx = u - i, fy = v - j, i1 = (i + 1) % n, j1 = (j + 1) % n;
      const at = (a, b, dx, dy) => { const o = (b * n + a) * 2; return g[o] * dx + g[o + 1] * dy; };
      const a = at(i, j, fx, fy), b = at(i1, j, fx - 1, fy), c = at(i, j1, fx, fy - 1), d = at(i1, j1, fx - 1, fy - 1), s = ease(fx), t = ease(fy);
      return (a + (b - a) * s + (c - a) * t + (a - b - c + d) * s * t) * 1.5;
    };
  };
  // round cells: 1 at each one's middle, 0 between them
  const cells = (n) => {
    const px = Float32Array.from({ length: n * n * 2 }, R), k = n / N;
    return (x, y) => {
      const u = x * k, v = y * k, i = Math.floor(u), j = Math.floor(v);
      let best = 9;
      for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) {
        const o = (((j + b + n) % n) * n + ((i + a + n) % n)) * 2, dx = i + a + px[o] - u, dy = j + b + px[o + 1] - v, d = dx * dx + dy * dy;
        if (d < best) best = d;
      }
      return 1 - Math.min(1, Math.sqrt(best));
    };
  };
  const p1 = [4, 8, 16, 32, 64].map(perlin), c1 = [8, 16, 32].map(cells), c2 = [32, 64].map(cells), p2 = [8, 24, 64].map(perlin), p3 = [16, 32, 64, 128].map(perlin);
  const clamp = (v) => Math.max(0, Math.min(255, v * 255)) | 0;
  for (let y = 0, o = 0; y < N; y++) for (let x = 0; x < N; x++, o += 4) {
    let f = 0, a = 0.5; for (const p of p1) { f += p(x, y) * a; a *= 0.5; }
    const w = c1[0](x, y) * 0.55 + c1[1](x, y) * 0.3 + c1[2](x, y) * 0.15;
    out[o] = clamp(0.5 + f * 0.62 + (w - 0.5) * 0.42);
    out[o + 1] = clamp(c2[0](x, y) * 0.6 + c2[1](x, y) * 0.4);
    out[o + 2] = clamp(0.5 + p2[0](x, y) * 0.35 + p2[1](x, y) * 0.3 + p2[2](x, y) * 0.15);
    let r = 0; a = 0.5; for (const p of p3) { r += p(x, y) * a; a *= 0.6; }
    out[o + 3] = clamp(0.5 + r * 0.6);
  }
  noise = new BABYLON.RawTexture(out, N, N, BABYLON.Engine.TEXTUREFORMAT_RGBA, scene, true, false, BABYLON.Texture.TRILINEAR_SAMPLINGMODE);
  noise.name = "skyNoise";
  noise.wrapU = noise.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
  noise.anisotropicFilteringLevel = aniso;
  return noise;
}
