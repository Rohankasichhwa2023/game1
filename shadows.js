// shadows.js — soft sun shadows (PCSS: percentage-closer soft shadows). A
// shadow is sharp where it touches what casts it and blurs with distance, as
// the sun's disc makes it: crisp at your feet, metres wide from a rooftop.
//
//   installShadows({...})   engine.js, before any material is made
//   shadowCaster(m)         engine.js, each moving mesh near enough to be drawn
//   setShadowStatics(list)  engine.js, the meshes that never move
//   cycleShadows()          F2: high / low / off (remembered)
//   shadowGLSL, bindShadows for ShaderMaterials that want them (isles.js)
//
// The map is a square of ground round the camera, seen from the sun. Drawing
// the city into it every frame would double its draw calls, which is what
// limits this game, so there are two:
//   still   buildings, trees, ground: drawn again only once the sun or the
//           camera has moved enough to notice;
//   live    each frame, a copy of `still` with what moves drawn over it.
// Only `live` is read. Both are Babylon ShadowGenerators (they know about
// instances, thin instances and skeletons) on a light of their own that's
// switched off: the game's sun is untouched, and no material sees a "shadow
// light".
//
// Reading it is a plugin on every StandardMaterial. Lit ones lose the sun's
// share of their light. The roads, pavements and lawns are unlit (flatMat,
// flatTexMat), where Babylon's own shadows would never show: they're darkened
// by the share the sun has of a lit surface's light.
//
// Phones (lite) don't have any of it, unless asked with ?shadows. ?noshadows
// leaves it out altogether, for comparing.
import { GFX, keep } from "./gfx.js";
const HALF = GFX.shadow.half;                      // the map reaches this far from its middle (m)
const TOWARD = 900, SPAN = 1300;       // it starts this far toward the sun, and is this deep (m)
const SIZE = GFX.shadow.size;
const SUN_TAN = 0.03;                  // a shadow's edge is this wide per metre of gap (~3x the real sun: it reads better)
const PEN_MAX = 3.5;                   // ... up to this (radius, m)
const RECENTRE = 14;                   // the still map follows the camera in steps of this (m)
const SUN_STEP = 0.0044;               // ... and the sun in steps of this (radians, 1/4 degree: twice a second)
const MIN_SIZE = GFX.shadow.min;                  // still things whose biggest piece is smaller cast nothing (m)
const STORE = keep("shadowQuality");
const QUALITY = [
  { name: "OFF", find: 0, taps: 0 },
  { name: "LOW", find: 8, taps: 10 },
  { name: "HIGH", find: GFX.taps ? GFX.taps[0] : 14, taps: GFX.taps ? GFX.taps[1] : 24 },
];

let S = null;                          // what engine.js handed over
let on = false;                        // (installed at all?)
let quality = 2;                       // (which of QUALITY: the player's choice)
let still = null, live = null, light = null, lodCam = null, ubo = null;
let statics = [], casters = [], stillList = [], liveList = [];
let strength = 0, stale = true, drawnStill = 0, picked = false;
const axes = { r: [1, 0, 0], u: [0, 1, 0], d: [0, 0, 1] }, mid = [0, 0, 0], drawnSun = [0, 0, 0], drawnMid = [1e9, 0, 0];
const M = new Float32Array(16);

// (its comments are taken out: Babylon breaks shader code into lines at every
// semicolon, even one in a comment)
export const shadowBlock = `
layout(std140) uniform PcssU {
  mat4 pcM;     // world -> map u, v, depth
  vec4 pcSun;   // toward the sun; how strong shadows are
  vec4 pcCol;   // the sun's light; the sun's share of the light on flat ground
  vec4 pcA;     // edge width per unit depth, widest edge, texel (all in map widths); map width / depth
  vec4 pcB;     // taps to find what's in the way, taps to soften, bias, map width (m)
};
`.replace(/\/\/.*$/gm, "");
export const shadowGLSL = shadowBlock + `
uniform highp sampler2D pcDepth;
uniform highp sampler2DShadow pcMap;
// how much of the sun is hidden from P on a surface facing N: 0 none, 1 all
// (slack: how many biases to stand clear by. 1 for ground, so shadows start at
// the feet; more for things, whose small round parts would shade themselves)
float pcOcclusion(vec3 P, vec3 N, float slack) {
  if (pcSun.w < 0.004) return 0.0;
  float nl = dot(N, pcSun.xyz);
  if (nl <= 0.0) return 0.0;                      // (faces away: it has no sun to lose)
  vec3 q = (pcM * vec4(P + N * 0.04 * slack, 1.0)).xyz;
  vec2 e = abs(q.xy - 0.5) * 2.0;
  float edge = 1.0 - smoothstep(0.78, 0.98, max(e.x, e.y));
  if (edge <= 0.0 || q.z >= 1.0) return 0.0;
  // the surface's own slope across the map, so a wide filter on a slope or a
  // wall compares each tap with the surface there, not with this one point
  vec2 g = vec2(dot(N, vec3(pcM[0].x, pcM[1].x, pcM[2].x)), dot(N, vec3(pcM[0].y, pcM[1].y, pcM[2].y))) * pcB.w / max(nl, 0.12) * pcA.w;
  float z = q.z - pcB.z * slack * (1.0 + 2.0 * (1.0 - nl));
  float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  // 1. what's in the way, and how far off (more taps toward the middle, so
  // that a person's narrow shadow isn't missed looking for a tower's)
  int n = int(pcB.x);
  float sum = 0.0, hits = 0.0;
  for (int i = 0; i < n; i++) {
    float r = float(i) / float(n), a = float(i) * 2.3999632 + turn;
    vec2 o = vec2(cos(a), sin(a)) * r * r * pcA.y;
    float d = textureLod(pcDepth, q.xy + o, 0.0).r;
    if (d < z + dot(g, o)) { sum += d; hits += 1.0; }
  }
  if (hits < 0.5) return 0.0;
  // 2. how wide that makes the edge
  float w = clamp((q.z - sum / hits) * pcA.x, pcA.z * 1.3, pcA.y);
  // 3. the share of the sun that gets past, over that width
  n = int(pcB.y);
  float seen = 0.0;
  for (int i = 0; i < n; i++) {
    float r = sqrt((float(i) + 0.5) / float(n)), a = float(i) * 2.3999632 + turn;
    vec2 o = vec2(cos(a), sin(a)) * r * w;
    seen += textureLod(pcMap, vec3(q.xy + o, z + dot(g, o)), 0.0);
  }
  return (1.0 - seen / float(n)) * edge * pcSun.w;
}
#ifdef LEAF
// the same for leaves, whose own pattern hides how soft an edge is: four looks
float pcQuick(vec3 P, vec3 N) {
  if (pcSun.w < 0.004 || dot(N, pcSun.xyz) <= 0.0) return 0.0;
  vec3 q = (pcM * vec4(P + N * 0.15, 1.0)).xyz;
  vec2 e = abs(q.xy - 0.5) * 2.0;
  float edge = 1.0 - smoothstep(0.78, 0.98, max(e.x, e.y));
  if (edge <= 0.0 || q.z >= 1.0) return 0.0;
  float turn = 6.2831853 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))), z = q.z - pcB.z * 3.0;
  vec2 o = vec2(cos(turn), sin(turn)) * 0.3 / pcB.w;
  float seen = textureLod(pcMap, vec3(q.xy + o, z), 0.0) + textureLod(pcMap, vec3(q.xy - o, z), 0.0)
    + textureLod(pcMap, vec3(q.xy + vec2(-o.y, o.x) * 0.5, z), 0.0) + textureLod(pcMap, vec3(q.xy + vec2(o.y, -o.x) * 0.5, z), 0.0);
  return (1.0 - seen * 0.25) * edge * pcSun.w;
}
#endif
`.replace(/\/\/.*$/gm, "");

function makePlugin() {
  return class Pcss extends BABYLON.MaterialPluginBase {
    constructor(material) {
      super(material, "Pcss", 300, { PCSS_LIT: false, PCSS_FLAT: false });
      this._enable(true);
    }
    getClassName() { return "Pcss"; }
    prepareDefines(defines) {
      const m = this._material;
      defines.PCSS_LIT = !m.disableLighting;
      defines.PCSS_FLAT = m.disableLighting && !!m.__shaded;
    }
    getSamplers(s) { s.push("pcDepth", "pcMap"); }
    getUniformBuffersNames(u) { u.push("PcssU"); }
    bindForSubMesh(_ubo, _scene, _engine, subMesh) {
      const m = this._material;
      if (!m.disableLighting || m.__shaded) bindShadows(subMesh.effect);
    }
    getCustomCode(type) {
      if (type !== "fragment") return null;
      return {
        CUSTOM_FRAGMENT_DEFINITIONS: `#if defined(PCSS_LIT) || defined(PCSS_FLAT)\n${shadowGLSL}\n#endif`,
        // (straight after the lights are added up: take the sun's back out.
        // pcShade is read by surface.js too, whose sfN0 is the normal without its bumps)
        "!vec4 refractionColor=vec4\\(0\\.,0\\.,0\\.,1\\.\\);": `$0
#ifdef PCSS_LIT
#if defined(LEAF)
float pcShade = lfLeaf > 0.5 ? pcQuick(vPositionW, sfN0) : pcOcclusion(vPositionW, sfN0, 3.0);
#elif defined(SURF)
float pcShade = pcOcclusion(vPositionW, sfN0, 3.0);
#else
float pcShade = pcOcclusion(vPositionW, normalW, 3.0);
#endif
diffuseBase = max(diffuseBase - pcCol.rgb * max(dot(normalW, pcSun.xyz), 0.0) * pcShade, vec3(0.0));
#ifdef SPECULARTERM
specularBase *= 1.0 - pcShade;
#endif
#endif`,
        CUSTOM_FRAGMENT_BEFORE_FOG: `#ifdef PCSS_FLAT
float pcShade = pcOcclusion(vPositionW, vec3(0.0, 1.0, 0.0), 1.0);
color.rgb *= 1.0 - pcCol.w * pcShade;
#endif`,
      };
    }
  };
}
export const isShadowPlugin = (p) => p.name === "Pcss";

export function bindShadows(effect) {
  if (!on || !effect) return;
  // (not ubo.bindToEffect: that does nothing if this shader was the last to have
  // it, though others may have put their own buffers in its slot since)
  effect.bindUniformBuffer(ubo.getBuffer(), "PcssU");
  const map = live.getShadowMap();
  effect.setTexture("pcDepth", map);
  effect.setDepthStencilTexture("pcMap", map);
}

export function installShadows(o) {
  S = o;
  const has = (k) => new RegExp("[?&]" + k + "\\b").test(location.search);
  const eng = o.engine;
  if (has("noshadows") || (o.LITE && !has("shadows")) || !eng.supportsUniformBuffers || eng.webGLVersion < 2 || !eng.getCaps().textureFloatRender) return;
  try {
    const q = localStorage.getItem(STORE);
    if (q !== null && QUALITY[+q]) quality = +q;
  } catch { /* ignore */ }
  const scene = o.scene;
  light = new BABYLON.DirectionalLight("shadowEye", new BABYLON.Vector3(0, -1, 0.01), scene);
  light.setEnabled(false);
  light.customProjectionMatrixBuilder = (_v, _l, out) => BABYLON.Matrix.OrthoLHToRef(HALF * 2, HALF * 2, 0, SPAN, out, eng.isNDCHalfZRange);
  // A model's detail in the map is picked as if from out here, where vehicles
  // are one plain mesh each: the shadow's the same, for a tenth of the draws.
  lodCam = new BABYLON.FreeCamera("shadowLod", BABYLON.Vector3.Zero(), scene);
  const maker = (name, list) => {
    const g = new BABYLON.ShadowGenerator(SIZE, light, true);
    g.usePercentageCloserSoftShadows = true;     // (for its kind of map: plain depth, twice over)
    g.bias = 0;
    g.normalBias = 0;
    g.customAllowRendering = (sm) => castable(sm.getMaterial()) && (!sm.__box || inReach(sm.getBoundingInfo().boundingSphere));
    const t = g.getShadowMap();
    t.name = name;
    t.getCustomRenderList = () => list();
    t.cameraForLOD = lodCam;
    return g;
  };
  still = maker("shadowStill", () => stillList);
  live = maker("shadowLive", () => liveList);
  still.getShadowMap().refreshRate = 0;          // (only when asked: resetRefreshCounter)
  // the live map starts as a copy of the still one, instead of blank
  const lm = live.getShadowMap(), sm = still.getShadowMap();
  lm.onClearObservable.clear();
  lm.onClearObservable.add(() => {
    const gl = eng._gl, from = sm.renderTarget && sm.renderTarget._framebuffer, to = lm.renderTarget && lm.renderTarget._framebuffer;
    if (!from || !to) return;
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, from);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, to);
    gl.blitFramebuffer(0, 0, SIZE, SIZE, 0, 0, SIZE, SIZE, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
    gl.bindFramebuffer(gl.FRAMEBUFFER, to);
  });
  o.camera.customRenderTargets.push(sm, lm);
  ubo = new BABYLON.UniformBuffer(eng, undefined, true, "PcssU");
  ubo.addUniform("pcM", 16);
  for (const k of ["pcSun", "pcCol", "pcA", "pcB"]) ubo.addUniform(k, 4);
  ubo.create();
  const Pcss = makePlugin();
  BABYLON.RegisterMaterialPlugin("Pcss", (m) => {
    if (m.getClassName() !== "StandardMaterial") return null;
    return new Pcss(m);
  });
  on = true;
  scene.onBeforeRenderObservable.add(aim);
  // (after the frame's meshes are picked, before the maps are drawn)
  scene.onBeforeRenderTargetsRenderObservable.add(gather);
}

// ---------------------------------------------------------------- each frame
const dot = (a, x, y, z) => a[0] * x + a[1] * y + a[2] * z;
const lerp01 = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function aim() {
  const { sun, hemi, camera, scene } = S, d = sun.direction, len = Math.hypot(d.x, d.y, d.z) || 1;
  const dx = d.x / len, dy = d.y / len, dz = d.z / len;
  const Q = QUALITY[quality];
  // none by moonlight, with the sun on the horizon, or indoors (rooms and the
  // sewers are on layers of their own)
  const out = scene.activeCamera && (scene.activeCamera.layerMask & 0x1);
  strength = Q.taps && out ? lerp01(0.08, 0.2, -dy) * lerp01(0.1, 0.25, sun.intensity) : 0;
  const showing = strength > 0.004;
  // (not every frame when there are none; setting it, even to the same, asks for a redraw)
  const lm = live.getShadowMap(), rate = showing ? 1 : 0;
  if (lm.refreshRate !== rate) lm.refreshRate = rate;
  if (showing) {
    const f = camera.getDirection(BABYLON.Axis.Z), h = Math.hypot(f.x, f.z) || 1, p = camera.globalPosition;
    const cx = p.x + (f.x / h) * HALF * 0.4, cz = p.z + (f.z / h) * HALF * 0.4;
    const turned = Math.acos(Math.min(1, dot(drawnSun, dx, dy, dz)));
    if (stale || turned > SUN_STEP || Math.hypot(cx - drawnMid[0], p.y - drawnMid[1], cz - drawnMid[2]) > RECENTRE) {
      stale = false;
      drawnSun[0] = dx; drawnSun[1] = dy; drawnSun[2] = dz;
      drawnMid[0] = cx; drawnMid[1] = p.y; drawnMid[2] = cz;
      place(dx, dy, dz, cx, p.y, cz);
    }
  }
  const I = sun.intensity, c = sun.diffuse, sunUp = I * Math.max(0, drawnSun[1] * -1);
  ubo.updateMatrix("pcM", BABYLON.Matrix.FromArray(M));
  ubo.updateFloat4("pcSun", -drawnSun[0], -drawnSun[1], -drawnSun[2], strength);
  ubo.updateFloat4("pcCol", c.r * I, c.g * I, c.b * I, sunUp / (sunUp + hemi.intensity + 0.001));
  ubo.updateFloat4("pcA", (SUN_TAN * SPAN) / (HALF * 2), PEN_MAX / (HALF * 2), 1 / SIZE, (HALF * 2) / SPAN);
  ubo.updateFloat4("pcB", Q.find, Q.taps, 0.06 / SPAN, HALF * 2);
  ubo.update();
}
// Point the maps: along the sun, middle at (x, y, z), moved to whole texels
// (else every edge would crawl as you walk).
function place(dx, dy, dz, x, y, z) {
  // (the same frame Babylon's LookAtLH makes, with the world's up)
  const h = Math.hypot(dx, dz) || 1e-6;
  axes.d = [dx, dy, dz];
  axes.r = [dz / h, 0, -dx / h];
  axes.u = [dy * axes.r[2] - dz * axes.r[1], dz * axes.r[0] - dx * axes.r[2], dx * axes.r[1] - dy * axes.r[0]];
  const T = (HALF * 2) / SIZE, { r, u } = axes;
  const a = dot(r, x, y, z), b = dot(u, x, y, z), sa = Math.round(a / T) * T - a, sb = Math.round(b / T) * T - b;
  for (let i = 0; i < 3; i++) mid[i] = [x, y, z][i] + r[i] * sa + u[i] * sb;
  light.direction = new BABYLON.Vector3(dx, dy, dz);
  light.position = new BABYLON.Vector3(mid[0] - dx * TOWARD, mid[1] - dy * TOWARD, mid[2] - dz * TOWARD);
  light.computeWorldMatrix(true);
  const W = HALF * 2, m0 = dot(r, ...mid), m1 = dot(u, ...mid), m2 = dot(axes.d, ...mid) - TOWARD;
  for (let i = 0; i < 3; i++) {
    M[i * 4] = r[i] / W;
    M[i * 4 + 1] = u[i] / W;
    M[i * 4 + 2] = axes.d[i] / SPAN;
    M[i * 4 + 3] = 0;
  }
  M[12] = 0.5 - m0 / W; M[13] = 0.5 - m1 / W; M[14] = -m2 / SPAN; M[15] = 1;
  lodCam.position.set(mid[0], mid[1] + Math.max(150, GFX.vehMid * 1.5), mid[2]);
  lodCam.computeWorldMatrix(true);
  stillList = null; // (picked in gather, once this frame's meshes are known)
}
// could its shadow fall in the map? (its bounding sphere against the map's box)
function inReach(b) {
  const c = b.centerWorld, r = b.radiusWorld, x = c.x - mid[0], y = c.y - mid[1], z = c.z - mid[2];
  if (Math.abs(dot(axes.r, x, y, z)) > HALF + r || Math.abs(dot(axes.u, x, y, z)) > HALF + r) return false;
  const k = dot(axes.d, x, y, z);
  return k > -TOWARD - r && k < SPAN - TOWARD + r;
}
// (light doesn't come from, or get stopped by, unlit things — signs, sky, the
// painted ground — or glass)
function castable(m) {
  if (!m) return false;
  if (m.subMaterials) return m.subMaterials.some(castable);
  return !m.__noCast && !m.disableLighting && !(m.alpha < 1) && m.getClassName() !== "ShaderMaterial" && !m._opacityTexture;
}
function gather() {
  if (!picked) return; // (Babylon also calls this at the top of the frame, before there's anything to go on)
  picked = false;
  if (strength <= 0.004) { casters.length = liveList.length = 0; return; }
  if (!stillList) {
    stillList = [];
    for (const m of [...statics, ...casters.filter((c) => c.__still)]) {
      // (past the near chunks' own meshes are the far-off copies of them: engine.js, flushStatic)
      if (m.__hrole > 0 || m.isDisposed() || !m.isEnabled() || !(m.layerMask & 0x1) || m.renderingGroupId) continue;
      if (m.__size < MIN_SIZE || !castable(m.material) || !inReach(m.getBoundingInfo().boundingSphere)) continue;
      stillList.push(m);
    }
    drawnStill++;
    still.getShadowMap().resetRefreshCounter();
  }
  liveList.length = 0;
  for (const m of casters) {
    if (!m.isVisible || !(m.layerMask & 0x1) || m.renderingGroupId || !castable(m.material)) continue;
    if (m.__still) continue; // (scenery that isn't frozen, the isles' trees: in the still map)
    if (!m.alwaysSelectAsActiveMesh && !inReach(m.getBoundingInfo().boundingSphere)) continue;
    liveList.push(m);
  }
  casters.length = 0;
}

// ---------------------------------------------------------------- for engine.js, main.js
export function shadowCaster(m) { if (strength > 0.004) casters.push(m); }
export function shadowsPicked() { picked = true; } // (engine.js: this frame's meshes are chosen)
export function setShadowStatics(list) { statics = list; stale = true; }
export function shadowsStale() { stale = true; } // (something that never moves has: fire.js)
export function cycleShadows() {
  if (!on) return "NO SHADOWS HERE<small>Not on this device, or switched off in the address</small>";
  quality = (quality + 2) % 3; // high → low → off
  stale = true;
  try { localStorage.setItem(STORE, quality); } catch { /* ignore */ }
  return `SHADOWS ${QUALITY[quality].name}<small>F2 to change</small>`;
}
export const shadowsOn = () => on;
export const shadowState = () => ({ on, quality, strength, still: stillList ? stillList.length : 0, live: liveList.length, drawnStill });
