// sewers.js — the old brick sewers under the towns.
//
// Round brick barrels, 4.4 m across, with a channel of water down the middle
// and a walkway either side. Under each town they run beneath the streets
// as a maze: a pipe under a stretch of road, a brick chamber where the roads
// meet. It's a random tree of them grown out from one junction (so there are
// dead ends, bricked up), with a few more pipes put back in to make loops.
// There's no map of any of it. Long sewers run out under the sea bed and join
// the towns: Saint-Clair, Midtown and Kathmandu each have one out to the Cistern,
// a domed brick chamber with a pool in the middle, out under the north-west bay.
// The East Interceptor runs from the hill town under the bay to London.
//
// Every pipe is sampled every ~2 m. Its walkway runs 6 m under the street,
// or 5.6 m under the sea bed, and never climbs or drops faster than 9 %. The
// junctions' heights are relaxed over the network until every pipe can manage
// that; along a pipe the depth is a lower envelope of what it wants.
//
// You get in by the manholes: a few in each town, spread out (E on the cover;
// down the ladder shaft). Down here main.js runs the sewer as a "home"
// (home.sewer): only what's on SEWER_MASK is drawn, the city sleeps, the light
// is the sewer's own. That light comes from its lamps and, near the streets,
// from the daylight (or the street lamps' glow at night) through the grates.
// All of it is baked into the vertex colours (rgb: the lamps; a: how much sky
// comes in), so there are no real lights. The meshes are cut into 64 m cells
// and only the cells round you are on.
//
// The walls and the crown are solids (engine.js), switched off while you're up
// in the street. The floor is answered by sewerFloor (terrain.js asks it in
// groundAt), and only while you're down here.
//
// Also down here: rats along the walkways, broken holes in the walls, and the
// sound of the place (sewerSound: how loud the water is, how much street
// comes down the grates).
import { scene, clamp, addSolidR, C3, canvasTex, glow } from "./engine.js";
import { edges } from "./roads.js";
import { landH, setSewerGround } from "./terrain.js";
import { landSdf } from "./water.js";
import { seabedH, SURF_Y } from "./underwater.js";
import { SEWER_MASK } from "./interiors.js";
import * as sfx from "./sound.js";

// ---------------------------------------------------------------- dimensions
export const R = 2.2;          // the barrel's radius
const YC = 1.4;                // its centre, above the walkways
export const WALK = Math.sqrt(R * R - YC * YC); // where the barrel meets the walkway (≈1.70)
const CH = 0.45;               // the channel's half-width
const CHD = 0.45;              // ...its depth below the walkways
const WATER = -0.3;            // the water's level (below the walkways)
const OPEN = 0.7;              // half-width of the openings in the crown (shafts, grates)
const CROWN = YC + R;          // 3.6
const OPEN_H = YC + Math.sqrt(R * R - OPEN * OPEN); // where an opening's edge is in the barrel (≈3.49)
const STEP = 2;
const GRADE = 0.09;
const COVER_LAND = 6.0;        // walkway this far under the street
const COVER_SEA = 5.6;         // ...or under the sea bed (2 m of it over the crown)
const BRICK_U = 1.6, BRICK_V = 1.6; // the brick texture covers this (m)
// the junction chambers: round, brick, domed
const CR = 5.0, C_WALL = 4.4, C_VAULT = 6.0;
const C_COVER = C_VAULT + 1.4; // a chamber's floor this far under the street
// the barrels end this far inside a chamber's wall (they stand a little proud
// of it: far enough that the whole barrel goes through the wall)
const trimOf = (j) => (j.hub ? 0.4 : j.R - Math.sqrt(j.R * j.R - (R + 0.25) ** 2) + 0.3);
const FLAT = 3, HUB_FLAT = 14; // level this far out from a chamber (the Cistern: further)
const MIN_GAP = 6.6;           // pipes keep this far apart (centre lines), away from their junctions
// the Cistern: out under the north-west bay (y: its floor, set when planned)
export const HUB = { x: -610, z: 790, R: 11, pool: 4.2, poolD: 1.0, wall: 4.6, vault: 8.6, y: 0 };

const deg = (a) => (a * Math.PI) / 180;
// (its own random numbers: the city's seeded ones mustn't shift)
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
let rand = rng(0x5e3e7);
const angDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

// The mazes: under which roads (district, kinds), grown from the junction
// nearest root, about budget metres of pipe in the tree.
const TOWNS = [
  { id: "paris", name: "Saint-Clair", district: "paris", kinds: ["radial", "minor", "major", "outer"], root: [-663.2, 317.65], budget: 2600 },
  { id: "city", name: "Midtown", district: "city", kinds: ["avenue", "street", "broadway"], root: [-86.2, 400], budget: 2800 },
  { id: "ktm", name: "Kathmandu", district: "kathmandu", kinds: ["artery", "collector"], root: [-140, 918.24], budget: 2300 },
  { id: "hill", name: "Hill-town", district: "kathmandu", kinds: ["artery", "collector"], root: [637.34, 1425.42], budget: 1900 },
  { id: "london", name: "London", district: "london", kinds: ["lane", "high", "mews"], root: [1169.17, 555.95], budget: 2600 },
];
// The long sewers between them, from a town's root junction by way of via
// out to the Cistern (coming in from hubAng) or to another town's root.
const LINKS = [
  { id: "sc", name: "Saint-Clair Sewer", town: "paris", via: [[-675, 353], [-688, 445], [-679, 565], [-652, 655]], hubAng: deg(-110), sign: "SAINT-CLAIR" },
  { id: "mt", name: "Midtown Sewer", town: "city", via: [[-151, 401], [-252, 418], [-382, 507], [-482, 604]], hubAng: deg(-45), sign: "MIDTOWN" },
  { id: "kw", name: "Kathmandu Sewer", town: "ktm", via: [[-210, 916], [-330, 898], [-462, 858]], hubAng: deg(25), sign: "KATHMANDU" },
  { id: "east", name: "East Interceptor", town: "hill", to: "london", via: [[751, 1420], [950, 1366], [1106, 1226], [1186, 1000], [1183, 780], [1171, 625]] },
];
const J = [];                  // the junctions: { id, x, z, pipes: [{ P, end, ang }], chamber, hub, R, flat, y, ... }
export const sewers = [];      // the pipes: { id, name, town, S: [samples], len, A, B (junctions), shafts, grates, lamps, holes, lit }
export const shafts = [];      // every manhole: { route, k (its segment), x, z, top, bot: {x, y, z}, out: {x, y, z}, yaw, name }
let ready = false;

// ---------------------------------------------------------------- planning helpers
function catmull(P, step) {
  const dense = [];
  for (let i = 0; i < P.length - 1; i++) {
    const p0 = P[Math.max(0, i - 1)], p1 = P[i], p2 = P[i + 1], p3 = P[Math.min(P.length - 1, i + 2)];
    const n = Math.max(4, Math.ceil(Math.hypot(p2[0] - p1[0], p2[1] - p1[1]) / 1.5));
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      const f = (a, b, c, d) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      dense.push([f(p0[0], p1[0], p2[0], p3[0]), f(p0[1], p1[1], p2[1], p3[1])]);
    }
  }
  dense.push(P[P.length - 1]);
  const cum = [0];
  for (let i = 1; i < dense.length; i++) cum.push(cum[i - 1] + Math.hypot(dense[i][0] - dense[i - 1][0], dense[i][1] - dense[i - 1][1]));
  const len = cum[cum.length - 1], n = Math.max(2, Math.round(len / step)), out = [];
  let j = 0;
  for (let k = 0; k <= n; k++) {
    const s = (len * k) / n;
    while (j < dense.length - 2 && cum[j + 1] < s) j++;
    const t = (s - cum[j]) / (cum[j + 1] - cum[j] || 1);
    out.push({ s, x: dense[j][0] + (dense[j + 1][0] - dense[j][0]) * t, z: dense[j][1] + (dense[j + 1][1] - dense[j][1]) * t });
  }
  frames(out);
  return out;
}
function frames(S) {
  for (let i = 0; i < S.length; i++) {
    const a = S[Math.max(0, i - 1)], b = S[Math.min(S.length - 1, i + 1)];
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    S[i].tx = (b.x - a.x) / l;
    S[i].tz = (b.z - a.z) / l;
    S[i].rx = S[i].tz; // right of the way along +s
    S[i].rz = -S[i].tx;
  }
}
// A way along the roads as a pipe's: pts ([x, z] polyline) sampled every ~2 m,
// or null if it's no good for one (too sharp a bend for the barrel, or off
// the land).
const REJ = { turn: 0, land: 0, mouth: 0, junction: 0, clear: 0 };
function samplePts(pts) {
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const len = cum[cum.length - 1], n = Math.max(2, Math.round(len / STEP)), S = [];
  let j = 0;
  for (let k = 0; k <= n; k++) {
    const s = (len * k) / n;
    while (j < pts.length - 2 && cum[j + 1] < s) j++;
    const t = (s - cum[j]) / (cum[j + 1] - cum[j] || 1);
    S.push({ s, x: pts[j][0] + (pts[j + 1][0] - pts[j][0]) * t, z: pts[j][1] + (pts[j + 1][1] - pts[j][1]) * t });
  }
  for (let i = 1; i < n; i++) {
    const a = Math.atan2(S[i].z - S[i - 1].z, S[i].x - S[i - 1].x), b = Math.atan2(S[i + 1].z - S[i].z, S[i + 1].x - S[i].x);
    if (angDiff(a, b) > 0.32) { REJ.turn++; return null; }
  }
  for (const p of S) if (landSdf(p.x, p.z) > -1) { REJ.land++; return null; }
  frames(S);
  return S;
}
// A town's possible pipes: its roads of the right kinds, run on through
// junctions where only two of them meet and the way goes on more or less
// straight (so a main road cut into short bits by the lanes off it is one
// pipe), each at least 22 m.
function townCands(T) {
  const F = edges.filter((e) => e.district === T.district && T.kinds.includes(e.kind) && e.a !== e.b);
  const inc = new Map();
  for (const e of F)
    for (const n of [e.a, e.b]) {
      if (!inc.has(n.id)) inc.set(n.id, []);
      inc.get(n.id).push(e);
    }
  const ptsFrom = (e, n) => {
    const P = e.xs.map((x, i) => [x, e.zs[i]]);
    return e.a === n ? P : P.reverse();
  };
  // (the way out of a polyline's first point, ~5 m along it)
  const dirOut = (P) => {
    let i = 1;
    while (i < P.length - 1 && Math.hypot(P[i][0] - P[0][0], P[i][1] - P[0][1]) < 5) i++;
    return Math.atan2(P[i][1] - P[0][1], P[i][0] - P[0][0]);
  };
  const through = new Set();
  for (const [id, es] of inc) {
    if (es.length !== 2) continue;
    const n = es[0].a.id === id ? es[0].a : es[0].b;
    if (Math.PI - angDiff(dirOut(ptsFrom(es[0], n)), dirOut(ptsFrom(es[1], n))) < 0.3) through.add(id);
  }
  const used = new Set(), out = [];
  const walk = (n0, e0) => {
    let n = n0, e = e0, pts = [];
    for (;;) {
      used.add(e);
      const P = ptsFrom(e, n);
      pts = pts.length ? pts.concat(P.slice(1)) : P;
      n = e.a === n ? e.b : e.a;
      if (n === n0 || !through.has(n.id)) break;
      const e2 = inc.get(n.id).find((x) => x !== e);
      if (!e2 || used.has(e2)) break;
      e = e2;
    }
    if (n === n0) return; // (a ring with nowhere to join it)
    const S = samplePts(pts);
    if (S && S[S.length - 1].s >= 22) out.push({ a: n0, b: n, S, len: S[S.length - 1].s, used: false });
  };
  for (const [id, es] of inc) {
    if (through.has(id)) continue;
    for (const e of es) if (!used.has(e)) walk(e.a.id === id ? e.a : e.b, e);
  }
  return out;
}

// ---------------------------------------------------------------- the network: junctions, pipes
function junction(o) {
  const j = { id: J.length, x: o.x, z: o.z, pipes: [], chamber: false, hub: !!o.hub, R: o.R || CR, flat: 0, town: o.town || null, want: 0, y: 0, lit: false, oid: 0, gridded: false };
  J.push(j);
  return j;
}
const byRoad = new Map();
const jOf = (n, town) => {
  if (!byRoad.has(n.id)) byRoad.set(n.id, junction({ x: n.x, z: n.z, town }));
  return byRoad.get(n.id);
};
// (where a pipe leaves a junction: the direction to it a few metres out)
function angAt(S, j, end) {
  const n = S.length, lim = Math.min(j.R, 6);
  for (let i = 0; i < n; i++) {
    const p = S[end ? n - 1 - i : i];
    if (Math.hypot(p.x - j.x, p.z - j.z) >= lim) return Math.atan2(p.z - j.z, p.x - j.x);
  }
  const p = S[end ? 0 : n - 1];
  return Math.atan2(p.z - j.z, p.x - j.x);
}
// spacing: every pipe's samples (8 m cells), every used junction (16 m cells)
const PG = 8, pgrid = new Map(), jgrid = new Map();
const pk = (ix, iz) => (ix + 4000) * 16384 + (iz + 4000);
function pScan(x, z, r, fn) {
  for (let ix = Math.floor((x - r) / PG); ix <= Math.floor((x + r) / PG); ix++)
    for (let iz = Math.floor((z - r) / PG); iz <= Math.floor((z + r) / PG); iz++) {
      const c = pgrid.get(pk(ix, iz));
      if (c) for (const q of c) if (fn(q) === false) return false;
    }
  return true;
}
function jScan(x, z, r, fn) {
  for (let ix = Math.floor((x - r) / 16); ix <= Math.floor((x + r) / 16); ix++)
    for (let iz = Math.floor((z - r) / 16); iz <= Math.floor((z + r) / 16); iz++) {
      const c = jgrid.get(pk(ix, iz));
      if (c) for (const j of c) if (fn(j) === false) return false;
    }
  return true;
}
function addPipe(S, A, B, o) {
  const P = {
    id: o.id || "m" + sewers.length, idx: sewers.length, name: o.name, town: o.town, link: !!o.link, sign: o.sign || null,
    S, len: S[S.length - 1].s, A, B, shafts: [], grates: [], lamps: [], holes: [], lit: true, oid: sewers.length,
  };
  A.pipes.push({ P, end: 0, ang: angAt(S, A, 0) });
  B.pipes.push({ P, end: 1, ang: angAt(S, B, 1) });
  for (const j of [A, B]) {
    if (j.gridded) continue;
    j.gridded = true;
    const key = pk(Math.floor(j.x / 16), Math.floor(j.z / 16));
    if (!jgrid.has(key)) jgrid.set(key, []);
    jgrid.get(key).push(j);
  }
  for (const p of S) {
    const key = pk(Math.floor(p.x / PG), Math.floor(p.z / PG));
    if (!pgrid.has(key)) pgrid.set(key, []);
    pgrid.get(key).push({ x: p.x, z: p.z, P });
  }
  sewers.push(P);
  return P;
}
// A pipe can leave junction j at angle ang if it's well clear of the ones already there.
function mouthOK(j, ang) {
  const minA = 2 * Math.asin(Math.min(1, (R + 0.3) / j.R));
  return j.pipes.every((e) => angDiff(e.ang, ang) >= minA);
}
// A junction not yet in use can be one if it's clear of the pipes and other junctions.
function newJunctionOK(j) {
  if (!pScan(j.x, j.z, j.R + 3.4, (q) => Math.hypot(q.x - j.x, q.z - j.z) >= j.R + 3.4)) return false;
  return jScan(j.x, j.z, 26, (o) => o === j || !o.pipes.length || Math.hypot(o.x - j.x, o.z - j.z) >= j.R + o.R + 3);
}
// A new pipe along S (between junctions ends) keeps clear of the other pipes and junctions.
function clearOf(S, ends) {
  const EX = CR + 4;
  const exempt = (x, z) => ends.some((j) => Math.hypot(x - j.x, z - j.z) < Math.max(EX, j.R + 4));
  for (const p of S) {
    if (exempt(p.x, p.z)) continue;
    if (!pScan(p.x, p.z, MIN_GAP, (q) => Math.hypot(q.x - p.x, q.z - p.z) >= MIN_GAP || exempt(q.x, q.z))) return false;
    if (!jScan(p.x, p.z, 15, (j) => ends.includes(j) || !j.pipes.length || Math.hypot(j.x - p.x, j.z - p.z) >= j.R + 3.4)) return false;
  }
  return true;
}
function tryAdd(c, T) {
  const A = jOf(c.a, T), B = jOf(c.b, T);
  if (!mouthOK(A, angAt(c.S, A, 0)) || !mouthOK(B, angAt(c.S, B, 1))) { REJ.mouth++; return false; }
  for (const j of [A, B]) if (!j.pipes.length && !newJunctionOK(j)) { REJ.junction++; return false; }
  if (!clearOf(c.S, [A, B])) { REJ.clear++; return false; }
  c.used = true;
  addPipe(c.S, A, B, { name: T.name, town: T });
  return true;
}
// a pipe's end at a chamber: the samples inside it dropped, the last moved onto its wall
function trimAt(S, j) {
  const rIn = j.R - trimOf(j), d = (p) => Math.hypot(p.x - j.x, p.z - j.z);
  let k = 0;
  while (k < S.length - 2 && d(S[k]) < rIn) k++;
  if (k === 0) return S;
  const a = S[k - 1], b = S[k], ra = d(a), rb = d(b), t = (rIn - ra) / (rb - ra || 1);
  const out = [{ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }, ...S.slice(k)];
  if (out.length > 3 && Math.hypot(out[1].x - out[0].x, out[1].z - out[0].z) < 0.7) out.splice(1, 1);
  return out;
}

// ---------------------------------------------------------------- planning
const inMaze = new Set(); // road node ids under which there's a junction in use
// Called once the road graph exists (main.js), before anything is built.
export function planSewers() {
  if (ready) return;
  rand = rng(0x5e3e7);
  // the Cistern's floor: deep enough for its vault under the sea bed all round
  let bed = Infinity;
  for (let a = 0; a < 16; a++)
    for (const r of [0, HUB.R * 0.6, HUB.R + 2]) bed = Math.min(bed, seabedH(HUB.x + Math.cos((a / 16) * Math.PI * 2) * r, HUB.z + Math.sin((a / 16) * Math.PI * 2) * r));
  HUB.y = Math.round((bed - HUB.vault - 2) * 10) / 10;
  const hubJ = junction({ x: HUB.x, z: HUB.z, hub: true, R: HUB.R });
  hubJ.want = HUB.y;
  // each town's roads that could have a pipe under them, and its root junction
  for (const T of TOWNS) {
    T.cands = townCands(T);
    T.adj = new Map();
    for (const c of T.cands)
      for (const n of [c.a, c.b]) {
        if (!T.adj.has(n.id)) T.adj.set(n.id, []);
        T.adj.get(n.id).push(c);
      }
    let best = null, bd = Infinity;
    for (const c of T.cands)
      for (const n of [c.a, c.b]) {
        const d = Math.hypot(n.x - T.root[0], n.z - T.root[1]);
        if (d < bd) { bd = d; best = n; }
      }
    T.rootNode = best;
    T.treeLen = 0;
    T.loopLen = 0;
  }
  const town = (id) => TOWNS.find((t) => t.id === id);
  // the long sewers first: the mazes keep clear of them
  for (const L of LINKS) {
    const T = town(L.town);
    if (!T.rootNode) continue;
    const A = jOf(T.rootNode, T);
    inMaze.add(T.rootNode.id);
    let via = L.via.filter((v) => Math.hypot(v[0] - A.x, v[1] - A.z) > 30);
    let B = null, T2 = null;
    if (L.to) {
      T2 = town(L.to);
      if (!T2.rootNode) continue;
      B = jOf(T2.rootNode, T2);
      inMaze.add(T2.rootNode.id);
      via = via.filter((v) => Math.hypot(v[0] - B.x, v[1] - B.z) > 30);
    }
    const unit = (x, z) => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
    const d = unit(via[0][0] - A.x, via[0][1] - A.z);
    const P = [[A.x, A.z], [A.x + d[0] * 14, A.z + d[1] * 14], ...via];
    if (B) {
      const v = via[via.length - 1], e = unit(v[0] - B.x, v[1] - B.z);
      P.push([B.x + e[0] * 14, B.z + e[1] * 14], [B.x, B.z]);
    } else {
      const ux = Math.cos(L.hubAng), uz = Math.sin(L.hubAng);
      P.push([HUB.x + ux * 60, HUB.z + uz * 60], [HUB.x + ux * 30, HUB.z + uz * 30], [HUB.x, HUB.z]);
      B = hubJ;
    }
    addPipe(catmull(P, STEP), A, B, { id: L.id, name: L.name, town: T, link: true, sign: L.sign });
  }
  // the mazes: a random tree (Prim's, picking from the frontier at random,
  // so it branches everywhere and dead-ends often), then some loops put back
  for (const T of TOWNS) {
    if (!T.rootNode) continue;
    jOf(T.rootNode, T);
    inMaze.add(T.rootNode.id);
    const front = [...(T.adj.get(T.rootNode.id) || [])];
    while (front.length && T.treeLen < T.budget) {
      const c = front.splice(Math.floor(rand() * front.length), 1)[0];
      if (c.used) continue;
      const ia = inMaze.has(c.a.id), ib = inMaze.has(c.b.id);
      if (ia === ib) continue;
      const to = ia ? c.b : c.a;
      if (!tryAdd(c, T)) continue;
      inMaze.add(to.id);
      T.treeLen += c.len;
      for (const c2 of T.adj.get(to.id) || []) if (!c2.used) front.push(c2);
    }
  }
  for (const T of TOWNS) {
    if (!T.rootNode) continue;
    const extra = T.cands.filter((c) => !c.used && inMaze.has(c.a.id) && inMaze.has(c.b.id));
    for (let i = extra.length - 1; i > 0; i--) {
      const k = Math.floor(rand() * (i + 1));
      [extra[i], extra[k]] = [extra[k], extra[i]];
    }
    for (const c of extra) {
      if (T.loopLen > T.treeLen * 0.35) break;
      if (tryAdd(c, T)) T.loopLen += c.len;
    }
  }
  // which junctions are chambers (two or more pipes meet, or a long sewer
  // starts there); the rest are dead ends
  const used = J.filter((j) => j.pipes.length);
  for (const j of used) {
    j.chamber = j.hub || j.pipes.length >= 2 || j.pipes.some((e) => e.P.link);
    j.flat = j.hub ? HUB_FLAT : j.chamber ? FLAT : 0;
    j.oid = 10000 + j.id;
    if (!j.hub) j.want = landH(j.x, j.z) - (j.chamber ? C_COVER : COVER_LAND);
    j.y = j.want;
    j.wall = j.hub ? HUB.wall : C_WALL;
    j.vault = j.hub ? HUB.vault : C_VAULT;
  }
  // the pipes cut back to the chambers' walls; how deep each sample wants to be
  for (const P of sewers) {
    let S = P.S.map((p) => ({ x: p.x, z: p.z }));
    if (P.A.chamber) S = trimAt(S, P.A);
    if (P.B.chamber) S = trimAt(S.reverse(), P.B).reverse();
    S[0].s = 0;
    for (let i = 1; i < S.length; i++) S[i].s = S[i - 1].s + Math.hypot(S[i].x - S[i - 1].x, S[i].z - S[i - 1].z);
    frames(S);
    for (const p of S) {
      p.sea = landSdf(p.x, p.z) > 0;
      p.g = p.sea ? seabedH(p.x, p.z) : landH(p.x, p.z);
      p.want = p.g - (p.sea ? COVER_SEA : COVER_LAND);
    }
    P.S = S;
    P.len = S[S.length - 1].s;
    // (the most each end may be, for the samples between: see below)
    const fa = P.A.flat, fb = P.B.flat;
    P.envA = P.envB = Infinity;
    for (const p of S) {
      P.envA = Math.min(P.envA, p.want + GRADE * Math.max(0, p.s - fa));
      P.envB = Math.min(P.envB, p.want + GRADE * Math.max(0, P.len - p.s - fb));
    }
    P.span = GRADE * Math.max(0, P.len - fa - fb);
  }
  // the junctions' heights: lowered until each pipe can run between its two
  // ends (and under everything between) at no more than GRADE
  for (let it = 0; it < 500; it++) {
    let moved = false;
    for (const P of sewers) {
      const a = Math.min(P.A.y, P.envA, P.B.y + P.span), b = Math.min(P.B.y, P.envB, P.A.y + P.span);
      if (a < P.A.y - 1e-6) { P.A.y = a; moved = true; }
      if (b < P.B.y - 1e-6) { P.B.y = b; moved = true; }
    }
    if (!moved) break;
  }
  HUB.y = hubJ.y;
  for (const P of sewers) {
    const S = P.S, yA = P.A.y, yB = P.B.y, fa = P.A.flat, fb = P.B.flat;
    for (const p of S) {
      let y = Math.min(yA + GRADE * Math.max(0, p.s - fa), yB + GRADE * Math.max(0, P.len - p.s - fb));
      for (const q of S) y = Math.min(y, q.want + GRADE * Math.abs(p.s - q.s));
      p.y = y;
    }
  }
  planShafts();
  for (const P of sewers) planFittings(P);
  for (const j of used) if (j.chamber) planChamber(j);
  lightAll();
  index();
  ready = true;
  setSewerGround(sewerFloor);
}

// The manholes: a few in each town, spread out over its maze (the first by
// its root, where the long sewer starts), on a pipe away from its ends,
// under the street, no deeper than 10 m.
function planShafts() {
  for (const T of TOWNS) {
    const mine = sewers.filter((P) => P.town === T && !P.link);
    const total = mine.reduce((a, P) => a + P.len, 0);
    if (!mine.length) continue;
    const cands = [];
    for (const P of mine)
      for (let k = 4; k < P.S.length - 5; k += 2) {
        const p = P.S[k], q = P.S[k + 1];
        if (p.sea || q.sea || p.g - p.y > 10 || Math.abs(q.y - p.y) > 0.12) continue;
        cands.push({ P, k, x: (p.x + q.x) / 2, z: (p.z + q.z) / 2 });
      }
    if (!cands.length) continue;
    const count = clamp(Math.round(total / 420), 4, 8);
    const chosen = [];
    let first = null, fd = Infinity;
    for (const c of cands) {
      const d = Math.hypot(c.x - T.root[0], c.z - T.root[1]);
      if (d < fd) { fd = d; first = c; }
    }
    chosen.push(first);
    while (chosen.length < count) {
      let best = null, bd = -1;
      for (const c of cands) {
        let m = Infinity;
        for (const o of chosen) m = Math.min(m, Math.hypot(c.x - o.x, c.z - o.z));
        if (m > bd) { bd = m; best = c; }
      }
      if (!best || bd < 60) break;
      chosen.push(best);
    }
    for (const c of chosen) addShaft(c.P, c.k, rand() < 0.5 ? 1 : -1, `${T.name} sewers`);
  }
}
function addShaft(P, k, inward, name) {
  const S = P.S, p = S[k], q = S[k + 1];
  const x = (p.x + q.x) / 2, z = (p.z + q.z) / 2, y = (p.y + q.y) / 2;
  const rx = (p.rx + q.rx) / 2, rz = (p.rz + q.rz) / 2, tx = (p.tx + q.tx) / 2, tz = (p.tz + q.tz) / 2;
  const top = landH(x, z);
  const sh = {
    route: P, k, x, z, top, y, name, yaw: Math.atan2(tx * inward, tz * inward),
    // where you stand at the foot of the ladder (on the walkway, facing on
    // into the sewer), and where you come out up top (beside the cover)
    bot: { x: x + rx * 1.1, y, z: z + rz * 1.1 },
    ladder: { x: x + rx * (OPEN - 0.12), z: z + rz * (OPEN - 0.12) },
    out: { x: x + rx * 1.3, y: top, z: z + rz * 1.3 },
  };
  P.shafts.push(sh);
  shafts.push(sh);
}
// A pipe's grates (near the streets), lamps (most pipes have them) and holes
// broken in its walls.
function planFittings(P) {
  const S = P.S, n = S.length - 1;
  P.lit = P.link || rand() < 0.72;
  const shallow = (p) => !p.sea && p.g - (p.y + CROWN) < 9;
  let since = P.link ? 18 : 20;
  for (let k = 3; k < n - 4; k++) {
    since += S[k + 1].s - S[k].s;
    const p = S[k], q = S[k + 1];
    if (!shallow(p) || !shallow(q)) continue;
    if (P.shafts.some((sh) => Math.abs(sh.k - k) < 5)) continue;
    if (since < (P.link ? 30 : 36)) continue;
    if (!P.link && rand() > 0.55) { since -= 8; continue; }
    since = 0;
    P.grates.push({ k, x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, y: (p.y + q.y) / 2, top: Math.min(p.g, q.g) });
  }
  const opening = (k) => P.grates.some((g) => g.k === k) || P.shafts.some((sh) => sh.k === k);
  if (P.lit) {
    let side = rand() < 0.5 ? 1 : -1;
    for (let k = 3; k < n - 2; k += 7) {
      const kk = opening(k) ? k + 1 : k;
      if (kk >= n - 1) break;
      P.lamps.push({ k: kk, side });
      side = -side;
    }
  }
  // holes: now and then, one or two segments of a wall knocked through
  for (let k = 5; k < n - 7; k++) {
    if (rand() > 0.02) continue;
    const side = rand() < 0.5 ? 1 : -1, len = rand() < 0.4 ? 2 : 1;
    let ok = true;
    for (let i = 0; i < len; i++) if (opening(k + i)) ok = false;
    if (P.lamps.some((l) => l.side === side && Math.abs(l.k - k) <= len)) ok = false;
    if (angDiff(Math.atan2(S[k].tz, S[k].tx), Math.atan2(S[k + len].tz, S[k + len].tx)) > 0.08) ok = false;
    if (!ok) continue;
    P.holes.push({ k, n: len, side, q: Math.floor(rand() * 4), rubble: rand() });
    k += 14;
  }
}
// A chamber's mouths (where each pipe comes in), and its lamp, if it has one:
// on the wall in the widest gap between them.
function planChamber(C) {
  C.mouths = C.pipes.map((e) => {
    const p = e.end === 0 ? e.P.S[0] : e.P.S[e.P.S.length - 1];
    const l = Math.hypot(p.x - C.x, p.z - C.z) || 1;
    return { P: e.P, p, ang: Math.atan2(p.z - C.z, p.x - C.x), ox: (p.x - C.x) / l, oz: (p.z - C.z) / l };
  });
  if (C.hub) return;
  C.lit = C.pipes.some((e) => e.P.link) || rand() < 0.65;
  const angs = C.mouths.map((m) => m.ang).sort((a, b) => a - b);
  let best = 0, gap = -1;
  for (let i = 0; i < angs.length; i++) {
    const a = angs[i], b = i + 1 < angs.length ? angs[i + 1] : angs[0] + Math.PI * 2;
    if (b - a > gap) { gap = b - a; best = a + (b - a) / 2; }
  }
  C.lampAng = angs.length ? best : 0;
}

// ---------------------------------------------------------------- light
// Every light (lamps; grates and shafts: sky) in 16 m cells. reach: whose
// surfaces it lights (its pipe, and a chamber and that chamber's pipes if it's
// near enough): a lamp's light doesn't come through the brick into the next pipe.
const lights = [], lgrid = new Map();
function addLight(L) {
  lights.push(L);
  const key = pk(Math.floor(L.x / 16), Math.floor(L.z / 16));
  if (!lgrid.has(key)) lgrid.set(key, []);
  lgrid.get(key).push(L);
}
const LAMP = [1.5, 1.04, 0.6];
function reachOf(P, s, range) {
  const r = new Set([P.oid]);
  for (const [j, d] of [[P.A, s], [P.B, P.len - s]])
    if (j.chamber && d < range) {
      r.add(j.oid);
      for (const e of j.pipes) r.add(e.P.oid);
    }
  return r;
}
const hubLights = [];
let pillars = [];
function lightAll() {
  for (const P of sewers) {
    const S = P.S;
    for (const lp of P.lamps) {
      const p = S[lp.k], lat = lp.side * 1.78;
      addLight({ x: p.x + p.rx * lat, y: p.y + 2.3, z: p.z + p.rz * lat, c: LAMP, r0: 2.2, range: 13, reach: reachOf(P, p.s, 13) });
    }
    for (const gr of P.grates) addLight({ x: gr.x, y: gr.y + OPEN_H + 0.3, z: gr.z, sky: 1.0, r0: 1.6, range: 9, reach: reachOf(P, S[gr.k].s, 9) });
    for (const sh of P.shafts) addLight({ x: sh.x, y: sh.y + OPEN_H + 0.5, z: sh.z, sky: 0.18, r0: 1.2, range: 6, reach: reachOf(P, S[sh.k].s, 6) });
  }
  for (const C of J) {
    if (!C.chamber) continue;
    const reach = new Set([C.oid, ...C.pipes.map((e) => e.P.oid)]);
    if (C.hub) {
      // pillars round the pool, clear of the ways in; a lamp on each
      pillars = [];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + Math.PI / 8;
        if (C.mouths.some((m) => angDiff(a, m.ang) < 0.33)) continue;
        pillars.push({ a, x: HUB.x + Math.cos(a) * 7.4, z: HUB.z + Math.sin(a) * 7.4 });
      }
      for (const pl of pillars) {
        const ux = -Math.cos(pl.a), uz = -Math.sin(pl.a);
        const L = { x: pl.x + ux * 0.62, y: HUB.y + 2.9, z: pl.z + uz * 0.62, c: [1.35, 0.92, 0.52], r0: 2.6, range: 15, reach };
        hubLights.push(L);
        addLight(L);
      }
    } else if (C.lit) {
      const r = C.R - 0.55;
      addLight({ x: C.x + Math.cos(C.lampAng) * r, y: C.y + 2.75, z: C.z + Math.sin(C.lampAng) * r, c: [1.4, 0.96, 0.55], r0: 2.4, range: 13, reach });
    }
  }
}

// ---------------------------------------------------------------- lookups
const G = 16, grid = new Map(), cgrid = new Map();
function index() {
  for (const P of sewers) {
    const S = P.S;
    for (let k = 0; k < S.length - 1; k++) {
      const p = S[k], q = S[k + 1], m = R + 1;
      for (let ix = Math.floor((Math.min(p.x, q.x) - m) / G); ix <= Math.floor((Math.max(p.x, q.x) + m) / G); ix++)
        for (let iz = Math.floor((Math.min(p.z, q.z) - m) / G); iz <= Math.floor((Math.max(p.z, q.z) + m) / G); iz++) {
          const key = pk(ix, iz);
          let c = grid.get(key);
          if (!c) grid.set(key, (c = []));
          c.push({ P, k });
        }
    }
  }
  for (const C of J) {
    if (!C.chamber) continue;
    for (let ix = Math.floor((C.x - C.R) / G); ix <= Math.floor((C.x + C.R) / G); ix++)
      for (let iz = Math.floor((C.z - C.R) / G); iz <= Math.floor((C.z + C.R) / G); iz++) {
        const key = pk(ix, iz);
        if (!cgrid.has(key)) cgrid.set(key, []);
        cgrid.get(key).push(C);
      }
  }
}
const NEAR = { P: null, k: 0, t: 0, lat: 0, d: 0, y: 0, p: null };
// the nearest stretch of pipe to (x, z) within maxD of its centre line (null:
// none), at about height y (pipes under each other are kept apart by depth)
function near(x, z, maxD, y = null) {
  const c = grid.get(pk(Math.floor(x / G), Math.floor(z / G)));
  if (!c) return null;
  let bd = maxD, hit = false;
  for (const { P, k } of c) {
    const p = P.S[k], q = P.S[k + 1];
    const dx = q.x - p.x, dz = q.z - p.z, l2 = dx * dx + dz * dz || 1;
    const t = clamp(((x - p.x) * dx + (z - p.z) * dz) / l2, 0, 1);
    const px = p.x + dx * t, pz = p.z + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d > bd) continue;
    const py = p.y + (q.y - p.y) * t;
    if (y !== null && (y < py - 1.6 || y > py + CROWN + 0.6)) continue;
    bd = d;
    hit = true;
    NEAR.P = P; NEAR.k = k; NEAR.t = t; NEAR.d = d;
    NEAR.lat = (x - px) * p.rx + (z - pz) * p.rz;
    NEAR.y = py;
    NEAR.p = t < 0.5 ? p : q;
  }
  return hit ? NEAR : null;
}
// the chamber you're in at (x, z), about height y (null: none)
function chamberAt(x, z, y) {
  const c = cgrid.get(pk(Math.floor(x / G), Math.floor(z / G)));
  if (!c) return null;
  for (const C of c) {
    if (Math.hypot(x - C.x, z - C.z) >= C.R - 0.05) continue;
    if (y < C.y - 2 || y > C.y + C.vault) continue;
    return C;
  }
  return null;
}
// The floor under (x, z) for someone at height y down in the sewers (the
// walkway, the channel's bed, a chamber's floor or the Cistern's pool):
// otherwise null. (Only while you're down here: up in the street, nothing.)
export function sewerFloor(x, z, y) {
  if (!ready || !on) return null;
  const C = chamberAt(x, z, y);
  if (C) return C.hub && Math.hypot(x - C.x, z - C.z) < HUB.pool ? C.y - HUB.poolD : C.y;
  const q = near(x, z, WALK + 0.6, y);
  if (!q) return null;
  return Math.abs(q.lat) < CH ? q.y - CHD : q.y;
}
// Where you are down here (for the HUD): { name, depth, sea } or null.
export function sewerHere(x, z, y) {
  if (!ready) return null;
  const C = chamberAt(x, z, y);
  if (C) return C.hub ? { name: "The Cistern", depth: Math.round(SURF_Y - C.y), sea: true } : { name: "The sewers", depth: Math.max(1, Math.round(landH(C.x, C.z) - C.y)), sea: false };
  const q = near(x, z, WALK + 0.6, y);
  if (!q) return null;
  const p = q.p;
  return { name: "The sewers", sea: p.sea, depth: Math.max(1, Math.round((p.sea ? SURF_Y : p.g) - q.y)) };
}
// What you'd hear here (sound.js): water 0…1 (how loud the channel or the
// pool is), sky 0…1 (how close the nearest grate is: the street comes down it).
const HEAR = { water: 0, sky: 0 };
export function sewerSound(x, z, y) {
  const C = ready ? chamberAt(x, z, y) : null;
  HEAR.water = C ? (C.hub ? 0.95 : 0.5) : near(x, z, WALK + 0.6, y) ? 0.6 + 0.4 * (1 - Math.min(1, Math.abs(NEAR.lat) / WALK)) : 0.4;
  let sky = 0;
  for (let ix = Math.floor(x / 16) - 1; ix <= Math.floor(x / 16) + 1; ix++)
    for (let iz = Math.floor(z / 16) - 1; iz <= Math.floor(z / 16) + 1; iz++)
      for (const L of lgrid.get(pk(ix, iz)) || []) {
        if (!L.sky || Math.abs(L.y - y) > 8) continue;
        sky = Math.max(sky, L.sky * (1 - Math.hypot(L.x - x, L.z - z) / 14));
      }
  HEAR.sky = clamp(sky, 0, 1);
  return HEAR;
}
// The manhole at your feet up in the street (null: none).
export function manholeNear(x, y, z) {
  for (const sh of shafts) if (Math.hypot(sh.x - x, sh.z - z) < 1.25 && Math.abs(y - sh.top) < 1.6) return sh;
  return null;
}
// The ladder up, if you're at the foot of one (null: none).
export function ladderNear(x, y, z) {
  for (const sh of shafts) if (Math.hypot(sh.ladder.x - x, sh.ladder.z - z) < 1.5 && Math.abs(y - sh.y) < 1.5) return sh;
  return null;
}

// ---------------------------------------------------------------- textures
function brickTex() {
  return canvasTex("sewerBrickT", 512, (ctx, S) => {
    ctx.fillStyle = "#4a3b28"; // mortar
    ctx.fillRect(0, 0, S, S);
    const rows = 22, bh = S / rows, bw = bh * 3;
    for (let r = 0; r < rows; r++) {
      const off = r % 2 ? bw / 2 : 0;
      for (let x = -bw; x < S + bw; x += bw) {
        const k = Math.random();
        const cr = 150 + k * 50 + (Math.random() - 0.5) * 30, cg = 108 + k * 34 + (Math.random() - 0.5) * 20, cb = 58 + k * 24;
        ctx.fillStyle = `rgb(${cr | 0},${cg | 0},${cb | 0})`;
        ctx.fillRect(x + off + 1.5, r * bh + 1.5, bw - 3, bh - 3);
        // a soot-dark or pale one here and there
        if (Math.random() < 0.08) {
          ctx.fillStyle = Math.random() < 0.5 ? "rgba(30,22,14,0.45)" : "rgba(230,210,170,0.2)";
          ctx.fillRect(x + off + 1.5, r * bh + 1.5, bw - 3, bh - 3);
        }
      }
    }
    // grime: specks and long damp streaks running down
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = `rgba(${20 + Math.random() * 40},${16 + Math.random() * 30},${8 + Math.random() * 20},${0.05 + Math.random() * 0.12})`;
      ctx.fillRect(Math.random() * S, Math.random() * S, 1 + Math.random() * 3, 1 + Math.random() * 3);
    }
    for (let i = 0; i < 40; i++) {
      const x = Math.random() * S, w = 3 + Math.random() * 14;
      const g = ctx.createLinearGradient(0, 0, 0, S);
      g.addColorStop(0, "rgba(25,20,12,0)");
      g.addColorStop(0.5, `rgba(25,20,12,${0.08 + Math.random() * 0.12})`);
      g.addColorStop(1, "rgba(25,20,12,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, w, S);
    }
  });
}
function stoneTex() {
  return canvasTex("sewerStoneT", 256, (ctx, S) => {
    ctx.fillStyle = "#6f6352";
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 1800; i++) {
      const v = Math.random();
      ctx.fillStyle = `rgba(${70 + v * 80},${62 + v * 70},${48 + v * 55},0.16)`;
      ctx.fillRect(Math.random() * S, Math.random() * S, 2 + Math.random() * 6, 2 + Math.random() * 6);
    }
    // wet patches
    for (let i = 0; i < 14; i++) {
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 30 + Math.random() * 40);
      g.addColorStop(0, "rgba(30,26,18,0.35)");
      g.addColorStop(1, "rgba(30,26,18,0)");
      ctx.save();
      ctx.translate(Math.random() * S, Math.random() * S);
      ctx.fillStyle = g;
      ctx.fillRect(-80, -80, 160, 160);
      ctx.restore();
    }
    ctx.strokeStyle = "rgba(35,30,22,0.8)";
    ctx.lineWidth = 3;
    for (let k = 0; k <= 2; k++) {
      ctx.beginPath(); ctx.moveTo(0, (k * S) / 2); ctx.lineTo(S, (k * S) / 2); ctx.stroke();
    }
    for (let k = 0; k < 2; k++) {
      const x = ((k + 0.5) * S) / 2;
      ctx.beginPath(); ctx.moveTo(x, k ? S / 2 : 0); ctx.lineTo(x, k ? S : S / 2); ctx.stroke();
    }
  });
}
function ironTex() {
  return canvasTex("sewerIronT", 64, (ctx, S) => {
    ctx.fillStyle = "#3a2f27";
    ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 300; i++) {
      ctx.fillStyle = `rgba(${90 + Math.random() * 60},${50 + Math.random() * 30},${20 + Math.random() * 20},0.25)`;
      ctx.fillRect(Math.random() * S, Math.random() * S, 1 + Math.random() * 3, 1 + Math.random() * 3);
    }
  });
}
// (sky-lit textures: pure white pixels are holes the sky shows through —
// the sky shader swaps them for the light outside)
function manholeTex() {
  return canvasTex("sewerManholeT", 256, (ctx, S) => {
    ctx.fillStyle = "#2a241d";
    ctx.fillRect(0, 0, S, S);
    const c = S / 2, r = S * 0.42;
    ctx.fillStyle = "#3b3128";
    ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#1c1712"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = "#ffffff";
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(c + Math.cos(a) * r * 0.62, c + Math.sin(a) * r * 0.62, 3.5, 0, Math.PI * 2); ctx.fill();
    }
    ctx.beginPath(); ctx.arc(c, c, 4, 0, Math.PI * 2); ctx.fill();
  }, true);
}
function grateTex() {
  return canvasTex("sewerGrateT", 256, (ctx, S) => {
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = "#2c241c";
    ctx.fillRect(0, 0, S, 18); ctx.fillRect(0, S - 18, S, 18);
    ctx.fillRect(0, 0, 18, S); ctx.fillRect(S - 18, 0, 18, S);
    for (let x = 18; x < S - 18; x += 26) ctx.fillRect(x + 13, 0, 9, S);
    ctx.fillRect(0, S / 2 - 5, S, 10);
  }, true);
}
function streetCoverTex() {
  return canvasTex("sewerCoverT", 256, (ctx, S) => {
    const c = S / 2, r = S / 2 - 2;
    ctx.fillStyle = "#3d3a36";
    ctx.beginPath(); ctx.arc(c, c, r, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = "#24221f"; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(c, c, r - 6, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 4;
    for (let k = 1; k <= 3; k++) { ctx.beginPath(); ctx.arc(c, c, (r * k) / 4, 0, Math.PI * 2); ctx.stroke(); }
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2;
      ctx.beginPath(); ctx.moveTo(c + Math.cos(a) * r * 0.25, c + Math.sin(a) * r * 0.25); ctx.lineTo(c + Math.cos(a) * r * 0.75, c + Math.sin(a) * r * 0.75); ctx.stroke();
    }
    ctx.fillStyle = "#111";
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      ctx.beginPath(); ctx.arc(c + Math.cos(a) * r * 0.62, c + Math.sin(a) * r * 0.62, 4, 0, Math.PI * 2); ctx.fill();
    }
    ctx.fillStyle = "#77716a";
    ctx.font = "bold 22px Georgia, serif";
    ctx.textAlign = "center";
    ctx.fillText("SEWER", c, c + 8);
  }, true);
}
function signTex(name, text) {
  return canvasTex(name, 512, (ctx, W, H) => {
    ctx.fillStyle = "#1d3f6e";
    ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "#e9e4d6"; ctx.lineWidth = 10;
    ctx.strokeRect(12, 12, W - 24, H - 24);
    ctx.fillStyle = "#e9e4d6";
    ctx.font = "bold 62px Georgia, serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.fillText(text, W / 2, H / 2 + 4);
    // chipped enamel
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = `rgba(40,30,22,${0.4 + Math.random() * 0.4})`;
      ctx.beginPath(); ctx.arc(Math.random() * W, Math.random() < 0.5 ? Math.random() * 24 : H - Math.random() * 24, 2 + Math.random() * 6, 0, Math.PI * 2); ctx.fill();
    }
  }, true, 128);
}


// the broken holes in the walls: four ragged ones in a 2 × 2 atlas. r: 0 is
// the hole (not drawn), g: how broken the brick is round its edge
function holeMaskTex() {
  const R0 = rng(0x40e5);
  return canvasTex("sewerHoleMaskT", 512, (ctx, S) => {
    ctx.fillStyle = "rgb(255,255,0)";
    ctx.fillRect(0, 0, S, S);
    const H = S / 2;
    for (let q = 0; q < 4; q++) {
      const cx = (q % 2) * H + H / 2, cy = (q >> 1) * H + H / 2, n = 26, rad = [];
      for (let i = 0; i < n; i++) rad.push(0.22 + R0() * 0.11 + (i % 3 === 0 ? R0() * 0.04 : 0));
      const shape = (grow, fill) => {
        ctx.fillStyle = fill;
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2, r = (rad[i] + grow * (0.6 + (0.8 * ((i * 7) % 5)) / 5)) * H;
          const x = cx + Math.cos(a) * r, y = cy + Math.sin(a) * r * 0.92;
          i ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.closePath();
        ctx.fill();
      };
      shape(0.075, "rgb(255,150,0)");
      shape(0.035, "rgb(255,60,0)");
      shape(0, "rgb(0,0,0)");
    }
  }, true);
}

// ---------------------------------------------------------------- materials
BABYLON.Effect.ShadersStore.sewerVertexShader = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec4 color;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec2 vUV;
varying vec4 vCol;
varying vec3 vPos;
void main() {
  vec4 wp = world * vec4(position, 1.0);
  vPos = wp.xyz;
  vUV = uv;
  vCol = color;
  gl_Position = viewProjection * wp;
}`;
// baked light: rgb from the lamps, a: how much of the sky outside reaches here
// (skyCol: daylight, or the street lamps' orange at night). holeK: white
// pixels in the texture are holes to the sky
BABYLON.Effect.ShadersStore.sewerFragmentShader = `
precision highp float;
varying vec2 vUV;
varying vec4 vCol;
varying vec3 vPos;
uniform sampler2D map;
uniform vec3 skyCol;
uniform float holeK;
uniform vec3 camPos;
uniform vec3 fogColor;
uniform vec2 fogRange;
void main() {
  vec3 t = texture2D(map, vUV).rgb;
  vec3 light = vCol.rgb + vCol.a * skyCol;
  vec3 c = t * light;
  float hole = smoothstep(0.86, 0.97, min(t.r, min(t.g, t.b))) * holeK;
  c = mix(c, skyCol * 1.5, hole);
  float d = length(camPos - vPos);
  float f = clamp((fogRange.y - d) / max(fogRange.y - fogRange.x, 0.01), 0.0, 1.0);
  gl_FragColor = vec4(mix(fogColor, c, f), 1.0);
}`;
// the brick round a hole knocked in a wall: the mask (uv2) says where the
// hole is (not drawn) and how broken the brick is round it
BABYLON.Effect.ShadersStore.sewerCutVertexShader = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec2 uv2;
attribute vec4 color;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec2 vUV;
varying vec2 vUV2;
varying vec4 vCol;
varying vec3 vPos;
void main() {
  vec4 wp = world * vec4(position, 1.0);
  vPos = wp.xyz;
  vUV = uv;
  vUV2 = uv2;
  vCol = color;
  gl_Position = viewProjection * wp;
}`;
BABYLON.Effect.ShadersStore.sewerCutFragmentShader = `
precision highp float;
varying vec2 vUV;
varying vec2 vUV2;
varying vec4 vCol;
varying vec3 vPos;
uniform sampler2D map;
uniform sampler2D mask;
uniform vec3 skyCol;
uniform vec3 camPos;
uniform vec3 fogColor;
uniform vec2 fogRange;
void main() {
  vec3 m = texture2D(mask, vUV2).rgb;
  if (m.r < 0.5) discard;
  vec3 t = texture2D(map, vUV).rgb;
  t = mix(vec3(0.3, 0.2, 0.13) * (0.55 + 0.45 * t.r), t, m.g);
  vec3 c = t * (vCol.rgb + vCol.a * skyCol);
  float d = length(camPos - vPos);
  float f = clamp((fogRange.y - d) / max(fogRange.y - fogRange.x, 0.01), 0.0, 1.0);
  gl_FragColor = vec4(mix(fogColor, c, f), 1.0);
}`;
// the water in the channels and the pool: flowing on along +v
BABYLON.Effect.ShadersStore.sewerWaterFragmentShader = `
precision highp float;
varying vec2 vUV;
varying vec4 vCol;
varying vec3 vPos;
uniform vec3 skyCol;
uniform float time;
uniform vec3 camPos;
uniform vec3 fogColor;
uniform vec2 fogRange;
void main() {
  vec3 light = vCol.rgb + vCol.a * skyCol;
  vec2 p = vec2(vUV.x, vUV.y - time * 0.9);
  float w1 = sin(p.y * 4.3 + sin(p.x * 7.0 + vUV.y * 0.7) * 1.6);
  float w2 = sin(p.y * 8.7 + 1.7 + sin(p.x * 11.0 - vUV.y * 1.3) * 2.2 - time * 0.7);
  float hl = pow(clamp((w1 + w2) * 0.25 + 0.5, 0.0, 1.0), 5.0);
  vec3 toCam = normalize(camPos - vPos);
  float fres = pow(1.0 - clamp(toCam.y, 0.0, 1.0), 3.0);
  vec3 c = vec3(0.15, 0.13, 0.075) * light * 1.3 + hl * light * 0.5 + fres * light * 0.35;
  float d = length(camPos - vPos);
  float f = clamp((fogRange.y - d) / max(fogRange.y - fogRange.x, 0.01), 0.0, 1.0);
  gl_FragColor = vec4(mix(fogColor, c, f), 1.0);
}`;
// light coming down through a grate: soft, brightest at the top
BABYLON.Effect.ShadersStore.sewerBeamFragmentShader = `
precision highp float;
varying vec2 vUV;
varying vec4 vCol;
varying vec3 vPos;
uniform vec3 skyCol;
uniform float beamK;
uniform float time;
uniform vec3 camPos;
uniform vec2 fogRange;
void main() {
  float a = pow(1.0 - vUV.y, 1.5) * smoothstep(0.0, 0.4, vUV.x) * smoothstep(1.0, 0.6, vUV.x);
  float dust = 0.75 + 0.25 * sin(vPos.y * 9.0 + time * 0.8 + vPos.x * 5.0) * sin(vPos.z * 7.0 - time * 0.5);
  float d = length(camPos - vPos);
  float f = clamp((fogRange.y - d) / max(fogRange.y - fogRange.x, 0.01), 0.0, 1.0);
  gl_FragColor = vec4(skyCol, a * dust * beamK * 0.32 * f);
}`;
let M = null;
const sewerMats = [];
function shaderMat(name, frag, tex, o = {}) {
  const cut = o.vertex === "sewerCut";
  const m = new BABYLON.ShaderMaterial(name, scene, { vertex: o.vertex || "sewer", fragment: frag }, {
    attributes: cut ? ["position", "uv", "uv2", "color"] : ["position", "uv", "color"],
    uniforms: ["world", "viewProjection", "skyCol", "holeK", "camPos", "fogColor", "fogRange", "time", "beamK"],
    samplers: tex ? (o.mask ? ["map", "mask"] : ["map"]) : [],
    needAlphaBlending: !!o.add,
  });
  if (tex) m.setTexture("map", tex);
  if (o.mask) m.setTexture("mask", o.mask);
  m.setFloat("holeK", o.hole ? 1 : 0);
  m.setFloat("time", 0);
  m.setFloat("beamK", 1);
  m.setColor3("skyCol", new C3(1, 1, 1));
  m.backFaceCulling = false;
  if (o.add) {
    m.alphaMode = BABYLON.Engine.ALPHA_ADD;
    m.disableDepthWrite = true;
  }
  m.onBindObservable.add(() => {
    const c = scene.activeCamera, e = m.getEffect();
    if (!c || !e) return;
    e.setVector3("camPos", c.globalPosition);
    e.setColor3("fogColor", scene.fogColor);
    e.setFloat2("fogRange", scene.fogStart, scene.fogEnd);
  });
  sewerMats.push(m);
  return m;
}
function initMats() {
  const bulb = new BABYLON.StandardMaterial("sewerBulbM", scene);
  bulb.disableLighting = true;
  bulb.emissiveColor = new C3(1, 0.8, 0.5);
  const bt = brickTex();
  M = {
    brick: shaderMat("sewerBrickM", "sewer", bt),
    cut: shaderMat("sewerCutM", "sewerCut", bt, { vertex: "sewerCut", mask: holeMaskTex() }),
    stone: shaderMat("sewerStoneM", "sewer", stoneTex()),
    iron: shaderMat("sewerIronM", "sewer", ironTex()),
    cover: shaderMat("sewerManholeM", "sewer", manholeTex(), { hole: true }),
    grate: shaderMat("sewerGrateM", "sewer", grateTex(), { hole: true }),
    water: shaderMat("sewerWaterM", "sewerWater", null),
    beam: shaderMat("sewerBeamM", "sewerBeam", null, { add: true }),
    bulb,
    signs: new Map(),
  };
}
const signMat = (text) => {
  if (!M.signs.has(text)) M.signs.set(text, shaderMat("sewerSign_" + text, "sewer", signTex("sewerSignT_" + text, text)));
  return M.signs.get(text);
};

// ---------------------------------------------------------------- mesh building
// A geometry under construction: world-space positions, normals (for the
// light bake), uvs, and whose surface each vertex is (OWN: a pipe's or a
// chamber's, for the bake); colours are baked when it's turned into a mesh.
let OWN = 0;
function geo(cut = false) {
  return { pos: [], nrm: [], uv: [], idx: [], own: [], uv2: cut ? [] : null };
}
function vtx(g, x, y, z, nx, ny, nz, u, v, u2 = 0, v2 = 0) {
  g.pos.push(x, y, z);
  g.nrm.push(nx, ny, nz);
  g.uv.push(u, v);
  g.own.push(OWN);
  if (g.uv2) g.uv2.push(u2, v2);
  return g.pos.length / 3 - 1;
}
function tri(g, a, b, c) {
  g.idx.push(a, b, c);
}
// a flat quad a-b-c-d (world points [x, y, z]) facing n, uvs [[u, v] × 4]
function quad(g, a, b, c, d, n, uv) {
  const i = vtx(g, a[0], a[1], a[2], n[0], n[1], n[2], uv[0][0], uv[0][1]);
  vtx(g, b[0], b[1], b[2], n[0], n[1], n[2], uv[1][0], uv[1][1]);
  vtx(g, c[0], c[1], c[2], n[0], n[1], n[2], uv[2][0], uv[2][1]);
  vtx(g, d[0], d[1], d[2], n[0], n[1], n[2], uv[3][0], uv[3][1]);
  tri(g, i, i + 1, i + 2);
  tri(g, i, i + 2, i + 3);
}
// an axis-aligned box in a local frame F (origin ox, oy, oz; right r; along t),
// spanning local [l0, l1] across, [h0, h1] up, [a0, a1] along: its six faces
// (skip: the index of one to leave out)
function boxF(g, F, l0, l1, h0, h1, a0, a1, us = 1, skip = -1) {
  const P = (l, h, a) => [F.x + F.rx * l + F.tx * a, F.y + h, F.z + F.rz * l + F.tz * a];
  const faces = [
    [P(l1, h0, a0), P(l1, h0, a1), P(l1, h1, a1), P(l1, h1, a0), [F.rx, 0, F.rz], a1 - a0, h1 - h0],
    [P(l0, h0, a1), P(l0, h0, a0), P(l0, h1, a0), P(l0, h1, a1), [-F.rx, 0, -F.rz], a1 - a0, h1 - h0],
    [P(l0, h1, a0), P(l1, h1, a0), P(l1, h1, a1), P(l0, h1, a1), [0, 1, 0], l1 - l0, a1 - a0],
    [P(l0, h0, a1), P(l1, h0, a1), P(l1, h0, a0), P(l0, h0, a0), [0, -1, 0], l1 - l0, a1 - a0],
    [P(l1, h0, a1), P(l0, h0, a1), P(l0, h1, a1), P(l1, h1, a1), [F.tx, 0, F.tz], l1 - l0, h1 - h0],
    [P(l0, h0, a0), P(l1, h0, a0), P(l1, h1, a0), P(l0, h1, a0), [-F.tx, 0, -F.tz], l1 - l0, h1 - h0],
  ];
  faces.forEach(([a, b, c, d, n, w, h], i) => {
    if (i !== skip) quad(g, a, b, c, d, n, [[0, 0], [w / us, 0], [w / us, h / us], [0, h / us]]);
  });
}
// lights: { x, y, z, c: [r, g, b] (lamps) or sky: k (a grate), r0, range, reach }
const AMB = [0.045, 0.038, 0.029];
const smooth01 = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
function bake(g) {
  const n = g.pos.length / 3, col = new Float32Array(n * 4);
  let lastKey = null, near = [];
  for (let i = 0; i < n; i++) {
    const x = g.pos[i * 3], y = g.pos[i * 3 + 1], z = g.pos[i * 3 + 2];
    const nx = g.nrm[i * 3], ny = g.nrm[i * 3 + 1], nz = g.nrm[i * 3 + 2], own = g.own[i];
    const cx = Math.floor(x / 16), cz = Math.floor(z / 16), key = pk(cx, cz);
    if (key !== lastKey) {
      lastKey = key;
      near = [];
      for (let dx = -1; dx <= 1; dx++)
        for (let dz = -1; dz <= 1; dz++) {
          const c = lgrid.get(pk(cx + dx, cz + dz));
          if (c) for (const L of c) near.push(L);
        }
    }
    let r = AMB[0], gg = AMB[1], b = AMB[2], a = 0;
    for (const L of near) {
      if (!L.reach.has(own)) continue;
      const dx = L.x - x, dy = L.y - y, dz = L.z - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > L.range * L.range) continue;
      const d = Math.sqrt(d2) || 0.001;
      const fall = (1 / (1 + d2 / (L.r0 * L.r0))) * (1 - smooth01((d - L.range * 0.55) / (L.range * 0.45)));
      const facing = 0.3 + 0.7 * Math.max(0, (dx * nx + dy * ny + dz * nz) / d);
      const k = fall * facing;
      if (L.sky) a += k * L.sky;
      else { r += k * L.c[0]; gg += k * L.c[1]; b += k * L.c[2]; }
    }
    col[i * 4] = r; col[i * 4 + 1] = gg; col[i * 4 + 2] = b; col[i * 4 + 3] = Math.min(a, 2.5);
  }
  return col;
}
// The meshes are cut into CELL × CELL m cells (one mesh per material per
// cell); only the cells round you are switched on. A cell's meshes are only
// made the first time you come near it (its geometry's ready from the start).
const CELL = 64;
const buckets = new Map();
const ck = (ix, iz) => (ix + 1000) * 4096 + (iz + 1000);
function bucketAt(x, z) {
  const ix = Math.floor(x / CELL), iz = Math.floor(z / CELL), key = ck(ix, iz);
  let b = buckets.get(key);
  if (!b) buckets.set(key, (b = { key, ix, iz, geos: {}, meshes: [] }));
  return b;
}
const gOf = (b, mat) => b.geos[mat] || (b.geos[mat] = geo(mat === "cut"));
const gAt = (x, z, mat) => gOf(bucketAt(x, z), mat);
const meshes = [], solids = [];
let flushMax = 0; // (ms: the longest a cell took to make, for tests)
function flushBucket(b) {
  if (b.flushed) return;
  b.flushed = true;
  const t0 = performance.now();
  for (const name in b.geos) {
    const g = b.geos[name];
    if (!g.idx.length) continue;
    const mat = name.startsWith("sign:") ? signMat(name.slice(5)) : M[name];
    const m = new BABYLON.Mesh(`sewer_${b.ix}_${b.iz}_${name}`, scene);
    const vd = new BABYLON.VertexData();
    vd.positions = g.pos;
    vd.normals = g.nrm;
    vd.uvs = g.uv;
    if (g.uv2) vd.uvs2 = g.uv2;
    vd.indices = g.idx;
    if (name !== "bulb") vd.colors = bake(g);
    vd.applyToMesh(m);
    m.material = mat;
    m.layerMask = SEWER_MASK;
    m.isPickable = false;
    m.freezeWorldMatrix();
    m.setEnabled(false);
    if (name === "bulb") glow.addIncludedOnlyMesh(m);
    b.meshes.push(m);
    meshes.push(m);
  }
  b.geos = null; // (it's on the GPU now)
  flushMax = Math.max(flushMax, performance.now() - t0);
}
// (the geometry kept compact until then)
function packBucket(b) {
  for (const name in b.geos) {
    const g = b.geos[name];
    g.pos = new Float32Array(g.pos);
    g.nrm = new Float32Array(g.nrm);
    g.uv = new Float32Array(g.uv);
    if (g.uv2) g.uv2 = new Float32Array(g.uv2);
    g.idx = new Uint32Array(g.idx);
    g.own = new Int32Array(g.own);
  }
}

// ---------------------------------------------------------------- the barrels
// The cross-section, from the right walkway's edge round over the crown to
// the left's: angles of the barrel's arc (0 = level with its centre, on the
// right). The crown panel (between the OPEN knots) is left out over shafts
// and grates; three panels low on one side, where a hole's knocked through.
const A0 = -Math.asin(YC / R), AO = Math.acos(OPEN / R);
const ARC = [];
for (let i = 0; i <= 6; i++) ARC.push(A0 + ((AO - A0) * i) / 6);
for (let i = 1; i <= 3; i++) ARC.push(AO + ((Math.PI - 2 * AO) * i) / 3);
for (let i = 1; i <= 6; i++) ARC.push(Math.PI - AO + ((Math.PI - A0 - (Math.PI - AO)) * i) / 6);
const CROWN_SEG = [6, 7, 8]; // the arc segments in the crown panel
const HOLE_J = [1, 2, 3];    // ...and low on the right (on the left: 14 - j)
const arcLat = ARC.map((a) => R * Math.cos(a)), arcH = ARC.map((a) => YC + R * Math.sin(a));
const arcU = [0];
for (let i = 1; i < ARC.length; i++) arcU.push(arcU[i - 1] + (R * (ARC[i] - ARC[i - 1])) / BRICK_U);
// profiles across a pipe: [lat, height, normal across, normal up, texture coordinate across]
const BARREL = ARC.map((a, i) => [arcLat[i], arcH[i], -Math.cos(a), -Math.sin(a), arcU[i]]);
const WW = WALK + 0.03;
const WALK_R = [[CH, 0, 0, 1, 0], [WW, 0, 0, 1, (WW - CH) / 1.3]];
const WALK_L = [[-WW, 0, 0, 1, 0], [-CH, 0, 0, 1, (WW - CH) / 1.3]];
const KERB_R = [[CH, -CHD, -1, 0, 0], [CH, 0, -1, 0, CHD / BRICK_U]];
const KERB_L = [[-CH, 0, 1, 0, 0], [-CH, -CHD, 1, 0, CHD / BRICK_U]];
const BED = [[-CH, -CHD, 0, 1, 0], [CH, -CHD, 0, 1, (2 * CH) / 1.3]];
const FLOW = [[-CH, WATER, 0, 1, -CH], [CH, WATER, 0, 1, CH]];
// a profile swept along samples k0..k1 (rings shared between segments); sv:
// metres a texture repeat along; alongU: the texture's u runs along the pipe
function ribbon(g, S, k0, k1, prof, sv, alongU, skip) {
  const base = g.pos.length / 3, m = prof.length;
  for (let k = k0; k <= k1; k++) {
    const p = S[k], a = p.s / sv;
    for (const [lat, h, nl, nh, c] of prof) vtx(g, p.x + p.rx * lat, p.y + h, p.z + p.rz * lat, p.rx * nl, nh, p.rz * nl, alongU ? a : c, alongU ? c : a);
  }
  for (let k = k0; k < k1; k++)
    for (let j = 0; j < m - 1; j++) {
      if (skip && skip(k, j)) continue;
      const i = base + (k - k0) * m + j;
      tri(g, i, i + 1, i + m + 1);
      tri(g, i, i + m + 1, i + m);
    }
}
function buildPipe(P) {
  OWN = P.oid;
  const S = P.S, n = S.length - 1;
  const opening = new Set([...P.grates.map((g) => g.k), ...P.shafts.map((s) => s.k)]);
  const holeAt = new Map();
  for (const h of P.holes) for (let i = 0; i < h.n; i++) holeAt.set(h.k + i, h.side);
  const skipArc = (k, j) => (opening.has(k) && CROWN_SEG.includes(j)) || (holeAt.has(k) && HOLE_J.includes(holeAt.get(k) > 0 ? j : 14 - j));
  const mid = (k) => bucketAt((S[k].x + S[k + 1].x) / 2, (S[k].z + S[k + 1].z) / 2);
  // the barrel and its floor, a run of segments per cell
  for (let k0 = 0; k0 < n; ) {
    const b = mid(k0);
    let k1 = k0 + 1;
    while (k1 < n && mid(k1) === b) k1++;
    ribbon(gOf(b, "brick"), S, k0, k1, BARREL, BRICK_V, true, skipArc);
    ribbon(gOf(b, "stone"), S, k0, k1, WALK_R, 1.3, false);
    ribbon(gOf(b, "stone"), S, k0, k1, WALK_L, 1.3, false);
    ribbon(gOf(b, "brick"), S, k0, k1, KERB_R, BRICK_V, false);
    ribbon(gOf(b, "brick"), S, k0, k1, KERB_L, BRICK_V, false);
    ribbon(gOf(b, "stone"), S, k0, k1, BED, 1.3, false);
    ribbon(gOf(b, "water"), S, k0, k1, FLOW, 1, false);
    k0 = k1;
  }
  // walls and crown: solids, two segments to a piece where it's straight
  // enough (walls stop at the walkway's edge; the crown low enough that a
  // jump can't take you up into it)
  for (let k = 0; k < n; ) {
    let k2 = Math.min(n, k + 2);
    if (k2 - k === 2 && angDiff(Math.atan2(S[k].tz, S[k].tx), Math.atan2(S[k2].tz, S[k2].tx)) > 0.12) k2 = k + 1;
    const p = S[k], q = S[k2];
    let cy = Infinity, cyt = -Infinity;
    for (let i = k; i <= k2; i++) { cy = Math.min(cy, S[i].y); cyt = Math.max(cyt, S[i].y); }
    const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1;
    const cx = (p.x + q.x) / 2, cz = (p.z + q.z) / 2, yaw = Math.atan2(dx, dz), half = l / 2 + 0.06, rx = dz / l, rz = -dx / l;
    for (const sd of [-1, 1]) solids.push(addSolidR(cx + rx * sd * (WALK + 0.5), cz + rz * sd * (WALK + 0.5), yaw, 0.5, half, cy - 1, cyt + CROWN));
    solids.push(addSolidR(cx, cz, yaw, WALK, half, cy + 3.05, cyt + CROWN + 0.6));
    k = k2;
  }
  const ring = (k, lat, h) => {
    const p = S[k];
    return [p.x + p.rx * lat, p.y + h, p.z + p.rz * lat];
  };
  // a dead end: a brick wall across the barrel (and a solid behind it)
  const cap = (k, dir) => {
    const p = S[k], brick = gAt(p.x, p.z, "brick"), c = ring(k, 0, YC), nrm = [p.tx * dir, 0, p.tz * dir];
    const ci = vtx(brick, c[0], c[1], c[2], nrm[0], 0, nrm[2], 0, YC / BRICK_U);
    for (let j = 0; j < ARC.length; j++) {
      const w = ring(k, arcLat[j], arcH[j]);
      vtx(brick, w[0], w[1], w[2], nrm[0], 0, nrm[2], arcLat[j] / BRICK_U, arcH[j] / BRICK_U);
    }
    const wl = ring(k, -WALK, -CHD), wr = ring(k, WALK, -CHD);
    vtx(brick, wl[0], wl[1], wl[2], nrm[0], 0, nrm[2], -WALK / BRICK_U, -CHD / BRICK_U);
    vtx(brick, wr[0], wr[1], wr[2], nrm[0], 0, nrm[2], WALK / BRICK_U, -CHD / BRICK_U);
    for (let j = 0; j < ARC.length - 1; j++) tri(brick, ci, ci + 1 + j, ci + 2 + j);
    tri(brick, ci, ci + ARC.length, ci + ARC.length + 1);
    tri(brick, ci, ci + 1 + ARC.length + 1, ci + 1);
    tri(brick, ci + ARC.length, ci + ARC.length + 2, ci + ARC.length + 1);
    solids.push(addSolidR(p.x - p.tx * dir * 0.5, p.z - p.tz * dir * 0.5, Math.atan2(p.tx, p.tz), R + 0.4, 0.5, p.y - 1, p.y + CROWN + 0.5));
  };
  if (!P.A.chamber) cap(0, 1);
  if (!P.B.chamber) cap(n, -1);
  // the shafts up to the manholes: brick walls from the opening to the
  // street, a ladder down to the walkway, the cover's underside on top
  for (const sh of P.shafts) {
    const p = S[sh.k], q = S[sh.k + 1];
    const brick = gAt(sh.x, sh.z, "brick"), iron = gAt(sh.x, sh.z, "iron"), cover = gAt(sh.x, sh.z, "cover");
    const h0 = OPEN_H, top = sh.top - 0.12, step = Math.hypot(q.x - p.x, q.z - p.z);
    const lo = (k, l) => [S[k].x + S[k].rx * l, S[k].y + h0 - 0.05, S[k].z + S[k].rz * l];
    const hi = (k, l) => [S[k].x + S[k].rx * l, top, S[k].z + S[k].rz * l];
    const hv = (top - (p.y + h0)) / BRICK_V;
    quad(brick, lo(sh.k, OPEN), lo(sh.k + 1, OPEN), hi(sh.k + 1, OPEN), hi(sh.k, OPEN), [-p.rx, 0, -p.rz], [[0, 0], [step / BRICK_U, 0], [step / BRICK_U, hv], [0, hv]]);
    quad(brick, lo(sh.k + 1, -OPEN), lo(sh.k, -OPEN), hi(sh.k, -OPEN), hi(sh.k + 1, -OPEN), [p.rx, 0, p.rz], [[0, 0], [step / BRICK_U, 0], [step / BRICK_U, hv], [0, hv]]);
    quad(brick, lo(sh.k, -OPEN), lo(sh.k, OPEN), hi(sh.k, OPEN), hi(sh.k, -OPEN), [p.tx, 0, p.tz], [[0, 0], [(2 * OPEN) / BRICK_U, 0], [(2 * OPEN) / BRICK_U, hv], [0, hv]]);
    quad(brick, lo(sh.k + 1, OPEN), lo(sh.k + 1, -OPEN), hi(sh.k + 1, -OPEN), hi(sh.k + 1, OPEN), [-q.tx, 0, -q.tz], [[0, 0], [(2 * OPEN) / BRICK_U, 0], [(2 * OPEN) / BRICK_U, hv], [0, hv]]);
    // the cover from below (its holes show the sky)
    const ext = step / 2 / (2 * OPEN); // (the round cover in the middle of the 1.4 × 2 m top)
    quad(cover, hi(sh.k, -OPEN), hi(sh.k, OPEN), hi(sh.k + 1, OPEN), hi(sh.k + 1, -OPEN), [0, -1, 0], [[0, 0.5 - ext], [1, 0.5 - ext], [1, 0.5 + ext], [0, 0.5 + ext]]);
    // the ladder: two rails and rungs, from the walkway to the top
    const F = { x: sh.ladder.x, y: sh.y, z: sh.ladder.z, rx: (p.rx + q.rx) / 2, rz: (p.rz + q.rz) / 2, tx: (p.tx + q.tx) / 2, tz: (p.tz + q.tz) / 2 };
    const H = top - sh.y;
    for (const a of [-0.24, 0.24]) boxF(iron, F, -0.03, 0.03, 0, H, a - 0.025, a + 0.025, 0.3);
    for (let h = 0.3; h < H - 0.1; h += 0.3) boxF(iron, F, -0.02, 0.02, h - 0.02, h + 0.02, -0.24, 0.24, 0.3);
    for (let h = 0.6; h < OPEN_H; h += 1.4) boxF(iron, F, 0.03, 0.12, h - 0.03, h + 0.03, -0.26, 0.26, 0.3); // (stays to the shaft)
  }
  // grates: a short shaft up to a grating with the sky above, and the light
  // falling through it
  for (const gr of P.grates) {
    const p = S[gr.k], q = S[gr.k + 1];
    const brick = gAt(gr.x, gr.z, "brick"), grate = gAt(gr.x, gr.z, "grate"), beam = gAt(gr.x, gr.z, "beam");
    const h0 = OPEN_H, top = p.y + h0 + 1.3, step = Math.hypot(q.x - p.x, q.z - p.z);
    const lo = (k, l) => [S[k].x + S[k].rx * l, S[k].y + h0 - 0.05, S[k].z + S[k].rz * l];
    const hi = (k, l) => [S[k].x + S[k].rx * l, top, S[k].z + S[k].rz * l];
    const hv = 1.35 / BRICK_V;
    quad(brick, lo(gr.k, OPEN), lo(gr.k + 1, OPEN), hi(gr.k + 1, OPEN), hi(gr.k, OPEN), [-p.rx, 0, -p.rz], [[0, 0], [step / BRICK_U, 0], [step / BRICK_U, hv], [0, hv]]);
    quad(brick, lo(gr.k + 1, -OPEN), lo(gr.k, -OPEN), hi(gr.k, -OPEN), hi(gr.k + 1, -OPEN), [p.rx, 0, p.rz], [[0, 0], [step / BRICK_U, 0], [step / BRICK_U, hv], [0, hv]]);
    quad(brick, lo(gr.k, -OPEN), lo(gr.k, OPEN), hi(gr.k, OPEN), hi(gr.k, -OPEN), [p.tx, 0, p.tz], [[0, 0], [(2 * OPEN) / BRICK_U, 0], [(2 * OPEN) / BRICK_U, hv], [0, hv]]);
    quad(brick, lo(gr.k + 1, OPEN), lo(gr.k + 1, -OPEN), hi(gr.k + 1, -OPEN), hi(gr.k + 1, OPEN), [-q.tx, 0, -q.tz], [[0, 0], [(2 * OPEN) / BRICK_U, 0], [(2 * OPEN) / BRICK_U, hv], [0, hv]]);
    quad(grate, hi(gr.k, -OPEN), hi(gr.k, OPEN), hi(gr.k + 1, OPEN), hi(gr.k + 1, -OPEN), [0, -1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    // the light: two crossed sheets, flaring a little toward the floor
    const cx = gr.x, cz = gr.z, tx = (p.tx + q.tx) / 2, tz = (p.tz + q.tz) / 2, rx = tz, rz = -tx;
    const yt = top - 0.05, yb = gr.y - 0.2;
    for (const [ax, az, w0, w1] of [[rx, rz, OPEN, 1.25], [tx, tz, step / 2, 1.5]]) {
      quad(beam, [cx - ax * w0, yt, cz - az * w0], [cx + ax * w0, yt, cz + az * w0], [cx + ax * w1, yb, cz + az * w1], [cx - ax * w1, yb, cz - az * w1], [0, 0, 0], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    }
  }
  // lamps: a bracket out from the wall, a caged bulb
  for (const lp of P.lamps) {
    const p = S[lp.k], iron = gAt(p.x, p.z, "iron"), bulb = gAt(p.x, p.z, "bulb");
    const F = { x: p.x, y: p.y, z: p.z, rx: p.rx * lp.side, rz: p.rz * lp.side, tx: p.tx * lp.side, tz: p.tz * lp.side };
    boxF(iron, F, 1.86, 2.02, 2.42, 2.5, -0.04, 0.04, 0.3);
    boxF(iron, F, 1.7, 1.86, 2.44, 2.5, -0.09, 0.09, 0.3);
    boxF(bulb, F, 1.72, 1.84, 2.22, 2.42, -0.06, 0.06, 0.3);
    for (const a of [-0.075, 0.075]) boxF(iron, F, 1.69, 1.71, 2.18, 2.44, a - 0.01, a + 0.01, 0.3);
  }
  // the holes: the wall's panels there drawn round a ragged hole, a dark
  // cavity in the earth behind it, fallen bricks on the walkway below
  const hy = (i) => (arcH[i] - arcH[1]) / (arcH[4] - arcH[1]);
  for (const h of P.holes) {
    const k = h.k, e = h.k + h.n, sd = h.side, s0 = S[k].s, s1 = S[e].s;
    const mx = (S[k].x + S[e].x) / 2, mz = (S[k].z + S[e].z) / 2;
    const cut = gAt(mx, mz, "cut"), brick = gAt(mx, mz, "brick"), stone = gAt(mx, mz, "stone");
    const qa = (h.q % 2) * 0.5, qb = (h.q >> 1) * 0.5;
    for (let kk = k; kk < e; kk++)
      for (const jr of HOLE_J) {
        const j = sd > 0 ? jr : 14 - jr, base = cut.pos.length / 3;
        for (const [kq, i] of [[kk, j], [kk, j + 1], [kk + 1, j + 1], [kk + 1, j]]) {
          const p = S[kq], a = ARC[i], ri = sd > 0 ? i : 15 - i;
          vtx(cut, p.x + p.rx * arcLat[i], p.y + arcH[i], p.z + p.rz * arcLat[i], -p.rx * Math.cos(a), -Math.sin(a), -p.rz * Math.cos(a),
            p.s / BRICK_V, arcU[i], qa + 0.5 * ((p.s - s0) / (s1 - s0 || 1)), qb + 0.5 * hy(ri));
        }
        tri(cut, base, base + 1, base + 2);
        tri(cut, base, base + 2, base + 3);
      }
    const p = S[k], dy = S[e].y - p.y;
    const F = { x: p.x, y: Math.min(p.y, S[e].y), z: p.z, rx: p.rx * sd, rz: p.rz * sd, tx: p.tx, tz: p.tz };
    const v0 = stone.nrm.length;
    boxF(stone, F, R, R + 1.1, 0.35, 2.95 + Math.abs(dy), -0.1, s1 - s0 + 0.1, 1.3, 1);
    for (let i = v0; i < stone.nrm.length; i++) stone.nrm[i] = -stone.nrm[i]; // (lit from the sewer side: inward)
    const nr = 3 + Math.floor(h.rubble * 5);
    for (let i = 0; i < nr; i++) {
      const f = (i + 0.5 + (rand() - 0.5) * 0.6) / nr, a = s0 + (s1 - s0) * f, kk = Math.min(e - 1, k + Math.floor((a - s0) / ((s1 - s0) / h.n))), u = (a - S[kk].s) / (S[kk + 1].s - S[kk].s || 1);
      const q0 = S[kk], q1 = S[kk + 1], lat = sd * (0.8 + rand() * 0.75), th = rand() * Math.PI;
      const ox = q0.x + (q1.x - q0.x) * u + q0.rx * lat, oz = q0.z + (q1.z - q0.z) * u + q0.rz * lat, oy = q0.y + (q1.y - q0.y) * u;
      const c = Math.cos(th), s = Math.sin(th);
      const F2 = { x: ox, y: oy, z: oz, rx: q0.rx * c + q0.tx * s, rz: q0.rz * c + q0.tz * s, tx: q0.tx * c - q0.rx * s, tz: q0.tz * c - q0.rz * s };
      const up = i % 3 === 2 ? 0.065 : 0; // (one on another, now and then)
      boxF(brick, F2, -0.11, 0.11, up, up + 0.065, -0.055, 0.055, BRICK_U);
    }
  }
}

// ---------------------------------------------------------------- the chambers
// Round, brick, domed, a pipe coming in at each mouth. The Cistern is the
// big one: a pool in the middle, pillars round it with lamps, an enamel sign
// over each mouth saying where it goes. The small ones have a drain in the
// floor and (most of them) a lamp on the wall.
function buildChamber(C) {
  OWN = C.oid;
  const b = bucketAt(C.x, C.z);
  const brick = gOf(b, "brick"), stone = gOf(b, "stone"), water = gOf(b, "water"), iron = gOf(b, "iron"), bulb = gOf(b, "bulb");
  const hub = C.hub, N = hub ? 144 : 64, y0 = C.y, RR = C.R, WALLH = C.wall, VAULT = C.vault;
  const P = (r, a, h) => [C.x + Math.cos(a) * r, y0 + h, C.z + Math.sin(a) * r];
  // which mouth (if any) the angle a is in (its edges too), and how far across it
  const mouthLat = (a) => {
    for (const m of C.mouths) {
      const lat = RR * Math.sin(a - m.ang);
      if (Math.cos(a - m.ang) > 0 && Math.abs(lat) < R + 1e-4) return clamp(lat, -R, R);
    }
    return null;
  };
  const fu = (a, r) => [Math.cos(a) * r / 1.3, Math.sin(a) * r / 1.3];
  // the columns round the wall: even ones, but in each mouth closer ones with
  // their edges right at its edges (so the wall meets the barrel all round)
  const angs = [];
  for (let i = 0; i < N; i++) {
    const a = (i / N) * Math.PI * 2;
    if (mouthLat(a) === null) angs.push(a);
  }
  for (const m of C.mouths) for (let i = 0; i <= 16; i++) angs.push(m.ang + Math.asin((R * (i / 8 - 1)) / RR));
  const norm = (a) => ((a % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const cols = angs.map(norm).sort((a, b) => a - b).filter((a, i, A) => i === 0 || a - A[i - 1] > 1e-5);
  for (let i = 0; i < cols.length; i++) {
    const a0 = cols[i], a1 = i + 1 < cols.length ? cols[i + 1] : cols[0] + Math.PI * 2;
    const u0 = (a0 * RR) / BRICK_U, u1 = (a1 * RR) / BRICK_U;
    if (hub) {
      // the floor ring; the pool: a kerb round it, its brick side down to the bed, the water
      const pr = HUB.pool, kh = 0.22;
      quad(stone, P(pr + 0.3, a0, 0.003), P(RR, a0, 0.003), P(RR, a1, 0.003), P(pr + 0.3, a1, 0.003), [0, 1, 0], [fu(a0, pr), fu(a0, RR), fu(a1, RR), fu(a1, pr)]);
      quad(stone, P(pr, a0, kh), P(pr + 0.3, a0, kh), P(pr + 0.3, a1, kh), P(pr, a1, kh), [0, 1, 0], [[u0 * 0.4, 0], [u0 * 0.4, 0.25], [u1 * 0.4, 0.25], [u1 * 0.4, 0]]);
      quad(stone, P(pr + 0.3, a0, 0), P(pr + 0.3, a0, kh), P(pr + 0.3, a1, kh), P(pr + 0.3, a1, 0), [Math.cos(a0), 0, Math.sin(a0)], [[u0 * 0.4, 0], [u0 * 0.4, 0.2], [u1 * 0.4, 0.2], [u1 * 0.4, 0]]);
      quad(brick, P(pr, a0, -HUB.poolD), P(pr, a0, kh), P(pr, a1, kh), P(pr, a1, -HUB.poolD), [-Math.cos(a0), 0, -Math.sin(a0)], [[u0 * 0.4, 0], [u0 * 0.4, (kh + HUB.poolD) / BRICK_V], [u1 * 0.4, (kh + HUB.poolD) / BRICK_V], [u1 * 0.4, 0]]);
      quad(stone, [C.x, y0 - HUB.poolD, C.z], P(pr, a0, -HUB.poolD), P(pr, a1, -HUB.poolD), [C.x, y0 - HUB.poolD, C.z], [0, 1, 0], [[0, 0], [Math.cos(a0) * 3, Math.sin(a0) * 3], [Math.cos(a1) * 3, Math.sin(a1) * 3], [0, 0]]);
      // (flat uvs: the pool's water drifts slowly one way)
      const wu = (a, r) => [Math.cos(a) * r * 0.35, Math.sin(a) * r * 0.35];
      quad(water, [C.x, y0 - 0.32, C.z], P(pr, a0, -0.32), P(pr, a1, -0.32), [C.x, y0 - 0.32, C.z], [0, 1, 0], [wu(0, 0), wu(a0, pr), wu(a1, pr), wu(0, 0)]);
    } else {
      // (a little over the walkways of the barrels' ends, standing in from the wall)
      quad(stone, [C.x, y0 + 0.012, C.z], P(RR, a0, 0.012), P(RR, a1, 0.012), [C.x, y0 + 0.012, C.z], [0, 1, 0], [[0, 0], fu(a0, RR), fu(a1, RR), [0, 0]]);
    }
    // the wall: whole, or (in a mouth) only round the barrel coming in —
    // above its arc, and (out past the walkway) below its springing
    const la0 = mouthLat(a0), la1 = mouthLat(a1);
    const wn = [-Math.cos(a0), 0, -Math.sin(a0)];
    const wallQ = (b0, b1, t0, t1) => quad(brick, P(RR, a0, b0), P(RR, a0, t0), P(RR, a1, t1), P(RR, a1, b1), wn, [[u0, b0 / BRICK_V], [u0, t0 / BRICK_V], [u1, t1 / BRICK_V], [u1, b1 / BRICK_V]]);
    const inMouth = la0 !== null && la1 !== null && mouthLat((a0 + a1) / 2) !== null; // (not a bit of wall between two)
    if (!inMouth) wallQ(0, 0, WALLH, WALLH);
    else {
      const up = (l) => YC + Math.sqrt(Math.max(0, R * R - l * l)) - 0.01;
      const dn = (l) => (Math.abs(l) > WALK ? YC - Math.sqrt(Math.max(0, R * R - l * l)) + 0.01 : 0);
      wallQ(up(la0), up(la1), WALLH, WALLH);
      if (Math.max(dn(la0), dn(la1)) > 0.01) wallQ(0, 0, dn(la0), dn(la1));
    }
    // the vault
    const RINGS = hub ? 9 : 6, rl = (RR * Math.PI) / 2 / RINGS;
    for (let j = 0; j < RINGS; j++) {
      const t0 = (j / RINGS) * (Math.PI / 2), t1 = ((j + 1) / RINGS) * (Math.PI / 2);
      const r0 = RR * Math.cos(t0), r1 = RR * Math.cos(t1), h0 = WALLH + (VAULT - WALLH) * Math.sin(t0), h1 = WALLH + (VAULT - WALLH) * Math.sin(t1);
      const n = [-Math.cos(a0) * Math.cos(t0), -Math.sin(t0), -Math.sin(a0) * Math.cos(t0)];
      const vv0 = (WALLH + j * rl) / BRICK_V, vv1 = (WALLH + (j + 1) * rl) / BRICK_V;
      quad(brick, P(r0, a0, h0), P(r1, a0, h1), P(r1, a1, h1), P(r0, a1, h0), n, [[u0 * Math.cos(t0), vv0], [u0 * Math.cos(t1), vv1], [u1 * Math.cos(t1), vv1], [u1 * Math.cos(t0), vv0]]);
    }
    // the wall's solid: a short piece per column, none across a mouth's way in
    // (any part of it inside the barrel's walkways)
    {
      const am = (a0 + a1) / 2, open = (l) => l !== null && Math.abs(l) < WALK + 0.1;
      if (!open(la0) && !open(la1) && !open(mouthLat(am))) {
        const c = P(RR + 0.5, am, 0);
        // (local z out from the middle: the box's length runs round the wall)
        solids.push(addSolidR(c[0], c[2], Math.atan2(Math.cos(am), Math.sin(am)), ((RR + 0.5) * (a1 - a0)) / 2 + 0.06, 0.5, y0 - 1, y0 + WALLH + 1));
      }
    }
  }
  if (hub) {
    // the pillars: brick, square, floor to vault; a lamp on each
    for (const pl of pillars) {
      const r = 7.4, top = WALLH + (VAULT - WALLH) * Math.sin(Math.acos(Math.min(1, r / RR)));
      const F = { x: pl.x, y: y0, z: pl.z, rx: Math.sin(pl.a), rz: -Math.cos(pl.a), tx: Math.cos(pl.a), tz: Math.sin(pl.a) };
      boxF(brick, F, -0.48, 0.48, 0, top + 0.3, -0.48, 0.48, BRICK_U);
      boxF(stone, F, -0.58, 0.58, 0, 0.35, -0.58, 0.58, 1.3);
      solids.push(addSolidR(pl.x, pl.z, Math.atan2(F.tx, F.tz), 0.55, 0.55, y0 - 1, y0 + top));
      // (the lamp faces the pool: along -t)
      boxF(iron, F, -0.05, 0.05, 2.98, 3.06, -0.62, -0.48, 0.3);
      boxF(bulb, F, -0.07, 0.07, 2.78, 2.98, -0.7, -0.56, 0.3);
      for (const l of [-0.08, 0.08]) boxF(iron, F, l - 0.01, l + 0.01, 2.74, 3.0, -0.72, -0.54, 0.3);
    }
  } else {
    // the drain in the middle of the floor: water under an iron grating
    const F = { x: C.x, y: y0, z: C.z, rx: 1, rz: 0, tx: 0, tz: 1 };
    quad(water, [C.x - 0.4, y0 + 0.016, C.z - 0.4], [C.x + 0.4, y0 + 0.016, C.z - 0.4], [C.x + 0.4, y0 + 0.016, C.z + 0.4], [C.x - 0.4, y0 + 0.016, C.z + 0.4], [0, 1, 0], [[0, 0], [0.8, 0], [0.8, 0.8], [0, 0.8]]);
    for (let l = -0.36; l <= 0.37; l += 0.12) boxF(iron, F, l - 0.025, l + 0.025, 0.014, 0.04, -0.4, 0.4, 0.3);
    for (const a of [-0.4, 0.4]) boxF(iron, F, -0.42, 0.42, 0.014, 0.045, a - 0.03, a + 0.03, 0.3);
    if (C.lit) {
      // the lamp: on a bracket out from the wall
      const a = C.lampAng, ux = -Math.cos(a), uz = -Math.sin(a);
      const L = { x: C.x + Math.cos(a) * (RR - 0.02), y: y0, z: C.z + Math.sin(a) * (RR - 0.02), tx: ux, tz: uz, rx: uz, rz: -ux };
      boxF(iron, L, -0.04, 0.04, 2.92, 3.0, 0, 0.62, 0.3);
      boxF(iron, L, -0.09, 0.09, 2.86, 2.92, 0.46, 0.66, 0.3);
      boxF(bulb, L, -0.06, 0.06, 2.66, 2.86, 0.5, 0.62, 0.3);
      for (const l of [-0.075, 0.075]) boxF(iron, L, l - 0.01, l + 0.01, 2.62, 2.88, 0.48, 0.64, 0.3);
    }
  }
  // at each mouth: a grating across the channel's end (just out past the wall,
  // where it goes in under the floor), and in the Cistern an enamel sign over it
  for (const m of C.mouths) {
    const p = m.p, F = { x: p.x + m.ox * 0.75, y: p.y, z: p.z + m.oz * 0.75, rx: m.oz, rz: -m.ox, tx: m.ox, tz: m.oz };
    for (let l = -CH + 0.06; l < CH; l += 0.1) boxF(iron, F, l - 0.02, l + 0.02, -0.05, 0.01, -0.3, 0.3, 0.3);
    boxF(iron, F, -CH, CH, -0.05, 0.01, -0.33, -0.28, 0.3);
    if (!hub || !m.P.sign) continue;
    const g = gOf(b, "sign:" + m.P.sign);
    const ux = Math.cos(m.ang), uz = Math.sin(m.ang), sx = -uz, sz = ux, rr2 = RR - 0.04, sy = y0 + CROWN + 0.55, w = 1.7, h = 0.42;
    const cx = C.x + ux * rr2, cz = C.z + uz * rr2;
    quad(g, [cx + sx * w, sy - h, cz + sz * w], [cx - sx * w, sy - h, cz - sz * w], [cx - sx * w, sy + h, cz - sz * w], [cx + sx * w, sy + h, cz + sz * w], [-ux, 0, -uz], [[0, 0], [1, 0], [1, 1], [0, 1]]);
  }
}

// ---------------------------------------------------------------- the covers up in the street
function buildCovers() {
  const mat = new BABYLON.StandardMaterial("sewerCoverM", scene);
  mat.diffuseTexture = streetCoverTex();
  mat.specularColor = new C3(0.08, 0.08, 0.08);
  mat.zOffset = -6;
  mat.backFaceCulling = false;
  // (one mesh for them all: they're a handful of discs)
  const parts = shafts.map((sh) => {
    const d = BABYLON.MeshBuilder.CreateDisc("sewerCover", { radius: 0.42, tessellation: 24 }, scene);
    d.rotation.set(Math.PI / 2, sh.yaw, 0);
    d.position.set(sh.x, sh.top + 0.09, sh.z); // (roads are drawn 7 cm up, their markings 8)
    return d;
  });
  if (!parts.length) return;
  const all = BABYLON.Mesh.MergeMeshes(parts, true);
  all.name = "sewerCovers";
  all.material = mat;
  all.isPickable = false;
  all.freezeWorldMatrix();
}

// ---------------------------------------------------------------- rats
// A dozen or so along the walkways near you, keeping to the walls: they sit,
// sniff, scurry off a way, and bolt (squeaking) when you come close. Too far
// off and one is put back somewhere else near you, out of sight. One mesh,
// thin instances.
const RATS = 12, rats = [];
let ratMesh = null, ratBuf = null, squeakCd = 0;
const RQ = new BABYLON.Quaternion(), RS = new BABYLON.Vector3(), RT = new BABYLON.Vector3(), RMX = new BABYLON.Matrix();
function buildRats() {
  const mat = new BABYLON.StandardMaterial("sewerRatM", scene);
  mat.diffuseColor = new C3(0.15, 0.115, 0.095);
  mat.specularColor = new C3(0.02, 0.02, 0.02);
  const mk = BABYLON.MeshBuilder;
  const body = mk.CreateSphere("ratBody", { diameter: 1, segments: 6 }, scene);
  body.scaling.set(0.12, 0.1, 0.25);
  body.position.set(0, 0.06, 0);
  const head = mk.CreateSphere("ratHead", { diameter: 1, segments: 5 }, scene);
  head.scaling.set(0.08, 0.075, 0.12);
  head.position.set(0, 0.07, 0.15);
  const nose = mk.CreateCylinder("ratNose", { height: 0.07, diameterTop: 0.006, diameterBottom: 0.05, tessellation: 6 }, scene);
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, 0.064, 0.23);
  const tail = mk.CreateCylinder("ratTail", { height: 0.26, diameterTop: 0.006, diameterBottom: 0.02, tessellation: 4 }, scene);
  tail.rotation.x = -Math.PI / 2 - 0.15;
  tail.position.set(0, 0.04, -0.24);
  const ears = [-1, 1].map((s) => {
    const e = mk.CreateSphere("ratEar", { diameter: 1, segments: 3 }, scene);
    e.scaling.set(0.035, 0.035, 0.012);
    e.position.set(s * 0.03, 0.115, 0.13);
    return e;
  });
  ratMesh = BABYLON.Mesh.MergeMeshes([body, head, nose, tail, ...ears], true);
  ratMesh.name = "sewerRats";
  ratMesh.material = mat;
  ratMesh.layerMask = SEWER_MASK;
  ratMesh.isPickable = false;
  ratBuf = new Float32Array(16 * RATS);
  ratMesh.thinInstanceSetBuffer("matrix", ratBuf, 16, false);
  ratMesh.alwaysSelectAsActiveMesh = true;
  ratMesh.setEnabled(false);
  for (let i = 0; i < RATS; i++) rats.push({ P: null, wait: Math.random() * 0.5 });
}
// somewhere along a pipe 9–30 m from you, about your depth (none: stays away a while)
function ratSpawn(r, pp) {
  const cands = [], cx = Math.floor(pp.x / G), cz = Math.floor(pp.z / G);
  for (let ix = cx - 2; ix <= cx + 2; ix++)
    for (let iz = cz - 2; iz <= cz + 2; iz++)
      for (const it of grid.get(pk(ix, iz)) || []) {
        const p = it.P.S[it.k], d = Math.hypot(p.x - pp.x, p.z - pp.z);
        if (d < 9 || d > 30 || Math.abs(p.y - pp.y) > 4) continue;
        cands.push(it);
      }
  if (!cands.length) {
    r.P = null;
    r.wait = 1 + Math.random();
    return;
  }
  const it = cands[Math.floor(Math.random() * cands.length)];
  r.P = it.P; r.k = it.k; r.u = Math.random();
  r.side = Math.random() < 0.5 ? 1 : -1;
  r.lat = r.latT = r.side * (1.05 + Math.random() * 0.45);
  r.state = "idle"; r.t = Math.random() * 2; r.dir = Math.random() < 0.5 ? 1 : -1; r.v = 0; r.ph = Math.random() * 6;
}
// along the pipe d metres (r.dir), turning back at its ends
function ratMove(r, d) {
  const S = r.P.S, n = S.length - 1;
  let rem = d;
  for (let guard = 0; rem > 1e-4 && guard < 20; guard++) {
    const p = S[r.k], q = S[r.k + 1], l = Math.hypot(q.x - p.x, q.z - p.z) || 0.01;
    if (r.dir > 0) {
      const left = (1 - r.u) * l;
      if (rem < left) { r.u += rem / l; rem = 0; }
      else if (r.k + 1 >= n) { r.u = 1; r.dir = -1; rem = 0; }
      else { rem -= left; r.k++; r.u = 0; }
    } else {
      const left = r.u * l;
      if (rem < left) { r.u -= rem / l; rem = 0; }
      else if (r.k <= 0) { r.u = 0; r.dir = 1; rem = 0; }
      else { rem -= left; r.k--; r.u = 1; }
    }
  }
}
function updateRats(dt, pp, panOf) {
  squeakCd -= dt;
  const pan = (x, z) => (panOf ? panOf(x, z) : 0);
  for (let i = 0; i < RATS; i++) {
    const r = rats[i];
    if (!r.P) {
      if ((r.wait -= dt) <= 0) ratSpawn(r, pp);
      if (!r.P) {
        RMX.copyFrom(BABYLON.Matrix.Zero());
        RMX.copyToArray(ratBuf, i * 16);
        continue;
      }
    }
    let S = r.P.S, p = S[r.k], q = S[r.k + 1];
    const dPl = Math.hypot(r.x - pp.x, r.z - pp.z) || 99;
    if (r.x !== undefined && (dPl > 40 || Math.abs(r.y - pp.y) > 6)) {
      r.P = null;
      r.x = undefined;
      r.wait = 0.5 + Math.random();
      RMX.copyFrom(BABYLON.Matrix.Zero());
      RMX.copyToArray(ratBuf, i * 16);
      continue;
    }
    if (r.x !== undefined && dPl < 3.4 && r.state !== "flee") {
      // bolt: away from you along the pipe
      r.dir = (r.x - pp.x) * p.tx + (r.z - pp.z) * p.tz >= 0 ? 1 : -1;
      r.state = "flee"; r.t = 1.2 + Math.random(); r.v = 4.5 + Math.random();
      r.latT = r.side * (1.35 + Math.random() * 0.2);
      if (squeakCd <= 0) { sfx.squeak(dPl, pan(r.x, r.z)); squeakCd = 0.5; }
    }
    if (r.state === "idle") {
      r.v = 0;
      if ((r.t -= dt) <= 0) {
        r.state = "run"; r.t = 0.5 + Math.random() * 2; r.dir = Math.random() < 0.5 ? 1 : -1; r.v = 1.4 + Math.random() * 1.8;
        r.latT = r.side * (1.0 + Math.random() * 0.55);
        if (r.x !== undefined && dPl < 16 && Math.random() < 0.25 && squeakCd <= 0) { sfx.squeak(dPl, pan(r.x, r.z)); squeakCd = 1.2; }
      }
    } else {
      ratMove(r, r.v * dt);
      if ((r.t -= dt) <= 0) { r.state = "idle"; r.t = 0.3 + Math.random() * 2.5; }
    }
    S = r.P.S; p = S[r.k]; q = S[r.k + 1];
    r.lat += (r.latT - r.lat) * Math.min(1, dt * 3);
    const u = r.u, rx = p.rx + (q.rx - p.rx) * u, rz = p.rz + (q.rz - p.rz) * u;
    r.x = p.x + (q.x - p.x) * u + rx * r.lat;
    r.z = p.z + (q.z - p.z) * u + rz * r.lat;
    r.y = p.y + (q.y - p.y) * u;
    r.ph += dt * (r.v > 0 ? r.v * 9 : 4);
    const run = r.v > 0;
    let yaw = Math.atan2((q.x - p.x) * r.dir, (q.z - p.z) * r.dir);
    if (!run) yaw += Math.sin(r.ph * 1.7) * 0.25; // (sniffing round)
    RS.set(1, run ? 1 - Math.abs(Math.sin(r.ph)) * 0.08 : 1, run ? 1 + Math.sin(r.ph) * 0.07 : 1);
    BABYLON.Quaternion.RotationYawPitchRollToRef(yaw, 0, 0, RQ);
    RT.set(r.x, r.y + (run ? Math.abs(Math.sin(r.ph)) * 0.025 : 0), r.z);
    BABYLON.Matrix.ComposeToRef(RS, RQ, RT, RMX);
    RMX.copyToArray(ratBuf, i * 16);
  }
  ratMesh.thinInstanceBufferUpdated("matrix");
}

// ---------------------------------------------------------------- build / each frame
let built = false;
export function buildSewers() {
  if (!ready || built) return;
  initMats();
  for (const P of sewers) buildPipe(P);
  for (const C of J) if (C.chamber) buildChamber(C);
  for (const b of buckets.values()) packBucket(b);
  for (const s of solids) s.off = true; // (until you're down here)
  buildCovers();
  buildRats();
  built = true;
}
let on = false, time0 = performance.now(), activeKey = null, activeB = [];
// Down in the sewers or not (main.js, on the way in and out): the solids on
// or off, the meshes round you on (updateSewers) or all off, the rats sent off.
export function setSewerShown(v) {
  if (v === on || !built) return;
  on = v;
  for (const s of solids) s.off = !v;
  ratMesh.setEnabled(v);
  if (!v) {
    for (const m of meshes) m.setEnabled(false);
    activeKey = null;
    activeB = [];
    for (const r of rats) { r.P = null; r.x = undefined; r.wait = Math.random() * 0.5; }
  }
}
// the cells round (x, z) on, the rest off
function cellsAround(x, z) {
  const ix = Math.floor(x / CELL), iz = Math.floor(z / CELL), key = ck(ix, iz);
  if (key === activeKey) return;
  activeKey = key;
  const next = [];
  for (let dx = -1; dx <= 1; dx++)
    for (let dz = -1; dz <= 1; dz++) {
      const b = buckets.get(ck(ix + dx, iz + dz));
      if (b) next.push(b);
    }
  for (const b of activeB) if (!next.includes(b)) for (const m of b.meshes) m.setEnabled(false);
  for (const b of next) {
    flushBucket(b);
    if (!activeB.includes(b)) for (const m of b.meshes) m.setEnabled(true);
  }
  activeB = next;
}
// (and one cell a frame of the ring beyond, made ahead of you)
function prefetch(x, z) {
  const ix = Math.floor(x / CELL), iz = Math.floor(z / CELL);
  for (let dx = -2; dx <= 2; dx++)
    for (let dz = -2; dz <= 2; dz++) {
      const b = buckets.get(ck(ix + dx, iz + dz));
      if (b && !b.flushed) {
        flushBucket(b);
        return;
      }
    }
}
// The light that comes down through the grates and manholes (f: 0 night … 1 day).
export function setSewerSky(f) {
  if (!M) return;
  const night = [0.42, 0.3, 0.17], day = [1.05, 1.0, 0.9];
  const c = new C3(night[0] + (day[0] - night[0]) * f, night[1] + (day[1] - night[1]) * f, night[2] + (day[2] - night[2]) * f);
  for (const m of sewerMats) {
    m.setColor3("skyCol", c);
    m.setFloat("beamK", 0.35 + 0.65 * f);
  }
}
// Each frame down here: the water flowing, the dust in the light, the cells
// round you (pp: where you are), the rats (panOf: a sound's pan from x, z).
export function updateSewers(dt = 1 / 60, pp = null, panOf = null) {
  if (!on || !M) return;
  const t = (performance.now() - time0) / 1000;
  M.water.setFloat("time", t);
  M.beam.setFloat("time", t);
  if (!pp) return;
  cellsAround(pp.x, pp.z);
  prefetch(pp.x, pp.z);
  updateRats(Math.min(dt, 0.1), pp, panOf);
}
// (for tests)
export function sewerDebug() {
  const chambers = J.filter((j) => j.chamber);
  return {
    ready, built, on, hubY: HUB.y, flushMax: +flushMax.toFixed(1), made: [...buckets.values()].filter((b) => b.flushed).length, rej: REJ, cands: TOWNS.map((T) => [T.id, T.cands.length, edges.filter((e) => e.district === T.district && T.kinds.includes(e.kind)).length]), meshes: meshes.length, cells: buckets.size, solids: solids.length,
    active: activeB.reduce((a, b) => a + b.meshes.length, 0),
    rats: rats.filter((r) => r.P).length,
    ratAt: rats.filter((r) => r.P && r.x !== undefined).map((r) => [+r.x.toFixed(2), +r.y.toFixed(2), +r.z.toFixed(2), r.state]),
    towns: TOWNS.map((T) => {
      const P = sewers.filter((p) => p.town === T && !p.link);
      return {
        id: T.id, root: T.rootNode ? [Math.round(T.rootNode.x), Math.round(T.rootNode.z)] : null, pipes: P.length, len: Math.round(P.reduce((a, p) => a + p.len, 0)),
        tree: Math.round(T.treeLen), loops: Math.round(T.loopLen),
        chambers: chambers.filter((c) => c.town === T).length, deadEnds: J.filter((j) => j.town === T && j.pipes.length === 1 && !j.chamber).length,
        shafts: shafts.filter((s) => s.route.town === T).length, holes: P.reduce((a, p) => a + p.holes.length, 0),
        deepest: P.length ? +Math.min(...P.flatMap((p) => p.S.map((s) => s.y))).toFixed(1) : null,
      };
    }),
    links: sewers.filter((P) => P.link).map((P) => ({
      id: P.id, len: Math.round(P.len), lamps: P.lamps.length, grates: P.grates.length,
      deepest: +Math.min(...P.S.map((p) => p.y)).toFixed(1),
      maxGrade: +Math.max(...P.S.slice(1).map((p, i) => Math.abs(p.y - P.S[i].y) / (p.s - P.S[i].s || 1))).toFixed(3),
    })),
    maxGrade: +Math.max(...sewers.map((P) => Math.max(...P.S.slice(1).map((p, i) => Math.abs(p.y - P.S[i].y) / (p.s - P.S[i].s || 1))))).toFixed(3),
  };
}
// A point along a pipe (for tests): its id, s from its start, lateral offset.
export function sewerPoint(id, s, u = 0) {
  const P = sewers.find((t) => t.id === id);
  if (!P) return null;
  let k = 0;
  while (k < P.S.length - 1 && P.S[k + 1].s <= s) k++;
  const p = P.S[k];
  return { x: p.x + p.rx * u, y: p.y, z: p.z + p.rz * u, h: Math.atan2(p.tx, p.tz) };
}
// A chamber's middle (for tests): the i-th one, or the hub's.
export function sewerChamber(i) {
  const C = J.filter((j) => j.chamber)[i];
  return C ? { x: C.x, y: C.y, z: C.z, mouths: C.mouths.length, hub: C.hub, lit: C.lit } : null;
}
