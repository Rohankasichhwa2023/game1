// planes.js — Saint-Clair airport and the aeroplanes you can fly from it.
//
//   airport   its own island off Saint-Clair's west shore (roads.js AIRPORT):
//             a 1 km north-south runway (18 / 36) with its markings and edge
//             lights, a parallel taxiway, the apron, the terminal, a control
//             tower, two hangars, floodlights and a windsock.
//   planes    three types, each a single vertex-coloured mesh (one draw):
//               Sparrow    a light high-wing propeller plane: slow, forgiving
//               Falcon     a sport jet: fast and twitchy, Shift = afterburner
//               Albatross  a twin-jet airliner: heavy, long take-off run
//   flight    an arcade model that stays stable at 15 fps: the plane flies
//             where its nose points at its airspeed; thrust, drag and
//             gravity along the flight path set the speed; below the stall
//             speed (or banked steeply) the lift runs out and it sinks and
//             noses down. Banking turns it. On the ground it taxis on its
//             nose wheel, rotates and lifts off past its rotation speed.
//             Touch down gently, wings level, nose a little up — anything
//             else (or hitting a building, a hillside, the sea) is a crash.
//   the sea   out past the coastline meshes an open ocean follows the camera
//             (only while you fly), so you can head out over the water — all
//             the way to the Himalayas (main.js switches the range on as you
//             get near it).
import {
  scene, glow, hex, C3, V3, clamp, litMat, flatMat, flatTexMat, canvasTex, addSolid, removeSolid,
  query, pointIn, terrainH,
} from "./engine.js";
import { seaAt, deckAt } from "./water.js";
import { AIRPORT } from "./roads.js";
import { himFlightGround, HIM_SEA } from "./himalaya.js";
import { vehicles, vehicleSolid } from "./vehicles.js";
import { makeWaterMat } from "./waterMat.js";
import { isleRawH } from "./realm.js";

const MB = BABYLON.MeshBuilder;
const Q = BABYLON.Quaternion;
const G = 9.81;
const SEA_Y = 0.045;
const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------- the types
// Speeds in m/s (× 3.6 = km/h). thrust: m/s² at full throttle (drag is set so
// that full throttle levels off at vmax); stall: below it the wings stop
// holding the plane up; vRot: the nose can be lifted on the runway from here.
// pitch / roll: rad/s at full control; bankTurn: how fast a 90° bank turns
// it; level: how quickly the wings level themselves when you let go;
// maxBank: holding A / D banks it to this angle and holds it there, letting
// go levels the wings (0: no limit — it rolls for as long as you hold the key);
// maxPitch: the steepest climb / dive ↑ / ↓ will take it to. Let go and the
// nose stays where you put it.
// pts: collision points (local x right, y up, z forward; origin = the main
// wheels on the ground). hw / hd / ht: the parked plane's solid box (fuselage).
export const PLANES = {
  sparrow: {
    name: "Sparrow", kind: "plane", label: "Fly the Sparrow · light aircraft",
    hw: 0.75, hd: 4.2, ht: 2.3, camDist: 13, camH: 2.4, hits: 4, boom: 1.4,
    stall: 21, vRot: 22, vmax: 68, thrust: 3.6, boostK: 0, airbrake: 3,
    pitch: 0.65, maxPitch: 0.42, roll: 2.4, level: 1.6, maxBank: 0.9, bankTurn: 0.8, steer: 0.95, brake: 5.5,
    maxRot: 0.2, maxSink: 6.5, ceiling: 4800,
    gearBase: 2.7, gearTrack: 2.1,
    pts: [[0, 1.25, 3.9], [0, 1.5, -4.5], [5.5, 1.98, 1.0], [-5.5, 1.98, 1.0], [2.8, 1.98, 1.0], [-2.8, 1.98, 1.0], [0, 2.75, -4.2], [0, 1.3, 1.0]],
    prop: { y: 1.25, z: 3.62 }, flame: null,
  },
  falcon: {
    name: "Falcon", kind: "plane", label: "Fly the Falcon · sport jet",
    hw: 1.3, hd: 7.0, ht: 2.6, camDist: 17, camH: 3.0, hits: 6, boom: 2,
    stall: 42, vRot: 44, vmax: 190, thrust: 12, boostK: 0.8, airbrake: 9,
    pitch: 1.1, maxPitch: 0.8, roll: 3.2, level: 2.2, maxBank: 1.3, bankTurn: 1.05, steer: 0.7, brake: 7,
    maxRot: 0.2, maxSink: 7, ceiling: 9500,
    gearBase: 4.8, gearTrack: 2.6,
    pts: [[0, 1.55, 7.3], [0, 1.6, -7.2], [4.8, 1.4, -3.3], [-4.8, 1.4, -3.3], [2.4, 1.4, -1], [-2.4, 1.4, -1], [0, 4.3, -6.3], [0, 1.6, 0]],
    prop: null, flame: { y: 1.55, z: -7.3 },
  },
  albatross: {
    name: "Albatross", kind: "plane", label: "Fly the Albatross · airliner",
    hw: 2.2, hd: 19.5, ht: 6.5, camDist: 46, camH: 7.5, hits: 12, boom: 3.2,
    stall: 52, vRot: 55, vmax: 160, thrust: 6.8, boostK: 0, airbrake: 5,
    pitch: 0.32, maxPitch: 0.3, roll: 0.95, level: 0.9, maxBank: 0.6, bankTurn: 0.42, steer: 0.45, brake: 6,
    maxRot: 0.15, maxSink: 5.5, ceiling: 8500,
    gearBase: 14, gearTrack: 6,
    pts: [[0, 4.2, 18.6], [0, 4.6, -21], [17, 3.9, -8.5], [-17, 3.9, -8.5], [8.5, 3.4, -3], [-8.5, 3.4, -3], [6.5, 0.85, 3.2], [-6.5, 0.85, 3.2], [0, 12.5, -20], [0, 4.3, 0], [0, 4.3, 9]],
    prop: null, flame: null,
  },
};
for (const S of Object.values(PLANES)) {
  S.drag = S.thrust / (S.vmax * S.vmax);
  S.max = S.vmax;                      // (sound.js: the top of the engine's range)
  S.boost = 1 + S.boostK * 0.4;
  S.reach = Math.max(...S.pts.map(([x, y, z]) => Math.hypot(x, y, z))) + 2;
}

// ---------------------------------------------------------------- building blocks for the models
// Each model is a list of parts { mesh, col } baked into one vertex-coloured mesh.
let vcm = null;
function vcMat() {
  if (!vcm) {
    vcm = new BABYLON.StandardMaterial("planeVC", scene);
    vcm.diffuseColor = new C3(1, 1, 1);
    vcm.specularColor = new C3(0.32, 0.32, 0.34);
    vcm.specularPower = 40;
    vcm.backFaceCulling = false;
  }
  return vcm;
}
const col = (c) => (typeof c === "string" ? hex(c) : c);
function box(K, w, h, d, x, y, z, c, rx = 0, ry = 0, rz = 0) {
  const m = MB.CreateBox("pp", { width: w, height: h, depth: d }, scene);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  K.push({ mesh: m, col: col(c) });
  return m;
}
// a cylinder lying along z (dFront at the +z end)
function tube(K, len, dFront, dBack, x, y, z, c, tess = 14) {
  const m = MB.CreateCylinder("pp", { height: len, diameterTop: dFront, diameterBottom: dBack, tessellation: tess }, scene);
  m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  K.push({ mesh: m, col: col(c) });
  return m;
}
// a wheel (axle along x)
function wheel(K, d, w, x, y, z, c = "#151515") {
  const m = MB.CreateCylinder("pp", { height: w, diameter: d, tessellation: 12 }, scene);
  m.rotation.z = Math.PI / 2;
  m.position.set(x, y, z);
  K.push({ mesh: m, col: col(c) });
}
function blob(K, d, sx, sy, sz, x, y, z, c) {
  const m = MB.CreateSphere("pp", { diameter: d, segments: 10 }, scene);
  m.scaling.set(sx, sy, sz);
  m.position.set(x, y, z);
  K.push({ mesh: m, col: col(c) });
}
// a square-section bar from a to b
function beam(K, a, b, t, c) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const m = MB.CreateBox("pp", { width: t, height: t, depth: L }, scene);
  m.position.set((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
  m.lookAt(new V3(b[0], b[1], b[2]));
  K.push({ mesh: m, col: col(c) });
}
// A flat panel (wing, tailplane, fin): 4 corners of its mid-surface, given in
// order round the edge, thickened by t along the unit normal n.
function slab(K, P, n, t, c) {
  const T = P.map((p) => [p[0] + (n[0] * t) / 2, p[1] + (n[1] * t) / 2, p[2] + (n[2] * t) / 2]);
  const B = P.map((p) => [p[0] - (n[0] * t) / 2, p[1] - (n[1] * t) / 2, p[2] - (n[2] * t) / 2]);
  const faces = [
    [T[0], T[1], T[2], T[3]],
    [B[3], B[2], B[1], B[0]],
    [T[0], B[0], B[1], T[1]],
    [T[1], B[1], B[2], T[2]],
    [T[2], B[2], B[3], T[3]],
    [T[3], B[3], B[0], T[0]],
  ];
  const C = [0, 0, 0];
  for (const p of [...T, ...B]) for (let k = 0; k < 3; k++) C[k] += p[k] / 8;
  const pos = [], nrm = [], uv = [], idx = [];
  for (const f of faces) {
    // normal from the diagonals, pointed away from the middle of the panel
    const d1 = [f[2][0] - f[0][0], f[2][1] - f[0][1], f[2][2] - f[0][2]];
    const d2 = [f[3][0] - f[1][0], f[3][1] - f[1][1], f[3][2] - f[1][2]];
    let nx = d1[1] * d2[2] - d1[2] * d2[1], ny = d1[2] * d2[0] - d1[0] * d2[2], nz = d1[0] * d2[1] - d1[1] * d2[0];
    const l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    let fc = [0, 0, 0];
    for (const p of f) for (let k = 0; k < 3; k++) fc[k] += p[k] / 4;
    if (nx * (fc[0] - C[0]) + ny * (fc[1] - C[1]) + nz * (fc[2] - C[2]) < 0) { nx = -nx; ny = -ny; nz = -nz; }
    const b0 = pos.length / 3;
    for (const p of f) { pos.push(p[0], p[1], p[2]); nrm.push(nx, ny, nz); uv.push(0, 0); }
    idx.push(b0, b0 + 1, b0 + 2, b0, b0 + 2, b0 + 3);
  }
  const m = new BABYLON.Mesh("pp", scene);
  const vd = new BABYLON.VertexData();
  vd.positions = pos; vd.normals = nrm; vd.uvs = uv; vd.indices = idx;
  vd.applyToMesh(m);
  K.push({ mesh: m, col: col(c) });
}
// a wing panel (horizontal): root at x = r (chord root LE..TE at z), tip at x = tip
const wingP = (K, xr, zrLE, zrTE, xt, ztLE, ztTE, yr, yt, t, c) =>
  slab(K, [[xr, yr, zrLE], [xt, yt, ztLE], [xt, yt, ztTE], [xr, yr, zrTE]], [0, 1, 0], t, c);
// a fin (vertical, in the y-z plane at x)
const finP = (K, x, yb, zbLE, zbTE, yt, ztLE, ztTE, t, c) =>
  slab(K, [[x, yb, zbLE], [x, yt, ztLE], [x, yt, ztTE], [x, yb, zbTE]], [1, 0, 0], t, c);

function bake(name, K) {
  const meshes = K.map(({ mesh, col: c }) => {
    mesh.bakeCurrentTransformIntoVertices();
    const n = mesh.getTotalVertices();
    const a = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { a[i * 4] = c.r; a[i * 4 + 1] = c.g; a[i * 4 + 2] = c.b; a[i * 4 + 3] = 1; }
    mesh.setVerticesData(BABYLON.VertexBuffer.ColorKind, a);
    return mesh;
  });
  const m = BABYLON.Mesh.MergeMeshes(meshes, true, true, undefined, false, false);
  m.name = name;
  m.material = vcMat();
  m.isPickable = false;
  m.setEnabled(false);
  return m;
}

// ---------------------------------------------------------------- the models
// C: the palette ({ body, accent, trim, glass, metal, tyre, ... }); the burnt
// wreck is the same model in soot colours.
function sparrowParts(K, C) {
  const Y = 1.25;
  tube(K, 1.4, 0.95, 1.15, 0, Y, 2.8, C.accent);                  // engine cowl
  tube(K, 0.42, 0.06, 0.4, 0, Y, 3.66, C.metal);                  // spinner
  box(K, 1.15, 1.25, 2.3, 0, Y + 0.05, 1.0, C.body);              // cabin
  box(K, 1.18, 0.5, 1.9, 0, Y + 0.38, 1.05, C.glass);             // side windows
  box(K, 0.98, 0.55, 0.12, 0, Y + 0.38, 2.12, C.glass, -0.55);    // windscreen
  tube(K, 4.3, 1.1, 0.32, 0, Y + 0.12, -2.2, C.body);             // tail boom
  box(K, 1.17, 0.14, 5.4, 0, Y - 0.22, 0.2, C.accent);            // stripe
  wingP(K, -5.5, 1.75, 0.25, 5.5, 1.75, 0.25, 1.98, 1.98, 0.14, C.body);   // high wing
  wingP(K, 4.7, 1.76, 0.24, 5.52, 1.76, 0.24, 1.98, 1.98, 0.16, C.accent); // tips
  wingP(K, -4.7, 1.76, 0.24, -5.52, 1.76, 0.24, 1.98, 1.98, 0.16, C.accent);
  for (const s of [-1, 1]) beam(K, [s * 0.55, 0.85, 1.0], [s * 2.7, 1.93, 0.95], 0.07, C.metal);   // struts
  wingP(K, -1.8, -3.55, -4.35, 1.8, -3.75, -4.35, Y + 0.2, Y + 0.2, 0.08, C.body);      // tailplane
  finP(K, 0, Y + 0.25, -3.35, -4.45, 2.75, -3.95, -4.5, 0.09, C.accent);               // fin
  // gear
  for (const s of [-1, 1]) {
    beam(K, [s * 0.4, 0.8, 0.05], [s * 1.05, 0.3, 0], 0.08, C.metal);
    wheel(K, 0.56, 0.2, s * 1.08, 0.28, 0);
  }
  beam(K, [0, 0.9, 2.55], [0, 0.26, 2.7], 0.07, C.metal);
  wheel(K, 0.46, 0.16, 0, 0.23, 2.7);
  // nav lights
  box(K, 0.12, 0.1, 0.18, -5.52, 1.98, 1.0, "#ff3a2a");
  box(K, 0.12, 0.1, 0.18, 5.52, 1.98, 1.0, "#3aff6a");
}
function propParts(K, C) {
  box(K, 0.13, 1.9, 0.05, 0, 0, 0, C.prop);
}
function falconParts(K, C) {
  const Y = 1.55;
  tube(K, 9, 1.45, 1.5, 0, Y, 0.2, C.body);                       // fuselage
  tube(K, 2.6, 0.06, 1.45, 0, Y, 6.0, C.body);                    // nose cone
  tube(K, 0.5, 0.2, 0.4, 0, Y, 7.35, C.dark);                     // pitot / radome tip
  tube(K, 2.4, 1.5, 1.1, 0, Y + 0.05, -5.5, C.body);              // tail section
  tube(K, 0.7, 1.05, 0.95, 0, Y + 0.05, -7.0, C.dark);            // nozzle
  blob(K, 1, 0.9, 0.7, 3.1, 0, Y + 0.72, 3.0, C.glass);           // canopy
  for (const s of [-1, 1]) box(K, 0.62, 0.95, 3.4, s * 0.98, Y - 0.1, 1.0, C.dark);   // intakes
  box(K, 1.52, 0.12, 9.5, 0, Y + 0.1, -0.5, C.accent);            // spine stripe
  for (const s of [-1, 1]) {
    wingP(K, s * 0.7, 2.0, -3.4, s * 4.8, -2.6, -3.9, Y - 0.15, Y - 0.25, 0.18, C.body);
    wingP(K, s * 4.0, -1.95, -3.82, s * 4.82, -2.6, -3.92, Y - 0.24, Y - 0.26, 0.2, C.accent);
    wingP(K, s * 0.6, -4.6, -6.6, s * 2.7, -6.2, -7.0, Y + 0.05, Y + 0.05, 0.12, C.body);   // tailplanes
    box(K, 0.12, 0.1, 0.2, s * 4.82, Y - 0.25, -3.25, s < 0 ? "#ff3a2a" : "#3aff6a");
  }
  finP(K, 0, Y + 0.65, -3.8, -6.6, 4.3, -5.7, -6.9, 0.14, C.body);
  finP(K, 0, 3.3, -4.95, -6.75, 4.32, -5.72, -6.92, 0.16, C.accent);
  // gear
  beam(K, [0, 1.0, 4.8], [0, 0.3, 4.85], 0.1, C.metal);
  wheel(K, 0.52, 0.18, 0, 0.26, 4.85);
  for (const s of [-1, 1]) {
    beam(K, [s * 0.9, 1.1, 0], [s * 1.3, 0.35, 0], 0.12, C.metal);
    wheel(K, 0.7, 0.24, s * 1.32, 0.35, 0);
  }
}
function flameParts(K) {
  tube(K, 2.6, 0.9, 0.15, 0, 0, -1.3, "#ffffff", 10);
}
function albatrossParts(K, C) {
  const Y = 4.3;
  tube(K, 26, 4.2, 4.2, 0, Y, 0, C.body, 20);                     // fuselage
  tube(K, 5.2, 1.6, 4.2, 0, Y - 0.15, 15.6, C.body, 20);          // nose
  blob(K, 1.7, 1, 0.85, 1, 0, Y - 0.25, 18.2, C.body);
  box(K, 2.5, 0.55, 1.0, 0, Y + 0.85, 16.3, C.glass, -0.35);      // cockpit windows
  tube(K, 8, 1.2, 4.2, 0, Y + 0.35, -17, C.body, 20);             // tail cone
  box(K, 4.26, 0.36, 24, 0, Y + 0.55, 0.5, C.glass);              // passenger windows
  box(K, 4.24, 0.24, 31, 0, Y - 0.2, 0.8, C.accent);              // cheatline
  box(K, 4.22, 0.5, 26, 0, Y - 1.6, 0, C.belly);                  // belly
  for (const s of [-1, 1]) {
    wingP(K, s * 1.9, 3.6, -4.2, s * 17, -7.6, -9.5, 2.9, 3.9, 0.45, C.wing);   // wings
    finP(K, s * 17.05, 3.9, -7.6, -9.5, 5.7, -9.05, -9.95, 0.12, C.tail);      // winglets
    tube(K, 4.6, 2.3, 1.9, s * 6.5, 2.0, 3.2, C.engine, 16);                    // engines
    tube(K, 0.3, 2.05, 2.05, s * 6.5, 2.0, 5.5, C.dark, 16);                    // intakes
    box(K, 0.45, 1.3, 3.2, s * 6.5, 2.95, 2.5, C.wing);                         // pylons
    wingP(K, s * 1.0, -15.4, -19.6, s * 7.2, -19.6, -21.6, Y + 0.7, Y + 0.9, 0.22, C.body);   // stabilisers
    box(K, 0.14, 0.12, 0.25, s * 17.05, 5.7, -9.5, s < 0 ? "#ff3a2a" : "#3aff6a");
  }
  finP(K, 0, Y + 1.6, -13.5, -20.6, 12.5, -18.4, -22, 0.35, C.tail);           // fin
  // gear: nose leg, two main bogies
  beam(K, [0, 2.6, 14], [0, 0.55, 14], 0.3, C.metal);
  for (const s of [-1, 1]) wheel(K, 1.0, 0.35, s * 0.3, 0.5, 14);
  for (const s of [-1, 1]) {
    beam(K, [s * 3.0, 2.8, -0.6], [s * 3.0, 0.6, -0.6], 0.38, C.metal);
    for (const dz of [0.1, -1.3]) for (const dx of [-0.35, 0.35]) wheel(K, 1.15, 0.4, s * 3.0 + dx, 0.58, dz);
  }
}
const BURNT = {
  body: "#26231f", accent: "#1b1917", trim: "#2c2824", glass: "#0d0d0d", metal: "#3a3632", tyre: "#111111",
  dark: "#191715", wing: "#2f2b27", tail: "#221f1c", engine: "#33302c", belly: "#1e1c19", prop: "#1a1a1a",
};
const LIVERIES = {
  sparrow0: { body: "#f2f1ec", accent: "#c8322b", glass: "#1f2b33", metal: "#8f949a", prop: "#232323" },
  sparrow1: { body: "#f4efe0", accent: "#2b67c4", glass: "#1f2b33", metal: "#8f949a", prop: "#232323" },
  falcon: { body: "#7f8790", dark: "#383d44", accent: "#e8782a", glass: "#2a4b66", metal: "#5d6167" },
  albatross: { body: "#f4f5f7", wing: "#c9ced4", tail: "#1f4f9a", accent: "#e0a323", glass: "#1b2630", engine: "#c3c8ce", dark: "#2a2d31", belly: "#dfe3e8", metal: "#7d8288" },
};
const BUILD = { sparrow: sparrowParts, falcon: falconParts, albatross: albatrossParts };
const tpls = {};
function template(key, livery) {
  const id = livery;
  if (tpls[id]) return tpls[id];
  const L = LIVERIES[livery], K = [], KB = [];
  BUILD[key](K, L);
  BUILD[key](KB, BURNT);
  const t = { body: bake("plane_" + id, K), burnt: bake("planeWreck_" + id, KB), prop: null, flame: null };
  if (key === "sparrow") {
    const KP = [];
    propParts(KP, L);
    t.prop = bake("prop_" + id, KP);
  }
  if (key === "falcon") {
    const KF = [];
    flameParts(KF);
    const f = bake("flame_" + id, KF);
    const fm = new BABYLON.StandardMaterial("flameM", scene);
    fm.disableLighting = true;
    fm.emissiveColor = hex("#ff9a3c");
    fm.alpha = 0.75;
    fm.backFaceCulling = false;
    f.material = fm;
    f.useVertexColors = false;
    glow.addIncludedOnlyMesh(f);
    t.flame = f;
  }
  return (tpls[id] = t);
}

// ---------------------------------------------------------------- the airport
// flat textured / plain rectangles (axis-aligned: x0, z0, x1, z1) at height y
function rects(name, list, y, mat, tile) {
  mat.backFaceCulling = false;
  const pos = [], nrm = [], uv = [], idx = [];
  for (const [x0, z0, x1, z1] of list) {
    const b = pos.length / 3;
    for (const [x, z] of [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]) {
      pos.push(x, y, z);
      nrm.push(0, 1, 0);
      uv.push(x / tile, z / tile);
    }
    idx.push(b, b + 2, b + 1, b, b + 3, b + 2);
  }
  const m = new BABYLON.Mesh(name, scene);
  const vd = new BABYLON.VertexData();
  vd.positions = pos; vd.normals = nrm; vd.uvs = uv; vd.indices = idx;
  vd.applyToMesh(m);
  m.material = mat;
  m.isPickable = false;
  m.freezeWorldMatrix();
  return m;
}
// boxes merged into one mesh per material: [x0, y0, z0, x1, y1, z1]
function boxes(name, list, mat) {
  const ms = list.map(([x0, y0, z0, x1, y1, z1]) => {
    const m = MB.CreateBox(name, { width: x1 - x0, height: y1 - y0, depth: z1 - z0 }, scene);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    return m;
  });
  const m = ms.length > 1 ? BABYLON.Mesh.MergeMeshes(ms, true, true) : ms[0];
  m.name = name;
  m.material = mat;
  m.isPickable = false;
  m.freezeWorldMatrix();
  return m;
}
// (textures are painted with Math.random, not the world's seeded RNG: that
// would reshuffle everything built after the airport)
const rnd = Math.random;
function speckleTex(name, base, n, light, dark, size = 256, joints = 0) {
  return canvasTex(name, size, (ctx, S) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = `rgba(${rnd() < 0.5 ? light : dark},${0.04 + rnd() * 0.12})`;
      const w = 1 + rnd() * 2;
      ctx.fillRect(rnd() * S, rnd() * S, w, w);
    }
    if (joints) {
      ctx.fillStyle = "rgba(40,40,40,0.35)";
      for (let i = 0; i <= joints; i++) {
        ctx.fillRect((i * S) / joints - 1, 0, 2, S);
        ctx.fillRect(0, (i * S) / joints - 1, S, 2);
      }
    }
  });
}
function glowMat(name, c) {
  const m = new BABYLON.StandardMaterial(name, scene);
  m.disableLighting = true;
  m.emissiveColor = hex(c);
  return m;
}
// a 7-segment style digit painted as white bars: (cx, cz) its centre, w x h
// metres, up = which way is "up" on the paint (+1: toward +z, -1: toward -z)
const SEG = { 0: "abcdef", 1: "bc", 2: "abged", 3: "abgcd", 4: "fgbc", 5: "afgcd", 6: "afgedc", 7: "abc", 8: "abcdefg", 9: "abcdfg" };
function digitBars(out, d, cx, cz, w, h, up) {
  const t = 1.3, hw = w / 2, hh = h / 2;
  // segments in the digit's own frame (u right, v up)
  const S = {
    a: [-hw, hh - t, hw, hh], g: [-hw, -t / 2, hw, t / 2], d: [-hw, -hh, hw, -hh + t],
    f: [-hw, 0, -hw + t, hh], b: [hw - t, 0, hw, hh], e: [-hw, -hh, -hw + t, 0], c: [hw - t, -hh, hw, 0],
  };
  for (const k of SEG[d]) {
    const [u0, v0, u1, v1] = S[k];
    // up = +z: u → +x... seen by a pilot facing +z, right is +x (left-handed)
    const x0 = cx + (up > 0 ? u0 : -u1), x1 = cx + (up > 0 ? u1 : -u0);
    const z0 = cz + (up > 0 ? v0 : -v1), z1 = cz + (up > 0 ? v1 : -v0);
    out.push([x0, z0, x1, z1]);
  }
}
export const airportMap = [];                     // footprints for main.js's map
let lightMats = [];
export function buildAirport() {
  const A = AIRPORT, rx = A.rwX, hw = A.rwW / 2;
  // ---- paving
  const asphaltM = flatTexMat("apRunwayM", speckleTex("apRunwayT", "#3a3d42", 4000, "130,130,135", "10,10,12", 256), 0.4);
  asphaltM.zOffset = -4;
  const concM = flatTexMat("apConcM", speckleTex("apConcT", "#8d8e8a", 3000, "200,200,195", "60,60,58", 256, 4), 0.4);
  concM.zOffset = -4;
  rects("apRunway", [[rx - hw, A.rwZ0 - 25, rx + hw, A.rwZ1 + 25]], 0.07, asphaltM, 12);
  const tx = A.twX, thw = A.twW / 2;
  const taxi = [
    [tx - thw, A.rwZ0 + 20, tx + thw, A.rwZ1 - 20],                      // parallel taxiway
    [A.apX0, A.apZ0, A.apX1, A.apZ1],                                  // apron
    [-1242, A.apZ1, -1182, 280],                                       // hangar pads
    [-1242, -280, -1182, A.apZ0],
  ];
  for (const z of [A.rwZ0 + 30, -170, 170, A.rwZ1 - 30]) taxi.push([rx + hw, z - 11.5, tx - thw, z + 11.5]);  // links to the runway
  rects("apTaxi", taxi, 0.066, concM, 20);
  // the car park in front of the terminal
  rects("apCarPark", [[-1060, 20, -1006, 112], [-1060, -112, -1006, -20]], 0.07, asphaltM, 12);   // (clear of the forecourt road's curves)
  // ---- markings
  const whiteM = flatMat("apWhiteM", hex("#ecebe4"), 0.3);
  whiteM.zOffset = -7;
  const yellowM = flatMat("apYellowM", hex("#e3b52f"), 0.3);
  yellowM.zOffset = -7;
  const W = [], Y = [];
  W.push([rx - hw + 1, A.rwZ0, rx - hw + 1.9, A.rwZ1], [rx + hw - 1.9, A.rwZ0, rx + hw - 1, A.rwZ1]);   // edge lines
  for (let z = A.rwZ0 + 70; z < A.rwZ1 - 80; z += 50) W.push([rx - 0.45, z, rx + 0.45, z + 30]);        // centre line
  for (const end of [-1, 1]) {
    const z0 = end < 0 ? A.rwZ0 + 6 : A.rwZ1 - 36, z1 = z0 + 30;
    for (let k = 0; k < 6; k++) {
      const off = 3.5 + k * 3;                                          // threshold "piano keys"
      W.push([rx - off - 1.8, z0, rx - off, z1], [rx + off, z0, rx + off + 1.8, z1]);
    }
    const zA = end < 0 ? A.rwZ0 + 150 : A.rwZ1 - 195;                    // aiming point blocks
    W.push([rx - 11, zA, rx - 5, zA + 45], [rx + 5, zA, rx + 11, zA + 45]);
    // designators: 36 at the south end (read flying north), 18 at the north
    const zn = end < 0 ? A.rwZ0 + 48 : A.rwZ1 - 48, up = end < 0 ? 1 : -1, digits = end < 0 ? [3, 6] : [1, 8];
    digitBars(W, digits[0], rx - 4.2 * up, zn, 6, 11, up);
    digitBars(W, digits[1], rx + 4.2 * up, zn, 6, 11, up);
  }
  rects("apWhite", W, 0.078, whiteM, 1);
  Y.push([tx - 0.2, A.rwZ0 + 20, tx + 0.2, A.rwZ1 - 20]);                 // taxiway centre line
  for (const z of [A.rwZ0 + 30, -170, 170, A.rwZ1 - 30]) {
    Y.push([rx + hw, z - 0.2, tx, z + 0.2]);
    // hold-short bars
    Y.push([rx + hw + 18, z - 11, rx + hw + 18.4, z + 11], [rx + hw + 19, z - 11, rx + hw + 19.4, z + 11]);
  }
  for (const st of STANDS) Y.push(st.h < 0 ? [st.x - 40, st.z - 0.2, st.x + 20, st.z + 0.2] : [st.x - 20, st.z - 0.2, st.x + 40, st.z + 0.2]);   // lead-in lines
  rects("apYellow", Y, 0.076, yellowM, 1);
  // parking bays
  const bays = [];
  for (const zs of [1, -1]) for (let z = 24; z < 108; z += 3.4) bays.push([-1056, zs * z - 0.07, -1010, zs * z + 0.07]);
  rects("apBays", bays, 0.08, whiteM, 1);

  // ---- lights (always on: they glow at night)
  const light = (name, c, list, s = 0.32) => {
    const m = boxes(name, list.map(([x, z]) => [x - s / 2, 0.06, z - s / 2, x + s / 2, 0.06 + s, z + s / 2]), glowMat(name + "M", c));
    glow.addIncludedOnlyMesh(m);
    lightMats.push(m.material);
    return m;
  };
  const edgeL = [], endL = [], taxiL = [];
  for (let z = A.rwZ0; z <= A.rwZ1 + 0.1; z += 50) edgeL.push([rx - hw - 1.2, z], [rx + hw + 1.2, z]);
  for (let x = rx - hw + 2; x <= rx + hw - 2; x += 4) endL.push([x, A.rwZ0 - 1.5], [x, A.rwZ1 + 1.5]);
  for (let z = A.rwZ0 + 25; z < A.rwZ1 - 20; z += 40) taxiL.push([tx - thw - 0.8, z], [tx + thw + 0.8, z]);
  light("apEdgeL", "#fff2cc", edgeL);
  light("apEndL", "#5cff7a", endL);
  light("apTaxiL", "#4f7dff", taxiL, 0.26);

  // ---- the terminal
  const T = A.term;
  const white = litMat("apWhite", hex("#e9e6df"), 0.1);
  const glass = litMat("apGlass", hex("#5b86a3"), 0.6);
  glass.specularPower = 64;
  const roofM = litMat("apRoof", hex("#b6b9bd"), 0.12);
  const steel = litMat("apSteel", hex("#5d6268"), 0.3);
  boxes("apTermBase", [[T.x0, 0, T.z0, T.x1, 1.1, T.z1]], white);
  boxes("apTermGlass", [[T.x0 + 0.6, 1.1, T.z0 + 0.6, T.x1 - 0.6, T.h - 1, T.z1 - 0.6]], glass);
  const mull = [];
  for (let z = T.z0 + 0.6; z <= T.z1 - 0.5; z += 6)
    for (const x of [T.x0 + 0.45, T.x1 - 0.75]) mull.push([x, 1.1, z - 0.15, x + 0.3, T.h - 1, z + 0.15]);
  for (const y of [4.6, 8.6]) for (const x of [T.x0 + 0.45, T.x1 - 0.75]) mull.push([x, y, T.z0 + 0.6, x + 0.3, y + 0.35, T.z1 - 0.6]);
  boxes("apTermMull", mull, white);
  boxes("apTermRoof", [[T.x0 - 3, T.h - 1, T.z0 - 3, T.x1 + 3, T.h, T.z1 + 3]], roofM);
  // entrance canopy on the landside (east), on posts
  boxes("apCanopy", [[T.x1, 4.4, -32, T.x1 + 7, 4.8, 32]], roofM);
  const posts = [];
  for (let z = -30; z <= 30; z += 12) posts.push([T.x1 + 6.2, 0, z - 0.2, T.x1 + 6.6, 4.4, z + 0.2]);
  boxes("apCanopyPosts", posts, steel);
  addSolid(T.x0, 0, T.z0, T.x1, T.h, T.z1);
  // the sign over the entrance
  const signT = canvasTex("apSignT", 1024, (ctx, w, h) => {
    ctx.fillStyle = "#18324f";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 74px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("SAINT-CLAIR AIRPORT", w / 2, h / 2 + 4);
  }, true, 128);
  const signM = flatTexMat("apSignM", signT, 0.75);
  signM.backFaceCulling = false;
  const sign = MB.CreatePlane("apSign", { width: 44, height: 5.5 }, scene);
  sign.material = signM;
  sign.position.set(T.x1 + 0.08, 8.2, 0);
  sign.rotation.y = -Math.PI / 2;
  sign.freezeWorldMatrix();
  airportMap.push({ color: "#c9c4ba", pts: [[T.x0, T.z0], [T.x1, T.z0], [T.x1, T.z1], [T.x0, T.z1]] });

  // ---- control tower
  {
    const x = -1128, z = 172;
    boxes("apTower", [[x - 3, 0, z - 3, x + 3, 30, z + 3]], white);
    boxes("apTowerCab", [[x - 5, 30, z - 5, x + 5, 35, z + 5]], glass);
    boxes("apTowerRoof", [[x - 5.6, 35, z - 5.6, x + 5.6, 35.7, z + 5.6], [x - 5.3, 29.4, z - 5.3, x + 5.3, 30, z + 5.3]], roofM);
    boxes("apTowerMast", [[x - 0.12, 35.7, z - 0.12, x + 0.12, 41, z + 0.12]], steel);
    const b = boxes("apBeacon", [[x - 0.35, 41, z - 0.35, x + 0.35, 41.7, z + 0.35]], glowMat("apBeaconM", "#ff2a1f"));
    glow.addIncludedOnlyMesh(b);
    addSolid(x - 3, 0, z - 3, x + 3, 30, z + 3);
    addSolid(x - 5.6, 29.4, z - 5.6, x + 5.6, 41.7, z + 5.6);
    airportMap.push({ color: "#d9d6cf", pts: [[x - 5, z - 5], [x + 5, z - 5], [x + 5, z + 5], [x - 5, z + 5]] });
  }

  // ---- hangars: open to the apron, corrugated walls, an arched roof
  const corr = texMat("apCorr", canvasTex("apCorrT", 128, (ctx, S) => {
    for (let i = 0; i < S; i += 8) {
      ctx.fillStyle = i % 16 ? "#8e959b" : "#a3aab0";
      ctx.fillRect(i, 0, 8, S);
    }
  }));
  for (const side of [1, -1]) {
    const x0 = -1240, x1 = -1184, zf = side * 278, zb = side * 322, wallH = 10, archH = 8;
    const zlo = Math.min(zf, zb), zhi = Math.max(zf, zb);
    boxes("apHangarWalls", [
      [x0, 0, zlo, x0 + 0.6, wallH, zhi],
      [x1 - 0.6, 0, zlo, x1, wallH, zhi],
      [x0, 0, zb - (side > 0 ? 0.6 : 0), x1, wallH, zb + (side > 0 ? 0 : 0.6)],
      [x0, wallH - 1.2, zf - (side > 0 ? 0 : 0.6), x1, wallH, zf + (side > 0 ? 0.6 : 0)],   // header over the door
    ], corr);
    // the arch: a strip of quads over x, running the hangar's length
    const N = 18, pos = [], nrm = [], uv = [], idx = [];
    const cx = (x0 + x1) / 2, R = (x1 - x0) / 2;
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI, x = cx - Math.cos(a) * R, y = wallH + Math.sin(a) * archH;
      const nx = -Math.cos(a) / R, ny = Math.sin(a) / archH, l = Math.hypot(nx, ny);
      for (const z of [zlo, zhi]) {
        pos.push(x, y, z);
        nrm.push(nx / l, ny / l, 0);
        uv.push(i / 2, z / 8);
      }
      if (i < N) {
        const b = i * 2;
        idx.push(b, b + 1, b + 3, b, b + 3, b + 2);
      }
    }
    // back gable (a fan)
    const g0 = pos.length / 3;
    pos.push(cx, wallH, zb);
    nrm.push(0, 0, side);
    uv.push(0, 0);
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * Math.PI;
      pos.push(cx - Math.cos(a) * R, wallH + Math.sin(a) * archH, zb);
      nrm.push(0, 0, side);
      uv.push(i / 2, 1);
      if (i < N) idx.push(g0, g0 + 1 + i, g0 + 2 + i);
    }
    const m = new BABYLON.Mesh("apHangarRoof", scene);
    const vd = new BABYLON.VertexData();
    vd.positions = pos; vd.normals = nrm; vd.uvs = uv; vd.indices = idx;
    vd.applyToMesh(m);
    const rm = litMat("apHangarRoofM", hex("#9aa1a7"), 0.2);
    rm.backFaceCulling = false;
    m.material = rm;
    m.isPickable = false;
    m.freezeWorldMatrix();
    addSolid(x0, 0, zlo, x0 + 0.6, wallH, zhi);
    addSolid(x1 - 0.6, 0, zlo, x1, wallH, zhi);
    addSolid(x0, 0, side > 0 ? zb - 0.6 : zb, x1, wallH, side > 0 ? zb : zb + 0.6);
    addSolid(x0, wallH - 1.2, side > 0 ? zf : zf - 0.6, x1, wallH, side > 0 ? zf + 0.6 : zf);
    addSolid(x0, wallH, zlo, x1, wallH + archH, zhi);
    airportMap.push({ color: "#9aa0a6", pts: [[x0, zlo], [x1, zlo], [x1, zhi], [x0, zhi]] });
  }

  // ---- floodlight masts by the terminal, and the windsock
  for (const z of [-150, 150]) {
    const x = -1156;
    boxes("apMast", [[x - 0.25, 0, z - 0.25, x + 0.25, 22, z + 0.25], [x - 1.6, 22, z - 0.6, x + 1.6, 22.4, z + 0.6]], steel);
    const lm = boxes("apFlood", [[x - 1.5, 21.6, z - 0.5, x + 1.5, 22, z + 0.5]], glowMat("apFloodM", "#fff3d0"));
    glow.addIncludedOnlyMesh(lm);
    addSolid(x - 0.3, 0, z - 0.3, x + 0.3, 22.4, z + 0.3);
  }
  {
    const x = -1312, z = 60;
    boxes("apSockPole", [[x - 0.07, 0, z - 0.07, x + 0.07, 6.2, z + 0.07]], steel);
    const sock = MB.CreateCylinder("apSock", { height: 3.2, diameterTop: 0.35, diameterBottom: 0.9, tessellation: 10 }, scene);
    sock.rotation.z = Math.PI / 2 - 0.18;
    sock.position.set(x + 1.7, 5.8, z);
    sock.material = litMat("apSockM", hex("#ef6a1f"), 0.05);
    sock.freezeWorldMatrix();
  }
  // ---- the map
  airportMap.push(
    { color: "#55585e", pts: [[rx - hw, A.rwZ0 - 25], [rx + hw, A.rwZ0 - 25], [rx + hw, A.rwZ1 + 25], [rx - hw, A.rwZ1 + 25]] },
    { color: "#7a7c7f", pts: [[A.apX0, A.apZ0], [A.apX1, A.apZ0], [A.apX1, A.apZ1], [A.apX0, A.apZ1]] },
    { color: "#7a7c7f", pts: [[tx - thw, A.rwZ0 + 20], [tx + thw, A.rwZ0 + 20], [tx + thw, A.rwZ1 - 20], [tx - thw, A.rwZ1 - 20]] },
  );
}
// (texMat isn't imported above: a lit textured material)
function texMat(name, tex) {
  const m = new BABYLON.StandardMaterial(name, scene);
  m.diffuseTexture = tex;
  m.specularColor = new C3(0.15, 0.15, 0.15);
  return m;
}

// ---------------------------------------------------------------- the planes on their stands
// h: heading (−π/2 = nose west, toward the taxiway)
const STANDS = [
  { key: "albatross", livery: "albatross", x: -1206, z: -70, h: -Math.PI / 2 },
  { key: "falcon", livery: "falcon", x: -1206, z: 178, h: -Math.PI / 2 },
  { key: "sparrow", livery: "sparrow0", x: -1200, z: 120, h: -Math.PI / 2 },
  { key: "sparrow", livery: "sparrow1", x: -1200, z: 92, h: -Math.PI / 2 },
];
// where you come back after a crash in town: the terminal's front door
export const AIRPORT_RESPAWN = { x: AIRPORT.term.x1 + 4, z: 0, yaw: Math.PI / 2 };
function makePlane(st) {
  const S = PLANES[st.key], t = template(st.key, st.livery);
  const mesh = t.body.createInstance(S.name);
  mesh.position.set(st.x, terrainH(st.x, st.z) + 0.07, st.z);
  const q = Q.RotationYawPitchRoll(st.h, 0, 0);
  mesh.rotationQuaternion = q.clone();
  const v = {
    kind: "plane", spec: S, tpl: t, mesh, heading: st.h, speed: 0, hits: 0, wrecked: false, lean: 0,
    q, p: mesh.position, F: new V3(), U: new V3(), R: new V3(),
    throttle: 0, boosting: false, onGround: true, gPitch: 0, vs: 0, rr: 0, rp: 0, stand: st,
    prop: null, flame: null, propA: 0,
  };
  if (t.prop) {
    v.prop = t.prop.createInstance(S.name + "Prop");
    v.prop.parent = mesh;
    v.prop.position.set(0, S.prop.y, S.prop.z);
  }
  if (t.flame) {
    v.flame = t.flame.createInstance(S.name + "Flame");
    v.flame.parent = mesh;
    v.flame.position.set(0, S.flame.y, S.flame.z);
    v.flame.setEnabled(false);
  }
  axes(v);
  v.solid = vehicleSolid(v);
  mesh.freezeWorldMatrix();
  vehicles.push(v);
  st.v = v;
  st.t = 0;
  return v;
}
export function spawnPlanes() {
  for (const st of STANDS) makePlane(st);
}
// A plane parked somewhere else (the isles' airstrip): not on a stand, so
// it isn't replaced when it's flown off or wrecked.
export function parkPlane(key, livery, x, z, h) {
  return makePlane({ key, livery, x, z, h });
}
function disposePlane(v) {
  const i = vehicles.indexOf(v);
  if (i >= 0) vehicles.splice(i, 1);
  if (v.solid) removeSolid(v.solid);
  v.solid = null;
  if (v.smokePS) {
    v.smokePS.dispose();
    v.smokePS = null;
  }
  if (v.mesh && !v.mesh.isDisposed()) v.mesh.dispose();
}

// ---------------------------------------------------------------- crashes
// The plane is wrecked where it came down: the burnt model, sat on the ground
// (or, in the water, nothing: main.js sinks the mesh).
export function wreckPlane(v, x, y, z) {
  const t = v.tpl;
  const old = v.mesh;
  const m = t.burnt.createInstance("planeWreck");
  m.position.set(x, y, z);
  m.rotationQuaternion = Q.RotationYawPitchRoll(v.heading + (rnd() - 0.5) * 0.6, (rnd() - 0.5) * 0.12, (rnd() - 0.5) * 0.25);
  old.dispose();
  v.mesh = m;
  v.p = m.position;
  v.prop = v.flame = null;
  v.wrecked = true;
  v.speed = 0;
  if (v.solid) removeSolid(v.solid);
  v.solid = vehicleSolid(v);
  m.freezeWorldMatrix();
}
export function forgetPlane(v) {
  // sunk / gone: off the list (the stand gets a new one in a while)
  const i = vehicles.indexOf(v);
  if (i >= 0) vehicles.splice(i, 1);
  if (v.solid) removeSolid(v.solid);
  v.solid = null;
  v.wrecked = true;
  v.sunk = true;
}

// ---------------------------------------------------------------- flying
const _m = new BABYLON.Matrix();
function axes(v) {
  v.q.toRotationMatrix(_m);
  const m = _m.m;
  v.R.set(m[0], m[1], m[2]);
  v.U.set(m[4], m[5], m[6]);
  v.F.set(m[8], m[9], m[10]);
}
export const planeAxes = (v) => {
  axes(v);
  return v;
};
// The ground under a plane: { y, water }. In town: the islands, bridge decks
// and the sea; in the range (realm "him"): the mountains, the skirt, its sea;
// in the isles (realm "isle"): the islands and their sea.
export function planeGround(x, z, realm) {
  if (realm === "isle") {
    const h = isleRawH(x, z);
    return h < 0.04 ? { y: SEA_Y, water: true } : { y: h + 0.07, water: false };
  }
  if (realm) {
    const h = himFlightGround(x, z);
    return h === null || h < HIM_SEA ? { y: HIM_SEA, water: true } : { y: h, water: false };
  }
  if (seaAt(x, z)) {
    const d = deckAt(x, z);
    return d > 0 ? { y: d, water: false } : { y: SEA_Y, water: true };
  }
  return { y: terrainH(x, z) + 0.07, water: false };
}
const _w = new V3();
function worldPt(v, q) {
  const p = v.p;
  _w.set(
    p.x + v.R.x * q[0] + v.U.x * q[1] + v.F.x * q[2],
    p.y + v.R.y * q[0] + v.U.y * q[1] + v.F.y * q[2],
    p.z + v.R.z * q[0] + v.U.z * q[1] + v.F.z * q[2],
  );
  return _w;
}
// Does any collision point sit inside a building / wall / parked vehicle?
function hitsSolid(v) {
  for (const q of v.spec.pts) {
    const w = worldPt(v, q);
    for (const s of query(w.x - 0.3, w.x + 0.3, w.z - 0.3, w.z + 0.3)) {
      if (s.vehicle === v || s.walkOver) continue;
      if (pointIn(s, w.x, w.y, w.z, 0.15)) return { x: w.x, y: w.y, z: w.z };
    }
  }
  return null;
}
function thrustOf(v, y) {
  const S = v.spec;
  const alt = 1 - sstep(S.ceiling - 1500, S.ceiling, y);   // thin air up high
  return S.thrust * (v.throttle + (v.boosting ? S.boostK : 0)) * Math.max(0.04, alt);
}
function crash(res, x, y, z, water, impact) {
  res.crash = true;
  res.water = water;
  res.x = x;
  res.y = y;
  res.z = z;
  res.impact = impact;
}
const AX = BABYLON.Axis, _dq = new Q();
// keys: KeyboardEvent.code → bool. Returns what happened this frame:
// { crash, water, ditch, x, y, z, impact, touchdown (sink rate), bump, stall }
export function flyPlane(v, dt, keys, realm) {
  const S = v.spec;
  const res = { crash: false, water: false, ditch: false, x: 0, y: 0, z: 0, impact: 0, touchdown: 0, bump: 0, stall: false };
  const thr = (keys.KeyW ? 1 : 0) - (keys.KeyS ? 1 : 0);
  v.throttle = clamp(v.throttle + thr * dt * 0.55, 0, 1);
  v.boosting = !!S.boostK && !!(keys.ShiftLeft || keys.ShiftRight) && v.throttle > 0.9;
  const ctl = {
    pitch: (keys.ArrowUp ? 1 : 0) - (keys.ArrowDown ? 1 : 0),     // + nose up
    roll: (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0),   // + right wing down
    brake: !!keys.Space || (!!keys.KeyS && v.throttle <= 0.001 && v.speed > 0.3),
    back: !!keys.KeyS && v.throttle <= 0.001 && v.speed <= 0.3,   // a slow push-back
  };
  // sub-steps: short enough in time (15 fps laptops) and in distance (so a
  // fast jet can't skip through a wall)
  const n = Math.min(12, Math.max(1, Math.ceil(dt / 0.034), Math.ceil((Math.abs(v.speed) * dt) / 6)));
  const h = dt / n;
  for (let i = 0; i < n && !res.crash; i++) {
    if (v.onGround) groundStep(v, h, ctl, res, realm);
    else airStep(v, h, ctl, res, realm);
  }
  if (!res.crash) {
    v.mesh.rotationQuaternion.copyFrom(v.q);
    axes(v);
    v.heading = Math.atan2(v.F.x, v.F.z);
  }
  // the propeller, the jet's afterburner
  if (v.prop) {
    v.propA += dt * (8 + 70 * v.throttle);
    v.prop.rotation.z = v.propA;
  }
  if (v.flame) {
    const on = v.throttle > 0.55;
    if (on !== v.flame.isEnabled(false)) v.flame.setEnabled(on);
    if (on) {
      const k = (v.throttle - 0.5) * 1.4 + (v.boosting ? 0.9 : 0);
      v.flame.scaling.set(0.7 + 0.3 * k, 0.7 + 0.3 * k, 0.4 + k * (0.85 + 0.15 * Math.sin(performance.now() / 23)));
    }
  }
  return res;
}
function airStep(v, dt, ctl, res, realm) {
  const S = v.spec, p = v.p;
  axes(v);
  const F = v.F, U = v.U, R = v.R, s = v.speed;
  const auth = clamp((s - S.stall * 0.3) / (S.stall * 0.9), 0.1, 1);   // control bite: little when slow
  // roll. bank: + right wing down (±π upside down)
  const bank = Math.atan2(-R.y, U.y);
  let tr;
  if (S.maxBank) tr = clamp((ctl.roll * S.maxBank - bank) * 3.5, -S.roll, S.roll) * auth;   // bank to an angle and hold it
  else if (ctl.roll) tr = ctl.roll * S.roll * auth;                                         // roll at the plane's rate
  else tr = clamp(-bank * S.level * 2, -S.roll, S.roll) * auth;                              // let go: the wings level themselves
  let tp = ctl.pitch * S.pitch * auth;
  const pa0 = Math.asin(clamp(F.y, -1, 1));
  if (S.maxPitch) {
    // no further than its steepest climb / dive (and eased back if past it)
    if (pa0 > S.maxPitch) tp = Math.min(tp, (S.maxPitch - pa0) * 3);
    else if (pa0 < -S.maxPitch) tp = Math.max(tp, (-S.maxPitch - pa0) * 3);
    else if (tp > 0) tp = Math.min(tp, (S.maxPitch - pa0) * 4);
    else if (tp < 0) tp = Math.max(tp, (-S.maxPitch - pa0) * 4);
  }
  // just off the ground, the nose can't come up far enough to drag the tail
  const lim = S.maxRot + 0.04;
  if (p.y - planeGround(p.x, p.z, realm).y < 8 && U.y > 0.5 && pa0 > lim - 0.1) tp = Math.min(tp, (lim - pa0) * 4);
  v.rr += (tr - v.rr) * Math.min(1, dt * 6);
  v.rp += (tp - v.rp) * Math.min(1, dt * 5);
  // too slow to fly: the nose drops (and it sinks, below)
  const lr = (s / S.stall) ** 2;
  const drop = lr < 1 && F.y > -0.8 ? (1 - lr) * 1.1 : 0;
  // local rotations: −x = nose up, −z = right wing down
  Q.RotationAxisToRef(AX.X, -(v.rp - drop) * dt, _dq);
  v.q.multiplyInPlace(_dq);
  Q.RotationAxisToRef(AX.Z, -v.rr * dt, _dq);
  v.q.multiplyInPlace(_dq);
  // a banked plane turns (about the world's vertical)
  Q.RotationAxisToRef(AX.Y, -R.y * S.bankTurn * auth * dt, _dq);
  _dq.multiplyToRef(v.q, v.q);
  v.q.normalize();
  axes(v);
  // airspeed: thrust against drag, and gravity along the flight path (a
  // climb costs speed, a dive gains it)
  let acc = thrustOf(v, p.y) - S.drag * s * s - G * F.y;
  if (ctl.brake) acc -= S.airbrake;
  v.speed = Math.max(0, s + acc * dt);
  // lift: full once over the stall speed with the wings level; banked hard,
  // flying slowly or upside down it isn't enough and the plane sinks
  const L = Math.min(1, Math.min(lr, 1.5) * Math.max(0, U.y));
  v.vs += -G * (1 - L) * dt;
  v.vs *= Math.exp(-dt * 1.3);
  res.stall = lr < 1;
  p.x += F.x * v.speed * dt;
  p.y += F.y * v.speed * dt + v.vs * dt;
  p.z += F.z * v.speed * dt;
  // ---- contact
  const g = planeGround(p.x, p.z, realm);
  if (p.y <= g.y) {
    // wheels on the ground: a landing, or not
    const sink = -(F.y * v.speed + v.vs);
    const bank = Math.abs(Math.asin(clamp(R.y, -1, 1)));
    const pa = Math.asin(clamp(F.y, -1, 1));
    const e = 3,
      gx = planeGround(p.x + e, p.z, realm).y - planeGround(p.x - e, p.z, realm).y,
      gz = planeGround(p.x, p.z + e, realm).y - planeGround(p.x, p.z - e, realm).y;
    const slope = Math.hypot(gx, gz) / (2 * e);
    if (!g.water && U.y > 0.85 && bank < 0.3 && pa > -0.12 && pa < 0.42 && sink < S.maxSink && slope < 0.16) {
      v.onGround = true;
      p.y = g.y;
      v.vs = 0;
      v.rr = v.rp = 0;
      v.gPitch = clamp(pa, 0, S.maxRot);
      v.heading = Math.atan2(F.x, F.z);
      v.speed *= Math.cos(pa);
      res.touchdown = Math.max(0.1, sink);
      groundPose(v, realm);
      return;
    }
    return crash(res, p.x, g.y, p.z, g.water, Math.hypot(v.speed, sink));
  }
  if (p.y - g.y < S.reach) {
    // close to the ground: wingtips, nose, tail, fin
    for (const q of S.pts) {
      const w = worldPt(v, q), gq = planeGround(w.x, w.z, realm);
      if (w.y < gq.y) return crash(res, w.x, gq.y, w.z, gq.water, v.speed);
    }
  }
  if (p.y < 340 || realm) {
    const hit = hitsSolid(v);
    if (hit) return crash(res, hit.x, Math.max(g.y, hit.y - 2), hit.z, false, v.speed);
  }
}
// Sat on its wheels: heading, the nose lifted for take-off (gPitch), and the
// slope of the ground under the gear.
function groundPose(v, realm) {
  const S = v.spec, p = v.p, fx = Math.sin(v.heading), fz = Math.cos(v.heading);
  const a = S.gearBase / 2, b = S.gearTrack / 2;
  const pf = planeGround(p.x + fx * a, p.z + fz * a, realm).y - planeGround(p.x - fx * a, p.z - fz * a, realm).y;
  const pr = planeGround(p.x + fz * b, p.z - fx * b, realm).y - planeGround(p.x - fz * b, p.z + fx * b, realm).y;
  const sp = Math.atan(pf / (2 * a)), sr = Math.atan(pr / (2 * b));
  Q.RotationYawPitchRollToRef(v.heading, -(sp + v.gPitch), sr, v.q);
}
function groundStep(v, dt, ctl, res, realm) {
  const S = v.spec, p = v.p, s = v.speed;
  // nose-wheel steering: tight at a crawl, gentle at speed
  const st = ctl.roll * S.steer * clamp(1.2 - Math.abs(s) / (S.stall * 1.1), 0.12, 1) * clamp(Math.abs(s) / 2.5, 0, 1) * (s < 0 ? -1 : 1);
  v.heading += st * dt;
  let acc = thrustOf(v, p.y) - S.drag * s * Math.abs(s);
  const fr = 0.35 + (ctl.brake ? S.brake : 0);              // rolling resistance (+ brakes)
  acc -= Math.sign(s) * Math.min(Math.abs(s) / dt, fr);
  v.speed = s + acc * dt;
  if (ctl.back) v.speed = Math.max(-2.5, v.speed - 1.5 * dt);
  // rotate (lift the nose) once fast enough; it settles back otherwise
  if (ctl.pitch > 0 && v.speed > S.vRot) v.gPitch = Math.min(S.maxRot, v.gPitch + dt * 0.45);
  else v.gPitch = Math.max(0, v.gPitch - dt * 0.35);
  const ox = p.x, oz = p.z;
  p.x += Math.sin(v.heading) * v.speed * dt;
  p.z += Math.cos(v.heading) * v.speed * dt;
  const g = planeGround(p.x, p.z, realm);
  if (g.water) {
    // rolled off into the sea
    if (Math.abs(v.speed) < 14) res.ditch = true;
    return crash(res, p.x, SEA_Y, p.z, true, Math.abs(v.speed));
  }
  if (g.y < p.y - 0.6) {
    // the ground drops away (off an edge): flying, or falling
    v.onGround = false;
    v.vs = 0;
    groundPose(v, realm);
    return;
  }
  p.y = g.y;
  if (v.speed >= S.stall && v.gPitch > 0.05) {
    // airborne
    v.onGround = false;
    v.vs = 0;
    p.y += 0.05;
    groundPose(v, realm);
    return;
  }
  groundPose(v, realm);
  axes(v);
  const hit = hitsSolid(v);
  if (hit) {
    if (Math.abs(v.speed) < 9) {
      // taxied into something: stop against it
      res.bump = Math.abs(v.speed);
      p.x = ox;
      p.z = oz;
      v.speed = 0;
      v.throttle = Math.min(v.throttle, 0.15);
    } else crash(res, hit.x, g.y, hit.z, false, Math.abs(v.speed));
  }
}
// Getting in / out: the engine's parts move, the plane's box goes / comes back.
export function planeBoard(v) {
  v.mesh.unfreezeWorldMatrix();
  if (v.prop) v.prop.unfreezeWorldMatrix();
  v.throttle = 0;
  v.onGround = true;
  axes(v);
}
export function planeParked(v) {
  if (v.flame) v.flame.setEnabled(false);
  v.throttle = 0;
  v.boosting = false;
}

// ---------------------------------------------------------------- per frame
// The open sea under a plane (out past the coastline meshes), and new planes
// on the stands for ones that were wrecked or left somewhere far away.
let openSea = null, standT = 0;
export function updatePlanes(dt, ctx) {
  const flying = !!ctx.vehicle && ctx.vehicle.kind === "plane";
  if (!openSea) {
    openSea = MB.CreateGround("openSea", { width: 26000, height: 26000, subdivisions: 1 }, scene);
    openSea.material = makeWaterMat("openSeaM", 0);
    openSea.isPickable = false;
    openSea.setEnabled(false);
  }
  // (out on a boat too: east of London you sail off the coast's own sea; the
  // isles have their own ocean)
  const boating = !!ctx.vehicle && ctx.vehicle.kind === "boat";
  const want = (flying || boating) && ctx.realm !== "isle";
  if (want !== openSea.isEnabled(false)) openSea.setEnabled(want);
  if (want) {
    const c = ctx.camera.position;
    openSea.position.set(Math.round(c.x / 200) * 200, ctx.realm ? HIM_SEA - 0.2 : flying ? -0.25 : -0.05, Math.round(c.z / 200) * 200);
  }
  if ((standT -= dt) > 0) return;
  standT = 2;
  if (ctx.realm) return;
  for (const st of STANDS) {
    const v = st.v;
    const gone = !v || v.wrecked || !vehicles.includes(v);
    const away = !gone && v !== ctx.vehicle && Math.hypot(v.mesh.position.x - st.x, v.mesh.position.z - st.z) > 60;
    if (!gone && !away) {
      st.t = 0;
      continue;
    }
    st.t += 2;
    if (st.t < (gone ? 30 : 120)) continue;
    // not while you're there to see it appear
    if (Math.hypot(ctx.pos.x - st.x, ctx.pos.z - st.z) < 180) continue;
    if (v && v !== ctx.vehicle) {
      const far = Math.hypot(ctx.pos.x - v.mesh.position.x, ctx.pos.z - v.mesh.position.z) > 400;
      if (!far && !v.sunk) continue;                       // (you're near the old one: leave it be)
      if (!v.sunk) disposePlane(v);
    }
    makePlane(st);
  }
}
// night: the airport's lights stay on (nothing to do — they're emissive);
// exported for main.js in case it wants to dim them by day
export const airportLights = () => lightMats;
