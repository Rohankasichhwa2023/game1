// alleys.js — Midtown's back alleys, and who's in them after dark.
//
// The alleys are the narrow gaps the city already leaves between its towers:
// at load we walk every Midtown street looking for a gap 2.5–10 m wide with a
// wall on each side that runs at least 10 m back into the block, and keep
// the best of them, spread out. Each one gets dressed: dumpsters, bin bags,
// cardboard and pallets, graffiti on the walls, cables strung overhead, a
// steaming grate, and sodium lamps on brackets (one or two flicker).
//
// By day they're just alleys. At night they belong to a gang (the VIPERS or
// the JACKALS, both made up): a few of them hang around halfway down. Walk
// in and they warn you off; stay, get close, or swing at them and the guns
// come out. Some alleys have a mugger waiting at the mouth: he steps out as
// you pass, gun on you, and wants your cash — hand it over (E), or fight back
// (punch him before he shoots, or draw first). Knock him down before he gets
// away and your money's on the pavement. Anyone you put down drops cash.
//
// Some nights an alley is a dealing spot instead (kept abstract: anonymous
// packages, nothing named): a dealer just inside the mouth, a lookout on the
// corner, and buyers drifting in from the street for a quick hand-off. Rob the
// dealer at gunpoint (E, gun out) for the night's take, bust it up with your
// fists or your gun, or — from a safe distance — call it in (E): a patrol car
// pulls up and two officers walk in. The dealers give up or shoot it out; if
// it was your tip, there's a reward. Hit a gang's deals too often and it
// sends a payback squad after you, wherever you are in Midtown.
//
// Fights here aren't crimes the police care about (self-defence).
import { edges, pathAt, roadDist, districtAt } from "./roads.js";
import { scene, glow, hex, canvasTex, terrainH, addSolidR, query, pointIn } from "./engine.js";
import { insideAnyFootprint } from "./buildings.js";
import { spawnGoon, removeGoon, knockDown } from "./people.js";
import { C as CB, blocked, playerSpeed } from "./combat.js";
import { getCash, addCash, stopCar } from "./events.js";
import { spawnPolice, policeKit, dropTraffic } from "./vehicles.js";
import { extraSirens } from "./police.js";
import { scarletNear } from "./scarlet.js";

// hooks from main.js: pos (getter), night(), away(), onFoot(), vehicle(),
// busy() → true when a mugging shouldn't start, dead(), camDir(), armed(),
// toast(html, ms), sound(what), scare(x, z, r)
let H = {};
const MB = BABYLON.MeshBuilder, TN = BABYLON.TransformNode, C3 = BABYLON.Color3, V3 = BABYLON.Vector3;
// (its own random numbers: the city's seeded stream mustn't shift)
const mkR = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
let R = mkR(77031);
const RR = (a, b) => a + (b - a) * R();
const pickR = (a) => a[Math.floor(R() * a.length)];
const Q = {};

const GANGS = [
  {
    name: "VIPERS",
    col: "#2fbf5a",
    looks: [
      { shirt: "#1d4a28", sleeve: "#111214", skin: "#8d5a3c", hair: "#0d0d0d", pants: "#1a1b1f", build: 1.15 },
      { shirt: "#141416", sleeve: "#2a8a44", skin: "#c99772", hair: "#1a1a1a", pants: "#202227", build: 1.08, beard: true },
      { shirt: "#2a5e34", sleeve: "#2a5e34", skin: "#6b4430", hair: "#0d0d0d", pants: "#141416", build: 1.25, bald: true },
    ],
  },
  {
    name: "JACKALS",
    col: "#e0a020",
    looks: [
      { shirt: "#6a4a10", sleeve: "#141416", skin: "#e0b08c", hair: "#2a1c12", pants: "#1c1d22", build: 1.12 },
      { shirt: "#141416", sleeve: "#b8821a", skin: "#a8724f", hair: "#111111", pants: "#24262b", build: 1.2, bald: true },
      { shirt: "#5a3e0e", sleeve: "#5a3e0e", skin: "#f0cfb2", hair: "#5a3a22", pants: "#16161a", build: 1.05, beard: true },
    ],
  },
];
const MUGGERS = [
  { shirt: "#4a4d55", sleeve: "#4a4d55", skin: "#c99772", hair: "#1a1a1a", pants: "#22252b", build: 1.05 },
  { shirt: "#2c2f36", sleeve: "#2c2f36", skin: "#7a5038", hair: "#0d0d0d", pants: "#1b1c20", build: 1.12, beard: true },
];
const DEALERS = [
  { shirt: "#c8c2b4", sleeve: "#c8c2b4", skin: "#8d5a3c", hair: "#0d0d0d", pants: "#1a1b1f", build: 1.12 },
  { shirt: "#7a1e2a", sleeve: "#7a1e2a", skin: "#e0b08c", hair: "#2a1c12", pants: "#16161a", build: 1.08, beard: true },
];
const LOOKOUT = { shirt: "#3a3d44", sleeve: "#3a3d44", skin: "#a8724f", hair: "#111111", pants: "#24262b", build: 0.98 };
const BUYERS = [
  { shirt: "#5a6470", sleeve: "#5a6470", skin: "#e3bc98", hair: "#5a3a22", pants: "#3a3f4a", build: 1.0 },
  { shirt: "#2c3e7a", sleeve: "#2c3e7a", skin: "#7a5038", hair: "#0d0d0d", pants: "#222222", build: 1.05 },
  { shirt: "#8a2b2b", sleeve: "#1b1b1f", skin: "#c99772", hair: "#b8863a", pants: "#2a2d35", build: 0.92, longHair: true },
  { shirt: "#6b6b4a", sleeve: "#6b6b4a", skin: "#f0cfb2", hair: "#8a8a8a", pants: "#3a3a3a", build: 1.1, beard: true },
];
const COP = { shirt: "#1d2f5a", sleeve: "#1d2f5a", skin: "#a8724f", hair: "#1a1a1a", pants: "#141a2a", build: 1.08 };
const COP2 = { shirt: "#1d2f5a", sleeve: "#1d2f5a", skin: "#e0b08c", hair: "#5a3a22", pants: "#141a2a", build: 1.02 };
const LINES = {
  warn: ["Wrong alley, friend. Turn around.", "You lost? This is %G ground.", "Keep walking. Now.", "Nobody comes back here. Nobody."],
  go: ["You were told!", "That's it — get him!", "Big mistake."],
  calm: ["Yeah. Keep walking.", "Smart.", "Don't come back."],
};
const say = (k, g) => pickR(LINES[k]).replace("%G", g.name[0] + g.name.slice(1).toLowerCase());
// how they shoot (cf. combat.js KINDS.crew)
const GUN = { acc: 0.3, dmg: 8, range: 45, burst: [1, 3], cool: [1.0, 1.9], ring: [4, 11], speed: 2.8 };

// ---------------------------------------------------------------- finding them
const A = []; // the alleys
const clearAt = (x, z) => !insideAnyFootprint(x, z) && !blocked(x, z, terrainH(x, z)) && roadDist(x, z) > 0.5;
// a wall (anything solid at chest height) at this point?
function wallAt(x, y, z) {
  for (const s of query(x - 0.05, x + 0.05, z - 0.05, z + 0.05)) if (!s.vehicle && !s.off && pointIn(s, x, y, z, 0)) return true;
  return false;
}
// a's local frame: x across (+x = "right"), z into the alley (0 = the mouth)
const W = (a, lx, lz) => [a.x + lx * a.c + lz * a.s, a.z - lx * a.s + lz * a.c];
function toLocal(a, x, z) {
  const dx = x - a.x, dz = z - a.z;
  return [dx * a.c - dz * a.s, dx * a.s + dz * a.c];
}
// how far the wall is on one side (sd = +1 / -1) at depth d (null: none within 8 m)
function wallDist(a, sd, d) {
  const [cx, cz] = W(a, 0, d), y = terrainH(cx, cz) + 1.4;
  let lo = 0, hi = -1;
  for (let t = 0.25; t <= 8; t += 0.25) {
    const [x, z] = W(a, sd * t, d);
    if (wallAt(x, y, z)) { hi = t; break; }
    lo = t;
  }
  if (hi < 0) return null;
  for (let i = 0; i < 6; i++) {
    const m = (lo + hi) / 2, [x, z] = W(a, sd * m, d);
    if (wallAt(x, y, z)) hi = m; else lo = m;
  }
  return hi;
}
function consider(e, side, s0, s1, out) {
  const w = s1 - s0 + 0.5;
  if (w < 2.5 || w > 10) return;
  const sm = (s0 + s1) / 2, q = pathAt(e, sm, Q);
  const nx = q.tz * side, nz = -q.tx * side;
  const off = e.w / 2 + e.sw + 0.3;
  const a = { x: q.x + nx * off, z: q.z + nz * off, s: nx, c: nz, w, e, side, sm };
  if (districtAt(a.x, a.z) !== "city" || scarletNear(a.x, a.z, 70)) return;
  let depth = 0;
  for (let d = 2; d <= 34; d += 0.5) {
    const [x, z] = W(a, 0, d);
    if (!clearAt(x, z)) break;
    depth = d;
  }
  if (depth < 10) return;
  // the walls, every 3 m in
  const prof = [];
  for (let d = 1.5; d <= depth - 0.5; d += 3) {
    const l = wallDist(a, -1, d), r = wallDist(a, 1, d);
    prof.push({ d, l: l ?? 8, r: r ?? 8, open: l === null || r === null });
  }
  if (prof.length < 3 || prof.slice(0, 3).some((p) => p.open)) return;
  a.depth = Math.min(depth, 30);
  a.prof = prof.filter((p) => p.d <= a.depth);
  a.y = terrainH(a.x, a.z);
  a.ry = Math.atan2(a.s, a.c);
  a.score = Math.min(depth, 26) - Math.abs(w - 4.5) * 1.5;
  out.push(a);
}
function scan() {
  const cands = [];
  for (const e of edges) {
    if (e.len < 40 || e.kind === "bridge" || e.kind === "roundabout") continue;
    for (const side of [-1, 1]) {
      const off = e.w / 2 + e.sw + 2.5;
      const qm = pathAt(e, e.len / 2, Q);
      if (districtAt(qm.x + qm.tz * side * off, qm.z - qm.tx * side * off) !== "city") continue;
      let s0 = -1, s1 = -1;
      for (let s = 8; s < e.len - 8; s += 0.5) {
        const q = pathAt(e, s, Q), x = q.x + q.tz * side * off, z = q.z - q.tx * side * off;
        if (districtAt(x, z) === "city" && clearAt(x, z)) {
          if (s0 < 0) s0 = s;
          s1 = s;
        } else {
          if (s0 > 8.5) consider(e, side, s0, s1, cands);
          s0 = -1;
        }
      }
    }
  }
  cands.sort((a, b) => b.score - a.score);
  for (const a of cands) {
    if (A.length >= 18) break;
    if (A.some((b) => Math.hypot(a.x - b.x, a.z - b.z) < 75)) continue;
    A.push(a);
  }
  A.forEach((a, i) => {
    a.i = i;
    a.gang = GANGS[i % 2];
    a.members = [];
    a.mug = null;
    a.mode = "calm";
    a.cleared = false;
    a.hasMug = false;
    a.deal = false;
    a.dealer = a.lookout = a.buyer = a.raid = null;
    a.dealState = "open";
    a.seen = false;
  });
}
// the walls at depth d (the nearest samples, the narrower of them)
function wallsAt(a, d) {
  let l = 8, r = 8;
  for (const p of a.prof) if (Math.abs(p.d - d) <= 3.1) { l = Math.min(l, p.l); r = Math.min(r, p.r); }
  return { l, r };
}

// ---------------------------------------------------------------- materials
let M = null;
function lit(n, c, spec = 0.05, em = 0) {
  const m = new BABYLON.StandardMaterial("al" + n, scene);
  m.diffuseColor = hex(c);
  m.specularColor = new C3(spec, spec, spec);
  if (em) m.emissiveColor = hex(c).scale(em);
  return m;
}
function addM(n, col, tex) {
  const m = new BABYLON.StandardMaterial("al" + n, scene);
  m.disableLighting = true;
  m.emissiveColor = hex(col);
  m.opacityTexture = tex;
  m.alphaMode = BABYLON.Engine.ALPHA_ADD;
  m.disableDepthWrite = true;
  m.backFaceCulling = false;
  return m;
}
const radial = (name, inner) =>
  canvasTex(name, 128, (ctx, S) => {
    ctx.clearRect(0, 0, S, S);
    const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, `rgba(255,255,255,${inner})`);
    g.addColorStop(0.35, `rgba(255,255,255,${inner * 0.45})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, S, S);
  });
// made-up tags, sprayed: fat outlined letters, a highlight, the odd drip
const TAGS = ["VPRZ", "JAKL", "NO SLEEP", "KRUSH", "ZERO", "RIOT", "SKOR", "MIDTWN", "OKAY?", "HAZE"];
const SPRAY = [["#2fbf5a", "#b8ff6a"], ["#e0a020", "#ffe07a"], ["#ff3b8d", "#ffc2e0"], ["#3aa8ff", "#c0f0ff"], ["#b05cff", "#e8c8ff"], ["#ff5a2a", "#ffd0a0"]];
function tagTex(i) {
  return canvasTex("alTag" + i, 512, (ctx, Wd, Ht) => {
    ctx.clearRect(0, 0, Wd, Ht);
    const r = mkR(991 + i * 131);
    const text = TAGS[i % TAGS.length], [c1, c2] = SPRAY[i % SPRAY.length];
    ctx.save();
    ctx.translate(Wd / 2, Ht / 2 + 10);
    ctx.rotate((r() - 0.5) * 0.18);
    ctx.transform(1, 0, (r() - 0.5) * 0.5, 1, 0, 0);
    const fs = text.length > 5 ? 96 : 140;
    ctx.font = `900 ${fs}px Impact, "Arial Black", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    // the cloud behind (a throw-up)
    ctx.fillStyle = "rgba(10,10,14,.85)";
    ctx.strokeStyle = "rgba(10,10,14,.85)";
    ctx.lineWidth = 34;
    ctx.strokeText(text, 0, 0);
    const g = ctx.createLinearGradient(0, -fs / 2, 0, fs / 2);
    g.addColorStop(0, c2);
    g.addColorStop(1, c1);
    ctx.fillStyle = g;
    ctx.fillText(text, 0, 0);
    ctx.lineWidth = 6;
    ctx.strokeStyle = "#ffffff";
    ctx.globalAlpha = 0.55;
    ctx.strokeText(text, -3, -4);
    ctx.globalAlpha = 1;
    // drips
    ctx.fillStyle = c1;
    const tw = ctx.measureText(text).width;
    for (let k = 0; k < 6; k++) {
      const x = (r() - 0.5) * tw * 0.9, l = 14 + r() * 50;
      ctx.fillRect(x, fs * 0.32, 4, l);
      ctx.beginPath();
      ctx.arc(x + 2, fs * 0.32 + l, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }, true, 256);
}
function materials() {
  if (M) return M;
  M = {};
  M.dumpG = lit("DumpG", "#24452f", 0.15, 0.05);
  M.dumpB = lit("DumpB", "#1f3550", 0.15, 0.05);
  M.lid = lit("Lid", "#15171a", 0.2, 0.04);
  M.bag = lit("Bag", "#121316", 0.6, 0.03);
  M.bag2 = lit("Bag2", "#1e2a22", 0.6, 0.03);
  M.card = lit("Card", "#8a6a42", 0.02, 0.06);
  M.pallet = lit("Pallet", "#7a6244", 0.02, 0.05);
  M.metal = lit("Metal", "#2a2c30", 0.3, 0.03);
  M.cable = lit("Cable", "#0b0b0d", 0.1);
  M.wet = new BABYLON.StandardMaterial("alWet", scene);
  M.wet.diffuseColor = new C3(0.02, 0.02, 0.025);
  M.wet.specularColor = new C3(0.9, 0.85, 0.7);
  M.wet.specularPower = 90;
  M.wet.alpha = 0.55;
  M.bulb = new BABYLON.StandardMaterial("alBulb", scene);
  M.bulb.disableLighting = true;
  M.bulb.emissiveColor = hex("#ffb25a");
  const poolT = radial("alPoolT", 0.55), washT = radial("alWashT", 0.4);
  M.pool = addM("Pool", "#ff9a3a", poolT);
  M.wash = addM("Wash", "#ff9a3a", washT);
  // flickering lamps: their own (3 phases)
  M.flick = [0, 1, 2].map((k) => {
    const b = M.bulb.clone("alBulbF" + k), p = M.pool.clone("alPoolF" + k), w = M.wash.clone("alWashF" + k);
    return { b, p, w, ph: k * 1.7, on: 1 };
  });
  M.tags = [];
  for (let i = 0; i < 8; i++) {
    const m = new BABYLON.StandardMaterial("alTagM" + i, scene);
    m.diffuseTexture = tagTex(i);
    m.diffuseTexture.hasAlpha = true;
    m.useAlphaFromDiffuseTexture = true;
    m.transparencyMode = BABYLON.Material.MATERIAL_ALPHABLEND;
    m.specularColor = new C3(0.05, 0.05, 0.05);
    m.emissiveColor = new C3(0.22, 0.22, 0.22);
    m.zOffset = -2;
    M.tags.push(m);
  }
  M.steamT = canvasTex("alSteamT", 128, (ctx, S) => {
    ctx.clearRect(0, 0, S, S);
    for (let k = 0; k < 7; k++) {
      const x = S * (0.3 + 0.4 * ((k * 37) % 10) / 10), y = S * (0.3 + 0.4 * ((k * 53) % 10) / 10), r = S * (0.18 + 0.05 * (k % 3));
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, "rgba(255,255,255,.35)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, S, S);
    }
  });
  M.cash = new BABYLON.StandardMaterial("alCash", scene);
  M.cash.diffuseColor = hex("#3a8a4a");
  M.cash.emissiveColor = hex("#3ddc6a").scale(0.7);
  return M;
}

// ---------------------------------------------------------------- dressing
const root = new TN("alleys", scene);
const statics = [];
const nightOnly = [];
const flickers = []; // meshes that use a flicker material (night only)
const steams = [];
// (statics are merged per alley and material, and left unparented with a
// frozen world matrix: engine.js then culls each alley's pieces by distance
// and view like the rest of the city — merged across all alleys they were
// one district-wide mesh per material, drawn wherever you looked)
// Their __size (engine.js: how far off something stays drawn) is small: an
// alley is tucked between buildings, nothing in it shows from 200 m away,
// and its lamps' glow (lit pieces count 4x) not much past 250 m.
const SIZE_PROP = 0.8, SIZE_LIT = 0.3;
let curAlley = 0;
function keep(m, o = {}) {
  m.isPickable = false;
  if (o.move) m.parent = root;
  if (!o.dyn) statics.push({ m, ai: curAlley, cat: o.night ? "n" : "a", glow: !!o.glow });
  else if (!o.move) {
    m.freezeWorldMatrix(); // (a flickering lamp: its own material, but it doesn't move)
    m.__size = SIZE_LIT;
  }
  if (o.glow) glow.addIncludedOnlyMesh(m);
  if (o.night && o.dyn) nightOnly.push(m);
  return m;
}
// a box in a's frame: centre (lx, lz), bottom at ground + y0
function box(a, w, h, d, mat, lx, y0, lz, o = {}) {
  const m = MB.CreateBox("alBox", { width: w, height: h, depth: d }, scene);
  m.material = mat;
  const [x, z] = W(a, lx, lz);
  m.position.set(x, terrainH(x, z) + y0 + h / 2, z);
  m.rotation.y = a.ry + (o.ry || 0);
  if (o.rx) m.rotation.x = o.rx;
  if (o.rz) m.rotation.z = o.rz;
  return keep(m, o);
}
function ground(a, w, d, mat, lx, lz, y = 0.03, o = {}) {
  const m = MB.CreateGround("alGround", { width: w, height: d }, scene);
  m.material = mat;
  const [x, z] = W(a, lx, lz);
  m.position.set(x, terrainH(x, z) + y, z);
  m.rotation.y = a.ry + (o.ry || 0);
  return keep(m, o);
}
// a panel flat on the wall on side sd at depth d, facing into the alley
function onWall(a, sd, d, wall, w, h, mat, y, o = {}) {
  const m = MB.CreatePlane("alWall", { width: w, height: h }, scene);
  m.material = mat;
  const [x, z] = W(a, sd * (wall - 0.03), d);
  m.position.set(x, terrainH(x, z) + y, z);
  // (a plane faces -z: turn it so it looks across the alley, away from its wall)
  m.rotation.y = Math.atan2(sd * a.c, -sd * a.s);
  return keep(m, o);
}
function solid(a, lx, lz, hw, hd, h) {
  const [x, z] = W(a, lx, lz), y = terrainH(x, z);
  addSolidR(x, z, a.ry, hw, hd, y, y + h);
}
function dumpster(a, sd, d) {
  const { l, r } = wallsAt(a, d), wall = sd > 0 ? r : l;
  if (l + r < 3.6) return false;
  const lx = sd * (wall - 0.6);
  box(a, 1.1, 1.05, 1.9, R() < 0.5 ? M.dumpG : M.dumpB, lx, 0.12, d);
  box(a, 1.16, 0.08, 1.96, M.lid, lx + sd * 0.04, 1.17, d, { rz: sd * 0.06 });
  box(a, 1.0, 0.12, 1.7, M.metal, lx, 0, d);
  solid(a, lx, d, 0.58, 0.98, 1.25);
  return true;
}
function bags(a, sd, d, n) {
  const { l, r } = wallsAt(a, d), wall = sd > 0 ? r : l;
  for (let k = 0; k < n; k++) {
    const m = MB.CreateSphere("alBag", { diameter: 1, segments: 5 }, scene);
    m.material = R() < 0.7 ? M.bag : M.bag2;
    const s = RR(0.45, 0.75);
    m.scaling.set(s, s * RR(0.6, 0.85), s * RR(0.8, 1.1));
    const [x, z] = W(a, sd * (wall - 0.35 - R() * 0.5), d + RR(-1, 1));
    m.position.set(x, terrainH(x, z) + s * 0.3, z);
    m.rotation.y = R() * 6.28;
    keep(m);
  }
}
function cardboard(a, sd, d) {
  const { l, r } = wallsAt(a, d), wall = sd > 0 ? r : l;
  let y = 0;
  for (let k = 0; k < 1 + Math.floor(R() * 3); k++) {
    const s = RR(0.45, 0.8);
    box(a, s, s * 0.8, s, M.card, sd * (wall - 0.5 + RR(-0.1, 0.1)), y, d + RR(-0.15, 0.15), { ry: RR(-0.4, 0.4) });
    y += s * 0.8;
  }
  // a pallet against the wall
  if (R() < 0.6) box(a, 0.12, 1.1, 1.2, M.pallet, sd * (wall - 0.25), 0, d + 1.4, { rz: sd * 0.2 });
}
function lamp(a, sd, d, flick) {
  const { l, r } = wallsAt(a, d), wall = sd > 0 ? r : l;
  const y = 3.5;
  box(a, 0.5, 0.08, 0.08, M.metal, sd * (wall - 0.25), y + 0.15, d);
  box(a, 0.4, 0.14, 0.32, M.metal, sd * (wall - 0.5), y, d);
  const F = flick ? M.flick[flickers.length % 3] : null;
  const b = box(a, 0.3, 0.04, 0.22, F ? F.b : M.bulb, sd * (wall - 0.5), y - 0.04, d, { night: true, glow: true, dyn: !!F });
  const w = Math.min(7, l + r + 1.5);
  const p = ground(a, w, 7, F ? F.p : M.pool, sd * (wall - 0.5) - sd * 0.6, d, 0.04, { night: true, dyn: !!F });
  const wa = onWall(a, sd, d, wall - 0.01, 4.5, 4.5, F ? F.w : M.wash, y - 1.2, { night: true, dyn: !!F });
  if (F) flickers.push(b, p, wa);
  return b;
}
function cable(a, d, y) {
  const { l, r } = wallsAt(a, d);
  const len = l + r;
  const m = MB.CreateCylinder("alCable", { diameter: 0.035, height: len, tessellation: 4 }, scene);
  m.material = M.cable;
  const [x, z] = W(a, (r - l) / 2, d);
  m.position.set(x, terrainH(x, z) + y, z);
  m.rotation.set(0, a.ry, Math.PI / 2 + RR(-0.05, 0.05));
  keep(m);
}
function grate(a, d) {
  box(a, 1.0, 0.04, 0.7, M.metal, RR(-0.4, 0.4), 0, d);
  const [x, z] = W(a, 0, d), y = terrainH(x, z);
  const st = [];
  for (let k = 0; k < 3; k++) {
    const m = new BABYLON.StandardMaterial("alSteamM", scene);
    m.disableLighting = true;
    m.emissiveColor = new C3(0.4, 0.38, 0.38);
    m.opacityTexture = M.steamT;
    m.disableDepthWrite = true;
    const p = MB.CreatePlane("alSteam", { size: 1.3 }, scene);
    p.material = m;
    p.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
    p.position.set(x, y + 0.5, z);
    keep(p, { dyn: true, move: true });
    p.setEnabled(false); // (switched on near you, at night: updateAlleys)
    st.push({ p, m, ph: k / 3 });
  }
  steams.push({ st, x, y, z, a, on: false });
}
function dress(a) {
  curAlley = a.i;
  R = mkR(9001 + a.i * 7919);
  const D = a.depth;
  // the first lamp just in from the street, another further down
  const s1 = R() < 0.5 ? 1 : -1;
  lamp(a, s1, 3.2, a.i % 5 === 2);
  if (D > 15) lamp(a, -s1, Math.min(D - 3, 15), a.i % 4 === 1);
  // dumpsters (if it's wide enough), bags, cardboard
  const sd = R() < 0.5 ? 1 : -1;
  if (dumpster(a, sd, RR(5.5, 7.5))) bags(a, sd, 8.8, 3 + Math.floor(R() * 3));
  else bags(a, sd, 6, 3);
  if (D > 16 && dumpster(a, -sd, RR(12, Math.min(D - 2, 18)))) bags(a, -sd, 10, 2);
  cardboard(a, -sd, RR(4, 6));
  if (D > 18) cardboard(a, sd, RR(14, D - 2));
  // tags on the walls
  for (let k = 0; k < (D > 16 ? 3 : 2); k++) {
    const ws = k % 2 ? -sd : sd, d = 4 + k * RR(3.5, 5.5);
    if (d > D - 1) break;
    const { l, r } = wallsAt(a, d);
    const w = RR(2.6, 4.2);
    onWall(a, ws, d, ws > 0 ? r : l, w, w / 2, M.tags[(a.i * 3 + k) % M.tags.length], RR(1.4, 2.1));
  }
  // cables overhead, a wet patch, sometimes a steaming grate
  cable(a, RR(2, 5), RR(6, 8));
  cable(a, RR(8, 12), RR(7, 10));
  ground(a, RR(1.2, 2.2), RR(2, 3.5), M.wet, RR(-0.5, 0.5), RR(2.5, Math.min(D - 1, 10)), 0.025);
  if (a.i % 3 === 0) grate(a, RR(8, Math.min(D - 2, 13)));
}
function mergeStatics() {
  const groups = new Map();
  for (const st of statics) {
    if (st.m.isDisposed()) continue;
    const k = st.ai + ":" + st.m.material.uniqueId + st.cat + st.glow;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(st);
  }
  for (const list of groups.values()) {
    const meshes = list.map((st) => st.m);
    let m = meshes[0];
    if (meshes.length > 1) {
      for (const x of meshes) if (list[0].glow) glow.removeIncludedOnlyMesh(x);
      m = BABYLON.Mesh.MergeMeshes(meshes, true, true);
      if (!m) continue;
      m.name = "alMerged";
      m.isPickable = false;
      if (list[0].glow) glow.addIncludedOnlyMesh(m);
    }
    m.freezeWorldMatrix();
    m.__size = list[0].cat === "n" || list[0].glow ? SIZE_LIT : SIZE_PROP;
    if (list[0].cat === "n") nightOnly.push(m);
  }
  statics.length = 0;
}

// ---------------------------------------------------------------- setup
let ready = false, lastNight = null, nightNo = 0;
export function initAlleys(hooks) {
  H = hooks;
  scan();
  materials();
  for (const a of A) dress(a);
  mergeStatics();
  R = mkR(4242);
  ready = true;
}
function setLit(night) {
  for (const m of nightOnly) m.setEnabled(night);
  if (!night)
    for (const s of steams) {
      if (s.on) for (const q of s.st) q.p.setEnabled(false);
      s.on = false;
    }
}
const me = () => H.pos;
const dist = (x, z) => Math.hypot(x - me().x, z - me().z);
function inView(x, z) {
  const cd = H.camDir(), dx = x - me().x, dz = z - me().z, d = Math.hypot(dx, dz) || 1;
  return (dx * cd.x + dz * cd.z) / d > 0.3;
}
const turn = (a, b, k) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.min(1, k);
// (each night, each alley: is there a mugger at the mouth tonight?)
const roll = (i, n) => {
  let h = (i * 374761393 + n * 668265263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};

// ---------------------------------------------------------------- people
// m: { p, hp, stagger, cool, burst, burstT, strafe, flipT, home, hh, pose, role }
function gunman(x, z, look, key, heading, role = "gang") {
  const p = spawnGoon(x, z, { key, look, heading });
  p.alley = true;
  p.gun.setEnabled(false);
  p.state = "work";
  p.speed = 0;
  p.heading = heading;
  // (a touch of their own light: in the dark they'd be black shapes)
  for (const part of ["Skin", "Shirt", "Sleeve", "Pants"]) {
    const m = scene.getMaterialByName("goon_" + key + part);
    if (m && !m.__al) { m.__al = true; m.emissiveColor = m.diffuseColor.scale(0.16); }
  }
  return { p, hp: 3, stagger: 0, cool: RR(0.3, 1.2), burst: 0, burstT: 0, strafe: R() < 0.5 ? -1 : 1, flipT: RR(1, 2.5), home: { x, z }, hh: heading, role };
}
// how far out the pavement is from a's mouth
const sidewalkZ = (a) => -(a.e.sw / 2 + 0.3);
function populate(a) {
  a.members = [];
  const g = a.gang, n = a.depth > 16 ? 3 : 2;
  const d0 = Math.min(a.depth - 2.5, Math.max(a.deal ? 9 : 6, a.depth * 0.55));
  const { l, r } = wallsAt(a, d0);
  const cx = (r - l) / 2;
  const spots = [[cx - Math.min(0.9, l * 0.6), d0], [cx + Math.min(0.9, r * 0.6), d0 + 0.8], [cx, d0 + 1.9]];
  for (let k = 0; k < n; k++) {
    const [lx, lz] = spots[k], [x, z] = W(a, lx, lz);
    if (blocked(x, z, terrainH(x, z))) continue;
    const m = gunman(x, z, g.looks[k], "al" + g.name + k, 0);
    m.pose = ["lean", "phone", "drink"][k];
    m.p.pose = m.pose;
    a.members.push(m);
  }
  // they face each other
  const mx = a.members.reduce((t, m) => t + m.p.x, 0) / (a.members.length || 1), mz = a.members.reduce((t, m) => t + m.p.z, 0) / (a.members.length || 1);
  for (const m of a.members) m.p.heading = m.hh = Math.atan2(mx - m.p.x, mz - m.p.z);
  a.mode = "calm";
  a.mug = a.dealer = a.lookout = a.buyer = null;
  a.robT = 0;
  if (a.deal && a.dealState === "open") {
    // the dealer just inside, the lookout round the corner
    const sd = a.i % 2 ? -1 : 1, w = wallsAt(a, 3.4);
    a.dealZ = 3.4;
    const [x, z] = W(a, sd * ((sd > 0 ? w.r : w.l) - 0.75), a.dealZ);
    if (!blocked(x, z, terrainH(x, z))) {
      const k = a.i % DEALERS.length;
      a.dealer = gunman(x, z, DEALERS[k], "alDeal" + k, a.ry + Math.PI, "dealer");
      a.dealer.pose = a.dealer.p.pose = "lean";
      a.dealer.take = 60 + Math.floor(R() * 90);
      a.dealer.hh = a.ry + Math.PI + sd * 0.5;
      const w1 = wallsAt(a, 1.5);
      const [ox, oz] = W(a, -sd * ((-sd > 0 ? w1.r : w1.l) + 0.9), -0.9);
      if (!blocked(ox, oz, terrainH(ox, oz))) {
        a.lookout = gunman(ox, oz, LOOKOUT, "alLook", a.ry + Math.PI, "lookout");
        a.lookout.pose = a.lookout.p.pose = "watch";
        a.lookout.hh = a.ry + Math.PI;
      }
      a.buyT = RR(4, 10);
    }
  } else if (a.hasMug) {
    const sd = a.i % 2 ? 1 : -1, w = wallsAt(a, 2.2);
    const [x, z] = W(a, sd * ((sd > 0 ? w.r : w.l) - 0.55), 2.2);
    if (!blocked(x, z, terrainH(x, z))) {
      const k = a.i % MUGGERS.length, m = gunman(x, z, MUGGERS[k], "alMug" + k, a.ry + Math.PI, "mug");
      m.p.pose = "lean";
      m.stage = "lurk";
      m.stolen = 0;
      a.mug = m;
    }
  }
  a.pop = true;
}
function depopulate(a) {
  for (const m of crew(a)) if (!m.gone) removeGoon(m.p);
  if (a.mug && !a.mug.gone) removeGoon(a.mug.p);
  if (a.buyer) dropBuyer(a);
  if (a.raid) endRaid(a, false);
  a.members = [];
  a.mug = a.dealer = a.lookout = null;
  a.pop = false;
  a.mode = "calm";
}
// everyone who'd fight for the alley: the gang, and the dealer and his lookout
const crew = (a) => (a.dealer || a.lookout ? [...a.members, a.dealer, a.lookout].filter(Boolean) : a.members);
const fighters = (a) => crew(a).filter((m) => !m.p.dead && !m.gone && !m.arrested);
const living = (a) => a.members.filter((m) => !m.p.dead && !m.gone);
function arm(m, on) {
  m.p.gun.setEnabled(on);
  m.p.state = on ? "aim" : "work";
  if (!on) m.p.pose = m.pose || "lean";
}
// a step toward (tx, tz) at speed sp, not through walls (sliding along them)
const free = (x, z) => !blocked(x, z, terrainH(x, z));
function step(p, tx, tz, sp, dt) {
  const dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz);
  if (d < 0.05) return 0;
  const st = Math.min(d, sp * dt), n = Math.max(1, Math.ceil(st / 0.35));
  const ux = (dx / d) * (st / n), uz = (dz / d) * (st / n);
  let moved = 0;
  for (let i = 0; i < n; i++) {
    if (free(p.x + ux, p.z + uz)) { p.x += ux; p.z += uz; }
    else if (Math.abs(ux) > 0.01 && free(p.x + ux, p.z)) p.x += ux;
    else if (Math.abs(uz) > 0.01 && free(p.x, p.z + uz)) p.z += uz;
    else break;
    moved = sp;
  }
  return moved;
}
// the way from p to (x, z) round alley a's corners: in or out through the
// mouth (not through the corner of a building)
function viaMouth(a, p, x, z) {
  const [plx, plz] = toLocal(a, p.x, p.z), [tlx, tlz] = toLocal(a, x, z);
  const w = wallsAt(a, 1.5);
  const inMouth = (lx) => lx > -w.l + 0.6 && lx < w.r - 0.6;
  const clampX = (lx) => Math.max(-w.l + 0.7, Math.min(w.r - 0.7, lx));
  if (plz > 0.4 && tlz <= 0.4) return plz < 0.9 && inMouth(plx) ? [x, z] : W(a, clampX(plx), -0.6);
  if (plz <= 0.4 && tlz > 0.4) return inMouth(plx) && plz > -1.2 ? [x, z] : W(a, clampX(tlx), -0.8);
  return [x, z];
}
// walk p toward (x, z) round the corners; true once there
function walkTo(a, p, x, z, sp, dt, near = 0.4) {
  if (Math.hypot(x - p.x, z - p.z) < near) { p.speed = 0; return true; }
  const [gx, gz] = a ? viaMouth(a, p, x, z) : [x, z];
  p.state = "walk";
  p.heading = turn(p.heading, Math.atan2(gx - p.x, gz - p.z), dt * 8);
  p.speed = step(p, gx, gz, sp, dt);
  return false;
}
// who someone's shooting at: null = you, or another person ({ p, ... }: a raid)
const aimAt = (t) => (t ? { x: t.p.x, y: terrainH(t.p.x, t.p.z), z: t.p.z } : me());
function down(m, fx = 0, fz = 0) {
  const p = m.p;
  if (p.dead) return;
  knockDown(p, fx * 5, fz * 5);
  p.dead = true;
  p.speed = 0;
  p.gun.setEnabled(false);
  if (CB.deathSound) CB.deathSound(p.x, p.z);
}
// one shot (likelier up close, and at you when you're standing still)
function shoot(m, d, sure = false, tgt = null) {
  const p = m.p, P = aimAt(tgt), y = terrainH(p.x, p.z);
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  const from = { x: p.x + fx * 0.6, y: y + 1.45, z: p.z + fz * 0.6 };
  if (CB.spark) CB.spark(new V3(from.x, from.y, from.z), 0.12, 0.04);
  if (CB.shotSound) CB.shotSound(p.x, p.z);
  if (H.scare) H.scare(p.x, p.z, 40);
  let chance = GUN.acc * Math.max(0.15, 1 - d / (GUN.range + 7));
  if (!tgt && playerSpeed() > 6) chance *= 0.55;
  chance *= m.accK || 1;
  const hit = sure || Math.random() < chance;
  const to = hit
    ? { x: P.x, y: P.y + 1.1 + Math.random() * 0.5, z: P.z }
    : { x: P.x + (Math.random() - 0.5) * 3.5, y: P.y + 0.2 + Math.random() * 2.2, z: P.z + (Math.random() - 0.5) * 3.5 };
  if (CB.tracer) CB.tracer(new V3(from.x, from.y, from.z), new V3(to.x, to.y, to.z));
  if (!hit) return;
  if (tgt) {
    tgt.hp -= 1;
    tgt.stagger = 0.2;
    if (tgt.hp <= 0) down(tgt, (P.x - p.x) / (d || 1), (P.z - p.z) / (d || 1));
  } else if (CB.hurtPlayer) CB.hurtPlayer(GUN.dmg * (0.8 + Math.random() * 0.4) * (sure ? 1.4 : 1), (P.x - p.x) / (d || 1), (P.z - p.z) / (d || 1));
}
// in a gunfight: keep a ring of distance, sidestep, shoot in bursts with a clear line
function fight(m, dt, tgt = null) {
  const p = m.p, P = aimAt(tgt);
  if (m.stagger > 0) {
    m.stagger -= dt;
    p.speed = 0;
    return;
  }
  const youDown = !tgt && H.dead();
  p.state = "aim";
  p.gun.setEnabled(true);
  const dx = P.x - p.x, dz = P.z - p.z, d = Math.hypot(dx, dz) || 0.01;
  m.flipT -= dt;
  if (m.flipT <= 0) { m.strafe = -m.strafe; m.flipT = RR(1.5, 3.5); }
  let mx = (-dz / d) * m.strafe * 0.8, mz = (dx / d) * m.strafe * 0.8;
  if (d > GUN.ring[1]) { mx += dx / d; mz += dz / d; } else if (d < GUN.ring[0]) { mx -= dx / d; mz -= dz / d; }
  // (they don't stray far from where they belong)
  const ax = m.home.x, az = m.home.z, fa = Math.hypot(p.x - ax, p.z - az);
  if (fa > (m.roam || 22)) { mx += ((ax - p.x) / fa) * 1.5; mz += ((az - p.z) / fa) * 1.5; }
  const ml = Math.hypot(mx, mz);
  p.speed = ml > 0.1 && !youDown ? step(p, p.x + (mx / ml) * 2, p.z + (mz / ml) * 2, m.role === "squad" && d > 20 ? 4.2 : GUN.speed, dt) : 0;
  p.heading = turn(p.heading, Math.atan2(dx, dz), dt * 7);
  if (youDown) return;
  const y = terrainH(p.x, p.z);
  if (m.burst > 0) {
    m.burstT -= dt;
    if (m.burstT <= 0) { m.burst--; m.burstT = 0.17; shoot(m, d, false, tgt); }
  } else if ((m.cool -= dt) <= 0) {
    m.cool = RR(GUN.cool[0], GUN.cool[1]);
    const from = { x: p.x, y: y + 1.5, z: p.z }, to = { x: P.x, y: P.y + 1.3, z: P.z };
    if (d < GUN.range && (!CB.shotClear || CB.shotClear(from, to))) m.burst = GUN.burst[0] + Math.floor(R() * (GUN.burst[1] - GUN.burst[0] + 1));
  }
}
function goHostile(a, line) {
  if (a.mode === "hostile" || a.mode === "raid") return;
  a.mode = "hostile";
  a.lostT = 0;
  for (const m of fighters(a)) {
    arm(m, true);
    m.cool = RR(0.2, 0.9);
  }
  if (a.dealer && a.dealState === "open") a.dealState = "busted";
  if (line) H.toast(`${a.gang.name}<small>“${line}”</small>`, 2200);
  H.sound("alarm");
}

// ---------------------------------------------------------------- the gang
function inAlley(a, x, z, y, from = 0.8) {
  const [lx, lz] = toLocal(a, x, z);
  if (lz < from || lz > a.depth + 1.5 || Math.abs(y - a.y) > 4) return false;
  const w = wallsAt(a, lz);
  return lx > -w.l - 0.6 && lx < w.r + 0.6;
}
function updateGang(a, dt) {
  const F = fighters(a);
  if (!F.length) {
    if (crew(a).length && !a.raid) a.cleared = true;
    return;
  }
  if (a.mode === "raid") return; // (updateRaid has them)
  const live = living(a), P = me();
  // (at a dealing spot the first few metres are the dealer's: customers come that far)
  const from = a.dealer && !a.dealer.p.dead && a.dealState === "open" ? a.dealZ + 2.2 : 0.8;
  const inside = inAlley(a, P.x, P.z, P.y, from) && !H.dead();
  if (a.mode === "calm") {
    for (const m of live) m.p.heading = turn(m.p.heading, m.hh, dt * 3);
    if (inside && live.length) {
      a.mode = "warn";
      a.warnT = 5;
      a.outT = 0;
      for (const m of live) m.p.pose = "argue";
      H.toast(`${a.gang.name}<small>“${say("warn", a.gang)}”</small>`, 2600);
    }
  } else if (a.mode === "warn") {
    for (const m of live) m.p.heading = turn(m.p.heading, Math.atan2(P.x - m.p.x, P.z - m.p.z), dt * 5);
    const close = live.some((m) => Math.hypot(m.p.x - P.x, m.p.z - P.z) < 3.2);
    if (!inside) {
      if ((a.outT += dt) > 1.2) {
        a.mode = "calm";
        for (const m of live) m.p.pose = m.pose;
        H.toast(`${a.gang.name}<small>“${say("calm", a.gang)}”</small>`, 1800);
      }
    } else {
      a.outT = 0;
      if ((a.warnT -= dt) <= 0 || close) goHostile(a, say("go", a.gang));
    }
  } else if (a.mode === "hostile") {
    for (const m of F) fight(m, dt);
    const d = dist(a.x, a.z);
    a.lostT = d > 55 || H.dead() ? a.lostT + dt : 0;
    if (a.lostT > 6) {
      a.mode = "cool";
      for (const m of F) { arm(m, false); m.stagger = 0; }
    }
  } else if (a.mode === "cool") {
    // back to where they hang out
    let home = 0;
    for (const m of F) {
      const p = m.p;
      if (walkTo(a, p, m.home.x, m.home.z, 1.6, dt)) { home++; p.state = "work"; p.pose = m.pose; p.heading = turn(p.heading, m.hh, dt * 3); }
    }
    if (home === F.length) a.mode = "calm";
    if (inside) goHostile(a, "Back again?");
  }
}

// ---------------------------------------------------------------- the mugger
let mugCool = 20; // (a breather between muggings)
let mugging = null; // the alley whose mugger has you
const mugAmount = () => {
  const c = getCash();
  return c <= 0 ? 0 : Math.min(c, Math.max(20, Math.round(c * 0.4)));
};
function updateMugger(a, dt) {
  const m = a.mug;
  if (!m || m.p.dead) {
    if (mugging === a) mugging = null;
    return;
  }
  const p = m.p, P = me(), d = Math.hypot(P.x - p.x, P.z - p.z);
  m.t = (m.t || 0) + dt;
  if (m.stagger > 0) {
    m.stagger -= dt;
    p.speed = 0;
    if (m.stagger <= 0 && m.stage !== "flee") toShoot(a, m);
    return;
  }
  if (m.stage === "lurk") {
    p.speed = 0;
    const [, lz] = toLocal(a, P.x, P.z);
    if (
      d < 9 && lz < 2.5 && H.onFoot() && !H.busy() && !H.dead() && mugCool <= 0 && !mugging && a.mode === "calm" &&
      Math.abs(P.y - a.y) < 2.5
    ) {
      m.stage = "approach";
      m.t = 0;
      mugging = a;
      arm(m, true);
      H.toast("MUGGER<small>“Hey! You. Don't move.”</small>", 2400);
      H.sound("alarm");
    }
    return;
  }
  if (m.stage === "approach") {
    walkTo(a, p, P.x, P.z, 3.4, dt, 0);
    p.state = "aim";
    if (d < 2.6) {
      m.stage = "demand";
      m.t = 0;
      m.left = 7;
      m.warned = false;
      p.speed = 0;
      H.toast(`MUGGER<small>“${getCash() > 0 ? "Your cash. All of it. Slowly." : "Wallet. Now!"}”</small>`, 2600);
    } else if (d > 25 || m.t > 12) giveUp(a, m);
    return;
  }
  if (m.stage === "demand") {
    p.speed = 0;
    p.heading = turn(p.heading, Math.atan2(P.x - p.x, P.z - p.z), dt * 8);
    if (d > 7 || !H.onFoot()) return toShoot(a, m, "You think you can run?!");
    if ((m.left -= dt) <= 0) {
      if (!m.warned) {
        m.warned = true;
        m.left = 4.5;
        shoot(m, d, true);
        H.toast("MUGGER<small>“I'm not playing! Cash. NOW.”</small>", 2400);
      } else toShoot(a, m, "Have it your way!");
    }
    return;
  }
  if (m.stage === "shoot") {
    fight(m, dt);
    if (m.t > 6 || d > 30) flee(a, m);
    return;
  }
  if (m.stage === "flee") {
    // off down the alley, and away
    const [ex, ez] = W(a, 0, a.depth - 0.5);
    p.gun.setEnabled(false);
    const there = walkTo(a, p, ex, ez, m.stolen ? 4.6 : 3.2, dt, 1.2);
    if ((there && (!inView(p.x, p.z) || d > 22)) || m.t > 30) {
      removeGoon(p);
      m.gone = true;
      a.mug = null;
      if (mugging === a) mugging = null;
      if (m.stolen) H.toast(`GONE<small>The mugger got away with $${m.stolen}</small>`, 2600);
    }
  }
}
function toShoot(a, m, line) {
  m.stage = "shoot";
  m.t = 0;
  arm(m, true);
  m.cool = 0.25;
  if (line) H.toast(`MUGGER<small>“${line}”</small>`, 2000);
  // (the gang down the alley hears it)
  if (a.members.length && Math.hypot(me().x - a.x, me().z - a.z) < 30) goHostile(a);
}
function flee(a, m) {
  m.stage = "flee";
  m.t = 0;
  if (mugging === a) mugging = null;
  mugCool = 90;
}
function giveUp(a, m) {
  flee(a, m);
  mugCool = 30;
}

// ---------------------------------------------------------------- the deals
// how angry each gang is with you (deals robbed / busted); a payback squad at 2+
const heat = [0, 0];
const gangOf = (a) => (a.gang === GANGS[0] ? 0 : 1);
let hintShown = false;
const hand = (p, k = 0.55) => new V3(p.x + Math.sin(p.heading) * k, terrainH(p.x, p.z) + 1.1, p.z + Math.cos(p.heading) * k);
function smallBox(name, w, h, d, mat) {
  const b = MB.CreateBox(name, { width: w, height: h, depth: d }, scene);
  b.material = mat;
  b.isPickable = false;
  return b;
}
function spawnBuyer(a) {
  const z0 = sidewalkZ(a);
  // from whichever end you can't see (if either)
  let sd = R() < 0.5 ? 1 : -1;
  const [x1, z1] = W(a, sd * 24, z0);
  if (inView(x1, z1) && dist(x1, z1) < 60) sd = -sd;
  const [x, z] = W(a, sd * 24, z0);
  if (blocked(x, z, terrainH(x, z))) return;
  const k = Math.floor(R() * BUYERS.length);
  const p = spawnGoon(x, z, { key: "alBuy" + k, look: BUYERS[k], heading: 0 });
  p.gun.setEnabled(false);
  p.eventPed = true; // (a customer: bullets and fists pass them by)
  p.state = "walk";
  p.speed = 0;
  a.buyer = { p, sd, stage: "in", t: 0 };
}
function dropBuyer(a) {
  const b = a.buyer;
  if (!b) return;
  removeGoon(b.p);
  if (b.pkg) b.pkg.dispose();
  if (b.money) b.money.dispose();
  a.buyer = null;
}
function updateDeal(a, dt) {
  const D = a.dealer;
  if (!D || D.p.dead || D.gone || D.arrested) {
    if (a.buyer) runBuyer(a, dt);
    return;
  }
  const P = me(), dd = Math.hypot(P.x - D.p.x, P.z - D.p.z);
  if (a.mode === "calm" && a.dealState === "open" && !a.raid) {
    // a hold-up: he hands it over, then the alley comes for you
    if (a.robT) {
      D.p.heading = turn(D.p.heading, Math.atan2(P.x - D.p.x, P.z - D.p.z), dt * 6);
      a.robT -= dt;
      if (!a.robbed && a.robT < 1.4) {
        a.robbed = true;
        const amt = D.take;
        D.take = 0;
        addCash(amt);
        H.toast(`ROBBED THE DEALER<small>+$${amt} · now get out of there</small>`, 2600);
        H.sound("cash");
      }
      if (a.robT <= 0) {
        a.robT = 0;
        a.dealState = "robbed";
        goHostile(a, "He took the money! Get him!");
      }
      if (a.buyer) runBuyer(a, dt);
      return;
    }
    if (!a.buyer || a.buyer.stage !== "deal") D.p.heading = turn(D.p.heading, D.hh, dt * 3);
    if (a.lookout && !a.lookout.p.dead) {
      const L = a.lookout;
      L.p.heading = turn(L.p.heading, L.hh + Math.sin(performance.now() / 2300 + a.i) * 1.1, dt * 2);
    }
    // you, walking up to him
    if (dd < 3 && H.onFoot() && !a.greeted) {
      a.greeted = true;
      D.p.heading = Math.atan2(P.x - D.p.x, P.z - D.p.z);
      H.toast(`DEALER<small>“${H.armed() ? "Whoa — easy with that thing." : "You buying? … Nah. I don't know you. Walk on."}”</small>`, 2400);
    } else if (dd > 7) a.greeted = false;
    // customers
    if (!a.buyer && dist(a.x, a.z) < 90 && (a.buyT -= dt) <= 0) {
      spawnBuyer(a);
      a.buyT = RR(12, 26);
    }
  }
  const b = a.buyer;
  if (!b) return;
  if (a.mode !== "calm" || a.raid || a.dealState !== "open") return runBuyer(a, dt);
  b.t += dt;
  if (b.stage === "in") {
    const tx = D.p.x + Math.sin(D.hh) * 1.05, tz = D.p.z + Math.cos(D.hh) * 1.05;
    if (walkTo(a, b.p, tx, tz, 1.5, dt, 0.35)) {
      b.stage = "deal";
      b.t = 0;
      b.p.state = "work";
      b.p.pose = "serve";
      D.p.pose = "serve";
      b.p.heading = Math.atan2(D.p.x - b.p.x, D.p.z - b.p.z);
      D.p.heading = Math.atan2(b.p.x - D.p.x, b.p.z - D.p.z);
      b.money = smallBox("alMoney", 0.16, 0.04, 0.09, M.cash);
      b.pkg = smallBox("alPkg", 0.12, 0.08, 0.16, M.card);
      b.money.setEnabled(false);
      b.pkg.setEnabled(false);
    } else if (b.t > 40) b.stage = "out";
  } else if (b.stage === "deal") {
    // cash one way, a little package the other
    const u = (t0, t1) => Math.max(0, Math.min(1, (b.t - t0) / (t1 - t0)));
    const um = u(0.5, 1.2), up = u(1.0, 1.8);
    b.money.setEnabled(um > 0 && um < 1);
    b.pkg.setEnabled(up > 0 && up < 1);
    if (um > 0 && um < 1) b.money.position = V3.Lerp(hand(b.p), hand(D.p), um);
    if (up > 0 && up < 1) b.pkg.position = V3.Lerp(hand(D.p), hand(b.p), up);
    // seen: you've found a dealing spot
    if (!a.seen && dist(D.p.x, D.p.z) < 40 && inView(D.p.x, D.p.z)) {
      a.seen = true;
      if (!hintShown) {
        hintShown = true;
        H.toast("A DEAL, GOING DOWN<small>Rob the dealer (gun out, E) · bust it up · or call it in from a distance (E)</small>", 4200);
      }
    }
    if (b.t > 2.6) {
      D.take += 30 + Math.floor(R() * 30);
      D.p.pose = D.pose;
      b.money.dispose();
      b.pkg.dispose();
      b.money = b.pkg = null;
      b.stage = "out";
      b.t = 0;
    }
  } else runBuyer(a, dt);
}
// a customer leaving (or running, if there's trouble)
function runBuyer(a, dt) {
  const b = a.buyer;
  b.t += dt;
  if (b.stage === "in" || b.stage === "deal") {
    b.stage = "run";
    b.t = 0;
    if (b.pkg) { b.pkg.dispose(); b.pkg = null; }
    if (b.money) { b.money.dispose(); b.money = null; }
  }
  const run = b.stage === "run";
  const [ex, ez] = W(a, -b.sd * 26, sidewalkZ(a));
  const there = walkTo(a, b.p, ex, ez, run ? 4.2 : 1.5, dt, 1);
  if ((there && (!inView(b.p.x, b.p.z) || dist(b.p.x, b.p.z) > 40)) || b.t > 45) dropBuyer(a);
}

// ---------------------------------------------------------------- a raid (your tip-off)
// a patrol car at the kerb by the alley's mouth (its own side of the road)
function raidCar(a) {
  const e = a.e;
  for (const dir of [1, -1]) {
    const s = Math.max(4, Math.min(e.len - 4, a.sm - 7 * dir));
    const t = spawnPolice("car", e, s, dir), q = pathAt(e, s, Q);
    if ((t.vx - q.x) * a.s + (t.vz - q.z) * a.c > 0) {
      t.vx += a.s * 1.6;
      t.vz += a.c * 1.6;
      t.event = true;
      t.speed = 0;
      t.ctl = stopCar;
      t.beacon = policeKit().carBeacon.createInstance("beacon");
      t.beacon.parent = t.mesh;
      extraSirens.add(t);
      return t;
    }
    dropTraffic(t);
  }
  return null;
}
let forceRaid = null; // (tests: true = they shoot it out, false = they give up)
function startRaid(a) {
  a.raid = { stage: "coming", t: RR(12, 17), cops: [], car: null, mine: true, cuffs: 0 };
  H.toast("TIP-OFF<small>“Thanks, caller. Units are on the way — stay clear.”</small>", 3200);
  H.sound("start");
}
function arrive(a) {
  const R0 = a.raid, car = raidCar(a);
  if (!car) return endRaid(a, false);
  R0.car = car;
  // three officers out of the car, guns drawn
  const [lx0, lz0] = toLocal(a, car.vx, car.vz);
  for (let k = 0; k < 3; k++) {
    const ox = [-1.3, 1.3, 0][k];
    let [x, z] = W(a, lx0 + ox, Math.min(-0.8, lz0 + (k === 2 ? 1.2 : 2.2)));
    if (blocked(x, z, terrainH(x, z))) [x, z] = W(a, lx0 + ox * 1.7, sidewalkZ(a));
    const c = gunman(x, z, k === 1 ? COP2 : COP, "alCop" + k, a.ry, "cop");
    c.p.alley = false;
    c.p.eventPed = true; // (bullets meant for the dealers don't hit them)
    c.hp = 6;
    c.accK = 1.7; // (trained: they hit more than the street does)
    c.home = { x: car.vx, z: car.vz };
    c.roam = 30;
    arm(c, true);
    R0.cops.push(c);
  }
  if (a.lookout && !a.lookout.p.dead) H.toast("LOOKOUT<small>“FIVE-OH! Cops, cops!”</small>", 2200);
  else H.toast("POLICE<small>“Police! Hands where we can see them!”</small>", 2200);
  // give up, or shoot it out
  a.mode = "raid";
  if (forceRaid ?? R() < 0.5) {
    R0.stage = "shootout";
    for (const m of fighters(a)) arm(m, true);
  } else {
    R0.stage = "arrest";
    for (const m of [a.dealer, a.lookout]) if (m && !m.p.dead) { m.p.gun.setEnabled(false); m.p.state = "cower"; m.p.speed = 0; m.surrender = true; }
    // (the gang slips away down the alley)
    for (const m of living(a)) m.slip = true;
  }
  if (a.dealState === "open") a.dealState = "raided";
}
const nearestOf = (p, list) => {
  let b = null, bd = Infinity;
  for (const m of list) {
    const d = Math.hypot(m.p.x - p.x, m.p.z - p.z);
    if (d < bd) { bd = d; b = m; }
  }
  return b;
};
function updateRaid(a, dt) {
  const R0 = a.raid;
  if (!R0) return;
  if (R0.stage === "coming") {
    if ((R0.t -= dt) <= 0) arrive(a);
    return;
  }
  const cops = R0.cops.filter((c) => !c.p.dead && !c.gone);
  const crooks = fighters(a).filter((m) => !m.slip);
  // the gang slipping off the back of the alley
  for (const m of a.members) {
    if (!m.slip || m.gone || m.p.dead) continue;
    m.p.gun.setEnabled(false);
    const [ex, ez] = W(a, 0, a.depth - 0.5);
    if (walkTo(a, m.p, ex, ez, 3.2, dt, 1.2) && (!inView(m.p.x, m.p.z) || dist(m.p.x, m.p.z) > 30)) { removeGoon(m.p); m.gone = true; }
  }
  if (R0.stage === "shootout") {
    for (const m of crooks) {
      const c = nearestOf(m.p, cops);
      if (c) fight(m, dt, c);
    }
    for (const c of cops) {
      const m = nearestOf(c.p, crooks);
      if (m) fight(c, dt, m);
    }
    if (!crooks.length) R0.stage = "leave";
    else if (!cops.length) {
      H.toast("RAID FAILED<small>The dealers shot their way out</small>", 3000);
      a.mode = "cool";
      for (const m of crooks) arm(m, false);
      a.dealState = "busted";
      R0.mine = false;
      return endRaid(a, true);
    }
    return;
  }
  if (R0.stage === "arrest") {
    // each officer to the nearest one with their hands up; cuffs, then into the car
    const car = R0.car, waiting = crooks.filter((m) => m.surrender && !m.arrested);
    for (const c of cops) {
      const m = nearestOf(c.p, waiting);
      if (!m) { c.p.speed = 0; continue; }
      if (walkTo(a, c.p, m.p.x, m.p.z, 2.4, dt, 1.4)) {
        c.p.heading = turn(c.p.heading, Math.atan2(m.p.x - c.p.x, m.p.z - c.p.z), dt * 6);
        if ((m.cuffT = (m.cuffT || 0) + dt) > 1.6) {
          m.arrested = true;
          R0.cuffs++;
          if (R0.cuffs === 1) H.toast("ARRESTED<small>Into the back of the car they go</small>", 2400);
        }
      }
      c.p.state = "aim";
    }
    for (const m of crew(a)) {
      if (!m.arrested || m.gone) continue;
      if (walkTo(a, m.p, car.vx, car.vz, 1.4, dt, 2.4)) { removeGoon(m.p); m.gone = true; }
    }
    if (!crew(a).some((m) => m.surrender && !m.gone && !m.p.dead)) R0.stage = "leave";
    return;
  }
  if (R0.stage === "leave") {
    // back to the car, and done
    let back = 0;
    for (const c of cops) {
      c.p.gun.setEnabled(false);
      if (walkTo(a, c.p, R0.car.vx, R0.car.vz, 1.8, dt, 2.2)) { removeGoon(c.p); c.gone = true; back++; }
    }
    if (back === cops.length) {
      if (R0.mine && dist(a.x, a.z) < 150) {
        addCash(150);
        H.toast("RAID OVER<small>Crime Stoppers reward · +$150</small>", 3000);
        H.sound("cash");
      }
      endRaid(a, true);
    }
  }
}
// the raid's over: the car stays parked till you've gone, the officers go
function endRaid(a, keepCar) {
  const R0 = a.raid;
  if (!R0) return;
  for (const c of R0.cops) {
    if (c.gone) continue;
    if (keepCar && c.p.dead) leave(() => c.p.x, () => c.p.z, () => { removeGoon(c.p); c.gone = true; }, 6);
    else { removeGoon(c.p); c.gone = true; }
  }
  const car = R0.car;
  if (car) {
    const drop = () => { extraSirens.delete(car); if (!car.gone) dropTraffic(car); };
    if (keepCar) leave(() => car.vx, () => car.vz, drop, 6);
    else drop();
  }
  a.raid = null;
  if (a.mode === "raid") a.mode = "calm";
}
// things a scene leaves behind: cleared once you're away or not looking
const left = [];
function leave(x, z, drop, min = 6) {
  left.push({ t: 0, min, x, z, drop });
}
function tidy(dt) {
  for (let i = left.length - 1; i >= 0; i--) {
    const l = left[i];
    l.t += dt;
    const d = dist(l.x(), l.z());
    if (l.t > l.min && (d > 120 || (d > 45 && !inView(l.x(), l.z())))) {
      l.drop();
      left.splice(i, 1);
    }
  }
}

// ---------------------------------------------------------------- payback
let squad = null, squadT = 90;
function spawnSquad(gi) {
  const P = me(), g = GANGS[gi];
  const near = edges.filter((e) => e.len > 20 && e.xs.some((x, k) => Math.abs(x - P.x) < 120 && Math.abs(e.zs[k] - P.z) < 120));
  for (let i = 0; i < 400 && near.length; i++) {
    const strict = i < 250; // (a straight run at you if there is one; anywhere near, if not)
    const e = near[Math.floor(R() * near.length)], s = 3 + R() * (e.len - 6), q = pathAt(e, s, Q);
    const side = R() < 0.5 ? 1 : -1, off = e.w / 2 + e.sw * 0.5;
    const x = q.x + q.tz * side * off, z = q.z - q.tx * side * off;
    const d = dist(x, z);
    if (d < 35 || d > 70 || inView(x, z) || districtAt(x, z) !== "city" || blocked(x, z, terrainH(x, z))) continue;
    // (somewhere with a straight run at you: they don't know the back streets' way round)
    const ty = terrainH(x, z);
    if (strict && CB.shotClear && !CB.shotClear({ x, y: ty + 1.2, z }, { x: P.x, y: P.y + 1.2, z: P.z })) continue;
    const members = [];
    for (let k = 0; k < 3; k++) {
      let mx = x + q.tx * (k - 1) * 1.4, mz = z + q.tz * (k - 1) * 1.4;
      if (blocked(mx, mz, terrainH(mx, mz))) { mx = x; mz = z; }
      const m = gunman(mx, mz, g.looks[k], "al" + g.name + k, Math.atan2(P.x - mx, P.z - mz), "squad");
      m.roam = 14;
      arm(m, true);
      members.push(m);
    }
    squad = { gi, members, lostT: 0 };
    H.toast(`${g.name}<small>Payback for the deals you hit — they're coming for you</small>`, 3400);
    H.sound("alarm");
    return true;
  }
  return false;
}
function dropSquad() {
  if (!squad) return;
  for (const m of squad.members) if (!m.gone) removeGoon(m.p);
  squad = null;
}
function updateSquad(dt, night) {
  if (!squad) {
    const gi = heat[0] >= heat[1] ? 0 : 1;
    if (!night || heat[gi] < 2) return;
    const P = me();
    if ((squadT -= dt) > 0 || H.busy() || H.dead() || districtAt(P.x, P.z) !== "city") return;
    squadT = RR(150, 240);
    spawnSquad(gi);
    return;
  }
  const P = me(), live = squad.members.filter((m) => !m.p.dead);
  if (!live.length) {
    heat[squad.gi] = Math.max(0, heat[squad.gi] - 2);
    H.toast(`${GANGS[squad.gi].name}<small>Payback squad down. They'll think twice now</small>`, 2800);
    // (the bodies stay a while)
    for (const m of squad.members) leave(() => m.p.x, () => m.p.z, () => { removeGoon(m.p); m.gone = true; }, 8);
    squad = null;
    return;
  }
  for (const m of live) {
    m.home = { x: P.x, z: P.z };
    fight(m, dt);
  }
  const d = Math.min(...live.map((m) => dist(m.p.x, m.p.z)));
  squad.lostT = d > 130 || H.dead() ? squad.lostT + dt : 0;
  if (squad.lostT > 8 && !live.some((m) => inView(m.p.x, m.p.z) && dist(m.p.x, m.p.z) < 160)) dropSquad();
}

// ---------------------------------------------------------------- dropped cash
const cash = [];
function dropCash(x, z, amt, kind = "") {
  if (amt <= 0) return;
  const b = MB.CreateBox("alCashB", { width: 0.32, height: 0.12, depth: 0.18 }, scene);
  b.material = M.cash;
  b.isPickable = false;
  glow.addIncludedOnlyMesh(b);
  const y = terrainH(x, z);
  b.position.set(x, y + 0.25, z);
  cash.push({ b, x, z, y, amt, kind, t: 0 });
}
function updateCash(dt) {
  const P = me();
  for (let i = cash.length - 1; i >= 0; i--) {
    const c = cash[i];
    c.t += dt;
    c.b.rotation.y += dt * 2.2;
    c.b.position.y = c.y + 0.3 + Math.sin(c.t * 3) * 0.06;
    const d = Math.hypot(P.x - c.x, P.z - c.z);
    if (d < (H.onFoot() ? 1.5 : 2.6) && Math.abs(P.y - c.y) < 2.5) {
      addCash(c.amt);
      H.toast(`${c.kind === "mine" ? "YOUR MONEY BACK" : c.kind === "take" ? "THE NIGHT'S TAKE" : "CASH"}<small>+$${c.amt}</small>`, 1800);
      H.sound("cash");
    } else if (c.t < 150 && d < 250) continue;
    glow.removeIncludedOnlyMesh(c.b);
    c.b.dispose();
    cash.splice(i, 1);
  }
}

// ---------------------------------------------------------------- hits (from main.js: bullets, fists)
function whose(p) {
  for (const a of A) {
    if (a.mug && a.mug.p === p) return [a, a.mug];
    if (a.dealer && a.dealer.p === p) return [a, a.dealer];
    if (a.lookout && a.lookout.p === p) return [a, a.lookout];
    const m = a.members.find((q) => q.p === p);
    if (m) return [a, m];
  }
  if (squad) {
    const m = squad.members.find((q) => q.p === p);
    if (m) return [null, m];
  }
  return [null, null];
}
// true if p is one of ours (then it's handled)
export function alleyHit(p, dmg, fx, fz, how = "bullet") {
  if (!p.alley) return false;
  const [a, m] = whose(p);
  if (!m || p.dead) return true;
  m.hp -= dmg;
  if (how === "kick" || how === "punch") {
    m.stagger = how === "kick" ? 0.9 : 0.45;
    p.x += fx * (how === "kick" ? 1.2 : 0.4);
    p.z += fz * (how === "kick" ? 1.2 : 0.4);
  } else m.stagger = 0.18;
  // hitting a dealing spot: the gang won't forget
  if (a && (m.role === "dealer" || m.role === "lookout") && a.dealState === "open" && a.mode !== "raid") {
    a.dealState = "busted";
    heat[gangOf(a)]++;
  }
  if (m.hp <= 0) {
    down(m, fx, fz);
    if (m.role === "mug") {
      if (mugging === a) mugging = null;
      if (m.stolen) dropCash(p.x + fx * 0.8, p.z + fz * 0.8, m.stolen, "mine");
      dropCash(p.x - fz * 0.6, p.z + fx * 0.6, 30 + Math.floor(R() * 60));
      if (m.stage !== "flee") mugCool = 60;
    } else if (m.role === "dealer") dropCash(p.x, p.z, m.take || 40, "take");
    else dropCash(p.x, p.z, (m.role === "lookout" ? 15 : 20) + Math.floor(R() * 40));
    return true;
  }
  if (!a) return true; // (a payback squad: they're already after you)
  if (m.role === "mug") {
    if (m.stage === "lurk" || m.stage === "approach" || m.stage === "demand") {
      mugging = a;
      m.stage = "shoot";
      m.t = 0;
      arm(m, true);
    }
  } else if (a.mode !== "raid") goHostile(a, m.role === "dealer" || m.role === "lookout" ? "They're hitting the spot!" : "He's swinging at us!");
  return true;
}

// ---------------------------------------------------------------- for main.js
export function alleyPrompt() {
  const a = mugging, m = a && a.mug;
  if (!m || m.stage !== "demand") return "";
  const amt = mugAmount();
  return amt
    ? `<kbd>E</kbd> Hand over <b>$${amt}</b> · or fight back (punch / shoot) · ${Math.ceil(m.left)}`
    : `<kbd>E</kbd> Show him your empty pockets · or fight back · ${Math.ceil(m.left)}`;
}
export function alleyInteract() {
  const a = mugging, m = a && a.mug;
  if (!m || m.stage !== "demand") return false;
  const amt = mugAmount();
  if (amt) {
    addCash(-amt);
    m.stolen = amt;
    H.toast(`MUGGED<small>He took $${amt} · knock him down before he gets away and it's yours again</small>`, 3600);
    H.sound("fail");
  } else H.toast("MUGGER<small>“Broke? Seriously? Get outta here.”</small>", 2400);
  flee(a, m);
  return true;
}
// the dealing spots: rob the dealer (up close, gun out), or call it in (from a distance)
const openDeal = (a) => a.pop && a.dealer && !a.dealer.p.dead && !a.dealer.gone && a.dealState === "open" && !a.raid && !a.robT;
function nearDealer() {
  if (!H.onFoot() || H.dead()) return null;
  for (const a of A) if (openDeal(a) && (a.mode === "calm" || a.mode === "warn") && Math.hypot(me().x - a.dealer.p.x, me().z - a.dealer.p.z) < 2.8) return a;
  return null;
}
function tipSpot() {
  if (!H.onFoot() || H.dead()) return null;
  for (const a of A) {
    if (!openDeal(a) || !a.seen || a.mode !== "calm") continue;
    const d = Math.hypot(me().x - a.dealer.p.x, me().z - a.dealer.p.z);
    if (d > 9 && d < 45 && inView(a.dealer.p.x, a.dealer.p.z)) return a;
  }
  return null;
}
export function dealPrompt() {
  const a = nearDealer();
  if (a) return H.armed() ? "<kbd>E</kbd> Rob the dealer · gun on him, take the night's take" : "<b>Dealer</b> · “Walk on.” (draw your gun to rob him)";
  if (tipSpot()) return "<kbd>E</kbd> Call it in · tip off the police about the deal";
  return "";
}
export function dealInteract() {
  const a = nearDealer();
  if (a) {
    if (!H.armed()) return false;
    a.robT = 2.6;
    a.robbed = false;
    const D = a.dealer;
    D.p.state = "cower";
    D.p.speed = 0;
    heat[gangOf(a)]++;
    H.toast("DEALER<small>“Easy, easy! Take it — take it!”</small>", 2000);
    return true;
  }
  const t = tipSpot();
  if (t) {
    startRaid(t);
    return true;
  }
  return false;
}
// a fight here: the police don't count it
export function alleyCover(kind) {
  if (!["punch", "down", "shot"].includes(kind)) return false;
  if (squad) return true;
  for (const a of A) {
    if (!a.pop) continue;
    const near = dist(a.x, a.z) < 60;
    if (near && (a.mode === "hostile" || a.mode === "warn" || a.mode === "cool" || a.mode === "raid" || a.robT)) return true;
    if (near && a.mug && !a.mug.p.dead && a.mug.stage !== "lurk") return true;
  }
  return false;
}
export const alleyFight = () =>
  !!squad || A.some((a) => a.pop && (a.mode === "hostile" || (a.mug && !a.mug.p.dead && ["approach", "demand", "shoot"].includes(a.mug.stage))));
// for the minimap: whoever's shooting at you (red), cash (green), dealing spots
// you've found (purple), the officers on a raid (blue)
export function alleyMarkers() {
  const out = [];
  for (const a of A) {
    if (a.seen && lastNight && a.deal && a.dealState === "open") out.push({ x: a.x, z: a.z, deal: true });
    if (!a.pop) continue;
    if (a.mode === "hostile") for (const m of fighters(a)) out.push({ x: m.p.x, z: m.p.z });
    if (a.mug && !a.mug.p.dead && ["approach", "demand", "shoot"].includes(a.mug.stage)) out.push({ x: a.mug.p.x, z: a.mug.p.z });
    if (a.raid) for (const c of a.raid.cops) if (!c.gone && !c.p.dead) out.push({ x: c.p.x, z: c.p.z, cop: true });
  }
  if (squad) for (const m of squad.members) if (!m.p.dead) out.push({ x: m.p.x, z: m.p.z });
  for (const c of cash) out.push({ x: c.x, z: c.z, cash: true });
  return out;
}
// you went down / left the world: everyone stands down
export function resetAlleys() {
  mugging = null;
  for (const a of A) if (a.pop) depopulate(a);
  dropSquad();
  squadT = 120;
  mugCool = 30;
}

// ---------------------------------------------------------------- every frame
let flickT = 0;
export function updateAlleys(dt) {
  if (!ready) return;
  const night = !!H.night();
  if (night !== lastNight) {
    setLit(night);
    if (night) {
      nightNo++;
      for (const a of A) {
        a.cleared = false;
        a.deal = roll(a.i + 101, nightNo) < 0.4;
        a.hasMug = !a.deal && roll(a.i, nightNo) < 0.6;
        a.dealState = "open";
        a.seen = false;
      }
    } else if (lastNight !== null) {
      // a new day: tempers cool
      heat[0] = Math.floor(heat[0] / 2);
      heat[1] = Math.floor(heat[1] / 2);
      dropSquad();
    }
    lastNight = night;
  }
  mugCool = Math.max(0, mugCool - dt);
  updateCash(dt);
  tidy(dt);
  if (H.away()) {
    if (A.some((a) => a.pop) || squad) resetAlleys();
    return;
  }
  // which alleys have people in them: the three nearest within 110 m (at night)
  const P = me();
  const near = night ? A.filter((a) => !a.cleared && Math.hypot(a.x - P.x, a.z - P.z) < 110).sort((a, b) => dist(a.x, a.z) - dist(b.x, b.z)).slice(0, 3) : [];
  for (const a of A) {
    const want = near.includes(a);
    if (want && !a.pop) populate(a);
    else if (!want && a.pop) {
      const d = dist(a.x, a.z), busy = a.mode === "hostile" || a.mode === "raid" || a.raid || mugging === a;
      if (d > 150 || (!busy && (d > 120 || !night) && !inView(a.x, a.z))) depopulate(a);
    }
    if (a.pop) {
      updateGang(a, dt);
      updateMugger(a, dt);
      updateDeal(a, dt);
      updateRaid(a, dt);
    }
  }
  updateSquad(dt, night);
  if (!night) return;
  // the flickering lamps, the steam
  flickT += dt;
  for (const F of M.flick) {
    const s = Math.sin(flickT * 13 + F.ph) + Math.sin(flickT * 31 + F.ph * 2.3) + Math.sin(flickT * 0.7 + F.ph);
    const on = s > -0.6 ? 1 : 0.08;
    if (on !== F.on) {
      F.on = on;
      F.b.emissiveColor = hex("#ffb25a").scale(on);
      F.p.emissiveColor = hex("#ff9a3a").scale(on);
      F.w.emissiveColor = hex("#ff9a3a").scale(on);
    }
  }
  for (const s of steams) {
    // (only near you: far off it's a few specks, and each puff is a draw)
    const near = Math.abs(s.x - P.x) < 70 && Math.abs(s.z - P.z) < 70;
    if (near !== s.on) {
      s.on = near;
      for (const q of s.st) q.p.setEnabled(near);
    }
    if (!near) continue;
    for (const q of s.st) {
      const u = (flickT * 0.35 + q.ph) % 1;
      q.p.position.set(s.x + Math.sin(u * 5 + q.ph * 9) * 0.25, s.y + 0.2 + u * 2.6, s.z);
      q.p.scaling.setAll(0.6 + u * 1.4);
      q.m.alpha = Math.sin(u * Math.PI) * 0.7;
    }
  }
}
const mstate = (m) => m && { x: +m.p.x.toFixed(1), z: +m.p.z.toFixed(1), dead: !!m.p.dead, st: m.p.state, gone: !!m.gone, arrested: !!m.arrested };
export const alleyState = () => ({
  n: A.length,
  night: lastNight,
  mugCool,
  mugging: mugging ? mugging.i : null,
  cash: cash.map((c) => c.amt),
  heat: heat.slice(),
  squad: squad && { gang: GANGS[squad.gi].name, members: squad.members.map(mstate) },
  alleys: A.map((a) => ({
    i: a.i, x: Math.round(a.x), z: Math.round(a.z), w: +a.w.toFixed(1), depth: a.depth, gang: a.gang.name, pop: !!a.pop, mode: a.mode,
    cleared: a.cleared, hasMug: a.hasMug, deal: a.deal, dealState: a.dealState, seen: a.seen,
    members: a.members.map(mstate),
    mug: a.mug && { stage: a.mug.stage, x: +a.mug.p.x.toFixed(1), z: +a.mug.p.z.toFixed(1), dead: !!a.mug.p.dead, stolen: a.mug.stolen },
    dealer: a.dealer && { ...mstate(a.dealer), take: a.dealer.take }, lookout: mstate(a.lookout),
    buyer: a.buyer && { stage: a.buyer.stage, t: +a.buyer.t.toFixed(1) },
    raid: a.raid && { stage: a.raid.stage, t: +a.raid.t.toFixed(1), cops: a.raid.cops.map(mstate), car: !!a.raid.car, cuffs: a.raid.cuffs },
  })),
});
// (tests) the alleys' frames
export const alleyList = () => A;
// (tests) skip the waits
export const alleyTest = {
  mugCool: (v) => (mugCool = v),
  heat: (g, v) => (heat[g] = v),
  squadNow: () => { squadT = 0; },
  raidShoot: (v) => (forceRaid = v),
  raidNow: () => { for (const a of A) if (a.raid && a.raid.stage === "coming") a.raid.t = 0; },
};
