// academy/art.js — canvas painters for the academy's placeholder textures:
// ashlar walls, flagstones, floorboards, timber, plaster, the four Orders'
// sigils and banners, portraits, brass plaques, rugs. Each takes a 2D
// context and its size; kit.js turns them into textures (made per room,
// disposed with it). Swap any of them for real texture files later by
// giving kit.js a material override (see setMaterialOverride there).
import { ORDERS } from "./state.js";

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
export function banner(orderId) {
  const O = ORDERS[orderId];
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
    sigil(ctx, O.sigil, w / 2, h * 0.42, w * 0.3, O.secondary);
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
