// The Bell Tower — the foot of it: a tall square shaft where the bell rope
// hangs down through a hole in the ceiling. Doors to the Covered Bridge and
// the Cloister Garden; the tower stair goes up to the belfry (and the
// belfry's trapdoor ladder comes back down here). Pull the rope and the
// bell sounds overhead.
import { WALL_YAW } from "../builders.js";

const PI = Math.PI;
const W = 9,
  D = 9,
  H = 12;

export default {
  id: "bellTower",
  name: "Bell Tower",
  floor: 0,
  dimensions: { w: W, d: D, h: H },
  theme: {
    mood: "Echoes; cold draughts down the shaft; the rope swaying a little on its own",
    fill: { color: "#4e4a46", ground: "#121010", intensity: 0.4 },
    lights: [
      { at: [-3.2, 3, 2.5], color: "#ff9e52", intensity: 0.9, range: 11, flicker: 0.18 },
      { at: [3.2, 3, -2.5], color: "#ff9e52", intensity: 0.9, range: 11, flicker: 0.18 },
    ],
    fog: { color: "#0a0908", start: 10, end: 40 },
    clear: "#050404",
  },
  shell: {
    wall: "stone",
    floor: "flagstone",
    ceiling: null,
    t: 1.2,
    openings: [
      { side: "e", at: 0, y0: 6, w: 0.5, h: 2.6, arch: "round", kind: "window" },
      { side: "n", at: -2, y0: 6.5, w: 0.5, h: 2.6, arch: "round", kind: "window" },
    ],
  },
  exits: [
    { id: "bridge", to: "coveredBridge", side: "s", at: 0, w: 2, h: 3.4, arch: "round", spawn: [0, 0, 18], facing: PI },
    { id: "cloister", to: "cloisterGarden", side: "w", at: 0, w: 2, h: 3.4, arch: "round", spawn: [0, 0, 13], facing: PI },
    { id: "stair", to: "belfry", side: "n", at: 2.5, w: 1.3, h: 2.6, arch: "round", door: "single", label: "Up the tower stair", spawn: [2.9, 0, 3.1], facing: PI },
  ],
  props: [
    { type: "torch", at: [-W / 2, 2.8, 2.5], yaw: WALL_YAW.w },
    { type: "torch", at: [W / 2, 2.8, -2.5], yaw: WALL_YAW.e },
    { type: "crate", at: [3.4, -3.4], yaw: 0.2 },
    { type: "crate", at: [3.5, -2.3], yaw: -0.1 },
    { type: "barrel", at: [2.4, -3.6] },
    { type: "settle", at: [-W / 2 + 0.3, -2.9], yaw: -PI / 2, len: 2 },
    { type: "plaque", at: [W / 2, 1.9, 2.4], yaw: PI / 2, lines: ["The Sky-Race Trials", "First bell at dawn · hoops on the north ridge", "Galecrest · Emberhold · Stonereach · Tidewatch"], w: 1.3, h: 0.7 },
  ],
  npcSpawns: [],

  build(k, room) {
    // the ceiling, with the square hole the rope comes down through
    const t = 0.6,
      e = W / 2 + 1.2,
      h = 1.1;
    k.box(-e, H, -e, e, H + t, -h, "darkWood", { solid: true });
    k.box(-e, H, h, e, H + t, e, "darkWood", { solid: true });
    k.box(-e, H, -h, -h, H + t, h, "darkWood", { solid: true });
    k.box(h, H, -h, e, H + t, h, "darkWood", { solid: true });
    k.flat(-h, -h, h, h, H + 4, "void");
    for (const z of [-2.5, 2.5]) k.box(-W / 2, H - 0.5, z - 0.2, W / 2, H, z + 0.2, "darkWood");
    // the rope, its striped grip, as one swinging piece
    room.rope = k.part(
      "bellRope",
      (T) => {
        T.cyl(0, -H - 4 + 1.0, 0, H + 3.2, 0.05, "#c9b38a", { n: 5 });
        T.cyl(0, -H - 4 + 1.0, 0, 0.75, 0.11, "#8a2a2a", { n: 8 });
        for (let i = 0; i < 3; i++) T.cyl(0, -H - 4 + 1.1 + i * 0.25, 0, 0.08, 0.12, "#d6c79a", { n: 8 });
      },
      0, H + 4, 0,
    );
  },

  setup(room) {
    const { k, inter } = room;
    k.onUpdate((dt, t) => {
      if (!room.pulling) room.rope.rotation.x = Math.sin(t * 0.6) * 0.012;
    });
    inter.add({
      id: "rope",
      kind: "use",
      at: [0, 1.2, 0],
      r: 1.6,
      label: "Pull the bell rope",
      async use(ctx) {
        if (room.pulling) return;
        room.pulling = true;
        ctx.sfx.bell(60);
        await k.tween(0.5, (t) => (room.rope.position.y = H + 4 - 0.5 * Math.sin(t * PI)));
        room.pulling = false;
        if (!room.told) {
          room.told = true;
          ctx.toast("THE BELL SOUNDS<small>Somewhere over your head the great bell swings and booms. The whole tower hums with it.</small>", 3600);
        }
      },
    });
    return null;
  },
};
