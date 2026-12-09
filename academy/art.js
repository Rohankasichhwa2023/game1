// academy/art.js — canvas painters for the academy's placeholder textures:
// ashlar walls, flagstones, floorboards, timber, plaster, the four Orders'
// sigils and banners, the four houses' emblems and crests, portraits,
// brass plaques, rugs, star charts, a trade map. Each takes a 2D
// context and its size; kit.js turns them into textures (made per room,
// disposed with it). Swap any of them for real texture files later by
// giving kit.js a material override (see setMaterialOverride there).
import { colorsOf } from "./state.js";

// a small seeded RNG per painting, so the same room always looks the same
export function rng(seed) {
  let a = seed >>> 0 || 1;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shade = (hex, k) => {
  const n = parseInt(hex.slice(1), 16);
  const f = (c) => Math.max(0, Math.min(255, Math.round(c * k)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
};
function speckle(ctx, w, h, R, n, a) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = R() < 0.5 ? `rgba(0,0,0,${a * R()})` : `rgba(255,255,255,${a * 0.6 * R()})`;
    ctx.fillRect(R() * w, R() * h, 1 + R() * 2, 1 + R() * 2);
  }
}

// Coursed stone blocks (a tile is 4 courses of 2-3 blocks; set the material's
// tiling so a course is ~0.6 m).
export function ashlar(base = "#7d756a", mortar = "#3b3631", seed = 11) {
  return (ctx, w, h) => {
    const R = rng(seed);
    ctx.fillStyle = mortar;
    ctx.fillRect(0, 0, w, h);
    const rows = 4,
      rh = h / rows,
      g = Math.max(2, w / 128);
    for (let r = 0; r < rows; r++) {
      let x = r % 2 ? -w * 0.22 : 0;
      while (x < w) {
        const bw = w * (0.28 + R() * 0.2);
        const k = 0.82 + R() * 0.3;
        ctx.fillStyle = shade(base, k);
        ctx.fillRect(x + g, r * rh + g, bw - 2 * g, rh - 2 * g);
        if (x + bw > w) {
          ctx.fillRect(x + g - w, r * rh + g, bw - 2 * g, rh - 2 * g); // (wraps round)
        }
        // a lighter top edge, a darker bottom: the blocks read as carved
        ctx.fillStyle = "rgba(255,255,255,0.06)";
        ctx.fillRect(x + g, r * rh + g, bw - 2 * g, g * 1.5);
        ctx.fillStyle = "rgba(0,0,0,0.12)";
        ctx.fillRect(x + g, (r + 1) * rh - g * 2.5, bw - 2 * g, g * 1.5);
        x += bw;
      }
    }
    speckle(ctx, w, h, R, w * 6, 0.18);
  };
}
// Big irregular floor slabs.
export function flagstones(base = "#6b655d", joint = "#2e2a26", seed = 23) {
  return (ctx, w, h) => {
    const R = rng(seed);
    ctx.fillStyle = joint;
    ctx.fillRect(0, 0, w, h);
    const g = Math.max(2, w / 160),
      rows = 3;
    for (let r = 0; r < rows; r++) {
      let x = R() * -w * 0.3;
      const y0 = (r * h) / rows,
        rh = h / rows;
      while (x < w) {
        const bw = w * (0.25 + R() * 0.25);
        ctx.fillStyle = shade(base, 0.8 + R() * 0.32);
        ctx.fillRect(x + g, y0 + g, bw - 2 * g, rh - 2 * g);
        if (x + bw > w) ctx.fillRect(x + g - w, y0 + g, bw - 2 * g, rh - 2 * g);
        if (x < 0) ctx.fillRect(x + g + w, y0 + g, bw - 2 * g, rh - 2 * g);
        x += bw;
      }
    }
    speckle(ctx, w, h, R, w * 8, 0.2);
    // worn, darker middle of each tile: footfall
    const gr = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w * 0.7);
    gr.addColorStop(0, "rgba(0,0,0,0.0)");
    gr.addColorStop(1, "rgba(0,0,0,0.08)");
    ctx.fillStyle = gr;
    ctx.fillRect(0, 0, w, h);
  };
}
// Floorboards running along u.
export function planks(base = "#6a4a30", seed = 31) {
  return (ctx, w, h) => {
    const R = rng(seed);
    const n = 6,
      ph = h / n;
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = shade(base, 0.8 + R() * 0.35);
      ctx.fillRect(0, i * ph, w, ph);
      ctx.strokeStyle = "rgba(0,0,0,0.12)";
      ctx.lineWidth = 1;
      for (let k = 0; k < 7; k++) {
        const y = i * ph + R() * ph;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(w * 0.3, y + R() * 4 - 2, w * 0.6, y + R() * 4 - 2, w, y);
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.fillRect(0, i * ph, w, Math.max(1, h / 256));
      const cut = R() * w;
      ctx.fillRect(cut, i * ph, Math.max(1, w / 256), ph);
    }
  };
}
// End-on timber grain for furniture, beams and doors.
export function timber(base = "#4a3323", seed = 41) {
  return (ctx, w, h) => {
    const R = rng(seed);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 70; i++) {
      ctx.strokeStyle = R() < 0.5 ? "rgba(0,0,0,0.13)" : "rgba(255,220,180,0.05)";
      ctx.lineWidth = 1 + R() * 2;
      const y = R() * h;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.bezierCurveTo(w * 0.33, y + (R() - 0.5) * 10, w * 0.66, y + (R() - 0.5) * 10, w, y);
      ctx.stroke();
    }
  };
}
export function plaster(base = "#c9bba0", seed = 53) {
  return (ctx, w, h) => {
    const R = rng(seed);
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      const x = R() * w,
        y = R() * h,
        r = 10 + R() * w * 0.2;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const a = 0.05 * R();
      g.addColorStop(0, R() < 0.5 ? `rgba(0,0,0,${a})` : `rgba(255,255,255,${a})`);
      g.addColorStop(1, "rgba(0,0,0,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
    }
    speckle(ctx, w, h, R, w * 3, 0.1);
  };
}
// Soft radial light pool (white; tinted by the material), alpha in the texture.
export function lightPool(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.35, "rgba(255,255,255,0.45)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);
}
// A soft vertical shaft (bright at the top, fading down and at the sides).
export function shaft(ctx, w, h) {
  ctx.clearRect(0, 0, w, h);
  for (let x = 0; x < w; x++) {
    const s = Math.sin((x / (w - 1)) * Math.PI);
    const g = ctx.createLinearGradient(0, 0, 0, h);
    g.addColorStop(0, `rgba(255,255,255,${0.9 * s * s})`);
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 1, h);
  }
}

// ---------------------------------------------------------------- the Orders' sigils
// Original marks: Emberhold a three-tongued flame, Tidewatch three stacked
// crests, Galecrest a triple swirl, Stonereach a twin peak over a root.
export function sigil(ctx, kind, cx, cy, r, color, line = "rgba(0,0,0,0.35)") {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  if (kind === "flame") {
    const tongue = (dx, s) => {
      ctx.beginPath();
      ctx.moveTo(dx, r * 0.95);
      ctx.bezierCurveTo(dx - r * 0.55 * s, r * 0.4, dx - r * 0.1 * s, -r * 0.2, dx + r * 0.05 * s, -r * s);
      ctx.bezierCurveTo(dx + r * 0.45 * s, -r * 0.3, dx + r * 0.5 * s, r * 0.45, dx, r * 0.95);
      ctx.fill();
    };
    tongue(0, 1);
    tongue(-r * 0.45, 0.62);
    tongue(r * 0.45, 0.62);
    ctx.fillStyle = line;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.55, r * 0.18, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();
  } else if (kind === "wave") {
    ctx.lineWidth = r * 0.16;
    for (let i = 0; i < 3; i++) {
      const y = -r * 0.55 + i * r * 0.55;
      ctx.beginPath();
      ctx.moveTo(-r, y + r * 0.15);
      ctx.bezierCurveTo(-r * 0.5, y - r * 0.35, -r * 0.05, y - r * 0.35, r * 0.15, y);
      ctx.bezierCurveTo(r * 0.3, y + r * 0.25, r * 0.65, y + r * 0.2, r * 0.6, y - r * 0.05);
      ctx.bezierCurveTo(r * 0.55, y - r * 0.3, r * 0.85, y - r * 0.25, r, y);
      ctx.stroke();
    }
  } else if (kind === "wind") {
    ctx.lineWidth = r * 0.13;
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.rotate((i * Math.PI * 2) / 3);
      ctx.beginPath();
      for (let t = 0; t <= 1.001; t += 0.04) {
        const a = t * Math.PI * 1.6,
          rad = r * (0.12 + 0.82 * t);
        const x = Math.cos(a) * rad,
          y = Math.sin(a) * rad;
        if (t === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
      ctx.restore();
    }
  } else {
    // mountain: two peaks, a snow line, a root below
    ctx.beginPath();
    ctx.moveTo(-r, r * 0.35);
    ctx.lineTo(-r * 0.35, -r * 0.75);
    ctx.lineTo(0, -r * 0.2);
    ctx.lineTo(r * 0.35, -r * 0.95);
    ctx.lineTo(r, r * 0.35);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = line;
    ctx.beginPath();
    ctx.moveTo(r * 0.35, -r * 0.95);
    ctx.lineTo(r * 0.55, -r * 0.55);
    ctx.lineTo(r * 0.35, -r * 0.62);
    ctx.lineTo(r * 0.17, -r * 0.55);
    ctx.closePath();
    ctx.fill();
    ctx.lineWidth = r * 0.1;
    ctx.beginPath();
    ctx.moveTo(0, r * 0.35);
    ctx.lineTo(0, r * 0.75);
    ctx.moveTo(0, r * 0.6);
    ctx.lineTo(-r * 0.35, r * 0.95);
    ctx.moveTo(0, r * 0.6);
    ctx.lineTo(r * 0.35, r * 0.95);
    ctx.stroke();
  }
  ctx.restore();
}
// A hanging banner: the Order's field, a border, the sigil, a pointed foot
// (cut out: the texture has alpha).
export function banner(id) {
  const O = colorsOf(id);
  return (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const foot = h * 0.12;
    const outline = () => {
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(w, 0);
      ctx.lineTo(w, h - foot);
      ctx.lineTo(w / 2, h);
      ctx.lineTo(0, h - foot);
      ctx.closePath();
    };
    outline();
    ctx.fillStyle = O.primary;
    ctx.fill();
    ctx.save();
    outline();
    ctx.clip();
    ctx.lineWidth = w * 0.1;
    ctx.strokeStyle = O.secondary;
    outline();
    ctx.stroke();
    // cloth folds
    for (let i = 0; i < 6; i++) {
      const x = (i + 0.5) * (w / 6);
      const g = ctx.createLinearGradient(x - w / 12, 0, x + w / 12, 0);
      g.addColorStop(0, "rgba(0,0,0,0.12)");
      g.addColorStop(0.5, "rgba(255,255,255,0.05)");
      g.addColorStop(1, "rgba(0,0,0,0.12)");
      ctx.fillStyle = g;
      ctx.fillRect(x - w / 12, 0, w / 6, h);
    }
    ctx.restore();
    if (O.emblem) {
      emblem(ctx, O.emblem, w / 2, h * 0.42, w * 0.34, O.secondary, "rgba(0,0,0,0.45)", O.accent);
      ctx.fillStyle = O.accent;
      ctx.fillRect(w * 0.18, h * 0.72, w * 0.64, h * 0.018);
    } else sigil(ctx, O.sigil, w / 2, h * 0.42, w * 0.3, O.secondary);
  };
}

// ---------------------------------------------------------------- the houses' emblems
// Plain silhouettes from a few ellipses, polygons and curves, in a ±1 box
// scaled to r round (cx, cy): the Gryffinmarch hound (sitting, alert), the
// Hufflemere otter (upright, a pebble in its paws), the Ravenglass heron (on
// one leg among the reeds), the Slytheger fox (sitting, its brush round its
// feet). `eye` marks the eye; `tip` (if given) the fox's tail tip.
export function emblem(ctx, kind, cx, cy, r, color, eye = "rgba(0,0,0,0.5)", tip = null) {
  const TAU = Math.PI * 2;
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(r, r);
  ctx.fillStyle = color;
  ctx.strokeStyle = color;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const poly = (pts) => {
    ctx.beginPath();
    ctx.moveTo(pts[0][0], pts[0][1]);
    for (const p of pts.slice(1)) ctx.lineTo(p[0], p[1]);
    ctx.closePath();
    ctx.fill();
  };
  const ell = (x, y, rx, ry, rot = 0) => {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rot, 0, TAU);
    ctx.fill();
  };
  // a stroked cubic: a start point, then control, control, end
  const curve = (w, a, b, c, d) => {
    ctx.lineWidth = w;
    ctx.beginPath();
    ctx.moveTo(a[0], a[1]);
    ctx.bezierCurveTo(b[0], b[1], c[0], c[1], d[0], d[1]);
    ctx.stroke();
  };
  const dot = (x, y, rr = 0.035) => {
    ctx.fillStyle = eye;
    ell(x, y, rr, rr * 0.85);
    ctx.fillStyle = color;
  };
  if (kind === "hound") {
    ell(-0.3, 0.42, 0.38, 0.44, -0.25); // haunch
    poly([[-0.55, 0.55], [-0.2, -0.05], [0.12, -0.25], [0.4, -0.05], [0.38, 0.55], [0.05, 0.85], [-0.45, 0.88]]);
    poly([[0.1, -0.2], [0.22, -0.58], [0.5, -0.5], [0.42, -0.02]]); // neck
    ell(0.36, -0.6, 0.2, 0.15, 0.15); // head
    poly([[0.42, -0.7], [0.86, -0.57], [0.86, -0.47], [0.46, -0.44]]); // muzzle
    poly([[0.2, -0.68], [0.32, -0.62], [0.25, -0.3], [0.12, -0.36]]); // ear
    ctx.fillRect(0.16, 0.1, 0.11, 0.86); // forelegs
    ctx.fillRect(0.31, 0.05, 0.11, 0.91);
    ell(0.28, 0.95, 0.14, 0.05);
    ell(0.45, 0.95, 0.12, 0.05);
    ell(-0.2, 0.92, 0.3, 0.07); // hind foot
    curve(0.08, [-0.62, 0.6], [-0.95, 0.5], [-0.95, 0.0], [-0.72, -0.2]); // tail
    dot(0.44, -0.64);
  } else if (kind === "otter") {
    ell(-0.02, 0.28, 0.3, 0.56, 0.12); // body
    ell(0.1, -0.42, 0.22, 0.19, 0.1); // head
    ell(0.3, -0.36, 0.12, 0.09); // muzzle
    ell(-0.05, -0.58, 0.06, 0.05); // ears
    ell(0.17, -0.6, 0.06, 0.05);
    poly([[-0.2, 0.66], [-0.95, 0.9], [-0.9, 0.97], [-0.05, 0.88]]); // tail
    ell(-0.05, 0.88, 0.22, 0.08); // feet
    ell(0.2, 0.88, 0.14, 0.06);
    ell(0.25, 0.02, 0.13, 0.08, -0.5); // forepaws, clasped
    dot(0.38, 0.05, 0.09); // the pebble
    dot(0.18, -0.47);
    ctx.strokeStyle = eye;
    for (const dy of [-0.05, 0.03]) curve(0.015, [0.36, -0.35], [0.45, -0.35 + dy], [0.52, -0.34 + dy], [0.6, -0.33 + dy * 1.5]);
  } else if (kind === "heron") {
    ell(0.12, -0.02, 0.34, 0.2, -0.45); // body
    poly([[0.35, 0.08], [0.78, 0.3], [0.72, 0.38], [0.28, 0.2]]); // tail plumes
    curve(0.11, [-0.08, -0.12], [-0.42, -0.25], [-0.03, -0.52], [-0.28, -0.72]); // the neck's S
    ell(-0.3, -0.75, 0.1, 0.075, -0.2); // head
    poly([[-0.36, -0.8], [-0.86, -0.66], [-0.36, -0.7]]); // bill
    curve(0.03, [-0.26, -0.8], [-0.1, -0.92], [0.05, -0.88], [0.2, -0.96]); // crest plume
    curve(0.045, [0.12, 0.15], [0.12, 0.4], [0.1, 0.7], [0.1, 0.95]); // the standing leg
    curve(0.045, [0.22, 0.12], [0.36, 0.3], [0.38, 0.38], [0.22, 0.45]); // the tucked one
    curve(0.035, [0.1, 0.95], [0.02, 0.96], [-0.06, 0.97], [-0.14, 0.97]);
    curve(0.035, [0.1, 0.95], [0.18, 0.96], [0.26, 0.97], [0.32, 0.97]);
    curve(0.03, [0.62, 0.98], [0.58, 0.62], [0.64, 0.4], [0.56, 0.16]); // a reed
    ell(0.565, 0.2, 0.035, 0.1, 0.3);
    curve(0.03, [0.74, 0.98], [0.74, 0.7], [0.8, 0.55], [0.86, 0.42]);
    dot(-0.31, -0.77, 0.025);
  } else if (kind === "fox") {
    ell(0.12, 0.35, 0.32, 0.5, -0.1); // body
    poly([[-0.2, -0.05], [-0.05, -0.38], [0.2, -0.38], [0.3, 0.05]]); // chest
    poly([[-0.2, -0.62], [-0.72, -0.42], [-0.2, -0.3], [0.18, -0.36], [0.2, -0.6]]); // head and snout
    poly([[-0.16, -0.6], [-0.06, -0.98], [0.04, -0.6]]); // ears
    poly([[0.06, -0.6], [0.2, -0.95], [0.24, -0.56]]);
    ctx.fillRect(-0.22, 0.2, 0.1, 0.72); // forelegs
    ctx.fillRect(-0.06, 0.25, 0.1, 0.67);
    // the brush: from behind the haunch round to lie across the front paws
    ctx.beginPath();
    ctx.moveTo(0.38, 0.5);
    ctx.bezierCurveTo(0.95, 0.55, 0.8, 1.02, 0.1, 0.98);
    ctx.bezierCurveTo(-0.3, 0.97, -0.5, 0.93, -0.64, 0.86);
    ctx.bezierCurveTo(-0.45, 0.8, -0.1, 0.84, 0.2, 0.8);
    ctx.bezierCurveTo(0.55, 0.75, 0.5, 0.6, 0.38, 0.5);
    ctx.fill();
    if (tip) {
      ctx.fillStyle = tip;
      ell(-0.56, 0.885, 0.1, 0.05, -0.1);
      ctx.fillStyle = color;
    }
    dot(-0.22, -0.47);
  }
  ctx.restore();
}

// A house's crest: a shield, its field and border in the house colours, the emblem on it.
export function crest(id) {
  const O = colorsOf(id);
  return (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    const shield = () => {
      ctx.beginPath();
      ctx.moveTo(w * 0.1, h * 0.06);
      ctx.lineTo(w * 0.9, h * 0.06);
      ctx.lineTo(w * 0.9, h * 0.5);
      ctx.quadraticCurveTo(w * 0.88, h * 0.82, w * 0.5, h * 0.96);
      ctx.quadraticCurveTo(w * 0.12, h * 0.82, w * 0.1, h * 0.5);
      ctx.closePath();
    };
    shield();
    ctx.fillStyle = O.primary;
    ctx.fill();
    ctx.lineWidth = w * 0.05;
    ctx.strokeStyle = O.secondary;
    shield();
    ctx.stroke();
    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.scale(0.84, 0.84);
    ctx.translate(-w / 2, -h / 2);
    ctx.lineWidth = w * 0.018;
    ctx.strokeStyle = O.accent;
    shield();
    ctx.stroke();
    ctx.restore();
    emblem(ctx, O.emblem, w / 2, h * 0.47, w * 0.3, O.secondary, "rgba(0,0,0,0.5)", O.accent);
  };
}

// A star chart (Ravenglass): rings and spokes, stars, a few constellations joined up.
export function starChart(seed) {
  return (ctx, w, h) => {
    const R = rng(seed);
    const TAU = Math.PI * 2;
    ctx.fillStyle = "#1c1233";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#c19a45";
    ctx.lineWidth = w * 0.02;
    ctx.strokeRect(w * 0.03, h * 0.03, w * 0.94, h * 0.94);
    const cx = w / 2,
      cy = h / 2,
      rr = Math.min(w, h) * 0.42;
    ctx.strokeStyle = "rgba(240,220,150,0.45)";
    ctx.lineWidth = 1.2;
    for (const f of [1, 0.66, 0.33]) {
      ctx.beginPath();
      ctx.arc(cx, cy, rr * f, 0, TAU);
      ctx.stroke();
    }
    for (let i = 0; i < 12; i++) {
      const a = (i * TAU) / 12;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * rr, cy + Math.sin(a) * rr);
      ctx.stroke();
    }
    const stars = [];
    for (let i = 0; i < 70; i++) {
      const a = R() * TAU,
        d = Math.sqrt(R()) * rr * 0.97;
      const p = [cx + Math.cos(a) * d, cy + Math.sin(a) * d];
      stars.push(p);
      ctx.fillStyle = `rgba(255,240,200,${0.5 + R() * 0.5})`;
      ctx.beginPath();
      ctx.arc(p[0], p[1], 0.6 + R() * 2.2, 0, TAU);
      ctx.fill();
    }
    ctx.strokeStyle = "rgba(185,160,255,0.8)";
    ctx.lineWidth = 1.5;
    for (let c = 0; c < 5; c++) {
      let p = stars[Math.floor(R() * stars.length)];
      const used = new Set([p]);
      ctx.beginPath();
      ctx.moveTo(p[0], p[1]);
      for (let j = 0; j < 4; j++) {
        let best = null,
          bd = Infinity;
        for (const q of stars) {
          const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
          if (!used.has(q) && d < bd) (bd = d), (best = q);
        }
        if (!best || bd > rr * 0.5) break;
        used.add(best);
        ctx.lineTo(best[0], best[1]);
        p = best;
      }
      ctx.stroke();
    }
  };
}

// A trade map (Slytheger's map table): islands on a parchment sea, ports,
// dashed routes between them, a compass rose.
export function guildMap(seed) {
  return (ctx, w, h) => {
    const R = rng(seed);
    const TAU = Math.PI * 2;
    ctx.fillStyle = "#cfc3a2";
    ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, R, 1500, 0.12);
    const ports = [];
    for (let i = 0; i < 6; i++) {
      const cx = w * (0.14 + R() * 0.72),
        cy = h * (0.14 + R() * 0.72),
        r = Math.min(w, h) * (0.07 + R() * 0.13);
      const ph = [R() * 6, R() * 6, R() * 6];
      ctx.beginPath();
      for (let j = 0; j <= 48; j++) {
        const a = (j / 48) * TAU;
        const k = 1 + 0.25 * Math.sin(3 * a + ph[0]) + 0.15 * Math.sin(5 * a + ph[1]) + 0.08 * Math.sin(9 * a + ph[2]);
        const x = cx + Math.cos(a) * r * k,
          y = cy + Math.sin(a) * r * k * 0.8;
        if (j) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      }
      ctx.closePath();
      ctx.fillStyle = "#a99a72";
      ctx.fill();
      ctx.strokeStyle = "#5a4a32";
      ctx.lineWidth = 2;
      ctx.stroke();
      ports.push([cx + r * 0.8 * (R() - 0.5), cy + r * 0.5 * (R() - 0.5)]);
    }
    ctx.setLineDash([7, 5]);
    ctx.strokeStyle = "#232a5c";
    ctx.lineWidth = 2;
    for (let i = 0; i < ports.length; i++) {
      const a = ports[i],
        b = ports[(i + 1 + Math.floor(R() * 2)) % ports.length];
      ctx.beginPath();
      ctx.moveTo(a[0], a[1]);
      ctx.quadraticCurveTo((a[0] + b[0]) / 2 + (R() - 0.5) * w * 0.2, (a[1] + b[1]) / 2 + (R() - 0.5) * h * 0.2, b[0], b[1]);
      ctx.stroke();
    }
    ctx.setLineDash([]);
    for (const p of ports) {
      ctx.fillStyle = "#8a1f1f";
      ctx.beginPath();
      ctx.arc(p[0], p[1], 4, 0, TAU);
      ctx.fill();
    }
    const cx = w * 0.88,
      cy = h * 0.8,
      r = Math.min(w, h) * 0.09;
    ctx.fillStyle = "#232a5c";
    for (let i = 0; i < 8; i++) {
      const a = (i * TAU) / 8,
        l = i % 2 ? 0.55 : 1;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a) * r * l, cy + Math.sin(a) * r * l);
      ctx.lineTo(cx + Math.cos(a + 0.4) * r * 0.18, cy + Math.sin(a + 0.4) * r * 0.18);
      ctx.lineTo(cx, cy);
      ctx.closePath();
      ctx.fill();
    }
    ctx.strokeStyle = "#5a4a32";
    ctx.lineWidth = w * 0.012;
    ctx.strokeRect(w * 0.02, h * 0.02, w * 0.96, h * 0.96);
  };
}
// A portrait: an imagined founder or master, painted in a few strokes.
export function portrait(seed) {
  return (ctx, w, h) => {
    const R = rng(seed);
    const bg = ["#2b2418", "#1d2428", "#2a1d22", "#22261c"][Math.floor(R() * 4)];
    const g = ctx.createRadialGradient(w * 0.5, h * 0.4, 0, w * 0.5, h * 0.4, w);
    g.addColorStop(0, shade(bg, 1.9));
    g.addColorStop(1, bg);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const robe = ["#5a1d1d", "#1f4c55", "#3b3f6a", "#3d5226", "#4a3a2a", "#222"][Math.floor(R() * 6)];
    const skin = ["#d9b08c", "#b98563", "#8d5f43", "#e6c4a4"][Math.floor(R() * 4)];
    // shoulders and robe
    ctx.fillStyle = robe;
    ctx.beginPath();
    ctx.moveTo(w * 0.1, h);
    ctx.bezierCurveTo(w * 0.15, h * 0.62, w * 0.3, h * 0.58, w * 0.5, h * 0.58);
    ctx.bezierCurveTo(w * 0.7, h * 0.58, w * 0.85, h * 0.62, w * 0.9, h);
    ctx.fill();
    // collar trim
    ctx.strokeStyle = R() < 0.5 ? "#c9a24a" : "#bfbfbf";
    ctx.lineWidth = w * 0.025;
    ctx.beginPath();
    ctx.moveTo(w * 0.36, h * 0.62);
    ctx.lineTo(w * 0.5, h * 0.8);
    ctx.lineTo(w * 0.64, h * 0.62);
    ctx.stroke();
    // head
    ctx.fillStyle = skin;
    ctx.beginPath();
    ctx.ellipse(w * 0.5, h * 0.42, w * 0.13, h * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    // hair / hood / beard
    const hair = ["#2a1c12", "#6b4a2b", "#cfc8bb", "#8a8a8a", "#1a1a1a"][Math.floor(R() * 5)];
    ctx.fillStyle = hair;
    if (R() < 0.35) {
      ctx.beginPath(); // a hood
      ctx.ellipse(w * 0.5, h * 0.4, w * 0.19, h * 0.17, 0, Math.PI * 1.05, Math.PI * 1.95);
      ctx.fill();
      ctx.fillStyle = robe;
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h * 0.36, w * 0.18, h * 0.12, 0, Math.PI, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.ellipse(w * 0.5, h * 0.34, w * 0.14, h * 0.07, 0, Math.PI, Math.PI * 2);
      ctx.fill();
    }
    if (R() < 0.45) {
      ctx.fillStyle = hair;
      ctx.beginPath();
      ctx.moveTo(w * 0.4, h * 0.46);
      ctx.quadraticCurveTo(w * 0.5, h * 0.66, w * 0.6, h * 0.46);
      ctx.fill();
    }
    // eyes
    ctx.fillStyle = "rgba(20,15,10,0.8)";
    ctx.fillRect(w * 0.44, h * 0.415, w * 0.035, h * 0.012);
    ctx.fillRect(w * 0.525, h * 0.415, w * 0.035, h * 0.012);
    // old varnish
    const v = ctx.createRadialGradient(w / 2, h / 2, w * 0.2, w / 2, h / 2, w * 0.8);
    v.addColorStop(0, "rgba(120,90,30,0.05)");
    v.addColorStop(1, "rgba(0,0,0,0.5)");
    ctx.fillStyle = v;
    ctx.fillRect(0, 0, w, h);
  };
}
// A brass plaque with engraved lines (the first one larger).
export function plaque(lines) {
  return (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, 0, w, h);
    g.addColorStop(0, "#c9a45a");
    g.addColorStop(0.5, "#e6c77e");
    g.addColorStop(1, "#9c7a38");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#5e4518";
    ctx.lineWidth = Math.max(2, w / 80);
    ctx.strokeRect(w * 0.04, h * 0.08, w * 0.92, h * 0.84);
    ctx.fillStyle = "#3d2c0e";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const n = lines.length;
    lines.forEach((t, i) => {
      const size = i === 0 ? h * 0.2 : h * 0.13;
      ctx.font = `${i === 0 ? "bold " : ""}${Math.round(size)}px Georgia, serif`;
      ctx.fillText(t, w / 2, h * (0.5 + (i - (n - 1) / 2) * 0.24), w * 0.88);
    });
  };
}
// A woven rug: field, borders, a repeating lozenge.
export function rug(field = "#5a1f1f", border = "#c99a3d", seed = 61) {
  return (ctx, w, h) => {
    const R = rng(seed);
    ctx.fillStyle = border;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = field;
    const b = w * 0.09;
    ctx.fillRect(b, b, w - 2 * b, h - 2 * b);
    ctx.strokeStyle = border;
    ctx.lineWidth = w * 0.012;
    const n = 4,
      cw = (w - 2 * b) / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < Math.round((h - 2 * b) / cw); j++) {
        const cx = b + (i + 0.5) * cw,
          cy = b + (j + 0.5) * cw;
        ctx.beginPath();
        ctx.moveTo(cx, cy - cw * 0.38);
        ctx.lineTo(cx + cw * 0.38, cy);
        ctx.lineTo(cx, cy + cw * 0.38);
        ctx.lineTo(cx - cw * 0.38, cy);
        ctx.closePath();
        ctx.stroke();
      }
    speckle(ctx, w, h, R, w * 10, 0.15);
  };
}
// The atrium's glyph-seal discs / the Sealed Stacks' wheels: one sigil on stone.
export function glyphDisc(kind) {
  return (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, "#5b5750");
    g.addColorStop(1, "#2f2c28");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#a9a090";
    ctx.lineWidth = w * 0.03;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.44, 0, Math.PI * 2);
    ctx.stroke();
    sigil(ctx, kind, w / 2, h / 2, w * 0.28, "#d8cfb8");
  };
}
