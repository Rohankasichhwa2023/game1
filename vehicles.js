// vehicles.js — vehicle models (sedan, taxi, hatchback, SUV/jeep, van, bus,
// box truck, supercar, bike, superbike), parked vehicles, traffic that follows
// the curved road graph (turning at junctions, yielding to pedestrians and the
// player), and the drivable-vehicle physics.
//
// Every vehicle carries a `spec` (size, collision circles, handling, camera,
// hit points). `kind` is only the rider style: "car" (player hidden inside)
// or "bike" (player sits on it).
import {
  scene,
  rand,
  rr,
  pick,
  clamp,
  hex,
  angDiff,
  litMat,
  flatMat,
  canvasTex,
  mergedTemplate,
  addSolidR,
  query,
  circleHit,
  xfl,
  toLocal,
  L,
  terrainH,
  terrainSlope,
  seaAt,
  onBridge,
  deckAt,
} from "./engine.js";
import { gloss, glossAlpha, GLOSS } from "./carGloss.js";
import { physical } from "./env.js";
import { carBody } from "./carBody.js";
import { GFX, coarse } from "./gfx.js";
import { nightjarParts, wraithParts } from "./garageCars.js";
import { riverDist, RW } from "./london.js";
import { ISLE, REALM, MIST } from "./realm.js";
const SEA_Y = 0.045; // the water surface (coast.js)
// nose-up pitch for a vehicle heading h on the hillside (Babylon: -x tips the nose up)
export const slopePitch = (x, z, h, half = 2) =>
  -Math.atan(terrainSlope(x, z, Math.sin(h) * half, Math.cos(h) * half) / half);
// side tilt for a vehicle heading h on a hillside, measured across its wheels
// (Babylon: +z lifts the right-hand side; right = (cos h, -sin h))
export const slopeRoll = (x, z, h, half = 1) =>
  Math.atan(terrainSlope(x, z, Math.cos(h) * half, -Math.sin(h) * half) / half);
// Which vehicles sit flat on the ground across a slope (cars, the snowmobile's
// skis + track) — a bike balances upright instead.
export const rollsWithGround = (c) => c.kind === "car" || !!c.groundRoll;
import { edges, pathAt, asphaltDist, roadDist, WORLD } from "./roads.js";
import { planTurn, takeTurn, poseAhead, bendSpeed, mayEnter, wayBlocked, parkedInWay, boxesTouch } from "./trafficRules.js";

// ---------------------------------------------------------------- specs
// max / boost are in m/s (× 3.6 = km/h). Shift multiplies top speed by boost.
const KMH = 1 / 3.6;
export const SPECS = {
  car: {
    name: "car",
    kind: "car",
    hw: 0.95,
    hd: 2.2,
    ht: 1.45,
    circles: [-1.45, 0, 1.45],
    r: 0.98,
    accel: 13,
    max: 120 * KMH,
    boost: 1.3,
    rev: 9,
    brake: 28,
    turn: 1.8,
    camDist: 9,
    camH: 2.0,
    hits: 6,
    label: "Drive car",
  },
  // (the police's, at four stars: police.js; nobody else gets to drive it)
  tank: {
    name: "tank",
    kind: "car",
    hw: 1.6,
    hd: 3.3,
    ht: 2.3,
    circles: [-2, 0, 2],
    r: 1.6,
    accel: 5,
    max: 45 * KMH,
    boost: 1,
    rev: 5,
    brake: 20,
    turn: 1,
    camDist: 12,
    camH: 4,
    hits: 55,
    mass: 60,
    label: "Tank",
  },
  suv: {
    name: "SUV",
    kind: "car",
    hw: 1.0,
    hd: 2.45,
    ht: 2.1,
    circles: [-1.5, 0, 1.5],
    r: 1.05,
    accel: 13,
    max: 135 * KMH,
    boost: 1.3,
    rev: 9,
    brake: 28,
    turn: 1.75,
    camDist: 9.5,
    camH: 2.5,
    hits: 8,
    label: "Drive SUV",
  },
  van: {
    name: "van",
    kind: "car",
    hw: 1.0,
    hd: 2.75,
    ht: 2.4,
    circles: [-1.8, 0, 1.8],
    r: 1.05,
    accel: 9,
    max: 110 * KMH,
    boost: 1.25,
    rev: 7,
    brake: 24,
    turn: 1.55,
    camDist: 10.5,
    camH: 3.0,
    hits: 8,
    label: "Drive van",
    traffic: 0.9,
  },
  truck: {
    name: "truck",
    kind: "car",
    hw: 1.25,
    hd: 4.3,
    ht: 3.9,
    circles: [-3.2, -1.1, 1.1, 3.2],
    r: 1.3,
    accel: 5.5,
    max: 90 * KMH,
    boost: 1.2,
    rev: 5,
    brake: 18,
    turn: 1.15,
    camDist: 15,
    camH: 4.3,
    hits: 12,
    label: "Drive truck",
    traffic: 0.8,
  },
  bus: {
    name: "bus",
    kind: "car",
    hw: 1.3,
    hd: 5.85,
    ht: 3.4,
    circles: [-4.6, -2.3, 0, 2.3, 4.6],
    r: 1.33,
    accel: 4.5,
    max: 75 * KMH,
    boost: 1.15,
    rev: 4,
    brake: 16,
    turn: 0.95,
    camDist: 17,
    camH: 4.5,
    hits: 14,
    label: "Drive bus",
    traffic: 0.75,
  },
  decker: {
    name: "double-decker",
    kind: "car",
    hw: 1.3,
    hd: 5.45,
    ht: 4.45,
    circles: [-4.2, -2.1, 0, 2.1, 4.2],
    r: 1.33,
    accel: 4.2,
    max: 70 * KMH,
    boost: 1.15,
    rev: 4,
    brake: 16,
    turn: 0.95,
    camDist: 18,
    camH: 5.6,
    hits: 14,
    label: "Drive double-decker",
    traffic: 0.7,
  },
  supercar: {
    name: "supercar",
    kind: "car",
    hw: 1.02,
    hd: 2.35,
    ht: 1.2,
    circles: [-1.5, 0, 1.5],
    r: 1.02,
    accel: 24,
    max: 200 * KMH,
    boost: 1.5,
    rev: 10,
    brake: 42,
    turn: 2.0,
    camDist: 8,
    camH: 1.8,
    hits: 6,
    label: "Drive supercar",
  },
  bike: {
    name: "bike",
    kind: "bike",
    hw: 0.35,
    hd: 0.95,
    ht: 1.15,
    circles: [-0.45, 0.45],
    r: 0.42,
    accel: 17,
    max: 145 * KMH,
    boost: 1.3,
    rev: 4,
    brake: 32,
    turn: 2.7,
    camDist: 6,
    camH: 1.6,
    hits: 3,
    label: "Ride bike",
    grip: [0.33, 1.075, 0.38], // (the right grip: where the hands go)
  },
  boat: {
    name: "boat",
    kind: "boat",
    hw: 1.05,
    hd: 2.95,
    ht: 1.4,
    circles: [-1.75, 0, 1.75],
    r: 1.0,
    accel: 8,
    max: 100 * KMH,
    boost: 1.35,
    rev: 4,
    brake: 7,
    turn: 1.25,
    camDist: 11,
    camH: 3.0,
    hits: 6,
    label: "Drive motorboat",
  },
  // Out in the Stormholm Isles: a clinker-built rowing boat (no motor — the
  // oars, so slower, and quieter: main.js gives it no engine note)
  rowboat: {
    name: "rowboat",
    kind: "boat",
    hw: 0.85,
    hd: 2.6,
    ht: 1.1,
    circles: [-1.5, 0, 1.5],
    r: 0.85,
    accel: 5,
    max: 55 * KMH,
    boost: 1.3,
    rev: 3,
    brake: 6,
    turn: 1.4,
    camDist: 9,
    camH: 2.6,
    hits: 6,
    label: "Row boat",
    seat: [0, -0.3, -0.35], // (where you sit: on the middle thwart)
    rowed: true,
  },
  superbike: {
    name: "superbike",
    kind: "bike",
    hw: 0.36,
    hd: 1.0,
    ht: 1.15,
    circles: [-0.48, 0.48],
    r: 0.42,
    accel: 28,
    max: 200 * KMH,
    boost: 1.5,
    rev: 4,
    brake: 46,
    turn: 2.8,
    camDist: 6.5,
    camH: 1.6,
    hits: 3,
    label: "Ride superbike",
    grip: [0.3, 0.91, 0.42],
    // (tucked down behind the screen, knees up on the rear-sets)
    pose: { lean: 0.55, hip: -1.5, knee: 1.7, sh: -0.78, el: -0.35 },
  },
  // The garage's own pair, one of each in the world (garage.js): nothing wrecks
  // them (unique), nothing gets through the car's armour (armoured), and both
  // have a pair of guns up front (guns: where the muzzles are; main.js).
  nightjar: {
    name: "nightjar",
    kind: "car",
    hw: 1.08,
    hd: 2.55,
    ht: 1.15,
    circles: [-1.6, -0.55, 0.55, 1.6],
    r: 1.06,
    accel: 30,
    max: 230 * KMH,
    boost: 1.5,
    rev: 12,
    brake: 48,
    turn: 2.05,
    camDist: 8.4,
    camH: 1.9,
    hits: 40,
    unique: true,
    armoured: true,
    guns: [0.62, 0.4, 2.62],
    label: "Drive the Nightjar",
  },
  wraith: {
    name: "wraith",
    kind: "bike",
    hw: 0.4,
    hd: 1.28,
    ht: 1.15,
    circles: [-0.75, 0, 0.75],
    r: 0.42,
    accel: 32,
    max: 220 * KMH,
    boost: 1.5,
    rev: 5,
    brake: 48,
    turn: 2.6,
    camDist: 6.8,
    camH: 1.65,
    hits: 40,
    unique: true,
    guns: [0.27, 0.62, 1.3],
    label: "Ride the Wraith",
    grip: [0.33, 0.98, 0.42],
    pose: { lean: 0.55, hip: -1.5, knee: 1.7, sh: -0.78, el: -0.35 },
  },
  // long, low and heavy: lazy to steer, a wide torquey pull, sat back with
  // your feet forward on the floorboards
  cruiser: {
    name: "cruiser",
    kind: "bike",
    hw: 0.45,
    hd: 1.22,
    ht: 1.2,
    circles: [-0.6, 0.6],
    r: 0.46,
    accel: 14,
    max: 170 * KMH,
    boost: 1.25,
    rev: 4,
    brake: 26,
    turn: 2.2,
    camDist: 6.8,
    camH: 1.6,
    hits: 4,
    label: "Ride cruiser",
    grip: [0.43, 1.19, 0.3],
    seat: [0, -0.1, -0.2],
    pose: { lean: -0.05, hip: -1.65, knee: 0.75, sh: -1.42, el: -0.12 },
    traffic: 0.95,
  },
  // small wheels, step-through, nippy in town and nothing more
  scooter: {
    name: "scooter",
    kind: "bike",
    hw: 0.36,
    hd: 0.95,
    ht: 1.15,
    circles: [-0.42, 0.42],
    r: 0.4,
    accel: 12,
    max: 95 * KMH,
    boost: 1.15,
    rev: 4,
    brake: 26,
    turn: 3.1,
    camDist: 5.6,
    camH: 1.5,
    hits: 3,
    label: "Ride scooter",
    grip: [0.32, 0.99, 0.4],
    seat: [0, 0.0, -0.1],
    pose: { lean: 0.12, hip: -1.5, knee: 1.45, sh: -0.95, el: -0.45 },
    traffic: 0.8,
  },
  // tall and light: quick off the line, turns on a dime, stood up on the pegs
  dirtbike: {
    name: "dirt bike",
    kind: "bike",
    hw: 0.42,
    hd: 1.1,
    ht: 1.3,
    circles: [-0.5, 0.5],
    r: 0.44,
    accel: 22,
    max: 130 * KMH,
    boost: 1.3,
    rev: 4,
    brake: 30,
    turn: 3.1,
    camDist: 6.2,
    camH: 1.8,
    hits: 3,
    label: "Ride dirt bike",
    grip: [0.42, 1.25, 0.42],
    seat: [0, 0.24, -0.22],
    pose: { lean: 0.3, hip: -1.2, knee: 1.25, sh: -0.92, el: -0.5 },
    traffic: 0.95,
  },
  // Up at Everest base camp: ridden like a bike (sits you on it), skis in
  // front, a track behind. maxSlope: it won't climb (or drop down) anything
  // steeper than that — it stays on the valley floor round camp.
  snowmobile: {
    name: "snowmobile",
    kind: "bike",
    hw: 0.58,
    hd: 1.4,
    ht: 1.15,
    circles: [-0.75, 0, 0.75],
    r: 0.6,
    accel: 13,
    max: 85 * KMH,
    boost: 1.25,
    rev: 4,
    brake: 22,
    turn: 2.1,
    camDist: 6.5,
    camH: 1.7,
    hits: 4,
    label: "Ride snowmobile",
    grip: [0.42, 1.0, 0.0],
    maxSlope: 0.42,
    lean: 0.45,
    groundRoll: true,
  },
};
export const VEH = SPECS; // back-compat alias
// A template for a mission vehicle: sedan, grey, suv, van, truck, supercar.
export const missionTemplate = (key) => T.mission[key] || T.mission.sedan;
export const specOf = (v) => v.spec || SPECS[v.kind];

export const vehicles = []; // parked / usable (and wrecks)
export const traffic = [];

// ---------------------------------------------------------------- model builders
// Vehicles are sculpted from Babylon primitives: lofted ribbons for the body
// shells (rounded cross-sections swept along the car's length), tori for
// tyres, arc-cylinders for wheel arches / mudguards, and oriented struts for
// pillars, forks and frames. Parts are merged per material so each template
// is only a handful of draw calls, then instanced.
const MB = BABYLON.MeshBuilder;
const V3b = BABYLON.Vector3;
let headM,
  tailM,
  tyreM,
  chromeM,
  darkM,
  glassM,
  rimM,
  plateM,
  amberM,
  burntM,
  burntGlassM;
const burntCache = {};
// Level of detail (instances follow their template's levels automatically):
//   < LOD_NEAR  full model
//   < LOD_MID   level 1: no spokes / handles / small trim, fewer segments
//   < LOD_FAR   level 2: body shells, glass, lights and plain wheels only
//   beyond      not drawn (the fog hides them anyway)
// (further off on MEDIUM and HIGH: gfx.js)
const LOD_NEAR = GFX.vehNear,
  LOD_MID = GFX.vehMid,
  LOD_FAR = GFX.vehFar;
let LO = 0; // detail level being built (0 = full)

// Cross-section of a lofted panel at station z: flat bottom with small
// chamfers, sides from half-width hb (bottom) to ht (top), rounded top corners
// of radius c. Points run counter-clockwise seen from +z (outward normals).
function ring(z, y0, y1, hb, ht, c, cx = 0) {
  const h = y1 - y0;
  c = Math.max(0.004, Math.min(c, h * 0.48, ht * 0.9));
  const cb = Math.min(c, 0.05, h * 0.25, hb * 0.5);
  const pts = [
    [hb - cb, y0],
    [hb, y0 + cb],
    [ht, y1 - c],
  ];
  if (!LO)
    for (const a of [Math.PI / 6, Math.PI / 3])
      pts.push([ht - c + c * Math.cos(a), y1 - c + c * Math.sin(a)]);
  pts.push([ht - c, y1], [c - ht, y1]);
  if (!LO)
    for (const a of [(Math.PI * 2) / 3, (Math.PI * 5) / 6])
      pts.push([c - ht + c * Math.cos(a), y1 - c + c * Math.sin(a)]);
  pts.push([-ht, y1 - c], [-hb, y0 + cb], [cb - hb, y0]);
  return pts.map(([x, y]) => new V3b(x + cx, y, z));
}

// Build a template from a parts function. The P.* helpers add parts with a
// material key: body, accent, glass, dark, chrome, rim, tyre, plate, light, tail.
function mats(name, colors, burnt = false) {
  const paint = (n, c) => {
    // (a clearcoat: the sun is a small hard glint in it, the sky and street a
    // reflection: carGloss.js)
    const m = litMat(n, hex(c), 0.85);
    m.specularPower = 260;
    return gloss(m, GLOSS.PAINT);
  };
  return burnt
    ? {
        body: burntM,
        accent: burntM,
        glass: burntGlassM,
        dark: burntM,
        chrome: burntM,
        rim: burntM,
        tyre: tyreM,
        plate: burntM,
        light: null,
        tail: null,
        amber: null,
      }
    : {
        body: paint(name + "Body", colors.body),
        accent: paint(name + "Accent", colors.accent || colors.body),
        glass: glassM,
        dark: darkM,
        chrome: chromeM,
        rim: rimM,
        tyre: tyreM,
        plate: plateM,
        light: headM,
        tail: tailM,
        amber: amberM,
      };
}
// Low-detail levels skip parts smaller than this (lights are always kept).
const small = (mat, ...dims) =>
  LO > 0 &&
  mat !== "light" &&
  mat !== "tail" &&
  mat !== "amber" &&
  Math.max(...dims) < (LO > 1 ? 0.6 : 0.2);
// the far levels' two shared vertex-colour materials (see build)
let VC = null;
function vcMats() {
  if (VC) return VC;
  const lit = new BABYLON.StandardMaterial("vehVcLitM", scene);
  lit.diffuseColor = new BABYLON.Color3(1, 1, 1);
  lit.specularColor = new BABYLON.Color3(0.22, 0.22, 0.22);
  lit.specularPower = 48;
  gloss(lit, GLOSS.VERTEX); // (paint, glass and metal keep their shine: each vertex says which it is)
  const lamp = new BABYLON.StandardMaterial("vehVcLampM", scene);
  lamp.disableLighting = true;
  lamp.diffuseColor = new BABYLON.Color3(1, 1, 1);
  return (VC = { lit, lamp });
}
function build(name, M, partsFn, glowIt, lo = 0) {
  LO = lo;
  const groups = new Map(); // material -> meshes
  const add = (mesh, key) => {
    const m = !lo && M[key] && M[key].__near ? M[key].__near : M[key];
    if (!m) {
      mesh.dispose();
      return;
    }
    if (!groups.has(m)) groups.set(m, []);
    groups.get(m).push(mesh);
  };
  const P = {
    box(w, h, d, x, y, z, mat, rx = 0, ry = 0, rz = 0) {
      if (!M[mat] || small(mat, w, h, d)) return;
      const m = MB.CreateBox("p", { width: w, height: h, depth: d }, scene);
      m.position.set(x, y, z);
      m.rotation.set(rx, ry, rz);
      add(m, mat);
    },
    // cylinder: axis is Y, turned by rx / rz (rz = PI/2 → axis along X, rx = PI/2 → along Z)
    cyl(dia, h, x, y, z, mat, rx = 0, rz = 0, tess = 16) {
      if (!M[mat] || small(mat, dia, h)) return;
      const c = MB.CreateCylinder(
        "c",
        {
          diameter: dia,
          height: h,
          tessellation: LO > 1 ? 6 : LO ? 8 : Math.min(tess, 24),
        },
        scene,
      );
      c.position.set(x, y, z);
      c.rotation.x = rx;
      c.rotation.z = rz;
      add(c, mat);
    },
    // ellipsoid: diameter dia, stretched by sx / sy / sz, turned by rx
    sphere(dia, x, y, z, mat, sx = 1, sy = 1, sz = 1, rx = 0) {
      if (!M[mat] || small(mat, dia * Math.max(sx, sy, sz))) return;
      const m = MB.CreateSphere(
        "sp",
        { diameter: dia, segments: LO > 1 ? 3 : LO ? 5 : 9 },
        scene,
      );
      m.scaling.set(sx, sy, sz);
      m.rotation.x = rx;
      m.position.set(x, y, z);
      add(m, mat);
    },
    torus(dia, thick, x, y, z, mat, rx = 0, rz = 0, sy = 1, tess = dia > 0.5 ? 20 : 12) {
      if (!M[mat]) return;
      const t = MB.CreateTorus(
        "t",
        {
          diameter: dia,
          thickness: thick,
          tessellation: LO > 1 ? 6 : LO ? 8 : tess,
        },
        scene,
      );
      t.scaling.y = sy;
      t.rotation.x = rx;
      t.rotation.z = rz;
      t.position.set(x, y, z);
      add(t, mat);
    },
    // Rod / bar between points a and b. d = width; box = false → round,
    // true → square, number → box of that height.
    strut(mat, a, b, d, box = false) {
      const A = new V3b(a[0], a[1], a[2]),
        B = new V3b(b[0], b[1], b[2]),
        len = V3b.Distance(A, B);
      if (
        !M[mat] ||
        (LO === 1 && d < 0.07 && box !== true) ||
        (LO > 1 && len < 0.5)
      )
        return;
      let m;
      if (box)
        m = MB.CreateBox(
          "s",
          { width: d, height: box === true ? d : box, depth: len },
          scene,
        );
      else {
        m = MB.CreateCylinder(
          "s",
          { diameter: d, height: len, tessellation: LO > 1 ? 4 : LO ? 5 : 8 },
          scene,
        );
        m.rotation.x = Math.PI / 2;
        m.bakeCurrentTransformIntoVertices();
      }
      m.position = A.add(B).scaleInPlace(0.5);
      m.lookAt(B);
      add(m, mat);
    },
    // Lofted shell through stations [z, y0, y1, hb, ht, c, cx?] (any order).
    loft(mat, stations, caps = true) {
      if (!M[mat]) return;
      const rings = [...stations]
        .sort((p, q) => p[0] - q[0])
        .map((s) => ring(...s));
      add(
        MB.CreateRibbon("l", { pathArray: rings, closePath: true }, scene),
        mat,
      );
      if (!caps) return;
      const centre = (r) => {
        const c = r
          .reduce((acc, p) => acc.addInPlace(p), new V3b(0, 0, 0))
          .scaleInPlace(1 / r.length);
        return r.map(() => c.clone());
      };
      const first = rings[0],
        last = rings[rings.length - 1];
      add(
        MB.CreateRibbon(
          "cap",
          { pathArray: [centre(first), first], closePath: true },
          scene,
        ),
        mat,
      );
      add(
        MB.CreateRibbon(
          "cap",
          { pathArray: [last, centre(last)], closePath: true },
          scene,
        ),
        mat,
      );
    },
    // A surface through rows of points (carBody.js). closed: a shell, each row
    // a ring, its two ends shut by a face bulging out by `dome`.
    skin(mat, rows, closed = false, dome = 0) {
      if (!M[mat]) return;
      add(MB.CreateRibbon("k", { pathArray: rows, closePath: closed }, scene), mat);
      if (!closed) return;
      for (const [row, sg] of [[rows[0], -1], [rows[rows.length - 1], 1]]) {
        const c = row.reduce((a, p) => a.addInPlace(p), new V3b(0, 0, 0)).scaleInPlace(1 / row.length);
        const into = (k) => row.map((p) => { const q = V3b.Lerp(c, p, k); q.z += sg * dome * (1 - k * k); return q; });
        const l = LO ? [row, into(0)] : [row, into(0.75), into(0.4), into(0)];
        add(MB.CreateRibbon("k", { pathArray: sg > 0 ? l : l.reverse(), closePath: true }, scene), mat);
      }
    },
    // The body of a bus or a truck's cab: a long box with rounded upper edges
    // (radius c), its front and back curving round to the sides. at(x, y) is
    // the end's z there (endAt below). lean: how much narrower it is at the top
    // (each side).
    hull(mat, W, y0, y1, c, back, front, lean = 0) {
      if (!M[mat]) return;
      const k = LO > 1 ? [0, 0.93, 1] : LO ? [0, 0.6, 0.93, 1] : [0, 0.25, 0.5, 0.7, 0.84, 0.93, 0.98, 1];
      const xs = [...k.slice(1).reverse().map((t) => -t * W), ...k.map((t) => t * W)]; // left … right
      const top = (x) => { const e = Math.max(0, Math.abs(x) - (W - c)); return y1 - c + Math.sqrt(Math.max(0, c * c - e * e)); };
      const thin = (y) => 1 - (lean / W) * Math.min(1, (y - y0) / (y1 - c - y0));
      const n = LO ? 2 : 5, side = Array.from({ length: n + 1 }, (_, i) => y0 + ((y1 - c - y0) * i) / n);
      const right = xs.slice().reverse();
      const ringAt = (at) => [
        ...side.map((y) => [W, y]), ...right.slice(1, -1).map((x) => [x, top(x)]),
        ...side.slice().reverse().map((y) => [-W, y]), ...xs.slice(1, -1).map((x) => [x, y0]),
      ].map(([x, y]) => new V3b(x * thin(y), y, at(x, y)));
      P.skin(mat, [ringAt(back), ringAt(front)].map((l) => [...l, l[0]]));
      const cap = (at) => right.map((x) => Array.from({ length: n + 2 }, (_, i) => { const y = y0 + ((top(x) - y0) * i) / (n + 1); return new V3b(x * thin(y), y, at(x, y)); }));
      P.skin(mat, cap(front));
      P.skin(mat, cap(back).reverse());
    },
    // a w × h panel lying on such an end, `off` proud of it (d: 1 front, −1 back)
    face(mat, at, d, w, h, x, y, off = 0.015) {
      if (!M[mat] || small(mat, w, h)) return;
      const n = LO ? 2 : Math.max(2, Math.ceil(w / 0.2)), l = [];
      for (let i = 0; i <= n; i++) {
        const px = x + d * (w / 2 - (w * i) / n);
        l.push([y - h / 2, y, y + h / 2].map((py) => new V3b(px, py, at(px, py) + d * (off + (LO ? 0.02 : 0)))));
      }
      P.skin(mat, l);
    },
    // a box with rounded corners (r) and softened front and back faces
    pad(mat, w, h, d, x, y, z, r = 0.03, ry = 0) {
      if (!M[mat] || small(mat, w, h, d)) return;
      if (LO) return P.box(w, h, d, x, y, z, mat, 0, ry);
      r = Math.min(r, w * 0.49, h * 0.49);
      const e = Math.min(r * 0.5, d * 0.4), ringAt = (zz, k) => {
        const out = [];
        for (const [sx, sy, a0] of [[1, -1, -90], [1, 1, 0], [-1, 1, 90], [-1, -1, 180]])
          for (const a of [0, 30, 60, 90]) {
            const t = ((a0 + a) * Math.PI) / 180;
            out.push(new V3b(sx * (w / 2 - r) + Math.cos(t) * (r - k), sy * (h / 2 - r) + Math.sin(t) * (r - k), zz));
          }
        return out;
      };
      const rows = [ringAt(-d / 2, e), ringAt(-d / 2 + e, 0), ringAt(d / 2 - e, 0), ringAt(d / 2, e)];
      const caps = [[rows[0].map(() => new V3b(0, 0, -d / 2)), rows[0]], [rows[3], rows[3].map(() => new V3b(0, 0, d / 2))]];
      for (const l of [rows, ...caps]) {
        const m = MB.CreateRibbon("k", { pathArray: l, closePath: true }, scene);
        m.rotation.y = ry;
        m.position.set(x, y, z);
        add(m, mat);
      }
    },
    // a lens: an ellipsoid w × h × d turned by ry
    lens(mat, w, h, d, x, y, z, ry = 0) {
      if (!M[mat] || small(mat, w, h, d)) return;
      const m = MB.CreateSphere("sp", { diameter: 1, segments: LO > 1 ? 2 : LO ? 3 : 8 }, scene);
      m.scaling.set(w, h, d);
      m.rotation.y = ry;
      m.position.set(x, y, z);
      add(m, mat);
    },
    // Wheel with axis along X: rounded tyre, rim barrel, spoked face + hub on
    // the outward side (both sides for bikes).
    wheel(dia, width, x, y, z, o = {}) {
      const tk = dia * (o.profile ?? 0.2);
      if (LO > 1) {
        P.cyl(dia, width, x, y, z, "tyre", 0, Math.PI / 2);
        return;
      }
      if (o.both || LO) P.torus(dia - tk, tk, x, y, z, "tyre", 0, Math.PI / 2, width / tk);
      else {
        // (a car's: a flat tread with rounded shoulders)
        const R = dia / 2, hw = width / 2, prof = [[R - tk, -hw * 0.86], [R - tk * 0.5, -hw], [R - tk * 0.12, -hw * 0.86], [R, -hw * 0.6], [R, hw * 0.6], [R - tk * 0.12, hw * 0.86], [R - tk * 0.5, hw], [R - tk, hw * 0.86]];
        P.skin("tyre", prof.map(([rr2, a]) => Array.from({ length: 23 }, (_, i) => {
          const t = (-(i % 22) / 22) * Math.PI * 2;
          return new V3b(x + a, y + Math.sin(t) * rr2, z + Math.cos(t) * rr2);
        })));
      }
      const rd = dia - tk * 1.6,
        rimMat = o.rimMat ?? "rim";
      P.cyl(rd, width * 0.8, x, y, z, rimMat, 0, Math.PI / 2);
      if (LO) return;
      const sides = o.both ? [-1, 1] : [Math.sign(x) || 1];
      for (const s of sides) {
        const fx = x + s * width * 0.41;
        P.cyl(rd * 0.82, 0.012, fx, y, z, "dark", 0, Math.PI / 2);
        const n = o.spokes ?? 5;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          P.box(
            0.02,
            rd * 0.4,
            rd * 0.11,
            fx + s * 0.008,
            y + Math.cos(a) * rd * 0.2,
            z + Math.sin(a) * rd * 0.2,
            rimMat,
            a,
          );
        }
        P.cyl(
          rd * 0.2,
          0.03,
          fx + s * 0.012,
          y,
          z,
          "chrome",
          0,
          Math.PI / 2,
          10,
        );
      }
    },
    // Dark half-disc on a car's flank behind a wheel: reads as the wheel well.
    arch(r, x, y, z, mat = "dark", th = 0.02) {
      if (!M[mat]) return;
      const a = MB.CreateCylinder(
        "a",
        {
          diameter: r * 2,
          height: th,
          arc: 0.5,
          enclose: true,
          tessellation: LO ? 6 : 12,
        },
        scene,
      );
      a.rotation.set(Math.PI / 2, Math.PI / 2, 0);
      a.position.set(x, y, z);
      add(a, mat);
    },
    // Open curved mudguard over a wheel (axis X). a0 = start angle measured
    // from straight back (0) over the top (PI/2) to straight forward (PI).
    fender(r, w, x, y, z, a0, span, mat) {
      if (!M[mat]) return;
      const f = MB.CreateCylinder(
        "f",
        {
          diameter: r * 2,
          height: w,
          arc: span / (Math.PI * 2),
          tessellation: LO ? 5 : 9,
          cap: BABYLON.Mesh.NO_CAP,
          sideOrientation: BABYLON.Mesh.DOUBLESIDE,
        },
        scene,
      );
      f.rotation.set(Math.PI / 2, Math.PI / 2, 0);
      f.bakeCurrentTransformIntoVertices();
      f.rotation.set(a0, 0, 0);
      f.position.set(x, y, z);
      add(f, mat);
    },
  };
  if (lo) coarse(() => partsFn(P));
  else partsFn(P);
  LO = 0;
  // The far levels (25 m on) bake each part's colour into its vertices: two
  // materials, lit and lamps, instead of 7–11. Each material is a draw call
  // per model on screen, and with a street full of traffic the far models
  // were over a hundred draws for cars a few dozen pixels long. (The glossy
  // paint / chrome / glass differences don't show at that size.)
  if (lo > 0) {
    const lit = [], lamps = [];
    for (const [mat, list] of groups) {
      const c = mat.disableLighting ? mat.emissiveColor : mat.diffuseColor;
      for (const mesh of list) {
        const n = mesh.getTotalVertices(), col = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) {
          col[i * 4] = c.r;
          col[i * 4 + 1] = c.g;
          col[i * 4 + 2] = c.b;
          col[i * 4 + 3] = glossAlpha(mat.__gloss);
        }
        mesh.setVerticesData(BABYLON.VertexBuffer.ColorKind, col);
        mesh.material = null;
        (mat.disableLighting ? lamps : lit).push(mesh);
      }
    }
    const parts = [];
    const merge = (list) => (list.length === 1 ? list[0] : BABYLON.Mesh.MergeMeshes(list, true, true));
    if (lit.length) parts.push({ mesh: merge(lit), mat: vcMats().lit });
    if (lamps.length) parts.push({ mesh: merge(lamps), mat: vcMats().lamp });
    return mergedTemplate(name, parts, false);
  }
  // one mesh per material → few draw calls per instanced template
  const parts = [];
  for (const [mat, list] of groups) {
    const mesh =
      list.length === 1 ? list[0] : BABYLON.Mesh.MergeMeshes(list, true, true);
    parts.push({ mesh, mat });
  }
  const t = mergedTemplate(name, parts, glowIt);
  if (!lo) t.addLODLevel(LOD_FAR, null); // not drawn beyond LOD_FAR
  return t;
}
// Template factory: remembers its spec + how to build its burnt wreck.
// Instances follow their template's LOD levels automatically.
function model(specKey, name, colors, partsFn) {
  const M = mats(name, colors);
  const t = build(name, M, partsFn, true);
  // Only the near, full model blooms; the glow pass re-renders every included
  // mesh, so the far levels stay out of it (their lights are still bright).
  t.addLODLevel(LOD_NEAR, build(name + "Lo", M, partsFn, false, 1));
  t.addLODLevel(LOD_MID, build(name + "Lo2", M, partsFn, false, 2));
  t.specKey = specKey;
  t.burnKey = specKey + ":" + name.replace(/\d+$/, "");
  t.buildBurnt = () => {
    const b = burntCopy(t, M, mats(name, colors, true), name + "Burnt", partsFn);
    b.__dropData = true;
    return b;
  };
  t.__dropData = true; // (a phone lets go of its vertices' JS copy once loaded: engine.js releaseStaticData)
  return t;
}
// A burnt wreck of template t (materials M): its geometry shared, each part
// given its burnt material (B: same keys as M; null → the part is gone, the
// lights). Building the wreck from scratch took ~190 ms the first time a
// model was wrecked: the crash froze the game for a moment.
function burntCopy(t, M, B, name, partsFn) {
  const subs = t.material && t.material.subMaterials;
  if (!subs) return build(name, B, partsFn, false);
  const m = new BABYLON.Mesh(name, scene);
  t.geometry.applyToMesh(m);
  m.subMeshes = [];
  const mm = new BABYLON.MultiMaterial(name + "M", scene);
  for (const sm of t.subMeshes) {
    const orig = subs[sm.materialIndex];
    const key = Object.keys(M).find((k) => M[k] && (M[k] === orig || M[k].__near === orig));
    const mat = key ? B[key] : orig;
    if (!mat) continue;
    let i = mm.subMaterials.indexOf(mat);
    if (i < 0) { mm.subMaterials.push(mat); i = mm.subMaterials.length - 1; }
    new BABYLON.SubMesh(i, sm.verticesStart, sm.verticesCount, sm.indexStart, sm.indexCount, m);
  }
  m.material = mm;
  m.setEnabled(false);
  m.addLODLevel(LOD_FAR, null); // (not drawn beyond LOD_FAR, as the model itself)
  return m;
}

// ---- cars (sedan / hatch / taxi / SUV / supercar / van share one body generator) ----
// Lengths along Z (front = +Z). carBody.js makes the shell, the glass, the
// roof and pillars and the wheels; this adds the trim: lights, grille, bumpers,
// mirrors, handles, sills, number plates.
function carParts(o) {
  const zf = o.zf, zr = o.zr, y0 = o.y0;
  return function car(P) {
    const k = carBody(o, P, LO), { W, h2, beltAt } = k;
    // lights: lenses wrapped round the corners, in dark surrounds
    k.lamp("light", 1, o.headU ?? [0.72, 1.42], o.headIn ?? 0.7);
    k.lamp("tail", -1, o.tailU ?? [0.55, 1.35], o.tailIn ?? 0.66);
    for (const s of [-1, 1]) {
      // mirror on a stalk
      P.lens("body", 0.13, 0.15, 0.2, s * (W + 0.07), o.hoodY + 0.12, o.wsBase - 0.28);
      P.box(0.09, 0.1, 0.01, s * (W + 0.07), o.hoodY + 0.12, o.wsBase - 0.375, "glass");
      P.strut("dark", [s * (W - 0.12), o.hoodY + 0.03, o.wsBase - 0.24], [s * (W + 0.05), o.hoodY + 0.09, o.wsBase - 0.27], 0.035);
      for (const z of o.handles ?? []) {
        const y = beltAt(z) - 0.17;
        P.pad("chrome", 0.03, 0.028, 0.15, s * (W - 0.002), y, z, 0.012);
      }
    }
    // sills
    k.flank("dark", zr + (o.wheelR ?? o.wheel) / 2 + 0.1, zf - o.wheel / 2 - 0.1, y0 + 0.005, y0 + 0.075, 0.008);
    // grille, intakes, bumpers, number plates
    const face = h2 + 0.02;
    P.pad("dark", o.grilleW ?? (W - 0.5) * 2, o.grilleH ?? 0.13, 0.12, 0, o.noseY - (o.grilleY ?? 0.24), face - 0.05, 0.05);
    if (!o.noChrome) P.pad("chrome", (o.grilleW ?? (W - 0.5) * 2) * 0.96, 0.014, 0.12, 0, o.noseY - (o.grilleY ?? 0.24), face - 0.044, 0.006);
    if (!o.noChrome) P.pad("dark", (W - 0.38) * 2, 0.08, 0.14, 0, y0 + 0.17, face - 0.07, 0.035);
    P.pad("dark", (W - 0.38) * 2, 0.08, 0.14, 0, y0 + 0.15, -face + 0.07, 0.035);
    const plate = (y, z) => {
      P.box(0.4, 0.13, 0.02, 0, y, z, "plate", 0, 0, z > 0 ? Math.PI : 0); // (the right way up at both ends)
      if (!LO) P.pad("chrome", 0.43, 0.16, 0.024, 0, y, z - Math.sign(z) * 0.006, 0.02);
    };
    plate(o.plateY ?? (y0 + o.noseY) / 2 - 0.02, face + 0.02);
    const py = (y0 + 0.11 + o.tailY - 0.13) / 2;
    plate(py, -face - 0.02);
    if (!LO) {
      // exhaust tips under the back bumper
      for (const s of [-1, 1]) {
        P.pad("chrome", 0.2, 0.075, 0.14, s * (W - 0.36), y0 + 0.075, -h2 + 0.12, 0.03);
        P.pad("dark", 0.165, 0.045, 0.145, s * (W - 0.36), y0 + 0.075, -h2 + 0.115, 0.02);
      }
      if (!o.noChrome) {
        // a bright bar over the plate, the gaps round the bonnet and the boot
        P.pad("chrome", 0.62, 0.022, 0.03, 0, py + 0.115, -face - 0.012, 0.01);
        for (const s of [-1, 1]) {
          k.hood("dark", s * (W - 0.24), 0.012, o.wsBase + 0.02, h2 - 0.2);
          if (o.rearBase > -h2 + 0.45) k.hood("dark", s * (W - 0.24), 0.012, -h2 + 0.12, o.rearBase - 0.02);
        }
      }
    }
    if (o.extra) o.extra(P, k);
  };
}

const SEDAN = {
  len: 4.4,
  hw: 0.9,
  y0: 0.3,
  wheel: 0.68,
  zf: 1.35,
  zr: -1.3,
  noseY: 0.8,
  hoodY: 0.9,
  wsBase: 0.95,
  roofF: 0.2,
  roofR: -0.85,
  roofY: 1.42,
  rearBase: -1.45,
  deckY: 0.96,
  tailY: 0.94,
  bPillar: -0.3,
  handles: [-0.12, -0.78],
  seams: [0.83, -0.32],
};
const sedanParts = (extra) => carParts(extra ? { ...SEDAN, ...extra } : SEDAN);
const hatchParts = () =>
  carParts({
    len: 3.8,
    hw: 0.88,
    y0: 0.3,
    wheel: 0.64,
    zf: 1.2,
    zr: -1.2,
    noseY: 0.84,
    hoodY: 0.92,
    wsBase: 0.8,
    roofF: 0.05,
    roofR: -1.45,
    roofY: 1.5,
    rearBase: -1.72,
    deckY: 0.98,
    tailY: 0.98,
    bPillar: -0.45,
    handles: [-0.28],
    seams: [0.7, -0.45],
    cW: 0.3,
  });
const taxiParts = () =>
  sedanParts({
    extra(P, k) {
      // roof sign
      P.loft("light", [
        [-0.5, k.rY + 0.02, k.rY + 0.2, 0.34, 0.28, 0.06],
        [-0.22, k.rY + 0.02, k.rY + 0.2, 0.34, 0.28, 0.06],
      ]);
      P.box(0.5, 0.03, 0.3, 0, k.rY + 0.03, -0.36, "dark");
      // checker band along the doors
      for (const s of [-1, 1])
        for (let i = 0; i < 11; i++)
          P.box(0.02, 0.07, 0.15, s * (k.W - 0.008), i % 2 ? 0.61 : 0.68, -0.76 + i * 0.15, "dark");
    },
  });
// London cab: tall, upright, rounded; amber "TAXI" sign on the roof.
const cabParts = () =>
  carParts({
    len: 4.55,
    hw: 0.92,
    y0: 0.3,
    wheel: 0.68,
    zf: 1.45,
    zr: -1.35,
    noseY: 0.84,
    hoodY: 0.98,
    wsBase: 1.05,
    roofF: 0.4,
    roofR: -1.5,
    roofY: 1.8,
    rearBase: -1.85,
    deckY: 1.02,
    tailY: 1.0,
    bPillar: -0.3,
    handles: [-0.12, -0.55],
    seams: [0.93, -0.32],
    cW: 0.34,
    extra(P, k) {
      P.pad("light", 0.42, 0.14, 0.16, 0, k.rY + 0.09, 0.25, 0.05);
      P.pad("chrome", 1.2, 0.05, 0.08, 0, 0.47, k.h2 + 0.02, 0.02);
    },
  });
const suvParts = () =>
  carParts({
    len: 4.85,
    hw: 0.95,
    y0: 0.45,
    wheel: 0.84,
    ww: 0.3,
    zf: 1.5,
    zr: -1.5,
    archPad: 0.1,
    noseY: 1.12,
    hoodY: 1.22,
    wsBase: 1.2,
    roofF: 0.5,
    roofR: -2.05,
    roofY: 1.95,
    roofW: 0.8,
    rearBase: -2.2,
    deckY: 1.24,
    tailY: 1.24,
    bPillar: -0.1,
    handles: [0.06, -0.62],
    seams: [0.98, -0.12],
    cW: 0.42,
    grilleH: 0.24,
    extra(P, k) {
      for (const s of [-1, 1]) {
        P.strut(
          "chrome",
          [s * 0.62, k.rY + 0.1, -1.85],
          [s * 0.62, k.rY + 0.1, 0.3],
          0.04,
        );
        for (const z of [-1.8, 0.25])
          P.box(0.05, 0.1, 0.08, s * 0.62, k.rY + 0.06, z, "dark");
      }
      // spare wheel on the tailgate + skid plates
      P.torus(0.62, 0.18, 0, 1.0, -k.h2 - 0.1, "tyre", Math.PI / 2, 0, 1.4);
      P.cyl(0.6, 0.2, 0, 1.0, -k.h2 - 0.1, "body", Math.PI / 2, 0, 24);
      P.pad("chrome", 1.1, 0.07, 0.12, 0, 0.55, k.h2 + 0.02, 0.03);
      P.pad("chrome", 1.1, 0.07, 0.12, 0, 0.55, -k.h2 - 0.02, 0.03);
    },
  });
const supercarParts = () =>
  carParts({
    len: 4.6,
    hw: 0.98,
    y0: 0.18,
    wheel: 0.68,
    wheelR: 0.72,
    ww: 0.3,
    zf: 1.45,
    zr: -1.45,
    archPad: 0.05,
    noseY: 0.52,
    hoodY: 0.68,
    wsBase: 0.7,
    roofF: -0.05,
    roofR: -0.75,
    roofY: 1.13,
    roofW: 0.68,
    rearBase: -1.8,
    deckY: 0.86,
    tailY: 0.84,
    handles: [-0.5],
    cW: 0.12,
    pillar: "dark",
    grilleW: 0.8,
    grilleH: 0.06,
    grilleY: 0.17,
    plateY: 0.35,
    noChrome: true,
    headU: [0.95, 1.6],
    headIn: 0.55,
    tailU: [0.8, 1.35],
    tailIn: 0.3,
    cornerZ: 0.5,
    cornerX: 0.4,
    seams: [0.55, -0.35],
    liner: 0.7,
    spokes: 10,
    extra(P, k) {
      k.flank("dark", -0.92, -0.45, 0.36, 0.6, 0.007); // side intakes
      // rear wing
      for (const s of [-1, 1])
        P.strut(
          "dark",
          [s * 0.55, 0.84, -1.98],
          [s * 0.55, 1.08, -2.1],
          0.05,
          0.14,
        );
      P.loft("dark", [
        [-2.28, 1.06, 1.11, 0.96, 0.96, 0.02],
        [-2.0, 1.08, 1.12, 0.96, 0.96, 0.02],
      ]);
      // racing stripes over bonnet + roof
      for (const sx of [-0.2, 0.2]) {
        k.hood("accent", sx, 0.13, 0.84, k.h2 - 0.12);
        k.roof("accent", sx, 0.13, -0.74, -0.06);
      }
      // diffuser fins + exhaust tips
      for (const x of [-0.45, -0.15, 0.15, 0.45])
        P.box(0.03, 0.14, 0.3, x, 0.27, -k.h2 + 0.1, "dark");
      for (const s of [-1, 1])
        P.cyl(0.1, 0.14, s * 0.28, 0.34, -k.h2 - 0.02, "chrome", Math.PI / 2);
    },
  });
const vanParts = () =>
  carParts({
    len: 5.4,
    hw: 0.95,
    y0: 0.38,
    wheel: 0.74,
    ww: 0.28,
    zf: 1.85,
    zr: -1.75,
    noseY: 1.0,
    hoodY: 1.1,
    wsBase: 1.95,
    roofF: 1.15,
    roofR: -2.6,
    roofY: 2.32,
    roofW: 0.86,
    rearBase: -2.66,
    deckY: 1.12,
    tailY: 1.12,
    bPillar: 0.85,
    cargo: 0.8,
    bowR: 0.02,
    tailU: [0.3, 1.0],
    tailIn: 0.86,
    seams: [1.42, 0.7, -0.9],
    handles: [0.85],
    cW: 0.1,
    grilleH: 0.2,
    extra(P, k) {
      for (const s of [-1, 1]) {
        P.box(0.62, 0.4, 0.03, s * 0.42, 1.8, -k.h2 + 0.02, "glass"); // rear door windows
      }
      k.flank("accent", -1.28, 1.38, 0.72, 0.92); // livery stripe
      P.box(0.02, 1.2, 0.03, 0, 1.6, -k.h2 + 0.02, "dark"); // rear door split
    },
  });
// The curved end of a bus or cab: z out in the middle, `d` further in at the
// sides (W: half the width). (P.hull, P.face)
const endAt = (z, d, W) => (x) => z - d * Math.pow(Math.min(1, Math.abs(x) / W), 3.5);
function truckParts(P) {
  const W = 1.2;
  P.box(1.6, 0.28, 8.3, 0, 0.72, -0.1, "dark"); // chassis
  // cab-over cab with a raked windscreen
  const plan = endAt(4.3, 0.26, W);
  const nose = (x, y) => plan(x) - 0.16 * Math.max(0, y - 1.95) - 0.5 * Math.pow(Math.max(0, y - 2.85), 2);
  P.hull("body", W, 0.62, 3.2, 0.18, () => 2.2, nose, 0.08);
  P.face("glass", nose, 1, 2.16, 0.86, 0, 2.42);
  P.box(1.9, 0.08, 0.22, 0, 2.95, 4.15, "dark"); // sun visor
  P.face("chrome", nose, 1, 1.5, 0.55, 0, 1.3); // grille
  for (let i = 0; i < 4; i++) P.face("dark", nose, 1, 1.4, 0.05, 0, 1.1 + i * 0.13, 0.025);
  const bumper = endAt(4.38, 0.26, W);
  P.hull("dark", W + 0.02, 0.44, 0.76, 0.06, () => 3.75, bumper);
  for (let i = -2; i <= 2; i++)
    P.box(0.1, 0.05, 0.06, i * 0.3, 3.22, 4.0, "light"); // cab marker lights
  for (const s of [-1, 1]) {
    P.face("light", nose, 1, 0.42, 0.2, s * 0.84, 1.0, 0.02);
    P.box(0.03, 0.75, 1.05, s * (W - 0.04), 2.45, 3.5, "glass"); // side window
    P.box(0.02, 1.6, 0.02, s * (W - 0.005), 1.5, 2.9, "dark"); // door seam
    P.box(0.1, 0.06, 0.4, s * (W - 0.02), 0.85, 3.55, "dark"); // step
    P.strut("dark", [s * W, 2.55, 3.9], [s * (W + 0.18), 2.45, 4.05], 0.035);
    P.box(0.08, 0.38, 0.2, s * (W + 0.2), 2.28, 4.05, "dark"); // mirror
    P.arch(0.58, s * W, 0.5, 3.1, "dark");
  }
  // cargo box with ribs, rear doors and lights
  P.loft("accent", [
    [-4.3, 1.02, 3.85, 1.25, 1.25, 0.05],
    [2.05, 1.02, 3.85, 1.25, 1.25, 0.05],
  ]);
  P.box(2.52, 0.12, 6.36, 0, 1.0, -1.125, "dark");
  for (const s of [-1, 1])
    for (let z = -3.7; z < 2; z += 1.05)
      P.box(0.03, 2.72, 0.06, s * 1.255, 2.43, z, "chrome");
  P.box(0.03, 2.65, 0.02, 0, 2.43, -4.31, "dark");
  for (const x of [-0.35, 0.35])
    P.strut("chrome", [x, 1.2, -4.32], [x, 3.65, -4.32], 0.035);
  P.box(2.2, 0.15, 0.1, 0, 0.55, -4.2, "dark"); // under-ride bar
  for (const s of [-1, 1])
    P.box(0.3, 0.14, 0.05, s * 0.95, 0.78, -4.27, "tail");
  // fuel tank + side guard
  P.cyl(0.5, 1.0, -0.95, 0.62, 1.4, "chrome", Math.PI / 2);
  P.strut("dark", [1.12, 0.6, -1.6], [1.12, 0.6, 0.6], 0.05, 0.12);
  // wheels: single front axle, tandem rear axles under mudguards
  for (const s of [-1, 1])
    for (const z of [3.1, -2.2, -3.4])
      P.wheel(1.0, 0.32, s * 1.06, 0.5, z, { spokes: 6 });
  for (const s of [-1, 1])
    P.fender(
      0.58,
      0.38,
      s * 1.06,
      0.5,
      -2.8,
      Math.PI * 0.15,
      Math.PI * 0.7,
      "dark",
    );
  P.loft("dark", [
    [-3.95, 0.98, 1.04, 1.24, 1.24, 0.02],
    [-1.65, 0.98, 1.04, 1.24, 1.24, 0.02],
  ]);
}
function busParts(P) {
  const W = 1.27,
    h2 = 5.8;
  const nose = endAt(h2, 0.24, W), tail = (x) => -endAt(h2, 0.16, W)(x);
  P.hull("body", W, 0.32, 3.2, 0.3, tail, nose, 0.05);
  // (one bumper round each end)
  P.hull("dark", W + 0.015, 0.33, 0.63, 0.05, () => h2 - 0.6, (x) => nose(x) + 0.06);
  P.hull("dark", W + 0.015, 0.35, 0.65, 0.05, (x) => tail(x) - 0.06, () => -h2 + 0.6);
  // window bays (door side is +X)
  const bays = [
    [-5.3, -4.05],
    [-3.95, -2.7],
    [-2.6, -1.35],
    [-1.25, 0.0],
    [0.1, 1.35],
    [1.45, 2.7],
    [2.8, 4.05],
    [4.15, 5.55],
  ];
  const doors = [
    [0.1, 1.35],
    [4.15, 5.2],
  ];
  for (const s of [-1, 1]) {
    const x = s * (W - 0.025);
    for (const [z0, z1] of bays) {
      if (s > 0 && doors.some(([a]) => a === z0)) continue;
      P.box(0.03, 0.95, z1 - z0, x, 2.32, (z0 + z1) / 2, "glass");
    }
    for (const z of [-5.35, -4.0, -2.65, -1.3, 0.05, 1.4, 2.75, 4.1])
      P.box(0.035, 0.97, 0.1, s * (W - 0.02), 2.32, z, "body");
    // livery band (broken by the doors on the kerb side)
    for (const [z0, z1] of s > 0
      ? [
          [-5.6, 0.0],
          [1.45, 4.1],
        ]
      : [[-5.6, 5.6]])
      P.box(
        0.02,
        0.32,
        z1 - z0,
        s * (W - 0.012),
        1.45,
        (z0 + z1) / 2,
        "accent",
      );
    P.strut(
      "dark",
      [s * (W - 0.05), 2.75, 5.7],
      [s * (W + 0.15), 2.62, 5.95],
      0.04,
    );
    P.box(0.1, 0.4, 0.06, s * (W + 0.17), 2.4, 5.97, "dark"); // mirror
    P.face("light", nose, 1, 0.4, 0.18, s * 0.95, 0.85, 0.02);
    P.face("tail", tail, -1, 0.22, 0.5, s * 1.0, 1.1, 0.02);
    for (const z of [3.9, -3.4]) {
      P.arch(0.6, s * W, 0.5, z, "dark");
      P.wheel(1.0, 0.32, s * (W + 0.04 - 0.16), 0.5, z, { spokes: 8 });
    }
  }
  P.box(0.03, 0.95, 0.3, -(W - 0.025), 2.32, 5.4, "glass");
  P.box(0.03, 0.95, 0.3, W - 0.025, 2.32, 5.4, "glass");
  for (const [z0, z1] of doors) {
    // glazed folding doors
    P.box(0.025, 2.33, z1 - z0 + 0.08, W - 0.03, 1.62, (z0 + z1) / 2, "dark");
    P.box(0.03, 2.25, z1 - z0, W - 0.025, 1.62, (z0 + z1) / 2, "glass");
    P.box(0.035, 2.25, 0.03, W - 0.02, 1.62, (z0 + z1) / 2, "dark");
  }
  // front: windscreen, destination sign, grille, bumper
  P.face("glass", nose, 1, 2.3, 1.45, 0, 2.15, 0.015);
  P.face("light", nose, 1, 1.8, 0.24, 0, 2.97, 0.025);
  P.face("dark", nose, 1, 1.2, 0.2, 0, 0.9, 0.015);
  P.box(0.5, 0.15, 0.03, 0, 0.7, nose(0, 0.7) + 0.08, "plate", 0, 0, Math.PI);
  // rear: window, engine grille, bumper
  P.face("glass", tail, -1, 2.0, 0.7, 0, 2.45, 0.015);
  P.face("dark", tail, -1, 1.8, 0.5, 0, 1.2, 0.015);
  P.box(0.5, 0.15, 0.03, 0, 0.75, tail(0, 0.75) - 0.08, "plate", 0, 0, 0);
  // roof air-con pod
  P.loft("body", [
    [-2.2, 3.1, 3.4, 0.85, 0.75, 0.12],
    [0.6, 3.1, 3.4, 0.85, 0.75, 0.12],
  ]);
}

// Double-decker: two glazed decks, cream band between them, front entrance.
function deckerParts(P) {
  const W = 1.27,
    h2 = 5.4;
  const nose = endAt(h2, 0.3, W), tail = (x) => -endAt(h2, 0.16, W)(x);
  P.hull("body", W, 0.32, 4.4, 0.34, tail, nose, 0.05);
  // (one bumper round each end)
  P.hull("dark", W + 0.015, 0.33, 0.63, 0.05, () => h2 - 0.6, (x) => nose(x) + 0.06);
  P.hull("dark", W + 0.015, 0.35, 0.65, 0.05, (x) => tail(x) - 0.06, () => -h2 + 0.6);
  const bays = [
    [-4.95, -3.75],
    [-3.65, -2.45],
    [-2.35, -1.15],
    [-1.05, 0.15],
    [0.25, 1.45],
    [1.55, 2.75],
    [2.85, 4.05],
    [4.15, 5.05],
  ];
  const door = [3.95, 5.05];
  for (const s of [-1, 1]) {
    const x = s * (W - 0.025);
    for (const [z0, z1] of bays) {
      P.box(0.03, 0.9, z1 - z0, x, 3.55, (z0 + z1) / 2, "glass"); // upper deck
      if (s > 0 && z1 > door[0]) continue;
      P.box(0.03, 0.92, z1 - z0, x, 2.05, (z0 + z1) / 2, "glass"); // lower deck
    }
    P.box(0.02, 0.22, h2 * 2 - 0.3, s * (W - 0.012), 2.86, 0, "accent"); // cream band
    P.box(0.1, 0.4, 0.06, s * (W + 0.17), 2.4, h2 + 0.08, "dark"); // mirror
    P.strut(
      "dark",
      [s * (W - 0.05), 2.7, h2 - 0.1],
      [s * (W + 0.15), 2.6, h2 + 0.08],
      0.04,
    );
    P.face("light", nose, 1, 0.34, 0.18, s * 0.95, 0.85, 0.02);
    P.face("tail", tail, -1, 0.2, 0.45, s * 1.0, 1.1, 0.02);
    for (const z of [3.7, -2.9]) {
      P.arch(0.6, s * W, 0.5, z, "dark");
      P.wheel(1.0, 0.32, s * (W + 0.04 - 0.16), 0.5, z, { spokes: 8 });
    }
  }
  P.box(
    0.025,
    2.2,
    door[1] - door[0],
    W - 0.03,
    1.55,
    (door[0] + door[1]) / 2,
    "dark",
  );
  P.box(
    0.03,
    2.1,
    door[1] - door[0] - 0.1,
    W - 0.022,
    1.55,
    (door[0] + door[1]) / 2,
    "glass",
  );
  // front: lower windscreen, destination blind, upper front windows
  P.face("glass", nose, 1, 2.3, 1.15, 0, 2.0, 0.015);
  P.face("light", nose, 1, 1.7, 0.26, 0, 2.95, 0.015);
  for (const s of [-1, 1])
    P.face("glass", nose, 1, 1.08, 0.88, s * 0.58, 3.6, 0.015);
  P.box(0.5, 0.15, 0.03, 0, 0.7, nose(0, 0.7) + 0.08, "plate", 0, 0, Math.PI);
  P.face("chrome", nose, 1, 1.0, 0.18, 0, 0.95, 0.015);
  // rear
  P.face("glass", tail, -1, 2.0, 0.8, 0, 3.55, 0.015);
  P.face("glass", tail, -1, 1.6, 0.6, 0, 2.0, 0.015);
  P.box(0.5, 0.15, 0.03, 0, 0.75, tail(0, 0.75) - 0.08, "plate", 0, 0, 0);
}

// ---- motorbikes ----
// Motorboat: waterline at y = 0, bow toward +z. V-hull, a console with a
// windshield, driver's seat, rear bench, outboard motor, bow rails, lights.
function boatParts(P) {
  P.loft("body", [
    [-2.85, -0.28, 0.6, 0.62, 1.04, 0.12],
    [-1.4, -0.4, 0.62, 0.42, 1.08, 0.14],
    [0.2, -0.42, 0.64, 0.3, 1.06, 0.14],
    [1.5, -0.25, 0.7, 0.16, 0.86, 0.12],
    [2.45, 0.05, 0.76, 0.05, 0.42, 0.08],
    [2.95, 0.42, 0.8, 0.02, 0.06, 0.03],
  ]);
  // accent stripe just under the gunwale
  P.loft(
    "accent",
    [
      [-2.86, 0.4, 0.5, 1.05, 1.05, 0.02],
      [0.2, 0.42, 0.52, 1.07, 1.07, 0.02],
      [1.5, 0.48, 0.58, 0.87, 0.87, 0.02],
      [2.45, 0.56, 0.66, 0.43, 0.43, 0.02],
    ],
    false,
  );
  P.box(1.8, 0.05, 3.9, 0, 0.42, -0.6, "dark"); // deck
  // console + windshield + wheel
  P.box(0.85, 0.62, 0.5, 0.2, 0.74, 0.45, "body");
  P.box(1.25, 0.42, 0.04, 0.05, 1.22, 0.78, "glass", -0.45);
  P.box(0.85, 0.06, 0.32, 0.2, 1.06, 0.55, "dark");
  P.torus(0.3, 0.035, 0.32, 1.12, 0.3, "dark", -0.9);
  // seats
  P.box(0.62, 0.26, 0.55, 0.2, 0.58, -0.3, "accent");
  P.box(0.62, 0.48, 0.1, 0.2, 0.86, -0.58, "accent");
  P.box(0.62, 0.26, 0.55, -0.55, 0.58, -0.3, "accent");
  P.box(0.62, 0.48, 0.1, -0.55, 0.86, -0.58, "accent");
  P.box(1.75, 0.3, 0.6, 0, 0.6, -2.15, "accent");
  // outboard motor on the transom
  P.box(0.45, 0.62, 0.48, 0, 0.86, -3.05, "dark");
  P.box(0.5, 0.18, 0.52, 0, 1.22, -3.05, "body");
  P.box(0.13, 0.8, 0.2, 0, 0.2, -3.08, "dark");
  P.box(0.3, 0.06, 0.3, 0, -0.2, -3.08, "chrome");
  // bow rails, cleats, lights
  for (const sd of [-1, 1]) {
    P.strut("chrome", [sd * 0.78, 0.98, 0.9], [sd * 0.16, 1.0, 2.55], 0.035);
    P.strut("chrome", [sd * 0.78, 0.66, 0.9], [sd * 0.78, 0.98, 0.9], 0.03);
    P.strut("chrome", [sd * 0.45, 0.72, 1.9], [sd * 0.45, 0.99, 1.9], 0.03);
    P.box(0.1, 0.07, 0.06, sd * 0.25, 0.8, 2.45, "light");
    P.box(0.1, 0.07, 0.04, sd * 0.85, 0.66, -2.84, "tail");
  }
  P.strut("chrome", [-0.16, 1.0, 2.55], [0.16, 1.0, 2.55], 0.035);
}
// Rowing boat (the isles' færing): waterline at y = 0, bow toward +z. A
// double-ended plank hull with a rising stem and stern post, three thwarts,
// floorboards, and a pair of oars shipped in their oarlocks.
function rowboatParts(P) {
  // the bottom (its top is the floor inside)
  P.loft("body", [
    [-2.6, 0.5, 0.62, 0.02, 0.04, 0.01],
    [-2.3, 0.05, 0.4, 0.12, 0.36, 0.05],
    [-1.4, -0.18, 0.28, 0.24, 0.66, 0.08],
    [0, -0.24, 0.24, 0.28, 0.76, 0.08],
    [1.4, -0.18, 0.28, 0.22, 0.64, 0.08],
    [2.3, 0.05, 0.42, 0.1, 0.34, 0.05],
    [2.6, 0.5, 0.64, 0.02, 0.04, 0.01],
  ]);
  // the sides: a plank from each point of the sheer to the next, a rail along the top
  // ([z, half-width, top, bottom])
  const G = [
    [-2.62, 0.03, 1.0, 0.55],
    [-2.3, 0.38, 0.8, 0.2],
    [-1.4, 0.72, 0.66, 0.16],
    [0, 0.82, 0.62, 0.14],
    [1.4, 0.7, 0.66, 0.16],
    [2.3, 0.36, 0.82, 0.2],
    [2.64, 0.03, 1.06, 0.55],
  ];
  for (const sd of [-1, 1])
    for (let k = 0; k < G.length - 1; k++) {
      const [za, wa, ta, ba] = G[k],
        [zb, wb, tb, bb] = G[k + 1];
      P.strut("body", [sd * wa, (ta + ba) / 2, za], [sd * wb, (tb + bb) / 2, zb], 0.05, (ta - ba + tb - bb) / 2);
      P.strut("accent", [sd * wa, ta, za], [sd * wb, tb, zb], 0.07, true);
    }
  // stem and stern posts
  P.strut("accent", [0, 0.3, 2.42], [0, 1.14, 2.72], 0.09, true);
  P.strut("accent", [0, 0.3, -2.42], [0, 1.08, -2.7], 0.09, true);
  // floorboards and thwarts
  P.box(0.9, 0.03, 2.6, 0, 0.29, 0, "accent");
  for (const [z, w] of [[-1.25, 1.3], [-0.35, 1.58], [0.95, 1.42]]) P.box(w, 0.06, 0.3, 0, 0.44, z, "accent");
  // the oars, shipped: handles inboard, blades trailing aft over the water
  for (const sd of [-1, 1]) {
    P.box(0.08, 0.1, 0.08, sd * 0.8, 0.7, -0.15, "dark");
    P.strut("accent", [sd * 0.2, 0.74, 0.05], [sd * 2.1, 0.22, -0.5], 0.06);
    P.strut("accent", [sd * 2.05, 0.24, -0.48], [sd * 2.65, 0.06, -0.66], 0.2, 0.03);
  }
}
let rowTpl = null;
// Rowing boats tied up out in the isles (moorings: { x, z, heading })
export function spawnRowboats(moorings) {
  if (!rowTpl) rowTpl = model("rowboat", "rowboat", { body: "#6a4a2e", accent: "#94704a" }, rowboatParts);
  return moorings.map((m, i) => {
    const v = makeVehicle(rowTpl, m.x, m.z, m.heading, SEA_Y);
    v.phase = i * 1.3;
    return v;
  });
}
// ---- motorbike pieces shared by the models below
// A point along a → b (t: 0..1).
const lerp3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
// A pipe through a list of points (bends at each one).
function pipe(P, mat, pts, d) {
  for (let i = 0; i + 1 < pts.length; i++) {
    P.strut(mat, pts[i], pts[i + 1], d);
    if (i > 0) P.sphere(d, pts[i][0], pts[i][1], pts[i][2], mat); // (rounds the bend)
  }
}
// Cooling fins round a cylinder barrel from a to b: thin discs across its axis.
function fins(P, mat, a, b, dia, n) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
    th = 0.012 / l;
  for (let k = 0; k < n; k++) {
    const t = (k + 0.5) / n;
    P.strut(mat, lerp3(a, b, t), lerp3(a, b, t + th), dia);
  }
}
// Wire-spoked wheel (axis X): tyre, a chrome rim ring, a hub and crossed
// spokes laced from both sides of the hub. knobs: off-road tread blocks.
function wireWheel(P, dia, width, y, z, o = {}) {
  const tk = dia * (o.profile ?? 0.17);
  if (LO > 1) {
    P.cyl(dia, width, 0, y, z, "tyre", 0, Math.PI / 2);
    return;
  }
  P.torus(dia - tk, tk, 0, y, z, "tyre", 0, Math.PI / 2, width / tk);
  const R = (dia - tk * 1.75) / 2,
    rim = o.rim ?? "chrome";
  P.torus(R * 2, 0.026, 0, y, z, rim, 0, Math.PI / 2, 1.6);
  P.cyl(0.11, width * 0.85, 0, y, z, o.hub ?? "chrome", 0, Math.PI / 2);
  if (o.knobs && !LO) {
    const n = 26,
      r = dia / 2 - tk * 0.12;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      P.box(width * (i % 2 ? 0.75 : 1.05), 0.045, 0.06, 0, y + Math.cos(a) * r, z + Math.sin(a) * r, "tyre", -a);
    }
  }
  const n = o.spokes ?? 18;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2,
      sd = i % 2 ? 1 : -1,
      b = a + sd * 0.35;
    P.strut(o.spokeMat ?? "chrome", [sd * width * 0.32, y + Math.cos(a) * 0.05, z + Math.sin(a) * 0.05], [0, y + Math.cos(b) * R, z + Math.sin(b) * R], 0.009);
  }
}
// Brake disc (and its caliper) on side sd of a wheel at (y, z).
function disc(P, sd, x, y, z, dia, caliper = "dark") {
  P.cyl(dia, 0.008, sd * x, y, z, "chrome", 0, Math.PI / 2);
  P.cyl(dia * 0.55, 0.012, sd * x, y, z, "dark", 0, Math.PI / 2);
  P.box(0.045, 0.11, 0.07, sd * (x + 0.01), y + dia * 0.32, z - dia * 0.3, caliper, 0.8);
}
// Handlebar end: grip, brake / clutch lever, a mirror on a stalk.
function barEnd(P, sd, x, y, z, mirror = true) {
  P.cyl(0.045, 0.13, sd * x, y, z, "dark", 0, Math.PI / 2);
  P.strut("chrome", [sd * (x - 0.09), y + 0.01, z + 0.02], [sd * (x + 0.02), y - 0.01, z + 0.1], 0.014);
  P.box(0.05, 0.035, 0.045, sd * (x - 0.1), y + 0.005, z + 0.01, "dark");
  if (mirror) {
    P.strut("chrome", [sd * (x - 0.1), y + 0.02, z], [sd * (x - 0.05), y + 0.16, z - 0.03], 0.012);
    P.sphere(0.075, sd * (x - 0.045), y + 0.185, z - 0.035, "dark", 1.25, 0.8, 0.3);
    P.sphere(0.06, sd * (x - 0.045), y + 0.185, z - 0.045, "glass", 1.25, 0.8, 0.2);
  }
}
// Chain drive on the left: front sprocket, rear sprocket, the two runs.
function chain(P, f, r, rr = 0.11) {
  P.cyl(0.09, 0.02, -0.12, f[0], f[1], "dark", 0, Math.PI / 2);
  P.cyl(rr * 2, 0.012, -0.1, r[0], r[1], "rim", 0, Math.PI / 2);
  P.strut("dark", [-0.115, f[0] + 0.045, f[1]], [-0.105, r[0] + rr, r[1]], 0.018);
  P.strut("dark", [-0.115, f[0] - 0.045, f[1]], [-0.105, r[0] - rr, r[1]], 0.018);
}
// Number plate with a lamp over it, and a pair of indicators (rear).
function plateAndSignals(P, y, z, span) {
  P.box(0.17, 0.11, 0.01, 0, y, z, "plate", -0.25);
  P.box(0.05, 0.02, 0.03, 0, y + 0.07, z + 0.02, "dark");
  for (const sd of [-1, 1]) {
    P.strut("dark", [sd * 0.04, y + 0.06, z + 0.06], [sd * span, y + 0.08, z + 0.04], 0.014);
    P.sphere(0.05, sd * span, y + 0.08, z + 0.03, "amber", 1.3, 1, 1);
  }
}

// Naked roadster (the "bike"): cast wheels with pinstriped rims and twin
// front discs, a red trellis frame, an inline four with finned barrels,
// radiator and four header pipes into a side silencer, a sculpted tank,
// stepped seat, round chrome headlight with a twin-dial cluster, chain drive
// and twin rear shocks.
function bikeParts(P) {
  const fz = 0.7,
    rz = -0.68,
    wy = 0.32;
  for (const z of [rz, fz]) {
    P.wheel(0.64, 0.13, 0, wy, z, { both: true, profile: 0.19, rimMat: "dark", spokes: 6 });
    if (!LO) for (const sd of [-1, 1]) P.torus(0.445, 0.011, sd * 0.052, wy, z, "accent", 0, Math.PI / 2);
  }
  for (const sd of [-1, 1]) disc(P, sd, 0.075, wy, fz, 0.27, "accent");
  disc(P, 1, 0.07, wy, rz, 0.2);
  P.fender(0.36, 0.12, 0, wy, fz, Math.PI * 0.32, Math.PI * 0.48, "body");
  P.fender(0.37, 0.14, 0, wy, rz, Math.PI * 0.3, Math.PI * 0.36, "dark");
  // front end: forks (dark sliders, chrome stanchions), triple clamps
  const top = [0.47, 1.0],
    mid = [fz - 0.096, wy + 0.284];
  for (const sd of [-1, 1]) {
    P.strut("dark", [sd * 0.085, wy, fz], [sd * 0.085, mid[1], mid[0]], 0.062);
    P.strut("chrome", [sd * 0.085, mid[1], mid[0]], [sd * 0.085, top[1], top[0]], 0.043);
  }
  P.box(0.27, 0.05, 0.1, 0, 0.86, 0.515, "dark", -0.33);
  P.box(0.27, 0.04, 0.1, 0, 1.0, 0.47, "rim", -0.33);
  // headlight: chrome bucket, lens, rim; dials; indicators
  P.sphere(0.22, 0, 0.88, 0.63, "chrome", 1, 1, 0.75);
  P.cyl(0.175, 0.012, 0, 0.88, 0.71, "light", Math.PI / 2);
  P.torus(0.18, 0.022, 0, 0.88, 0.705, "chrome", Math.PI / 2);
  for (const sd of [-1, 1]) {
    P.strut("dark", [sd * 0.085, 0.9, 0.53], [sd * 0.08, 0.88, 0.62], 0.02);
    P.cyl(0.085, 0.045, sd * 0.05, 1.07, 0.44, "dark", -0.6);
    P.cyl(0.07, 0.008, sd * 0.05, 1.094, 0.453, "rim", -0.6);
    P.strut("dark", [sd * 0.09, 0.86, 0.6], [sd * 0.17, 0.87, 0.6], 0.014);
    P.sphere(0.05, sd * 0.18, 0.87, 0.6, "amber", 1, 1, 1.4);
  }
  // bars
  P.strut("chrome", [-0.3, 1.075, 0.38], [0.3, 1.075, 0.38], 0.028);
  for (const sd of [-1, 1]) {
    P.strut("chrome", [sd * 0.06, 1.0, 0.46], [sd * 0.07, 1.075, 0.39], 0.032);
    barEnd(P, sd, 0.33, 1.075, 0.38);
  }
  // tank (sculpted, with a stripe each side and a filler cap)
  P.loft("body", [
    [-0.1, 0.8, 0.97, 0.1, 0.11, 0.07],
    [0.1, 0.72, 1.03, 0.15, 0.17, 0.1],
    [0.32, 0.74, 1.0, 0.14, 0.15, 0.08],
    [0.47, 0.82, 0.96, 0.08, 0.08, 0.05],
  ]);
  for (const sd of [-1, 1]) P.strut("accent", [sd * 0.168, 0.93, -0.02], [sd * 0.152, 0.9, 0.38], 0.01, 0.04);
  P.cyl(0.075, 0.02, 0, 1.035, 0.2, "chrome", -0.08);
  // stepped seat, tail cowl, grab rail, tail light, plate
  P.loft("dark", [
    [-0.6, 0.86, 0.94, 0.1, 0.1, 0.04],
    [-0.3, 0.84, 0.96, 0.14, 0.14, 0.05],
    [-0.06, 0.84, 0.94, 0.12, 0.13, 0.05],
  ]);
  P.loft("dark", [
    [-0.86, 0.92, 0.99, 0.06, 0.07, 0.03],
    [-0.6, 0.9, 1.0, 0.1, 0.1, 0.04],
  ]);
  P.loft("body", [
    [-0.99, 0.84, 0.92, 0.04, 0.04, 0.02],
    [-0.75, 0.8, 0.93, 0.11, 0.1, 0.04],
    [-0.5, 0.78, 0.9, 0.12, 0.12, 0.04],
  ]);
  for (const sd of [-1, 1]) P.strut("chrome", [sd * 0.13, 0.94, -0.52], [sd * 0.11, 0.97, -0.84], 0.022);
  P.box(0.13, 0.05, 0.04, 0, 0.87, -0.995, "tail");
  P.strut("dark", [0, 0.82, -0.96], [0, 0.7, -1.02], 0.03);
  plateAndSignals(P, 0.68, -1.03, 0.13);
  // trellis frame
  P.strut("dark", [0, 0.84, 0.53], [0, 1.0, 0.47], 0.075);
  for (const sd of [-1, 1]) {
    const T = (a, b) => P.strut("accent", a, b, 0.026);
    T([sd * 0.05, 0.96, 0.46], [sd * 0.115, 0.86, -0.1]);
    T([sd * 0.05, 0.86, 0.5], [sd * 0.115, 0.58, -0.04]);
    T([sd * 0.08, 0.92, 0.22], [sd * 0.1, 0.7, 0.24]);
    T([sd * 0.08, 0.92, 0.22], [sd * 0.115, 0.58, -0.04]);
    T([sd * 0.11, 0.88, 0.0], [sd * 0.115, 0.58, -0.04]);
    T([sd * 0.115, 0.86, -0.1], [sd * 0.085, 0.88, -0.72]);
    T([sd * 0.115, 0.58, -0.04], [sd * 0.09, 0.84, -0.6]);
    P.box(0.025, 0.14, 0.12, sd * 0.12, 0.52, -0.07, "accent");
  }
  // engine: crankcase + sump, finned barrels leaning forward, head and cam
  // cover, clutch / alternator covers; radiator in front
  P.loft("dark", [
    [-0.16, 0.24, 0.46, 0.13, 0.15, 0.05],
    [0.12, 0.22, 0.48, 0.16, 0.17, 0.06],
    [0.3, 0.26, 0.46, 0.14, 0.15, 0.05],
  ]);
  const b0 = [0, 0.46, 0.12],
    b1 = [0, 0.68, 0.26];
  P.strut("rim", b0, b1, 0.33, 0.2);
  if (!LO) fins(P, "rim", b0, b1, 0.4, 6);
  P.strut("dark", b1, [0, 0.76, 0.31], 0.35, 0.22);
  P.strut("accent", [0, 0.76, 0.31], [0, 0.8, 0.335], 0.3, 0.18);
  P.cyl(0.23, 0.045, 0.19, 0.37, 0.02, "rim", 0, Math.PI / 2);
  P.cyl(0.19, 0.045, -0.19, 0.38, 0.06, "rim", 0, Math.PI / 2);
  P.box(0.36, 0.3, 0.05, 0, 0.64, 0.45, "dark", -0.3);
  if (!LO) for (let k = 0; k < 6; k++) P.box(0.32, 0.007, 0.056, 0, 0.52 + k * 0.045, 0.415 + k * 0.014, "chrome", -0.3);
  for (const sd of [-1, 1]) P.box(0.015, 0.26, 0.08, sd * 0.185, 0.64, 0.43, "dark", -0.3);
  // four headers → collector → silencer on the right
  for (const hx of [-0.12, -0.04, 0.04, 0.12])
    pipe(P, "chrome", [[hx, 0.64, 0.38], [hx * 0.8, 0.36, 0.5], [hx * 0.4 + 0.02, 0.2, 0.32], [0.06, 0.2, 0.05]], 0.042);
  pipe(P, "chrome", [[0.06, 0.2, 0.05], [0.14, 0.26, -0.2], [0.17, 0.36, -0.34]], 0.07);
  P.strut("chrome", [0.17, 0.36, -0.3], [0.19, 0.48, -0.72], 0.12);
  P.cyl(0.1, 0.03, 0.19, 0.484, -0.735, "dark", Math.PI / 2 - 0.27);
  P.strut("dark", [0.235, 0.43, -0.4], [0.25, 0.5, -0.62], 0.012, 0.08);
  // chain, swingarm, twin shocks, footpegs, levers
  chain(P, [0.4, -0.06], [wy, rz]);
  for (const sd of [-1, 1]) {
    P.strut("rim", [sd * 0.105, 0.5, -0.08], [sd * 0.09, wy, rz], 0.05, 0.08);
    P.cyl(0.04, 0.03, sd * 0.13, wy, rz, "chrome", 0, Math.PI / 2);
    P.strut("chrome", [sd * 0.11, 0.38, -0.56], [sd * 0.11, 0.86, -0.42], 0.028);
    P.strut("accent", [sd * 0.11, 0.45, -0.54], [sd * 0.11, 0.78, -0.445], 0.055);
    P.box(0.025, 0.15, 0.13, sd * 0.13, 0.48, -0.19, "rim", 0.3);
    P.cyl(0.03, 0.1, sd * 0.2, 0.42, -0.2, "dark", 0, Math.PI / 2);
  }
  P.strut("dark", [-0.2, 0.44, -0.12], [-0.2, 0.5, 0.06], 0.014);
  P.strut("dark", [0.2, 0.44, -0.12], [0.2, 0.47, 0.05], 0.014);
}

// Superbike: full fairing with twin slit headlights, tall screen, TFT dash,
// clip-ons, a radiator behind the fairing, belly pan, rear-sets, a high tail
// with its light and a plate hanger, chain drive and radial calipers.
function superbikeParts(P) {
  const fz = 0.72,
    rz = -0.72,
    wy = 0.31;
  P.wheel(0.62, 0.15, 0, wy, fz, { both: true, profile: 0.18, rimMat: "accent", spokes: 3 });
  P.wheel(0.62, 0.2, 0, wy, rz, { both: true, profile: 0.2, rimMat: "accent", spokes: 3 });
  for (const s of [-1, 1]) disc(P, s, 0.085, wy, fz, 0.3, "accent");
  disc(P, 1, 0.1, wy, rz, 0.2);
  P.fender(0.36, 0.14, 0, wy, fz, Math.PI * 0.35, Math.PI * 0.45, "body");
  P.fender(0.36, 0.2, 0, wy, rz, Math.PI * 0.3, Math.PI * 0.3, "dark");
  // front: fairing with twin slit headlights, windscreen, forks, clip-ons
  P.loft("body", [
    [0.08, 0.38, 0.92, 0.17, 0.15, 0.08],
    [0.45, 0.42, 1.0, 0.2, 0.15, 0.1],
    [0.72, 0.55, 0.93, 0.15, 0.1, 0.08],
    [0.87, 0.66, 0.84, 0.07, 0.05, 0.04],
  ]);
  P.strut("glass", [0, 0.93, 0.74], [0, 1.1, 0.46], 0.24, 0.012);
  P.box(0.16, 0.08, 0.02, 0, 0.98, 0.5, "glass", -0.9); // TFT dash
  P.box(0.03, 0.05, 0.06, 0, 0.83, 0.87, "dark"); // ram-air intake
  for (const s of [-1, 1]) {
    P.box(0.06, 0.04, 0.06, s * 0.045, 0.78, 0.86, "light", 0, s * 0.3);
    P.box(0.07, 0.015, 0.05, s * 0.06, 0.745, 0.85, "amber", 0, s * 0.3);
    P.strut("accent", [s * 0.205, 0.6, 0.12], [s * 0.17, 0.74, 0.68], 0.012, 0.07); // fairing flash
    // side vents
    for (let k = 0; k < 3; k++) P.strut("dark", [s * 0.208, 0.5 + k * 0.06, 0.2], [s * 0.19, 0.54 + k * 0.06, 0.42], 0.01, 0.025);
    P.box(0.1, 0.05, 0.08, s * 0.22, 0.95, 0.6, "dark"); // mirrors
    P.box(0.05, 0.02, 0.02, s * 0.25, 0.95, 0.64, "amber");
    P.strut("chrome", [s * 0.085, wy, fz], [s * 0.085, 0.96, 0.5], 0.05);
    P.strut("accent", [s * 0.085, wy, fz], [s * 0.085, 0.55, fz - 0.08], 0.064); // gold sliders
    P.strut("dark", [s * 0.09, 0.94, 0.5], [s * 0.3, 0.91, 0.42], 0.03);
    P.cyl(0.042, 0.12, s * 0.3, 0.91, 0.42, "dark", 0, Math.PI / 2);
  }
  // radiator behind the fairing
  P.box(0.34, 0.26, 0.04, 0, 0.6, 0.38, "dark", -0.3);
  // tank, seat, pointed tail, belly pan
  P.loft("body", [
    [-0.3, 0.82, 1.0, 0.12, 0.11, 0.07],
    [0.12, 0.8, 1.05, 0.16, 0.15, 0.08],
    [0.35, 0.82, 1.0, 0.13, 0.12, 0.07],
  ]);
  P.loft("dark", [
    [-0.62, 0.9, 0.97, 0.1, 0.09, 0.03],
    [-0.28, 0.88, 0.98, 0.13, 0.12, 0.04],
  ]);
  P.loft("body", [
    [-1.0, 0.99, 1.04, 0.03, 0.03, 0.01],
    [-0.62, 0.86, 1.02, 0.12, 0.1, 0.04],
  ]);
  P.loft("accent", [
    [-0.85, 0.94, 0.98, 0.06, 0.05, 0.015],
    [-0.62, 0.9, 0.96, 0.1, 0.09, 0.02],
  ]); // seat cowl stripe
  P.loft("accent", [
    [-0.2, 0.25, 0.42, 0.13, 0.17, 0.05],
    [0.35, 0.3, 0.5, 0.15, 0.19, 0.05],
  ]);
  P.box(0.12, 0.04, 0.04, 0, 1.0, -0.99, "tail");
  P.strut("dark", [0, 0.9, -0.8], [0, 0.72, -0.94], 0.03);
  plateAndSignals(P, 0.7, -0.96, 0.11);
  // engine, swingarm, exhaust, chain, rear-sets
  P.box(0.3, 0.32, 0.5, 0, 0.5, 0.0, "dark");
  P.cyl(0.2, 0.04, 0.17, 0.42, -0.02, "rim", 0, Math.PI / 2);
  for (const s of [-1, 1]) {
    P.strut("chrome", [s * 0.1, 0.44, -0.1], [s * 0.1, wy, rz], 0.07, 0.1);
    P.box(0.025, 0.12, 0.14, s * 0.15, 0.55, -0.32, "rim", 0.4);
    P.cyl(0.028, 0.09, s * 0.19, 0.5, -0.36, "dark", 0, Math.PI / 2);
  }
  chain(P, [0.42, -0.05], [wy, rz], 0.1);
  P.strut("chrome", [0.12, 0.3, 0.0], [0.18, 0.55, -0.55], 0.13);
  P.cyl(0.1, 0.02, 0.185, 0.565, -0.57, "dark", Math.PI / 2 - 0.43);
}

// Cruiser: long and low, a raked chrome fork, wire wheels (fat rear tyre),
// deep valanced fenders, a teardrop tank with a chrome dash, pull-back bars,
// a big chrome headlight with passing lamps, an air-cooled V-twin with its
// round air cleaner, staggered shotgun pipes, floorboards and saddlebags.
function cruiserParts(P) {
  const fz = 0.98,
    rz = -0.8,
    fy = 0.35,
    ry = 0.33;
  wireWheel(P, 0.7, 0.12, fy, fz, { spokes: 20 });
  wireWheel(P, 0.66, 0.22, ry, rz, { profile: 0.21, spokes: 20 });
  disc(P, 1, 0.07, fy, fz, 0.29);
  P.fender(0.41, 0.17, 0, fy, fz, Math.PI * 0.28, Math.PI * 0.5, "body");
  P.fender(0.39, 0.28, 0, ry, rz, Math.PI * 0.12, Math.PI * 0.62, "body");
  // raked fork, clamps, headlight + passing lamps
  for (const sd of [-1, 1]) {
    P.strut("chrome", [sd * 0.1, fy, fz], [sd * 0.1, 0.66, 0.79], 0.07);
    P.strut("chrome", [sd * 0.1, 0.66, 0.79], [sd * 0.1, 1.07, 0.52], 0.05);
    P.sphere(0.08, sd * 0.1, fy, fz, "chrome");
  }
  P.box(0.3, 0.06, 0.12, 0, 0.92, 0.62, "chrome", -0.58);
  P.box(0.3, 0.05, 0.12, 0, 1.07, 0.52, "chrome", -0.58);
  P.sphere(0.27, 0, 0.94, 0.74, "chrome", 1, 1, 0.8);
  P.cyl(0.22, 0.012, 0, 0.94, 0.845, "light", Math.PI / 2);
  P.torus(0.225, 0.026, 0, 0.94, 0.84, "chrome", Math.PI / 2);
  P.strut("chrome", [-0.2, 0.82, 0.68], [0.2, 0.82, 0.68], 0.025);
  for (const sd of [-1, 1]) {
    P.sphere(0.12, sd * 0.2, 0.82, 0.72, "chrome", 1, 1, 0.8);
    P.cyl(0.095, 0.01, sd * 0.2, 0.82, 0.77, "light", Math.PI / 2);
    P.strut("chrome", [sd * 0.13, 1.0, 0.6], [sd * 0.27, 1.0, 0.62], 0.016);
    P.sphere(0.06, sd * 0.28, 1.0, 0.63, "amber", 1, 1, 1.3);
  }
  // pull-back bars on risers
  for (const sd of [-1, 1]) {
    P.strut("chrome", [sd * 0.06, 1.08, 0.51], [sd * 0.08, 1.2, 0.49], 0.035);
    pipe(P, "chrome", [[0, 1.2, 0.49], [sd * 0.24, 1.21, 0.47], [sd * 0.36, 1.19, 0.33]], 0.028);
    barEnd(P, sd, 0.43, 1.19, 0.3);
  }
  // frame: neck, backbone, twin down tubes into a cradle, rear stays
  P.strut("dark", [0, 0.9, 0.62], [0, 1.08, 0.52], 0.08);
  P.strut("dark", [0, 1.0, 0.56], [0, 0.72, -0.25], 0.055);
  for (const sd of [-1, 1]) {
    pipe(P, "dark", [[sd * 0.05, 0.92, 0.6], [sd * 0.1, 0.25, 0.42], [sd * 0.1, 0.2, -0.25], [sd * 0.1, 0.62, -0.32]], 0.035);
    P.strut("dark", [sd * 0.1, 0.36, -0.28], [sd * 0.1, ry, rz], 0.045, 0.06);
    P.strut("chrome", [sd * 0.13, 0.4, -0.7], [sd * 0.12, 0.74, -0.5], 0.035);
    P.strut("dark", [sd * 0.1, 0.62, -0.32], [sd * 0.1, 0.72, -0.85], 0.03);
  }
  // teardrop tank with a chrome dash and speedo
  P.loft("body", [
    [-0.04, 0.78, 0.96, 0.1, 0.11, 0.07],
    [0.18, 0.74, 1.02, 0.15, 0.16, 0.1],
    [0.42, 0.8, 1.0, 0.13, 0.12, 0.08],
    [0.56, 0.88, 0.98, 0.06, 0.06, 0.04],
  ]);
  P.loft("chrome", [
    [0.0, 0.99, 1.03, 0.04, 0.035, 0.015],
    [0.4, 1.0, 1.04, 0.045, 0.04, 0.015],
  ]);
  P.cyl(0.11, 0.04, 0, 1.045, 0.36, "chrome", -0.25);
  P.cyl(0.09, 0.01, 0, 1.066, 0.365, "rim", -0.25);
  // scooped seat, pillion pad
  P.loft("dark", [
    [-0.5, 0.64, 0.8, 0.12, 0.13, 0.05],
    [-0.28, 0.6, 0.72, 0.18, 0.18, 0.06],
    [-0.02, 0.66, 0.8, 0.12, 0.1, 0.05],
  ]);
  P.loft("dark", [
    [-0.82, 0.72, 0.8, 0.09, 0.09, 0.03],
    [-0.52, 0.72, 0.81, 0.11, 0.11, 0.04],
  ]);
  // V-twin: crankcase, two finned barrels in a V, heads, rocker covers,
  // pushrod tubes, air cleaner (right), primary cover (left)
  P.loft("rim", [
    [-0.2, 0.22, 0.48, 0.12, 0.13, 0.06],
    [0.28, 0.22, 0.48, 0.12, 0.13, 0.06],
  ]);
  const cyl = (a, b) => {
    P.strut("dark", a, b, 0.17);
    if (!LO) fins(P, "rim", a, b, 0.24, 7);
    const h = lerp3(a, b, 1.25);
    P.strut("rim", b, h, 0.22, 0.24);
    P.strut("chrome", h, lerp3(a, b, 1.4), 0.18, 0.2);
  };
  cyl([0, 0.46, 0.18], [0, 0.72, 0.34]);
  cyl([0, 0.46, 0.0], [0, 0.72, -0.16]);
  for (const sd of [-1, 1]) P.strut("chrome", [sd * 0.05, 0.45, 0.1], [sd * 0.06, 0.78, sd > 0 ? 0.36 : -0.18], 0.02);
  P.cyl(0.24, 0.07, 0.17, 0.62, 0.1, "chrome", 0, Math.PI / 2);
  P.cyl(0.14, 0.075, 0.175, 0.62, 0.1, "body", 0, Math.PI / 2);
  P.loft("chrome", [
    [-0.42, 0.24, 0.46, 0.05, 0.05, 0.08, -0.17],
    [0.02, 0.24, 0.5, 0.05, 0.05, 0.1, -0.17],
  ]);
  P.strut("dark", [-0.16, 0.3, -0.4], [-0.12, ry, rz], 0.05);
  // staggered shotgun pipes on the right
  pipe(P, "chrome", [[0.08, 0.82, 0.4], [0.17, 0.5, 0.5], [0.22, 0.3, 0.25], [0.24, 0.3, -0.45]], 0.065);
  pipe(P, "chrome", [[0.08, 0.8, -0.22], [0.2, 0.46, -0.24], [0.24, 0.45, -0.45]], 0.065);
  P.strut("chrome", [0.24, 0.3, -0.45], [0.25, 0.31, -1.05], 0.09);
  P.strut("chrome", [0.24, 0.45, -0.45], [0.25, 0.46, -1.08], 0.09);
  for (const y of [0.31, 0.46]) P.cyl(0.07, 0.01, 0.25, y, y < 0.4 ? -1.055 : -1.085, "dark", Math.PI / 2);
  // floorboards, saddlebags, tail light, plate
  for (const sd of [-1, 1]) {
    P.box(0.13, 0.03, 0.3, sd * 0.27, 0.3, 0.32, "dark");
    P.strut("chrome", [sd * 0.1, 0.27, 0.3], [sd * 0.22, 0.29, 0.32], 0.02);
    P.loft("accent", [
      [-0.98, 0.48, 0.76, 0.075, 0.075, 0.07, sd * 0.29],
      [-0.5, 0.48, 0.78, 0.075, 0.075, 0.08, sd * 0.29],
    ]);
    P.box(0.02, 0.12, 0.04, sd * 0.37, 0.68, -0.62, "chrome");
    P.box(0.02, 0.12, 0.04, sd * 0.37, 0.68, -0.86, "chrome");
  }
  P.box(0.15, 0.06, 0.05, 0, 0.76, -1.16, "tail");
  plateAndSignals(P, 0.6, -1.18, 0.15);
}

// Scooter: small wheels, a curved leg shield with a horn cover, a flat
// floor, a bulbous rear body over the engine, a long seat, a headlight in
// the handlebar cover, a rear rack and the exhaust low on the right.
function scooterParts(P) {
  const fz = 0.6,
    rz = -0.55,
    wy = 0.22;
  for (const z of [rz, fz]) P.wheel(0.44, 0.11, 0, wy, z, { both: true, profile: 0.26, rimMat: "rim", spokes: 5 });
  disc(P, 1, 0.065, wy, fz, 0.19);
  P.fender(0.26, 0.13, 0, wy, fz, Math.PI * 0.35, Math.PI * 0.42, "body");
  // front link fork and the steering column
  for (const sd of [-1, 1]) P.strut("dark", [sd * 0.07, wy, fz], [sd * 0.06, 0.52, 0.5], 0.045);
  P.strut("dark", [0, 0.5, 0.5], [0, 1.0, 0.42], 0.06);
  // leg shield and horn cover, floor, belly
  P.loft("body", [
    [0.34, 0.3, 1.0, 0.18, 0.2, 0.08],
    [0.46, 0.3, 0.9, 0.17, 0.15, 0.09],
    [0.55, 0.46, 0.78, 0.08, 0.06, 0.04],
  ]);
  P.box(0.1, 0.13, 0.04, 0, 0.72, 0.58, "accent", -0.25);
  P.box(0.34, 0.04, 0.48, 0, 0.3, 0.08, "dark");
  for (let k = 0; k < 4; k++) P.box(0.3, 0.006, 0.02, 0, 0.323, -0.08 + k * 0.1, "rim");
  P.loft("body", [
    [-0.18, 0.16, 0.29, 0.13, 0.17, 0.04],
    [0.36, 0.16, 0.29, 0.14, 0.17, 0.04],
  ]);
  // rear body, side trim, seat, rack, tail light
  P.loft("body", [
    [-0.9, 0.48, 0.62, 0.06, 0.06, 0.05],
    [-0.65, 0.3, 0.74, 0.19, 0.19, 0.12],
    [-0.3, 0.27, 0.75, 0.21, 0.2, 0.12],
    [-0.08, 0.28, 0.68, 0.16, 0.16, 0.08],
  ]);
  for (const sd of [-1, 1]) {
    P.strut("accent", [sd * 0.21, 0.5, -0.12], [sd * 0.2, 0.52, -0.7], 0.012, 0.03);
    for (let k = 0; k < 3; k++) P.box(0.01, 0.025, 0.12, sd * 0.215, 0.4 + k * 0.045, -0.42, "dark");
  }
  P.loft("dark", [
    [-0.74, 0.73, 0.82, 0.1, 0.1, 0.04],
    [-0.4, 0.74, 0.84, 0.15, 0.15, 0.05],
    [-0.1, 0.72, 0.82, 0.14, 0.14, 0.05],
  ]);
  for (const sd of [-1, 1]) P.strut("chrome", [sd * 0.1, 0.8, -0.74], [sd * 0.1, 0.8, -0.98], 0.02);
  P.strut("chrome", [-0.1, 0.8, -0.98], [0.1, 0.8, -0.98], 0.02);
  P.strut("chrome", [-0.1, 0.8, -0.86], [0.1, 0.8, -0.86], 0.015);
  P.box(0.14, 0.05, 0.04, 0, 0.6, -0.92, "tail");
  plateAndSignals(P, 0.45, -0.9, 0.12);
  // handlebar cover with the headlight and speedo, bars
  P.loft("body", [
    [0.3, 0.93, 1.05, 0.12, 0.1, 0.04],
    [0.52, 0.94, 1.04, 0.14, 0.1, 0.05],
  ]);
  P.cyl(0.13, 0.012, 0, 0.99, 0.53, "light", Math.PI / 2);
  P.torus(0.135, 0.016, 0, 0.99, 0.528, "chrome", Math.PI / 2);
  P.box(0.12, 0.012, 0.08, 0, 1.055, 0.38, "glass", -0.25);
  for (const sd of [-1, 1]) {
    P.strut("body", [sd * 0.12, 0.99, 0.42], [sd * 0.24, 0.99, 0.4], 0.04);
    barEnd(P, sd, 0.32, 0.99, 0.4);
    P.sphere(0.05, sd * 0.13, 0.96, 0.52, "amber", 1.5, 1, 1);
  }
  // engine and swingarm unit, exhaust
  P.loft("dark", [
    [-0.62, 0.16, 0.34, 0.06, 0.06, 0.04, -0.1],
    [-0.1, 0.16, 0.36, 0.07, 0.07, 0.05, -0.1],
  ]);
  pipe(P, "chrome", [[0.0, 0.2, 0.0], [0.13, 0.22, -0.2], [0.16, 0.3, -0.42]], 0.045);
  P.strut("chrome", [0.16, 0.3, -0.4], [0.17, 0.38, -0.74], 0.09);
  P.cyl(0.07, 0.02, 0.17, 0.384, -0.75, "dark", Math.PI / 2 - 0.25);
}

// Dirt bike: tall long-travel forks, big wire wheels with knobbly tyres, a
// high beak fender, a front number plate, wide bars with a crossbar pad,
// radiator shrouds, a long flat seat, a single-cylinder motor with a skid
// plate, a high pipe tucked up under the tail and a long swingarm.
function dirtbikeParts(P) {
  const fz = 0.75,
    rz = -0.7,
    wy = 0.36;
  wireWheel(P, 0.74, 0.11, wy, fz, { knobs: true, profile: 0.2, rim: "dark", hub: "rim", spokeMat: "chrome" });
  wireWheel(P, 0.72, 0.15, wy, rz, { knobs: true, profile: 0.22, rim: "dark", hub: "rim", spokeMat: "chrome" });
  disc(P, 1, 0.07, wy, fz, 0.26, "accent");
  disc(P, -1, 0.07, wy, rz, 0.2);
  // forks: chunky lower legs, chrome uppers, clamps
  const top = [0.48, 1.13],
    mid = [fz - 0.13, wy + 0.4];
  for (const sd of [-1, 1]) {
    P.strut("dark", [sd * 0.09, wy, fz], [sd * 0.09, mid[1], mid[0]], 0.068);
    P.strut("chrome", [sd * 0.09, mid[1], mid[0]], [sd * 0.09, top[1], top[0]], 0.05);
    P.strut("body", [sd * 0.13, wy + 0.04, fz + 0.03], [sd * 0.13, wy + 0.3, fz - 0.06], 0.012, 0.06); // fork guards
  }
  P.box(0.3, 0.05, 0.11, 0, 0.98, 0.535, "rim", -0.3);
  P.box(0.3, 0.05, 0.1, 0, 1.13, 0.48, "rim", -0.3);
  // high beak fender, front plate with a small light, bars
  P.loft("body", [
    [0.38, 0.95, 0.99, 0.07, 0.08, 0.02],
    [0.72, 0.96, 1.0, 0.1, 0.1, 0.02],
    [1.02, 0.88, 0.92, 0.06, 0.06, 0.015],
  ]);
  P.box(0.26, 0.24, 0.02, 0, 1.1, 0.6, "rim", -0.4);
  P.box(0.27, 0.03, 0.025, 0, 1.235, 0.553, "accent", -0.4);
  P.box(0.08, 0.05, 0.03, 0, 1.03, 0.635, "light", -0.4);
  P.strut("dark", [-0.4, 1.25, 0.42], [0.4, 1.25, 0.42], 0.028);
  P.box(0.2, 0.05, 0.06, 0, 1.27, 0.43, "accent");
  for (const sd of [-1, 1]) {
    P.strut("dark", [sd * 0.06, 1.13, 0.48], [sd * 0.07, 1.25, 0.43], 0.03);
    barEnd(P, sd, 0.42, 1.25, 0.42, false);
    P.box(0.05, 0.03, 0.16, sd * 0.4, 1.24, 0.5, "accent"); // hand guards
  }
  // frame, radiator shrouds, tank, long flat seat, side panels, rear fender
  P.strut("dark", [0, 0.98, 0.54], [0, 1.13, 0.48], 0.07);
  P.strut("rim", [0, 0.99, 0.5], [0, 0.32, 0.3], 0.05);
  for (const sd of [-1, 1]) {
    P.strut("rim", [sd * 0.04, 1.05, 0.48], [sd * 0.1, 0.9, -0.12], 0.035);
    P.strut("rim", [sd * 0.1, 0.9, -0.12], [sd * 0.1, 0.42, -0.06], 0.035);
    P.strut("rim", [sd * 0.08, 0.3, 0.3], [sd * 0.1, 0.42, -0.06], 0.03);
    P.strut("dark", [sd * 0.1, 0.92, -0.14], [sd * 0.08, 0.98, -0.75], 0.025);
    P.box(0.03, 0.18, 0.12, sd * 0.12, 0.7, 0.3, "dark", -0.2); // radiators
    P.strut("body", [sd * 0.155, 1.0, 0.38], [sd * 0.18, 0.76, 0.14], 0.018, 0.17); // shrouds
    P.strut("accent", [sd * 0.168, 0.95, 0.33], [sd * 0.188, 0.8, 0.18], 0.012, 0.06);
    P.strut("body", [sd * 0.12, 0.92, -0.18], [sd * 0.11, 0.88, -0.58], 0.02, 0.15);
    P.strut("accent", [sd * 0.13, 0.86, -0.24], [sd * 0.12, 0.83, -0.5], 0.01, 0.05);
  }
  P.loft("body", [
    [-0.02, 0.9, 1.04, 0.1, 0.1, 0.05],
    [0.3, 0.92, 1.06, 0.12, 0.1, 0.05],
  ]);
  P.loft("dark", [
    [-0.72, 0.96, 1.05, 0.08, 0.08, 0.03],
    [-0.2, 0.98, 1.07, 0.11, 0.11, 0.04],
    [0.22, 1.02, 1.09, 0.08, 0.08, 0.03],
  ]);
  P.loft("body", [
    [-1.08, 1.0, 1.03, 0.05, 0.05, 0.01],
    [-0.6, 0.95, 1.0, 0.11, 0.11, 0.02],
  ]);
  P.box(0.08, 0.03, 0.03, 0, 0.98, -0.96, "tail");
  // single-cylinder motor, skid plate, high pipe
  P.loft("dark", [
    [-0.1, 0.26, 0.52, 0.11, 0.12, 0.05],
    [0.22, 0.26, 0.52, 0.11, 0.12, 0.05],
  ]);
  const c0 = [0, 0.52, 0.14],
    c1 = [0, 0.76, 0.24];
  P.strut("rim", c0, c1, 0.17);
  if (!LO) fins(P, "rim", c0, c1, 0.23, 5);
  P.strut("dark", c1, [0, 0.84, 0.275], 0.2, 0.18);
  P.cyl(0.18, 0.04, 0.12, 0.38, 0.05, "rim", 0, Math.PI / 2);
  P.box(0.2, 0.03, 0.46, 0, 0.23, 0.08, "rim", 0.08);
  pipe(P, "chrome", [[0.03, 0.74, 0.32], [0.12, 0.6, 0.4], [0.16, 0.44, 0.24], [0.16, 0.5, -0.12], [0.16, 0.74, -0.34]], 0.045);
  P.strut("rim", [0.16, 0.74, -0.32], [0.16, 0.93, -0.86], 0.11);
  P.cyl(0.08, 0.03, 0.16, 0.935, -0.875, "dark", Math.PI / 2 - 0.33);
  // long swingarm, linkage shock, chain, pegs
  for (const sd of [-1, 1]) {
    P.strut("rim", [sd * 0.1, 0.45, -0.06], [sd * 0.09, wy, rz], 0.045, 0.075);
    P.cyl(0.03, 0.1, sd * 0.17, 0.44, -0.12, "dark", 0, Math.PI / 2);
  }
  P.strut("chrome", [0, 0.4, -0.22], [0, 0.92, -0.08], 0.032);
  P.strut("accent", [0, 0.5, -0.2], [0, 0.86, -0.1], 0.06);
  chain(P, [0.42, -0.04], [wy, rz], 0.12);
}

// ---- riders (the people on traffic bikes)
// Built in the pose each kind of bike puts you in: sat on its seat, hands
// on its grips, feet on its pegs (or its floor / floorboards). Joints are
// found from those points (two-bone: hip → knee → foot, shoulder → elbow →
// hand), so one body fits every bike. g: { hip: [y, z], grip: [y, z, x],
// peg: [y, z, x], lean } in the bike's own coordinates.
export const RIDE = {
  bike: { hip: [0.99, -0.34], grip: [1.075, 0.38, 0.33], peg: [0.42, -0.2, 0.2], lean: 0.54 },
  superbike: { hip: [1.04, -0.36], grip: [0.92, 0.42, 0.3], peg: [0.5, -0.36, 0.19], lean: 1.0 },
  wraith: { hip: [0.98, -0.4], grip: [0.99, 0.42, 0.33], peg: [0.46, -0.36, 0.22], lean: 0.9 },
  cruiser: { hip: [0.8, -0.27], grip: [1.19, 0.3, 0.43], peg: [0.33, 0.33, 0.27], lean: 0.1 },
  scooter: { hip: [0.92, -0.15], grip: [0.99, 0.4, 0.32], peg: [0.34, 0.14, 0.14], lean: 0.32 },
  dirtbike: { hip: [1.14, -0.2], grip: [1.25, 0.42, 0.4], peg: [0.46, -0.12, 0.17], lean: 0.45 },
  snowmobile: { hip: [1.0, -0.42], grip: [1.0, 0.0, 0.42], peg: [0.36, -0.2, 0.36], lean: 0.22 },
};
// (the player sits each bike the same way: see enterVehicle / gripBars in main.js)
for (const k in RIDE) SPECS[k].ride = RIDE[k];
const sub3 = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len3 = (a) => Math.hypot(a[0], a[1], a[2]);
// The middle joint of a two-bone limb from a to b (lengths l1, l2), bending
// toward dir.
function joint(a, b, l1, l2, dir) {
  const v = sub3(b, a),
    d = Math.min(len3(v), l1 + l2 - 0.002),
    u = v.map((c) => c / (len3(v) || 1));
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d),
    h = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  const dot = dir[0] * u[0] + dir[1] * u[1] + dir[2] * u[2];
  const p = [dir[0] - u[0] * dot, dir[1] - u[1] * dot, dir[2] - u[2] * dot],
    pl = len3(p) || 1;
  return [0, 1, 2].map((k) => a[k] + u[k] * along + (p[k] / pl) * h);
}
function riderParts(g) {
  return (P) => {
    const [hy, hz] = g.hip,
      ld = [0, Math.cos(g.lean), Math.sin(g.lean)],
      at = (o, t) => [o[0] + ld[0] * t, o[1] + ld[1] * t, o[2] + ld[2] * t];
    const hip = [0, hy, hz],
      neck = at(hip, 0.56),
      head = [0, neck[1] + 0.15, neck[2] + 0.05];
    if (LO > 1) {
      // far away: just a jacket and legs
      P.strut("body", at(hip, 0.04), at(hip, 0.7), 0.38, 0.24);
      P.box(0.3, 0.3, 0.6, 0, (hy + g.peg[0]) / 2, (hz + g.peg[1]) / 2, "pants");
      return;
    }
    P.box(0.33, 0.17, 0.26, 0, hy, hz, "pants");
    P.strut("body", at(hip, 0.03), neck, 0.38, 0.23);
    P.strut("body", at(hip, 0.36), at(hip, 0.5), 0.42, 0.25); // (shoulders)
    P.cyl(0.1, 0.1, 0, neck[1] + 0.03, neck[2] + 0.01, "skin");
    P.sphere(0.27, head[0], head[1], head[2], "accent", 1, 1.02, 1.1);
    P.sphere(0.22, 0, head[1] - 0.005, head[2] + 0.055, "glass", 0.92, 0.55, 0.95);
    for (const sd of [-1, 1]) {
      const sh = [sd * 0.19, ...at(hip, 0.47).slice(1)],
        hand = [sd * g.grip[2], g.grip[0], g.grip[1]],
        el = joint(sh, hand, 0.31, 0.3, [sd * 0.6, -0.6, -0.1]);
      P.strut("body", sh, el, 0.11);
      P.sphere(0.11, el[0], el[1], el[2], "body");
      P.strut("body", el, hand, 0.095);
      P.sphere(0.1, hand[0], hand[1], hand[2], "dark", 1, 0.9, 1.2);
      const hp = [sd * 0.11, hy, hz],
        foot = [sd * g.peg[2], g.peg[0] + 0.07, g.peg[1]],
        kn = joint(hp, foot, 0.46, 0.46, [sd * 0.25, 0.6, 1]);
      P.strut("pants", hp, kn, 0.155);
      P.sphere(0.14, kn[0], kn[1], kn[2], "pants");
      P.strut("pants", kn, foot, 0.12);
      P.box(0.11, 0.12, 0.27, foot[0], foot[1] - 0.04, foot[2] + 0.06, "dark");
    }
  };
}
// Rider outfits: jacket, helmet, trousers, skin.
const OUTFITS = [
  ["#1b1c1f", "#e9e9e6", "#24262c", "#c08462"],
  ["#4a1c1e", "#151618", "#2b3a55", "#e0b08c"],
  ["#2a3a4e", "#8f9194", "#2a2b30", "#8d5a3c"],
  ["#3c4430", "#5a2422", "#3a352e", "#e0b08c"],
  ["#8a7d64", "#2a3a52", "#23252b", "#5c3a26"],
];
const riderTpls = {};
let riderN = 0;
// A rider template for this kind of bike (outfits taken in turn).
function riderTemplate(kind, outfit = null, idx = -1) {
  const o = outfit ? "o" + outfit.join("").replace(/#/g, "") : idx >= 0 ? idx : riderN++ % OUTFITS.length,
    key = kind + o;
  if (!riderTpls[key]) {
    const [jacket, helmet, pants, skin] = outfit || OUTFITS[o];
    const M = {
      body: litMat("riderJacket" + o, hex(jacket), 0.25),
      accent: litMat("riderHelmet" + o, hex(helmet), 0.7),
      pants: litMat("riderPants" + o, hex(pants), 0.08),
      skin: litMat("riderSkin" + o, hex(skin), 0.15),
      dark: darkM,
      glass: glassM,
    };
    const parts = riderParts(RIDE[kind] || RIDE.bike);
    const t = build("rider_" + key, M, parts, false);
    t.addLODLevel(LOD_NEAR, build("rider_" + key + "Lo", M, parts, false, 1));
    t.addLODLevel(LOD_MID, build("rider_" + key + "Lo2", M, parts, false, 2));
    riderTpls[key] = { tpl: t, look: outfit || OUTFITS[o] };
  }
  return riderTpls[key];
}

// Build every rider a bike can be given at load: done lazily, the first
// bike of a kind with a new outfit (a bag snatcher, a police bike, a night
// courier) built three meshes mid-drive, a ~170 ms freeze. extra: outfits
// other modules hand to spawnOnRoad, as [kind, outfit].
export function prewarmRiders(extra = []) {
  const kinds = new Set();
  for (const k in SPECS) if (SPECS[k].kind === "bike" && RIDE[k] && !SPECS[k].unique) kinds.add(k);
  for (const k of kinds) for (let i = 0; i < OUTFITS.length; i++) riderTemplate(k, null, i);
  if (POLICE.bike) riderTemplate(POLICE.bike.specKey, POLICE.bike.riderLook);
  for (const [k, o] of extra) if (RIDE[k]) riderTemplate(k, o);
}

// Every model's burnt wreck made at load (cheap: they share the model's
// geometry), and the burnt materials' shaders compiled for instances: the
// first wreck used to compile them mid-game.
export function prewarmWrecks() {
  const seen = new Set();
  for (const pool of Object.values(T))
    for (const t of Array.isArray(pool) ? pool : Object.values(pool || {})) {
      if (!t || !t.buildBurnt || !t.burnKey || seen.has(t.burnKey)) continue;
      seen.add(t.burnKey);
      if (!burntCache[t.burnKey]) burntCache[t.burnKey] = t.buildBurnt();
    }
  for (const P of [POLICE.car, POLICE.bike, POLICE.tank]) if (P && !burntCache[P.burnKey]) burntCache[P.burnKey] = P.buildBurnt();
  const any = Object.values(burntCache)[0];
  if (any) for (const m of [burntM, burntGlassM, tyreM]) if (m && m.forceCompilation) m.forceCompilation(any, undefined, { useInstances: true });
}

// Pools (weighted by repetition).
const T = {
  cityTraffic: [],
  parisTraffic: [],
  londonTraffic: [],
  cityParked: [],
  parisParked: [],
  londonParked: [],
  bikes: [],
  start: {},
};

// ---- the police (police.js drives them): a black-and-white patrol car with a
// light bar, and a white patrol bike with a pair of lamps over the tail. The
// lamps on the models are dim lenses; a unit on a chase gets a "beacon" — the
// same lamps, lit — parented on top, so a parked / patrolling one stays dark.
// All the lit beacons share two materials, flashed together by police.js.
const COP_RIDER = ["#1a2747", "#f2f2ee", "#151c2e", "#c08462"];
const policeCarParts = () =>
  sedanParts({
    extra(P, k) {
      // light bar
      P.box(0.68, 0.05, 0.26, 0, k.rY + 0.045, -0.3, "dark");
      P.box(0.3, 0.08, 0.22, -0.16, k.rY + 0.11, -0.3, "red");
      P.box(0.3, 0.08, 0.22, 0.16, k.rY + 0.11, -0.3, "blue");
      // black doors, a push bar on the nose, a spotlight by the mirror
      for (const s of [-1, 1]) {
        P.pad("dark", 0.06, 0.4, 0.16, s * 0.4, 0.55, k.h2 + 0.01, 0.02);
      }
      k.flank("dark", -0.8, 0.83, 0.38, 0.76, 0.005);
      P.box(1.0, 0.07, 0.07, 0, 0.7, k.h2 + 0.05, "dark");
      P.box(1.0, 0.07, 0.07, 0, 0.44, k.h2 + 0.05, "dark");
      P.cyl(0.1, 0.12, -(k.W - 0.02), 1.05, 0.5, "chrome", Math.PI / 2);
    },
  });
const BIKE_LAMPS = (P, r, b) => {
  P.box(0.3, 0.03, 0.1, 0, 0.98, -0.88, "dark");
  P.box(0.075, 0.065, 0.065, -0.11, 1.03, -0.88, r);
  P.box(0.075, 0.065, 0.065, 0.11, 1.03, -0.88, b);
};
const policeBikeParts = (P) => {
  bikeParts(P);
  BIKE_LAMPS(P, "red", "blue");
};
// The tank: tracks and road wheels under an armoured hull. The turret (with
// the gun, muzzle at TANK_GUN) is a mesh of its own that police.js turns.
export const TANK_GUN = { y: 1.92, z: 4.6, ring: -0.2 };
const tankHull = (P) => {
  for (const s of [-1, 1]) {
    P.loft("tyre", [[-3.05, 0.35, 0.95, 0.27, 0.27, 0.05, s * 1.3], [-2.6, 0.04, 1.02, 0.29, 0.29, 0.05, s * 1.3], [2.5, 0.04, 1.02, 0.29, 0.29, 0.05, s * 1.3], [3.1, 0.42, 0.95, 0.27, 0.27, 0.05, s * 1.3]]);
    for (let i = 0; i < 6; i++) P.cyl(0.72, 0.1, s * 1.6, 0.42, -2.1 + i * 0.84, "dark", 0, Math.PI / 2, 14);
    for (let i = 0; i < 6; i++) P.cyl(0.26, 0.14, s * 1.61, 0.42, -2.1 + i * 0.84, "rim", 0, Math.PI / 2, 8);
    P.box(0.66, 0.06, 6.1, s * 1.3, 1.07, 0, "body"); // mudguards
    P.box(0.05, 0.4, 5.4, s * 1.63, 0.9, 0, "accent"); // side skirts
    P.box(0.2, 0.12, 0.05, s * 1.05, 1.02, 3.05, "light");
    P.box(0.16, 0.1, 0.05, s * 1.05, 1.02, -3.08, "tail");
    P.cyl(0.22, 0.8, s * 0.7, 1.05, -2.95, "dark", 0, Math.PI / 2, 8); // exhausts
  }
  P.loft("body", [[-3.05, 0.5, 1.25, 0.95, 0.95, 0.05], [-2.4, 0.4, 1.38, 1.02, 1.35, 0.06], [1.5, 0.4, 1.38, 1.02, 1.35, 0.06], [2.95, 0.62, 0.92, 1.0, 1.05, 0.05]]);
  P.box(1.5, 0.05, 1.1, 0, 1.4, -2.2, "dark"); // engine grille
  P.box(0.5, 0.06, 0.42, -0.5, 1.33, 1.65, "accent"); // driver's hatch
};
const tankTurret = (P, dy = 0, dz = 0) => {
  P.loft("body", [[dz - 1.45, dy + 0.1, dy + 0.62, 0.8, 0.7, 0.06], [dz - 0.9, dy, dy + 0.72, 1.1, 0.9, 0.08], [dz + 0.6, dy, dy + 0.72, 1.1, 0.85, 0.08], [dz + 1.45, dy + 0.12, dy + 0.55, 0.55, 0.45, 0.06]]);
  P.cyl(0.36, 0.5, 0, dy + 0.38, dz + 1.55, "accent", Math.PI / 2, 0, 12); // mantlet
  P.cyl(0.17, 3.1, 0, dy + 0.38, dz + 3.1, "body", Math.PI / 2, 0, 12); // the gun
  P.cyl(0.25, 0.4, 0, dy + 0.38, dz + 4.6, "dark", Math.PI / 2, 0, 12);
  P.cyl(0.62, 0.16, 0.42, dy + 0.78, dz - 0.35, "accent", 0, 0, 12); // hatch
  P.box(0.34, 0.2, 0.26, -0.5, dy + 0.8, dz + 0.35, "glass"); // sight
  P.box(1.5, 0.34, 0.4, 0, dy + 0.35, dz - 1.6, "dark"); // stowage
  P.cyl(0.03, 1.5, -0.7, dy + 1.4, dz - 1.0, "dark", 0, 0, 5); // aerial
};
const POLICE = {};
export const policeKit = () => POLICE;
function initPoliceTemplates() {
  const lens = (n, c) => flatMat(n, hex(c), 1);
  const lenses = { red: lens("polRedLens", "#4a0c0c"), blue: lens("polBlueLens", "#0c1a4a") };
  const polModel = (specKey, name, colors, partsFn) => {
    const M = { ...mats(name, colors), ...lenses };
    const t = build(name, M, partsFn, true);
    t.addLODLevel(LOD_NEAR, build(name + "Lo", M, partsFn, false, 1));
    t.addLODLevel(LOD_MID, build(name + "Lo2", M, partsFn, false, 2));
    t.specKey = specKey;
    t.burnKey = specKey + ":" + name;
    t.buildBurnt = () => burntCopy(t, M, mats(name, colors, true), name + "Burnt", partsFn);
    return t;
  };
  POLICE.car = polModel("car", "policeCar", { body: "#eeeeea" }, policeCarParts());
  POLICE.bike = polModel("bike", "policeBike", { body: "#f0f0ec", accent: "#1b2a55" }, policeBikeParts);
  POLICE.bike.riderLook = COP_RIDER;
  {
    const M = mats("policeTank", { body: "#3c4636", accent: "#2f382b" });
    // (matt paint: not a showroom shine)
    for (const k of ["body", "accent"]) M[k] = litMat("tank_" + k, hex(k === "body" ? "#46513f" : "#353e30"), 0.08);
    const t = build("policeTank", M, tankHull, true);
    t.addLODLevel(LOD_NEAR, build("policeTankLo", M, tankHull, false, 1));
    t.addLODLevel(LOD_MID, build("policeTankLo2", M, tankHull, false, 2));
    t.specKey = "tank";
    t.burnKey = "tank:policeTank";
    // (burnt out: the turret knocked askew)
    t.buildBurnt = () => build("policeTankBurnt", mats("policeTankB", {}, true), (P) => { tankHull(P); tankTurret(P, 1.42, TANK_GUN.ring); }, false);
    POLICE.tank = t;
    POLICE.turret = build("policeTankTurret", M, tankTurret, false);
    POLICE.turret.addLODLevel(LOD_MID, build("policeTankTurretLo", M, tankTurret, false, 1));
  }
  // the lit lamps (flashed by police.js)
  POLICE.red = flatMat("polRedLit", hex("#ff2a2a"), 1);
  POLICE.blue = flatMat("polBlueLit", hex("#2a5cff"), 1);
  const lit = { red: POLICE.red, blue: POLICE.blue };
  POLICE.carBeacon = build("policeCarBeacon", lit, (P) => {
    P.box(0.31, 0.085, 0.23, -0.16, SEDAN.roofY + 0.11, -0.3, "red");
    P.box(0.31, 0.085, 0.23, 0.16, SEDAN.roofY + 0.11, -0.3, "blue");
  }, true);
  POLICE.bikeBeacon = build("policeBikeBeacon", lit, (P) => {
    P.box(0.08, 0.07, 0.07, -0.11, 1.03, -0.88, "red");
    P.box(0.08, 0.07, 0.07, 0.11, 1.03, -0.88, "blue");
  }, true);
}
// A police unit put on the road at distance s along edge e, heading dir
// (+1: a → b). It's a traffic entry like any other (so you can hit it, shoot
// it, take it); police.js steers it through t.ctl.
export function spawnPolice(kind, e, s, dir) {
  const t = spawnOnRoad(kind === "bike" ? POLICE.bike : kind === "tank" ? POLICE.tank : POLICE.car, e, s, dir);
  t.police = kind;
  if (kind === "tank") {
    t.turret = POLICE.turret.createInstance("tankTurret");
    t.turret.parent = t.mesh;
    t.turret.position.set(0, 1.4, TANK_GUN.ring);
  }
  return t;
}
// Any vehicle put on the road (a bike gets a rider: outfit = [jacket, helmet,
// trousers, skin] to choose their clothes). Driven by t.ctl, or as traffic.
export function spawnOnRoad(tpl, e, s, dir, outfit = null) {
  const t = newTraffic(tpl, SPECS[tpl.specKey], e, dir, s);
  t.mult = 1;
  if (SPECS[tpl.specKey].kind === "bike") {
    t.riderOutfit = outfit;
    mountRider(t);
  }
  const [x, z, h] = laneTarget(t);
  t.vx = x;
  t.vz = z;
  t.heading = h;
  settle(t);
  traffic.push(t);
  return t;
}
// Take a traffic entry out of the world for good.
export function dropTraffic(t) {
  const i = traffic.indexOf(t);
  if (i >= 0) traffic.splice(i, 1);
  if (t.rider) t.rider.dispose();
  if (t.beacon) t.beacon.dispose();
  t.mesh.dispose();
  t.gone = true;
}
// A traffic model by its name ("suv0", "scooter3"...): for scripted vehicles.
export function templateNamed(name) {
  for (const pool of [T.cityTraffic, T.parisTraffic, T.londonTraffic, T.cityParked])
    for (const t of pool || []) if (t.name === name) return t;
  return T.cityTraffic[0];
}
// Every model of one kind ("supercar", "superbike"...), from all the pools.
export function templatesOf(specKey) {
  const out = [];
  for (const pool of [T.cityTraffic, T.parisTraffic, T.londonTraffic, T.cityParked, T.parisParked, T.londonParked, T.bikes, T.ktmTraffic])
    for (const t of pool || []) if (t.specKey === specKey && !out.includes(t)) out.push(t);
  return out;
}
export const UNIQUE = {}; // the garage's car and bike: their templates (garage.js)
export function initVehicleTemplates() {
  headM = flatMat("headLightM", hex("#f2efe2"), 1);
  tailM = flatMat("tailLightM", hex("#a81a14"), 1);
  // (close up, a tail lamp is a ribbed lens that catches the light)
  tailM.__near = litMat("tailLensM", hex("#8c0f0f"), 0.7);
  tailM.__near.emissiveColor = hex("#3a0505");
  gloss(tailM.__near, GLOSS.LENS);
  tyreM = litMat("tyreM", hex("#161616"), 0.08);
  chromeM = litMat("chromeM", hex("#a6a9ac"), 0.9);
  chromeM.specularPower = 180;
  gloss(chromeM, GLOSS.METAL);
  rimM = litMat("rimM", hex("#c4c8cd"), 0.8);
  rimM.specularPower = 64;
  gloss(rimM, GLOSS.METAL);
  darkM = litMat("trimDarkM", hex("#1c1d20"), 0.25);
  physical(tyreM, { rough: 0.86 }); // (HIGH: rubber, and grained plastic)
  physical(darkM, { rough: 0.5 });
  glassM = litMat("carGlassM", hex("#14191d"), 0.9); // (tinted: a dark grey, not blue)
  glassM.specularPower = 300;
  gloss(glassM, GLOSS.GLASS);
  plateM = litMat("plateM", hex("#e9e7dc"), 0.1);
  plateM.diffuseTexture = canvasTex("plateT", 256, (g, w, h) => {
    g.fillStyle = "#f4f3ee";
    g.fillRect(0, 0, w, h);
    g.strokeStyle = "#2a3a52";
    g.lineWidth = 3;
    g.strokeRect(5, 5, w - 10, h - 10);
    g.textAlign = "center";
    g.fillStyle = "#2f6a4a";
    g.font = "bold 14px Arial";
    g.fillText("SAINT-CLAIR", w / 2, 21);
    g.fillStyle = "#1c2a40";
    g.font = "bold 48px 'Arial Narrow', Arial";
    g.textBaseline = "middle";
    g.fillText("SC7 \u00b7 48M", w / 2, h * 0.61);
  }, true, 84);
  amberM = flatMat("amberLightM", hex("#ff9a1f"), 1);
  burntM = litMat("burntM", hex("#1b1817"));
  burntGlassM = litMat("burntGlassM", hex("#0a0a0a"));

  const sedan = sedanParts(),
    hatch = hatchParts(),
    suv = suvParts(),
    van = vanParts(),
    sup = supercarParts();
  const taxi = model("car", "taxi", { body: "#c08a1c" }, taxiParts());
  const sedans = ["#131518", "#1b2735", "#d4d5d2", "#82878c", "#3a1518"].map(
    (c, i) => model("car", "sedan" + i, { body: c }, sedan),
  );
  const hatches = ["#d9d9d5", "#3f444a", "#566a7c", "#8f8778", "#24323f"].map(
    (c, i) => model("car", "hatch" + i, { body: c }, hatch),
  );
  const suvs = ["#121315", "#d6d7d4", "#3f443b", "#4c3f34", "#28343f"].map(
    (c, i) => model("suv", "suv" + i, { body: c }, suv),
  );
  const vans = [
    ["#dcdcd8", "#2b4a6e"],
    ["#8b9095", "#1d1f22"],
    ["#26392f", "#c9c9c2"],
    ["#dcdcd8", "#6b2824"],
  ].map(([b, a], i) => model("van", "van" + i, { body: b, accent: a }, van));
  const trucks = [
    ["#6e2420", "#d6d6d1"],
    ["#233c5e", "#d3cfc4"],
    ["#d9d9d5", "#33543f"],
  ].map(([b, a], i) =>
    model("truck", "truck" + i, { body: b, accent: a }, truckParts),
  );
  const cityBus = model(
    "bus",
    "busCity",
    { body: "#e9ecef", accent: "#1d5fa8" },
    busParts,
  );
  const parisBus = model(
    "bus",
    "busParis",
    { body: "#2a5a44", accent: "#dfe2e2" },
    busParts,
  );
  const cab = model("suv", "blackCab", { body: "#141517" }, cabParts());
  const decker = model(
    "decker",
    "deckerRed",
    { body: "#9c1220", accent: "#d9d2bd" },
    deckerParts,
  );
  const supers = [
    ["#33373c", "#0e0e0f"],
    ["#520f12", "#0e0e0f"],
    ["#5f3a26", "#0e0e0f"],
    ["#162a42", "#0e0e0f"],
    ["#1b3a2c", "#0e0e0f"],
  ].map(([b, a], i) =>
    model("supercar", "supercar" + i, { body: b, accent: a }, sup),
  );
  // (body, accent: the frame / stripes / rim pinstripes)
  const bikes = [
    ["#4a1416", "#8e8f8c"],
    ["#1a2a40", "#75787b"],
    ["#1b1c1f", "#5a1c18"],
    ["#4e4a42", "#1c1c1e"],
  ].map(([b, a], i) => model("bike", "bike" + i, { body: b, accent: a }, bikeParts));
  // (accent: the saddlebags' leather)
  const cruisers = [
    ["#111214", "#3a2618"],
    ["#3e1013", "#2a1c14"],
    ["#a59f92", "#4a3220"],
    ["#1b2a22", "#3a2618"],
  ].map(([b, a], i) => model("cruiser", "cruiser" + i, { body: b, accent: a }, cruiserParts));
  const scooters = [
    ["#5f7269", "#b5b1a5"],
    ["#b9b5aa", "#4a3a30"],
    ["#541d1a", "#b5b1a5"],
    ["#2a2b2d", "#1b1b1b"],
    ["#2b3c4e", "#b5b1a5"],
  ].map(([b, a], i) => model("scooter", "scooter" + i, { body: b, accent: a }, scooterParts));
  const dirtbikes = [
    ["#7a3a18", "#1b1b1b"],
    ["#a9a8a3", "#22344c"],
    ["#26402e", "#111214"],
    ["#b8b8b4", "#5a1c1a"],
  ].map(([b, a], i) => model("dirtbike", "dirtbike" + i, { body: b, accent: a }, dirtbikeParts));
  const superbikes = [
    ["#1d3a30", "#111214"],
    ["#401315", "#8a8c8e"],
    ["#1b3150", "#8a8c8e"],
    ["#b4b5b4", "#4a1a1a"],
  ].map(([b, a], i) =>
    model("superbike", "superbike" + i, { body: b, accent: a }, superbikeParts),
  );

  // (kept out of the pools: nobody else drives one, and they have no wreck)
  UNIQUE.nightjar = model("nightjar", "nightjar", { body: "#1d2024", accent: "#5c3f28" }, (P) => nightjarParts(P, LO));
  UNIQUE.wraith = model("wraith", "wraith", { body: "#1d2024", accent: "#5c3f28" }, (P) => wraithParts(P, LO));

  initPoliceTemplates();
  // (as many places as ever, all of one size: the seeded streets stay the same)
  T.cityTraffic = [
    taxi,
    taxi,
    sedans[1],
    sedans[3],
    sedans[2],
    ...sedans,
    sedans[0],
    suvs[0],
    suvs[1],
    suvs[4],
    vans[0],
    vans[1],
    vans[3],
    trucks[0],
    trucks[1],
    cityBus,
    cityBus,
    supers[0],
    // motorbikes, ridden (see riders)
    bikes[0],
    bikes[1],
    bikes[2],
    superbikes[0],
    superbikes[2],
    cruisers[0],
    cruisers[1],
    scooters[0],
    scooters[3],
    dirtbikes[0],
  ];
  T.parisTraffic = [
    ...hatches,
    ...hatches,
    sedans[0],
    sedans[2],
    suvs[2],
    suvs[1],
    vans[2],
    vans[0],
    trucks[2],
    parisBus,
    scooters[0],
    scooters[1],
    scooters[4],
    bikes[3],
  ];
  T.cityParked = [
    hatches[1],
    ...sedans,
    ...sedans,
    suvs[0],
    suvs[1],
    suvs[3],
    suvs[4],
    vans[0],
    vans[1],
    trucks[1],
    supers[1],
    supers[3],
  ];
  T.parisParked = [
    ...hatches,
    ...hatches,
    sedans[2],
    suvs[2],
    suvs[1],
    vans[2],
    supers[4],
  ];
  T.londonTraffic = [
    cab,
    cab,
    cab,
    cab,
    cab,
    decker,
    decker,
    decker,
    ...hatches,
    sedans[0],
    sedans[1],
    sedans[3],
    vans[0],
    vans[3],
    suvs[1],
    trucks[1],
    scooters[2],
    scooters[1],
    bikes[1],
    cruisers[2],
  ];
  T.londonParked = [
    cab,
    cab,
    ...hatches,
    sedans[0],
    sedans[1],
    sedans[2],
    sedans[4],
    suvs[0],
    suvs[2],
    vans[0],
    vans[1],
    supers[1],
    decker,
  ];
  T.bikes = [...bikes, ...bikes, ...superbikes, ...cruisers, ...scooters, ...dirtbikes];
  // Kathmandu: its narrow lanes are full of scooters and small bikes
  T.ktmTraffic = [
    hatches[1],
    sedans[2],
    sedans[3],
    hatches[0],
    hatches[3],
    suvs[2],
    vans[1],
    ...scooters,
    ...scooters,
    ...scooters,
    bikes[0],
    bikes[1],
    bikes[3],
    dirtbikes[1],
    dirtbikes[2],
    cruisers[3],
  ];
  // the story's own vehicles (missions drive these along the roads)
  T.mission = {
    sedan: sedans[0], grey: sedans[3], suv: suvs[0], van: vans[1],
    truck: trucks[1], supercar: supers[3],
  };
  T.start = {
    supercar: supers[0],
    superbike: superbikes[1],
    bike: bikes[0],
    cruiser: cruisers[1],
    scooter: scooters[0],
    dirtbike: dirtbikes[0],
    suv: suvs[2],
  };
  T.boats = [
    ["#f4f4f0", "#1f5f9a"],
    ["#f4f4f0", "#c0392b"],
    ["#1b2633", "#e9e4d6"],
    ["#f4f4f0", "#2e8b57"],
  ].map(([b, a], i) =>
    model("boat", "boat" + i, { body: b, accent: a }, boatParts),
  );
}

// ---- snowmobile: two skis up front on struts, a rubber track behind, a
// painted hood and side panels, a windscreen, bars, a long seat, a rack
function snowmobileParts(P) {
  for (const s of [-1, 1]) {
    P.box(0.13, 0.04, 1.25, s * 0.5, 0.05, 0.72, "chrome");
    P.box(0.13, 0.04, 0.3, s * 0.5, 0.14, 1.42, "chrome", -0.65);
    P.strut("dark", [s * 0.5, 0.09, 0.7], [s * 0.34, 0.46, 0.55], 0.05);
    P.strut("dark", [s * 0.5, 0.09, 0.85], [s * 0.3, 0.46, 0.8], 0.04);
    P.box(0.16, 0.04, 0.85, s * 0.38, 0.32, -0.35, "dark");
    P.box(0.04, 0.26, 0.95, s * 0.47, 0.5, 0.5, "accent");
  }
  // the track
  P.box(0.56, 0.3, 1.45, 0, 0.2, -0.48, "tyre");
  for (const z of [0.2, -1.18]) P.cyl(0.32, 0.58, 0, 0.2, z, "tyre", 0, Math.PI / 2);
  for (let i = 0; i < 7; i++) P.box(0.58, 0.035, 0.06, 0, 0.36, 0.12 - i * 0.2, "dark");
  // hood, nose to dash
  P.loft("body", [
    [1.22, 0.34, 0.5, 0.2, 0.16, 0.07],
    [0.85, 0.3, 0.74, 0.42, 0.36, 0.12],
    [0.4, 0.3, 0.86, 0.47, 0.42, 0.14],
    [0.05, 0.3, 0.84, 0.44, 0.4, 0.12],
  ]);
  P.box(0.62, 0.34, 0.03, 0, 1.02, 0.2, "glass", -0.55);
  P.box(0.3, 0.08, 0.04, 0, 0.62, 1.02, "light", -0.45);
  // bars and grips
  P.strut("chrome", [-0.4, 1.0, 0.0], [0.4, 1.0, 0.0], 0.03);
  P.strut("dark", [0, 0.84, 0.08], [0, 1.0, 0.0], 0.05);
  for (const s of [-1, 1]) P.cyl(0.05, 0.12, s * 0.42, 1.0, 0, "dark", 0, Math.PI / 2);
  // seat, rack, tail light
  P.loft("dark", [
    [-0.02, 0.66, 0.9, 0.22, 0.2, 0.06],
    [-0.7, 0.66, 0.92, 0.24, 0.22, 0.07],
    [-1.18, 0.66, 0.88, 0.22, 0.2, 0.06],
  ]);
  P.box(0.5, 0.06, 0.06, 0, 0.62, -1.25, "accent");
  P.strut("chrome", [-0.28, 0.7, -1.3], [0.28, 0.7, -1.3], 0.035);
  P.box(0.2, 0.05, 0.03, 0, 0.6, -1.3, "tail");
}
let sledTpls = null;
// A few snowmobiles parked at base camp (spots: [x, z, heading] in world coordinates)
export function spawnSnowmobiles(spots) {
  if (!sledTpls)
    sledTpls = [
      ["#c62828", "#111111"],
      ["#f2c12e", "#1b1b1b"],
      ["#1e5fbf", "#f1f1ee"],
      ["#111214", "#e8742a"],
    ].map(([b, a], i) => model("snowmobile", "snowmobile" + i, { body: b, accent: a }, snowmobileParts));
  return spots.map(([x, z, h], i) => makeVehicle(sledTpls[i % sledTpls.length], x, z, h));
}

// ---------------------------------------------------------------- parked / usable
export function vehicleSolid(v) {
  const c = specOf(v),
    p = v.mesh.position;
  const s = addSolidR(p.x, p.z, v.heading, c.hw, c.hd, p.y, p.y + c.ht);
  s.vehicle = v;
  return s;
}
export function makeVehicle(tpl, x, z, heading, y = terrainH(x, z)) {
  const spec = SPECS[tpl.specKey];
  const mesh = tpl.createInstance(spec.name);
  mesh.position.set(x, y, z);
  mesh.rotation.y = heading;
  mesh.rotation.x = slopePitch(x, z, heading);
  if (rollsWithGround(spec)) mesh.rotation.z = slopeRoll(x, z, heading, spec.hw);
  const v = {
    kind: spec.kind,
    spec,
    tpl,
    mesh,
    heading,
    speed: 0,
    hits: 0,
    wrecked: false,
    lean: 0,
    pitch: mesh.rotation.x,
    roll: mesh.rotation.z,
    solid: null,
  };
  v.solid = vehicleSolid(v);
  mesh.freezeWorldMatrix();
  vehicles.push(v);
  return v;
}
function freeSpot(x, z, r) {
  for (const s of query(x - r, x + r, z - r, z + r))
    if (s.maxY > 0.3 && circleHit(s, x, z, r)) return false;
  return true;
}
function pickEdge(filter) {
  const list = edges.filter(filter);
  const total = list.reduce((a, e) => a + e.len, 0);
  let r = rand() * total;
  for (const e of list) {
    r -= e.len;
    if (r <= 0) return e;
  }
  return list[list.length - 1];
}
export function spawnParked(START) {
  // fast toys parked beside the start, lined up along the promenade
  if (START.parked) {
    for (const v of START.parked)
      makeVehicle(
        T.start[v.key],
        v.x,
        v.z,
        v.h + (SPECS[T.start[v.key].specKey].kind === "bike" ? 0.35 : 0),
      );
  } else {
    makeVehicle(T.start.supercar, START.x, START.z + 6, Math.PI / 2);
    makeVehicle(T.start.suv, START.x - 4, START.z + 10, Math.PI / 2);
    makeVehicle(T.start.superbike, START.x - 1, START.z - 5, Math.PI / 2 + 0.3);
    makeVehicle(T.start.bike, START.x - 2.6, START.z - 5.8, Math.PI / 2 + 0.3);
  }

  const kerbFrom = vehicles.length;
  const parkable = (e) =>
    e.w >= 10 &&
    e.district !== "park" &&
    !["roundabout", "circus", "bridge"].includes(e.kind) &&
    e.len > 40;
  // (none in Kathmandu: its roads are too narrow to park on)
  for (const [district, n] of [
    ["city", 95],
    ["paris", 60],
    ["london", 70],
  ]) {
    const pool =
      district === "city"
        ? T.cityParked
        : district === "london"
          ? T.londonParked
          : T.parisParked;
    let placed = 0;
    for (let tries = 0; tries < n * 6 && placed < n; tries++) {
      const e = pickEdge((x) => parkable(x) && x.district === district);
      if (!e) break; // no road here wide enough to park on
      const tpl = pick(pool),
        spec = SPECS[tpl.specKey];
      if (e.len < spec.hd * 2 + 30) continue;
      const s = rr(15 + spec.hd, e.len - 15 - spec.hd),
        side = rand() < 0.5 ? -1 : 1;
      const p = pathAt(e, s, {});
      const rx = p.tz * side,
        rz = -p.tx * side;
      const off = e.w / 2 - 0.15 - spec.hw;
      const x = p.x + rx * off,
        z = p.z + rz * off;
      if (!freeSpot(x, z, spec.hd + 0.4)) continue;
      const heading =
        side > 0 ? Math.atan2(p.tx, p.tz) : Math.atan2(-p.tx, -p.tz);
      makeVehicle(tpl, x, z, heading);
      placed++;
    }
  }
  clearLanes(kerbFrom);
  let bikes = 0;
  for (let tries = 0; tries < 400 && bikes < 50; tries++) {
    const e = pickEdge((x) => x.district !== "park" && x.sw >= 3);
    const s = rr(10, e.len - 10),
      side = rand() < 0.5 ? -1 : 1;
    const p = pathAt(e, s, {});
    const rx = p.tz * side,
      rz = -p.tx * side;
    const off = e.w / 2 + 0.8;
    const x = p.x + rx * off,
      z = p.z + rz * off;
    if (asphaltDist(x, z) < 0.3 || !freeSpot(x, z, 1.3)) continue;
    makeVehicle(pick(T.bikes), x, z, Math.atan2(-rx, -rz));
    bikes++;
  }
}
// Where two roads run into each other at a slant, a car parked along one can end
// up in the other's lane, and hold its traffic up for good: those are taken away
// again (afterwards, so the seeded city is the same but for them).
function clearLanes(from) {
  const q = {}, out = new Set();
  for (const e of edges) {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < e.xs.length; i++) {
      x0 = Math.min(x0, e.xs[i]); x1 = Math.max(x1, e.xs[i]);
      z0 = Math.min(z0, e.zs[i]); z1 = Math.max(z1, e.zs[i]);
    }
    const near = [];
    for (let i = from; i < vehicles.length; i++) {
      const p = vehicles[i].mesh.position;
      if (p.x > x0 - 9 && p.x < x1 + 9 && p.z > z0 - 9 && p.z < z1 + 9 && !out.has(vehicles[i])) near.push(vehicles[i]);
    }
    if (near.length) for (let s = 0; s <= e.len; s += 2.5) {
      const p = pathAt(e, s, q), h = Math.atan2(p.tx, p.tz);
      for (const side of [-1, 1]) {
        const x = p.x + p.tz * e.lane * side, z = p.z - p.tx * e.lane * side;
        for (const v of near) {
          const m = v.mesh.position;
          if (Math.abs(m.x - x) < 9 && Math.abs(m.z - z) < 9 && boxesTouch(x, z, h, 1.05, 1.5, m.x, m.z, v.heading, v.spec.hw, v.spec.hd)) out.add(v);
        }
      }
    }
  }
  for (const v of out) {
    vehicles.splice(vehicles.indexOf(v), 1);
    v.solid.off = true;
    v.mesh.dispose();
  }
}
export function swapToBurnt(v) {
  const key = v.tpl ? v.tpl.burnKey : v.kind;
  if (!burntCache[key])
    burntCache[key] = v.tpl
      ? v.tpl.buildBurnt()
      : build(
          v.kind + "Burnt",
          mats(v.kind, {}, true),
          v.kind === "bike" ? bikeParts : sedanParts(),
          false,
        );
  const m = burntCache[key].createInstance("wreck");
  m.position.copyFrom(v.mesh.position);
  m.rotation.y = v.mesh.rotation.y;
  m.freezeWorldMatrix();
  v.mesh.dispose();
  v.mesh = m;
  v.wrecked = true;
}

// ---------------------------------------------------------------- traffic
const SPEED = {
  avenue: 13,
  street: 10,
  broadway: 12,
  roundabout: 8,
  radial: 13,
  plaza: 9,
  major: 11,
  minor: 8,
  outer: 13,
  parkway: 15,
  high: 10,
  lane: 8,
  mews: 5,
  bridge: 12,
  circus: 7,
  artery: 13,
  collector: 10,
  galli: 6,
};
const TP = { x: 0, z: 0, tx: 0, tz: 1 };
function laneTarget(t) {
  const p = pathAt(t.e, t.s, TP);
  const fx = p.tx * t.dir,
    fz = p.tz * t.dir;
  return [p.x + fz * t.e.lane, p.z - fx * t.e.lane, Math.atan2(fx, fz)];
}
function newTraffic(tpl, spec, e, dir, s) {
  return {
    e,
    dir,
    s,
    speed: 0,
    hits: 0,
    stopUntil: 0,
    tpl,
    spec,
    mesh: tpl.createInstance("traffic"),
    box: {
      rot: { cx: 0, cz: 0, c: 1, s: 0 },
      lx0: -spec.hw - 0.05,
      lx1: spec.hw + 0.05,
      lz0: -spec.hd - 0.1,
      lz1: spec.hd + 0.1,
      minY: 0,
      maxY: spec.ht,
    },
  };
}
export function spawnTraffic() {
  for (const [district, n] of [
    ["city", 90],
    ["paris", 45],
    ["park", 10],
    ["london", 75],
    ["kathmandu", 45],
  ]) {
    const pool =
      district === "paris"
        ? T.parisTraffic
        : district === "london"
          ? T.londonTraffic
          : district === "kathmandu"
            ? T.ktmTraffic
            : T.cityTraffic;
    for (let i = 0; i < n; i++) {
      const tpl = pick(pool),
        spec = SPECS[tpl.specKey];
      const e = pickEdge(
        (x) => x.district === district && x.len > 20 + spec.hd * 2,
      );
      if (!e) continue;
      const t = newTraffic(tpl, spec, e, rand() < 0.5 ? 1 : -1, rr(5, e.len - 5));
      t.mult = rr(0.8, 1.15) * (spec.traffic ?? 1);
      if (spec.kind === "bike") mountRider(t);
      const [x, z, h] = laneTarget(t);
      t.vx = x;
      t.vz = z;
      t.heading = h;
      traffic.push(t);
    }
  }
}
// Grids for "is anything in front of me?": each awake car used to test every
// other car and every pedestrian in the world, every frame. Built once per
// frame; a car then only looks in the 3×3 cells round it. The exact distance
// tests below are unchanged, so the answers are the same — the cells are just
// big enough (cars: 20 m test + up to ~10 m moved since the grid was built;
// people: 14 m test, they don't move during this) that nothing is missed.
const CAR_CELL = 32, PED_CELL = 16;
const carGrid = new Map(), pedGrid = new Map(), cellPool = [];
const cellKey = (x, z, s) => Math.floor(x / s) * 65536 + Math.floor(z / s);
function clearGrid(g) {
  for (const c of g.values()) {
    c.length = 0;
    cellPool.push(c);
  }
  g.clear();
}
function gridAdd(g, k, o) {
  let c = g.get(k);
  if (!c) g.set(k, (c = cellPool.pop() || []));
  c.push(o);
}
// Is (qx,qz) in the lane box in front of traffic vehicle aT (facing aFx, aFz)?
// (one function for every car, not a new one for each car each frame)
let aT = null, aFx = 0, aFz = 1;
function ahead(qx, qz, halfW, near, far) {
  const dx = qx - aT.vx,
    dz = qz - aT.vz;
  const fwd = dx * aFx + dz * aFz,
    lat = dx * aFz - dz * aFx;
  return fwd > near && fwd < far && Math.abs(lat) < aT.spec.hw + halfW + 0.25;
}
// Is a car standing (or crawling) where t would be at (x, z), heading h?
function standingAt(x, z, h, t) {
  const gx = Math.floor(x / CAR_CELL), gz = Math.floor(z / CAR_CELL);
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) {
      const cell = carGrid.get((gx + i) * 65536 + gz + j);
      if (cell) for (const o of cell)
        if (o !== t && o.speed < 1.5 && boxesTouch(x, z, h, t.spec.hw, t.spec.hd, o.vx, o.vz, o.heading, o.spec.hw, o.spec.hd)) return true;
    }
  return false;
}
// ctx: { pos, vehicle, peds }
export function updateTraffic(dtFrame, now, ctx) {
  for (let i = traffic.length - 1; i >= 0; i--)
    if (traffic[i].drowned) traffic.splice(i, 1);
  const pSpec = ctx.vehicle ? specOf(ctx.vehicle) : null;
  clearGrid(carGrid);
  clearGrid(pedGrid);
  for (const o of traffic) gridAdd(carGrid, cellKey(o.vx, o.vz, CAR_CELL), o);
  for (const p of ctx.peds) if (!p.dormant) gridAdd(pedGrid, cellKey(p.x, p.z, PED_CELL), p);
  for (const t of traffic) {
    // far from the player: only every 4th frame (with the time saved up, so they
    // still drive at the right speed), and people in the road are not looked for
    const far =
      Math.abs(t.vx - ctx.pos.x) > 200 || Math.abs(t.vz - ctx.pos.z) > 200;
    // (whether its mesh is drawn, or it's drawn far off with the others like
    // it, or not at all: farTraffic, below, once everyone has moved)
    t.acc = (t.acc || 0) + dtFrame;
    if (far && !t.ctl && (t.tick = (t.tick || 0) + 1) & 3) continue;
    const dt = Math.min(t.acc, 0.25);
    t.acc = 0;
    // Knocked by a crash: slide + spin freely, then drift back into the lane.
    if (t.knockT > 0 || t.fallen) {
      if (t.fallen && t.knockT <= 0) {
        fallenBikes.push(t); // (left lying in the road: see below)
        continue;
      }
      t.knockT -= dt;
      const k = Math.exp(-2.6 * dt);
      t.vx += t.kvx * dt;
      t.vz += t.kvz * dt;
      t.kvx *= k;
      t.kvz *= k;
      t.heading += t.spin * dt;
      t.spin *= k;
      t.speed = 0;
      placeTraffic(t);
      if (t.fallen) {
        t.lean = (t.lean || 0) + (1.35 - (t.lean || 0)) * Math.min(1, dt * 6);
        t.mesh.rotation.z = t.lean;
        t.mesh.position.y += 0.15 * (t.lean / 1.35);
      }
      const r = t.box.rot;
      r.cx = t.vx;
      r.cz = t.vz;
      r.c = Math.cos(t.heading);
      r.s = Math.sin(t.heading);
      // shunted off the road into the sea: it goes down
      if (seaAt(t.vx, t.vz) && !onBridge(t.vx, t.vz)) {
        t.drowned = true;
        sinkMesh(t.mesh, t.kvx, t.kvz);
      }
      continue;
    }
    // driven by someone else (police.js): it moves t.vx / t.vz / t.heading
    if (t.ctl) {
      const h0 = t.heading;
      t.ctl(t, dt, now);
      if (!t.gone) settle(t, dt, h0);
      continue;
    }
    const sp = t.spec;
    aT = t; aFx = Math.sin(t.heading); aFz = Math.cos(t.heading);
    const fx = aFx, fz = aFz;
    let blocked = now < t.stopUntil;
    if (!blocked && ctx.pos.y < 2) {
      const ohd = pSpec ? pSpec.hd : 0.4,
        ohw = pSpec ? pSpec.hw : 0.4;
      if (ahead(ctx.pos.x, ctx.pos.z, ohw, 0.5, sp.hd + ohd + 4.5))
        blocked = true;
    }
    planTurn(t);
    t.by = null;
    // stood behind another car for ages (a knot nobody can drive out of): out of
    // sight, or after long enough anyway, it's let through
    if (t.wait > (inView(t.vx, 1, t.vz, sp.hd + 1) ? 40 : 10)) t.free = now + 3000;
    if (!blocked && !(now < t.free)) {
      const look = 3.2 + (t.speed * t.speed) / 40 + (far ? t.speed * dt * 1.5 : 0);
      const gx = Math.floor(t.vx / CAR_CELL), gz = Math.floor(t.vz / CAR_CELL);
      cars: for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const cell = carGrid.get((gx + i) * 65536 + gz + j);
          if (!cell) continue;
          for (const o of cell) {
            if (o === t || Math.abs(o.vx - t.vx) > 20 || Math.abs(o.vz - t.vz) > 20)
              continue;
            // (whichever way it's heading: crossing, turning, coming the other way)
            if (wayBlocked(t, o, look)) {
              t.by = o;
              blocked = true;
              break cars;
            }
          }
        }
    }
    if (!blocked && !far) {
      const gx = Math.floor(t.vx / PED_CELL), gz = Math.floor(t.vz / PED_CELL);
      peds: for (let i = -1; i <= 1; i++)
        for (let j = -1; j <= 1; j++) {
          const cell = pedGrid.get((gx + i) * 65536 + gz + j);
          if (!cell) continue;
          for (const p of cell) {
            if (p.dormant || Math.abs(p.x - t.vx) > 14 || Math.abs(p.z - t.vz) > 14)
              continue;
            if (ahead(p.x, p.z, 0.3, 0.5, sp.hd + 5)) {
              blocked = true;
              break peds;
            }
          }
        }
    }
    if (!blocked) {
      const reach = sp.hd + 3.3;
      const cx = t.vx + fx * reach,
        cz = t.vz + fz * reach;
      for (const s of query(cx - 3.5, cx + 3.5, cz - 3.5, cz + 3.5)) {
        if (!s.vehicle) continue;
        if (parkedInWay(t, s, 3.2 + (t.speed * t.speed) / 40)) {
          blocked = true;
          break;
        }
      }
    }
    const base = (SPEED[t.e.kind] ?? 10) * t.mult;
    // slow for the bend, and wait at a junction another car is crossing
    const stop = now < t.free ? Infinity : mayEnter(t, now, standingAt);
    const target = blocked || stop < 0.3 ? 0 : Math.min(base, bendSpeed(t), stop < Infinity ? Math.sqrt(14 * stop) : 99);
    t.wait = (t.by || stop < 1) && t.speed < 0.3 && !(now < t.free) ? (t.wait || 0) + dt : 0;
    t.speed += clamp(target - t.speed, -24 * dt, 6 * dt);
    t.s += t.dir * t.speed * dt;
    let guard = 0;
    while ((t.s > t.e.len || t.s < 0) && guard++ < 4)
      takeTurn(t, t.s > t.e.len ? t.s - t.e.len : -t.s);

    const { x, z, h } = poseAhead(t, 0);
    const d = Math.hypot(x - t.vx, z - t.vz);
    if (d > 0.6 + t.speed * dt * 1.5) {
      // (knocked off its line: back to it)
      const k = Math.min(1, dt * (d > 2 ? 1.5 : 5));
      t.vx += (x - t.vx) * k;
      t.vz += (z - t.vz) * k;
    } else {
      t.vx = x;
      t.vz = z;
    }
    const h0 = t.heading;
    t.heading += angDiff(h, t.heading) * Math.min(1, dt * (sp.hd > 3 ? 8 : 12));
    settle(t, dt, h0);
  }
  for (const t of fallenBikes) {
    const v = stealTraffic(t);
    v.mesh.rotation.z = 1.35;
    v.mesh.position.y = terrainH(t.vx, t.vz) + 0.15;
    v.mesh.freezeWorldMatrix();
  }
  fallenBikes.length = 0;
  farTraffic(ctx.pos);
}
const fallenBikes = [];

// ---------------------------------------------------------------- far traffic
// Past LOD_NEAR a traffic vehicle is drawn by its model's far level (one
// vertex-coloured mesh). Rather than an instance each — a node Babylon has to
// place, pick a level for and test against the view every frame — every car
// of one model at one level is a copy ("thin instance") of one mesh: a draw
// call per model and level, and nothing to look at per car but its place.
// Within LOD_NEAR (where it can be hit, stolen, shot) it's its own mesh again.
// Ones something else drives or dresses (police units, beacons, a knocked car)
// always keep their own mesh.
const farTwins = new Map(), fQ = new BABYLON.Quaternion(), fM = new BABYLON.Matrix();
let farFresh = false;
function farLevels(tpl) {
  if (tpl.__far !== undefined) return tpl.__far;
  const lv = tpl.getLODLevels ? tpl.getLODLevels() : [];
  const a = lv.find((l) => l.distanceOrScreenCoverage === LOD_NEAR),
    b = lv.find((l) => l.distanceOrScreenCoverage === LOD_MID);
  return (tpl.__far = a && a.mesh && b && b.mesh ? [a.mesh, b.mesh] : null);
}
function twinOf(lv) {
  let w = farTwins.get(lv);
  if (w) return w;
  const m = new BABYLON.Mesh(lv.name + "Far", scene);
  lv.geometry.applyToMesh(m);
  m.subMeshes = [];
  for (const sm of lv.subMeshes)
    new BABYLON.SubMesh(sm.materialIndex, sm.verticesStart, sm.verticesCount, sm.indexStart, sm.indexCount, m);
  m.material = lv.material;
  m.isPickable = false;
  m.alwaysSelectAsActiveMesh = true; // (one mesh all over the map: never culled as one)
  m.doNotSyncBoundingInfo = true;
  w = { mesh: m, buf: new Float32Array(16 * 8), n: 0 };
  m.thinInstanceSetBuffer("matrix", w.buf, 16, false);
  m.isVisible = false;
  if (!farTwins.size)
    // a frame the traffic wasn't brought up to date (indoors, another world): none of it
    scene.onBeforeRenderObservable.add(() => {
      if (!farFresh) for (const x of farTwins.values()) x.mesh.isVisible = false;
      farFresh = false;
    });
  farTwins.set(lv, w);
  return w;
}
function farPush(lv, M) {
  const w = twinOf(lv);
  if ((w.n + 1) * 16 > w.buf.length) {
    const b = new Float32Array(w.buf.length * 2);
    b.set(w.buf);
    w.buf = b;
    w.mesh.thinInstanceSetBuffer("matrix", b, 16, false);
  }
  M.copyToArray(w.buf, w.n * 16);
  w.n++;
}
function thinnable(t) {
  if (t.ctl || t.beacon || t.knockT > 0 || t.fallen || !farLevels(t.tpl)) return false;
  const kids = t.mesh._children ? t.mesh._children.length : 0;
  if (kids > (t.rider ? 1 : 0)) return false; // (something hung on it)
  return !t.rider || !!farLevels(t.rider.sourceMesh);
}
// (a sphere against the view as the last frame drew it)
function inView(x, y, z, r) {
  const planes = scene.frustumPlanes;
  if (!planes || planes.length < 6) return true;
  for (let k = 0; k < 6; k++) {
    const p = planes[k], n = p.normal;
    if (n.x * x + n.y * y + n.z * z + p.d <= -r) return false;
  }
  return true;
}
function farTraffic(pos) {
  for (const w of farTwins.values()) w.n = 0;
  const cam = scene.activeCamera;
  if (cam) {
    const at = cam.globalPosition, cx = at.x, cy = at.y, cz = at.z;
    const fog = scene.fogMode === BABYLON.Scene.FOGMODE_LINEAR ? scene.fogEnd + 8 : Infinity;
    for (const t of traffic) {
      const m = t.mesh, P = m.position;
      let want; // 0: its own mesh, 1: drawn far, 2: not drawn
      if (!thinnable(t))
        // (as ever: drawn unless way out in the haze)
        want = Math.abs(t.vx - pos.x) > 420 || Math.abs(t.vz - pos.z) > 420 ? 2 : 0;
      else {
        const dx = P.x - cx, dy = P.y + 1 - cy, dz = P.z - cz, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        want = d < LOD_NEAR ? 0 : d >= LOD_FAR || d > fog ? 2 : 1;
        if (want === 1 && inView(P.x, P.y + 1, P.z, t.spec.hd + 1)) {
          const r = m.rotation;
          BABYLON.Quaternion.RotationYawPitchRollToRef(r.y, r.x, r.z, fQ);
          BABYLON.Matrix.ComposeToRef(m.scaling, fQ, P, fM);
          const lv = farLevels(t.tpl), k = d < LOD_MID ? 0 : 1;
          farPush(lv[k], fM);
          if (t.rider && t.rider.isEnabled(false)) farPush(farLevels(t.rider.sourceMesh)[k], fM);
        }
      }
      const on = want === 0;
      if (on !== m.isEnabled(false)) m.setEnabled(on);
    }
  }
  for (const w of farTwins.values()) {
    w.mesh.thinInstanceCount = w.n;
    w.mesh.isVisible = w.n > 0;
    if (w.n) w.mesh.thinInstanceBufferUpdated("matrix");
  }
  farFresh = true;
}
// Put a moved traffic vehicle down: mesh on the ground, a bike leaning into
// its turn (h0 = its heading before this step), hit box where it now is.
function settle(t, dt = 0, h0 = t.heading) {
  placeTraffic(t);
  if (t.spec.kind === "bike" && dt > 0) {
    // a bike leans into the turn (as much as its speed round it needs)
    const turn = angDiff(t.heading, h0) / Math.max(dt, 1e-3),
      want = clamp(-Math.atan((t.speed * turn) / 9.8), -0.5, 0.5);
    t.lean = (t.lean || 0) + (want - (t.lean || 0)) * Math.min(1, dt * 5);
    t.mesh.rotation.z = t.lean;
  }
  const r = t.box.rot;
  r.cx = t.vx;
  r.cz = t.vz;
  r.c = Math.cos(t.heading);
  r.s = Math.sin(t.heading);
}
// Set a traffic vehicle's mesh (and hit box) on the ground: on Kathmandu's
// hills it rides at the road's height and pitches with the slope.
function placeTraffic(t) {
  const gy = terrainH(t.vx, t.vz);
  t.mesh.position.set(t.vx, gy, t.vz);
  t.mesh.rotation.y = t.heading;
  t.mesh.rotation.x =
    gy || t.mesh.rotation.x
      ? slopePitch(t.vx, t.vz, t.heading, Math.min(2.5, t.spec.hd))
      : 0;
  // (and leans with the hillside across the street)
  if (rollsWithGround(t.spec))
    t.mesh.rotation.z =
      gy || t.mesh.rotation.z ? slopeRoll(t.vx, t.vz, t.heading, t.spec.hw) : 0;
  t.box.minY = gy;
  t.box.maxY = gy + t.spec.ht;
}
// Shove a traffic vehicle away from a crash (dx,dz = push direction) and spin it.
// Heavy vehicles barely move; light ones get thrown around.
export function knockTraffic(t, dx, dz, impact, pusherMass = 1) {
  const l = Math.hypot(dx, dz) || 1;
  const mass = t.spec.mass || t.spec.hd * t.spec.hw; // ~2 car, ~7.6 bus
  const k = clamp((impact * 0.55 * pusherMass) / mass, 0, 18);
  t.kvx = (dx / l) * k;
  t.kvz = (dz / l) * k;
  t.spin =
    (rand() < 0.5 ? -1 : 1) * clamp((impact * 0.07) / Math.sqrt(mass), 0, 3.2);
  t.knockT = t.spec.mass ? 0.2 : 1.4 + impact * 0.03; // (a tank hardly notices)
  t.stopUntil = performance.now() + 5000 + impact * 100;
  if (t.rider) {
    // a bike goes over and throws its rider
    throwRider(t, t.kvx * 0.8 + Math.sin(t.heading) * t.speed * 0.5, t.kvz * 0.8 + Math.cos(t.heading) * t.speed * 0.5);
    t.fallen = true;
    t.spin *= 0.5;
  }
  t.speed = 0;
}
// ---- riders on traffic bikes
// main.js: riderOff(x, z, vx, vz, look) puts the thrown rider down as a
// person in the street (people.js).
export const trafficHooks = { riderOff: null };
function mountRider(t) {
  const r = riderTemplate(t.tpl.specKey, t.riderOutfit || t.tpl.riderLook);
  t.rider = r.tpl.createInstance("rider");
  t.rider.parent = t.mesh;
  t.riderLook = r.look;
}
function throwRider(t, vx, vz) {
  if (!t.rider) return;
  t.rider.dispose();
  t.rider = null;
  const sx = Math.cos(t.heading),
    sz = -Math.sin(t.heading); // (lands beside the bike, on its right)
  if (trafficHooks.riderOff) trafficHooks.riderOff(t.vx + sx * 0.7, t.vz + sz * 0.7, vx, vz, t.riderLook);
}
export function stealTraffic(t) {
  const i = traffic.indexOf(t);
  if (i >= 0) traffic.splice(i, 1);
  t.gone = true;
  t.ctl = null;
  if (t.beacon) {
    t.beacon.dispose();
    t.beacon = null;
  }
  throwRider(t, Math.cos(t.heading) * (2 + t.speed * 0.3), -Math.sin(t.heading) * (2 + t.speed * 0.3));
  t.mesh.setEnabled(true);
  const v = {
    kind: t.spec.kind,
    spec: t.spec,
    tpl: t.tpl,
    mesh: t.mesh,
    heading: t.heading,
    travel: t.heading,
    // (jumped into while it was still driving: it keeps rolling)
    speed: t.knockT > 0 ? 0 : t.speed || 0,
    hits: t.hits,
    wrecked: false,
    lean: 0,
    pitch: t.mesh.rotation.x,
    roll: t.mesh.rotation.z,
  };
  v.solid = vehicleSolid(v);
  vehicles.push(v);
  return v;
}

// ---------------------------------------------------------------- sinking
// A car or bike that ends up in the water floats for a moment, then goes
// down nose first with its momentum dying away, and is gone.
const sinking = [];
export function sinkMesh(mesh, vx = 0, vz = 0) {
  mesh.unfreezeWorldMatrix();
  sinking.push({ mesh, t: 0, vx, vz, roll: Math.random() < 0.5 ? -1 : 1 });
}
export function updateSinking(dt) {
  for (let i = sinking.length - 1; i >= 0; i--) {
    const s = sinking[i],
      p = s.mesh.position;
    s.t += dt;
    const k = Math.exp(-1.6 * dt);
    s.vx *= k;
    s.vz *= k;
    p.x += s.vx * dt;
    p.z += s.vz * dt;
    p.y -= dt * (0.15 + s.t * 0.3); // bobs briefly, then sinks faster
    s.mesh.rotation.x += (0.45 - s.mesh.rotation.x) * Math.min(1, dt * 0.7); // nose dips under
    s.mesh.rotation.z +=
      (0.2 * s.roll - s.mesh.rotation.z) * Math.min(1, dt * 0.5);
    if (p.y < -6) {
      s.mesh.dispose();
      sinking.splice(i, 1);
    }
  }
}

// ---------------------------------------------------------------- boats
// Moored beside the jetties (coast.js gives the spots).
export function spawnBoats(moorings) {
  moorings.forEach((m, i) => {
    const v = makeVehicle(
      T.boats[i % T.boats.length],
      m.x,
      m.z,
      m.heading,
      SEA_Y,
    );
    v.phase = i * 1.7;
  });
}
// Open water a boat can be in: the sea (not under a low bridge deck) or the
// London river (not where one of its flat bridges crosses).
function boatWater(x, z) {
  if (seaAt(x, z)) return !onBridge(x, z) || deckAt(x, z) > 2.3;
  return riverDist(x, z) < RW - 1.2 && roadDist(x, z) > 1;
}
function boatBlocked(v, x, z, h) {
  const c = specOf(v),
    fx = Math.sin(h),
    fz = Math.cos(h),
    sx = Math.cos(h),
    sz = -Math.sin(h);
  for (const off of c.circles) {
    const cx = x + fx * off,
      cz = z + fz * off;
    for (const w of [-c.hw * 0.8, 0, c.hw * 0.8])
      if (!boatWater(cx + sx * w, cz + sz * w)) return true;
  }
  // jetties, piers, embankment walls, other boats
  return vehicleOverlap(v, x, z, h, SEA_Y - 0.25, []).depth > 0;
}
// Steering wheel. A / D are on/off keys; turning the vehicle at full rate the
// moment one went down (and straight again the moment it came up) made every
// turn a sudden jerk. Instead a wheel position (v.wheel, -1…1) moves toward
// the keys at a steady rate, a bit slower at speed, and quicker when letting
// go or turning back the other way. What steers is that through a gentle
// S-curve (half straight ramp, half smoothstep): the turn bites at once but
// eases in and out rather than snapping to full rate.
// (Moving at a fixed rate per second, it's the same at any frame rate.)
// Higher = quicker steering.
const WHEEL_IN_SLOW = 5.5, WHEEL_IN_FAST = 3.8; // full lock in ~0.18 s parked, ~0.26 s at top speed
const WHEEL_BACK = 6.5;                         // back toward centre (let go / other way): ~0.15 s
// (keys.__steer: the phone's steering wheel, −1 … 1, when it's out: turned
// part way, the wheel here goes part way too)
const keySteer = (keys) =>
  typeof keys.__steer === "number" ? clamp(keys.__steer, -1, 1) : (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
// A bike is leaned into a turn, not flicked: its bars swing over like a damped
// spring (no jerk at either end), most of the way in ~0.55 s, a little quicker
// coming back up. (Worked out exactly, so it's the same at any frame rate.)
const BIKE_IN = 7, BIKE_BACK = 8.5;
// ... and the faster it goes the wider it turns: sideways pull (m/s²) it can
// hold, the least it can always turn (rad/s), and its share of the spec's turn
const BIKE_GRIP = 20, BIKE_LEAST = 0.5, BIKE_TURN = 0.6;
const bikeTurn = (c, speed, sf) => Math.min(c.turn * BIKE_TURN * sf, Math.max(BIKE_LEAST, BIKE_GRIP / Math.max(1, Math.abs(speed))));
function steerWheel(v, keys, dt, speedFrac) {
  const target = keySteer(keys);
  if (v.kind === "bike") {
    const x = (v.wheel || 0) - target, o = Math.abs(target) < 0.05 ? BIKE_BACK : BIKE_IN;
    const k = (v.wheelV || 0) + o * x, e = Math.exp(-o * dt);
    v.wheel = clamp(target + (x + k * dt) * e, -1, 1);
    v.wheelV = ((v.wheelV || 0) - o * k * dt) * e;
    return v.wheel;
  }
  let w = v.wheel || 0;
  const back = target === 0 || (w !== 0 && Math.sign(target) !== Math.sign(w));
  const rate = back ? WHEEL_BACK : WHEEL_IN_SLOW + (WHEEL_IN_FAST - WHEEL_IN_SLOW) * clamp(speedFrac, 0, 1);
  const step = rate * dt;
  w = target > w ? Math.min(target, w + step) : Math.max(target, w - step);
  v.wheel = w;
  const a = Math.abs(w);
  return Math.sign(w) * (a + a * a * (3 - 2 * a)) * 0.5; // half linear, half smoothstep
}
// Arcade boat: throttle / brake / steer like the cars, but it slides through
// turns (the hull's velocity lags its heading), banks into them, lifts its bow
// with speed and bobs on the swell. Hitting the shore just bumps it back.
export function driveBoat(v, dt, keys) {
  const c = specOf(v);
  const throttle = keys.KeyW || keys.ArrowUp,
    back = keys.KeyS || keys.ArrowDown;
  const steer = steerWheel(v, keys, dt, Math.abs(v.speed) / c.max);
  const boosting = (keys.ShiftLeft || keys.ShiftRight) && throttle;
  const top = c.max * (boosting ? c.boost : 1);
  if (throttle)
    v.speed = Math.min(
      top,
      v.speed + c.accel * (boosting ? 1.4 : 1) * dt * (v.speed < 0 ? 2 : 1),
    );
  if (back)
    v.speed = Math.max(
      -c.rev * 1.5,
      v.speed - (v.speed > 0.5 ? c.brake : c.accel * 0.6) * dt,
    );
  if (!throttle && !back)
    v.speed -=
      Math.sign(v.speed) *
      Math.min(Math.abs(v.speed), (1.1 + Math.abs(v.speed) * 0.3) * dt);
  else if (v.speed > top) v.speed = Math.max(top, v.speed - c.accel * dt);
  const sf = clamp(Math.abs(v.speed) / 6, 0.35, 1);
  v.heading += steer * c.turn * sf * (v.speed < -0.3 ? -1 : 1) * dt;
  v.vx = v.vx || 0;
  v.vz = v.vz || 0;
  const fx = Math.sin(v.heading),
    fz = Math.cos(v.heading),
    grip = Math.min(1, dt * 2.0);
  v.vx += (fx * v.speed - v.vx) * grip;
  v.vz += (fz * v.speed - v.vz) * grip;
  const p = v.mesh.position;
  const res = {
    impact: 0,
    traffic: null,
    vehicle: null,
    x: 0,
    z: 0,
    dir: 1,
    scrape: false,
  };
  const sp = Math.hypot(v.vx, v.vz),
    n = Math.max(1, Math.ceil((sp * dt) / 0.5));
  for (let i = 0; i < n; i++) {
    const nx = p.x + (v.vx * dt) / n,
      nz = p.z + (v.vz * dt) / n;
    if (!boatBlocked(v, nx, nz, v.heading)) {
      p.x = nx;
      p.z = nz;
      continue;
    }
    // slide along the obstacle if we can, otherwise bump back off it
    if (!boatBlocked(v, nx, p.z, v.heading)) {
      p.x = nx;
      v.vz *= -0.2;
      v.speed *= 0.9;
      continue;
    }
    if (!boatBlocked(v, p.x, nz, v.heading)) {
      p.z = nz;
      v.vx *= -0.2;
      v.speed *= 0.9;
      continue;
    }
    res.impact = Math.min(sp, 4.8); // a bump, never a wreck
    res.x = p.x + fx * c.hd;
    res.z = p.z + fz * c.hd;
    v.vx *= -0.3;
    v.vz *= -0.3;
    v.speed *= -0.25;
    break;
  }
  if (REALM.w === "isle") {
    // out in the isles: anywhere on their sea (out through the mist west, east or north is home)
    p.x = clamp(p.x, ISLE.x - ISLE.ext + 40, ISLE.x + ISLE.ext - 40);
    p.z = clamp(p.z, ISLE.z - ISLE.ext + 40, ISLE.z + ISLE.ext - 40);
  } else {
    // in town: the map, plus the open sea round it out to the mist (west,
    // south and east: main.js takes you through to the isles past it)
    p.x = clamp(p.x, MIST.w - 400, MIST.e + 400);
    p.z = clamp(p.z, MIST.s - 400, WORLD.z1 - 5);
  }
  // float: bob on the swell, bow up when planing, bank into turns
  const t = performance.now() / 1000 + (v.phase || 0),
    plane = clamp(Math.abs(v.speed) / c.max, 0, 1);
  p.y = SEA_Y + Math.sin(t * 1.9) * 0.05 * (1 - plane * 0.6);
  v.mesh.rotation.y = v.heading;
  v.mesh.rotation.x = -plane * 0.12 + Math.sin(t * 1.3) * 0.02;
  v.lean += (-steer * plane * 0.18 - v.lean) * Math.min(1, dt * 4);
  v.mesh.rotation.z = v.lean + Math.sin(t * 1.1) * 0.02;
  v.pitch = 0;
  return res;
}

// ---------------------------------------------------------------- driving
// How deeply a vehicle at pose (x, z, h) overlaps the world (0 = free).
// Returns { depth, traffic, vehicle }: traffic = the first traffic vehicle
// touched, vehicle = the first parked / wrecked vehicle touched.
// Using depth instead of a yes/no lets a vehicle that is already jammed into
// something drive *out* of it (any move that reduces the depth is allowed).
export function vehicleOverlap(v, x, z, h, y, enterables) {
  const c = specOf(v);
  const fx = Math.sin(h),
    fz = Math.cos(h);
  let depth = 0,
    hitT = null,
    hitV = null;
  for (const off of c.circles) {
    const cx = x + fx * off,
      cz = z + fz * off;
    for (const e of enterables) {
      const [lx, lz] = xfl(e.xf, cx, cz);
      if (
        lx > e.minX - 0.6 &&
        lx < e.maxX + 0.6 &&
        lz > e.minZ - 0.6 &&
        lz < e.maxZ + 0.6 &&
        y < e.F * e.fh
      )
        depth += 5;
    }
    for (const s of query(cx - c.r, cx + c.r, cz - c.r, cz + c.r)) {
      if (s.vehicle === v) continue; // (its own box, when it rolls on driverless)
      if (s.maxY <= y + 0.32 || s.minY >= y + Math.min(c.ht, 2.5)) continue;
      toLocal(s, cx, cz);
      const dx = L.x - clamp(L.x, s.lx0, s.lx1),
        dz = L.z - clamp(L.z, s.lz0, s.lz1);
      const d = Math.hypot(dx, dz);
      if (d < c.r) {
        depth += c.r - d;
        if (s.vehicle && !hitV) hitV = s.vehicle;
      }
    }
    for (const t of traffic) {
      const reach = t.spec.hd + 2;
      if (Math.abs(t.vx - cx) > reach || Math.abs(t.vz - cz) > reach) continue;
      const tfx = Math.sin(t.heading),
        tfz = Math.cos(t.heading);
      for (const o of t.spec.circles) {
        const d = Math.hypot(t.vx + tfx * o - cx, t.vz + tfz * o - cz);
        const rr2 = c.r + t.spec.r;
        if (d < rr2) {
          depth += rr2 - d;
          hitT = hitT || t;
        }
      }
    }
  }
  return { depth, traffic: hitT, vehicle: hitV };
}
export function vehicleBlocked(v, x, z, h, y, enterables) {
  const o = vehicleOverlap(v, x, z, h, y, enterables);
  return o.depth > 0 ? o.traffic || true : false;
}
// Push the vehicle out of any traffic vehicle it is jammed into (traffic is
// locked to its lane, so the player's vehicle is the one that gives way).
function separateFromTraffic(v, dt) {
  const c = specOf(v),
    p = v.mesh.position;
  const fx = Math.sin(v.heading),
    fz = Math.cos(v.heading);
  let px = 0,
    pz = 0;
  for (const off of c.circles) {
    const cx = p.x + fx * off,
      cz = p.z + fz * off;
    for (const t of traffic) {
      const reach = t.spec.hd + 2;
      if (Math.abs(t.vx - cx) > reach || Math.abs(t.vz - cz) > reach) continue;
      const tfx = Math.sin(t.heading),
        tfz = Math.cos(t.heading);
      for (const o of t.spec.circles) {
        const dx = cx - (t.vx + tfx * o),
          dz = cz - (t.vz + tfz * o);
        const d = Math.hypot(dx, dz) || 0.01;
        const pen = c.r + t.spec.r - d;
        if (pen > 0) {
          px += (dx / d) * pen;
          pz += (dz / d) * pen;
          t.stopUntil = Math.max(t.stopUntil, performance.now() + 1500);
        }
      }
    }
  }
  if (px || pz) {
    const k = Math.min(1, dt * 12);
    p.x += px * k;
    p.z += pz * k;
  }
}
// Arcade handling. keys: KeyboardEvent.code → bool. Returns impact speed.
export function driveVehicle(v, dt, keys, enterables, supportHeight) {
  const c = specOf(v);
  const s0 = keySteer(keys), steer0 = Math.abs(s0) > 0.25 ? Math.sign(s0) : 0;
  // DRIFT: handbrake (Space) + gas + steering at speed. The back steps out:
  // the body swings round faster than the car changes direction, so it slides
  // sideways (v.travel = the direction it's actually moving). Let go and the
  // tyres grip again and it straightens up.
  // (a car just taken over / knocked about: start from where it points)
  if (v.travel === undefined || Math.abs(angDiff(v.heading, v.travel)) > 1.2) v.travel = v.heading;
  const drifting = !!keys.Space && !!(keys.KeyW || keys.ArrowUp) && steer0 !== 0 && v.speed > 8;
  v.drifting = drifting;
  const throttle = keys.KeyW || keys.ArrowUp,
    back = keys.KeyS || keys.ArrowDown;
  const steer = steerWheel(v, keys, dt, Math.abs(v.speed) / c.max);
  const boosting = (keys.ShiftLeft || keys.ShiftRight) && throttle;
  const top = c.max * (boosting ? c.boost : 1);
  if (throttle) {
    if (v.speed < -0.5) v.speed += c.brake * dt;
    else if (v.speed < top)
      v.speed = Math.min(top, v.speed + c.accel * (boosting ? 1.35 : 1) * dt);
  }
  if (back) v.speed -= (v.speed > 0.5 ? c.brake : c.accel * 0.7) * dt;
  if (keys.Space && !drifting)
    v.speed -=
      Math.sign(v.speed) * Math.min(Math.abs(v.speed), c.brake * 1.3 * dt);
  // sliding sideways scrubs off speed (more the further it's out of line)
  const slip0 = angDiff(v.heading, v.travel);
  if (drifting || Math.abs(slip0) > 0.05)
    v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), (1.2 + 7 * Math.abs(Math.sin(slip0))) * dt);
  // coasting drag, plus a gentle slow-down when above the current top speed (boost released)
  if (!throttle && !back)
    v.speed -=
      Math.sign(v.speed) *
      Math.min(Math.abs(v.speed), (2.5 + Math.abs(v.speed) * 0.12) * dt);
  else if (v.speed > top) v.speed = Math.max(top, v.speed - c.accel * 0.6 * dt);
  v.speed = clamp(v.speed, -c.rev, c.max * c.boost);

  const sf =
    clamp(Math.abs(v.speed) / 6, 0, 1) *
    (1 - 0.45 * clamp(Math.abs(v.speed) / c.max, 0, 1));
  // drifting: the body swings round harder; steering against the slide
  // (counter-steer) catches it
  const counter = steer !== 0 && Math.sign(steer) !== Math.sign(slip0) && Math.abs(slip0) > 0.1;
  const totalTurn = steer * (v.kind === "bike" ? bikeTurn(c, v.speed, sf) : c.turn * sf) * Math.sign(v.speed) * dt * (drifting ? 1.75 : counter ? 0.6 : 1);
  // how fast the direction of travel catches up with where the car points:
  // drifting it lags well behind, otherwise the tyres grip (a quick recovery)
  const gripK = drifting ? 2.4 : Math.abs(slip0) > 0.04 ? (counter ? 7 : 4.5) : 14;
  const p = v.mesh.position;
  // Sub-step so fast vehicles can't tunnel through posts and thin walls.
  const n = Math.max(1, Math.ceil(Math.abs(v.speed * dt) / 0.4));
  // Crash report for main.js: impact speed (m/s), what was hit, where, and
  // whether we're scraping along something.
  const res = {
    impact: 0,
    traffic: null,
    vehicle: null,
    x: 0,
    z: 0,
    dir: 1,
    scrape: false,
  };
  for (let i = 0; i < n; i++) {
    const newH = v.heading + totalTurn / n;
    const step = (v.speed * dt) / n;
    // travel direction: follows the body (instantly in reverse / at a crawl)
    if (v.speed < 2) v.travel = newH;
    else {
      v.travel += angDiff(newH, v.travel) * Math.min(1, (gripK * dt) / n);
      const sl = clamp(angDiff(newH, v.travel), -0.95, 0.95);   // never more than ~55° sideways
      v.travel = newH - sl;
    }
    const nx = p.x + Math.sin(v.travel) * step,
      nz = p.z + Math.cos(v.travel) * step;
    // a snowmobile can't take the steep stuff (up or down): it bogs down and stops
    if (c.maxSlope) {
      const run = Math.hypot(nx - p.x, nz - p.z);
      if (run > 1e-3 && Math.abs(terrainH(nx, nz) - terrainH(p.x, p.z)) / run > c.maxSlope) {
        v.speed *= 0.4;
        if (Math.abs(v.speed) < 1.5) v.speed = 0;
        res.steep = true;
        break;
      }
    }
    // A move is OK if it doesn't dig deeper into anything than we already are.
    const cur = vehicleOverlap(v, p.x, p.z, v.heading, p.y, enterables).depth;
    const ok = (x, z, h) =>
      vehicleOverlap(v, x, z, h, p.y, enterables).depth <= cur + 1e-4;
    const hit = vehicleOverlap(v, nx, nz, newH, p.y, enterables);
    if (hit.depth <= cur + 1e-4) {
      p.x = nx;
      p.z = nz;
      v.heading = newH;
      continue;
    }
    // glancing blow: slide along the obstacle (and lose some speed)
    if (ok(nx, p.z, v.heading)) {
      p.x = nx;
      v.speed *= 0.96;
      res.scrape = Math.abs(v.speed) > 6;
      continue;
    }
    if (ok(p.x, nz, v.heading)) {
      p.z = nz;
      v.speed *= 0.96;
      res.scrape = Math.abs(v.speed) > 6;
      continue;
    }
    // head-on: stop, bounce back
    const sgn = Math.sign(v.speed) || 1;
    res.impact = Math.abs(v.speed);
    res.traffic = hit.traffic;
    res.vehicle = hit.vehicle;
    res.dir = sgn;
    res.x = p.x + Math.sin(v.heading) * c.hd * sgn;
    res.z = p.z + Math.cos(v.heading) * c.hd * sgn;
    if (hit.traffic) hit.traffic.stopUntil = performance.now() + 3000;
    v.speed = -v.speed * 0.25;
    if (ok(p.x, p.z, newH)) v.heading = newH; // still allow steering out
    v.travel = v.heading;                       // a crash kills the slide
    break;
  }
  // how hard the tyres are sliding (0..1) — main.js turns it into smoke + squeal
  const slip = Math.abs(angDiff(v.heading, v.travel));
  res.skid = Math.abs(v.speed) < 3 ? 0
    : drifting || slip > 0.12 ? clamp(0.35 + slip * 1.1, 0, 1)
    : keys.Space && Math.abs(v.speed) > 9 ? 0.45     // handbrake stop: a straight skid
    : 0;
  res.slip = slip;
  separateFromTraffic(v, dt);
  const gy = supportHeight(p.x, p.z, p.y + 0.1);
  const ground = terrainH(p.x, p.z);
  // on the road / hillside itself, stick to it exactly (easing toward it made
  // cars lag and float on every downhill — a judder); drops off kerbs and
  // objects still settle softly
  if (Math.abs(gy - ground) < 0.02 && Math.abs(p.y - gy) < 0.6) p.y = gy;
  else p.y += (gy - p.y) * Math.min(1, dt * 14);
  // never sink into the hillside (driving uphill), and pitch with the slope
  if (p.y < ground) p.y = ground;
  const pitchT =
    ground || v.pitch
      ? slopePitch(p.x, p.z, v.heading, Math.min(2.5, c.hd))
      : 0;
  v.pitch = (v.pitch || 0) + (pitchT - (v.pitch || 0)) * Math.min(1, dt * 10);
  v.mesh.rotation.x = v.pitch;
  // ...and tilt sideways with it (across a hillside the downhill wheels sit lower)
  const rollT =
    rollsWithGround(c) && (ground || v.roll)
      ? slopeRoll(p.x, p.z, v.heading, c.hw)
      : 0;
  v.roll = (v.roll || 0) + (rollT - (v.roll || 0)) * Math.min(1, dt * 10);
  if (v.kind === "car") v.mesh.rotation.z = v.roll;
  if (p.x > -4000 && p.x < ISLE.x0 - 400) {
    // (not up in the Himalayas, far out west, or out in the isles: main.js keeps you in those)
    p.x = clamp(p.x, WORLD.x0 + 5, WORLD.x1 - 5);
    p.z = clamp(p.z, WORLD.z0 + 5, WORLD.z1 - 5);
  }
  v.mesh.rotation.y = v.heading;
  if (v.kind === "bike") {
    const leanT = -steer * clamp(Math.abs(v.speed) / 14, 0, 1) * (drifting ? 0.6 : 0.42) * (c.lean ?? 1);
    v.lean += (leanT - v.lean) * Math.min(1, dt * 6);
    v.mesh.rotation.z = v.lean + v.roll;
  }
  return res;
}
