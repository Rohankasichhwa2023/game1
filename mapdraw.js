// mapdraw.js — what the city's map looks like: used by the full map (bigmap.js)
// and, baked into one picture, by the minimap (main.js).
//
//   ground     the sea (lighter near the shore), beaches, grass, shaded hills
//              and a tint for each district: a picture, half a pixel per metre
//   roads      four sizes: the main routes (yellow: between the islands and
//              across each district), main roads, streets, and lanes
//   buildings  their footprints
//
// Roads and buildings are drawn as shapes, so they stay sharp at any zoom, and
// the small ones only appear once you're close enough for them to be useful.
// Positions are in "map units": 1 = 1 m, from the world's north-west corner.

// ---------------------------------------------------------------- colours
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export const SEA = "#4f9cc8"; // open sea, and everything beyond the map's edge
const G = {
  deep: rgb(SEA), shallow: rgb("#a4dcec"), foam: rgb("#def3f7"), sand: rgb("#f4e5b5"),
  grass: rgb("#cbe2a6"), wild: rgb("#b5d591"), forest: rgb("#97c57d"), rock: rgb("#dfe0cc"),
  city: rgb("#eae7e0"), paris: rgb("#f4e8cd"), london: rgb("#ece5ee"), ktm: rgb("#f3dcc0"), airport: rgb("#d5dfbb"),
};
const ROADS = {
  // min: the thinnest it's drawn (px) · from / to: the zoom (px per m) it fades in at
  lane: { fill: "#fffdf8", edge: "#cbbfa9", min: 0.8, from: 0.75, to: 1.1 },
  street: { fill: "#ffffff", edge: "#b9b1a2", min: 1.1, from: 0.28, to: 0.5 },
  main: { fill: "#ffffff", edge: "#9f9788", min: 2, from: 0, to: 0 },
  route: { fill: "#ffd25e", edge: "#b97f14", min: 2.8, from: 0, to: 0 },
};
const ROAD_KIND = {
  broadway: "route", outer: "route", high: "route", artery: "route", parkway: "route", bridge: "route",
  avenue: "main", radial: "main", major: "main", plaza: "main", roundabout: "main", circus: "main",
  galli: "lane", mews: "lane",
};
const PAVEMENT = "#d9d2c3", PARK = "#8fcb77", SQUARE = "#e3d3b8", RIVER = "#86c8e4";
// The buildings' colours were picked for a dark map: what they are on this one.
// (null: not drawn — the ground already shows it)
const BUILDING = {
  "#2c2e36": "#b4bfce", "#34363f": "#c3c8d1", "#3e2f28": "#d3a98b", "#4a4236": "#d9cba9", "#5b4a3c": "#ddb78f",
  "#4b3d35": "#cdaf9f", "#5a3328": "#cf9883", "#c4902f": "#f4a52c", "#5a3326": "#d08f6d", "#4d4842": "#c9c0b3",
  "#c9c4ba": "#a7b3c4", "#d9d6cf": "#8798ae", "#9aa0a6": "#a7b3c4", "#55585e": "#878d96", "#7a7c7f": "#c2c8ce",
  "#26391f": null, "#6d675d": "#e8dfcb", "#9a9488": "#f1e8d3", "#ece6d8": "#ffffff", "#8a4a32": "#c4643e",
};
const FLAT = new Set(["#55585e", "#7a7c7f", "#6d675d", "#9a9488"]); // runway, aprons, terraces, steps: ground, not buildings
const lighter = (h) => "#" + rgb(h).map((v) => Math.round(v + (255 - v) * 0.45).toString(16).padStart(2, "0")).join("");

// ---------------------------------------------------------------- the ground
export const PAD = 120; // m of sea round the world, fading into the background
const STEP = 2; // m per pixel
const COARSE = 8;
const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (a, b, v) => {
  const t = clamp01((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
// o: { WORLD, PARIS, KTM, SWAY, HILL, landSdf, landH } → { w, h, data } (RGBA). The
// picture's corner is PAD m outside the world's, and each pixel is STEP m.
export function paintGround(o) {
  const { WORLD, PARIS, KTM, SWAY, HILL, landSdf, landH } = o;
  const X0 = WORLD.x0 - PAD, Z1 = WORLD.z1 + PAD;
  const w = Math.ceil((WORLD.x1 - WORLD.x0 + 2 * PAD) / STEP), h = Math.ceil((WORLD.z1 - WORLD.z0 + 2 * PAD) / STEP);
  const data = new Uint8ClampedArray(w * h * 4);

  // the distance to the shore, every 8 m (worked out exactly only near it)
  const cw = Math.ceil((w * STEP) / COARSE) + 2, ch = Math.ceil((h * STEP) / COARSE) + 2;
  const coarse = new Float32Array(cw * ch);
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) coarse[j * cw + i] = landSdf(X0 + i * COARSE, Z1 - j * COARSE);

  // the hills (Kathmandu, Swayambhu and the pass): height and how the light falls
  const HX0 = SWAY.x - 736, HX1 = SWAY.x + 736, HZ0 = KTM.z0 - 16, HZ1 = Z1;
  const hw = Math.ceil((HX1 - HX0) / COARSE) + 1, hh = Math.ceil((HZ1 - HZ0) / COARSE) + 1;
  const high = new Float32Array(hw * hh), light = new Float32Array(hw * hh);
  for (let j = 0; j < hh; j++) for (let i = 0; i < hw; i++) high[j * hw + i] = landH(HX0 + i * COARSE, HZ1 - j * COARSE);
  const L = [-0.55, 0.75, 0.55], flat = L[1] / Math.hypot(...L); // from the north-west
  for (let j = 0; j < hh; j++)
    for (let i = 0; i < hw; i++) {
      const at = (a, b) => high[Math.max(0, Math.min(hh - 1, b)) * hw + Math.max(0, Math.min(hw - 1, a))];
      const nx = -(at(i + 1, j) - at(i - 1, j)) / (2 * COARSE), nz = -(at(i, j - 1) - at(i, j + 1)) / (2 * COARSE);
      const lit = (nx * L[0] + L[1] + nz * L[2]) / (Math.hypot(nx, 1, nz) * Math.hypot(...L) * flat);
      light[j * hw + i] = Math.max(0.8, Math.min(1.07, 1 + (lit - 1) * 0.34));
    }
  // (softened, so it shows the hills' shape and not every bump)
  for (let pass = 0; pass < 3; pass++) {
    const was = light.slice();
    for (let j = 1; j < hh - 1; j++)
      for (let i = 1; i < hw - 1; i++) {
        let sum = 0;
        for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) sum += was[(j + b) * hw + i + a];
        light[j * hw + i] = sum / 9;
      }
  }
  const sample = (grid, gw, gh, u, v) => {
    const i = Math.max(0, Math.min(gw - 2, Math.floor(u))), j = Math.max(0, Math.min(gh - 2, Math.floor(v)));
    const a = clamp01(u - i), b = clamp01(v - j), k = j * gw + i;
    return (grid[k] * (1 - a) + grid[k + 1] * a) * (1 - b) + (grid[k + gw] * (1 - a) + grid[k + gw + 1] * a) * b;
  };

  const c = [0, 0, 0];
  const set = (a) => { c[0] = a[0]; c[1] = a[1]; c[2] = a[2]; };
  const mix = (a, t) => {
    if (t <= 0) return;
    for (let k = 0; k < 3; k++) c[k] += (a[k] - c[k]) * t;
  };
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      const x = X0 + (px + 0.5) * STEP, z = Z1 - (py + 0.5) * STEP;
      let v = sample(coarse, cw, ch, (x - X0) / COARSE, (Z1 - z) / COARSE);
      if (v > -18 && v < 18) v = landSdf(x, z);
      if (v > 0) {
        // the sea: shallow and pale by the shore, with a line of surf, in soft bands
        const deep = smooth(0, 120, v);
        set(G.shallow);
        mix(G.deep, clamp01(deep * 0.75 + (v > 16 ? 0.07 : 0) + (v > 42 ? 0.08 : 0) + smooth(80, 120, v) * 0.1));
        mix(G.foam, 1 - smooth(1.5, 4, v));
      } else {
        // the land, its district's tint starting a little way in from the shore
        const inland = -v;
        set(G.grass);
        let lit = 1;
        if (x > HX0 && x < HX1 && z > HZ0) {
          const u = (x - HX0) / COARSE, s = (HZ1 - z) / COARSE, up = sample(high, hw, hh, u, s);
          lit = sample(light, hw, hh, u, s);
          mix(G.wild, smooth(4, 40, up));
          mix(G.forest, 1 - smooth(SWAY.RW - 14, SWAY.RW + 10, Math.hypot(x - SWAY.x, z - SWAY.z)));
          mix(G.rock, 0.75 * smooth(60, 190, up) * smooth(SWAY.RW, SWAY.RW + 40, Math.hypot(x - SWAY.x, z - SWAY.z)));
          // (and the hill town round Swayambhu: kathmandu.js HILL — not up the pass's crags)
          const hr = Math.hypot(x - HILL.x, z - HILL.z);
          const hill = smooth(HILL.rw + 4, HILL.rw + 18, hr) * (1 - smooth(HILL.r1 - 10, HILL.r1 + 25, hr)) * smooth(HILL.zMin - 8, HILL.zMin + 12, z) * (1 - smooth(46, 60, up));
          mix(G.ktm, Math.max(hill, smooth(0, 30, Math.min(x - KTM.x0, KTM.x1 - x, z - KTM.z0, KTM.z1 - z))));
        } else if (x > 740 && Math.abs(z) < 610) mix(G.london, smooth(12, 34, inland));
        else if (x > -160 && Math.abs(z) < 580) mix(G.city, smooth(14, 38, inland));
        else if (x < -985) mix(G.airport, smooth(8, 24, inland));
        else mix(G.paris, 1 - smooth(PARIS.R - 2, PARIS.R + 14, Math.hypot(x - PARIS.x, z - PARIS.z)));
        for (let k = 0; k < 3; k++) c[k] *= lit;
        mix(G.sand, 1 - smooth(5, 9, inland));
      }
      // fade out round the edge
      mix(G.deep, 1 - smooth(0, 90, STEP * Math.min(px, py, w - 1 - px, h - 1 - py)));
      const k = (py * w + px) * 4;
      data[k] = c[0];
      data[k + 1] = c[1];
      data[k + 2] = c[2];
      data[k + 3] = 255;
    }
  return { w, h, data };
}

// ---------------------------------------------------------------- everything drawn as shapes
const TILE = 256; // m: buildings are grouped, so only those in view are drawn
// o: as for paintGround, plus { edges, buildings, parks, squares, river, riverW }.
export function makeCityMap(o) {
  const { WORLD, landSdf } = o;
  const toMap = (x, z) => [x - WORLD.x0, WORLD.z1 - z];
  const W = WORLD.x1 - WORLD.x0, H = WORLD.z1 - WORLD.z0;

  const g = paintGround(o);
  const ground = document.createElement("canvas");
  ground.width = g.w;
  ground.height = g.h;
  ground.getContext("2d").putImageData(new ImageData(g.data, g.w, g.h), 0, 0);

  const circles = (list) => {
    const p = new Path2D();
    for (const c of list) {
      const [x, y] = toMap(c.x, c.z);
      p.moveTo(x + c.r, y);
      p.arc(x, y, c.r, 0, Math.PI * 2);
    }
    return p;
  };
  const river = new Path2D();
  o.river.forEach(([x, z], i) => {
    const [a, b] = toMap(x, z);
    i ? river.lineTo(a, b) : river.moveTo(a, b);
  });

  // roads of one size and width go in one shape
  const groups = new Map();
  for (const e of o.edges) {
    const overSea = e.district === "park" || e.xs.some((x, i) => landSdf(x, e.zs[i]) > 2);
    const size = overSea ? "route" : ROAD_KIND[e.kind] || "street";
    const key = `${size} ${e.w} ${e.sw}`;
    if (!groups.has(key)) groups.set(key, { size, w: e.w, sw: e.sw, path: new Path2D() });
    const { path } = groups.get(key);
    for (let i = 0; i < e.xs.length; i++) {
      const [x, y] = toMap(e.xs[i], e.zs[i]);
      i ? path.lineTo(x, y) : path.moveTo(x, y);
    }
  }
  const roads = Object.keys(ROADS).map((size) => ({ ...ROADS[size], groups: [...groups.values()].filter((r) => r.size === size) }));

  // buildings by tile and colour; big flat things (the runway) are always drawn
  const tiles = new Map(), flats = new Map();
  for (const b of o.buildings) {
    const colour = b.color in BUILDING ? BUILDING[b.color] : lighter(b.color);
    if (!colour) continue;
    const pts = b.pts.map(([x, z]) => toMap(x, z));
    let into = flats;
    if (!FLAT.has(b.color)) {
      const key = `${Math.floor(pts[0][0] / TILE)},${Math.floor(pts[0][1] / TILE)}`;
      if (!tiles.has(key)) tiles.set(key, { box: [Infinity, Infinity, -Infinity, -Infinity], colours: new Map() });
      const t = tiles.get(key);
      for (const [x, y] of pts) t.box = [Math.min(t.box[0], x), Math.min(t.box[1], y), Math.max(t.box[2], x), Math.max(t.box[3], y)];
      into = t.colours;
    }
    if (!into.has(colour)) into.set(colour, new Path2D());
    const path = into.get(colour);
    pts.forEach(([x, y], i) => (i ? path.lineTo(x, y) : path.moveTo(x, y)));
    path.closePath();
  }
  return { W, H, toMap, ground, parks: circles(o.parks), squares: circles(o.squares), river, riverW: o.riverW, roads, flats, tiles: [...tiles.values()] };
}

// Draws the city with the canvas already set up in map units. v: { z (pixels
// per unit), x0, y0, x1, y1 (the part in view) }; all: the small things too,
// whatever the zoom (for the minimap's picture).
export function drawCityMap(ctx, m, v, all = false) {
  const { z } = v, fade = (from, to) => (all || to <= from ? 1 : smooth(from, to, z));
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(m.ground, -PAD, -PAD, m.ground.width * STEP, m.ground.height * STEP);
  for (const [colour, path] of m.flats) {
    ctx.fillStyle = colour;
    ctx.fill(path);
  }
  ctx.fillStyle = SQUARE;
  ctx.fill(m.squares);
  ctx.fillStyle = PARK;
  ctx.fill(m.parks);
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.strokeStyle = RIVER;
  ctx.lineWidth = m.riverW;
  ctx.stroke(m.river);

  const built = fade(0.5, 0.85);
  const buildings = () => {
    if (built <= 0) return;
    ctx.globalAlpha = built;
    const outline = all || z > 1.1;
    ctx.strokeStyle = "rgba(80, 62, 44, .38)";
    ctx.lineWidth = 0.9 / z;
    ctx.lineJoin = "miter";
    for (const t of m.tiles) {
      if (t.box[0] > v.x1 || t.box[2] < v.x0 || t.box[1] > v.y1 || t.box[3] < v.y0) continue;
      for (const [colour, path] of t.colours) {
        ctx.fillStyle = colour;
        ctx.fill(path);
        if (outline) ctx.stroke(path);
      }
    }
    ctx.globalAlpha = 1;
    ctx.lineJoin = "round";
  };

  // pavements, then every road's edges, then their middles (so junctions join
  // up), the bigger ones on top
  const paved = fade(1, 1.6);
  if (paved > 0) {
    ctx.globalAlpha = paved;
    ctx.strokeStyle = PAVEMENT;
    for (const r of m.roads) for (const s of r.groups) {
      ctx.lineWidth = s.w + s.sw * 2;
      ctx.stroke(s.path);
    }
    ctx.globalAlpha = 1;
  }
  for (const r of m.roads) {
    const a = fade(r.from, r.to);
    if (a <= 0) continue;
    ctx.globalAlpha = a;
    for (const middle of [false, true]) {
      ctx.strokeStyle = middle ? r.fill : r.edge;
      for (const s of r.groups) {
        ctx.lineWidth = Math.max(s.w, r.min / z) + (middle ? 0 : 1.8 / z);
        ctx.stroke(s.path);
      }
    }
    ctx.globalAlpha = 1;
  }
  buildings();
}

// The whole city as one picture, a pixel per metre (for the minimap).
// (k < 1: smaller, k pixels a metre — on a phone; drawn into it stays in metres)
export function bakeCityMap(m, k = 1) {
  const c = document.createElement("canvas");
  c.width = k === 1 ? m.W : Math.ceil(m.W * k);
  c.height = k === 1 ? m.H : Math.ceil(m.H * k);
  const ctx = c.getContext("2d");
  if (k !== 1) ctx.setTransform(k, 0, 0, k, 0, 0);
  drawCityMap(ctx, m, { z: 1, x0: 0, y0: 0, x1: m.W, y1: m.H }, true);
  return c;
}

// ---------------------------------------------------------------- icons (24 × 24)
export const ICONS = {
  star: "M12 2.2l3 6.3 6.8.9-5 4.8 1.3 6.8L12 17.6 5.9 21l1.3-6.8-5-4.8 6.8-.9z",
  pin: "M12 1.8a7.2 7.2 0 0 0-7.2 7.2c0 5.3 7.2 13.2 7.2 13.2s7.2-7.9 7.2-13.2A7.2 7.2 0 0 0 12 1.8zm0 4.6a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2z",
  flag: "M5 2h2.2v20H5zM8.4 3.2h11.2l-3 4.4 3 4.4H8.4z",
  temple: "M12 1.8l2 3.2h4.2l-2.2 3H8L5.8 5H10zM7 9.2h10l3.2 4.2H3.8zM6 14.6h12V22h-4.4v-4.2h-3.2V22H6z",
  clock: "M12 2.5a9.5 9.5 0 1 0 0 19 9.5 9.5 0 0 0 0-19zM10.9 6.2h2.2v5.3l3.4 2-1.1 1.9-4.5-2.7z",
  wheel: "M12 1.8a10.2 10.2 0 1 0 0 20.4 10.2 10.2 0 0 0 0-20.4zm0 2.4a7.8 7.8 0 1 1 0 15.6 7.8 7.8 0 0 1 0-15.6zM11 5.4h2V11h5.6v2H13v5.6h-2V13H5.4v-2H11z",
  mountain: "M1.8 20.5L9 6.5l4 7.2 2.6-4.4 6.6 11.2z",
  plane: "M12 1.8c.9 0 1.6 1 1.6 2.2v5l7.6 4.7v2.2l-7.6-2.3v4.2l2.3 1.8v1.7L12 20.2l-3.9 1.1v-1.7l2.3-1.8v-4.2l-7.6 2.3v-2.2L10.4 9V4c0-1.2.7-2.2 1.6-2.2z",
  car: "M6.2 5.5h11.6l2.2 5.6 1.500 1.200v6.700h-3.300v-2H5.800v2H2.500v-6.700L4 11.100zM8 7.700l-1.300 3.300h10.600L16 7.700zM6 13.200a1.200 1.200 0 1 0 0 2.400 1.200 1.200 0 0 0 0-2.400zM18 13.200a1.200 1.200 0 1 0 0 2.400 1.200 1.200 0 0 0 0-2.400z",
  boat: "M11 2.5V14H4zM13 5.5l6 8.5h-6zM2.5 16h19l-2.8 5H5.3z",
  building: "M5 2.5h9.5v19H5zM16 9h4v12.5h-4zM7.2 5.2h1.9v2H7.200zM10.600 5.200h1.900v2h-1.900zM7.200 9.400h1.900v2H7.200zM10.600 9.400h1.900v2h-1.900zM7.200 13.600h1.900v2H7.200zM10.600 13.600h1.900v2h-1.900z",
  home: "M12 2.600l10 9h-3V21h-5v-6h-4v6H5v-9.400H2z",
  person: "M12 2.600a4.400 4.400 0 1 0 0 8.800 4.400 4.400 0 0 0 0-8.800zM3.600 21.400c0-4.900 3.500-8.400 8.400-8.400s8.400 3.500 8.400 8.400z",
  all: "M3 3h8v8H3zM13 3h8v8h-8zM3 13h8v8H3zM13 13h8v8h-8z",
  tent: "M12 3l10 18h-7l-3-6-3 6H2z",
  glove: "M7.5 21v-3.4C5 15.6 3.6 12.9 3.8 9.6 4.1 5.2 7.4 2.6 11.6 2.6c4.6 0 7.6 2.6 7.6 6.2 0 .9-.2 1.7-.5 2.4 1.2.3 1.9 1.2 1.9 2.4 0 1.9-1.6 3.3-3.8 3.6V21z",
  note: "M9 3.6l11.5-2.1v13.4a3.1 3.1 0 1 1-2.1-2.9V6.3l-7.3 1.4v9.4a3.1 3.1 0 1 1-2.1-2.9z",
  train: "M6.5 2.5h11A2.5 2.5 0 0 1 20 5v10.5a3 3 0 0 1-2.2 2.9l2 2.6h-2.6l-1.6-2.2H8.4L6.8 21H4.2l2-2.6A3 3 0 0 1 4 15.5V5a2.5 2.5 0 0 1 2.5-2.5zM6.6 5.4v5h10.8v-5zM8 13.2a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3zm8 0a1.5 1.5 0 1 0 0 3 1.5 1.5 0 0 0 0-3z",
};
export const iconSvg = (name) => `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill-rule="evenodd" d="${ICONS[name]}"/></svg>`;
const paths = {};
// A round marker at (x, y), with a white edge and a white icon.
export function drawMarker(ctx, x, y, r, colour, icon, text = "") {
  ctx.fillStyle = "rgba(20, 30, 40, .28)";
  ctx.beginPath();
  ctx.arc(x, y + 1.8, r + 2.4, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.beginPath();
  ctx.arc(x, y, r + 2, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  if (text) {
    ctx.font = `700 ${Math.round(r * 1.15)}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, x, y + 0.5);
    return;
  }
  const k = (r * 1.3) / 24;
  ctx.save();
  ctx.translate(x - 12 * k, y - 12 * k);
  ctx.scale(k, k);
  ctx.fill((paths[icon] ??= new Path2D(ICONS[icon])), "evenodd");
  ctx.restore();
}
// A map pin with its tip at (x, y).
export function drawPin(ctx, x, y, size, colour) {
  const k = size / 20.4;
  ctx.save();
  ctx.translate(x - 12 * k, y - 22.2 * k);
  ctx.scale(k, k);
  ctx.lineJoin = "round";
  ctx.lineWidth = 3.4;
  ctx.strokeStyle = "#fff";
  const p = (paths.pin ??= new Path2D(ICONS.pin));
  ctx.stroke(p);
  ctx.fillStyle = "#fff";
  ctx.fill(p);
  ctx.fillStyle = colour;
  ctx.fill(p, "evenodd");
  ctx.restore();
}
// You: an arrow pointing the way you face (angle clockwise from up), size in px.
export function drawYou(ctx, x, y, size, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.74, size * 0.8);
  ctx.lineTo(0, size * 0.4);
  ctx.lineTo(-size * 0.74, size * 0.8);
  ctx.closePath();
  ctx.lineJoin = "round";
  ctx.lineWidth = size * 0.42;
  ctx.strokeStyle = "#fff";
  ctx.stroke();
  ctx.fillStyle = "#1666e0";
  ctx.fill();
  ctx.restore();
}
// The two kinds of route: yours, and the mission's.
export const ROUTE = { own: { line: "#2374f2", edge: "#ffffff" }, mission: { line: "#f08c00", edge: "#fff6dc" } };
export const PIN = "#e4323b", STAR = "#e58a00";
