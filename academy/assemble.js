// academy/assemble.js — turns a RoomDefinition (rooms/*.js) into a built room.
//
// The definition, field by field (see rooms/gatehouseAtrium.js for a full one):
//   id, name, floor            who it is, and which storey of the castle
//   dimensions: { w, d, h }    inner size in metres (x across, z deep, y up)
//   theme: {                   how it feels
//     mood                     (a note for whoever dresses it)
//     fill: { color, ground, intensity }      the one hemispheric fill light
//     lights: [{ at, color, intensity, range, flicker }]   ≤ lightBudget (3)
//     fog: { color, start, end }, clear       the air, and what shows past it
//     lightBudget
//     night: { fill, fog, clear, … } }      (outdoors: what changes after dark)
//   shell                      a rectangular room's walls, floor, ceiling and
//                              openings (builders.js shell); leave it out and
//                              build the room in build(k, room)
//   props: [{ type, at, yaw, … }]             props.js
//   npcSpawns: [{ id, name, role, order, at, facing, lines }]   npcs.js
//   interactables: [{ kind, id, at, … }]      interact.js
//   exits: [{ id, to, spawn: [x, y, z], facing, label,          where they lead:
//             side, at, w, h, y0, arch, door }                   a door in a wall,
//        or [{ id, to, spawn, facing, pos: [x, y, z], r }]       or a spot (stairs, hatch)
//            to: a room id, or "outside" (leave the academy)
//   entry: { spawn, facing }   where you appear coming in from the world
//   build(k, room)             extra geometry (anything not a plain prop)
//   setup(room) → update(dt, t)?   wiring after the build (puzzles, displays)
import { RoomKit } from "./kit.js";
import { shell, sidePoint } from "./builders.js";
import { placeProp } from "./props.js";
import { spawnNpcs } from "./npcs.js";
import { Interactions, makeInteractable } from "./interact.js";

export function assemble(def, makeCtx, nameOf) {
  const k = new RoomKit(def);
  const inter = new Interactions();
  // (an outdoor room's theme can have a night: { … } of its own)
  const th0 = def.theme || {};
  const th = k.night && th0.night ? { ...th0, ...th0.night } : th0;
  const room = { def, k, inter, theme: th, update: null };
  room.ctx = makeCtx(room);
  try {
    k.begin();
    try {
      k.fill(th.fill);
      for (const l of th.lights || []) k.light(l);
      if (def.shell) shell(k, def);
      if (def.build) def.build(k, room);
      for (const p of def.props || []) placeProp(k, p);
      room.npcs = spawnNpcs(k, def.npcSpawns, inter);
      for (const o of def.interactables || []) makeInteractable(k, o, inter, room);
      for (const e of def.exits || []) addExit(def, e, inter, nameOf);
      k.flushAtlases();
    } finally {
      k.end();
    }
    if (def.setup) room.update = def.setup(room) || null;
  } catch (e) {
    k.dispose(); // (nothing half-built is left behind)
    throw e;
  }
  return room;
}

export function exitLabel(e, nameOf) {
  if (e.label) return e.label;
  if (e.to === "outside") return "Leave the academy";
  return `To the ${nameOf(e.to)}`;
}
function addExit(def, e, inter, nameOf) {
  let at;
  if (e.side) {
    // in front of the door, a step into the room
    const p = sidePoint(def, e.side, e.at, e.y0 || 0);
    at = [p.x - Math.sin(p.yaw) * 1.1, p.y + 1, p.z - Math.cos(p.yaw) * 1.1];
  } else at = [e.pos[0], (e.pos[1] || 0) + 1, e.pos[2]];
  inter.add({
    id: "exit:" + e.id,
    kind: "exit",
    exit: e,
    at,
    r: e.r ?? Math.max(1.8, (e.w || 2) / 2 + 0.9),
    label: exitLabel(e, nameOf),
    use: (ctx) => ctx.go(e),
  });
}
