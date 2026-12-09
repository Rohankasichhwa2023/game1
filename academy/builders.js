// academy/builders.js — the castle's architecture, built from a RoomKit:
// walls with door / window / arch openings (round or pointed arches, their
// spandrels filled), glazing, door leaves, stairs (treads you walk up, side
// rails that keep you off the open side), beams, balustrades, pillars, a
// fireplace, and shell() — a whole rectangular room from its definition.
//
// Everything works in the kit's current frame (k.at), in metres. A wall's
// frame: x along the wall, its inner face at z = 0, the stone running out to
// z = t (so things hung on a wall sit at small negative z, facing -z).
// Every solid piece is also a collider.
import { colorsOf } from "./state.js";
import { banner as bannerArt } from "./art.js";

const PI = Math.PI;
// the yaw of a frame whose +z points out through that side of a room
export const WALL_YAW = { n: 0, e: PI / 2, s: PI, w: -PI / 2 };
// a frame whose +x runs along (dx, dz)
export const alongYaw = (dx, dz) => Math.atan2(-dz, dx);

// ---------------------------------------------------------------- arches
// the rise of an arch over half-width r
export const archRise = (shape, r) => (shape === "pointed" ? Math.sqrt(3) * r : shape === "round" ? r : 0);
// its height above the floor dx from its middle (spring: where it starts to curve)
export function archY(shape, dx, r, spring) {
  dx = Math.min(Math.abs(dx), r);
  if (shape === "pointed") return spring + Math.sqrt(Math.max(0, 4 * r * r - (r + dx) * (r + dx)));
  if (shape === "round") return spring + Math.sqrt(Math.max(0, r * r - dx * dx));
  return spring;
}
const N_ARCH = 8;
// The stone between an arch and the square above it, both faces and the
// curved underside (soffit).
function spandrels(k, cx, r, spring, crown, t, shape, mat) {
  for (const side of [-1, 1])
    for (let i = 0; i < N_ARCH; i++) {
      const d0 = (r * i) / N_ARCH,
        d1 = (r * (i + 1)) / N_ARCH;
      const x0 = cx + side * d0,
        x1 = cx + side * d1;
      const y0 = archY(shape, d0, r, spring),
        y1 = archY(shape, d1, r, spring);
      k.poly([[x0, y0, 0], [x1, y1, 0], [x1, crown, 0], [x0, crown, 0]], [(x0 + x1) / 2, crown, 1], mat);
      k.poly([[x0, y0, t], [x1, y1, t], [x1, crown, t], [x0, crown, t]], [(x0 + x1) / 2, crown, t - 1], mat);
      // the soffit faces the arch's middle: its reference point is pushed away from it
      const mx = (x0 + x1) / 2,
        my = (y0 + y1) / 2;
      const ox = mx - cx,
        oy = my - spring,
        ol = Math.hypot(ox, oy) || 1;
      k.poly([[x0, y0, 0], [x1, y1, 0], [x1, y1, t], [x0, y0, t]], [mx + (ox / ol) * 0.5, my + (oy / ol) * 0.5, t / 2], mat);
    }
}
// the outline of an (arched) opening between x = a and x = b, for glass and
// door leaves: a convex polygon in the wall's x-y plane
function openingOutline(op, a, b, sill) {
  const r = op.w / 2,
    top = sill + op.h,
    rise = archRise(op.arch, r),
    spring = top - rise;
  const pts = [[a, sill], [b, sill]];
  if (!rise) return [...pts, [b, top], [a, top]];
  const n = 2 * N_ARCH;
  for (let i = 0; i <= n; i++) {
    const x = b - ((b - a) * i) / n;
    pts.push([x, archY(op.arch, x - op.x, r, spring)]);
  }
  return pts;
}

// ---------------------------------------------------------------- walls
// A wall `len` long (centred on the frame's x = 0), h tall from y0, t thick.
// openings: [{ x, w, y0 (sill, from the wall's foot), h (to the crown), arch }]
export function wall(k, len, { h, t = 1, mat = "stone", y0 = 0, openings = [] }) {
  const ops = openings.slice().sort((p, q) => p.x - q.x);
  const seg = (xa, xb, ya, yb) => {
    if (xb - xa > 1e-3 && yb - ya > 1e-3) k.box(xa, ya, 0, xb, yb, t, mat, { solid: true });
  };
  let x = -len / 2;
  for (const op of ops) {
    const a = op.x - op.w / 2,
      b = op.x + op.w / 2;
    seg(x, a, y0, y0 + h);
    const sill = y0 + (op.y0 || 0);
    seg(a, b, y0, sill);
    const top = sill + op.h,
      rise = archRise(op.arch, op.w / 2);
    seg(a, b, top, y0 + h);
    if (rise > 0) spandrels(k, op.x, op.w / 2, top - rise, top, t, op.arch, mat);
    x = b;
  }
  seg(x, len / 2, y0, y0 + h);
}
// the runs of a wall not cut by floor-level openings (for skirting)
function freeRuns(len, ops) {
  let runs = [[-len / 2, len / 2]];
  for (const op of ops) {
    if ((op.y0 || 0) > 0.5) continue;
    const a = op.x - op.w / 2 - 0.15,
      b = op.x + op.w / 2 + 0.15;
    runs = runs.flatMap(([p, q]) => (b <= p || a >= q ? [[p, q]] : [[p, a], [b, q]].filter(([u, v]) => v - u > 0.05)));
  }
  return runs;
}

// Glass in an opening (in a wall's frame): leaded panes, a mullion and
// transoms, a stone sill inside. Lit from outside: day glass glows pale,
// night glass deep blue. A day window also throws a shaft into the room.
export function glazing(k, op, t, { shaftLen = 0 } = {}) {
  const sill = op.y0 || 0,
    r = op.w / 2,
    a = op.x - r,
    b = op.x + r,
    top = sill + op.h,
    rise = archRise(op.arch, r),
    spring = top - rise,
    zg = t * 0.55;
  const glass = k.night ? "glassNight" : "glassDay";
  const out = openingOutline(op, a, b, sill).map(([x, y]) => [x, y, zg]);
  k.poly(out, [op.x, sill + 0.1, zg + 1], glass);
  // lead and iron
  k.box(op.x - 0.04, sill, zg - 0.05, op.x + 0.04, top - 0.05, zg + 0.05, "iron");
  for (let y = sill + 1.1; y < spring - 0.2; y += 1.1) k.box(a, y - 0.03, zg - 0.05, b, y + 0.03, zg + 0.05, "iron");
  // the inner sill and the splayed reveal's foot
  k.box(a - 0.15, sill - 0.15, -0.25, b + 0.15, sill, zg, "paleStone", { solid: true });
  if (!k.night && shaftLen > 0) {
    // the shaft leans down into the room (-z), from the glass
    const m = k.shaftMat();
    const yTop = Math.min(spring, sill + op.h * 0.8),
      yBot = Math.max(0.05, sill - shaftLen * 0.9);
    k.poly([[a, yTop, zg - 0.1], [b, yTop, zg - 0.1], [b + 0.4, yBot, -shaftLen], [a - 0.4, yBot, -shaftLen]], [op.x, yTop + 5, zg], m, [[0, 1], [1, 1], [1, 0], [0, 0]]);
  }
}
// Door leaves filling an opening (closed), with iron straps and ring pulls,
// and a collider so the doorway can't be walked through. style: "single",
// "double" or "great" (taller, more ironwork).
export function doorway(k, op, t, style = "double") {
  const sill = op.y0 || 0,
    r = op.w / 2,
    a = op.x - r,
    b = op.x + r,
    top = sill + op.h,
    spring = top - archRise(op.arch, r);
  const zf = t * 0.4;
  const leaves = style === "single" ? [[a, b]] : [[a, op.x], [op.x, b]];
  const ring = k.template("doorRing", (T) => {
    T.torus(0, 0, 0, 0.26, 0.04, "#2a2826", { rot: [PI / 2, 0, 0] });
    T.box(-0.06, 0.1, 0, 0.06, 0.2, 0.05, "#2a2826");
  });
  const rise = top - spring;
  const topAt = (x) => (rise > 0 ? archY(op.arch, x - op.x, r, spring) : top);
  for (const [la, lb] of leaves) {
    // (a vertical slice of a convex arch is convex: trace it bottom, then the top from right to left)
    const pts = [[la, sill], [lb, sill]];
    const n = rise > 0 ? N_ARCH : 1;
    for (let i = 0; i <= n; i++) {
      const x = lb - ((lb - la) * i) / n;
      pts.push([x, topAt(x)]);
    }
    for (const z of [zf - 0.06, zf + 0.06]) k.poly(pts.map(([x, y]) => [x, y, z]), [(la + lb) / 2, sill + 1, z < zf ? z + 1 : z - 1], "darkWood");
    const straps = style === "great" ? [0.7, 2.2, 3.8, 5.4, 7] : [0.5, 1.6, 2.7];
    for (const y of straps) if (sill + y < spring - 0.2) k.box(la + 0.06, sill + y - 0.07, zf - 0.1, lb - 0.06, sill + y + 0.07, zf - 0.06, "iron");
    const hx = la > a + 1e-6 ? la + 0.35 : lb - 0.35;
    k.inst(ring, hx, sill + 1.15, zf - 0.12);
  }
  // the meeting stile
  if (style !== "single") k.box(op.x - 0.05, sill, zf - 0.1, op.x + 0.05, spring, zf - 0.06, "iron");
  k.solid(a, sill, zf - 0.15, b, top, zf + 0.15);
}

// ---------------------------------------------------------------- beams, rails, pillars
// A square-section beam between two points of the current frame: sw wide
// (sideways), sh deep (in the vertical plane through it).
export function beam(k, p, q, sw, sh, mat = "darkWood") {
  const d = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
  const L = Math.hypot(...d);
  if (L < 1e-4) return;
  d[0] /= L;
  d[1] /= L;
  d[2] /= L;
  // side = d × up (or x if the beam is upright), up' = side × d
  let s = [d[2], 0, -d[0]];
  let sl = Math.hypot(s[0], s[2]);
  if (sl < 1e-4) (s = [1, 0, 0]), (sl = 1);
  s = [s[0] / sl, 0, s[2] / sl];
  const u = [s[1] * d[2] - s[2] * d[1], s[2] * d[0] - s[0] * d[2], s[0] * d[1] - s[1] * d[0]];
  const c = (o, a, b) => [o[0] + s[0] * a + u[0] * b, o[1] + s[1] * a + u[1] * b, o[2] + s[2] * a + u[2] * b];
  const hw = sw / 2,
    hh = sh / 2;
  const P = [c(p, -hw, -hh), c(p, hw, -hh), c(p, hw, hh), c(p, -hw, hh)];
  const Q = [c(q, -hw, -hh), c(q, hw, -hh), c(q, hw, hh), c(q, -hw, hh)];
  const mid = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2, (p[2] + q[2]) / 2];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    k.poly([P[i], P[j], Q[j], Q[i]], mid, mat);
  }
  k.poly(P, mid, mat);
  k.poly(Q, mid, mat);
}
// a baluster template (stone or wood)
function baluster(k, color) {
  return k.template("baluster" + color, (T) => {
    T.box(-0.07, 0, -0.07, 0.07, 0.08, 0.07, color);
    T.cyl(0, 0.08, 0, 0.62, 0.1, color, { dTop: 0.07, dBot: 0.12, n: 6 });
    T.box(-0.07, 0.7, -0.07, 0.07, 0.78, 0.07, color);
  });
}
// A straight balustrade from (ax, az) to (bx, bz) standing at y: handrail,
// base rail, balusters, and a collider.
export function balustrade(k, ax, az, bx, bz, y = 0, { h = 1.0, mat = "paleStone", color = "#9d9483" } = {}) {
  const L = Math.hypot(bx - ax, bz - az);
  k.at((ax + bx) / 2, (az + bz) / 2, alongYaw(bx - ax, bz - az), () => {
    k.box(-L / 2, y, -0.14, L / 2, y + 0.12, 0.14, mat);
    k.box(-L / 2, y + h - 0.12, -0.15, L / 2, y + h, 0.15, mat);
    const tpl = baluster(k, color);
    const n = Math.max(1, Math.floor(L / 0.32));
    for (let i = 0; i < n; i++) k.inst(tpl, -L / 2 + (i + 0.5) * (L / n), y + 0.12, 0, 0, [1, (h - 0.24) / 0.78, 1]);
    k.solid(-L / 2, y, -0.15, L / 2, y + h, 0.15);
  });
}
// An octagonal (or n-sided) pillar with a base and a capital.
export function pillar(k, x, z, { r = 0.45, h = 6, mat = "stone", sides = 8, y0 = 0, solid = true } = {}) {
  const pts = [];
  for (let i = 0; i < sides; i++) {
    const a = ((i + 0.5) / sides) * PI * 2;
    pts.push([x + Math.cos(a) * r, z + Math.sin(a) * r]);
  }
  const yb = y0 + 0.5,
    yt = y0 + h - 0.5;
  for (let i = 0; i < sides; i++) {
    const [ax, az] = pts[i],
      [bx, bz] = pts[(i + 1) % sides];
    // (u runs round the shaft, v up it)
    const u0 = (i * 2 * PI * r) / sides / 2.8,
      u1 = ((i + 1) * 2 * PI * r) / sides / 2.8;
    k.poly([[ax, yb, az], [bx, yb, bz], [bx, yt, bz], [ax, yt, az]], [x, (yb + yt) / 2, z], mat, [[u0, yb / 2.4], [u1, yb / 2.4], [u1, yt / 2.4], [u0, yt / 2.4]]);
  }
  const R = r + 0.18;
  k.box(x - R, y0, z - R, x + R, yb, z + R, mat);
  k.box(x - R, yt, z - R, x + R, y0 + h, z + R, mat);
  if (solid) k.solid(x - R, y0, z - R, x + R, y0 + h, z + R);
}

// ---------------------------------------------------------------- stairs
// A straight flight rising along +z from the frame's origin: n steps of
// rise × run, w wide. Treads are walk-over colliders (stood on, never pushed
// out of); rails: "left" (-x) / "right" (+x) — a balustrade and a collider
// the full height of the flight, so nobody walks into its open side.
export function stairs(k, { w, n, rise, run, y0 = 0, mat = "stone", rails = [], railMat = "paleStone", railColor = "#9d9483" }) {
  for (let i = 0; i < n; i++) k.box(-w / 2, y0, i * run, w / 2, y0 + (i + 1) * rise, (i + 1) * run, mat, { solid: true, walkOver: true, skip: ["-y"] });
  const top = y0 + n * rise,
    L = n * run;
  const tpl = baluster(k, railColor);
  for (const side of rails) {
    const x = side === "left" ? -w / 2 - 0.15 : w / 2 + 0.15;
    k.solid(x - 0.15, y0, 0, x + 0.15, top + 1.0, L);
    beam(k, [x, y0 + rise + 0.9, 0.1], [x, top + 0.9, L], 0.26, 0.14, railMat);
    beam(k, [x, y0 + rise * 0.5, 0], [x, top - rise * 0.5, L], 0.3, 0.3, mat);
    for (let i = 1; i < n; i += 2) k.inst(tpl, x, y0 + (i + 1) * rise - 0.05, (i + 0.5) * run, 0, [1, 0.95, 1]);
    k.box(x - 0.2, y0, -0.2, x + 0.2, y0 + 1.25, 0.2, railMat, { solid: true });
    k.box(x - 0.2, top, L - 0.2, x + 0.2, top + 1.25, L + 0.2, railMat, { solid: true });
  }
  return { top, length: L };
}

// ---------------------------------------------------------------- fireplace
// A stone fireplace against a wall (the frame's z = 0 is the wall's face; it
// stands out into the room, -z). → where its fire is, in room metres (for a light).
export function fireplace(k, { w = 2.4, h = 2.0, depth = 1.0, mat = "paleStone", breast = 0 } = {}) {
  const D = depth + 0.35;
  k.box(-w / 2 - 0.55, 0, -D, -w / 2, h, 0, mat, { solid: true });
  k.box(w / 2, 0, -D, w / 2 + 0.55, h, 0, mat, { solid: true });
  k.box(-w / 2 - 0.6, h, -D - 0.05, w / 2 + 0.6, h + 0.55, 0, mat, { solid: true });
  k.box(-w / 2 - 0.8, h + 0.55, -D - 0.25, w / 2 + 0.8, h + 0.7, 0, mat, { solid: true });
  if (breast > 0) k.box(-w / 2 - 0.35, h + 0.7, -D + 0.25, w / 2 + 0.35, h + 0.7 + breast, 0, mat);
  // the sooty firebox: back and sides
  k.box(-w / 2, 0.1, -0.2, w / 2, h, 0, "black");
  k.box(-w / 2, 0, -D, w / 2, 0.12, -0.2, "darkStone", { solid: true });
  // the hearth in front
  k.box(-w / 2 - 0.9, 0, -D - 0.9, w / 2 + 0.9, 0.08, -D, "darkStone", { solid: true });
  const logs = k.template("logs", (T) => {
    T.cyl(-0.1, 0.09, 0, 1.1, 0.16, "#3b2a1c", { rot: [0, 0, PI / 2], n: 7, center: true });
    T.cyl(0.15, 0.08, 0.14, 0.95, 0.14, "#4a3424", { rot: [0, 0.6, PI / 2], n: 7, center: true });
    T.cyl(0, 0.22, -0.08, 0.9, 0.13, "#2e2118", { rot: [0, -0.5, PI / 2], n: 7, center: true });
    T.box(-0.45, 0, -0.25, 0.45, 0.06, 0.25, "#ff5a1f", { glow: true });
  });
  const flames = k.template("hearthFlames", (T) => {
    for (const [x, z, s] of [[0, 0, 1], [-0.3, 0.05, 0.7], [0.32, -0.05, 0.75], [0.12, 0.12, 0.6]]) {
      T.cyl(x, 0.12, z, 0.75 * s, 0.32 * s, "#ff8a2a", { dTop: 0, n: 6, glow: true });
      T.cyl(x, 0.12, z, 0.5 * s, 0.2 * s, "#ffd27a", { dTop: 0, n: 6, glow: true });
    }
  });
  const fz = -depth * 0.5 - 0.2;
  k.inst(logs, 0, 0.12, fz);
  k.inst(flames, 0, 0.12, fz);
  k.solid(-w / 2, 0, -D, w / 2, h, -0.2);
  k.pool(0, 0, fz - 1.4, 2.6, "#ff9a4a", "up");
  const [x, z] = k.toRoom(0, fz - 0.3);
  return [x, 0.9, z];
}

// ---------------------------------------------------------------- the room shell
// A rectangular room from its definition: floor slab, four walls (with the
// shell's openings and the room's exits cut into them, glazed or fitted with
// doors), skirting and cornice, and a ceiling. Rooms that aren't a plain
// rectangle leave `shell` out and build themselves in build().
//
// def.shell: { wall, floor, ceiling (material or null), t, wallH, skirting,
//   cornice, sides (which walls to build; default all four),
//   openings: [{ side, at, w, h, y0, arch, kind: "window" | "arch" | "door" }] }
// exits with a `side` become doors in that wall (see assemble.js).
export function shell(k, def) {
  const S = def.shell,
    { w, d, h } = def.dimensions;
  const t = S.t ?? 1;
  k.box(-w / 2 - t, -0.5, -d / 2 - t, w / 2 + t, 0, d / 2 + t, S.floor || "flagstone", { solid: true, skip: ["-y"] });
  if (S.ceiling) k.box(-w / 2 - t, h, -d / 2 - t, w / 2 + t, h + 0.5, d / 2 + t, S.ceiling, { solid: true, skip: ["+y"] });
  const wallH = S.wallH ?? h + 0.5;
  for (const side of S.sides || ["n", "e", "s", "w"]) {
    const ns = side === "n" || side === "s";
    const len = ns ? w + 2 * t : d;
    // a room coordinate along this wall → the wall frame's x
    const lx = (at) => (side === "n" || side === "w" ? at : -at);
    const ops = [
      ...(S.openings || []).filter((o) => o.side === side),
      ...(def.exits || []).filter((e) => e.side === side).map((e) => ({ ...e, kind: e.door === "none" ? "arch" : "door" })),
    ].map((o) => ({ ...o, x: lx(o.at), arch: o.arch === undefined ? S.arch ?? null : o.arch }));
    const [px, pz] = side === "n" ? [0, d / 2] : side === "s" ? [0, -d / 2] : side === "e" ? [w / 2, 0] : [-w / 2, 0];
    k.at(px, pz, WALL_YAW[side], () => {
      wall(k, len, { h: wallH, t, mat: S.wall || "stone", openings: ops });
      for (const op of ops) {
        if (op.kind === "window") glazing(k, op, t, { shaftLen: op.shaft ?? 0 });
        else if (op.kind === "door") doorway(k, op, t, op.door || "double");
        else if (op.kind === "arch" && op.void !== false) {
          // an open arch onto somewhere not built: a dark recess, not the sky
          const sill = op.y0 || 0;
          const out = openingOutline(op, op.x - op.w / 2, op.x + op.w / 2, sill).map(([x, y]) => [x, y, t - 0.02]);
          k.poly(out, [op.x, sill + 1, t + 1], "void");
        }
      }
      const inner = ns ? w : d;
      if (S.skirting !== false)
        for (const [a, b] of freeRuns(len, ops)) {
          const A = Math.max(a, -inner / 2),
            B = Math.min(b, inner / 2);
          if (B - A > 0.05) k.box(A, 0, -0.1, B, 0.45, 0, S.skirtMat || "darkStone");
        }
      if (S.cornice !== false && S.ceiling) k.box(-inner / 2, h - 0.4, -0.28, inner / 2, h, 0, S.corniceMat || "paleStone");
    });
  }
}
// A round room (a regular n-sided polygon, R to its corners): a wall on each
// side (with openings cut, glazed or fitted with doors, as in shell), skirting,
// cornice, and — unless left out (null) — a square floor slab and a flat
// ceiling (rooms with a sunken floor or an open top build their own).
// Side i faces out at yaw i·2π/n (side 0 faces +z, then round toward +x).
// openings: [{ seg, x (along the side, from its middle), w, h, y0, arch,
//   kind: "window" | "door" | "arch", door, void }]
export function roundShell(k, { R, n = 12, h, t = 1, wall: wmat = "stone", floor = "flagstone", ceiling = null, wallH, openings = [], skirting = true, cornice = true }) {
  const ap = R * Math.cos(PI / n),
    side = 2 * R * Math.sin(PI / n) + 0.02;
  if (floor) k.box(-R - t, -0.5, -R - t, R + t, 0, R + t, floor, { solid: true, skip: ["-y"] });
  if (ceiling) k.box(-R - t, h, -R - t, R + t, h + 0.5, R + t, ceiling, { solid: true, skip: ["+y"] });
  for (let i = 0; i < n; i++) {
    const yaw = (i * 2 * PI) / n;
    const ops = openings.filter((o) => o.seg === i).map((o) => ({ ...o, x: o.x || 0 }));
    k.at(Math.sin(yaw) * ap, Math.cos(yaw) * ap, yaw, () => {
      wall(k, side, { h: wallH ?? h + 0.5, t, mat: wmat, openings: ops });
      for (const op of ops) {
        if (op.kind === "window") glazing(k, op, t, { shaftLen: op.shaft ?? 0 });
        else if (op.kind === "door") doorway(k, op, t, op.door || "double");
        else if (op.kind === "arch" && op.void !== false) {
          const sill = op.y0 || 0;
          const out = openingOutline(op, op.x - op.w / 2, op.x + op.w / 2, sill).map(([x, y]) => [x, y, t - 0.02]);
          k.poly(out, [op.x, sill + 1, t + 1], "void");
        }
      }
      if (skirting) for (const [a, b] of freeRuns(side, ops)) k.box(a, 0, -0.1, b, 0.45, 0, "darkStone");
      if (cornice && ceiling) k.box(-side / 2, h - 0.4, -0.28, side / 2, h, 0, "paleStone");
    });
  }
  return { apothem: ap, side };
}
// a point d metres out from the middle of a round room toward side `seg`
// (n sides), and the yaw that looks out that way
export function roundPoint(n, seg, d) {
  const yaw = (seg * 2 * PI) / n;
  return { x: Math.sin(yaw) * d, z: Math.cos(yaw) * d, yaw };
}

// where an exit / opening on a side wall is, in room metres (on the inner
// face, at its sill), and the yaw that faces out through it
export function sidePoint(def, side, at, y = 0) {
  const { w, d } = def.dimensions;
  if (side === "n") return { x: at, y, z: d / 2, yaw: 0 };
  if (side === "s") return { x: at, y, z: -d / 2, yaw: PI };
  if (side === "e") return { x: w / 2, y, z: at, yaw: PI / 2 };
  return { x: -w / 2, y, z: at, yaw: -PI / 2 };
}

// ---------------------------------------------------------------- decoration helpers
// A banner of an Order (or a house) hung flat on the current frame's z plane (a wall's
// face), from a rod, top edge at y.
export function wallBanner(k, orderId, x, y, z = -0.06, w = 1.6, h = 4.2) {
  if (!colorsOf(orderId)) return; // (an Order's or a house's id)
  k.atlasQuad("banners", bannerPainter(orderId), (m, uv) => k.quad(x, y - h / 2, z, w, h, m, uv), { cols: 4, cell: 128, cellH: 384, alpha: true });
  k.box(x - w / 2 - 0.15, y - 0.03, z - 0.06, x + w / 2 + 0.15, y + 0.05, z + 0.02, "iron");
}
const bannerPainters = {};
function bannerPainter(id) {
  return (bannerPainters[id] ||= bannerArt(id));
}
