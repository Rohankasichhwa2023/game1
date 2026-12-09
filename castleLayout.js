// castleLayout.js — where Hogwarts stands in the Stormholm Isles and how it
// shapes the land round it. Plain maths, no Babylon: isleGen.js levels the
// terrain with it, castle.js builds on it, isles.js keeps the trees off it
// (and plants the Forbidden Forest beside it).
//
// The castle stands on the headland on the north side of the round cove on
// Eldholm's east coast (the cove is the Black Lake): a crag levelled at H
// with sheer drops to the cove and the sea, split by a ravine that the
// bridges cross. The plan follows the user's ground-floor map at 0.25 m a
// pixel (local X = (px - 1000) / 4, Y = (1000 - py) / 4), with the north
// block moved 14 m further north to make room for the ravine.
//
// Local coordinates: X east, Y north of CASTLE, in metres (the isles' u, v
// are CASTLE.u + X, CASTLE.v + Y; the world's x, z are ISLE.x + u, ISLE.z + v).
export const CASTLE = { u: 2580, v: 1850, H: 42 };

const hyp = Math.hypot;
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---------------------------------------------------------------- the Great Hall's frame
// The Great Hall, the entrance hall and the viaduct courtyard are turned
// ~35° from the rest: a runs along the hall (east-north-east), b across it.
export const GHF = { x: -36.25, y: -180, ang: 0.6075 };
const ca = Math.cos(GHF.ang),
  sa = Math.sin(GHF.ang);
export const GH_AXIS = [ca, sa];
export const ghToLocal = (a, b) => [GHF.x + a * ca - b * sa, GHF.y + a * sa + b * ca];

// ---------------------------------------------------------------- the crag
// Boxes the land is levelled to H under (with a 4 m margin), falling away
// over the next 36 m: { cx, cy, hw, hh, c, s } (c, s: the box's own x axis).
const R = (x0, x1, y0, y1) => ({ cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, hw: (x1 - x0) / 2, hh: (y1 - y0) / 2, c: 1, s: 0 });
const RG = (a0, a1, b0, b1) => {
  const [cx, cy] = ghToLocal((a0 + a1) / 2, (b0 + b1) / 2);
  return { cx, cy, hw: (a1 - a0) / 2, hh: (b1 - b0) / 2, c: ca, s: sa };
};
export const PLATEAU = [
  R(-95, 125, 34, 258), // the north block, the herbology garden, the north gate
  R(10, 97, -6, 40), // the gate block the viaduct comes into
  R(-125, -90, 38, 70), // the Quidditch storage
  R(-140, -15, -134, -17), // the south block
  R(-55, 8, -140, -48), // its terraces east of the courtyard
  R(-140, -30, -175, -125), // the grounds south of it
  R(-255, -150, -110, -40), // the clock tower and its courtyard
  R(-160, -125, -100, -50), // between them and the south block
  RG(-36, 98, -38, 27), // the Great Hall, the entrance hall, the viaduct courtyard
];
export function sdBox(X, Y, b) {
  const dx = X - b.cx,
    dy = Y - b.cy;
  const p = Math.abs(dx * b.c + dy * b.s) - b.hw,
    q = Math.abs(-dx * b.s + dy * b.c) - b.hh;
  return hyp(Math.max(p, 0), Math.max(q, 0)) + Math.min(Math.max(p, q), 0);
}
export function plateauDist(X, Y) {
  let d = 1e9;
  for (const b of PLATEAU) d = Math.min(d, sdBox(X, Y, b));
  return d;
}

// ---------------------------------------------------------------- the ravine
// Between the north and south blocks, then south-east under the viaduct and
// out to the sea. floor: its bed at each point, relative to H.
export const RAVINE = {
  pts: [[-215, 10], [-90, 8], [-20, 5], [25, -50], [80, -60], [175, -72]],
  floor: [0, -22, -24, -27, -33, -41],
  w0: 5, // half-width of the bed
  w1: 17, // half-width at the top of its walls
};
const RV = { d: 0, floor: 0 };
function ravineAt(X, Y) {
  const P = RAVINE.pts;
  let best = 1e9,
    fl = 0;
  for (let i = 0; i < P.length - 1; i++) {
    const [ax, ay] = P[i],
      [bx, by] = P[i + 1];
    const ex = bx - ax,
      ey = by - ay,
      t = Math.min(1, Math.max(0, ((X - ax) * ex + (Y - ay) * ey) / (ex * ex + ey * ey)));
    const d = hyp(X - ax - ex * t, Y - ay - ey * t);
    if (d < best) {
      best = d;
      fl = lerp(RAVINE.floor[i], RAVINE.floor[i + 1], t);
    }
  }
  RV.d = best;
  RV.floor = fl;
  return RV;
}

// ---------------------------------------------------------------- the grounds
// The Quidditch pitch, on a level shelf down towards Fjordheim: its long axis
// runs north-west (ang: from east toward north); a, b: the oval's half-axes.
export const PITCH = { x: -280, y: 310, ang: (3 * Math.PI) / 4, a: 78, b: 30, h: null };
const PITCH_BOX = { cx: PITCH.x, cy: PITCH.y, hw: PITCH.a + 24, hh: PITCH.b + 24, c: Math.cos(PITCH.ang), s: Math.sin(PITCH.ang) };
// the gamekeeper's hut, at the edge of the Forbidden Forest
export const HUT = { x: -190, y: 115, r: 16, h: null };

// The bridges (local ends; y: deck height above H): for castle.js, and to keep
// trees out from under them.
const VIA0 = ghToLocal(80, 19.5);
export const BRIDGES = {
  viaduct: { a: VIA0, b: [46.25, -1], y: 0, w: 6.5 },
  wooden: { a: [-33, -25], b: [-33, 37.75], y: 0.1, w: 4.4 },
  stone: { a: [-25, -31], b: [15, 2], y: 10, w: 3.6 },
  clock: { a: [-155.5, -74.25], b: [-128, -74.25], y: 13, w: 5.5 },
};
// the steps from the viaduct courtyard down the cliff to the boathouse: they
// start outside the gate in its south-east side and run straight down to the
// cove (BOAT_DIR, castle-local: the hall's -b, south-south-east)
export const BOAT_GATE = ghToLocal(60, -31.6);
export const BOAT_DIR = [sa, -ca];

function segDist(X, Y, a, b) {
  const ex = b[0] - a[0],
    ey = b[1] - a[1],
    t = Math.min(1, Math.max(0, ((X - a[0]) * ex + (Y - a[1]) * ey) / (ex * ex + ey * ey)));
  return hyp(X - a[0] - ex * t, Y - a[1] - ey * t);
}
const inZone = (X, Y) => X > -560 && X < 340 && Y > -360 && Y < 520;

// The land at isles point (u, v): h is the height so far (terraces and all),
// nat(u, v) the untouched land (for the shelves' own heights).
export function castleTerrain(u, v, h, nat) {
  const X = u - CASTLE.u,
    Y = v - CASTLE.v;
  if (!inZone(X, Y)) return h;
  const H = CASTLE.H;
  // the pitch and the hut: level shelves at the height of the land there
  const dp = sdBox(X, Y, PITCH_BOX);
  if (dp < 36) {
    PITCH.h ??= Math.max(8, nat(CASTLE.u + PITCH.x, CASTLE.v + PITCH.y));
    h = lerp(h, PITCH.h, 1 - sstep(0, 36, dp));
  }
  const dh = hyp(X - HUT.x, Y - HUT.y) - HUT.r;
  if (dh < 22) {
    HUT.h ??= Math.max(6, nat(CASTLE.u + HUT.x, CASTLE.v + HUT.y));
    h = lerp(h, HUT.h, 1 - sstep(0, 22, dh));
  }
  // the crag
  const d = plateauDist(X, Y);
  if (d < 40) h = lerp(h, H, 1 - sstep(4, 40, d));
  // the ravine cut through it
  const r = ravineAt(X, Y);
  if (r.d < RAVINE.w1) h = Math.min(h, lerp(H + r.floor, h, sstep(RAVINE.w0, RAVINE.w1, r.d)));
  return h;
}

// No trees or boulders here (isles point u, v): the castle and its grounds,
// the pitch, round the hut, under the bridges, on the steps to the boathouse.
export function castleClear(u, v) {
  const X = u - CASTLE.u,
    Y = v - CASTLE.v;
  if (!inZone(X, Y)) return false;
  if (plateauDist(X, Y) < 12) return true;
  if (sdBox(X, Y, PITCH_BOX) < 8) return true;
  if (hyp(X - HUT.x, Y - HUT.y) < HUT.r + 12) return true;
  for (const k in BRIDGES) if (segDist(X, Y, BRIDGES[k].a, BRIDGES[k].b) < BRIDGES[k].w / 2 + 8) return true;
  const g = BOAT_GATE;
  if (segDist(X, Y, g, [g[0] + BOAT_DIR[0] * 90, g[1] + BOAT_DIR[1] * 90]) < 12) return true;
  return false;
}

// The Forbidden Forest (0 … 1): thick woods west of the castle, up the
// mountain's foot, and round the cove's southern shore.
export function castleForest(u, v) {
  const X = u - CASTLE.u,
    Y = v - CASTLE.v;
  if (!inZone(X, Y) && !(X > -600 && X < 200 && Y > -480 && Y < -100)) return 0;
  const e1 = hyp((X + 340) / 170, (Y - 60) / 230),
    e2 = hyp((X + 180) / 260, (Y + 330) / 130);
  return Math.max(1 - sstep(0.7, 1.05, e1), 1 - sstep(0.7, 1.05, e2));
}

// The tracks round the grounds (isles u, v lists; isles.js adds them to its
// paths, so the ground is worn along them and the map shows them).
export function castlePaths() {
  const L = [
    // the north gate, down to the pitch and on to Fjordheim
    [[-32, 262], [-95, 272], [-180, 262], [-228, 250]],
    [[-332, 370], [-400, 410], [-470, 455], [-525, 485]],
    // the clock tower courtyard's gate, out to the hut and the forest
    [[-252, -75], [-290, -62], [-275, 10], [-225, 80], [-200, 104]],
    [[-182, 128], [-150, 200], [-100, 266]],
    [[-290, -62], [-380, -40], [-450, 10]],
  ];
  return L.map((pts) => pts.map(([X, Y]) => [CASTLE.u + X, CASTLE.v + Y]));
}
