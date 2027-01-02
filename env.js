// env.js — light from everywhere round you, not only the sun: on HIGH (gfx.js),
// metal, glass, stone and paint pick up the sky, the buildings and the ground.
//
// What's round you is the game's own sky (skyGlsl.js) over a skyline: how high
// the buildings stand in each direction from where you are, and how far off.
// That's worked out from the city's real buildings ten times a second, into a
// strip of 256 pixels (the ring). So there's no cube map to draw: that would
// mean drawing the city six times more, and draw calls are what limit this game.
//
//   envSeen(r, rough)   (shader) what a surface reflects in direction r: sharp
//                       for 0, blurred into broad light for 1
//   envAB(rough, nv)    how much of it: f0 * x + y (Karis's fit for the GGX lobe)
//   ENV.shine           for every lit material with a shine of its own
//   physical(m, {...})  a material with roughness and metalness, as PBR has it
//                       (the sun's highlight too): the hero, tyres, trim
//
// It's also the sky's share of everybody's light: the colour and strength now
// come from all round (bluer from above, warmer off a sunlit street) instead of
// one even fade from top to bottom. The total stays what it was, so nothing gets
// brighter or darker over all, and nights stay clear.
//
// ?noenv leaves it out, for comparing. Indoors and under water it's off.
import { GFX } from "./gfx.js";
import { SURFU, SKY, skyNoise } from "./skyGlsl.js";

export const ENV = !!GFX.pbr && !/[?&]noenv\b/.test(location.search);
const N = 256, REACH = 170;
const strip = (s) => s.replace(/\/\/.*$/gm, "");

const BLOCK = `
layout(std140) uniform EnvU {
  vec4 enOn;      // how strong: reflections, light from all round
  vec4 enGround;  // the ground, as lit
  vec4 enWall;    // walls in the shade, and how many windows are lit
  vec4 enLit;     // what the sun adds to a wall facing it
  vec4 enHome;    // indoors: the light of the room
  vec4 enSH[9];   // the light from all round less the plain sky light it stands in for
};
uniform highp sampler2D envRing;
`;
const GLSL = `
${SURFU}
${SKY}
${BLOCK}
float enHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 envSeen(vec3 r, float rough) {
  if (enOn.x < 0.01) return enHome.rgb * (0.7 + 0.5 * r.y);
  float l = max(length(r.xz), 0.03), rise = r.y / l, soft = 0.012 + rough * rough * 0.9;
  float way = atan(r.z, r.x) * 0.1591549;
  vec4 h = textureLod(envRing, vec2(way, 0.5), rough * 6.0);
  vec3 sky = rough < 0.35 ? skySeen(r) : skyAir(r);
  float sunny = max(-dot(r.xz / l, sfSun.xz), 0.0) * smoothstep(0.1, 0.75, rise / max(h.r, 0.05));
  vec3 wall = (enWall.rgb + enLit.rgb * sunny) * (0.7 + 0.6 * h.b);
  if (rough < 0.35 && h.g > 0.01) {
    float far = h.g * ${REACH.toFixed(1)};
    vec2 at = vec2(way * 6.2832 * far / 3.0, rise * far / 3.5), f = abs(fract(at) - 0.5);
    float pane = smoothstep(0.38, 0.28, f.x) * smoothstep(0.36, 0.26, f.y) * smoothstep(0.35, 0.1, rough) * smoothstep(2.6, 0.9, rise);
    wall = mix(wall, mix(wall * 0.66, vec3(0.75, 0.58, 0.34), enWall.w * step(0.6, enHash(floor(at)))), pane);
  }
  vec3 c = mix(wall, sky, smoothstep(h.r - soft, h.r + soft, rise));
  return mix(enGround.rgb, c, smoothstep(-0.03 - soft, 0.02 + soft * 0.5, rise));
}
vec2 envAB(float rough, float nv) {
  vec4 r = rough * vec4(-1.0, -0.0275, -0.572, 0.022) + vec4(1.0, 0.0425, 1.04, -0.04);
  float a = min(r.x * r.x, exp2(-9.28 * nv)) * r.x + r.y;
  return vec2(-1.04, 1.04) * a + r.zw;
}
vec3 envRound(vec3 n) {
  return enSH[0].rgb + enSH[1].rgb * n.y + enSH[2].rgb * n.z + enSH[3].rgb * n.x + enSH[4].rgb * (n.x * n.y) + enSH[5].rgb * (n.y * n.z)
    + enSH[6].rgb * (3.0 * n.z * n.z - 1.0) + enSH[7].rgb * (n.x * n.z) + enSH[8].rgb * (n.x * n.x - n.y * n.y);
}
`;
// Everything lit with a shine of its own, but what has its own way of
// reflecting (surface.js, carGloss.js, physical below). The game's materials
// only say how strong their highlight is: the strongest are its metals.
const SHINE = `
#if defined(ENV_LIT) && !defined(CARGLOSS) && !defined(LEAF) && !defined(FOLKFIG) && !defined(PHYS) && !defined(SURF_GLASS)
#ifdef SURF
bool enOwn = sfKind < 0.5;
#else
bool enOwn = true;
#endif
float enS = dot(specularColor, vec3(0.3333));
if (enOwn && enS > 0.1 && enOn.x > 0.01) {
  float enR = mix(0.7, 0.24, smoothstep(0.1, 0.8, enS)), enM = 0.8 * smoothstep(0.42, 0.7, enS);
  vec2 enK = envAB(enR, clamp(dot(normalW, viewDirectionW), 0.0, 1.0));
  vec3 enF = mix(vec3(0.04), min(diffuseColor * baseColor.rgb * 1.3 + 0.05, vec3(1.0)), enM);
  color.rgb = color.rgb * (1.0 - 0.55 * enM) + envSeen(reflect(-viewDirectionW, normalW), enR) * (enF * enK.x + enK.y) * enOn.x;
}
#endif
`;
const PHYS = `
{
  vec2 phK = phU.xy;
#ifdef PHYS_MAP
  phK = texture(phMap, vec2(fract(vMainUV1.x) * phU.w + phU.z, vMainUV1.y)).rg;
#endif
  float phM = phK.x, phR = clamp(phK.y, 0.06, 1.0), phV = clamp(dot(normalW, viewDirectionW), 0.001, 1.0);
  vec3 phF = mix(vec3(0.04), diffuseColor * baseColor.rgb, phM);
  vec2 phE = envAB(phR, phV);
  color.rgb = color.rgb * (1.0 - 0.92 * phM) + envSeen(reflect(-viewDirectionW, normalW), phR) * (phF * phE.x + phE.y);
  // the sun's highlight (GGX)
  float phL = max(dot(normalW, sfSun.xyz), 0.0);
  if (phL > 0.0 && enOn.x > 0.01) {
    vec3 phH = normalize(viewDirectionW + sfSun.xyz);
    float a2 = max(phR * phR * phR * phR, 0.0004), nh = max(dot(normalW, phH), 0.0), d = nh * nh * (a2 - 1.0) + 1.0;
    float vis = 0.5 / max(mix(2.0 * phL * phV, phL + phV, phR * phR), 0.001), hv = 1.0 - max(dot(viewDirectionW, phH), 0.0);
    vec3 f = phF + (1.0 - phF) * hv * hv * hv * hv * hv;
#ifdef PCSS_LIT
    float lit = 1.0 - pcShade;
#else
    float lit = 1.0;
#endif
    color.rgb += sfCol.rgb * min(f * (a2 / (d * d) * vis), vec3(2.0)) * phL * lit;
  }
}
`;

let S = null, ubo = null, ring = null, Phys = null;
function bind(effect) {
  effect.bindUniformBuffer(S.surf().getBuffer(), "SurfU");
  effect.bindUniformBuffer(ubo.getBuffer(), "EnvU"); // (the buffer itself, every time: as shadows.js bindShadows)
  effect.setTexture("envRing", ring);
  effect.setTexture("skyNoise", skyNoise(S.scene));
}

// surf: surface.js's block of light and sky
export function installEnv(o) {
  S = o;
  if (!ENV) return;
  ubo = new BABYLON.UniformBuffer(o.engine, undefined, true, "EnvU");
  for (const k of ["enOn", "enGround", "enWall", "enLit", "enHome"]) ubo.addUniform(k, 4);
  ubo.addUniform("enSH", 4, 9);
  ubo.create();
  ring = new BABYLON.RawTexture(bytes, N, 1, BABYLON.Engine.TEXTUREFORMAT_RGBA, o.scene, true, false, BABYLON.Texture.TRILINEAR_SAMPLINGMODE, BABYLON.Engine.TEXTURETYPE_HALF_FLOAT);
  ring.name = "envRing";
  ring.wrapU = BABYLON.Texture.WRAP_ADDRESSMODE;
  ring.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
  ring.anisotropicFilteringLevel = 1;
  // (before the others, whose shader code calls these)
  class Env extends BABYLON.MaterialPluginBase {
    constructor(m) { super(m, "Env", 90, { ENVSEEN: false, ENV_LIT: false }); this._enable(true); }
    getClassName() { return "Env"; }
    prepareDefines(d) { d.ENVSEEN = true; d.ENV_LIT = !this._material.disableLighting; }
    getSamplers(s) { s.push("envRing", "skyNoise"); }
    getUniformBuffersNames(u) { u.push("EnvU", "SurfU"); }
    bindForSubMesh(_u, _s, _e, subMesh) { if (subMesh.effect) bind(subMesh.effect); }
    getCustomCode(type) {
      if (type !== "fragment") return null;
      return {
        CUSTOM_FRAGMENT_DEFINITIONS: strip(GLSL),
        "!vec4 reflectionColor=vec4\\(0\\.,0\\.,0\\.,1\\.\\);": `$0
#ifdef ENV_LIT
diffuseBase = max(diffuseBase + envRound(normalW) * enOn.y, vec3(0.0));
#endif`,
        CUSTOM_FRAGMENT_BEFORE_FOG: strip(SHINE),
      };
    }
  }
  BABYLON.RegisterMaterialPlugin("Env", (m) => (m.getClassName() === "StandardMaterial" ? new Env(m) : null));
  Phys = class extends BABYLON.MaterialPluginBase {
    constructor(m, how) { super(m, "Phys", 360, { PHYS: false, PHYS_MAP: false }); this.how = how; this._enable(true); }
    getClassName() { return "Phys"; }
    prepareDefinesBeforeAttributes(d) { if (this.how.map) { d._needUVs = true; d.MAINUV1 = true; } }
    prepareDefines(d) { d.PHYS = true; d.PHYS_MAP = !!this.how.map; }
    getSamplers(s) { if (this.how.map) s.push("phMap"); }
    getUniforms() { return { ubo: [{ name: "phU", size: 4, type: "vec4" }], fragment: "uniform vec4 phU;" }; }
    isReadyForSubMesh() { return !this.how.map || this.how.map.isReadyOrNotBlocking(); }
    bindForSubMesh(u, _s, _e, subMesh) {
      u.updateFloat4("phU", this.how.metal || 0, this.how.rough ?? 0.8, this.how.from || 0, this.how.width || 1);
      if (this.how.map && subMesh.effect) subMesh.effect.setTexture("phMap", this.how.map);
    }
    getCustomCode(type) {
      if (type !== "fragment") return null;
      return { CUSTOM_FRAGMENT_DEFINITIONS: "#ifdef PHYS_MAP\nuniform sampler2D phMap;\n#endif", CUSTOM_FRAGMENT_BEFORE_FOG: strip(PHYS) };
    }
  };
}
export const isEnvPlugin = (p) => p.name === "Env";

// Roughness and metalness for a material: numbers, or a picture of both (red:
// metalness, green: roughness) laid as its colour is (from, width: which part of
// the picture is its, across). Nothing below HIGH.
export function physical(m, how) {
  if (!Phys) return m;
  m.specularColor = new BABYLON.Color3(0, 0, 0); // (the highlight here stands in for its own)
  new Phys(m, how);
  return m;
}

// ---------------------------------------------------------------- what's round you
const now = new Float32Array(N * 4), want = new Float32Array(N * 4), bytes = new Uint16Array(N * 4);
const half = (v) => BABYLON.ToHalfFloat(v);
const CELL = 64;
let grid = null, tick = 1, fresh = true, lastPlace = "";
function gridOf(roofs) {
  grid = new Map();
  for (const r of roofs) {
    const x = r.xf;
    if (!x || !(r.top > 0) || r.landing) continue;
    const k = Math.floor(x.cx / CELL) * 4096 + Math.floor(x.cz / CELL);
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(r);
  }
}
// the skyline from (x, y, z): for each direction the highest edge, and how far.
// (The tallest are brought down: right under a tower there'd be no sky at all in
// a car standing out in the street.)
function skyline(x, y, z) {
  want.fill(0);
  const n = Math.ceil(REACH / CELL), gx = Math.floor(x / CELL), gz = Math.floor(z / CELL);
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++)
    for (const r of grid.get((gx + i) * 4096 + gz + j) || []) {
      const f = r.xf, dx = x - f.cx, dz = z - f.cz, d = Math.hypot(dx, dz), up = r.top - y;
      if (up < 1 || d > REACH) continue;
      // (into the building's own frame)
      const c = f.c, s = f.s, px = dx * c - dz * s, pz = dx * s + dz * c;
      if (Math.abs(px) < r.hw && Math.abs(pz) < r.hd) continue;
      const mid = Math.atan2(-dz, -dx), wide = d < Math.hypot(r.hw, r.hd) * 1.05 ? 1.75 : Math.asin(Math.min(1, Math.hypot(r.hw, r.hd) / d));
      const tone = (((f.cx * 12.9898 + f.cz * 78.233) % 1) + 1) % 1;
      for (let b = Math.floor((mid - wide) / 6.28319 * N), e = Math.ceil((mid + wide) / 6.28319 * N); b <= e; b++) {
        const a = (b + 0.5) / N * 6.28319, vx = Math.cos(a), vz = Math.sin(a), rx = vx * c - vz * s, rz = vx * s + vz * c;
        const tx = (Math.sign(-rx) * r.hw - px) / (rx || 1e-9), tz = (Math.sign(-rz) * r.hd - pz) / (rz || 1e-9), t = Math.max(tx, tz);
        if (t <= 0.5 || Math.abs(tx > tz ? pz + rz * t : px + rx * t) > (tx > tz ? r.hd : r.hw) + 0.01) continue;
        const sheer = up / Math.max(t, 6), rise = sheer / (1 + sheer * 0.4), o = (((b % N) + N) % N) * 4;
        if (rise > want[o]) { want[o] = rise; want[o + 1] = t / REACH; want[o + 2] = tone; }
      }
    }
}
// what walls and the ground are made of, place by place
const MADE = {
  city: [[0.46, 0.41, 0.36], [0.17, 0.17, 0.18]], paris: [[0.62, 0.56, 0.46], [0.25, 0.24, 0.22]], london: [[0.48, 0.40, 0.32], [0.18, 0.18, 0.18]],
  kathmandu: [[0.50, 0.33, 0.24], [0.27, 0.22, 0.18]], him: [[0.45, 0.47, 0.5], [0.72, 0.76, 0.82]], isle: [[0.3, 0.32, 0.28], [0.17, 0.2, 0.12]], storm: [[0.24, 0.26, 0.26], [0.13, 0.15, 0.12]],
};
const INSIDE = /^(home|club|ring|cellar|sewer|academy|deep)$/;
const DIRS = [];
for (let i = 0; i < 8; i++) {
  const y = (i + 0.5) / 4 - 1, l = Math.sqrt(1 - y * y);
  for (let k = 0; k < 16; k++) { const a = (k + 0.5) / 16 * 6.28319; DIRS.push([Math.cos(a) * l, y, Math.sin(a) * l, Math.floor((k + 0.5) / 16 * N) * 4, y / l]); }
}
const SIDES = [[0, 1, 0, 0.34], [1, 0, 0, 0.13], [-1, 0, 0, 0.13], [0, 0, 1, 0.13], [0, 0, -1, 0.13], [0, -1, 0, 0.14]];
const basis = (x, y, z) => [1, y, z, x, x * y, y * z, 3 * z * z - 1, x * z, x * x - y * y];
// (how much of each a cosine-wide look keeps, over the whole sphere)
const KEEP = [0.25, 0.5, 0.5, 0.5, 0.9375, 0.9375, 0.078125, 0.9375, 0.234375];
const sh = new Float32Array(36);

// Once a frame (main.js): where you are, and whose look it has (gradePlace)
export function updateEnv(dt, { x, y, z, place, roofs, look }) {
  if (!ubo) return;
  const moved = place !== lastPlace;
  tick += dt;
  if (tick < 0.1 && !moved) return;
  tick = 0;
  const { sun, hemi, scene } = S, out = !INSIDE.test(place), I = sun.intensity, c = sun.diffuse, h = hemi.diffuse, g = hemi.groundColor, H = hemi.intensity;
  if (out) {
    if (!grid) gridOf(roofs);
    if (place === "him" || place === "isle" || place === "storm") {
      // (out there it's hills all round, not houses)
      for (let i = 0; i < N; i++) { want[i * 4] = 0.1 + 0.05 * Math.sin(i * 0.11) + 0.03 * Math.sin(i * 0.27); want[i * 4 + 1] = 0; want[i * 4 + 2] = 0.5; }
    } else skyline(x, y + 1.6, z);
    const k = fresh || moved ? 1 : 0.3;
    for (let i = 0; i < now.length; i++) { now[i] += (want[i] - now[i]) * k; bytes[i] = half(now[i]); }
    ring.update(bytes);
    fresh = false;
  } else fresh = true;
  lastPlace = place;
  const d = sun.direction, dl = Math.hypot(d.x, d.y, d.z) || 1, sx = -d.x / dl, sy = Math.max(0, -d.y / dl), sz = -d.z / dl;
  const [wall, ground] = MADE[place] || MADE.city, hc = [h.r, h.g, h.b], gc = [g.r, g.g, g.b], sc = [c.r * I, c.g * I, c.b * I];
  const W = wall.map((v, i) => v * H * (hc[i] * 1.05 + gc[i] * 0.75)), L = wall.map((v, i) => v * sc[i]), G = ground.map((v, i) => v * (hc[i] * H * 1.3 + sc[i] * sy * 0.6));
  const night = 1 - look.day, sky = scene.clearColor, t = look.top, lo = [sky.r, sky.g, sky.b], hi = t ? [t.r, t.g, t.b] : [sky.r * 0.62, sky.g * 0.72, sky.b * 0.9];
  // the light from all round, as nine numbers to a colour (spherical harmonics)
  sh.fill(0);
  if (out) {
    for (const [vx, vy, vz, o, rise] of DIRS) {
      const b = basis(vx, vy, vz), seen = now[o], up = 1 - Math.exp(-Math.max(vy, 0) * 3.4);
      const at = Math.max(vx * sx + vy * -d.y / dl + vz * sz, 0), lit = Math.max(-(vx * sx + vz * sz), 0) * 0.6, tone = 0.7 + 0.6 * now[o + 2];
      for (let i = 0; i < 3; i++) {
        const v = vy < 0 ? G[i] : rise < seen ? (W[i] + L[i] * lit) * tone : lo[i] + (hi[i] - lo[i]) * up + look.day * sc[i] * (0.1 * at ** 4 + 0.22 * at ** 28);
        for (let k = 0; k < 9; k++) sh[k * 4 + i] += v * b[k] / DIRS.length * KEEP[k] * 4;
      }
    }
    // as much light in all as the plain sky light gave, and a third of its own colour
    const hd = hemi.direction, hl = Math.hypot(hd.x, hd.y, hd.z) || 1, hx = hd.x / hl, hy = hd.y / hl, hz = hd.z / hl, sum = [0, 0, 0], had = [0, 0, 0];
    for (const [a, b, e, w] of SIDES) {
      const q = basis(a, b, e), m = 0.5 + 0.5 * (a * hx + b * hy + e * hz);
      for (let i = 0; i < 3; i++) {
        for (let k = 0; k < 9; k++) sum[i] += w * q[k] * sh[k * 4 + i];
        had[i] += w * H * (gc[i] + (hc[i] - gc[i]) * m);
      }
    }
    const lum = (v) => v[0] * 0.3 + v[1] * 0.59 + v[2] * 0.11, even = lum(had) / Math.max(lum(sum), 1e-4);
    // (which way it comes from matters more than its colour: no blue walls)
    for (let k = 1; k < 9; k++) { const m = lum([sh[k * 4], sh[k * 4 + 1], sh[k * 4 + 2]]); for (let i = 0; i < 3; i++) sh[k * 4 + i] += (m - sh[k * 4 + i]) * 0.65; }
    for (let i = 0; i < 3; i++) {
      const k2 = 0.35 * even + 0.65 * had[i] / Math.max(sum[i], 1e-4);
      for (let k = 0; k < 9; k++) sh[k * 4 + i] *= k2;
      const half2 = H * (hc[i] - gc[i]) * 0.5;
      sh[i] -= H * gc[i] + half2; sh[4 + i] -= half2 * hy; sh[8 + i] -= half2 * hz; sh[12 + i] -= half2 * hx;
    }
  }
  ubo.updateFloat4("enOn", out ? 1 : 0, out ? 0.85 : 0, 0, 0);
  ubo.updateFloat4("enGround", G[0], G[1], G[2], 0);
  ubo.updateFloat4("enWall", W[0], W[1], W[2], night);
  ubo.updateFloat4("enLit", L[0], L[1], L[2], 0);
  ubo.updateFloat4("enHome", H * hc[0] * 0.42, H * hc[1] * 0.42, H * hc[2] * 0.42, 0);
  ubo.updateFloatArray("enSH", sh);
  ubo.update();
}
// (for tests)
export const envState = () => ({ on: !!ubo, ring: now, sh });
