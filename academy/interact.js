// academy/interact.js — things in a room you can use with E: doors (exits),
// levers, dials (the puzzles' turning glyph discs), trapdoors, things to
// read, people to talk to. main.js shows the nearest one's prompt in the HUD
// (academy.prompt) and calls academy.interact on E.
//
// An interactable: { id, kind, at: [x, y, z] (room metres), r (reach, m),
//   label (string, or fn(ctx) → string), enabled (bool or fn), use(ctx) }.
// ctx (from roomManager.js): { k, room, from (the room you came from), go(exit), say(name, line),
//   toast(html, ms), sfx, flag, setFlag, addPoints, points }.
//
// Room definitions list theirs in interactables[] as plain data; the kinds
// below build each one's piece of the room and wire it up:
//   { kind: "inspect", at, title, text }                 — read / look at
//   { kind: "lever", at: [x, z], yaw, flag, labels, onChange(on, ctx, room) }
//   { kind: "dial", at: [x, y, z], yaw, faces, start, onTurn(i, ctx, room) }
//   { kind: "trapdoor", at: [x, y, z], yaw, w, d, flag, exit }
// (a room's own logic finds them again by id: room.inter.get(id))
import { scene } from "../engine.js";
import { sigil } from "./art.js";

const PI = Math.PI;

export class Interactions {
  constructor() {
    this.list = [];
    this.byId = new Map();
  }
  add(it) {
    it.r ??= 1.8;
    it.enabled ??= true;
    this.list.push(it);
    if (it.id) this.byId.set(it.id, it);
    return it;
  }
  get(id) {
    return this.byId.get(id);
  }
  // the one you'd mean: within reach, about level with you, and the more in
  // front of where you're looking the better
  nearest(p, yaw, filter) {
    const fx = Math.sin(yaw),
      fz = Math.cos(yaw);
    let best = null,
      bs = Infinity;
    for (const it of this.list) {
      if (filter && !filter(it)) continue;
      if (typeof it.enabled === "function" ? !it.enabled() : !it.enabled) continue;
      const dx = it.at[0] - p.x,
        dz = it.at[2] - p.z,
        dy = it.at[1] - (p.y + 1);
      if (Math.abs(dy) > (it.dy ?? 1.9)) continue;
      const d = Math.hypot(dx, dz);
      if (d > it.r) continue;
      const ahead = d < 0.5 ? 1 : (dx * fx + dz * fz) / d;
      if (ahead < -0.35) continue;
      const score = d * (1.7 - 0.7 * ahead);
      if (score < bs) {
        bs = score;
        best = it;
      }
    }
    return best;
  }
  labelOf(it, ctx) {
    return typeof it.label === "function" ? it.label(ctx) : it.label;
  }
}

// ---------------------------------------------------------------- kinds
const IRON = "#2b2b2e",
  BRASS = "#a9853f";

export const KINDS = {
  inspect(k, o, inter) {
    return inter.add({
      ...o,
      r: o.r ?? 1.8,
      label: o.label || "Look closer",
      use: (ctx) => ctx.toast(`${esc(o.title || "")}<small>${esc(o.text || "")}</small>`, o.ms || 5200),
    });
  },
  // A floor lever on a stone pedestal. o.flag: its state is kept (academy
  // state); o.labels: [pull it on, push it back] prompts.
  lever(k, o, inter, room) {
    const [x, z] = o.at;
    let on = false;
    let handle;
    k.at(x, z, o.yaw || 0, () => k.unscaled(() => {
      k.box(-0.3, 0, -0.22, 0.3, 0.95, 0.22, "darkStone", { solid: true });
      k.box(-0.34, 0.95, -0.26, 0.34, 1.02, 0.26, "paleStone");
      k.box(-0.06, 1.02, -0.2, 0.06, 1.04, 0.2, "iron");
      handle = k.part(
        "lever",
        (T) => {
          T.cyl(0, 0, 0, 0.75, 0.05, IRON, { n: 6 });
          T.sphere(0, 0.78, 0, 0.13, BRASS, { seg: 6 });
          T.box(-0.08, -0.04, -0.08, 0.08, 0.04, 0.08, IRON);
        },
        0, 1.03, 0,
      );
    }));
    const tilt = (v) => (handle.rotation.x = v ? 0.55 : -0.55);
    on = o.flag ? room.ctx.flag(o.flag) : !!o.start;
    tilt(on);
    const it = inter.add({
      id: o.id,
      kind: "lever",
      at: [x, 1.1, z],
      r: o.r ?? 1.7,
      label: () => (on ? (o.labels || [])[1] || "Push the lever back" : (o.labels || [])[0] || "Pull the lever"),
      get on() {
        return on;
      },
      async use(ctx) {
        if (it.busy) return;
        it.busy = true;
        on = !on;
        ctx.sfx.door();
        const a = handle.rotation.x,
          b = on ? 0.55 : -0.55;
        await k.tween(0.35, (t) => (handle.rotation.x = a + (b - a) * t));
        if (o.flag) ctx.setFlag(o.flag, on);
        it.busy = false;
        if (o.onChange) o.onChange(on, ctx, room);
      },
      set(v) {
        on = v;
        tilt(v);
      },
    });
    return it;
  },
  // A stone disc set in a wall or a pedestal, carved with one glyph per
  // quarter; turning it (E) brings the next one up to the pointer at the top.
  // o.faces: the glyph kinds (art.js sigil names) in order round the disc.
  dial(k, o, inter, room) {
    const faces = o.faces || ["flame", "wave", "wind", "mountain"];
    const n = faces.length;
    const [x, y, z] = o.at;
    let node, ix, iz;
    k.at(x, z, o.yaw || 0, () => k.unscaled(() => {
      [ix, iz] = k.toRoom(0, -0.7);
      // a carved frame and a pointer at the top
      k.box(-0.62, y - 0.62, 0.02, 0.62, y + 0.62, 0.12, "darkStone", { solid: true });
      k.box(-0.06, y + 0.5, -0.06, 0.06, y + 0.7, 0.04, "brass");
      node = k.part("dial", (T) => T.cyl(0, -0.05, 0, 0.1, 1.0, "#3b3832", { n: 24, rot: [PI / 2, 0, 0], center: true }), 0, y, 0);
    }));
    // the face: one texture, the glyphs round the disc (top, then clockwise)
    const mat = k.paintMat("dialFace" + faces.join(""), (ctx, w, h) => {
      const g = ctx.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
      g.addColorStop(0, "#5b5750");
      g.addColorStop(1, "#2f2c28");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#a9a090";
      ctx.lineWidth = w * 0.025;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w * 0.46, 0, PI * 2);
      ctx.arc(w / 2, h / 2, w * 0.12, 0, PI * 2);
      ctx.stroke();
      faces.forEach((f, i) => {
        const a = -PI / 2 + (i * 2 * PI) / n;
        ctx.save();
        ctx.translate(w / 2 + Math.cos(a) * w * 0.3, h / 2 + Math.sin(a) * h * 0.3);
        ctx.rotate(a + PI / 2);
        sigil(ctx, f, 0, 0, w * 0.11, "#e2d8bf");
        ctx.restore();
      });
    }, { size: 256 });
    const disc = BABYLON.MeshBuilder.CreateDisc(`${k.tag}_dialFace`, { radius: 0.48, tessellation: 24 }, scene);
    disc.material = mat;
    disc.parent = node;
    disc.position.z = -0.11;
    let i = ((o.start ?? 0) % n + n) % n;
    const setRot = (v) => (node.rotation.z = v);
    // (turning the disc by +a about z brings the glyph a quarter clockwise round … to the top)
    const rotFor = (idx) => (idx * 2 * PI) / n;
    setRot(rotFor(i));
    const it = inter.add({
      id: o.id,
      kind: "dial",
      at: [ix, y, iz],
      r: o.r ?? 1.6,
      dy: 2.4,
      label: () => o.label || "Turn the dial",
      get value() {
        return faces[i];
      },
      get index() {
        return i;
      },
      async use(ctx) {
        if (it.busy) return;
        it.busy = true;
        const a = rotFor(i);
        i = (i + 1) % n;
        ctx.sfx.tick && ctx.sfx.tick();
        await k.tween(0.4, (t) => setRot(a + ((2 * PI) / n) * t));
        it.busy = false;
        if (o.onTurn) o.onTurn(i, ctx, room);
      },
      lock() {
        it.enabled = false;
      },
    });
    return it;
  },
  // A hatch in the floor, hinged on its far edge. Closed: "Open"; open: its
  // exit ("Climb down") if it has one, else "Close".
  trapdoor(k, o, inter, room) {
    const [x, y, z] = o.at;
    const w = o.w || 1.2,
      d = o.d || 1.2;
    let lid;
    k.at(x, z, o.yaw || 0, () => {
      k.box(-w / 2 - 0.12, y, -d / 2 - 0.12, w / 2 + 0.12, y + 0.05, -d / 2, "iron");
      k.box(-w / 2 - 0.12, y, d / 2, w / 2 + 0.12, y + 0.05, d / 2 + 0.12, "iron");
      k.box(-w / 2 - 0.12, y, -d / 2, -w / 2, y + 0.05, d / 2, "iron");
      k.box(w / 2, y, -d / 2, w / 2 + 0.12, y + 0.05, d / 2, "iron");
      k.flat(-w / 2, -d / 2, w / 2, d / 2, y + 0.01, "void");
      lid = k.part(
        "trapdoor",
        (T) => {
          T.box(-w / 2, 0, -d, w / 2, 0.07, 0, "#4a3323", { jitter: 0.1 });
          T.box(-w / 2 + 0.05, 0.07, -d * 0.8, w / 2 - 0.05, 0.09, -d * 0.7, IRON);
          T.box(-w / 2 + 0.05, 0.07, -d * 0.3, w / 2 - 0.05, 0.09, -d * 0.2, IRON);
          T.torus(0, 0.1, -d + 0.2, 0.18, 0.03, IRON, { n: 10 });
        },
        0, y + 0.01, d / 2,
      );
    });
    let open = o.flag ? room.ctx.flag(o.flag) : false;
    lid.rotation.x = open ? -1.9 : 0;
    const it = inter.add({
      id: o.id,
      kind: "trapdoor",
      at: [x, y + 0.3, z],
      r: o.r ?? 1.6,
      dy: 2.2,
      label: () => (!open ? o.labels?.[0] || "Open the trapdoor" : o.exit ? o.exit.label || "Climb down" : o.labels?.[1] || "Close the trapdoor"),
      get open() {
        return open;
      },
      async use(ctx) {
        if (it.busy) return;
        if (open && o.exit) return ctx.go(o.exit);
        it.busy = true;
        open = !open;
        ctx.sfx.door();
        const a = lid.rotation.x,
          b = open ? -1.9 : 0;
        await k.tween(0.7, (t) => (lid.rotation.x = a + (b - a) * t));
        if (o.flag) ctx.setFlag(o.flag, open);
        it.busy = false;
      },
    });
    return it;
  },
};
// build a data-driven interactable (from a room's interactables[])
export function makeInteractable(k, o, inter, room) {
  const f = KINDS[o.kind];
  if (!f) {
    console.warn(`academy/${k.id}: no interactable kind "${o.kind}"`);
    return null;
  }
  return f(k, o, inter, room);
}
export function esc(s) {
  return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
}
