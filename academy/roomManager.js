// academy/roomManager.js — Hogwarts Academy's rooms, one at a time.
//
// Only the room you're in exists. Going through a door fades to black,
// disposes the room you're leaving (meshes, materials, textures, lights,
// colliders, glow entries, per-frame updates, subscriptions — RoomKit.dispose),
// builds the next from its definition (assemble.js), waits for its shaders to
// compile behind the black, freezes what never changes, and fades back in.
//
// The academy runs on main.js's indoor path (like the houses' interiors):
// the camera draws only INSIDE_MASK, gameplay happens out at ORIGIN, and E /
// the HUD prompt go through academy.interact / academy.prompt. While you're
// inside, the world's own lights are switched to a layer nothing is on, so
// the room is lit only by its own few lights, and each frame the room's air
// (fog, the colour behind everything) is put in place just for its draw.
//
// main.js gives it hooks (academy.init): fade(on), setBusy(on), place(x, y,
// z, yaw), setInside(on, room), toast(html, ms), sfx, player() → {x, y, z, yaw}.
import { scene } from "../engine.js";
import { ORIGIN } from "./kit.js";
import { assemble } from "./assemble.js";
import { ROOMS, START_ROOM, validateRooms } from "./rooms/index.js";
import * as S from "./state.js";
import { esc } from "./interact.js";

const NOBODY = 0x20000000; // a layer no mesh is on: world lights there light nothing
const H = {
  fade() {},
  setBusy() {},
  place() {},
  setInside() {},
  toast() {},
  ask: async () => null,
  sfx: {},
  player: () => ({ x: 0, y: 0, z: 0, yaw: 0 }),
};
let cur = null,
  active = false,
  busy = false,
  time = 0,
  back = null,
  lightMasks = null,
  lastPlayer = null,
  disarmed = new Set();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const nameOf = (id) => (ROOMS[id] ? ROOMS[id].name : id);

function makeCtx(room, from) {
  return {
    k: room.k,
    room,
    from, // the room you came from (an id; null coming in from the world)
    ask: H.ask,
    go: (exit) => academy.go(exit),
    say: (name, line) =>
      H.toast(`${esc(name.toUpperCase())}<small>“${esc(line)}”</small>`, 3800),
    toast: (html, ms) => H.toast(html, ms),
    sfx: new Proxy(H.sfx, {
      get: (o, k) => (typeof o[k] === "function" ? o[k] : () => {}),
    }),
    flag: S.flag,
    setFlag: S.setFlag,
    addPoints: S.addPoints,
    points: S.points,
  };
}
function load(id, from = null) {
  if (!ROOMS[id]) throw new Error(`academy: no room "${id}"`);
  const t0 = performance.now();
  cur = assemble(ROOMS[id], (room) => makeCtx(room, from), nameOf);
  cur.buildMs = performance.now() - t0;
}
function unload() {
  if (!cur) return;
  cur.k.dispose();
  cur = null;
}
function isolateLights(on) {
  if (on && !lightMasks) {
    lightMasks = [];
    for (const l of scene.lights) {
      if (l.name.startsWith("acad_")) continue;
      lightMasks.push([l, l.includeOnlyWithLayerMask]);
      l.includeOnlyWithLayerMask = NOBODY;
    }
  } else if (!on && lightMasks) {
    for (const [l, m] of lightMasks)
      if (!l.isDisposed()) l.includeOnlyWithLayerMask = m;
    lightMasks = null;
  }
}
const info = () =>
  cur && { id: cur.def.id, name: cur.def.name, floor: cur.def.floor };
// Rooms are authored in their own metres and built spread out (kit.js
// SPREAD): the player is placed in real metres and read back in authored
// ones, so exits, spawns and interactables keep the numbers they were written with.
const spreadOf = () => (cur ? cur.k.S : 1);
const localOf = (p) => {
  const S = spreadOf();
  return { x: (p.x - ORIGIN.x) / S, y: p.y, z: (p.z - ORIGIN.z) / S };
};
function place(spawn, facing) {
  const x = spawn[0],
    y = spawn[1] || 0,
    z = spawn[2];
  const S = spreadOf();
  H.place(ORIGIN.x + x * S, y, ORIGIN.z + z * S, facing || 0);
  lastPlayer = { x, y, z };
  // an exit whose trigger you arrive inside stays quiet until you step out of
  // it once, so a spawn near a stair can't bounce you straight back
  disarmed = new Set();
  for (const e of (cur && cur.def.exits) || []) {
    if (
      !e.side &&
      e.pos &&
      Math.hypot(x - e.pos[0], z - e.pos[2]) <= (e.r || 1.8)
    )
      disarmed.add(e);
  }
}
function crossedDoor(def, exits, prev, p, inter) {
  const { w, d } = def.dimensions;
  for (const e of exits || []) {
    const it = inter.get("exit:" + e.id);
    if (it && (typeof it.enabled === "function" ? !it.enabled() : !it.enabled))
      continue;
    if (!e.side && e.pos) {
      const before = Math.hypot(prev.x - e.pos[0], prev.z - e.pos[2]);
      const now = Math.hypot(p.x - e.pos[0], p.z - e.pos[2]);
      if (disarmed.has(e)) {
        if (now > (e.r || 1.8) + 0.2) disarmed.delete(e);
        continue;
      }
      if (
        now <= (e.r || 1.8) &&
        now < before &&
        Math.abs(p.y - (e.pos[1] || 0)) < 1.5
      )
        return e;
      continue;
    }
    if (!e.side) continue;
    let before, now, along0, along1;
    if (e.side === "n")
      ((before = prev.z - d / 2),
        (now = p.z - d / 2),
        (along0 = prev.x),
        (along1 = p.x));
    else if (e.side === "s")
      ((before = -prev.z - d / 2),
        (now = -p.z - d / 2),
        (along0 = prev.x),
        (along1 = p.x));
    else if (e.side === "e")
      ((before = prev.x - w / 2),
        (now = p.x - w / 2),
        (along0 = prev.z),
        (along1 = p.z));
    else
      ((before = -prev.x - w / 2),
        (now = -p.x - w / 2),
        (along0 = prev.z),
        (along1 = p.z));
    const threshold = 1.35;
    if (now <= before || now < -threshold || before > 0.5) continue;
    const target = before < -threshold ? -threshold : before;
    const t = (target - before) / (now - before);
    const along = along0 + (along1 - along0) * t;
    const y = prev.y + (p.y - prev.y) * t;
    const y0 = e.y0 || 0;
    if (Math.abs(along - e.at) > Math.max(0.35, (e.w || 2) / 2 - 0.2)) continue;
    if (y < y0 - 0.2 || y + 1.55 > y0 + (e.h || 4) + 0.1) continue;
    return e;
  }
  return null;
}
// out of the academy: main.js's outside() puts you in front of the great
// doors (crossing to the isles first if you came in some other way); without
// it, back where you came in
async function leaveNow() {
  unload();
  isolateLights(false);
  active = false;
  H.setInside(false, null);
  const at = back;
  back = null;
  if (H.outside) await H.outside(at);
  else if (at) H.place(at.x, at.y, at.z, at.yaw);
}
async function transition(work) {
  busy = true;
  H.setBusy(true);
  H.fade(true);
  await wait(380);
  try {
    await work();
  } catch (e) {
    console.error("academy:", e);
    H.toast(
      "THE WAY IS BARRED<small>That room couldn't be built — see the console</small>",
      4000,
    );
  }
  // compile the new room's shaders while the screen is still black (bounded)
  if (cur) {
    const t0 = performance.now();
    while (
      performance.now() - t0 < 2500 &&
      !cur.k.meshes.every((m) => !m.isEnabled() || m.isReady(true))
    )
      await wait(40);
  }
  await nextFrame();
  await nextFrame();
  if (cur) cur.k.freezeStatic();
  H.fade(false);
  busy = false;
  H.setBusy(false);
}
function nearest() {
  const p = H.player();
  // doorways are walked through; an exit with no doorway (pos: a stair, a hatch)
  // or one marked press: true is used with E like anything else
  return cur.inter.nearest(
    localOf(p),
    p.yaw,
    (it) => it.kind !== "exit" || it.exit.press,
  );
}

export const academy = {
  rooms: ROOMS,
  init(hooks) {
    Object.assign(H, hooks);
    validateRooms();
  },
  get active() {
    return active;
  },
  get busy() {
    return busy;
  },
  get room() {
    return info();
  },
  // the live room (for the console: academy.current.inter.list, .k.meshes …)
  get current() {
    return cur;
  },
  // In from the world (a door, or ?academy=<room> in the address).
  async enter(id = START_ROOM, at, returnAt) {
    if (active || busy) return false;
    const def = ROOMS[id];
    if (!def) {
      console.warn(
        `academy: no room "${id}" — rooms: ${Object.keys(ROOMS).join(", ")}`,
      );
      return false;
    }
    const sp = at || def.entry || { spawn: [0, 0, 0], facing: 0 };
    back = returnAt || H.player();
    await transition(async () => {
      isolateLights(true);
      try {
        load(id);
      } catch (e) {
        isolateLights(false);
        back = null;
        throw e;
      }
      active = true;
      H.setInside(true, info());
      place(sp.spawn, sp.facing);
    });
    return active;
  },
  // Through an exit (or academy.go({ to: "archive", spawn: [x, y, z], facing }) from the console).
  async go(exit) {
    if (busy || !active) return;
    if (exit.to === "outside") return academy.leave();
    const from = cur ? cur.def.id : null;
    await transition(async () => {
      unload();
      try {
        load(exit.to, from);
      } catch (e) {
        await leaveNow(); // (no room to stand in: back out to the world)
        throw e;
      }
      H.setInside(true, info());
      const sp = exit.spawn
        ? exit
        : ROOMS[exit.to].entry || { spawn: [0, 0, 0], facing: 0 };
      place(sp.spawn, sp.facing);
    });
  },
  async leave() {
    if (busy || !active) return;
    await transition(async () => leaveNow());
  },
  update(dt) {
    if (!cur || !active || busy) return;
    time += dt;
    const p = H.player();
    const local = localOf(p);
    const prev = lastPlayer || local;
    lastPlayer = local;
    cur.k.player = local;
    cur.k.update(dt, time);
    if (cur.update) cur.update(dt, time);
    const exit = crossedDoor(cur.def, cur.def.exits, prev, local, cur.inter);
    if (exit) academy.go(exit);
  },
  // the HUD prompt for whatever's in reach ("" for nothing)
  prompt() {
    if (!cur || busy) return "";
    const it = nearest();
    return it ? `<kbd>E</kbd> ${esc(cur.inter.labelOf(it, cur.ctx))}` : "";
  },
  // E: → true if something was used
  interact() {
    if (!cur || busy) return false;
    const it = nearest();
    if (!it) return false;
    it.use(cur.ctx);
    return true;
  },
  // Draw a frame in the room's air: its fog and its background colour just
  // for this draw (the world's time of day keeps setting its own each frame).
  render(draw) {
    const th = (cur && cur.theme) || {};
    const s = scene;
    const f0 = s.fogStart,
      f1 = s.fogEnd,
      fc = s.fogColor,
      cc = s.clearColor;
    const fog = th.fog;
    const S = spreadOf();
    s.fogStart = fog ? fog.start * S : 1e5;
    s.fogEnd = fog ? fog.end * S : 2e5;
    if (fog) s.fogColor = cur._fogC ||= BABYLON.Color3.FromHexString(fog.color);
    s.clearColor =
      (cur &&
        (cur._clearC ||= BABYLON.Color4.FromHexString(
          (th.clear || "#000000") + "ff",
        ))) ||
      cc;
    try {
      draw();
    } finally {
      s.fogStart = f0;
      s.fogEnd = f1;
      s.fogColor = fc;
      s.clearColor = cc;
    }
  },
  // what the room costs (academy.stats() in the console; F3 shows the frame)
  stats() {
    if (!cur) return null;
    const k = cur.k;
    return {
      room: cur.def.id,
      buildMs: Math.round(cur.buildMs),
      meshes: k.meshes.length,
      drawnMeshes: k.meshes.filter(
        (m) => m.isEnabled() && m.getTotalVertices() > 0,
      ).length,
      materials: k.materials.length,
      textures: k.allTextures.length,
      lights: k.lights.length,
      colliders: k.solids.length,
      interactables: cur.inter.list.length,
    };
  },
  reset() {
    S.resetAcademyState();
  },
};
