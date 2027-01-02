// carBody.js — the rounded car body (sedan, hatchback, taxi, SUV, cab, van,
// supercar, patrol car: one generator, vehicles.js gives the numbers).
//
// Both halves of a car are surfaces given by a formula, a point for every
// (u, z): z runs along the car, u round it from the right-hand sill or window
// ledge over the top to the left (0 … 6, the middle of the roof at 3).
//   lower  the shell: bulging sides, soft shoulders, a crowned bonnet, corners
//          rounded off as seen from above, and wheel arches really cut out of it
//   cabin  the glass: sides leaning in, a curved windscreen bowed forward
// Everything that lies on them — roof, pillars, door gaps, stripes — is a patch
// of the same surface a few mm further out, so it follows every curve.
import { GFX } from "./gfx.js";
const V3 = BABYLON.Vector3;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const mix = (a, b, t) => a + (b - a) * t;
const round = (t) => 1 - Math.sqrt(Math.max(0, 1 - t * t)); // a quarter circle: 0 … 1
const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
// a smooth curve through points [x, y] (x rising), never overshooting them
export function curve(pts) {
  const n = pts.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((pts[i + 1][1] - pts[i][1]) / (pts[i + 1][0] - pts[i][0]));
  for (let i = 0; i < n; i++) {
    const a = d[i - 1] ?? d[0], b = d[i] ?? d[n - 2];
    m.push(a * b <= 0 ? 0 : (2 * a * b) / (a + b));
  }
  return (x) => {
    x = clamp(x, pts[0][0], pts[n - 1][0]);
    let i = 0;
    while (i < n - 2 && x > pts[i + 1][0]) i++;
    const h = pts[i + 1][0] - pts[i][0], t = (x - pts[i][0]) / h, t2 = t * t, t3 = t2 * t;
    return pts[i][1] * (2 * t3 - 3 * t2 + 1) + m[i] * h * (t3 - 2 * t2 + t) + pts[i + 1][1] * (3 * t2 - 2 * t3) + m[i + 1] * h * (t3 - t2);
  };
}

// o: the numbers (vehicles.js SEDAN …) · P: vehicles.js's part maker · lo: 0
// full detail, 1 / 2 the far models
export function carBody(o, P, lo) {
  const W = o.hw, h2 = o.len / 2, y0 = o.y0, ww = o.ww ?? 0.24;
  const gW = W - 0.1, rY = o.roofY, rw = o.roofW ?? W - 0.2;
  const wheels = [[o.zf, o.wheel], [o.zr, o.wheelR ?? o.wheel]].map(([z, d]) => ({ z, d, y: d / 2, R: d / 2 + (o.archPad ?? 0.07) }));
  const rn = o.cornerZ ?? 0.36, rx = o.cornerX ?? 0.3; // (a corner seen from above: how far back it starts, how much it takes off)

  const DOME = 0.035; // (how far the nose and tail faces bulge)

  // ---- the lower shell
  const beltAt = (z) => o.deckY + (o.hoodY - o.deckY) * clamp((z - o.rearBase) / (o.wsBase - o.rearBase), 0, 1);
  const line = [[-h2, o.tailY]];
  if (o.rearBase > -h2 + 0.3) line.push([o.rearBase, o.deckY]);
  if (o.wsBase < h2 - 0.3) line.push([o.wsBase, o.hoodY]);
  line.push([h2, o.noseY]);
  const lineAt = curve(line);
  const endOf = (z) => clamp((Math.abs(z) - (h2 - rn)) / rn, 0, 1); // 0 … 1 round the nose / tail
  const topAt = (z) => {
    const e = endOf(z), y = lineAt(z);
    return y - round(e * 0.97) * 0.42 * (y - y0);
  };
  const botAt = (z) => {
    const e = endOf(z);
    let y = y0 + round(e * 0.97) * 0.3 * ((z > 0 ? o.noseY : o.tailY) - y0);
    for (const w of wheels) {
      const d = Math.abs(z - w.z);
      if (d < w.R) y = Math.max(y, w.y + Math.sqrt(w.R * w.R - d * d));
    }
    return y;
  };
  const wideAt = (z) => W - 0.03 * (z / h2) * (z / h2) - round(endOf(z) * 0.97) * rx;
  // the tops of the sides: just under the middle, but never cutting into an
  // arch (a low car's wings rise over its wheels)
  const sideAt = (z) => {
    let y = topAt(z) - 0.03;
    for (const w of wheels) {
      const d = (z - w.z) / w.R, over = w.y + w.R + 0.075 - 0.16 * d * d;
      const k = clamp(0.5 + (over - y) / 0.12, 0, 1);
      y = mix(y, over, k) + 0.03 * k * (1 - k);
    }
    return y;
  };
  function lower(u, z, off = 0) {
    const s = u <= 3 ? 1 : -1, q = u <= 3 ? u : 6 - u;
    const b = botAt(z), w = wideAt(z), ys = Math.max(sideAt(z), b + 0.05), yc = topAt(z), h = ys - b;
    const r = Math.min(0.15, h * 0.42, w * 0.4);
    let x, y;
    if (q <= 1) {
      // the side: in a little at the sill, widest below the middle
      y = mix(b, ys - r, q);
      const t = (y - b) / h;
      x = w - 0.05 * Math.pow(1 - Math.min(1, t / 0.4), 2) - 0.022 * Math.pow(Math.max(0, (t - 0.4) / 0.6), 2) + off;
    } else if (q <= 2) {
      const a = (q - 1) * (Math.PI / 2);
      x = w - 0.022 * 0.6 - r + (r + off) * Math.cos(a);
      y = ys - r + (r + off) * Math.sin(a);
    } else {
      const t = q - 2;
      x = (w - 0.013 - r) * (1 - t);
      y = mix(ys, yc, t * (2 - t)) + off;
    }
    return new V3(x * s, y, z);
  }

  // ---- the cabin
  const front = o.wsBase - o.roofF, back = o.roofR - o.rearBase;
  const glassTop = (z) => {
    const up = (t, y) => mix(y, rY, 0.62 * t + 0.38 * Math.sin((t * Math.PI) / 2));
    if (z > o.roofF) return up(clamp((o.wsBase - z) / front, 0, 1), o.hoodY + 0.01);
    if (z < o.roofR) return up(clamp((z - o.rearBase) / back, 0, 1), o.deckY + 0.01);
    return rY;
  };
  const bow = o.bow ?? 0.13, bowR = o.bowR ?? 0.08; // (how far the middle of the windscreen stands ahead of its edges)
  function cabin(u, z, off = 0) {
    const s = u <= 3 ? 1 : -1, q = u <= 3 ? u : 6 - u;
    const yb = beltAt(z) - 0.09, yt = glassTop(z), c = Math.min(0.13, (yt - yb) * 0.45);
    const at = (y) => { const t = clamp((y - yb) / (rY - yb), 0, 1); return mix(gW, rw, Math.pow(t, 1.35)); };
    const wc = at(yt - c);
    let x, y;
    if (q <= 1) { y = mix(yb, yt - c, q); x = at(y) + off; }
    else if (q <= 2) { const a = (q - 1) * (Math.PI / 2); x = wc - c + (c + off) * Math.cos(a); y = yt - c + (c + off) * Math.sin(a); }
    else { const t = q - 2; x = (wc - c) * (1 - t); y = yt + 0.035 * t * (2 - t) + off; }
    const low = clamp((rY - yt) / (rY - beltAt(z)), 0, 1), mid = 1 - (x / gW) * (x / gW);
    const z2 = z > o.roofF ? z + bow * low * mid + off * 0.6 : z < o.roofR ? z - bowR * low * mid - off * 0.6 : z;
    return new V3(x * s, y, z2);
  }

  // ---- drawing them
  const patch = (mat, f, us, zs, off = 0) => P.skin(mat, zs.map((z) => us.map((u) => f(u, z, off))));
  const sorted = (a, gap = 0.001) => a.sort((p, q) => p - q).filter((z, i, l) => !i || z - l[i - 1] > gap);
  const N = [0, 1, 2][lo];
  // (HIGH: a full-detail car has twice the points each way, halfway between these)
  const twice = !lo && GFX.tess >= 2 ? 2 : 1;
  const fine = (a) => (twice === 1 ? a : a.flatMap((v, i) => (i ? [(a[i - 1] + v) / 2, v] : [v])));
  const end = fine([[0, 0.3, 0.52, 0.7, 0.84, 0.94, 1], [0, 0.5, 0.8, 1], [0, 0.6, 1]][N]);
  const arch = [9 * twice, 5, 3][N];
  let shell;
  {
    const zs = [];
    for (const e of end) zs.push(h2 - rn + e * rn, -(h2 - rn + e * rn));
    for (const w of wheels) {
      // (just inside and just outside the arch's ends, so its foot is square)
      for (let i = 0; i <= arch; i++) zs.push(w.z - Math.cos((i / arch) * Math.PI) * w.R * 0.999);
      if (!lo) zs.push(w.z - w.R - 0.015, w.z + w.R + 0.015);
    }
    zs.push(...span(o.zr, o.zf, [8 * twice, 3, 2][N]).filter((z) => wheels.every((w) => Math.abs(z - w.z) > w.R + 0.03)));
    const us = fine([
      [0, 0.12, 0.35, 0.65, 1, 1.25, 1.5, 1.75, 2, 2.35, 2.7],
      [0, 0.4, 1, 1.5, 2, 2.6],
      [0, 0.4, 1, 2],
    ][N]);
    const all = [...us, 3, ...us.map((u) => 6 - u).reverse()];
    // (the nose and tail faces are closed by a crowned end, not a flat plate)
    shell = sorted(zs, lo ? 0.05 : 0.012).map((z) => all.map((u) => lower(u, z)));
    P.skin("body", shell, true, DOME);
  }
  const glassZ = () => {
    const n = [7 * twice, 3, 2][N];
    return sorted([...span(o.rearBase, o.roofR, n), ...span(o.roofR, o.roofF, [4 * twice, 1, 1][N]), ...span(o.roofF, o.wsBase, n)]);
  };
  const gz = glassZ(), between = (a, b) => sorted([a, ...gz.filter((z) => z > a && z < b), b]);
  const top = fine([[2, 2.35, 2.7, 3, 3.3, 3.65, 4], [2, 3, 4], [2, 3, 4]][N]);
  const edge = fine([[0, 0.35, 0.7, 1, 1.25, 1.5, 1.75], [0, 0.5, 1, 1.5], [0, 1]][N]);
  const other = edge.map((u) => 6 - u).reverse();
  patch("glass", cabin, [...edge, ...top, ...other], gz);
  const skinOff = lo ? 0.015 : 0.011;
  const both = (mat, us, zs, off = skinOff) => {
    patch(mat, cabin, us, zs, off);
    patch(mat, cabin, us.map((u) => 6 - u).reverse(), zs, off);
  };
  const over = fine([[0.84, 1, 1.25, 1.5, 1.75], [0.84, 1, 1.5], [0.84, 1.3]][N]);
  // the roof, down to the tops of the side windows
  const rf = o.roofF + 0.02, rb = o.roofR - 0.02;
  patch("body", cabin, [...over, ...top, ...over.map((u) => 6 - u).reverse()], between(rb, rf), skinOff);
  // the pillars beside the windscreen, and the quarters behind the doors
  const pm = o.pillar ?? "body";
  both(pm, fine([[0.86, 1, 1.25, 1.5, 1.72], [0.86, 1.3, 1.72], [0.86, 1.72]][N]), between(o.roofF - 0.01, o.wsBase - 0.03));
  const cz = o.roofR + (o.cW ?? 0.16) - 0.08;
  if (o.cargo == null) both(pm, fine([[0, 0.5, 1, 1.25, 1.5, 1.78], [0, 1, 1.4, 1.78], [0, 1, 1.78]][N]), between(o.rearBase + 0.02, cz));
  // a panel van: no windows behind the cab
  else patch("body", cabin, [...edge, ...top, ...other], between(o.rearBase, o.cargo), skinOff);
  if (o.bPillar != null && lo < 2) both("dark", [0, 0.5, 0.92], [o.bPillar - 0.045, o.bPillar + 0.045], 0.007);

  // a bright strip along the foot of the side windows
  if (!lo && !o.noChrome) {
    const zs = between(o.cargo ?? o.rearBase + 0.12, o.wsBase - 0.1);
    for (const s of [1, -1])
      P.skin("chrome", zs.map((z) => {
        const yb = beltAt(z) - 0.09, yt = glassTop(z), side = yt - Math.min(0.13, (yt - yb) * 0.45) - yb;
        const l = [0.085, 0.107].map((h) => { const p = cabin(Math.min(1, h / side), z, 0.016); p.x *= s; return p; });
        return s > 0 ? l : l.reverse();
      }));
  }

  // strips on the lower shell, between heights yLo and yHi (along the flanks)
  // or at x (along the bonnet); on the roof
  const uFor = (z, y) => { // (which u on the side is at height y)
    const b = botAt(z), ys = Math.max(sideAt(z), b + 0.05), r = Math.min(0.15, (ys - b) * 0.42);
    return clamp((y - b) / (ys - r - b), 0, 1);
  };
  const flank = (mat, z0, z1, yLo, yHi, off = 0.006) => {
    const zs = span(z0, z1, Math.max(1, Math.ceil((z1 - z0) / (lo ? 1.2 : 0.3)))), n = lo ? 1 : 3;
    for (const s of [1, -1])
      P.skin(mat, zs.map((z) => {
        const l = span(yLo, yHi, n).map((y) => { const p = lower(uFor(z, y), z, off); p.x *= s; return p; });
        return s > 0 ? l : l.reverse();
      }));
  };
  const roof = (mat, x, w, z0, z1) =>
    P.skin(mat, span(z0, z1, lo ? 2 : 8).map((z) => {
      const e = cabin(2, z);
      return [x + w / 2, x - w / 2].map((px) => cabin(3 - px / e.x, z, 0.018));
    }));
  // (the bonnet dips between a low car's wings: a stripe lies on the shell's
  // own flat facets there, not on the curve they stand for)
  const onRow = (row, x) => {
    const i = row.findIndex((p, j) => j > row.length / 4 && row[j + 1] && p.x >= x && row[j + 1].x <= x);
    const a = row[i], b = row[i + 1];
    return V3.Lerp(a, b, (a.x - x) / (a.x - b.x || 1));
  };
  const hood = (mat, x, w, z0, z1) => {
    const rows = shell.filter((l) => l[0].z >= z0 && l[0].z <= z1);
    P.skin(mat, rows.map((l) => {
      const mid = (l.length - 1) / 2, c = Math.sign(x) * Math.abs(l[mid - 1].x);
      return [x + w / 2, clamp(c, x - w / 2, x + w / 2), x - w / 2].map((px) => { const p = onRow(l, px); p.y += 0.007; return p; });
    }));
  };

  // ---- the gaps round the doors
  if (!lo)
    for (const z of o.seams ?? [])
      for (const s of [1, -1]) {
        const l = [];
        for (const zz of [z - 0.006, z + 0.006]) {
          const row = span(0.16, 1.6, 9).map((u) => { const p = lower(u, zz, 0.003); p.x *= s; return p; });
          l.push(s > 0 ? row : row.reverse());
        }
        P.skin("dark", l);
      }

  // ---- wheel wells: a dark lining, the works between the wheels, a lip
  // (it stops short of the dip in a low bonnet: o.liner, from the middle)
  const linerW = Math.min(ww + 0.12, W + 0.006 - (o.liner ?? 0));
  for (const w of wheels) {
    if (lo < 2) {
      for (const s of [1, -1]) P.fender(w.R - 0.008, linerW, s * (W + 0.006 - linerW / 2), w.y, w.z, 0, Math.PI, "dark");
      // (kept under a low bonnet)
      const roofOf = Math.min(w.R + w.y - 0.035, topAt(w.z - w.R) - 0.17, topAt(w.z + w.R) - 0.17);
      P.box((W - ww - 0.1) * 2, roofOf - y0, w.R * 1.96, 0, (y0 + roofOf) / 2, w.z, "dark");
    }
    for (const s of [1, -1]) P.wheel(w.d, ww, s * (W - 0.012 - ww / 2), w.y, w.z, { spokes: o.spokes });
  }

  // a lamp round both front (d: 1) or rear (−1) corners, between u = us[0] and
  // us[1], from `inner` (of the end face's half width) round to the side, where
  // it narrows to a point
  const lamp = (mat, d, us, inner) => {
    const shape = (m, grow, off) => {
      const rows = [], nc = lo ? 2 : 5, ne = lo ? 1 : 3, nu = lo ? 1 : 4;
      const row = (t) => span(mix(us[0], us[1] - 0.2, t * t) - grow, mix(us[1], us[1] - 0.1, t) + grow, nu);
      for (let i = nc; i >= 0; i--) {
        const t = i / nc, z = d * (h2 - t * rn * (0.95 + grow));
        rows.push(row(t).map((u) => { const p = lower(u, z, off); p.z += d * off * (1 - t); return p; }));
      }
      const last = rows[rows.length - 1];
      for (let i = 1; i <= ne; i++) {
        const f = mix(1, inner - grow * 0.25, i / ne);
        rows.push(last.map((p) => new V3(p.x * f, p.y, d * (h2 + DOME * (1 - f * f) + off * 1.3))));
      }
      const at = [rows[nc - 1], rows[nc + Math.min(2, ne)]].map((l) => l[nu >> 1]);
      if (d < 0) rows.reverse();
      P.skin(m, rows);
      P.skin(m, rows.map((l) => l.map((p) => new V3(-p.x, p.y, p.z)).reverse()));
      return at; // (two spots on it: one on the corner, one on the end)
    };
    if (lo) return shape(mat, 0, 0.02);
    const [a, b] = us, m = (a + b) / 2;
    if (d < 0) {
      // a red lens in a bright surround, a clear band across it
      shape("chrome", 0.07, 0.007);
      shape(mat, 0, 0.016);
      us = [m - 0.05, m + 0.17];
      shape("chrome", -0.012, 0.021);
      return;
    }
    // a dark-edged reflector with two lamps in it, and a strip of light below
    shape("dark", 0.1, 0.007);
    const spots = shape("chrome", 0, 0.014);
    us = [a + 0.02, a + 0.26];
    shape(mat, 0, 0.02);
    for (const s of [1, -1])
      for (const p of spots) P.sphere(0.075, s * p.x, p.y + 0.012, p.z - 0.004, mat, 1, 1, 0.45);
  };
  return { W, h2, rY, rw, gW, beltAt, flank, hood, roof, lamp };
}
