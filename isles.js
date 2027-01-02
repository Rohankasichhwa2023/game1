// isles.js — the Stormholm Isles: a rugged Nordic archipelago out in the
// ocean. Sail or fly off the city's west, south or east coast into the sea
// mist and you come out of it off the isles' matching coast (main.js; the
// mist banks out here are isleGen.js GATE).
//
// None of it exists until you first cross the mist (main.js shows a loading
// screen while it's raised); after that leaving just switches it off. Like
// the Himalayas it's built far from town (realm.js ISLE), so the two are
// never drawn together.
//
//   land      isleGen.js shapes it (an 8 m height grid over 12.8 km). Drawn
//             as 800 m chunks, each at four levels of detail (8/16/32/40 m)
//             picked by distance, with skirts hiding the seams; the finest
//             level is built on demand as you approach. isleShaders.js
//             blends grass, rock, sand and snow per pixel.
//   water     an ocean that follows you, with foam rolling onto every shore
//             (read from a height texture of the islands); rivers and
//             waterfalls as flowing ribbons with spray at the foot of the
//             big falls.
//   forests   pines and birches (and boulders) as thin instances, kept per
//             terrain chunk in three static versions (near / mid / far, the
//             far one a third of the trees in simple cones): tens of
//             thousands of trees, two draw calls per chunk in view.
//   Ravensvik the village: longhouses with thatched roofs and smoking
//             chimneys, a great hall, a palisade, watchtowers with braziers,
//             docks with longships (and rowing boats you can take — there
//             are no motorboats or planes out here), a stone arena on the
//             headland, rune stones.
//   sky       a moody overcast dome, cloud banks you can fly through, mist
//             lying in the valleys, god rays when the sun is low, flocks of
//             gulls and ravens, and an optional storm (rain, lightning,
//             thunder, whitecaps). While you're here the camera runs through
//             a DefaultRenderingPipeline: bloom, colour grading, vignette.
//   dragons   two black dragons wheeling over the peaks and fjords (dragon.js).
//   horses    saddled horses by every village and market square, to ride (horse.js).
import { GFX } from "./gfx.js";
import { scene, camera, sun, hemi, glow, hex, V3, C3, clamp, canvasTex, radialTex, addSolidR, state } from "./engine.js";
import { ISLE } from "./realm.js";
import * as IG from "./isleGen.js";
import "./isleShaders.js";
import { spawnRowboats } from "./vehicles.js";
import { buildFolk, updateFolk, folkScare, loadFolkModels } from "./isleFolk.js";
import { buildDragons, updateDragons } from "./dragon.js";
import { buildHorses, updateHorses, scareHorses, noticeHorses } from "./horse.js";
import { buildBrooms, updateBrooms } from "./broom.js";
import { buildIsleLine, trainMapData } from "./train.js";
import { buildAcademyGate, updateAcademyGate, gateWorld, GATE } from "./academyGate.js";
import { CASTLE, PITCH, castleClear, castleForest, castlePaths } from "./castleLayout.js";
import { buildCastle, castleNight } from "./castle.js";
import { shadowsOn, bindShadows } from "./shadows.js";
import { surfaceOn, bindSurface } from "./surface.js";
import { leafyTree, pineTree } from "./fractalTree.js";
import { treeMaterial } from "./foliage.js";
import { setObstacles } from "./isleObstacles.js";

const { GS, GE, gAt, isleGround, isleSmooth, isleNy, riverNear, riverPaths, PEAKS, ISLANDS, FJORDS, CANYON, ARCHES, SITES, perlin, fbm, sstep } = IG;
const MB = BABYLON.MeshBuilder;
const SEA_Y = 0.045;
let seed = 5531;
const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rr = (a, b) => a + (b - a) * R();
const toW = (u, v) => [ISLE.x + u, ISLE.z + v];
const lerp = (a, b, t) => a + (b - a) * t;
const L3 = (a, b, t) => new C3(a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t);
const tick = () => new Promise((r) => setTimeout(r, 0));

let root = null,
  built = false,
  active = false;
export const islesBuilt = () => built;
export const islePlan = () => plan; // (the villages' layout: for the map and tests)
export const islesRoot = () => root;

// ---------------------------------------------------------------- the villages' plan (positions only; built later)
// Every settlement (isleGen.js SETTLEMENTS) gets a square in the middle, its
// longhouses round it with their doors facing in, a pier if the sea is
// close, a watchtower and odds and ends; Ravensvik (the first) also has the
// great hall, the harbour, the arena road and the airstrip road. The doors,
// the square, the pier's end and the work spots are where its villagers go
// (isleFolk.js).
const VIL = SITES.village;
const plan = { dock: null, dockDir: null, houses: [], hall: null, paths: [], towns: [] };
const hamletMoor = []; // (the small villages' rowing boats: { x, z, heading })
const SETS = IG.SETTLEMENTS;
// a house's corners on dry, level ground (within `tol` of the terrace), clear of everything planned so far
function houseFits(town, u, v, yaw, len, wid, tol = 3) {
  for (const h of town.houses) if (Math.hypot(h.u - u, h.v - v) < (h.len + len) / 2 + 4) return false;
  for (const [tu, tv] of town.towers) if (Math.hypot(tu - u, tv - v) < len / 2 + 7) return false;
  if (town.plazaR && Math.hypot(u - town.plaza.u, v - town.plaza.v) < town.plazaR + len / 2 + 4) return false; // (a market's square: kept clear)
  if (pathDist(u, v, town.streets) < wid / 2 + 7) return false;
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 1.25]]) {
    const [du, dv] = rot(yaw, (a * wid) / 2, (b * len) / 2);
    const g = isleGround(u + du, v + dv);
    if (g < 2.2 || Math.abs(g - town.h) > tol) return false;
  }
  return true;
}
function addHouse(town, u, v, yaw, len, wid, big = false) {
  const h = { u, v, yaw, len, wid, turf: R() < 0.3, big };
  town.houses.push(h);
  // its door (and the spot just outside it)
  const [du, dv] = rot(yaw, 0, len / 2 + 2.6);
  town.doors.push({ u: u + du, v: v + dv });
  return h;
}
// the nearest water from (u, v): { s (metres), x, z (direction) } (or null within `max`)
function nearestSea(u, v, max) {
  let best = null;
  for (let k = 0; k < 48; k++) {
    const a = (k / 48) * Math.PI * 2,
      x = Math.sin(a),
      z = Math.cos(a);
    for (let s = 20; s < max; s += 4)
      if (isleGround(u + x * s, v + z * s) < 0.9) {
        if (!best || s < best.s) best = { s, x, z };
        break;
      }
  }
  return best;
}
function planVillage() {
  for (const S of SETS) {
    const town = { S, name: S.name, u: S.u, v: S.v, r: S.r, h: isleGround(S.u, S.v), houses: [], doors: [], streets: [], dock: null, dockDir: null, towers: [], props: [], work: [] };
    plan.towns.push(town);
    if (S.main) planRavensvik(town);
    else if (S.market) planMarket(town);
    else planHamlet(town);
    // the rest of the longhouses, round the square, doors facing in
    for (let tries = 0; tries < 1400 && town.houses.length < S.houses; tries++) {
      const a = R() * Math.PI * 2,
        d = rr(30, town.r * 0.88);
      const u = town.u + Math.sin(a) * d,
        v = town.v + Math.cos(a) * d;
      const len = rr(15, 24),
        wid = rr(6.8, 8.6);
      const yaw = Math.atan2(town.u - u, town.v - v) + rr(-0.3, 0.3);
      if (houseFits(town, u, v, yaw, len, wid, S.main || S.market ? 6 : 3)) addHouse(town, u, v, yaw, len, wid);
    }
    // woodpiles and haystacks at the edge, a fish rack by the water
    for (let k = 0; k < 4 + Math.round(town.r / 60); k++) {
      const a = R() * Math.PI * 2,
        d = rr(town.r * 0.5, town.r * 0.95),
        u = town.u + Math.sin(a) * d,
        v = town.v + Math.cos(a) * d;
      if (town.houses.some((h) => Math.hypot(h.u - u, h.v - v) < h.len / 2 + 5) || pathDist(u, v, town.streets) < 5 || isleGround(u, v) < 2) continue;
      const kind = R() < 0.5 ? "wood" : "hay";
      town.props.push({ kind, u, v, yaw: R() * 6.28 });
      if (kind === "wood") town.work.push({ u: u + 2.2, v, face: Math.atan2(-2.2, 0) });
    }
  }
  // Ravensvik's own lists (as before)
  const rv = plan.towns[0];
  plan.houses = rv.houses.filter((h) => h !== plan.hall);
  for (const t of plan.towns) for (const s of t.streets) plan.paths.push(s);
}
function planRavensvik(town) {
  // the shore: walk from the village toward the cove until the water
  const cove = { u: -2780, v: -1080 };
  let dx = cove.u - VIL.u,
    dz = cove.v - VIL.v;
  const l = Math.hypot(dx, dz);
  dx /= l;
  dz /= l;
  let s = 0;
  while (s < 600 && isleGround(VIL.u + dx * s, VIL.v + dz * s) > 0.9) s += 2;
  plan.dock = { u: VIL.u + dx * (s - 6), v: VIL.v + dz * (s - 6) };
  plan.dockDir = { x: dx, z: dz };
  town.dock = plan.dock;
  town.dockDir = plan.dockDir;
  town.dockEnd = { u: plan.dock.u + dx * 85, v: plan.dock.v + dz * 85 };
  // the great hall, up at the top of the village, its door end toward the harbour
  plan.hall = { u: VIL.u + 150, v: VIL.v + 25, yaw: Math.atan2(dx, dz), len: 40, wid: 12.5 };
  // the streets: docks up to the hall, out to the arena, out to the airstrip
  const street = [[plan.dock.u, plan.dock.v], [plan.hall.u - 26, plan.hall.v - 5]];
  town.streets.push(street, [[VIL.u + 60, VIL.v + 40], [SITES.arena.u + 20, SITES.arena.v - 60]], [[plan.hall.u + 10, plan.hall.v + 20], [VIL.u + 260, VIL.v + 140], [SITES.strip.a[0] - 40, SITES.strip.a[1] - 10]]);
  addHouse(town, plan.hall.u, plan.hall.v, plan.hall.yaw, plan.hall.len, plan.hall.wid, true);
  plan.hall = town.houses[0];
  // the old houses, now turned to face the green
  const spots = [[-60, 95], [15, 125], [85, 140], [-115, 45], [-35, 40], [45, -45], [115, -75], [-85, -65], [-15, -115], [70, -145], [185, -95], [205, 110], [-160, -25], [-120, 130], [140, 80]];
  for (const [du, dv] of spots) {
    const u = VIL.u + du,
      v = VIL.v + dv,
      yaw = Math.atan2(-du, -dv) + rr(-0.25, 0.25);
    const len = rr(17, 25),
      wid = rr(7, 8.6);
    if (houseFits(town, u, v, yaw, len, wid, 6)) addHouse(town, u, v, yaw, len, wid);
  }
  town.towers = SITES.towers.slice();
  town.plaza = { u: VIL.u + 10, v: VIL.v - 5 };
  town.props.push({ kind: "fire", u: town.plaza.u, v: town.plaza.v, yaw: 0 });
  town.work.push({ u: town.dockEnd.u, v: town.dockEnd.v, face: Math.atan2(dx, dz), fish: true });
}
// A market town: a broad square in the middle ringed with market stalls
// (awnings, counters, goods), a well at its centre, four streets out from
// it, the town hall just off the square, a watchtower or two on the edge.
// The stall-keepers stand behind their counters (town.stalls: isleFolk.js).
function planMarket(town) {
  town.plaza = { u: town.u, v: town.v };
  town.plazaR = 36;
  town.stalls = [];
  const a0 = R() * (Math.PI / 2);
  for (let k = 0; k < 4; k++) {
    const a = a0 + (k * Math.PI) / 2;
    town.streets.push([
      [town.u + Math.sin(a) * (town.plazaR - 4), town.v + Math.cos(a) * (town.plazaR - 4)],
      [town.u + Math.sin(a) * town.r * 0.96, town.v + Math.cos(a) * town.r * 0.96],
    ]);
  }
  // the stalls: a ring round the square, facing in (none across a street)
  for (let k = 0; k < 12; k++) {
    const a = a0 + ((k + 0.5) / 12) * Math.PI * 2,
      u = town.u + Math.sin(a) * 27,
      v = town.v + Math.cos(a) * 27,
      yaw = Math.atan2(town.u - u, town.v - v);
    town.props.push({ kind: "stall", u, v, yaw, goods: k % 4 });
    // (the keeper: behind the counter, looking out over the square)
    town.stalls.push({ u: u - Math.sin(yaw) * 1.5, v: v - Math.cos(yaw) * 1.5, face: yaw });
  }
  town.props.push({ kind: "well", u: town.u, v: town.v, yaw: a0 });
  // the town hall, between two streets, its door to the square
  for (const d of [62, 70, 80]) {
    const a = a0 + Math.PI / 4,
      u = town.u + Math.sin(a) * d,
      v = town.v + Math.cos(a) * d,
      yaw = Math.atan2(town.u - u, town.v - v);
    if (houseFits(town, u, v, yaw, 32, 11, 6)) {
      addHouse(town, u, v, yaw, 32, 11, true);
      break;
    }
  }
  // watchtowers on the edge
  for (const da of [Math.PI * 1.25, Math.PI * 0.75, Math.PI * 1.75]) {
    const a = a0 + da,
      u = town.u + Math.sin(a) * town.r * 0.9,
      v = town.v + Math.cos(a) * town.r * 0.9;
    if (isleGround(u, v) > 2 && town.towers.length < 2) town.towers.push([u, v]);
  }
}
function planHamlet(town) {
  town.plaza = { u: town.u, v: town.v };
  // a pier, if the sea is near
  const sea = nearestSea(town.u, town.v, 340);
  if (sea) {
    town.dockDir = { x: sea.x, z: sea.z };
    town.dock = { u: town.u + sea.x * (sea.s - 6), v: town.v + sea.z * (sea.s - 6) };
    town.dockEnd = { u: town.dock.u + sea.x * 36, v: town.dock.v + sea.z * 36 };
    town.streets.push([[town.u + sea.x * 14, town.v + sea.z * 14], [town.dock.u, town.dock.v]]);
  }
  // a hall for the bigger ones, on the far side of the square from the sea
  const away = sea ? Math.atan2(-sea.x, -sea.z) : R() * 6.28;
  if (town.S.houses >= 10) {
    const u = town.u + Math.sin(away) * 34,
      v = town.v + Math.cos(away) * 34;
    const yaw = Math.atan2(town.u - u, town.v - v);
    if (houseFits(town, u, v, yaw, 26, 10)) addHouse(town, u, v, yaw, 26, 10, true);
  }
  // a watchtower on the landward edge
  for (const da of [0.6, -0.6, 1.2]) {
    const a = away + da,
      u = town.u + Math.sin(a) * town.r * 0.85,
      v = town.v + Math.cos(a) * town.r * 0.85;
    if (isleGround(u, v) > 2) {
      town.towers.push([u, v]);
      break;
    }
  }
  // the fire pit in the square
  town.props.push({ kind: "fire", u: town.u, v: town.v, yaw: 0 });
}
// the village nearest (u, v), and how far its edge is (negative inside)
function nearTown(u, v) {
  let best = null,
    bd = 1e9;
  for (const S of SETS) {
    const d = Math.hypot(u - S.u, v - S.v) - S.r;
    if (d < bd) {
      bd = d;
      best = S;
    }
  }
  return { S: best, d: bd };
}
function pathDist(u, v, paths) {
  let best = 1e9;
  for (const pts of paths)
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i],
        [bx, bz] = pts[i + 1];
      const ex = bx - ax,
        ez = bz - az,
        l2 = ex * ex + ez * ez;
      const t = clamp(((u - ax) * ex + (v - az) * ez) / l2, 0, 1);
      const d = Math.hypot(u - ax - ex * t, v - az - ez * t);
      if (d < best) best = d;
    }
  return best;
}
// pathDist(u, v, plan.paths), for when only the near tracks matter: the
// same distance if it's under PG_R, else PG_R (or more). Every track segment
// is filed in a grid under each cell its box (grown by PG_R) touches, so a
// point only looks at the few near it, not every track on the isles (that
// walk was ~1.3 s of their build: the ground is asked about at every vertex).
// Re-filed if plan.paths has grown since.
const PG = 32,
  PG_R = 7;
let pgrid = null,
  pgridN = -1;
function nearPathDist(u, v) {
  if (pgridN !== plan.paths.length) {
    pgrid = new Map();
    pgridN = plan.paths.length;
    for (const pts of plan.paths)
      for (let i = 0; i < pts.length - 1; i++) {
        const [ax, az] = pts[i],
          [bx, bz] = pts[i + 1];
        const i0 = Math.floor((Math.min(ax, bx) - PG_R) / PG),
          i1 = Math.floor((Math.max(ax, bx) + PG_R) / PG),
          j0 = Math.floor((Math.min(az, bz) - PG_R) / PG),
          j1 = Math.floor((Math.max(az, bz) + PG_R) / PG);
        for (let gi = i0; gi <= i1; gi++)
          for (let gj = j0; gj <= j1; gj++) {
            const k = gi * 65536 + gj;
            let c = pgrid.get(k);
            if (!c) pgrid.set(k, (c = []));
            c.push(ax, az, bx, bz);
          }
      }
  }
  const c = pgrid.get(Math.floor(u / PG) * 65536 + Math.floor(v / PG));
  let best = PG_R;
  if (c)
    for (let i = 0; i < c.length; i += 4) {
      const ax = c[i],
        az = c[i + 1],
        ex = c[i + 2] - ax,
        ez = c[i + 3] - az,
        l2 = ex * ex + ez * ez;
      const t = clamp(((u - ax) * ex + (v - az) * ez) / l2, 0, 1);
      const d = Math.hypot(u - ax - ex * t, v - az - ez * t);
      if (d < best) best = d;
    }
  return best;
}
// worn ground: the village green and the tracks
function dirtK(u, v) {
  const { S, d } = nearTown(u, v);
  if (d > 1300 && Math.abs(u - SITES.strip.a[0]) > 1200) return 0;
  const dv = d + S.r;
  let k = d < 0 ? (1 - sstep(S.r * 0.35, S.r * 0.95, dv)) * clamp(0.35 + fbm(u / 40, v / 40, 2) * 1.4, 0, 0.8) : 0;
  const pd = nearPathDist(u, v); // (≥ 7 m adds nothing: the sstep below is 1 there)
  k = Math.max(k, (1 - sstep(2, 7, pd)) * 0.85);
  return k;
}

// ---------------------------------------------------------------- what the ground is like (every 16 m)
// ambient occlusion (hollows darker, crests a touch lighter), forest floor,
// wet river banks
const AS = 16,
  AN = (2 * GE) / AS + 1;
let aAO = null,
  aFor = null,
  aWet = null;
function forestK(u, v, h, ny) {
  if (h < 2.5 || h > 430 || ny < 0.8) return 0;
  if (castleClear(u, v)) return 0; // (Hogwarts, its grounds and bridges)
  let k = sstep(-0.1, 0.16, fbm(u / 650 + 7.7, v / 650 - 3.1, 3) + 0.06);
  k = Math.max(k, castleForest(u, v)); // (the Forbidden Forest)
  k *= (1 - sstep(260, 430, h)) * sstep(0.8, 0.9, ny) * sstep(2.5, 9, h);
  if (k <= 0) return 0;
  for (const S of SETS) k *= sstep(S.r + 15, S.r + 100, Math.hypot(u - S.u, v - S.v));
  k *= sstep(SITES.arena.r + 20, SITES.arena.r + 80, Math.hypot(u - SITES.arena.u, v - SITES.arena.v));
  const st = SITES.strip,
    [ax, az] = st.a,
    [bx, bz] = st.b,
    len = Math.hypot(bx - ax, bz - az),
    ux = (bx - ax) / len,
    uz = (bz - az) / len;
  const s = (u - ax) * ux + (v - az) * uz,
    d = Math.abs((u - ax) * uz - (v - az) * ux);
  if (s > -200 && s < len + 200) k *= sstep(st.hw + 30, st.hw + 80, d);
  const r = riverNear(u, v);
  if (r && r.d < r.p.w + 14) k *= sstep(r.p.w + 3, r.p.w + 14, r.d);
  return k;
}
async function buildAttrs(progress) {
  aAO = new Uint8Array(AN * AN);
  aFor = new Uint8Array(AN * AN);
  aWet = new Uint8Array(AN * AN);
  let last = performance.now();
  for (let j = 0; j < AN; j++) {
    for (let i = 0; i < AN; i++) {
      const k = j * AN + i,
        gi = i * 2,
        gj = j * 2,
        h = gAt(gi, gj);
      if (h < -6) {
        aAO[k] = 212;
        continue;
      }
      let a1 = 0,
        a2 = 0;
      for (const [di, dj] of [[3, 0], [-3, 0], [0, 3], [0, -3], [2, 2], [-2, 2], [2, -2], [-2, -2]]) {
        a1 += gAt(gi + di, gj + dj);
        a2 += gAt(gi + di * 3, gj + dj * 3);
      }
      const occ = clamp((a1 / 8 - h) / 16, -1, 1) * 0.5 + clamp((a2 / 8 - h) / 40, -1, 1) * 0.5;
      aAO[k] = Math.round(clamp(1 - 0.5 * Math.max(0, occ) + 0.1 * Math.max(0, -occ), 0.42, 1.1) * 200);
      const u = -GE + i * AS,
        v = -GE + j * AS;
      const dx = (gAt(gi + 1, gj) - gAt(gi - 1, gj)) / 16,
        dz = (gAt(gi, gj + 1) - gAt(gi, gj - 1)) / 16;
      const ny = 1 / Math.sqrt(dx * dx + 1 + dz * dz);
      aFor[k] = Math.round(forestK(u, v, h, ny) * 255);
      const r = riverNear(u, v);
      if (r && r.d < r.p.w + 16) aWet[k] = Math.round((1 - sstep(r.p.w, r.p.w + 16, r.d)) * 200);
    }
    if (performance.now() - last > 50) {
      progress(j / AN);
      await tick();
      last = performance.now();
    }
  }
}
function attrBil(A, u, v) {
  const fx = clamp((u + GE) / AS, 0, AN - 1.001),
    fz = clamp((v + GE) / AS, 0, AN - 1.001);
  const i = Math.floor(fx),
    j = Math.floor(fz),
    tx = fx - i,
    tz = fz - j,
    k = j * AN + i;
  const a = A[k] + (A[k + 1] - A[k]) * tx,
    b = A[k + AN] + (A[k + AN + 1] - A[k + AN]) * tx;
  return a + (b - a) * tz;
}

// ---------------------------------------------------------------- the islands' height texture (for the sea's foam and the mist)
let hTex = null;
// ---------------------------------------------------------------- the deep woods
// A few stretches of forest (and the Forbidden Forest by the castle) grow far
// thicker than the rest: tall pines a few metres apart, and a mist that closes
// in once you're among them — easy to lose your way in. Picked from the forest
// map (the most thickly wooded spots well away from the towns), so no paths
// or villages are swallowed. (Their own RNG: the rest of the isles come out
// exactly as before.)
const deepWoods = [];
function pickDeepWoods() {
  // (the thickest forest first; if that gives too few, settle for thinner)
  for (const need of [0.35, 0.25, 0.15]) {
    pickDeepWoodsAt(need);
    if (deepWoods.length >= 4) return;
  }
}
function pickDeepWoodsAt(need) {
  const cands = [];
  for (let v = -GE + 700; v < GE - 700; v += 160)
    for (let u = -GE + 700; u < GE - 700; u += 160) {
      let sum = 0, lo = 1;
      for (const [du, dv] of [[0, 0], [250, 0], [-250, 0], [0, 250], [0, -250], [180, 180], [-180, 180], [180, -180], [-180, -180]]) {
        const f = attrBil(aFor, u + du, v + dv) / 255;
        sum += f;
        lo = Math.min(lo, f);
      }
      if (lo < need) continue;
      if (SETS.some((S) => Math.hypot(u - S.u, v - S.v) < S.r + 450)) continue;
      if (Math.hypot(u - CASTLE.u, v - CASTLE.v) < 1300) continue; // (the Forbidden Forest is its own)
      cands.push({ u, v, sc: sum / 9 });
    }
  cands.sort((a, b) => b.sc - a.sc);
  for (const c of cands) {
    if (deepWoods.length >= 4) break;
    if (deepWoods.some((w) => Math.hypot(w.u - c.u, w.v - c.v) < 1600)) continue;
    deepWoods.push({ u: c.u, v: c.v, r: 400 });
  }
}
// how deep in the deep woods (u, v) is: 0 … 1
function deepK(u, v) {
  let k = 0;
  for (const w of deepWoods) {
    const d = Math.hypot(u - w.u, v - w.v);
    if (d < w.r) k = Math.max(k, sstep(w.r, w.r * 0.65, d));
  }
  if (Math.abs(u - CASTLE.u) < 800 && Math.abs(v - CASTLE.v) < 800) k = Math.max(k, sstep(0.45, 0.8, castleForest(u, v)));
  return k;
}
let dseed = 90127;
const DR = () => (dseed = (dseed * 16807) % 2147483647) / 2147483647;

const HT = AN; // one texel every 16 m
function buildHeightTex() {
  const d = new Uint8Array(HT * HT * 4);
  for (let j = 0; j < HT; j++)
    for (let i = 0; i < HT; i++) {
      const h = gAt(i * 2, j * 2),
        k = (j * HT + i) * 4;
      d[k] = Math.round(clamp((h + 64) / 128, 0, 1) * 255);
      d[k + 1] = Math.round(clamp(h / 1000, 0, 1) * 255);
      d[k + 3] = 255;
    }
  hTex = new BABYLON.RawTexture(d, HT, HT, BABYLON.Engine.TEXTUREFORMAT_RGBA, scene, false, false, BABYLON.Texture.BILINEAR_SAMPLINGMODE, BABYLON.Engine.TEXTURETYPE_UNSIGNED_BYTE);
  hTex.wrapU = hTex.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
}
const H_RECT = () => new BABYLON.Vector4(ISLE.x - GE, ISLE.z - GE, 1 / (2 * GE), 0);

// ---------------------------------------------------------------- materials
const FOG_U = ["fogColor", "fogRange", "hazeK"];
const M = {};
function shaderMat(name, sh, attributes, uniforms, samplers = [], opts = {}) {
  const m = new BABYLON.ShaderMaterial(name, scene, { vertex: sh, fragment: sh }, { attributes, uniforms, samplers: opts.shadows ? [...samplers, "pcDepth", "pcMap"] : samplers, uniformBuffers: opts.shadows ? ["PcssU"] : [], defines: [...(opts.shadows && shadowsOn() ? ["#define PCSS"] : []), ...(opts.turf ? ["#define TURF"] : [])], needAlphaBlending: !!opts.alpha });
  if (opts.turf) m.onBindObservable.add(() => bindSurface(m.getEffect()));
  if (opts.shadows && shadowsOn()) m.onBindObservable.add(() => bindShadows(m.getEffect()));
  if (opts.alpha) {
    m.disableDepthWrite = true;
    m.backFaceCulling = false;
  }
  return m;
}
function makeMaterials() {
  M.terrain = shaderMat("isleTerrainM", "isleTerrain", ["position", "normal", "color"], ["world", "viewProjection", "camPos", "sunDir", "sunCol", "skyAmb", "groundAmb", "snowLine", "wet", ...FOG_U], surfaceOn() ? ["sfColour"] : [], { shadows: true, turf: surfaceOn() });
  M.terrain.setFloat("snowLine", 520);
  M.sea = shaderMat("isleSeaM", "isleSea", ["position"], ["world", "viewProjection", "time", "storm", "camPos", "toSun", "sunCol", "dayLight", "skyColor", "deepColor", "shallowColor", "hRect", ...FOG_U], ["hmap"]);
  M.sea.setColor3("deepColor", new C3(0.03, 0.1, 0.14));
  M.sea.setColor3("shallowColor", new C3(0.1, 0.27, 0.27));
  M.sea.setTexture("hmap", hTex);
  M.sea.setVector4("hRect", H_RECT());
  M.river = shaderMat("isleRiverM", "isleRiver", ["position", "uv", "color"], ["world", "viewProjection", "time", "camPos", "skyColor", "dayLight", ...FOG_U]);
  M.river.zOffset = -2;
  M.river.backFaceCulling = false;
  M.sky = shaderMat("isleSkyM", "isleSky", ["position"], ["worldViewProjection", "zenith", "horizon", "sunDir", "sunCol", "cloudLit", "cloudDark", "cover", "time", "flash"]);
  M.sky.backFaceCulling = false;
  M.cloud = shaderMat("isleCloudM", "isleCloud", ["position", "normal", "uv", "uv2", "color"], ["viewProjection", "camRight", "camUp", "drift", "wrap", "camPos", "litCol", "darkCol", "sunDir", "sunCol", "flash", "fogColor", "fogRange"], ["puff"], { alpha: true });
  M.mist = shaderMat("isleMistM", "isleMist", ["position", "uv"], ["world", "viewProjection", "time", "camPos", "mistCol", "alphaK", "hRect", ...FOG_U], ["hmap"], { alpha: true });
  M.mist.setTexture("hmap", hTex);
  M.mist.setVector4("hRect", H_RECT());
}
function std(name, col, spec = 0.03) {
  const m = new BABYLON.StandardMaterial(name, scene);
  m.diffuseColor = col;
  m.specularColor = new C3(spec, spec, spec);
  return m;
}
function texStd(name, tex, spec = 0.03) {
  const m = new BABYLON.StandardMaterial(name, scene);
  m.diffuseTexture = tex;
  m.specularColor = new C3(spec, spec, spec);
  return m;
}
function emis(name, col) {
  const m = new BABYLON.StandardMaterial(name, scene);
  m.disableLighting = true;
  m.emissiveColor = col;
  return m;
}

// ---------------------------------------------------------------- terrain chunks
const CH = 800,
  NC = (2 * GE) / CH,
  STEPS = [8, 16, 32, 40], // (each must divide 800 (and 400, for the finest) into whole cells)
  LOD_D = [650, 1700, 3700].map((d) => d * GFX.land);
const chunks = [];
function setupChunks() {
  for (let cj = 0; cj < NC; cj++)
    for (let ci = 0; ci < NC; ci++) {
      const i0 = (ci * CH) / GS,
        j0 = (cj * CH) / GS,
        n = CH / GS;
      let lo = 1e9,
        hi = -1e9;
      for (let j = 0; j <= n; j += 2)
        for (let i = 0; i <= n; i += 2) {
          const h = gAt(i0 + i, j0 + j);
          if (h < lo) lo = h;
          if (h > hi) hi = h;
        }
      if (hi < -0.6) continue; // all under the sea
      const u0 = -GE + ci * CH,
        v0 = -GE + cj * CH;
      chunks.push({ ci, cj, u0, v0, i0, j0, lo, hi, cx: ISLE.x + u0 + CH / 2, cz: ISLE.z + v0 + CH / 2, m: [null, null, null, null], cur: -1, seen: 0 });
    }
}
// A chunk's mesh at one level. The finest level (8 m, ~10,000 vertices) is
// made a quarter at a time, one quarter a frame, under a node that's only
// switched on once all four are there: building it whole in one go was a
// visible hitch every time you came near a new chunk.
function buildChunk(c, lod) {
  if (lod === 0) {
    while (!c.m[0]) buildQuarter(c);
    return c.m[0];
  }
  const m = chunkGeom(c, lod, c.u0, c.v0, c.i0, c.j0, CH);
  m.parent = root;
  m.freezeWorldMatrix();
  c.m[lod] = m;
  return m;
}
function buildQuarter(c) {
  if (!c.q0) {
    c.q0 = new BABYLON.TransformNode(`isleLand${c.ci}_${c.cj}_0`, scene);
    c.q0.parent = root;
    c.q0.setEnabled(false);
    c.q0.done = 0;
  }
  const q = c.q0.done,
    qi = q % 2,
    qj = q >> 1,
    half = CH / 2;
  const m = chunkGeom(c, 0, c.u0 + qi * half, c.v0 + qj * half, c.i0 + (qi * half) / GS, c.j0 + (qj * half) / GS, half);
  m.parent = c.q0;
  m.setEnabled(true);
  m.freezeWorldMatrix();
  if (++c.q0.done === 4) {
    c.m[0] = c.q0;
    c.q0 = null;
  }
}
function chunkGeom(c, lod, U0, V0, I0, J0, size) {
  const step = STEPS[lod],
    s = step / GS,
    n = size / step + 1;
  // (a step that doesn't divide the chunk into whole cells — or the 8 m grid
  // into whole samples — makes indices past the vertices: giant stray walls)
  if (!Number.isInteger(n) || !Number.isInteger(s)) throw new Error(`isles: terrain step ${step} m doesn't fit a ${size} m chunk`);
  const nv = n * n + 4 * n;
  const pos = new Float32Array(nv * 3),
    nrm = new Float32Array(nv * 3),
    col = new Float32Array(nv * 4),
    hs = new Float32Array(n * n);
  const e = Math.max(1, s);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const gi = I0 + i * s,
        gj = J0 + j * s,
        k = j * n + i;
      const h = gAt(gi, gj);
      hs[k] = h;
      const u = U0 + i * step,
        v = V0 + j * step;
      pos[k * 3] = ISLE.x + u;
      pos[k * 3 + 1] = h;
      pos[k * 3 + 2] = ISLE.z + v;
      const dx = (gAt(gi + e, gj) - gAt(gi - e, gj)) / (2 * e * GS),
        dz = (gAt(gi, gj + e) - gAt(gi, gj - e)) / (2 * e * GS);
      const l = Math.sqrt(dx * dx + 1 + dz * dz);
      nrm[k * 3] = -dx / l;
      nrm[k * 3 + 1] = 1 / l;
      nrm[k * 3 + 2] = -dz / l;
      if (h < -3) {
        col[k * 4] = 1;
        col[k * 4 + 3] = 0;
        continue;
      }
      col[k * 4] = attrBil(aAO, u, v) / 200;
      col[k * 4 + 1] = attrBil(aFor, u, v) / 255;
      col[k * 4 + 2] = attrBil(aWet, u, v) / 200;
      col[k * 4 + 3] = lod < 2 ? dirtK(u, v) : 0;
    }
  const idx = new Uint16Array((n - 1) * (n - 1) * 6 + 4 * (n - 1) * 12);
  let ni = 0;
  const tri = (a, b, cc) => {
    idx[ni++] = a;
    idx[ni++] = b;
    idx[ni++] = cc;
  };
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      const a = j * n + i,
        b = a + 1,
        cc = a + n,
        d = cc + 1;
      // (wholly under the sea: never seen — the opaque water covers it, and
      // the sea shader shows the shallows itself; left out, it can't fight
      // the water surface for depth far off and make the coast shimmer)
      if (hs[a] < -0.6 && hs[b] < -0.6 && hs[cc] < -0.6 && hs[d] < -0.6) continue;
      // split along the flatter diagonal (as isleGround does), upper side the front
      if (Math.abs(hs[a] - hs[d]) < Math.abs(hs[b] - hs[cc])) {
        tri(a, d, cc);
        tri(a, b, d);
      } else {
        tri(a, b, cc);
        tri(b, d, cc);
      }
    }
  // skirts down from every edge, hiding cracks against coarser neighbours
  const depth = 6 + step * 1.5;
  let sv = n * n;
  const edges = [
    (t) => t, // south row
    (t) => (n - 1) * n + t, // north row
    (t) => t * n, // west column
    (t) => t * n + n - 1, // east column
  ];
  for (const at of edges) {
    const first = sv;
    for (let t = 0; t < n; t++, sv++) {
      const k = at(t);
      pos[sv * 3] = pos[k * 3];
      pos[sv * 3 + 1] = pos[k * 3 + 1] - depth;
      pos[sv * 3 + 2] = pos[k * 3 + 2];
      for (let q = 0; q < 3; q++) nrm[sv * 3 + q] = nrm[k * 3 + q];
      for (let q = 0; q < 4; q++) col[sv * 4 + q] = col[k * 4 + q];
    }
    for (let t = 0; t < n - 1; t++) {
      const e0 = at(t),
        e1 = at(t + 1),
        s0 = first + t,
        s1 = first + t + 1;
      if (hs[e0] < -0.6 && hs[e1] < -0.6) continue;
      tri(e0, e1, s1);
      tri(e0, s1, s0);
      tri(e0, s1, e1);
      tri(e0, s0, s1);
    }
  }
  const m = new BABYLON.Mesh(`isleLand${c.ci}_${c.cj}_${lod}`, scene);
  // (all of it under the sea: no triangles, so no geometry at all. Given an
  // empty index list, Babylon draws it as if it had none — as many indices
  // as vertices, out of an empty buffer — and WebGL refuses that every frame:
  // "glDrawElements: Insufficient buffer size")
  if (!ni) {
    m.setEnabled(false);
    return m;
  }
  const vd = new BABYLON.VertexData();
  vd.positions = pos;
  vd.normals = nrm;
  vd.colors = col;
  vd.indices = idx.subarray(0, ni);
  vd.applyToMesh(m, false);
  m.material = M.terrain;
  m.isPickable = false;
  m.doNotSyncBoundingInfo = true;
  m.setEnabled(false);
  return m;
}
// which level each chunk wants: from the camera's distance to its box
let buildQueue = [];
function chunkDist(c, p) {
  const dx = Math.max(0, Math.abs(p.x - c.cx) - CH / 2),
    dz = Math.max(0, Math.abs(p.z - c.cz) - CH / 2),
    dy = Math.max(0, p.y - c.hi, c.lo - p.y);
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}
let chunkT = 0;
function updateChunks(p, dt) {
  chunkT += dt;
  const now = performance.now();
  if (chunkT > 0.12) {
    chunkT = 0;
    buildQueue.length = 0;
    for (const c of chunks) {
      const d = chunkDist(c, p);
      // (a little hysteresis so a chunk on the line doesn't flicker)
      let want = d < LOD_D[0] ? 0 : d < LOD_D[1] ? 1 : d < LOD_D[2] ? 2 : 3;
      if (c.cur >= 0 && want !== c.cur) {
        const edge = LOD_D[Math.min(want, c.cur)];
        if (Math.abs(d - edge) < 60) want = c.cur;
      }
      if (!c.m[want]) {
        buildQueue.push({ c, lod: want, d });
        // meanwhile: the nearest level that is built
        for (let l = want; l < 4; l++)
          if (c.m[l]) {
            want = l;
            break;
          }
      }
      if (want !== c.cur) {
        if (c.cur >= 0 && c.m[c.cur]) c.m[c.cur].setEnabled(false);
        c.m[want].setEnabled(true);
        c.cur = want;
      }
      updateChunkTrees(c, d); // (the trees for the level the land is now drawn at)
      if (want === 0) c.seen = now;
    }
    buildQueue.sort((a, b) => a.d - b.d);
    // finest meshes far behind you are dropped (memory)
    for (const c of chunks)
      if (c.m[0] && c.cur !== 0 && now - c.seen > 30000) {
        c.m[0].dispose();
        c.m[0] = null;
      }
  }
  // build a little each frame: a quarter of a fine chunk, or one coarser chunk
  while (buildQueue.length) {
    const { c, lod } = buildQueue[0];
    if (c.m[lod]) {
      buildQueue.shift();
      continue;
    }
    if (lod > 0) buildChunk(c, lod);
    else buildQuarter(c);
    if (c.m[lod]) buildQueue.shift();
    break;
  }
}

// ---------------------------------------------------------------- the sea
let seaMesh = null;
function buildSea() {
  seaMesh = MB.CreateGround("isleSeaSurf", { width: 26000, height: 26000, subdivisions: 1 }, scene);
  seaMesh.material = M.sea;
  seaMesh.position.y = SEA_Y;
  seaMesh.parent = root;
  seaMesh.isPickable = false;
  seaMesh.alwaysSelectAsActiveMesh = true;
}

// ---------------------------------------------------------------- rivers and waterfalls
const sprays = [];
function buildRivers() {
  const pos = [],
    uv = [],
    col = [],
    idx = [];
  for (const r of riverPaths) {
    const P = r.pts;
    if (P.length < 3) continue;
    // how much each point is falling (smoothed so the foam eases in)
    const fall = P.map((p, i) => {
      let f = 0;
      for (let k = -2; k <= 2; k++) if (P[i + k] && P[i + k].fall) f += 1 - Math.abs(k) * 0.3;
      return clamp(f / 2.2, 0, 1);
    });
    const base = pos.length / 3;
    for (let i = 0; i < P.length; i++) {
      const a = P[Math.max(0, i - 1)],
        b = P[Math.min(P.length - 1, i + 1)];
      let tx = b.u - a.u,
        tz = b.v - a.v;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      const w = P[i].w + 2.5,
        y = P[i].surf + 0.12;
      const steep = i > 0 ? clamp((P[i - 1].surf - P[i].surf) / 6, 0, 1) : 0;
      for (const sd of [-1, 1]) {
        const [x, z] = toW(P[i].u + tz * w * sd, P[i].v - tx * w * sd);
        pos.push(x, y, z);
        uv.push(sd < 0 ? 0 : 1, P[i].s);
        col.push(fall[i], steep, 0, 1);
      }
    }
    for (let i = 0; i < P.length - 1; i++) {
      const a = base + i * 2;
      idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    // spray at the foot of the biggest drop
    let best = null,
      run = null;
    for (let i = 0; i < P.length; i++) {
      if (P[i].fall) {
        if (!run) run = { top: P[i], bot: P[i] };
        run.bot = P[i];
      } else if (run) {
        if (!best || run.top.surf - run.bot.surf > best.top.surf - best.bot.surf) best = run;
        run = null;
      }
    }
    if (run && (!best || run.top.surf - run.bot.surf > best.top.surf - best.bot.surf)) best = run;
    if (best && best.top.surf - best.bot.surf > 20) {
      const [x, z] = toW(best.bot.u, best.bot.v);
      sprays.push({ x, y: best.bot.surf, z, h: best.top.surf - best.bot.surf, w: best.bot.w, name: r.name, top: best.top });
    }
  }
  const m = new BABYLON.Mesh("isleRivers", scene);
  const vd = new BABYLON.VertexData();
  vd.positions = pos;
  vd.uvs = uv;
  vd.colors = col;
  vd.indices = idx;
  vd.applyToMesh(m);
  m.material = M.river;
  m.parent = root;
  m.isPickable = false;
  m.freezeWorldMatrix();
  // spray: white mist boiling up where the falls land
  const tex = radialTex("isleSprayT", [
    [0, "rgba(255,255,255,0.85)"],
    [0.5, "rgba(240,245,250,0.35)"],
    [1, "rgba(230,240,250,0)"],
  ]);
  for (const s of sprays) {
    const ps = new BABYLON.ParticleSystem("isleSpray", 160, scene);
    ps.particleTexture = tex;
    ps.emitter = new V3(s.x, s.y + 1, s.z);
    ps.minEmitBox = new V3(-s.w, 0, -s.w);
    ps.maxEmitBox = new V3(s.w, 2, s.w);
    ps.color1 = new BABYLON.Color4(1, 1, 1, 0.5);
    ps.color2 = new BABYLON.Color4(0.9, 0.94, 1, 0.35);
    ps.colorDead = new BABYLON.Color4(1, 1, 1, 0);
    ps.minSize = 3;
    ps.maxSize = 7 + s.h * 0.05;
    ps.minLifeTime = 2.5;
    ps.maxLifeTime = 4.5;
    ps.emitRate = 32;
    ps.direction1 = new V3(-1.5, 2, -1.5);
    ps.direction2 = new V3(1.5, 4.5, 1.5);
    ps.minEmitPower = 0.8;
    ps.maxEmitPower = 1.8;
    ps.gravity = new V3(0, -0.3, 0);
    ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
    s.ps = ps;
    s.on = false;
  }
}

// ---------------------------------------------------------------- shapes and textures
function paint(m, rgb, vary = 0.1) {
  const n = m.getTotalVertices(),
    c = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    const k = 1 + (R() - 0.5) * vary;
    c[i * 4] = rgb[0] * k;
    c[i * 4 + 1] = rgb[1] * k;
    c[i * 4 + 2] = rgb[2] * k;
    c[i * 4 + 3] = 1;
  }
  m.setVerticesData(BABYLON.VertexBuffer.ColorKind, c);
  return m;
}
function merged(name, parts, mat) {
  const m = parts.length === 1 ? parts[0] : BABYLON.Mesh.MergeMeshes(parts, true, true);
  m.name = name;
  m.material = mat;
  m.parent = root;
  m.isPickable = false;
  return m;
}
// knock a flat-shaded ball into a rough rock, coloured per face (moss on top)
function roughen(mesh, amount, tint) {
  const K = BABYLON.VertexBuffer,
    p = mesh.getVerticesData(K.PositionKind),
    ix = mesh.getIndices(),
    nrm = [],
    c = new Float32Array((p.length / 3) * 4);
  for (let i = 0; i < p.length; i += 3) {
    const x = Math.round(p[i] * 1e3) / 1e3,
      y = Math.round(p[i + 1] * 1e3) / 1e3,
      z = Math.round(p[i + 2] * 1e3) / 1e3;
    const k = 1 + amount * (perlin(x * 2.3 + y * 1.7 + 5.2, z * 2.3 - y * 1.9 + 8.1) + 0.5 * perlin(x * 5.1 - y * 3.3, z * 4.7 + y * 2.9 + 3.4));
    p[i] *= k;
    p[i + 1] *= k;
    p[i + 2] *= k;
  }
  BABYLON.VertexData.ComputeNormals(p, ix, nrm);
  for (let i = 0; i < p.length / 3; i++) {
    const [r, g, b] = tint(nrm[i * 3 + 1], Math.abs(perlin(nrm[i * 3] * 4.3 + 2.7, nrm[i * 3 + 2] * 4.3 + nrm[i * 3 + 1] * 3.1)));
    c.set([r, g, b, 1], i * 4);
  }
  mesh.setVerticesData(K.PositionKind, p);
  mesh.setVerticesData(K.NormalKind, nrm);
  mesh.setVerticesData(K.ColorKind, c);
}
const rockTint = (up, n) => {
  if (up > 0.72) return [0.26 + n * 0.1, 0.33 + n * 0.08, 0.17];
  const k = 0.33 + 0.2 * n + 0.06 * up;
  return [k, k * 0.98, k * 0.95];
};
function noisyCanvas(ctx, W, H, base, n, a, lo, hi) {
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < n; i++) {
    const v = lo + Math.floor(R() * (hi - lo));
    ctx.fillStyle = `rgba(${v},${v * 0.92},${v * 0.8},${a})`;
    ctx.fillRect(R() * W, R() * H, 1 + R() * 3, 1 + R() * 3);
  }
}
function textures() {
  const T = {};
  T.plank = canvasTex("islePlankT", 256, (ctx, W, H) => {
    noisyCanvas(ctx, W, H, "#4a3424", 2600, 0.25, 30, 110);
    for (let x = 0; x < W; x += 32) {
      ctx.fillStyle = "rgba(15,10,6,0.85)";
      ctx.fillRect(x, 0, 3, H);
      ctx.fillStyle = `rgba(${90 + R() * 40},${62 + R() * 25},${40 + R() * 15},0.25)`;
      ctx.fillRect(x + 3, 0, 29, H);
      for (let i = 0; i < 9; i++) {
        ctx.strokeStyle = "rgba(25,15,8,0.35)";
        ctx.beginPath();
        const gx = x + 6 + R() * 22;
        ctx.moveTo(gx, 0);
        ctx.bezierCurveTo(gx + R() * 6 - 3, H * 0.3, gx + R() * 6 - 3, H * 0.6, gx + R() * 4 - 2, H);
        ctx.stroke();
      }
    }
  });
  T.thatch = canvasTex("isleThatchT", 256, (ctx, W, H) => {
    ctx.fillStyle = "#7a6337";
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 2600; i++) {
      const x = R() * W,
        y = R() * H,
        l = 10 + R() * 26,
        v = 70 + R() * 90;
      ctx.strokeStyle = `rgba(${v * 1.25},${v * 1.02},${v * 0.55},0.55)`;
      ctx.lineWidth = 1 + R();
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + R() * 4 - 2, y + l);
      ctx.stroke();
    }
    for (let y = 0; y < H; y += 42) {
      ctx.fillStyle = "rgba(40,30,12,0.35)";
      ctx.fillRect(0, y, W, 5);
    }
  });
  T.turf = canvasTex("isleTurfT", 256, (ctx, W, H) => {
    noisyCanvas(ctx, W, H, "#4d5a2c", 4000, 0.4, 40, 140);
    for (let i = 0; i < 1400; i++) {
      ctx.fillStyle = `rgba(${60 + R() * 50},${80 + R() * 60},${30 + R() * 20},0.5)`;
      ctx.fillRect(R() * W, R() * H, 2, 4 + R() * 4);
    }
  });
  T.stone = canvasTex("isleStoneT", 256, (ctx, W, H) => {
    ctx.fillStyle = "#3c3b39";
    ctx.fillRect(0, 0, W, H);
    for (let y = 0, row = 0; y < H; y += 32, row++)
      for (let x = (row % 2) * -24; x < W; x += 48) {
        const v = 95 + R() * 50;
        ctx.fillStyle = `rgb(${v},${v * 0.98},${v * 0.94})`;
        ctx.fillRect(x + 2, y + 2, 44 + R() * 4 - 2, 28);
        ctx.fillStyle = "rgba(255,255,255,0.08)";
        ctx.fillRect(x + 2, y + 2, 44, 4);
        ctx.fillStyle = `rgba(70,90,40,${R() * 0.3})`;
        ctx.fillRect(x + 2, y + 2, 10 + R() * 30, 6 + R() * 10);
      }
  });
  T.sail = canvasTex("isleSailT", 256, (ctx, W, H) => {
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = i % 2 ? "#e9dfc8" : "#9b2a22";
      ctx.fillRect((i * W) / 8, 0, W / 8 + 1, H);
    }
    noisyCanvas(ctx, 0, 0, "#000", 0, 0, 0, 0);
    ctx.fillStyle = "rgba(60,40,20,0.15)";
    for (let i = 0; i < 1500; i++) ctx.fillRect(R() * W, R() * H, 2, 2);
  });
  T.rune = canvasTex("isleRuneT", 128, (ctx, W, H) => {
    noisyCanvas(ctx, W, H, "#6d6a63", 1500, 0.35, 60, 150);
    // a carved serpent band with marks along it (an invented script)
    ctx.strokeStyle = "rgba(150,40,30,0.85)";
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.moveTo(W * 0.5, H * 0.95);
    ctx.bezierCurveTo(W * 0.05, H * 0.75, W * 0.95, H * 0.45, W * 0.2, H * 0.2);
    ctx.bezierCurveTo(W * 0.1, H * 0.1, W * 0.6, H * 0.02, W * 0.75, H * 0.15);
    ctx.stroke();
    ctx.strokeStyle = "rgba(30,25,22,0.8)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 26; i++) {
      const x = W * (0.15 + R() * 0.7),
        y = H * (0.1 + R() * 0.8);
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x, y + 9);
      ctx.moveTo(x, y + 2 + R() * 4);
      ctx.lineTo(x + (R() < 0.5 ? -4 : 4), y + R() * 6);
      ctx.stroke();
    }
  });
  return T;
}
function boxUV(w, h, d, t) {
  const V = BABYLON.Vector4;
  return [new V(0, 0, w / t, h / t), new V(0, 0, w / t, h / t), new V(0, 0, d / t, h / t), new V(0, 0, d / t, h / t), new V(0, 0, w / t, d / t), new V(0, 0, w / t, d / t)];
}
// a box w × h × d standing on y, centred on (x, z), turned by yaw
function box(bin, w, h, d, x, y, z, yaw = 0, tile = 2.5) {
  const m = MB.CreateBox("ib", { width: w, height: h, depth: d, faceUV: boxUV(w, h, d, tile), wrap: true }, scene);
  m.position.set(x, y + h / 2, z);
  m.rotation.y = yaw;
  bin.push(m);
  return m;
}
function cyl(bin, dia, h, x, y, z, tess = 8, dTop = dia) {
  const m = MB.CreateCylinder("ic", { height: h, diameterTop: dTop, diameterBottom: dia, tessellation: tess }, scene);
  m.position.set(x, y + h / 2, z);
  bin.push(m);
  return m;
}
// local (along a yawed frame) → world offset
const rot = (yaw, a, b) => [Math.cos(yaw) * a + Math.sin(yaw) * b, -Math.sin(yaw) * a + Math.cos(yaw) * b];
// A thatched roof: two slopes along local z with the ridge curving up at
// both ends; eaves overhang the walls. (Custom mesh: positions, uvs.)
function roofMesh(len, wid, rise, over, sag) {
  const n = 10,
    pos = [],
    uv = [],
    idx = [];
  const W = wid / 2 + over,
    Lh = len / 2 + over * 0.7;
  for (const sd of [-1, 1]) {
    const b = pos.length / 3;
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        z = -Lh + 2 * Lh * t,
        e = (2 * t - 1) * (2 * t - 1);
      const ry = rise + sag * e,
        ey = -0.35 + sag * 0.25 * e;
      const slope = Math.hypot(W, ry - ey);
      pos.push(sd * W, ey, z, 0, ry, z);
      uv.push((t * 2 * Lh) / 3, 0, (t * 2 * Lh) / 3, slope / 3);
    }
    for (let i = 0; i < n; i++) {
      const a = b + i * 2;
      if (sd < 0) idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      else idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
  }
  const nrm = [];
  BABYLON.VertexData.ComputeNormals(pos, idx, nrm);
  const m = new BABYLON.Mesh("roof", scene);
  const vd = new BABYLON.VertexData();
  vd.positions = pos;
  vd.uvs = uv;
  vd.normals = nrm;
  vd.indices = idx;
  vd.applyToMesh(m);
  return m;
}
// the triangle of wall under a gable
function gableMesh(wid, rise) {
  const pos = [-wid / 2, 0, 0, wid / 2, 0, 0, 0, rise, 0],
    idx = [0, 1, 2, 0, 2, 1],
    uv = [0, 0, wid / 2.5, 0, wid / 5, rise / 2.5],
    nrm = [];
  BABYLON.VertexData.ComputeNormals(pos, idx, nrm);
  const m = new BABYLON.Mesh("gable", scene);
  const vd = new BABYLON.VertexData();
  vd.positions = pos;
  vd.uvs = uv;
  vd.normals = nrm;
  vd.indices = idx;
  vd.applyToMesh(m);
  return m;
}

// ---------------------------------------------------------------- Ravensvik
const chimneys = [],
  flames = [];
let liveChim = [],
  chimT = 0;
let flameMat = null,
  winMat = null,
  curTown = 0; // (which village is being built: its chimneys are marked with it)
function groundBox(u, v, yaw, hw, hd) {
  let lo = 1e9,
    hi = -1e9;
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, 0]]) {
    const [du, dv] = rot(yaw, a * hw, b * hd);
    const h = isleGround(u + du, v + dv);
    lo = Math.min(lo, h);
    hi = Math.max(hi, h);
  }
  return { lo, hi };
}
const burnHouses = [];
function longhouse(B, h, big = false) {
  const { u, v, yaw, len, wid } = h;
  const [x, z] = toW(u, v);
  const g = groundBox(u, v, yaw, wid / 2, len / 2);
  const y = g.hi + 0.25;
  const wallH = big ? 4.2 : 3.0,
    rise = wid * (big ? 0.62 : 0.68);
  burnHouses.push({ x, z, yaw, hw: wid / 2, hd: len / 2, y0: y - 0.1 });
  // a stone footing down into the slope
  box(B.stone, wid + 0.6, y - g.lo + 1.2, len + 0.6, x, g.lo - 1.0, z, yaw, 2);
  // walls: upright planks
  for (const sd of [-1, 1]) {
    const [dx, dz] = rot(yaw, (sd * wid) / 2, 0);
    box(B.plank, 0.35, wallH, len, x + dx, y, z + dz, yaw);
    const [ex, ez] = rot(yaw, 0, (sd * len) / 2);
    box(B.plank, wid, wallH, 0.35, x + ex, y, z + ez, yaw);
    // the gable above each end wall
    const gm = gableMesh(wid, rise + 0.2);
    gm.position.set(x + ex, y + wallH, z + ez);
    gm.rotation.y = yaw;
    B.plank.push(gm);
    // crossed gable boards ("horns") at each end of the ridge
    const [hx, hz] = rot(yaw, 0, sd * (len / 2 + 0.6));
    for (const s2 of [-1, 1]) {
      const b = box(B.dark, 0.18, 2.6, 0.12, x + hx, y + wallH + rise - 0.6, z + hz, yaw, 1);
      b.rotation.z = s2 * 0.55;
      b.rotation.y = yaw;
    }
  }
  // the roof: thatch (or turf)
  const rf = roofMesh(len, wid, rise, 0.9, big ? 1.4 : 0.9);
  rf.position.set(x, y + wallH, z);
  rf.rotation.y = yaw;
  (h.turf ? B.turf : B.thatch).push(rf);
  // small shuttered windows along the long walls (they glow after dark)
  for (const sd of [-1, 1])
    for (const k of big ? [-0.32, -0.1, 0.12, 0.34] : [-0.22, 0.22]) {
      const [wx, wz] = rot(yaw, sd * (wid / 2 + 0.2), len * k);
      box(B.win, 0.08, 0.55, 0.9, x + wx, y + 1.3, z + wz, yaw, 1);
    }
  // a door on one gable end, with a little porch roof
  const [px, pz] = rot(yaw, 0, len / 2 + 0.2);
  box(B.dark, big ? 2.4 : 1.5, big ? 3.0 : 2.2, 0.25, x + px, y, z + pz, yaw, 1);
  // a ridge pole
  const rp = cyl(B.dark, 0.25, len + 1.2, x, y + wallH + rise - 0.1, z, 6);
  rp.rotation.x = Math.PI / 2;
  rp.rotation.y = yaw;
  rp.position.y = y + wallH + rise + 0.05;
  // a stone chimney on most roofs (smoke comes from it)
  if (big || R() < 0.85) {
    const [cx, cz] = rot(yaw, 0, len * rr(-0.2, 0.2));
    box(B.stone, 1.1, rise + 1.6, 1.1, x + cx, y + wallH + 0.4, z + cz, yaw, 1.5);
    chimneys.push({ x: x + cx, y: y + wallH + rise + 2.1, z: z + cz, t: curTown });
  }
  // solid
  addSolidR(x, z, yaw, wid / 2 + 0.35, len / 2 + 0.35, g.lo - 1, y + wallH + rise);
  // carved posts by the great hall's door, each with a brazier
  if (big) {
    for (const sd of [-1, 1]) {
      const [qx, qz] = rot(yaw, sd * 2.4, len / 2 + 2.2);
      cyl(B.dark, 0.5, 4.8, x + qx, y - 0.2, z + qz, 8);
      brazier(B, x + qx, y + 4.6, z + qz);
    }
  }
}
function brazier(B, x, y, z) {
  cyl(B.iron, 0.9, 0.45, x, y, z, 10, 1.2);
  const f = MB.CreateCylinder("isleFlame", { height: 1.3, diameterTop: 0, diameterBottom: 0.9, tessellation: 7 }, scene);
  f.position.set(x, y + 0.45 + 0.65, z);
  f.material = flameMat;
  f.parent = root;
  f.isPickable = false;
  glow.addIncludedOnlyMesh(f);
  flames.push(f);
}
function watchtower(B, u, v) {
  const [x, z] = toW(u, v);
  const g = groundBox(u, v, 0, 2.2, 2.2),
    y = g.lo - 0.3;
  const H = 9 + (g.hi - g.lo);
  for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
    cyl(B.dark, 0.42, H + 4.2, x + a * 1.7, y, z + b * 1.7, 6);
    addSolidR(x + a * 1.7, z + b * 1.7, 0, 0.25, 0.25, y, y + H + 4);
  }
  const top = y + H;
  box(B.plank, 4.6, 0.3, 4.6, x, top, z, 0, 2);
  for (const sd of [-1, 1]) {
    box(B.plank, 4.6, 1.1, 0.15, x, top + 0.3, z + sd * 2.25, 0, 2);
    box(B.plank, 0.15, 1.1, 4.6, x + sd * 2.25, top + 0.3, z, 0, 2);
  }
  const rf = MB.CreateCylinder("tr", { height: 2.6, diameterTop: 0, diameterBottom: 6.4, tessellation: 4 }, scene);
  rf.position.set(x, top + 4.2 + 1.3, z);
  rf.rotation.y = Math.PI / 4;
  B.thatch.push(rf);
  // a ladder up one side
  for (const sd of [-1, 1]) cyl(B.dark, 0.12, H, x + sd * 0.35, y, z - 2.0, 4);
  for (let k = 1; k < H / 0.45; k++) {
    const r = cyl(B.dark, 0.08, 0.7, x, y + k * 0.45, z - 2.0, 4);
    r.rotation.z = Math.PI / 2;
    r.position.y = y + k * 0.45;
  }
  brazier(B, x + 1.2, top + 0.3, z + 1.2);
}
function longship(B, x, z, yaw, y, sc = 1, sail = true) {
  const L = 22 * sc,
    n = 18,
    m = 8,
    pos = [],
    uv = [],
    idx = [];
  const W = (t) => 2.5 * sc * Math.pow(Math.sin(Math.PI * t), 0.6);
  const D = (t) => 1.1 * sc * Math.pow(Math.sin(Math.PI * t), 0.35) + 0.05;
  const SH = (t) => 0.9 * sc + 1.7 * sc * Math.pow(Math.abs(2 * t - 1), 3.2);
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      zz = -L / 2 + L * t;
    for (let k = 0; k <= m; k++) {
      const ph = -Math.PI / 2 + (Math.PI * k) / m;
      pos.push(W(t) * Math.sin(ph), SH(t) - (SH(t) + D(t)) * Math.pow(Math.cos(ph), 1.25), zz);
      uv.push((t * L) / 2.5, (k / m) * 2.2);
    }
  }
  for (let i = 0; i < n; i++)
    for (let k = 0; k < m; k++) {
      const a = i * (m + 1) + k,
        b = a + m + 1;
      idx.push(a, b, a + 1, a + 1, b, b + 1);
    }
  const nrm = [];
  BABYLON.VertexData.ComputeNormals(pos, idx, nrm);
  const hull = new BABYLON.Mesh("hull", scene);
  const vd = new BABYLON.VertexData();
  vd.positions = pos;
  vd.uvs = uv;
  vd.normals = nrm;
  vd.indices = idx;
  vd.applyToMesh(hull);
  hull.position.set(x, y, z);
  hull.rotation.y = yaw;
  B.hull.push(hull);
  // solid: boats bump off it, you can't walk through it
  addSolidR(x, z, yaw, 2.2 * sc, L / 2 - 1.5 * sc, y - 1.2 * sc, y + 1.7 * sc);
  const place = (mesh, lx, ly, lz) => {
    const [dx, dz] = rot(yaw, lx, lz);
    mesh.position.set(x + dx, y + ly, z + dz);
  };
  // the curled prow (a dragon's neck) and the stern post
  for (const [end, k] of [[1, 1], [-1, 0.7]]) {
    const path = [];
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * Math.PI * 1.35 * k;
      path.push(new V3(0, SH(end > 0 ? 1 : 0) - 0.3 + Math.sin(a) * 1.6 * sc * k + (i / 10) * 1.4 * sc, end * (L / 2 - 0.3 + (1 - Math.cos(a)) * 0.9 * sc)));
    }
    const tube = MB.CreateTube("prow", { path, radius: 0.22 * sc, tessellation: 6, cap: BABYLON.Mesh.CAP_ALL }, scene);
    tube.position.set(x, y, z);
    tube.rotation.y = yaw;
    B.dark.push(tube);
  }
  // shields along both sides
  for (const sd of [-1, 1])
    for (let i = 0; i < 9; i++) {
      const t = 0.22 + (i / 8) * 0.56;
      const s = MB.CreateCylinder("shield", { height: 0.08, diameter: 0.95 * sc, tessellation: 10 }, scene);
      paint(s, [[0.62, 0.12, 0.1], [0.85, 0.7, 0.25], [0.15, 0.25, 0.5], [0.86, 0.84, 0.78]][(i + (sd > 0 ? 1 : 0)) % 4], 0.05);
      place(s, sd * (W(t) + 0.05), SH(t) - 0.15, -L / 2 + L * t);
      s.rotation.z = Math.PI / 2;
      s.rotation.y = yaw;
      B.shield.push(s);
    }
  // mast, yard and sail
  const mast = cyl(B.dark, 0.3 * sc, 10 * sc, 0, 0, 0, 6);
  place(mast, 0, 0, 0);
  if (sail) {
    const yard = cyl(B.dark, 0.18 * sc, 8 * sc, 0, 0, 0, 5);
    yard.rotation.z = Math.PI / 2;
    place(yard, 0, 9.2 * sc, 0);
    yard.rotation.y = yaw;
    const sl = MB.CreatePlane("sail", { width: 7.4 * sc, height: 5.6 * sc, sideOrientation: BABYLON.Mesh.DOUBLESIDE }, scene);
    place(sl, 0, 6.3 * sc, 0.25);
    sl.rotation.y = yaw;
    B.sail.push(sl);
  }
}
// A small village's pier (walkable) with a longship tied up, and a rack of
// fish drying by the water.
function buildHamlet(B, t) {
  if (!t.dock) return;
  const dd = t.dockDir,
    pyaw = Math.atan2(dd.x, dd.z),
    deckY = 1.45,
    len = 34;
  let s0 = -20;
  while (s0 < 30 && isleGround(t.dock.u + dd.x * s0, t.dock.v + dd.z * s0) > deckY - 0.3) s0 += 1;
  const cu = t.dock.u + dd.x * (s0 + len / 2 - 3),
    cv = t.dock.v + dd.z * (s0 + len / 2 - 3);
  const [x, z] = toW(cu, cv);
  box(B.plank, 3.4, 0.35, len + 6, x, deckY - 0.35, z, pyaw, 3);
  const s = addSolidR(x, z, pyaw, 1.7, (len + 6) / 2, -3, deckY);
  s.walkOver = true;
  for (let k = -len / 2; k <= len / 2 + 3; k += 6)
    for (const sd of [-1, 1]) {
      const [px, pz] = rot(pyaw, sd * 1.6, k);
      cyl(B.dark, 0.3, deckY + 2.6, x + px, -3, z + pz, 6);
    }
  t.dockEnd = { u: cu + dd.x * (len / 2 - 1), v: cv + dd.z * (len / 2 - 1) };
  const [mx, mz] = rot(pyaw, 6, len * 0.1);
  longship(B, x + mx, z + mz, pyaw + (R() < 0.5 ? 0 : Math.PI), -0.25, 0.72, R() < 0.5);
  // a rowing boat on the other side (if the water's deep enough there)
  for (const k of [0.2, 0.3, 0.4]) {
    const [rx, rz] = rot(pyaw, -3.2, len * k);
    if (isleGround(x + rx - ISLE.x, z + rz - ISLE.z) < -0.9 && isleGround(x + rx - ISLE.x + dd.x * 3, z + rz - ISLE.z + dd.z * 3) < -0.9) {
      hamletMoor.push({ x: x + rx, z: z + rz, heading: pyaw });
      break;
    }
  }
  // the fish rack, up the beach beside the pier
  const ru = t.dock.u - dd.x * 14 + dd.z * 9,
    rv = t.dock.v - dd.z * 14 - dd.x * 9;
  if (isleGround(ru, rv) > 1.5) t.props.push({ kind: "rack", u: ru, v: rv, yaw: pyaw + Math.PI / 2 });
  t.work.push({ u: t.dockEnd.u, v: t.dockEnd.v, face: pyaw, fish: true });
}
// woodpiles, haystacks, the fire pit, fish racks
function prop(B, p) {
  const [x, z] = toW(p.u, p.v),
    y = isleGround(p.u, p.v);
  if (p.kind === "fire") {
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2;
      box(B.stone, 0.7, 0.45, 0.6, x + Math.sin(a) * 1.6, y - 0.1, z + Math.cos(a) * 1.6, a, 1);
    }
    for (const a of [0.3, 2.4, 4.4]) {
      const lg = cyl(B.dark, 0.45, 4, x + Math.sin(a) * 5, y + 0.25, z + Math.cos(a) * 5, 6);
      lg.rotation.z = Math.PI / 2;
      lg.rotation.y = a + Math.PI / 2;
      lg.position.y = y + 0.25;
    }
    brazier(B, x, y - 0.35, z);
  } else if (p.kind === "wood") {
    for (let row = 0; row < 3; row++)
      for (let k = 0; k < 5 - row; k++) {
        const [dx, dz] = rot(p.yaw, (k - (4 - row) / 2) * 0.42, 0);
        const lg = cyl(B.dark, 0.4, 2.2, x + dx, y, z + dz, 6);
        lg.rotation.x = Math.PI / 2;
        lg.rotation.y = p.yaw;
        lg.position.y = y + 0.2 + row * 0.36;
      }
    cyl(B.dark, 0.7, 0.7, x + 2.2, y - 0.1, z, 8); // the chopping block
    addSolidR(x, z, p.yaw, 1.1, 1.2, y - 1, y + 1.2);
  } else if (p.kind === "hay") {
    for (let k = 0; k < 2 + Math.floor(R() * 2); k++) {
      const [dx, dz] = rot(p.yaw, k * 3.6, rr(-0.8, 0.8));
      const hs = MB.CreateCylinder("hay", { height: 3, diameterTop: 0.3, diameterBottom: 3.2, tessellation: 9 }, scene);
      hs.position.set(x + dx, y + 1.4, z + dz);
      B.thatch.push(hs);
      addSolidR(x + dx, z + dz, 0, 1.3, 1.3, y - 1, y + 2.8);
    }
  } else if (p.kind === "stall") {
    // a market stall: four posts, a striped awning sloping to the front, a
    // counter with the goods on it (and more stacked beside), the keeper behind
    const at = (lx, lz) => {
      const [dx, dz] = rot(p.yaw, lx, lz);
      return [x + dx, z + dz];
    };
    for (const [lx, lz, h] of [[-1.9, 1.1, 2.5], [1.9, 1.1, 2.5], [-1.9, -1.1, 2.9], [1.9, -1.1, 2.9]]) {
      const [px, pz] = at(lx, lz);
      cyl(B.dark, 0.14, h, px, y - 0.2, pz, 5);
    }
    {
      const [ax, az] = at(0, 0.05);
      const aw = box(B.sail, 4.3, 0.08, 2.9, ax, y + 2.62, az, p.yaw, 4.3);
      aw.rotation.x = 0.14; // (sloping down to the front)
    }
    const [cx, cz] = at(0, 0.75);
    box(B.plank, 3.8, 0.95, 0.75, cx, y, cz, p.yaw, 2);
    addSolidR(cx, cz, p.yaw, 1.95, 0.45, y - 1, y + 1.1);
    for (let k = 0; k < 3; k++) {
      const [gx, gz] = at(-1.2 + k * 1.2, 0.75);
      if (p.goods === 0) cyl(B.dark, 0.5, 0.55, gx, y + 0.95, gz, 8, 0.42); // (small barrels)
      else if (p.goods === 1) box(B.plank, 0.6, 0.4, 0.5, gx, y + 0.95, gz, p.yaw + k * 0.3, 1);
      else if (p.goods === 2) cyl(B.thatch, 0.55, 0.45, gx, y + 0.95, gz, 7, 0.3); // (sacks of grain)
      else box(B.sail, 0.8, 0.22, 0.55, gx, y + 0.95, gz, p.yaw, 1); // (bolts of cloth)
    }
    const [sx, sz] = at(2.6, -0.2);
    if (p.goods % 2) box(B.plank, 0.9, 0.8, 0.9, sx, y - 0.05, sz, p.yaw + 0.4, 1);
    else cyl(B.dark, 0.8, 1.0, sx, y - 0.05, sz, 9, 0.7);
  } else if (p.kind === "well") {
    // the well in the middle of the square
    cyl(B.stone, 2.6, 1.0, x, y - 0.1, z, 12);
    for (const sd of [-1, 1]) {
      const [dx, dz] = rot(p.yaw, sd * 1.25, 0);
      cyl(B.dark, 0.16, 2.6, x + dx, y - 0.1, z + dz, 5);
    }
    const bar = cyl(B.dark, 0.12, 2.8, x, y, z, 5);
    bar.rotation.z = Math.PI / 2;
    bar.rotation.y = p.yaw;
    bar.position.y = y + 2.2;
    const roof = box(B.thatch, 3.2, 0.12, 2.2, x, y + 2.55, z, p.yaw, 2);
    roof.rotation.z = 0.05;
    addSolidR(x, z, 0, 1.35, 1.35, y - 1, y + 1.0);
  } else if (p.kind === "rack") {
    for (const sd of [-1, 1]) {
      const [dx, dz] = rot(p.yaw, sd * 2.2, 0);
      cyl(B.dark, 0.16, 2.3, x + dx, y - 0.2, z + dz, 5);
    }
    const bar = cyl(B.dark, 0.1, 4.6, x, y, z, 5);
    bar.rotation.z = Math.PI / 2;
    bar.rotation.y = p.yaw;
    bar.position.y = y + 2;
    for (let k = 0; k < 7; k++) {
      const [dx, dz] = rot(p.yaw, -1.8 + k * 0.6, 0);
      box(B.dark, 0.08, 0.6, 0.22, x + dx, y + 1.35, z + dz, p.yaw, 1);
    }
  }
}
function buildVillage(T) {
  const tl = (name, t, spec) => texStd(name, t, spec);
  const thatchM = tl("isleThatchM", T.thatch);
  thatchM.backFaceCulling = false;
  const hullM = tl("isleHullM", T.plank);
  hullM.backFaceCulling = false;
  const sailM = tl("isleSailM", T.sail);
  sailM.backFaceCulling = false;
  const vc = std("isleShieldM", new C3(1, 1, 1));
  flameMat = emis("isleFlameM", new C3(1, 0.55, 0.15));
  winMat = emis("isleWindowM", new C3(0.08, 0.05, 0.03));
  const turfM = tl("isleTurfM", T.turf);
  turfM.backFaceCulling = false;
  const mats = { plank: tl("islePlankM", T.plank), thatch: thatchM, turf: turfM, stone: tl("isleStoneM", T.stone), dark: std("isleDarkWoodM", hex("#3a2a1e")), iron: std("isleIronM", hex("#2b2b2c"), 0.2), hull: hullM, sail: sailM, shield: vc, rune: tl("isleRuneM", T.rune), win: winMat };
  const B = {};
  for (const k in mats) B[k] = [];

  // every village's houses and watchtowers (and, for the small ones, a pier,
  // a boat or two and the bits round the square)
  plan.towns.forEach((t, i) => {
    curTown = i;
    for (const h of t.houses) longhouse(B, h, h.big);
    for (const [u, v] of t.towers) if (isleGround(u, v) > 2) watchtower(B, u, v);
    if (!t.S.main) buildHamlet(B, t);
    for (const p of t.props) prop(B, p);
  });
  curTown = 0;

  // the docks: two piers out into the cove (walkable), posts, crates, barrels
  const dd = plan.dockDir,
    pyaw = Math.atan2(dd.x, dd.z);
  const deckY = 1.45;
  const moor = [],
    ships = [];
  for (const [off, len, head] of [[0, 92, 30], [-48, 64, 0], [44, 58, 18]]) {
    const [ox, oz] = rot(pyaw, off, 0);
    const u0 = plan.dock.u + ox,
      v0 = plan.dock.v + oz;
    // start the pier where the ground is down near the deck
    let s0 = -20;
    while (s0 < 30 && isleGround(u0 + dd.x * s0, v0 + dd.z * s0) > deckY - 0.3) s0 += 1;
    const cu = u0 + dd.x * (s0 + len / 2 - 4),
      cv = v0 + dd.z * (s0 + len / 2 - 4);
    const [x, z] = toW(cu, cv);
    box(B.plank, 4.2, 0.35, len + 8, x, deckY - 0.35, z, pyaw, 3);
    const s = addSolidR(x, z, pyaw, 2.1, (len + 8) / 2, -3, deckY);
    s.walkOver = true;
    for (let k = -len / 2; k <= len / 2 + 4; k += 6)
      for (const sd of [-1, 1]) {
        const [px, pz] = rot(pyaw, sd * 2.0, k);
        cyl(B.dark, 0.35, deckY + 3.2, x + px, -3, z + pz, 6);
      }
    const [ex, ez] = rot(pyaw, 0, len / 2 + 2);
    if (head) {
      box(B.plank, head, 0.35, 5, x + ex, deckY - 0.35, z + ez, pyaw, 3);
      const sh = addSolidR(x + ex, z + ez, pyaw, head / 2, 2.5, -3, deckY);
      sh.walkOver = true;
    }
    // ships and boats along the sides
    for (const sd of [-1, 1]) {
      const [mx, mz] = rot(pyaw, sd * 7.2, len * 0.1);
      if (off === 0) ships.push([x + mx, z + mz, pyaw + (sd > 0 ? 0 : Math.PI), sd > 0]);
      else {
        // (rowing boats tied up alongside, bows out to sea)
        const [bx, bz] = rot(pyaw, sd * 3.4, len * 0.15);
        moor.push({ x: x + bx, z: z + bz, heading: pyaw });
      }
    }
    // crates and barrels
    for (let k = 0; k < 5; k++) {
      const [qx, qz] = rot(pyaw, rr(-1.3, 1.3), rr(-len / 2, len / 2));
      if (R() < 0.5) box(B.plank, rr(0.8, 1.2), rr(0.7, 1.1), rr(0.8, 1.2), x + qx, deckY, z + qz, rr(0, 3), 1);
      else cyl(B.dark, 0.8, 1.1, x + qx, deckY, z + qz, 8);
    }
  }
  for (const [x, z, yaw, s] of ships) longship(B, x, z, yaw, -0.25, s ? 1 : 0.85, s);
  // two more drawn up on the beach north of the docks, and one out in the cove under sail
  {
    const [ax, az] = toW(plan.dock.u + 30, plan.dock.v + 70);
    longship(B, ax, az, pyaw + 0.4, isleGround(plan.dock.u + 30, plan.dock.v + 70) + 0.2, 0.75, false);
    const [cx, cz] = toW(-2900, -1150);
    longship(B, cx, cz, 2.2, -0.25, 1.1, true);
  }
  // (only rowing boats out here: no motorboats from the city)
  spawnRowboats(moor.concat(hamletMoor));

  // the palisade: a ring of sharpened logs round the inland side, with a gate
  {
    const logs = [];
    const gate = Math.atan2(SITES.strip.a[1] - VIL.v, SITES.strip.a[0] - VIL.u);
    const Rp = VIL.r - 12;
    let segStart = null;
    for (let a = -1.75; a <= 1.75; a += 0.9 / Rp) {
      const ang = a,
        u = VIL.u + Math.cos(ang) * Rp,
        v = VIL.v + Math.sin(ang) * Rp;
      const open = Math.abs(ang - gate) < 0.07 || isleGround(u, v) < 2 || nearPathDist(u, v) < 5;
      if (!open) {
        const [x, z] = toW(u, v),
          h = isleGround(u, v);
        logs.push([x, h - 0.6, z, rr(4.2, 5.4), rr(0, 6)]);
        if (!segStart) segStart = { x, z };
        else if (Math.hypot(x - segStart.x, z - segStart.z) > 5) {
          addSolidR((x + segStart.x) / 2, (z + segStart.z) / 2, Math.atan2(x - segStart.x, z - segStart.z), 0.45, Math.hypot(x - segStart.x, z - segStart.z) / 2 + 0.3, h - 1, h + 5);
          segStart = { x, z };
        }
      } else segStart = null;
    }
    const lt = MB.CreateCylinder("logT", { height: 1, diameter: 0.5, tessellation: 6 }, scene);
    lt.position.y = 0.5;
    const tip = MB.CreateCylinder("logTip", { height: 0.12, diameterTop: 0, diameterBottom: 0.5, tessellation: 6 }, scene);
    tip.position.y = 1.06;
    paint(lt, [0.3, 0.22, 0.15]);
    paint(tip, [0.45, 0.36, 0.26]);
    const log = BABYLON.Mesh.MergeMeshes([lt, tip], true, true);
    log.material = std("isleLogM", new C3(1, 1, 1));
    log.parent = root;
    log.isPickable = false;
    const buf = new Float32Array(logs.length * 16);
    const q = new BABYLON.Quaternion();
    logs.forEach(([x, y, z, h, r], i) => {
      BABYLON.Quaternion.RotationYawPitchRollToRef(r, (R() - 0.5) * 0.06, (R() - 0.5) * 0.06, q);
      BABYLON.Matrix.Compose(new V3(1, h, 1), q, new V3(x, y, z)).copyToArray(buf, i * 16);
    });
    log.thinInstanceSetBuffer("matrix", buf, 16, true);
    log.thinInstanceRefreshBoundingInfo(false);
  }

  // the arena on the headland: a sand floor, stepped stone tiers, a wall with a gate
  {
    const A = SITES.arena,
      [ax, az] = toW(A.u, A.v),
      y0 = isleGround(A.u, A.v);
    const floor = MB.CreateDisc("arenaFloor", { radius: 28, tessellation: 40 }, scene);
    floor.rotation.x = Math.PI / 2;
    floor.position.set(ax, y0 + 0.06, az);
    floor.material = std("isleSandM", hex("#7d7058"));
    floor.parent = root;
    floor.isPickable = false;
    const gate = Math.atan2(VIL.u - A.u, VIL.v - A.v);
    const segs = 36;
    for (let t = 0; t < 4; t++) {
      const r0 = 28 + t * 3.2,
        top = y0 + 0.4 * (t + 1);
      for (let k = 0; k < segs; k++) {
        const a = (k / segs) * Math.PI * 2;
        let da = Math.atan2(Math.sin(a - gate), Math.cos(a - gate));
        if (Math.abs(da) < 0.16) continue;
        const r = r0 + 1.6,
          x = ax + Math.sin(a) * r,
          z = az + Math.cos(a) * r,
          w = ((2 * Math.PI * r) / segs) * 1.04;
        box(B.stone, w, top - (y0 - 1), 3.2, x, y0 - 1, z, a, 2);
        addSolidR(x, z, a, w / 2, 1.6, y0 - 1, top);
      }
    }
    for (let k = 0; k < segs; k++) {
      const a = (k / segs) * Math.PI * 2;
      if (Math.abs(Math.atan2(Math.sin(a - gate), Math.cos(a - gate))) < 0.16) continue;
      const r = 42.2,
        x = ax + Math.sin(a) * r,
        z = az + Math.cos(a) * r,
        w = ((2 * Math.PI * r) / segs) * 1.04;
      box(B.stone, w, 5.4, 2.4, x, y0 - 1, z, a, 2);
      addSolidR(x, z, a, w / 2, 1.2, y0 - 1, y0 + 4.4);
      if (k % 6 === 3) brazier(B, x, y0 + 4.4, z);
    }
    for (const sd of [-1, 1]) {
      const a = gate + sd * 0.2,
        x = ax + Math.sin(a) * 43,
        z = az + Math.cos(a) * 43;
      box(B.stone, 2.6, 8, 2.6, x, y0 - 1, z, a, 2);
      addSolidR(x, z, a, 1.3, 1.3, y0 - 1, y0 + 7);
      brazier(B, x, y0 + 7, z);
    }
  }

  // rune stones along the tracks
  for (const [u, v, yaw] of [[plan.dock.u + 40, plan.dock.v + 12, 0.4], [SITES.arena.u + 60, SITES.arena.v - 70, 1.2], [VIL.u + 250, VIL.v + 128, 2.1], [SITES.strip.a[0] - 70, SITES.strip.a[1] + 24, 0.9], [-1100, 980, 1.0]]) {
    const [x, z] = toW(u, v),
      h = isleGround(u, v);
    const s = box(B.rune, 1.3, 3.4, 0.5, x, h - 0.4, z, yaw, 3.4);
    s.rotation.z = (R() - 0.5) * 0.08;
    addSolidR(x, z, yaw, 0.7, 0.3, h - 0.4, h + 3);
  }

  // up Grønndal, where the land is levelled (isleGen.js SITES.strip): just
  // a lonely turf-roofed farmstead in the meadow (no airstrip, no planes:
  // it's an old Norse world — you come by boat, or fly in from the city)
  {
    const st = SITES.strip,
      [au, av] = st.a,
      [bu, bv] = st.b;
    const len = Math.hypot(bu - au, bv - av),
      ux = (bu - au) / len,
      uz = (bv - av) / len,
      nx = uz,
      nz = -ux;
    const [sx, sz] = toW(au + ux * 30 - nx * (st.hw + 22), av + uz * 30 - nz * (st.hw + 22));
    longhouse(B, { u: sx - ISLE.x, v: sz - ISLE.z, yaw: Math.atan2(ux, uz), len: 16, wid: 10, turf: true });
  }

  for (const k in B) {
    if (!B[k].length) continue;
    const m = merged("isleVil_" + k, B[k], mats[k]);
    m.freezeWorldMatrix();
    if (k === "win") glow.addIncludedOnlyMesh(m);
  }
}

// ---------------------------------------------------------------- the arches
function buildArches() {
  const parts = [];
  for (const A of ARCHES) {
    const fx = Math.sin(A.yaw),
      fz = Math.cos(A.yaw);
    const a = { u: A.u - (fx * A.span) / 2, v: A.v - (fz * A.span) / 2 },
      b = { u: A.u + (fx * A.span) / 2, v: A.v + (fz * A.span) / 2 };
    const ha = Math.max(-6, isleGround(a.u, a.v)) - 8,
      hb = Math.max(-6, isleGround(b.u, b.v)) - 8;
    const top = Math.max(A.top, Math.max(ha, hb) + 50);
    const path = [],
      rad = [];
    const N = 22;
    for (let i = 0; i <= N; i++) {
      const t = i / N,
        s = Math.sin(Math.PI * t);
      const base = lerp(ha, hb, t);
      const [x, z] = toW(lerp(a.u, b.u, t), lerp(a.v, b.v, t));
      path.push(new V3(x, base + (top - base) * Math.pow(s, 0.55), z));
      rad.push(A.th * (0.75 + 1.1 * Math.pow(1 - s, 1.6)));
    }
    const tube = MB.CreateTube("arch", { path, radiusFunction: (i) => rad[i], tessellation: 14, cap: BABYLON.Mesh.CAP_ALL }, scene);
    // rough it up like weathered rock
    const K = BABYLON.VertexBuffer,
      p = tube.getVerticesData(K.PositionKind),
      ix = tube.getIndices();
    for (let i = 0; i < p.length; i += 3) {
      const k = 1 + 0.12 * perlin(p[i] / 9 + p[i + 1] / 13, p[i + 2] / 9 - p[i + 1] / 11);
      const c = path[Math.min(N, Math.round((i / p.length) * N))];
      p[i] = c.x + (p[i] - c.x) * k;
      p[i + 1] = c.y + (p[i + 1] - c.y) * k;
      p[i + 2] = c.z + (p[i + 2] - c.z) * k;
    }
    const nrm = [];
    BABYLON.VertexData.ComputeNormals(p, ix, nrm);
    tube.setVerticesData(K.PositionKind, p);
    tube.setVerticesData(K.NormalKind, nrm);
    const col = new Float32Array((p.length / 3) * 4);
    for (let i = 0; i < p.length / 3; i++) {
      const up = nrm[i * 3 + 1],
        n = 0.5 + 0.5 * perlin(p[i * 3] / 7, p[i * 3 + 2] / 7 + p[i * 3 + 1] / 5);
      const [r, g, bb] = up > 0.7 ? [0.24 + n * 0.08, 0.3 + n * 0.08, 0.15] : [0.3 + 0.14 * n, 0.29 + 0.13 * n, 0.27 + 0.12 * n];
      col.set([r, g, bb, 1], i * 4);
    }
    tube.setVerticesData(K.ColorKind, col);
    parts.push(tube);
    // solid (so a plane can hit it): a box round each stretch of the span
    for (let i = 0; i < N; i++) {
      const P0 = path[i],
        P1 = path[i + 1],
        r = (rad[i] + rad[i + 1]) / 2;
      addSolidR((P0.x + P1.x) / 2, (P0.z + P1.z) / 2, A.yaw, r * 0.85, Math.hypot(P1.x - P0.x, P1.z - P0.z) / 2 + 1, Math.min(P0.y, P1.y) - r * 0.85, Math.max(P0.y, P1.y) + r * 0.85);
    }
    A.world = toW(A.u, A.v);
    A.clear = top - A.th;
  }
  const m = merged("isleArches", parts, std("isleArchM", new C3(1, 1, 1)));
  m.freezeWorldMatrix();
}

// ---------------------------------------------------------------- forests and boulders
// Each terrain chunk keeps its own trees: a list of matrices per kind,
// shuffled, so the far version can draw just the first third and thin the
// forest evenly. Its three versions (near / mid / far shapes) are static
// thin-instance meshes made once — switching between them is all the
// level-of-detail there is, so nothing is re-sent to the GPU as you fly.
const layer = {};
function vegTemplates() {
  const vm = std("isleVegM", new C3(1, 1, 1), 0.02);
  const flat = (parts) => {
    const m = BABYLON.Mesh.MergeMeshes(parts, true, true);
    m.convertToFlatShadedMesh();
    m.material = vm;
    m.parent = root;
    m.isPickable = false;
    m.setEnabled(false); // (a template: each chunk draws a copy)
    return m;
  };
  const cone = (h, d, y, tess, rgb) => {
    const c = MB.CreateCylinder("c", { height: h, diameterTop: 0, diameterBottom: d, tessellation: tess, cap: BABYLON.Mesh.NO_CAP }, scene);
    c.position.y = y + h / 2;
    return paint(c, rgb, 0.12);
  };
  const trunk = (h, d, rgb, tess = 5) => {
    const c = MB.CreateCylinder("t", { height: h, diameterTop: d * 0.6, diameterBottom: d, tessellation: tess, cap: BABYLON.Mesh.NO_CAP }, scene);
    c.position.y = h / 2;
    return paint(c, rgb, 0.1);
  };
  const blob = (r, x, y, z, rgb) => {
    const b = MB.CreateIcoSphere("b", { radius: r, subdivisions: 1, flat: true }, scene);
    b.position.set(x, y, z);
    b.scaling.y = 1.25;
    b.bakeCurrentTransformIntoVertices();
    return paint(b, rgb, 0.14);
  };
  // Up close: needles, leaves and bark (foliage.js), about the size of the
  // plainer shapes further off. paint() draws on the isles' random numbers,
  // which go on to place the forests, so the plain shapes these replaced are
  // still painted, then dropped: every tree stays where it was.
  const nearM = treeMaterial("isleTreeM");
  const near = (m) => {
    m.material = nearM;
    m.parent = root;
    m.isPickable = false;
    m.setEnabled(false);
    return m;
  };
  for (const m of [trunk(0.22, 0.05, [0.24, 0.17, 0.11]), cone(0.5, 0.44, 0.12, 7, [0.09, 0.19, 0.1]), cone(0.42, 0.34, 0.36, 7, [0.11, 0.22, 0.11]), cone(0.4, 0.22, 0.58, 6, [0.13, 0.25, 0.12])]) m.dispose();
  layer.pineHi = near(pineTree("islePine", { seed: 9, height: 1, width: 0.46, trunk: 0.14, girth: 0.05, tiers: [5, 7, 9][GFX.trees], sides: [6, 10, 16][GFX.trees], under: GFX.trees > 1 }, [0.24, 0.17, 0.11], [0.1, 0.21, 0.11], [0.125, 0.245, 0.125]));
  layer.pineMid = flat([cone(0.88, 0.42, 0.12, 5, [0.1, 0.2, 0.1])]);
  layer.pineLo = flat([cone(0.9, 0.44, 0.1, 4, [0.09, 0.18, 0.09])]);
  const leaf = [0.3, 0.4, 0.13],
    leaf2 = [0.36, 0.45, 0.16];
  {
    const was = [trunk(0.55, 0.035, [0.82, 0.8, 0.74], 5), blob(0.22, 0, 0.66, 0, leaf), blob(0.17, 0.09, 0.52, 0.05, leaf2), blob(0.16, -0.08, 0.5, -0.06, leaf)];
    for (const m of was) m.dispose();
    layer.birchHi = near(leafyTree("isleBirch", { seed: 83, height: 0.92, width: 0.54, trunk: 0.24, girth: 0.036, forks: [3, 2], spread: 0.45, lift: 0.2, leaf: 0.13, tall: 1.5, droop: 0.45, sides: [5, 7, 10][GFX.trees], sprays: [0, 7, 14][GFX.trees] }, [0.82, 0.8, 0.74], leaf, leaf2));
  }
  layer.birchMid = flat([blob(0.25, 0, 0.6, 0, leaf)]);
  {
    const o = MB.CreatePolyhedron("o", { type: 1, size: 0.24 }, scene);
    o.position.y = 0.6;
    o.scaling.y = 1.3;
    o.bakeCurrentTransformIntoVertices();
    layer.birchLo = flat([paint(o, leaf, 0.1)]);
  }
  const rk = MB.CreateIcoSphere("isleRock", { radius: 1, subdivisions: 2, flat: true }, scene);
  roughen(rk, 0.42, rockTint);
  rk.material = vm;
  rk.parent = root;
  rk.isPickable = false;
  rk.setEnabled(false);
  layer.rock = rk;
}
async function placeVegetation(progress) {
  const q = new BABYLON.Quaternion(),
    sc = new V3(),
    tr = new V3(),
    M4 = new BABYLON.Matrix();
  // (a chunk's lists; u, v always fall in the chunk being filled)
  let cur = null;
  const cellOf = () => cur;
  const push = (arr, x, y, z, w, h, yaw, rnd = R) => {
    sc.set(w, h, w);
    BABYLON.Quaternion.RotationYawPitchRollToRef(yaw, (rnd() - 0.5) * 0.06, (rnd() - 0.5) * 0.06, q);
    tr.set(x, y, z);
    BABYLON.Matrix.ComposeToRef(sc, q, tr, M4);
    for (let i = 0; i < 16; i++) arr.push(M4.m[i]);
  };
  // every tree and big boulder, for isleObstacles.js (trunk radius, crown
  // radius, base and top)
  const ob = { x: [], z: [], rt: [], rc: [], y0: [], y1: [] };
  const obstacle = (x, z, rt, rc, y0, y1) => {
    ob.x.push(x); ob.z.push(z); ob.rt.push(rt); ob.rc.push(rc); ob.y0.push(y0); ob.y1.push(y1);
  };
  const pine = (c, x, y, z, H, rnd = R) => {
    const w = H * (rnd === R ? rr(0.85, 1.1) : 0.85 + rnd() * 0.25);
    push(c.pine, x, y, z, w, H, rnd() * 6.28, rnd);
    obstacle(x, z, Math.max(0.3, 0.028 * w), 0.2 * w, y - 1, y + H);
  };
  let n = 0,
    deep = 0,
    last = performance.now();
  const SP = 9.5,
    DSP = 5.2;
  for (const ch of chunks) {
    if (ch.hi < 3) continue;
    cur = ch.trees = { pine: [], birch: [], rock: [] };
    for (let v = ch.v0; v < ch.v0 + CH; v += SP)
      for (let u = ch.u0; u < ch.u0 + CH; u += SP) {
        const pu = u + R() * SP,
          pv = v + R() * SP;
        const f = attrBil(aFor, pu, pv) / 255;
        const lone = f < 0.03 ? 0.006 : 0;
        if (R() > Math.max(f * 0.9, lone)) continue;
        const h = isleGround(pu, pv);
        if (h < 3 || h > 440) continue;
        if (castleClear(pu, pv)) continue;
        if (lone && (isleNy(pu, pv) < 0.85 || dirtK(pu, pv) > 0.05 || nearTown(pu, pv).d < 30)) continue;
        if (dirtK(pu, pv) > 0.2) continue;
        const [x, z] = toW(pu, pv);
        const birch = R() < sstep(170, 40, h) * 0.6 + 0.06;
        const c = cellOf(pu, pv);
        if (birch) {
          const w = rr(6.5, 9.5), H = rr(8, 13);
          push(c.birch, x, h - 0.2, z, w, H, R() * 6.28);
          obstacle(x, z, 0.25, 0.2 * w, h - 1, h - 0.2 + 0.85 * H);
        } else {
          const H = rr(9, 19) * (1 - 0.35 * sstep(250, 430, h));
          // (same R() calls, same order, as before: the isles come out the same)
          const w = H * rr(0.85, 1.1);
          push(c.pine, x, h - 0.3, z, w, H, R() * 6.28);
          obstacle(x, z, Math.max(0.3, 0.028 * w), 0.2 * w, h - 1.3, h - 0.3 + H);
        }
        n++;
      }
    // the deep woods: many more trees, mostly tall pines, a few metres apart
    const dHit = deepWoods.some((w) => Math.max(Math.abs(w.u - (ch.u0 + CH / 2)), Math.abs(w.v - (ch.v0 + CH / 2))) < CH / 2 + w.r) ||
      (Math.abs(CASTLE.u - (ch.u0 + CH / 2)) < CH / 2 + 800 && Math.abs(CASTLE.v - (ch.v0 + CH / 2)) < CH / 2 + 800);
    if (dHit)
      for (let v = ch.v0; v < ch.v0 + CH; v += DSP)
        for (let u = ch.u0; u < ch.u0 + CH; u += DSP) {
          const pu = u + DR() * DSP,
            pv = v + DR() * DSP;
          const dk = deepK(pu, pv);
          if (dk <= 0 || DR() > dk * 0.85) continue;
          if (attrBil(aFor, pu, pv) / 255 < 0.25) continue;
          const h = isleGround(pu, pv);
          if (h < 3 || h > 400 || castleClear(pu, pv) || dirtK(pu, pv) > 0.15) continue;
          if (isleNy(pu, pv) < 0.8 || nearTown(pu, pv).d < 40) continue;
          const [x, z] = toW(pu, pv);
          if (DR() < 0.12) {
            const w = 6.5 + DR() * 3, H = 9 + DR() * 5;
            push(cellOf().birch, x, h - 0.2, z, w, H, DR() * 6.28, DR);
            obstacle(x, z, 0.25, 0.2 * w, h - 1, h - 0.2 + 0.85 * H);
          } else pine(cellOf(), x, h - 0.3, z, (14 + DR() * 10) * (1 - 0.35 * sstep(250, 430, h)), DR);
          deep++;
        }
    // boulders: on the steeper ground, the beaches and scattered in the meadows
    for (let v = ch.v0; v < ch.v0 + CH; v += 24)
      for (let u = ch.u0; u < ch.u0 + CH; u += 24) {
        const pu = u + R() * 24,
          pv = v + R() * 24;
        const h = isleGround(pu, pv);
        if (h < -1 || h > 700) continue;
        const ny = isleNy(pu, pv);
        const p = h < 3 ? 0.25 : ny < 0.88 && ny > 0.55 ? 0.35 : 0.025;
        if (R() > p || dirtK(pu, pv) > 0.1 || nearTown(pu, pv).d < 0 || castleClear(pu, pv)) continue;
        const big = R() < 0.06;
        const s = big ? rr(3.5, 7) : 0.4 + 2.4 * Math.pow(R(), 2.5);
        const [x, z] = toW(pu, pv);
        sc.set(s * rr(0.8, 1.3), s * rr(0.55, 0.95), s * rr(0.8, 1.3));
        BABYLON.Quaternion.RotationYawPitchRollToRef(R() * 6.28, rr(-0.3, 0.3), rr(-0.3, 0.3), q);
        tr.set(x, h - sc.y * 0.3, z);
        BABYLON.Matrix.ComposeToRef(sc, q, tr, M4);
        const c = cellOf(pu, pv);
        for (let i = 0; i < 16; i++) c.rock.push(M4.m[i]);
        // (anything bigger than a step is in the way)
        if (s > 1.1) obstacle(x, z, 0.8 * Math.max(sc.x, sc.z), 0.8 * Math.max(sc.x, sc.z), h - 2, h + sc.y * 0.6);
      }
    if (performance.now() - last > 50) {
      progress(chunks.indexOf(ch) / chunks.length);
      await tick();
      last = performance.now();
    }
  }
  // shuffled (so drawing only the first part of a cell's list thins it evenly)
  const shuffle = (a) => {
    const k = a.length / 16;
    for (let i = k - 1; i > 0; i--) {
      const j = Math.floor(R() * (i + 1));
      for (let q2 = 0; q2 < 16; q2++) {
        const t = a[i * 16 + q2];
        a[i * 16 + q2] = a[j * 16 + q2];
        a[j * 16 + q2] = t;
      }
    }
    return new Float32Array(a);
  };
  for (const c of chunks) {
    const t = c.trees;
    if (!t) continue;
    t.pine = shuffle(t.pine);
    t.birch = shuffle(t.birch);
    t.rock = new Float32Array(t.rock);
    if (!t.pine.length && !t.birch.length && !t.rock.length) {
      c.trees = null;
      continue;
    }
    // every version stands on the terrain mesh drawn at its level (see vegSet)
    t.pines = [0, 1, 2, 3].map((l) => onLevel(t.pine, l, VEG_SHARE[l]));
    t.birches = [0, 1, 2, 3].map((l) => onLevel(t.birch, l, VEG_SHARE[l]));
    t.box = new BABYLON.BoundingInfo(new V3(ISLE.x + c.u0 - 20, c.lo - 2, ISLE.z + c.v0 - 20), new V3(ISLE.x + c.u0 + CH + 20, Math.max(c.lo, c.hi) + 30, ISLE.z + c.v0 + CH + 20));
    // the coarser versions straight away (the near ones as you get close)
    t.lod = [null, vegSet(c, 1), vegSet(c, 2), vegSet(c, 3)];
    t.rocks = t.rock.length ? [vegMesh(layer.rock, onLevel(t.rock, 0, 1), "isleRocks0", t.box), vegMesh(layer.rock, onLevel(t.rock, 1, 1), "isleRocks1", t.box)] : null;
    t.cur = -1;
    t.rockOn = -1;
    t.pine = t.birch = t.rock = null; // (each level has its own copy now)
    t.pines[1] = t.pines[2] = t.pines[3] = t.birches[1] = t.birches[2] = t.birches[3] = null; // (and those are on the GPU)
  }
  const no = setObstacles(ob, [ISLE.x - GE, ISLE.z - GE, 2 * GE]);
  console.log(`Isles: ${n} trees + ${deep} in the deep woods (${deepWoods.length} woods + the Forbidden Forest); ${no} obstacles`);
  return n + deep;
}
// The terrain is drawn coarser further off (8 / 16 / 32 / 40 m cells), and a
// coarse mesh sits metres above the true ground in the hollows and below it
// on the crests. Trees planted on the true ground were sunk out of sight in
// the far meshes, then rose out of the ground as the finer one took over (and
// floated on the ridges): forests coming and going as you moved. So each
// level's trees stand on that level's own surface, and a chunk always shows
// the trees of the level its terrain is showing.
function lodH(lod, u, v) {
  const step = STEPS[lod],
    s = step / GS,
    fi = (u + GE) / step,
    fj = (v + GE) / step,
    i = Math.floor(fi),
    j = Math.floor(fj),
    fx = fi - i,
    fz = fj - j;
  const a = gAt(i * s, j * s),
    b = gAt((i + 1) * s, j * s),
    c = gAt(i * s, (j + 1) * s),
    d = gAt((i + 1) * s, (j + 1) * s);
  // (split along the flatter diagonal, as chunkGeom does)
  if (Math.abs(a - d) < Math.abs(b - c)) return fx >= fz ? a + (b - a) * fx + (d - b) * fz : a + (c - a) * fz + (d - c) * fx;
  return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
}
// the first `share` of a list of matrices, each moved up or down onto level `lod`'s surface
function onLevel(list, lod, share) {
  const n = Math.floor((list.length / 16) * share),
    out = list.slice(0, n * 16);
  for (let k = 0; k < n; k++) {
    const x = out[k * 16 + 12],
      z = out[k * 16 + 14],
      u = x - ISLE.x,
      v = z - ISLE.z;
    out[k * 16 + 13] += lodH(lod, u, v) - isleGround(u, v);
  }
  return out;
}
// (box: the chunk's own bounds — working them out from thousands of
// instances each time was most of the cost of making one)
// Its own geometry: Babylon keeps the instance matrices in vertex buffers on
// the *geometry*, which clones share with their template — so every chunk's
// trees drew whichever chunk had set its buffer last, and the forests jumped
// about (to wherever the newest near-set had just been made). As engine.js.
function vegMesh(tpl, buf, name, box) {
  const m = tpl.clone(name, root, true);
  m.makeGeometryUnique();
  m.doNotSyncBoundingInfo = true; // (before the buffer: otherwise setting it walks every instance)
  m.thinInstanceSetBuffer("matrix", buf, 16, true);
  m.setBoundingInfo(new BABYLON.BoundingInfo(box.minimum, box.maximum));
  m.isPickable = false;
  m.__still = true; // (for shadows.js)
  m.setEnabled(false);
  return m;
}
// one level of a chunk's trees: [pines, birches] — 0 near (full shapes), 1
// mid, 2 and 3 far (simple cones, thinned: VEG_SHARE of them)
const VEG_SHARE = [1, 1, 0.5, 0.25];
const VEG_SHAPE = ["Hi", "Mid", "Lo", "Lo"];
function vegSet(c, lvl) {
  const t = c.trees,
    out = [];
  for (const [kind, buf] of [["pine", t.pines[lvl]], ["birch", t.birches[lvl]]])
    if (buf.length) out.push(vegMesh(layer[kind + VEG_SHAPE[lvl]], buf, `isle${kind}${lvl}_${c.ci}_${c.cj}`, t.box));
  return out;
}
// For fire.js: take the tree at world (x, z) out of the forest, at every level
// of detail. -> { kind, m: its matrix } or null
export function takeTree(x, z) {
  const c = chunks.find((q) => q.trees && x >= ISLE.x + q.u0 - 1 && x <= ISLE.x + q.u0 + CH + 1 && z >= ISLE.z + q.v0 - 1 && z <= ISLE.z + q.v0 + CH + 1 && treeIn(q.trees, x, z));
  if (!c) return null;
  const t = c.trees, got = treeIn(t, x, z);
  const cut = (buf, mesh) => {
    for (let i = 0; i < buf.length; i += 16)
      if (Math.abs(buf[i + 12] - x) < 0.02 && Math.abs(buf[i + 14] - z) < 0.02) {
        buf.fill(0, i, i + 15);
        if (mesh) scene.getEngine().updateDynamicVertexBuffer(mesh._thinInstanceDataStorage.matrixBuffer.getBuffer(), new Float32Array(16), i * 4, 64);
      }
  };
  for (const set of t.lod) if (set) for (const m of set) cut(m._thinInstanceDataStorage.matrixData, m);
  cut(t.pines[0], null); // (the near set, if it isn't made yet)
  cut(t.birches[0], null);
  return got;
}
function treeIn(t, x, z) {
  for (const [kind, buf] of [["pine", t.pines[0]], ["birch", t.birches[0]]])
    for (let i = 0; i < buf.length; i += 16)
      if (Math.abs(buf[i + 12] - x) < 0.02 && Math.abs(buf[i + 14] - z) < 0.02) return { kind, m: buf.slice(i, i + 16) };
  return null;
}
// ... every longhouse: { x, z, yaw, hw, hd, y0 }
export function isleHouses() {
  return burnHouses.map((h) => ({ ...h }));
}
export const villageMeshes = () => (root ? root.getChildMeshes(true).filter((m) => m.name.startsWith("isleVil_")) : []);
export function chimneysOut(inside) {
  for (let i = chimneys.length - 1; i >= 0; i--) if (inside(chimneys[i].x, chimneys[i].z)) chimneys.splice(i, 1);
}
const VEG_FAR = 5000; // (no trees past here: the haze has them by then)
// (from updateChunks, once the chunk's terrain level is picked: d = the
// camera's distance to the chunk; the trees are the ones for that level)
function updateChunkTrees(c, d) {
  const t = c.trees;
  if (!t) return;
  let want = c.cur;
  if (want < 0 || d > (t.cur >= 0 && t.cur < 4 ? VEG_FAR + 60 : VEG_FAR)) want = 4; // (none)
  // (the near set is made the first time it's wanted)
  if (want === 0 && !t.lod[0]) t.lod[0] = vegSet(c, 0);
  if (want !== t.cur) {
    if (t.cur >= 0 && t.cur < 4) for (const m of t.lod[t.cur]) m.setEnabled(false);
    if (want < 4) for (const m of t.lod[want]) m.setEnabled(true);
    t.cur = want;
  }
  // boulders: close by only, on the two finest levels
  const rocks = d < 1100 && c.cur <= 1 && c.cur >= 0 ? c.cur : -1;
  if (t.rocks && rocks !== t.rockOn) {
    if (t.rockOn >= 0) t.rocks[t.rockOn].setEnabled(false);
    if (rocks >= 0) t.rocks[rocks].setEnabled(true);
    t.rockOn = rocks;
  }
}

// ---------------------------------------------------------------- the sky, clouds, mist, god rays
let skyDome = null,
  cloudMesh = null,
  mistMesh = null,
  rayMesh = null,
  rayMat = null;
const cloudBanks = [];
const WRAP0 = -7800,
  WRAPS = 15600;
const drift = { x: 0, z: 0 };
function puffTexture() {
  const t = canvasTex(
    "islePuffT",
    256,
    (ctx, W, H) => {
      ctx.clearRect(0, 0, W, H);
      for (let cell = 0; cell < 4; cell++) {
        const ox = (cell % 2) * 128,
          oy = Math.floor(cell / 2) * 128;
        for (let i = 0; i < 13; i++) {
          const x = ox + 64 + (R() - 0.5) * 70,
            y = oy + 64 + (R() - 0.5) * 50,
            r = 20 + R() * 26;
          const g = ctx.createRadialGradient(x, y - r * 0.3, 0, x, y, r);
          // red = how lit (brighter up top), alpha = density
          const lit = Math.round(150 + 105 * (1 - (y - oy) / 128));
          g.addColorStop(0, `rgba(${lit},${lit},${lit},0.85)`);
          g.addColorStop(0.6, `rgba(${lit - 30},${lit - 30},${lit - 30},0.45)`);
          g.addColorStop(1, `rgba(${lit - 50},${lit - 50},${lit - 50},0)`);
          ctx.fillStyle = g;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    },
    true,
  );
  t.hasAlpha = true;
  t.wrapU = t.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
  return t;
}
function buildSky() {
  skyDome = MB.CreateSphere("isleSky", { diameter: 17900, segments: 24, sideOrientation: BABYLON.Mesh.BACKSIDE }, scene);
  skyDome.material = M.sky;
  skyDome.infiniteDistance = true;
  skyDome.isPickable = false;
  // (no parent: Babylon only keeps an infinite-distance mesh centred on the
  // camera when it has none — under the isles' root it sat at the world's
  // origin, kilometres west, and showed as a giant streaky white wall.
  // It's switched on and off with the isles instead.)
  skyDome.setEnabled(false);
  skyDome.alwaysSelectAsActiveMesh = true;
  // cloud banks: clusters of camera-facing puffs, drifting with the wind
  const pos = [],
    off = [],
    uv = [],
    uv2 = [],
    col = [],
    idx = [];
  for (let i = 0; i < 46; i++) {
    const cu = WRAP0 + R() * WRAPS,
      cv = WRAP0 + R() * WRAPS;
    const [cx, cz] = toW(cu, cv);
    const cy = rr(390, 760),
      rx = rr(260, 620),
      rz = rr(220, 520),
      ry = rr(55, 120);
    cloudBanks.push({ x: cx, y: cy, z: cz, rx, ry, rz });
    const np = clamp(Math.round((rx * rz) / 15000) + 6, 8, 24);
    for (let k = 0; k < np; k++) {
      let a, b, c;
      do {
        a = R() * 2 - 1;
        b = R() * 2 - 1;
        c = R() * 1.5 - 0.6;
      } while (a * a + b * b + c * c > 1);
      const ox = a * rx * 0.85,
        oz = b * rz * 0.85,
        oy = c * ry;
      const size = rr(150, 300) * (0.75 + 0.5 * (1 - Math.hypot(a, b)));
      const base = pos.length / 3;
      const cell = Math.floor(R() * 4) / 3;
      for (const [cu2, cv2] of [[0, 0], [1, 0], [1, 1], [0, 1]]) {
        pos.push(cx, cy, cz);
        off.push(ox, oy, oz);
        uv.push(cu2, cv2);
        uv2.push(size, R() * 0.6 - 0.3);
        col.push(clamp(0.5 + c * 0.5, 0, 1), rr(0.5, 0.85), cell, 0);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  cloudMesh = new BABYLON.Mesh("isleClouds", scene);
  const vd = new BABYLON.VertexData();
  vd.positions = pos;
  vd.normals = off;
  vd.uvs = uv;
  vd.uvs2 = uv2;
  vd.colors = col;
  vd.indices = idx;
  vd.applyToMesh(cloudMesh);
  cloudMesh.material = M.cloud;
  M.cloud.setTexture("puff", puffTexture());
  M.cloud.setVector4("wrap", new BABYLON.Vector4(ISLE.x + WRAP0, ISLE.z + WRAP0, WRAPS, 0));
  cloudMesh.parent = root;
  cloudMesh.isPickable = false;
  cloudMesh.alwaysSelectAsActiveMesh = true;

  // valley mist: sheets lying in the hollows, two deep, and long ones down the fjords
  const mp = [],
    mu = [],
    mi = [];
  const sheet = (u, v, y, w, d, yaw) => {
    const b = mp.length / 3;
    for (const [a, c] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const [du, dv] = rot(yaw, (a * w) / 2, (c * d) / 2);
      const [x, z] = toW(u + du, v + dv);
      mp.push(x, y, z);
      mu.push((a + 1) / 2, (c + 1) / 2);
    }
    mi.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  const spots = [];
  for (let tries = 0; tries < 4000 && spots.length < 26; tries++) {
    const u = rr(-5200, 5200),
      v = rr(-5200, 5200),
      h = isleGround(u, v);
    if (h < 6 || h > 220) continue;
    let ring = 0;
    for (let k = 0; k < 8; k++) ring += isleGround(u + Math.cos(k * 0.785) * 220, v + Math.sin(k * 0.785) * 220);
    if (ring / 8 - h < 25) continue; // (only in hollows)
    if (spots.some((s) => Math.hypot(s.u - u, s.v - v) < 600)) continue;
    spots.push({ u, v, h });
  }
  for (const s of spots) {
    const w = rr(500, 850),
      d = rr(420, 700),
      yaw = R() * 3;
    sheet(s.u, s.v, s.h + 12, w, d, yaw);
    sheet(s.u + 40, s.v - 30, s.h + 26, w * 0.85, d * 0.8, yaw + 0.5);
  }
  for (const f of [...FJORDS, CANYON])
    for (let i = 0; i < f.pts.length - 1; i++) {
      const [au, av] = f.pts[i],
        [bu, bv] = f.pts[i + 1];
      const yaw = Math.atan2(bu - au, bv - av),
        len = Math.hypot(bu - au, bv - av);
      sheet((au + bu) / 2, (av + bv) / 2, 18, 420, len + 300, yaw);
      sheet((au + bu) / 2, (av + bv) / 2, 34, 360, len + 200, yaw + 0.1);
    }
  mistMesh = new BABYLON.Mesh("isleMist", scene);
  const md = new BABYLON.VertexData();
  md.positions = mp;
  md.uvs = mu;
  md.indices = mi;
  md.applyToMesh(mistMesh);
  mistMesh.material = M.mist;
  mistMesh.parent = root;
  mistMesh.isPickable = false;
  mistMesh.alwaysSelectAsActiveMesh = true;

  // god rays: long soft shafts angled down from the sun (added light)
  const rayTex = canvasTex(
    "isleRayT",
    64,
    (ctx, W, H) => {
      const img = ctx.createImageData(W, H);
      for (let y = 0; y < H; y++)
        for (let x = 0; x < W; x++) {
          const a = Math.exp(-Math.pow((x / W - 0.5) * 4.2, 2)) * Math.pow(1 - y / H, 1.4) * (y < H * 0.06 ? y / (H * 0.06) : 1);
          const k = (y * W + x) * 4;
          img.data[k] = img.data[k + 1] = img.data[k + 2] = 255;
          img.data[k + 3] = Math.round(a * 255);
        }
      ctx.putImageData(img, 0, 0);
    },
    false,
    256,
  );
  rayTex.hasAlpha = true;
  rayTex.wrapU = rayTex.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
  rayMat = new BABYLON.StandardMaterial("isleRayM", scene);
  rayMat.disableLighting = true;
  rayMat.emissiveTexture = rayTex;
  rayMat.opacityTexture = rayTex;
  rayMat.alphaMode = BABYLON.Engine.ALPHA_ADD;
  rayMat.disableDepthWrite = true;
  rayMat.backFaceCulling = false;
  rayMat.fogEnabled = false;
  const NR = 9,
    rp = new Float32Array(NR * 12),
    ru = [],
    ri = [];
  for (let i = 0; i < NR; i++) {
    ru.push(0, 1, 1, 1, 1, 0, 0, 0);
    ri.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  rayMesh = new BABYLON.Mesh("isleRays", scene);
  const rd = new BABYLON.VertexData();
  rd.positions = rp;
  rd.uvs = ru;
  rd.indices = ri;
  rd.applyToMesh(rayMesh, true);
  rayMesh.material = rayMat;
  rayMesh.parent = root;
  rayMesh.isPickable = false;
  rayMesh.alwaysSelectAsActiveMesh = true;
  rayMesh.rays = Array.from({ length: NR }, () => ({ d: rr(1300, 2700), side: rr(-1400, 1400), w: rr(60, 190), ph: R() * 6.28 }));
}
const _a = new V3(),
  _b = new V3(),
  _c = new V3();
function updateRays(cam, k, t) {
  if (k < 0.01) {
    rayMesh.isVisible = false;
    return;
  }
  rayMesh.isVisible = true;
  rayMat.alpha = k;
  const toSun = sun.direction.scale(-1).normalize();
  const hl = Math.hypot(toSun.x, toSun.z) || 1,
    hx = toSun.x / hl,
    hz = toSun.z / hl;
  const len = Math.min(2400, 760 / Math.max(0.12, toSun.y));
  const p = rayMesh.getVerticesData(BABYLON.VertexBuffer.PositionKind);
  rayMesh.rays.forEach((r, i) => {
    const bx = cam.x + hx * r.d + hz * r.side,
      bz = cam.z + hz * r.d - hx * r.side;
    _a.set(bx, 0, bz);
    _b.set(bx + toSun.x * len, toSun.y * len, bz + toSun.z * len);
    _c.set((_a.x + _b.x) / 2 - cam.x, (_a.y + _b.y) / 2 - cam.y, (_a.z + _b.z) / 2 - cam.z);
    const w = V3.Cross(toSun, _c).normalize().scale(r.w * (0.8 + 0.2 * Math.sin(t * 0.3 + r.ph)));
    const q = [_a.subtract(w), _a.add(w), _b.add(w.scale(1.8)), _b.subtract(w.scale(1.8))];
    q.forEach((v, j) => {
      p[i * 12 + j * 3] = v.x;
      p[i * 12 + j * 3 + 1] = v.y;
      p[i * 12 + j * 3 + 2] = v.z;
    });
  });
  rayMesh.updateVerticesData(BABYLON.VertexBuffer.PositionKind, p);
}
// how deep in a cloud bank the camera is (0 … 1): main.js whitens the view
function cloudAt(p) {
  let best = 0;
  const x0 = ISLE.x + WRAP0,
    z0 = ISLE.z + WRAP0;
  const md = (a, s) => ((a % s) + s) % s;
  for (const c of cloudBanks) {
    const x = x0 + md(c.x + drift.x - x0, WRAPS),
      z = z0 + md(c.z + drift.z - z0, WRAPS);
    const dx = (p.x - x) / c.rx,
      dy = (p.y - c.y) / (c.ry + 40),
      dz = (p.z - z) / c.rz;
    const e = dx * dx + dy * dy + dz * dz;
    if (e < 1) best = Math.max(best, 1 - Math.sqrt(e));
  }
  return sstep(0.05, 0.5, best);
}

// ---------------------------------------------------------------- birds
const flocks = [];
function birdMesh(name, rgb) {
  const pos = [0, 0, 0.45, -1.15, 0.38, -0.1, 0, 0, -0.25, 0, 0, 0.45, 0, 0, -0.25, 1.15, 0.38, -0.1, 0, 0.02, 0.6, -0.1, 0, -0.1, 0.1, 0, -0.1];
  const idx = [0, 1, 2, 3, 4, 5, 6, 7, 8];
  const m = new BABYLON.Mesh(name, scene);
  const vd = new BABYLON.VertexData();
  vd.positions = pos;
  vd.indices = idx;
  const nrm = [];
  BABYLON.VertexData.ComputeNormals(pos, idx, nrm);
  vd.normals = nrm;
  vd.applyToMesh(m);
  const mat = std(name + "M", new C3(rgb[0], rgb[1], rgb[2]));
  mat.backFaceCulling = false;
  mat.emissiveColor = new C3(rgb[0] * 0.3, rgb[1] * 0.3, rgb[2] * 0.3);
  m.material = mat;
  m.parent = root;
  m.isPickable = false;
  m.alwaysSelectAsActiveMesh = true;
  return m;
}
function buildBirds() {
  const gull = birdMesh("isleGull", [0.85, 0.86, 0.88]),
    raven = birdMesh("isleRaven", [0.06, 0.06, 0.07]);
  const add = (mesh, u, v, alt, rad, n, flap, size) => {
    const [x, z] = toW(u, v);
    flocks.push({ mesh, x, z, alt, rad, n, flap, size, a: R() * 6.28, sp: rr(9, 14), wob: R() * 10, birds: Array.from({ length: n }, () => ({ ox: rr(-30, 30), oy: rr(-8, 8), oz: rr(-30, 30), ph: R() * 6.28 })) });
  };
  add(gull, plan.dock.u - 120, plan.dock.v, 40, 160, 12, 7, 0.9);
  add(gull, -3330, -900, 70, 220, 10, 7, 0.9);
  add(gull, 700, -2500, 60, 260, 12, 7, 0.9);
  add(gull, 3900, -4300, 90, 300, 9, 7, 0.9);
  add(raven, 1200, 900, 760, 420, 9, 5, 1.2);
  add(raven, -1300, 1100, 380, 300, 8, 5, 1.2);
  add(raven, 3600, 3200, 420, 320, 7, 5, 1.2);
  for (const mesh of [gull, raven]) {
    const n = flocks.filter((f) => f.mesh === mesh).reduce((s, f) => s + f.n, 0);
    const buf = new Float32Array(n * 16);
    birdBufs.set(mesh, buf);
    mesh.thinInstanceSetBuffer("matrix", buf, 16, false);
  }
}
const birdBufs = new Map();
const _q = new BABYLON.Quaternion(),
  _s = new V3(),
  _t = new V3(),
  _m = new BABYLON.Matrix();
function updateBirds(dt, t) {
  const at = new Map();
  for (const f of flocks) {
    f.a += (f.sp / f.rad) * dt;
    const cx = f.x + Math.cos(f.a) * f.rad + Math.sin(t * 0.05 + f.wob) * 60,
      cz = f.z + Math.sin(f.a) * f.rad,
      cy = f.alt + Math.sin(t * 0.13 + f.wob) * 15;
    const head = Math.atan2(-Math.sin(f.a), Math.cos(f.a));
    const buf = birdBufs.get(f.mesh);
    let k = at.get(f.mesh) || 0;
    for (const b of f.birds) {
      const glide = Math.sin(t * 0.4 + b.ph) > 0.55;
      const flap = glide ? 0.35 : Math.cos(t * f.flap + b.ph);
      _s.set(f.size, f.size * flap, f.size);
      BABYLON.Quaternion.RotationYawPitchRollToRef(head + Math.sin(t * 0.7 + b.ph) * 0.15, 0, Math.sin(t * 0.5 + b.ph) * 0.2, _q);
      const ca = Math.cos(head),
        sa = Math.sin(head);
      _t.set(cx + b.ox * ca + b.oz * sa + Math.sin(t * 0.9 + b.ph) * 3, cy + b.oy + Math.sin(t * 1.3 + b.ph) * 1.5, cz - b.ox * sa + b.oz * ca);
      BABYLON.Matrix.ComposeToRef(_s, _q, _t, _m);
      _m.copyToArray(buf, k * 16);
      k++;
    }
    at.set(f.mesh, k);
  }
  for (const mesh of at.keys()) mesh.thinInstanceBufferUpdated("matrix");
}

// ---------------------------------------------------------------- chimney smoke, rain, lightning
let smoke = null,
  rain = null,
  smokeOn = false;
function buildSmoke() {
  const tex = radialTex("isleSmokeT", [
    [0, "rgba(255,255,255,0.75)"],
    [0.5, "rgba(235,235,235,0.35)"],
    [1, "rgba(220,220,220,0)"],
  ]);
  smoke = new BABYLON.ParticleSystem("isleSmoke", 900, scene);
  smoke.particleTexture = tex;
  smoke.emitter = new V3(0, 0, 0);
  // (from the chimneys of the villages near you: liveChim, updated as you move)
  smoke.startPositionFunction = (wm, p) => {
    const list = liveChim.length ? liveChim : chimneys;
    const c = list[Math.floor(Math.random() * list.length)];
    p.set(c.x + (Math.random() - 0.5) * 0.5, c.y, c.z + (Math.random() - 0.5) * 0.5);
  };
  smoke.color1 = new BABYLON.Color4(0.42, 0.41, 0.4, 0.42);
  smoke.color2 = new BABYLON.Color4(0.55, 0.54, 0.52, 0.36);
  smoke.colorDead = new BABYLON.Color4(0.62, 0.62, 0.62, 0);
  smoke.minSize = 1.2;
  smoke.maxSize = 2.4;
  smoke.addSizeGradient(0, 1.2, 2.2);
  smoke.addSizeGradient(1, 7, 11);
  smoke.minLifeTime = 7;
  smoke.maxLifeTime = 11;
  smoke.emitRate = 60;
  smoke.direction1 = new V3(0.2, 1, 0);
  smoke.direction2 = new V3(0.6, 1.6, 0.3);
  smoke.minEmitPower = 0.7;
  smoke.maxEmitPower = 1.3;
  smoke.gravity = new V3(0.45, 0.1, 0.15);
  smoke.minAngularSpeed = -0.4;
  smoke.maxAngularSpeed = 0.4;
  smoke.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
  // rain: streaks round the camera
  const rt = canvasTex(
    "isleRainT",
    16,
    (ctx, W, H) => {
      ctx.clearRect(0, 0, W, H);
      const g = ctx.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, "rgba(255,255,255,0)");
      g.addColorStop(0.5, "rgba(255,255,255,0.9)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(W * 0.35, 0, W * 0.3, H);
    },
    false,
    64,
  );
  rt.hasAlpha = true;
  rain = new BABYLON.ParticleSystem("isleRain", 5000, scene);
  rain.particleTexture = rt;
  rain.emitter = new V3(0, 0, 0);
  rain.minEmitBox = new V3(-55, 0, -55);
  rain.maxEmitBox = new V3(55, 14, 55);
  rain.color1 = new BABYLON.Color4(0.72, 0.76, 0.85, 0.42);
  rain.color2 = new BABYLON.Color4(0.6, 0.65, 0.75, 0.3);
  rain.colorDead = new BABYLON.Color4(0.6, 0.65, 0.75, 0);
  rain.minSize = 0.07;
  rain.maxSize = 0.12;
  rain.minScaleY = 4;
  rain.maxScaleY = 7;
  rain.minLifeTime = 1.1;
  rain.maxLifeTime = 1.5;
  rain.emitRate = 0;
  rain.direction1 = new V3(2, -28, 0.5);
  rain.direction2 = new V3(4, -34, 1.5);
  rain.minEmitPower = 1;
  rain.maxEmitPower = 1;
  rain.gravity = new V3(0, -9, 0);
  rain.billboardMode = BABYLON.ParticleSystem.BILLBOARDMODE_STRETCHED;
  rain.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
}
let bolt = null,
  boltT = 0,
  nextBolt = 6,
  flash = 0;
let onThunder = null;
export function setThunderHandler(fn) {
  onThunder = fn;
}
const boltMat = () => {
  const m = emis("isleBoltM", new C3(0.92, 0.95, 1));
  m.fogEnabled = false;
  return m;
};
let bm = null;
function strike(cam) {
  if (bolt) bolt.dispose();
  const a = R() * 6.28,
    d = rr(900, 3800);
  const gx = cam.x + Math.sin(a) * d,
    gz = cam.z + Math.cos(a) * d;
  const gy = Math.max(0, isleGround(gx - ISLE.x, gz - ISLE.z));
  const top = 720;
  const meshes = [];
  const jag = (x0, y0, z0, x1, y1, z1, n, j, r) => {
    const path = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n,
        k = i === 0 || i === n ? 0 : j;
      path.push(new V3(lerp(x0, x1, t) + (R() - 0.5) * k, lerp(y0, y1, t), lerp(z0, z1, t) + (R() - 0.5) * k));
    }
    meshes.push(MB.CreateTube("bolt", { path, radius: r, tessellation: 4 }, scene));
    return path;
  };
  const main = jag(gx + rr(-200, 200), top, gz + rr(-200, 200), gx, gy, gz, 16, 70, 1.6);
  for (let b = 0; b < 3; b++) {
    const s = main[2 + Math.floor(R() * 8)];
    jag(s.x, s.y, s.z, s.x + rr(-180, 180), s.y - rr(80, 240), s.z + rr(-180, 180), 7, 40, 0.8);
  }
  bolt = BABYLON.Mesh.MergeMeshes(meshes, true, true);
  bm ??= boltMat();
  bolt.material = bm;
  bolt.parent = root;
  bolt.isPickable = false;
  glow.addIncludedOnlyMesh(bolt);
  boltT = 0.28;
  flash = 1;
  if (onThunder) {
    const dist = Math.hypot(gx - cam.x, gz - cam.z);
    setTimeout(() => onThunder(dist, Math.atan2(gx - cam.x, gz - cam.z)), (dist / 340) * 1000);
  }
}

// ---------------------------------------------------------------- weather, light and the grade
let storm = 0,
  stormTo = 0,
  weatherT = rr(240, 420);
export const isleStorm = () => storm;
export function toggleIsleStorm() {
  stormTo = stormTo > 0.5 ? 0 : 1;
  weatherT = rr(300, 600);
  return stormTo > 0.5;
}
const atmo = { zenith: new C3(), horizon: new C3(), cloudLit: new C3(), cloudDark: new C3(), sunCol: new C3(), mist: 0.5, ray: 0, day: 1, warm: 0, cover: 0.6, hemiI: 0.7 };
// called from main.js's applyTimeOfDay while you're in the isles: f = 0 night … 1 day, warmth = sunrise / sunset glow
export function isleAtmosphere(f, warmth, elev) {
  const s = storm;
  const w = warmth * (0.35 + 0.65 * f) * (1 - 0.6 * s);
  let zen = L3([0.02, 0.03, 0.05], [0.36, 0.45, 0.55], f);
  let hor = L3([0.04, 0.05, 0.08], [0.6, 0.66, 0.71], f);
  zen = L3([zen.r, zen.g, zen.b], [0.32, 0.3, 0.42], w * 0.7);
  hor = L3([hor.r, hor.g, hor.b], [0.96, 0.56, 0.34], w * 0.85);
  zen = L3([zen.r, zen.g, zen.b], [0.17 * f + 0.02, 0.2 * f + 0.025, 0.24 * f + 0.035], s * 0.85);
  hor = L3([hor.r, hor.g, hor.b], [0.3 * f + 0.04, 0.33 * f + 0.05, 0.36 * f + 0.07], s * 0.85);
  atmo.zenith = zen;
  atmo.horizon = hor;
  let lit = L3([0.06, 0.07, 0.1], [0.8, 0.82, 0.85], f);
  lit = L3([lit.r, lit.g, lit.b], [1.0, 0.66, 0.5], w * 0.75);
  lit = L3([lit.r, lit.g, lit.b], [0.38 * f + 0.05, 0.4 * f + 0.05, 0.44 * f + 0.07], s * 0.8);
  atmo.cloudLit = lit;
  atmo.cloudDark = lit.scale(0.5 - 0.15 * s);
  atmo.cover = 0.6 + 0.33 * s;
  atmo.day = f;
  atmo.warm = w;
  scene.clearColor = new BABYLON.Color4(hor.r, hor.g, hor.b, 1);
  scene.fogColor = hor;
  const vk = Math.min(1.15, state.viewK ?? 1);
  scene.fogStart = (220 + 380 * f) * vk * (1 - 0.6 * s);
  scene.fogEnd = (3800 + 2600 * f) * vk * (1 - 0.55 * s);
  // (the plain values: updateIsles closes them in while you're in the deep woods)
  atmo.fogS = scene.fogStart;
  atmo.fogE = scene.fogEnd;
  atmo.fogC = hor;
  // softer, cooler light under the overcast; a warm low sun at either end of the day
  hemi.intensity *= 0.95 - 0.25 * s;
  hemi.diffuse = L3([hemi.diffuse.r, hemi.diffuse.g, hemi.diffuse.b], [0.75, 0.82, 0.92], 0.35 + 0.4 * s);
  hemi.groundColor = L3([0.05, 0.06, 0.07], [0.22, 0.25, 0.2], f);
  sun.intensity *= 1.1 - 0.75 * s;
  sun.diffuse = L3([sun.diffuse.r, sun.diffuse.g, sun.diffuse.b], [1, 0.52, 0.28], warmth * 0.9);
  atmo.hemiI = hemi.intensity;
  atmo.sunCol = sun.diffuse.scale(sun.intensity * 1.15);
  atmo.mist = clamp(0.35 + 0.5 * (1 - f) + 0.35 * warmth + 0.3 * s, 0, 1);
  atmo.ray = clamp(sstep(0.62, 0.05, elev) * sstep(-0.02, 0.06, elev) * (1 - s) * (0.55 + 0.45 * warmth), 0, 1);
  // the sun disc behind the overcast: dimmer, gone in a storm (through its
  // texture's level — a material's alpha crossing 1 makes every mesh in the
  // game re-check itself; main.js resets the level to 1 on every call)
  sunDiscM ??= scene.getMaterialByName("sunDiscM");
  if (sunDiscM && sunDiscM.emissiveTexture) sunDiscM.emissiveTexture.level = 0.65 * (1 - s);
  // firelight in the longhouse windows as the light goes
  if (winMat) {
    const k = 0.08 + 0.92 * sstep(0.75, 0.25, f);
    winMat.emissiveColor.set(1.0 * k, 0.6 * k, 0.25 * k);
  }
  castleNight(f); // (and in Hogwarts' windows)
}
let sunDiscM = null;
// (no post-processing out here: the plain picture, as the user prefers it —
// the old bloom / colour grade / vignette, P, is gone)

// ---------------------------------------------------------------- the map
let mapCanvas = null,
  castleFoot = [];
const MAP_S = 16;
function bakeMap() {
  const N = Math.round((2 * GE) / MAP_S);
  const hs = new Float32Array(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) hs[j * N + i] = isleGround(-GE + (i + 0.5) * MAP_S, GE - (j + 0.5) * MAP_S);
  const c = document.createElement("canvas");
  c.width = c.height = N;
  const ctx = c.getContext("2d"),
    img = ctx.createImageData(N, N),
    D = img.data;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const k = j * N + i,
        h = hs[k];
      const hl = hs[j * N + Math.max(0, i - 1)],
        hr = hs[j * N + Math.min(N - 1, i + 1)],
        hn = hs[Math.max(0, j - 1) * N + i],
        hd = hs[Math.min(N - 1, j + 1) * N + i];
      const nx = -(hr - hl) / (2 * MAP_S),
        nz = -(hn - hd) / (2 * MAP_S),
        nl = Math.hypot(nx, 1, nz),
        ny = 1 / nl;
      const shade = Math.max(0, (nx * -0.55 + 0.62 + nz * 0.55) / nl);
      let r, g, b;
      if (h < 0.04) {
        const d = Math.min(1, -h / 70);
        r = 52 - 26 * d;
        g = 96 - 44 * d;
        b = 112 - 34 * d;
      } else {
        [r, g, b] = h < 3 ? [92, 86, 74] : h > 250 ? [118, 108, 86] : [78, 112, 56];
        if (ny < 0.75) [r, g, b] = [104, 102, 98];
        if (h > 540 && ny > 0.6) [r, g, b] = [236, 240, 246];
        const f = attrBil(aFor, -GE + (i + 0.5) * MAP_S, GE - (j + 0.5) * MAP_S) / 255;
        r *= 1 - 0.35 * f;
        g *= 1 - 0.2 * f;
        b *= 1 - 0.35 * f;
        const lit = 0.5 + 0.75 * shade;
        r *= lit;
        g *= lit;
        b *= lit;
        if (Math.floor(h / 100) !== Math.floor(hr / 100) || Math.floor(h / 100) !== Math.floor(hd / 100)) {
          r *= 0.8;
          g *= 0.8;
          b *= 0.82;
        }
      }
      D[k * 4] = Math.min(255, r);
      D[k * 4 + 1] = Math.min(255, g);
      D[k * 4 + 2] = Math.min(255, b);
      D[k * 4 + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  const px = (u, v) => [(u + GE) / MAP_S, (GE - v) / MAP_S];
  ctx.strokeStyle = "rgba(120,180,230,0.95)";
  ctx.lineWidth = 1.6;
  for (const r of riverPaths) {
    ctx.beginPath();
    r.pts.forEach((p, i) => (i ? ctx.lineTo(...px(p.u, p.v)) : ctx.moveTo(...px(p.u, p.v))));
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(110,80,50,0.8)";
  ctx.setLineDash([4, 3]);
  for (const pts of plan.paths) {
    ctx.beginPath();
    pts.forEach(([u, v], i) => (i ? ctx.lineTo(...px(u, v)) : ctx.moveTo(...px(u, v))));
    ctx.stroke();
  }
  // the banks of sea mist (out through them: home to the city)
  ctx.strokeStyle = "rgba(225,232,240,0.55)";
  ctx.lineWidth = 6;
  ctx.setLineDash([10, 8]);
  for (const side of ["w", "e", "n"]) {
    ctx.beginPath();
    for (let p = -GE; p <= GE; p += 100) {
      const g = IG.gateLine(side, p),
        [x, y] = side === "n" ? px(p, g) : px(g, p);
      p === -GE ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.fillStyle = "#4a3426";
  for (const t of plan.towns)
    for (const h of t.houses) {
      const [x, y] = px(h.u, h.v);
      ctx.fillRect(x - 1.5, y - 1.5, 3, 3);
    }
  // Hogwarts' buildings
  ctx.fillStyle = "#5a5148";
  for (const f of castleFoot) {
    ctx.beginPath();
    f.forEach(([X, Y], i) => (i ? ctx.lineTo(...px(CASTLE.u + X, CASTLE.v + Y)) : ctx.moveTo(...px(CASTLE.u + X, CASTLE.v + Y))));
    ctx.closePath();
    ctx.fill();
  }
  mapCanvas = c;
}
const isleToMap = (x, z) => [(x - ISLE.x + GE) / MAP_S, (GE - (z - ISLE.z)) / MAP_S];
// ---------------------------------------------------------------- sights (the HUD's "next sight")
const SIGHTS = [];
function setupSights() {
  const peak = (p) => {
    let bu = p.u,
      bv = p.v,
      bh = -1e9;
    for (let du = -300; du <= 300; du += 12)
      for (let dv = -300; dv <= 300; dv += 12) {
        const h = isleGround(p.u + du, p.v + dv);
        if (h > bh) {
          bh = h;
          bu = p.u + du;
          bv = p.v + dv;
        }
      }
    return { u: bu, v: bv, h: bh };
  };
  const J = peak(PEAKS[0]);
  const add = (label, u, v, desc, r = 240) => {
    const [x, z] = toW(u, v);
    SIGHTS.push({ label, x, z, desc, r, seen: false });
  };
  const town = (name) => {
    const S = SETS.find((s) => s.name === name);
    add(name, S.u, S.v, S.desc, S.r + 60);
    SIGHTS.at(-1).village = true;
    SIGHTS.at(-1).market = !!S.market;
  };
  town("Ravensvik");
  add("Hogwarts", CASTLE.u - 20, CASTLE.v - 40, "The castle on the crag above the Black Lake", 260);
  add("The Quidditch pitch", CASTLE.u + PITCH.x, CASTLE.v + PITCH.y, "Below the castle, on the way to Fjordheim", 140);
  add("The Giant's Gate", ARCHES[0].u, ARCHES[0].v, "A sea arch — sail or fly under it", 200);
  add("The Ring of Ash", SITES.arena.u, SITES.arena.v, "The old arena on the headland", 120);
  town("Silverby");
  add("The Skaldgap", CANYON.pts[4][0], CANYON.pts[4][1], "A gorge right through the mountains", 260);
  const jf = sprays.find((s) => s.name === "Jarnfoss");
  if (jf) add("Jarnfoss", jf.x - ISLE.x, jf.z - ISLE.z, "The great falls into the Myrkfjord", 260);
  town("Fjordheim");
  add("Jarnfell summit", J.u, J.v, Math.round(J.h) + " m, the highest peak", 200);
  town("Hvalsund");
  town("Brimvik");
  const bf = sprays.find((s) => s.name === "Brimfoss");
  if (bf) add("Brimfoss", bf.x - ISLE.x, bf.z - ISLE.z, "Falls straight off Brimholm's cliffs", 260);
  add("The Troll's Teeth", 650, -2520, "Sea stacks off the south coast", 320);
  town("Skarvhamn");
  // (and the market towns, and any village added since)
  for (const S of SETS) if (!SIGHTS.some((x) => x.label === S.name)) town(S.name);
  SIGHTS.peaks = [J];
}
export function isleObjective(p) {
  for (const s of SIGHTS) if (!s.seen && Math.hypot(p.x - s.x, p.z - s.z) < s.r) s.seen = true;
  const next = SIGHTS.find((s) => !s.seen);
  if (next) return { x: next.x, z: next.z, label: next.label };
  // seen them all: home to the village
  return { x: SIGHTS[0].x, z: SIGHTS[0].z, label: "Ravensvik" };
}
export function isleMapData() {
  const labels = [];
  for (const p of PEAKS) {
    if (!p.name) continue;
    let bh = -1e9,
      bu = p.u,
      bv = p.v;
    for (let du = -240; du <= 240; du += 24)
      for (let dv = -240; dv <= 240; dv += 24) {
        const h = isleGround(p.u + du, p.v + dv);
        if (h > bh) {
          bh = h;
          bu = p.u + du;
          bv = p.v + dv;
        }
      }
    const [x, z] = toW(bu, bv);
    labels.push({ x, z, t: p.name.toUpperCase(), s: Math.round(bh) + " m", everest: p === PEAKS[0] });
  }
  // (the summit is already there as its peak)
  for (const s of SIGHTS.slice(1)) if (!/summit$/.test(s.label)) labels.push({ x: s.x, z: s.z, t: s.label.toUpperCase(), s: s.village ? (s.market ? "Market town · " : "Village · ") + s.desc : s.desc, sight: !s.village, village: !!s.village });
  for (const isl of ISLANDS)
    if (isl.name && isl.name !== "Eldholm") {
      const l = isl.lobes[0],
        [x, z] = toW(l.u, l.v - l.b * 0.6);
      labels.push({ x, z, t: isl.name.toUpperCase(), s: "Island", island: true });
    }
  for (const [t, s, X, Y] of [
    ["The Black Lake", "Below Hogwarts", 230, -160],
    ["The Forbidden Forest", "Keep out", -360, 40],
  ]) {
    const [x, z] = toW(CASTLE.u + X, CASTLE.v + Y);
    labels.push({ x, z, t: t.toUpperCase(), s, island: true });
  }
  // the way in to the academy
  {
    const [x, z] = gateWorld(GATE.face + 4, 0);
    labels.push({ x, z, t: GATE.name.toUpperCase(), s: "The entrance · walk through the great doors to go inside", icon: "building" });
  }
  // the Sea Line's station in the castle cove
  for (const st of trainMapData("isle")) labels.push({ x: st.x, z: st.z, t: st.name.toUpperCase(), s: st.desc, travel: true, icon: "train" });
  const [cx, cz] = toW(VIL.u, VIL.v);
  return {
    canvas: mapCanvas,
    toMap: isleToMap,
    scale: MAP_S,
    labels,
    camp: { x: cx, z: cz },
    gate: { x: ISLE.x + IG.gateLine("w", VIL.v), z: ISLE.z + VIL.v },
    title: "The Stormholm Isles",
    campName: "Ravensvik",
    campDesc: "The village, its harbour and docks",
    gateName: "Sea road to London",
    gateDesc: "Sail or fly out into the mist (west, east or north) to go home",
    listName: "Places and sights",
    bg: "#1d3a52",
    isle: true,
  };
}
// knocked down out here: back on your feet in the nearest village's square
// (by Ravensvik's great hall)
export function isleRespawn(p) {
  let t = plan.towns[0];
  if (p) {
    let bd = 1e9;
    for (const o of plan.towns) {
      const d = Math.hypot(p.x - (ISLE.x + o.u), p.z - (ISLE.z + o.v));
      if (d < bd) {
        bd = d;
        t = o;
      }
    }
  }
  if (t.S.main) {
    const [x, z] = toW(plan.hall.u - 30, plan.hall.v - 8);
    return { x, z, yaw: -Math.PI / 2 };
  }
  const [x, z] = toW(t.plaza.u + 6, t.plaza.v + 6);
  return { x, z, yaw: 0 };
}

// Where Ravensvik's tame dragon stands (dragon.js): on open, level ground at
// the edge of the green, about 50 m from where you get up again after a fall
// (by the great hall), clear of the houses, the woodpiles, the towers and
// the streets, nose to tail (it's 19 m long, tail and all). It faces that
// spot. → { x, z, h } (world)
function dragonPerch() {
  const t = plan.towns[0],
    sp = { u: plan.hall.u - 30, v: plan.hall.v - 8 };
  let best = null,
    bs = 1e9;
  for (let r = 30; r <= 280; r += 10)
    for (let k = 0; k < 40; k++) {
      const a = (k / 40) * Math.PI * 2,
        u = t.plaza.u + Math.sin(a) * r,
        v = t.plaza.v + Math.cos(a) * r;
      const yaw = Math.atan2(sp.u - u, sp.v - v),
        fu = Math.sin(yaw),
        fv = Math.cos(yaw);
      let ok = true,
        lo = 1e9,
        hi = -1e9;
      // along the body, from the tail's tip (12 m back) to the snout (7 m on)
      for (let s = -12; s <= 7 && ok; s += 2.5) {
        const pu = u + fu * s,
          pv = v + fv * s,
          g = isleGround(pu, pv);
        lo = Math.min(lo, g);
        hi = Math.max(hi, g);
        if (g < 2.5) ok = false;
        else if (t.houses.some((hs) => Math.hypot(hs.u - pu, hs.v - pv) < hs.len / 2 + 6)) ok = false;
        else if (t.props.some((p) => Math.hypot(p.u - pu, p.v - pv) < 7)) ok = false;
        else if (t.towers.some(([tu, tv]) => Math.hypot(tu - pu, tv - pv) < 8)) ok = false;
        else if (pathDist(pu, pv, t.streets) < 5) ok = false;
      }
      // (and room for the folded wings either side)
      for (const s of [-1, 1])
        if (ok && t.houses.some((hs) => Math.hypot(hs.u - (u + fv * 5 * s), hs.v - (v - fu * 5 * s)) < hs.len / 2 + 4)) ok = false;
      if (!ok || hi - lo > 2.2) continue;
      const sc = Math.abs(Math.hypot(u - sp.u, v - sp.v) - 50) + r * 0.04;
      if (sc < bs) {
        bs = sc;
        best = { u, v, yaw };
      }
    }
  if (!best) best = { u: t.plaza.u + 70, v: t.plaza.v + 70, yaw: Math.atan2(-1, -1) };
  const [x, z] = toW(best.u, best.v);
  return { x, z, h: best.yaw };
}

// Where the horses stand (horse.js): four at Ravensvik, two in each market
// town, one in each hamlet, on open, level ground a little way out from the
// square (the nearest such spots, round the ring from a different start in
// each town, spread apart), clear of the houses, the stalls, the woodpiles,
// the towers, the streets and the dragon. → [{ x, z, h }] (world)
function horseSpots(perch) {
  const out = [],
    taken = [];
  const [pu, pv] = perch ? [perch.x - ISLE.x, perch.z - ISLE.z] : [1e9, 1e9];
  for (const t of plan.towns) {
    const want = t.S.main ? 4 : t.S.market ? 2 : 1,
      r0 = (t.plazaR || 14) + 8;
    let n = 0;
    for (let r = r0; r <= Math.min(t.r * 0.85, r0 + 130) && n < want; r += 6)
      for (let k = 0; k < 36 && n < want; k++) {
        const a = (k / 36) * Math.PI * 2 + t.u * 0.001 + r * 0.37,
          u = t.plaza.u + Math.sin(a) * r,
          v = t.plaza.v + Math.cos(a) * r;
        const yaw = a + Math.PI / 2 + Math.sin(u * 0.7 + v) * 0.6; // (side-on to the square, more or less)
        if (Math.hypot(u - pu, v - pv) < 22 || taken.some(([tu, tv]) => Math.hypot(tu - u, tv - v) < 8)) continue;
        if (!horseFits(t, u, v, yaw)) continue;
        taken.push([u, v]);
        const [x, z] = toW(u, v);
        out.push({ x, z, h: yaw });
        n++;
        k += 6; // (the next one further round)
      }
  }
  return out;
}
function horseFits(t, u, v, yaw) {
  const fu = Math.sin(yaw),
    fv = Math.cos(yaw);
  let lo = 1e9,
    hi = -1e9;
  for (const s of [-1.4, 0, 1.4])
    for (const w of [-0.7, 0.7]) {
      const g = isleGround(u + fu * s + fv * w, v + fv * s - fu * w);
      if (g < 2) return false;
      lo = Math.min(lo, g);
      hi = Math.max(hi, g);
    }
  if (hi - lo > 0.45) return false;
  if (t.houses.some((hs) => Math.hypot(hs.u - u, hs.v - v) < hs.len / 2 + 5)) return false;
  if (t.props.some((p) => Math.hypot(p.u - u, p.v - v) < 6)) return false;
  if (t.towers.some(([tu, tv]) => Math.hypot(tu - u, tv - v) < 7)) return false;
  if (t.work.some((w) => Math.hypot(w.u - u, w.v - v) < 4)) return false;
  return pathDist(u, v, t.streets) >= 4;
}

// ---------------------------------------------------------------- building it all (behind the loading screen)
export async function buildIsles(progress) {
  if (built) return;
  root = new BABYLON.TransformNode("isles", scene);
  root.setEnabled(false);
  progress(0.02, "Raising the islands");
  await tick();
  await IG.buildIsleGrid((p) => progress(0.02 + 0.4 * p, "Raising the islands"));
  planVillage();
  for (const pts of castlePaths()) plan.paths.push(pts); // (Hogwarts' tracks: worn ground, on the map)
  progress(0.43, "Growing the forests");
  await tick();
  await buildAttrs((p) => progress(0.43 + 0.07 * p, "Growing the forests"));
  pickDeepWoods();
  buildHeightTex();
  makeMaterials();
  progress(0.5, "Carving the fjords");
  await tick();
  setupChunks();
  let k = 0;
  for (const c of chunks) {
    for (const l of [3, 2, 1]) buildChunk(c, l);
    if (++k % 12 === 0) {
      progress(0.5 + (0.16 * k) / chunks.length, "Carving the fjords");
      await tick();
    }
  }
  // the finest level round the village straight away
  for (const c of chunks) if (Math.hypot(c.cx - (ISLE.x + VIL.u), c.cz - (ISLE.z + VIL.v)) < 1100) buildChunk(c, 0);
  buildSea();
  buildRivers();
  progress(0.67, "Planting pines and birches");
  await tick();
  vegTemplates();
  await placeVegetation((p) => progress(0.67 + 0.12 * p, "Planting pines and birches"));
  progress(0.8, "Building Ravensvik");
  await tick();
  const T = textures();
  buildVillage(T);
  progress(0.82, "Raising Hogwarts");
  await tick();
  {
    const c = buildCastle(root, T, isleGround);
    castleFoot = c.foot;
    // (the hut's chimney smokes when you're near the nearest village)
    let bt = 0,
      bd = 1e9;
    plan.towns.forEach((t, i) => {
      const d = Math.hypot(c.chimney.x - (ISLE.x + t.u), c.chimney.z - (ISLE.z + t.v));
      if (d < bd) (bd = d), (bt = i);
    });
    chimneys.push({ ...c.chimney, t: bt });
    spawnRowboats(c.moorings);
  }
  try {
    buildAcademyGate(root); // (the grand entrance to the academy, in the viaduct courtyard)
  } catch (e) {
    console.warn("isles: no academy gate", e);
  }
  buildFolk(plan.towns, root);
  progress(0.84, "Waking the villagers");
  try {
    await loadFolkModels();
  } catch (e) {
    console.warn("isles: villagers keep their little figures", e);
  }
  buildArches();
  progress(0.88, "Gathering the storm clouds");
  await tick();
  buildSky();
  buildBirds();
  buildSmoke();
  progress(0.91, "Waking the dragons");
  const perch = dragonPerch();
  try {
    await buildDragons(root, perch);
  } catch (e) {
    console.warn("isles: no dragons", e); // (the isles do without)
  }
  progress(0.92, "Saddling the horses");
  try {
    await buildHorses(root, horseSpots(perch));
  } catch (e) {
    console.warn("isles: no horses", e);
  }
  try {
    buildBrooms(root);
  } catch (e) {
    console.warn("isles: no brooms", e);
  }
  try {
    buildIsleLine(root); // (the Sea Line's platform in the castle cove, and its track out to sea)
  } catch (e) {
    console.warn("isles: no train", e);
  }
  setupSights();
  progress(0.94, "Drawing the map");
  await tick();
  bakeMap();
  built = true;
}

// ---------------------------------------------------------------- going there and back
export function enterIsles() {
  if (!built) return;
  root.setEnabled(true);
  if (skyDome) skyDome.setEnabled(true);
  active = true;
  chunkT = 1; // (pick every chunk's level on the first frame)
  for (const c of chunks) {
    if (c.cur >= 0 && c.m[c.cur]) c.m[c.cur].setEnabled(false);
    c.cur = -1;
  }
}
export function leaveIsles() {
  active = false;
  if (root) root.setEnabled(false);
  if (skyDome) skyDome.setEnabled(false);
  if (smoke) smoke.stop();
  smokeOn = false;
  if (rain) rain.stop();
  for (const s of sprays) {
    s.ps.stop();
    s.on = false;
  }
}

// ---------------------------------------------------------------- the villagers (isleFolk.js)
// pl: where you are ({ x, z, onFoot }) → a line a villager says to you, or null
export function updateIsleFolk(dt, cam, pl) {
  if (!built || !active) return null;
  noticeHorses(pl); // (the horses look up at you)
  return updateFolk(dt, cam.position, pl);
}
// gunfire / explosions out here send the villagers running (and the horses bolting)
export function isleScare(x, z, r) {
  if (!active) return;
  folkScare(x, z, r);
  scareHorses(x, z, r);
}

// ---------------------------------------------------------------- per frame
let t0 = 0,
  woodsK = 0;
// → how deep in cloud the camera is (0 … 1)
// For the blades of grass (grass.js). At world (x, z): the ground's height, how
// dry the grass is and how much it's forest floor, as the terrain's shader has
// it (isleShaders.js), or null where it's rock, sand, a track or built on.
const fr = (a) => a - Math.floor(a);
function hash2(x, y) {
  let a = fr(x * 0.1031), b = fr(y * 0.1031), c = a;
  const d = a * (b + 33.33) + b * (c + 33.33) + c * (a + 33.33);
  a += d; b += d; c += d;
  return fr((a + b) * c);
}
function vnoise2(x, y) {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  const a = hash2(i, j), b = hash2(i + 1, j), c = hash2(i, j + 1), d = hash2(i + 1, j + 1);
  return a + (b - a) * u + (c + (d - c) * u - a - (b - a) * u) * v;
}
const fbm3 = (x, y) => 0.5 * vnoise2(x, y) + 0.25 * vnoise2(x * 2.03 + 17.1, y * 2.03 + 17.1) + 0.125 * vnoise2(x * 4.11 + 5.3, y * 4.11 + 5.3);
export function isleGrass(x, z) {
  const u = x - ISLE.x, v = z - ISLE.z, h = isleGround(u, v);
  if (h < 5.5 || h > 300 || isleNy(u, v) < 0.8 || castleClear(u, v) || dirtK(u, v) > 0.3) return null;
  const n1 = fbm3(u * 0.03, v * 0.03), n3 = fbm3(u * 0.0035 + 3.7, v * 0.0035 + 3.7);
  return { h, dry: sstep(0.32, 0.68, n3 + (n1 - 0.45) * 0.5), wood: attrBil(aFor, u, v) / 255 };
}
export const isleLight = () => {
  const { x, y, z } = sun.direction;
  return { sky: hemi.diffuse.scale(hemi.intensity), sun: atmo.sunCol, up: -y / (Math.hypot(x, y, z) || 1), haze: 0.25 + 0.35 * storm };
};

export function updateIsles(dt, cam) {
  if (!built || !active) return 0;
  t0 += dt;
  const p = cam.position;
  // the weather turns now and then
  if ((weatherT -= dt) < 0) {
    weatherT = rr(300, 600);
    stormTo = stormTo > 0.5 ? (R() < 0.6 ? 0 : 1) : R() < 0.3 ? 1 : 0;
  }
  storm += (stormTo - storm) * (1 - Math.exp(-dt / 12));
  updateChunks(p, dt);
  // in the deep woods (and down among the trees) the mist closes in
  {
    const u = p.x - ISLE.x, v = p.z - ISLE.z;
    const low = sstep(70, 25, p.y - Math.max(0, isleGround(u, v)));
    const want = low > 0 ? deepK(u, v) * low : 0;
    woodsK += (want - woodsK) * Math.min(1, dt * 0.35); // (it creeps in as you go deeper)
    if (atmo.fogE) {
      const k = woodsK;
      // (deep in: clear for a few metres, gone by ~150-200 m)
      scene.fogStart = atmo.fogS * (1 - 0.99 * k);
      scene.fogEnd = atmo.fogE * (1 - 0.972 * k);
      const c = atmo.fogC;
      scene.fogColor = L3([c.r, c.g, c.b], [c.r * 0.55, c.g * 0.62, c.b * 0.56], k);
    }
  }
  // the sea follows you
  seaMesh.position.x = Math.round(p.x / 100) * 100;
  seaMesh.position.z = Math.round(p.z / 100) * 100;
  // light and weather into every shader
  flash = Math.max(0, flash - dt * 5);
  const fl = flash * (0.6 + 0.4 * Math.sin(t0 * 60));
  const toSun = sun.direction.scale(-1).normalize();
  const skyA = hemi.diffuse.scale(hemi.intensity + fl * 0.8),
    grA = hemi.groundColor.scale(hemi.intensity + fl * 0.4);
  const sunC = atmo.sunCol;
  const fogC = scene.fogColor,
    fogR = new BABYLON.Vector2(scene.fogStart, scene.fogEnd);
  const haze = 0.25 + 0.35 * storm;
  const dayL = Math.min(1.1, 0.2 + hemi.intensity + fl * 0.5);
  for (const m of [M.terrain, M.sea, M.river, M.mist]) {
    m.setVector3("camPos", p);
    m.setColor3("fogColor", fogC);
    m.setVector2("fogRange", fogR);
    m.setFloat("hazeK", haze);
  }
  M.terrain.setVector3("sunDir", toSun);
  M.terrain.setColor3("sunCol", sunC);
  M.terrain.setColor3("skyAmb", skyA);
  M.terrain.setColor3("groundAmb", grA);
  M.terrain.setFloat("wet", storm * 0.8);
  M.sea.setFloat("time", t0);
  M.sea.setFloat("storm", storm);
  M.sea.setVector3("toSun", toSun);
  M.sea.setColor3("sunCol", sunC);
  M.sea.setFloat("dayLight", dayL);
  M.sea.setColor3("skyColor", atmo.zenith);
  M.river.setFloat("time", t0);
  M.river.setColor3("skyColor", atmo.zenith);
  M.river.setFloat("dayLight", dayL);
  M.mist.setFloat("time", t0);
  M.mist.setColor3("mistCol", L3([fogC.r, fogC.g, fogC.b], [0.9, 0.92, 0.95], 0.35 * atmo.day));
  M.mist.setFloat("alphaK", atmo.mist * 0.75);
  M.sky.setColor3("zenith", atmo.zenith);
  M.sky.setColor3("horizon", fogC);
  M.sky.setVector3("sunDir", toSun);
  M.sky.setColor3("sunCol", atmo.sunCol.scale(1 - 0.7 * storm));
  M.sky.setColor3("cloudLit", atmo.cloudLit);
  M.sky.setColor3("cloudDark", atmo.cloudDark);
  M.sky.setFloat("cover", atmo.cover);
  M.sky.setFloat("time", t0);
  M.sky.setFloat("flash", fl * 0.5);
  // the cloud banks drift with the wind (faster in a storm)
  drift.x += dt * (6 + 10 * storm);
  drift.z += dt * (1.5 + 3 * storm);
  const vm = camera.getViewMatrix();
  M.cloud.setVector3("camRight", new V3(vm.m[0], vm.m[4], vm.m[8]));
  M.cloud.setVector3("camUp", new V3(vm.m[1], vm.m[5], vm.m[9]));
  M.cloud.setVector2("drift", new BABYLON.Vector2(drift.x, drift.z));
  M.cloud.setVector3("camPos", p);
  M.cloud.setColor3("litCol", atmo.cloudLit);
  M.cloud.setColor3("darkCol", atmo.cloudDark);
  M.cloud.setVector3("sunDir", toSun);
  M.cloud.setColor3("sunCol", atmo.sunCol.scale(1 - storm));
  M.cloud.setFloat("flash", fl);
  M.cloud.setColor3("fogColor", fogC);
  M.cloud.setVector2("fogRange", new BABYLON.Vector2(scene.fogStart * 2, scene.fogEnd * 1.6));
  updateRays(p, atmo.ray * 0.16, t0);
  updateBirds(dt, t0);
  updateDragons(dt, cam);
  updateHorses(dt, cam);
  updateBrooms(dt, cam);
  updateAcademyGate(dt);
  // flames flicker; the hemisphere light jumps with the lightning
  for (let i = 0; i < flames.length; i++) {
    const f = flames[i],
      k = 0.85 + 0.25 * Math.sin(t0 * 13 + i) * Math.sin(t0 * 7.3 + i * 2);
    f.scaling.set(k, 0.85 + 0.35 * Math.sin(t0 * 9.1 + i * 3), k);
  }
  if (fl > 0.01) hemi.intensity = atmo.hemiI + fl * 0.9;
  else if (hemi.intensity !== atmo.hemiI) hemi.intensity = atmo.hemiI;
  // smoke and spray only when you're near enough to see them (the smoke from
  // the villages within ~1.8 km: about 7 puffs a second per chimney)
  if ((chimT -= dt) < 0) {
    chimT = 0.5;
    const near = new Set();
    plan.towns.forEach((t, i) => {
      if (Math.hypot(p.x - (ISLE.x + t.u), p.z - (ISLE.z + t.v)) < 1800) near.add(i);
    });
    liveChim = chimneys.filter((c) => near.has(c.t));
    smoke.emitRate = Math.min(140, liveChim.length * 5);
  }
  const vd = liveChim.length ? 0 : 1e9;
  if (!smokeOn && vd < 1800) {
    smoke.start();
    smokeOn = true;
  } else if (smokeOn && vd > 2200) {
    smoke.stop();
    smokeOn = false;
  }
  smoke.gravity.set(0.45 + storm * 2.5, 0.1, 0.15 + storm);
  for (const s of sprays) {
    const d = Math.hypot(p.x - s.x, p.z - s.z);
    if (!s.on && d < 1400) {
      s.ps.start();
      s.on = true;
    } else if (s.on && d > 1700) {
      s.ps.stop();
      s.on = false;
    }
  }
  // the storm: rain round you, lightning now and then
  if (storm > 0.25) {
    if (!rain.isStarted()) rain.start();
    rain.emitRate = 3600 * sstep(0.25, 0.9, storm);
    rain.emitter.set(p.x + Math.sin(camera.rotation.y) * 18, p.y + 22, p.z + Math.cos(camera.rotation.y) * 18);
    if ((nextBolt -= dt) < 0 && storm > 0.6) {
      strike(p);
      nextBolt = rr(5, 14);
    }
  } else if (rain.isStarted()) rain.stop();
  if (bolt && boltT > 0) {
    boltT -= dt;
    bolt.isVisible = boltT > 0 && Math.sin(t0 * 70) > -0.4;
  }
  return cloudAt(p);
}
