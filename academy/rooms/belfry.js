// The Belfry — the top of the Bell Tower, open on three sides to the sky:
// the great bell under its headstock, a balustrade across each arch, the
// peaks and the cloud sea all round. Ring the bell yourself (E). The stair
// goes back down; so, more quickly, does the trapdoor ladder. The east door
// opens onto the aqueduct walk.
import { balustrade, beam } from "../builders.js";
import { outdoors } from "../sky.js";

const PI = Math.PI;
const W = 9,
  D = 9,
  H = 7;

export default {
  id: "belfry",
  name: "Belfry",
  floor: 3,
  dimensions: { w: W, d: D, h: H },
  theme: {
    mood: "Wind, height, bronze; the whole range laid out below",
    fill: {
      color: "#cfd8e6",
      ground: "#4a4238",
      intensity: 0.9,
      dir: [0.3, 1, -0.2],
    },
    lights: [
      {
        at: [0, 4.6, 0],
        color: "#ffb56a",
        intensity: 0.5,
        range: 10,
        flicker: 0.1,
      },
    ],
    fog: { color: "#9ea9b8", start: 90, end: 900 },
    clear: "#9ea9b8",
    night: {
      fill: { color: "#3a4a6a", ground: "#0c0c12", intensity: 0.42 },
      fog: { color: "#121826", start: 60, end: 650 },
      clear: "#0b0e16",
    },
  },
  shell: {
    wall: "stone",
    floor: "planks",
    ceiling: "timber",
    t: 1.2,
    skirting: false,
    openings: [
      {
        side: "s",
        at: 0,
        w: 4.6,
        h: 4.8,
        arch: "round",
        kind: "arch",
        void: false,
      },
      {
        side: "w",
        at: 0,
        w: 4.6,
        h: 4.8,
        arch: "round",
        kind: "arch",
        void: false,
      },
      {
        side: "n",
        at: -1.4,
        w: 3.4,
        h: 4.4,
        arch: "round",
        kind: "arch",
        void: false,
      },
    ],
  },
  exits: [
    {
      id: "stair",
      to: "bellTower",
      side: "n",
      at: 2.9,
      w: 1.3,
      h: 2.4,
      arch: "round",
      door: "single",
      label: "Down the tower stair",
      spawn: [2.5, 0, 3.1],
      facing: PI,
    },
    {
      id: "aqueduct",
      to: "aqueductWalk",
      side: "e",
      at: 0,
      w: 2,
      h: 3.2,
      arch: "round",
      spawn: [-33.8, 0, 0],
      facing: PI / 2,
    },
  ],
  props: [{ type: "hangingLantern", at: [3.2, 3.6, -3.2], chain: 3.4 }],
  interactables: [
    {
      kind: "trapdoor",
      id: "hatch",
      at: [-2.7, 0, -2.7],
      w: 1.1,
      d: 1.1,
      yaw: PI / 2,
      exit: {
        id: "ladder",
        to: "bellTower",
        spawn: [-1.5, 0, -1.5],
        facing: 0,
        label: "Climb down the ladder",
      },
    },
  ],

  build(k, room) {
    outdoors(k, room, { cloud: -90 });
    // balustrades across the open arches
    balustrade(k, -2.3, -D / 2 + 0.2, 2.3, -D / 2 + 0.2, 0);
    balustrade(k, -W / 2 + 0.2, -2.3, -W / 2 + 0.2, 2.3, 0);
    balustrade(k, -3.1, D / 2 - 0.2, 0.3, D / 2 - 0.2, 0);
    // the headstock and the bell
    beam(k, [-W / 2, 6.1, 0], [W / 2, 6.1, 0], 0.4, 0.5, "darkWood");
    for (const x of [-1.4, 1.4])
      beam(k, [x, 6.1, -W / 2], [x, 6.1, W / 2], 0.3, 0.35, "darkWood");
    room.bell = k.part(
      "bell",
      (T) => {
        const B = "#8a6a3a";
        T.box(-0.5, -0.15, -0.12, 0.5, 0.05, 0.12, "#2d1f15");
        T.cyl(0, -0.55, 0, 0.4, 0.6, B, { dTop: 0.35, n: 16 });
        T.cyl(0, -1.75, 0, 1.2, 1.1, B, { dTop: 0.62, dBot: 1.15, n: 18 });
        T.torus(0, -1.75, 0, 1.2, 0.09, B, { n: 24 });
        T.cyl(0, -1.6, 0, 1.05, 0.05, "#3a3a3a", { n: 5 });
        T.sphere(0, -1.6, 0, 0.18, "#3a3a3a", { seg: 6 });
      },
      0,
      5.85,
      0,
    );
  },

  setup(room) {
    const { k, inter } = room;
    inter.add({
      id: "bell",
      kind: "use",
      at: [0, 1, 0.9],
      r: 2.4,
      label: "Ring the bell",
      async use(ctx) {
        if (room.ringing) return;
        room.ringing = true;
        ctx.sfx.bell(0);
        if (!room.told) {
          room.told = true;
          ctx.toast(
            "THE Hogwarts BELL<small>Rung for the founders' night, for the first sky-race of the year, and for anyone who climbs all these stairs.</small>",
            5200,
          );
        }
        await k.tween(
          2.4,
          (t) => (room.bell.rotation.x = Math.sin(t * PI * 3) * 0.45 * (1 - t)),
          (t) => t,
        );
        room.ringing = false;
      },
    });
    return null;
  },
};
