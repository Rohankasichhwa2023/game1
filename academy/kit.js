// academy/kit.js — the build context every academy room is made with, and
// what makes a room cheap to draw and clean to throw away.
//
// A RoomKit owns everything one room creates: materials and textures (made
// for the room, disposed with it), merged geometry (one mesh per material:
// walls, floors, trim — drawn in one call each), instanced props (a template
// per prop kind, its copies as thin instances: one draw call however many
// chairs), lights (a fill light plus at most LIGHT_BUDGET point lights; the
// rest of the room's glow is emissive flames, light pools painted on the
// walls and floor, and the glow layer), colliders in engine.js's collision
// world, glow-layer entries, per-frame updates and outside subscriptions.
// dispose() undoes all of it.
//
// Coordinates. A room is authored in its own metres: x east, z north, y up,
// floor at y = 0, centred on (0, 0). Gameplay (colliders, the player) lives
// out at ORIGIN, far off the map, like the houses' interiors (interiors.js),
// while meshes are built round (0, 0) and main.js shifts the camera there
// for each indoor frame (RENDER_SHIFT) to keep GPU precision. Builders never
// see any of that: they work in room metres, in nested frames (k.at).
//
// Swapping in real assets later: setMaterialOverride("stone", () => myPBR)
// replaces a placeholder material everywhere; setPropModel("armchair",
// { url: "models/armchair.glb" }) makes that prop kind load a GLB instead of
// its procedural stand-in (its collider stays). See props.js.
import {
  scene, glow, hex, C3, V3, addBox, addPoly, addSolid, setXF, makeXF, currentXF, clearXF,
  captureSolids, removeSolid, setLift, getLift, canvasTex, state as world,
} from "../engine.js";
import { INSIDE_MASK, RENDER_SHIFT } from "../interiors.js";
import * as ART from "./art.js";

export const ORIGIN = RENDER_SHIFT;
// Spread: every room is built this much wider and deeper than it's authored
// (heights stay), so halls breathe — x and z of walls, floors, the room's
// own build() geometry, exits, spawns and interactables all scale; props,
// people, levers and dials (built inside k.unscaled) keep their real size,
// only their places spread out. A room may set def.spread (1 = as authored).
export const SPREAD = 1.3;
export const LIGHT_BUDGET = 3; // dynamic point lights per room (plus its one fill light)
const MAX_LIGHTS = 4; // per material (fill + 3 points)

// ---------------------------------------------------------------- asset hooks
const MAT_OVERRIDES = new Map();
// factory(scene, key) → a material to use for palette entry `key` in every room
// (made per room and disposed with it, like the placeholders).
export function setMaterialOverride(key, factory) {
  if (factory) MAT_OVERRIDES.set(key, factory);
  else MAT_OVERRIDES.delete(key);
}
export const PROP_MODELS = new Map();
// spec: { url, scale = 1, y = 0, yaw = 0 } — see props.js placeProp()
export function setPropModel(type, spec) {
  if (spec) PROP_MODELS.set(type, spec);
  else PROP_MODELS.delete(type);
}

// ---------------------------------------------------------------- the palette
// tile: the texture's size on a surface in metres [u, v]
const PALETTE = {
  stone: { paint: () => ART.ashlar("#7f776b", "#3a352f", 11), tile: [2.8, 2.4] },
  darkStone: { paint: () => ART.ashlar("#504a43", "#211e1b", 12), tile: [2.8, 2.4] },
  paleStone: { paint: () => ART.ashlar("#a69d8c", "#5a5248", 13), tile: [2.8, 2.4] },
  mossStone: { paint: () => ART.ashlar("#6d7058", "#2f3227", 14), tile: [2.8, 2.4] },
  flagstone: { paint: () => ART.flagstones("#6a645b", "#2b2724", 23), tile: [4.5, 4.5] },
  paleFlag: { paint: () => ART.flagstones("#8f877a", "#433e37", 24), tile: [4.5, 4.5] },
  planks: { paint: () => ART.planks("#6a4a30", 31), tile: [3, 3] },
  timber: { paint: () => ART.timber("#4b3424", 41), tile: [2, 2] },
  darkWood: { paint: () => ART.timber("#2d1f15", 42), tile: [2, 2] },
  paleWood: { paint: () => ART.timber("#7a5a3a", 43), tile: [2, 2] },
  plaster: { paint: () => ART.plaster("#c3b597", 53), tile: [4, 4] },
  iron: { color: "#2b2b2e", spec: 0.35 },
  brass: { color: "#a9853f", spec: 0.6 },
  gold: { color: "#c4a03c", spec: 0.8 },
  slate: { color: "#3c4046", spec: 0.1 },
  linen: { color: "#d8d1bf" },
  wax: { color: "#eee4cb" },
  grass: { color: "#4a6631" },
  hedge: { color: "#2c4423" },
  soil: { color: "#3e2f22" },
  leaf: { color: "#3c5a2a" },
  water: { color: "#2b5560", spec: 0.9, alpha: 0.88 },
  black: { color: "#0c0b0a" },
  // unlit / glowing
  flame: { color: "#ffb347", unlit: true, glow: true, live: true },
  ember: { color: "#ff5a1f", unlit: true, glow: true, live: true },
  glassDay: { color: "#b9cddd", unlit: true },
  glassNight: { color: "#1a2742", unlit: true },
  void: { color: "#050505", unlit: true },
};

// ---------------------------------------------------------------- frames
// A frame: room-local origin (x, z) and yaw. Local → room: same rotation as
// engine.js's makeXF / xfp (+yaw turns local +z toward +x).
const rot = (F, lx, lz) => [F.x + lx * F.c + lz * F.s, F.z - lx * F.s + lz * F.c];
const frame = (x, z, yaw) => ({ x, z, yaw, c: Math.cos(yaw), s: Math.sin(yaw) });

let uid = 0;

export class RoomKit {
  constructor(def) {
    this.def = def;
    this.id = def.id;
    this.tag = `acad_${def.id}_${++uid}`;
    this.night = !!world.night;
    this.accs = new Map(); // material → accumulator
    this.mats = new Map(); // palette key / colour key → material
    this.live = new Set(); // materials that change every frame (never frozen)
    this.tpls = new Map(); // name → template
    this.solids = [];
    this.lights = [];
    this.flicker = [];
    this.glowMeshes = [];
    this.updates = [];
    this.unsubs = [];
    this.textures = [];
    this.dynMeshes = []; // animated meshes / nodes made by k.part / NPCs
    this.pointLights = 0;
    this.F = frame(0, 0, 0); // (in real metres: authored × spread)
    this.S = def.spread ?? SPREAD; // the room's spread
    this.s = this.S; // the current frame's: S, or 1 inside k.unscaled
    this.disposed = false;
  }

  // ---------------------------------------------------------- build bracket
  begin() {
    this._m0 = new Set(scene.meshes);
    this._mat0 = new Set(scene.materials);
    this._tex0 = new Set(scene.textures);
    this._tn0 = new Set(scene.transformNodes);
    this._lift = getLift();
    this._xf = currentXF();
    setLift(0);
    captureSolids(this.solids);
    this._applyXF();
  }
  end() {
    this.flush();
    captureSolids(null);
    setLift(this._lift);
    if (this._xf) setXF(this._xf);
    else clearXF();
    // everything the build made — whatever made it — belongs to the room
    this.meshes = scene.meshes.filter((m) => !this._m0.has(m));
    this.materials = scene.materials.filter((m) => !this._mat0.has(m));
    this.allTextures = scene.textures.filter((t) => !this._tex0.has(t));
    this.nodes = scene.transformNodes.filter((n) => !this._tn0.has(n));
    this._m0 = this._mat0 = this._tex0 = this._tn0 = null;
    for (const m of this.meshes) {
      m.layerMask = INSIDE_MASK;
      m.isPickable = false;
    }
    for (const m of this.materials) if (m.maxSimultaneousLights !== undefined) m.maxSimultaneousLights = MAX_LIGHTS;
  }
  // after the first frames have drawn (the shaders are compiled): freeze what never changes
  freezeStatic() {
    for (const m of this.materials) if (!this.live.has(m) && m.freeze) m.freeze();
  }

  // ---------------------------------------------------------- frames
  _applyXF() {
    setXF(makeXF(ORIGIN.x + this.F.x, ORIGIN.z + this.F.z, this.F.yaw));
  }
  // run fn in a frame at (x, z) turned by yaw, inside the current one
  at(x, z, yaw, fn) {
    const prev = this.F;
    const [rx, rz] = rot(prev, x * this.s, z * this.s);
    this.F = frame(rx, rz, prev.yaw + yaw);
    this._applyXF();
    try {
      fn(this);
    } finally {
      this.F = prev;
      this._applyXF();
    }
  }
  // Run fn with the room's spread off: what it builds in the current frame
  // keeps its real size (props, people, puzzle pieces), though the frame
  // itself was placed in the spread room.
  unscaled(fn) {
    const s0 = this.s;
    this.s = 1;
    try {
      fn(this);
    } finally {
      this.s = s0;
    }
  }
  // a point of the current frame in (authored) room metres, and the frame's yaw
  toRoom(lx, lz) {
    const [x, z] = rot(this.F, lx * this.s, lz * this.s);
    return [x / this.S, z / this.S];
  }
  // the same point in real metres from the room's middle (for meshes placed by hand)
  real(lx, lz) {
    return rot(this.F, lx * this.s, lz * this.s);
  }
  get yaw() {
    return this.F.yaw;
  }

  // ---------------------------------------------------------- materials
  // A palette material ("stone", "timber", "flame" …), a colour ("#7a2a2a"),
  // or a colour with options (k.color(hex, { unlit, glow, spec, alpha })).
  mat(key) {
    if (key && key.getClassName) return key; // (already a material)
    if (this.mats.has(key)) return this.mats.get(key);
    if (key[0] === "#") return this.color(key);
    const P = PALETTE[key];
    if (!P) throw new Error(`academy: no material "${key}"`);
    let m;
    if (MAT_OVERRIDES.has(key)) m = MAT_OVERRIDES.get(key)(scene, key);
    else if (P.paint) {
      m = new BABYLON.StandardMaterial(`${this.tag}_${key}`, scene);
      m.diffuseTexture = this.tex(key, 512, P.paint());
      m.specularColor = new C3(0.05, 0.05, 0.05);
    } else m = this._colorMat(`${this.tag}_${key}`, P.color, P);
    m.__tile = P.tile || [1, 1];
    m.backFaceCulling = false;
    if (P.glow) m.__glow = true;
    if (P.live) this.live.add(m);
    this.mats.set(key, m);
    return m;
  }
  color(c, o = {}) {
    const key = c + JSON.stringify(o);
    if (this.mats.has(key)) return this.mats.get(key);
    const m = this._colorMat(`${this.tag}_${c}`, c, o);
    m.__tile = [1, 1];
    m.backFaceCulling = false;
    if (o.glow) m.__glow = true;
    if (o.live) this.live.add(m);
    this.mats.set(key, m);
    return m;
  }
  _colorMat(name, c, o) {
    const m = new BABYLON.StandardMaterial(name, scene);
    const col = hex(c);
    if (o.unlit) {
      m.disableLighting = true;
      m.emissiveColor = col;
    } else {
      m.diffuseColor = col;
      const s = o.spec ?? 0.05;
      m.specularColor = new C3(s, s, s);
      if (o.emissive) m.emissiveColor = hex(o.emissive);
    }
    if (o.alpha !== undefined) m.alpha = o.alpha;
    return m;
  }
  // a canvas texture made (and disposed) with the room
  tex(name, size, paint, h = size, alpha = false) {
    const t = canvasTex(`${this.tag}_${name}_tex`, size, paint, true, h);
    if (alpha) t.hasAlpha = true;
    this.textures.push(t);
    return t;
  }
  // A texture atlas of `cells` paintings (cols × rows), one material: each
  // quad picks its cell with uvOf(i). Portraits, banners and plaques all go
  // through one of these, so a wall of twelve portraits is one draw call.
  atlas(name, painters, { cols = 4, cell = 256, cellH = cell, alpha = false, spec = 0.05, unlit = false } = {}) {
    const key = "atlas:" + name;
    if (this.mats.has(key)) return this.mats.get(key);
    const rows = Math.ceil(painters.length / cols);
    const W = cols * cell,
      H = rows * cellH;
    const t = this.tex(name, W, (ctx) => {
      ctx.clearRect(0, 0, W, H);
      painters.forEach((p, i) => {
        ctx.save();
        ctx.translate((i % cols) * cell, Math.floor(i / cols) * cellH);
        ctx.beginPath();
        ctx.rect(0, 0, cell, cellH);
        ctx.clip();
        p(ctx, cell, cellH);
        ctx.restore();
      });
    }, H, alpha);
    t.wrapU = t.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
    const m = new BABYLON.StandardMaterial(`${this.tag}_${name}`, scene);
    if (unlit) {
      m.disableLighting = true;
      m.emissiveTexture = t;
    } else m.diffuseTexture = t;
    if (alpha) m.diffuseTexture && (m.diffuseTexture.hasAlpha = true);
    m.specularColor = new C3(spec, spec, spec);
    m.backFaceCulling = false;
    const e = 0.5 / cell; // (inset: no bleeding from the next cell)
    m.uvOf = (i) => {
      const c = i % cols,
        r = Math.floor(i / cols);
      return [c / cols + e, 1 - (r + 1) / rows + e, (c + 1) / cols - e, 1 - r / rows - e];
    };
    m.__tile = [1, 1];
    this.mats.set(key, m);
    return m;
  }

  // A material from a painter (rugs, glyph discs …), cached by key.
  paintMat(key, paint, { size = 256, h = size, alpha = false, tile = [1, 1], spec = 0.05, unlit = false } = {}) {
    if (this.mats.has(key)) return this.mats.get(key);
    const t = this.tex(key.replace(/\W/g, "_"), size, paint, h, alpha);
    const m = new BABYLON.StandardMaterial(`${this.tag}_${key}`, scene);
    if (unlit) {
      m.disableLighting = true;
      m.emissiveTexture = t;
    } else m.diffuseTexture = t;
    m.specularColor = new C3(spec, spec, spec);
    m.backFaceCulling = false;
    m.__tile = tile;
    this.mats.set(key, m);
    return m;
  }
  // Ask for a painting in a shared atlas (portraits, banners, plaques): emit
  // runs once the room's props are all placed, back in the frame it was
  // asked from, with the atlas material and the cell's uv rectangle.
  atlasQuad(atlasName, painter, emit, opts = {}) {
    const q = (this._atlasQ ||= new Map());
    if (!q.has(atlasName)) q.set(atlasName, { opts, items: [] });
    q.get(atlasName).items.push({ painter, emit, F: this.F, s: this.s });
  }
  flushAtlases() {
    if (!this._atlasQ) return;
    for (const [name, { opts, items }] of this._atlasQ) {
      const m = this.atlas(name, items.map((i) => i.painter), opts);
      items.forEach((it, i) => this.inFrame(it.F, () => it.emit(m, m.uvOf(i)), it.s));
    }
    this._atlasQ = null;
  }
  inFrame(F, fn, s = this.s) {
    const prev = this.F,
      s0 = this.s;
    this.F = F;
    this.s = s;
    this._applyXF();
    try {
      fn(this);
    } finally {
      this.F = prev;
      this.s = s0;
      this._applyXF();
    }
  }

  // ---------------------------------------------------------- merged geometry
  acc(matKey) {
    const m = this.mat(matKey);
    let a = this.accs.get(m);
    if (!a) {
      const [tw, th] = m.__tile || [1, 1];
      a = { name: `${this.tag}_${m.name}`, mat: m, tw, th, pos: [], nrm: [], uv: [], idx: [], feat: 0, glow: !!m.__glow };
      this.accs.set(m, a);
    }
    return a;
  }
  // A box in the current frame. o.solid: also a collider (o.walkOver: a stair
  // tread — stood on, never pushed out of); o.skip: faces to leave out
  // ("-y", "+z" …: ones nobody can see). → the collider, if any.
  box(x0, y0, z0, x1, y1, z1, matKey, o = {}) {
    const a = this.acc(matKey);
    const skip = o.skip;
    const k = this.s;
    x0 *= k;
    x1 *= k;
    z0 *= k;
    z1 *= k;
    addBox(x0, y0, z0, x1, y1, z1, skip ? (d) => (skip.includes(d) ? null : a) : a);
    if (!o.solid) return null;
    const s = addSolid(x0, y0, z0, x1, y1, z1);
    if (o.walkOver) s.walkOver = true;
    return s;
  }
  // a collider only (current frame)
  solid(x0, y0, z0, x1, y1, z1, walkOver = false) {
    const k = this.s;
    const s = addSolid(x0 * k, y0, z0 * k, x1 * k, y1, z1 * k);
    if (walkOver) s.walkOver = true;
    return s;
  }
  // a collider made after the build (a gate closing): still the room's
  solidLater(x0, y0, z0, x1, y1, z1) {
    const prev = currentXF();
    captureSolids(this.solids);
    this._applyXF();
    const k = this.s;
    const s = addSolid(x0 * k, y0, z0 * k, x1 * k, y1, z1 * k);
    captureSolids(null);
    if (prev) setXF(prev);
    else clearXF();
    return s;
  }
  // A convex polygon (current frame), facing away from `ref`. uvs: one [u, v]
  // per point, or a function of the point; default: planar, by the face's
  // main axis, in the material's tile size.
  poly(pts, ref, matKey, uvs) {
    const a = this.acc(matKey);
    const k = this.s;
    if (k !== 1) {
      pts = pts.map((p) => [p[0] * k, p[1], p[2] * k]);
      ref = [ref[0] * k, ref[1], ref[2] * k];
    }
    let fn = uvs;
    if (Array.isArray(uvs)) {
      let i = 0;
      fn = () => uvs[i++];
    } else if (fn) {
      // (a builder's own uv function sees its points as it wrote them)
      if (k !== 1) fn = (p) => uvs([p[0] / k, p[1], p[2] / k]);
    } else {
      const e1 = [pts[1][0] - pts[0][0], pts[1][1] - pts[0][1], pts[1][2] - pts[0][2]];
      const e2 = [pts[2][0] - pts[0][0], pts[2][1] - pts[0][1], pts[2][2] - pts[0][2]];
      const n = [Math.abs(e1[1] * e2[2] - e1[2] * e2[1]), Math.abs(e1[2] * e2[0] - e1[0] * e2[2]), Math.abs(e1[0] * e2[1] - e1[1] * e2[0])];
      const ax = n[0] >= n[1] && n[0] >= n[2] ? 0 : n[1] >= n[2] ? 1 : 2;
      fn = ax === 0 ? (p) => [p[2] / a.tw, p[1] / a.th] : ax === 1 ? (p) => [p[0] / a.tw, p[2] / a.th] : (p) => [p[0] / a.tw, p[1] / a.th];
    }
    addPoly(a, pts, ref, fn);
  }
  // An upright quad in the current frame's x-y plane at depth z, facing -z
  // (toward the viewer when the frame's +z points into the wall). uv: [u0, v0, u1, v1].
  quad(cx, cy, z, w, h, matKey, uv = [0, 0, 1, 1]) {
    const [u0, v0, u1, v1] = uv;
    this.poly(
      [[cx - w / 2, cy - h / 2, z], [cx + w / 2, cy - h / 2, z], [cx + w / 2, cy + h / 2, z], [cx - w / 2, cy + h / 2, z]],
      [cx, cy, z + 1],
      matKey,
      [[u0, v0], [u1, v0], [u1, v1], [u0, v1]],
    );
  }
  // A flat horizontal quad (rugs, light pools on the floor), facing up.
  flat(x0, z0, x1, z1, y, matKey, uv = [0, 0, 1, 1]) {
    const [u0, v0, u1, v1] = uv;
    this.poly([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [(x0 + x1) / 2, y - 1, (z0 + z1) / 2], matKey, [[u0, v0], [u1, v0], [u1, v1], [u0, v1]]);
  }

  // ---------------------------------------------------------- "baked" light
  // A soft pool of light painted on a surface (additive, unlit): torches that
  // are not real lights still light the wall round them. Facing: "up" (on the
  // floor) or "wall" (an upright pool on the frame's z plane, facing -z).
  poolMat(color) {
    const key = "pool" + color;
    if (this.mats.has(key)) return this.mats.get(key);
    const t = this.tex("pool" + color.slice(1), 128, (ctx, w, h) => {
      ART.lightPool(ctx, w, h);
      ctx.globalCompositeOperation = "source-in";
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, w, h);
    }, 128, true);
    t.wrapU = t.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
    const m = new BABYLON.StandardMaterial(`${this.tag}_pool`, scene);
    m.disableLighting = true;
    m.emissiveTexture = t;
    m.opacityTexture = t;
    m.alphaMode = BABYLON.Engine.ALPHA_ADD;
    m.disableDepthWrite = true;
    m.backFaceCulling = false;
    m.alpha = 0.55;
    m.__tile = [1, 1];
    this.mats.set(key, m);
    return m;
  }
  pool(x, y, z, r, color = "#ffb060", facing = "up") {
    const m = this.poolMat(color);
    if (facing === "up") this.flat(x - r, z - r, x + r, z + r, y + 0.02, m);
    else this.quad(x, y, z - 0.03, 2 * r, 2 * r, m);
  }
  // A light shaft from a window: an additive vertical ribbon leaning into the room.
  shaftMat(color = "#fff1d0") {
    const key = "shaft" + color;
    if (this.mats.has(key)) return this.mats.get(key);
    const t = this.tex("shaft" + color.slice(1), 64, (ctx, w, h) => {
      ART.shaft(ctx, w, h);
      ctx.globalCompositeOperation = "source-in";
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, w, h);
    }, 128, true);
    t.wrapU = t.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
    const m = new BABYLON.StandardMaterial(`${this.tag}_shaft`, scene);
    m.disableLighting = true;
    m.emissiveTexture = t;
    m.opacityTexture = t;
    m.alphaMode = BABYLON.Engine.ALPHA_ADD;
    m.disableDepthWrite = true;
    m.backFaceCulling = false;
    m.alpha = 0.22;
    m.__tile = [1, 1];
    this.mats.set(key, m);
    return m;
  }

  // ---------------------------------------------------------- instanced templates
  // k.template(name, (T) => { T.box(...); T.cyl(...); }) — built once per room.
  // Parts are baked into vertex colours: a template is one lit mesh (one draw
  // call for every copy) plus, if any part glows (o.glow), one unlit glowing
  // mesh. Copies are thin instances (k.inst): no scene meshes per copy.
  template(name, build) {
    if (this.tpls.has(name)) return this.tpls.get(name);
    const lit = [],
      glo = [];
    const add = (mesh, color, o = {}) => {
      if (o.at) mesh.position.set(o.at[0], o.at[1], o.at[2]);
      if (o.rot) mesh.rotation.set(o.rot[0], o.rot[1], o.rot[2]);
      if (o.scale) mesh.scaling.set(o.scale[0], o.scale[1], o.scale[2]);
      mesh.bakeCurrentTransformIntoVertices();
      const c = hex(color),
        n = mesh.getTotalVertices(),
        cols = new Float32Array(n * 4);
      const jit = o.jitter || 0;
      for (let i = 0; i < n; i++) {
        const k = 1 + (jit ? (((i * 7919) % 13) / 13 - 0.5) * jit : 0);
        cols[i * 4] = c.r * k;
        cols[i * 4 + 1] = c.g * k;
        cols[i * 4 + 2] = c.b * k;
        cols[i * 4 + 3] = 1;
      }
      mesh.setVerticesData(BABYLON.VertexBuffer.ColorKind, cols);
      (o.glow ? glo : lit).push(mesh);
      return mesh;
    };
    const MB = BABYLON.MeshBuilder;
    const T = {
      // box from corners
      box: (x0, y0, z0, x1, y1, z1, color, o = {}) =>
        add(MB.CreateBox("p", { width: x1 - x0, height: y1 - y0, depth: z1 - z0 }, scene), color, { ...o, at: [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2] }),
      // cylinder standing on (x, y, z): h tall, d (or dTop/dBot) across, n sides
      // (o.center: centred on (x, y, z) instead — for one lying down, o.rot)
      cyl: (x, y, z, h, d, color, o = {}) =>
        add(MB.CreateCylinder("p", { height: h, diameterTop: o.dTop ?? d, diameterBottom: o.dBot ?? d, tessellation: o.n || 10 }, scene), color, { ...o, at: [x, o.center ? y : y + h / 2, z] }),
      sphere: (x, y, z, d, color, o = {}) =>
        add(MB.CreateSphere("p", { diameter: d, segments: o.seg || 6, slice: o.slice }, scene), color, { ...o, at: [x, y, z] }),
      torus: (x, y, z, d, t, color, o = {}) => add(MB.CreateTorus("p", { diameter: d, thickness: t, tessellation: o.n || 12 }, scene), color, { ...o, at: [x, y, z] }),
      // any mesh (positioned already)
      mesh: (mesh, color, o = {}) => add(mesh, color, o),
    };
    build(T);
    const merge = (list) => (list.length ? (list.length === 1 ? list[0] : BABYLON.Mesh.MergeMeshes(list, true, true, undefined, false, false)) : null);
    const tpl = { name, lit: merge(lit), glow: merge(glo), mats: [] };
    if (tpl.lit) {
      tpl.lit.name = `${this.tag}_${name}`;
      tpl.lit.material = this.vcMat(false);
    }
    if (tpl.glow) {
      tpl.glow.name = `${this.tag}_${name}_glow`;
      tpl.glow.material = this.vcMat(true);
    }
    for (const m of [tpl.lit, tpl.glow]) if (m) m.setEnabled(false);
    this.tpls.set(name, tpl);
    return tpl;
  }
  // the room's vertex-colour materials: lit, and glowing (flames, lantern
  // cores — they flicker together: k.flameK)
  vcMat(glowing) {
    const key = glowing ? "vcGlow" : "vcLit";
    if (this.mats.has(key)) return this.mats.get(key);
    const m = new BABYLON.StandardMaterial(`${this.tag}_${key}`, scene);
    m.diffuseColor = new C3(1, 1, 1);
    m.specularColor = new C3(0.06, 0.06, 0.06);
    if (glowing) {
      m.disableLighting = true;
      m.emissiveColor = new C3(1, 1, 1);
      this.live.add(m);
    }
    m.backFaceCulling = false;
    this.mats.set(key, m);
    return m;
  }
  // A copy of a template at (x, y, z) of the current frame, turned by yaw;
  // scale: a number or [sx, sy, sz].
  inst(tpl, x, y, z, yaw = 0, scale = 1) {
    const [rx, rz] = this.real(x, z);
    const s = typeof scale === "number" ? [scale, scale, scale] : scale;
    const k = this.s; // (a horizontal stretch commutes with the yaw)
    const M = BABYLON.Matrix.Compose(new V3(s[0] * k, s[1], s[2] * k), BABYLON.Quaternion.RotationYawPitchRoll(this.F.yaw + yaw, 0, 0), new V3(rx, y, rz));
    (tpl.m || (tpl.m = [])).push(M);
    return tpl.m.length - 1;
  }
  // An animated piece (a lever's handle, a gate, a bell): its own mesh(es),
  // built like a template, placed at (x, y, z) of the current frame with its
  // pivot at its local origin. → a TransformNode to move / turn.
  part(name, build, x, y, z, yaw = 0) {
    const tpl = this.template(`${name}#${this.dynMeshes.length}`, build);
    const node = new BABYLON.TransformNode(`${this.tag}_${name}`, scene);
    const [rx, rz] = this.real(x, z);
    node.position.set(rx, y, rz);
    node.rotation.y = this.F.yaw + yaw;
    if (this.s !== 1) node.scaling.set(this.s, 1, this.s);
    for (const m of [tpl.lit, tpl.glow]) {
      if (!m) continue;
      m.setEnabled(true);
      m.parent = node;
      if (m === tpl.glow) this.glowMeshes.push(m);
    }
    tpl.dynamic = true;
    this.dynMeshes.push(node);
    return node;
  }

  // ---------------------------------------------------------- lights
  // The room's fill: a hemispheric light (sky colour above, ground colour below).
  fill({ color = "#5a4a3a", ground = "#1a1410", intensity = 0.5, dir = [0.1, 1, 0.2] } = {}) {
    const l = new BABYLON.HemisphericLight(`${this.tag}_fill`, new V3(...dir), scene);
    l.diffuse = hex(color);
    l.groundColor = hex(ground);
    l.specular = new C3(0, 0, 0);
    l.intensity = intensity;
    l.includeOnlyWithLayerMask = INSIDE_MASK;
    this.lights.push(l);
    return l;
  }
  // A point light (room metres) — at most LIGHT_BUDGET per room; past that it
  // is refused (null) and the caller's emissive / pool stands in.
  light({ at, color = "#ffaa55", intensity = 1.2, range = 16, flicker = 0 }) {
    const budget = this.def.theme?.lightBudget ?? LIGHT_BUDGET;
    if (this.pointLights >= budget) {
      console.warn(`academy/${this.id}: light budget (${budget}) spent — light at ${at} skipped`);
      return null;
    }
    this.pointLights++;
    const l = new BABYLON.PointLight(`${this.tag}_light${this.pointLights}`, new V3(at[0] * this.S, at[1], at[2] * this.S), scene);
    l.diffuse = hex(color);
    l.specular = hex(color).scale(0.3);
    l.intensity = intensity;
    l.range = range * this.S;
    l.includeOnlyWithLayerMask = INSIDE_MASK;
    this.lights.push(l);
    if (flicker) this.flicker.push({ l, base: intensity, k: flicker, ph: Math.random() * 10 });
    return l;
  }

  // ---------------------------------------------------------- things made after the build
  // A node (and everything under it) made after the build is the room's too.
  own(node) {
    const list = [node, ...node.getDescendants(false)];
    for (const n of list) {
      if (n.getClassName && n instanceof BABYLON.AbstractMesh) {
        n.layerMask = INSIDE_MASK;
        n.isPickable = false;
        (this.meshes ||= []).push(n);
        const m = n.material;
        if (m && m.maxSimultaneousLights !== undefined) m.maxSimultaneousLights = MAX_LIGHTS;
      } else (this.nodes ||= []).push(n);
    }
    if (this.disposed) for (const n of list) if (!n.isDisposed()) n.dispose(false, false);
  }
  // Run an async loader (a GLB import); the materials and textures it makes
  // become the room's. → its result (a promise).
  async adopt(fn) {
    const mat0 = new Set(scene.materials),
      tex0 = new Set(scene.textures);
    const out = await fn();
    const mats = scene.materials.filter((m) => !mat0.has(m)),
      texs = scene.textures.filter((t) => !tex0.has(t));
    for (const m of mats) if (m.maxSimultaneousLights !== undefined) m.maxSimultaneousLights = MAX_LIGHTS;
    if (out && out.getDescendants) this.own(out);
    if (this.disposed) {
      for (const m of mats) m.dispose(false, false);
      for (const t of texs) t.dispose();
      return null;
    }
    (this.materials ||= []).push(...mats);
    (this.allTextures ||= []).push(...texs);
    return out;
  }

  // ---------------------------------------------------------- updates
  onUpdate(fn) {
    this.updates.push(fn);
    return fn;
  }
  // hand over an unsubscribe function (called on dispose)
  track(unsub) {
    this.unsubs.push(unsub);
  }
  // t: 0 → 1 over dur seconds, eased; → a promise
  tween(dur, fn, ease = (t) => t * t * (3 - 2 * t)) {
    return new Promise((res) => {
      let t = 0;
      const u = (dt) => {
        t = Math.min(1, t + dt / dur);
        fn(ease(t));
        if (t >= 1) {
          const i = this.updates.indexOf(u);
          if (i >= 0) this.updates.splice(i, 1);
          res();
        }
      };
      this.updates.push(u);
    });
  }
  update(dt, time) {
    for (const f of this.flicker) {
      const n = Math.sin(time * 7.3 + f.ph) * 0.5 + Math.sin(time * 13.1 + f.ph * 2) * 0.3 + Math.sin(time * 23.7 + f.ph) * 0.2;
      f.l.intensity = f.base * (1 + n * f.k);
    }
    const g = this.mats.get("vcGlow"),
      fl = this.mats.get("flame");
    const k = 0.92 + 0.08 * Math.sin(time * 11) * Math.sin(time * 4.7 + 1);
    if (g) g.emissiveColor.set(k, k, k);
    if (fl) {
      const c = (this._flameC ||= hex(PALETTE.flame.color));
      fl.emissiveColor.set(c.r * k, c.g * k, c.b * k);
    }
    for (const f of this.updates.slice()) f(dt, time);
  }

  // ---------------------------------------------------------- finishing
  flush() {
    // merged geometry → one mesh per material, built round (0, 0)
    for (const a of this.accs.values()) {
      if (!a.pos.length) continue;
      const P = new Float32Array(a.pos);
      for (let i = 0; i < P.length; i += 3) {
        P[i] -= ORIGIN.x;
        P[i + 2] -= ORIGIN.z;
      }
      const mesh = new BABYLON.Mesh(a.name, scene);
      const vd = new BABYLON.VertexData();
      vd.positions = P;
      vd.normals = new Float32Array(a.nrm);
      vd.uvs = new Float32Array(a.uv);
      vd.indices = P.length / 3 < 65535 ? new Uint16Array(a.idx) : new Uint32Array(a.idx);
      new BABYLON.Geometry(BABYLON.Geometry.RandomId(), scene, vd, false, mesh);
      mesh.material = a.mat;
      mesh.freezeWorldMatrix();
      mesh.doNotSyncBoundingInfo = true;
      if (a.glow) this.glowMeshes.push(mesh);
      // (far scenery: never pre-culled by the fog distance, see engine.js)
      if (a.mat.__always) mesh.alwaysSelectAsActiveMesh = true;
      // transparent additive bits draw after the rest
      if (a.mat.alphaMode === BABYLON.Engine.ALPHA_ADD) mesh.alphaIndex = 10;
      a.pos = a.nrm = a.uv = a.idx = null;
    }
    this.accs.clear();
    // templates → thin instances
    for (const tpl of this.tpls.values()) {
      if (tpl.dynamic) continue;
      const list = tpl.m || [];
      if (!list.length) continue; // (unused: disposed with the room)
      const buf = new Float32Array(list.length * 16);
      list.forEach((M, i) => M.copyToArray(buf, i * 16));
      tpl.buf = buf;
      tpl.count = list.length;
      for (const mesh of [tpl.lit, tpl.glow]) {
        if (!mesh) continue;
        mesh.thinInstanceSetBuffer("matrix", buf, 16, !tpl.animated);
        mesh.thinInstanceRefreshBoundingInfo(false);
        mesh.setEnabled(true);
        if (!tpl.animated) {
          mesh.freezeWorldMatrix();
          mesh.doNotSyncBoundingInfo = true;
        } else mesh.alwaysSelectAsActiveMesh = true;
        if (mesh === tpl.glow) this.glowMeshes.push(mesh);
      }
    }
    for (const m of this.glowMeshes) glow.addIncludedOnlyMesh(m);
  }
  // rewrite an animated template's instance matrices (set tpl.animated = true
  // before the build ends): fill(buf) writes 16 floats per copy
  setMatrices(tpl, fill) {
    if (!tpl.buf) return;
    fill(tpl.buf);
    for (const mesh of [tpl.lit, tpl.glow]) if (mesh) mesh.thinInstanceBufferUpdated("matrix");
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    for (const u of this.unsubs) {
      try {
        u();
      } catch (e) {
        /* already gone */
      }
    }
    this.updates.length = this.flicker.length = 0;
    for (const m of this.glowMeshes) glow.removeIncludedOnlyMesh(m);
    for (const l of this.lights) l.dispose();
    for (const s of this.solids) removeSolid(s);
    for (const m of this.meshes || []) if (!m.isDisposed()) m.dispose(false, false);
    for (const n of this.nodes || []) if (!n.isDisposed()) n.dispose(false, false);
    // (compiled shaders are kept: the next room with the same kinds of
    // material reuses them instead of compiling again)
    for (const m of this.materials || []) m.dispose(false, false);
    for (const t of new Set([...(this.allTextures || []), ...this.textures])) t.dispose();
    this.textures.length = 0;
    this.solids.length = this.lights.length = this.glowMeshes.length = 0;
    this.meshes = this.nodes = this.materials = this.allTextures = null;
    this.tpls.clear();
    this.mats.clear();
  }
}
