// academy/props.js — the furniture and fittings rooms list in props[].
//
// A prop entry: { type, at: [x, z] or [x, y, z], yaw, ...options }. Each kind
// has build(k, o, y) — its placeholder look, made in a frame at the prop's
// spot (repeated kinds are instanced templates: one draw call however many)
// — and solid(k, o, y), its collider, kept apart so that a real model can
// replace the look and keep the footprint: setPropModel(type, { url, scale,
// y, yaw }) (kit.js) and every room loads that GLB instead.
//
// Frames: a prop's +z is its back (wall-hung things: the wall), so it faces
// -z; yaw turns it. Wall props (torch, portrait, plaque, banner, shelfWall)
// are placed with at = a point on the wall's face and yaw = WALL_YAW[side].
import { PROP_MODELS } from "./kit.js";
import { fractalTree } from "../fractalTree.js";
import { wallBanner } from "./builders.js";
import { ORDERS } from "./state.js";
import * as ART from "./art.js";

const PI = Math.PI;
const WOOD = "#4a3323",
  DARK = "#2d1f15",
  IRON = "#2b2b2e",
  BRASS = "#a9853f",
  GOLD = "#c4a03c",
  WAX = "#eee4cb",
  LINEN = "#d8d1bf",
  PALE = "#a69d8c";
const FLAME = "#ff8a2a",
  CORE = "#ffe08a";

// a candle on its own (base at y = 0)
function candleParts(T, x, y, z, h = 0.22) {
  T.cyl(x, y, z, h, 0.055, WAX, { n: 7 });
  T.cyl(x, y + h, z, 0.1, 0.045, FLAME, { dTop: 0, n: 5, glow: true });
  T.cyl(x, y + h, z, 0.06, 0.025, CORE, { dTop: 0, n: 5, glow: true });
}
const at3 = (k, x, y, z) => {
  const [rx, rz] = k.toRoom(x, z);
  return [rx, y, rz];
};

export const PROPS = {
  // ---------------------------------------------------------- light
  // wall sconce: o.light: also a real (budgeted) light; o.pool = false: no painted glow
  torch: {
    build(k, o, y) {
      const t = k.template("torch", (T) => {
        T.box(-0.09, -0.28, -0.05, 0.09, 0.28, 0, IRON);
        T.box(-0.03, -0.12, -0.38, 0.03, -0.06, 0, IRON);
        T.cyl(0, -0.12, -0.4, 0.16, 0.16, IRON, { dBot: 0.07, n: 8 });
        T.cyl(0, -0.4, -0.4, 0.55, 0.065, "#5a3c22", { n: 6 });
        T.cyl(0, 0.13, -0.4, 0.13, 0.11, "#3a2a1a", { n: 7 });
        T.cyl(0, 0.24, -0.4, 0.45, 0.22, FLAME, { dTop: 0, n: 6, glow: true });
        T.cyl(0, 0.24, -0.4, 0.28, 0.12, CORE, { dTop: 0, n: 6, glow: true });
      });
      k.inst(t, 0, y, 0);
      if (o.pool !== false) {
        k.pool(0, y + 0.35, 0, 1.5, "#ff9a4a", "wall");
        k.pool(0, 0, -1.0, 1.6, "#ff8a3a", "up");
      }
      if (o.light)
        k.light({
          at: at3(k, 0, y + 0.45, -0.7),
          color: o.color || "#ff9b4f",
          intensity: o.intensity || 1.1,
          range: o.range || 14,
          flicker: 0.18,
        });
    },
  },
  candle: {
    build(k, o, y) {
      k.inst(
        k.template("candle", (T) => candleParts(T, 0, 0, 0)),
        0,
        y,
        0,
      );
    },
  },
  // three candles on a brass dish (tables, desks, mantels)
  candles: {
    build(k, o, y) {
      const t = k.template("candles", (T) => {
        T.cyl(0, 0, 0, 0.03, 0.34, BRASS, { n: 10 });
        candleParts(T, -0.08, 0.03, 0.03, 0.26);
        candleParts(T, 0.08, 0.03, 0.04, 0.18);
        candleParts(T, 0, 0.03, -0.08, 0.12);
      });
      k.inst(t, 0, y, 0);
    },
  },
  // a standing iron candelabrum (5 candles), with a pool of light round its foot
  candelabra: {
    build(k, o, y) {
      const t = k.template("candelabra", (T) => {
        for (let i = 0; i < 3; i++)
          T.box(-0.03, 0, -0.32, 0.03, 0.05, 0, IRON, {
            rot: [0, (i * 2 * PI) / 3, 0],
          });
        T.cyl(0, 0, 0, 1.55, 0.06, IRON, { n: 6 });
        T.box(-0.5, 1.5, -0.03, 0.5, 1.55, 0.03, IRON);
        T.box(-0.03, 1.5, -0.3, 0.03, 1.55, 0.3, IRON);
        for (const [x, z] of [
          [-0.5, 0],
          [0.5, 0],
          [0, -0.3],
          [0, 0.3],
          [0, 0],
        ]) {
          T.cyl(x, 1.55, z, 0.04, 0.12, IRON, { n: 8 });
          candleParts(T, x, 1.59, z, x === 0 && z === 0 ? 0.3 : 0.22);
        }
      });
      k.inst(t, 0, y, 0);
      k.pool(0, y, 0, 2.4, "#ffa050", "up");
      if (o.light)
        k.light({
          at: at3(k, 0, y + 2.0, 0),
          color: "#ffb060",
          intensity: o.intensity || 0.9,
          range: o.range || 12,
          flicker: 0.12,
        });
    },
    solid: (k, o, y) => k.solid(-0.25, y, -0.25, 0.25, y + 1.9, 0.25),
  },
  // a hanging iron ring of candles; o.chain: how far up its chain goes
  chandelier: {
    build(k, o, y) {
      const t = k.template("chandelier", (T) => {
        T.torus(0, 0, 0, 2.2, 0.08, IRON, { n: 20 });
        T.torus(0, 0.35, 0, 1.2, 0.06, IRON, { n: 16 });
        for (let i = 0; i < 4; i++)
          T.box(-1.1, -0.02, -0.025, 1.1, 0.03, 0.025, IRON, {
            rot: [0, (i * PI) / 4, 0],
          });
        for (let i = 0; i < 10; i++) {
          const a = (i / 10) * PI * 2;
          T.cyl(Math.cos(a) * 1.1, 0.03, Math.sin(a) * 1.1, 0.04, 0.12, IRON, {
            n: 6,
          });
          candleParts(T, Math.cos(a) * 1.1, 0.07, Math.sin(a) * 1.1, 0.24);
        }
      });
      k.inst(t, 0, y, 0, 0, o.scale || 1);
      if (o.chain)
        k.box(-0.03, y + 0.35, -0.03, 0.03, y + o.chain, 0.03, "iron");
      if (o.light)
        k.light({
          at: at3(k, 0, y - 0.3, 0),
          color: "#ffb26a",
          intensity: o.intensity || 1.2,
          range: o.range || 20,
          flicker: 0.08,
        });
    },
  },
  // a lantern hanging on a chain (o.chain: how far up it's hung from)
  hangingLantern: {
    build(k, o, y) {
      const t = k.template("hangingLantern", (T) => {
        T.box(-0.2, 0, -0.2, 0.2, 0.05, 0.2, IRON);
        T.box(-0.16, 0.05, -0.16, 0.16, 0.5, 0.16, "#ffc56a", { glow: true });
        for (const [x, z] of [
          [-0.18, -0.18],
          [0.18, -0.18],
          [-0.18, 0.18],
          [0.18, 0.18],
        ])
          T.box(x - 0.02, 0.05, z - 0.02, x + 0.02, 0.5, z + 0.02, IRON);
        T.cyl(0, 0.5, 0, 0.2, 0.46, IRON, { dTop: 0.06, n: 4 });
        T.torus(0, 0.74, 0, 0.1, 0.02, IRON, { n: 8 });
      });
      k.inst(t, 0, y, 0);
      if (o.chain)
        k.box(-0.015, y + 0.78, -0.015, 0.015, y + o.chain, 0.015, "iron");
      if (o.light)
        k.light({
          at: at3(k, 0, y + 0.25, 0),
          color: o.color || "#ffb56a",
          intensity: o.intensity || 0.8,
          range: o.range || 12,
          flicker: 0.1,
        });
    },
  },
  // an iron lamp-post with its lantern (parapets, the cloister)
  lanternPost: {
    build(k, o, y) {
      const t = k.template("lanternPost", (T) => {
        T.box(-0.12, 0, -0.12, 0.12, 0.15, 0.12, IRON);
        T.cyl(0, 0.15, 0, 2.1, 0.07, IRON, { n: 6 });
        T.box(-0.17, 2.25, -0.17, 0.17, 2.3, 0.17, IRON);
        T.box(-0.13, 2.3, -0.13, 0.13, 2.68, 0.13, "#ffc56a", { glow: true });
        T.cyl(0, 2.68, 0, 0.18, 0.4, IRON, { dTop: 0.05, n: 4 });
      });
      k.inst(t, 0, y, 0);
      if (o.light)
        k.light({
          at: at3(k, 0, y + 2.5, 0),
          color: "#ffb56a",
          intensity: o.intensity || 0.8,
          range: o.range || 14,
          flicker: 0.08,
        });
    },
    solid: (k, o, y) => k.solid(-0.12, y, -0.12, 0.12, y + 2.7, 0.12),
  },
  // ---------------------------------------------------------- furniture
  // a long trestle table along z (o.len, o.w)
  longTable: {
    build(k, o, y) {
      const L = o.len || 8,
        w = o.w || 1.1;
      k.box(-w / 2, y + 0.72, -L / 2, w / 2, y + 0.8, L / 2, "darkWood");
      const n = Math.max(2, Math.round(L / 2.6));
      for (let i = 0; i < n; i++) {
        const z = -L / 2 + 0.4 + ((L - 0.8) * i) / (n - 1);
        k.box(
          -w / 2 + 0.1,
          y,
          z - 0.06,
          w / 2 - 0.1,
          y + 0.08,
          z + 0.06,
          "darkWood",
        );
        k.box(-0.07, y, z - 0.07, 0.07, y + 0.72, z + 0.07, "darkWood");
      }
      k.box(
        -0.05,
        y + 0.3,
        -L / 2 + 0.4,
        0.05,
        y + 0.38,
        L / 2 - 0.4,
        "darkWood",
      );
    },
    solid: (k, o, y) =>
      k.solid(
        -(o.w || 1.1) / 2,
        y,
        -(o.len || 8) / 2,
        (o.w || 1.1) / 2,
        y + 0.8,
        (o.len || 8) / 2,
      ),
  },
  bench: {
    build(k, o, y) {
      const L = o.len || 8;
      k.box(-0.2, y + 0.42, -L / 2, 0.2, y + 0.48, L / 2, "timber");
      const n = Math.max(2, Math.round(L / 2.2));
      for (let i = 0; i < n; i++) {
        const z = -L / 2 + 0.3 + ((L - 0.6) * i) / (n - 1);
        k.box(-0.17, y, z - 0.04, 0.17, y + 0.42, z + 0.04, "timber");
      }
    },
    solid: (k, o, y) =>
      k.solid(-0.2, y, -(o.len || 8) / 2, 0.2, y + 0.48, (o.len || 8) / 2),
  },
  // a high-backed wooden settle (benches along walls; back at +z)
  settle: {
    build(k, o, y) {
      const L = o.len || 2.4;
      k.box(-L / 2, y + 0.42, -0.25, L / 2, y + 0.48, 0.2, "timber");
      k.box(-L / 2, y, 0.15, L / 2, y + 1.6, 0.22, "timber");
      for (const x of [-L / 2, L / 2])
        k.box(x - 0.05, y, -0.25, x + 0.05, y + 0.75, 0.2, "timber");
    },
    solid: (k, o, y) =>
      k.solid(-(o.len || 2.4) / 2, y, -0.25, (o.len || 2.4) / 2, y + 1.6, 0.22),
  },
  chair: {
    build(k, o, y) {
      const t = k.template("chair", (T) => {
        T.box(-0.24, 0.44, -0.22, 0.24, 0.49, 0.22, WOOD);
        for (const [x, z] of [
          [-0.2, -0.18],
          [0.2, -0.18],
          [-0.2, 0.18],
          [0.2, 0.18],
        ])
          T.box(x - 0.025, 0, z - 0.025, x + 0.025, 0.44, z + 0.025, WOOD);
        T.box(-0.22, 0.49, 0.17, 0.22, 1.05, 0.21, WOOD);
      });
      k.inst(t, 0, y, 0);
    },
    solid: (k, o, y) => k.solid(-0.25, y, -0.23, 0.25, y + 1.0, 0.23),
  },
  // the faculty's high-backed carved chair
  highChair: {
    build(k, o, y) {
      const t = k.template("highChair", (T) => {
        T.box(-0.32, 0.46, -0.28, 0.32, 0.54, 0.28, DARK);
        for (const [x, z] of [
          [-0.28, -0.24],
          [0.28, -0.24],
          [-0.28, 0.24],
          [0.28, 0.24],
        ])
          T.box(x - 0.04, 0, z - 0.04, x + 0.04, 0.46, z + 0.04, DARK);
        T.box(-0.32, 0.54, 0.22, 0.32, 1.9, 0.3, DARK);
        T.cyl(0, 1.9, 0.26, 0.25, 0.5, DARK, { dTop: 0, n: 4 });
        T.box(-0.36, 0.54, -0.28, -0.3, 0.82, 0.28, DARK);
        T.box(0.3, 0.54, -0.28, 0.36, 0.82, 0.28, DARK);
        T.box(-0.24, 0.55, -0.22, 0.24, 0.6, 0.2, "#5a1a1a");
        T.box(-0.08, 1.45, 0.2, 0.08, 1.61, 0.22, GOLD);
      });
      k.inst(t, 0, y, 0);
    },
    solid: (k, o, y) => k.solid(-0.36, y, -0.3, 0.36, y + 1.9, 0.3),
  },
  // an upholstered armchair (o.color: its cloth)
  armchair: {
    build(k, o, y) {
      const c = o.color || "#6b2a24";
      const t = k.template("armchair" + c, (T) => {
        T.box(-0.42, 0.1, -0.4, 0.42, 0.42, 0.4, c, { jitter: 0.1 });
        T.box(-0.36, 0.42, -0.36, 0.36, 0.52, 0.3, c);
        T.box(-0.42, 0.42, 0.26, 0.42, 1.1, 0.42, c, { jitter: 0.1 });
        T.box(-0.42, 0.42, -0.4, -0.3, 0.72, 0.3, c);
        T.box(0.3, 0.42, -0.4, 0.42, 0.72, 0.3, c);
        for (const [x, z] of [
          [-0.36, -0.34],
          [0.36, -0.34],
          [-0.36, 0.34],
          [0.36, 0.34],
        ])
          T.box(x - 0.04, 0, z - 0.04, x + 0.04, 0.1, z + 0.04, DARK);
      });
      k.inst(t, 0, y, 0);
    },
    solid: (k, o, y) => k.solid(-0.42, y, -0.4, 0.42, y + 1.1, 0.42),
  },
  table: {
    build(k, o, y) {
      const w = o.w || 1.4,
        d = o.d || 0.9,
        h = o.h || 0.78;
      const t = k.template(`table${w}x${d}x${h}`, (T) => {
        T.box(-w / 2, h - 0.06, -d / 2, w / 2, h, d / 2, WOOD);
        for (const [x, z] of [
          [-1, -1],
          [1, -1],
          [-1, 1],
          [1, 1],
        ])
          T.box(
            x * (w / 2 - 0.08) - 0.04,
            0,
            z * (d / 2 - 0.08) - 0.04,
            x * (w / 2 - 0.08) + 0.04,
            h - 0.06,
            z * (d / 2 - 0.08) + 0.04,
            WOOD,
          );
      });
      k.inst(t, 0, y, 0);
      if (o.candles) PROPS.candles.build(k, o, y + h);
    },
    solid: (k, o, y) =>
      k.solid(
        -(o.w || 1.4) / 2,
        y,
        -(o.d || 0.9) / 2,
        (o.w || 1.4) / 2,
        y + (o.h || 0.78),
        (o.d || 0.9) / 2,
      ),
  },
  // a reading desk: a sloped book-rest, an open book, a candle
  desk: {
    build(k, o, y) {
      const t = k.template("desk", (T) => {
        T.box(-0.8, 0.74, -0.4, 0.8, 0.8, 0.4, WOOD);
        for (const x of [-0.7, 0.7])
          T.box(x - 0.05, 0, -0.35, x + 0.05, 0.74, 0.35, WOOD);
        T.box(-0.7, 0.2, -0.05, 0.7, 0.26, 0.05, WOOD);
        T.box(-0.35, 0.82, -0.12, 0.35, 0.86, 0.25, WOOD, {
          rot: [-0.35, 0, 0],
        });
        T.box(-0.3, 0.9, -0.1, 0.3, 0.93, 0.18, "#e4d9bd", {
          rot: [-0.35, 0, 0],
        });
        T.box(-0.62, 0.8, 0.05, -0.38, 0.9, 0.3, "#5a2a1a");
      });
      k.inst(t, 0, y, 0);
      if (o.candle !== false)
        k.inst(
          k.template("candles", () => {}),
          0.55,
          y + 0.8,
          -0.15,
        );
    },
    solid: (k, o, y) => k.solid(-0.8, y, -0.4, 0.8, y + 0.85, 0.4),
  },
  lectern: {
    build(k, o, y) {
      const t = k.template("lectern", (T) => {
        T.box(-0.3, 0, -0.3, 0.3, 0.08, 0.3, DARK);
        T.cyl(0, 0.08, 0, 1.0, 0.14, DARK, { n: 6 });
        T.box(-0.32, 1.08, -0.25, 0.32, 1.13, 0.25, DARK, {
          rot: [-0.4, 0, 0],
        });
        T.box(-0.26, 1.16, -0.2, 0.26, 1.2, 0.2, "#e4d9bd", {
          rot: [-0.4, 0, 0],
        });
      });
      k.inst(t, 0, y, 0);
    },
    solid: (k, o, y) => k.solid(-0.32, y, -0.3, 0.32, y + 1.2, 0.3),
  },
  // shelving full of books; o.double: books both sides (free-standing stacks)
  bookshelf: {
    build(k, o, y) {
      const w = o.w || 2.4,
        h = o.h || 4.2,
        d = o.d || 0.45;
      const v = (o.seed || 0) % 3;
      const t = k.template(
        `shelf${w}x${h}x${d}${o.double ? "d" : ""}_${v}`,
        (T) => {
          const R = ART.rng(97 + v * 31);
          T.box(-w / 2, 0, -d / 2, -w / 2 + 0.06, h, d / 2, DARK);
          T.box(w / 2 - 0.06, 0, -d / 2, w / 2, h, d / 2, DARK);
          T.box(-w / 2, h - 0.08, -d / 2 - 0.05, w / 2, h, d / 2 + 0.05, DARK);
          T.box(-w / 2, 0, -0.02, w / 2, h, 0.02, DARK);
          const BOOK = [
            "#5a1f1a",
            "#2c3e2a",
            "#22324a",
            "#6b4a20",
            "#3d2a3f",
            "#7a6a4a",
            "#1f1f1f",
            "#8a3a22",
            "#405a5a",
          ];
          const rows = Math.floor((h - 0.2) / 0.46);
          for (let r = 0; r < rows; r++) {
            const y0 = 0.1 + r * 0.46;
            T.box(-w / 2, y0 - 0.04, -d / 2, w / 2, y0, d / 2, DARK);
            for (const side of o.double ? [-1, 1] : [-1]) {
              let x = -w / 2 + 0.08;
              while (x < w / 2 - 0.12) {
                const bw = 0.045 + R() * 0.06,
                  bh = 0.24 + R() * 0.14,
                  bd = 0.16 + R() * 0.05;
                if (R() < 0.06) {
                  x += bw * 2;
                  continue;
                } // a gap
                const z0 = side < 0 ? -d / 2 + 0.02 : 0.04,
                  z1 = side < 0 ? -0.04 : d / 2 - 0.02;
                const zc = side < 0 ? z1 - bd : z0;
                T.box(
                  x,
                  y0,
                  zc,
                  x + bw,
                  y0 + bh,
                  zc + bd,
                  BOOK[Math.floor(R() * BOOK.length)],
                  { jitter: 0.2 },
                );
                x += bw + 0.004;
              }
            }
          }
        },
      );
      k.inst(t, 0, y, 0);
    },
    solid: (k, o, y) =>
      k.solid(
        -(o.w || 2.4) / 2,
        y,
        -(o.d || 0.45) / 2,
        (o.w || 2.4) / 2,
        y + (o.h || 4.2),
        (o.d || 0.45) / 2,
      ),
  },
  // a short wall shelf of jars and bottles (the infirmary, the lounge)
  shelfWall: {
    build(k, o, y) {
      const w = o.w || 1.6;
      const t = k.template(`shelfWall${w}`, (T) => {
        const R = ART.rng(311);
        const GL = [
          "#3f6b4a",
          "#6b3f3f",
          "#3f4f6b",
          "#8a7a4a",
          "#5a3a6a",
          "#c8c0a8",
        ];
        for (const y0 of [0, 0.45]) {
          T.box(-w / 2, y0, -0.3, w / 2, y0 + 0.04, 0, DARK);
          let x = -w / 2 + 0.1;
          while (x < w / 2 - 0.1) {
            const r = 0.04 + R() * 0.04,
              h = 0.12 + R() * 0.18;
            T.cyl(
              x,
              y0 + 0.04,
              -0.15,
              h,
              2 * r,
              GL[Math.floor(R() * GL.length)],
              { n: 7 },
            );
            T.cyl(x, y0 + 0.04 + h, -0.15, 0.04, r * 0.7, "#8a6a4a", { n: 6 });
            x += 2 * r + 0.05 + R() * 0.08;
          }
        }
        for (const x of [-w / 2 + 0.1, w / 2 - 0.1])
          T.box(x - 0.02, -0.2, -0.28, x + 0.02, 0.02, 0, IRON);
      });
      k.inst(t, 0, y, 0);
    },
  },
  // a tall apothecary cabinet
  cabinet: {
    build(k, o, y) {
      const t = k.template("cabinet", (T) => {
        T.box(-0.6, 0, -0.25, 0.6, 2.2, 0.25, DARK);
        T.box(-0.56, 1.0, -0.27, 0.56, 2.1, -0.25, "#8fa6b0");
        for (let i = 0; i < 6; i++)
          T.box(
            -0.55 + (i % 3) * 0.37,
            0.1 + Math.floor(i / 3) * 0.42,
            -0.27,
            -0.2 + (i % 3) * 0.37,
            0.46 + Math.floor(i / 3) * 0.42,
            -0.25,
            WOOD,
          );
        for (let i = 0; i < 6; i++)
          T.sphere(
            -0.37 + (i % 3) * 0.37,
            0.28 + Math.floor(i / 3) * 0.42,
            -0.28,
            0.05,
            BRASS,
          );
      });
      k.inst(t, 0, y, 0);
    },
    solid: (k, o, y) => k.solid(-0.6, y, -0.25, 0.6, y + 2.2, 0.25),
  },
  bed: {
    build(k, o, y) {
      const c = o.color || "#7a6a52";
      const t = k.template("bed" + c, (T) => {
        T.box(-0.5, 0.25, -1.05, 0.5, 0.4, 1.05, DARK);
        for (const [x, z] of [
          [-0.46, -1.0],
          [0.46, -1.0],
          [-0.46, 1.0],
          [0.46, 1.0],
        ])
          T.box(x - 0.04, 0, z - 0.04, x + 0.04, 0.4, z + 0.04, DARK);
        T.box(-0.5, 0.4, 0.98, 0.5, 1.15, 1.06, DARK);
        T.box(-0.5, 0.4, -1.06, 0.5, 0.75, -0.98, DARK);
        T.box(-0.46, 0.4, -0.95, 0.46, 0.56, 0.95, LINEN);
        T.box(-0.32, 0.56, 0.6, 0.32, 0.68, 0.92, "#efe9dc");
        T.box(-0.48, 0.56, -0.96, 0.48, 0.62, 0.45, c, { jitter: 0.08 });
      });
      k.inst(t, 0, y, 0);
    },
    solid: (k, o, y) => k.solid(-0.52, y, -1.07, 0.52, y + 0.65, 1.07),
  },
  // a curtain hung from a rail along x (o.len, o.h, o.color; o.open: bunched to one end)
  curtain: {
    build(k, o, y) {
      const L = o.len || 2.2,
        h = o.h || 2.3,
        top = y + h + 0.1;
      k.box(-L / 2, top, -0.02, L / 2, top + 0.04, 0.02, "iron");
      const m = k.color(o.color || "#b9b2a0", { spec: 0.02 });
      const span = o.open ? L * 0.25 : L;
      const n = Math.max(3, Math.round(span / 0.18));
      for (let i = 0; i < n; i++) {
        const x0 = -L / 2 + (span * i) / n,
          x1 = -L / 2 + (span * (i + 1)) / n;
        const z0 = i % 2 ? 0.07 : -0.07,
          z1 = i % 2 ? -0.07 : 0.07;
        k.poly(
          [
            [x0, y + 0.15, z0],
            [x1, y + 0.15, z1],
            [x1, top, z1],
            [x0, top, z0],
          ],
          [(x0 + x1) / 2, y + 1, i % 2 ? -1 : 1],
          m,
        );
      }
    },
  },
  // a three-leaf folding screen
  screen: {
    build(k, o, y) {
      const t = k.template("screen", (T) => {
        for (let i = 0; i < 3; i++) {
          const a = (i - 1) * 0.5;
          const x = (i - 1) * 0.58;
          T.box(-0.28, 0.05, -0.02, 0.28, 1.75, 0.02, "#cfc6b0", {
            at: [x, 0.9, Math.abs(i - 1) * 0.14],
            rot: [0, a, 0],
          });
        }
      });
      k.inst(t, 0, y, 0);
    },
    solid: (k, o, y) => k.solid(-0.9, y, -0.1, 0.9, y + 1.8, 0.25),
  },
  // a glass-topped display case: o.items — "cup", "shield", "medal", "orb", "staff", "book"
  displayCase: {
    build(k, o, y) {
      const w = o.w || 1.6,
        d = o.d || 0.8,
        h = o.h || 1.9;
      k.box(-w / 2, y, -d / 2, w / 2, y + 0.9, d / 2, "darkWood");
      k.box(
        -w / 2 - 0.04,
        y + 0.9,
        -d / 2 - 0.04,
        w / 2 + 0.04,
        y + 0.95,
        d / 2 + 0.04,
        "brass",
      );
      k.box(-w / 2, y + h, -d / 2, w / 2, y + h + 0.05, d / 2, "darkWood");
      for (const [x, z] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ])
        k.box(
          (x * w) / 2 - 0.03,
          y + 0.95,
          (z * d) / 2 - 0.03,
          (x * w) / 2 + 0.03,
          y + h,
          (z * d) / 2 + 0.03,
          "brass",
        );
      const glass = k.color("#a8c4d4", { alpha: 0.16, spec: 0.9 });
      k.box(-w / 2, y + 0.95, -d / 2, w / 2, y + h, d / 2, glass);
      const items = o.items || ["cup"];
      items.forEach((it, i) => {
        const x = -w / 2 + ((i + 0.5) * w) / items.length;
        const tpl = TROPHY[it] ? TROPHY[it](k, o.order) : null;
        if (tpl) k.inst(tpl, x, y + 0.95, 0);
      });
    },
    solid: (k, o, y) =>
      k.solid(
        -(o.w || 1.6) / 2,
        y,
        -(o.d || 0.8) / 2,
        (o.w || 1.6) / 2,
        y + (o.h || 1.9),
        (o.d || 0.8) / 2,
      ),
  },
  // a robed figure in pale stone on a plinth (o.h: its height; o.pose: "staff" | "book" | "raised")
  statue: {
    build(k, o, y) {
      const H = o.h || 2.4,
        pose = o.pose || "staff";
      k.box(-0.65, y, -0.65, 0.65, y + 0.9, 0.65, "paleStone");
      k.box(-0.75, y + 0.9, -0.75, 0.75, y + 1.0, 0.75, "paleStone");
      const t = k.template("statue_" + pose, (T) => {
        const S = "#b3aa98";
        T.cyl(0, 0, 0, 1.45, 0.55, S, { dTop: 0.42, dBot: 0.9, n: 12 });
        T.cyl(0, 1.45, 0, 0.35, 0.5, S, { dTop: 0.32, n: 10 });
        T.sphere(0, 1.96, 0, 0.3, S, { seg: 8 });
        T.sphere(0, 2.0, 0.04, 0.36, S, { seg: 8, slice: 0.55 });
        T.cyl(-0.3, 1.15, 0, 0.55, 0.16, S, { rot: [0, 0, 0.25], n: 6 });
        if (pose === "staff") {
          T.cyl(0.38, 1.15, -0.15, 0.5, 0.16, S, {
            rot: [-0.9, 0, -0.2],
            n: 6,
          });
          T.cyl(0.45, 0, -0.35, 2.4, 0.07, S, { n: 6 });
          T.sphere(0.45, 2.42, -0.35, 0.18, S);
        } else if (pose === "book") {
          T.cyl(0.25, 1.1, -0.2, 0.5, 0.16, S, { rot: [-1.2, 0, 0.3], n: 6 });
          T.box(-0.1, 1.15, -0.45, 0.35, 1.2, -0.15, S, { rot: [0.3, 0, 0] });
        } else {
          T.cyl(0.35, 1.55, -0.1, 0.65, 0.15, S, { rot: [0.3, 0, -0.5], n: 6 });
          T.sphere(0.6, 2.15, -0.2, 0.2, S);
        }
      });
      k.inst(t, 0, y + 1.0, 0, 0, H / 2.4);
    },
    solid: (k, o, y) =>
      k.solid(-0.75, y, -0.75, 0.75, y + 1.0 + (o.h || 2.4), 0.75),
  },
  // ---------------------------------------------------------- on the walls
  banner: {
    build(k, o, y) {
      wallBanner(
        k,
        o.order || o.house,
        0,
        y || 6,
        -0.06,
        o.w || 1.6,
        o.h || 4.2,
      );
    },
  },
  // a house's crest (o.house), a painted shield on the wall, centred at y
  crest: {
    build(k, o, y) {
      const w = o.w || 1.1,
        h = o.h || 1.3;
      k.atlasQuad(
        "crests",
        ART.crest(o.house),
        (m, uv) => k.quad(0, y || 3, -0.05, w, h, m, uv),
        { cols: 4, cell: 256, alpha: true, spec: 0.3 },
      );
    },
  },
  // a painting in a gilt frame (o.seed picks the sitter; o.w, o.h)
  portrait: {
    build(k, o, y) {
      const w = o.w || 1.0,
        h = o.h || 1.3,
        cy = y || 2.4;
      const f = 0.1;
      k.box(
        -w / 2 - f,
        cy - h / 2 - f,
        -0.08,
        w / 2 + f,
        cy - h / 2,
        0,
        "gold",
      );
      k.box(
        -w / 2 - f,
        cy + h / 2,
        -0.08,
        w / 2 + f,
        cy + h / 2 + f,
        0,
        "gold",
      );
      k.box(-w / 2 - f, cy - h / 2, -0.08, -w / 2, cy + h / 2, 0, "gold");
      k.box(w / 2, cy - h / 2, -0.08, w / 2 + f, cy + h / 2, 0, "gold");
      k.atlasQuad(
        "portraits",
        ART.portrait(1000 + (o.seed || 0)),
        (m, uv) => k.quad(0, cy, -0.03, w, h, m, uv),
        { cols: 4, cell: 192, cellH: 256 },
      );
    },
  },
  // a brass plaque (o.lines: text; the first line is the title)
  plaque: {
    build(k, o, y) {
      const w = o.w || 0.9,
        h = o.h || 0.45,
        cy = y || 1.6;
      k.box(
        -w / 2 - 0.03,
        cy - h / 2 - 0.03,
        -0.03,
        w / 2 + 0.03,
        cy + h / 2 + 0.03,
        0,
        "darkWood",
      );
      k.atlasQuad(
        "plaques",
        ART.plaque(o.lines || ["Hogwarts"]),
        (m, uv) => k.quad(0, cy, -0.04, w, h, m, uv),
        { cols: 2, cell: 512, cellH: 256, spec: 0.5 },
      );
    },
  },
  // ---------------------------------------------------------- floor
  rug: {
    build(k, o, y) {
      const w = o.w || 3,
        d = o.d || 4.5;
      const m = k.paintMat(
        `rug${o.field}${o.border}`,
        ART.rug(o.field || "#5a1f1f", o.border || "#c99a3d"),
        { size: 256 },
      );
      k.flat(-w / 2, -d / 2, w / 2, d / 2, y + 0.015, m);
    },
  },
  pottedPlant: {
    build(k, o, y) {
      const t = k.template("pottedPlant", (T) => {
        T.cyl(0, 0, 0, 0.45, 0.5, "#8a4a2a", { dBot: 0.36, n: 10 });
        T.cyl(0, 0.42, 0, 0.04, 0.46, "#3e2f22", { n: 10 });
        for (const [x, yy, z, d] of [
          [0, 0.8, 0, 0.6],
          [0.18, 0.65, 0.1, 0.42],
          [-0.16, 0.7, -0.08, 0.45],
          [0.05, 1.05, -0.05, 0.38],
        ])
          T.sphere(x, yy, z, d, "#3d5e2a", { jitter: 0.3 });
      });
      k.inst(t, 0, y, 0, o.yaw2 || 0, o.scale || 1);
    },
    solid: (k, o, y) => k.solid(-0.25, y, -0.25, 0.25, y + 0.5, 0.25),
  },
  tree: {
    build(k, o, y) {
      const t = k.template("tree", (T) => {
        // (four at most in a room, seen from right underneath: a split more
        // than the city's trees)
        const t = fractalTree({ seed: 61, height: 5.3, width: 4.4, trunk: 2.1, girth: 0.38, forks: [3, 3, 3], spread: 0.7, lift: 0.15, leaf: 0.55, sides: 8 });
        T.mesh(t.wood, "#4a3626");
        T.mesh(t.leaves[0], "#3a5a2a", { jitter: 0.3 });
        T.mesh(t.leaves[1], "#456a31", { jitter: 0.3 });
      });
      k.inst(t, 0, y, 0, o.spin || 0, o.scale || 1);
    },
    solid: (k, o, y) => k.solid(-0.22, y, -0.22, 0.22, y + 3, 0.22),
  },
  hedge: {
    build(k, o, y) {
      const L = o.len || 4,
        h = o.h || 0.9,
        w = o.w || 0.7;
      k.box(-L / 2, y, -w / 2, L / 2, y + h, w / 2, "hedge");
    },
    solid: (k, o, y) =>
      k.solid(
        -(o.len || 4) / 2,
        y,
        -(o.w || 0.7) / 2,
        (o.len || 4) / 2,
        y + (o.h || 0.9),
        (o.w || 0.7) / 2,
      ),
  },
  barrel: {
    build(k, o, y) {
      const t = k.template("barrel", (T) => {
        T.cyl(0, 0, 0, 0.45, 0.62, WOOD, { dBot: 0.55, n: 12 });
        T.cyl(0, 0.45, 0, 0.45, 0.62, WOOD, { dTop: 0.55, n: 12 });
        for (const yy of [0.12, 0.45, 0.78])
          T.cyl(0, yy, 0, 0.05, yy === 0.45 ? 0.64 : 0.6, IRON, { n: 12 });
      });
      k.inst(t, 0, y, 0);
    },
    solid: (k, o, y) => k.solid(-0.31, y, -0.31, 0.31, y + 0.9, 0.31),
  },
  crate: {
    build(k, o, y) {
      const t = k.template("crate", (T) => {
        T.box(-0.4, 0, -0.4, 0.4, 0.7, 0.4, "#6a4e32", { jitter: 0.15 });
        T.box(-0.42, 0.05, -0.42, 0.42, 0.12, 0.42, "#4a3424");
        T.box(-0.42, 0.58, -0.42, 0.42, 0.65, 0.42, "#4a3424");
      });
      k.inst(t, 0, y, 0);
    },
    solid: (k, o, y) => k.solid(-0.42, y, -0.42, 0.42, y + 0.7, 0.42),
  },
  // a small pile of books
  books: {
    build(k, o, y) {
      const t = k.template("books", (T) => {
        T.box(-0.16, 0, -0.12, 0.16, 0.05, 0.12, "#5a1f1a");
        T.box(-0.14, 0.05, -0.11, 0.15, 0.09, 0.1, "#22324a", {
          rot: [0, 0.2, 0],
        });
        T.box(-0.13, 0.09, -0.1, 0.13, 0.14, 0.1, "#6b4a20", {
          rot: [0, -0.15, 0],
        });
      });
      k.inst(t, 0, y, 0);
    },
  },
  // a brass armillary sphere on a stand (the lounge)
  armillary: {
    build(k, o, y) {
      const t = k.template("armillary", (T) => {
        T.cyl(0, 0, 0, 0.9, 0.12, DARK, { n: 6 });
        T.cyl(0, 0, 0, 0.06, 0.5, DARK, { n: 10 });
        T.torus(0, 1.25, 0, 0.7, 0.025, BRASS, { n: 24 });
        T.torus(0, 1.25, 0, 0.7, 0.025, BRASS, { n: 24, rot: [PI / 2, 0, 0] });
        T.torus(0, 1.25, 0, 0.62, 0.02, BRASS, {
          n: 24,
          rot: [0.4, 0, PI / 2],
        });
        T.sphere(0, 1.25, 0, 0.16, "#3f6b8a");
        T.cyl(0, 0.9, 0, 0.7, 0.03, BRASS, { n: 6 });
      });
      k.inst(t, 0, y, 0);
    },
    solid: (k, o, y) => k.solid(-0.4, y, -0.4, 0.4, y + 1.6, 0.4),
  },
};

// ---------------------------------------------------------------- trophies (for display cases)
const TROPHY = {
  cup: (k) =>
    k.template("cup", (T) => {
      T.cyl(0, 0, 0, 0.05, 0.22, GOLD, { n: 12 });
      T.cyl(0, 0.05, 0, 0.18, 0.05, GOLD, { n: 8 });
      T.cyl(0, 0.23, 0, 0.22, 0.25, GOLD, { dBot: 0.08, n: 14 });
      T.torus(-0.14, 0.34, 0, 0.12, 0.02, GOLD, { rot: [PI / 2, 0, 0], n: 10 });
      T.torus(0.14, 0.34, 0, 0.12, 0.02, GOLD, { rot: [PI / 2, 0, 0], n: 10 });
    }),
  shield: (k, order) => {
    const O = ORDERS[order] || ORDERS.emberhold;
    return k.template("shield" + O.id, (T) => {
      T.box(-0.03, 0, -0.03, 0.03, 0.12, 0.03, DARK);
      T.box(-0.2, 0.12, -0.02, 0.2, 0.55, 0.02, O.primary);
      T.box(-0.22, 0.12, -0.025, 0.22, 0.16, 0.025, O.secondary);
      T.box(-0.03, 0.16, -0.03, 0.03, 0.55, 0.03, O.secondary);
    });
  },
  medal: (k) =>
    k.template("medal", (T) => {
      T.box(-0.12, 0, -0.1, 0.12, 0.03, 0.1, "#3a1a1a");
      T.cyl(0, 0.03, 0, 0.02, 0.14, GOLD, { n: 12 });
      T.box(-0.03, 0.03, -0.09, 0.03, 0.04, 0.0, "#7a1a1a");
    }),
  orb: (k) =>
    k.template("orb", (T) => {
      T.cyl(0, 0, 0, 0.08, 0.16, BRASS, { n: 8 });
      T.sphere(0, 0.18, 0, 0.2, "#6fb8d8", { seg: 10 });
    }),
  staff: (k) =>
    k.template("staffTrophy", (T) => {
      T.box(-0.3, 0, -0.05, 0.3, 0.06, 0.05, DARK);
      T.cyl(0, 0.06, 0, 0.04, 0.6, DARK, { rot: [0, 0, PI / 2], center: true });
      T.sphere(0.32, 0.1, 0, 0.08, "#8fd0e8");
    }),
  book: (k) =>
    k.template("trophyBook", (T) => {
      T.box(-0.14, 0, -0.1, 0.14, 0.06, 0.1, "#5a1f1a");
      T.box(-0.13, 0.06, -0.09, 0.13, 0.065, 0.09, GOLD);
    }),
};

// ---------------------------------------------------------------- placing
export function placeProp(k, p) {
  const P = PROPS[p.type];
  if (!P) {
    console.warn(`academy/${k.id}: no prop type "${p.type}"`);
    return;
  }
  const [x, y, z] = p.at.length === 2 ? [p.at[0], 0, p.at[1]] : p.at;
  // (its place spreads with the room; the prop itself keeps its real size)
  k.at(x, z, p.yaw || 0, () =>
    k.unscaled(() => {
      const model = PROP_MODELS.get(p.type);
      if (model) loadModel(k, p.type, model, y);
      else P.build(k, p, y);
      if (P.solid && p.solid !== false) P.solid(k, p, y);
    }),
  );
}

// A GLB stand-in for a prop kind (setPropModel): loaded once per room, then
// instanced at every spot. Loading is asynchronous: the room shows without
// it for a moment. Everything it makes is the room's (k.adopt) and goes with it.
function loadModel(k, type, spec, y) {
  const [x, z] = k.real(0, 0);
  const yaw = k.yaw + (spec.yaw || 0);
  const models = (k._models ||= new Map());
  if (!models.has(type))
    models.set(
      type,
      k.adopt(async () => {
        const { importGlb } = await import("../hero.js");
        const res = await importGlb(spec.url, BABYLON.Engine.LastCreatedScene);
        if (!res) throw new Error(`${spec.url}: not found`);
        const root = res.meshes[0];
        root.setEnabled(false);
        return root;
      }),
    );
  models
    .get(type)
    .then((root) => {
      if (!root || k.disposed) return;
      // (placed by a parent node: the importer's own root keeps its handedness flip)
      const node = new BABYLON.TransformNode(
        `${k.tag}_${type}`,
        root.getScene(),
      );
      const copy = root.instantiateHierarchy(
        node,
        undefined,
        (src, c) => (c.name = src.name + "_" + type),
      );
      copy.setEnabled(true);
      node.position.set(x, y + (spec.y || 0), z);
      node.rotation.y = yaw;
      node.scaling.setAll(spec.scale || 1);
      k.own(node);
    })
    .catch((e) =>
      console.warn(`academy/${k.id}: model for "${type}" failed —`, e.message),
    );
}
