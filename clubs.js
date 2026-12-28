// clubs.js — inside Scarlet Row's venues (scarlet.js).
//
// Like the homes (interiors.js), nothing inside exists until you go through
// the door: the room is built out at the interiors' origin, drawn on the
// "inside" layer (so the city isn't drawn at all), and torn down when you
// leave. Two layouts, dressed per venue:
//   • club   — a big dark room: an LED dance floor flashing to the beat, a DJ
//              on a stage under a video wall, lasers, moving-head beams, a
//              mirror ball scattering specks of light over the walls, a long
//              bar, booths, and a crowd dancing.
//   • lounge — a smaller, warmer room: a stage with curtains and a spotlight,
//              tables with lamps, a bar, a waiter. The act on stage is the
//              venue's: a jazz trio, a cabaret singer, or karaoke (a lyrics
//              screen and whoever has the mic).
// The music is sound.js's (house / jazz / pop); the room's light is the
// scene's hemispheric light, retinted (and pulsed to the beat) while you're in.
// Gameplay coordinates are out at the interiors' origin O; meshes are built
// near (0, 0) and main.js shifts the camera for the draw (RENDER_SHIFT).
import { scene, glow, hex, hemi, sun, clamp, litMat, canvasTex, makeXF, makeSolid, captureSolids, removeSolid } from "./engine.js";
import { INSIDE_MASK, RENDER_SHIFT } from "./interiors.js";
import { spawnGoon, removeGoon, animateGoons } from "./people.js";

const O = RENDER_SHIFT;
const MB = BABYLON.MeshBuilder, TN = BABYLON.TransformNode, V3 = BABYLON.Vector3, C3 = BABYLON.Color3;
const BPM = { house: 124, jazz: 116, pop: 100 };

// hooks from main.js: toast(html, ms), sound(name), cash(), addCash(n)
let H = {};
export function initClubs(hooks) {
  H = hooks;
}

let cur = null; // the room you're in
export const inClub = () => cur;
// (its own little random numbers, so a room is laid out the same every visit)
let seed = 1;
const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const RR = (a, b) => a + (b - a) * R();

// ---------------------------------------------------------------- materials (made once)
let K = null;
const neonCache = new Map();
function neon(col, k = 1) {
  const key = col + k;
  if (!neonCache.has(key)) {
    const m = new BABYLON.StandardMaterial("clubNeon" + key, scene);
    m.disableLighting = true;
    m.emissiveColor = hex(col).scale(k);
    m.fogEnabled = false;
    neonCache.set(key, m);
  }
  return neonCache.get(key);
}
const litCache = new Map();
function lit(col, spec = 0.05, em = 0.2) {
  const key = col + spec + em;
  if (!litCache.has(key)) {
    const m = litMat("clubLit" + litCache.size, hex(col), spec);
    m.emissiveColor = hex(col).scale(em);
    litCache.set(key, m);
  }
  return litCache.get(key);
}
// (a texture lit by the room: the emissive colour is added to the light
// before the texture multiplies it, so it lifts the texture, not its blacks)
function texM(name, tex, em = 0.25, spec = 0.05) {
  const m = new BABYLON.StandardMaterial(name, scene);
  m.diffuseTexture = tex;
  m.emissiveColor = new C3(em, em, em);
  m.specularColor = new C3(spec, spec, spec);
  return m;
}
function additive(name, col, tex) {
  const m = new BABYLON.StandardMaterial(name, scene);
  m.disableLighting = true;
  m.emissiveColor = hex(col);
  if (tex) m.opacityTexture = tex;
  m.alphaMode = BABYLON.Engine.ALPHA_ADD;
  m.disableDepthWrite = true;
  m.backFaceCulling = false;
  m.fogEnabled = false;
  return m;
}
function materials() {
  if (K) return K;
  K = {};
  // club walls: dark acoustic panels
  K.panelTex = canvasTex("clubPanels", 256, (c, W) => {
    c.fillStyle = "#17141d";
    c.fillRect(0, 0, W, W);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const g = c.createLinearGradient(0, j * 64, 0, j * 64 + 64);
        g.addColorStop(0, "#221d2b");
        g.addColorStop(1, "#110f16");
        c.fillStyle = g;
        c.fillRect(i * 64 + 3, j * 64 + 3, 58, 58);
      }
  });
  // lounge walls: damask wallpaper
  K.damaskTex = canvasTex("clubDamask", 256, (c, W) => {
    c.fillStyle = "#4a0d17";
    c.fillRect(0, 0, W, W);
    c.fillStyle = "rgba(214,160,70,0.28)";
    for (const [x, y] of [[64, 64], [192, 192], [192, 64], [64, 192]]) {
      const big = (x + y) % 256 === 128;
      c.save();
      c.translate(x, y);
      for (let k = 0; k < 4; k++) {
        c.rotate(Math.PI / 2);
        c.beginPath();
        c.ellipse(0, big ? -26 : -16, big ? 10 : 6, big ? 26 : 15, 0, 0, Math.PI * 2);
        c.fill();
      }
      c.beginPath();
      c.arc(0, 0, big ? 9 : 5, 0, Math.PI * 2);
      c.fill();
      c.restore();
    }
  });
  K.plankTex = canvasTex("clubPlanks", 256, (c, W) => {
    for (let i = 0; i < 8; i++) {
      const l = 22 + ((i * 37) % 11);
      c.fillStyle = `rgb(${l * 2.4},${l * 1.4},${l * 0.9})`;
      c.fillRect(0, i * 32, W, 32);
      c.fillStyle = "rgba(0,0,0,0.45)";
      c.fillRect(0, i * 32, W, 2);
      c.fillRect(((i * 97) % 200) + 20, i * 32, 2, 32);
    }
  });
  // curtains: velvet folds
  K.curtainTex = canvasTex("clubCurtain", 256, (c, W) => {
    const g = c.createLinearGradient(0, 0, W, 0);
    for (let i = 0; i <= 8; i++) {
      g.addColorStop(i / 8, i % 2 ? "#3a0610" : "#9a1428");
    }
    c.fillStyle = g;
    c.fillRect(0, 0, W, W);
    const v = c.createLinearGradient(0, 0, 0, W);
    v.addColorStop(0, "rgba(0,0,0,0.35)");
    v.addColorStop(0.3, "rgba(0,0,0,0)");
    c.fillStyle = v;
    c.fillRect(0, 0, W, W);
  });
  // light beams: bright at the lamp, fading to the floor
  K.coneTex = canvasTex(
    "clubCone",
    64,
    (c, W, Hh) => {
      c.clearRect(0, 0, W, Hh);
      const g = c.createLinearGradient(0, 0, 0, Hh);
      g.addColorStop(0, "rgba(255,255,255,0.5)");
      g.addColorStop(1, "rgba(255,255,255,0.04)");
      c.fillStyle = g;
      c.fillRect(0, 0, W, Hh);
    },
    false,
    128,
  );
  K.coneTex.hasAlpha = true;
  K.coneTex.wrapU = K.coneTex.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
  // haze: a soft blob
  K.hazeTex = canvasTex(
    "clubHaze",
    128,
    (c, W) => {
      c.clearRect(0, 0, W, W);
      for (let i = 0; i < 14; i++) {
        const x = 30 + ((i * 53) % 70), y = 30 + ((i * 29) % 70), r = 22 + ((i * 17) % 24);
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, "rgba(255,255,255,0.22)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        c.fillStyle = g;
        c.fillRect(0, 0, W, W);
      }
    },
    false,
  );
  K.hazeTex.hasAlpha = true;
  K.ballTex = canvasTex("clubBall", 128, (c, W) => {
    for (let i = 0; i < 16; i++)
      for (let j = 0; j < 16; j++) {
        const l = 120 + (((i * 7 + j * 13) % 9) * 15);
        c.fillStyle = `rgb(${l},${l},${l + 10})`;
        c.fillRect(i * 8, j * 8, 7, 7);
      }
  });
  K.speakerTex = canvasTex("clubSpeaker", 128, (c, W) => {
    c.fillStyle = "#0c0c0e";
    c.fillRect(0, 0, W, W);
    for (const [y, r] of [[34, 26], [94, 26]]) {
      c.fillStyle = "#1d1d22";
      c.beginPath();
      c.arc(64, y, r, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = "#33333b";
      c.beginPath();
      c.arc(64, y, r * 0.35, 0, Math.PI * 2);
      c.fill();
    }
  });
  K.panels = texM("clubPanelsM", K.panelTex, 0.2);
  K.damask = texM("clubDamaskM", K.damaskTex, 0.32);
  K.planks = texM("clubPlanksM", K.plankTex, 0.25, 0.15);
  K.curtain = texM("clubCurtainM", K.curtainTex, 0.4);
  K.ball = texM("clubBallM", K.ballTex, 0.5, 0.9);
  K.speaker = texM("clubSpeakerM", K.speakerTex, 0.15);
  K.floor = lit("#0b0a0e", 0.6, 0.05); // (polished: the colours glint off it)
  K.black = lit("#0e0d11", 0.25, 0.08);
  K.steel = lit("#6d717a", 0.7, 0.15);
  K.wood = lit("#3a2216", 0.12, 0.22);
  K.darkWood = lit("#1f130c", 0.15, 0.2);
  K.brass = lit("#b8924a", 0.8, 0.3);
  K.velvet = lit("#6e0f1f", 0.05, 0.3);
  K.leather = lit("#231c22", 0.35, 0.15);
  K.cloth = lit("#e8e0d2", 0.02, 0.35);
  K.white = neon("#ffffff");
  K.hazeCache = new Map();
  return K;
}
function beamMat(col) {
  return additive("clubBeam" + col, col, K.coneTex);
}

// ---------------------------------------------------------------- building helpers
let B = null; // what's being built: { meshes, mats, texs, solids }
function keep(m, o = {}) {
  m.isPickable = false;
  m.layerMask = INSIDE_MASK;
  if (o.glow) glow.addIncludedOnlyMesh(m);
  if (!o.dyn) m.freezeWorldMatrix();
  B.meshes.push(m);
  return m;
}
// a box standing on y (its bottom), centred on (x, z), turned ry; tile: its
// texture repeats every `tile` metres; solid: you can't walk through it
function bx(w, h, d, mat, x, y, z, o = {}) {
  const opts = { width: w, height: h, depth: d };
  if (o.tile) {
    const u = Math.max(w, d) / o.tile, v = (o.flat ? Math.min(w, d) : h) / o.tile;
    opts.faceUV = [0, 1, 2, 3, 4, 5].map(() => new BABYLON.Vector4(0, 0, u, v));
  }
  const m = MB.CreateBox("clubBox", opts, scene);
  m.material = mat;
  m.position.set(x, y + h / 2, z);
  if (o.ry) m.rotation.y = o.ry;
  if (o.parent) m.parent = o.parent;
  keep(m, o);
  if (o.solid) solid(x, z, o.ry || 0, w / 2, d / 2, y, y + h);
  return m;
}
function cyl(dTop, dBot, h, mat, x, y, z, o = {}) {
  const m = MB.CreateCylinder("clubCyl", { diameterTop: dTop, diameterBottom: dBot, height: h, tessellation: o.tess || 16 }, scene);
  m.material = mat;
  m.position.set(x, y + h / 2, z);
  if (o.parent) m.parent = o.parent;
  keep(m, o);
  if (o.solid) solid(x, z, 0, Math.max(dTop, dBot) / 2, Math.max(dTop, dBot) / 2, y, y + h);
  return m;
}
function solid(x, z, ry, hw, hd, y0, y1) {
  return makeSolid(makeXF(O.x + x, O.z + z, ry), -hw, y0, -hd, hw, y1, hd);
}
function plane(w, h, mat, x, y, z, ry, o = {}) {
  const m = MB.CreatePlane("clubPlane", { width: w, height: h, sideOrientation: o.both ? BABYLON.Mesh.DOUBLESIDE : BABYLON.Mesh.FRONTSIDE }, scene);
  m.material = mat;
  m.position.set(x, y, z);
  m.rotation.y = ry;
  if (o.rx) m.rotation.x = o.rx;
  if (o.parent) m.parent = o.parent;
  return keep(m, o);
}
// words in light (a sign on a wall): one-sided, facing along ry
function sign(text, col, w, h, x, y, z, ry, font = "900") {
  const tex = canvasTex(
    "clubSign" + text,
    512,
    (c, W, Hh) => {
      c.clearRect(0, 0, W, Hh);
      let fs = Hh * 0.7;
      c.font = `${font} ${fs}px system-ui, sans-serif`;
      while (c.measureText(text).width > W * 0.92 && fs > 12) c.font = `${font} ${(fs -= 3)}px system-ui, sans-serif`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.shadowColor = col;
      c.shadowBlur = 18;
      c.lineWidth = 7;
      c.strokeStyle = col;
      c.strokeText(text, W / 2, Hh / 2);
      c.fillStyle = "#fffafc";
      c.shadowBlur = 8;
      c.fillText(text, W / 2, Hh / 2);
    },
    true,
    Math.round((512 * h) / w),
  );
  tex.hasAlpha = true;
  const m = new BABYLON.StandardMaterial("clubSignM", scene);
  m.disableLighting = true;
  m.emissiveTexture = tex;
  m.opacityTexture = tex;
  m.fogEnabled = false;
  B.mats.push(m);
  B.texs.push(tex);
  return plane(w, h, m, x, y, z, ry, { glow: true });
}
function dynTex(name, w, h, nearest = false) {
  const t = new BABYLON.DynamicTexture(name, { width: w, height: h }, scene, false, nearest ? BABYLON.Texture.NEAREST_SAMPLINGMODE : BABYLON.Texture.TRILINEAR_SAMPLINGMODE);
  B.texs.push(t);
  return t;
}
function screenMat(name, tex) {
  const m = new BABYLON.StandardMaterial(name, scene);
  m.disableLighting = true;
  m.emissiveTexture = tex;
  m.diffuseColor = new C3(0, 0, 0);
  m.fogEnabled = false;
  B.mats.push(m);
  return m;
}

// ---------------------------------------------------------------- people
const LOOKS = [
  { shirt: "#e8336f", sleeve: "#e8336f", skin: "#e0b08c", hair: "#1a1a1a", pants: "#16161c", build: 0.92, longHair: true },
  { shirt: "#1b1b1f", sleeve: "#1b1b1f", skin: "#8d5a3c", hair: "#111111", pants: "#2c3e7a", build: 1.05 },
  { shirt: "#2fd3ff", sleeve: "#2fd3ff", skin: "#c08462", hair: "#3a2414", pants: "#222222", build: 1.0 },
  { shirt: "#f4f4f4", sleeve: "#f4f4f4", skin: "#e8c4a0", hair: "#d8b25a", pants: "#3a2a4a", build: 0.95, longHair: true },
  { shirt: "#ffcf2f", sleeve: "#1b1b1f", skin: "#6b4430", hair: "#0d0d0d", pants: "#1b1b1f", build: 1.0 },
  { shirt: "#7a3bff", sleeve: "#7a3bff", skin: "#d9a17a", hair: "#7a2a1a", pants: "#202020", build: 0.9, longHair: true },
  { shirt: "#c41e3a", sleeve: "#c41e3a", skin: "#f0cfb2", hair: "#2a1c12", pants: "#c41e3a", build: 0.88, longHair: true },
  { shirt: "#3a3f4a", sleeve: "#3a3f4a", skin: "#a8724f", hair: "#1a1a1a", pants: "#2a2d35", build: 1.08, beard: true },
  { shirt: "#14805e", sleeve: "#14805e", skin: "#7a5038", hair: "#0d0d0d", pants: "#1d1f24", build: 0.98 },
  { shirt: "#f08a24", sleeve: "#f08a24", skin: "#e3bc98", hair: "#b8863a", pants: "#24324a", build: 0.94, longHair: true },
];
const STAFF = {
  bartender: { shirt: "#f2efe8", sleeve: "#f2efe8", skin: "#c99772", hair: "#1a1a1a", pants: "#141416", build: 1.0 },
  dj: { shirt: "#101014", sleeve: "#101014", skin: "#8d5a3c", hair: "#0d0d0d", pants: "#101014", build: 1.02 },
  security: { shirt: "#0f0f12", sleeve: "#0f0f12", skin: "#7a5038", hair: "#0d0d0d", pants: "#0f0f12", build: 1.25, bald: true },
  suit: { shirt: "#24242c", sleeve: "#24242c", skin: "#a8724f", hair: "#1a1a1a", pants: "#24242c", build: 1.02 },
  suit2: { shirt: "#3b2a1e", sleeve: "#3b2a1e", skin: "#e0b08c", hair: "#8a8a8a", pants: "#2a1f17", build: 1.0, beard: true },
  singer: { shirt: "#b3122e", sleeve: "#e0b08c", skin: "#e0b08c", hair: "#0d0d0d", pants: "#b3122e", build: 0.86, longHair: true },
  sparkle: { shirt: "#d8b04a", sleeve: "#d8b04a", skin: "#c08462", hair: "#3a2414", pants: "#14141a", build: 0.86, longHair: true },
  waiter: { shirt: "#f2efe8", sleeve: "#f2efe8", skin: "#e8c4a0", hair: "#5a3a22", pants: "#141416", build: 0.96 },
};
const boosted = new Set();
// someone in the room: (x, z) local, standing on y; what they're doing
function person(x, z, y, heading, look, key, state = "work", pose = "drink") {
  const p = spawnGoon(x, z, { key, look, heading });
  p.gun.setEnabled(false);
  p.eventPed = true;
  p.yOff = y;
  p.state = state;
  p.pose = pose;
  p.speed = 0;
  p.heading = heading;
  p.phase = R() * 10;
  p.beatOff = R() * 0.6;
  for (const m of p.root.getChildMeshes(false)) m.layerMask = INSIDE_MASK;
  // (the room is dim: their clothes catch a little of the light)
  if (!boosted.has(key)) {
    boosted.add(key);
    for (const part of ["Skin", "Hair", "Shirt", "Sleeve", "Pants"]) {
      const m = scene.getMaterialByName("goon_" + key + part);
      if (m) m.emissiveColor = m.diffuseColor.scale(0.32);
    }
  }
  cur.people.push(p);
  return p;
}
let lookN = 0;
function guest(x, z, y, heading, pose, state = "work") {
  const n = lookN++ % LOOKS.length;
  return person(x, z, y, heading, LOOKS[n], "clubGuest" + n, state, pose);
}
const staff = (x, z, y, heading, who, pose, state = "work") => person(x, z, y, heading, STAFF[who], "club_" + who, state, pose);
// sitting on a seat of height hs (the hips on the seat)
const seated = (x, z, hs, heading) => guest(x, z, hs - 0.86, heading, "sit");

// ---------------------------------------------------------------- the room
// enter: build the venue's room; returns where you stand (gameplay frame)
export function enterClub(v) {
  if (cur) leaveClub();
  materials();
  B = { meshes: [], mats: [], texs: [] };
  const solids = [];
  captureSolids(solids);
  seed = 7919 + v.id * 104729;
  lookN = v.id * 3;
  cur = { v, people: [], solids, tick: [], spots: [], light: { i: 0.5, d: new C3(1, 1, 1), g: new C3(0.2, 0.2, 0.2) }, hype: 0, t: 0, tipped: false };
  if (v.kind === "club") buildClub(v);
  else buildLounge(v);
  captureSolids(null);
  cur.meshes = B.meshes;
  cur.mats = B.mats;
  cur.texs = B.texs;
  B = null;
  return { x: O.x + 0, y: 0, z: O.z + 2.4, yaw: 0 };
}
export function leaveClub() {
  if (!cur) return;
  // (the room first: some of it — a horn, a double bass — is held by people)
  for (const m of cur.meshes) {
    if (m.getClassName() !== "TransformNode") glow.removeIncludedOnlyMesh(m);
    m.dispose(true, false);
  }
  for (const p of cur.people) removeGoon(p);
  for (const m of cur.mats) m.dispose(false, false);
  for (const t of cur.texs) t.dispose();
  for (const s of cur.solids) removeSolid(s);
  cur = null;
}

// four walls, floor and ceiling (the door in the near wall, at x = 0)
function shell(W, D, Ht, wallMat, floorMat, tile) {
  bx(W + 2, 0.5, D + 2, floorMat, 0, -0.5, D / 2, { solid: true, tile: floorMat === K.planks ? 2.2 : 0, flat: true });
  bx(W + 2, 0.3, D + 2, K.black, 0, Ht, D / 2, { solid: true });
  bx(0.5, Ht, D, wallMat, -W / 2 - 0.25, 0, D / 2, { solid: true, tile });
  bx(0.5, Ht, D, wallMat, W / 2 + 0.25, 0, D / 2, { solid: true, tile });
  bx(W + 1, Ht, 0.5, wallMat, 0, 0, -0.25, { solid: true, tile });
  bx(W + 1, Ht, 0.5, wallMat, 0, 0, D + 0.25, { solid: true, tile });
  // the way out: double doors, an exit sign
  bx(2.4, 2.6, 0.08, K.leather, 0, 0, 0.04);
  bx(0.06, 2.4, 0.06, K.steel, -0.08, 0.1, 0.1);
  bx(0.06, 2.4, 0.06, K.steel, 0.08, 0.1, 0.1);
  bx(1.8, 0.06, 0.06, K.steel, 0, 1.05, 0.12);
  sign("EXIT", "#33ff77", 1.1, 0.4, 0, 3.0, 0.06, Math.PI);
  cur.spots.push({ kind: "exit", x: 0, z: 0.9, r: 1.5 });
}
// a bar along the left wall: counter front at x = xf, from z0 to z1
function bar(W, xf, z0, z1, col, theme) {
  const xw = -W / 2;
  const len = z1 - z0, zc = (z0 + z1) / 2;
  bx(0.75, 1.08, len, theme === "club" ? K.black : K.darkWood, xf - 0.38, 0, zc, { solid: true });
  bx(0.95, 0.06, len + 0.1, theme === "club" ? K.steel : K.brass, xf - 0.42, 1.08, zc);
  bx(0.04, 0.05, len, neon(col), xf + 0.02, 0.08, zc, { glow: true }); // (a strip of light at the foot)
  if (theme !== "club") bx(0.05, 0.05, len, K.brass, xf + 0.1, 0.22, zc); // the foot rail
  // the back bar: shelves of bottles in front of a lit panel
  const bk = xw + 0.25;
  bx(0.5, 0.95, len, K.black, bk + 0.25, 0, zc, { solid: true });
  plane(len - 0.4, 1.9, neon(col, theme === "club" ? 0.45 : 0.22), bk + 0.02, 2.15, zc, -Math.PI / 2);
  for (const y of [1.35, 1.95, 2.55]) bx(0.32, 0.04, len - 0.6, K.steel, bk + 0.18, y, zc);
  const bcols = ["#7cd65a", "#d8a64a", "#e8e8f0", "#c23a3a", "#5aa8d8"];
  for (const [ci, col2] of bcols.entries()) {
    const b = MB.CreateCylinder("clubBottle", { diameterTop: 0.03, diameterBottom: 0.085, height: 0.32, tessellation: 7 }, scene);
    const m = new BABYLON.StandardMaterial("clubBottleM", scene);
    m.diffuseColor = hex(col2).scale(0.5);
    m.emissiveColor = hex(col2).scale(0.55);
    m.specularColor = new C3(0.9, 0.9, 0.9);
    m.alpha = 0.85;
    b.material = m;
    B.mats.push(m);
    const list = [];
    for (const y of [1.39, 1.99, 2.59])
      for (let z = z0 + 0.5 + ci * 0.19; z < z1 - 0.4; z += 0.95 + ((ci * 7 + y * 10) % 3) * 0.12)
        list.push(BABYLON.Matrix.Translation(bk + 0.18 + ((z * 13) % 0.1), y + 0.15, z));
    b.thinInstanceAdd(list);
    keep(b);
  }
  cur.spots.push({ kind: "bar", x0: xf, x1: xf + 1.4, z0, z1 });
}
// stools in front of the bar, someone on some of them
function stools(xf, z0, z1, every, hs, sitN) {
  let n = 0;
  for (let z = z0 + 0.7; z < z1 - 0.4; z += every) {
    cyl(0.42, 0.42, 0.08, K.leather, xf + 0.45, hs - 0.08, z);
    cyl(0.06, 0.06, hs - 0.08, K.steel, xf + 0.45, 0, z);
    if (n++ % 2 === 0 && sitN-- > 0) seated(xf + 0.62, z, hs, -Math.PI / 2);
  }
}

// ---------------------------------------------------------------- the club
function buildClub(v) {
  const W = 24, D = 30, Ht = 7.2;
  cur.kind = "club";
  cur.style = "house";
  cur.dims = { W, D, Ht };
  shell(W, D, Ht, K.panels, K.floor, 3);
  const col = v.col, col2 = v.col2;
  // neon strips up the walls
  for (let z = 4; z < D - 6; z += 4) {
    bx(0.05, 4.6, 0.06, neon(z % 8 ? col : col2), -W / 2 + 0.03, 0.9, z, { glow: true });
    bx(0.05, 4.6, 0.06, neon(z % 8 ? col2 : col), W / 2 - 0.03, 0.9, z, { glow: true });
  }
  bx(W - 1, 0.06, 0.06, neon(col), 0, Ht - 0.4, 0.06, { glow: true });
  sign(v.name, col, 7, 1.6, -W / 2 + 0.05, 4.6, 12, -Math.PI / 2);

  // the bar (left wall)
  bar(W, -8.6, 5, 19, col, "club");
  stools(-8.6, 5, 19, 1.1, 0.78, 3);
  staff(-10.4, 9, 0, Math.PI / 2, "bartender", "serve");
  const bt2 = staff(-10.4, 15, 0, Math.PI / 2, "bartender", "vendor");
  cur.tick.push((dt, t) => {
    bt2.z = 15 + Math.sin(t * 0.21) * 2.6;
    bt2.speed = Math.abs(Math.cos(t * 0.21)) > 0.3 ? 0.55 : 0;
  });
  for (let i = 0; i < 3; i++) guest(-7.6 + R() * 0.3, 12.5 + i * 1.6, 0, -Math.PI / 2 + RR(-0.3, 0.3), i % 2 ? "drink" : "phone");

  // the LED dance floor (raised a step)
  const fx = 1, fz = 15, FS = 12;
  bx(FS + 0.3, 0.14, FS + 0.3, K.black, fx, 0, fz, { solid: true });
  const floorTex = dynTex("clubFloorTex", 64, 64, true);
  const floorM = screenMat("clubFloorM", floorTex);
  const fl = MB.CreateGround("clubFloor", { width: FS, height: FS }, scene);
  fl.material = floorM;
  fl.position.set(fx, 0.145, fz);
  keep(fl);
  cur.floor = { tex: floorTex, last: -1, x: fx, z: fz, S: FS };

  // the stage, the DJ, the video wall, speakers
  const sz0 = 24, sz1 = D;
  bx(18, 1.0, sz1 - sz0, K.black, 1, 0, (sz0 + sz1) / 2, { solid: true });
  bx(18, 0.05, 0.05, neon(col2), 1, 1.0, sz0 + 0.02, { glow: true });
  bx(5, 1.15, 1.1, K.black, 1, 1.0, sz0 + 1.6, { solid: true }); // the DJ's desk
  bx(5.04, 0.05, 1.14, neon(col), 1, 2.12, sz0 + 1.6, { glow: true });
  for (const dx of [-1.4, 1.4]) cyl(0.5, 0.5, 0.04, K.steel, 1 + dx, 2.15, sz0 + 1.6); // decks
  plane(4.6, 0.9, neon(col, 0.7), 1, 1.55, sz0 + 1.03, Math.PI); // the desk's lit front
  const dj = staff(1, sz0 + 2.6, 1.0, Math.PI, "dj", null, "dance");
  dj.danceStyle = 3;
  const wallTex = dynTex("clubWallTex", 256, 96);
  const wallM = screenMat("clubWallM", wallTex);
  plane(16, 6, wallM, 1, 4.3, D - 0.03, 0);
  cur.wall = { tex: wallTex, last: -1, name: v.name, col, col2 };
  for (const sx of [-9.2, 11.2]) {
    bx(2.2, 2.4, 1.6, K.speaker, sx, 0, 26, { solid: true });
    bx(2.2, 2.0, 1.6, K.speaker, sx, 2.4, 26);
  }

  // booths along the right wall
  for (const bz of [5.5, 11, 16.5]) {
    bx(0.7, 0.45, 4.2, K.velvet, W / 2 - 0.45, 0, bz, { solid: true });
    bx(0.25, 0.75, 4.2, K.velvet, W / 2 - 0.13, 0.45, bz);
    bx(2.2, 0.45, 0.6, K.velvet, W / 2 - 1.4, 0, bz - 2.0, { solid: true });
    bx(2.2, 0.45, 0.6, K.velvet, W / 2 - 1.4, 0, bz + 2.0, { solid: true });
    cyl(1.1, 1.1, 0.05, K.black, W / 2 - 1.9, 0.5, bz, { solid: true });
    cyl(0.12, 0.12, 0.5, K.steel, W / 2 - 1.9, 0, bz);
    cyl(0.08, 0.1, 0.14, neon(col2), W / 2 - 1.9, 0.55, bz, { glow: true });
    seated(W / 2 - 0.75, bz - 0.8, 0.45, -Math.PI / 2);
    if (R() < 0.7) seated(W / 2 - 0.75, bz + 0.7, 0.45, -Math.PI / 2);
    if (R() < 0.6) seated(W / 2 - 1.6, bz + 1.85, 0.45, Math.PI);
  }
  // high tables by the entrance
  for (const [tx, tz] of [[-4, 5.5], [5, 5]]) {
    cyl(0.75, 0.75, 0.05, K.steel, tx, 1.08, tz);
    cyl(0.08, 0.08, 1.08, K.steel, tx, 0, tz, { solid: true });
    for (let i = 0; i < 3; i++) {
      const a = i * 2.1 + R();
      guest(tx + Math.sin(a) * 0.65, tz + Math.cos(a) * 0.65, 0, a + Math.PI, R() < 0.5 ? "drink" : "chat", R() < 0.4 ? "chat" : "work");
    }
  }
  staff(2.6, 1.6, 0, 0.3, "security", "lean");

  // the crowd on the floor
  const spots = [];
  for (let i = 0; i < 160 && spots.length < 19; i++) {
    const x = fx + RR(-FS / 2 + 0.7, FS / 2 - 0.7), z = fz + RR(-FS / 2 + 0.7, FS / 2 - 0.7);
    if (spots.every(([a, b]) => Math.hypot(a - x, b - z) > 1.05)) spots.push([x, z]);
  }
  cur.dancers = spots.map(([x, z]) => {
    const p = guest(x, z, 0.14, RR(-0.5, 0.5) + (R() < 0.2 ? Math.PI : 0), null, "dance");
    p.danceStyle = R() < 0.25 ? 1 : R() < 0.5 ? 0 : 2;
    p.baseStyle = p.danceStyle;
    p.beatW = (BPM.house / 60) * Math.PI * 2;
    return p;
  });

  // ceiling: trusses, moving heads, lasers, the mirror ball, haze
  for (const tz of [9, 15, 21]) bx(W - 2, 0.3, 0.3, K.steel, 0, Ht - 1.0, tz);
  cur.heads = [];
  for (const [hx, hz, c] of [[-4, 9, col], [6, 9, col2], [-4, 21, col2], [6, 21, col]]) {
    const pv = new TN("clubHead", scene);
    pv.position.set(hx, Ht - 1.15, hz);
    B.meshes.push(pv);
    bx(0.35, 0.35, 0.35, K.black, 0, -0.2, 0, { parent: pv, dyn: true });
    const cone = MB.CreateCylinder("clubConeM", { height: 6.2, diameterTop: 0.2, diameterBottom: 2.8, tessellation: 16, cap: BABYLON.Mesh.NO_CAP }, scene);
    cone.material = beamMat(c);
    B.mats.push(cone.material);
    cone.parent = pv;
    cone.position.y = -3.3;
    keep(cone, { dyn: true });
    cur.heads.push({ pv, cone, ph: hx * 0.3 + hz * 0.1 });
  }
  cur.lasers = [];
  const lp = new TN("clubLasers", scene);
  lp.position.set(1, 6.3, D - 0.6);
  B.meshes.push(lp);
  for (let i = 0; i < 12; i++) {
    const pv = new TN("clubLaser", scene);
    pv.parent = lp;
    const m = additive("clubLaserM" + i, i % 2 ? col : "#39ff7a");
    B.mats.push(m);
    const b = MB.CreateBox("clubLaserB", { width: 0.04, height: 0.04, depth: 34 }, scene);
    b.material = m;
    b.parent = pv;
    b.position.z = 17;
    keep(b, { dyn: true, glow: true });
    cur.lasers.push({ pv, b, i });
  }
  cur.lasersRoot = lp;
  const ball = MB.CreateSphere("clubBall", { diameter: 0.9, segments: 10 }, scene);
  ball.material = K.ball;
  ball.position.set(fx, Ht - 1.6, fz);
  keep(ball, { dyn: true });
  bx(0.02, 0.8, 0.02, K.steel, fx, Ht - 1.2, fz);
  const speck = MB.CreateSphere("clubSpeck", { diameter: 0.09, segments: 2 }, scene);
  speck.material = neon("#e8e4ff", 0.8);
  const dirs = [];
  for (let i = 0; i < 90; i++) {
    const y = RR(-0.9, 0.35), a = R() * Math.PI * 2, r = Math.sqrt(1 - y * y);
    dirs.push([Math.cos(a) * r, y, Math.sin(a) * r]);
  }
  const sbuf = new Float32Array(dirs.length * 16);
  speck.thinInstanceSetBuffer("matrix", sbuf, 16, false);
  keep(speck, { dyn: true });
  speck.alwaysSelectAsActiveMesh = true;
  cur.ball = { ball, speck, dirs, buf: sbuf, c: [fx, Ht - 1.6, fz] };
  cur.haze = [];
  for (let i = 0; i < 5; i++) {
    const m = additive("clubHazeM" + i, i % 2 ? col : col2, K.hazeTex);
    m.alpha = 0.5;
    B.mats.push(m);
    const p = plane(11, 5, m, fx + RR(-6, 6), RR(2.5, 4.5), RR(8, 22), 0, { dyn: true });
    p.billboardMode = BABYLON.Mesh.BILLBOARDMODE_Y;
    cur.haze.push({ p, m, ph: R() * 6, x0: p.position.x });
  }
  cur.spots.push({ kind: "dj", x: 1, z: sz0 - 0.7, r: 2.2 });
}

// ---------------------------------------------------------------- the lounges
function buildLounge(v) {
  const W = 20, D = 24, Ht = 5;
  const theme = v.theme; // jazz | cabaret | karaoke
  cur.kind = "lounge";
  cur.theme = theme;
  cur.style = theme === "karaoke" ? "pop" : "jazz";
  cur.dims = { W, D, Ht };
  shell(W, D, Ht, K.damask, K.planks, 2.4);
  const col = v.col, col2 = v.col2;
  // wainscot and a picture rail
  for (const [x, z, w, d] of [[-W / 2 + 0.06, D / 2, 0.12, D], [W / 2 - 0.06, D / 2, 0.12, D], [0, D - 0.06, W, 0.12]]) {
    bx(w, 1.1, d, K.darkWood, x, 0, z);
    bx(w + 0.02, 0.06, d + 0.02, K.brass, x, 1.1, z);
  }
  sign(v.name, col, 5.6, 1.2, W / 2 - 0.05, 3.0, 9, Math.PI / 2, "italic 800");
  // the bar
  bar(W, -7.4, 3.5, 13.5, col, "lounge");
  stools(-7.4, 3.5, 13.5, 1.25, 0.78, 3);
  staff(-9.1, 8, 0, Math.PI / 2, "bartender", "serve");
  // the stage
  const sz0 = 17.5;
  bx(14, 0.6, D - sz0, K.darkWood, 0, 0, (sz0 + D) / 2, { solid: true });
  bx(14.02, 0.05, 0.05, K.brass, 0, 0.58, sz0 + 0.02);
  for (let x = -6; x <= 6; x += 1.5) cyl(0.12, 0.16, 0.08, neon("#ffd7a0"), x, 0.6, sz0 + 0.15, { glow: true }); // footlights
  plane(14, Ht - 0.6, K.curtain, 0, 0.6 + (Ht - 0.6) / 2, D - 0.15, 0);
  for (const sx of [-1, 1]) {
    bx(1.6, Ht, 0.5, K.curtain, sx * 7.4, 0, sz0 + 0.5);
    bx(0.25, Ht, 0.25, K.brass, sx * 6.55, 0, sz0 + 0.3);
  }
  bx(15, 0.7, 0.5, K.curtain, 0, Ht - 0.7, sz0 + 0.4);
  // a spotlight on whoever's out front
  const spot = MB.CreateCylinder("clubSpot", { height: Ht - 0.6, diameterTop: 0.3, diameterBottom: 2.4, tessellation: 18, cap: BABYLON.Mesh.NO_CAP }, scene);
  spot.material = beamMat("#ffe6b8");
  B.mats.push(spot.material);
  spot.position.set(0, 0.6 + (Ht - 0.6) / 2, sz0 + 2.6);
  keep(spot, { dyn: true });
  cur.spot = spot;
  const pool = MB.CreateDisc("clubPool", { radius: 1.25, tessellation: 24 }, scene);
  pool.material = additive("clubPoolM", "#6b5a40");
  B.mats.push(pool.material);
  pool.rotation.x = Math.PI / 2;
  pool.position.set(0, 0.62, sz0 + 2.6);
  keep(pool);
  const onStage = (x, z, heading, who, pose, state = "work") => staff(x, z, 0.6, heading, who, pose, state);
  cur.band = [];
  if (theme === "jazz") {
    // horn out front, upright bass, piano
    const sax = onStage(0, sz0 + 2.6, Math.PI, "suit", "busk");
    const horn = cyl(0.07, 0.16, 0.7, K.brass, 0, 0, 0, { dyn: true });
    horn.parent = sax.root;
    horn.position.set(0.05, 1.05, 0.28);
    horn.rotation.x = 0.35;
    horn.layerMask = INSIDE_MASK;
    const bassist = onStage(-3.2, sz0 + 3.6, Math.PI - 0.3, "suit2", "busk");
    const bassB = bx(0.55, 1.2, 0.3, K.wood, 0, 0, 0, { dyn: true });
    bassB.parent = bassist.root;
    bassB.position.set(0.25, 0.75, 0.35);
    const neck = bx(0.06, 0.9, 0.06, K.darkWood, 0, 0, 0, { dyn: true });
    neck.parent = bassist.root;
    neck.position.set(0.25, 1.75, 0.35);
    bx(1.6, 1.0, 1.4, K.black, 3.6, 0.6, sz0 + 3.2, { solid: true });
    bx(1.5, 0.03, 0.25, K.cloth, 3.6, 1.6, sz0 + 2.55);
    const pianist = staff(3.6, sz0 + 2.0, 0.6 + 0.5 - 0.86, Math.PI, "suit", "sit");
    pianist.pose = "sit";
    cur.band.push(sax, bassist, pianist);
  } else if (theme === "cabaret") {
    cyl(0.04, 0.04, 1.5, K.steel, 0, 0.6, sz0 + 2.2);
    cyl(0.07, 0.07, 0.14, K.black, 0, 2.08, sz0 + 2.2);
    const singer = onStage(0, sz0 + 2.6, Math.PI, "singer", null, "dance");
    singer.danceStyle = 2;
    singer.beatW = (BPM.jazz / 60) * Math.PI * 2;
    for (const sx of [-2.4, 2.4]) {
      const d = onStage(sx, sz0 + 3.6, Math.PI, "sparkle", null, "dance");
      d.danceStyle = 1;
      d.beatW = singer.beatW;
      d.beatOff = sx > 0 ? Math.PI : 0;
      cur.band.push(d);
    }
    bx(1.6, 1.0, 1.4, K.black, 5, 0.6, sz0 + 3.6, { solid: true });
    const pianist = staff(5, sz0 + 2.4, 0.6 + 0.5 - 0.86, Math.PI, "suit", "sit");
    cur.band.push(singer, pianist);
  } else {
    // karaoke: the lyrics screen, a mic stand, someone singing their heart out
    const tex = dynTex("clubLyrics", 512, 256);
    plane(7, 3.5, screenMat("clubLyricsM", tex), 0, 3.0, D - 0.3, 0);
    bx(7.3, 3.8, 0.1, K.black, 0, 1.1, D - 0.22);
    cur.lyrics = { tex, last: -1 };
    cyl(0.04, 0.04, 1.5, K.steel, 0, 0.6, sz0 + 2.2);
    cyl(0.07, 0.07, 0.14, K.black, 0, 2.08, sz0 + 2.2);
    const singer = guest(0, sz0 + 2.6, 0.6, Math.PI, null, "dance");
    singer.danceStyle = 1;
    singer.beatW = (BPM.pop / 60) * Math.PI * 2;
    cur.singer = singer;
    for (const sx of [-2.6, 2.4]) {
      const f = guest(sx, sz0 - 1.0, 0, sx < 0 ? 0.3 : -0.3, "cheer");
      cur.band.push(f);
    }
    cur.band.push(singer);
  }
  cur.spots.push({ kind: "stage", x: 0, z: sz0 - 0.7, r: 2.0 });
  // tables with lamps, people at them facing the stage
  for (const tz of [6, 10, 14])
    for (const tx of [-3.2, 1.2, 5.6]) {
      cyl(0.95, 0.95, 0.05, K.darkWood, tx, 0.74, tz);
      cyl(0.1, 0.1, 0.74, K.darkWood, tx, 0, tz, { solid: true });
      cyl(0.95 * 1.02, 0.95 * 1.02, 0.02, K.cloth, tx, 0.79, tz);
      cyl(0.18, 0.26, 0.18, neon(col2, 0.9), tx, 0.96, tz, { glow: true });
      cyl(0.03, 0.03, 0.16, K.brass, tx, 0.8, tz);
      for (const [cx, cz, h] of [[0, -0.75, 0], [-0.75, 0.05, Math.PI / 2], [0.75, 0.05, -Math.PI / 2]]) {
        bx(0.45, 0.06, 0.45, K.velvet, tx + cx, 0.44, tz + cz);
        bx(0.45, 0.5, 0.06, K.velvet, tx + cx * 1.3, 0.47, tz + cz * 1.3 + (cz < 0 ? -0.2 : 0), { ry: h });
        for (const lx of [-0.18, 0.18]) bx(0.04, 0.44, 0.04, K.darkWood, tx + cx + lx, 0, tz + cz);
        if (R() < (theme === "karaoke" ? 0.45 : 0.55)) seated(tx + cx * 0.95, tz + cz * 0.95, 0.47, cz < 0 ? 0 : h);
      }
    }
  // a waiter doing the rounds
  const wt = staff(-1, 8, 0, 0, "waiter", "serve");
  const loop = [[-1, 8], [3.4, 8], [3.4, 12], [7.6, 12], [7.6, 4], [-1, 4]];
  let li = 0;
  cur.tick.push((dt) => {
    const [tx, tz] = loop[li], dx = tx - wt.x, dz = tz - wt.z, d = Math.hypot(dx, dz);
    if (d < 0.2) {
      li = (li + 1) % loop.length;
      wt.speed = 0;
      return;
    }
    const sp = 1.0;
    wt.x += (dx / d) * sp * dt;
    wt.z += (dz / d) * sp * dt;
    wt.heading = Math.atan2(dx, dz);
    wt.speed = sp;
  });
  // pendant lamps
  for (const [x, z] of [[-3, 8], [3, 8], [-3, 14], [3, 14], [0, 4]]) {
    bx(0.02, 1.0, 0.02, K.black, x, Ht - 1.0, z);
    cyl(0.25, 0.55, 0.3, K.brass, x, Ht - 1.3, z);
    cyl(0.3, 0.3, 0.06, neon("#ffd7a0"), x, Ht - 1.33, z, { glow: true });
  }
  staff(2.2, 1.5, 0, -0.4, "security", "lean");
}

// ---------------------------------------------------------------- every frame
const KICK = (ph) => Math.exp(-ph * 7);
export function updateClub(dt) {
  if (!cur) return;
  cur.t += dt;
  const t = performance.now() / 1000;
  const bpm = BPM[cur.style], beat = (t * bpm) / 60, ph = beat % 1, bi = Math.floor(beat), bar = Math.floor(beat / 4);
  for (const f of cur.tick) f(dt, cur.t);
  animateGoons(cur.people, dt, INSIDE_MASK);
  cur.hype = Math.max(0, cur.hype - dt);
  if (cur.kind === "club") updateClubRoom(dt, t, beat, ph, bi, bar);
  else updateLoungeRoom(dt, t, beat, ph, bi, bar);
  clubLight();
}
function updateClubRoom(dt, t, beat, ph, bi, bar) {
  const v = cur.v, hype = cur.hype > 0, k = KICK(ph);
  // the room's light: dark, tinted, thumping with the kick (strobing in a drop)
  const c1 = hex(v.col), c2 = hex(v.col2), mix = (Math.sin(beat * 0.39) + 1) / 2;
  const strobe = hype && Math.floor(beat * 4) % 2 === 0;
  cur.light.i = strobe ? 0.95 : 0.3 + 0.2 * k;
  cur.light.d = strobe ? new C3(1, 1, 1) : C3.Lerp(c1, c2, mix).scale(0.6).add(new C3(0.25, 0.22, 0.3));
  cur.light.g = C3.Lerp(c2, c1, mix).scale(0.35);
  // the dance floor: a new pattern each bar, flashing on the beat
  const F = cur.floor, frame = Math.floor(beat * 4);
  if (frame !== F.last) {
    F.last = frame;
    const c = F.tex.getContext(), pat = hype ? 4 : bar % 4, cols = [v.col, v.col2, "#ffffff", "#7a3bff"];
    c.fillStyle = "#050407";
    c.fillRect(0, 0, 64, 64);
    for (let i = 0; i < 16; i++)
      for (let j = 0; j < 16; j++) {
        const di = i - 7.5, dj = j - 7.5;
        let on = false, ci = 0;
        if (pat === 0) { on = (i + j + bi) % 2 === 0; ci = bi % 2; }
        else if (pat === 1) { const r = Math.hypot(di, dj); on = Math.abs(r - ((frame % 8) * 1.4)) < 1.2; ci = 1; }
        else if (pat === 2) { on = (i + frame) % 6 < 2 || (j + frame) % 6 < 1; ci = (i + j) % 2; }
        else if (pat === 3) { on = ((i * 7 + j * 13 + frame * 5) % 11) < 3; ci = (i * j + frame) % 3; }
        else { on = ((i * 5 + j * 3 + frame * 7) % 4) < 2; ci = frame % 4; }
        if (!on) continue;
        c.fillStyle = cols[ci % cols.length];
        c.fillRect(i * 4, j * 4, 3, 3);
      }
    F.tex.update();
  }
  F.tex.level = 0.55 + 0.55 * k;
  // the video wall: a level meter and the club's name
  const Wl = cur.wall, wf = Math.floor(t * 15);
  if (wf !== Wl.last) {
    Wl.last = wf;
    const c = Wl.tex.getContext();
    c.fillStyle = "#06050a";
    c.fillRect(0, 0, 256, 96);
    for (let i = 0; i < 32; i++) {
      const h = (Math.abs(Math.sin(i * 0.7 + t * 3.1) * Math.sin(i * 0.23 + t * 1.7)) * 0.7 + k * 0.3) * 80;
      const g = c.createLinearGradient(0, 96, 0, 96 - h);
      g.addColorStop(0, v.col);
      g.addColorStop(1, v.col2);
      c.fillStyle = g;
      c.globalAlpha = 0.55;
      c.fillRect(i * 8 + 1, 96 - h, 6, h);
    }
    c.globalAlpha = 1;
    c.font = "900 40px system-ui, sans-serif";
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.shadowColor = v.col;
    c.shadowBlur = 14 + 20 * k;
    c.fillStyle = "#ffffff";
    c.fillText(hype ? "DROP!" : v.name, 128, 46);
    c.shadowBlur = 0;
    Wl.tex.update();
  }
  // lasers: a fan sweeping the room, on alternate bars (all the time in a drop)
  const lasersOn = hype || bar % 4 >= 2;
  cur.lasersRoot.setEnabled(lasersOn && !(hype && Math.floor(beat * 2) % 2));
  if (lasersOn)
    for (const L of cur.lasers) {
      L.pv.rotation.y = Math.PI + (L.i - 5.5) * (0.07 + 0.04 * Math.sin(t * 0.5)) + Math.sin(t * 0.8) * 0.35;
      L.pv.rotation.x = 0.16 + Math.sin(t * 1.3 + L.i * 0.5) * 0.07;
    }
  // moving heads
  for (const h of cur.heads) {
    h.pv.rotation.x = Math.sin(t * 0.9 + h.ph) * 0.45;
    h.pv.rotation.z = Math.cos(t * 0.7 + h.ph * 1.3) * 0.45;
    h.cone.visibility = 0.55 + 0.45 * k;
  }
  // the mirror ball and its specks (thrown onto the walls, floor and ceiling)
  const Bl = cur.ball, a = t * 0.45, ca = Math.cos(a), sa = Math.sin(a), { W, D, Ht } = cur.dims;
  Bl.ball.rotation.y = a;
  const [bx0, by0, bz0] = Bl.c;
  for (let i = 0; i < Bl.dirs.length; i++) {
    const [x0, y, z0] = Bl.dirs[i], x = x0 * ca - z0 * sa, z = x0 * sa + z0 * ca;
    let tt = 1e9;
    if (x > 0) tt = Math.min(tt, (W / 2 - 0.03 - bx0) / x);
    if (x < 0) tt = Math.min(tt, (-W / 2 + 0.03 - bx0) / x);
    if (z > 0) tt = Math.min(tt, (D - 0.03 - bz0) / z);
    if (z < 0) tt = Math.min(tt, (0.03 - bz0) / z);
    if (y < 0) tt = Math.min(tt, (0.17 - by0) / y);
    if (y > 0) tt = Math.min(tt, (Ht - 0.03 - by0) / y);
    const o = i * 16, s = 0.7 + 0.3 * k;
    Bl.buf.set([s, 0, 0, 0, 0, s, 0, 0, 0, 0, s, 0, bx0 + x * tt, by0 + y * tt, bz0 + z * tt, 1], o);
  }
  Bl.speck.thinInstanceBufferUpdated("matrix");
  // haze drifting
  for (const h of cur.haze) {
    h.p.position.x = h.x0 + Math.sin(t * 0.13 + h.ph) * 1.5;
    h.m.alpha = 0.32 + 0.22 * k;
  }
  // the crowd: hands up in a drop
  for (const p of cur.dancers) p.danceStyle = hype ? 1 : p.baseStyle;
}
const LYRICS = [
  "CITY LIGHTS ARE CALLING",
  "ALL ACROSS THE BAY",
  "SING IT LIKE YOU MEAN IT",
  "DANCE THE NIGHT AWAY",
  "NEON IN THE RAIN NOW",
  "HEARTS ON SCARLET ROW",
  "ONE MORE SONG TOGETHER",
  "BEFORE WE HAVE TO GO",
];
function updateLoungeRoom(dt, t, beat, ph, bi, bar) {
  const v = cur.v, k = KICK(ph);
  const warm = cur.theme === "karaoke" ? hex(v.col2).scale(0.5).add(new C3(0.35, 0.3, 0.32)) : new C3(1, 0.78, 0.55);
  cur.light.i = 0.52 + (cur.theme === "karaoke" ? 0.08 * k : 0.02 * Math.sin(t * 7.3) * Math.sin(t * 2.1));
  cur.light.d = warm;
  cur.light.g = new C3(0.22, 0.1, 0.08);
  cur.spot.visibility = 0.75 + 0.15 * Math.sin(t * 0.9);
  if (cur.lyrics) {
    const Ly = cur.lyrics, line = Math.floor(beat / 8) % LYRICS.length, f = Math.floor(beat * 4);
    if (f !== Ly.last) {
      Ly.last = f;
      const c = Ly.tex.getContext(), W = 512, Hh = 256;
      const g = c.createLinearGradient(0, 0, W, Hh);
      g.addColorStop(0, "#1a0a3a");
      g.addColorStop(1, "#3a0a2a");
      c.fillStyle = g;
      c.fillRect(0, 0, W, Hh);
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.font = "800 34px system-ui, sans-serif";
      const txt = LYRICS[line], prog = ((beat / 8) % 1) * 1.15;
      const w = c.measureText(txt).width, x0 = W / 2 - w / 2;
      c.fillStyle = "#ffffff";
      c.fillText(txt, W / 2, Hh * 0.45);
      // the bouncing colour: the words sung so far
      c.save();
      c.beginPath();
      c.rect(x0, 0, w * clamp(prog, 0, 1), Hh);
      c.clip();
      c.fillStyle = v.col;
      c.shadowColor = v.col;
      c.shadowBlur = 12;
      c.fillText(txt, W / 2, Hh * 0.45);
      c.restore();
      c.font = "600 22px system-ui, sans-serif";
      c.fillStyle = "rgba(255,255,255,0.55)";
      c.fillText(LYRICS[(line + 1) % LYRICS.length], W / 2, Hh * 0.68);
      c.font = "700 16px system-ui, sans-serif";
      c.fillStyle = v.col2;
      c.fillText(`♪ ${v.name} ♪`, W / 2, Hh * 0.14);
      Ly.tex.update();
    }
  }
  if (cur.hype > 0) for (const p of cur.band) if (p.state === "work") p.pose = "cheer";
}

// the room's light (also called after main.js's time of day, which would
// otherwise put the sky's light back)
export function clubLight() {
  if (!cur) return;
  hemi.intensity = cur.light.i;
  hemi.diffuse = cur.light.d;
  hemi.groundColor = cur.light.g;
  sun.intensity = 0.04;
  glow.isEnabled = true;
  glow.intensity = cur.kind === "club" ? 0.95 : 0.7;
}
// what you hear in here
export function clubAudio() {
  return cur ? [{ style: cur.style, inside: true, vol: cur.kind === "club" ? 0.55 : 0.42 }] : null;
}

// ---------------------------------------------------------------- what you can do in here
const LINES = {
  club: ["Two for one till the drop!", "DJ's on fire tonight.", "Mind the floor, it bites.", "Heard the owner's looking for help on the door."],
  jazz: ["The bass player's been here since '79.", "Quiet nights are the best nights.", "The band takes requests. If you tip."],
  cabaret: ["Madame Rouge is on at midnight.", "Front row's for the regulars, honey.", "Hold on to your hat, the show's starting."],
  karaoke: ["Song book's on the table. Courage is at the bar.", "Last guy sang for twenty minutes.", "Mic's free if you're brave."],
};
function spotAt(x, z) {
  const lx = x - O.x, lz = z - O.z;
  for (const s of cur.spots) {
    if (s.kind === "bar") {
      if (lx > s.x0 - 0.2 && lx < s.x1 && lz > s.z0 && lz < s.z1) return s;
    } else if (Math.hypot(lx - s.x, lz - s.z) < s.r) return s;
  }
  return null;
}
export function clubPrompt(x, z) {
  if (!cur) return "";
  const s = spotAt(x, z);
  if (!s) return "";
  if (s.kind === "exit") return `<kbd>E</kbd> Leave ${cur.v.name}`;
  if (s.kind === "bar") return "<kbd>E</kbd> Buy a drink · $10";
  if (s.kind === "dj") return cur.tipped ? "" : "<kbd>E</kbd> Request a track · $20";
  if (s.kind === "stage")
    return cur.theme === "karaoke" ? (cur.tipped ? "" : "<kbd>E</kbd> Take the mic") : cur.tipped ? "" : "<kbd>E</kbd> Tip the band · $5";
  return "";
}
// E: "leave" when you're at the door (main.js takes you out), else done here
export function clubInteract(x, z) {
  if (!cur) return null;
  const s = spotAt(x, z);
  if (!s) return null;
  const v = cur.v, theme = cur.kind === "club" ? "club" : cur.theme;
  const pay = (n) => {
    if (H.cash() < n) {
      H.toast(`NOT ENOUGH CASH<small>That's $${n}</small>`, 1800);
      H.sound("no");
      return false;
    }
    H.addCash(-n);
    return true;
  };
  if (s.kind === "exit") return "leave";
  if (s.kind === "bar") {
    if (!pay(10)) return null;
    const lines = LINES[theme];
    H.toast(`THE BARTENDER<small>“${lines[Math.floor(Math.random() * lines.length)]}” · −$10</small>`, 2800);
    H.sound("drink");
  } else if (s.kind === "dj" && !cur.tipped) {
    if (!pay(20)) return null;
    cur.tipped = true;
    cur.hype = 16;
    H.toast(`${v.name}<small>The DJ points right at you. Here comes the drop!</small>`, 3000);
    H.sound("cheer");
  } else if (s.kind === "stage" && !cur.tipped) {
    if (cur.theme === "karaoke") {
      cur.tipped = true;
      cur.hype = 9;
      H.addCash(25);
      H.toast(`ENCORE!<small>You belt out the chorus and the whole bar sings along · +$25 in tips</small>`, 3400);
      H.sound("cheer");
    } else {
      if (!pay(5)) return null;
      cur.tipped = true;
      cur.hype = 5;
      for (const p of cur.band) if (p.state === "work" && p.pose !== "sit") p.pose = "cheer";
      H.toast(`${v.name}<small>The band tips their hats to you · −$5</small>`, 2600);
      H.sound("cheer");
    }
  }
  return null;
}
export const clubState = () =>
  cur && {
    name: cur.v.name,
    kind: cur.kind,
    theme: cur.theme,
    style: cur.style,
    people: cur.people.length,
    meshes: cur.meshes.length,
    solids: cur.solids.length,
    hype: cur.hype,
    light: cur.light.i,
  };
