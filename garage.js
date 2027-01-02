// garage.js — the garage on Saint-Clair's shore, and the only Nightjar and the
// only Wraith in the world (garageCars.js), always to be found in it.
//
// It stands on the grass between the shore road and the beach, just along from
// the Bay viewpoint: its front open to the road, a window on the bay behind.
// Built once the seeded world is finished, so nothing else moves for it.
//
// The pair are ordinary parked vehicles till you take one. Left behind, far
// off, or lost in the water, it's back in its place the next time you look.
import { scene, hex, C3, litMat, flatMat, canvasTex, makeXF, addSolid, setXF, clearXF, removeSolid, terrainH, LITE } from "./engine.js";
import { UNIQUE, makeVehicle, vehicleSolid, vehicles } from "./vehicles.js";

const W = 7.4, BACK = -5.6, FRONT = 5.2, H = 4.0;   // inside: half its width, back, front, height (its own space: +z faces the road)
const ROAD = 14.1;                                   // the driveway runs out to here (the kerb)
const BAYS = [
  { key: "nightjar", x: -2.6, z: -0.5, h: 0 },
  { key: "wraith", x: 3.5, z: -0.5, h: -0.35 },
];
const AWAY = 220;                                    // left further off than this, it goes home (m)
export const GARAGE = { x: 0, z: 0, yaw: 0, map: [] };

// Boxes [x0, y0, z0, x1, y1, z1] as one mesh, textures laid at `tile` metres.
function boxes(name, list, mat, xf, tile = 1) {
  const pos = [], nrm = [], uv = [], idx = [];
  const face = (n, q, u) => {
    const b = pos.length / 3;
    q.forEach(([x, y, z], i) => {
      pos.push(xf.cx + x * xf.c + z * xf.s, y, xf.cz - x * xf.s + z * xf.c);
      nrm.push(n[0] * xf.c + n[2] * xf.s, n[1], -n[0] * xf.s + n[2] * xf.c);
      uv.push(u[i][0] / tile, u[i][1] / tile);
    });
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  for (const [x0, y0, z0, x1, y1, z1] of list) {
    for (const [x, n] of [[x0, -1], [x1, 1]]) face([n, 0, 0], [[x, y0, z0], [x, y1, z0], [x, y1, z1], [x, y0, z1]], [[z0, y0], [z0, y1], [z1, y1], [z1, y0]]);
    for (const [y, n] of [[y0, -1], [y1, 1]]) face([0, n, 0], [[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);
    for (const [z, n] of [[z0, -1], [z1, 1]]) face([0, 0, n], [[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]);
  }
  return mesh(name, pos, nrm, uv, idx, mat);
}
function mesh(name, pos, nrm, uv, idx, mat) {
  const m = new BABYLON.Mesh(name, scene), vd = new BABYLON.VertexData();
  vd.positions = pos;
  vd.normals = nrm;
  vd.uvs = uv;
  vd.indices = idx;
  vd.applyToMesh(m);
  mat.backFaceCulling = false;
  m.material = mat;
  m.isPickable = false;
  m.freezeWorldMatrix();
  return m;
}
const textured = (name, tex, spec) => {
  const m = litMat(name, hex("#ffffff"), spec);
  m.diffuseTexture = tex;
  return m;
};
// The ceiling's light: a honeycomb of thin white lines, seen from below.
function honeycomb(xf, mat) {
  const pos = [], nrm = [], uv = [], idx = [], R = 0.86, w = 0.04, seen = new Set(), y = H - 0.08;
  const line = (ax, az, bx, bz) => {
    const k = [(ax + bx).toFixed(1), (az + bz).toFixed(1)].join();
    if (seen.has(k)) return;
    seen.add(k);
    const l = Math.hypot(bx - ax, bz - az), nx = (-(bz - az) / l) * w, nz = ((bx - ax) / l) * w, b = pos.length / 3;
    for (const [x, z] of [[ax + nx, az + nz], [bx + nx, bz + nz], [bx - nx, bz - nz], [ax - nx, az - nz]]) {
      pos.push(xf.cx + x * xf.c + z * xf.s, y, xf.cz - x * xf.s + z * xf.c);
      nrm.push(0, -1, 0);
      uv.push(0, 0);
    }
    idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  for (let i = -4; i <= 4; i++)
    for (let j = -2; j <= 2; j++) {
      const cx = i * R * 1.5, cz = (j + (i & 1 ? 0.5 : 0)) * R * Math.sqrt(3) - 0.4;
      if (Math.abs(cz + 0.2) > 4.2) continue;
      for (let k = 0; k < 6; k++) {
        const a = (k * Math.PI) / 3, b = a + Math.PI / 3;
        line(cx + Math.cos(a) * R, cz + Math.sin(a) * R, cx + Math.cos(b) * R, cz + Math.sin(b) * R);
      }
    }
  return mesh("garageHexLights", pos, nrm, uv, idx, mat);
}

let bays = [];
// (x, z): the middle of the plot; yaw: the way its front faces
export function buildGarage(x, z, yaw) {
  Object.assign(GARAGE, { x, z, yaw });
  const xf = makeXF(x, z, yaw), T = 0.3, roof = H + 0.42;
  // ---- materials
  const concrete = textured("garageConcreteM", canvasTex("garageConcreteT", 256, (g, S) => {
    g.fillStyle = "#55585c";
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${Math.random() < 0.5 ? "20,22,24" : "150,154,158"},.05)`;
      g.fillRect(Math.random() * S, Math.random() * S, 2 + Math.random() * 9, 1 + Math.random() * 3);
    }
    g.fillStyle = "rgba(20,22,24,.55)"; // the joints and the tie holes of the shutter boards
    g.fillRect(0, 0, S, 2);
    g.fillRect(0, 0, 2, S);
    for (const a of [0.12, 0.88]) for (const b of [0.15, 0.85]) g.fillRect(a * S - 2, b * S - 2, 5, 5);
  }), 0.06);
  const cedar = textured("garageCedarM", canvasTex("garageCedarT", 256, (g, S) => {
    for (let i = 0; i < 8; i++) {
      const k = 0.85 + ((i * 37) % 10) / 34;
      g.fillStyle = `rgb(${(112 * k) | 0},${(72 * k) | 0},${(44 * k) | 0})`;
      g.fillRect((i * S) / 8, 0, S / 8, S);
      g.fillStyle = "rgba(50,28,14,.12)";
      for (let j = 0; j < 9; j++) g.fillRect((i * S) / 8 + ((j * 13) % 30), 0, 1.5, S);
      g.fillStyle = "rgba(18,10,6,.8)";
      g.fillRect((i * S) / 8, 0, 3, S);
    }
  }), 0.08);
  const floorM = textured("garageFloorM", canvasTex("garageFloorT", 512, (g, S) => {
    g.fillStyle = "#3b3e42";
    g.fillRect(0, 0, S, S);
    for (let i = 0; i < 2600; i++) {
      const v = (Math.random() * 60 + 40) | 0;
      g.fillStyle = `rgba(${v},${v + 2},${v + 5},.35)`;
      g.fillRect(Math.random() * S, Math.random() * S, 1.5, 1.5);
    }
  }), 0.16);
  floorM.specularPower = 40;
  const steel = litMat("garageSteelM", hex("#1a1c1f"), 0.3);
  const cabinet = litMat("garageCabinetM", hex("#26292d"), 0.35);
  const bronze = litMat("garageBronzeM", hex("#6b4c30"), 0.4);
  const rubber = litMat("garageRubberM", hex("#17181a"), 0.05);
  const glass = litMat("garageGlassM", hex("#1c2a30"), 0.7);
  glass.alpha = 0.22;
  const drive = flatMat("garageDriveM", hex("#8a8781"));
  drive.zOffset = -2;
  const strips = flatMat("garageLightM", hex("#eef2f5"), 1);
  const wall = litMat("garageWallM", hex("#33363a"), 0.12);
  // (lamps inside, day and night)
  for (const [m, k] of [[floorM, 0.16], [wall, 0.13], [cabinet, 0.06], [bronze, 0.07], [steel, 0.03]]) m.emissiveColor = new C3(k, k * 0.98, k * 0.95);

  // ---- ground: the driveway, the polished floor, a disc of light under each
  boxes("garageDrive", [[-W - T, 0, FRONT, W + T, 0.03, FRONT + 0.6], [-6.4, 0, FRONT + 0.6, 6.4, 0.03, 8.6], [-3.9, 0, 8.6, 3.9, 0.03, ROAD]], drive, xf);
  // (never drawn: it tells grass.js nothing grows under the floor)
  boxes("garageBare", [[-W - T, 0, BACK - T, W + T, 0.03, FRONT]], drive, xf).isVisible = false;
  const parts = [];
  parts.push(boxes("garageFloor", [[-W, 0, BACK, W, 0.05, FRONT]], floorM, xf, 3));
  // ---- shell: concrete sides and roof, a cedar ceiling edge, steel fascia
  parts.push(boxes("garageShell", [
    [-W - T, 0, BACK - T, -W, H, FRONT + 0.5], [W, 0, BACK - T, W + T, H, FRONT + 0.5],
    [-W, 0, BACK - T, W, 1.15, BACK], [-W, 3.3, BACK - T, W, H, BACK], [2.0, 1.15, BACK - T, W, 3.3, BACK],
    [-W - T - 0.25, H + 0.1, BACK - 0.6, W + T + 0.25, roof, FRONT + 1.7],
  ], concrete, xf, 2.4));
  parts.push(boxes("garageCedar", [
    [-W - T - 0.2, H, BACK - 0.5, W + T + 0.2, H + 0.1, FRONT + 1.6],
    [-W - T - 0.05, 0.3, BACK, -W - T, H, FRONT + 0.2], [W + T, 0.3, BACK, W + T + 0.05, H, FRONT + 0.2],
  ], cedar, xf, 1.6));
  parts.push(boxes("garageSteel", [
    [-W - T - 0.3, H + 0.08, FRONT + 1.7, W + T + 0.3, roof + 0.06, FRONT + 1.76],
    [-W, H - 0.38, FRONT - 0.1, W, H, FRONT + 0.3], // the shutter's housing over the door
    [-W, 0, FRONT - 0.05, -W + 0.12, H, FRONT + 0.25], [W - 0.12, 0, FRONT - 0.05, W, H, FRONT + 0.25],
    [-6.9, 1.15, BACK - 0.2, -6.82, 3.3, BACK - 0.05], [-3.95, 1.15, BACK - 0.2, -3.87, 3.3, BACK - 0.05], [-1.0, 1.15, BACK - 0.2, -0.92, 3.3, BACK - 0.05], [1.92, 1.15, BACK - 0.2, 2.0, 3.3, BACK - 0.05],
    [-W, 1.12, BACK - 0.22, 2.0, 1.2, BACK - 0.02], [-W, 3.25, BACK - 0.22, 2.0, 3.32, BACK - 0.02],
    [-W + 0.02, H - 0.9, BACK, -W + 0.06, H - 0.86, FRONT], [W - 0.06, H - 0.9, BACK, W - 0.02, H - 0.86, FRONT],
  ], steel, xf));
  // ---- inside: lined walls, a run of cabinets, tools, spare tyres
  parts.push(boxes("garageLining", [
    [-W, 0.05, BACK, -W + 0.04, H, FRONT - 0.05], [W - 0.04, 0.05, BACK, W, H, FRONT - 0.05], [2.0, 1.15, BACK, W, H, BACK + 0.04], [-W, 0.05, BACK, W, 1.12, BACK + 0.03],
  ], wall, xf));
  const units = [];
  for (let i = 0; i < 8; i++) units.push([-W + 0.12 + i * 1.12, 0.12, BACK + 0.06, -W + 1.2 + i * 1.12, 0.88, BACK + 0.6]);
  units.push([2.4, 1.5, BACK + 0.04, 6.9, 3.1, BACK + 0.09]);
  units.push([5.5, 0.12, BACK + 0.06, 6.95, 1.25, BACK + 0.66]);
  parts.push(boxes("garageCabinets", units, cabinet, xf));
  const trim = [[-W + 0.08, 0.88, BACK + 0.04, 1.7, 0.94, BACK + 0.66]];
  for (let i = 0; i < 8; i++) trim.push([-W + 0.2 + i * 1.12, 0.78, BACK + 0.6, -W + 1.12 + i * 1.12, 0.8, BACK + 0.62]);
  for (let i = 0; i < 5; i++) trim.push([5.6, 0.3 + i * 0.2, BACK + 0.66, 6.85, 0.32 + i * 0.2, BACK + 0.685]);
  parts.push(boxes("garageTrim", trim, bronze, xf));
  // (spanners in a row, growing; a hammer, a saw, two long bars)
  const tools = [];
  for (let i = 0; i < 9; i++) tools.push([2.7 + i * 0.2, 2.9 - 0.3 - i * 0.055, BACK + 0.09, 2.75 + i * 0.2, 2.9, BACK + 0.115], [2.68 + i * 0.2, 2.88, BACK + 0.09, 2.77 + i * 0.2, 2.95, BACK + 0.12]);
  tools.push([4.9, 2.0, BACK + 0.09, 4.96, 2.75, BACK + 0.13], [4.78, 2.75, BACK + 0.09, 5.08, 2.87, BACK + 0.17], [5.3, 1.75, BACK + 0.09, 5.35, 2.95, BACK + 0.13], [5.5, 1.75, BACK + 0.09, 5.55, 2.95, BACK + 0.13], [5.8, 2.6, BACK + 0.09, 6.6, 2.78, BACK + 0.11], [2.7, 1.7, BACK + 0.09, 4.5, 1.74, BACK + 0.24]);
  parts.push(boxes("garageTools", tools, bronze, xf));
  const tyres = [];
  for (const [tx, tz, n] of [[6.75, -3.6, 4], [6.75, -2.7, 3]])
    for (let i = 0; i < n; i++) {
      const t = BABYLON.MeshBuilder.CreateTorus("t", { diameter: 0.56, thickness: 0.22, tessellation: LITE ? 10 : 20 }, scene);
      t.position.set(xf.cx + tx * xf.c + tz * xf.s, 0.17 + i * 0.225, xf.cz - tx * xf.s + tz * xf.c);
      tyres.push(t);
    }
  const stack = BABYLON.Mesh.MergeMeshes(tyres, true, true);
  stack.name = "garageTyres";
  stack.material = rubber;
  stack.isPickable = false;
  stack.freezeWorldMatrix();
  parts.push(stack);
  boxes("garageGlass", [[-W, 1.2, BACK - 0.13, 2.0, 3.27, BACK - 0.11]], glass, xf);
  // ---- light: the honeycomb, a line down each side wall, a ring round each bay
  honeycomb(xf, strips);
  boxes("garageStrips", [
    [-W + 0.04, 0.16, BACK, -W + 0.06, 0.19, FRONT - 0.2], [W - 0.06, 0.16, BACK, W - 0.04, 0.19, FRONT - 0.2],
    [2.4, 3.16, BACK + 0.05, 6.9, 3.19, BACK + 0.09],
    [-5.0, 0.05, -3.4, -4.96, 0.056, 2.4], [-0.24, 0.05, -3.4, -0.2, 0.056, 2.4], [-5.0, 0.05, -3.44, -0.2, 0.056, -3.4],
    [2.3, 0.05, -2.4, 2.34, 0.056, 1.4], [4.7, 0.05, -2.4, 4.74, 0.056, 1.4], [2.3, 0.05, -2.44, 4.74, 0.056, -2.4],
  ], strips, xf);
  // the name over the door
  const sign = new BABYLON.StandardMaterial("garageSignM", scene);
  sign.disableLighting = true;
  sign.emissiveTexture = canvasTex("garageSignT", 1024, (g, w, h) => {
    g.fillStyle = "#1a1c1f";
    g.fillRect(0, 0, w, h);
    g.fillStyle = "#d9d3c8";
    g.font = "600 62px 'Segoe UI', Arial";
    g.textAlign = "center";
    g.textBaseline = "middle";
    [..."NIGHTJAR WORKS"].forEach((c, i, l) => g.fillText(c, w / 2 + (i - (l.length - 1) / 2) * 62, h / 2 + 3));
  }, true, 96);
  const plate = [[2.05, 0.29], [-2.05, 0.29], [-2.05, -0.09], [2.05, -0.09]], z1 = FRONT + 1.775;
  mesh("garageSign", plate.flatMap(([a, b]) => [xf.cx + a * xf.c + z1 * xf.s, H + 0.19 + b, xf.cz - a * xf.s + z1 * xf.c]), plate.flatMap(() => [xf.s, 0, xf.c]), [0, 1, 1, 1, 1, 0, 0, 0], [0, 1, 2, 0, 2, 3], sign);

  // ---- lamps of its own, on nothing else (out of their range they're nothing)
  const at = (a, y, b) => new BABYLON.Vector3(xf.cx + a * xf.c + b * xf.s, y, xf.cz - a * xf.s + b * xf.c);
  const lamp = new BABYLON.PointLight("garageLamp", at(0, H - 0.65, 3.6), scene);
  lamp.diffuse = new C3(1, 0.97, 0.92);
  lamp.specular = new C3(0.5, 0.5, 0.48);
  lamp.intensity = 2.3;
  lamp.range = 16;
  lamp.shadowEnabled = false;
  lamp.includedOnlyMeshes = parts;

  // (dark paint drinks it up: the pair get their own, one from each side)
  for (const [a, b, k] of [[-6.4, 2.6, 5], [5.9, 2.6, 5]]) {
    const spot = new BABYLON.PointLight("garageSpot", at(a, H - 1.1, b), scene);
    spot.diffuse = lamp.diffuse;
    spot.specular = lamp.specular;
    spot.intensity = k;
    spot.range = 10;
    spot.shadowEnabled = false;
    spot.includedOnlyMeshes = [UNIQUE.nightjar, UNIQUE.wraith];
  }

  // ---- what you bump into
  setXF(xf);
  addSolid(-W - T, 0, BACK - T, -W, H, FRONT + 0.5);
  addSolid(W, 0, BACK - T, W + T, H, FRONT + 0.5);
  addSolid(-W, 0, BACK - T, W, H, BACK);
  addSolid(-W, 0, BACK, 1.7, 0.94, BACK + 0.66);
  addSolid(5.5, 0, BACK, 6.95, 1.25, BACK + 0.68);
  addSolid(6.3, 0, -4.0, 7.2, 0.95, -2.3);
  addSolid(-W - T - 0.25, H - 0.38, BACK - 0.6, W + T + 0.25, roof, FRONT + 1.7);
  clearXF();
  const c = (a, b) => [xf.cx + a * xf.c + b * xf.s, xf.cz - a * xf.s + b * xf.c];
  GARAGE.map.push({ color: "#3f4348", pts: [c(-W - T, BACK - T), c(W + T, BACK - T), c(W + T, FRONT + 0.5), c(-W - T, FRONT + 0.5)] });
  GARAGE.door = { x: c(0, FRONT + 2)[0], z: c(0, FRONT + 2)[1] };
  bays = BAYS.map((b) => {
    const [bx, bz] = c(b.x, b.z);
    return { ...b, x: bx, z: bz, h: yaw + b.h, v: null };
  });
  for (const b of bays) b.v = park(b);
}
function park(b) {
  return makeVehicle(UNIQUE[b.key], b.x, b.z, b.h, terrainH(b.x, b.z) + 0.05);
}
// Back in its bay, as good as new.
function home(b) {
  const v = b.v;
  if (v.solid) removeSolid(v.solid);
  v.mesh.unfreezeWorldMatrix();
  v.mesh.position.set(b.x, terrainH(b.x, b.z) + 0.05, b.z);
  v.mesh.rotation.set(0, b.h, 0);
  v.heading = v.travel = b.h;
  v.speed = v.hits = v.lean = v.pitch = v.roll = v.fall = v.fallT = v.wobble = 0;
  v.solid = vehicleSolid(v);
  v.mesh.freezeWorldMatrix();
}
// A few times a second. pos: you; driving: the vehicle you're in; busy: the
// ones still rolling by themselves (main.js's loose).
let wait = 0;
export function updateGarage(dt, pos, driving, busy) {
  if ((wait -= dt) > 0) return;
  wait = 0.5;
  for (const b of bays) {
    const v = b.v;
    if (v === driving || busy.includes(v)) continue;
    // (never on top of you)
    const clear = Math.hypot(pos.x - b.x, pos.z - b.z) > 4;
    if (!vehicles.includes(v)) {
      if (clear) b.v = park(b); // (it went down in the water)
      continue;
    }
    const p = v.mesh.position;
    if (Math.hypot(p.x - b.x, p.z - b.z) < 0.5) continue;
    if (clear && Math.hypot(p.x - pos.x, p.z - pos.z) > AWAY) home(b);
  }
}
