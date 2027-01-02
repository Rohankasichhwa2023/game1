// grass.js — real blades of grass round the camera, over the painted grass of
// surface.js, on every island's grass, the city's lawns and the isles' meadows.
//
//   installGrass({...})   main.js, once the city's built
//
// The whole thing is one mesh, set up once a frame and drawn only where it's in
// view, thinner further off, and not at all where there's no grass about
// (downtown, indoors, high in the air). The same square of tufts
// is used over and over: the graphics card slides each tuft along by whole
// squares until it's near the camera, so nothing is made or moved as you go.
//
// Where grass may grow is a small map (half a metre to a texel) that follows
// the camera: the ground's height there, or BARE under roads, pavements, water
// and anything solid. It's filled in 8 m tiles, a few as you come to them and
// never for more than BUDGET ms of a frame, and kept for when you come back.
//
// Desktop only (phones have the painted grass). ?nograss leaves it out, for
// comparing. It has its own random numbers, never the world's.
import { shadowBlock, shadowsOn, bindShadows } from "./shadows.js";
import { GFX } from "./gfx.js";
import { surfaceOn, bindSurface, grassTone, GRASS } from "./surface.js";

// (MEDIUM, HIGH: further, and thicker)
const G = GFX.grass || { span: 40, tufts: 112, side: 7, ahead: 13, blades: 4, thin: 0.035 };
const SPAN = G.span;             // the square of tufts (m)
const AHEAD = G.ahead;                // its middle is this far in front of the camera (m)
const TUFTS = G.tufts;               // tufts along a side
const BLOCKS = 8, BLOCK = SPAN / BLOCKS;   // blocks of tufts along a side, a block (m)
const EDGE = SPAN / 2 - BLOCK / 2;         // the grass ends this far from the middle (m)
const BLADES = G.blades;                // blades to a tuft
const TEXEL = 0.5, TILE = 16, SIDE = G.side;   // texels to a tile, tiles across the map
const N = TILE * SIDE, TM = TILE * TEXEL;
const BARE = -10000;
const wrap = (a, n) => ((a % n) + n) % n;
const BUDGET = 0.6;              // ms a frame for new tiles
const HIGH = 30;                 // from this far up it's too small to see (m)

let S = null, mesh = null, mat = null, map = null, px = null;
const tiles = new Map(), slots = new Array(SIDE * SIDE).fill(null);
let flats = null, bigs = [];
let dirty = false, clock = 0, grassAt = 0;

const V = BABYLON.Effect.ShadersStore;
V.grassVertexShader = `
precision highp float;
precision highp sampler2D;
attribute vec3 position; // the tuft: 0 to 1 across the square, and its rank in its block
attribute vec4 blade;   // from the tuft's middle x and z, height, a random number
attribute vec2 edge;    // which side of the blade, how far up it
uniform mat4 viewProjection;
uniform vec3 camPos;
uniform vec4 middle;    // x, z of the grass's middle, time, 1 on the isles
uniform vec2 square;    // x, z of the square's (in whole blocks)
uniform vec3 walker;
uniform vec3 base;
uniform vec3 light;
uniform vec3 sunLight;
uniform sampler2D ground;
#ifdef PCSS
${shadowBlock}
uniform highp sampler2D pcDepth;
#endif
uniform highp sampler2DArray sfColour;
${grassTone}
varying vec3 vCol;
varying vec3 vPos;
vec4 at(ivec2 c) { return texelFetch(ground, c % ${N}, 0); }
void main() {
  vec2 p = position.xy * ${SPAN.toFixed(1)};
  p = square + mod(p - square + ${(SPAN / 2).toFixed(1)}, ${SPAN.toFixed(1)}) - ${(SPAN / 2).toFixed(1)};
  vec2 g = p / ${TEXEL.toFixed(2)} - 0.5, f = fract(g);
  ivec2 c = ivec2(mod(floor(g), ${N.toFixed(1)}));
  vec4 a = at(c), b = at(c + ivec2(1, 0)), d = at(c + ivec2(0, 1)), e = at(c + ivec2(1, 1));
  vec2 off = abs(p - middle.xy) / ${EDGE.toFixed(1)};
  float k = 1.0 - smoothstep(0.7, 1.0, max(off.x, off.y));
  // thinner with distance (thick, below), each tuft shrinking away in its turn
  float full = clamp(1.25 - length(camPos - vec3(p.x, a.r, p.y)) * ${G.thin}, 0.3, 1.0);
  k *= full >= 1.0 ? 1.0 : clamp((full - position.z) * 8.0, 0.0, 1.0);
  if (k <= 0.0 || min(min(a.r, b.r), min(d.r, e.r)) < ${(BARE / 2).toFixed(1)}) {
    vCol = vec3(0.0); vPos = vec3(0.0);
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    return;
  }
  vec4 m = mix(mix(a, b, f.x), mix(d, e, f.x), f.y);
  float r = blade.w, t = edge.y, h = blade.z * k * (1.0 - 0.45 * m.b);
  vec3 q = vec3(p.x + blade.x, m.r - 0.02, p.y + blade.y);
  // wide side to the camera, near enough, each turned a bit its own way
  vec2 to = normalize(camPos.xz - q.xz + 1e-4);
  float s = sin(r * 40.0) * 0.7;
  vec2 across = normalize(vec2(-to.y, to.x) + to * s);
  float away = length(camPos - q);
  q.xz += across * edge.x * (0.013 + 0.0011 * away) * k;
  // it leans its own way, sways, and bends from under your feet
  vec2 lean = blade.xy * 1.5 + vec2(cos(r * 91.0), sin(r * 91.0)) * 0.28;
  float gust = sin(middle.z * 1.3 + p.x * 0.22 + p.y * 0.16) * 0.5 + 0.5;
  lean += vec2(0.8, 0.45) * (0.05 + 0.2 * gust + 0.05 * sin(middle.z * 4.1 + r * 30.0));
  vec2 w = p - walker.xz;
  float wd = length(w), press = (1.0 - smoothstep(0.15, 0.75, wd)) * (1.0 - smoothstep(0.2, 0.8, abs(walker.y - m.r)));
  lean = mix(lean, w / max(wd, 0.05) * 1.3, press);
  q.xz += lean * h * t;
  q.y += h * t * (1.0 - 0.6 * press);
  vec3 col;
  if (middle.w > 0.5) col = mix(mix(vec3(0.19, 0.30, 0.10), vec3(0.34, 0.39, 0.16), m.g), vec3(0.11, 0.15, 0.07), m.b * 0.75);
  else col = base * grassTone(p);
  col *= mix(vec3(0.72, 0.76, 0.70), vec3(1.34, 1.27, 1.10), t) * (0.86 + 0.28 * fract(r * 7.0));
  // (one look at the shadow map for the whole tuft. Not shadows.js's soft
  // lookup: that, in a vertex shader, crashes the graphics driver)
  float sun = 1.0;
#ifdef PCSS
  if (pcSun.w > 0.004) {
    vec3 o = (pcM * vec4(p.x, m.r + 0.1, p.y, 1.0)).xyz;
    sun -= step(textureLod(pcDepth, o.xy, 0.0).r, o.z - pcB.z) * pcSun.w;
  }
#endif
  vCol = col * (light + sunLight * sun);
  vPos = q;
  gl_Position = viewProjection * vec4(q, 1.0);
}`.replace(/\/\/.*$/gm, "");
V.grassFragmentShader = `
precision highp float;
varying vec3 vCol;
varying vec3 vPos;
uniform vec3 camPos;
uniform vec3 fogColor;
uniform vec3 fogRange;
void main() {
  float d = length(camPos - vPos);
  float f = clamp((d - fogRange.x) / max(fogRange.y - fogRange.x, 1.0), 0.0, 1.0);
  f += fogRange.z * exp(-max(vPos.y, 0.0) / 85.0) * (1.0 - exp(-d / 700.0)) * (1.0 - f);
  gl_FragColor = vec4(mix(vCol, fogColor, clamp(f, 0.0, 1.0)), 1.0);
}`;

// The blades lie in the buffers block by block, and within a block in a random
// order of tufts, so that any first part of a block is an even, thinner lawn.
const PER = (TUFTS / BLOCKS) ** 2, BV = PER * BLADES * 3;   // tufts, corners to a block
function build(scene) {
  let q = 77;
  const R = () => { q = (Math.imul(q, 1664525) + 1013904223) | 0; return (q >>> 0) / 4294967296; };
  const nv = BLOCKS * BLOCKS * BV, T = TUFTS / BLOCKS;
  const root = new Float32Array(nv * 3), blade = new Float32Array(nv * 4), edge = new Float32Array(nv * 2), idx = new Uint32Array(nv);
  let v = 0;
  for (let bk = 0; bk < BLOCKS * BLOCKS; bk++) {
    const order = Array.from({ length: PER }, (_, k) => [R(), k]).sort((a, b) => a[0] - b[0]);
    order.forEach(([, k], rank) => {
      const x = ((bk % BLOCKS) * T + (k % T) + 0.1 + R() * 0.8) / TUFTS, z = (Math.floor(bk / BLOCKS) * T + Math.floor(k / T) + 0.1 + R() * 0.8) / TUFTS;
      const tall = 0.12 + R() * R() * 0.14;
      for (let b = 0; b < BLADES; b++) {
        const a = R() * 6.283, d = 0.03 + R() * 0.14, h = tall * (0.75 + R() * 0.5), rnd = R();
        for (const [side, up] of [[-1, 0], [1, 0], [0, 1]]) {
          root.set([x, z, rank / PER], v * 3);
          blade.set([Math.cos(a) * d, Math.sin(a) * d, h, rnd], v * 4);
          edge.set([side, up], v * 2);
          idx[v] = v;
          v++;
        }
      }
    });
  }
  const m = new BABYLON.Mesh("grassBlades", scene);
  m.setVerticesData(BABYLON.VertexBuffer.PositionKind, root, false, 3); // (Babylon wants a "position")
  m.setVerticesData("blade", blade, false, 4);
  m.setVerticesData("edge", edge, false, 2);
  m.setIndices(idx, nv);
  m.alwaysSelectAsActiveMesh = true;
  m.doNotSyncBoundingInfo = true;
  m.isPickable = false;
  m.freezeWorldMatrix();
  // Drawn once by Babylon's reckoning, but only the blocks worth it: a few
  // spans of the one buffer, with nothing set up in between (that's what costs).
  const gl = scene.getEngine()._gl, whole = m._draw;
  if (gl && whole) m._draw = function () {
    pickBlocks(S.camera.globalPosition);
    for (let i = 0; i < spans; i++) gl.drawElements(gl.TRIANGLES, spanN[i], gl.UNSIGNED_INT, spanAt[i] * 4);
    return this;
  };
  return m;
}

// Which blocks have grass on them, and how high (looked at when the map or the
// square has moved); and each frame, which of those are in view.
const blockY = new Float32Array(BLOCKS * BLOCKS), blockR = new Float32Array(BLOCKS * BLOCKS), blockX = new Float32Array(BLOCKS * BLOCKS), blockZ = new Float32Array(BLOCKS * BLOCKS);
const spanAt = new Int32Array(BLOCKS * BLOCKS), spanN = new Int32Array(BLOCKS * BLOCKS);
let spans = 0;
function survey(sx, sz) {
  const t = BLOCK / TEXEL;
  for (let j = 0; j < BLOCKS; j++)
    for (let i = 0; i < BLOCKS; i++) {
      // (the block's own copy nearest the square's middle: as the shader's mod)
      const x = sx - SPAN / 2 + wrap(i * BLOCK - sx + SPAN / 2, SPAN), z = sz - SPAN / 2 + wrap(j * BLOCK - sz + SPAN / 2, SPAN);
      const i0 = Math.round(x / TEXEL), j0 = Math.round(z / TEXEL), k = j * BLOCKS + i;
      let lo = 1e9, hi = -1e9;
      for (let b = 0; b < t; b++)
        for (let a = 0; a < t; a++) {
          const h = px[(wrap(j0 + b, N) * N + wrap(i0 + a, N)) * 4];
          if (h > BARE) { if (h < lo) lo = h; if (h > hi) hi = h; }
        }
      blockX[k] = x + BLOCK / 2; blockZ[k] = z + BLOCK / 2;
      blockY[k] = (lo + hi) / 2;
      blockR[k] = hi < lo ? 0 : Math.hypot(BLOCK * 0.71 + 0.3, (hi - lo) / 2 + 0.3);
    }
}
// (how thick the grass is d metres off: the shader's own sum)
const thick = (d) => Math.max(0.3, Math.min(1, 1.25 - d * G.thin));
function pickBlocks(c) {
  spans = 0;
  const planes = BABYLON.Frustum.GetPlanes(S.scene.getTransformMatrix());
  for (let k = 0; k < blockR.length; k++) {
    const r = blockR[k];
    if (!r) continue;
    const x = blockX[k], y = blockY[k], z = blockZ[k];
    if (Math.max(Math.abs(x - mid.x), Math.abs(z - mid.y)) > EDGE + BLOCK / 2) continue;
    let seen = true;
    for (let i = 0; i < 6; i++) { const p = planes[i], n = p.normal; if (n.x * x + n.y * y + n.z * z + p.d <= -r) { seen = false; break; } }
    if (!seen) continue;
    spanAt[spans] = k * BV;
    spanN[spans++] = Math.ceil(PER * thick(Math.max(0, Math.hypot(x - c.x, y - c.y, z - c.z) - r))) * BLADES * 3;
  }
}

// ---------------------------------------------------------------- where it grows
// Every flat thing laid over the ground: its triangles, listed by the 8 m
// tiles they touch. [mesh number, ...] would do, but the corners are kept as
// they are: x, y, z three times, then 1 if it's a lawn.
const TK = (i, j) => (i + 4096) * 8192 + j + 4096;
function findFlats() {
  flats = new Map();
  const lawn = /^(plazaLawn|rbLawn|lonLawn)M$/, own = /^(islandGrass|beachSand)M$/, dim = new Set(S.flatMats.map((f) => f.m));
  for (const m of S.scene.meshes) {
    const t = m.material;
    if (!t || m.parent || m.sourceMesh || m.hasThinInstances || !m.isWorldMatrixFrozen || own.test(t.name) || !(dim.has(t) || t.__paved || t.name === "riverM")) continue;
    const pos = m.getVerticesData("position"), ix = m.getIndices();
    if (!pos || !ix) continue;
    const w = m.getWorldMatrix().m, lift = -(t.zOffset || 0) * 0.004, P = new Float32Array(pos.length);
    for (let i = 0; i < pos.length; i += 3) {
      const x = pos[i], y = pos[i + 1], z = pos[i + 2];
      P[i] = x * w[0] + y * w[4] + z * w[8] + w[12];
      P[i + 1] = x * w[1] + y * w[5] + z * w[9] + w[13] + lift;
      P[i + 2] = x * w[2] + y * w[6] + z * w[10] + w[14];
    }
    const set = { P, ix, lawn: lawn.test(t.name) };
    for (let k = 0; k < ix.length; k += 3) {
      const a = ix[k] * 3, b = ix[k + 1] * 3, c = ix[k + 2] * 3;
      const area = (P[b] - P[a]) * (P[c + 2] - P[a + 2]) - (P[c] - P[a]) * (P[b + 2] - P[a + 2]);
      if (Math.abs(area) < 0.02) continue; // (upright, or next to nothing)
      const i0 = Math.floor((Math.min(P[a], P[b], P[c]) - TEXEL) / TM), i1 = Math.floor((Math.max(P[a], P[b], P[c]) + TEXEL) / TM);
      const j0 = Math.floor((Math.min(P[a + 2], P[b + 2], P[c + 2]) - TEXEL) / TM), j1 = Math.floor((Math.max(P[a + 2], P[b + 2], P[c + 2]) + TEXEL) / TM);
      if ((i1 - i0 + 1) * (j1 - j0 + 1) > 150) { bigs.push(set, k); continue; }
      for (let i = i0; i <= i1; i++)
        for (let j = j0; j <= j1; j++) {
          const key = TK(i, j), l = flats.get(key);
          if (l) l.push(set, k);
          else flats.set(key, [set, k]);
        }
    }
  }
}
const top = new Float32Array(TILE * TILE), what = new Uint8Array(TILE * TILE);
function lay(list, x0, z0) {
  for (let n = 0; n < list.length; n += 2) {
    const { P, ix, lawn } = list[n], k = list[n + 1], a = ix[k] * 3, b = ix[k + 1] * 3, c = ix[k + 2] * 3;
    const ax = P[a], az = P[a + 2], ux = P[b] - ax, uz = P[b + 2] - az, vx = P[c] - ax, vz = P[c + 2] - az, D = ux * vz - vx * uz;
    const lo = (p, q, r, o) => Math.max(0, Math.ceil((Math.min(p, q, r) - o) / TEXEL - 0.5)), hi = (p, q, r, o) => Math.min(TILE - 1, Math.floor((Math.max(p, q, r) - o) / TEXEL - 0.5));
    const i0 = lo(ax, P[b], P[c], x0), i1 = hi(ax, P[b], P[c], x0), j0 = lo(az, P[b + 2], P[c + 2], z0), j1 = hi(az, P[b + 2], P[c + 2], z0);
    for (let j = j0; j <= j1; j++)
      for (let i = i0; i <= i1; i++) {
        const x = x0 + (i + 0.5) * TEXEL - ax, z = z0 + (j + 0.5) * TEXEL - az, u = (x * vz - vx * z) / D, v = (ux * z - x * uz) / D;
        if (u < -0.001 || v < -0.001 || u + v > 1.001) continue;
        const y = P[a + 1] + (P[b + 1] - P[a + 1]) * u + (P[c + 1] - P[a + 1]) * v, at = j * TILE + i;
        if (y > top[at] && y < top[at] + 1.2) { top[at] = y; what[at] = lawn ? 1 : 2; } // (not a bridge overhead)
      }
  }
}
// One tile: for each texel the ground's height (or BARE), how dry the grass
// is, how much it's forest floor. null: none of it is grass.
function makeTile(ti, tj) {
  const x0 = ti * TM, z0 = tj * TM, isle = x0 > 4000, out = new Float32Array(TILE * TILE * 4);
  let any = false;
  if (x0 < -4000) return null;
  if (!isle) {
    if (!flats) findFlats();
    what.fill(0);
    for (let k = 0; k < TILE * TILE; k++) top[k] = S.landH(x0 + ((k % TILE) + 0.5) * TEXEL, z0 + (((k / TILE) | 0) + 0.5) * TEXEL) - 0.06;
    const l = flats.get(TK(ti, tj));
    lay(bigs, x0, z0);
    if (l) lay(l, x0, z0);
  }
  const solid = S.query(x0 - 0.3, x0 + TM + 0.3, z0 - 0.3, z0 + TM + 0.3).slice(); // (slice: it's one list, used again by the next to ask)
  for (let j = 0; j < TILE; j++)
    for (let i = 0; i < TILE; i++) {
      const k = j * TILE + i, x = x0 + (i + 0.5) * TEXEL, z = z0 + (j + 0.5) * TEXEL;
      let h = BARE;
      if (isle) {
        const g = S.isleGrass(x, z);
        if (g) { h = g.h; out[k * 4 + 1] = g.dry; out[k * 4 + 2] = g.wood; }
      } else if (what[k] === 1 || (what[k] === 0 && S.landSdf(x, z) < -6.6)) h = top[k];
      if (h > BARE) for (const s of solid) if (s.maxY > h + 0.04 && s.minY < h + 0.35 && S.circleHit(s, x, z, 0.2)) { h = BARE; break; }
      out[k * 4] = h;
      if (h > BARE) any = true;
    }
  return any ? out : null;
}
function put(slot, si, sj, t) {
  slot.any = !!t;
  for (let j = 0; j < TILE; j++) {
    const at = ((sj * TILE + j) * N + si * TILE) * 4;
    if (t) px.set(t.subarray(j * TILE * 4, (j + 1) * TILE * 4), at);
    else for (let i = 0; i < TILE; i++) px[at + i * 4] = BARE;
  }
  dirty = true;
}
// Bring the map round (cx, cz) up to date; true if there's any grass on it.
function follow(cx, cz) {
  const half = SPAN / 2 + BLOCK / 2 + 0.5, t0 = performance.now();
  let some = false;
  for (let tj = Math.floor((cz - half) / TM); tj <= Math.floor((cz + half) / TM); tj++)
    for (let ti = Math.floor((cx - half) / TM); ti <= Math.floor((cx + half) / TM); ti++) {
      const si = wrap(ti, SIDE), sj = wrap(tj, SIDE), at = sj * SIDE + si, key = TK(ti, tj);
      const s = slots[at] || (slots[at] = { key: NaN, ready: false, any: false });
      if (s.key !== key) { s.key = key; s.ready = false; if (s.any) put(s, si, sj, null); }
      if (!s.ready) {
        let t = tiles.get(key);
        if (t === undefined && performance.now() - t0 < BUDGET) {
          if (tiles.size > 3000) tiles.clear();
          tiles.set(key, (t = makeTile(ti, tj)));
        }
        if (t !== undefined) { s.ready = true; if (t || s.any) put(s, si, sj, t); }
      }
      if (s.any) some = true;
    }
  return some;
}

// ---------------------------------------------------------------- each frame
const mid = new BABYLON.Vector4(), sq = new BABYLON.Vector2(NaN, NaN), fog = new BABYLON.Vector3(), lit = new BABYLON.Color3(), sunL = new BABYLON.Color3();
function update() {
  const { scene, camera, player, flatMats, sun, hemi } = S, c = camera.globalPosition;
  const isle = c.x > 4000;
  let show = scene.activeCamera === camera && !!(camera.layerMask & 1) && c.x > -4000 && c.y - S.landH(c.x, c.z) < HIGH && c.y > -1;
  if (show) {
    const f = camera.getForwardRay(1).direction, l = Math.hypot(f.x, f.z) || 1;
    mid.x = c.x + (f.x / l) * AHEAD; mid.y = c.z + (f.z / l) * AHEAD;
    show = follow(mid.x, mid.y);
    if (show) {
      const sx = Math.round(mid.x / BLOCK) * BLOCK, sz = Math.round(mid.y / BLOCK) * BLOCK;
      if (dirty || sx !== sq.x || sz !== sq.y) { sq.set(sx, sz); survey(sx, sz); }
      if (dirty) { dirty = false; map.update(px); }
    }
  }
  if (mesh.isEnabled() !== show) mesh.setEnabled(show);
  if (!show) return;
  clock = (clock + Math.min(0.1, scene.getEngine().getDeltaTime() / 1000)) % 1000;
  mid.z = clock; mid.w = isle ? 1 : 0;
  mat.setVector4("middle", mid);
  mat.setVector2("square", sq);
  mat.setVector3("camPos", c);
  mat.setVector3("walker", player);
  mat.setColor3("fogColor", scene.fogColor);
  const L = isle ? S.isleLight() : null;
  fog.set(scene.fogStart, scene.fogEnd, L ? L.haze : 0);
  mat.setVector3("fogRange", fog);
  if (L) {
    lit.copyFrom(L.sky);
    sunL.copyFrom(L.sun).scaleToRef(Math.max(0, L.up), sunL);
  } else {
    // (as the ground under it: its own brightness, less the sun's share in shadow)
    const day = S.flatMats[grassAt].tex.level, d = sun.direction, up = (sun.intensity * -d.y) / (d.length() || 1), share = up / (up + hemi.intensity + 0.001);
    lit.set(day * (1 - share), day * (1 - share), day * (1 - share));
    sunL.set(day * share, day * share, day * share);
  }
  mat.setColor3("light", lit);
  mat.setColor3("sunLight", sunL);
}

export function installGrass(o) {
  if (o.LITE || !surfaceOn() || /[?&]nograss\b/.test(location.search)) return;
  S = o;
  grassAt = o.flatMats.findIndex((f) => f.m.name === "islandGrassM");
  const { scene } = o;
  px = new Float32Array(N * N * 4).fill(BARE);
  map = new BABYLON.RawTexture(px, N, N, BABYLON.Engine.TEXTUREFORMAT_RGBA, scene, false, false, BABYLON.Texture.NEAREST_SAMPLINGMODE, BABYLON.Engine.TEXTURETYPE_FLOAT);
  map.name = "grassMap";
  const sh = shadowsOn();
  mat = new BABYLON.ShaderMaterial("grassBladesM", scene, { vertex: "grass", fragment: "grass" }, {
    attributes: ["position", "blade", "edge"],
    uniforms: ["viewProjection", "camPos", "middle", "square", "walker", "base", "light", "sunLight", "fogColor", "fogRange"],
    samplers: ["ground", "sfColour", ...(sh ? ["pcDepth"] : [])],
    uniformBuffers: sh ? ["PcssU"] : [],
    defines: sh ? ["#define PCSS"] : [],
  });
  mat.backFaceCulling = false;
  mat.setColor3("base", BABYLON.Color3.FromHexString(GRASS));
  mat.setTexture("ground", map);
  mat.onBindObservable.add(() => {
    const e = mat.getEffect();
    bindSurface(e);
    if (sh) bindShadows(e);
  });
  mesh = build(scene);
  mesh.material = mat;
  mat.forceCompilation(mesh);
  findFlats();
  scene.onBeforeRenderObservable.add(update);
}
