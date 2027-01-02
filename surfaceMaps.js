// surfaceMaps.js — the pictures behind surface.js: each kind of surface as two
// tiling images worked out pixel by pixel when the game loads.
//   colour   r, g, b: what the surface's own colour is multiplied by (128: as it is)
//   relief   r, g: which way it leans (a normal map); b: roughness; a: unused
// The last layer isn't a surface but wear, laid over the others:
//   colour r: cracks (255 none) · g: stains · b: streaks and blotches · a: patched places
//   relief r, g: the cracks' lips
// Everything wraps round at the edges, and has its own random numbers (the
// world's, engine.js rand(), must not be touched by anything drawn).
export const LAYERS = ["asphalt", "paving", "brick", "plaster", "tile", "slate", "stone", "cobble", "grass", "leaves", "needles", "bark", "wear"];
// how wide one repeat is on the ground or wall, in metres
export const SIZES = [4, 3, 1.8, 5, 2.4, 2.4, 2.4, 2, 1.8, 1.3, 1.1, 0.9, 9];

// On HIGH some of them are photographs of the real thing instead (surfaces/, made
// by tools/bakeSurfaces.py), and concrete has one of its own, after the wear.
// Each with how wide its picture is in life (m).
export const PHOTOS = { asphalt: 2.4, paving: 2.4, brick: 1.8, plaster: 2.2, stone: 3.2, cobble: 1.9, concrete: 2.4 };
export const MORE = ["concrete"];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const mod = (a, n) => ((a % n) + n) % n;
function hash(x, y, s) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
// smooth noise, u and v 0 … 1, n cells across (it wraps)
function noise(u, v, n, s) {
  const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y);
  let a = x - i, b = y - j;
  a = a * a * (3 - 2 * a); b = b * b * (3 - 2 * b);
  const i0 = mod(i, n), j0 = mod(j, n), i1 = (i0 + 1) % n, j1 = (j0 + 1) % n;
  const p = hash(i0, j0, s), q = hash(i1, j0, s), r = hash(i0, j1, s), t = hash(i1, j1, s);
  return p + (q - p) * a + (r + (t - r) * a - (p + (q - p) * a)) * b;
}
const fbm = (u, v, n, s) => noise(u, v, n, s) * 0.5 + noise(u, v, n * 2, s + 1) * 0.3 + noise(u, v, n * 4, s + 2) * 0.2;
// the nearest of a scatter of points, one to a cell: [distance (cells), which]
const W = [0, 0, 0];
function cells(u, v, n, s, jitter = 0.9) {
  const x = u * n, y = v * n, i = Math.floor(x), j = Math.floor(y);
  let d1 = 9, d2 = 9, id = 0;
  for (let b = -1; b <= 1; b++)
    for (let a = -1; a <= 1; a++) {
      const ci = mod(i + a, n), cj = mod(j + b, n);
      const dx = i + a + 0.5 + (hash(ci, cj, s) - 0.5) * jitter - x, dy = j + b + 0.5 + (hash(ci, cj, s + 7) - 0.5) * jitter - y;
      const d = dx * dx + dy * dy;
      if (d < d1) { d2 = d1; d1 = d; id = hash(ci, cj, s + 13); } else if (d < d2) d2 = d;
    }
  W[0] = Math.sqrt(d1); W[1] = Math.sqrt(d2); W[2] = id;
  return W;
}

// Each surface: (u, v, o) → o.h height (in pixels of a 512 picture), o.r/g/b
// colour (0.5: as it is), o.k roughness. v runs up a wall, up a roof's slope.
const PAINT = {
  // stones of all greys in dark binder, some of them worn off flat
  asphalt(u, v, o) {
    const [d, , id] = cells(u, v, 92, 3), dip = smooth(0.35, 0.75, d), big = fbm(u, v, 5, 21);
    const [e, , id2] = cells(u, v, 40, 9), stone = id2 > 0.72 ? 1 - smooth(0.24, 0.34, e) : 0;
    const t = 0.47 + (id - 0.5) * 0.24 - dip * 0.1 + stone * (0.1 + 0.2 * (hash((id2 * 1e6) | 0, 1, 2) - 0.3)) + (big - 0.5) * 0.18;
    o.h = (1 - dip) * 1.1 + stone * 0.7 + big * 2;
    o.r = t * 1.01; o.g = t; o.b = t * 0.985;
    o.k = 0.86 - stone * 0.25 + dip * 0.08;
  },
  // 4 × 4 slabs, each laid a touch crooked, with worn edges and gritty faces
  paving(u, v, o) {
    const x = u * 4, y = v * 4, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, id = hash(i, j, 31);
    const n = noise(u, v, 64, 35), edge = Math.min(a, 1 - a, b, 1 - b) - (noise(u, v, 40, 33) > 0.72 ? 0.012 : 0);
    const face = smooth(0.006, 0.026, edge), fine = hash((u * 512) | 0, (v * 512) | 0, 37), pit = fine > 0.965 ? 1 : 0;
    const t = 0.5 + (id - 0.5) * 0.09 + (fbm(u, v, 6, 39) - 0.5) * 0.03 + (n - 0.5) * 0.04 + (fine - 0.5) * 0.04 - pit * 0.03;
    o.h = face * 3.2 + (a - 0.5) * (hash(i, j, 41) - 0.5) * 9 * face + (b - 0.5) * (hash(i, j, 43) - 0.5) * 9 * face + n * 0.6 - pit * 0.8;
    const w = 0.55 + 0.45 * face, warm = (hash(i, j, 45) - 0.5) * 0.02;
    o.r = (t + warm) * w; o.g = t * w; o.b = (t - warm) * w;
    o.k = 0.78 - 0.1 * n + (1 - face) * 0.15;
  },
  // 8 bricks × 24 courses, half-lapped, in paler mortar; no two bricks alike
  brick(u, v, o) {
    const y = v * 24, j = Math.floor(y), x = u * 8 + (j % 2) * 0.5, i = mod(Math.floor(x), 8), a = x - Math.floor(x), b = y - j;
    const wob = (noise(u, v, 48, 51) - 0.5) * 0.045;
    const ed = Math.min(a * 2.8, (1 - a) * 2.8, b, 1 - b) + wob, face = smooth(0.055, 0.15, ed);
    const id = hash(i, j, 53), id2 = hash(i, j, 55), n = noise(u, v, 90, 57), burnt = id2 > 0.86 ? 0.13 : 0;
    const t = 0.47 + (id - 0.5) * 0.24 - burnt + (n - 0.5) * 0.12 + (fbm(u, v, 5, 59) - 0.5) * 0.08, hue = (id2 - 0.5) * 0.07;
    const m = 0.62 + (n - 0.5) * 0.14;
    o.h = face * 3 + n * 0.7 * face + (id - 0.5) * 0.7 * face + (a - 0.5) * (id2 - 0.5) * 1.6 * face;
    o.r = m * (1 - face) + (t + hue) * face; o.g = m * 1.12 * (1 - face) + t * face; o.b = m * 1.18 * (1 - face) + (t - hue * 0.6) * face;
    o.k = 0.93 - 0.13 * face - burnt * 0.9;
  },
  // trowelled render: gentle waves, a sandy face
  plaster(u, v, o) {
    const wave = fbm(u, v, 4, 61), sand = hash((u * 512) | 0, (v * 512) | 0, 63), fine = noise(u, v, 110, 65);
    // (clean and even: no cracks, flakes or blotches)
    const t = 0.5 + (wave - 0.5) * 0.025 + (sand - 0.5) * 0.035 + (fine - 0.5) * 0.03;
    o.h = wave * 2.5 + sand * 0.3 + fine * 0.5;
    o.r = o.g = o.b = t;
    o.k = 0.88 + (fine - 0.5) * 0.1;
  },
  // 12 × 12 rounded clay tiles, each row lying over the one below
  tile(u, v, o) {
    let y = v * 12, j = Math.floor(y), t = y - j, x = u * 12 + (mod(j, 2) ? 0.5 : 0), a = x - Math.floor(x);
    const lip = (q) => 0.34 * (1 - Math.sqrt(Math.max(0, 1 - (2 * q - 1) * (2 * q - 1))));
    let under = 0;
    if (t < lip(a)) { // (past this tile's round end: the top of one in the row below)
      const gap = lip(a) - t;
      j -= 1; t += 1; x = u * 12 + (mod(j, 2) ? 0.5 : 0); a = x - Math.floor(x);
      under = 1 - smooth(0, 0.26, gap);
    }
    const i = mod(Math.floor(x), 12), id = hash(i, mod(j, 12), 81), id2 = hash(i, mod(j, 12), 83), n = noise(u, v, 80, 85);
    const side = smooth(0.0, 0.05, Math.min(a, 1 - a)), old = smooth(0.52, 0.75, fbm(u, v, 5, 87));
    const w = 0.5 + (id - 0.5) * 0.26 + (n - 0.5) * 0.12 - under * 0.2 - (1 - side) * 0.14 - old * 0.09;
    o.h = (1.35 - t) * 5.5 + Math.sin(a * Math.PI) * 2.6 + n * 0.6 - (1 - side) * 1.5;
    o.r = w + (id2 - 0.5) * 0.06; o.g = w * (1 + old * 0.1); o.b = w * (1 + old * 0.08);
    o.k = 0.74 + n * 0.12 + old * 0.12;
  },
  // 12 × 20 slates, split thin
  slate(u, v, o) {
    const y = v * 20, j = Math.floor(y), t = y - j, x = u * 12 + (j % 2) * 0.5, i = mod(Math.floor(x), 12), a = x - Math.floor(x);
    const id = hash(i, j, 91), id2 = hash(i, j, 93), n = fbm(u, v, 24, 95), side = smooth(0.0, 0.035, Math.min(a, 1 - a)), foot = smooth(0.0, 0.09, t - (n - 0.5) * 0.07);
    const w = (0.5 + (id - 0.5) * 0.26 + (n - 0.5) * 0.22) * (0.6 + 0.4 * side) * (0.6 + 0.4 * foot);
    o.h = (1 - t) * 3 * foot + n * 2.4 + (a - 0.5) * (id2 - 0.5) * 3 - (1 - side) * 1.6;
    o.r = w * (1 + (id2 - 0.5) * 0.08); o.g = w; o.b = w * (1 - (id2 - 0.5) * 0.08);
    o.k = 0.5 + n * 0.25 + (1 - side) * 0.2;
  },
  // dressed stone, 4 × 8 blocks
  stone(u, v, o) {
    const y = v * 8, j = Math.floor(y), x = u * 4 + (j % 2) * 0.5, i = mod(Math.floor(x), 4), a = x - Math.floor(x), b = y - j;
    const ed = Math.min(a * 2, (1 - a) * 2, b, 1 - b) - (noise(u, v, 30, 101) > 0.75 ? 0.02 : 0), face = smooth(0.012, 0.06, ed);
    const id = hash(i, j, 103), n = fbm(u, v, 14, 105), fine = hash((u * 512) | 0, (v * 512) | 0, 107);
    const t = (0.5 + (id - 0.5) * 0.11 + (n - 0.5) * 0.06 + (fine - 0.5) * 0.04) * (0.75 + 0.25 * face);
    o.h = face * 2.6 + n * 2.6 + fine * 0.3;
    o.r = t; o.g = t * (1 - (id - 0.5) * 0.02); o.b = t * (1 - (id - 0.5) * 0.06);
    o.k = 0.84 + (n - 0.5) * 0.12;
  },
  // furrowed bark: ridges running up the trunk, wandering and joining
  bark(u, v, o) {
    const w = u + (noise(u, v, 5, 151) - 0.5) * 0.09 + (noise(u, v, 14, 153) - 0.5) * 0.025, x = mod(w, 1) * 11, a = x - Math.floor(x);
    const id = hash(mod(Math.floor(x), 11), Math.floor(mod(v + hash(mod(Math.floor(x), 11), 1, 155), 1) * 5), 157), fine = noise(u, v, 90, 159);
    const ridge = smooth(0.02, 0.3, Math.min(a, 1 - a) + (fine - 0.5) * 0.12), t = (0.36 + 0.2 * ridge + (id - 0.5) * 0.045 + (fine - 0.5) * 0.12);
    o.h = ridge * 5 + fine; o.r = t * 1.02; o.g = t; o.b = t * 0.97; o.k = 0.95;
  },
  // round-topped setts, 12 across, sand and dirt between
  cobble(u, v, o) {
    const y = v * 12, j = Math.floor(y), x = u * 12 + (j % 2) * 0.5, i = mod(Math.floor(x), 12), id = hash(i, j, 111), n = noise(u, v, 90, 113);
    const a = (x - Math.floor(x) - 0.5 + (id - 0.5) * 0.08) * 2, b = (y - j - 0.5 + (hash(i, j, 115) - 0.5) * 0.08) * 2;
    const d = Math.pow(Math.pow(Math.abs(a), 3) + Math.pow(Math.abs(b), 3), 1 / 3), top = 1 - smooth(0.74, 0.96, d + (n - 0.5) * 0.12);
    const t = (0.52 + (id - 0.5) * 0.24 + (n - 0.5) * 0.12) * (0.5 + 0.5 * top);
    o.h = top * 3.4 + (1 - Math.min(1, d * d)) * 4 + n * 0.6; o.r = t; o.g = t * 0.99; o.b = t * (0.96 + (1 - top) * 0.02);
    o.k = 0.9 - top * 0.22;
  },
};

// Grass from above: thousands of blades lying every way, the higher over the
// lower, light toward their tips. For each pixel: height, tone, hue.
function turf(S) {
  const h = new Float32Array(S * S), t = new Float32Array(S * S).fill(0.3), y = new Float32Array(S * S), k = S / 512;
  let q = 1;
  const R = () => hash(q++, 9, 555);
  for (let b = 0; b < 5200; b++) {
    let x = R() * S, z = R() * S, dir = R() * 6.283;
    const up = b / 5200, len = 34 + R() * 46, bend = (R() - 0.5) * 0.03, tone = 0.36 + up * 0.16 + (R() - 0.5) * 0.16, hue = R(), w = (1.5 + R() * 1.3) * k;
    for (let s = 0; s < len; s++) {
      const f = s / len, r = Math.max(0.5, w * (1 - f * f)), high = up * 5 + Math.sin(f * 2.4) * 4;
      dir += bend; x += Math.cos(dir) * k; z += Math.sin(dir) * k;
      for (let j = Math.floor(z - r); j <= z + r; j++)
        for (let i = Math.floor(x - r); i <= x + r; i++) {
          const d = Math.hypot(i - x, j - z) / r, at = mod(j, S) * S + mod(i, S), hh = high + 1 - d * d;
          if (d > 1 || hh <= h[at]) continue;
          h[at] = hh; t[at] = tone * (0.72 + 0.5 * f) * (1 - 0.14 * d); y[at] = hue;
        }
    }
  }
  return { h, t, y };
}

// Leaves (or needles) in heaps, the higher over the lower, each tipped its own
// way so that some catch the light. cover: how high up the heap each pixel is, 0
// where there's a gap (foliage.js cuts the gaps out at a tree's edge).
function heap(S, needles) {
  const h = new Float32Array(S * S), t = new Float32Array(S * S).fill(0.2), y = new Float32Array(S * S).fill(0.5), cover = new Float32Array(S * S), k = S / 512;
  let q = 1;
  const R = () => hash(q++, needles ? 21 : 17, 555), n = needles ? 2300 : 620;
  for (let b = 0; b < n; b++) {
    const up = b / n, x = R() * S, z = R() * S;
    // (v runs up the tree: needles and leaf tips hang down and outward)
    const dir = needles ? -1.571 + (R() - 0.5) * 1.5 : -1.571 + (R() - 0.5) * 4.4, c = Math.cos(dir), s = Math.sin(dir);
    const len = (needles ? 40 + R() * 34 : 44 + R() * 26) * k, wide = needles ? Math.max(0.8, 2.3 * k) : len * (0.24 + R() * 0.07);
    const tone = needles ? 0.33 + up * 0.2 + (R() - 0.5) * 0.2 : 0.38 + up * 0.13 + (R() - 0.5) * 0.24, hue = R(), tip = (R() - 0.5) * 0.5;
    const e = Math.ceil(len / 2 + 1);
    for (let j = -e; j <= e; j++)
      for (let i = -e; i <= e; i++) {
        const a = (i * c + j * s) / (len / 2), w = (j * c - i * s) / wide;
        if (a < -1 || a > 1) continue;
        const edge = needles ? 1 - a * a * 0.6 : Math.pow(1 - a * a, 0.75) * (1 - 0.28 * a), d = Math.abs(w) / Math.max(edge, 0.001);
        if (d > 1) continue;
        const at = mod(Math.floor(z) + j, S) * S + mod(Math.floor(x) + i, S), rib = needles ? 0 : Math.exp(-w * w * 260) * 0.1;
        h[at] = (1 - d * d) * 2 + up * 3; t[at] = tone * (1 + tip * w + a * 0.12 - d * d * 0.16) + rib; y[at] = hue; cover[at] = 0.12 + 0.88 * up;
      }
  }
  return { h, t, y, cover };
}

// the wear layer's cracks: wandering, forking lines, and a few crazed places
function cracks(S) {
  const c = new Float32Array(S * S), k = S / 512;
  let q = 1;
  const R = () => hash(q++, 5, 777);
  const dot = (x, y, r, a) => {
    for (let j = Math.floor(y - r - 1); j <= y + r + 1; j++)
      for (let i = Math.floor(x - r - 1); i <= x + r + 1; i++) {
        const d = Math.hypot(i - x, j - y), w = a * (1 - smooth(r * 0.45, r + 0.7, d)), at = mod(j, S) * S + mod(i, S);
        if (w > c[at]) c[at] = w;
      }
  };
  const run = (x, y, dir, len, r, fork) => {
    const aim = dir;
    for (let s = 0; s < len; s++) {
      dir += (R() - 0.5) * 0.75 + (aim - dir) * 0.08;
      x += Math.cos(dir) * k; y += Math.sin(dir) * k;
      dot(x, y, r * k * (0.6 + 0.4 * Math.sin(s * 0.13 + aim * 9)) * (1 - (s / len) * 0.6), 1);
      if (fork > 0 && R() < 0.011) run(x, y, dir + (R() < 0.5 ? 1 : -1) * (0.5 + R() * 0.8), len * (0.2 + R() * 0.3), r * 0.7, fork - 1);
    }
  };
  for (let i = 0; i < 8; i++) run(R() * S, R() * S, R() * 6.3, 190 + R() * 260, 1.1 + R() * 0.8, 2);
  // crazing, like dried mud
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S, m = noise(u, v, 4, 121);
      if (m < 0.76) continue;
      const w = cells(u + (noise(u, v, 40, 123) - 0.5) * 0.012, v + (noise(u, v, 40, 125) - 0.5) * 0.012, 30, 127), l = (1 - smooth(0.03, 0.1, w[1] - w[0])) * smooth(0.76, 0.84, m);
      if (l > c[y * S + x]) c[y * S + x] = l;
    }
  return c;
}

// photos: { kind: { col, nrm } } to use instead of painting those; more: with
// room for the kinds after the wear (MORE)
export function paintMaps(S, relief = true, photos = null, more = false) {
  const n = LAYERS.length, all = n + (more ? MORE.length : 0), col = new Uint8Array(S * S * 4 * all), nrm = relief ? new Uint8Array(S * S * 4 * all) : null;
  const h = new Float32Array(S * S), o = { h: 0, r: 0.5, g: 0.5, b: 0.5, k: 0.8 };
  const byte = (x) => clamp(Math.round(x * 255), 0, 255);
  const lean = (at, k) => {
    // (heights are in pixels of a 512 picture, so slopes are right at any size)
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const dx = ((h[y * S + ((x + 1) % S)] - h[y * S + mod(x - 1, S)]) * S) / 1024 * k, dy = ((h[((y + 1) % S) * S + x] - h[mod(y - 1, S) * S + x]) * S) / 1024 * k;
        const l = Math.hypot(dx, dy, 1), i = at + (y * S + x) * 4;
        nrm[i] = byte(0.5 - (dx / l) * 0.5); nrm[i + 1] = byte(0.5 - (dy / l) * 0.5);
      }
  };
  for (let L = 0; L < n - 1; L++) {
    if (photos && photos[LAYERS[L]]) continue;
    const G = LAYERS[L] === "grass" ? turf(S) : /^(leaves|needles)$/.test(LAYERS[L]) ? heap(S, LAYERS[L] === "needles") : null, paint = PAINT[LAYERS[L]], at = L * S * S * 4, sum = [0, 0, 0];
    const f = new Float32Array(S * S * 3);
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const i = y * S + x;
        if (G) {
          const t = G.t[i], y = G.y[i] - 0.5;
          const c = G.cover ? 0.6 : 1; o.h = G.h[i]; o.r = t * (1 + y * 0.3 * c); o.g = t; o.b = t * (1 - y * 0.35 * c); o.k = 0.85;
        } else paint((x + 0.5) / S, (y + 0.5) / S, o);
        h[i] = o.h;
        f[i * 3] = o.r; f[i * 3 + 1] = o.g; f[i * 3 + 2] = o.b;
        sum[0] += o.r; sum[1] += o.g; sum[2] += o.b;
        if (nrm) { nrm[at + i * 4 + 2] = byte(o.k); nrm[at + i * 4 + 3] = 255; }
      }
    // (evened out to "as it is" over the whole picture: from far off, where it
    // blurs to one colour, a wall is the colour it always was)
    const k = (0.5 * S * S * 3) / (sum[0] + sum[1] + sum[2]);
    for (let i = 0; i < S * S; i++) {
      for (let c = 0; c < 3; c++) col[at + i * 4 + c] = byte(f[i * 3 + c] * k);
      col[at + i * 4 + 3] = G && G.cover ? byte(G.cover[i]) : 255;
    }
    if (nrm) lean(at, 1);
  }
  // wear
  const at = (n - 1) * S * S * 4, c = cracks(S);
  // patches where the road was dug up and filled in: [middle u, v, half width, half length]
  const holes = [[0.2, 0.3, 0.07, 0.13], [0.7, 0.78, 0.1, 0.06], [0.62, 0.2, 0.05, 0.05]];
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const u = (x + 0.5) / S, v = (y + 0.5) / S, i = y * S + x, p = at + i * 4;
      let hole = 0;
      for (const [a, b, w, l] of holes) hole = Math.max(hole, 1 - smooth(-0.003, 0.003, Math.max(Math.abs(u - a) - w, Math.abs(v - b) - l) + (noise(u, v, 60, 141) - 0.5) * 0.006));
      const blot = smooth(0.55, 0.78, fbm(u, v, 6, 131)), drip = smooth(0.56, 0.8, noise(u, v, 26, 133));
      h[i] = -c[i] * 2.4;
      col[p] = byte(1 - c[i]);
      col[p + 1] = byte(Math.max(blot, drip * 0.7));
      col[p + 2] = byte(fbm(u, v, 12, 135));
      col[p + 3] = byte(1 - hole); // (never see-through all over: 1 is "no patch")
      if (nrm) { nrm[p + 2] = 204; nrm[p + 3] = 255; }
    }
  if (nrm) lean(at, 1);
  for (const k in photos || {}) {
    const to = (LAYERS.includes(k) ? LAYERS.indexOf(k) : n + MORE.indexOf(k)) * S * S * 4;
    col.set(photos[k].col, to);
    nrm.set(photos[k].nrm, to);
  }
  // (a photograph that didn't come: concrete is plaster, then)
  if (more) for (const [i, k] of MORE.entries()) if (!photos || !photos[k]) {
    const from = LAYERS.indexOf("plaster") * S * S * 4, to = (n + i) * S * S * 4;
    col.copyWithin(to, from, from + S * S * 4);
    nrm.copyWithin(to, from, from + S * S * 4);
  }
  return { col, nrm };
}

// The photographs, as the painted ones are: a picture's top row is its last (v
// runs up). One that can't be had is left out, and painted after all.
async function readPhotos(S) {
  const out = {};
  const pixels = async (url, h) => {
    const r = await fetch(new URL(url, import.meta.url));
    if (!r.ok) throw new Error(url + ": " + r.status);
    const b = await createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
    const g = new OffscreenCanvas(S, S * h).getContext("2d", { willReadFrequently: true });
    g.drawImage(b, 0, 0, S, S * h);
    b.close();
    return g.getImageData(0, 0, S, S * h).data;
  };
  await Promise.all(Object.keys(PHOTOS).map(async (k) => {
    try {
      const [c, r] = await Promise.all([pixels(`./surfaces/${k}.webp`, 1), pixels(`./surfaces/${k}-relief.webp`, 3)]);
      const col = new Uint8Array(S * S * 4), nrm = new Uint8Array(S * S * 4), part = S * S * 4;
      for (let y = 0; y < S; y++)
        for (let x = 0, to = (S - 1 - y) * S * 4, at = y * S * 4; x < S; x++, to += 4, at += 4) {
          col[to] = c[at]; col[to + 1] = c[at + 1]; col[to + 2] = c[at + 2]; col[to + 3] = 255;
          nrm[to] = r[at]; nrm[to + 1] = r[part + at]; nrm[to + 2] = r[part * 2 + at]; nrm[to + 3] = 255;
        }
      out[k] = { col, nrm };
    } catch (e) { console.warn("no photograph of", k, "(it's painted instead)", e); }
  }));
  return out;
}

// Run as a worker (surface.js): the maps are painted alongside the rest of the loading.
if (typeof WorkerGlobalScope !== "undefined" && self instanceof WorkerGlobalScope)
  self.onmessage = async (e) => {
    const { size, relief, photos } = e.data;
    const m = paintMaps(size, relief, photos ? await readPhotos(size) : null, photos);
    self.postMessage(m, m.nrm ? [m.col.buffer, m.nrm.buffer] : [m.col.buffer]);
  };
