// pitHall.js — Cellar Nine: where the illegal fights are, and what it looks
// like. (The fights are pit.js.) Like the boxing hall, it's a world of its own:
// built when you go in, out at the interiors' origin on the "inside" layer, so
// nothing of the city is drawn, and taken down when you leave.
//
// On the street: a rusty shutter and a steel door with no name on it, a red
// lamp, a 9 in spray paint. Down below: a concrete cellar, pipes, one big lamp
// swinging on its chain over a circle on the floor, oil drums burning, and the
// crowd standing right round the fight and up on the gantries. There are no
// ropes. What there is: crates and drums at the edge, that break when somebody
// is thrown into them, and the crowd, who throw you back in.
import { scene, hex, canvasTex, makeXF, makeSolid, captureSolids, removeSolid, LITE } from "./engine.js";
import { INSIDE_MASK, RENDER_SHIFT } from "./interiors.js";
import { folkReady } from "./folk.js";
import { findFront, anyone, poseCrowd } from "./boxingHall.js";

const O = RENDER_SHIFT, MB = BABYLON.MeshBuilder, TN = BABYLON.TransformNode, C3 = BABYLON.Color3, V3 = BABYLON.Vector3;
export const PIT = { name: "CELLAR NINE", door: null, out: null, ry: 0 };
export const EDGE = 4.25; // how far from the middle you can stand
export const PDOOR = { x: 0, z: -11.6 }, GATE = { x: 0, z: -5.7 };
let seed = 90909;
const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const RR = (a, b) => a + (b - a) * R();

const std = (name, col, em = 0.12, spec = 0.05) => {
  const m = new BABYLON.StandardMaterial(name, scene);
  m.diffuseColor = hex(col); m.emissiveColor = hex(col).scale(em); m.specularColor = new C3(spec, spec, spec);
  return m;
};
// spray paint: soft edges, drips
function spray(c, text, x, y, size, col, font = "Impact, 'Arial Narrow', sans-serif") {
  c.save();
  c.textAlign = "center"; c.textBaseline = "middle"; c.font = `900 ${size}px ${font}`;
  c.shadowColor = col; c.shadowBlur = size * 0.09; c.fillStyle = col; c.globalAlpha = 0.9;
  c.fillText(text, x, y);
  c.shadowBlur = 0;
  const w = c.measureText(text).width;
  for (let i = 0; i < 5; i++) c.fillRect(x - w * 0.42 + ((i * 0.23 + 0.07) % 0.9) * w, y + size * 0.2, size * 0.028, size * (0.25 + 0.3 * ((i * 7) % 5) / 5));
  c.restore();
}

// ---------------------------------------------------------------- the street door
let front = null, lampM = null;
export function placePit(busy) {
  const at = findFront(busy);
  if (!at) return false;
  Object.assign(PIT, at);
  front = new TN("pitFront", scene);
  front.position.set(PIT.fx, PIT.y, PIT.fz);
  front.rotation.y = PIT.ry;
  front.computeWorldMatrix(true);
  const lists = new Map();
  const box = (w, h, d, m, x, y, z) => {
    const b = MB.CreateBox("pitF", { width: w, height: h, depth: d }, scene);
    b.position.set(x, y + h / 2, z);
    b.parent = front;
    (lists.get(m) || lists.set(m, []).get(m)).push(b);
  };
  const wall = std("pitFWall", "#26272b", 0.05), steel = std("pitFSteel", "#4a4e55", 0.06, 0.4), rust = std("pitFRust", "#5d3a26", 0.05), wood = std("pitFWood", "#6d5233", 0.05);
  lampM = std("pitFLamp", "#ff3020", 1);
  box(6.4, 3.4, 0.14, wall, 0, 0, 0.05);
  for (let i = 0; i < 15; i++) box(3.1, 0.15, i % 2 ? 0.1 : 0.14, rust, -1.25, 0.05 + i * 0.19, 0.16); // the shutter
  box(0.12, 3, 0.2, steel, -2.86, 0, 0.18); box(0.12, 3, 0.2, steel, 0.36, 0, 0.18); box(3.4, 0.34, 0.34, steel, -1.25, 2.9, 0.2);
  box(1.06, 2.25, 0.1, steel, 1.7, 0, 0.16); box(0.42, 0.12, 0.05, wall, 1.7, 1.6, 0.22); box(0.06, 0.3, 0.09, rust, 2.1, 0.95, 0.25); // the door, its slot, its handle
  box(0.2, 0.2, 0.2, lampM, 1.7, 2.55, 0.24); box(0.34, 0.05, 0.34, steel, 1.7, 2.77, 0.26);
  box(0.8, 0.7, 0.7, wood, -3.7, 0, 0.6); box(0.6, 0.55, 0.6, wood, -3.6, 0.7, 0.55); box(0.7, 0.6, 0.7, wood, 3.4, 0, 0.55);
  for (const [m, l] of lists) {
    const k = BABYLON.Mesh.MergeMeshes(l, true, true);
    k.material = m; k.isPickable = false; k.parent = null; k.freezeWorldMatrix(); k.setParent(front);
  }
  const t = canvasTex("pitF9", 256, (c, w) => { c.clearRect(0, 0, w, w); spray(c, "9", w / 2, w * 0.45, 190, "#e2e4e8"); spray(c, "→", w * 0.5, w * 0.88, 60, "#c9301f", "system-ui"); });
  t.hasAlpha = true;
  const m = new BABYLON.StandardMaterial("pitF9M", scene);
  m.diffuseTexture = t; m.useAlphaFromDiffuseTexture = true; m.emissiveColor = new C3(0.3, 0.3, 0.3); m.specularColor = C3.Black();
  const p = MB.CreatePlane("pitF9P", { size: 1.9 }, scene);
  p.material = m; p.position.set(-1.25, 1.6, 0.262); p.rotation.y = Math.PI; p.parent = front; p.isPickable = false;
  return true;
}
export function showPitFront(p, away) {
  if (!front) return;
  const on = !away && Math.hypot(p.x - PIT.fx, p.z - PIT.fz) < 200;
  if (front.isEnabled() !== on) front.setEnabled(on);
}

// ---------------------------------------------------------------- the cellar
let hall = null;
export const inCellar = () => hall;
export function buildCellar(rows) {
  seed = 90909;
  const solids = [], groups = new Map(), loose = [], own = [], texs = [];
  captureSolids(solids);
  const solid = (x, z, hw, hd, y0, y1, ry = 0) => makeSolid(makeXF(O.x + x, O.z + z, ry), -hw, y0, -hd, hw, y1, hd);
  const put = (m, material, dyn) => {
    m.material = material; m.isPickable = false; m.layerMask = INSIDE_MASK;
    if (dyn) loose.push(m);
    else (groups.get(material) || groups.set(material, []).get(material)).push(m);
    return m;
  };
  const box = (w, h, d, m, x, y, z, o = {}) => {
    const q = { width: w, height: h, depth: d };
    if (o.tile) q.faceUV = [0, 1, 2, 3, 4, 5].map((i) => new BABYLON.Vector4(0, 0, (i > 1 && i < 4 ? h : w) / o.tile, (i > 3 ? d : i > 1 ? d : h) / o.tile));
    const b = MB.CreateBox("pitB", q, scene);
    b.position.set(x, y + h / 2, z);
    b.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0);
    if (o.solid) solid(x, z, w / 2, d / 2, y, y + h, o.ry || 0);
    return put(b, m, o.dyn);
  };
  const cyl = (dt, db, h, m, x, y, z, o = {}) => {
    const b = MB.CreateCylinder("pitC", { diameterTop: dt, diameterBottom: db, height: h, tessellation: o.tess || 14 }, scene);
    b.position.set(x, y + h / 2, z);
    b.rotation.set(o.rx || 0, 0, o.rz || 0);
    if (o.solid) solid(x, z, db / 2, db / 2, y, y + h);
    return put(b, m, o.dyn);
  };
  const keep = (m) => (own.push(m), m), mat = (...a) => keep(std("pitM" + own.length, ...a));
  const texMat = (t, em, o = {}) => {
    const m = keep(new BABYLON.StandardMaterial("pitT" + own.length, scene));
    if (o.lit === false) { m.disableLighting = true; m.emissiveTexture = t; m.diffuseColor = C3.Black(); }
    else { m.diffuseTexture = t; m.emissiveColor = new C3(em, em, em); }
    if (o.alpha) { t.hasAlpha = true; m.opacityTexture = t; }
    m.specularColor = o.spec ? new C3(o.spec, o.spec, o.spec) : C3.Black();
    texs.push(t);
    return m;
  };
  const addM = (col, t) => {
    const m = keep(new BABYLON.StandardMaterial("pitA" + own.length, scene));
    m.disableLighting = true; m.emissiveColor = hex(col); m.opacityTexture = t; m.alphaMode = BABYLON.Engine.ALPHA_ADD; m.disableDepthWrite = true; m.backFaceCulling = false;
    if (!texs.includes(t)) texs.push(t);
    return m;
  };
  const plane = (w, h, m, x, y, z, ry, o = {}) => {
    const p = MB.CreatePlane("pitP", { width: w, height: h }, scene);
    p.position.set(x, y, z); p.rotation.set(o.rx || 0, ry, o.rz || 0);
    return put(p, m, o.dyn);
  };

  // ---- concrete, damp, pipes
  const conc = (dark, lines) => (c, w) => {
    c.fillStyle = dark; c.fillRect(0, 0, w, w);
    for (let i = 0; i < 1500; i++) { const l = (i * 37) % 40; c.fillStyle = `rgba(${l + 40},${l + 40},${l + 44},.22)`; c.fillRect((i * 173) % w, (i * 311) % w, 2 + (i % 5), 2 + ((i * 3) % 4)); }
    for (let i = 0; i < 14; i++) { c.fillStyle = "rgba(10,12,12,.12)"; c.fillRect((i * 97) % w, 0, 6 + ((i * 13) % 22), w); }
    if (lines) { c.strokeStyle = "rgba(0,0,0,.5)"; c.lineWidth = 3; c.strokeRect(0, 0, w, w); for (const x of [40, w - 40]) for (const y of [40, w - 40]) { c.beginPath(); c.arc(x, y, 5, 0, 7); c.fillStyle = "rgba(0,0,0,.55)"; c.fill(); } }
  };
  const wallM = texMat(canvasTex("pitWall", 256, conc("#4b4c4c", true)), 0.05), floorM = texMat(canvasTex("pitFloor", 256, conc("#33343a")), 0.05), ceilM = mat("#17181b", 0.1);
  const steel = mat("#595e66", 0.1, 0.35), rust = mat("#6d4027", 0.1), dark = mat("#17181b", 0.1), wood = mat("#7c5c36", 0.14), wood2 = mat("#644827", 0.14), red = mat("#8d1c17", 0.18);
  box(20, 0.4, 21.4, floorM, 0, -0.4, -1.4, { solid: true, tile: 3 });
  box(20, 0.3, 21.4, ceilM, 0, 5.4, -1.4);
  for (const [w, d, x, z] of [[0.4, 21.4, -9.8, -1.4], [0.4, 21.4, 9.8, -1.4], [20, 0.4, 0, -12.1], [20, 0.4, 0, 9.3]]) box(w, 5.4, d, wallM, x, 0, z, { solid: true, tile: 2.7 });
  for (let z = -10; z <= 8; z += 3.6) { box(19.4, 0.34, 0.26, dark, 0, 5.06, z); }
  for (const [x, z] of [[-9.2, -7], [9.2, -7], [-9.2, 8.7], [9.2, 8.7]]) box(0.8, 5.4, 0.8, wallM, x, 0, z, { solid: true, tile: 2.7 });
  for (const [x, y, dd, m] of [[-9.3, 4.6, 0.26, rust], [-9.35, 4.25, 0.14, steel], [9.3, 4.6, 0.2, steel], [9.36, 4.3, 0.12, rust]]) cyl(dd, dd, 21, m, x, y - 10.5, -1.4, { rx: Math.PI / 2 });
  for (const y of [4.75, 4.45]) cyl(0.16, 0.16, 19.4, y > 4.5 ? rust : steel, 0, y - 9.7, 8.95, { rz: Math.PI / 2 });
  const strip = keep(new BABYLON.StandardMaterial("pitStrip", scene)); strip.disableLighting = true; strip.emissiveColor = hex("#ff2a1a");
  for (const x of [-9.55, 9.55]) for (const z of [-4.5, 0.5, 5.5]) box(0.06, 0.06, 2.6, strip, x, 3.55, z);
  box(5, 0.06, 0.06, strip, 0, 3.75, 9.05);
  // what's sprayed on the walls
  const tag = (w, h, x, y, z, ry, draw) => plane(w, h, texMat(canvasTex("pitTag" + own.length, 512, (c, a, b) => { c.clearRect(0, 0, a, b); draw(c, a, b); }, true, Math.round((512 * h) / w)), 0.12, { alpha: true }), x, y, z, ry);
  tag(6.4, 1.5, 0, 4.35 - 1.7, -11.86, Math.PI, (c, w, h) => { spray(c, "NO NAMES · NO RULES", w / 2, h * 0.42, 54, "#e4e2dc"); });
  tag(3.4, 3.4, -5.6, 1.9, 9.06, 0, (c, w) => { spray(c, "9", w / 2, w * 0.42, 400, "#c62a1c"); });
  tag(5.2, 1.3, 4.6, 1.75, 9.06, 0, (c, w, h) => { spray(c, "STAY DOWN", w / 2, h * 0.42, 84, "#d8d6cf"); });
  tag(5, 1.5, 9.56, 1.7, 1.5, Math.PI / 2, (c, w, h) => { spray(c, "CASH ONLY", w / 2, h * 0.42, 92, "#d9a52a"); });
  tag(4.4, 1.4, -9.56, 1.7, 1.5, -Math.PI / 2, (c, w, h) => { spray(c, "GET UP", w / 2, h * 0.42, 112, "#4aa3c7"); });
  // the way out
  box(1.5, 2.4, 0.12, red, 0, 0, -11.84); box(1.8, 0.14, 0.18, steel, 0, 2.4, -11.82); box(0.14, 2.4, 0.18, steel, -0.83, 0, -11.82); box(0.14, 2.4, 0.18, steel, 0.83, 0, -11.82);

  // ---- the floor they fight on
  const circle = texMat(canvasTex("pitCircle", 1024, (c, w) => {
    conc("#5b5b5d")(c, w);
    c.lineWidth = 15; c.strokeStyle = "rgba(214,176,42,.85)"; c.beginPath(); c.arc(w / 2, w / 2, w * 0.452, 0, 7); c.stroke();
    c.save(); c.globalAlpha = 0.42; spray(c, "9", w / 2, w * 0.5, 430, "#6b1a13"); c.restore();
    // scuffs, cracks, old stains
    for (let i = 0; i < 240; i++) { c.strokeStyle = `rgba(${i % 2 ? 20 : 150},${i % 2 ? 20 : 150},${i % 2 ? 22 : 150},.13)`; c.lineWidth = 2 + (i % 5); const x = (i * 379) % w, y = (i * 641) % w, a = i * 1.7; c.beginPath(); c.moveTo(x, y); c.lineTo(x + Math.cos(a) * 46, y + Math.sin(a) * 46); c.stroke(); }
    c.strokeStyle = "rgba(10,10,12,.7)"; c.lineWidth = 3;
    for (let k = 0; k < 5; k++) { let x = (k * 233 + 90) % w, y = (k * 409 + 60) % w; c.beginPath(); c.moveTo(x, y); for (let i = 0; i < 9; i++) { x += 34 * Math.cos(k * 1.4 + Math.sin(i * 2.1 + k)); y += 34 * Math.sin(k * 1.4 + Math.sin(i * 2.1 + k)); c.lineTo(x, y); } c.stroke(); }
    for (let k = 0; k < 9; k++) { const x = w * (0.2 + 0.6 * ((k * 0.37) % 1)), y = w * (0.2 + 0.6 * ((k * 0.61) % 1)), r = 14 + ((k * 17) % 30), g = c.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, "rgba(38,14,12,.5)"); g.addColorStop(1, "rgba(38,14,12,0)"); c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r); }
  }), 0.1);
  const disc = MB.CreateDisc("pitDisc", { radius: 4.95, tessellation: 48 }, scene);
  disc.rotation.x = Math.PI / 2; disc.position.y = 0.012;
  put(disc, circle);

  // ---- the lamp on its chain, and its light on the floor
  const glowT = canvasTex("pitGlow", 128, (c, w) => { const g = c.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, "rgba(255,255,255,.85)"); g.addColorStop(0.55, "rgba(255,255,255,.4)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.clearRect(0, 0, w, w); c.fillStyle = g; c.fillRect(0, 0, w, w); }, false);
  glowT.hasAlpha = true;
  const coneT = canvasTex("pitCone", 32, (c, w, h) => { c.clearRect(0, 0, w, h); const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "rgba(255,255,255,.3)"); g.addColorStop(0.8, "rgba(255,255,255,.02)"); g.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = g; c.fillRect(0, 0, w, h); }, false, 128);
  coneT.hasAlpha = true; coneT.wrapU = coneT.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
  const pivot = new TN("pitLamp", scene);
  pivot.position.y = 5.2;
  const bulb = keep(new BABYLON.StandardMaterial("pitBulb", scene)); bulb.disableLighting = true; bulb.emissiveColor = hex("#fff0cf");
  for (const m of [cyl(0.04, 0.04, 1.2, steel, 0, -1.2, 0, { dyn: true, tess: 6 }), cyl(0.2, 1.0, 0.34, dark, 0, -1.5, 0, { dyn: true, tess: 20 }), cyl(0.5, 0.5, 0.04, bulb, 0, -1.5, 0, { dyn: true, tess: 16 }), cyl(0.7, 5.6, 3.4, addM("#2b261b", coneT), 0, -4.9, 0, { dyn: true, tess: 24 })]) m.parent = pivot;
  const pool = MB.CreateDisc("pitPool", { radius: 4.9, tessellation: 40 }, scene);
  pool.rotation.x = Math.PI / 2; pool.position.y = 0.02;
  put(pool, addM("#4a3f2b", glowT), true);

  // ---- drums on fire
  const flameT = canvasTex("pitFlame", 64, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const g = c.createRadialGradient(32, 92, 2, 32, 84, 40); g.addColorStop(0, "rgba(255,246,190,1)"); g.addColorStop(0.35, "rgba(255,160,40,.85)"); g.addColorStop(0.75, "rgba(220,60,10,.35)"); g.addColorStop(1, "rgba(160,20,0,0)");
    c.fillStyle = g; c.beginPath(); c.moveTo(32, 2); c.bezierCurveTo(40, 40, 64, 60, 56, 100); c.bezierCurveTo(48, 128, 16, 128, 8, 100); c.bezierCurveTo(0, 62, 26, 44, 32, 2); c.fill();
  }, false, 128);
  flameT.hasAlpha = true;
  const flameM = addM("#ffb060", flameT), fires = [];
  for (const [x, z] of [[-7.9, -9.8], [7.9, -9.8], [-8.4, 7.8], [8.4, 7.8]]) {
    cyl(0.62, 0.6, 0.9, rust, x, 0, z, { solid: true });
    for (let i = 0; i < 3; i++) { const p = plane(0.5, 1, flameM, x + (i - 1) * 0.12, 1.25, z, 0, { dyn: true }); p.billboardMode = BABYLON.Mesh.BILLBOARDMODE_Y; fires.push({ p, ph: i * 2.1 + x }); }
  }

  // ---- things at the edge that break
  const crate = (x, y, z, s, ry) => [box(s, s, s, wood, x, y, z, { ry, dyn: true }), ...[0.02, s - 0.14].map((h) => box(s + 0.05, 0.12, s + 0.05, wood2, x, y + h, z, { ry, dyn: true }))];
  const props = [0.25, 0.75, 1.25, 1.75].map((k, i) => {
    const a = k * Math.PI, x = Math.sin(a) * 4.95, z = Math.cos(a) * 4.95;
    const m = i % 2 ? [cyl(0.56, 0.56, 0.86, rust, x, 0, z, { dyn: true }), cyl(0.59, 0.59, 0.05, steel, x, 0.28, z, { dyn: true }), cyl(0.59, 0.59, 0.05, steel, x, 0.58, z, { dyn: true }), cyl(0.5, 0.5, 0.8, red, x + Math.cos(a) * 0.6, 0, z - Math.sin(a) * 0.6, { dyn: true })]
      : [...crate(x, 0, z, 0.74, a + 0.2), ...crate(x + Math.cos(a) * 0.7, 0, z - Math.sin(a) * 0.7, 0.62, a - 0.3), ...crate(x + Math.cos(a) * 0.2, 0.74, z - Math.sin(a) * 0.2, 0.56, a + 0.6)];
    return { a, x, z, m, whole: true, wood: !(i % 2), on: true };
  });
  const bits = Array.from({ length: 22 }, (_, i) => {
    const b = box(0.09 + 0.06 * (i % 3), 0.035, 0.4 + 0.14 * (i % 4), i % 2 ? wood : wood2, 0, -3, 0, { dyn: true });
    b.setEnabled(false);
    return { b, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, rx: 0, ry: 0, wx: 0, wy: 0, live: false };
  });

  // ---- the bookmaker's corner, and the board
  box(2.2, 0.8, 0.8, wood2, 5.4, 0, -9.6, { solid: true }); for (let i = 0; i < 7; i++) box(0.2, 0.05 + 0.03 * (i % 3), 0.1, mat("#6f9a63", 0.2), 4.7 + i * 0.24, 0.8, -9.5 - 0.12 * (i % 2), { ry: 0.3 * (i % 3) });
  const boardT = new BABYLON.DynamicTexture("pitBoard", { width: 512, height: 640 }, scene, true);
  texs.push(boardT);
  const boardM = keep(new BABYLON.StandardMaterial("pitBoardM", scene)); boardM.disableLighting = true; boardM.emissiveTexture = boardT; boardM.diffuseColor = C3.Black(); boardM.specularColor = C3.Black();
  plane(2.1, 2.62, boardM, 5.4, 2.2, -11.84, Math.PI); box(2.3, 2.8, 0.06, wood2, 5.4, 0.8, -11.88);
  box(2.4, 0.9, 0.9, wood, -5.4, 0, -10.6, { solid: true }); box(1.5, 0.5, 0.5, dark, -5.4, 0.9, -10.6); // (the speaker the noise comes from)

  // ---- gantries
  for (const [w, d, x, z] of [[17, 1.3, 0, 8.4], [1.3, 13, -8.9, 0.4], [1.3, 13, 8.9, 0.4]]) {
    box(w, 0.08, d, steel, x, 2.62, z);
    const rail = w > d ? [w, 0.05, x, z - 0.62] : [0.05, d, x - Math.sign(x) * 0.62, z];
    for (const y of [3.1, 3.55]) box(rail[0], 0.05, rail[1], rust, rail[2], y, rail[3]);
    for (let i = -3; i <= 3; i++) box(0.05, 0.95, 0.05, rust, rail[2] + (w > d ? (i * w) / 6.2 : 0), 2.65, rail[3] + (d > w ? (i * d) / 6.2 : 0));
  }

  // ---- the people. gate: those who close the circle behind you
  const crowd = [], add = (x, y, z, k, gate) => {
    if ((LITE && R() < 0.5) || R() < 0.04) return;
    crowd.push(Object.assign(anyone(R, x + RR(-0.1, 0.1), y, z + RR(-0.1, 0.1), k), { gate, d: Math.hypot(x, z) }));
  };
  for (const [r, k, y] of [[5.75, 0.72, 0], [6.5, 0.56, 0], [7.25, 0.42, 0]]) {
    const n = Math.floor((2 * Math.PI * r) / 0.7);
    for (let i = 0; i < n; i++) {
      const a = ((i + (r > 6 && r < 7 ? 0.5 : 0)) / n) * 2 * Math.PI, gate = Math.abs(a - Math.PI) < 0.21;
      if (Math.abs(Math.sin(a) * r) > 8.4 || (r < 6 && props.some((p) => Math.hypot(Math.sin(a) * r - p.x * 1.08, Math.cos(a) * r - p.z * 1.08) < 0.75))) continue;
      add(Math.sin(a) * r, y, Math.cos(a) * r, k, gate);
    }
  }
  for (let x = -7.6; x <= 7.6; x += 0.8) add(x, 2.7, 8.25, 0.4);
  for (const s of [-1, 1]) for (let z = -5.2; z <= 6; z += 0.8) add(s * 8.75, 2.7, z, 0.4);
  for (let i = 0; i < 20; i++) { const a = (i / 20) * 2 * Math.PI; if (Math.abs(a - Math.PI) > 0.36) solid(Math.sin(a) * 6.4, Math.cos(a) * 6.4, 1.15, 1.05, 0, 3, a); }
  captureSolids(null);

  // ---- a shadow under the other one, sweat and spit in the light
  const shadowT = canvasTex("pitShade", 64, (c, w) => { const g = c.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, "rgba(0,0,0,.6)"); g.addColorStop(0.6, "rgba(0,0,0,.35)"); g.addColorStop(1, "rgba(0,0,0,0)"); c.clearRect(0, 0, w, w); c.fillStyle = g; c.fillRect(0, 0, w, w); }, false);
  const shadeM = texMat(shadowT, 0, { alpha: true, lit: false });
  shadeM.emissiveTexture = null; shadeM.disableDepthWrite = true;
  const shades = [0, 1].map(() => { const s = MB.CreateGround("pitShadow", { width: 1.15, height: 1.15 }, scene); s.position.y = 0.03; s.setEnabled(false); return put(s, shadeM, true); });
  const sweat = new BABYLON.ParticleSystem("pitSweat", 200, scene);
  sweat.particleTexture = glowT; sweat.layerMask = INSIDE_MASK; sweat.emitter = new V3(0, -5, 0);
  sweat.minEmitBox = new V3(-0.07, -0.07, -0.07); sweat.maxEmitBox = new V3(0.07, 0.07, 0.07);
  sweat.minSize = 0.014; sweat.maxSize = 0.04; sweat.minLifeTime = 0.25; sweat.maxLifeTime = 0.65; sweat.minEmitPower = 0.9; sweat.maxEmitPower = 3.2; sweat.gravity = new V3(0, -6.5, 0);
  sweat.color1 = new BABYLON.Color4(1, 0.96, 0.88, 0.85); sweat.color2 = new BABYLON.Color4(0.9, 0.85, 0.8, 0.6); sweat.colorDead = new BABYLON.Color4(0.9, 0.85, 0.8, 0);
  sweat.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD; sweat.manualEmitCount = 0;
  sweat.start();

  const meshes = [...loose];
  for (const [m, l] of groups) {
    const k = l.length > 1 ? BABYLON.Mesh.MergeMeshes(l, true, true) : l[0];
    k.name = "pitHall"; k.material = m; k.isPickable = false; k.layerMask = INSIDE_MASK; k.freezeWorldMatrix();
    meshes.push(k);
  }
  hall = { meshes, own, texs, solids, pivot, pool, fires, props, bits, crowd, sweat, shades, boardT, t: 0, hype: 0, swing: 0.03 };
  drawOdds(rows);
  folkReady();
  return { x: O.x + PDOOR.x, y: 0, z: O.z + PDOOR.z, yaw: 0 };
}
export function dropCellar() {
  if (!hall) return;
  hall.sweat.dispose(false);
  for (const m of hall.meshes) m.dispose(true, false);
  hall.pivot.dispose();
  for (const m of hall.own) m.dispose(false, false);
  for (const t of hall.texs) t.dispose();
  for (const s of hall.solids) removeSolid(s);
  hall = null;
}
// the board: rows of { name, note, state } (state: "beaten" | "next" | "")
export function drawOdds(rows) {
  if (!hall) return;
  const t = hall.boardT, c = t.getContext(), w = 512, h = 640, rh = 540 / rows.length;
  c.fillStyle = "#15201b"; c.fillRect(0, 0, w, h);
  for (let i = 0; i < 160; i++) { c.fillStyle = "rgba(220,230,220,.025)"; c.fillRect((i * 97) % w, (i * 53) % h, 70, 3); }
  c.fillStyle = "#e8ece4"; c.textBaseline = "middle"; c.textAlign = "center"; c.font = "700 46px 'Segoe Print', 'Comic Sans MS', cursive"; c.fillText("TONIGHT", w / 2, 44);
  rows.forEach((r, i) => {
    const y = 88 + i * rh + rh / 2;
    c.fillStyle = r.state === "next" ? "#ffd36a" : r.state === "beaten" ? "#75877c" : "#dfe5dc";
    c.font = `700 ${Math.min(27, rh * 0.55)}px 'Segoe Print', 'Comic Sans MS', cursive`;
    c.textAlign = "left"; c.fillText(r.name, 26, y); c.textAlign = "right"; c.fillText(r.note, w - 26, y);
    if (r.state === "beaten") { c.fillRect(22, y - 1, 300, 3); }
  });
  t.update();
}
export const roar = (k) => { if (hall) hall.hype = Math.min(1, Math.max(hall.hype, k)); };
export const crowdHype = () => (hall ? hall.hype : 0);
// hit into the edge at (x, z): what breaks there ("wood" | "drum"), or null
export function smashProp(x, z, dx, dz) {
  if (!hall) return null;
  for (const p of hall.props) {
    if (!p.whole || Math.hypot(p.x - x, p.z - z) > 1.35) continue;
    p.whole = false;
    for (const m of p.m) m.setEnabled(false);
    let n = 0;
    for (const b of hall.bits) {
      if (b.live || n >= (p.wood ? 11 : 5)) continue;
      n++;
      Object.assign(b, { live: true, x: p.x + (Math.random() - 0.5) * 0.7, y: 0.25 + Math.random() * 0.9, z: p.z + (Math.random() - 0.5) * 0.7, vx: dx * 1.4 + (Math.random() - 0.5) * 4, vy: 1.5 + Math.random() * 3.5, vz: dz * 1.4 + (Math.random() - 0.5) * 4, wx: (Math.random() - 0.5) * 14, wy: (Math.random() - 0.5) * 10 });
      b.b.setEnabled(true);
    }
    return p.wood ? "wood" : "drum";
  }
  return null;
}
export function mendProps() {
  if (!hall) return;
  for (const p of hall.props) { p.whole = p.on = true; for (const m of p.m) m.setEnabled(true); }
  for (const b of hall.bits) { b.live = false; b.b.setEnabled(false); }
}
export function sprayAt(x, y, z, dx, dz, n) {
  if (!hall) return;
  const s = hall.sweat;
  s.emitter.set(x, y, z);
  s.direction1.set(dx - dz * 0.7, 0.1, dz + dx * 0.7); s.direction2.set(dx + dz * 0.7, 1.3, dz - dx * 0.7);
  s.manualEmitCount = n;
}
// where they stand (local; y: how high off the floor), or null
export function shadows(a, d) {
  if (!hall) return;
  [a, d].forEach((f, i) => {
    const s = hall.shades[i];
    s.setEnabled(!!f);
    if (f) { const k = 1 - Math.min(0.55, f.y * 0.4); s.position.x = f.x; s.position.z = f.z; s.scaling.set(k, 1, k); }
  });
}
// focus: the fight, local; cx, cz: the camera, local; live: a fight's on
export function updateCellar(dt, focus, cx, cz, live) {
  if (!hall) return;
  const h = hall, t = (h.t += dt);
  h.hype = Math.max(0, h.hype - dt * 0.3);
  // the lamp: swinging, more when something big has landed
  h.swing += (0.03 + 0.07 * h.hype - h.swing) * Math.min(1, dt);
  const sx = Math.sin(t * 1.55) * h.swing, sz = Math.cos(t * 1.32) * h.swing * 0.7;
  h.pivot.rotation.z = sx; h.pivot.rotation.x = -sz;
  h.pool.position.x = sx * 4.6; h.pool.position.z = sz * 4.6;
  h.pool.visibility = 0.9 + 0.06 * Math.sin(t * 23) * Math.sin(t * 7.1);
  for (const f of h.fires) { const k = 0.8 + 0.25 * Math.sin(t * 9 + f.ph) + 0.15 * Math.sin(t * 17 + f.ph * 2); f.p.scaling.set(0.85 + 0.15 * Math.sin(t * 11 + f.ph), k, 1); f.p.position.y = 0.85 + 0.42 * k; }
  for (const b of h.bits) {
    if (!b.live) continue;
    b.vy -= 13 * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.rx += b.wx * dt; b.ry += b.wy * dt;
    if (b.y < 0.03) { b.y = 0.03; b.vy = Math.abs(b.vy) > 1.2 ? -b.vy * 0.3 : 0; b.vx *= 0.55; b.vz *= 0.55; b.wx = b.vy ? b.wx * 0.4 : 0; b.wy *= 0.4; if (!b.vy) b.rx = 0; }
    b.b.position.set(b.x, b.y, b.z); b.b.rotation.set(b.rx, b.ry, 0);
  }
  // (nobody between the camera and the fight)
  const fx = focus.x - cx, fz = focus.z - cz, fl = Math.hypot(fx, fz) || 1, ux = fx / fl, uz = fz / fl;
  const inWay = (x, z, wide) => { const ax = x - cx, az = z - cz, along = ax * ux + az * uz; return along > -1.4 && along < fl - 0.4 && Math.abs(ax * uz - az * ux) < wide + Math.max(0, along) * 0.62; };
  for (const p of h.props) { const on = p.whole && !(live && inWay(p.x, p.z, 0.8)); if (on !== p.on) { p.on = on; for (const m of p.m) m.setEnabled(on); } }
  poseCrowd(dt, h.crowd, h.hype, t, focus, cx, cz, (p) => (p.gate && !live) || (live && p.y < 1 && inWay(p.x, p.z, 0.9)));
}
