// castle.js — Hogwarts, on its crag above the cove (the Black Lake) on
// Eldholm's east coast in the Stormholm Isles. The plan follows the user's
// ground-floor map; castleLayout.js says where it stands and levels the land
// for it (the crag, the ravine between the north and south blocks, the
// Quidditch pitch's and the hut's shelves).
//
// What's here:
//   the north block — the long ranges round the cloister and the North
//     courtyard, the Astronomy Tower and its courtyard, the Divination tower,
//     the gate block the viaduct comes into, the Hooch wing and the north
//     gate, the herbology garden with its greenhouses;
//   the south block — its ranges round the inner courtyard, the great round
//     keep, Gryffindor tower, the terraces;
//   the clock tower and its courtyard;
//   the Great Hall (walk in: four house tables, the high table, floating
//     candles, the starry ceiling) and the entrance hall with its stairs,
//     the viaduct courtyard;
//   the bridges — the viaduct, the covered wooden bridge, the high stone
//     bridge, the clock tower's gallery;
//   the steps down the cliff to the boathouse (rowing boats moored there);
//   the Quidditch pitch, the gamekeeper's hut.
// The other rooms are solid: the ranges are walls and roofs, their windows
// lit at night. Everything is merged into one mesh per material.
import { scene, glow, canvasTex, addSolidR, C3, hex } from "./engine.js";
import { ISLE } from "./realm.js";
import { CASTLE, GHF, BRIDGES, BOAT_GATE, BOAT_DIR, PITCH, HUT } from "./castleLayout.js";

const H = CASTLE.H;
const PI = Math.PI,
  hyp = Math.hypot;
const sstep = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
let seed = 7741;
const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rr = (a, b) => a + (b - a) * R();

// ---------------------------------------------------------------- frames
// A frame: an origin in castle-local metres (X east, Y north) and a turn;
// a runs along ang (from east toward north), b across it.
let OX = 0,
  OZ = 0,
  GROUND = null;
const frame = (x, y, ang = 0) => ({ x, y, ang, c: Math.cos(ang), s: Math.sin(ang) });
const NF = frame(0, 0);
const GF = frame(GHF.x, GHF.y, GHF.ang); // the Great Hall's
const lx = (F, a, b) => F.x + a * F.c - b * F.s;
const ly = (F, a, b) => F.y + a * F.s + b * F.c;
const P = (F, a, b, y) => [OX + lx(F, a, b), y, OZ + ly(F, a, b)];
const dirW = (F, na, nb) => [na * F.c - nb * F.s, 0, na * F.s + nb * F.c];
const segFrame = (p, q) => frame(p[0], p[1], Math.atan2(q[1] - p[1], q[0] - p[0]));
// a frame turned a quarter: its (a, b) = this one's (b, -a)
const quarter = (F) => frame(F.x, F.y, F.ang + PI / 2);
const gL = (X, Y) => GROUND(CASTLE.u + X, CASTLE.v + Y);
const gF = (F, a, b) => gL(lx(F, a, b), ly(F, a, b));

// ---------------------------------------------------------------- geometry bins
// one list of triangles per material, merged into a mesh each at the end
let B = {};
const bin = (k) => (B[k] ??= { p: [], n: [], uv: [], i: [] });
// m × m texture tiles per material (wall textures: one window per tile)
const TILE = { wall: [4, 4.5], hall: [6.5, 20], plinth: [2.4, 1.2], pave: [2.5, 2.5], roof: [2.6, 2.6], wood: [2.2, 2.2], glass: [3, 2.2], hutStone: [2.5, 2.5], thatch: [3, 3], stars: [16, 16] };
const tileOf = (k) => TILE[k] || [2, 2];
const WALLISH = { wall: 1, hall: 1 };
const PL = H + 0.8; // (walls are plain stone up to here: the windows start above)

// A convex polygon (world points), with its uvs and one normal n (or one per
// point, ns). Babylon's front face is the side the polygon's right-hand
// normal points away from: the winding is set from n.
function poly(k, pts, uvs, n, ns) {
  const b = bin(k),
    o = b.p.length / 3;
  let nx = 0,
    ny = 0,
    nz = 0;
  if (ns) for (const m of ns) (nx += m[0]), (ny += m[1]), (nz += m[2]);
  else {
    const l = hyp(n[0], n[1], n[2]) || 1;
    nx = n[0] / l;
    ny = n[1] / l;
    nz = n[2] / l;
  }
  for (let i = 0; i < pts.length; i++) {
    const q = pts[i];
    b.p.push(q[0], q[1], q[2]);
    if (ns) b.n.push(ns[i][0], ns[i][1], ns[i][2]);
    else b.n.push(nx, ny, nz);
    b.uv.push(uvs[i][0], uvs[i][1]);
  }
  // (Newell's normal: sound even with a repeated point)
  const [ox, oy, oz] = pts[0];
  let ax = 0,
    ay = 0,
    az = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i],
      q = pts[(i + 1) % pts.length];
    const px = p[0] - ox,
      py = p[1] - oy,
      pz = p[2] - oz,
      qx = q[0] - ox,
      qy = q[1] - oy,
      qz = q[2] - oz;
    ax += (py - qy) * (pz + qz);
    ay += (pz - qz) * (px + qx);
    az += (px - qx) * (py + qy);
  }
  const flip = ax * nx + ay * ny + az * nz > 0;
  for (let i = 1; i < pts.length - 1; i++) flip ? b.i.push(o, o + i + 1, o + i) : b.i.push(o, o + i, o + i + 1);
}

// one face of a wall from p to q (frame points [a, b]), y0 … y1: wall
// textures get a whole number of windows across it and plain stone below PL
function wallQuad(k, F, p, q, y0, y1, n, o) {
  const len = hyp(q[0] - p[0], q[1] - p[1]);
  if (len < 1e-3 || y1 - y0 < 1e-3) return;
  if (WALLISH[k] && len < tileOf(k)[0] * 0.45) k = "plinth"; // (too narrow for a window)
  if (WALLISH[k] && o.plinth !== false && y0 < PL - 0.01 && y1 > PL + 0.01) {
    wallQuad("plinth", F, p, q, y0, PL, n, o);
    y0 = PL;
  }
  const [tw, th] = tileOf(k);
  const nu = WALLISH[k] ? Math.max(1, Math.round(len / tw)) : len / tw;
  const vy0 = WALLISH[k] ? (o.vy0 ?? H) : 0;
  const v0 = (y0 - vy0) / th,
    v1 = (y1 - vy0) / th;
  poly(
    k,
    [P(F, p[0], p[1], y0), P(F, q[0], q[1], y0), P(F, q[0], q[1], y1), P(F, p[0], p[1], y1)],
    [
      [0, v0],
      [nu, v0],
      [nu, v1],
      [0, v1],
    ],
    n,
  );
}
// a level rectangle (up = 1 faces up, -1 down); uvs from castle-local position
function flat(k, F, a0, a1, b0, b1, y, up) {
  const [tw] = tileOf(k);
  const c = [
    [a0, b0],
    [a1, b0],
    [a1, b1],
    [a0, b1],
  ];
  poly(
    k,
    c.map(([a, b]) => P(F, a, b, y)),
    c.map(([a, b]) => [lx(F, a, b) / tw, ly(F, a, b) / tw]),
    [0, up, 0],
  );
}
function solid(F, a0, a1, b0, b1, y0, y1) {
  const [x, , z] = P(F, (a0 + a1) / 2, (b0 + b1) / 2, 0);
  return addSolidR(x, z, -F.ang, (a1 - a0) / 2, (b1 - b0) / 2, y0, y1);
}
// A box in frame F. o.skip: faces left out ("a0", "a1", "b0", "b1", "t"),
// o.bottom: draw its underside, o.solid: false for no collider.
function boxF(F, k, a0, a1, b0, b1, y0, y1, o = {}) {
  const sk = o.skip || "";
  if (!sk.includes("a0")) wallQuad(k, F, [a0, b1], [a0, b0], y0, y1, dirW(F, -1, 0), o);
  if (!sk.includes("a1")) wallQuad(k, F, [a1, b0], [a1, b1], y0, y1, dirW(F, 1, 0), o);
  if (!sk.includes("b0")) wallQuad(k, F, [a0, b0], [a1, b0], y0, y1, dirW(F, 0, -1), o);
  if (!sk.includes("b1")) wallQuad(k, F, [a1, b1], [a0, b1], y0, y1, dirW(F, 0, 1), o);
  if (!sk.includes("t")) flat(o.topK ?? (WALLISH[k] ? "plinth" : k), F, a0, a1, b0, b1, y1, 1);
  if (o.bottom) flat(o.botK ?? (WALLISH[k] ? "plinth" : k), F, a0, a1, b0, b1, y0, -1);
  if (o.solid !== false) return solid(F, a0, a1, b0, b1, y0, y1);
  return null;
}
// a box along a castle-local segment p → q, th thick
function segBox(k, p, q, th, y0, y1, o = {}) {
  const F = segFrame(p, q);
  return boxF(F, k, 0, hyp(q[0] - p[0], q[1] - p[1]), -th / 2, th / 2, y0, y1, o);
}
// A box with openings through it at the bottom: gaps [{ c, w, h }] spaced
// along `along` ("a" or "b"), each with a lintel over it (its underside the
// opening's ceiling) up to the top.
function cutBox(F, k, a0, a1, b0, b1, y0, y1, along, gaps, o = {}) {
  const lo = along === "a" ? a0 : b0,
    hi = along === "a" ? a1 : b1;
  const G = gaps.map((g) => [g.c - g.w / 2, g.c + g.w / 2, g.h]).sort((x, y) => x[0] - y[0]);
  const piece = (s0, s1, yy0, oo) => (along === "a" ? boxF(F, k, s0, s1, b0, b1, yy0, y1, oo) : boxF(F, k, a0, a1, s0, s1, yy0, y1, oo));
  let cur = lo;
  for (const [g0, g1, gh] of G) {
    if (g0 > cur + 0.01) piece(cur, g0, y0, o);
    piece(g0, g1, gh, { ...o, skip: (o.skip || "") + (along === "a" ? "a0a1" : "b0b1"), bottom: true });
    cur = g1;
  }
  if (hi > cur + 0.01) piece(cur, hi, y0, o);
}

// ---------------------------------------------------------------- round things
function cap(k, x, z, r, y, n, rot, up) {
  const [tw] = tileOf(k),
    pts = [],
    uv = [];
  for (let i = 0; i < n; i++) {
    const t = rot + (2 * PI * i) / n,
      px = r * Math.cos(t),
      pz = r * Math.sin(t);
    pts.push([x + px, y, z + pz]);
    uv.push([px / tw, pz / tw]);
  }
  poly(k, pts, uv, [0, up, 0]);
}
// an n-sided prism round (x, z) (world), r to its corners
function prism(k, x, z, r, y0, y1, n, o = {}) {
  const rot = o.rot ?? PI / n;
  if (WALLISH[k] && o.plinth !== false && y0 < PL - 0.01 && y1 > PL + 0.01) {
    prism("plinth", x, z, r, y0, PL, n, { ...o, top: false, bottom: false });
    y0 = PL;
  }
  const [tw, th] = tileOf(k);
  const L = 2 * r * Math.sin(PI / n);
  const nu = WALLISH[k] ? Math.max(1, Math.round(L / tw)) : L / tw;
  const vy0 = WALLISH[k] ? (o.vy0 ?? H) : 0;
  const v0 = (y0 - vy0) / th,
    v1 = (y1 - vy0) / th;
  for (let i = 0; i < n; i++) {
    const t0 = rot + (2 * PI * i) / n,
      t1 = rot + (2 * PI * (i + 1)) / n,
      tm = (t0 + t1) / 2;
    const c0 = Math.cos(t0),
      s0 = Math.sin(t0),
      c1 = Math.cos(t1),
      s1 = Math.sin(t1);
    const pts = [
      [x + r * c0, y0, z + r * s0],
      [x + r * c1, y0, z + r * s1],
      [x + r * c1, y1, z + r * s1],
      [x + r * c0, y1, z + r * s0],
    ];
    const u0 = WALLISH[k] ? 0 : i * nu,
      u1 = u0 + nu;
    const uv = [
      [u0, v0],
      [u1, v0],
      [u1, v1],
      [u0, v1],
    ];
    if (o.smooth)
      poly(k, pts, uv, null, [
        [c0, 0, s0],
        [c1, 0, s1],
        [c1, 0, s1],
        [c0, 0, s0],
      ]);
    else poly(k, pts, uv, [Math.cos(tm), 0, Math.sin(tm)]);
  }
  if (o.top) cap(o.capK ?? (WALLISH[k] ? "plinth" : k), x, z, r, y1, n, rot, 1);
  if (o.bottom) cap(o.capK ?? (WALLISH[k] ? "plinth" : k), x, z, r, y0, n, rot, -1);
}
function cone(k, x, z, r, y0, h, n, rot = PI / n) {
  const [tw, th] = tileOf(k);
  const ap = r * Math.cos(PI / n),
    L = 2 * r * Math.sin(PI / n),
    sl = hyp(h, ap);
  for (let i = 0; i < n; i++) {
    const t0 = rot + (2 * PI * i) / n,
      t1 = rot + (2 * PI * (i + 1)) / n,
      tm = (t0 + t1) / 2;
    poly(
      k,
      [
        [x + r * Math.cos(t0), y0, z + r * Math.sin(t0)],
        [x + r * Math.cos(t1), y0, z + r * Math.sin(t1)],
        [x, y0 + h, z],
      ],
      [
        [0, 0],
        [L / tw, 0],
        [L / (2 * tw), sl / th],
      ],
      [h * Math.cos(tm), ap, h * Math.sin(tm)],
    );
  }
}
// a ring (torus) standing upright, facing along the horizontal unit axis
function torus(k, cx, cy, cz, Rr, r, axis) {
  const side = [-axis[2], 0, axis[0]],
    NU = 24,
    NV = 6;
  const pt = (i, j) => {
    const t = (2 * PI * i) / NU,
      f = (2 * PI * j) / NV;
    const e = [Math.cos(t) * side[0], Math.sin(t), Math.cos(t) * side[2]];
    const nn = [Math.cos(f) * e[0] + Math.sin(f) * axis[0], Math.cos(f) * e[1], Math.cos(f) * e[2] + Math.sin(f) * axis[2]];
    return [[cx + Rr * e[0] + r * nn[0], cy + Rr * e[1] + r * nn[1], cz + Rr * e[2] + r * nn[2]], nn];
  };
  for (let i = 0; i < NU; i++)
    for (let j = 0; j < NV; j++) {
      const q = [pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)];
      poly(
        k,
        q.map((e) => e[0]),
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
        null,
        q.map((e) => e[1]),
      );
    }
}
// a squashed ball (pumpkins)
function blob(k, x, y, z, r, sy) {
  const NU = 10,
    NV = 6;
  const pt = (i, j) => {
    const t = (2 * PI * i) / NU,
      f = -PI / 2 + (PI * j) / NV;
    const nn = [Math.cos(f) * Math.cos(t), Math.sin(f), Math.cos(f) * Math.sin(t)];
    return [[x + r * nn[0], y + r * sy * nn[1], z + r * nn[2]], nn];
  };
  for (let i = 0; i < NU; i++)
    for (let j = 0; j < NV; j++) {
      const q = [pt(i, j), pt(i + 1, j), pt(i + 1, j + 1), pt(i, j + 1)];
      poly(
        k,
        q.map((e) => e[0]),
        [
          [i / NU, j / NV],
          [(i + 1) / NU, j / NV],
          [(i + 1) / NU, (j + 1) / NV],
          [i / NU, (j + 1) / NV],
        ],
        null,
        q.map((e) => e[1]),
      );
    }
}
// an upright disc facing along the horizontal unit d (clock faces)
function disc(k, cx, cy, cz, r, d) {
  const side = [-d[2], 0, d[0]],
    pts = [],
    uv = [];
  for (let i = 0; i < 24; i++) {
    const t = (2 * PI * i) / 24,
      c = Math.cos(t),
      s = Math.sin(t);
    pts.push([cx + r * c * side[0], cy + r * s, cz + r * c * side[2]]);
    uv.push([0.5 + 0.5 * c, 0.5 + 0.5 * s]);
  }
  poly(k, pts, uv, d);
}
// a round thing's collider: a cross of two flat boxes and a square, inside
// the octagon (a square and a turned square would poke out to 1.3 r)
const octSolid = (x, z, r, y0, y1) => {
  const p = r * 0.924,
    s = r * 0.383,
    m = r * 0.653;
  addSolidR(x, z, 0, p, s, y0, y1);
  addSolidR(x, z, 0, s, p, y0, y1);
  addSolidR(x, z, 0, m, m, y0, y1);
};

// ---------------------------------------------------------------- buildings
const FOOT = []; // (footprints for the map: castle-local polygons)
function foot(F, a0, a1, b0, b1) {
  FOOT.push(
    [
      [a0, b0],
      [a1, b0],
      [a1, b1],
      [a0, b1],
    ].map(([a, b]) => [lx(F, a, b), ly(F, a, b)]),
  );
}
function footC(X, Y, r) {
  const p = [];
  for (let i = 0; i < 8; i++) p.push([X + r * Math.cos((i * PI) / 4), Y + r * Math.sin((i * PI) / 4)]);
  FOOT.push(p);
}
function pinnacle(x, z, y) {
  prism("plinth", x, z, 0.75, y - 1, y + 1.6, 6, { top: true });
  cone("roof", x, z, 0.95, y + 1.6, 3.4, 6);
}
// A pitched roof over a rectangle at y (the ridge along its longer side),
// stone gable ends; steps of collider under it.
function gable(F, a0, a1, b0, b1, y, rise, o = {}) {
  if (a1 - a0 < b1 - b0) return gable(quarter(F), b0, b1, -a1, -a0, y, rise, o);
  const rk = o.roofK ?? "roof",
    wk = o.k ?? "wall",
    ov = o.over ?? 0.6;
  const half = (b1 - b0) / 2,
    bm = (b0 + b1) / 2,
    sl = rise / half;
  const A0 = a0 - ov * 0.7,
    A1 = a1 + ov * 0.7,
    ye = y - ov * sl;
  const [tw, th] = tileOf(rk),
    slant = hyp(half + ov, rise + ov * sl),
    L = hyp(rise, half);
  for (const sd of [-1, 1]) {
    const be = bm + sd * (half + ov);
    const n = dirW(F, 0, (sd * rise) / L);
    n[1] = half / L;
    poly(
      rk,
      [P(F, A0, be, ye), P(F, A1, be, ye), P(F, A1, bm, y + rise), P(F, A0, bm, y + rise)],
      [
        [0, 0],
        [(A1 - A0) / tw, 0],
        [(A1 - A0) / tw, slant / th],
        [0, slant / th],
      ],
      n,
    );
  }
  const [gw, gh] = tileOf(wk);
  const nu = WALLISH[wk] ? Math.max(1, Math.round((b1 - b0) / gw)) : (b1 - b0) / gw;
  const vy0 = WALLISH[wk] ? H : 0,
    v0 = (y - vy0) / gh,
    v1 = (y + rise - vy0) / gh;
  for (const [a, sd] of [
    [a0, -1],
    [a1, 1],
  ])
    poly(
      wk,
      [P(F, a, b0, y), P(F, a, b1, y), P(F, a, bm, y + rise)],
      [
        [0, v0],
        [nu, v0],
        [nu / 2, v1],
      ],
      dirW(F, sd, 0),
    );
  if (o.solid !== false) {
    solid(F, a0, a1, b0, b1, y, y + rise * 0.3);
    solid(F, a0, a1, bm - half * 0.5, bm + half * 0.5, y, y + rise * 0.7);
  }
}
// a walk of battlements round a flat top
function battlements(F, a0, a1, b0, b1, top) {
  const t = 0.6;
  for (const [p0, p1, q0, q1] of [
    [a0, a1, b0, b0 + t],
    [a0, a1, b1 - t, b1],
    [a0, a0 + t, b0 + t, b1 - t],
    [a1 - t, a1, b0 + t, b1 - t],
  ]) {
    boxF(F, "plinth", p0, p1, q0, q1, top, top + 0.9);
    const alongA = p1 - p0 > q1 - q0,
      L = alongA ? p1 - p0 : q1 - q0,
      n = Math.max(1, Math.floor(L / 2.2)),
      st = L / n;
    for (let i = 0; i < n; i++) {
      const s = (alongA ? p0 : q0) + (i + 0.25) * st,
        e = s + st * 0.5;
      if (alongA) boxF(F, "plinth", s, e, q0, q1, top + 0.9, top + 1.8, { solid: false });
      else boxF(F, "plinth", p0, p1, s, e, top + 0.9, top + 1.8, { solid: false });
    }
  }
}
// A range: a block of walls to H + h under a pitched roof, from 10 m down
// (the crag's edges fall away under some). pass: archways through it at
// ground level [{ axis: the way you walk through ("a" / "b"), at, w, h }].
function range(F, a0, a1, b0, b1, h, o = {}) {
  const top = H + h,
    base = o.base ?? H - 10,
    k = o.k ?? "wall";
  const pass = o.pass || [];
  const along = pass.length && pass[0].axis === "a" ? "b" : "a";
  cutBox(
    F,
    k,
    a0,
    a1,
    b0,
    b1,
    base,
    top,
    along,
    pass.map((p) => ({ c: p.at, w: p.w ?? 5, h: H + (p.h ?? 5.5) })),
  );
  for (const p of pass) {
    const w = p.w ?? 5;
    if (along === "b") flat("pave", F, a0, a1, p.at - w / 2, p.at + w / 2, H + 0.1, 1);
    else flat("pave", F, p.at - w / 2, p.at + w / 2, b0, b1, H + 0.1, 1);
  }
  if (o.battle) battlements(F, a0, a1, b0, b1, top);
  else if (o.roof !== false) gable(F, a0, a1, b0, b1, top, o.rise ?? Math.min(Math.min(a1 - a0, b1 - b0) * 0.55, 14), o);
  if (o.pinn)
    for (const [a, b] of [
      [a0, b0],
      [a1, b0],
      [a1, b1],
      [a0, b1],
    ]) {
      const [x, , z] = P(F, a, b, 0);
      pinnacle(x, z, top);
    }
  foot(F, a0, a1, b0, b1);
}
// A tower (centre X, Y in o.F, castle-local by default), r to its corners,
// walls to H + h; o.upper: a narrower stage on top { r, h }; o.cone: its
// roof's height.
function tower(X, Y, r, h, o = {}) {
  const F = o.F ?? NF;
  const [x, , z] = P(F, X, Y, 0);
  const n = o.n ?? (r >= 7 ? 16 : 8),
    sm = n > 8,
    base = o.base ?? H - 10,
    k = o.k ?? "wall";
  let y1 = H + h,
    rt = r;
  prism(k, x, z, r, base, y1, n, { smooth: sm });
  prism("plinth", x, z, r + 0.5, y1 - 0.9, y1, n, { smooth: sm, top: true, bottom: true });
  octSolid(x, z, r, base, y1);
  if (o.upper) {
    const y2 = H + o.upper.h;
    rt = o.upper.r;
    prism(k, x, z, rt, y1, y2, n, { smooth: sm });
    prism("plinth", x, z, rt + 0.5, y2 - 0.9, y2, n, { smooth: sm, top: true, bottom: true });
    octSolid(x, z, rt, y1, y2);
    y1 = y2;
  }
  const ch = o.cone ?? rt * 2.4,
    cr = rt + 0.9;
  cone("roof", x, z, cr, y1, ch, n);
  cone("metal", x, z, 0.22, y1 + ch - 0.4, 2.6, 6);
  octSolid(x, z, cr * 0.55, y1, y1 + ch * 0.45);
  footC(x - OX, z - OZ, r);
  return { x, z, top: y1 };
}
// a low wall along a castle-local polyline, with gaps [[s0, s1], …] (metres along it)
function lowWall(pts, h, gaps = [], th = 0.7, k = "plinth") {
  let s = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const p = pts[i],
      q = pts[i + 1],
      L = hyp(q[0] - p[0], q[1] - p[1]),
      F = segFrame(p, q);
    let cur = 0;
    const cuts = gaps.map(([g0, g1]) => [g0 - s, g1 - s]).filter(([g0, g1]) => g1 > 0 && g0 < L);
    cuts.sort((x, y) => x[0] - y[0]);
    for (const [g0, g1] of cuts) {
      if (g0 > cur + 0.05) boxF(F, k, cur, g0, -th / 2, th / 2, H - 1.5, H + h);
      cur = Math.max(cur, g1);
    }
    if (L > cur + 0.05) boxF(F, k, cur, L, -th / 2, th / 2, H - 1.5, H + h);
    s += L;
  }
}
function fountain(x, z, y = H) {
  prism("plinth", x, z, 3.2, y - 0.5, y + 0.7, 8);
  cap("water", x, z, 3.0, y + 0.5, 8, PI / 8, 1);
  prism("plinth", x, z, 0.5, y, y + 2.4, 8);
  prism("plinth", x, z, 1.4, y + 2.4, y + 2.8, 8, { bottom: true });
  cap("water", x, z, 1.3, y + 2.75, 8, PI / 8, 1);
  octSolid(x, z, 3.2, y - 0.5, y + 0.7);
}
// A bridge on arches: a deck from p to q (castle-local) with its top at
// `top`, piers down to the ground every ~span m where the ground is low.
function archBridge(p, q, top, w, o = {}) {
  const F = segFrame(p, q),
    L = hyp(q[0] - p[0], q[1] - p[1]),
    hw = w / 2,
    slab = o.slab ?? 1.4,
    yb = top - slab;
  boxF(F, "plinth", 0, L, -hw, hw, yb, top, { topK: "pave", bottom: true, skip: "a0a1" });
  if (o.parapet !== false) {
    boxF(F, "plinth", 0, L, -hw, -hw + 0.45, top, top + 1.1, { skip: "a0a1" });
    boxF(F, "plinth", 0, L, hw - 0.45, hw, top, top + 1.1, { skip: "a0a1" });
  }
  const n = Math.max(1, Math.round(L / (o.span ?? 11)));
  const sup = [[0, 0]];
  for (let i = 1; i < n; i++) {
    const a = (i * L) / n,
      g = Math.min(gF(F, a, -hw), gF(F, a, hw), gF(F, a, 0));
    if (g > yb - 2.5) continue;
    boxF(F, "plinth", a - 1.2, a + 1.2, -hw - 0.3, hw + 0.3, g - 4, yb, { skip: "t" });
    sup.push([a, 1.2]);
  }
  sup.push([L, 0]);
  const [tw, th] = tileOf("plinth");
  for (let i = 0; i < sup.length - 1; i++) {
    const c0 = sup[i][0] + sup[i][1],
      c1 = sup[i + 1][0] - sup[i + 1][1],
      r = (c1 - c0) / 2,
      cm = (c0 + c1) / 2;
    const crown = yb - 0.6,
      spring = crown - r;
    if (gF(F, cm, 0) > crown - 1.5) continue; // (the deck is on the ground here)
    const m = 12;
    for (let j = 0; j < m; j++) {
      const t0 = PI - (PI * j) / m,
        t1 = PI - (PI * (j + 1)) / m,
        tm = (t0 + t1) / 2;
      const A0 = cm + r * Math.cos(t0),
        Y0 = spring + r * Math.sin(t0),
        A1 = cm + r * Math.cos(t1),
        Y1 = spring + r * Math.sin(t1);
      for (const sd of [-1, 1]) {
        const b = sd * hw;
        poly(
          "plinth",
          [P(F, A0, b, Y0), P(F, A1, b, Y1), P(F, A1, b, yb), P(F, A0, b, yb)],
          [
            [A0 / tw, Y0 / th],
            [A1 / tw, Y1 / th],
            [A1 / tw, yb / th],
            [A0 / tw, yb / th],
          ],
          dirW(F, 0, sd),
        );
      }
      const nn = dirW(F, -Math.cos(tm), 0);
      nn[1] = -Math.sin(tm);
      poly(
        "plinth",
        [P(F, A0, -hw, Y0), P(F, A1, -hw, Y1), P(F, A1, hw, Y1), P(F, A0, hw, Y0)],
        [
          [0, (j * r * 0.26) / th],
          [0, ((j + 1) * r * 0.26) / th],
          [w / tw, ((j + 1) * r * 0.26) / th],
          [w / tw, (j * r * 0.26) / th],
        ],
        nn,
      );
    }
  }
  return F;
}
// a glasshouse: a low wall and a glass barrel vault (along the longer side)
function greenhouse(F, a0, a1, b0, b1) {
  if (a1 - a0 < b1 - b0) return greenhouse(quarter(F), b0, b1, -a1, -a0);
  const yw = H + 0.9,
    rad = (b1 - b0) / 2,
    bm = (b0 + b1) / 2,
    sq = 0.85,
    m = 10;
  boxF(F, "plinth", a0, a1, b0, b1, H - 1, yw, { skip: "t" });
  flat("pave", F, a0, a1, b0, b1, yw, 1);
  const [tw, th] = tileOf("glass");
  for (let j = 0; j < m; j++) {
    const t0 = (PI * j) / m,
      t1 = (PI * (j + 1)) / m;
    const n0 = dirW(F, 0, Math.cos(t0)),
      n1 = dirW(F, 0, Math.cos(t1));
    n0[1] = Math.sin(t0);
    n1[1] = Math.sin(t1);
    const p0 = [bm + rad * Math.cos(t0), yw + rad * sq * Math.sin(t0)],
      p1 = [bm + rad * Math.cos(t1), yw + rad * sq * Math.sin(t1)];
    const v0 = (j * PI * rad) / m / th,
      v1 = ((j + 1) * PI * rad) / m / th;
    poly(
      "glass",
      [P(F, a0, p0[0], p0[1]), P(F, a1, p0[0], p0[1]), P(F, a1, p1[0], p1[1]), P(F, a0, p1[0], p1[1])],
      [
        [0, v0],
        [(a1 - a0) / tw, v0],
        [(a1 - a0) / tw, v1],
        [0, v1],
      ],
      null,
      [n0, n0, n1, n1],
    );
  }
  for (const [a, sd] of [
    [a0, -1],
    [a1, 1],
  ]) {
    const pts = [],
      uv = [];
    for (let j = 0; j <= m; j++) {
      const t = (PI * j) / m,
        b = bm + rad * Math.cos(t),
        y = yw + rad * sq * Math.sin(t);
      pts.push(P(F, a, b, y));
      uv.push([(b - b0) / tw, (y - yw) / th]);
    }
    poly("glass", pts, uv, dirW(F, sd, 0));
  }
  solid(F, a0, a1, b0, b1, yw, yw + rad * sq * 0.8);
  foot(F, a0, a1, b0, b1);
}

// ---------------------------------------------------------------- textures
function ashlar(ctx, W, Hh, rowH, lo, hi) {
  ctx.fillStyle = "#4d473e";
  ctx.fillRect(0, 0, W, Hh);
  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, W, Hh);
  ctx.clip();
  for (let y = 0; y < Hh - 0.5; y += rowH) {
    const s = -R() * rowH * 2;
    let x = s;
    while (x < s + W - 1) {
      let bw = rowH * (1.5 + R() * 1.6);
      if (s + W - (x + bw) < rowH) bw = s + W - x;
      const v = lo + R() * (hi - lo);
      ctx.fillStyle = `rgb(${v | 0},${(v * 0.95) | 0},${(v * 0.84) | 0})`;
      for (const off of [0, W]) ctx.fillRect(x + off + 1, y + 1, bw - 2, rowH - 2);
      ctx.fillStyle = "rgba(255,250,235,0.07)";
      for (const off of [0, W]) ctx.fillRect(x + off + 1, y + 1, bw - 2, 2);
      x += bw;
    }
  }
  // weathering streaks
  for (let i = 0; i < W / 3; i++) {
    ctx.fillStyle = `rgba(40,38,30,${R() * 0.12})`;
    ctx.fillRect(R() * W, R() * Hh, 1 + R() * 2, 6 + R() * 30);
  }
  ctx.restore();
}
function lancetPath(ctx, cx, yb, ys, w) {
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, yb);
  ctx.lineTo(cx - w / 2, ys);
  ctx.arc(cx + w / 2, ys, w, PI, PI + PI / 3);
  ctx.arc(cx - w / 2, ys, w, -PI / 3, 0);
  ctx.lineTo(cx + w / 2, yb);
  ctx.closePath();
}
// one window in a wall tile: x, y offset of the tile; lit: the night version
function wallWindow(ctx, ox, oy, lit, on) {
  const cx = ox + 64,
    yb = oy + 94,
    ys = oy + 40,
    w = 34;
  if (!lit) {
    ctx.fillStyle = "#b3a78f";
    lancetPath(ctx, cx, yb + 3, ys, w + 8);
    ctx.fill();
    ctx.fillStyle = "#968a74";
    ctx.fillRect(cx - w / 2 - 6, yb + 2, w + 12, 5);
  }
  ctx.fillStyle = lit ? (on ? `rgb(255,${180 + R() * 40},${90 + R() * 50})` : "#000") : "#232a31";
  lancetPath(ctx, cx, yb, ys, w);
  ctx.fill();
  if (!lit) {
    ctx.fillStyle = "rgba(160,180,200,0.18)";
    ctx.fillRect(cx - w / 2 + 2, ys - 4, 8, yb - ys);
  }
  ctx.fillStyle = lit ? "#000" : "#8c8270";
  ctx.fillRect(cx - 1, ys - 22, 2, yb - ys + 22);
  ctx.fillRect(cx - w / 2, oy + 66, w, 2);
}
function hallWindow(ctx, lit) {
  const cx = 64,
    yb = 435,
    ys = 141,
    w = 63;
  if (!lit) {
    ctx.fillStyle = "#b3a78f";
    lancetPath(ctx, cx, yb + 4, ys, w + 10);
    ctx.fill();
  }
  ctx.fillStyle = lit ? "#000" : "#20252c";
  lancetPath(ctx, cx, yb, ys, w);
  ctx.fill();
  if (lit) {
    // the glass, pane by pane
    ctx.save();
    lancetPath(ctx, cx, yb, ys, w);
    ctx.clip();
    for (let y = 60; y < yb; y += 16)
      for (let x = cx - w / 2; x < cx + w / 2; x += 10) {
        ctx.fillStyle = `rgb(255,${170 + R() * 60},${80 + R() * 60})`;
        ctx.fillRect(x + 1, y + 1, 8, 14);
      }
    ctx.restore();
  } else {
    ctx.fillStyle = "rgba(160,180,205,0.15)";
    ctx.fillRect(cx - w / 2 + 3, ys - 10, 12, yb - ys);
  }
  // the tracery: mullions, transoms, a ring in the head
  const tc = lit ? "#000" : "#8c8270";
  ctx.fillStyle = tc;
  for (const dx of [-11, 11]) ctx.fillRect(cx + dx - 1.5, ys - 8, 3, yb - ys + 8);
  for (let y = yb - 64; y > ys; y -= 64) ctx.fillRect(cx - w / 2, y, w, 3);
  ctx.strokeStyle = tc;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(cx, ys - 22, 12, 0, 2 * PI);
  ctx.stroke();
}
function makeTextures() {
  const X = {};
  X.wall = canvasTex("hogWallT", 128, (ctx, W, Hh) => {
    ashlar(ctx, W, Hh, 16, 118, 160);
    wallWindow(ctx, 0, 0, false);
  });
  X.wallLit = canvasTex("hogWallLitT", 512, (ctx, W, Hh) => {
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, W, Hh);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) wallWindow(ctx, i * 128, j * 128, true, R() < 0.42);
  });
  X.hall = canvasTex(
    "hogHallT",
    128,
    (ctx, W, Hh) => {
      ashlar(ctx, W, Hh, 16, 118, 160);
      hallWindow(ctx, false);
    },
    true,
    512,
  );
  X.hallLit = canvasTex(
    "hogHallLitT",
    128,
    (ctx, W, Hh) => {
      ctx.fillStyle = "#000";
      ctx.fillRect(0, 0, W, Hh);
      hallWindow(ctx, true);
    },
    true,
    512,
  );
  X.plinth = canvasTex(
    "hogPlinthT",
    128,
    (ctx, W, Hh) => {
      ashlar(ctx, W, Hh, 32, 108, 150);
    },
    true,
    64,
  );
  X.pave = canvasTex("hogPaveT", 128, (ctx, W, Hh) => {
    ctx.fillStyle = "#5d574d";
    ctx.fillRect(0, 0, W, Hh);
    for (let y = 0; y < Hh; y += 32) {
      const s = -R() * 40;
      let x = s;
      while (x < s + W - 1) {
        let bw = 26 + R() * 30;
        if (s + W - (x + bw) < 20) bw = s + W - x;
        const v = 112 + R() * 40;
        ctx.fillStyle = `rgb(${v | 0},${(v * 0.97) | 0},${(v * 0.9) | 0})`;
        for (const off of [0, W]) ctx.fillRect(x + off + 1.5, y + 1.5, bw - 3, 29);
        x += bw;
      }
    }
    for (let i = 0; i < 260; i++) {
      ctx.fillStyle = `rgba(60,70,40,${R() * 0.25})`;
      ctx.fillRect(R() * W, R() * Hh, 2 + R() * 4, 1 + R() * 2);
    }
  });
  X.roof = canvasTex("hogSlateT", 128, (ctx, W, Hh) => {
    ctx.fillStyle = "#23272d";
    ctx.fillRect(0, 0, W, Hh);
    for (let y = 0, row = 0; y < Hh; y += 16, row++)
      for (let x = (row % 2) * -8; x < W; x += 16) {
        const v = 58 + R() * 30;
        ctx.fillStyle = `rgb(${v | 0},${(v * 1.04) | 0},${(v * 1.18) | 0})`;
        ctx.fillRect(x + 1, y + 1, 14, 14);
        ctx.fillStyle = "rgba(0,0,0,0.35)";
        ctx.fillRect(x + 1, y + 12, 14, 3);
      }
    for (let i = 0; i < 120; i++) {
      ctx.fillStyle = `rgba(90,110,60,${R() * 0.25})`;
      ctx.fillRect(R() * W, R() * Hh, 3 + R() * 5, 2 + R() * 3);
    }
  });
  X.glass = canvasTex("hogGlassT", 128, (ctx, W, Hh) => {
    ctx.fillStyle = "#e4ece6";
    ctx.fillRect(0, 0, W, Hh);
    for (let y = 0; y < Hh; y += 32)
      for (let x = 0; x < W; x += 21.33) {
        const v = 150 + R() * 40;
        ctx.fillStyle = `rgb(${(v * 0.78) | 0},${v | 0},${(v * 0.86) | 0})`;
        ctx.fillRect(x + 2, y + 2, 17.3, 28);
        ctx.fillStyle = "rgba(255,255,255,0.25)";
        ctx.fillRect(x + 3, y + 3, 4, 26);
      }
  });
  X.stars = canvasTex("hogStarsT", 512, (ctx, W, Hh) => {
    const g = ctx.createLinearGradient(0, 0, W, Hh);
    g.addColorStop(0, "#0a0f2a");
    g.addColorStop(0.5, "#16204a");
    g.addColorStop(1, "#0b1230");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, Hh);
    for (let i = 0; i < 26; i++) {
      ctx.fillStyle = `rgba(90,110,170,${R() * 0.08})`;
      ctx.beginPath();
      ctx.arc(R() * W, R() * Hh, 30 + R() * 80, 0, 2 * PI);
      ctx.fill();
    }
    for (let i = 0; i < 900; i++) {
      const s = R() < 0.06 ? 2.4 : 1.1;
      ctx.fillStyle = `rgba(255,${235 + R() * 20},${200 + R() * 55},${0.4 + R() * 0.6})`;
      ctx.fillRect(R() * W, R() * Hh, s, s);
    }
  });
  const dial = (ctx, W) => {
    const c = W / 2;
    ctx.fillStyle = "#2b241c";
    ctx.fillRect(0, 0, W, W);
    ctx.fillStyle = "#e8dfc4";
    ctx.beginPath();
    ctx.arc(c, c, 120, 0, 2 * PI);
    ctx.fill();
    ctx.strokeStyle = "#3b2d1d";
    ctx.lineWidth = 9;
    ctx.stroke();
    ctx.lineWidth = 6;
    for (let i = 0; i < 12; i++) {
      const t = (i * PI) / 6;
      ctx.beginPath();
      ctx.moveTo(c + Math.cos(t) * 92, c + Math.sin(t) * 92);
      ctx.lineTo(c + Math.cos(t) * 110, c + Math.sin(t) * 110);
      ctx.stroke();
    }
    ctx.strokeStyle = "#1d1610";
    for (const [t, l, lw] of [
      [-PI / 2 - PI / 3, 60, 9],
      [-PI / 2 + PI / 3, 92, 5],
    ]) {
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(c, c);
      ctx.lineTo(c + Math.cos(t) * l, c + Math.sin(t) * l);
      ctx.stroke();
    }
  };
  X.clock = canvasTex("hogClockT", 256, dial);
  X.clockLit = canvasTex("hogClockLitT", 256, dial);
  // the four house colours, side by side (u 0–¼, ¼–½, …)
  X.banner = canvasTex(
    "hogBannerT",
    256,
    (ctx, W, Hh) => {
      const cols = [
        ["#7c1212", "#d6a21c"],
        ["#1b4a2b", "#b9bec4"],
        ["#1b2b5e", "#a9783a"],
        ["#d4a516", "#1c1a17"],
      ];
      cols.forEach(([a, b], i) => {
        const x = i * 64;
        ctx.fillStyle = b;
        ctx.fillRect(x, 0, 64, Hh);
        ctx.fillStyle = a;
        ctx.fillRect(x + 5, 0, 54, Hh - 5);
        ctx.fillStyle = b;
        ctx.beginPath();
        ctx.moveTo(x + 32, 30);
        ctx.lineTo(x + 46, 60);
        ctx.lineTo(x + 32, 90);
        ctx.lineTo(x + 18, 60);
        ctx.closePath();
        ctx.fill();
      });
    },
    true,
    128,
  );
  return X;
}

// ---------------------------------------------------------------- materials
let MATS = null;
function makeMaterials(T) {
  const X = makeTextures();
  const tex = (name, t, spec = 0.04) => {
    const m = new BABYLON.StandardMaterial(name, scene);
    m.diffuseTexture = t;
    m.specularColor = new C3(spec, spec, spec);
    return m;
  };
  const col = (name, c, spec = 0.05) => {
    const m = new BABYLON.StandardMaterial(name, scene);
    m.diffuseColor = typeof c === "string" ? hex(c) : c;
    m.specularColor = new C3(spec, spec, spec);
    return m;
  };
  const M = {};
  M.wall = tex("hogWallM", X.wall);
  X.wallLit.uScale = X.wallLit.vScale = 0.25;
  X.wallLit.level = 0;
  M.wall.emissiveTexture = X.wallLit;
  M.hall = tex("hogHallM", X.hall);
  X.hallLit.level = 0;
  M.hall.emissiveTexture = X.hallLit;
  M.plinth = tex("hogPlinthM", X.plinth);
  M.pave = tex("hogPaveM", X.pave);
  M.roof = tex("hogRoofM", X.roof, 0.12);
  M.roof.backFaceCulling = false;
  M.glass = tex("hogGlassM", X.glass, 0.5);
  M.glass.backFaceCulling = false;
  M.glass.emissiveColor = new C3(0.08, 0.1, 0.08);
  M.wood = tex("hogWoodM", T.plank);
  M.wood.backFaceCulling = false;
  M.thatch = tex("hogThatchM", T.thatch);
  M.thatch.backFaceCulling = false;
  M.hutStone = tex("hogHutStoneM", T.stone);
  M.stars = new BABYLON.StandardMaterial("hogStarsM", scene);
  M.stars.disableLighting = true;
  M.stars.emissiveTexture = X.stars;
  M.clock = tex("hogClockM", X.clock);
  X.clockLit.level = 0; // (lit at night)
  M.clock.emissiveTexture = X.clockLit;
  M.banner = tex("hogBannerM", X.banner);
  M.banner.backFaceCulling = false;
  M.metal = col("hogMetalM", "#2d2f33", 0.3);
  M.gold = col("hogGoldM", "#b8902c", 0.6);
  M.wax = col("hogWaxM", "#efe6cf");
  M.wax.emissiveColor = new C3(0.35, 0.32, 0.25);
  M.flame = new BABYLON.StandardMaterial("hogFlameM", scene);
  M.flame.disableLighting = true;
  M.flame.emissiveColor = new C3(1, 0.7, 0.3);
  M.water = col("hogWaterM", "#2f4c58", 0.6);
  M.chalk = col("hogChalkM", "#e8ece6");
  M.chalk.emissiveColor = new C3(0.25, 0.25, 0.25);
  M.pumpkin = col("hogPumpkinM", "#c8661a", 0.1);
  M.red = col("hogRedM", "#7c1414");
  M.green = col("hogGreenM", "#1d4d2d");
  M.blue = col("hogBlueM", "#1c2d62");
  M.yellow = col("hogYellowM", "#d1a11b");
  for (const k of ["red", "green", "blue", "yellow"]) M[k].backFaceCulling = false;
  return M;
}

// ---------------------------------------------------------------- the castle
function northBlock() {
  // the ranges round the cloister and the North courtyard
  range(NF, -75, -51, 76.5, 171.5, 22.5, { pass: [{ axis: "a", at: 118 }] }); // west range
  range(NF, -51, 15, 148.5, 171.5, 18, { pass: [{ axis: "b", at: -32 }] }); // north range
  range(NF, 15, 42.5, 148.5, 179, 21, { pinn: true }); // the staff block
  range(NF, 20, 42.5, 76.5, 148.5, 18, { pass: [{ axis: "a", at: 112 }] }); // middle range
  range(NF, 50, 76, 76.5, 179, 22.5, { pinn: true }); // east range
  // the arch over the north end of the lane between them
  boxF(NF, "wall", 42.5, 50, 172, 179, H + 7, H + 18, { bottom: true });
  gable(NF, 42.5, 50, 172, 179, H + 18, 4);
  flat("pave", NF, 42.5, 50, 76.5, 179, H + 0.12, 1);
  // the south range: round the Astronomy Tower's courtyard
  range(NF, -83, -39, 37.75, 76.5, 20, { pinn: true });
  range(NF, -39, 7.5, 69, 76.5, 13, { pass: [{ axis: "b", at: 2.5 }] });
  range(NF, 7.5, 96, 37.75, 76.5, 20, { pass: [{ axis: "b", at: 46.25, w: 7.5, h: 7 }] });
  // the gate block the viaduct comes into (battlements: a flat walk on top)
  range(NF, 15, 92.5, -1, 37.75, 16, { pass: [{ axis: "b", at: 46.25, w: 7.5, h: 7 }], battle: true });
  tower(38.5, -1, 3.8, 22);
  tower(54, -1, 3.8, 22);
  tower(15, 2, 6, 26);
  tower(92.5, 2, 6, 26);
  // the Astronomy Tower's courtyard: paved, a parapet along the ravine (a
  // gap where the wooden bridge comes in)
  flat("pave", NF, -39, 7.5, 37.75, 69, H + 0.12, 1);
  lowWall(
    [
      [-39, 38.1],
      [7.5, 38.1],
    ],
    1.1,
    [[3.4, 8.6]],
  );
  // the cloister: a covered walk round the North courtyard (the ranges are its outer walls)
  const court = [-44, 12.5, 83, 140.5];
  for (const [a0, a1, b0, b1] of [
    [-51, 20, 76.5, 83],
    [-51, 20, 140.5, 148.5],
    [-51, -44, 83, 140.5],
    [12.5, 20, 83, 140.5],
  ]) {
    boxF(NF, "plinth", a0, a1, b0, b1, H + 6.4, H + 7, { bottom: true, topK: "roof" });
    flat("pave", NF, a0, a1, b0, b1, H + 0.12, 1);
  }
  const ast = { x: -16, y: 79, r: 10.5 };
  const pier = (X, Y) => {
    if (hyp(X - ast.x, Y - ast.y) < ast.r + 1) return;
    boxF(NF, "plinth", X - 0.45, X + 0.45, Y - 0.45, Y + 0.45, H, H + 6.4);
  };
  const [c0, c1, d0, d1] = court;
  for (let i = 0, n = Math.round((c1 - c0) / 4.5); i <= n; i++) {
    const X = c0 + ((c1 - c0) * i) / n;
    pier(X, d0);
    pier(X, d1);
  }
  for (let i = 1, n = Math.round((d1 - d0) / 4.5); i < n; i++) {
    const Y = d0 + ((d1 - d0) * i) / n;
    pier(c0, Y);
    pier(c1, Y);
  }
  // (a beam along the court's edge, over the piers, and a low wall above it)
  for (const [p, q] of [
    [
      [c0, d0],
      [c1, d0],
    ],
    [
      [c1, d0],
      [c1, d1],
    ],
    [
      [c1, d1],
      [c0, d1],
    ],
    [
      [c0, d1],
      [c0, d0],
    ],
  ]) {
    segBox("plinth", p, q, 0.9, H + 5.3, H + 6.4, { bottom: true, solid: false });
    segBox("plinth", p, q, 0.5, H + 7, H + 7.8);
  }
  // the towers
  tower(ast.x, ast.y, ast.r, 46, { upper: { r: 7.5, h: 70 }, cone: 22 }); // the Astronomy Tower
  tower(63, 78, 9, 44, { cone: 20 }); // the Divination tower
  tower(-75, 171.5, 5, 32);
  tower(76, 179, 4, 30);
  tower(96, 37.75, 4.5, 28);
  tower(-83, 37.75, 5, 28);
  // the Hooch wing and the north gate, a passage along it
  range(NF, -38.75, -25, 171.5, 240, 14, { pass: [{ axis: "b", at: -31.875, w: 5 }] });
  range(NF, -44, -19.75, 240, 247, 16, { pass: [{ axis: "b", at: -31.875, w: 5 }], battle: true });
  tower(-44, 247, 3.2, 21);
  tower(-19.75, 247, 3.2, 21);
  // the Quidditch storage
  range(NF, -116.75, -98.75, 45, 62.75, 8);
  // the herbology garden: walls round it, greenhouses, the herbology tower on its north wall
  lowWall(
    [
      [-23.75, 179],
      [-23.75, 217.75],
      [120, 217.75],
      [120, 39],
      [96, 39],
    ],
    3,
    [[150.5, 155]],
  );
  for (const Y of [203.5, 187.75]) {
    greenhouse(NF, -18.75, 32.5, Y - 4.5, Y + 4.5);
    greenhouse(NF, 58.75, 110, Y - 4.5, Y + 4.5);
  }
  for (const X of [89.375, 104.75]) {
    greenhouse(NF, X - 4.2, X + 4.2, 134.6, 174.6);
    greenhouse(NF, X - 4.2, X + 4.2, 83.6, 123.6);
  }
  tower(45.75, 217.75, 6, 10, { cone: 11, n: 8 });
}

function southBlock() {
  range(NF, -114, -24, -40, -25, 22, { pass: [{ axis: "b", at: -33 }] });
  range(NF, -114, -24, -54, -40, 16, { pass: [{ axis: "b", at: -33 }] });
  tower(-60, -25, 5, 26);
  tower(-41.25, -25, 5, 26);
  range(NF, -128, -114, -126, -25, 22, { pass: [{ axis: "a", at: -76 }] });
  range(NF, -114, -100, -106, -54, 16, { pass: [{ axis: "a", at: -76 }] });
  range(NF, -114, -71, -126, -106, 18, { pinn: true });
  range(NF, -45, -22.5, -100, -72.5, 16, { pinn: true });
  range(NF, -63.75, -48, -125, -107.5, 16);
  tower(-28.75, -115, 20, 32, { cone: 24, n: 24 }); // the keep (the marble staircase)
  tower(-132.5, -23.75, 8.5, 56, { cone: 22 }); // Gryffindor tower
  tower(-131, -126, 7.5, 34);
  tower(-24, -31, 5.5, 30); // the stair tower the stone bridge leaves from
  // the terraces east of the inner courtyard, a parapet round their edge
  flat("pave", NF, -49, 8, -140, -54, H + 0.12, 1);
  lowWall(
    [
      [-49, -140],
      [8, -140],
      [8, -54],
    ],
    1.1,
  );
  fountain(OX + -72, OZ + -80);
}

function clockTower() {
  range(NF, -187.5, -155.5, -101, -47.5, 20, { pass: [{ axis: "a", at: -74.25, w: 6 }] });
  // the clock tower over it
  const [x0, x1, y0, y1] = [-178, -165, -80.75, -67.75];
  boxF(NF, "wall", x0, x1, y0, y1, H + 16, H + 50);
  boxF(NF, "plinth", x0 - 0.6, x1 + 0.6, y0 - 0.6, y1 + 0.6, H + 49, H + 50, { bottom: true });
  const cx = OX + (x0 + x1) / 2,
    cz = OZ + (y0 + y1) / 2;
  cone("roof", cx, cz, 6.5 * Math.SQRT2 + 1.2, H + 50, 18, 4, PI / 4);
  cone("metal", cx, cz, 0.25, H + 67.6, 3, 6);
  for (const [dx, dz] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ])
    disc("clock", cx + dx * 6.62, H + 43, cz + dz * 6.62, 2.8, [dx, 0, dz]);
  footC((x0 + x1) / 2, (y0 + y1) / 2, 6.5);
  // its courtyard, ranges either side, a gate to the west, a fountain
  range(NF, -241, -187.5, -60, -54, 12);
  range(NF, -241, -187.5, -97, -91, 12);
  range(NF, -241, -235, -91, -60, 10, { pass: [{ axis: "a", at: -74.5, w: 7, h: 6 }], roof: false, battle: true });
  tower(-241, -97, 3.5, 18);
  tower(-241, -54, 3.5, 18);
  tower(-243, -79, 2.6, 15);
  tower(-243, -70, 2.6, 15);
  flat("pave", NF, -235, -187.5, -91, -60, H + 0.12, 1);
  fountain(OX - 211, OZ - 75.5);
  // the covered gallery over to the south block
  const { a: p, b: q, y, w } = BRIDGES.clock;
  const F = archBridge(p, q, H + y, w, { span: 13.75, parapet: false });
  const L = hyp(q[0] - p[0], q[1] - p[1]);
  boxF(F, "wall", 0, L, -w / 2, w / 2, H + y, H + y + 6, { skip: "a0a1t" });
  gable(F, 0, L, -w / 2, w / 2, H + y + 6, 3);
}

function greatHall() {
  const T = H + 20,
    th = 1.6;
  // the hall's walls: hollow, its door at the east end into the entrance hall
  boxF(GF, "hall", -29, 29, -10, -10 + th, H - 10, T);
  boxF(GF, "hall", -29, 29, 10 - th, 10, H - 10, T);
  boxF(GF, "hall", -29, -29 + th, -10 + th, 10 - th, H - 10, T);
  cutBox(GF, "hall", 29 - th, 29, -10 + th, 10 - th, H - 10, H + 26, "b", [{ c: 0, w: 5, h: H + 8.5 }]);
  // buttresses between the bays, each with a pinnacle
  const nb = Math.round(58 / tileOf("hall")[0]);
  for (let i = 0; i <= nb; i++) {
    const a = -29 + (58 * i) / nb;
    for (const sd of [-1, 1]) {
      boxF(GF, "plinth", a - 0.6, a + 0.6, sd < 0 ? -11.6 : 10, sd < 0 ? -10 : 11.6, H - 10, H + 17);
      const [x, , z] = P(GF, a, sd * 10.8, 0);
      pinnacle(x, z, H + 17);
    }
  }
  gable(GF, -29, 29, -10, 10, T, 13, { over: 0.8 });
  // a slender flèche on the ridge
  {
    const [x, , z] = P(GF, 0, 0, 0);
    prism("plinth", x, z, 1.4, T + 10, T + 17, 8, { top: true });
    cone("roof", x, z, 1.9, T + 17, 9, 8);
  }
  // inside: the floor, the starry ceiling, the tables, the candles, the banners
  boxF(GF, "pave", -27.4, 27.4, -8.4, 8.4, H - 0.6, H + 0.3, { skip: "a0a1b0b1" });
  {
    const c = [
      [-27.4, -8.4],
      [27.4, -8.4],
      [27.4, 8.4],
      [-27.4, 8.4],
    ];
    poly(
      "stars",
      c.map(([a, b]) => P(GF, a, b, T - 0.5)),
      c.map(([a, b]) => [a / 16, b / 16]),
      [0, -1, 0],
    );
  }
  const F0 = H + 0.3;
  for (const b of [-6, -2, 2, 6]) {
    boxF(GF, "wood", -19, 17, b - 0.55, b + 0.55, F0, F0 + 0.8);
    for (const sd of [-1, 1]) boxF(GF, "wood", -19, 17, b + sd * 1.05 - 0.22, b + sd * 1.05 + 0.22, F0, F0 + 0.45);
  }
  boxF(GF, "wood", -27.4, -21, -8.4, 8.4, F0, F0 + 0.38); // the dais
  boxF(GF, "wood", -25.6, -24.4, -6.5, 6.5, F0 + 0.38, F0 + 1.2); // the high table
  boxF(GF, "gold", -26.6, -26, -0.6, 0.6, F0 + 0.38, F0 + 3.2); // the headmaster's chair
  for (let i = 0; i < 260; i++) {
    const [x, , z] = P(GF, rr(-24, 25), rr(-7.4, 7.4), 0),
      y = H + rr(7.5, 14.5);
    prism("wax", x, z, 0.055, y, y + 0.32, 5, { top: true });
    cone("flame", x, z, 0.05, y + 0.32, 0.17, 4);
  }
  for (let i = 1; i < nb; i++) {
    const a = -29 + (58 * i) / nb;
    for (const sd of [-1, 1]) {
      const b = sd * (10 - th - 0.06),
        hs = i % 4,
        u0 = hs / 4,
        u1 = (hs + 1) / 4;
      poly(
        "banner",
        [P(GF, a - 0.9, b, H + 16.5), P(GF, a + 0.9, b, H + 16.5), P(GF, a + 0.9, b, H + 9.5), P(GF, a, b, H + 8.6), P(GF, a - 0.9, b, H + 9.5)],
        [
          [u0, 1],
          [u1, 1],
          [u1, 0.12],
          [(u0 + u1) / 2, 0],
          [u0, 0.12],
        ],
        dirW(GF, 0, -sd),
      );
    }
  }
  foot(GF, -29, 29, -10, 10);

  // the entrance hall: walls to H + 26, a ceiling at H + 22, the front door
  // to the east, a grand staircase either side up to landings
  boxF(GF, "wall", 27.4, 38, -18, -16.4, H - 10, H + 26);
  boxF(GF, "wall", 27.4, 38, 16.4, 18, H - 10, H + 26);
  boxF(GF, "wall", 27.4, 29, -16.4, -10, H - 10, H + 26);
  boxF(GF, "wall", 27.4, 29, 10, 16.4, H - 10, H + 26);
  cutBox(GF, "wall", 36.4, 38, -16.4, 16.4, H - 10, H + 26, "b", [{ c: 0, w: 6, h: H + 10 }]);
  flat("plinth", GF, 29, 36.4, -16.4, 16.4, H + 22, -1);
  gable(GF, 27.4, 38, -18, 18, H + 26, 6.5);
  boxF(GF, "pave", 29, 36.4, -16.4, 16.4, H - 0.6, F0, { skip: "a0a1b0b1" });
  const n = 18,
    run = 0.6,
    rise = 6 / n;
  for (const sd of [-1, 1]) {
    for (let i = 0; i < n; i++) {
      const b0 = 3.6 + i * run;
      const s = boxF(GF, "plinth", 30, 35.6, sd < 0 ? -(b0 + run) : b0, sd < 0 ? -b0 : b0 + run, F0, F0 + (i + 1) * rise, { topK: "pave" });
      s.walkOver = true;
    }
    const bl = 3.6 + n * run;
    boxF(GF, "plinth", 29, 36.4, sd < 0 ? -16.4 : bl, sd < 0 ? -bl : 16.4, F0, F0 + 6, { topK: "pave" });
  }
  // the great doors, standing open
  for (const sd of [-1, 1]) {
    const hp = [lx(GF, 36.4, sd * 3), ly(GF, 36.4, sd * 3)];
    const da = -Math.cos((10 * PI) / 180),
      db = -sd * Math.sin((10 * PI) / 180);
    const e = [lx(GF, 36.4 + da * 2.9, sd * 3 + db * 2.9), ly(GF, 36.4 + da * 2.9, sd * 3 + db * 2.9)];
    segBox("wood", hp, e, 0.22, F0, H + 9.6);
  }
  foot(GF, 27.4, 38, -18, 18);
  // the round chamber off its south-east corner
  tower(30.8, -28.7, 8, 18, { F: GF, cone: 14 });

  // the viaduct courtyard: ranges round it, gates to the hall (west), the
  // viaduct (north) and the boathouse steps (east)
  range(GF, 42, 48, -31, 19, 12, { pass: [{ axis: "a", at: 0, w: 7, h: 6 }] });
  range(GF, 48, 86, 13, 19, 12, { pass: [{ axis: "b", at: 80, w: 6.5, h: 6 }] });
  range(GF, 86, 92, -31, 19, 12, { pass: [{ axis: "a", at: -5, w: 5 }] });
  range(GF, 48, 86, -31, -25, 12, { pass: [{ axis: "b", at: 60, w: 5 }] });
  for (const [a, b] of [
    [42, -31],
    [42, 19],
    [92, -31],
    [92, 19],
  ])
    tower(a, b, 3.5, 18, { F: GF });
  flat("pave", GF, 48, 86, -25, 13, H + 0.12, 1);
  flat("pave", GF, 38, 42, -3.5, 3.5, H + 0.12, 1);
  {
    const [x, , z] = P(GF, 67, -6, 0);
    fountain(x, z);
  }
}

function bridges() {
  const V = BRIDGES.viaduct;
  archBridge(V.a, V.b, H + V.y, V.w, { span: 11 });
  const S = BRIDGES.stone;
  archBridge(S.a, S.b, H + S.y, S.w, { span: 10.5 });
  // the covered wooden bridge over the ravine, on two stone piers
  const Wb = BRIDGES.wooden,
    F = segFrame(Wb.a, Wb.b),
    L = hyp(Wb.b[0] - Wb.a[0], Wb.b[1] - Wb.a[1]),
    hw = Wb.w / 2,
    top = H + Wb.y;
  boxF(F, "wood", 0, L, -hw, hw, top - 0.5, top, { bottom: true, skip: "a0a1" });
  for (const sd of [-1, 1]) {
    const b0 = sd < 0 ? -hw : hw - 0.25,
      b1 = b0 + 0.25;
    boxF(F, "wood", 0, L, b0, b1, top + 0.95, top + 1.12, { solid: false, skip: "a0a1" });
    boxF(F, "wood", 0, L, b0, b1, top + 3.0, top + 3.25, { solid: false, skip: "a0a1" });
    solid(F, 0, L, b0, b1, top, top + 1.2);
    for (let a = 0.6; a < L; a += 3) boxF(F, "wood", a - 0.14, a + 0.14, b0, b1, top, top + 3.0, { solid: false });
  }
  gable(F, 0, L, -hw - 0.1, hw + 0.1, top + 3.25, 1.7, { k: "wood", over: 0.45 });
  for (const t of [1 / 3, 2 / 3]) {
    const a = t * L,
      g = gF(F, a, 0);
    boxF(F, "plinth", a - 1.4, a + 1.4, -hw - 0.4, hw + 0.4, g - 3, top - 0.5, { skip: "t" });
  }
}

// the steps from the viaduct courtyard's south-east gate down the cliff to
// the cove, a jetty and a boathouse at the bottom; returns the rowing boats'
// moorings
function boathouse() {
  const SF = frame(BOAT_GATE[0], BOAT_GATE[1], Math.atan2(BOAT_DIR[1], BOAT_DIR[0])),
    run = 0.42;
  let s = 0,
    y = H;
  while (s < 260) {
    const g = Math.max(gF(SF, s + run, -1.6), gF(SF, s + run, 0), gF(SF, s + run, 1.6));
    if (g < 1.0 && y <= 1.7) break;
    const t = Math.max(g, 1.25) + 0.08;
    const ny = y - t > 0.35 ? y - 0.35 : t;
    const lo = Math.min(gF(SF, s, 0), gF(SF, s + run, 0), gF(SF, s, -1.6), gF(SF, s, 1.6));
    const sl = boxF(SF, "plinth", s, s + run + 0.02, -1.6, 1.6, Math.min(lo, ny) - 2, ny, { topK: "pave" });
    sl.walkOver = true;
    y = ny;
    s += run;
  }
  const s0 = s;
  castleInfo.steps = { len: s0, treads: Math.round(s0 / run), end: P(SF, s0, 0, y) };
  // the jetty
  const jy = 1.25;
  const j = boxF(SF, "wood", s0, s0 + 26, -2, 2, jy - 0.35, jy, { bottom: true });
  j.walkOver = true;
  for (let a = s0 + 2; a <= s0 + 26; a += 4)
    for (const sd of [-1, 1]) {
      const [x, , z] = P(SF, a, sd * 2.1, 0);
      prism("wood", x, z, 0.22, -3, jy + 0.6, 6);
    }
  // the boathouse over it: three walls (a door in the back), open to the lake
  const a0 = s0 + 1,
    a1 = s0 + 17,
    yb = -2,
    yt = 6.5;
  boxF(SF, "wood", a0, a1, -5.2, -4.8, yb, yt);
  boxF(SF, "wood", a0, a1, 4.8, 5.2, yb, yt);
  cutBox(SF, "wood", a0, a0 + 0.4, -4.8, 4.8, yb, yt, "b", [{ c: 0, w: 3.2, h: 3.8 }]);
  gable(SF, a0, a1, -5.4, 5.4, yt, 3.6, { k: "wood" });
  foot(SF, a0, a1, -5.2, 5.2);
  const heading = Math.atan2(BOAT_DIR[0], BOAT_DIR[1]);
  return [-3.8, 3.8].map((b) => {
    const [x, , z] = P(SF, s0 + 22, b, 0);
    return { x, z, heading };
  });
}

function pitch() {
  const y = PITCH.h ?? gL(PITCH.x, PITCH.y);
  const F = frame(PITCH.x, PITCH.y, PITCH.ang);
  const ring = (ra, rb, w, n) => {
    for (let i = 0; i < n; i++) {
      const t0 = (2 * PI * i) / n,
        t1 = (2 * PI * (i + 1)) / n;
      const q = (t, d) => P(F, (ra + d) * Math.cos(t), (rb + d) * Math.sin(t), y + 0.12);
      poly(
        "chalk",
        [q(t0, -w / 2), q(t1, -w / 2), q(t1, w / 2), q(t0, w / 2)],
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
        [0, 1, 0],
      );
    }
  };
  ring(PITCH.a - 3, PITCH.b - 3, 0.5, 72);
  ring(7, 7, 0.4, 28);
  flat("chalk", F, -0.2, 0.2, -(PITCH.b - 3), PITCH.b - 3, y + 0.12, 1);
  // three hoops at each end
  const ax = dirW(F, 1, 0);
  for (const sd of [-1, 1])
    for (const [b, hh] of [
      [-6, 13],
      [0, 16],
      [6, 13],
    ]) {
      const [x, , z] = P(F, sd * 70, b, 0),
        Rr = 2.3;
      prism("gold", x, z, 0.2, y - 0.5, y + hh - Rr, 8, { smooth: true });
      torus("gold", x, y + hh, z, Rr, 0.18, ax);
      addSolidR(x, z, 0, 0.25, 0.25, y - 0.5, y + hh - Rr);
    }
  // the towers of seats round it, in the houses' colours
  const cols = ["red", "green", "blue", "yellow"];
  for (let i = 0; i < 14; i++) {
    const t = (2 * PI * (i + 0.5)) / 14,
      a = 96 * Math.cos(t),
      b = 48 * Math.sin(t),
      k = cols[i % 4];
    boxF(F, "wood", a - 3, a + 3, b - 3, b + 3, y - 1, y + 10);
    boxF(F, k, a - 3.3, a + 3.3, b - 3.3, b + 3.3, y + 10, y + 15, { bottom: true });
    const [x, , z] = P(F, a, b, 0);
    cone(k, x, z, 4.9, y + 15, 5, 4, F.ang + PI / 4);
    cone("metal", x, z, 0.12, y + 19.6, 2.5, 4);
    foot(F, a - 3, a + 3, b - 3, b + 3);
  }
}

// the gamekeeper's hut at the forest's edge: returns its chimney
function hut() {
  const y = HUT.h ?? gL(HUT.x, HUT.y);
  const F = frame(HUT.x, HUT.y, Math.atan2(-HUT.y, -HUT.x)); // (a: toward the castle)
  const [x, , z] = P(F, 0, 0, 0);
  prism("hutStone", x, z, 4.2, y - 1, y + 3.4, 10);
  cone("thatch", x, z, 5.5, y + 3.1, 3.9, 10);
  octSolid(x, z, 4.2, y - 1, y + 3.4);
  octSolid(x, z, 3.2, y + 3.4, y + 5.2);
  const [cx, , cz] = P(F, -1.6, 2.6, 0);
  prism("hutStone", cx, cz, 0.75, y + 2, y + 7.6, 4, { top: true, rot: F.ang + PI / 4 });
  boxF(F, "wood", 4.0, 4.35, -0.7, 0.7, y, y + 2.3, { solid: false });
  for (const [a, b, r] of [
    [7.2, -2.6, 0.9],
    [8.4, -4.2, 0.65],
    [6.6, 3.4, 1.15],
    [9.1, 2.2, 0.55],
  ]) {
    const [px, , pz] = P(F, a, b, 0);
    blob("pumpkin", px, y + r * 0.7, pz, r, 0.72);
  }
  // a fence round the pumpkin patch
  const fence = [
    [5.6, -6],
    [11, -6],
    [11, 6],
    [5.6, 6],
  ];
  for (let i = 0; i < 3; i++) {
    const p = fence[i],
      q = fence[i + 1],
      L = hyp(q[0] - p[0], q[1] - p[1]),
      SF = frame(lx(F, p[0], p[1]), ly(F, p[0], p[1]), F.ang + Math.atan2(q[1] - p[1], q[0] - p[0]));
    for (let a = 0; a <= L + 0.01; a += 1.8) boxF(SF, "wood", a - 0.08, a + 0.08, -0.08, 0.08, y - 0.4, y + 1.2, { solid: false });
    boxF(SF, "wood", 0, L, -0.05, 0.05, y + 0.85, y + 0.98, { solid: false });
    solid(SF, 0, L, -0.1, 0.1, y - 0.4, y + 1.1);
  }
  footC(HUT.x, HUT.y, 4.2);
  return { x: cx, y: y + 7.8, z: cz };
}

// ---------------------------------------------------------------- build it
// root: the isles' root node; T: the isles' textures (plank, thatch, stone);
// ground(u, v): the isles' ground height. Returns { foot, chimney, moorings }.
export function buildCastle(root, T, ground) {
  OX = ISLE.x + CASTLE.u;
  OZ = ISLE.z + CASTLE.v;
  GROUND = ground;
  B = {};
  FOOT.length = 0;
  seed = 7741;
  const M = (MATS = makeMaterials(T));
  northBlock();
  southBlock();
  clockTower();
  greatHall();
  bridges();
  const moorings = boathouse();
  pitch();
  const chimney = hut();
  for (const k in B) {
    const b = B[k];
    if (!b.i.length) continue;
    const m = new BABYLON.Mesh("hogwarts_" + k, scene);
    const vd = new BABYLON.VertexData();
    vd.positions = new Float32Array(b.p);
    vd.normals = new Float32Array(b.n);
    vd.uvs = new Float32Array(b.uv);
    vd.indices = b.p.length / 3 < 65535 ? new Uint16Array(b.i) : new Uint32Array(b.i);
    new BABYLON.Geometry(BABYLON.Geometry.RandomId(), scene, vd, false, m);
    m.material = M[k];
    m.parent = root;
    m.isPickable = false;
    m.freezeWorldMatrix();
    if (k === "flame") glow.addIncludedOnlyMesh(m);
  }
  B = {};
  castleInfo.moorings = moorings;
  castleInfo.chimney = chimney;
  return { foot: FOOT.slice(), chimney, moorings };
}
// (what was built where: for tests)
export const castleInfo = {};

// the windows lit as the light goes (f: 0 night … 1 day)
export function castleNight(f) {
  if (!MATS) return;
  const k = sstep(0.75, 0.25, f);
  MATS.wall.emissiveTexture.level = k;
  MATS.hall.emissiveTexture.level = k * 1.1;
  MATS.clock.emissiveTexture.level = k * 0.8;
}
