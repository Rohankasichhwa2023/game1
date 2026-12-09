// isleGen.js — the shape of the Stormholm Isles (no Babylon here: plain maths,
// so it can be run and checked in Node).
//
// Everything is in local coordinates: u east, v north of ISLE (realm.js).
//
//   islands    each island is a union of rotated ellipses ("lobes"), in
//              domain-warped space with a ragged noise coastline. How far
//              inland a point is (in metres, negative out at sea) drives
//              the rest: sea-floor shelf, beaches or sheer sea cliffs.
//   mountains  named massifs (smooth domes) shaped by a ridged multifractal
//              in warped space: knife-edge ridges and gullies, with finer
//              jagged crags on top.
//   carving    green valleys smoothed down to rolling floors; two fjords cut
//              to deep water between towering walls; a narrow canyon (the
//              Skaldgap) you can fly through; sea stacks; rivers whose
//              surface only ever runs downhill (where the land drops away
//              under them, they fall: waterfalls).
//   terraces   the village, the harbour, the arena and the airstrip are
//              levelled into the land.
//
// buildIsleGrid() samples it all once onto an 8 m grid (what you walk and
// land on, and what the terrain meshes are made from).
import { setIsleHeight } from "./realm.js";
import { castleTerrain } from "./castleLayout.js";

export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const sstep = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
const lerp = (a, b, t) => a + (b - a) * t;
const hyp = (a, b) => Math.sqrt(a * a + b * b); // (Math.hypot is slow in the hot loops)

let seed = 70913;
export const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
export const rr = (a, b) => a + (b - a) * R();

// ---------------------------------------------------------------- noise
const PERM = new Uint8Array(512);
{
  const p = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    [p[i], p[j]] = [p[j], p[i]];
  }
  for (let i = 0; i < 512; i++) PERM[i] = p[i & 255];
}
const GX = [1, -1, 1, -1, 1, -1, 0, 0],
  GZ = [1, 1, -1, -1, 0, 0, 1, -1];
export function perlin(x, y) {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    xf = x - xi,
    yf = y - yi;
  const X = xi & 255,
    Y = yi & 255;
  const a = PERM[X + PERM[Y]] & 7,
    b = PERM[X + 1 + PERM[Y]] & 7,
    c = PERM[X + PERM[Y + 1]] & 7,
    d = PERM[X + 1 + PERM[Y + 1]] & 7;
  const ga = GX[a] * xf + GZ[a] * yf,
    gb = GX[b] * (xf - 1) + GZ[b] * yf,
    gc = GX[c] * xf + GZ[c] * (yf - 1),
    gd = GX[d] * (xf - 1) + GZ[d] * (yf - 1);
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10),
    v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  const x1 = ga + (gb - ga) * u,
    x2 = gc + (gd - gc) * u;
  return (x1 + (x2 - x1) * v) * 0.9;
}
export function fbm(x, y, o) {
  let s = 0,
    a = 0.5,
    f = 1;
  for (let i = 0; i < o; i++) {
    s += perlin(x * f, y * f) * a;
    f *= 2.03;
    a *= 0.5;
  }
  return s;
}
// Ridged multifractal (Musgrave): 1 on a knife-edge crest, falling away into
// gullies; each octave is weighted by the one before, so the high ground is
// rough and the low ground smooth. → ~0 … 1
function ridgedMF(x, y, o) {
  let s = 0,
    a = 1,
    f = 1,
    w = 1,
    norm = 0;
  for (let i = 0; i < o; i++) {
    let n = 1 - Math.abs(perlin(x * f, y * f) * 1.15);
    n *= n;
    n *= w;
    s += n * a;
    norm += a;
    w = clamp(n * 2.2, 0, 1);
    f *= 2.07;
    a *= 0.52;
  }
  return s / norm;
}

// ---------------------------------------------------------------- the layout
// lobes: u, v, a (half-length), b (half-width), rot (radians, from +u toward +v)
const L = (u, v, a, b, rot = 0) => ({ u, v, a, b, rot, c: Math.cos(rot), s: Math.sin(rot), ext: Math.max(a, b) });
export const ISLANDS = [
  {
    name: "Eldholm",
    // the main island: a mountain core, the village's green west lobe, a
    // south-east arm and a northern spur across the Myrkfjord
    lobes: [L(500, 600, 2650, 1900, 0.45), L(-1500, -450, 1350, 1050, 0.2), L(1900, -1250, 1500, 850, -0.35), L(-250, 2350, 1150, 850, 0.15), L(-1650, 1150, 1150, 720, 0.35)],
  },
  { name: "Brimholm", lobes: [L(4050, -3400, 1250, 950, 0.6), L(3300, -4050, 600, 450, 0.2)] },
  { name: "Hvalø", lobes: [L(3650, 3350, 1150, 800, -0.5), L(4400, 2650, 520, 420, 0.3)] },
  { name: "Skarvø", lobes: [L(-3900, 2700, 900, 620, 0.9)] },
  { name: "Selskær", lobes: [L(-3350, -3300, 720, 520, -0.2)] },
  { name: "", lobes: [L(-4800, 300, 300, 220, 0.4)] },
  { name: "", lobes: [L(1500, -4300, 380, 260, 1.1)] },
  { name: "", lobes: [L(5200, 600, 330, 250, -0.2)] },
  { name: "", lobes: [L(-1300, 4400, 420, 300, 0.7)] },
];
const LOBES = ISLANDS.flatMap((i) => i.lobes);
// bays cut out of the coast: u, v, r
const BAYS = [
  { u: -2780, v: -1080, r: 430 }, // Ravensvik cove (the village harbour)
  { u: 2850, v: 1450, r: 300 },
];
// the massifs: u, v, height, radius
const P = (name, u, v, h, r) => ({ name, u, v, h, r });
export const PEAKS = [
  P("Jarnfell", 1250, 1000, 880, 1350),
  P("Kaldfjell", 2350, 850, 600, 950),
  P("Grimtind", -950, 1050, 560, 850),
  P("Ulfstind", 250, 300, 470, 750),
  P("Ravnstind", -350, 2550, 440, 750),
  P("Hornstind", 2300, -1350, 470, 850),
  P("", -1650, 1350, 470, 750),
  P("", -2350, 1250, 360, 650),
  P("", -600, 2150, 380, 650),
  P("", 1100, -1500, 300, 650),
  P("", -900, -1350, 210, 600),
  P("", 3150, -1000, 300, 600),
  P("Brimtind", 3950, -3250, 640, 850),
  P("Hvalfell", 3550, 3350, 470, 750),
  P("", -3850, 2650, 330, 600),
  P("", -3350, -3250, 140, 500),
];
// smoothed green valleys: points, half-width of the floor, how far out it
// eases back into the hills, floor height along it
export const VALLEYS = [
  // Grønndal: from the village east along the island to the Silverfjord's head
  { name: "Grønndal", pts: [[-2250, -880], [-1500, -560], [-600, -420], [300, -640], [1250, -720], [2150, -520]], w: 250, fall: 420, floor: [5, 16, 34, 58, 40, 12] },
];
// fjords: deep water between cliffs
export const FJORDS = [
  { name: "Myrkfjord", pts: [[250, 3900], [480, 3300], [300, 2800], [60, 2300], [180, 1900], [300, 1650], [450, 1450]], w: 150, depth: -55 },
  { name: "Silverfjord", pts: [[4200, -150], [3500, -380], [3100, -200], [2650, -260], [2200, -450]], w: 130, depth: -45 },
];
// the Skaldgap: a narrow gorge right through the western mountains, from the
// sea in the west to the Myrkfjord (fly through it)
export const CANYON = {
  name: "Skaldgap",
  pts: [[-3050, 380], [-2550, 520], [-2150, 800], [-1650, 900], [-1250, 1150], [-900, 1130], [-500, 1400], [-150, 1370], [200, 1580]],
  w: 55,
  floor: [-8, 12, 38, 52, 30, -40],
};
// sea stacks: u, v, r, h
export const STACKS = [];
{
  // the Troll's Teeth: a broken row off the south coast
  const T = [[200, -2350], [380, -2480], [560, -2420], [760, -2560], [920, -2470], [1080, -2620], [330, -2640], [650, -2700], [1230, -2520]];
  for (const [u, v] of T) STACKS.push({ u, v, r: rr(28, 55), h: rr(70, 190) });
  // the pair the Giant's Gate spans (west of the village cove: boats come in under it)
  STACKS.push({ u: -3330, v: -760, r: 46, h: 120 }, { u: -3330, v: -1060, r: 46, h: 112 });
  // scattered ones round the other islands
  for (const [u, v] of [[-4300, 2350], [-4150, 3200], [4750, -3800], [4600, -2900], [4300, 3900], [5000, 2300], [-2700, -3550], [2950, 2350], [-650, 3600], [1700, 3400]])
    STACKS.push({ u, v, r: rr(26, 48), h: rr(60, 150) });
  // the feet of the little arch off Hvalø
  STACKS.push({ u: 4585, v: 3383, r: 34, h: 58 }, { u: 4515, v: 3217, r: 34, h: 52 });
}
// arches (isles.js builds them; listed here so the map and the land agree):
// u, v (centre of the span), yaw (direction the span runs), span, top height, thickness
export const ARCHES = [
  { name: "The Giant's Gate", u: -3330, v: -910, yaw: 0, span: 300, top: 104, th: 26 },
  { name: "Skald's Bridge", u: -1350, v: 1060, yaw: 1.25, span: 150, top: 205, th: 20 },
  { name: "", u: 4550, v: 3300, yaw: 0.4, span: 180, top: 70, th: 18 },
];
// the village, the harbour, the arena, the airstrip
export const SITES = {
  village: { u: -2120, v: -880, r: 320, h: 5 },
  arena: { u: -2420, v: -330, r: 64 },
  strip: { a: [-1720, -660], b: [-760, -400], hw: 26 }, // the grass airstrip, ~1 km
  towers: [[-2330, -620], [-1930, -1000], [-1850, -640], [-2380, -1115]],
};
// The isles' settlements: Ravensvik (above: the big one, with the harbour,
// arena and airstrip) and the villages round the other coasts, each levelled
// into a terrace. r: the village's radius; houses: how many longhouses; folk:
// how many villagers live there. placeTowns adds a market town in the middle
// of every named island (market: true) and a village for Selskær.
export const SETTLEMENTS = [
  { name: "Ravensvik", u: SITES.village.u, v: SITES.village.v, r: 320, houses: 40, folk: 32, main: true, desc: "The chief's village and harbour" },
  { name: "Fjordheim", u: 2040, v: 2340, r: 160, houses: 16, folk: 13, desc: "Fishers at the mouth of the bay" },
  { name: "Silverby", u: 1700, v: -700, r: 155, houses: 15, folk: 12, desc: "Farmers at the head of the Silverfjord" },
  { name: "Brimvik", u: 3110, v: -3590, r: 145, houses: 13, folk: 11, desc: "Under Brimtind, on Brimholm" },
  { name: "Hvalsund", u: 3950, v: 2470, r: 145, houses: 13, folk: 11, desc: "Whalers on Hvalø's south shore" },
  { name: "Skarvhamn", u: -4110, v: 2090, r: 135, houses: 12, folk: 10, desc: "A lonely haven on Skarvø" },
];
// each island's market town (in its middle), and the one village still missing
const MARKETS = [
  { island: "Eldholm", name: "Kaupang", desc: "The market town in the heart of Eldholm" },
  { island: "Brimholm", name: "Hamarby", desc: "Brimholm's market town" },
  { island: "Hvalø", name: "Hvalstad", desc: "Hvalø's market town" },
  { island: "Skarvø", name: "Skarvstad", desc: "Skarvø's market town" },
  { island: "Selskær", name: "Selstad", desc: "Selskær's market town" },
];
const MORE_VILLAGES = [{ island: "Selskær", name: "Selvik", r: 120, desc: "Sealers on Selskær's shore" }];
// rivers: [u, v] from the source down to the sea; half-width at source / mouth
export const RIVERS = [
  {
    name: "Ravnsá",
    pts: [[180, 560], [-120, 250], [-300, 40], [-420, -150], [-650, -420], [-860, -760], [-1100, -820], [-1300, -960], [-1550, -900], [-1750, -1010], [-1950, -1080], [-2200, -1130], [-2400, -1190], [-2700, -1180]],
    w0: 3,
    w1: 11,
  },
  { name: "Jarnfoss", pts: [[1180, 1180], [900, 1330], [640, 1430], [420, 1500], [300, 1540]], w0: 4, w1: 9 },
  { name: "Brimfoss", pts: [[3900, -3300], [3880, -3700], [3920, -4150], [3960, -4500], [3990, -4800]], w0: 3, w1: 8 },
  { name: "", pts: [[3550, 3250], [3500, 3700], [3480, 4200]], w0: 2.5, w1: 7 },
];

// ---------------------------------------------------------------- helpers
// distance to a polyline, and how far along it (0…1) the nearest point is
const PD = { d: 0, t: 0 };
function polyDist(pts, u, v, lens) {
  let best = 1e9,
    bs = 0,
    acc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const ax = pts[i][0],
      az = pts[i][1];
    const dx = pts[i + 1][0] - ax,
      dz = pts[i + 1][1] - az,
      l2 = dx * dx + dz * dz;
    const t = clamp(((u - ax) * dx + (v - az) * dz) / l2, 0, 1);
    const ex = u - ax - dx * t,
      ez = v - az - dz * t,
      d = ex * ex + ez * ez;
    if (d < best) {
      best = d;
      bs = acc + t * lens[i];
    }
    acc += lens[i];
  }
  PD.d = Math.sqrt(best);
  PD.t = bs / acc;
  return PD;
}
const segLens = (pts) => pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
// a value list spread evenly along a polyline, read at t (0…1)
const along = (vals, t) => {
  const f = t * (vals.length - 1),
    i = Math.min(vals.length - 2, Math.floor(f));
  return lerp(vals[i], vals[i + 1], sstep(0, 1, f - i));
};
// a polyline's bounding box, grown by m
const bbox = (pts, m) => {
  const xs = pts.map((p) => p[0]),
    zs = pts.map((p) => p[1]);
  return [Math.min(...xs) - m, Math.max(...xs) + m, Math.min(...zs) - m, Math.max(...zs) + m];
};
for (const f of [...VALLEYS, ...FJORDS, CANYON]) f.lens = segLens(f.pts);
for (const f of VALLEYS) f.box = bbox(f.pts, f.w + 700);
for (const f of FJORDS) f.box = bbox(f.pts, f.w * 1.6 + 750);
CANYON.box = bbox(CANYON.pts, CANYON.w * 2 + 700);
const inBox = (b, u, v) => u > b[0] && u < b[1] && v > b[2] && v < b[3];

// ---------------------------------------------------------------- the land
const WARP = 330;
// how far inland (m) a point is: + on land, - at sea (before the coast noise)
const IN = { inland: 0, wu: 0, wv: 0, vk: 1 };
// (all of that is smooth: it's worked out once every 32 m and read between)
const CS = 32,
  CE = 6400 + 64,
  CN = (2 * CE) / CS + 1;
let cIn = null,
  cWu = null,
  cWv = null;
function buildCoarse() {
  if (cIn) return;
  const a = new Float32Array(CN * CN),
    b = new Float32Array(CN * CN),
    c = new Float32Array(CN * CN);
  for (let j = 0; j < CN; j++)
    for (let i = 0; i < CN; i++) {
      const k = j * CN + i;
      inlandExact(-CE + i * CS, -CE + j * CS);
      a[k] = IN.inland;
      b[k] = IN.wu;
      c[k] = IN.wv;
    }
  cIn = a;
  cWu = b;
  cWv = c;
}
function inlandAt(u, v) {
  if (!cIn) return inlandExact(u, v);
  const fx = clamp((u + CE) / CS, 0, CN - 1.001),
    fz = clamp((v + CE) / CS, 0, CN - 1.001);
  const i = Math.floor(fx),
    j = Math.floor(fz),
    tx = fx - i,
    tz = fz - j,
    k = j * CN + i;
  const bl = (A) => {
    const p = A[k] + (A[k + 1] - A[k]) * tx,
      q = A[k + CN] + (A[k + CN + 1] - A[k + CN]) * tx;
    return p + (q - p) * tz;
  };
  IN.inland = bl(cIn);
  IN.wu = bl(cWu);
  IN.wv = bl(cWv);
  IN.vk = sstep(500, 1300, hyp(u - SITES.village.u, v - SITES.village.v));
  return IN;
}
function inlandExact(u, v) {
  // (quick way out far from every island)
  let near = 1e9;
  for (const l of LOBES) {
    const d = Math.max(Math.abs(u - l.u), Math.abs(v - l.v)) - l.ext;
    if (d < near) near = d;
  }
  if (near > 1100) {
    IN.inland = -near;
    IN.wu = u;
    IN.wv = v;
    IN.vk = 1;
    return IN;
  }
  // domain warp (less of it round the village, so its cove stays put)
  const vk = sstep(500, 1300, hyp(u - SITES.village.u, v - SITES.village.v));
  IN.vk = vk;
  const wu = u + WARP * vk * fbm(u / 1500 + 5.2, v / 1500 + 1.3, 3),
    wv = v + WARP * vk * fbm(u / 1500 - 4.1, v / 1500 + 7.7, 3);
  let best = -1e9;
  for (const l of LOBES) {
    const du = wu - l.u,
      dv = wv - l.v;
    const x = du * l.c + dv * l.s,
      z = -du * l.s + dv * l.c;
    const e = hyp(x / l.a, z / l.b);
    // (scaled to rough metres: 1 - e of the short radius)
    const m = (1 - e) * Math.min(l.a, l.b);
    if (m > best) best = m;
  }
  // a ragged coastline: headlands, coves, skerries
  best += 150 * fbm(wu / 560 + 9.1, wv / 560 - 2.7, 4) * vk + 40 * (1 - vk) * fbm(u / 200, v / 200, 2);
  for (const b of BAYS) best = Math.min(best, hyp(u - b.u, v - b.v) - b.r);
  IN.inland = best;
  IN.wu = wu;
  IN.wv = wv;
  return IN;
}
// the natural land, before the terraces and rivers
const fd = new Float64Array(FJORDS.length);
function seaStacks(u, v, h) {
  for (const s of STACKS) {
    const du = u - s.u,
      dv = v - s.v;
    if (du > s.r || du < -s.r || dv > s.r || dv < -s.r) continue;
    const d = hyp(du, dv) * (1 + 0.18 * perlin(u / 25, v / 25));
    const k = sstep(s.r, s.r * 0.72, d);
    if (k > 0) h = Math.max(h, lerp(h, s.h * (0.9 + 0.12 * perlin(u / 18, v / 18)), k));
  }
  return h;
}
function natural(u, v) {
  const { inland, wu, wv } = inlandAt(u, v);
  if (inland < -1000) return -110 + 6 * perlin(u / 900, v / 900);
  let h;
  if (inland < -40) {
    // the sea floor: a shallow shelf, then deep water (fjord mouths keep a sill)
    const off = -inland;
    h = -1.2 - 26 * sstep(0, 260, off) - 80 * sstep(200, 1000, off) + 4 * perlin(u / 300, v / 300);
    return seaStacks(u, v, h);
  }
  if (inland < 0) {
    const off = -inland;
    h = -1.2 - 26 * sstep(0, 260, off) - 80 * sstep(200, 1000, off) + 4 * perlin(u / 300, v / 300);
  } else {
    // the coast: beaches in places (always round the village), sheer sea cliffs in others
    const cliffy = sstep(-0.22, 0.18, fbm(u / 1100 + 2.2, v / 1100 - 9.3, 2)) * IN.vk;
    const beach = 22 * sstep(0, 320, inland);
    const cliff = (38 + 95 * sstep(0.2, 0.9, cliffy) + 30 * perlin(u / 160, v / 160)) * sstep(0, 8 + 30 * (1 - cliffy), inland);
    h = lerp(beach, cliff, cliffy);
    // rolling hills inland
    h += 85 * Math.max(0, fbm(wu / 700 + 1.7, wv / 700 + 3.1, 4) + 0.25) * sstep(30, 400, inland);
    // the mountains: massifs shaped by ridged noise (sharp crests and gullies)
    let massif = 0;
    for (const p of PEAKS) {
      const du = u - p.u,
        dv = v - p.v;
      if (du > p.r || du < -p.r || dv > p.r || dv < -p.r) continue;
      const d = hyp(du, dv);
      if (d >= p.r) continue;
      massif += p.h * Math.pow(1 - d / p.r, 1.5);
    }
    if (massif > 0) {
      const rg = ridgedMF(wu / 560 + 3.3, wv / 560 - 8.1, 6);
      h += massif * (0.15 + 1.25 * rg * rg) * sstep(10, 300, inland);
    }
  }
  // the fjords' and the canyon's walls tower over them (raised first, then
  // everything is carved: one never fills in the other)
  for (let i = 0; i < FJORDS.length; i++) {
    const f = FJORDS[i];
    if (!inBox(f.box, u, v)) {
      fd[i] = -1;
      continue;
    }
    const d = polyDist(f.pts, u, v, f.lens).d;
    fd[i] = d;
    if (inland > 0) h += 240 * (1 - sstep(f.w * 1.3, f.w * 1.3 + 700, d)) * sstep(0, 160, inland);
  }
  const c = CANYON;
  let cd = -1,
    ct = 0;
  if (inBox(c.box, u, v)) {
    polyDist(c.pts, u, v, c.lens);
    cd = PD.d;
    ct = PD.t;
    if (inland > 0) h += 230 * (1 - sstep(c.w * 1.8, c.w * 1.8 + 650, cd)) * sstep(0, 160, inland);
  }
  if (inland > 0) {
    // crags and buttresses on the high ground
    const hi = sstep(80, 380, h);
    if (hi > 0) h += (ridgedMF(wu / 140 - 5.3, wv / 140 + 2.2, 3) - 0.4) * 70 * hi;
    h += fbm(u / 45, v / 45, 2) * 2.4;
  }
  // green valleys: smoothed into rolling floors
  for (const va of VALLEYS) {
    if (!inBox(va.box, u, v)) continue;
    const { d, t } = polyDist(va.pts, u, v, va.lens);
    const k = (1 - sstep(va.w, va.w + va.fall, d)) * sstep(-10, 70, inland);
    if (k <= 0) continue;
    const floor = along(va.floor, t) + d * 0.05 + 14 * fbm(u / 300 + 4.4, v / 300 - 1.9, 3);
    h = lerp(h, Math.max(floor, Math.min(h, floor + 4)), k);
  }
  // fjords: deep water between the walls
  for (let i = 0; i < FJORDS.length; i++) {
    if (fd[i] < 0) continue;
    const f = FJORDS[i];
    const t = sstep(f.w * 0.75, f.w * 1.55, fd[i] + 25 * perlin(u / 90, v / 90));
    h = Math.min(h, lerp(f.depth, h, t));
  }
  // the canyon: a gorge with near-sheer walls
  if (cd >= 0) {
    const floor = along(c.floor, ct) + 3 * perlin(u / 40, v / 40);
    const k = sstep(c.w, c.w * 1.85, cd + 14 * perlin(u / 70 + 3, v / 70));
    h = Math.min(h, lerp(floor, h, k));
  }
  h = seaStacks(u, v, h);
  return h;
}
// The terraces: the village (gently up from its shore), the arena on its
// headland, the airstrip down Grønndal.
const S = SITES;
let stripA = null;
function terraced(u, v) {
  let h = natural(u, v);
  const inl0 = IN.inland; // (how far inland this point is: natural() for other points overwrites IN)
  const vil = S.village,
    dv = hyp(u - vil.u, v - vil.v);
  if (dv < vil.r + 170) {
    const inl = inl0;
    const target = vil.h + Math.max(0, (u - vil.u) * 0.014) + fbm(u / 50, v / 50, 1) * 0.5;
    const k = (1 - sstep(vil.r, vil.r + 170, dv)) * sstep(4, 60, inl);
    h = lerp(h, target, k);
  }
  // the smaller villages: each a level terrace at the height of its middle
  for (let i = 1; i < SETTLEMENTS.length; i++) {
    const st = SETTLEMENTS[i],
      ds = hyp(u - st.u, v - st.v);
    if (ds > st.r + 140) continue;
    st.h ??= Math.max(6, natural(st.u, st.v));
    const target = st.h + fbm(u / 50, v / 50, 1) * 0.5;
    const k = (1 - sstep(st.r, st.r + 140, ds)) * sstep(2, 40, inl0);
    h = lerp(h, target, k);
  }
  const ar = S.arena,
    da = hyp(u - ar.u, v - ar.v);
  if (da < ar.r + 60) {
    ar.h ??= Math.max(14, natural(ar.u, ar.v));
    h = lerp(h, ar.h, 1 - sstep(ar.r, ar.r + 60, da));
  }
  const st = S.strip;
  if (!stripA) {
    const [ax, az] = st.a,
      [bx, bz] = st.b,
      len = Math.hypot(bx - ax, bz - az);
    stripA = { ax, az, ux: (bx - ax) / len, uz: (bz - az) / len, len, ha: Math.max(6, natural(ax, az)), hb: Math.max(6, natural(bx, bz)) };
    st.len = len;
    st.yaw = Math.atan2(stripA.ux, stripA.uz);
  }
  {
    const A = stripA,
      px = u - A.ax,
      pz = v - A.az;
    const s = px * A.ux + pz * A.uz,
      d = Math.abs(px * A.uz - pz * A.ux);
    if (d < st.hw + 90 && s > -120 && s < A.len + 120) {
      const k = (1 - sstep(st.hw, st.hw + 90, d)) * (1 - sstep(0, 120, -s)) * (1 - sstep(A.len, A.len + 120, s));
      const target = lerp(A.ha, A.hb, clamp(s / A.len, 0, 1));
      h = lerp(h, target, k);
    }
  }
  // Hogwarts' crag, its ravine, the pitch's and the hut's shelves
  h = castleTerrain(u, v, h, natural);
  return h;
}

// ---------------------------------------------------------------- rivers
// Each river is walked in 6 m steps over the terraced land; its surface only
// ever goes down (where the land rises it cuts a channel, where the land falls
// away it falls: a waterfall). → { name, pts: [{ u, v, s, surf, w, fall }] }
export const riverPaths = [];
const RCELL = 64,
  rcells = new Map();
const rkey = (i, j) => (i + 512) * 4096 + (j + 512);
function buildRivers() {
  riverPaths.length = 0;
  rcells.clear();
  for (const r of RIVERS) {
    const lens = segLens(r.pts),
      total = lens.reduce((a, b) => a + b, 0);
    const pts = [];
    let s = 0,
      surf = 1e9;
    for (let i = 0; i < r.pts.length - 1; i++) {
      const [ax, az] = r.pts[i],
        [bx, bz] = r.pts[i + 1];
      const n = Math.max(1, Math.round(lens[i] / 6));
      for (let k = 0; k < n; k++) {
        // (meandering: wider bends down on the flats, tight ones up in the hills)
        const t = k / n,
          wig = 10 + 22 * (s / total);
        const u = lerp(ax, bx, t) + wig * (perlin((s + 37) / 140, 3.3) + 0.4 * perlin((s + 5) / 45, 8.8)),
          v = lerp(az, bz, t) + wig * (perlin(7.1, (s + 11) / 140) + 0.4 * perlin(2.6, (s + 19) / 45));
        const g = terraced(u, v);
        surf = Math.min(surf - 0.025, g - 0.7);
        const w = lerp(r.w0, r.w1, s / total);
        pts.push({ u, v, s, surf: Math.max(surf, 0.05), w, fall: false });
        s += lens[i] / n;
        if (g < 0.05) break;
      }
      if (pts.length && terraced(pts[pts.length - 1].u, pts[pts.length - 1].v) < 0.05) break;
    }
    // where it drops more than ~0.5 m a metre it's falling
    for (let i = 1; i < pts.length; i++) if (pts[i - 1].surf - pts[i].surf > 3) pts[i - 1].fall = pts[i].fall = true;
    const path = { name: r.name, pts };
    riverPaths.push(path);
    for (const p of pts) {
      const m = p.w + 30;
      for (let i = Math.floor((p.u - m) / RCELL); i <= Math.floor((p.u + m) / RCELL); i++)
        for (let j = Math.floor((p.v - m) / RCELL); j <= Math.floor((p.v + m) / RCELL); j++) {
          const key = rkey(i, j);
          let c = rcells.get(key);
          if (!c) rcells.set(key, (c = []));
          c.push(p);
        }
    }
  }
}
// the nearest river point to (u, v), and how far off it is (or null)
const RN = { p: null, d: 0 };
export function riverNear(u, v) {
  const c = rcells.get(rkey(Math.floor(u / RCELL), Math.floor(v / RCELL)));
  if (!c) return null;
  let best = 1e9,
    bp = null;
  for (const p of c) {
    const d = (p.u - u) * (p.u - u) + (p.v - v) * (p.v - v);
    if (d < best) {
      best = d;
      bp = p;
    }
  }
  RN.p = bp;
  RN.d = Math.sqrt(best);
  return RN;
}
// the land with its terraces and river channels
export function rawH(u, v) {
  const h = terraced(u, v);
  const r = riverNear(u, v);
  if (!r || r.d > r.p.w + 26) return h;
  const p = r.p,
    bed = p.surf - 0.8 - p.w * 0.12;
  return Math.min(h, lerp(bed, h, sstep(p.w * 0.6, p.w + 26, r.d)));
}

// ---------------------------------------------------------------- the grid (8 m)
export const GS = 8,
  GE = 6400,
  GN = (2 * GE) / GS + 1;
export let grid = null;
const tick = () => new Promise((r) => setTimeout(r, 0));
// Where the market towns (and the extra village) go: searched for on the
// natural land, before the terraces level them. A market town is as near
// the middle of its island as the land allows: fairly level ground, well
// inland, not up a mountain, clear of the other settlements, the arena and
// the old airstrip. A village: low, level ground just up from the shore.
let townsPlaced = false;
function placeTowns() {
  if (townsPlaced) return;
  townsPlaced = true;
  const st = SITES.strip,
    [ax, az] = st.a,
    [bx, bz] = st.b,
    sl = Math.hypot(bx - ax, bz - az);
  const stripD = (u, v) => {
    const t = clamp(((u - ax) * (bx - ax) + (v - az) * (bz - az)) / (sl * sl), 0, 1);
    return Math.hypot(u - ax - (bx - ax) * t, v - az - (bz - az) * t);
  };
  // how far the land rises and falls within R of (u, v)
  const rough = (u, v, R) => {
    let lo = 1e9,
      hi = -1e9;
    for (let k = 0; k < 9; k++) {
      const a = (k / 8) * Math.PI * 2,
        rr = k === 8 ? 0 : R;
      const h = natural(u + Math.sin(a) * rr, v + Math.cos(a) * rr);
      lo = Math.min(lo, h);
      hi = Math.max(hi, h);
    }
    return hi - lo;
  };
  const search = (isl, r, market, relax) => {
    let cu = 0,
      cv = 0,
      w = 0,
      u0 = 1e9,
      u1 = -1e9,
      v0 = 1e9,
      v1 = -1e9;
    for (const l of isl.lobes) {
      const k = l.a * l.b;
      cu += l.u * k;
      cv += l.v * k;
      w += k;
      u0 = Math.min(u0, l.u - l.ext);
      u1 = Math.max(u1, l.u + l.ext);
      v0 = Math.min(v0, l.v - l.ext);
      v1 = Math.max(v1, l.v + l.ext);
    }
    cu /= w;
    cv /= w;
    const step = Math.max(35, (u1 - u0) / 70);
    let best = null,
      bs = 1e9;
    for (let v = v0; v <= v1; v += step)
      for (let u = u0; u <= u1; u += step) {
        if (!isl.lobes.some((l) => Math.hypot(u - l.u, v - l.v) < l.ext)) continue;
        const h = natural(u, v),
          inl = IN.inland;
        if (market ? h < 8 || h > (relax ? 240 : 170) || inl < (relax ? r * 0.6 : r + 80) : h < 3 || h > 30 || inl < 25 || inl > 170) continue;
        if (SETTLEMENTS.some((s) => Math.hypot(u - s.u, v - s.v) < s.r + r + (market ? 180 : 150))) continue;
        if (Math.hypot(u - SITES.arena.u, v - SITES.arena.v) < r + 260 || stripD(u, v) < r + 120) continue;
        const rg = rough(u, v, r * 0.6);
        if (rg > (market ? (relax ? 60 : 30) : relax ? 26 : 14)) continue;
        const sc = market ? Math.hypot(u - cu, v - cv) + h * 2 + rg * 6 : h + rg * 5 + Math.hypot(u - cu, v - cv) * 0.15;
        if (sc < bs) {
          bs = sc;
          best = { u, v };
        }
      }
    return best;
  };
  for (const isl of ISLANDS) {
    const M = MARKETS.find((m) => m.island === isl.name);
    if (M) {
      const r = clamp(isl.lobes[0].b * 0.3, 140, 230);
      const at = search(isl, r, true, false) || search(isl, r, true, true);
      if (at) SETTLEMENTS.push({ name: M.name, u: at.u, v: at.v, r, houses: Math.round(r * 0.17), folk: Math.round(r * 0.12), market: true, desc: M.desc });
      else console.info(`isles: no room for ${M.name} on ${isl.name}`);
    }
    for (const V of MORE_VILLAGES.filter((x) => x.island === isl.name)) {
      const at = search(isl, V.r, false, false) || search(isl, V.r, false, true);
      if (at) SETTLEMENTS.push({ name: V.name, u: at.u, v: at.v, r: V.r, houses: 11, folk: 9, desc: V.desc });
      else console.info(`isles: no room for ${V.name} on ${isl.name}`);
    }
  }
}
export async function buildIsleGrid(progress = () => {}) {
  if (grid) return grid;
  buildCoarse();
  placeTowns();
  buildRivers();
  const g = new Float32Array(GN * GN);
  let last = performance.now();
  for (let j = 0; j < GN; j++) {
    const v = -GE + j * GS;
    for (let i = 0; i < GN; i++) g[j * GN + i] = rawH(-GE + i * GS, v);
    if (performance.now() - last > 60) {
      progress(j / GN);
      await tick();
      last = performance.now();
    }
  }
  grid = g;
  buildGates();
  setIsleHeight(isleGround);
  return g;
}

// ---------------------------------------------------------------- the sea mist round the isles
// Three banks of mist stand out at sea off the west, east and north coasts
// (south of the isles there's only open ocean). Sail or fly out through one
// and you come out of the mist into the city's seas; come in from the city
// and you arrive out of one (main.js). Each bank follows its coast about
// GATE_OFF out, so wherever you come in the islands are close ahead.
// GATE.w[k]: the west bank's u at v = -GE + k * GATE_STEP; e likewise; n is
// the north bank's v at u = -GE + k * GATE_STEP.
const GATE_STEP = 50,
  GATE_OFF = 550, // how far off the outermost land in a ±GATE_WIN strip
  GATE_WIN = 600,
  GATE_NEAR = 300, // never closer than this to the land right beside it
  GATE_MAX = 5900, // (and never further out than this: the open sea ends past it)
  GATE_N = (2 * GE) / GATE_STEP + 1;
export const GATE = { w: null, e: null, n: null };
function buildGates() {
  // the outermost land along each 50 m strip (west: least u; east: most u; north: most v)
  const W = new Float32Array(GATE_N).fill(1e9),
    E = new Float32Array(GATE_N).fill(-1e9),
    N = new Float32Array(GATE_N).fill(-1e9);
  for (let j = 0; j < GN; j++)
    for (let i = 0; i < GN; i++) {
      if (grid[j * GN + i] < 0.04) continue;
      const u = -GE + i * GS,
        v = -GE + j * GS,
        kv = Math.round((v + GE) / GATE_STEP),
        ku = Math.round((u + GE) / GATE_STEP);
      if (u < W[kv]) W[kv] = u;
      if (u > E[kv]) E[kv] = u;
      if (v > N[ku]) N[ku] = v;
    }
  // out past the outermost land within `win` along the coast (sign: which way is out)
  const reach = (A, k, win, sign) => {
    let m = -1e9;
    const r = Math.round(win / GATE_STEP);
    for (let q = Math.max(0, k - r); q <= Math.min(GATE_N - 1, k + r); q++) if (A[q] * sign > m && Math.abs(A[q]) < 1e8) m = A[q] * sign;
    return m;
  };
  const line = (A, sign) => {
    const raw = new Float32Array(GATE_N);
    for (let k = 0; k < GATE_N; k++) {
      const m = reach(A, k, GATE_WIN, sign);
      raw[k] = m < -1e8 ? GATE_MAX : Math.min(GATE_MAX, Math.max(m + GATE_OFF, 1500)); // (no land at all along there: right out)
    }
    // smoothed (a bank with corners in it would turn the mist on and off as you sail along it)
    const out = new Float32Array(GATE_N),
      r = 8;
    for (let k = 0; k < GATE_N; k++) {
      let s = 0,
        n = 0;
      for (let q = Math.max(0, k - r); q <= Math.min(GATE_N - 1, k + r); q++) {
        s += raw[q];
        n++;
      }
      out[k] = sign * Math.min(GATE_MAX, Math.max(s / n, reach(A, k, 200, sign) + GATE_NEAR));
    }
    return out;
  };
  GATE.w = line(W, -1);
  GATE.e = line(E, 1);
  GATE.n = line(N, 1);
}
// where a bank is (local u for "w" / "e", at v = p; local v for "n", at u = p)
export function gateLine(side, p) {
  const A = GATE[side],
    f = clamp((p + GE) / GATE_STEP, 0, GATE_N - 1.001),
    k = Math.floor(f);
  return A[k] + (A[k + 1] - A[k]) * (f - k);
}
// how far out past each bank (local u, v) you are: negative short of it
export function gatePast(u, v) {
  return { w: gateLine("w", v) - u, e: u - gateLine("e", v), n: v - gateLine("n", u) };
}
export const gAt = (i, j) => grid[clamp(j, 0, GN - 1) * GN + clamp(i, 0, GN - 1)];
// The surface you stand on is exactly the drawn one (the near terrain is the
// 8 m grid, each cell split along its flatter diagonal — as the meshes do).
export function isleGround(u, v) {
  if (!grid) return rawH(u, v);
  const fx = (u + GE) / GS,
    fz = (v + GE) / GS;
  const i = Math.floor(fx),
    j = Math.floor(fz);
  if (i < 0 || j < 0 || i >= GN - 1 || j >= GN - 1) return -110;
  const tx = fx - i,
    tz = fz - j,
    k = j * GN + i;
  const ha = grid[k],
    hb = grid[k + 1],
    hc = grid[k + GN],
    hd = grid[k + GN + 1];
  if (Math.abs(ha - hd) < Math.abs(hb - hc))
    return tx >= tz ? ha + (hb - ha) * tx + (hd - hb) * tz : ha + (hc - ha) * tz + (hd - hc) * tx;
  return tx + tz <= 1 ? ha + (hb - ha) * tx + (hc - ha) * tz : hd + (hc - hd) * (1 - tx) + (hb - hd) * (1 - tz);
}
// smooth height (bilinear) and the surface normal's y, for placing things
export function isleSmooth(u, v) {
  const fx = clamp((u + GE) / GS, 0, GN - 1.001),
    fz = clamp((v + GE) / GS, 0, GN - 1.001);
  const i = Math.floor(fx),
    j = Math.floor(fz),
    tx = fx - i,
    tz = fz - j,
    k = j * GN + i;
  const a = grid[k] + (grid[k + 1] - grid[k]) * tx,
    b = grid[k + GN] + (grid[k + GN + 1] - grid[k + GN]) * tx;
  return a + (b - a) * tz;
}
export function isleNy(u, v, e = 8) {
  const dx = (isleSmooth(u + e, v) - isleSmooth(u - e, v)) / (2 * e),
    dz = (isleSmooth(u, v + e) - isleSmooth(u, v - e)) / (2 * e);
  return 1 / Math.hypot(dx, 1, dz);
}
// How far inland a point is (m; negative at sea) — for placing things
export const isleInland = (u, v) => inlandAt(u, v).inland;
