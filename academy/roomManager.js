// academy/roomManager.js — Valdrath Academy's rooms, one at a time.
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
  sfx: {},
  player: () => ({ x: 0, y: 0, z: 0, yaw: 0 }),
};
let cur = null,
  active = false,
  busy = false,
  time = 0,
  back = null,
  lightMasks = null;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const nameOf = (id) => (ROOMS[id] ? ROOMS[id].name : id);

function makeCtx(room) {
  return {
    k: room.k,
    room,
    go: (exit) => academy.go(exit),
    say: (name, line) => H.toast(`${esc(name.toUpperCase())}<small>“${esc(line)}”</small>`, 3800),
    toast: (html, ms) => H.toast(html, ms),
    sfx: new Proxy(H.sfx, { get: (o, k) => (typeof o[k] === "function" ? o[k] : () => {}) }),
    flag: S.flag,
    setFlag: S.setFlag,
    addPoints: S.addPoints,
    points: S.points,
  };
}
function load(id) {
  if (!ROOMS[id]) throw new Error(`academy: no room "${id}"`);
  const t0 = performance.now();
  cur = assemble(ROOMS[id], makeCtx, nameOf);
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
    for (const [l, m] of lightMasks) if (!l.isDisposed()) l.includeOnlyWithLayerMask = m;
    lightMasks = null;
  }
}
const info = () => cur && { id: cur.def.id, name: cur.def.name, floor: cur.def.floor };
function place(spawn, facing) {
  H.place(ORIGIN.x + spawn[0], spawn[1] || 0, ORIGIN.z + spawn[2], facing || 0);
}
// out of the academy, back to where you came in
function leaveNow() {
  unload();
  isolateLights(false);
  active = false;
  H.setInside(false, null);
  if (back) H.place(back.x, back.y, back.z, back.yaw);
  back = null;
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
    H.toast("THE WAY IS BARRED<small>That room couldn't be built — see the console</small>", 4000);
  }
  // compile the new room's shaders while the screen is still black (bounded)
  if (cur) {
    const t0 = performance.now();
    while (performance.now() - t0 < 2500 && !cur.k.meshes.every((m) => !m.isEnabled() || m.isReady(true))) await wait(40);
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
  return cur.inter.nearest({ x: p.x - ORIGIN.x, y: p.y, z: p.z - ORIGIN.z }, p.yaw);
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
  // In from the world (a door, or ?academy=<room> in the address).
  async enter(id = START_ROOM, at) {
    if (active || busy) return false;
    const def = ROOMS[id];
    if (!def) {
      console.warn(`academy: no room "${id}" — rooms: ${Object.keys(ROOMS).join(", ")}`);
      return false;
    }
    const sp = at || def.entry || { spawn: [0, 0, 0], facing: 0 };
    back = H.player();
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
    await transition(async () => {
      unload();
      try {
        load(exit.to);
      } catch (e) {
        leaveNow(); // (no room to stand in: back out to the world)
        throw e;
      }
      H.setInside(true, info());
      const sp = exit.spawn ? exit : ROOMS[exit.to].entry || { spawn: [0, 0, 0], facing: 0 };
      place(sp.spawn, sp.facing);
    });
  },
  async leave() {
    if (busy || !active) return;
    await transition(async () => leaveNow());
  },
  update(dt) {
    if (!cur || !active) return;
    time += dt;
    const p = H.player();
    cur.k.player = { x: p.x - ORIGIN.x, y: p.y, z: p.z - ORIGIN.z };
    cur.k.update(dt, time);
    if (cur.update) cur.update(dt, time);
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
    s.fogStart = fog ? fog.start : 1e5;
    s.fogEnd = fog ? fog.end : 2e5;
    if (fog) s.fogColor = (cur._fogC ||= BABYLON.Color3.FromHexString(fog.color));
    s.clearColor = (cur && (cur._clearC ||= BABYLON.Color4.FromHexString((th.clear || "#000000") + "ff"))) || cc;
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
      drawnMeshes: k.meshes.filter((m) => m.isEnabled() && m.getTotalVertices() > 0).length,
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
