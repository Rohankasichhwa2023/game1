// academy/rooms/index.js — every room of Hogwarts Academy, by id, and a
// check that they hang together (run once at start-up: problems go to the
// console as warnings, nothing stops).
//
// Phase 1 — the hub and the public rooms, and the outdoor ways between them:
//
//                      Convocation Hall ── Waiting Vestibule
//                             │                  │ (staff stair)
//   Cloister ─── Gatehouse Atrium ─── Hall of Honors ─── Archive
//   Garden        │  (gallery)  │                            │
//     │     Faculty Lounge   Infirmary                 Covered Bridge
//     │       (staff stair)     │                            │
//     └──────────────────── Aqueduct Walk ── Belfry ── Bell Tower ─┘
//                                                 (stair, trapdoor)
//   (Cloister Garden ── Bell Tower too.) The great doors lead outside.
//
// Phase 2 — the Dormitory Wing, off the atrium (under the gallery), and the
// four houses' common rooms, each through its own way in:
//
//   Gatehouse Atrium ── Dormitory Wing ─┬─ password portrait ── Gryffinmarch
//                                       ├─ hidden stone wall ── Slytheger
//                                       ├─ barrel rhythm ── Hufflemere
//                                       └─ riddle door ──────── Ravenglass
import gatehouseAtrium from "./gatehouseAtrium.js";
import convocationHall from "./convocationHall.js";
import waitingVestibule from "./waitingVestibule.js";
import archive from "./archive.js";
import infirmary from "./infirmary.js";
import hallOfHonors from "./hallOfHonors.js";
import facultyLounge from "./facultyLounge.js";
import cloisterGarden from "./cloisterGarden.js";
import coveredBridge from "./coveredBridge.js";
import bellTower from "./bellTower.js";
import belfry from "./belfry.js";
import aqueductWalk from "./aqueductWalk.js";
import dormitoryWing from "./dormitoryWing.js";
import cindermarchCommon from "./cindermarchCommon.js";
import hollowmereCommon from "./hollowmereCommon.js";
import skyglassCommon from "./skyglassCommon.js";
import duskledgerCommon from "./duskledgerCommon.js";
import { sidePoint } from "../builders.js";
import { LIGHT_BUDGET } from "../kit.js";

const LIST = [
  gatehouseAtrium,
  convocationHall,
  waitingVestibule,
  archive,
  infirmary,
  hallOfHonors,
  facultyLounge,
  cloisterGarden,
  coveredBridge,
  bellTower,
  belfry,
  aqueductWalk,
  dormitoryWing,
  cindermarchCommon,
  hollowmereCommon,
  skyglassCommon,
  duskledgerCommon,
];
export const ROOMS = Object.fromEntries(LIST.map((r) => [r.id, r]));
export const START_ROOM = "gatehouseAtrium";

// where an exit's door is (room metres)
function exitPoint(def, e) {
  if (e.side) {
    const p = sidePoint(def, e.side, e.at, e.y0 || 0);
    return [p.x, p.y, p.z];
  }
  return e.pos;
}
export function validateRooms() {
  const warn = (id, msg) => console.warn(`academy/${id}: ${msg}`);
  const seen = new Set();
  for (const def of LIST) {
    if (seen.has(def.id)) warn(def.id, "two rooms with this id");
    seen.add(def.id);
    for (const f of ["name", "floor", "dimensions", "theme"])
      if (def[f] === undefined) warn(def.id, `no ${f}`);
    if (
      (def.theme?.lights || []).length >
      (def.theme?.lightBudget ?? LIGHT_BUDGET)
    )
      warn(def.id, "more lights than its budget");
    for (const e of def.exits || []) {
      if (e.to === "outside") continue;
      const T = ROOMS[e.to];
      if (!T) {
        warn(def.id, `exit "${e.id}" leads to "${e.to}", which isn't a room`);
        continue;
      }
      if (!e.spawn) {
        warn(def.id, `exit "${e.id}" has no spawn`);
        continue;
      }
      const [x, y, z] = e.spawn,
        { w, d } = T.dimensions;
      if (Math.abs(x) > w / 2 - 0.4 || Math.abs(z) > d / 2 - 0.4)
        warn(def.id, `exit "${e.id}" puts you outside ${e.to} at [${e.spawn}]`);
      // you should come out next to a way back
      const near = (T.exits || []).some((b) => {
        const p = exitPoint(T, b);
        return (
          p &&
          Math.hypot(p[0] - x, p[2] - z) < 3.6 &&
          Math.abs((p[1] || 0) - y) < 1.5
        );
      });
      if (!near)
        warn(
          def.id,
          `exit "${e.id}" puts you in ${e.to} at [${e.spawn}], not by any of its doors`,
        );
    }
  }
}
