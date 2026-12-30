// cockpit.js — a car seen from the driver's seat (first person, V while
// driving): a moulded dashboard with stitched leather, vents, a cluster of
// working dials, a sat-nav showing the real map, the steering wheel with your
// hands round it, doors, seats, pillars and roof, and the bonnet out ahead in
// the car's own paint. The car's model is hidden meanwhile (its inside is just
// its outside), so this stands in for it.
// Built once per kind of vehicle, the first time it's driven like this: one
// mesh per material, plus the wheel, the needles and the forearms, which move.
// What it's trimmed in goes by the car you're in (themeOf): its paint, and
// what sort of car it is. Drawn over the world (the hands' rendering group), so
// a wall you've nosed into never pokes through the dashboard.
import { V3, scene, hex, litMat, flatMat, clamp, canvasTex, hemi, LITE } from "./engine.js";
import { gloss, GLOSS } from "./carGloss.js";

const B = BABYLON, C3 = B.Color3, Mx = B.Matrix;
// Where the driver's eyes are and how the cab is laid out, per vehicle (by its
// spec's name). eye: [x, y, z] in the vehicle's space; wheel: its diameter;
// tilt: how far the wheel's column leans back from upright (a bus's wheel is
// nearly flat); hood: how much bonnet there is out ahead (0: a flat front);
// rear: what's behind you (seats, or a wall)
const CABS = {
  car: { eye: [-0.37, 1.12, -0.2], wheel: 0.37, tilt: 1.2, hood: 1, rear: 1 },
  SUV: { eye: [-0.4, 1.56, 0.05], wheel: 0.38, tilt: 1.12, hood: 1, rear: 1 },
  supercar: { eye: [-0.38, 0.92, -0.35], wheel: 0.35, tilt: 1.28, hood: 1, low: 1 },
  nightjar: { eye: [-0.36, 0.93, -0.1], wheel: 0.35, tilt: 1.28, hood: 1, low: 1 },
  van: { eye: [-0.42, 1.8, 1.0], wheel: 0.4, tilt: 1.02, hood: 0.5 },
  truck: { eye: [-0.55, 2.6, 2.75], wheel: 0.46, tilt: 0.85, hood: 0 },
  bus: { eye: [-0.65, 2.25, 4.55], wheel: 0.48, tilt: 0.75, hood: 0 },
  "double-decker": { eye: [-0.65, 2.1, 4.15], wheel: 0.48, tilt: 0.75, hood: 0 },
};
// a kind not in the list: laid out from its size like a car's
function cabOf(spec) {
  const tall = spec.ht > 2.2;
  return (
    CABS[spec.name] || {
      eye: [-spec.hw * 0.4, Math.min(spec.ht * 0.78, 2.4), tall ? spec.hd - 1.4 : -0.1],
      wheel: 0.38,
      tilt: tall ? 0.85 : 1.15,
      hood: tall ? 0 : 1,
    }
  );
}

// ---------------------------------------------------------------- what it's trimmed in
// upper: the top of the dash and doors; accent: the seats, the lower dash, the
// door cards; trim: the strip across (wood, alu, carbon, plain); stitch: the
// thread; lining: the roof; glow: the thin line of light, and the dials' own
const theme = (upper, accent, trim, stitch, lining, glow) => ({ upper, accent, trim, stitch, lining, glow });
function themeOf(v, spec, paint) {
  const n = (v.tpl && v.tpl.name) || "", p = paint || { r: 0.3, g: 0.3, b: 0.3 };
  const hi = Math.max(p.r, p.g, p.b), lo = Math.min(p.r, p.g, p.b), sat = hi > 0.02 ? (hi - lo) / hi : 0;
  // (the paint's own colour, bright enough to be thread)
  const vivid = () => { const k = 0.75 / Math.max(hi, 0.05), g = (hi + lo) / 2; return new C3(...[p.r, p.g, p.b].map((c) => clamp((g + (c - g) * 1.5) * k, 0.04, 0.9))).toHexString(); };
  const own = sat > 0.3 ? vivid() : "#b9bcc0";
  if (spec.name === "nightjar") return theme("#26272b", "#6b4a33", "carbon", "#d0854a", "#2b2b2e", "#ff8a3c");
  if (spec.name === "supercar") return theme("#292a2e", sat > 0.3 && hi > 0.12 ? "#3a3b40" : "#5a2723", "carbon", own === "#b9bcc0" ? "#d8584a" : own, "#2e2e31", "#4fb4ff");
  if (/^police/.test(n)) return theme("#2c2e32", "#3b4048", "plain", "#6f7a88", "#8b8b88", "#4f9dff");
  if (/^(taxi|blackCab)/.test(n)) return theme("#2c2c2e", "#45413d", "plain", "#9a8a5a", "#8f8b82", "#ffb347");
  if (spec.ht > 2.2) return theme("#36393d", "#5b636c", "plain", "#8d959c", "#a09d96", "#6fc3ff");
  if (/^hatch/.test(n)) return theme("#2d2f33", "#4a4e55", "alu", own, "#96938c", "#6fc3ff");
  // saloons and SUVs: what the maker would put with that paint
  const lum = p.r * 0.3 + p.g * 0.59 + p.b * 0.11;
  if (sat > 0.35 && p.r === hi) return theme("#2f2a28", "#b7a180", "wood", "#e4d6ba", "#b3aa9a", "#ffcf8f");
  if (lum > 0.4) return theme("#2d2f33", "#5a2f27", "alu", "#c07a64", "#a5a29b", "#ff9c6b");
  if (lum > 0.12) return theme("#2f3135", "#6d6a66", "alu", "#c9c6c0", "#a5a29b", "#8fd0ff");
  return theme("#2e2a28", "#7d5c3e", "wood", "#d9bd98", "#aaa294", "#ffc27a");
}

// ---------------------------------------------------------------- materials
let M = null; // shared, made on first use; a car's theme only recolours them
const rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
// a picture worked out point by point: f(x, y) → brightness (or [r, g, b])
function picture(name, n, f) {
  return canvasTex(name, n, (g) => {
    const im = g.createImageData(n, n);
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        const c = f(x, y), o = (y * n + x) * 4;
        for (let k = 0; k < 3; k++) im.data[o + k] = 255 * clamp(c.length ? c[k] : c, 0, 1);
        im.data[o + 3] = 255;
      }
    g.putImageData(im, 0, 0);
  });
}
// leather: pebbles (the nearest and next nearest of scattered points)
function pebbles(n, cells) {
  const pts = Array.from({ length: cells * cells }, () => [rnd(), rnd()]), out = new Float32Array(n * n), w = n / cells;
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const cx = Math.floor(x / w), cy = Math.floor(y / w);
      let a = 9, b = 9;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
        const p = pts[((cy + j + cells) % cells) * cells + ((cx + i + cells) % cells)], d = Math.hypot(cx + i + p[0] - x / w, cy + j + p[1] - y / w);
        if (d < a) { b = a; a = d; } else if (d < b) b = d;
      }
      out[y * n + x] = Math.min(1, (b - a) * 2.6);
    }
  return out;
}
function materials(m) {
  if (M) return M;
  const n = 128, hide = pebbles(n, 22), at = (x, y) => hide[((y + n) % n) * n + ((x + n) % n)];
  const hideT = picture("ckHideT", n, (x, y) => 0.84 + 0.16 * at(x, y));
  const hideN = LITE ? null : picture("ckHideN", n, (x, y) => [0.5 + (at(x - 1, y) - at(x + 1, y)) * 0.22, 0.5 + (at(x, y - 1) - at(x, y + 1)) * 0.22, 0.95]);
  const leather = (name, spec) => {
    const t = litMat(name, hex("#808080"), spec);
    t.diffuseTexture = hideT;
    if (hideN) t.bumpTexture = hideN;
    t.specularPower = 22;
    return t;
  };
  const plain = (name, color, spec, power = 40) => { const t = litMat(name, hex(color), spec); t.specularPower = power; return t; };
  const tex = (name, color, spec, power, t) => { const q = plain(name, color, spec, power); q.diffuseTexture = t; return q; };
  const wave = (y, k) => Math.sin(y * k);
  M = {
    upper: leather("ckUpper", 0.1),
    accent: leather("ckAccent", 0.14),
    grip: leather("ckGripL", 0.16),
    plastic: plain("ckPlastic", "#2b2d31", 0.1),
    dark: plain("ckDark", "#0f1012", 0.12),
    piano: plain("ckPiano", "#0b0c0e", 0.7, 160),
    metal: gloss(plain("ckMetal", "#b4b8bd", 0.7, 90), GLOSS.METAL),
    stitch: plain("ckStitch", "#d0a070", 0.05),
    lining: tex("ckLining", "#8d8a83", 0.02, 10, picture("ckWeave", 64, (x, y) => 0.9 + 0.1 * ((x + y) % 4 < 2 ? 1 : 0) * rnd())),
    trims: {
      // (book-matched veneer; brushed; a two-by-two twill; satin plastic)
      wood: tex("ckWood", "#8a5a34", 0.45, 110, picture("ckWoodT", 256, (x, y) => {
        const yy = y + 9 * wave(x, (2 * Math.PI) / 256) + 3 * wave(x + y * 0.4, (6 * Math.PI) / 256), g = 0.5 + 0.5 * Math.sin(yy * 0.42) * Math.sin(yy * 0.11 + 1);
        const f = 0.6 + 0.4 * g - 0.06 * rnd(); return [f, f * 0.94, f * 0.86];
      })),
      alu: tex("ckAlu", "#8f949a", 0.5, 36, (() => { const row = Array.from({ length: 128 }, () => rnd()); return picture("ckAluT", 128, (x, y) => 0.82 + 0.13 * row[y] + 0.05 * rnd()); })()),
      carbon: tex("ckCarbon", "#54575d", 0.55, 90, picture("ckCarbonT", 64, (x, y) => {
        const i = x >> 3, j = y >> 3, over = ((i - j) & 3) < 2, e = over ? (y & 7) / 7 : (x & 7) / 7;
        return (over ? 0.78 : 0.38) * (0.72 + 0.28 * Math.sin(e * Math.PI));
      })),
      plain: plain("ckSatin", "#5c6167", 0.2, 30),
    },
    // (the bonnet: the same clearcoat as the car outside)
    paint: gloss(litMat("ckPaint", hex("#9b1c1c"), 0.85), GLOSS.PAINT),
    mirror: gloss(plain("ckMirror", "#59636b", 0.6, 120), GLOSS.METAL),
    glow: flatMat("ckGlow", hex("#6fc3ff"), 1),
    needle: flatMat("ckNeedle", hex("#ff4a1c"), 1),
    mark: flatMat("ckMark", hex("#aab4bc"), 1),
    beacon: flatMat("ckBeacon", hex("#d23b30"), 1),
    skin: m.glove,
    sleeve: m.sleeve,
  };
  M.trims.carbon.diffuseTexture.uScale = M.trims.carbon.diffuseTexture.vScale = 5;
  M.paint.specularPower = 260;
  for (const k in M) if (M[k].getClassName) M[k].backFaceCulling = false;
  for (const k in M.trims) M.trims[k].backFaceCulling = false;
  return M;
}
// (how many metres one repeat of a material's picture covers)
const TILE = { upper: 0.11, accent: 0.11, grip: 0.08, lining: 0.05, trim: 0.22 };

// ---------------------------------------------------------------- shapes
// Everything's points go into one list per material. light(x, y, z): how much
// daylight gets down to there (as vertex colours: darker toward the footwells)
class Shapes {
  constructor(eye, light) { this.eye = eye; this.light = light; this.by = new Map(); }
  add(mat, pos, nrm, uv, idx, m = null) {
    let b = this.by.get(mat);
    if (!b) this.by.set(mat, (b = { pos: [], nrm: [], uv: [], col: [], idx: [] }));
    const base = b.pos.length / 3, k = 1 / (TILE[mat] || 1), p = new V3(), q = new V3();
    for (let i = 0; i < pos.length; i += 3) {
      p.set(pos[i], pos[i + 1], pos[i + 2]); q.set(nrm[i], nrm[i + 1], nrm[i + 2]);
      if (m) { V3.TransformCoordinatesToRef(p, m, p); V3.TransformNormalToRef(q, m, q); q.normalize(); }
      const l = this.light ? this.light(p.x, p.y, p.z) : 1;
      b.pos.push(p.x, p.y, p.z); b.nrm.push(q.x, q.y, q.z); b.col.push(l, l, l, 1);
    }
    for (const u of uv) b.uv.push(u * k);
    for (const i of idx) b.idx.push(base + i);
  }
  // a smooth skin over rows of points; it faces the driver (or away: out = -1)
  skin(mat, rows, out = 1, closed = false) {
    const pos = [], uv = [], idx = [], w = rows[0].length;
    let v = 0;
    rows.forEach((r, j) => {
      if (j) v += Math.hypot(...[0, 1, 2].map((k) => r[w >> 1][k] - rows[j - 1][w >> 1][k]));
      let u = 0;
      r.forEach((p, i) => { if (i) u += Math.hypot(p[0] - r[i - 1][0], p[1] - r[i - 1][1], p[2] - r[i - 1][2]); pos.push(...p); uv.push(u, v); });
    });
    for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < w - 1; i++) { const a = j * w + i; idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
    const nrm = [];
    B.VertexData.ComputeNormals(pos, idx, nrm);
    if (closed) for (let j = 0; j < rows.length; j++) { // (round and back to the start: no seam)
      const a = j * w * 3, z = (j * w + w - 1) * 3;
      for (let k = 0; k < 3; k++) nrm[a + k] = nrm[z + k] = (nrm[a + k] + nrm[z + k]) / 2;
    }
    let f = 0;
    if (!closed) { for (let i = 0; i < pos.length; i += 3) f += nrm[i] * (this.eye[0] - pos[i]) + nrm[i + 1] * (this.eye[1] - pos[i + 1]) + nrm[i + 2] * (this.eye[2] - pos[i + 2]); }
    if (closed ? out < 0 : f * out < 0) { for (let i = 0; i < nrm.length; i++) nrm[i] *= -1; }
    this.add(mat, pos, nrm, uv, idx);
  }
  // a box with rounded edges
  box(mat, w, h, d, r, m) {
    const H = [w / 2, h / 2, d / 2];
    r = Math.min(r, ...H);
    const cuts = H.map((a) => (!r ? [-a, a] : r < 0.006 || LITE ? [-a, -a + r, a - r, a] : [-a, -a + r * 0.35, -a + r, a - r, a - r * 0.35, a]));
    const pos = [], nrm = [], uv = [], idx = [];
    for (let ax = 0; ax < 3; ax++) for (const s of [-1, 1]) {
      const u = (ax + 1) % 3, v = (ax + 2) % 3, U = cuts[u], V = cuts[v], base = pos.length / 3;
      for (const b of V) for (const a of U) {
        const p = [0, 0, 0]; p[ax] = s * H[ax]; p[u] = a; p[v] = b;
        const c = p.map((q, k) => clamp(q, -(H[k] - r), H[k] - r)), e = r ? p.map((q, k) => q - c[k]) : [0, 1, 2].map((k) => (k === ax ? s : 0)), l = Math.hypot(...e) || 1;
        for (let k = 0; k < 3; k++) { pos.push(c[k] + (e[k] / l) * r); nrm.push(e[k] / l); }
        uv.push(ax === 0 ? b : a, ax === 0 ? a : b);
      }
      for (let j = 0; j < V.length - 1; j++) for (let i = 0; i < U.length - 1; i++) { const a = base + j * U.length + i, n = U.length; idx.push(a, a + 1, a + n, a + 1, a + n + 1, a + n); }
    }
    this.add(mat, pos, nrm, uv, idx, m);
  }
  // turned about y: profile [[r, y], …] from the bottom up the outside
  turned(mat, prof, seg, m) {
    const pos = [], nrm = [], uv = [], idx = [];
    for (let i = 0; i < prof.length - 1; i++) {
      const [r0, y0] = prof[i], [r1, y1] = prof[i + 1], l = Math.hypot(r1 - r0, y1 - y0) || 1, nr = (y1 - y0) / l, ny = -(r1 - r0) / l, base = pos.length / 3;
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
        pos.push(r0 * c, y0, r0 * s, r1 * c, y1, r1 * s); nrm.push(nr * c, ny, nr * s, nr * c, ny, nr * s); uv.push((k / seg) * r0 * 6.28, y0, (k / seg) * r0 * 6.28, y1);
      }
      for (let k = 0; k < seg; k++) { const a = base + k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    }
    this.add(mat, pos, nrm, uv, idx, m);
  }
  // a tube along points; rad: a number, or per point [across `side`, the other way]
  tube(mat, pts, rad, seg = 8, closed = false, side = null, ends = true) {
    const n = pts.length, P = pts.map((p) => new V3(...p)), pos = [], nrm = [], uv = [], idx = [];
    let up = null, v = 0;
    for (let i = 0; i < n + (closed ? 1 : 0); i++) {
      const j = i % n, d = P[closed ? (j + 1) % n : Math.min(n - 1, j + 1)].subtract(P[closed ? (j + n - 1) % n : Math.max(0, j - 1)]).normalize();
      const ref = side ? new V3(...side) : up || (Math.abs(d.y) < 0.9 ? new V3(0, 1, 0) : new V3(1, 0, 0));
      const a = ref.subtract(d.scale(V3.Dot(ref, d))).normalize(), b = V3.Cross(d, a);
      up = a;
      const r = Array.isArray(rad) ? rad[j] : rad, ra = r.length ? r[0] : r, rb = r.length ? r[1] : r;
      if (i) v += V3.Distance(P[j], P[(i - 1) % n]);
      for (let k = 0; k <= seg; k++) {
        const t = (k / seg) * Math.PI * 2, c = Math.cos(t), s = Math.sin(t);
        const q = a.scale(c * ra).add(b.scale(s * rb)), e = a.scale(c * rb).add(b.scale(s * ra)).normalize();
        pos.push(P[j].x + q.x, P[j].y + q.y, P[j].z + q.z); nrm.push(e.x, e.y, e.z); uv.push((k / seg) * ra * 6.28, v);
      }
    }
    const w = seg + 1, rings = pos.length / 3 / w;
    for (let j = 0; j < rings - 1; j++) for (let k = 0; k < seg; k++) { const a = j * w + k; idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
    this.add(mat, pos, nrm, uv, idx);
    // (the ends rounded over)
    if (!closed && ends) for (const e of [0, n - 1]) {
      const r = Array.isArray(rad) ? rad[e] : rad, q = r.length ? Math.min(...r) : r;
      this.ball(mat, r.length ? [q, q, q] : [q, q, q], Mx.Translation(P[e].x, P[e].y, P[e].z), 8);
    }
  }
  ball(mat, r, m, seg = 10) {
    const pos = [], nrm = [], uv = [], idx = [];
    for (let j = 0; j <= seg; j++) for (let k = 0; k <= seg; k++) {
      const a = (j / seg) * Math.PI, b = (k / seg) * Math.PI * 2, n = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)], e = new V3(n[0] / r[0], n[1] / r[1], n[2] / r[2]).normalize();
      pos.push(n[0] * r[0], n[1] * r[1], n[2] * r[2]); nrm.push(e.x, e.y, e.z); uv.push((k / seg) * r[0] * 6, (j / seg) * r[1] * 3);
    }
    const w = seg + 1;
    for (let j = 0; j < seg; j++) for (let k = 0; k < seg; k++) { const a = j * w + k; idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w); }
    this.add(mat, pos, nrm, uv, idx, m);
  }
  // a line of stitches along points, just proud of the leather
  stitches(pts, gap = 0.013) {
    let left = 0;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = new V3(...pts[i]), d = new V3(...pts[i + 1]).subtract(a), l = d.length();
      if (l < 1e-5) continue;
      d.scaleInPlace(1 / l);
      for (; left < l; left += LITE ? gap * 2 : gap) {
        const p = a.add(d.scale(left)), q = B.Quaternion.RotationYawPitchRoll(Math.atan2(d.x, d.z), -Math.asin(clamp(d.y, -1, 1)), 0);
        this.box("stitch", 0.0022, 0.0022, gap * 0.62, 0, Mx.Compose(V3.One(), q, p));
      }
      left -= l;
    }
  }
  // → { material's name: its mesh }
  build(parent, mt, group, mask) {
    const out = {};
    for (const [mat, b] of this.by) {
      const m = new B.Mesh("ck_" + mat, scene), vd = new B.VertexData();
      Object.assign(vd, { positions: b.pos, normals: b.nrm, uvs: b.uv, colors: b.col, indices: b.idx });
      vd.applyToMesh(m);
      m.hasVertexAlpha = false;
      out[mat] = finish(m, mat === "trim" ? mt.trims.alu : mt[mat], parent, group, mask);
    }
    return out;
  }
}
function finish(m, mat, parent, group, mask) {
  m.material = mat;
  m.parent = parent;
  m.renderingGroupId = group;
  m.layerMask = mask;
  m.isPickable = false;
  m.alwaysSelectAsActiveMesh = true; // (always right in front of the camera)
  return m;
}
const at = (x, y, z, rx = 0, ry = 0, rz = 0) => Mx.Compose(V3.One(), B.Quaternion.RotationYawPitchRoll(ry, rx, rz), new V3(x, y, z));
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mix = (a, b, t) => a + (b - a) * t;
const steps = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

// ---------------------------------------------------------------- the dials and screens
// where a dial's needle points for f, 0…1 (clockwise from straight up)
const SWEEP = (f) => (-128 + 256 * f) * (Math.PI / 180);
const FACE = { w: 1024, h: 400, W: 0.36, H: 0.1406, dial: 0.29 }; // (dial: how far each dial's middle is from the cluster's, of its width)
function drawCluster(g, top, sport, glow) {
  const { w, h } = FACE, bg = g.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0, "#0b0e12"); bg.addColorStop(1, "#040507");
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  const dial = (cx, n, label, red, unit) => {
    const cy = h * 0.52, R = h * 0.44;
    const f = g.createRadialGradient(cx, cy, R * 0.2, cx, cy, R);
    f.addColorStop(0, "#151a20"); f.addColorStop(0.86, "#0a0d11"); f.addColorStop(1, "#1d242c");
    g.fillStyle = f; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill();
    g.lineWidth = 5; g.strokeStyle = "#7d868f"; g.stroke();
    // (canvas angles go from three o'clock, clockwise)
    const A = (q) => SWEEP(q) - Math.PI / 2;
    g.lineWidth = 7; g.strokeStyle = glow; g.globalAlpha = 0.75; g.beginPath(); g.arc(cx, cy, R * 0.93, A(0), A(red)); g.stroke(); g.globalAlpha = 1;
    if (red < 1) { g.strokeStyle = "#ff3b2a"; g.beginPath(); g.arc(cx, cy, R * 0.93, A(red), A(1)); g.stroke(); }
    const small = 5;
    for (let i = 0; i <= n * small; i++) {
      const q = i / (n * small), a = A(q), big = i % small === 0, r0 = R * (big ? 0.76 : 0.82);
      g.strokeStyle = q > red + 1e-6 ? "#ff5a48" : big ? "#ffffff" : "#8d99a4"; g.lineWidth = big ? 5 : 2;
      g.beginPath(); g.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); g.lineTo(cx + Math.cos(a) * R * 0.88, cy + Math.sin(a) * R * 0.88); g.stroke();
      if (big) {
        g.fillStyle = q > red + 1e-6 ? "#ff6a58" : "#f3f6f8"; g.font = `${sport ? "italic " : ""}600 ${n > 10 ? 25 : 30}px Arial`; g.textAlign = "center"; g.textBaseline = "middle";
        g.fillText(label(i / small), cx + Math.cos(a) * R * 0.59, cy + Math.sin(a) * R * 0.59);
      }
    }
    g.fillStyle = "#9aa5af"; g.font = "20px Arial"; g.fillText(unit, cx, cy + R * 0.72);
  };
  const n = top <= 160 ? top / 20 : top / 40;
  dial(w * (0.5 - FACE.dial), n, (i) => String(Math.round((i * top) / n)), 1, "km/h");
  dial(w * (0.5 + FACE.dial), 8, (i) => String(i), 0.8, "x1000 rpm");
  // between them: fuel and temperature, along the bottom
  g.font = "18px Arial"; g.textAlign = "center";
  for (const [y, name, k, c] of [[h * 0.74, "F", 0.72, glow], [h * 0.86, "C", 0.48, "#9fd0ff"]]) {
    g.fillStyle = "#8d99a4"; g.fillText(name, w * 0.425, y + 2);
    for (let i = 0; i < 8; i++) { g.fillStyle = i / 8 < k ? c : "#262d35"; g.fillRect(w * 0.445 + i * 16, y - 7, 12, 12); }
  }
}
// a flat picture facing the driver, in its parent's plane (x right, y up)
function panel(name, w, h, tex, parent, group, mask, z = 0) {
  const m = B.MeshBuilder.CreatePlane(name, { width: w, height: h }, scene), t = flatMat(name + "M", new C3(0.92, 0.92, 0.92), 1);
  t.emissiveColor = new C3(0, 0, 0);
  t.emissiveTexture = tex;
  tex.wrapU = tex.wrapV = 0;
  m.position.z = z;
  return finish(m, t, parent, group, mask);
}
const rounded = (g, x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
const TRACKS = [["Harbour Lights", "The Night Ferry"], ["Slow Lane", "Copper & Pine"], ["Ninth Avenue", "Low Tide Radio"], ["Prayer Flags", "Himal Sound"]];
// the sat-nav: the game's own small map, the time, what's on the radio
function drawNav(g, w, h, glow, t) {
  g.fillStyle = "#0c1116"; g.fillRect(0, 0, w, h);
  const mapW = w * 0.62, src = document.getElementById("minimap");
  g.save(); rounded(g, 8, 8, mapW - 8, h - 16, 12); g.clip();
  g.fillStyle = "#1b2a33"; g.fillRect(0, 0, mapW, h);
  if (src && src.width) {
    // (its middle: the corners of it are cut off round)
    const s = src.width * 0.7, k = (h - 16) / (mapW - 8);
    try { g.drawImage(src, (src.width - s) / 2, (src.height - s * k) / 2, s, s * k, 8, 8, mapW - 8, h - 16); } catch { /* ignore */ }
  }
  g.restore();
  const x = mapW + 14, clock = document.getElementById("clock"), time = ((clock && clock.textContent.match(/\d+:\d+/)) || ["--:--"])[0], [song, by] = TRACKS[Math.floor(t / 190) % TRACKS.length];
  g.textAlign = "left"; g.textBaseline = "alphabetic";
  g.fillStyle = "#f4f7f9"; g.font = "600 44px Arial"; g.fillText(time, x, 54);
  g.fillStyle = "#93a0ab"; g.font = "17px Arial"; g.fillText("21\u00b0  Clear air", x, 82);
  g.fillStyle = "#19222a"; rounded(g, x - 4, 100, w - x - 6, h - 112, 12); g.fill();
  g.fillStyle = glow; g.fillRect(x + 8, 116, 40, 40);
  g.fillStyle = "#0c1116"; g.beginPath(); g.arc(x + 23, 144, 6, 0, 7); g.fill(); g.fillRect(x + 27, 124, 3, 20); g.fillRect(x + 27, 124, 11, 5);
  g.fillStyle = "#f4f7f9"; g.font = "600 17px Arial"; g.fillText(song, x + 8, 182);
  g.fillStyle = "#93a0ab"; g.font = "15px Arial"; g.fillText(by, x + 8, 203);
  g.fillStyle = "#33404a"; g.fillRect(x + 8, 218, w - x - 32, 4);
  g.fillStyle = glow; g.fillRect(x + 8, 218, (w - x - 32) * ((t % 190) / 190), 4);
  g.fillStyle = "#f4f7f9";
  const c = x + (w - x - 16) / 2, y = 248;
  g.fillRect(c - 7, y - 9, 5, 18); g.fillRect(c + 2, y - 9, 5, 18);
  for (const s of [-1, 1]) { g.beginPath(); g.moveTo(c + s * 28, y - 8); g.lineTo(c + s * 42, y); g.lineTo(c + s * 28, y + 8); g.fill(); }
}

// ---------------------------------------------------------------- one kind of vehicle's
// spec: the vehicle's spec; m: { glove, sleeve } (the player's materials);
// group / mask: rendering group and layer mask to draw in.
export function makeCockpit(spec, m, group, mask) {
  const mt = materials(m);
  const cab = cabOf(spec);
  const [ex, ey, ez] = cab.eye;
  const hw = spec.hw - 0.06; // (inside the body sides)
  const big = !cab.hood, low = !!cab.low, sport = low;
  const root = new B.TransformNode("cockpit", scene);
  // heights and depths: the dash's top, its edge toward you, the foot of the
  // windscreen, the window sills, the roof and the rail over the windscreen
  const top = ey - (big ? 0.36 : 0.25), edge = ez + (big ? 0.8 : 0.72), base = edge + (big ? 0.42 : 0.45);
  const sill = ey - (big ? 0.42 : 0.3), roof = ey + (big ? 0.6 : low ? 0.28 : 0.31), head = ez + (big ? 0.72 : 0.5);
  const back = ez - (cab.rear ? 1.45 : low ? 0.62 : 0.8), seatY = ey - 0.7, floor = ey - 1.12;
  const S = new Shapes([ex, ey, ez], (x, y, z) => mix(0.34, 1, smooth(ey - 0.95, ey - 0.24, y)) * mix(0.72, 1, smooth(back, ez + 0.1, z)));
  const N = LITE ? 30 : 64;
  const xs = steps(-hw, hw, N);

  // ---- the dashboard, in bands from the windscreen down to your knees. The
  // brow over the dials swells up out of it; its far side sweeps away from you
  const brow = (x) => smooth(0.27, 0.17, Math.abs(x - ex));
  const far = (x) => 0.05 * smooth(ex + 0.45, hw, x), zTop = (x) => edge - 0.075 * brow(x) + far(x), zE = (x) => edge + 0.045 * brow(x) + far(x);
  const band = (mat, prof, e = zE) => S.skin(mat, prof.map((f) => xs.map((x) => { const [y, z] = f(x, 0.032 * brow(x), e(x)); return [x, y, z]; })));
  band("upper", [
    (x) => [top - 0.045, base + 0.03],
    (x, b) => [top - 0.02 + b * 0.1, base - 0.1],
    (x, b, e) => [top - 0.004 + b * 0.5, mix(e, base, 0.45)],
    (x, b, e) => [top + b * 0.95, e + 0.075],
    (x, b, e) => [top + b, e + 0.035],
    (x, b, e) => [top - 0.007 + b, e + 0.012],
    (x, b, e) => [top - 0.022 + b, e],
    (x, b, e) => [top - 0.038 + b * 0.9, e + 0.004],
    (x, b, e) => [top - 0.048 + b * 0.8, e + 0.022],
    (x, b, e) => [top - 0.052 + b * 0.8, e + 0.05],
    (x) => [top - 0.053, zE(x) + 0.045],
  ], zTop);
  S.stitches(xs.map((x) => [x, top + 0.032 * brow(x) + 0.0008, zTop(x) + 0.05]));
  if (!big) S.stitches(xs.map((x) => [x, top + 0.032 * brow(x) + 0.0005, zTop(x) + 0.058]));
  // the strip across, bright lines along its edges, the line of light under it
  const strip = (x, k) => [x, top - 0.054 - 0.052 * k, zE(x) + 0.04 - 0.012 * Math.sin(k * Math.PI)];
  S.skin("trim", [0, 0.3, 0.7, 1].map((k) => xs.map((x) => strip(x, k))));
  for (const k of [0, 1]) S.tube("metal", xs.filter((_, i) => i % 2 === 0).map((x) => { const p = strip(x, k); return [p[0], p[1], p[2] - 0.003]; }), 0.0022, 5);
  if (!big) S.tube("glow", xs.filter((_, i) => i % 2 === 0).map((x) => { const p = strip(x, 1); return [p[0], p[1] - 0.006, p[2] - 0.001]; }), 0.0016, 4);
  // the padded lower half, and under it the plastic down to the carpet
  band("accent", [
    (x, b, e) => [top - 0.114, e + 0.04],
    (x, b, e) => [top - 0.122, e + 0.015],
    (x, b, e) => [top - 0.15, e + 0.002],
    (x, b, e) => [top - 0.2, e + 0.004],
    (x, b, e) => [top - 0.24, e + 0.03],
    (x, b, e) => [top - 0.255, e + 0.06],
  ]);
  S.stitches(xs.map((x) => [x, top - 0.1335, zE(x) + 0.0065]));
  band("plastic", [(x, b, e) => [top - 0.255, e + 0.06], (x, b, e) => [top - 0.34, e + 0.08], (x, b, e) => [top - 0.55, e + 0.2], (x) => [floor, base + 0.1], (x) => [floor, back]]);

  // ---- air vents: a bright surround, blades, the little tab that aims them
  const vent = (x, y, z, w, h, ry = 0) => {
    const f = at(x, y, z, 0, ry), P = (a, b, c) => at(a, b, c).multiply(f);
    S.box("metal", w + 0.012, h + 0.012, 0.018, 0.008, P(0, 0, 0));
    S.box("dark", w, h, 0.02, 0.006, P(0, 0, -0.0015));
    const n = big ? 5 : 4;
    for (let i = 0; i < n; i++) S.box("plastic", w - 0.008, 0.0035, 0.014, 0.0015, P(0, (i - (n - 1) / 2) * (h / n), -0.009).multiply(Mx.Identity()));
    S.box("metal", 0.006, h * 0.4, 0.006, 0.002, P(0.0, 0, -0.018));
  };
  const vh = 0.042;
  for (const s of [-1, 1]) vent(s * (hw - 0.1), top - 0.082, zE(s * (hw - 0.1)) + 0.03, 0.115, vh);

  // ---- the dials: a dark housing under the brow, the lit faces, a clear edge
  const cx = ex, cy = top - 0.098, cz = edge - 0.02, lean = Math.atan2(ey - cy, cz - ez) * 0.75;
  S.box("dark", FACE.W + 0.05, FACE.H + 0.035, 0.07, 0.03, at(cx, cy, cz + 0.045, lean));
  S.box("piano", FACE.W + 0.016, FACE.H + 0.014, 0.014, 0.007, at(cx, cy, cz + 0.008, lean));
  const cl = new B.TransformNode("ckCluster", scene);
  cl.parent = root;
  cl.position.set(cx, cy, cz);
  cl.rotation.x = lean;
  const kmh = Math.ceil((spec.max * (spec.boost || 1) * 3.6 + 12) / 40) * 40;
  const faceTex = new Map(); // (one per colour of light)
  const face = (glow) => {
    if (!faceTex.has(glow)) faceTex.set(glow, canvasTex("ckFace" + spec.name + glow, FACE.w, (g) => drawCluster(g, kmh, sport, glow), true, FACE.h));
    return faceTex.get(glow);
  };
  const faceM = panel("ckFaces", FACE.W, FACE.H, face("#6fc3ff"), cl, group, mask);
  // (the speed in figures, between the dials)
  const digits = new B.DynamicTexture("ckDigits", { width: 160, height: 112 }, scene, false);
  panel("ckDigit", 0.0563, 0.0394, digits, cl, group, mask, -0.0008).position.y = 0.022;
  const needles = [-1, 1].map((s) => {
    const n = new B.TransformNode("ckNeedleP", scene);
    n.parent = cl;
    n.position.set(s * FACE.dial * FACE.W, -0.02 * FACE.H, -0.003);
    const R = FACE.H * 0.44, q = new Shapes([0, 0, -1], null);
    q.tube("needle", [[0, -R * 0.16, 0], [0, R * 0.84, 0]], [0.0016, 0.0007], 5);
    q.turned("dark", [[0.0095, 0], [0.0095, 0.004], [0.006, 0.0055], [0, 0.0055]], 16, at(0, 0, 0, -Math.PI / 2));
    q.build(n, mt, group, mask);
    return n;
  });

  // ---- the middle: a screen standing on the dash, vents, the climate knobs
  const mx = big ? 0.12 : 0.02, sy = top - (big ? 0.02 : 0.03), sz = zE(mx) - 0.052, turn = 0.22;
  const SW = low ? 0.22 : 0.25, SH = SW * 0.5625;
  const nav = new B.TransformNode("ckNavP", scene);
  nav.parent = root;
  nav.position.set(mx, sy, sz);
  nav.rotation.set(0.16, turn, 0);
  S.box("metal", SW + 0.02, SH + 0.02, 0.012, 0.006, at(mx, sy, sz + 0.011, 0.16, turn));
  S.box("piano", SW + 0.016, SH + 0.016, 0.014, 0.007, at(mx, sy, sz + 0.0075, 0.16, turn));
  const navTex = new B.DynamicTexture("ckNavT", { width: 512, height: 288 }, scene, false);
  panel("ckNav", SW, SH, navTex, nav, group, mask, -0.0008);
  const my = top - 0.155, mz = zE(mx) - 0.004;
  S.box("piano", 0.29, 0.066, 0.05, 0.012, at(mx, my, mz + 0.02, 0.05));
  for (const s of [-1, 1]) vent(mx + s * 0.07, my, mz - 0.008, 0.112, vh);
  S.box("piano", 0.27, 0.062, 0.05, 0.012, at(mx, my - 0.078, mz + 0.026, 0.12));
  const knob = (x, y, z, r, d, rx) => {
    const f = at(x, y, z, rx - Math.PI / 2);
    S.turned("metal", [[r * 1.12, 0], [r * 1.12, d * 0.25], [r, d * 0.32]], 20, f);
    S.turned("plastic", [[r, 0], [r * 0.96, d * 0.9], [r * 0.86, d], [0, d]], 20, f);
    S.box("mark", 0.0018, 0.001, r * 0.6, 0.0004, at(0, d + 0.0004, r * 0.5).multiply(f));
  };
  for (const k of [-1, 0, 1]) knob(mx + k * 0.088, my - 0.078, mz + 0.0, k ? 0.021 : 0.017, 0.022, 0.12);
  for (const k of [-1, 1]) for (const j of [-1, 1]) S.box("mark", 0.012, 0.0025, 0.002, 0.0008, at(mx + k * 0.044, my - 0.078 + j * 0.012, mz + 0.0, 0.12));

  // ---- the tunnel between the seats: leather sides, the strip's veneer on top,
  // the gear lever in its gaiter, somewhere for your coffee, the armrest
  const ty = big ? seatY - 0.02 : ey - (low ? 0.5 : 0.56), t0 = edge + 0.05, t1 = ez - 0.42, tw = low ? 0.13 : 0.115;
  if (!big) {
    const rise = (z) => ty + 0.09 * smooth(ez + 0.45, edge + 0.02, z), zs = steps(t0, t1, 16);
    S.skin("accent", zs.map((z) => [[mx - tw - 0.03, floor, z], [mx - tw - 0.012, rise(z) - 0.05, z], [mx - tw, rise(z) - 0.012, z], [mx - tw + 0.012, rise(z), z], [mx - tw + 0.024, rise(z) - 0.002, z]]), 1);
    S.skin("accent", zs.map((z) => [[mx + tw + 0.03, floor, z], [mx + tw + 0.012, rise(z) - 0.05, z], [mx + tw, rise(z) - 0.012, z], [mx + tw - 0.012, rise(z), z], [mx + tw - 0.024, rise(z) - 0.002, z]]), 1);
    S.skin("trim", zs.map((z) => [[mx - tw + 0.024, rise(z) - 0.003, z], [mx, rise(z) - 0.001, z], [mx + tw - 0.024, rise(z) - 0.003, z]]), 1);
    for (const s of [-1, 1]) S.stitches(zs.map((z) => [mx + s * (tw - 0.012), rise(z) + 0.001, z]));
    const gz = ez + 0.27, gy = rise(gz);
    S.box("metal", 0.1, 0.008, 0.13, 0.004, at(mx, gy + 0.001, gz));
    if (sport) { // (buttons, and a guarded starter)
      for (let k = 0; k < 4; k++) S.box("piano", 0.03, 0.014, 0.022, 0.004, at(mx + (k % 2 ? 0.022 : -0.022), gy + 0.008, gz + (k < 2 ? 0.03 : -0.005)));
      S.turned("needle", [[0.017, 0], [0.017, 0.012], [0.013, 0.015], [0, 0.015]], 20, at(mx, gy + 0.004, gz - 0.042));
      S.turned("metal", [[0.022, 0], [0.022, 0.011], [0.0175, 0.011]], 20, at(mx, gy + 0.004, gz - 0.042));
    } else {
      S.turned("upper", [[0.042, 0], [0.036, 0.014], [0.027, 0.03], [0.018, 0.05], [0.0095, 0.066]], 14, at(mx, gy + 0.004, gz));
      S.tube("metal", [[mx, gy + 0.06, gz], [mx, gy + 0.115, gz - 0.008]], 0.0062, 8);
      S.ball("grip", [0.0225, 0.028, 0.0245], at(mx, gy + 0.135, gz - 0.011, -0.15), 12);
      S.turned("metal", [[0.0125, 0], [0.0125, 0.0015], [0, 0.0025]], 14, at(mx, gy + 0.161, gz - 0.014, -0.15));
    }
    for (const k of [0, 1]) {
      const f = at(mx, gy + 0.001, ez + 0.13 - k * 0.092);
      S.turned("metal", [[0.041, 0], [0.041, 0.005], [0.036, 0.005]], 22, f);
      S.turned("dark", [[0.036, 0.0045], [0, 0.0045]], 22, f);
    }
    S.box("accent", 0.2, 0.075, 0.34, 0.03, at(mx, gy + 0.035, ez - 0.2));
    S.stitches(steps(-0.07, 0.07, 2).map((x) => [mx + x, gy + 0.0735, ez - 0.075]));
  } else {
    // a lorry's or a bus's: a bank of switches, the handbrake
    S.box("plastic", 0.5, 0.34, 0.3, 0.05, at(mx + 0.05, top - 0.34, edge + 0.14, 0.25));
    for (let j = 0; j < 2; j++) for (let k = 0; k < 6; k++) S.box("piano", 0.034, 0.03, 0.014, 0.004, at(mx + 0.05 + (k - 2.5) * 0.043, top - 0.3 - j * 0.045, edge - 0.012 + j * 0.013, 0.25));
    for (let k = 0; k < 6; k += 2) S.box("mark", 0.012, 0.003, 0.003, 0.001, at(mx + 0.05 + (k - 2.5) * 0.043, top - 0.293, edge - 0.02, 0.25));
  }

  // ---- the doors: a leather cap along the window, the strip running on from
  // the dash, a padded card with its armrest, the handle, a loudspeaker
  const zs = steps(base + 0.08, back, LITE ? 16 : 36);
  const arm = (z) => smooth(ez + 0.42, ez + 0.3, z) * smooth(ez - 0.4, ez - 0.25, z);
  for (const s of [-1, 1]) {
    const X = (d) => s * (hw - d), band2 = (mat, prof) => S.skin(mat, prof.map((f) => zs.map((z) => { const [d, y] = f(z); return [X(d), sill + y, z]; })));
    band2("upper", [[-0.05, -0.004], [0.0, 0.002], [0.035, 0.001], [0.052, -0.008], [0.058, -0.026], [0.054, -0.044], [0.042, -0.05]].map((p) => () => p));
    S.stitches(zs.map((z) => [X(0.03), sill + 0.003, z]));
    band2("trim", [[0.044, -0.052], [0.05, -0.07], [0.05, -0.085], [0.044, -0.1]].map((p) => () => p));
    if (!big) S.tube("glow", zs.filter((z) => z < edge + 0.05 && z > ez - 0.45).map((z) => [X(0.047), sill - 0.105, z]), 0.0016, 4);
    band2("accent", [
      () => [0.036, -0.103], () => [0.05, -0.112], () => [0.056, -0.15], (z) => [0.056 + 0.01 * arm(z), -0.19],
      (z) => [0.06 + 0.055 * arm(z), -0.204], (z) => [0.062 + 0.07 * arm(z), -0.216], (z) => [0.062 + 0.07 * arm(z), -0.236], (z) => [0.056 + 0.03 * arm(z), -0.262], () => [0.05, -0.3],
    ]);
    S.stitches(zs.map((z) => [X(0.053), sill - 0.12, z]));
    band2("plastic", [() => [0.05, -0.3], () => [0.055, -0.42], () => [0.075, -0.45], () => [0.075, floor - sill]]);
    // handle, switches on the armrest, the loudspeaker
    const hz = ez + 0.36;
    S.box("dark", 0.02, 0.05, 0.13, 0.009, at(X(0.056), sill - 0.155, hz));
    S.tube("metal", [[X(0.064), sill - 0.15, hz + 0.052], [X(0.082), sill - 0.15, hz + 0.02], [X(0.084), sill - 0.15, hz - 0.045]], 0.0068, 8);
    if (s < 0) for (let k = 0; k < 4; k++) S.box("piano", 0.016, 0.01, 0.03, 0.004, at(X(k % 2 ? 0.086 : 0.108), sill - 0.202, ez + 0.2 - (k >> 1) * 0.038));
    const f = at(X(0.068), sill - 0.4, ez + 0.34, 0, 0, s * Math.PI / 2);
    S.turned("metal", [[0.085, -0.01], [0.085, 0.008], [0.077, 0.01]], 26, f);
    S.turned("dark", [[0.077, 0.008], [0, 0.014]], 26, f);

    // ---- the pillars, the rail over the door, the door mirror
    S.tube("lining", [[s * (hw + 0.015), top - 0.05, base + 0.0], [s * (hw - 0.005), mix(top, roof, 0.4), mix(base, head, 0.42)], [s * (hw - 0.045), mix(top, roof, 0.78), mix(base, head, 0.8)], [s * (hw - 0.09), roof + 0.0, head - 0.02]], [[0.05, 0.03], [0.044, 0.028], [0.042, 0.028], [0.05, 0.03]], 10, false, [0, 0, 1]);
    S.tube("lining", [[s * (hw - 0.09), roof + 0.005, head], [s * (hw - 0.075), roof - 0.01, ez], [s * (hw - 0.08), roof - 0.01, back]], [0.032, 0.03, 0.03], 8);
    const pz = ez - (low ? 0.38 : 0.5);
    S.tube("lining", [[s * (hw - 0.0), sill - 0.02, pz], [s * (hw - 0.02), mix(sill, roof, 0.5), pz - 0.01], [s * (hw - 0.075), roof, pz - 0.02]], [[0.06, 0.03], [0.055, 0.03], [0.06, 0.03]], 10, false, [0, 0, 1]);
    if (cab.rear) S.tube("lining", [[s * hw, sill - 0.02, back + 0.05], [s * (hw - 0.08), roof, back + 0.3]], [[0.13, 0.03], [0.1, 0.03]], 10, false, [0, 0, 1]);
    // (the belt, from the pillar down behind the seat)
    S.box("metal", 0.012, 0.05, 0.028, 0.004, at(s * (hw - 0.055), roof - 0.13, pz + 0.01));
    S.skin("dark", [[roof - 0.13, 0.066], [sill, 0.09], [seatY + 0.05, 0.075]].map(([y, d]) => [[X(d), y, pz + 0.035], [X(d), y, pz - 0.012]]));
    if (!big) {
      const z = ez + 0.66, x = s * (hw + 0.17), y = sill + 0.115, ry = s * 0.32;
      S.box("paint", 0.21, 0.135, 0.09, 0.043, at(x, y, z, 0, ry));
      S.box("dark", 0.19, 0.115, 0.02, 0.01, at(x, y, z - 0.04, 0, ry).multiply(Mx.Identity()));
      S.box("mirror", 0.178, 0.103, 0.006, 0.002, at(0, 0, -0.05).multiply(at(x, y, z, 0, ry)));
      S.box("paint", 0.13, 0.035, 0.05, 0.016, at(s * (hw + 0.05), sill + 0.05, z + 0.02, 0, 0, s * 0.35));
    } else {
      // a bus's / lorry's big mirrors on arms
      const x = s * (hw + 0.38), y = roof - 0.5, z = head + 0.22, ry = s * 0.32;
      S.tube("dark", [[s * (hw + 0.0), roof - 0.2, head + 0.05], [s * (hw + 0.3), roof - 0.2, z], [x, roof - 0.3, z]], 0.014, 8);
      S.box("dark", 0.21, 0.4, 0.07, 0.034, at(x, y, z, 0, ry));
      S.box("mirror", 0.18, 0.36, 0.006, 0.002, at(0, 0, -0.037).multiply(at(x, y, z, 0, ry)));
    }
  }

  // ---- the roof, a shallow vault, the rail over the windscreen; sun visors,
  // the lamp, the mirror
  S.skin("lining", steps(head + 0.02, back, 12).map((z) => steps(-1, 1, 12).map((u) => [u * (hw - 0.07), roof + 0.045 * (1 - u ** 4) - 0.03 * smooth(head - 0.12, head + 0.02, z), z])));
  S.tube("lining", steps(-1, 1, 12).map((u) => [u * (hw - 0.08), roof + 0.012 * (1 - u * u), head + 0.03 * (1 - u * u)]), [...Array(13)].map(() => [0.034, 0.02]), 10, false, [0, 0, 1]);
  for (const s of [-1, 1]) {
    S.box("lining", 0.36, 0.016, 0.15, 0.007, at(s * hw * 0.48, roof + 0.012, head - 0.1, 0.1));
    S.tube("metal", [[s * hw * 0.48 - 0.17, roof + 0.008, head - 0.032], [s * hw * 0.48 + 0.17, roof + 0.008, head - 0.032]], 0.004, 6);
  }
  S.box("piano", 0.13, 0.014, 0.08, 0.006, at(0, roof + 0.028, head - 0.13));
  if (!big) {
    S.tube("dark", [[0, roof + 0.0, head + 0.03], [0, roof - 0.05, head - 0.005]], [0.014, 0.009], 8);
    S.box("piano", 0.25, 0.066, 0.03, 0.015, at(0, roof - 0.072, head - 0.02, 0.1, 0.2));
    S.box("mirror", 0.236, 0.053, 0.004, 0.002, at(0, 0, -0.0145).multiply(at(0, roof - 0.072, head - 0.02, 0.1, 0.2)));
  }

  // ---- the seats: the one beside you, and what's behind
  const seat = (x, y, z, w) => {
    S.box("accent", w * 0.66, 0.13, 0.5, 0.05, at(x, y, z + 0.14, -0.12));
    S.box("accent", w * 0.64, 0.6, 0.12, 0.05, at(x, y + 0.34, z - 0.17, -0.22));
    for (const s of [-1, 1]) {
      S.box("upper", w * 0.2, 0.15, 0.5, 0.05, at(x + s * w * 0.4, y + 0.025, z + 0.14, -0.12));
      S.box("upper", w * 0.19, 0.56, 0.17, 0.06, at(x + s * w * 0.39, y + 0.32, z - 0.135, -0.22, -s * 0.25));
      S.tube("metal", [[x + s * 0.05, y + 0.6, z - 0.25], [x + s * 0.05, y + 0.72, z - 0.275]], 0.006, 6);
      S.stitches([[x + s * w * 0.3, y + 0.066, z + 0.36], [x + s * w * 0.3, y + 0.052, z - 0.04]]);
      S.stitches([[x + s * w * 0.3, y + 0.1, z - 0.05], [x + s * w * 0.3, y + 0.58, z - 0.156]]);
    }
    for (let k = 1; k < 5; k++) S.stitches([[x - w * 0.28, y + 0.12 + k * 0.09, z - 0.052 - k * 0.0205], [x + w * 0.28, y + 0.12 + k * 0.09, z - 0.052 - k * 0.0205]], 0.016);
    S.box("accent", 0.26, 0.17, 0.09, 0.04, at(x, y + 0.77, z - 0.27, -0.15));
  };
  if (!big || hw < 1.2) seat(-ex + (big ? 0 : 0.02), seatY, ez - 0.12, low ? 0.5 : 0.52);
  if (cab.rear) {
    S.box("accent", hw * 1.75, 0.15, 0.45, 0.06, at(0, seatY - 0.02, back + 0.42, -0.1));
    S.box("accent", hw * 1.75, 0.6, 0.15, 0.06, at(0, seatY + 0.32, back + 0.16, -0.24));
    S.box("lining", hw * 2, 0.04, 0.3, 0.015, at(0, sill - 0.0, back - 0.03));
  } else {
    // (a wall close behind you)
    S.box(low ? "upper" : "plastic", hw * 2.05, sill - floor + 0.1, 0.06, 0.02, at(0, (sill + floor) / 2, back));
    if (!low) S.box("lining", hw * 2.05, roof - sill, 0.04, 0.01, at(0, (roof + sill) / 2, back));
  }

  // ---- the bonnet: from the foot of the windscreen to the nose, falling away
  // to the front, a crease either side; a low car's wings stand over its wheels
  if (cab.hood) {
    const len = Math.max(0.6, spec.hd - base - 0.02) * cab.hood + (cab.hood < 1 ? 0.2 : 0), y0 = top - 0.05, W = spec.hw - 0.02;
    const us = steps(-1, 1, LITE ? 20 : 44);
    S.skin("paint", [-1, ...steps(0, 1, 14)].map((q) => us.map((u) => {
      const t = Math.max(0, q);
      const a = Math.abs(u), nose = smooth(0.8, 1, t);
      let y = y0 - (low ? 0.1 : 0.05) * t - 0.13 * nose * nose + 0.03 * (1 - a * a);
      y += (low ? -0.022 : 0.016) * smooth(0.62, 0.5, a) * (1 - nose);
      if (low) y += 0.062 * Math.exp(-(((a - 0.78) / 0.17) ** 2)) * Math.exp(-(((t - 0.45) / 0.4) ** 2));
      y -= 0.09 * smooth(0.86, 1, a) ** 2;
      return [u * W * (1 - 0.08 * t * t), q < 0 ? y - 0.07 : y, base + 0.05 + len * t * (1 - 0.05 * a * a)];
    })), 1);
    // (the black tray under the wipers, and the wipers)
    S.skin("dark", [[top - 0.05, base + 0.0], [top - 0.062, base + 0.05], [top - 0.045, base + 0.085]].map(([y, z]) => steps(-hw, hw, 8).map((x) => [x, y, z])));
    for (const x0 of [-0.02, hw * 0.72]) {
      S.tube("dark", [[x0, top - 0.04, base + 0.06], [x0 - 0.25, top - 0.034, base + 0.045], [x0 - 0.56, top - 0.036, base + 0.055]], [0.007, 0.005, 0.0035], 6);
    }
  }
  const meshes = S.build(root, mt, group, mask);

  // ---- a taxi's meter, a police car's radio (shown in those only)
  const extra = {};
  for (const kind of spec.name === "car" || spec.name === "SUV" ? ["taxi", "police"] : []) {
    const node = (extra[kind] = new B.TransformNode("ck_" + kind, scene)), q = new Shapes([ex, ey, ez], null), x = mx + 0.27, z = zE(mx + 0.27) + 0.05;
    node.parent = root;
    if (kind === "taxi") {
      q.box("dark", 0.13, 0.055, 0.06, 0.012, at(x, top + 0.032, z, 0.1, 0.35));
      const t = canvasTex("ckMeterT", 256, (g, w, h) => { g.fillStyle = "#140604"; g.fillRect(0, 0, w, h); g.fillStyle = "#ff4b2e"; g.font = "700 62px Consolas, monospace"; g.textAlign = "center"; g.fillText("12.40", w / 2, 62); g.font = "18px Arial"; g.fillStyle = "#c9a14a"; g.fillText("FARE", w / 2, 86); }, false, 96);
      const p = new B.TransformNode("ckMeterP", scene);
      p.parent = node; p.position.set(x + 0.0108 - 0.0208, top + 0.0355, z - 0.0302); p.rotation.set(0.1, 0.35, 0);
      panel("ckMeter", 0.112, 0.042, t, p, group, mask);
    } else {
      q.box("plastic", 0.17, 0.05, 0.09, 0.012, at(x, top + 0.028, z, 0.1, 0.35));
      const f = at(x, top + 0.028, z, 0.1, 0.35);
      for (let k = 0; k < 5; k++) q.box(k < 2 ? "beacon" : k < 4 ? "glow" : "mark", 0.02, 0.012, 0.006, 0.002, at(-0.06 + k * 0.03, -0.004, -0.046).multiply(f));
      // (the handset on its curly lead)
      q.box("dark", 0.045, 0.075, 0.03, 0.013, at(mx + 0.2, my - 0.1, mz - 0.03));
      q.tube("dark", steps(0, 1, 60).map((t) => [mx + 0.2 + 0.09 * t + Math.cos(t * 90) * 0.006, my - 0.14 - 0.1 * Math.sin(t * Math.PI) + Math.sin(t * 90) * 0.006, mz - 0.02 + 0.03 * t]), 0.0022, 4);
    }
    q.build(node, mt, group, mask);
  }

  // ---- the steering wheel. (pivot: tipped back on its column, its x to the
  // right, z up its face, y toward you; spin: turns it)
  const R = cab.wheel / 2, rim = big ? 0.0125 : sport ? 0.0165 : 0.0155;
  const pivot = new B.TransformNode("ckWheel", scene);
  pivot.parent = root;
  pivot.position.set(ex, ey - (big ? 0.47 : 0.35), ez + 0.45);
  pivot.rotation.x = -cab.tilt;
  const toEye = [0, 1, 0.4], shade = (x, y, z) => mix(0.6, 1, smooth(-R, R * 0.6, z));
  const col = new Shapes(toEye, shade);
  col.box("plastic", 0.11, 0.26, 0.1, 0.035, at(0, -0.18, -0.005));
  for (const s of [-1, 1]) {
    col.tube("plastic", [[s * 0.04, -0.075, 0.012], [s * 0.115, -0.06, 0.03], [s * 0.165, -0.045, 0.037]], [0.0075, 0.007, 0.0095], 8);
    col.box("mark", 0.012, 0.0015, 0.003, 0.0005, at(s * 0.158, -0.0365, 0.037));
    if (sport) col.box("trim", 0.05, 0.004, 0.085, 0.002, at(s * 0.105, -0.028, 0.035, 0, s * 0.25));
  }
  const colM = col.build(pivot, mt, group, mask);
  const spin = new B.TransformNode("ckSpin", scene);
  spin.parent = pivot;
  const W = new Shapes(toEye, shade);
  // the rim (a sporting one is cut flat along the bottom)
  const rimAt = (a, r = R) => { const z = Math.cos(a) * r; return [Math.sin(a) * r, 0, sport ? Math.max(z, -r * 0.8 + 0.1 * (z + r * 0.8)) : z]; };
  W.tube("grip", steps(0, Math.PI * 2, 56).slice(0, -1).map((a) => rimAt(a)), steps(0, Math.PI * 2, 56).slice(0, -1).map((a) => rim * (1 + 0.1 * Math.exp(-(((Math.abs(Math.PI - Math.abs(a - Math.PI)) - 1.1) / 0.3) ** 2)))), 12, true);
  if (!big) W.stitches(steps(0, Math.PI * 2, 60).map((a) => { const p = rimAt(a, R - rim * 0.86); return [p[0], rim * 0.62, p[2]]; }), 0.011);
  if (sport) W.tube("stitch", steps(-0.045, 0.045, 3).map((a) => rimAt(a)), rim * 1.03, 14, false, [0, 1, 0], false);
  // the boss and its spokes, a bright inlay and buttons on each
  W.box("grip", big ? 0.13 : 0.128, 0.05, big ? 0.13 : 0.1, 0.024, at(0, -0.004, sport ? 0.0 : -0.004));
  W.turned("metal", [[0.0165, 0], [0.0165, 0.002], [0.0135, 0.003]], 24, at(0, 0.021, 0));
  W.turned("piano", [[0.0135, 0.0022], [0, 0.003]], 24, at(0, 0.021, 0));
  W.box("metal", 0.003, 0.002, 0.016, 0.0008, at(-0.003, 0.0242, 0, 0, 0.5));
  W.box("metal", 0.003, 0.002, 0.016, 0.0008, at(0.003, 0.0242, 0, 0, -0.5));
  const spoke = (a, w, len0) => {
    const d = [Math.sin(a), Math.cos(a)], p = (r, y) => [d[0] * r, y, d[1] * r], out = Math.abs(rimAt(a)[Math.abs(d[0]) > 0.5 ? 0 : 2] / (Math.abs(d[0]) > 0.5 ? d[0] : d[1]));
    const across = [d[1], 0, -d[0]];
    W.tube("plastic", [p(0.03, -0.004), p(mix(len0, out, 0.45), -0.009), p(out - 0.004, -0.002)], [[w, 0.011], [w * 0.8, 0.008], [w * 0.72, 0.008]], 10, false, across);
    W.tube(big ? "plastic" : "metal", [p(len0 + 0.012, 0.0045), p(out - rim - 0.002, 0.0055)], [[w * 0.62, 0.003], [w * 0.36, 0.003]], 8, false, across);
  };
  for (const a of big ? [Math.PI / 2 - 0.25, -Math.PI / 2 + 0.25, Math.PI - 0.6, Math.PI + 0.6] : [Math.PI / 2 + 0.1, -Math.PI / 2 - 0.1, Math.PI]) spoke(a, Math.abs(Math.sin(a)) > 0.6 ? 0.026 : 0.022, 0.05);
  if (!big) for (const s of [-1, 1]) {
    W.box("piano", 0.036, 0.008, 0.032, 0.0035, at(s * 0.085, 0.0065, -0.008, 0, s * 0.1));
    for (const j of [-1, 0, 1]) W.box("mark", j ? 0.007 : 0.012, 0.001, 0.002, 0.0004, at(s * 0.085, 0.011, -0.008 + j * 0.01, 0, s * 0.1));
  }
  const wheelM = W.build(spin, mt, group, mask);

  // Hands round the rim: the back of the hand over its outside, four fingers
  // round behind it to the inside, the thumb lying along its face. They turn
  // with the wheel only so far, then the rim slides through them (as hands
  // shuffle round a wheel): turned all the way, an arm swung right across it.
  const grip = new B.TransformNode("ckGrip", scene);
  grip.parent = pivot;
  const Hn = new Shapes(toEye, null), hands = [];
  for (const s of [-1, 1]) {
    const a = 1.12; // from twelve o'clock: ten to two
    // (r: out from the hub, n: toward you, t: up along the rim)
    const P = (r, n, t) => [s * Math.sin(a) * (R + r) - s * Math.cos(a) * t, n, Math.cos(a) * (R + r) + Math.sin(a) * t], along = [-s * Math.cos(a), 0, Math.sin(a)];
    for (let i = 0; i < 4; i++) {
      const t = (i - 1.5) * 0.0205 + 0.004, k = i === 0 ? 0.88 : i === 3 ? 0.94 : 1, q = rim + 0.0095;
      Hn.tube("skin", [P(q + 0.011, 0.02, t), P(q + 0.013, 0.006, t), P(q + 0.004, -0.013, t), P(0.004, -q - 0.003, t), P(-q * 0.8, -0.013, t), P(-q - 0.001, 0.0, t)], [0.0108, 0.0112, 0.0102, 0.0098, 0.0094, 0.0085].map((r) => r * k), 8);
    }
    Hn.tube("skin", [P(rim + 0.017, 0.013, 0.004), P(rim + 0.023, 0.035, -0.002), P(rim + 0.027, 0.06, -0.013), P(rim + 0.03, 0.09, -0.027)], [[0.0405, 0.0125], [0.0405, 0.0165], [0.035, 0.0175], [0.0235, 0.017]], 14, false, along);
    Hn.tube("skin", [P(rim + 0.014, 0.05, 0.012), P(rim + 0.0, 0.037, 0.03), P(-0.002, rim + 0.0115, 0.048), P(-0.004, rim + 0.009, 0.071)], [0.0135, 0.0135, 0.0118, 0.0098], 9);
    // the cuff, and where the forearm starts
    Hn.tube("sleeve", [P(rim + 0.0295, 0.084, -0.024), P(rim + 0.031, 0.1, -0.032), P(rim + 0.033, 0.12, -0.042)], [[0.035, 0.028], [0.04, 0.034], [0.04, 0.036]], 14, false, along, false);
    hands.push(new V3(...P(rim + 0.033, 0.118, -0.04)));
  }
  Hn.build(grip, mt, group, mask);

  // ---- the forearms: from each cuff back toward the elbows (placed every
  // frame, so they follow the hands as the wheel turns)
  const arms = [-1, 1].map((s) => {
    const q = new Shapes([0, 1, 0], null), node = new B.TransformNode("ckArm", scene);
    node.parent = root;
    // (along z, half a metre, the elbow behind)
    q.tube("sleeve", [[0, 0, -0.25], [0, 0, -0.1], [0, 0, 0.1], [0, 0, 0.25]], [0.056, 0.052, 0.043, 0.0345], 14);
    q.build(node, mt, group, mask);
    return { mesh: node, elbow: new V3(ex + s * 0.3, ey - 0.6, ez + 0.04), s };
  });

  root.setEnabled(false);
  const _w = new V3(), lit = [mt.upper, mt.accent, mt.grip, mt.plastic, mt.stitch, ...Object.values(mt.trims)];
  let rev = 0, look = null, shown = -1, navT = 0, radio = Math.random() * 600;
  const trimmed = [meshes, colM, wheelM].map((q) => q.trim).filter(Boolean);
  return {
    root,
    eye: cab.eye,
    // show it in vehicle v (whose paint the bonnet takes), or hide it (null)
    attach(v, paint) {
      if (!v) {
        root.setEnabled(false);
        root.parent = null;
        return;
      }
      root.parent = v.mesh;
      root.position.set(0, 0, 0);
      if (paint) mt.paint.diffuseColor.copyFrom(paint);
      look = themeOf(v, spec, paint);
      mt.upper.diffuseColor = hex(look.upper);
      mt.grip.diffuseColor = hex(look.upper);
      mt.accent.diffuseColor = hex(look.accent);
      mt.lining.diffuseColor = hex(look.lining);
      mt.stitch.diffuseColor = hex(look.stitch);
      for (const t of trimmed) t.material = mt.trims[look.trim];
      faceM.material.emissiveTexture = face(look.glow);
      for (const k in extra) extra[k].setEnabled(!!v.tpl && new RegExp("^" + k).test(v.tpl.name));
      shown = -1;
      navT = 0;
      root.setEnabled(true);
    },
    // each frame: the wheel turned as far as you're steering, the needles
    update(v, dt) {
      spin.rotation.y = (v.wheel || 0) * 1.4;
      grip.rotation.y = clamp(spin.rotation.y, -0.45, 0.45);
      const speed = Math.abs(v.speed) * 3.6, f = clamp(Math.abs(v.speed) / spec.max, 0, 1.2);
      // the revs rise through each gear and fall back as the next one goes in
      needles[0].rotation.z = -SWEEP(clamp(speed / kmh, 0, 1));
      const want = Math.abs(v.speed) < 0.5 ? 0.1 : 0.22 + ((f * 4.5) % 1) * 0.55;
      rev += (want - rev) * Math.min(1, dt * 8);
      needles[1].rotation.z = -SWEEP(rev);
      if (Math.round(speed) !== shown) {
        shown = Math.round(speed);
        const g = digits.getContext();
        g.fillStyle = "#080b0e"; g.fillRect(0, 0, 160, 112);
        g.fillStyle = "#f6f9fb"; g.font = `${sport ? "italic " : ""}700 66px Arial`; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillText(String(shown), 80, 66);
        g.fillStyle = look.glow; g.font = "600 24px Arial"; g.fillText(v.speed < -0.5 ? "R" : shown ? "D" + clamp(1 + Math.floor(f * 4.5), 1, 6) : "P", 80, 100);
        digits.update();
      }
      radio += dt;
      if ((navT -= dt) < 0) {
        navT = LITE ? 1 : 0.25;
        drawNav(navTex.getContext(), 512, 288, look.glow, radio);
        navTex.update();
      }
      // (the thin line of light: hardly there by day)
      const night = 1 - clamp((hemi.intensity - 0.3) / 0.4, 0, 1);
      const g = hex(look.glow), k = 0.35 + 0.65 * night;
      mt.glow.emissiveColor.set(g.r * k, g.g * k, g.b * k);
      // (after dark, what the dials and the screen throw over the cabin)
      const e = 0.07 * night;
      for (const q of lit) q.emissiveColor.set(q.diffuseColor.r * e * (0.5 + g.r), q.diffuseColor.g * e * (0.5 + g.g), q.diffuseColor.b * e * (0.5 + g.b));
      // forearms: elbow → cuff (the cuff taken through the wheel's turn and its
      // column's tilt into the cockpit's space)
      const t = grip.rotation.y,
        ct = Math.cos(t),
        st = Math.sin(t),
        p = pivot.rotation.x,
        cp = Math.cos(p),
        sp = Math.sin(p);
      for (let i = 0; i < 2; i++) {
        const a = arms[i],
          h = hands[i];
        const x = h.x * ct + h.z * st,
          z = -h.x * st + h.z * ct;
        _w.set(x, h.y * cp - z * sp, h.y * sp + z * cp).addInPlace(pivot.position);
        const len = V3.Distance(a.elbow, _w);
        a.mesh.position.set((a.elbow.x + _w.x) / 2, (a.elbow.y + _w.y) / 2, (a.elbow.z + _w.z) / 2);
        a.mesh.scaling.set(1, 1, len / 0.5);
        a.mesh.lookAt(_w);
      }
    },
  };
}
