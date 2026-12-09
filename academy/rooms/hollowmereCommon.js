// Hufflemere Common Room — a conservatory hall under a glass barrel vault on
// rounded oak ribs: long shared workbenches down the middle (seedlings, jars,
// a mortar or two), raised herb beds along the walls, and a low hearth at the
// far end with armchairs pulled up to it. Hufflemere: loyalty and care.
import { WALL_YAW, beam, fireplace } from "../builders.js";
import { skyDome } from "../sky.js";
import { HOUSES } from "../state.js";

const PI = Math.PI;
const W = 16,
  D = 26,
  WALL = 5, // the walls' height, where the vault springs
  RISE = 4; // the vault's rise above them
const O = HOUSES.hollowmere;
const OAK = "#8a6238",
  CREAM = "#efe3c2";
// the vault's profile across the room: x, y
const ARC = Array.from({ length: 13 }, (_, j) => {
  const x = -W / 2 + (W * j) / 12;
  return [x, WALL + RISE * Math.sqrt(Math.max(0, 1 - (x / (W / 2)) ** 2))];
});

export default {
  id: "hollowmereCommon",
  name: "Hufflemere Common Room",
  floor: 0,
  dimensions: { w: W, d: D, h: WALL + RISE },
  theme: {
    mood: "Warm, green and damp; the smell of soil and woodsmoke; rain on the glass",
    fill: { color: CREAM, ground: "#4a5a3a", intensity: 0.85, dir: [0.2, 1, 0.1] },
    lights: [
      { at: [0, 1.0, D / 2 - 1.5], color: "#ffb060", intensity: 1.3, range: 14, flicker: 0.2 },
      { at: [0, 4.2, -5], color: "#ffe6b8", intensity: 0.75, range: 15, flicker: 0.05 },
      { at: [0, 4.2, 4], color: O.glow, intensity: 0.7, range: 15, flicker: 0.05 },
    ],
    fog: { color: "#b8c2a8", start: 40, end: 160 },
    clear: "#b8c2a8",
    night: {
      fill: { color: "#5a6a7a", ground: "#141a12", intensity: 0.35 },
      fog: { color: "#0e1210", start: 30, end: 120 },
      clear: "#0b0e12",
    },
  },
  shell: {
    wall: "plaster",
    floor: "planks",
    ceiling: null,
    t: 1,
    wallH: WALL,
    cornice: false,
    openings: [-9, -2, 5].flatMap((at) => [
      { side: "e", at, y0: 1.2, w: 1.6, h: 3, arch: "round", kind: "window" },
      { side: "w", at, y0: 1.2, w: 1.6, h: 3, arch: "round", kind: "window" },
    ]),
  },
  exits: [
    { id: "wing", to: "dormitoryWing", side: "s", at: 0, w: 1.8, h: 2.8, arch: "round", door: "single", spawn: [-16.6, 0, 0], facing: PI / 2 },
  ],
  props: [
    // the long shared workbenches and their benches
    { type: "longTable", at: [-2.6, -1], len: 12, w: 1.3 },
    { type: "longTable", at: [2.6, -1], len: 12, w: 1.3 },
    { type: "bench", at: [-1.45, -1], len: 11 },
    { type: "bench", at: [1.45, -1], len: 11 },
    { type: "bench", at: [-3.75, -1], len: 11 },
    { type: "bench", at: [3.75, -1], len: 11 },
    // the hearth corner
    { type: "rug", at: [0, 9.3], w: 4.2, d: 3, field: O.primary, border: CREAM },
    { type: "armchair", at: [-1.8, 9.2], yaw: PI - 0.35, color: "#5a7a3a" },
    { type: "armchair", at: [1.8, 9.2], yaw: PI + 0.35, color: "#a8865a" },
    { type: "table", at: [0, 8.4], w: 0.9, d: 0.7, h: 0.5 },
    // the walls: banners, the crest over the door, shelves of jars
    { type: "banner", house: "hollowmere", at: [W / 2, 4.8, 1.6], yaw: WALL_YAW.e, w: 1.1, h: 2.8 },
    { type: "banner", house: "hollowmere", at: [-W / 2, 4.8, 1.6], yaw: WALL_YAW.w, w: 1.1, h: 2.8 },
    { type: "crest", house: "hollowmere", at: [0, 4.2, -D / 2], yaw: PI, w: 1.0, h: 1.2 },
    { type: "shelfWall", at: [W / 2, 1.6, 9.6], yaw: WALL_YAW.e },
    { type: "shelfWall", at: [-W / 2, 1.6, 9.6], yaw: WALL_YAW.w },
    { type: "shelfWall", at: [W / 2, 1.6, -11.6], yaw: WALL_YAW.e },
    { type: "pottedPlant", at: [-6.8, -12], scale: 1.4 },
    { type: "pottedPlant", at: [6.8, -12], scale: 1.4 },
    { type: "tree", at: [-6.6, 11.6], scale: 0.7, spin: 1.3 },
    { type: "barrel", at: [6.7, 11.8] },
    { type: "hangingLantern", at: [0, 5.4, -5], chain: 3.45 },
    { type: "hangingLantern", at: [0, 5.4, 4], chain: 3.45 },
  ],
  npcSpawns: [
    {
      id: "wren", name: "Wren Cotterill", role: "student", order: "hollowmere", at: [-4.6, -4.6], facing: -PI / 2,
      lines: [
        "Feverfew, sweet cicely, the silver sage — the infirmary sends down for them every week. We never say no.",
        "Everyone gets a bed in the herb rows their first year. You water it, and so does whoever's next to you. That's the point.",
      ],
    },
    {
      id: "jory", name: "Jory Ashdown", role: "student", order: "hollowmere", at: [1.2, 7.2], facing: 0.4,
      lines: ["There's always a kettle on the hearth. If you came in cold, have some. If you came in sad, have two."],
    },
  ],
  interactables: [
    {
      kind: "inspect", id: "beds", at: [-5.5, 1, -6.5], r: 2.2, label: "Look at the herb beds",
      title: "THE HERB ROWS",
      text: "Each bed has a wooden tag pushed into the soil with two names on it: the student who planted it, and the one who promised to look after it while they were away.",
    },
    {
      kind: "inspect", id: "hearth", at: [0, 0.8, 10.4], r: 2.2, label: "Warm your hands at the hearth",
      title: "THE LOW HEARTH",
      text: "A battered copper kettle sits on the hob. Under the mantel someone has carved an otter, and under that, smaller, a great many initials.",
    },
  ],

  build(k, room) {
    skyDome(k, { haze: room.theme.fog.color });
    // the glass vault on its oak ribs, glass in the end gables too
    const glass = k.color("#d8ecdf", { alpha: 0.2, spec: 0.9, emissive: "#0d120e" });
    for (let j = 0; j < 12; j++) {
      const [xa, ya] = ARC[j],
        [xb, yb] = ARC[j + 1];
      k.poly([[xa, ya, -D / 2], [xb, yb, -D / 2], [xb, yb, D / 2], [xa, ya, D / 2]], [(xa + xb) / 2 * 0.5, 0, 0], glass);
    }
    for (const z of [-D / 2, D / 2]) {
      k.poly(ARC.map(([x, y]) => [x, y, z]), [0, WALL + 1, z - Math.sign(z)], glass);
      for (const x of [-4, 0, 4]) beam(k, [x, WALL, z], [x, WALL + RISE * Math.sqrt(1 - (x / (W / 2)) ** 2), z], 0.12, 0.12, OAK);
    }
    for (let i = 0; i <= 10; i++) {
      const z = -D / 2 + (D * i) / 10;
      for (let j = 0; j < 12; j++) beam(k, [ARC[j][0], ARC[j][1], z], [ARC[j + 1][0], ARC[j + 1][1], z], 0.16, 0.22, OAK);
    }
    for (const j of [3, 6, 9]) beam(k, [ARC[j][0], ARC[j][1], -D / 2], [ARC[j][0], ARC[j][1], D / 2], 0.1, 0.12, OAK);
    for (const s of [-1, 1]) k.box(s * W / 2 - (s > 0 ? 0.3 : 0), WALL - 0.2, -D / 2, s * W / 2 + (s < 0 ? 0.3 : 0), WALL + 0.05, D / 2, "timber");
    // the low hearth at the far end, its chimney stack running up the gable
    k.at(0, D / 2, WALL_YAW.n, () => fireplace(k, { w: 2.2, h: 1.2, depth: 0.8, mat: "paleStone" }));
    k.box(-1.1, 1.9, D / 2 - 0.9, 1.1, WALL + RISE + 1, D / 2, "paleStone");
    const kettle = k.template("kettle", (T) => {
      T.cyl(0, 0, 0, 0.22, 0.3, "#b8693a", { dTop: 0.18, n: 10 });
      T.sphere(0, 0.25, 0, 0.08, "#b8693a", { seg: 4 });
      T.cyl(0.18, 0.08, 0, 0.18, 0.04, "#b8693a", { rot: [0, 0, -0.9], n: 5 });
    });
    k.inst(kettle, 0.75, 0.08, D / 2 - 1.75);
    // raised herb beds along the walls
    const herbs = k.template("herbClump", (T) => {
      const G = ["#4f7a3a", "#6a8a4a", "#3e5e2a", "#7a9a5a"];
      for (let i = 0; i < 6; i++) {
        const a = i * 1.7,
          r = 0.12 + (i % 3) * 0.06;
        T.sphere(Math.cos(a) * r, 0.12 + (i % 2) * 0.06, Math.sin(a) * r, 0.22 + (i % 3) * 0.05, G[i % 4], { seg: 5, jitter: 0.3 });
      }
      for (let i = 0; i < 4; i++) T.sphere(Math.cos(i * 2.1) * 0.15, 0.3, Math.sin(i * 2.1) * 0.15, 0.06, i % 2 ? "#9a7ac8" : "#e8d070", { seg: 3 });
    });
    for (const s of [-1, 1])
      for (const zc of [-6.5, 3]) {
        const x = s * 6.3,
          L = 5;
        k.box(x - 0.6, 0, zc - L / 2, x + 0.6, 0.7, zc + L / 2, OAK, { solid: true });
        k.box(x - 0.5, 0.7, zc - L / 2 + 0.1, x + 0.5, 0.72, zc + L / 2 - 0.1, "soil");
        for (let z = zc - L / 2 + 0.4; z < zc + L / 2 - 0.2; z += 0.55) k.inst(herbs, x + ((z * 7) % 0.3) - 0.15, 0.7, z, z * 1.3, 0.8 + ((z * 13) % 0.35));
      }
    // the workbenches' clutter: seedling pots, seed trays, jars, a mortar
    const pot = k.template("seedPot", (T) => {
      T.cyl(0, 0, 0, 0.16, 0.18, "#a8583a", { dBot: 0.13, n: 8 });
      T.sphere(0, 0.2, 0, 0.16, "#5a8a3a", { seg: 4 });
    });
    const tray = k.template("seedTray", (T) => {
      T.box(-0.3, 0, -0.2, 0.3, 0.07, 0.2, "#6a4a30");
      for (let i = 0; i < 6; i++) T.sphere(-0.2 + (i % 3) * 0.2, 0.09, i < 3 ? -0.08 : 0.08, 0.07, "#6a9a4a", { seg: 3 });
    });
    const jar = k.template("benchJar", (T) => {
      T.cyl(0, 0, 0, 0.22, 0.14, "#9ab89a", { n: 8 });
      T.cyl(0, 0.22, 0, 0.04, 0.1, "#6a4a30", { n: 8 });
    });
    const mortar = k.template("mortar", (T) => {
      T.cyl(0, 0, 0, 0.12, 0.22, "#8a8478", { dBot: 0.15, n: 10 });
      T.cyl(0.04, 0.05, 0, 0.22, 0.04, "#6a6458", { rot: [0, 0, -0.5], n: 5 });
    });
    const kinds = [pot, tray, jar, pot, mortar, tray, pot, jar];
    for (const x of [-2.6, 2.6])
      for (let i = 0; i < 16; i++) {
        const z = -6.4 + i * 0.72;
        k.inst(kinds[(i + (x > 0 ? 3 : 0)) % kinds.length], x + (((i * 5) % 3) - 1) * 0.25, 0.8, z, i * 0.7);
      }
  },
};
