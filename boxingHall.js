// boxingHall.js — the Iron Corner: where the boxing club is and what it looks
// like. (The fights themselves are boxing.js, the boxers boxer.js.)
//
// On the street it's a door under a sign, on a Midtown side street. Inside is a
// world of its own, like Scarlet Row's clubs (clubs.js): the hall is built when
// you go in, out at the interiors' origin, on the "inside" layer — so nothing
// of the city is drawn or updated — and torn down when you leave:
//   • the ring in the middle: canvas, posts, ropes, corners, stools, the lights
//     on their truss, and a four-sided screen over it with the round and clock;
//   • the crowd on three sides, on steps (folk.js: hundreds in a few draws),
//     who lean in, jump up and take pictures as the fight goes;
//   • the gym by the door: heavy bags that swing when you hit them, the ladder
//     of who you've beaten, posters, the trophy case.
import { edges, pathAt, districtAt, landmarks } from "./roads.js";
import { scene, hex, clamp, query, pointIn, canvasTex, terrainH, makeXF, makeSolid, captureSolids, removeSolid, LITE } from "./engine.js";
import { INSIDE_MASK, RENDER_SHIFT } from "./interiors.js";
import { folkPut, folkAt, folkReady, folkLayer, packLook, FOLK_KINDS } from "./folk.js";
import { GFX } from "./gfx.js";

const O = RENDER_SHIFT, MB = BABYLON.MeshBuilder, TN = BABYLON.TransformNode, C3 = BABYLON.Color3;
export const CLUB = { name: "IRON CORNER", door: null, out: null, ry: 0 };
export const RING_Y = 1.0, RING = 2.62; // the canvas's height; how far from the middle a boxer can stand
export const DOOR = { x: 0, z: -12.6 }, STEPS = { x: 0, z: -4.75 }, BAGS = [[-10.2, -9.2], [-8, -9.6], [-10.6, -6.8]];

// (its own random numbers: the city's must not be touched)
let seed = 77123;
const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const RR = (a, b) => a + (b - a) * R();

// ---------------------------------------------------------------- the street door
// A flat bit of building front, on a road near the plaza, with nothing standing
// before it. busy(x, z): something else is already there.
export function placeClub(busy) {
  const at = findFront(busy);
  if (!at) return false;
  Object.assign(CLUB, at);
  buildFront();
  return true;
}
// { fx, fz, y, ry, door, out }, or null
export function findFront(busy) {
  const T = landmarks.times || { x: 0, z: 0 }, cands = [];
  for (const e of edges) {
    if (e.len < 40) continue;
    const q = pathAt(e, e.len / 2, {}), d = Math.hypot(q.x - T.x, q.z - T.z);
    if (d < 90 || d > 420 || districtAt(q.x, q.z) !== "city") continue;
    cands.push({ e, d });
  }
  cands.sort((a, b) => a.d - b.d);
  const face = (e, s, side) => {
    const q = pathAt(e, s, {}), nx = -q.tz * side, nz = q.tx * side;
    for (let o = e.w / 2 + 1; o < e.w / 2 + 11; o += 0.1) {
      const x = q.x + nx * o, z = q.z + nz * o;
      for (const so of query(x - 0.2, x + 0.2, z - 0.2, z + 0.2))
        if (so.maxY > 7 + terrainH(x, z) && pointIn(so, x, terrainH(x, z) + 1.5, z, 0)) return { o, so, x, z, nx, nz };
    }
    return null;
  };
  for (const { e } of cands)
    for (const side of [1, -1])
      for (let s = 16; s < e.len - 16; s += 3) {
        const f = face(e, s, side);
        if (!f || f.o < e.w / 2 + 2.4) continue;
        const l = face(e, s - 5, side), r = face(e, s + 5, side);
        if (!l || !r || l.so !== f.so || r.so !== f.so || Math.abs(l.o - f.o) > 0.12 || Math.abs(r.o - f.o) > 0.12) continue;
        const ox = -f.nx, oz = -f.nz, y = terrainH(f.x + ox * 1.5, f.z + oz * 1.5);
        let clear = !busy(f.x + ox, f.z + oz);
        for (let a = -4.4; clear && a <= 4.4; a += 1.1)
          for (const b of [0.5, 1.3, 2.1]) {
            const x = f.x + ox * b + oz * a, z = f.z + oz * b - ox * a;
            if (query(x - 0.3, x + 0.3, z - 0.3, z + 0.3).some((q) => pointIn(q, x, y + 1, z, 0.25))) { clear = false; break; }
          }
        if (!clear) continue;
        const ry = Math.atan2(ox, oz);
        return {
          fx: f.x, fz: f.z, y, ry,
          door: { x: f.x + ox * 0.9, z: f.z + oz * 0.9 },
          out: { x: f.x + ox * 2, y, z: f.z + oz * 2, yaw: ry },
        };
      }
  return null;
}
let front = null;
const frontMats = [];
function buildFront() {
  front = new TN("boxFront", scene);
  front.position.set(CLUB.fx, CLUB.y, CLUB.fz);
  front.rotation.y = CLUB.ry; // (+z: out to the street)
  const std = (n, c, spec = 0.1) => {
    const m = new BABYLON.StandardMaterial("boxF" + n, scene);
    m.diffuseColor = hex(c);
    m.specularColor = new C3(spec, spec, spec);
    return m;
  };
  const signM = (name, w, h, draw) => {
    const t = canvasTex(name, w, draw, true, h), m = std(name, "#ffffff");
    m.diffuseTexture = t;
    m.emissiveTexture = t;
    frontMats.push(m);
    return m;
  };
  const box = (w, h, d, m, x, y, z, ry = 0) => {
    const b = MB.CreateBox("boxFront", { width: w, height: h, depth: d }, scene);
    b.material = m;
    b.position.set(x, y + h / 2, z);
    b.rotation.y = ry;
    b.parent = front;
    b.isPickable = false;
    return b;
  };
  const dark = std("Dark", "#17181c", 0.3), red = std("Red", "#8f1420", 0.15), steel = std("Steel", "#8b9099", 0.6);
  const merge = (list, m) => {
    const k = BABYLON.Mesh.MergeMeshes(list, true, true);
    k.material = m;
    k.isPickable = false;
    k.freezeWorldMatrix();
  };
  front.computeWorldMatrix(true);
  // the front: dark panels round a double door, an awning over it, the sign above
  merge([box(7.2, 3.3, 0.14, dark, 0, 0, 0.05), box(0.22, 3.3, 0.3, dark, -3.6, 0, 0.12), box(0.22, 3.3, 0.3, dark, 3.6, 0, 0.12), box(7.6, 0.16, 0.36, dark, 0, 3.24, 0.14)], dark);
  merge([box(0.98, 2.3, 0.08, red, -0.51, 0, 0.16), box(0.98, 2.3, 0.08, red, 0.51, 0, 0.16), box(2.9, 0.1, 1.3, red, 0, 2.62, 0.7), box(2.9, 0.34, 0.05, red, 0, 2.38, 1.34)], red);
  merge([box(0.05, 0.6, 0.06, steel, -0.12, 0.85, 0.24), box(0.05, 0.6, 0.06, steel, 0.12, 0.85, 0.24), box(0.05, 0.05, 1.2, steel, -1.4, 2.55, 0.7), box(0.05, 0.05, 1.2, steel, 1.4, 2.55, 0.7)], steel);
  const plane = (w, h, m, x, y, z, ry = Math.PI) => {
    const p = MB.CreatePlane("boxFrontP", { width: w, height: h, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
    p.material = m;
    p.position.set(x, y, z);
    p.rotation.y = ry;
    p.parent = front;
    p.isPickable = false;
    p.computeWorldMatrix(true);
    p.freezeWorldMatrix();
  };
  plane(7.2, 1.35, signM("Sign", 1024, 192, (c, w, h) => {
    c.fillStyle = "#101116"; c.fillRect(0, 0, w, h);
    c.strokeStyle = "#e23b2e"; c.lineWidth = 8; c.strokeRect(10, 10, w - 20, h - 20);
    gloveIcon(c, 96, h / 2, 62, "#e23b2e"); gloveIcon(c, w - 96, h / 2, 62, "#e23b2e", true);
    c.textAlign = "center"; c.textBaseline = "middle";
    c.fillStyle = "#fff4e2"; c.font = "900 92px Impact, 'Arial Narrow', sans-serif"; c.fillText("IRON CORNER", w / 2, 78);
    c.fillStyle = "#ffb43a"; c.font = "700 36px system-ui, sans-serif"; c.fillText("B O X I N G   C L U B", w / 2, 150);
  }), 0, 4.15, 0.26);
  for (const [x, i] of [[-2.35, 0], [2.35, 1]])
    plane(1.7, 2.3, signM("Poster" + i, 256, 352, (c, w, h) => poster(c, w, h, i)), x, 1.5, 0.135);
}
export function showFront(p, away, night) {
  if (!front) return;
  const on = !away && Math.hypot(p.x - CLUB.fx, p.z - CLUB.fz) < 260;
  if (front.isEnabled() !== on) front.setEnabled(on);
  const e = night ? 0.95 : 0.6;
  if (on && frontMats[0].emissiveTexture.level !== e) for (const m of frontMats) m.emissiveTexture.level = e;
}
function gloveIcon(c, x, y, s, col, flip = false) {
  c.save();
  c.translate(x, y);
  c.scale(flip ? -s / 60 : s / 60, s / 60);
  c.fillStyle = col;
  c.beginPath();
  c.moveTo(-22, 40); c.lineTo(-26, 4); c.bezierCurveTo(-34, -44, 26, -56, 34, -22); c.bezierCurveTo(44, 6, 26, 18, 18, 22); c.lineTo(16, 40);
  c.closePath(); c.fill();
  c.beginPath(); c.ellipse(-24, -2, 11, 19, 0.35, 0, 7); c.fill();
  c.fillStyle = "#fff4e2"; c.fillRect(-24, 42, 42, 12);
  c.restore();
}
function poster(c, w, h, i) {
  const g = c.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, i % 2 ? "#17325c" : "#6d1016"); g.addColorStop(1, "#0d0d12");
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.textAlign = "center"; c.textBaseline = "middle";
  c.fillStyle = "#ffcf5a"; c.font = `900 ${w * 0.12}px Impact, sans-serif`; c.fillText(["TONIGHT", "FIGHT NIGHT", "THE TITLE", "OPEN RING"][i % 4], w / 2, h * 0.1);
  gloveIcon(c, w * 0.36, h * 0.42, w * 0.3, "#d92b25"); gloveIcon(c, w * 0.66, h * 0.42, w * 0.3, "#2d6bd6", true);
  c.fillStyle = "#fff"; c.font = `900 ${w * 0.15}px Impact, sans-serif`; c.fillText(["TEN ROUNDS", "NO EXCUSES", "THE VERDICT", "ALL COMERS"][i % 4], w / 2, h * 0.72);
  c.fillStyle = "#cfd3da"; c.font = `600 ${w * 0.065}px system-ui, sans-serif`; c.fillText("IRON CORNER · MIDTOWN", w / 2, h * 0.83); c.fillText("cash purse every fight", w / 2, h * 0.9);
}

// ---------------------------------------------------------------- the hall
let hall = null;
export const inHall = () => hall;
const mats = new Map();
function mat(col, em = 0.2, spec = 0.05) {
  const key = col + em + spec;
  if (!mats.has(key)) {
    const m = new BABYLON.StandardMaterial("boxM" + mats.size, scene);
    m.diffuseColor = hex(col);
    m.emissiveColor = hex(col).scale(em);
    m.specularColor = new C3(spec, spec, spec);
    mats.set(key, m);
  }
  return mats.get(key);
}
// bright whatever the light: lamps, neon
const lamp = (col) => {
  const key = "L" + col;
  if (!mats.has(key)) {
    const m = new BABYLON.StandardMaterial("boxLamp" + mats.size, scene);
    m.disableLighting = true;
    m.emissiveColor = hex(col);
    mats.set(key, m);
  }
  return mats.get(key);
};
export function buildHall(ladder) {
  seed = 77123;
  const solids = [], groups = new Map(), loose = [], texs = [], own = [];
  captureSolids(solids);
  const solid = (x, z, hw, hd, y0, y1) => makeSolid(makeXF(O.x + x, O.z + z, 0), -hw, y0, -hd, hw, y1, hd);
  // (still things are gathered by material and merged into one mesh each)
  const put = (m, material, dyn) => {
    m.material = material;
    m.isPickable = false;
    m.layerMask = INSIDE_MASK;
    if (dyn) loose.push(m);
    else (groups.get(material) || groups.set(material, []).get(material)).push(m);
    return m;
  };
  const box = (w, h, d, m, x, y, z, o = {}) => {
    const opts = { width: w, height: h, depth: d };
    if (o.tile) opts.faceUV = [0, 1, 2, 3, 4, 5].map((i) => new BABYLON.Vector4(0, 0, (i > 1 && i < 4 ? h : w) / o.tile, (i > 3 ? d : i > 1 ? d : h) / o.tile));
    const b = MB.CreateBox("boxB", opts, scene);
    b.position.set(x, y + h / 2, z);
    if (o.ry) b.rotation.y = o.ry;
    if (o.rx) b.rotation.x = o.rx;
    if (o.rz) b.rotation.z = o.rz;
    if (o.solid) solid(x, z, w / 2, d / 2, y, y + h);
    return put(b, m, o.dyn);
  };
  const cyl = (dt, db, h, m, x, y, z, o = {}) => {
    const b = MB.CreateCylinder("boxC", { diameterTop: dt, diameterBottom: db, height: h, tessellation: o.tess || 14 }, scene);
    b.position.set(x, y + h / 2, z);
    if (o.rx) b.rotation.x = o.rx;
    if (o.rz) b.rotation.z = o.rz;
    if (o.solid) solid(x, z, db / 2, db / 2, y, y + h);
    return put(b, m, o.dyn);
  };
  const texMat = (name, tex, em, lit = true) => {
    const m = new BABYLON.StandardMaterial(name, scene);
    if (lit) { m.diffuseTexture = tex; m.emissiveColor = new C3(em, em, em); } else { m.disableLighting = true; m.emissiveTexture = tex; m.diffuseColor = C3.Black(); }
    m.specularColor = C3.Black();
    own.push(m);
    if (!texs.includes(tex)) texs.push(tex);
    return m;
  };
  const plane = (w, h, m, x, y, z, ry, o = {}) => {
    const p = MB.CreatePlane("boxP", { width: w, height: h, sideOrientation: o.both ? BABYLON.Mesh.DOUBLESIDE : BABYLON.Mesh.FRONTSIDE }, scene);
    p.position.set(x, y, z);
    p.rotation.set(o.rx || 0, ry, 0);
    return put(p, m, o.dyn);
  };

  // ---- the shell: brick below, dark above, a concrete floor
  const brick = texMat("boxBrick", canvasTex("boxBrickT", 256, (c, w) => {
    c.fillStyle = "#1b1513"; c.fillRect(0, 0, w, w);
    for (let j = 0; j < 8; j++)
      for (let i = -1; i < 4; i++) {
        const l = 0.75 + ((i * 7 + j * 13 + 20) % 9) * 0.05;
        c.fillStyle = `rgb(${92 * l},${44 * l},${36 * l})`;
        c.fillRect(i * 64 + (j % 2) * 32 + 2, j * 32 + 2, 60, 28);
      }
  }), 0.1);
  const floorM = texMat("boxFloor", canvasTex("boxFloorT", 256, (c, w) => {
    c.fillStyle = "#2b2c30"; c.fillRect(0, 0, w, w);
    for (let i = 0; i < 900; i++) { const l = 34 + ((i * 37) % 22); c.fillStyle = `rgba(${l},${l},${l + 3},.5)`; c.fillRect((i * 73) % w, (i * 151) % w, 3, 3); }
    c.strokeStyle = "#1d1e21"; c.lineWidth = 3; c.strokeRect(0, 0, w, w);
  }), 0.05);
  const black = mat("#101116", 0.1), steel = mat("#7d828c", 0.15, 0.5), wood = mat("#4b2f1c", 0.15), red = mat("#a3141f", 0.25), blue = mat("#1d3fa0", 0.25), white = mat("#e9e6de", 0.25), riser = mat("#1c1d23", 0.12);
  box(31, 0.5, 27, floorM, 0, -0.5, -1.5, { solid: true, tile: 3 });
  box(31, 0.3, 27, black, 0, 8, -1.5, { solid: true });
  for (const [w, d, x, z] of [[0.5, 27, -14.25, -1.5], [0.5, 27, 14.25, -1.5], [29, 0.5, 0, -14.25], [29, 0.5, 0, 11.25]]) {
    box(w, 3.4, d, brick, x, 0, z, { tile: 2.4 });
    box(w, 4.6, d, black, x, 3.4, z);
    solid(x, z, w / 2, d / 2, 0, 8);
  }
  box(28, 0.12, 0.6, steel, 0, 3.4, -13.9); // (a rail of light along the walls)
  for (const z of [-13.95, 10.95]) box(28, 0.05, 0.05, lamp("#ff3b2f"), 0, 3.34, z);
  for (const x of [-13.95, 13.95]) box(0.05, 0.05, 24, lamp("#ff3b2f"), x, 3.34, -1.5);

  // ---- the ring
  const canvasM = texMat("boxCanvas", canvasTex("boxCanvasT", 1024, (c, w) => {
    c.fillStyle = "#c9ced6"; c.fillRect(0, 0, w, w);
    for (let i = 0; i < 1400; i++) { c.fillStyle = `rgba(${90 + ((i * 31) % 60)},${95 + ((i * 17) % 50)},${110},.05)`; c.beginPath(); c.arc((i * 379) % w, (i * 641) % w, 5 + ((i * 7) % 26), 0, 7); c.fill(); }
    c.fillStyle = "#8f1420"; c.fillRect(0, 0, w, 60); c.fillRect(0, w - 60, w, 60); c.fillRect(0, 0, 60, w); c.fillRect(w - 60, 0, 60, w);
    c.beginPath(); c.arc(w / 2, w / 2, 205, 0, 7); c.fillStyle = "#1a2130"; c.fill();
    c.lineWidth = 14; c.strokeStyle = "#c99a3a"; c.stroke();
    gloveIcon(c, w / 2 - 62, w / 2 - 34, 84, "#d92b25"); gloveIcon(c, w / 2 + 62, w / 2 - 34, 84, "#2d6bd6", true);
    c.fillStyle = "#fff4e2"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = "900 62px Impact, sans-serif"; c.fillText("IRON CORNER", w / 2, w / 2 + 92);
    c.font = "700 27px system-ui, sans-serif"; c.fillStyle = "#ffcf5a"; c.fillText("MIDTOWN · EST 1951", w / 2, w / 2 + 142);
    for (const [x, y, r] of [[w / 2, 130, 0], [w / 2, w - 130, Math.PI]]) { c.save(); c.translate(x, y); c.rotate(r); c.font = "900 66px Impact, sans-serif"; c.fillStyle = "rgba(26,33,48,.8)"; c.fillText("LAST ONE STANDING", 0, 0); c.restore(); }
  }), 0.22);
  const apron = texMat("boxApron", canvasTex("boxApronT", 1024, (c, w, h) => {
    c.fillStyle = "#12141b"; c.fillRect(0, 0, w, h);
    c.fillStyle = "#a3141f"; c.fillRect(0, 0, w, 8); c.fillRect(0, h - 8, w, 8);
    c.textAlign = "center"; c.textBaseline = "middle"; c.font = "900 74px Impact, sans-serif";
    c.fillStyle = "#fff4e2"; c.fillText("IRON CORNER BOXING CLUB", w / 2, h / 2 + 4);
    gloveIcon(c, 90, h / 2, 42, "#d92b25"); gloveIcon(c, w - 90, h / 2, 42, "#2d6bd6", true);
  }, true, 128), 0.28);
  box(7.4, RING_Y - 0.04, 7.4, black, 0, 0, 0, { solid: true });
  const top = MB.CreateGround("boxTop", { width: 7.4, height: 7.4 }, scene);
  top.position.y = RING_Y;
  put(top, canvasM);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2, s = Math.sin(a), c = Math.cos(a);
    plane(7.4, RING_Y - 0.02, apron, s * 3.71, RING_Y / 2, c * 3.71, a + Math.PI);
  }
  const E = 3.12, posts = [], ropes = [{ x: 0, z: -1, m: [] }, { x: 0, z: 1, m: [] }, { x: -1, z: 0, m: [] }, { x: 1, z: 0, m: [] }];
  for (const [x, z, m] of [[-E, -E, red], [E, E, blue], [-E, E, white], [E, -E, white]]) {
    const ix = x * 0.965, iz = z * 0.965;
    posts.push({ x, z, m: [cyl(0.12, 0.12, 1.55, steel, x, RING_Y, z, { dyn: true }), box(0.2, 1.12, 0.3, m, ix, RING_Y + 0.32, iz, { ry: Math.atan2(-x, -z), dyn: true })] }); // (and its pad)
  }
  [["#c4202a", 0.48], ["#e9e6de", 0.8], ["#1d3fa0", 1.12], ["#c4202a", 1.42]].forEach(([col, y]) => {
    const m = mat(col, 0.3);
    [-E, E].forEach((s, i) => {
      ropes[i].m.push(cyl(0.045, 0.045, E * 2, m, 0, RING_Y + y - E, s, { rz: Math.PI / 2, tess: 8, dyn: true }));
      ropes[2 + i].m.push(cyl(0.045, 0.045, E * 2, m, s, RING_Y + y - E, 0, { rx: Math.PI / 2, tess: 8, dyn: true }));
    });
  });
  solid(0, 0, 3.7, 3.7, 0, 3); // (you go up the steps with E)
  for (let i = 0; i < 3; i++) box(1.5, 0.25 * (i + 1), 0.32, steel, 0, 0, -4.7 + i * 0.32, { solid: true });
  for (const [x, z, m] of [[-2.7, -2.7, red], [2.7, 2.7, blue]]) {
    const sx = x * 1.52, sz = z * 1.52;
    cyl(0.36, 0.36, 0.06, m, sx, 0.5, sz); cyl(0.05, 0.05, 0.5, steel, sx, 0, sz); cyl(0.3, 0.26, 0.3, steel, sx + 0.5 * Math.sign(x), 0, sz);
  }
  // the timekeeper's table, with the bell
  box(2.2, 0.75, 0.7, black, 5, 0, -4.9, { solid: true });
  cyl(0.05, 0.26, 0.13, mat("#d9a836", 0.35, 0.8), 4.5, 0.77, -4.9); box(0.5, 0.32, 0.03, mat("#223a5c", 0.9), 5.3, 0.78, -5);

  // ---- the lights over it: a truss, lamps, soft shafts down to the canvas
  for (const s of [-3.4, 3.4])
    for (const y of [6.1, 6.5]) { box(7.4, 0.07, 0.07, steel, 0, y, s); box(0.07, 0.07, 7.4, steel, s, y, 0); }
  for (let i = -3; i <= 3; i++) for (const s of [-3.4, 3.4]) { box(0.05, 0.42, 0.05, steel, i * 1.1, 6.1, s); box(0.05, 0.42, 0.05, steel, s, 6.1, i * 1.1); }
  for (const [x, z] of [[-3.4, -3.4], [3.4, -3.4], [-3.4, 3.4], [3.4, 3.4]]) cyl(0.03, 0.03, 1.5, steel, x, 6.5, z, { tess: 6 });
  const cone = canvasTex("boxConeT", 32, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const g = c.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, "rgba(255,255,255,.34)"); g.addColorStop(0.75, "rgba(255,255,255,.03)"); g.addColorStop(1, "rgba(255,255,255,0)");
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  }, false, 128);
  cone.hasAlpha = true;
  cone.wrapU = cone.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
  texs.push(cone);
  const add = (name, col, t) => {
    const m = new BABYLON.StandardMaterial(name, scene);
    m.disableLighting = true; m.emissiveColor = hex(col); m.opacityTexture = t; m.alphaMode = BABYLON.Engine.ALPHA_ADD; m.disableDepthWrite = true; m.backFaceCulling = false;
    own.push(m);
    return m;
  };
  const shaft = add("boxShaft", "#3b3a34", cone);
  for (const [x, z] of [[-2.2, -3.4], [2.2, -3.4], [-2.2, 3.4], [2.2, 3.4], [-3.4, 0], [3.4, 0]]) {
    cyl(0.3, 0.36, 0.28, black, x, 5.82, z);
    cyl(0.3, 0.3, 0.02, lamp("#fff3d6"), x, 5.8, z);
    cyl(0.3, 2.6, 4.6, shaft, x * 0.8, 1.2, z * 0.8, { tess: 20 });
  }
  // ---- the screen over the ring, one picture on four sides
  const boardT = new BABYLON.DynamicTexture("boxBoard", { width: 512, height: 256 }, scene, false);
  const boardM = texMat("boxBoardM", boardT, 0, false);
  box(3.2, 1.7, 3.2, black, 0, 5.4 + 1.1, 0);
  for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; plane(3.1, 1.55, boardM, Math.sin(a) * 1.62, 7.35, Math.cos(a) * 1.62, a + Math.PI); }

  // ---- the steps the crowd stands on, with rails
  for (let r = 1; r < 4; r++) {
    box(21, 0.38, 0.85, riser, 0, 0.38 * (r - 1), 6.6 + r * 0.85); box(21, 0.38 * r, 0.05, riser, 0, 0, 6.17 + r * 0.85);
    for (const s of [-1, 1]) { box(0.85, 0.38, 11.4, riser, s * (6.6 + r * 0.85), 0.38 * (r - 1), 0.9); box(0.05, 0.38 * r, 11.4, riser, s * (6.17 + r * 0.85), 0, 0.9); }
  }
  for (const [w, d, x, z] of [[20, 0.06, 0, 5.85], [0.06, 10.6, -5.85, 0.6], [0.06, 10.6, 5.85, 0.6]]) { box(w, 0.05, d, steel, x, 1.02, z); for (let i = -2; i <= 2; i++) box(0.05, 1.02, 0.05, steel, x + (w > d ? i * w * 0.245 : 0), 0, z + (d > w ? i * d * 0.245 : 0)); }
  solid(0, 8.6, 13.5, 2.75, 0, 4); solid(-8.7, 0.6, 2.85, 5.4, 0, 4); solid(8.7, 0.6, 2.85, 5.4, 0, 4);

  // ---- the gym by the door
  const bags = BAGS.map(([x, z], i) => {
    const pivot = new TN("boxBag", scene);
    pivot.position.set(x, 3.3, z);
    const parts = [
      put(MB.CreateCylinder("b", { diameter: 0.4, height: 1.25, tessellation: 18 }, scene), [red, black, blue][i], true),
      put(MB.CreateCylinder("b", { diameter: 0.41, height: 0.1, tessellation: 18 }, scene), white, true),
      put(MB.CreateCylinder("b", { diameter: 0.035, height: 1.2, tessellation: 6 }, scene), steel, true),
    ];
    parts[0].position.y = -1.85; parts[1].position.y = -1.6; parts[2].position.y = -0.6;
    for (const m of parts) m.parent = pivot;
    solid(x, z, 0.2, 0.2, 0.8, 2.1);
    box(1.6, 0.1, 0.1, steel, x, 3.28, z);
    for (const s of [-0.75, 0.75]) box(0.06, 4.7, 0.06, steel, x + s, 3.3, z);
    return { x, z, pivot, ax: 0, az: 0, vx: 0, vz: 0, hitN: -1 };
  });
  for (let i = 0; i < 7; i++) { box(0.56, 1.95, 0.5, i % 2 ? mat("#26415f", 0.15, 0.2) : mat("#2c4a6b", 0.15, 0.2), -13.7, 0, -5.2 - i * 0.58, { ry: 0 }); box(0.02, 0.12, 0.03, steel, -13.4, 1.05, -5.35 - i * 0.58); }
  solid(-13.7, -6.95, 0.3, 2.1, 0, 2);
  box(2.4, 0.42, 0.45, wood, -11.6, 0, -13, { solid: true }); // a bench
  box(2, 0.06, 0.5, steel, 11.6, 0.4, -6.4); for (let i = 0; i < 6; i++) { cyl(0.16, 0.16, 0.34, black, 10.8 + i * 0.32, 0.38, -6.4, { rx: Math.PI / 2 }); }
  box(2.1, 0.4, 0.55, black, 11.6, 0, -6.4, { solid: true });
  // the wall by the door: the ladder, posters, the trophy case, neon
  const ladderT = new BABYLON.DynamicTexture("boxLadder", { width: 512, height: 768 }, scene, true);
  plane(1.9, 2.85, texMat("boxLadderM", ladderT, 0, false), 4.3, 1.75, -13.92, Math.PI);
  box(2.05, 3, 0.05, wood, 4.3, 0.25, -13.99);
  for (let i = 0; i < 4; i++) plane(1.25, 1.72, texMat("boxPoster" + i, canvasTex("boxPosterT" + i, 256, (c, w, h) => poster(c, w, h, i), true, 352), 0.35), [-3.6, -5.2, -6.8, 7.2][i], 1.95, -13.93, Math.PI);
  box(2.4, 1, 0.5, wood, 9.6, 0, -13.6, { solid: true }); box(2.3, 0.9, 0.03, mat("#8fb7d6", 0.1, 0.8), 9.6, 1, -13.9);
  for (let i = 0; i < 5; i++) { const x = 8.7 + i * 0.45, g = mat("#d9a836", 0.35, 0.8); cyl(0.16, 0.05, 0.2, g, x, 1.2, -13.6); cyl(0.04, 0.14, 0.16, g, x, 1, -13.6); }
  const neonT = canvasTex("boxNeonT", 512, (c, w, h) => {
    c.clearRect(0, 0, w, h); c.textAlign = "center"; c.textBaseline = "middle"; c.font = "italic 900 78px Georgia, serif"; c.shadowColor = "#ff3b2f"; c.shadowBlur = 18; c.lineWidth = 6; c.strokeStyle = "#ff3b2f"; c.strokeText("Iron Corner", w / 2, h / 2); c.fillStyle = "#fff2ea"; c.fillText("Iron Corner", w / 2, h / 2);
  }, true, 160);
  neonT.hasAlpha = true;
  const neonM = texMat("boxNeonM", neonT, 0, false);
  neonM.opacityTexture = neonT;
  plane(4.2, 1.3, neonM, 0, 4.4, -13.9, Math.PI); plane(5, 1.56, neonM, 0, 4.4, 10.9, 0);
  box(2.2, 2.5, 0.1, red, 0, 0, -13.95); box(2.5, 0.12, 0.14, steel, 0, 2.5, -13.93); plane(0.9, 0.28, texMat("boxExitM", canvasTex("boxExitT", 128, (c, w, h) => { c.fillStyle = "#0b3d1c"; c.fillRect(0, 0, w, h); c.fillStyle = "#7dffa4"; c.font = "900 30px system-ui"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillText("EXIT", w / 2, h / 2); }, true, 40), 0, false), 0, 2.85, -13.9, Math.PI);

  // ---- people taking pictures: a few flashes, moved about
  const dotT = canvasTex("boxFlashT", 64, (c, w) => {
    const g = c.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.25, "rgba(220,235,255,.5)"); g.addColorStop(1, "rgba(200,220,255,0)");
    c.clearRect(0, 0, w, w); c.fillStyle = g; c.fillRect(0, 0, w, w);
  }, false);
  dotT.hasAlpha = true;
  texs.push(dotT);
  const flashM = add("boxFlash", "#ffffff", dotT);
  const flashes = Array.from({ length: 5 }, () => {
    const p = plane(0.7, 0.7, flashM, 0, -5, 0, 0, { dyn: true });
    p.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
    return { p, t: 0, wait: 1 + R() * 3 };
  });
  captureSolids(null);
  // sweat, knocked off in the lights
  const sweat = new BABYLON.ParticleSystem("boxSweat", 160, scene);
  sweat.particleTexture = dotT;
  sweat.layerMask = INSIDE_MASK;
  sweat.emitter = new BABYLON.Vector3(0, -5, 0);
  sweat.minEmitBox = new BABYLON.Vector3(-0.07, -0.07, -0.07); sweat.maxEmitBox = new BABYLON.Vector3(0.07, 0.07, 0.07);
  sweat.minSize = 0.012; sweat.maxSize = 0.034; sweat.minLifeTime = 0.25; sweat.maxLifeTime = 0.65;
  sweat.minEmitPower = 0.8; sweat.maxEmitPower = 2.8; sweat.gravity = new BABYLON.Vector3(0, -6.5, 0);
  sweat.color1 = new BABYLON.Color4(1, 1, 1, 0.85); sweat.color2 = new BABYLON.Color4(0.8, 0.9, 1, 0.6); sweat.colorDead = new BABYLON.Color4(0.8, 0.9, 1, 0);
  sweat.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
  sweat.manualEmitCount = 0;
  sweat.start();

  // everything still, one mesh per material
  const meshes = [...loose];
  for (const [m, list] of groups) {
    const k = list.length > 1 ? BABYLON.Mesh.MergeMeshes(list, true, true) : list[0];
    k.name = "boxHall";
    k.material = m;
    k.isPickable = false;
    k.layerMask = INSIDE_MASK;
    k.freezeWorldMatrix();
    meshes.push(k);
  }
  for (const m of [...posts, ...ropes].flatMap((q) => q.m)) m.freezeWorldMatrix();
  hall = { sweat, posts, ropes, meshes, own, texs, solids, bags, flashes, boardT, ladderT, crowd: makeCrowd(), t: 0, hype: 0, roar: 0 };
  drawLadder(ladder);
  folkReady();
  return { x: O.x + DOOR.x, y: 0, z: O.z + DOOR.z, yaw: 0 };
}
export function dropHall() {
  if (!hall) return;
  for (const m of hall.meshes) {
    m.dispose(true, false);
  }
  hall.sweat.dispose(false);
  for (const b of hall.bags) b.pivot.dispose();
  for (const m of hall.own) m.dispose(false, false);
  for (const t of hall.texs) t.dispose();
  hall.ladderT.dispose();
  for (const s of hall.solids) removeSolid(s);
  hall = null;
}

// The camera outside the ring in a fight: the ropes (and a post) between it and
// the boxers aren't drawn. (0, 0): all of them back.
export function clearRopes(x, z) {
  if (!hall) return;
  const show = (q, on) => { if (q.on !== on) { q.on = on; for (const m of q.m) m.setEnabled(on); } };
  for (const r of hall.ropes) show(r, x * r.x + z * r.z < 2.75);
  for (const p of hall.posts) show(p, Math.hypot(p.x - x, p.z - z) > 1.7 && !(x * Math.sign(p.x) > 2.9 && z * Math.sign(p.z) > 2.9));
}

// the ladder by the door: rows of { name, nick, beaten, next }
export function drawLadder(rows) {
  if (!hall) return;
  const t = hall.ladderT, c = t.getContext(), w = 512, h = 768, rh = 632 / rows.length;
  c.fillStyle = "#14161d"; c.fillRect(0, 0, w, h);
  c.fillStyle = "#a3141f"; c.fillRect(0, 0, w, 92);
  c.fillStyle = "#fff4e2"; c.textAlign = "center"; c.textBaseline = "middle"; c.font = "900 58px Impact, sans-serif"; c.fillText("THE LADDER", w / 2, 50);
  rows.forEach((r, i) => {
    const y = 108 + i * rh;
    c.fillStyle = r.next ? "#4a3408" : i % 2 ? "#1a1d26" : "#1f232e"; c.fillRect(14, y, w - 28, rh - 5);
    c.textAlign = "left"; c.font = `800 ${Math.min(30, rh * 0.5)}px system-ui, sans-serif`; c.fillStyle = r.beaten ? "#7b8290" : r.next ? "#ffcf5a" : "#e6e8ee";
    c.fillText(`${r.rank}  ${r.name}`, 28, y + rh / 2 - 2);
    c.textAlign = "right"; c.font = "800 22px system-ui, sans-serif"; c.fillStyle = r.beaten ? "#5fd38a" : "#ffcf5a";
    c.fillText(r.beaten ? "BEATEN ✓" : r.next ? "NEXT ▸" : "", w - 28, y + rh / 2 - 2);
  });
  t.update();
}
// the screen over the ring
let boardWas = "";
export function drawBoard(a, b, mid, small) {
  if (!hall) return;
  const key = [a, b, mid, small].join("|");
  if (key === boardWas && hall.boarded) return;
  boardWas = key;
  hall.boarded = true;
  const t = hall.boardT, c = t.getContext(), w = 512, h = 256;
  const g = c.createLinearGradient(0, 0, w, 0);
  g.addColorStop(0, "#5a0d14"); g.addColorStop(0.5, "#0c0d12"); g.addColorStop(1, "#0f2358");
  c.fillStyle = g; c.fillRect(0, 0, w, h);
  c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#fff";
  c.font = "900 104px Impact, sans-serif"; c.fillText(mid, w / 2, 118);
  c.font = "800 30px system-ui, sans-serif"; c.fillStyle = "#ffcf5a"; c.fillText(small, w / 2, 32);
  c.fillStyle = "#fff"; c.font = "800 32px system-ui, sans-serif"; c.fillText(a, w * 0.25, 215, w * 0.44); c.fillText(b, w * 0.75, 215, w * 0.44);
  t.update();
}

// ---------------------------------------------------------------- the crowd
const CLOTHES = ["#5a1d22", "#22314f", "#3a3a40", "#1f3b2d", "#6a5a3a", "#2a2230", "#7a7d85", "#152238", "#4d2a5a", "#83402a", "#1c1c20", "#94908a"];
const TROU = ["#17181c", "#20283a", "#2a2622", "#101014"], SKINS = ["#e0b08c", "#c08462", "#8d5a3c", "#6b4430", "#f0cfb2", "#a9714d"], HAIRS = ["#120f0d", "#2a1c12", "#5a3a20", "#8a6a3a", "#4b4b50", "#1a1a1a"];
const f3 = (h, k = 1) => { const c = hex(h); return [c.r * k, c.g * k, c.b * k]; };
// (the nearer the ring, the more of its light they catch)
export function folkLook4(sh, tr, sk, ha, k = 1) { return packLook([...f3(sh, k), ...f3(tr, k), ...f3(sk, k), ...f3(ha, k)]); }
// somebody to stand there, dressed at random (R: random numbers)
export function anyone(R, x, y, z, k) {
  const pk = (a) => a[Math.floor(R() * a.length)];
  return { x, y, z, ry: Math.atan2(-x, -z) + (R() - 0.5) * 0.24, kind: Math.floor(R() * FOLK_KINDS), look: folkLook4(pk(CLOTHES), pk(TROU), pk(SKINS), pk(HAIRS), k), ph: R() * 6.28, sp: 0.8 + 0.45 * R(), way: R(), s: 0.94 + 0.11 * R(), up: 0 };
}
function makeCrowd() {
  const list = [], put = (x, y, z, k) => {
    if (LITE && R() < 0.55) return;
    if (R() < 0.05) return;
    const px = x + RR(-0.13, 0.13), pz = z + RR(-0.1, 0.1), pk = (a) => a[Math.floor(R() * a.length)];
    list.push({
      x: px, y, z: pz, ry: Math.atan2(-px, -pz) + RR(-0.12, 0.12), kind: Math.floor(R() * FOLK_KINDS), look: folkLook4(pk(CLOTHES), pk(TROU), pk(SKINS), pk(HAIRS), k),
      ph: R() * 6.28, sp: RR(0.8, 1.25), way: R(), s: RR(0.94, 1.05), up: 0,
    });
  };
  for (let r = 0; r < 4; r++) {
    const k = 0.78 - r * 0.13, y = r * 0.38;
    for (let x = -9.9; x <= 9.9; x += 0.72) put(x + (r % 2) * 0.36, y, 6.35 + r * 0.87, k);
    for (const s of [-1, 1]) for (let z = -4.4; z <= 5.2; z += 0.72) put(s * (6.35 + r * 0.87), y, z + (r % 2) * 0.36, k);
  }
  return list;
}
const M = new BABYLON.Matrix(), Qt = new BABYLON.Quaternion(), Sv = new BABYLON.Vector3(), Pv = new BABYLON.Vector3();
// one light figure: pose = { legL, legR, look, nod, lx, lz, rx, rz, le, re }, all optional
export function drawFolk(kind, look, x, y, z, ry, o, s = 1, near = true, rx = 0, rz = 0) {
  folkLayer(INSIDE_MASK);
  BABYLON.Quaternion.RotationYawPitchRollToRef(ry, rx, rz, Qt);
  BABYLON.Matrix.ComposeToRef(Sv.set(s * (o.wide || 1), s, s * (o.wide || 1)), Qt, Pv.set(x, y, z), M);
  const at = folkPut(kind, near, look, 0, 2, o.legL || 0, o.legR || 0, o.look || 0, o.nod || 0, o.lx || 0, o.lz ?? -0.06, o.rx || 0, o.rz ?? 0.06, o.le || 0, o.re || 0, !!o.stiff);
  M.copyToArray(folkAt.m, at);
}
const po = {};
// The people watching, each frame. skip(p): not drawn (in the camera's way).
export function poseCrowd(dt, list, hype, t, focus, cx, cz, skip) {
  for (const p of list) {
    if (skip && skip(p)) continue;
    // how wild this one is just now: some always are, all of them after a big one
    const want = clamp((hype * 1.5 - p.way * 0.8) * 1.4, 0, 1);
    p.up += (want - p.up) * Math.min(1, dt * (want > p.up ? 7 : 2.2));
    const b = Math.sin(t * 2.1 * p.sp + p.ph), j = Math.abs(Math.sin(t * 6.4 * p.sp + p.ph)), u = p.up, w = p.way;
    po.legL = 0.05 * b; po.legR = -0.05 * b;
    po.look = clamp(Math.atan2(focus.x - p.x, focus.z - p.z) - p.ry, -0.7, 0.7); po.nod = 0.04;
    let lx = -0.1 - 0.05 * b, rx = -0.1 + 0.05 * b, le = 0.25, re = 0.25;
    if (w > 0.86) { rx = -1.75; re = 0.7; } // (holding a phone up)
    else if (w > 0.66) { lx = rx = -0.75; le = re = 1.7; } // (arms folded)
    else if (w < 0.16) { rx = -1.5 - 0.5 * j; re = 1.3 - 1.1 * j; } // (throwing the punches with them)
    po.lx = lx + (-2.65 - 0.3 * j - lx) * u; po.rx = rx + (-2.7 + 0.35 * j - rx) * (w > 0.86 ? 0 : u);
    po.le = le * (1 - u) + 0.35 * u; po.re = w > 0.86 ? re : re * (1 - u) + 0.3 * u;
    po.lz = -0.06 - 0.28 * u; po.rz = 0.06 + 0.28 * u;
    const near = (p.x - cx) ** 2 + (p.z - cz) ** 2 < (LITE ? 16 : GFX.folk ? GFX.folk[1] * 3 : 42);
    drawFolk(p.kind, p.look, p.x, p.y + 0.13 * j * u, p.z, p.ry + 0.05 * b, po, p.s, near);
  }
}
export const cheer = (k) => { if (hall) hall.hype = Math.min(1, Math.max(hall.hype, k)); };
// focus: where they're looking (the fight), local; cx, cz: the camera, local
export function updateHall(dt, focus, cx, cz) {
  if (!hall) return;
  const h = hall, t = (h.t += dt);
  h.hype = Math.max(0, h.hype - dt * 0.32);
  poseCrowd(dt, h.crowd, h.hype, t, focus, cx, cz);
  for (const f of h.flashes) {
    f.t -= dt;
    if (f.t > 0) f.p.visibility = f.t / 0.12;
    else if ((f.wait -= dt * (1 + 9 * h.hype)) <= 0) {
      const p = h.crowd[Math.floor(Math.random() * h.crowd.length)];
      f.t = 0.12; f.wait = 2 + Math.random() * 6;
      if (p) f.p.position.set(p.x * 0.97, p.y + 1.62, p.z * 0.97);
      f.p.visibility = 1;
    } else if (f.p.visibility) f.p.visibility = 0;
  }
  // the heavy bags, swinging on their chains
  for (const b of h.bags) {
    b.vx += (-b.ax * 9 - b.vx * 0.9) * dt; b.vz += (-b.az * 9 - b.vz * 0.9) * dt;
    b.ax += b.vx * dt; b.az += b.vz * dt;
    b.pivot.rotation.x = -b.az; b.pivot.rotation.z = b.ax;
  }
}
// sweat flying off a punch that landed at (x, y, z), local, thrown along (dx, dz)
export function spray(x, y, z, dx, dz, n) {
  if (!hall) return;
  const s = hall.sweat;
  s.emitter.set(x, y, z);
  s.direction1.set(dx - dz * 0.7, 0.1, dz + dx * 0.7); s.direction2.set(dx + dz * 0.7, 1.3, dz - dx * 0.7);
  s.manualEmitCount = n;
}
// a punch at (x, z), local, thrown along (dx, dz): true if there was a bag there
export function hitBag(x, z, dx, dz, k) {
  if (!hall) return false;
  for (const b of hall.bags) {
    const ex = b.x - x, ez = b.z - z, d = Math.hypot(ex, ez);
    if (d > 1.35 || ex * dx + ez * dz < d * 0.6) continue;
    b.vx += dx * 0.7 * k; b.vz += dz * 0.7 * k;
    return true;
  }
  return false;
}
