// scarlet.js — Scarlet Row: a downtown block that comes alive at night.
//
// One street (lower Manhattan, between the river and the towers) of clubs,
// bars and late-night places, all made up:
//   PULSE and AFTERDARK (nightclubs), SMOKE & HONEY (a jazz lounge),
//   VELVET ROOM (a cabaret bar), NEON KOI (karaoke) — you can go into these
//   (clubs.js builds the room) — plus CHERRY BAR and the LUCKY STAR DINER.
// By day it's a quiet street: the shutters are down and the signs are off.
// At dusk the shutters go up and the street turns red: neon over every door
// with its colour pooled on the wet-looking pavement, strings of lanterns
// zig-zagging overhead, a haze in the air, bouncers on the doors and queues
// behind the ropes, people drifting between the bars, a busker, two food
// carts, and each door's music spilling out onto the street (sound.js).
import { edges, pathAt } from "./roads.js";
import { scene, glow, hex, clamp, query, pointIn, canvasTex, terrainH, addSolidR } from "./engine.js";
import { spawnGoon, removeGoon } from "./people.js";
import { watchers, spawnPatrolNear, patrolsNear } from "./police.js";

// hooks from main.js: pos (getter), night(), wanted(), away(), camDir(), toast(html, ms)
let H = {};
const MB = BABYLON.MeshBuilder, TN = BABYLON.TransformNode, C3 = BABYLON.Color3;
let seed = 424242;
const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const RR = (a, b) => a + (b - a) * R();

// the venues: which side of the street (+1 / -1 of the road's left normal)
// and how far along it; kind: club / lounge (enterable) or bar / diner
const VENUES = [
  { id: 1, name: "PULSE", kind: "club", side: 1, s: 28, col: "#ff2fd0", col2: "#2ff3ff", style: "house", what: "nightclub", fw: 12, queue: 5 },
  { id: 2, name: "SMOKE & HONEY", kind: "lounge", theme: "jazz", side: 1, s: 66, col: "#ffb347", col2: "#ffd7a0", style: "jazz", what: "jazz lounge", fw: 10 },
  { id: 3, name: "CHERRY BAR", kind: "bar", side: 1, s: 121, col: "#ff3355", col2: "#ffc0cc", what: "bar", fw: 8 },
  { id: 4, name: "VELVET ROOM", kind: "lounge", theme: "cabaret", side: -1, s: 22, col: "#ff2a4d", col2: "#ffc06b", style: "jazz", what: "cabaret bar", fw: 10 },
  { id: 5, name: "AFTERDARK", kind: "club", side: -1, s: 54, col: "#8a4bff", col2: "#39ff7a", style: "house", what: "nightclub", fw: 12, queue: 4 },
  { id: 6, name: "NEON KOI", kind: "lounge", theme: "karaoke", side: -1, s: 98, col: "#2ff3ff", col2: "#ff7ad9", style: "pop", what: "karaoke bar", fw: 10 },
  { id: 7, name: "LUCKY STAR DINER", kind: "diner", side: -1, s: 131, col: "#5fe0ff", col2: "#ff5f7a", what: "diner", fw: 9 },
];
const enterable = (v) => v.kind === "club" || v.kind === "lounge";

let E = null; // the street (a road edge)
let built = false, shownNear = null, lit = null, crowdOn = false;
const root = new TN("scarletRow", scene);
const nightOnly = []; // meshes shown only at night
const dayOnly = []; // (the shutters)
const signs = []; // { m, tex } — lit at night, painted by day
const people = [];
const walkers = [];
let busker = null, carts = [], hazes = [], steam = [], roxy = null, patrolT = 3;
const beat = [];
let mid = { x: 0, z: 0 };

export function initScarlet(hooks) {
  H = hooks;
  // the street: lower Manhattan, from the riverside west to the avenue
  let best = null, bd = 40;
  for (const e of edges) {
    if (e.len < 150) continue;
    const q = pathAt(e, e.len / 2, {});
    const d = Math.hypot(q.x - 685, q.z + 416);
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  E = best;
  if (!E) return;
  const q = pathAt(E, 75, {});
  mid = { x: q.x, z: q.z };
  for (const v of VENUES) placeVenue(v);
}

// where the building face is, `side` of the road at s (scanning out from the kerb)
function facadeAt(s, side) {
  const q = pathAt(E, s, {}), nx = -q.tz * side, nz = q.tx * side;
  for (let o = E.w / 2; o < E.w / 2 + 16; o += 0.1) {
    const x = q.x + nx * o, z = q.z + nz * o;
    for (const so of query(x - 0.2, x + 0.2, z - 0.2, z + 0.2)) if (so.maxY > 4 && pointIn(so, x, 1.5, z, 0)) return o;
  }
  return E.w / 2 + E.sw + 0.4;
}
// a venue's frame: on its building's face, +z out to the street, +x along it
function placeVenue(v) {
  const q = pathAt(E, v.s, {}), nx = -q.tz * v.side, nz = q.tx * v.side;
  const d = facadeAt(v.s, v.side);
  v.fx = q.x + nx * d;
  v.fz = q.z + nz * d;
  v.ox = -nx; // out, toward the road
  v.oz = -nz;
  v.ry = Math.atan2(v.ox, v.oz);
  v.c = Math.cos(v.ry);
  v.sn = Math.sin(v.ry);
  v.y = terrainH(v.fx + v.ox, v.fz + v.oz);
  v.door = { x: v.fx + v.ox * 0.9, z: v.fz + v.oz * 0.9 };
  v.out = { x: v.fx + v.ox * 2.2, y: v.y, z: v.fz + v.oz * 2.2, yaw: v.ry };
}
const W = (v, lx, lz) => [v.fx + lx * v.c + lz * v.sn, v.fz - lx * v.sn + lz * v.c];

// ---------------------------------------------------------------- materials
let M = null;
const neonC = new Map();
function neon(col, k = 1) {
  const key = col + k;
  if (!neonC.has(key)) {
    const m = new BABYLON.StandardMaterial("scNeon" + key, scene);
    m.disableLighting = true;
    m.emissiveColor = hex(col).scale(k);
    m.fogEnabled = false;
    neonC.set(key, m);
  }
  return neonC.get(key);
}
function addMat(name, col, tex) {
  const m = new BABYLON.StandardMaterial(name, scene);
  m.disableLighting = true;
  m.emissiveColor = hex(col);
  if (tex) m.opacityTexture = tex;
  m.alphaMode = BABYLON.Engine.ALPHA_ADD;
  m.disableDepthWrite = true;
  m.backFaceCulling = false;
  return m;
}
function materials() {
  if (M) return M;
  M = {};
  const l = (n, c, spec = 0.1) => {
    const m = new BABYLON.StandardMaterial("sc" + n, scene);
    m.diffuseColor = hex(c);
    m.specularColor = new C3(spec, spec, spec);
    return m;
  };
  M.frame = l("Frame", "#141318", 0.3);
  M.steel = l("Steel", "#8a8f98", 0.6);
  M.brass = l("Brass", "#b8924a", 0.7);
  M.rope = l("Rope", "#a3122e", 0.1);
  M.wood = l("Wood", "#4a2c1a");
  M.cartBody = l("CartBody", "#b9bec6", 0.6);
  M.shutterTex = canvasTex("scShutter", 128, (c, Wd) => {
    for (let y = 0; y < Wd; y += 8) {
      const g = c.createLinearGradient(0, y, 0, y + 8);
      g.addColorStop(0, "#9a9ca2");
      g.addColorStop(0.5, "#6b6d73");
      g.addColorStop(1, "#4a4c52");
      c.fillStyle = g;
      c.fillRect(0, y, Wd, 8);
    }
  });
  M.shutter = l("Shutter", "#ffffff", 0.2);
  M.shutter.diffuseTexture = M.shutterTex;
  // (the windows: dark glass by day, the room's colour glowing through at night)
  M.glassDay = l("GlassDay", "#1d2530", 0.8);
  // a pool of light (on the pavement), fading out from the near edge
  M.poolTex = canvasTex(
    "scPool",
    128,
    (c, Wd, Hh) => {
      c.clearRect(0, 0, Wd, Hh);
      const g = c.createLinearGradient(0, 0, 0, Hh);
      g.addColorStop(0, "rgba(255,255,255,0.5)");
      g.addColorStop(0.35, "rgba(255,255,255,0.22)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, Wd, Hh);
      // (soft at the sides)
      const s = c.createLinearGradient(0, 0, Wd, 0);
      s.addColorStop(0, "rgba(0,0,0,1)");
      s.addColorStop(0.25, "rgba(0,0,0,0)");
      s.addColorStop(0.75, "rgba(0,0,0,0)");
      s.addColorStop(1, "rgba(0,0,0,1)");
      c.globalCompositeOperation = "destination-out";
      c.fillStyle = s;
      c.fillRect(0, 0, Wd, Hh);
      c.globalCompositeOperation = "source-over";
    },
    false,
  );
  M.poolTex.hasAlpha = true;
  M.poolTex.wrapU = M.poolTex.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
  M.hazeTex = canvasTex(
    "scHaze",
    128,
    (c, Wd) => {
      c.clearRect(0, 0, Wd, Wd);
      for (let i = 0; i < 12; i++) {
        const x = 30 + ((i * 53) % 70), y = 34 + ((i * 29) % 60), r = 24 + ((i * 17) % 22);
        const g = c.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, "rgba(255,255,255,0.18)");
        g.addColorStop(1, "rgba(255,255,255,0)");
        c.fillStyle = g;
        c.fillRect(0, 0, Wd, Wd);
      }
    },
    false,
  );
  M.hazeTex.hasAlpha = true;
  M.awningTex = canvasTex("scAwning", 128, (c, Wd) => {
    for (let i = 0; i < 8; i++) {
      c.fillStyle = i % 2 ? "#f2efe8" : "#c41e3a";
      c.fillRect(i * 16, 0, 16, Wd);
    }
  });
  M.awning = l("Awning", "#ffffff", 0.05);
  M.awning.diffuseTexture = M.awningTex;
  M.steamTex = canvasTex(
    "scSteam",
    64,
    (c, Wd) => {
      c.clearRect(0, 0, Wd, Wd);
      const g = c.createRadialGradient(32, 32, 0, 32, 32, 30);
      g.addColorStop(0, "rgba(255,255,255,0.5)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      c.fillStyle = g;
      c.fillRect(0, 0, Wd, Wd);
    },
    false,
  );
  M.steamTex.hasAlpha = true;
  return M;
}

// ---------------------------------------------------------------- building helpers
const statics = []; // (merged by material once the street is built)
function keep(m, o = {}) {
  m.isPickable = false;
  if (!o.dyn && !o.noMerge && m.getClassName() === "Mesh") statics.push({ m, cat: o.night ? "n" : o.day ? "d" : "a", glow: !!o.glow });
  if (o.parent !== null) m.parent = o.parent || root;
  if (o.glow) glow.addIncludedOnlyMesh(m);
  if (o.night) nightOnly.push(m);
  if (o.day) dayOnly.push(m);
  if (!o.dyn) m.freezeWorldMatrix();
  return m;
}
function bx(w, h, d, mat, x, y, z, o = {}) {
  const m = MB.CreateBox("scBox", { width: w, height: h, depth: d }, scene);
  m.material = mat;
  m.position.set(x, y + h / 2, z);
  if (o.ry) m.rotation.y = o.ry;
  return keep(m, o);
}
function plane(w, h, mat, x, y, z, ry = 0, o = {}) {
  const m = MB.CreatePlane("scPlane", { width: w, height: h, sideOrientation: o.both ? BABYLON.Mesh.DOUBLESIDE : BABYLON.Mesh.FRONTSIDE }, scene);
  m.material = mat;
  m.position.set(x, y, z);
  m.rotation.y = ry;
  if (o.rx) m.rotation.x = o.rx;
  return keep(m, o);
}
// a venue's sign: neon tube round the edge (or not), white-hot letters in
// the venue's colour; vertical = a blade sign, letters stacked
function signTex(text, col, col2, w, h, vertical, script) {
  const cw = vertical ? Math.round((1024 * w) / h) : 1024, ch = vertical ? 1024 : Math.round((1024 * h) / w);
  const tex = canvasTex(
    "scSign" + text + (vertical ? "V" : ""),
    cw,
    (c, Wd, Hh) => {
      c.clearRect(0, 0, Wd, Hh);
      c.lineJoin = "round";
      c.shadowColor = col;
      c.shadowBlur = 24;
      c.strokeStyle = col2;
      c.lineWidth = 8;
      const r = Math.min(Wd, Hh) * 0.12, x0 = 14, y0 = 14, x1 = Wd - 14, y1 = Hh - 14;
      c.beginPath();
      c.moveTo(x0 + r, y0);
      c.arcTo(x1, y0, x1, y1, r);
      c.arcTo(x1, y1, x0, y1, r);
      c.arcTo(x0, y1, x0, y0, r);
      c.arcTo(x0, y0, x1, y0, r);
      c.closePath();
      c.stroke();
      c.textAlign = "center";
      c.textBaseline = "middle";
      const font = script ? "italic 800" : "900";
      if (vertical) {
        const letters = [...text.replace(/ /g, "")];
        const step = (Hh - 60) / letters.length, fs = Math.min(step * 0.9, Wd * 0.72);
        c.font = `${font} ${fs}px system-ui, sans-serif`;
        letters.forEach((ch, i) => {
          const y = 30 + step * (i + 0.5);
          c.lineWidth = 10;
          c.strokeStyle = col;
          c.strokeText(ch, Wd / 2, y);
          c.fillStyle = "#fff6fa";
          c.fillText(ch, Wd / 2, y);
        });
      } else {
        let fs = Hh * 0.6;
        c.font = `${font} ${fs}px system-ui, sans-serif`;
        while (c.measureText(text).width > Wd * 0.86 && fs > 16) c.font = `${font} ${(fs -= 4)}px system-ui, sans-serif`;
        c.lineWidth = 12;
        c.strokeStyle = col;
        c.strokeText(text, Wd / 2, Hh / 2 + 4);
        c.shadowBlur = 12;
        c.fillStyle = "#fff6fa";
        c.fillText(text, Wd / 2, Hh / 2 + 4);
      }
    },
    true,
    ch,
  );
  tex.hasAlpha = true;
  return tex;
}
function signMat(name, tex) {
  const m = new BABYLON.StandardMaterial("scSignM" + name, scene);
  m.opacityTexture = tex;
  m.fogEnabled = false;
  signs.push({ m, tex });
  return m;
}
// one-sided sign plane (faces +z of its parent), a dark plate behind
function flatSign(parent, text, col, col2, w, h, x, y, z, o = {}) {
  const tex = signTex(text, col, col2, w, h, false, o.script);
  const p = plane(w, h, signMat(text, tex), x, y, z + 0.06, Math.PI, { parent, glow: true });
  bx(w * 0.96, h * 0.9, 0.1, M.frame, x, y - h * 0.45, z, { parent });
  return p;
}
// a blade sign: sticks out from the wall, readable from both ways up the street
function bladeSign(parent, text, col, col2, h, x, y, z) {
  const w = 1.1, tex = signTex(text, col, col2, w, h, true);
  const m = signMat(text + "V", tex);
  for (const [ry, dx] of [[Math.PI / 2, 0.07], [-Math.PI / 2, -0.07]]) plane(w, h, m, x + dx, y, z, ry, { parent, glow: true });
  bx(0.12, h * 0.98, w * 0.98, M.frame, x, y - h * 0.49, z, { parent });
  bx(0.06, 0.06, 0.9, M.steel, x, y + h / 2 - 0.3, z - 0.75, { parent });
  bx(0.06, 0.06, 0.9, M.steel, x, y - h / 2 + 0.3, z - 0.75, { parent });
}

// the glow through a venue's windows: its colour, soft lights, people's
// shapes against them
function windowMat(v) {
  if (v.winM) return v.winM;
  const tex = canvasTex("scWin" + v.id, 256, (c, Wd, Hh) => {
    const g = c.createLinearGradient(0, 0, 0, Hh);
    g.addColorStop(0, v.col);
    g.addColorStop(1, "#140610");
    c.fillStyle = g;
    c.globalAlpha = v.kind === "diner" ? 0.85 : 0.6;
    c.fillRect(0, 0, Wd, Hh);
    c.globalAlpha = 1;
    for (let i = 0; i < 16; i++) {
      const x = (i * 71) % Wd, y = 14 + ((i * 37) % 60), r = 6 + ((i * 13) % 12);
      const b = c.createRadialGradient(x, y, 0, x, y, r);
      b.addColorStop(0, i % 3 ? v.col2 : "#ffffff");
      b.addColorStop(1, "rgba(0,0,0,0)");
      c.fillStyle = b;
      c.globalAlpha = 0.55;
      c.fillRect(x - r, y - r, r * 2, r * 2);
    }
    c.globalAlpha = 1;
    c.fillStyle = "rgba(10,4,12,0.85)";
    for (let i = 0; i < (v.kind === "club" ? 9 : 5); i++) {
      const x = 14 + ((i * 97) % (Wd - 28)), y = Hh - 30 - ((i * 23) % 22), s = 0.8 + ((i * 7) % 5) * 0.08;
      c.beginPath();
      c.arc(x, y, 9 * s, 0, Math.PI * 2);
      c.fill();
      c.beginPath();
      c.ellipse(x, y + 32 * s, 20 * s, 22 * s, 0, Math.PI, 0);
      c.fill();
      c.fillRect(x - 20 * s, y + 32 * s, 40 * s, Hh);
    }
  }, false, 128);
  const m = new BABYLON.StandardMaterial("scWinM" + v.id, scene);
  m.disableLighting = true;
  m.emissiveTexture = tex;
  m.fogEnabled = false;
  v.winM = m;
  return m;
}

// ---------------------------------------------------------------- the street, built once (on first approach)
function build() {
  built = true;
  materials();
  for (const v of VENUES) buildFront(v);
  buildLanterns();
  buildHaze();
  carts = [buildCart(89, 1, "LATE NIGHT TACOS", "#ffcf2f"), buildCart(70, -1, "HOT NOODLES", "#ff6a3d")];
  mergeStatics();
  root.freezeWorldMatrix();
}
// hundreds of little boxes and panels → one mesh per material (and per
// day / night / always, and glowing or not): a few dozen draws for the street
function mergeStatics() {
  const groups = new Map();
  for (const st of statics) {
    if (st.m.isDisposed()) continue;
    const k = st.m.material.uniqueId + st.cat + st.glow;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(st);
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const meshes = list.map((st) => st.m);
    for (const m of meshes) {
      if (list[0].glow) glow.removeIncludedOnlyMesh(m);
      m.unfreezeWorldMatrix();
      m.computeWorldMatrix(true);
    }
    const merged = BABYLON.Mesh.MergeMeshes(meshes, true, true);
    if (!merged) continue;
    merged.name = "scMerged";
    merged.isPickable = false;
    merged.parent = root;
    merged.freezeWorldMatrix();
    if (list[0].glow) glow.addIncludedOnlyMesh(merged);
    if (list[0].cat === "n") nightOnly.push(merged);
    if (list[0].cat === "d") dayOnly.push(merged);
  }
  for (const arr of [nightOnly, dayOnly]) {
    const live = arr.filter((m) => !m.isDisposed());
    arr.length = 0;
    arr.push(...live);
  }
  statics.length = 0;
}
function buildFront(v) {
  const f = new TN("scFront" + v.id, scene);
  f.parent = root;
  f.position.set(v.fx, v.y, v.fz);
  f.rotation.y = v.ry;
  f.computeWorldMatrix(true);
  const fw = v.fw, col = v.col, col2 = v.col2;
  const club = v.kind === "club";
  // the shopfront: a dark frame, glass either side of the door
  bx(fw, 4.2, 0.24, M.frame, 0, 0, 0.12, { parent: f });
  const gw = (fw - 3.2) / 2;
  for (const sx of [-1, 1]) {
    const gx = sx * (1.6 + gw / 2);
    plane(gw - 0.3, 2.6, M.glassDay, gx, 1.75, 0.25, Math.PI, { parent: f, day: true });
    plane(gw - 0.3, 2.6, windowMat(v), gx, 1.75, 0.25, Math.PI, { parent: f, night: true });
    bx(0.06, 2.6, 0.04, M.frame, gx, 0.45, 0.27, { parent: f }); // (a mullion)
  }
  // the door: a dark recess, framed in light
  plane(2.2, 2.9, neon("#000000"), 0, 1.45, 0.25, Math.PI, { parent: f });
  const doorGlow = neon(col2, 0.5);
  plane(1.7, 2.5, doorGlow, 0, 1.3, 0.255, Math.PI, { parent: f, night: true });
  for (const [w, h, x, y] of [[0.07, 3.0, -1.13, 0], [0.07, 3.0, 1.13, 0], [2.33, 0.07, 0, 3.0]]) bx(w, h, 0.08, neon(col), x, y, 0.3, { parent: f, glow: true, night: true });
  // the shutter (down all day)
  plane(fw - 0.3, 3.6, M.shutter, 0, 1.8, 0.31, Math.PI, { parent: f, day: true });
  // a canopy over the door
  const cw = club ? 5 : 3.6;
  bx(cw, 0.2, 1.9, M.frame, 0, 3.35, 0.95, { parent: f });
  bx(cw + 0.04, 0.05, 0.05, neon(col), 0, 3.32, 1.9, { parent: f, glow: true, night: true });
  plane(cw - 0.3, 1.6, neon(col2, 0.6), 0, 3.33, 0.95, 0, { parent: f, rx: -Math.PI / 2, night: true });
  // the signs
  flatSign(f, v.name, col, col2, Math.min(fw * 0.85, 9), v.kind === "diner" ? 1.4 : 1.7, 0, 5.15, 0.25, { script: v.kind === "lounge" });
  if (v.kind !== "bar") bladeSign(f, v.kind === "diner" ? "OPEN 24H" : v.name.split(" ")[0], col2, col, 3.6, fw / 2 - 0.6, 7.0, 1.2);
  // colour pooled on the pavement (and smeared down the wet street)
  const pm = addMat("scPoolM" + v.id, col, M.poolTex);
  pm.zOffset = -6;
  const pool = MB.CreateGround("scPool", { width: fw * 0.95, height: 8.5 }, scene);
  pool.material = pm;
  pool.position.set(0, 0.04, 4.35);
  pool.rotation.y = Math.PI; // (the bright edge at the wall)
  keep(pool, { parent: f, night: true });
  // the rope (clubs and lounges), the bouncer's spot
  if (enterable(v)) {
    const rx0 = 1.6, rx1 = club ? 5.4 : 3.6;
    const posts = club ? [rx0, (rx0 + rx1) / 2, rx1] : [rx0, rx1];
    for (const px of posts) {
      const p = MB.CreateCylinder("scPost", { diameter: 0.08, height: 0.95, tessellation: 8 }, scene);
      p.material = M.brass;
      p.position.set(px, 0.475, 1.6);
      keep(p, { parent: f, night: true });
      const k = MB.CreateSphere("scKnob", { diameter: 0.13, segments: 6 }, scene);
      k.material = M.brass;
      k.position.set(px, 0.98, 1.6);
      keep(k, { parent: f, night: true });
    }
    for (let i = 0; i < posts.length - 1; i++) {
      const a = posts[i], b = posts[i + 1], pts = [];
      for (let j = 0; j <= 8; j++) {
        const t = j / 8;
        pts.push(new BABYLON.Vector3(a + (b - a) * t, 0.9 - Math.sin(t * Math.PI) * 0.22, 1.6));
      }
      const tube = MB.CreateTube("scRope", { path: pts, radius: 0.035, tessellation: 6 }, scene);
      tube.material = M.rope;
      keep(tube, { parent: f, night: true });
    }
  }
  v.front = f;
}
// strings of lanterns zig-zagging over the street
function buildLanterns() {
  const cols = ["#ff2a4d", "#ff7ad9", "#ffb347"];
  const lists = cols.map(() => []);
  for (let s = 12, k = 0; s < 132; s += 13, k++) {
    const a = pathAt(E, s, {}), b = pathAt(E, s + 6.5, {});
    const da = facadeAt(s, k % 2 ? 1 : -1) - 0.3, db = facadeAt(s + 6.5, k % 2 ? -1 : 1) - 0.3;
    const sa = k % 2 ? 1 : -1;
    const ax = a.x - a.tz * da * sa, az = a.z + a.tx * da * sa;
    const bxp = b.x + b.tz * db * sa, bzp = b.z - b.tx * db * sa;
    const y0 = terrainH(ax, az) + 8.2, y1 = terrainH(bxp, bzp) + 8.2;
    const pts = [];
    const n = 14;
    for (let j = 0; j <= n; j++) {
      const t = j / n, x = ax + (bxp - ax) * t, z = az + (bzp - az) * t, y = y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * 1.5;
      pts.push(new BABYLON.Vector3(x, y, z));
      if (j > 0 && j < n) lists[(j + k) % 3].push(BABYLON.Matrix.Translation(x, y - 0.12, z));
    }
    const wire = MB.CreateLines("scWire", { points: pts }, scene);
    wire.color = new C3(0.05, 0.05, 0.06);
    keep(wire, { night: true });
  }
  cols.forEach((c, i) => {
    const s = MB.CreateSphere("scBulb", { diameter: 0.26, segments: 4 }, scene);
    s.material = neon(c);
    s.thinInstanceAdd(lists[i]);
    keep(s, { glow: true, night: true, noMerge: true });
  });
}
function buildHaze() {
  for (let i = 0; i < 7; i++) {
    const s = 10 + i * 19, q = pathAt(E, s, {});
    const m = addMat("scHazeM" + i, i % 2 ? "#ff2a4d" : "#b0306a", M.hazeTex);
    m.alpha = 0.45;
    const p = plane(26, 9, m, q.x, terrainH(q.x, q.z) + 4.5, q.z, 0, { night: true, dyn: true });
    p.billboardMode = BABYLON.Mesh.BILLBOARDMODE_Y;
    hazes.push({ p, m, ph: i * 1.7 });
  }
}
// a food cart on the pavement (and its steam)
function buildCart(s, side, label, col) {
  const q = pathAt(E, s, {}), nx = -q.tz * side, nz = q.tx * side;
  const d = facadeAt(s, side) - 1.5;
  const x = q.x + nx * d, z = q.z + nz * d, y = terrainH(x, z), ry = Math.atan2(-nx, -nz);
  const f = new TN("scCart", scene);
  f.parent = root;
  f.position.set(x, y, z);
  f.rotation.y = ry;
  f.computeWorldMatrix(true);
  bx(2.4, 1.0, 1.1, M.cartBody, 0, 0.25, 0, { parent: f });
  bx(2.5, 0.05, 1.2, M.steel, 0, 1.25, 0, { parent: f });
  for (const sx of [-1, 1]) {
    const w = MB.CreateCylinder("scWheel", { diameter: 0.5, height: 0.08, tessellation: 12 }, scene);
    w.material = M.frame;
    w.rotation.z = Math.PI / 2;
    w.position.set(sx * 1.0, 0.25, 0.58);
    keep(w, { parent: f });
  }
  for (const sx of [-1.15, 1.15]) bx(0.05, 1.2, 0.05, M.steel, sx, 1.3, -0.5, { parent: f });
  const aw = bx(2.7, 0.08, 1.7, M.awning, 0, 2.5, 0.1, { parent: f });
  aw.rotation.x = -0.18;
  flatSign(f, label, col, "#ffffff", 2.3, 0.5, 0, 2.15, 0.6);
  bx(2.2, 0.04, 0.04, neon(col), 0, 1.22, 0.61, { parent: f, glow: true, night: true });
  addSolidR(x, z, ry, 1.25, 0.6, y, y + 1.3);
  const st = [];
  for (let i = 0; i < 3; i++) {
    const m = new BABYLON.StandardMaterial("scSteamM", scene);
    m.disableLighting = true;
    m.emissiveColor = new C3(0.55, 0.5, 0.52);
    m.opacityTexture = M.steamTex;
    m.disableDepthWrite = true;
    const p = MB.CreatePlane("scSteam", { size: 0.9 }, scene);
    p.material = m;
    p.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
    p.position.set(x, y + 1.4, z);
    keep(p, { night: true, dyn: true, parent: null });
    st.push({ p, m, ph: i / 3 });
  }
  steam.push({ st, x, y, z });
  return { x, z, y, ry, nx, nz, label };
}

// ---------------------------------------------------------------- people (at night, while you're near)
const LOOKS = [
  { shirt: "#e8336f", sleeve: "#e8336f", skin: "#e0b08c", hair: "#1a1a1a", pants: "#16161c", build: 0.92, longHair: true },
  { shirt: "#1b1b1f", sleeve: "#1b1b1f", skin: "#8d5a3c", hair: "#111111", pants: "#2c3e7a", build: 1.05 },
  { shirt: "#2fd3ff", sleeve: "#1d1f24", skin: "#c08462", hair: "#3a2414", pants: "#222222", build: 1.0 },
  { shirt: "#f4f4f4", sleeve: "#f4f4f4", skin: "#e8c4a0", hair: "#d8b25a", pants: "#3a2a4a", build: 0.95, longHair: true },
  { shirt: "#ffcf2f", sleeve: "#1b1b1f", skin: "#6b4430", hair: "#0d0d0d", pants: "#1b1b1f", build: 1.0 },
  { shirt: "#7a3bff", sleeve: "#7a3bff", skin: "#d9a17a", hair: "#7a2a1a", pants: "#202020", build: 0.9, longHair: true },
  { shirt: "#c41e3a", sleeve: "#c41e3a", skin: "#f0cfb2", hair: "#2a1c12", pants: "#1a1a1e", build: 0.88, longHair: true },
  { shirt: "#3a3f4a", sleeve: "#5a3a22", skin: "#a8724f", hair: "#1a1a1a", pants: "#2a2d35", build: 1.08, beard: true },
];
const BOUNCER = { shirt: "#0f0f12", sleeve: "#0f0f12", skin: "#7a5038", hair: "#0d0d0d", pants: "#0f0f12", build: 1.28, bald: true };
const VENDOR = { shirt: "#f2efe8", sleeve: "#f2efe8", skin: "#c99772", hair: "#1a1a1a", pants: "#3a3f4a", build: 1.0 };
const ROXY = { shirt: "#d4145a", sleeve: "#1a1a1e", skin: "#c99772", hair: "#0d0d0d", pants: "#141416", build: 0.9, longHair: true };
const COP = { shirt: "#1d2f5a", sleeve: "#1d2f5a", skin: "#a8724f", hair: "#1a1a1a", pants: "#141a2a", build: 1.08 };
const MUSO = { shirt: "#6b4a2a", sleeve: "#6b4a2a", skin: "#e3bc98", hair: "#8a5a2a", pants: "#2c3e7a", build: 0.95, beard: true, longHair: true };
const boosted = new Set();
function person(x, z, heading, look, key, state = "work", pose = "phone") {
  const p = spawnGoon(x, z, { key, look, heading });
  p.gun.setEnabled(false);
  p.eventPed = true; // (fists and bullets pass them by)
  p.state = state;
  p.pose = pose;
  p.speed = 0;
  p.heading = heading;
  p.phase = R() * 10;
  if (!boosted.has(key)) {
    boosted.add(key);
    // (under the neon: their clothes catch some of the colour)
    for (const part of ["Skin", "Hair", "Shirt", "Sleeve", "Pants"]) {
      const m = scene.getMaterialByName("goon_" + key + part);
      if (m) m.emissiveColor = m.diffuseColor.scale(0.22);
    }
  }
  people.push(p);
  return p;
}
let lookN = 0;
const guest = (x, z, heading, pose, state = "work") => {
  const n = lookN++ % LOOKS.length;
  return person(x, z, heading, LOOKS[n], "scGuest" + n, state, pose);
};
function spawnCrowd() {
  crowdOn = true;
  seed = 777;
  for (const v of VENUES) {
    const P = (lx, lz) => W(v, lx, lz);
    if (enterable(v)) {
      const [bx0, bz0] = P(-1.7, 1.0);
      v.bouncer = person(bx0, bz0, v.ry + 0.25, BOUNCER, "scBouncer", "work", "lean");
      for (let i = 0; i < (v.queue || 0); i++) {
        const [qx, qz] = P(2.0 + i * 0.85 + RR(-0.1, 0.1), 0.95 + RR(-0.1, 0.15));
        guest(qx, qz, v.ry - Math.PI / 2 + RR(-0.4, 0.4), ["phone", "chat", "drink", "phone"][i % 4], i % 3 === 1 ? "chat" : "work");
      }
    } else {
      // a couple outside the bar / the diner
      for (let i = 0; i < 2; i++) {
        const [gx, gz] = P(-2.6 + i * 0.9, 1.4);
        guest(gx, gz, v.ry + (i ? -1.9 : 1.6), i ? "drink" : "chat", i ? "work" : "chat");
      }
    }
  }
  // Roxy, who runs PULSE (she has work for you: nightjobs.js)
  {
    const v = VENUES[0], [x, z] = W(v, -3.5, 1.3);
    roxy = person(x, z, v.ry + 0.5, ROXY, "scRoxy", "work", "phone");
  }
  // two officers on the beat, by the far end of the row
  {
    const q = pathAt(E, 138, {}), nx = -q.tz, nz = q.tx;
    for (const k of [0, 1]) {
      const d = E.w / 2 + 1.3 + k * 0.9, x = q.x + nx * d + q.tx * k * 0.8, z = q.z + nz * d + q.tz * k * 0.8;
      const c = person(x, z, Math.atan2(-nx, -nz) + (k ? -0.6 : 0.4), COP, "scCop", "work", "inspect");
      beat.push(c);
      watchers.add(c);
    }
  }
  // the food carts: a cook behind each, someone eating
  for (const c of carts) {
    person(c.x + c.nx * 0.85, c.z + c.nz * 0.85, c.ry, VENDOR, "scVendor", "work", "vendor");
    guest(c.x - c.nx * 1.0 + c.nz * 0.6, c.z - c.nz * 1.0 - c.nx * 0.6, c.ry + Math.PI + 0.3, "eat");
    guest(c.x - c.nx * 1.1 - c.nz * 0.7, c.z - c.nz * 1.1 + c.nx * 0.7, c.ry + Math.PI - 0.4, "phone");
  }
  // the busker (by the stoops between AFTERDARK and NEON KOI), two listening
  {
    const s = 77, side = -1, q = pathAt(E, s, {}), nx = -q.tz * side, nz = q.tx * side, d = facadeAt(s, side) - 1.2;
    const x = q.x + nx * d, z = q.z + nz * d, ry = Math.atan2(-nx, -nz);
    busker = person(x, z, ry, MUSO, "scBusker", "work", "busk");
    const g = MB.CreateCylinder("scGuitar", { diameter: 0.42, height: 0.12, tessellation: 12 }, scene);
    g.material = M.wood;
    g.parent = busker.root;
    g.rotation.x = Math.PI / 2;
    g.rotation.z = 0.5;
    g.position.set(0.02, 0.98, 0.22);
    g.isPickable = false;
    const neck = MB.CreateBox("scNeck", { width: 0.06, height: 0.7, depth: 0.04 }, scene);
    neck.material = M.frame;
    neck.parent = g;
    neck.position.set(0, 0.05, -0.4);
    neck.rotation.x = Math.PI / 2;
    neck.isPickable = false;
    const cs = MB.CreateBox("scCase", { width: 1.0, height: 0.1, depth: 0.4 }, scene);
    cs.material = M.rope;
    cs.parent = busker.root;
    cs.position.set(0.1, 0.05, 0.75);
    cs.isPickable = false;
    busker.x0 = x;
    busker.z0 = z;
    for (const [ox, oz, h] of [[-1.5, 1.7, 0.4], [1.3, 1.8, -0.5]]) {
      const lx = x + Math.cos(ry) * ox + Math.sin(ry) * oz, lz = z - Math.sin(ry) * ox + Math.cos(ry) * oz;
      guest(lx, lz, ry + Math.PI + h, "watch");
    }
  }
  // people out for the night, drifting up and down
  for (let i = 0; i < 10; i++) {
    const side = i % 2 ? 1 : -1, s = RR(12, 130), dir = R() < 0.5 ? 1 : -1;
    const p = guest(0, 0, 0, "phone", "walk");
    p.walkSide = side;
    p.walkS = s;
    p.walkDir = dir;
    p.walkD = E.w / 2 + RR(0.7, 1.4);
    p.walkV = RR(1.05, 1.45);
    p.walkStop = RR(4, 14);
    p.walkT = 0;
    walkers.push(p);
    placeWalker(p, 0);
  }
}
function clearCrowd() {
  crowdOn = false;
  for (const c of beat) watchers.delete(c);
  beat.length = 0;
  roxy = null;
  for (const p of people) removeGoon(p);
  people.length = 0;
  walkers.length = 0;
  busker = null;
  for (const v of VENUES) v.bouncer = null;
}
function placeWalker(p, dt) {
  if (p.walkT > 0) {
    p.walkT -= dt;
    if (p.walkT <= 0) {
      p.state = "walk";
      p.walkStop = RR(6, 16);
    }
    return;
  }
  p.walkStop -= dt;
  if (p.walkStop <= 0) {
    // stop a while: a call, a look at the signs
    p.state = "work";
    p.pose = R() < 0.6 ? "phone" : "watch";
    p.speed = 0;
    p.walkT = RR(3, 8);
    p.heading += p.pose === "watch" ? (p.walkSide > 0 ? 1 : -1) * 0.9 * p.walkDir : 0;
    return;
  }
  p.walkS += p.walkDir * p.walkV * dt;
  if (p.walkS < 8 || p.walkS > 136) {
    p.walkDir *= -1;
    p.walkS = clamp(p.walkS, 8, 136);
  }
  const q = pathAt(E, p.walkS, {}), nx = -q.tz * p.walkSide, nz = q.tx * p.walkSide;
  p.x = q.x + nx * p.walkD;
  p.z = q.z + nz * p.walkD;
  p.heading = Math.atan2(q.tx * p.walkDir, q.tz * p.walkDir);
  p.speed = p.walkV;
  p.state = "walk";
}

// ---------------------------------------------------------------- every frame
let inZone = false, zoneCool = 0;
export function updateScarlet(dt) {
  if (!E) return;
  const p = H.pos, away = H.away();
  const dm = Math.hypot(p.x - mid.x, p.z - mid.z);
  if (!built) {
    if (dm < 520 && !away) build();
    else return;
  }
  const near = !away && dm < 480;
  if (near !== shownNear) {
    shownNear = near;
    root.setEnabled(near);
    for (const s of steam) for (const q of s.st) q.p.setEnabled(near && !!lit);
  }
  const night = H.night();
  if (night !== lit) setLit(night);
  // the crowd: only at night, only while you're close
  const wantCrowd = night && !away && dm < 230;
  if (wantCrowd && !crowdOn) spawnCrowd();
  else if (crowdOn && (!night || (!away && dm > 290))) clearCrowd();
  if (!near) return;
  const t = performance.now() / 1000;
  if (night) {
    for (const h of hazes) h.m.alpha = 0.32 + 0.1 * Math.sin(t * 0.4 + h.ph);
    for (const s of steam)
      for (const q of s.st) {
        const k = (t * 0.45 + q.ph) % 1;
        q.p.position.set(s.x + Math.sin(t + q.ph * 6) * 0.15, s.y + 1.45 + k * 1.6, s.z);
        q.p.scaling.setAll(0.6 + k * 1.2);
        q.m.alpha = (1 - k) * 0.55;
      }
    // signs buzz now and then (one letter-tube flickers)
    for (const [i, sg] of signs.entries()) {
      const f = Math.sin(t * 13 + i * 7) > 0.995 || (i === 4 && Math.sin(t * 3.1) > 0.97);
      sg.tex.level = f ? 0.35 : 1;
    }
  }
  if (crowdOn && !away) for (const w of walkers) placeWalker(w, dt);
  // the beat cops: when you're wanted, on the radio
  for (const c of beat) c.pose = H.wanted() ? "phone" : "inspect";
  // the police keep a couple of cars about the row at night
  if (night && !away && dm < 320 && (patrolT -= dt) <= 0) {
    patrolT = 8;
    if (patrolsNear(mid.x, mid.z, 300) < 2) spawnPatrolNear(mid.x, mid.z, Math.random() < 0.75 ? "car" : "bike");
  }
  // the street's name as you come into it
  zoneCool = Math.max(0, zoneCool - dt);
  const z = !away && onStreet(p.x, p.z);
  if (z && !inZone && zoneCool <= 0) {
    zoneCool = 30;
    H.toast(
      night
        ? "SCARLET ROW<small>Clubs, bars and late nights · walk up to a door</small>"
        : "SCARLET ROW<small>Quiet by day · the doors open at night</small>",
      3200,
    );
  }
  inZone = z;
}
function onStreet(x, z) {
  // (along the edge: project onto its chord)
  const a = pathAt(E, 0, {}), b = pathAt(E, E.len, {});
  const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
  const u = ((x - a.x) * dx + (z - a.z) * dz) / L, v = Math.abs((x - a.x) * -dz + (z - a.z) * dx) / L;
  return u > 4 && u < 140 && v < 12;
}
function setLit(night) {
  lit = night;
  for (const m of nightOnly) m.setEnabled(night);
  for (const m of dayOnly) m.setEnabled(!night);
  for (const { m, tex } of signs) {
    if (night) {
      m.disableLighting = true;
      m.diffuseTexture = null;
      m.emissiveTexture = tex;
    } else {
      m.disableLighting = false;
      m.emissiveTexture = null;
      m.diffuseTexture = tex;
    }
  }
}

// ---------------------------------------------------------------- doors, prompts
function doorNear(p) {
  if (!E || !built) return null;
  for (const v of VENUES) {
    if (Math.abs(p.x - v.door.x) > 2 || Math.abs(p.z - v.door.z) > 2) continue;
    if (Math.hypot(p.x - v.door.x, p.z - v.door.z) < 1.8 && Math.abs(p.y - v.y) < 2) return v;
  }
  return null;
}
export function scarletPrompt(p) {
  const v = doorNear(p);
  if (!v) return "";
  if (!H.night()) return `<b>${v.name}</b> · opens at night`;
  if (!enterable(v)) return v.kind === "diner" ? `<b>${v.name}</b> · every booth's taken` : `<b>${v.name}</b> · full tonight, try next door`;
  if (H.wanted()) return `The bouncer shakes his head: <b>not with the police after you</b>`;
  return `<kbd>E</kbd> Go into <b>${v.name}</b> · ${v.what}`;
}
// E at a door: { v } to go in, { why } if not
export function scarletDoor(p) {
  const v = doorNear(p);
  if (!v) return null;
  if (!H.night() || !enterable(v)) return { why: "" };
  if (H.wanted()) return { why: "THE BOUNCER<small>“Not with the cops on your tail. Lose them first.”</small>" };
  return { v };
}
// for nightjobs.js: the venues you can go into, Roxy, and whether a spot is
// on (or right by) the row
export const scarletVenues = () => VENUES.filter(enterable);
export const scarletRoxy = () => roxy;
export const scarletEdge = () => E;
export function scarletNear(x, z, pad = 0) {
  if (!E) return false;
  const a = pathAt(E, 0, {}), b = pathAt(E, E.len, {});
  const dx = b.x - a.x, dz = b.z - a.z, L = Math.hypot(dx, dz);
  const u = ((x - a.x) * dx + (z - a.z) * dz) / L, v = Math.abs((x - a.x) * -dz + (z - a.z) * dx) / L;
  return u > -pad && u < 145 + pad && v < 12 + pad;
}
// where you come out (in front of the door, facing the street)
export const scarletExit = (v) => v.out;

// ---------------------------------------------------------------- sound, map
// the nearest open door of each kind of music
export function scarletAudio() {
  if (!lit || !shownNear || !E) return null;
  const p = H.pos, cd = H.camDir(), best = {};
  for (const v of VENUES) {
    if (!enterable(v)) continue;
    const dx = v.door.x - p.x, dz = v.door.z - p.z, d = Math.hypot(dx, dz, (p.y - v.y) * 0.7);
    if (d > 75 || (best[v.style] && best[v.style].dist < d)) continue;
    const l = Math.hypot(dx, dz) || 1;
    best[v.style] = { style: v.style, dist: d, pan: (dx * cd.z - dz * cd.x) / l };
  }
  const out = Object.values(best);
  return out.length ? out : null;
}
export function scarletBusk() {
  if (!busker) return null;
  const p = H.pos, cd = H.camDir(), dx = busker.x - p.x, dz = busker.z - p.z, d = Math.hypot(dx, dz), l = d || 1;
  return d < 34 ? { dist: d, pan: (dx * cd.z - dz * cd.x) / l } : null;
}
export function scarletMarkers() {
  if (!lit || !E) return [];
  return VENUES.filter(enterable).map((v) => ({ x: v.door.x, z: v.door.z, col: v.col }));
}
export const scarletState = () => ({
  edge: E && E.id,
  built,
  lit,
  crowd: people.length,
  venues: VENUES.map((v) => ({ name: v.name, door: v.door && { x: +v.door.x.toFixed(1), z: +v.door.z.toFixed(1) }, y: v.y, ry: v.ry })),
});
