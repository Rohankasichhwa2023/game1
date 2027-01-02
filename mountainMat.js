// mountainMat.js — the mountainsides: one shader for the Himalayas and the pass
// up to them.
//
// Everything is worked out per pixel, so it stays sharp however big the
// triangles underneath are:
//   rock    fractured faces and cracks, laid on from the sides (so cliffs don't
//           smear) at two sizes, metres up close and tens of metres for the far
//           faces, with bands of warmer and cooler rock
//   snow    lies on what's flat enough; its edge follows the rock's own relief
//           (it fills the hollows, the ribs stick out), with wind ripples
//   ice     the glacier: blue-white, cut by crevasses
//   light   sun and sky, with the peaks' own shadows: each vertex knows how high
//           the skyline is toward where the sun rises, stands at noon and sets,
//           so shadows follow the sun with no shadow maps. Hollows get less sky.
//   air     things get bluer with distance, then fade into the scene's fog
//
// Cheap on purpose: six texture reads, no extra render passes.
//
// What the meshes carry (see skyData and landParts in himalaya.js):
//   aGround  colour of the bare ground + how much snow there is to lie on it
//   aCover   how steep the snow will cling (0 low … 1 high up), glacier ice
//   aSky     skyline height (sine) at SUN_AZ[0..2], how open the sky is
// They also keep their old colours and uvs: if a graphics driver won't take
// this shader, the mesh goes over to the plain material it's given with.
import { scene, sun, hemi, clamp } from "./engine.js";
import { RICH } from "./gfx.js";

// How much steeper than usual the snow clings: more = whiter mountains, less bare
// rock. 0 is the least snowy look, 0.07 a little more, 0.15 very snowy. (Used for
// the mountains, the pass, the skyline seen from town and the map.)
export const MORE_SNOW = 0.07;

// Where the skyline is measured (angle from east, +x, round to north, +z). The
// sun goes from just north of east, through north at noon, to north of west.
const DEG = Math.PI / 180;
export const SUN_AZ = [20 * DEG, 90 * DEG, 160 * DEG];
const SKY_AZ = [200, 235, 270, 305, 340].map((a) => a * DEG);
const dirs = (az) => az.map((a) => [Math.cos(a), Math.sin(a)]);
const SUN_DIRS = dirs(SUN_AZ),
  SKY_DIRS = dirs(SKY_AZ);

// Skyline heights + open sky for the point (u, v, h), into out[o … o + 3].
// hAt: ground height; first / last: how near and far to look (m).
export function skyData(hAt, u, v, h, first, last, out, o) {
  let sum = 0;
  const rise = (d, far, grow) => {
    let t = 0;
    for (let s = first; s < far; s *= grow) {
      const k = (hAt(u + d[0] * s, v + d[1] * s) - h) / s;
      if (k > t) t = k;
    }
    t /= Math.sqrt(1 + t * t);
    sum += t;
    return t;
  };
  for (let i = 0; i < 3; i++) out[o + i] = rise(SUN_DIRS[i], last, 1.45);
  for (const d of SKY_DIRS) rise(d, Math.min(last, 500), 1.8);
  out[o + 3] = clamp(1.1 - 0.8 * (sum / 8), 0.4, 1);
}

// ---------------------------------------------------------------- textures
// Both tile, and both hold a surface's slope (r, g) as well as:
//   rock    b height, a cracks (dark)
//   ground  b grit, a soft blotches
let seed = 90210;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const HASH = new Uint8Array(512);
for (let i = 0; i < 256; i++) HASH[i] = i;
for (let i = 255; i > 0; i--) {
  const j = Math.floor(rnd() * (i + 1)),
    t = HASH[i];
  HASH[i] = HASH[j];
  HASH[j] = t;
}
for (let i = 0; i < 256; i++) HASH[256 + i] = HASH[i];
const GRAD = Array.from({ length: 16 }, (_, i) => [Math.cos((i / 16) * 2 * Math.PI), Math.sin((i / 16) * 2 * Math.PI)]);
// gradient noise that repeats every (px, py)
function tileNoise(x, y, px, py, s) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    fx = x - xi,
    fy = y - yi;
  const x0 = ((xi % px) + px) % px,
    y0 = ((yi % py) + py) % py,
    x1 = (x0 + 1) % px,
    y1 = (y0 + 1) % py;
  const g = (X, Y, dx, dy) => {
    const d = GRAD[HASH[((HASH[(X + s) & 255] + Y) & 255)] & 15];
    return d[0] * dx + d[1] * dy;
  };
  const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10),
    v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = g(x0, y0, fx, fy),
    b = g(x1, y0, fx - 1, fy),
    c = g(x0, y1, fx, fy - 1),
    d = g(x1, y1, fx - 1, fy - 1);
  const p = a + (b - a) * u,
    q = c + (d - c) * u;
  return (p + (q - p) * v) * 1.4; // about -1 … 1
}
function tileFbm(s, t, px, py, oct, sd) {
  let sum = 0,
    amp = 0.5;
  for (let i = 0; i < oct; i++) {
    sum += tileNoise(s * px, t * py, px, py, sd + i * 17) * amp;
    px *= 2;
    py *= 2;
    amp *= 0.5;
  }
  return sum;
}
// Broken rock: every cell is a flat facet with its own tilt. → [height, crack]
function facets(nx, ny) {
  const cells = Array.from({ length: nx * ny }, () => [rnd(), rnd(), rnd() * 2 - 1, rnd() * 2 - 1, rnd() * 2 - 1]);
  const out = [0, 0];
  return (s, t) => {
    const x = s * nx,
      y = t * ny,
      xi = Math.floor(x),
      yi = Math.floor(y);
    let d1 = 9,
      d2 = 9,
      h = 0;
    for (let j = -1; j <= 1; j++)
      for (let i = -1; i <= 1; i++) {
        const c = cells[((((yi + j) % ny) + ny) % ny) * nx + ((((xi + i) % nx) + nx) % nx)];
        const dx = x - (xi + i + c[0]),
          dy = y - (yi + j + c[1]),
          d = Math.sqrt(dx * dx + dy * dy);
        if (d < d1) {
          d2 = d1;
          d1 = d;
          h = c[4] * 0.6 + (c[2] * dx + c[3] * dy) * 0.9;
        } else if (d < d2) d2 = d;
      }
    out[0] = h;
    out[1] = clamp((d2 - d1) / 0.09, 0, 1); // 0 in a crack
    return out;
  };
}
// Stretches values to average 0.5 with the given spread, in 0 … 1.
function level(a, spread) {
  let m = 0,
    v = 0;
  for (const x of a) m += x;
  m /= a.length;
  for (const x of a) v += (x - m) * (x - m);
  const k = spread / Math.sqrt(v / a.length || 1);
  for (let i = 0; i < a.length; i++) a[i] = clamp(0.5 + (a[i] - m) * k, 0, 1);
  return a;
}
// rough: the typical (rms) steepness of the surface; the heights are scaled to it
function packTexture(S, height, rough, blue, alpha) {
  const px = new Uint8Array(S * S * 4),
    dxAt = (i, j) => height[j * S + ((i + 1) % S)] - height[j * S + ((i + S - 1) % S)],
    dyAt = (i, j) => height[((j + 1) % S) * S + i] - height[((j + S - 1) % S) * S + i];
  let sq = 0;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) sq += dxAt(i, j) ** 2 + dyAt(i, j) ** 2;
  const bump = rough / Math.sqrt(sq / (S * S) || 1);
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const k = j * S + i;
      const nx = -dxAt(i, j) * bump,
        ny = -dyAt(i, j) * bump,
        l = Math.hypot(nx, ny, 1);
      px[k * 4] = 127.5 + (127.5 * nx) / l;
      px[k * 4 + 1] = 127.5 + (127.5 * ny) / l;
      px[k * 4 + 2] = blue[k] * 255;
      px[k * 4 + 3] = alpha[k] * 255;
    }
  // (raw bytes rather than a canvas: a canvas would multiply the colours by alpha)
  const t = BABYLON.RawTexture.CreateRGBATexture(px, S, S, scene, true, false, BABYLON.Texture.TRILINEAR_SAMPLINGMODE);
  t.wrapU = t.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 4;
  return t;
}
function rockTexture() {
  const S = 512,
    h = new Float32Array(S * S),
    crack = new Float32Array(S * S);
  const big = facets(5, 7), // (wider than tall: the rock lies in beds)
    small = facets(13, 19);
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const s = i / S,
        t = j / S,
        k = j * S + i;
      // bend the straight edges a little
      const ws = s + 0.03 * tileNoise(s * 6, t * 6, 6, 6, 3),
        wt = t + 0.03 * tileNoise(s * 6, t * 6, 6, 6, 71);
      const a = big(ws, wt),
        ah = a[0],
        ac = a[1];
      const b = small(ws, wt);
      const rib = 1 - Math.abs(tileFbm(ws, wt, 4, 6, 4, 23));
      const c = Math.min(ac, 0.45 + 0.55 * b[1]);
      h[k] = ah * 0.5 + b[0] * 0.2 + rib * 0.75 + tileFbm(s, t, 32, 32, 3, 140) * 0.16 - (1 - c) * 0.22;
      crack[k] = c;
    }
  level(h, 0.2);
  return packTexture(S, h, 0.6, h, crack);
}
function groundTexture() {
  const S = 256,
    h = new Float32Array(S * S),
    grit = new Float32Array(S * S),
    soft = new Float32Array(S * S);
  for (let j = 0; j < S; j++)
    for (let i = 0; i < S; i++) {
      const s = i / S,
        t = j / S,
        k = j * S + i;
      // wind-packed ripples, plus a little grain
      const ripple = 1 - Math.abs(tileNoise(s * 5 + tileNoise(s * 3, t * 3, 3, 3, 9) * 0.6, t * 11, 5, 11, 41));
      const grain = tileFbm(s, t, 32, 32, 2, 88);
      h[k] = ripple * 0.5 + tileFbm(s, t, 4, 4, 4, 5) * 0.5 + grain * 0.18;
      grit[k] = tileFbm(s, t, 24, 24, 3, 160) + 0.5 * grain;
      soft[k] = tileFbm(s, t, 3, 3, 6, 201);
    }
  return packTexture(S, level(h, 0.2), 0.4, level(grit, 0.2), level(soft, 0.2));
}

// ---------------------------------------------------------------- shader
BABYLON.Effect.ShadersStore.mountainVertexShader = `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec4 aGround;
attribute vec2 aCover;
attribute vec4 aSky;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vPos;
varying vec3 vNor;
varying vec4 vGround;
varying vec2 vCover;
varying vec4 vSky;
void main() {
  vec4 wp = world * vec4(position, 1.0);
  vPos = wp.xyz;
  vNor = normal;
  vGround = aGround;
  vCover = aCover;
  vSky = aSky;
  gl_Position = viewProjection * wp;
}`;

BABYLON.Effect.ShadersStore.mountainFragmentShader = `
precision highp float;
varying vec3 vPos;
varying vec3 vNor;
varying vec4 vGround;
varying vec2 vCover;
varying vec4 vSky;
uniform sampler2D rockT;
uniform sampler2D groundT;
uniform vec3 camPos;
uniform vec3 toSun;
uniform vec3 sunCol;
uniform vec3 skyAmb;
uniform vec3 groundAmb;
uniform vec3 skylineW;
uniform vec3 fogColor;
uniform vec3 airColor;
uniform vec2 fogRange;
uniform vec2 origin;
uniform vec2 trail[5];
uniform float coolShade;
uniform float openSky;    // 1 in the city on MEDIUM and HIGH: seen from afar through the haze

float segDist(vec2 p, vec2 a, vec2 b) {
  vec2 ab = b - a;
  float t = clamp(dot(p - a, ab) / max(dot(ab, ab), 0.001), 0.0, 1.0);
  return length(p - a - ab * t);
}
void main() {
  vec3 N0 = normalize(vNor);
  vec3 toCam = camPos - vPos;
  float dist = length(toCam);
  vec3 V = toCam / max(dist, 0.001);
  vec2 q = vPos.xz - origin;
  float closeK = 1.0 - smoothstep(120.0, 700.0, dist);        // fine detail only where it can be seen
  float steep = 1.0 - smoothstep(0.62, 0.9, N0.y);

  // the rock, seen from the east / west (A) and the north / south (B)
  vec2 sw = N0.xz * N0.xz;
  sw = sw * sw + 0.0001;
  sw /= sw.x + sw.y;
  vec2 pa = vec2(q.y, vPos.y);
  vec2 pb = vec2(q.x, vPos.y);
  vec4 nA = texture2D(rockT, pa * vec2(0.085, 0.11));
  vec4 nB = texture2D(rockT, pb * vec2(0.085, 0.11));
  vec4 fA = texture2D(rockT, pa * 0.0125 + 0.37);
  vec4 fB = texture2D(rockT, pb * 0.0125 + 0.37);
  vec2 rockN = nA.ba * sw.x + nB.ba * sw.y;                    // height, cracks: close up
  vec2 rockF = fA.ba * sw.x + fB.ba * sw.y;                    // ... and the big shapes
  vec4 sA = vec4(nA.rg, fA.rg) * 2.0 - 1.0;
  vec4 sB = vec4(nB.rg, fB.rg) * 2.0 - 1.0;
  vec3 bumpN = vec3(sB.x * sw.y, sA.y * sw.x + sB.y * sw.y, sA.x * sw.x);
  vec3 bumpF = vec3(sB.z * sw.y, sA.w * sw.x + sB.w * sw.y, sA.z * sw.x);
  float rockH = 0.5 * rockF.x + 0.5 * mix(0.5, rockN.x, closeK);

  // snow / gravel from above: 6 m across, and 140 m for drifts and variety
  vec4 g = texture2D(groundT, q * 0.17);
  vec4 big = texture2D(groundT, q * 0.0071 + 0.5);
  vec2 gs = (g.rg * 2.0 - 1.0) * closeK;
  vec2 bs = big.rg * 2.0 - 1.0;
  float blotch = big.a - 0.5;
  float fine = (g.a - 0.5) * closeK;

  // bare ground: gravel where it's gentle, banded rock where it's steep
  float y = vPos.y + blotch * 70.0 + rockF.x * 10.0;
  float band = smoothstep(0.45, 0.95, 0.5 + 0.5 * sin(y * 0.105 + 2.0 * sin(y * 0.031)));
  vec3 rock = vGround.rgb * mix(vec3(0.88, 0.92, 1.0), vec3(1.32, 1.12, 0.88), band);
  rock *= 0.42 + 1.16 * rockH;
  rock *= mix(1.0, 0.45 + 0.55 * rockN.y, closeK) * (0.6 + 0.4 * rockF.y);
  vec3 gravel = vGround.rgb * (0.72 + 0.5 * mix(0.5, g.b, closeK));
  vec3 col = mix(gravel, rock, steep);

  // snow
  float ny = N0.y + (bumpF.y * 0.16 + bumpN.y * 0.1 * closeK) * steep;
  float hold = mix(0.6, 0.44, vCover.x) - ${MORE_SNOW.toFixed(3)};
  float snow = smoothstep(hold - 0.07, hold + 0.07, ny + blotch * 0.2 + fine * 0.08 - (rockH - 0.5) * 0.24 * steep);
  snow *= smoothstep(0.28, 0.6, vGround.a + blotch * 0.28 + fine * 0.25);
  col = mix(col, vec3(0.9, 0.93, 0.97) * (0.96 + 0.08 * big.a), snow);

  // the glacier, with its crevasses
  float ice = clamp(vCover.y, 0.0, 1.0);
  float wide = smoothstep(0.91, 0.97, sin(q.y * 0.085 + q.x * 0.03 + blotch * 8.0));
  float thin = smoothstep(0.95, 0.99, sin(q.y * 0.37 + q.x * 0.11 + blotch * 14.0 + fine)) * 0.45 * closeK;
  vec3 iceCol = mix(vec3(0.6, 0.78, 0.92), vec3(0.84, 0.92, 0.98), smoothstep(0.3, 0.65, 0.5 + fine * 0.4 + blotch * 0.6));
  iceCol = mix(iceCol, vec3(0.13, 0.34, 0.52), 0.85 * min(wide + thin, 1.0));
  col = mix(col, iceCol, ice);

  // the trodden trail
  float td = 1000.0;
  for (int i = 0; i < 4; i++) td = min(td, segDist(q, trail[i], trail[i + 1]));
  float path = 1.0 - smoothstep(1.1, 2.4, td + fine * 1.6);
  col = mix(col, vec3(0.64, 0.6, 0.56) * (0.8 + 0.4 * g.b), path);

  // surface direction
  vec3 nRock = N0 + (bumpN * 0.75 * closeK + bumpF * 0.9) * steep + vec3(gs.x, 0.0, gs.y) * 0.5 * (1.0 - steep);
  vec3 nSnow = N0 + vec3(gs.x, 0.0, gs.y) * 0.5 + vec3(bs.x, 0.0, bs.y) * 0.5 + bumpF * 0.22 * steep;
  vec3 N = normalize(mix(nRock, nSnow, max(snow, ice)));

  // sunlight, cut off by the skyline (it spreads a little through snow)
  float skyline = dot(vSky.xyz, skylineW);
  float lit = smoothstep(-0.035, 0.035, toSun.y - skyline);
  lit *= smoothstep(-0.1, 0.12, dot(N0, toSun));
  float soft = 0.14 * max(snow, ice);
  float ndl = max((dot(N, toSun) + soft) / (1.0 + soft), 0.0);
  vec3 sunLight = sunCol * lit;

  // skylight: less in the hollows, blue in the shade
  float open = vSky.w * mix(1.0, 0.8 + 0.2 * rockN.y, closeK * steep * (1.0 - snow));
  vec3 amb = mix(groundAmb, skyAmb, 0.5 + 0.5 * N.y) * open;
  amb *= mix(vec3(1.0), vec3(0.82, 0.93, 1.13), coolShade);
  vec3 outCol = col * (amb + sunLight * ndl);

  // a sheen on snow, a glint on ice
  float nh = max(dot(N, normalize(V + toSun)), 0.0);
  outCol += sunLight * (pow(nh, 28.0) * 0.1 * snow * (1.0 - ice) + pow(nh, 80.0) * 0.45 * ice) * (1.0 - path);

  // ease bright snow off toward white, so it keeps its shape
  outCol = min(outCol, vec3(0.6)) + 0.4 * (1.0 - exp(-max(outCol - 0.6, vec3(0.0)) / 0.4));

  // the air in between, then the scene's fog
  outCol = mix(outCol, airColor, 0.35 * (1.0 - exp(-dist / 5200.0)));
  float f = clamp((fogRange.y - dist) / max(fogRange.y - fogRange.x, 1.0), 0.0, 1.0);
  if (openSky > 0.5) {
    // the haze is the sky's own colour there (as gfx.js), and never quite hides them
    vec3 air = fogColor * mix(vec3(1.0), vec3(0.27, 0.50, 0.75), smoothstep(0.15, 0.7, dot(fogColor, vec3(0.333))) * (1.0 - exp(-3.4 * max((vPos.y - camPos.y) / dist, 0.0))));
    gl_FragColor = vec4(mix(air, outCol, max(f, 0.34 * smoothstep(60.0, 330.0, vPos.y))), 1.0);
    return;
  }
  gl_FragColor = vec4(mix(fogColor, outCol, f), 1.0);
}`;

// ---------------------------------------------------------------- materials
const mats = []; // { m, fallback, high }
let rockT = null,
  groundT = null,
  failed = false;
function giveUp(errors) {
  if (failed) return;
  failed = true;
  console.warn("Mountain shader didn't compile, using the plain material:", errors);
  for (const mesh of scene.meshes) {
    const e = mats.find((x) => x.m === mesh.material);
    if (e) mesh.material = e.fallback;
  }
}
// high: the range itself (strong mountain light). Without it the light matches
// the city's, so the foot of the pass joins the land round it without a seam.
// origin: world x, z that the patterns (and the trail, 5 points) start from.
// fallback: the plain material to use if the shader won't compile.
export function makeMountainMat(name, { high, origin, trail, fallback }) {
  if (failed) return fallback;
  if (!rockT) {
    rockT = rockTexture();
    groundT = groundTexture();
  }
  const m = new BABYLON.ShaderMaterial(name, scene, { vertex: "mountain", fragment: "mountain" }, {
    attributes: ["position", "normal", "aGround", "aCover", "aSky"],
    uniforms: [
      "world", "viewProjection", "camPos", "toSun", "sunCol", "skyAmb", "groundAmb", "skylineW",
      "fogColor", "airColor", "fogRange", "origin", "trail", "coolShade", "openSky",
    ],
    samplers: ["rockT", "groundT"],
  });
  m.onError = (_effect, errors) => giveUp(errors);
  m.zOffset = fallback.zOffset;
  m.setTexture("rockT", rockT);
  m.setTexture("groundT", groundT);
  m.setVector2("origin", new BABYLON.Vector2(origin[0], origin[1]));
  // (no trail: somewhere far away)
  m.setArray2("trail", (trail || Array(5).fill([90000, 90000])).flat());
  mats.push({ m, fallback, high });
  updateMountains(null);
  return m;
}
// The mountain data, on a mesh: its own vertex buffers next to the usual ones.
export function setMountainData(mesh, ground, cover, sky) {
  mesh.setVerticesData("aGround", ground, false, 4);
  mesh.setVerticesData("aCover", cover, false, 2);
  mesh.setVerticesData("aSky", sky, false, 4);
}
// Compile it behind the loading screen (a few seconds at most).
export function warmMountainMat(mat, mesh) {
  return Promise.race([
    mat.forceCompilationAsync(mesh).catch(() => {}),
    new Promise((r) => setTimeout(r, 4000)),
  ]);
}

// Time of day (f: 0 night … 1 day, warmth: golden hour), from tintBackdrop.
let day = 1,
  golden = 0;
export function mountainTimeOfDay(f, warmth) {
  day = f;
  golden = warmth * f;
}
const V = () => new BABYLON.Vector3();
const u = {
  cam: V(),
  toSun: V(),
  sun: V(),
  sky: V(),
  ground: V(),
  skyline: V(),
  fog: V(),
  air: V(),
  range: new BABYLON.Vector2(),
};
// Every frame, after the camera has moved (cam: its position).
export function updateMountains(cam) {
  if (failed || !mats.length) return;
  if (cam) u.cam.copyFrom(cam);
  u.toSun.copyFrom(sun.direction).scaleInPlace(-1).normalize();
  // which of the measured skylines the sun is between
  const az = Math.atan2(u.toSun.z, u.toSun.x),
    [a0, a1, a2] = SUN_AZ;
  const t = az < a1 ? clamp((az - a0) / (a1 - a0), 0, 1) : clamp((az - a1) / (a2 - a1), 0, 1);
  if (az < a1) u.skyline.set(1 - t, t, 0);
  else u.skyline.set(0, 1 - t, t);
  const fog = scene.fogColor,
    sky = scene.clearColor;
  u.fog.set(fog.r, fog.g, fog.b);
  u.air.set(fog.r * 0.55 + sky.r * 0.45, fog.g * 0.55 + sky.g * 0.45, fog.b * 0.55 + sky.b * 0.45);
  u.range.set(scene.fogStart, scene.fogEnd);
  for (const { m, high } of mats) {
    // Up high the sun is stronger and the sky darker. At dawn and dusk the peaks
    // still in the sun glow while the valleys are in shade.
    const s = high ? sun.intensity * (1 + 0.5 * day) + 0.45 * golden : sun.intensity,
      a = hemi.intensity * (high ? 1 - 0.34 * day : 1);
    // (each material needs its own copy: it keeps what it's given)
    m.setVector3("camPos", u.cam);
    m.setVector3("toSun", u.toSun);
    m.setVector3("skylineW", u.skyline);
    m.setVector3("fogColor", u.fog);
    m.setVector3("airColor", u.air);
    m.setVector2("fogRange", u.range);
    m.setVector3("sunCol", new BABYLON.Vector3(sun.diffuse.r * s, sun.diffuse.g * s, sun.diffuse.b * s));
    m.setVector3("skyAmb", new BABYLON.Vector3(hemi.diffuse.r * a, hemi.diffuse.g * a, hemi.diffuse.b * a));
    m.setVector3("groundAmb", new BABYLON.Vector3(hemi.groundColor.r * a, hemi.groundColor.g * a, hemi.groundColor.b * a));
    m.setFloat("coolShade", high ? day : 0);
    m.setFloat("openSky", RICH && !high && scene.fogDensity > 0.5 && scene.fogEnd > 500 ? 1 : 0);
  }
}
