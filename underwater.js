// underwater.js — under the sea round the cities.
//
//   seabedH(x, z)     the sea floor: a bank ~3 m deep right at the water's
//                     edge (so you can dive from the first step in), then it
//                     runs down from every beach (a few
//                     metres deep in the channels between the islands, ~50 m
//                     out in the open sea), sand ripples near the shore,
//                     broad humps and hollows further out
//   updateUnderwater  once a frame: when the camera is under the surface the
//                     world turns into the sea — blue-green murk instead of
//                     sky (fog close in, darker the deeper you go), the sea
//                     floor with sunlight rippling over it, shafts of light
//                     slanting down from the surface, specks drifting in the
//                     water, your bubbles. Above the water none of it is drawn.
//   breathe(x, y, z)  a puff of bubbles from a diver's mouth
//
// The floor is one mesh round the camera (288 m across, 4 m cells), filled in
// again from seabedH whenever you've swum 24 m from its middle: it lines up
// with the same 4 m grid wherever it's centred, so nothing shifts. (Fog ends
// at ~60 m down here, so the edge is never seen.)
import { scene, clamp, radialTex } from "./engine.js";
import { landSdf } from "./water.js";
import { RW, riverDist } from "./london.js";
import { perlin, sstep } from "./isleGen.js";

export const SURF_Y = 0.045; // the sea surface (coast.js SEA_Y)

// ---------------------------------------------------------------- the sea floor
// The gentle shelf, without the bank at the shore: what the sewers' levels
// were planned from (sewers.js), so they stay just where they are.
export function shelfH(x, z, d = landSdf(x, z)) {
  if (d < -3) return -0.8;
  const t = Math.max(0, d);
  let h = -0.7 - 5.5 * sstep(0, 50, t) - 13 * sstep(35, 240, t) - 30 * sstep(200, 620, t);
  h += (0.3 * perlin(x / 8.5, z / 8.5) + 0.9 * perlin(x / 41 + 7.3, z / 41)) * sstep(3, 26, t);
  h += 4.5 * perlin(x / 170 - 3.1, z / 170 + 11.7) * sstep(30, 220, t);
  return Math.min(h, -0.7);
}
// London's river, where it isn't the sea yet
export const inRiver = (x, z) => riverDist(x, z) < RW && landSdf(x, z) <= 0;
// water you can be under: the sea or the river
export const wetAt = (x, z) => landSdf(x, z) > 0 || riverDist(x, z) < RW;
// The bank drops away under the edge of the land (BANK0..BANK1 metres in from
// the shore), so with the floor's 4 m cells it's down by the time it's water.
const BANK0 = -7.5, BANK1 = -2.5, EDGE = 2.5;
export function seabedH(x, z) {
  const d = landSdf(x, z); // (> 0 out at sea)
  let h = -0.8; // (under the land: never seen)
  if (d > BANK0) h = Math.min(h, shelfH(x, z, d) - EDGE * sstep(BANK0, BANK1, d) * (1 - sstep(8, 70, d)));
  // the river bed: ~3 m at the walls, ~5 m down the middle
  const r = RW - riverDist(x, z);
  if (r > BANK0) h = Math.min(h, -0.8 - 2.4 * sstep(BANK0, BANK1, r) - 1.7 * sstep(0, 14, r) + 0.3 * perlin(x / 8.5, z / 8.5) * sstep(0, 8, r));
  return h;
}
// How deep the water is here (0 on land).
export const waterDepth = (x, z) => SURF_Y - seabedH(x, z);

// ---------------------------------------------------------------- shaders
BABYLON.Effect.ShadersStore.seabedVertexShader = `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec4 color;
uniform mat4 viewProjection;
varying vec3 vPos;
varying vec3 vN;
varying vec3 vCol;
void main() {
  vPos = position;
  vN = normal;
  vCol = color.rgb;
  gl_Position = viewProjection * vec4(position, 1.0);
}`;
BABYLON.Effect.ShadersStore.seabedFragmentShader = `
precision highp float;
varying vec3 vPos;
varying vec3 vN;
varying vec3 vCol;
uniform float time;
uniform vec3 camPos;
uniform float light;   // daylight (0 night … 1 noon)
uniform float torch;   // night: what your eyes make out close to you
uniform vec3 fogColor;
uniform vec2 fogRange;
// sunlight focused by the waves: thin bright lines where the ripples cross
float caust(vec2 p, float t) {
  float a = sin(p.x * 1.7 + sin(p.y * 1.3 + t * 1.1) * 1.6 + t * 0.8);
  float b = sin(p.y * 1.9 + sin(p.x * 1.1 - t * 0.9) * 1.7 - t * 0.7);
  float c = sin((p.x + p.y) * 1.3 + sin(p.x * 0.7 - p.y * 0.9 + t * 0.6) * 2.0 + t * 0.5);
  float v = (a + b + c) * 0.3333;
  return pow(1.0 - abs(v), 7.0);
}
void main() {
  vec3 toCam = camPos - vPos;
  float dist = length(toCam);
  vec3 n = normalize(vN);
  float lam = 0.45 + 0.55 * clamp(n.y * 0.8 + n.x * 0.25 + 0.1, 0.0, 1.0);
  // little ripples in the sand up close
  vec2 q = vPos.xz;
  float rip = sin(q.x * 2.1 + q.y * 0.9 + sin(q.y * 0.55 + q.x * 0.2) * 2.2) * 0.5
            + sin(q.x * 0.8 - q.y * 2.6 + sin(q.x * 0.4) * 1.8) * 0.3;
  vec3 base = vCol * (1.0 + 0.07 * rip * clamp(1.0 - dist / 22.0, 0.0, 1.0));
  // deeper: less light gets down
  float deep = exp(vPos.y * 0.045);
  vec3 col = base * lam * light * mix(0.3, 1.0, deep);
  // the caustics, strongest in the shallows
  float c = caust(vPos.xz * 0.45, time * 1.3) * 0.6 + caust(vPos.xz * 0.9 + 4.7, time * 1.7) * 0.4;
  col += vec3(0.6, 0.85, 0.8) * c * light * exp(vPos.y * 0.09) * 0.75 * n.y;
  // at night you can still make out the floor right round you
  col += base * torch * 0.6 * clamp(1.0 - dist / 30.0, 0.0, 1.0);
  float f = clamp((fogRange.y - dist) / max(fogRange.y - fogRange.x, 1.0), 0.0, 1.0);
  gl_FragColor = vec4(mix(fogColor, col, f), 1.0);
}`;
// Shafts of sunlight: thin quads hanging down from the surface, slanted the
// way the light comes in, turned to face you, swaying a little. They're laid
// out over a 70 m tile that wraps round the camera, so there are always some
// near you and none ever pops in (they fade out well before the wrap).
BABYLON.Effect.ShadersStore.uwRaysVertexShader = `
precision highp float;
attribute vec3 position;   // the shaft's spot in the 70 m tile (x, z)
attribute vec2 uv;         // across (-1..1), down (0 at the surface … 1)
attribute vec2 uv2;        // half width, length
uniform mat4 viewProjection;
uniform vec3 camPos;
uniform vec3 toSun;
uniform float surf;
uniform float time;
varying vec2 vUV;
varying float vDist;
varying float vSeed;
void main() {
  vec2 c = camPos.xz + mod(position.xz - camPos.xz + 35.0, 70.0) - 35.0;
  float y = surf - uv.y * uv2.y;
  vec2 slant = -toSun.xz / max(toSun.y, 0.35) * 0.5;
  vec2 b = c + slant * (surf - y);
  vec2 toC = b - camPos.xz;
  toC /= max(length(toC), 0.001);
  vec2 side = vec2(-toC.y, toC.x);
  float sway = sin(time * 0.5 + position.x * 0.37 + position.z * 0.21) * 0.6 * uv.y;
  vec3 wp = vec3(b.x + side.x * (uv.x * uv2.x + sway), y, b.y + side.y * (uv.x * uv2.x + sway));
  vUV = uv;
  vDist = length(wp - camPos);
  vSeed = position.x * 0.13 + position.z * 0.07;
  gl_Position = viewProjection * vec4(wp, 1.0);
}`;
BABYLON.Effect.ShadersStore.uwRaysFragmentShader = `
precision highp float;
varying vec2 vUV;
varying float vDist;
varying float vSeed;
uniform float strength;
uniform float time;
uniform vec3 tint;
void main() {
  float across = 1.0 - vUV.x * vUV.x;
  float down = smoothstep(0.0, 0.08, vUV.y) * pow(1.0 - vUV.y, 1.6);
  float flick = 0.65 + 0.35 * sin(time * 0.9 + vSeed * 6.0);
  float near = smoothstep(1.5, 5.0, vDist) * (1.0 - smoothstep(18.0, 32.0, vDist));
  float a = across * across * down * flick * near * strength;
  gl_FragColor = vec4(tint * a, a);
}`;

// ---------------------------------------------------------------- building it
const N = 72, CELL = 4, HALF = (N * CELL) / 2; // the floor round the camera
let floor = null, floorMat = null, rays = null, raysMat = null, snow = null, bubbleSys = null;
let fx = 1e9, fz = 1e9; // where the floor is centred
const P = new Float32Array((N + 1) * (N + 1) * 3),
  NR = new Float32Array(P.length),
  CO = new Float32Array((N + 1) * (N + 1) * 4),
  H = new Float32Array((N + 1) * (N + 1));
const time0 = performance.now();

function floorColour(x, z, h, slope, o) {
  // pale sand in the shallows, grey-green silt in the deep, patches of rock
  // and of dark seagrass
  const depth = -h;
  const silt = sstep(6, 30, depth);
  let r = 0.78 + (0.45 - 0.78) * silt, g = 0.71 + (0.48 - 0.71) * silt, b = 0.55 + (0.43 - 0.55) * silt;
  const n = perlin(x / 23 + 1.7, z / 23 - 4.1), m = perlin(x / 6 + 9.1, z / 6);
  const rock = Math.max(sstep(0.28, 0.42, n + 0.15 * m), sstep(0.25, 0.5, slope));
  r += (0.4 - r) * rock; g += (0.39 - g) * rock; b += (0.36 - b) * rock;
  const grass = sstep(1.5, 3, depth) * (1 - sstep(9, 14, depth)) * sstep(0.2, 0.38, perlin(x / 31 - 6, z / 31 + 2.2) + 0.12 * m) * (1 - rock);
  r += (0.27 - r) * grass; g += (0.4 - g) * grass; b += (0.22 - b) * grass;
  const v = 0.94 + 0.12 * m;
  o[0] = r * v; o[1] = g * v; o[2] = b * v;
}
function fillFloor(cx, cz) {
  fx = cx; fz = cz;
  const x0 = cx - HALF, z0 = cz - HALF, W = N + 1;
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N; i++) H[j * W + i] = seabedH(x0 + i * CELL, z0 + j * CELL);
  const c = [0, 0, 0];
  for (let j = 0; j <= N; j++)
    for (let i = 0; i <= N; i++) {
      const k = j * W + i, x = x0 + i * CELL, z = z0 + j * CELL, h = H[k];
      const hl = H[j * W + Math.max(0, i - 1)], hr = H[j * W + Math.min(N, i + 1)];
      const hd = H[Math.max(0, j - 1) * W + i], hu = H[Math.min(N, j + 1) * W + i];
      const nx = -(hr - hl) / (2 * CELL), nz = -(hu - hd) / (2 * CELL), l = Math.hypot(nx, 1, nz);
      P[k * 3] = x; P[k * 3 + 1] = h; P[k * 3 + 2] = z;
      NR[k * 3] = nx / l; NR[k * 3 + 1] = 1 / l; NR[k * 3 + 2] = nz / l;
      floorColour(x, z, h, Math.hypot(nx, nz), c);
      CO[k * 4] = c[0]; CO[k * 4 + 1] = c[1]; CO[k * 4 + 2] = c[2]; CO[k * 4 + 3] = 1;
    }
  floor.updateVerticesData(BABYLON.VertexBuffer.PositionKind, P);
  floor.updateVerticesData(BABYLON.VertexBuffer.NormalKind, NR);
  floor.updateVerticesData(BABYLON.VertexBuffer.ColorKind, CO);
}

export function buildUnderwater() {
  // the floor
  floor = new BABYLON.Mesh("seabed", scene);
  const idx = [], W = N + 1;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const a = j * W + i;
      idx.push(a, a + W, a + W + 1, a, a + W + 1, a + 1);
    }
  const vd = new BABYLON.VertexData();
  vd.positions = P; vd.normals = NR; vd.colors = CO; vd.indices = idx;
  vd.applyToMesh(floor, true);
  floorMat = new BABYLON.ShaderMaterial("seabedM", scene, { vertex: "seabed", fragment: "seabed" }, {
    attributes: ["position", "normal", "color"],
    uniforms: ["viewProjection", "time", "camPos", "light", "torch", "fogColor", "fogRange"],
  });
  floorMat.backFaceCulling = false;
  floor.material = floorMat;
  floor.isPickable = false;
  floor.alwaysSelectAsActiveMesh = true; // (moves with you: never pre-culled)
  floor.setEnabled(false);

  // the shafts of light
  {
    const pos = [], uv = [], uv2 = [], ind = [];
    let s = 9137;
    const R = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let q = 0; q < 26; q++) {
      const x = (R() - 0.5) * 70, z = (R() - 0.5) * 70, hw = 0.5 + R() * 1.6, len = 14 + R() * 16;
      const b = pos.length / 3;
      for (const [u, v] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
        pos.push(x, 0, z);
        uv.push(u, v);
        uv2.push(hw, len);
      }
      ind.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    rays = new BABYLON.Mesh("uwRays", scene);
    const rv = new BABYLON.VertexData();
    rv.positions = pos; rv.uvs = uv; rv.uvs2 = uv2; rv.indices = ind;
    rv.applyToMesh(rays);
    raysMat = new BABYLON.ShaderMaterial("uwRaysM", scene, { vertex: "uwRays", fragment: "uwRays" }, {
      attributes: ["position", "uv", "uv2"],
      uniforms: ["viewProjection", "camPos", "toSun", "surf", "time", "strength", "tint"],
      needAlphaBlending: true,
    });
    raysMat.backFaceCulling = false;
    raysMat.alphaMode = BABYLON.Engine.ALPHA_ADD;
    raysMat.disableDepthWrite = true;
    rays.material = raysMat;
    rays.isPickable = false;
    rays.alwaysSelectAsActiveMesh = true;
    rays.renderingGroupId = 0;
    rays.setEnabled(false);
  }

  // specks drifting in the water round you
  const speck = radialTex("uwSpeckT", [[0, "rgba(255,255,255,1)"], [0.5, "rgba(255,255,255,0.5)"], [1, "rgba(255,255,255,0)"]], 32);
  snow = new BABYLON.ParticleSystem("uwSnow", 500, scene);
  snow.particleTexture = speck;
  snow.emitter = new BABYLON.Vector3(0, -5, 0);
  snow.createBoxEmitter(new BABYLON.Vector3(-0.05, -0.03, -0.05), new BABYLON.Vector3(0.05, 0.03, 0.05), new BABYLON.Vector3(-22, -10, -22), new BABYLON.Vector3(22, 10, 22));
  snow.minSize = 0.025; snow.maxSize = 0.07;
  snow.minLifeTime = 7; snow.maxLifeTime = 12;
  snow.emitRate = 55;
  snow.minEmitPower = 0.05; snow.maxEmitPower = 0.25;
  snow.gravity = new BABYLON.Vector3(0, -0.04, 0);
  snow.color1 = new BABYLON.Color4(0.85, 0.95, 0.9, 0.55);
  snow.color2 = new BABYLON.Color4(0.7, 0.85, 0.85, 0.35);
  snow.colorDead = new BABYLON.Color4(0.7, 0.85, 0.85, 0);
  snow.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
  snow.preWarmCycles = 60; snow.preWarmStepOffset = 10;

  // bubbles
  const bub = radialTex("uwBubbleT", [[0, "rgba(255,255,255,0.15)"], [0.62, "rgba(220,245,255,0.35)"], [0.8, "rgba(255,255,255,0.95)"], [1, "rgba(255,255,255,0)"]], 32);
  bubbleSys = new BABYLON.ParticleSystem("uwBubbles", 160, scene);
  bubbleSys.particleTexture = bub;
  bubbleSys.emitter = new BABYLON.Vector3(0, -5, 0);
  bubbleSys.createSphereEmitter(0.08);
  bubbleSys.minSize = 0.03; bubbleSys.maxSize = 0.11;
  bubbleSys.minEmitPower = 0.2; bubbleSys.maxEmitPower = 0.6;
  bubbleSys.gravity = new BABYLON.Vector3(0, 2.6, 0);
  bubbleSys.color1 = new BABYLON.Color4(1, 1, 1, 0.9);
  bubbleSys.color2 = new BABYLON.Color4(0.85, 0.95, 1, 0.75);
  bubbleSys.colorDead = new BABYLON.Color4(1, 1, 1, 0.6);
  bubbleSys.emitRate = 0;
  bubbleSys.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
  bubbleSys.start();
}

// A puff of bubbles at (x, y, z) (big: a lot at once — a big breath out, or
// the last of your air). They rise to the surface and are gone.
export function breathe(x, y, z, big = false) {
  if (!bubbleSys) return;
  bubbleSys.emitter.set(x, y, z);
  const up = Math.max(0.3, SURF_Y - y);
  bubbleSys.minLifeTime = Math.min(0.6, up / 3);
  bubbleSys.maxLifeTime = Math.min(4, up / 1.6);
  bubbleSys.manualEmitCount = big ? 34 : 7 + Math.floor(Math.random() * 6);
}

// ---------------------------------------------------------------- each frame
// The look of the water: shallow and sunlit it's a clear blue-green, deep
// down a dark blue, at night almost black.
const SHALLOW = [0.1, 0.38, 0.45], DEEP = [0.015, 0.11, 0.2], NIGHT = [0.03, 0.075, 0.115];
let under = false;
// the sun, moon, sky dome and clouds aren't seen from down here (and aren't
// fogged): kept off while you're under (the time of day keeps switching the
// sun and moon back on, so every frame)
let skyThings = [];
const hidden = new Set();
export const underwaterNow = () => under;
// cam: the camera; on: it's under the water here; light: 0 (night) … 1;
// toSun: unit vector toward the sun. Returns whether it's under water.
export function updateUnderwater(dt, cam, on, light, toSun) {
  if (!floor) return false;
  if (on !== under) {
    under = on;
    floor.setEnabled(on);
    rays.setEnabled(on);
    if (on) {
      snow.start();
      skyThings = scene.meshes.filter((m) => m.infiniteDistance);
    } else {
      snow.stop();
      snow.reset();
      for (const m of hidden) m.setEnabled(true); // (then main.js puts the sky back as the time of day has it)
      hidden.clear();
    }
  }
  if (!on) return false;
  for (const m of skyThings)
    if (m.isEnabled()) {
      m.setEnabled(false);
      hidden.add(m);
    }
  const p = cam.globalPosition;
  if (Math.abs(p.x - fx) > 24 || Math.abs(p.z - fz) > 24)
    fillFloor(Math.round(p.x / CELL) * CELL, Math.round(p.z / CELL) * CELL);
  // the water: deeper → darker; night → nearly black; you see less far
  // (at night: a faint moonlit blue, not black)
  const dk = clamp(-p.y / 38, 0, 1), lk = light;
  const fr = NIGHT[0] + ((SHALLOW[0] + (DEEP[0] - SHALLOW[0]) * dk) - NIGHT[0]) * lk,
    fg = NIGHT[1] + ((SHALLOW[1] + (DEEP[1] - SHALLOW[1]) * dk) - NIGHT[1]) * lk,
    fb = NIGHT[2] + ((SHALLOW[2] + (DEEP[2] - SHALLOW[2]) * dk) - NIGHT[2]) * lk;
  scene.fogMode = BABYLON.Scene.FOGMODE_LINEAR;
  scene.fogColor.set(fr, fg, fb);
  scene.fogStart = 0.5;
  scene.fogEnd = 32 + 34 * light * (1 - 0.35 * dk);
  scene.clearColor.set(fr, fg, fb, 1);
  const t = (performance.now() - time0) / 1000;
  floorMat.setFloat("time", t);
  floorMat.setVector3("camPos", p);
  floorMat.setFloat("light", 0.04 + 0.96 * light);
  floorMat.setFloat("torch", 1 - light);
  floorMat.setColor3("fogColor", scene.fogColor);
  floorMat.setVector2("fogRange", new BABYLON.Vector2(scene.fogStart, scene.fogEnd));
  raysMat.setVector3("camPos", p);
  raysMat.setVector3("toSun", toSun);
  raysMat.setFloat("surf", SURF_Y);
  raysMat.setFloat("time", t);
  raysMat.setFloat("strength", 0.15 * light * (1 - 0.8 * dk));
  raysMat.setColor3("tint", new BABYLON.Color3(0.75, 0.95, 0.9));
  // (the specks: round you, lit like the water)
  snow.emitter.set(p.x, p.y, p.z);
  const sl = 0.25 + 0.75 * light;
  snow.color1.set(0.85 * sl, 0.95 * sl, 0.9 * sl, 0.55);
  snow.color2.set(0.7 * sl, 0.85 * sl, 0.85 * sl, 0.35);
  return true;
}
