// The Cloister Garden — an open courtyard ringed by an arcaded walk: lawns
// quartered by paths, a well-fountain in the middle, four trees, benches,
// the sky (and the peaks over the roofs). The atrium is east, the Bell
// Tower north.
import { wall, pillar, WALL_YAW } from "../builders.js";
import { outdoors } from "../sky.js";

const PI = Math.PI;
const W = 30,
  D = 30,
  H = 9,
  IN = 11, // the garden side of the arcade
  ARC = 4.2; // its height

export default {
  id: "cloisterGarden",
  name: "Cloister Garden",
  floor: 0,
  dimensions: { w: W, d: D, h: H },
  theme: {
    mood: "Birdsong, wet grass, the fountain; a square of sky",
    fill: { color: "#d2dcea", ground: "#4a5a3a", intensity: 0.95, dir: [0.3, 1, -0.2] },
    lights: [
      { at: [-13, 3.4, 13], color: "#ffb56a", intensity: 0.55, range: 14, flicker: 0.1 },
      { at: [13, 3.4, -13], color: "#ffb56a", intensity: 0.55, range: 14, flicker: 0.1 },
    ],
    fog: { color: "#a4aebc", start: 80, end: 900 },
    clear: "#a4aebc",
    night: {
      fill: { color: "#3a4a6a", ground: "#0c0c12", intensity: 0.45 },
      fog: { color: "#121826", start: 60, end: 650 },
      clear: "#0b0e16",
    },
  },
  shell: {
    wall: "stone",
    floor: "paleFlag",
    ceiling: null,
    t: 1.2,
    wallH: H,
    skirting: false,
    openings: [
      ...[-8, 8].map((at) => ({ side: "n", at, y0: 5.8, w: 1.2, h: 2.2, arch: "round", kind: "window" })),
      ...[-10, -4, 4, 10].map((at) => ({ side: "s", at, y0: 5.8, w: 1.2, h: 2.2, arch: "round", kind: "window" })),
      ...[-8, 8].map((at) => ({ side: "e", at, y0: 5.8, w: 1.2, h: 2.2, arch: "round", kind: "window" })),
      ...[-8, 0, 8].map((at) => ({ side: "w", at, y0: 5.8, w: 1.2, h: 2.2, arch: "round", kind: "window" })),
    ],
  },
  exits: [
    { id: "atrium", to: "gatehouseAtrium", side: "e", at: 0, w: 2.6, h: 4, arch: "pointed", spawn: [-11.8, 0, -10], facing: PI / 2 },
    { id: "tower", to: "bellTower", side: "n", at: 0, w: 2.2, h: 3.6, arch: "round", spawn: [-2.5, 0, 0], facing: PI / 2 },
  ],
  props: [
    { type: "tree", at: [-6, -6], scale: 1.2, spin: 0.4 },
    { type: "tree", at: [6, -6], scale: 1.05, spin: 1.9 },
    { type: "tree", at: [-6, 6], scale: 1.1, spin: 2.7 },
    { type: "tree", at: [6, 6], scale: 1.25, spin: 4.1 },
    { type: "bench", at: [-2.2, -7], len: 2.2 },
    { type: "bench", at: [2.2, 7], len: 2.2 },
    { type: "bench", at: [7, 2.2], yaw: PI / 2, len: 2.2 },
    { type: "bench", at: [-7, -2.2], yaw: PI / 2, len: 2.2 },
    { type: "pottedPlant", at: [-9.8, 9.8], scale: 1.3 },
    { type: "pottedPlant", at: [9.8, -9.8], scale: 1.3 },
    { type: "hangingLantern", at: [-13, 3.0, 13], chain: 1.9 },
    { type: "hangingLantern", at: [13, 3.0, -13], chain: 1.9 },
    { type: "torch", at: [-8, 2.8, D / 2], yaw: WALL_YAW.n },
    { type: "torch", at: [8, 2.8, D / 2], yaw: WALL_YAW.n },
    { type: "torch", at: [W / 2, 2.8, 6], yaw: WALL_YAW.e },
    { type: "torch", at: [W / 2, 2.8, -6], yaw: WALL_YAW.e },
    { type: "torch", at: [-W / 2, 2.8, -6], yaw: WALL_YAW.w },
    { type: "torch", at: [0, 2.8, -D / 2], yaw: WALL_YAW.s },
  ],
  npcSpawns: [
    {
      id: "garrow", name: "Pip Garrow", role: "student", order: "stonereach", at: [-6.5, 3.6], facing: PI * 0.75,
      lines: [
        "These trees were saplings from the giant up on the grounds. Cuttings, I mean. You can't take saplings from that one. It doesn't let you.",
        "The fountain never freezes. Even in the deep winter. Stonereach thinks it's the ley-line. Tidewatch thinks it's Stonereach.",
      ],
    },
    {
      id: "vey", name: "Oriel Vey", role: "student", order: "galecrest", at: [2.0, -4.4], facing: -PI / 2,
      lines: ["I come out here to read where the wind can't take the pages. The arcade's the only place in the castle that's still."],
    },
  ],
  interactables: [
    {
      kind: "inspect", id: "fountain", at: [0, 1, -2.8], r: 2.4, label: "Look into the fountain",
      title: "THE WELL OF FIRST WATER",
      text: "The founders' first well, older than the walls round it. The water rises from deep in the rock, never freezes, and is faintly warm to the hand.",
    },
  ],

  build(k, room) {
    outdoors(k, room, { cloud: null });
    // the arcade: four walls of arches between the walk and the garden, a lean-to roof over the walk
    const ops = [0, -4.6, 4.6, -9.2, 9.2].map((x) => ({ x, w: 2.9, h: 3.5, arch: "round" }));
    for (const side of ["n", "e", "s", "w"]) {
      const [px, pz] = side === "n" ? [0, IN] : side === "s" ? [0, -IN] : side === "e" ? [IN, 0] : [-IN, 0];
      k.at(px, pz, WALL_YAW[side], () => {
        wall(k, 2 * IN + 1.2, { h: ARC, t: 0.6, mat: "paleStone", openings: ops });
        k.box(-IN - 0.6, ARC, -0.1, IN + 0.6, ARC + 0.3, 0.7, "paleStone");
        // roof: slates above, boards below (from the arcade's top up to the outer wall)
        const r = [[-W / 2, ARC + 0.3, 0.7], [W / 2, ARC + 0.3, 0.7], [W / 2, ARC + 1.4, W / 2 - IN], [-W / 2, ARC + 1.4, W / 2 - IN]];
        k.poly(r.map(([x, y, z]) => [x, y + 0.12, z]), [0, 0, 2], "slate");
        k.poly(r.map(([x, y, z]) => [x, y, z]), [0, 10, 2], "timber");
      });
    }
    // the garden: lawns, paths, the fountain
    k.flat(-IN, -IN, IN, IN, 0.02, "grass");
    k.box(-1.3, 0, -IN, 1.3, 0.05, IN, "paleFlag");
    k.box(-IN, 0, -1.3, IN, 0.05, 1.3, "paleFlag");
    k.box(-3.2, 0, -3.2, 3.2, 0.06, 3.2, "paleFlag");
    // the basin: eight low walls round a pool, a column and a bowl in the middle
    const R = 2.3;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2;
      const len = 2 * R * Math.tan(PI / 8) + 0.08;
      k.at(Math.cos(a) * R, Math.sin(a) * R, -a + PI / 2, () => k.box(-len / 2, 0, -0.18, len / 2, 0.65, 0.18, "paleStone"));
    }
    k.solid(-R - 0.2, 0, -R - 0.2, R + 0.2, 0.65, R + 0.2);
    const water = k.mat("water");
    const pts = [];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2;
      pts.push([Math.cos(a) * (R - 0.1), 0.48, Math.sin(a) * (R - 0.1)]);
    }
    k.poly(pts, [0, -1, 0], water);
    pillar(k, 0, 0, { r: 0.28, h: 1.7, mat: "paleStone", solid: false });
    const bowl = k.template("fountainBowl", (T) => {
      T.cyl(0, 0, 0, 0.3, 1.5, "#a69d8c", { dBot: 0.5, n: 16 });
      T.cyl(0, 0.24, 0, 0.04, 1.36, "#2b5560", { n: 16 });
      T.cyl(0, 0.3, 0, 0.5, 0.2, "#a69d8c", { n: 8 });
      T.sphere(0, 0.85, 0, 0.26, "#a69d8c", { seg: 8 });
    });
    k.inst(bowl, 0, 1.7, 0);
  },
};
