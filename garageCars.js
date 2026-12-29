// garageCars.js — the garage's own pair (garage.js): the Nightjar, a low
// armoured car, and the Wraith, its bike. One of each in the whole world.
//
// Both are cut from creases: a few lines run nose to tail, and between every
// two is a panel, a surface of its own, so the light breaks sharply along each
// line but flows smoothly down the length. Everything lying on a panel (lamps,
// vents, seams) is a patch of that same surface, a few mm proud of it.
import { curve } from "./carBody.js";

const V3 = BABYLON.Vector3;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;
const at = (f, z) => (typeof f === "function" ? f(z) : f);

// Patches for part maker P. A surface is s(t, z) → [x, y], t from 0 to 1 across
// the panel. Each is made on both sides; `out` is roughly which way it faces.
function patcher(P) {
  return function patch(mat, s, out, zs, o = {}) {
    const { t0 = 0, t1 = 1, n = 1, off = 0, one = false } = o;
    const point = (t, z) => {
      const [x, y] = s(t, z);
      if (!off) return [x, y, z];
      // (proud of the surface, along its normal)
      const e = 0.01, a = s(t + e, z), b = s(t - e, z), c = s(t, z + e), d = s(t, z - e);
      const ux = a[0] - b[0], uy = a[1] - b[1], vx = c[0] - d[0], vy = c[1] - d[1], vz = 2 * e;
      let nx = uy * vz, ny = -ux * vz, nz = ux * vy - uy * vx;
      const l = Math.hypot(nx, ny, nz) || 1, k = (nx * out[0] + ny * out[1] + nz * (out[2] || 0) < 0 ? -off : off) / l;
      return [x + nx * k, y + ny * k, z + nz * k];
    };
    const rows = [];
    for (let i = 0; i <= n; i++) rows.push(zs.map((z) => point(mix(at(t0, z), at(t1, z), i / n), z)));
    sheet(P, mat, rows, out);
    if (!one) sheet(P, mat, rows.map((r) => r.map(([x, y, z]) => [-x, y, z])), [-out[0], out[1], out[2] || 0]);
  };
}
// Rows of points as a surface facing `out` (Babylon's winding: along a row,
// crossed with row to row, points outward).
function sheet(P, mat, rows, out) {
  let s = 0;
  for (let i = 0; i + 1 < rows.length; i++)
    for (let j = 0; j + 1 < rows[i].length; j++) {
      const a = rows[i][j], b = rows[i][j + 1], c = rows[i + 1][j], d = rows[i + 1][j + 1];
      const p = [b[0] - a[0] + d[0] - c[0], b[1] - a[1] + d[1] - c[1], b[2] - a[2] + d[2] - c[2]],
        q = [c[0] - a[0] + d[0] - b[0], c[1] - a[1] + d[1] - b[1], c[2] - a[2] + d[2] - b[2]];
      s += (p[1] * q[2] - p[2] * q[1]) * out[0] + (p[2] * q[0] - p[0] * q[2]) * out[1] + (p[0] * q[1] - p[1] * q[0]) * (out[2] || 0);
    }
  const l = rows.map((r) => r.map((p) => new V3(p[0], p[1], p[2])));
  P.skin(mat, s < 0 ? l.reverse() : l);
}
const spanZ = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => mix(a, b, i / n));

// ---------------------------------------------------------------- the Nightjar
// Wide and flat, its wheels under high blades of bodywork, a narrow cabin set
// between them like a jet's, the back cut off square round two big outlets.
const N = {
  z0: -2.45, z1: 2.5,
  f: { z: 1.5, y: 0.36, r: 0.36, w: 0.3, x: 0.83, arch: 0.42 },
  b: { z: -1.42, y: 0.39, r: 0.39, w: 0.38, x: 0.85, arch: 0.455 },
  sill: 0.15,
  W: curve([[-2.45, 0.9], [-2.1, 1.0], [-1.42, 1.08], [-0.5, 0.97], [0.35, 0.92], [1.0, 0.98], [1.5, 1.03], [2.1, 0.88], [2.5, 0.56]]),
  waist: curve([[-2.45, 0.74], [-2.0, 0.82], [-1.42, 0.89], [-0.6, 0.7], [0.1, 0.6], [0.7, 0.63], [1.5, 0.81], [2.0, 0.65], [2.5, 0.4]]),
  crest: curve([[-2.45, 0.83], [-1.95, 0.94], [-1.42, 0.98], [-0.6, 0.83], [0.3, 0.7], [1.0, 0.8], [1.5, 0.88], [2.0, 0.72], [2.5, 0.43]]),
  inX: curve([[-2.45, 0.52], [-1.2, 0.6], [0.2, 0.62], [1.2, 0.54], [2.0, 0.42], [2.5, 0.25]]),
  inY: curve([[-2.45, 0.76], [-1.4, 0.8], [-0.5, 0.76], [0.4, 0.67], [1.2, 0.62], [2.0, 0.52], [2.5, 0.41]]),
  midY: curve([[-2.45, 0.79], [-1.2, 0.86], [0, 0.78], [0.9, 0.7], [1.6, 0.64], [2.2, 0.51], [2.5, 0.42]]),
};
const crestX = (z) => N.W(z) - 0.17 * clamp((2.75 - z) / 0.9, 0.5, 1);
// the panels, sill to centre line
const side = (t, z) => {
  const y = mix(N.sill, N.waist(z), t);
  // (drawn in at the doors, between the wheels)
  const door = clamp(1 - Math.abs(z - 0.1) / 0.95, 0, 1);
  return [N.W(z) * (0.9 + 0.1 * t) - 0.075 * Math.sin(Math.PI * clamp(t, 0, 1)) * door * door * (3 - 2 * door), y];
};
const shoulder = (t, z) => [mix(N.W(z), crestX(z), t), mix(N.waist(z), N.crest(z), t)];
const inner = (t, z) => [mix(crestX(z), N.inX(z), t), mix(N.crest(z), N.inY(z), t)];
const deck = (t, z) => [mix(N.inX(z), 0, t), mix(N.inY(z), N.midY(z), t)];
// how far up the side panel its lower edge is: over the wheels it's cut away
const cut = (z) => {
  for (const w of [N.f, N.b]) {
    const d = Math.abs(z - w.z);
    if (d < w.arch) return clamp((w.y + Math.sqrt(w.arch * w.arch - d * d) - N.sill) / (N.waist(z) - N.sill), 0, 0.97);
  }
  return 0;
};
// the cabin: its foot on the deck, the crease where side meets roof, the roof
const foot = curve([[-2.15, 0.08], [-1.4, 0.32], [-0.6, 0.55], [0.1, 0.59], [0.6, 0.5], [1.05, 0.26]]);
const roof = curve([[-2.15, 0.85], [-1.4, 1.0], [-0.75, 1.11], [-0.2, 1.14], [0.25, 1.07], [0.65, 0.89], [1.05, 0.7]]);
const deckY = (x, z) => mix(N.midY(z), N.inY(z), clamp(x / N.inX(z), 0, 1));
const cabin = (t, z) => {
  const b = foot(z), y0 = deckY(b, z) - 0.02;
  return [b * mix(1, 0.66, t), mix(y0, roof(z) - 0.03, t)];
};
const top = (t, z) => [foot(z) * 0.66 * (1 - t), roof(z) - 0.03 + 0.03 * t];

export function nightjarParts(P, lo) {
  const patch = patcher(P), step = lo > 1 ? 9 : lo ? 18 : 48;
  const zs = (a, b) => spanZ(a, b, Math.max(2, Math.ceil(((b - a) / (N.z1 - N.z0)) * step)));
  // stations for the flanks: closer round the wheel arches
  const ring = [];
  for (const w of [N.f, N.b]) {
    const n = lo > 1 ? 4 : lo ? 6 : 14;
    for (let i = 0; i <= n; i++) ring.push(w.z + Math.cos((i / n) * Math.PI) * w.arch * 0.9999);
    ring.push(w.z - w.arch * 1.001, w.z + w.arch * 1.001);
  }
  const flank = [...zs(N.z0, N.z1).filter((z) => ![N.f, N.b].some((w) => Math.abs(z - w.z) < w.arch)), ...ring].sort((a, b) => a - b);
  const all = zs(N.z0, N.z1);
  // ---- the shell
  patch("body", side, [1, 0], flank, { t0: cut, n: lo ? 1 : 6 });
  patch("body", shoulder, [1, 0.6], all);
  patch("body", inner, [-0.5, 1], all);
  patch("body", deck, [0, 1], all);
  patch("body", cabin, [1, 0.4], zs(-2.15, -0.95));
  patch("glass", cabin, [1, 0.4], zs(-0.95, 1.05));
  patch("body", top, [0, 1], zs(-2.15, 0));
  patch("glass", top, [0, 1], zs(0, 1.05));
  // ends: the nose under its edge, the cut-off tail
  const end = (z, y0, dz) => {
    const l = [];
    for (const s of [shoulder, inner, deck]) for (const t of [0, 1]) l.push(s(t, z));
    const both = [...l, ...l.slice().reverse().map(([x, y]) => [-x, y])];
    sheet(P, "dark", [both.map(([x, y]) => [x, y, z]), both.map(([x]) => [x * 0.97, y0, z + dz])], [0, 0, z]);
  };
  end(N.z0 + 0.02, 0.3, 0.05);
  end(N.z1 - 0.01, 0.13, -0.02);
  // ---- under it: floor, splitter, side blades, diffuser
  P.loft("dark", [[-2.3, 0.16, 0.3, 0.6, 0.8, 0.02], [-1.0, 0.13, 0.3, 0.6, 0.6, 0.02], [1.0, 0.13, 0.3, 0.6, 0.6, 0.02], [2.45, 0.13, 0.2, 0.5, 0.5, 0.02]]);
  P.loft("dark", [[1.93, 0.09, 0.125, 0.96, 0.96, 0.01], [2.25, 0.09, 0.125, 0.87, 0.87, 0.01], [2.62, 0.09, 0.12, 0.5, 0.5, 0.01]]);
  P.loft("accent", [[1.95, 0.125, 0.134, 0.95, 0.95, 0.003], [2.25, 0.125, 0.134, 0.86, 0.86, 0.003], [2.6, 0.12, 0.129, 0.49, 0.49, 0.003]]);
  for (const s of [-1, 1]) {
    P.loft("dark", [[-0.92, 0.09, 0.15, 0.1, 0.1, 0.01, s * 0.93], [0.1, 0.09, 0.14, 0.12, 0.12, 0.01, s * 0.88], [1.02, 0.09, 0.15, 0.1, 0.1, 0.01, s * 0.9]]);
    P.loft("dark", [[1.92, 0.12, 0.34, 0.015, 0.015, 0.004, s * 0.97], [2.3, 0.12, 0.2, 0.015, 0.015, 0.004, s * 0.84]]); // the splitter's fins
  }
  if (!lo) for (let i = -3; i <= 3; i++) P.box(0.02, 0.2, 0.46, i * 0.2, 0.2, -2.32, "dark", 0.12);
  // the nose's mouth: fine slats behind a bronze lip
  for (let k = 0; k < (lo ? 0 : 5); k++) P.box(0.96, 0.009, 0.02, 0, 0.18 + k * 0.042, N.z1 - 0.012, "rim");
  // ---- wheels: deep bronze blades in dark wells
  for (const w of [N.f, N.b]) for (const s of [-1, 1]) {
    P.wheel(w.r * 2, w.w, s * w.x, w.y, w.z, { rimMat: "accent", spokes: 9, profile: 0.15 });
    P.fender(w.arch, 0.5, s * (w.x - 0.1), w.y, w.z, 0, Math.PI, "dark");
    P.arch(w.arch, s * 0.62, w.y, w.z);
    if (!lo) P.torus(w.r * 1.62, 0.018, s * (w.x + w.w * 0.45), w.y, w.z, "chrome", 0, Math.PI / 2);
  }
  // ---- light: a thin blade down each front wing with a hook at its end, one
  // line right across the back
  patch("dark", shoulder, [1, 0.6], zs(1.72, 2.47), { t0: 0.06, t1: 0.86, off: 0.004 });
  patch("light", shoulder, [1, 0.6], zs(1.8, 2.44), { t0: (z) => mix(0.62, 0.3, (z - 1.8) / 0.64), t1: (z) => mix(0.7, 0.62, (z - 1.8) / 0.64), off: 0.012 + lo * 0.01 });
  patch("light", side, [1, 0], zs(2.36, 2.42), { t0: 0.35, t1: 1, off: 0.008 + lo * 0.01 });
  P.box(1.5, 0.022, 0.02, 0, 0.715, N.z0 - 0.02, "tail");
  for (const s of [-1, 1]) {
    P.strut("tail", [s * 0.75, 0.715, N.z0 - 0.02], [s * 0.9, 0.8, N.z0 + 0.06], 0.022, 0.022);
    P.strut("tail", [s * 0.75, 0.715, N.z0 - 0.02], [s * 0.84, 0.52, N.z0 + 0.0], 0.022, 0.022);
    P.box(0.1, 0.02, 0.02, s * 0.55, 0.33, N.z0 - 0.0, "amber");
  }
  // ---- the back: two outlets side by side, slats over the engine, a low blade
  for (const s of [-1, 1]) {
    P.cyl(0.27, 0.16, s * 0.2, 0.5, N.z0 - 0.01, "accent", Math.PI / 2, 0, 24);
    P.cyl(0.23, 0.17, s * 0.2, 0.5, N.z0 - 0.012, "chrome", Math.PI / 2, 0, 24);
    P.cyl(0.19, 0.18, s * 0.2, 0.5, N.z0 - 0.014, "dark", Math.PI / 2, 0, 24);
    if (!lo) for (let k = 0; k < 4; k++) P.box(0.18, 0.012, 0.01, s * 0.2, 0.5, N.z0 - 0.106, "rim", 0, 0, (k / 4) * Math.PI);
    if (!lo) for (let k = 0; k < 4; k++) P.box(0.34, 0.016, 0.02, s * 0.62, 0.42 + k * 0.06, N.z0 - 0.005, "rim");
    P.strut("dark", [s * 0.62, N.crest(-2.2) - 0.08, -2.2], [s * 0.66, 1.03, -2.36], 0.03, 0.16);
  }
  P.loft("dark", [[-2.52, 1.04, 1.062, 0.98, 0.98, 0.008], [-2.38, 1.028, 1.055, 1.0, 1.0, 0.01], [-2.22, 1.02, 1.03, 0.97, 0.97, 0.004]]);
  if (lo > 1) return;
  for (let k = 0; k < 6; k++) {
    const z = -1.2 - k * 0.19;
    patch("dark", cabin, [1, 0.4], [z - 0.1, z], { t0: 0.18, t1: 0.86, off: 0.007 });
  }
  // ---- guns: a pair of three-barrelled ones let into the nose
  for (const s of [-1, 1]) {
    P.box(0.2, 0.15, 0.5, s * 0.62, 0.4, 2.12, "dark");
    P.cyl(0.13, 0.34, s * 0.62, 0.4, 2.38, "rim", Math.PI / 2, 0, 18);
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI * 2 + 0.5;
      P.cyl(0.036, 0.4, s * 0.62 + Math.cos(a) * 0.036, 0.4 + Math.sin(a) * 0.036, 2.46, "dark", Math.PI / 2, 0, 10);
    }
    P.cyl(0.125, 0.03, s * 0.62, 0.4, 2.58, "accent", Math.PI / 2, 0, 18);
  }
  // ---- intakes: behind the doors, in the bonnet, over the front wheels
  patch("dark", side, [1, 0], zs(-0.88, -0.18), { t0: (z) => mix(0.3, 0.62, (z + 0.88) / 0.7), t1: (z) => mix(0.93, 0.68, (z + 0.88) / 0.7), off: 0.006 });
  patch("accent", side, [1, 0], zs(-0.9, 1.0), { t0: 0.02, t1: 0.07, off: 0.005 });
  patch("dark", deck, [0, 1], zs(1.45, 1.95), { t0: (z) => mix(0.45, 0.2, (z - 1.45) / 0.5), t1: 0.72, off: 0.005 });
  if (lo) return;
  for (let k = 0; k < 4; k++) patch("dark", inner, [-0.5, 1], [1.22 + k * 0.13, 1.28 + k * 0.13], { t0: 0.12, t1: 0.62, off: 0.005 });
  for (let k = 0; k < 3; k++) patch("body", side, [1, 0], zs(-0.8 + k * 0.16, -0.76 + k * 0.16), { t0: 0.42 + k * 0.06, t1: 0.86 - k * 0.05, off: 0.022 });
  // ---- shut lines and glazing bars
  for (const z of [-0.1, 0.92]) patch("dark", side, [1, 0], [z - 0.006, z + 0.006], { t0: 0.09, off: 0.002, n: 6 });
  for (const z of [-0.6, 0.98]) patch("dark", inner, [-0.5, 1], [z - 0.006, z + 0.006], { off: 0.002 });
  patch("dark", deck, [0, 1], [1.115, 1.127], { off: 0.002 });
  patch("dark", deck, [0, 1], zs(1.12, 2.45), { t0: 0.96, t1: 1, off: 0.003 });
  const line = zs(-0.95, 1.03).map((z) => { const [x, y] = cabin(1, z); return [x, y, z]; });
  for (const s of [-1, 1]) {
    for (let i = 0; i + 1 < line.length; i++) P.strut("dark", [s * line[i][0], line[i][1], line[i][2]], [s * line[i + 1][0], line[i + 1][1], line[i + 1][2]], 0.03);
    const a = cabin(0, -0.3), b = cabin(1, -0.55);
    P.strut("dark", [s * a[0], a[1], -0.3], [s * b[0], b[1], -0.55], 0.05, 0.04);
    // mirrors: thin blades on stalks
    P.pad("dark", 0.17, 0.035, 0.09, s * 0.8, 0.93, 0.62, 0.012);
    P.strut("dark", [s * 0.72, 0.92, 0.62], [s * 0.6, 0.72, 0.55], 0.02);
  }
  // the roof's scoop
  P.loft("dark", [[-0.75, 1.1, 1.17, 0.06, 0.05, 0.02], [-0.32, 1.12, 1.185, 0.11, 0.09, 0.02], [-0.28, 1.13, 1.18, 0.105, 0.085, 0.02]]);
}

// ---------------------------------------------------------------- the Wraith
// Long and low, two fat tyres round open hubs (nothing in the middle of them),
// one long blade of bodywork from the lamp to the tail, a gun along each side.
const B = {
  wy: 0.37, fz: 0.88, rz: -0.84, r: 0.37,
  top: curve([[-1.2, 1.02], [-0.7, 0.93], [-0.35, 0.86], [0, 0.99], [0.35, 1.06], [0.72, 1.03], [1.18, 0.88]]),
  rx: curve([[-1.2, 0.03], [-0.7, 0.09], [-0.35, 0.11], [0, 0.14], [0.35, 0.16], [0.72, 0.12], [1.18, 0.03]]),
  wx: curve([[-1.2, 0.07], [-0.7, 0.16], [-0.35, 0.16], [0, 0.22], [0.35, 0.265], [0.72, 0.22], [1.18, 0.06]]),
  wY: curve([[-1.2, 0.97], [-0.7, 0.86], [-0.35, 0.74], [0, 0.78], [0.35, 0.86], [0.72, 0.9], [1.18, 0.82]]),
  kx: curve([[-1.2, 0.03], [-0.7, 0.09], [-0.42, 0.1], [-0.2, 0.15], [0.3, 0.19], [0.5, 0.17], [0.72, 0.15], [1.18, 0.03]]),
  kY: curve([[-1.2, 0.94], [-0.7, 0.8], [-0.45, 0.74], [-0.2, 0.5], [0.2, 0.44], [0.42, 0.62], [0.55, 0.79], [1.18, 0.78]]),
};
const bLow = (t, z) => [mix(B.kx(z), B.wx(z), t), mix(B.kY(z), B.wY(z), t)];
const bUp = (t, z) => [mix(B.wx(z), B.rx(z), t), mix(B.wY(z), B.top(z) - 0.02, t)];
const bTop = (t, z) => [B.rx(z) * (1 - t), B.top(z) - 0.02 + 0.02 * t];

export function wraithParts(P, lo) {
  const patch = patcher(P), step = lo > 1 ? 8 : lo ? 14 : 34;
  const zs = (a, b) => spanZ(a, b, Math.max(2, Math.ceil(((b - a) / 2.4) * step)));
  // ---- wheels: a tyre and a ring, open in the middle, a thin bronze line in it
  for (const [z, w] of [[B.fz, 0.22], [B.rz, 0.3]]) {
    const tk = 0.15;
    if (lo > 1) P.cyl(B.r * 2, w, 0, B.wy, z, "tyre", 0, Math.PI / 2);
    else {
      P.torus(B.r * 2 - tk, tk, 0, B.wy, z, "tyre", 0, Math.PI / 2, w / tk, 32);
      P.torus(0.44, 0.05, 0, B.wy, z, "rim", 0, Math.PI / 2, (w * 0.78) / 0.05, 32);
      for (const s of [-1, 1]) P.torus(0.46, 0.022, s * w * 0.42, B.wy, z, "accent", 0, Math.PI / 2, 1, 32);
    }
    P.fender(B.r + 0.045, w * 0.9, 0, B.wy, z, z > 0 ? Math.PI * 0.3 : Math.PI * 0.22, Math.PI * 0.42, "body");
  }
  // ---- the arms that hold them, ring to frame
  for (const s of [-1, 1]) {
    P.strut("dark", [s * 0.15, 0.4, B.fz - 0.2], [s * 0.17, 0.86, 0.5], 0.05, 0.12);
    P.strut("dark", [s * 0.15, 0.55, B.fz - 0.13], [s * 0.17, 0.92, 0.62], 0.04, 0.06);
    P.box(0.05, 0.16, 0.2, s * 0.15, 0.4, B.fz - 0.2, "rim", 0.5);
    P.strut("dark", [s * 0.19, 0.4, -0.05], [s * 0.2, B.wy + 0.02, B.rz + 0.2], 0.05, 0.13);
    P.box(0.05, 0.16, 0.2, s * 0.195, B.wy + 0.01, B.rz + 0.2, "rim");
    if (!lo) P.strut("accent", [s * 0.225, 0.42, -0.1], [s * 0.232, B.wy + 0.02, B.rz + 0.25], 0.012, 0.02);
  }
  // ---- the blade of bodywork, a dark seat let into it
  patch("body", bLow, [1, -0.3], zs(-1.2, 1.18));
  patch("body", bUp, [1, 0.6], zs(-1.2, 1.18));
  patch("body", bTop, [0, 1], zs(-1.2, 1.18));
  patch("dark", bTop, [0, 1], zs(-0.78, -0.12), { off: 0.022 });
  patch("dark", bUp, [1, 0.6], zs(-0.78, -0.12), { t0: 0.45, t1: 1, off: 0.018 });
  // its underside, and the engine below: a ribbed block, a belly blade
  sheet(P, "dark", [zs(-1.2, 1.18).map((z) => [B.kx(z), B.kY(z), z]), zs(-1.2, 1.18).map((z) => [-B.kx(z), B.kY(z), z])], [0, -1, 0]);
  P.loft("dark", [[-0.4, 0.3, 0.62, 0.12, 0.13, 0.03], [0.05, 0.24, 0.72, 0.17, 0.18, 0.04], [0.42, 0.28, 0.7, 0.13, 0.15, 0.03]]);
  P.loft("body", [[-0.36, 0.2, 0.32, 0.1, 0.17, 0.02], [0.1, 0.16, 0.36, 0.13, 0.215, 0.02], [0.47, 0.24, 0.36, 0.08, 0.14, 0.02]]);
  // ---- guns, one along each side of the front wheel
  for (const s of [-1, 1]) {
    P.loft("dark", [[0.18, 0.56, 0.68, 0.045, 0.045, 0.012, s * 0.25], [0.6, 0.55, 0.69, 0.055, 0.055, 0.015, s * 0.27], [0.92, 0.57, 0.67, 0.045, 0.045, 0.012, s * 0.27]]);
    P.cyl(0.05, 0.42, s * 0.27, 0.62, 1.08, "rim", Math.PI / 2, 0, 12);
    P.cyl(0.07, 0.1, s * 0.27, 0.62, 1.22, "dark", Math.PI / 2, 0, 12);
    P.cyl(0.074, 0.02, s * 0.27, 0.62, 1.16, "accent", Math.PI / 2, 0, 12);
  }
  // ---- lamps: a thin upright blade between two slits; a line at the tail
  P.box(0.018, 0.13, 0.02, 0, 0.84, 1.185, "light", -0.2);
  patch("light", bUp, [1, 0.6], zs(0.86, 1.14), { t0: 0.12, t1: 0.3, off: 0.006 + lo * 0.01 });
  patch("tail", bUp, [1, 0.6], zs(-1.18, -0.86), { t0: 0.35, t1: 0.55, off: 0.006 + lo * 0.01 });
  P.box(0.09, 0.02, 0.02, 0, 0.985, -1.205, "tail");
  if (lo) return;
  // ---- screen, bars, pegs, pipes, seams
  P.strut("glass", [0, 1.02, 0.74], [0, 1.17, 0.5], 0.2, 0.012);
  P.box(0.15, 0.07, 0.015, 0, 1.075, 0.47, "glass", -0.9);
  for (const s of [-1, 1]) {
    P.strut("dark", [s * 0.08, 0.99, 0.54], [s * 0.33, 0.98, 0.42], 0.032);
    P.cyl(0.044, 0.13, s * 0.33, 0.98, 0.42, "dark", 0, Math.PI / 2);
    P.strut("chrome", [s * 0.31, 0.995, 0.46], [s * 0.4, 0.985, 0.47], 0.012);
    P.cyl(0.03, 0.1, s * 0.23, 0.46, -0.36, "rim", 0, Math.PI / 2);
    P.strut("dark", [s * 0.16, 0.5, -0.28], [s * 0.2, 0.46, -0.36], 0.03);
    P.strut("rim", [s * 0.1, 0.72, -0.5], [s * 0.115, 0.86, -1.04], 0.075);
    P.cyl(0.056, 0.02, s * 0.116, 0.863, -1.05, "dark", Math.PI / 2 - 0.25);
    for (let k = 0; k < 5; k++) P.box(0.012, 0.018, 0.34, s * (0.176 + (k < 3 ? 0.004 : 0)), 0.42 + k * 0.055, 0.03, "rim");
    P.pad("dark", 0.13, 0.03, 0.06, s * 0.27, 1.12, 0.62, 0.012);
    P.strut("dark", [s * 0.17, 0.98, 0.66], [s * 0.25, 1.11, 0.62], 0.014);
  }
  patch("accent", bUp, [1, 0.6], zs(-0.1, 0.82), { t0: 0.02, t1: 0.08, off: 0.004 });
  patch("dark", bLow, [1, -0.3], zs(0.02, 0.38), { t0: (z) => mix(0.7, 0.3, z / 0.38), t1: 0.8, off: 0.005 });
  patch("dark", bUp, [1, 0.6], [0.56, 0.568], { off: 0.002 });
}
