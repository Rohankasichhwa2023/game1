// engine.js — Babylon bootstrap and the shared toolkit every other module
// builds on: seeded RNG, material + canvas-texture helpers, the collision
// world (axis-aligned AND rotated boxes in one spatial hash), and mesh
// "accumulators" that batch thousands of boxes/polygons into one mesh per
// material.
//
// Local frames: setXF(makeXF(cx, cz, yaw)) makes addBox/addSolid/addPoly take
// building-local coordinates (local +z = the building's back, -z = its street
// front) and emit rotated world geometry + rotated colliders.

import { terrainH } from "./terrain.js";
export { terrainH, terrainSlope, addTerrainFlat, landH, groundAt, SWAY, SWAY_ROUTES, SWAY_SEGS, swayPath } from "./terrain.js";
export { landSdf, seaAt, deckAt, onBridge } from "./water.js";

export const V3 = BABYLON.Vector3;
export const C3 = BABYLON.Color3;
export const canvas = document.getElementById("renderCanvas");
export const engine = new BABYLON.Engine(canvas, true, { stencil: false });
export const scene = new BABYLON.Scene(engine);
scene.skipPointerMovePicking = true;

// ---- holding Babylon's material updates while a world is built
// Every time a material property is set (a texture, backFaceCulling, a
// colour that changes its shader), Babylon walks EVERY mesh in the scene
// looking for the ones that use it. With ~29k meshes and hundreds of
// materials being set up, that walking alone took ~2 s of the city's build.
// So it's held from here until the first frame (and during a world's build
// in realmJump); releaseMaterials() then flags every mesh's shader settings
// for a re-check in one walk (Babylon's own release walks once per material).
export function holdMaterials() {
  scene.blockMaterialDirtyMechanism = true;
}
export function releaseMaterials() {
  if (!scene.blockMaterialDirtyMechanism) return;
  thawAllMaterials(); // (every shader is re-checked: nothing stays frozen through it)
  const probe = scene.meshes.find((m) => m.subMeshes && m.subMeshes.length);
  if (probe && !Array.isArray(probe.subMeshes[0]._drawWrappers)) {
    scene.blockMaterialDirtyMechanism = false; // (a Babylon without _drawWrappers: its own, slower, release)
    return;
  }
  scene._blockMaterialDirtyMechanism = false;
  for (const m of scene.meshes) {
    if (!m.subMeshes) continue;
    for (const sm of m.subMeshes)
      for (const dw of sm._drawWrappers) if (dw && dw.defines && dw.defines.markAllAsDirty) dw.defines.markAllAsDirty();
  }
  scene.resetCachedMaterial();
}
holdMaterials();

export const SKY = new C3(0.62, 0.78, 0.93);
export const NIGHT_SKY = new C3(0.035, 0.05, 0.1);
scene.clearColor = new BABYLON.Color4(SKY.r, SKY.g, SKY.b, 1);
scene.ambientColor = new C3(0.25, 0.25, 0.27);
scene.fogMode = BABYLON.Scene.FOGMODE_LINEAR;
scene.fogColor = SKY.clone();
scene.fogStart = 320;
scene.fogEnd = 1400;

export const hemi = new BABYLON.HemisphericLight(
  "hemi",
  new V3(0.2, 1, 0.1),
  scene,
);
hemi.intensity = 0.78;
hemi.groundColor = new C3(0.5, 0.5, 0.53);
hemi.specular = new C3(0, 0, 0);

export const sun = new BABYLON.DirectionalLight(
  "sun",
  new V3(-0.45, -1, 0.35),
  scene,
);
sun.intensity = 0.5;
sun.specular = new C3(0.25, 0.25, 0.25);

export const camera = new BABYLON.FreeCamera("cam", new V3(0, 5, -10), scene);
camera.fov = 1.0;
camera.minZ = 0.12;
camera.maxZ = 3200;
camera.inputs.clear();

// Glow only for things that should bloom (lamps, car lights, signs, tracers).
// (a quarter-size glow buffer: bloom is blurry anyway, and at 512 it was the
// single biggest GPU cost on laptop GPUs)
export const glow = new BABYLON.GlowLayer("glow", scene, {
  mainTextureFixedSize: 256,
  blurKernelSize: 16,
  mainTextureSamples: 1,
});
glow.intensity = 0.42;
// The glow pass redraws every included mesh whole: a car's near model is
// included for its lamps, so its body, glass, tyres, chrome... were all drawn
// again (as black) into the glow buffer. They only hid its own lamps there,
// in a blurred 256 px buffer, so only parts that actually glow are drawn now:
// that more than halves the glow pass.
{
  const tl = glow._thinEffectLayer || glow;
  if (typeof tl._canRenderMesh === "function") {
    const can = tl._canRenderMesh.bind(tl);
    tl._canRenderMesh = (mesh, mat) => {
      if (glow.__all) return can(mesh, mat); // (for tests)
      const t = mat.emissiveTexture;
      if (!(t && t.level > 0)) {
        const e = mat.emissiveColor;
        if (!e || e.r + e.g + e.b < 0.004) return false;
      }
      return can(mesh, mat);
    };
  }
}

// Mutable cross-module state.
export const state = { night: false };

// ---------------------------------------------------------------- RNG + math
function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const rand = mulberry32(20261118);
export const rr = (a, b) => a + (b - a) * rand();
export const pick = (arr) => arr[Math.floor(rand() * arr.length)];
export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export const hex = (h) => C3.FromHexString(h);
export const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// ---------------------------------------------------------------- materials
export const flatMats = []; // unlit outdoor surfaces, dimmed at night
export const interiorMats = []; // indoor surfaces, "lamp-lit" at night

export function flatMat(name, color, nightK = 0.2) {
  const m = new BABYLON.StandardMaterial(name, scene);
  m.disableLighting = true;
  m.emissiveColor = color;
  if (nightK !== 1) flatMats.push({ m, day: color.clone(), k: nightK });
  return m;
}
export function flatTexMat(name, tex, nightK = 0.2) {
  const m = new BABYLON.StandardMaterial(name, scene);
  m.disableLighting = true;
  m.emissiveTexture = tex;
  flatMats.push({ m, tex, k: nightK });
  return m;
}
export function litMat(name, color, spec = 0.05) {
  const m = new BABYLON.StandardMaterial(name, scene);
  m.diffuseColor = color;
  m.specularColor = new C3(spec, spec, spec);
  return m;
}
export function texMat(name, tex, spec = 0.04) {
  const m = new BABYLON.StandardMaterial(name, scene);
  m.diffuseTexture = tex;
  m.specularColor = new C3(spec, spec, spec);
  return m;
}
export function indoor(m) {
  m.__dayEm = m.emissiveColor.clone();
  interiorMats.push(m);
  return m;
}
export function canvasTex(name, w, draw, mips = true, h = w) {
  const t = new BABYLON.DynamicTexture(
    name,
    { width: w, height: h },
    scene,
    mips,
  );
  draw(t.getContext(), w, h);
  t.update();
  t.wrapU = t.wrapV = BABYLON.Texture.WRAP_ADDRESSMODE;
  t.anisotropicFilteringLevel = 8;
  return t;
}
export function radialTex(name, stops, size = 128) {
  const t = canvasTex(
    name,
    size,
    (ctx, S) => {
      ctx.clearRect(0, 0, S, S);
      const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
      for (const [o, c] of stops) g.addColorStop(o, c);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
    },
    false,
  );
  t.hasAlpha = true;
  t.wrapU = t.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
  return t;
}
export function emissiveTemplate(name, mesh, color) {
  const m = new BABYLON.StandardMaterial(name + "M", scene);
  m.disableLighting = true;
  m.emissiveColor = color;
  mesh.material = m;
  mesh.setEnabled(false);
  glow.addIncludedOnlyMesh(mesh);
  return mesh;
}
// Merge parts [{mesh, mat}] into one template mesh (one submesh per material).
// Parts sharing a material are merged together first: every submesh is its own
// draw call for every chunk / instance batch that shows it, and a merge with
// one submesh per *part* made a hydrant (3 red parts) cost 3 draws, a tree 5
// and a phone box 10.
export function mergedTemplate(name, parts, glowIt = false) {
  const groups = new Map();
  for (const p of parts) {
    let g = groups.get(p.mat);
    if (!g) groups.set(p.mat, (g = []));
    g.push(p.mesh);
  }
  const meshes = [];
  for (const [mat, list] of groups) {
    const m = list.length === 1 ? list[0] : BABYLON.Mesh.MergeMeshes(list, true, true);
    m.material = mat;
    meshes.push(m);
  }
  const mesh = BABYLON.Mesh.MergeMeshes(
    meshes,
    true,
    true,
    undefined,
    false,
    true,
  );
  mesh.name = name;
  mesh.setEnabled(false);
  if (glowIt) glow.addIncludedOnlyMesh(mesh);
  return mesh;
}

// ---------------------------------------------------------------- local frames
export function makeXF(cx, cz, yaw) {
  return { cx, cz, yaw, c: Math.cos(yaw), s: Math.sin(yaw) };
}
let XF = null;
// Vertical lift added to everything built (geometry + solids) — set to the
// ground height while a building stands on a hillside, 0 otherwise.
let LIFT = 0;
export function setLift(y) {
  LIFT = y;
}
export function getLift() {
  return LIFT;
}
export function setXF(xf) {
  XF = xf;
}
export function clearXF() {
  XF = null;
}
export function currentXF() {
  return XF;
}
// local → world
export function xfp(xf, lx, lz) {
  return [xf.cx + lx * xf.c + lz * xf.s, xf.cz - lx * xf.s + lz * xf.c];
}
// world → local
export function xfl(xf, x, z) {
  const dx = x - xf.cx,
    dz = z - xf.cz;
  return [dx * xf.c - dz * xf.s, dx * xf.s + dz * xf.c];
}

// ---------------------------------------------------------------- collision world
// Solid: world AABB (for the hash) + local box (lx0..lz1) + optional rotation.
const GRID = 8;
const grid = new Map();
const gkey = (ix, iz) => (ix + 4000) * 16384 + (iz + 4000);
function insertSolid(s) {
  for (
    let ix = Math.floor(s.minX / GRID);
    ix <= Math.floor(s.maxX / GRID);
    ix++
  ) {
    for (
      let iz = Math.floor(s.minZ / GRID);
      iz <= Math.floor(s.maxZ / GRID);
      iz++
    ) {
      const k = gkey(ix, iz);
      let cell = grid.get(k);
      if (!cell) {
        cell = [];
        grid.set(k, cell);
      }
      cell.push(s);
    }
  }
}
// While a capture list is set, every new solid is also pushed onto it (used
// by interiors, which are built on demand and removed again on exit).
let capture = null;
export function captureSolids(list) {
  capture = list;
}
export function removeSolid(s) {
  for (let ix = Math.floor(s.minX / GRID); ix <= Math.floor(s.maxX / GRID); ix++) {
    for (let iz = Math.floor(s.minZ / GRID); iz <= Math.floor(s.maxZ / GRID); iz++) {
      const k = gkey(ix, iz), cell = grid.get(k);
      if (!cell) continue;
      const i = cell.indexOf(s);
      if (i >= 0) cell.splice(i, 1);
      if (!cell.length) grid.delete(k);
    }
  }
}
export function makeSolid(xf, x0, y0, z0, x1, y1, z1) {
  let minX, maxX, minZ, maxZ;
  if (!xf) {
    minX = x0;
    maxX = x1;
    minZ = z0;
    maxZ = z1;
  } else {
    minX = minZ = Infinity;
    maxX = maxZ = -Infinity;
    for (const [lx, lz] of [
      [x0, z0],
      [x1, z0],
      [x1, z1],
      [x0, z1],
    ]) {
      const [wx, wz] = xfp(xf, lx, lz);
      if (wx < minX) minX = wx;
      if (wx > maxX) maxX = wx;
      if (wz < minZ) minZ = wz;
      if (wz > maxZ) maxZ = wz;
    }
  }
  const s = {
    minX,
    maxX,
    minY: y0 + LIFT,
    maxY: y1 + LIFT,
    minZ,
    maxZ,
    lx0: x0,
    lx1: x1,
    lz0: z0,
    lz1: z1,
    rot: xf,
    stamp: 0,
    off: false,
    vehicle: null,
  };
  insertSolid(s);
  if (capture) capture.push(s);
  return s;
}
export function addSolid(x0, y0, z0, x1, y1, z1) {
  return makeSolid(XF, x0, y0, z0, x1, y1, z1);
}
// A pitched roof as solids: boxes stacked in steps under its slopes, over the
// walls' footprint (cx ± hw, cz ± hd, in the current transform) from the
// eaves' height y. Eaves ov out past the walls, rising `pitch` m per m. A
// gable slopes one way (slopeX: down to ±x; slopeZ: down to ±z), a hip roof
// both. Each step is low enough to walk up, so you stand on the tiles, not in
// them, and can climb over the ridge.
export function addRoofSolids(cx, cz, hw, hd, y, ov, pitch, slopeX, slopeZ) {
  const s = Math.min(0.35, 0.36 / pitch); // (step: ≤ 0.36 m up, under STEP)
  // (each step's top is the roof at its outer edge: stood on, the feet are
  // never in the tiles, and at most a step's rise above them)
  let x = hw,
    z = hd,
    bot = y,
    d = ov;
  while ((!slopeX || x > s / 2) && (!slopeZ || z > s / 2)) {
    const top = y + d * pitch;
    addSolid(cx - x, bot, cz - z, cx + x, top, cz + z);
    bot = top;
    d += s;
    if (slopeX) x -= s;
    if (slopeZ) z -= s;
  }
}
export function addSolidR(cx, cz, yaw, hw, hd, y0, y1) {
  return makeSolid(makeXF(cx, cz, yaw), -hw, y0, -hd, hw, y1, hd);
}

let stamp = 0;
const qbuf = [];
export function query(minX, maxX, minZ, maxZ) {
  stamp++;
  qbuf.length = 0;
  for (let ix = Math.floor(minX / GRID); ix <= Math.floor(maxX / GRID); ix++) {
    for (
      let iz = Math.floor(minZ / GRID);
      iz <= Math.floor(maxZ / GRID);
      iz++
    ) {
      const cell = grid.get(gkey(ix, iz));
      if (!cell) continue;
      for (const s of cell) {
        if (s.stamp === stamp) continue;
        s.stamp = stamp;
        if (!s.off) qbuf.push(s);
      }
    }
  }
  return qbuf;
}
export const L = { x: 0, z: 0 };
export function toLocal(s, x, z) {
  const r = s.rot;
  if (!r) {
    L.x = x;
    L.z = z;
    return L;
  }
  const dx = x - r.cx,
    dz = z - r.cz;
  L.x = dx * r.c - dz * r.s;
  L.z = dx * r.s + dz * r.c;
  return L;
}
export function circleHit(s, x, z, r) {
  toLocal(s, x, z);
  const cx = clamp(L.x, s.lx0, s.lx1),
    cz = clamp(L.z, s.lz0, s.lz1);
  return (L.x - cx) * (L.x - cx) + (L.z - cz) * (L.z - cz) < r * r;
}
// Push circle (p.x, p.z, r) out of solid s. Returns true if it moved.
export function pushOut(s, p, r) {
  toLocal(s, p.x, p.z);
  const lx = L.x,
    lz = L.z;
  if (lx < s.lx0 - r || lx > s.lx1 + r || lz < s.lz0 - r || lz > s.lz1 + r)
    return false;
  const cx = clamp(lx, s.lx0, s.lx1),
    cz = clamp(lz, s.lz0, s.lz1);
  const dx = lx - cx,
    dz = lz - cz;
  const d2 = dx * dx + dz * dz;
  let px = 0,
    pz = 0;
  if (d2 > 1e-8) {
    const d = Math.sqrt(d2);
    if (d >= r) return false;
    px = (dx / d) * (r - d);
    pz = (dz / d) * (r - d);
  } else {
    const pushes = [
      s.lx0 - r - lx,
      s.lx1 + r - lx,
      s.lz0 - r - lz,
      s.lz1 + r - lz,
    ];
    let best = 0;
    for (let i = 1; i < 4; i++)
      if (Math.abs(pushes[i]) < Math.abs(pushes[best])) best = i;
    if (best < 2) px = pushes[best];
    else pz = pushes[best];
  }
  if (s.rot) {
    const q = s.rot;
    p.x += px * q.c + pz * q.s;
    p.z += -px * q.s + pz * q.c;
  } else {
    p.x += px;
    p.z += pz;
  }
  return true;
}
export function pointIn(s, x, y, z, m) {
  if (y < s.minY - m || y > s.maxY + m) return false;
  toLocal(s, x, z);
  return (
    L.x > s.lx0 - m && L.x < s.lx1 + m && L.z > s.lz0 - m && L.z < s.lz1 + m
  );
}
// Ray (o + d t) vs solid; returns entry t or null.
export function rayBox(o, d, s, tmin, tmax) {
  let ox = o.x,
    oz = o.z,
    dx = d.x,
    dz = d.z;
  if (s.rot) {
    const r = s.rot;
    const ax = ox - r.cx,
      az = oz - r.cz;
    ox = ax * r.c - az * r.s;
    oz = ax * r.s + az * r.c;
    const ndx = dx * r.c - dz * r.s,
      ndz = dx * r.s + dz * r.c;
    dx = ndx;
    dz = ndz;
  }
  let t0 = tmin,
    t1 = tmax;
  const axes = [
    [ox, dx, s.lx0, s.lx1],
    [o.y, d.y, s.minY, s.maxY],
    [oz, dz, s.lz0, s.lz1],
  ];
  for (const [oc, dc, lo, hi] of axes) {
    if (Math.abs(dc) < 1e-9) {
      if (oc < lo || oc > hi) return null;
      continue;
    }
    let a = (lo - oc) / dc,
      c = (hi - oc) / dc;
    if (a > c) {
      const tmp = a;
      a = c;
      c = tmp;
    }
    if (a > t0) t0 = a;
    if (c < t1) t1 = c;
    if (t0 > t1) return null;
  }
  return t0;
}
export function solidCenter(s) {
  const lx = (s.lx0 + s.lx1) / 2,
    lz = (s.lz0 + s.lz1) / 2;
  return s.rot ? xfp(s.rot, lx, lz) : [lx, lz];
}

// ---------------------------------------------------------------- mesh accumulators
// A world accumulator is split by map chunk (CHUNK m squares): each primitive
// goes into the sub-accumulator of the chunk it sits in, so every chunk becomes
// its own mesh that the camera can cull — instead of one mesh per material
// spanning the whole world that is always drawn. After flushAccs the
// accumulator's meshes are in a.meshes (a.mesh = the first, for old callers).
//
// Each chunk mesh also remembers its "feature size" (feat): the biggest of
// its pieces' narrow dimensions (a door's width, a lane line's width, a
// wall's height). Far away, a chunk of doors, railings or lane lines is a
// few sub-pixel specks but still a full draw call; the active-mesh list
// below skips it once its biggest piece would be under DETAIL_PX pixels.
const CHUNK = 400;
const accs = [];
const growFeat = (acc, f) => {
  if (f > acc.feat) acc.feat = f;
};
// the middle one of a point list's three bounding-box extents
function midExtent(pts, get) {
  let x0 = Infinity, y0 = Infinity, z0 = Infinity, x1 = -Infinity, y1 = -Infinity, z1 = -Infinity;
  for (const p of pts) {
    const [x, y, z] = get(p);
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
    if (z < z0) z0 = z; if (z > z1) z1 = z;
  }
  const e = [x1 - x0, y1 - y0, z1 - z0].sort((a, b) => a - b);
  return e[1];
}
export function makeAcc(name, mat, tw = 1, th = 1) {
  mat.backFaceCulling = false;
  const a = { name, mat, tw, th, pos: [], nrm: [], uv: [], idx: [], mesh: null, meshes: [], subs: new Map(), feat: 0 };
  accs.push(a);
  return a;
}
// The sub-accumulator of world accumulator `acc` for world point (x, z).
// (Accumulators made elsewhere — e.g. house interiors — have no subs: as-is.)
function chunkAcc(acc, x, z) {
  if (!acc.subs) return acc;
  const k = Math.floor(x / CHUNK) * 4096 + Math.floor(z / CHUNK);
  let s = acc.subs.get(k);
  if (!s) {
    s = { name: acc.name + "_" + k, mat: acc.mat, tw: acc.tw, th: acc.th, pos: [], nrm: [], uv: [], idx: [], mesh: null, parent: acc, feat: 0 };
    acc.subs.set(k, s);
    accs.push(s);
  }
  return s;
}
const worldX = (x, z) => (XF ? XF.cx + x * XF.c + z * XF.s : x);
const worldZ = (x, z) => (XF ? XF.cz - x * XF.s + z * XF.c : z);
function vert(acc, x, y, z, nx, ny, nz, u, v) {
  y += LIFT;
  if (XF) {
    acc.pos.push(XF.cx + x * XF.c + z * XF.s, y, XF.cz - x * XF.s + z * XF.c);
    acc.nrm.push(nx * XF.c + nz * XF.s, ny, -nx * XF.s + nz * XF.c);
  } else {
    acc.pos.push(x, y, z);
    acc.nrm.push(nx, ny, nz);
  }
  acc.uv.push(u, v);
}
const ZERO = { x: 0, y: 0, z: 0 };
// Box in current frame. faceFn(dir, planeCoord) → acc | null, or a single acc.
// UVs are planar from the (local) origin o so window grids line up.
export function addBox(x0, y0, z0, x1, y1, z1, faceFn, o = ZERO) {
  const mxl = (x0 + x1) / 2, mzl = (z0 + z1) / 2, wx = worldX(mxl, mzl), wz = worldZ(mxl, mzl);
  const faces = [
    ["+x", x1, 1, 0, 0],
    ["-x", x0, -1, 0, 0],
    ["+y", y1, 0, 1, 0],
    ["-y", y0, 0, -1, 0],
    ["+z", z1, 0, 0, 1],
    ["-z", z0, 0, 0, -1],
  ];
  for (const [dir, c, nx, ny, nz] of faces) {
    const acc0 = typeof faceFn === "function" ? faceFn(dir, c) : faceFn;
    if (!acc0) continue;
    const acc = chunkAcc(acc0, wx, wz);
    // this face's narrow side
    if (dir[1] === "x") growFeat(acc, Math.min(Math.abs(y1 - y0), Math.abs(z1 - z0)));
    else if (dir[1] === "y") growFeat(acc, Math.min(Math.abs(x1 - x0), Math.abs(z1 - z0)));
    else growFeat(acc, Math.min(Math.abs(x1 - x0), Math.abs(y1 - y0)));
    let v;
    if (dir[1] === "x")
      v = [
        [c, y0, z0],
        [c, y1, z0],
        [c, y1, z1],
        [c, y0, z1],
      ];
    else if (dir[1] === "y")
      v = [
        [x0, c, z0],
        [x1, c, z0],
        [x1, c, z1],
        [x0, c, z1],
      ];
    else
      v = [
        [x0, y0, c],
        [x1, y0, c],
        [x1, y1, c],
        [x0, y1, c],
      ];
    const base = acc.pos.length / 3;
    for (const p of v) {
      let u, w;
      if (dir[1] === "x") {
        u = (p[2] - o.z) / acc.tw;
        w = (p[1] - o.y) / acc.th;
      } else if (dir[1] === "y") {
        u = (p[0] - o.x) / acc.tw;
        w = (p[2] - o.z) / acc.th;
      } else {
        u = (p[0] - o.x) / acc.tw;
        w = (p[1] - o.y) / acc.th;
      }
      vert(acc, p[0], p[1], p[2], nx, ny, nz, u, w);
    }
    acc.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}
export function solidBox(x0, y0, z0, x1, y1, z1, faceFn, o) {
  addBox(x0, y0, z0, x1, y1, z1, faceFn, o);
  return addSolid(x0, y0, z0, x1, y1, z1);
}
// Convex polygon (pts in current frame). The normal is oriented away from
// `ref` (a point inside the solid). uvFn(p) → [u, v].
export function addPoly(acc0, pts, ref, uvFn) {
  const [p0, p1, p2] = pts;
  const acc = chunkAcc(acc0, worldX(p0[0], p0[2]), worldZ(p0[0], p0[2]));
  growFeat(acc, midExtent(pts, (p) => p));
  const e1 = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]];
  const e2 = [p2[0] - p0[0], p2[1] - p0[1], p2[2] - p0[2]];
  let nx = e1[1] * e2[2] - e1[2] * e2[1],
    ny = e1[2] * e2[0] - e1[0] * e2[2],
    nz = e1[0] * e2[1] - e1[1] * e2[0];
  const nl = Math.hypot(nx, ny, nz) || 1;
  nx /= nl;
  ny /= nl;
  nz /= nl;
  if (
    nx * (p0[0] - ref[0]) + ny * (p0[1] - ref[1]) + nz * (p0[2] - ref[2]) <
    0
  ) {
    nx = -nx;
    ny = -ny;
    nz = -nz;
  }
  const base = acc.pos.length / 3;
  for (const p of pts) {
    const [u, v] = uvFn(p);
    vert(acc, p[0], p[1], p[2], nx, ny, nz, u, v);
  }
  for (let i = 1; i < pts.length - 1; i++)
    acc.idx.push(base, base + i, base + i + 1);
}
// Flat world-space quad (no frame), used for road ribbons. Draped over the
// terrain: each corner sits `y` above the ground there.
export function addFlatQuad(acc0, a, b, c, d, y, uvs) {
  const acc = chunkAcc(acc0, a[0], a[1]);
  // (a ribbon's width: its shorter side)
  growFeat(acc, Math.min(Math.hypot(b[0] - a[0], b[1] - a[1]), Math.hypot(d[0] - a[0], d[1] - a[1])));
  const base = acc.pos.length / 3;
  for (let i = 0; i < 4; i++) {
    const p = [a, b, c, d][i];
    acc.pos.push(p[0], y + terrainH(p[0], p[1]), p[1]);
    acc.nrm.push(0, 1, 0);
    acc.uv.push(uvs[i][0], uvs[i][1]);
  }
  acc.idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
}
export function flushAccs() {
  for (const a of accs) {
    if (a.mesh || !a.pos.length) continue;
    const mesh = new BABYLON.Mesh(a.name, scene);
    const vd = new BABYLON.VertexData();
    vd.positions = new Float32Array(a.pos);
    vd.normals = new Float32Array(a.nrm);
    vd.uvs = new Float32Array(a.uv);
    vd.indices = a.pos.length / 3 < 65535 ? new Uint16Array(a.idx) : new Uint32Array(a.idx);
    // the geometry made whole first, then put on the mesh: vd.applyToMesh adds
    // the parts one at a time, and the mesh then works out its bounds the
    // slow way, index by index (~1.4 s over the city's chunks)
    new BABYLON.Geometry(BABYLON.Geometry.RandomId(), scene, vd, false, mesh);
    mesh.material = a.mat;
    mesh.freezeWorldMatrix();
    mesh.isPickable = false;
    if (a.feat > 0) mesh.__size = a.feat;
    a.mesh = mesh;
    a.pos = a.nrm = a.uv = a.idx = null; // free the JS arrays
    if (a.parent) { a.parent.meshes.push(mesh); if (!a.parent.mesh) a.parent.mesh = mesh; }
    else a.meshes.push(mesh);
    // compile its shader now, not the first time it comes into view (a hitch)
    if (a.mat.forceCompilation) a.mat.forceCompilation(mesh);
  }
}

// ---------------------------------------------------------------- static instances
// Thousands of things in the world never move (trees, lamp heads, light pools,
// door markers, street furniture). As ordinary instances each one is a scene
// mesh Babylon has to walk, cull and sort every frame. While the world is being
// built they are collected instead, and flushStatic() turns them into thin
// instances: one mesh per template per map chunk (so chunks still cull), with
// the instances as a matrix buffer. Outside the build (house interiors) this
// falls back to a normal frozen instance and returns it.
// (Babylon 7.5x keeps the glow's include list on its inner "thin" layer)
const glowIncluded = () => glow._includedOnlyMeshes || (glow._thinEffectLayer && glow._thinEffectLayer._includedOnlyMeshes) || [];
let staticOn = false;
const staticBuckets = new Map();
const staticByTpl = new Map();
const staticHooks = [];
export function beginStatic() {
  staticOn = true;
}
export function onStaticFlush(fn) {
  staticHooks.push(fn);
}
export function staticMeshes(tpl) {
  return staticByTpl.get(tpl) || [];
}
// scale: a number or [sx, sy, sz]; rotation: yaw (y), then pitch (x) / roll (z)
export function staticInstance(tpl, x, y, z, ry = 0, scale = 1, rx = 0, rz = 0) {
  const [sx, sy, sz] = typeof scale === "number" ? [scale, scale, scale] : scale;
  if (!staticOn) {
    const m = tpl.createInstance(tpl.name + "I");
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.scaling.set(sx, sy, sz);
    m.isPickable = false;
    m.freezeWorldMatrix();
    return m;
  }
  const k = tpl.uniqueId * 1e7 + Math.floor(x / CHUNK) * 4096 + Math.floor(z / CHUNK);
  let b = staticBuckets.get(k);
  if (!b) staticBuckets.set(k, (b = { tpl, m: [], s: 0 }));
  b.s = Math.max(b.s, Math.abs(sx), Math.abs(sy), Math.abs(sz));
  const M = BABYLON.Matrix.Compose(
    new BABYLON.Vector3(sx, sy, sz),
    BABYLON.Quaternion.RotationYawPitchRoll(ry, rx, rz),
    new BABYLON.Vector3(x, y, z),
  );
  b.m.push(M);
  return null;
}
export function flushStatic() {
  staticOn = false;
  for (const { tpl, m, s } of staticBuckets.values()) {
    // (its size for distance culling: one copy's, not the whole chunk's)
    const tplSize = 2 * tpl.getBoundingInfo().boundingSphere.radius * s;
    const mesh = tpl.clone(tpl.name + "_thin", null, true, false);
    // own geometry: the instance matrices live in vertex buffers on the
    // geometry, so chunks sharing the template's would overwrite each other
    mesh.makeGeometryUnique();
    mesh.setEnabled(true);
    mesh.position.setAll(0);
    mesh.rotation.setAll(0);
    mesh.scaling.setAll(1);
    const buf = new Float32Array(m.length * 16);
    m.forEach((M, i) => M.copyToArray(buf, i * 16));
    mesh.thinInstanceSetBuffer("matrix", buf, 16, true);
    mesh.thinInstanceRefreshBoundingInfo(false);
    mesh.isPickable = false;
    mesh.freezeWorldMatrix();
    mesh.__size = tplSize;
    if (glowIncluded().includes(tpl.uniqueId)) glow.addIncludedOnlyMesh(mesh);
    let list = staticByTpl.get(tpl);
    if (!list) staticByTpl.set(tpl, (list = []));
    list.push(mesh);
    if (mesh.material && mesh.material.forceCompilation) mesh.material.forceCompilation(mesh);
  }
  staticBuckets.clear();
  for (const f of staticHooks) f();
}

// ---------------------------------------------------------------- vertex-coloured templates
// Like mergedTemplate, but every part's colour is baked into vertex colours and
// the whole thing gets ONE shared material: one submesh, so each template is a
// single instanced draw. (A multi-material template is drawn once per
// submesh, re-uploading its instance buffer each time — with hundreds of
// people on screen that stalled the GPU badly.) Emissive parts (a phone
// screen) are baked in brighter.
let vcMat = null;
export function colorTemplate(name, parts) {
  if (!vcMat) {
    vcMat = new BABYLON.StandardMaterial("vertexColourM", scene);
    vcMat.diffuseColor = new C3(1, 1, 1);
    vcMat.specularColor = new C3(0.08, 0.08, 0.08);
  }
  const meshes = parts.map(({ mesh, mat }) => {
    mesh.bakeCurrentTransformIntoVertices();
    const n = mesh.getTotalVertices();
    const c = mat.diffuseColor || new C3(1, 1, 1);
    const e = mat.emissiveColor || new C3(0, 0, 0);
    const col = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      col[i * 4] = Math.min(1, c.r + e.r);
      col[i * 4 + 1] = Math.min(1, c.g + e.g);
      col[i * 4 + 2] = Math.min(1, c.b + e.b);
      col[i * 4 + 3] = 1;
    }
    mesh.setVerticesData(BABYLON.VertexBuffer.ColorKind, col);
    mesh.material = null;
    return mesh;
  });
  const mesh = meshes.length > 1 ? BABYLON.Mesh.MergeMeshes(meshes, true, true, undefined, false, false) : meshes[0];
  mesh.name = name;
  mesh.material = vcMat;
  mesh.setEnabled(false);
  return mesh;
}

// ---------------------------------------------------------------- active-mesh candidates
// Every frame Babylon walks scene.meshes to pick what to draw — thousands of
// them are disabled at any moment (people far away, templates, hidden parts)
// and still cost a few µs each. Instead it gets a cached list of the enabled
// ones, rebuilt only when something is enabled / disabled / added / removed.
// Static (frozen) meshes are also pre-culled here against the camera frustum
// with their bounding sphere, so Babylon only handles what can be on screen.
//
// They're also skipped once they'd look too small to matter: a mesh whose
// biggest piece (its __size, see the accumulators and flushStatic; otherwise
// its bounding diameter) would be under DETAIL_PX pixels tall from the
// nearest point of its bounding sphere. Most of what was drawn from street
// level was hundreds of far-off chunks of doors, railings, lane lines,
// hydrants and phone boxes, each a draw call for a few specks in the fog.
// Lights (unlit or glowing meshes) count as LIGHT_K times their size: their
// glow is seen from much further than the lamp itself.
// perf.js raises the threshold (setDetailLevel) when frames run long: small
// far-off things drop out sooner, which is most of what the draw calls are.
let DETAIL_PX = 2.5;
const LIGHT_K = 4;
let DETAIL_MIN = 200;                   // never cull anything nearer than this (m)
export function setDetailLevel(k) {
  DETAIL_PX = 2.5 * k;
  DETAIL_MIN = 200 / Math.sqrt(k);
}
{
  let dirty = true;
  const dyn = [];                       // moving meshes: always candidates
  let stat = [], sph = new Float32Array(0);   // frozen meshes + their bounding spheres (x, y, z, r)
  let size = new Float32Array(0);       // ... and the size of their biggest piece (m; Infinity: never size-culled)
  const cand = { data: [], length: 0 };
  let sinceBuild = 0, gen = 0;
  // Things switching on, appearing or going away all update the list in
  // place (a full rebuild each time — every web shot's puffs, every person
  // switching detail level as you fly over town — was a steady run of small
  // hitches). Things switching off just stay listed until the next tidy-up
  // (Babylon skips disabled meshes itself).
  const addCand = (m) => {
    if (dirty || m.__cg === gen) return;
    m.__cg = gen;
    dyn.push(m);
  };
  const setEnabled = BABYLON.Node.prototype.setEnabled;
  BABYLON.Node.prototype.setEnabled = function (v) {
    const was = this.isEnabled(false);
    const r = setEnabled.call(this, v);
    if (v && !was && !dirty) {
      if (this instanceof BABYLON.AbstractMesh) addCand(this);
      if (this.getChildMeshes) for (const k of this.getChildMeshes(false)) addCand(k);
    }
    return r;
  };
  scene.onNewMeshAddedObservable.add(addCand);
  scene.onMeshRemovedObservable.add((m) => {
    if (dirty || m.__cg !== gen) return;
    m.__cg = -1;
    const i = dyn.indexOf(m);
    if (i >= 0) { dyn[i] = dyn[dyn.length - 1]; dyn.pop(); }
    else dirty = true;                       // a static one: rebuild
  });
  scene.getActiveMeshCandidates = function () {
    if (++sinceBuild > 600) dirty = true;    // tidy-up every ~10 s (drops what's been switched off)
    if (dirty) {
      dirty = false;
      sinceBuild = 0;
      gen++;
      dyn.length = 0;
      stat = [];
      for (const m of this.meshes) {
        if (!m.isEnabled()) continue;
        m.__cg = gen;
        // (fog-free things — sky, moon — are never pre-culled by distance)
        if (m.isWorldMatrixFrozen && !m.parent && !m.alwaysSelectAsActiveMesh && m.applyFog !== false && !(m.material && m.material.fogEnabled === false)) stat.push(m);
        else dyn.push(m);
      }
      sph = new Float32Array(stat.length * 4);
      size = new Float32Array(stat.length);
      // lights: glowing, or unlit and not dimmed at night (flat unlit
      // surfaces — roads, lane lines, lawns — are in flatMats: they dim)
      const glowing = new Set(glowIncluded()), dimmed = new Set(flatMats.map((f) => f.m));
      stat.forEach((m, i) => {
        const b = m.getBoundingInfo().boundingSphere;
        sph[i * 4] = b.centerWorld.x; sph[i * 4 + 1] = b.centerWorld.y; sph[i * 4 + 2] = b.centerWorld.z; sph[i * 4 + 3] = b.radiusWorld;
        const mat = m.material;
        const s = m.__size > 0 ? m.__size : m.hasThinInstances ? Infinity : 2 * b.radiusWorld;
        size[i] = glowing.has(m.uniqueId) || (mat && mat.disableLighting && !dimmed.has(mat)) ? s * LIGHT_K : s;
      });
    }
    const planes = this.frustumPlanes, out = cand.data;
    // anything wholly past the (linear) fog end is drawn as pure fog colour,
    // i.e. it can't be seen: skip it
    const cam = this.activeCamera, fogEnd = this.fogMode === BABYLON.Scene.FOGMODE_LINEAR ? this.fogEnd : Infinity;
    const cx = cam ? cam.globalPosition.x : 0, cy = cam ? cam.globalPosition.y : 0, cz = cam ? cam.globalPosition.z : 0;
    // how far away a 1 m piece is DETAIL_PX pixels tall (follows zoom and resolution)
    const detailK = cam && cam.fov > 0 ? this.getEngine().getRenderHeight() / (2 * Math.tan(cam.fov / 2) * DETAIL_PX) : Infinity;
    out.length = 0;
    for (let i = 0; i < dyn.length; i++) out.push(dyn[i]);
    for (let i = 0; i < stat.length; i++) {
      const m = stat[i];
      if (!m.isWorldMatrixFrozen) { dirty = true; out.push(m); continue; }   // unfrozen since: re-sort next frame
      if (planes) {
        const x = sph[i * 4], y = sph[i * 4 + 1], z = sph[i * 4 + 2], r = sph[i * 4 + 3];
        const far = Math.min(fogEnd, Math.max(DETAIL_MIN, size[i] * detailK)) + r;
        if ((x - cx) * (x - cx) + (y - cy) * (y - cy) + (z - cz) * (z - cz) > far * far) continue;
        let inside = true;
        for (let k = 0; k < 6; k++) {
          const p = planes[k], n = p.normal;
          if (n.x * x + n.y * y + n.z * z + p.d <= -r) { inside = false; break; }
        }
        if (!inside) continue;
      }
      out.push(m);
    }
    cand.length = out.length;
    return cand;
  };
}

// ---------------------------------------------------------------- frozen materials
// For every draw, Babylon works out each material's shader options again
// (lights, fog, textures, instancing...) to see whether it needs a different
// shader, then re-uploads its colours. With hundreds of draws a frame that
// was a big share of the frame's CPU time. A frozen material (Babylon's
// checkReadyOnlyOnce) skips both.
//
// The game changes material colours, alphas and texture levels / offsets
// directly all over the place (night dimming, neon flicker, fades, scrolling
// signs), and a frozen material wouldn't show those changes. So materials
// are frozen only once they've stopped changing:
//   * a watchdog compares every managed material's values each frame; any
//     change thaws it, and it's frozen again once it's been still for
//     FREEZE_AFTER seconds (so a flickering one simply stays thawed);
//   * anything that marks a material or a mesh dirty — a new texture,
//     lighting switched off, a light or fog change, a mesh getting vertex
//     colours — thaws the materials it touches first, so Babylon's own
//     shader update still happens.
// Freezing is a flag flip (no dirty walk over the scene's 29k meshes), and
// each freeze asks for the colours to be uploaded once more, so what's on
// the GPU always matches.
const FREEZE_AFTER = 1.5;
const fzList = [];
const fzScratch = new Float64Array(96);
function readTex(t, out, i) {
  if (!t) {
    out[i] = -1;
    return i + 1;
  }
  out[i++] = t.uniqueId; out[i++] = t.level; out[i++] = t.coordinatesIndex;
  out[i++] = t.uOffset ?? 0; out[i++] = t.vOffset ?? 0; out[i++] = t.uScale ?? 1; out[i++] = t.vScale ?? 1;
  out[i++] = t.uAng ?? 0; out[i++] = t.vAng ?? 0; out[i++] = t.wAng ?? 0;
  return i;
}
function readMat(m, out) {
  let i = 0, c = m.diffuseColor;
  out[i++] = c.r; out[i++] = c.g; out[i++] = c.b;
  c = m.emissiveColor; out[i++] = c.r; out[i++] = c.g; out[i++] = c.b;
  c = m.specularColor; out[i++] = c.r; out[i++] = c.g; out[i++] = c.b;
  c = m.ambientColor; out[i++] = c.r; out[i++] = c.g; out[i++] = c.b;
  out[i++] = m.specularPower; out[i++] = m.alpha; out[i++] = m.alphaCutOff; out[i++] = m.parallaxScaleBias;
  out[i++] = m.pointSize; out[i++] = m.roughness;
  i = readTex(m._diffuseTexture, out, i);
  i = readTex(m._ambientTexture, out, i);
  i = readTex(m._opacityTexture, out, i);
  i = readTex(m._emissiveTexture, out, i);
  i = readTex(m._lightmapTexture, out, i);
  i = readTex(m._specularTexture, out, i);
  i = readTex(m._bumpTexture, out, i);
  return i;
}
// (only plain StandardMaterials whose state the watchdog fully covers)
function freezable(m) {
  if (!m || m.getClassName() !== "StandardMaterial" || m.checkReadyOnlyOnce) return false;
  if (m._reflectionTexture || m._refractionTexture) return false;
  for (const f of ["diffuseFresnelParameters", "opacityFresnelParameters", "reflectionFresnelParameters", "refractionFresnelParameters", "emissiveFresnelParameters"])
    if (m[f] && m[f].isEnabled) return false;
  // (every StandardMaterial carries Babylon's detail-map plugin, off: only one in use counts)
  if (m.pluginManager && m.pluginManager._plugins && m.pluginManager._plugins.some((p) => p.isEnabled)) return false;
  return true;
}
function manage(m) {
  if (m.__fz || !freezable(m)) return;
  const n = readMat(m, fzScratch);
  m.__fz = { m, snap: fzScratch.slice(0, n), n, still: 0, frozen: false };
  fzList.push(m.__fz);
}
function thaw(f) {
  f.still = 0;
  if (!f.frozen) return;
  f.frozen = false;
  f.m.checkReadyOnlyOnce = false;
}
export function thawAllMaterials() {
  for (const f of fzList) thaw(f);
}
let fzOn = true;
// (for tests: switch the freezing off / on; and how many are frozen now)
export function setMaterialFreezing(on) {
  fzOn = on;
  if (!on) thawAllMaterials();
}
export const frozenCount = () => [fzList.filter((f) => f.frozen).length, fzList.length];
{
  const markMat = BABYLON.Material.prototype._markAllSubMeshesAsDirty;
  BABYLON.Material.prototype._markAllSubMeshesAsDirty = function (func) {
    if (this.__fz) thaw(this.__fz);
    return markMat.call(this, func);
  };
  const markMesh = BABYLON.AbstractMesh.prototype._markSubMeshesAsDirty;
  if (markMesh)
    BABYLON.AbstractMesh.prototype._markSubMeshesAsDirty = function (func) {
      const mat = this.material;
      if (mat) {
        if (mat.__fz) thaw(mat.__fz);
        else if (mat.subMaterials) for (const s of mat.subMaterials) if (s && s.__fz) thaw(s.__fz);
      }
      return markMesh.call(this, func);
    };
  scene.onNewMaterialAddedObservable.add((m) => {
    // (its properties are usually set just after it's made: not this frame)
    m.__fzWait = renderN;
  });
  scene.onMaterialRemovedObservable.add((m) => {
    if (!m.__fz) return;
    const i = fzList.indexOf(m.__fz);
    if (i >= 0) { fzList[i] = fzList[fzList.length - 1]; fzList.pop(); }
    m.__fz = null;
  });
  let ambR = -1, ambG = -1, ambB = -1, scanned = 0, rescan = 0, renderN = 0;
  scene.onBeforeRenderObservable.add(() => {
    if (scene.blockMaterialDirtyMechanism || !fzOn) return; // (a world being built)
    // pick up materials made since (a few hundred a frame at most)
    // (and a fresh pass every few seconds: removals shift the list)
    const mats = scene.materials;
    if (scanned >= mats.length && ++rescan > 300) { rescan = 0; scanned = 0; }
    renderN++;
    for (let k = 0; k < 400 && scanned < mats.length; k++, scanned++) {
      const m = mats[scanned];
      if (m.__fzWait === renderN - 1) break;
      manage(m);
    }
    // the scene's ambient colour is baked into every material's colours
    const a = scene.ambientColor;
    if (a.r !== ambR || a.g !== ambG || a.b !== ambB) {
      ambR = a.r; ambG = a.g; ambB = a.b;
      thawAllMaterials();
    }
    // (half the list each frame: a change reaches the screen a frame later at most)
    const dt = 2 * Math.min(0.1, engine.getDeltaTime() / 1000);
    for (let i = renderN & 1; i < fzList.length; i += 2) {
      const f = fzList[i], snap = f.snap;
      const n = readMat(f.m, fzScratch);
      let same = n === f.n;
      if (same) for (let j = 0; j < n; j++) if (fzScratch[j] !== snap[j] && !(fzScratch[j] !== fzScratch[j] && snap[j] !== snap[j])) { same = false; break; }
      if (!same) {
        f.snap = fzScratch.slice(0, n);
        f.n = n;
        thaw(f);
        continue;
      }
      if (f.frozen) continue;
      f.still += dt;
      if (f.still >= FREEZE_AFTER) {
        f.frozen = true;
        f.m.checkReadyOnlyOnce = true;
        if (f.m._uniformBuffer) f.m._uniformBuffer._needSync = true; // (upload the colours once more)
      }
    }
  });
}

// ---------------------------------------------------------------- ambient particle effects
// Fountains etc. simulate every particle on the CPU every frame wherever you
// are. They only run while the camera is within `range` of them.
const ambient = [];
export function ambientParticles(ps, x, z, range = 320) {
  ambient.push({ ps, x, z, r2: range * range, on: true });
}
let ambientT = 0;
export function updateAmbient(dt, cx, cz) {
  if ((ambientT -= dt) > 0) return;
  ambientT = 0.5;
  for (const a of ambient) {
    const near = (a.x - cx) ** 2 + (a.z - cz) ** 2 < a.r2;
    if (near === a.on) continue;
    a.on = near;
    if (near) a.ps.start(); else a.ps.stop();
  }
}
