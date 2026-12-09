// The Infirmary — a long whitewashed ward on the gallery floor: beds down
// both walls under tall windows, curtains on rails between them, and at the
// far end the healer's alcove (desk, cabinet, jars, a screen, drying herbs).
// The east door goes out onto the aqueduct walk.
import { beam } from "../builders.js";

const PI = Math.PI;
const W = 12,
  D = 26,
  H = 7;
const WEST = [-6.5, -3, 0.5, 4],
  EAST = [-10, -6.5, -3, 0.5, 4];

const props = [];
for (const z of WEST) props.push({ type: "bed", at: [-4.9, z], yaw: -PI / 2, color: "#7a6a52" });
for (const z of EAST) props.push({ type: "bed", at: [4.9, z], yaw: PI / 2, color: "#5a6a7a" });
[-8.25, -4.75, -1.25, 2.25, 5.75].forEach((z, i) => props.push({ type: "curtain", at: [-4.9, z], len: 2.2, open: i % 2 === 1, color: "#c9c2ae" }));
[-11.75, -8.25, -4.75, -1.25, 2.25, 5.75].forEach((z, i) => props.push({ type: "curtain", at: [4.9, z], len: 2.2, open: i % 2 === 0, color: "#c9c2ae" }));
props.push(
  // the healer's alcove
  { type: "table", at: [-2, 10.4], w: 1.6, d: 0.9, candles: true },
  { type: "books", at: [-2.4, 0.78, 10.3] },
  { type: "chair", at: [-2, 11.25] },
  { type: "cabinet", at: [-4.4, 12.55] },
  { type: "shelfWall", at: [-0.2, 1.6, D / 2], w: 1.6 },
  { type: "shelfWall", at: [2.0, 1.6, D / 2], w: 1.6 },
  { type: "screen", at: [1.6, 7.6] },
  { type: "bed", at: [4.6, 11.6], yaw: PI / 2, color: "#4f6a4a" },
  { type: "pottedPlant", at: [-5.4, 8.2] },
  { type: "candelabra", at: [0, 7.0] },
  { type: "candelabra", at: [0, -11.6] },
  { type: "portrait", at: [-W / 2, 2.6, -11.2 + 2.2], yaw: -PI / 2, seed: 41, w: 0.9, h: 1.1 },
  { type: "torch", at: [W / 2, 2.8, 11.4], yaw: PI / 2 },
);

export default {
  id: "infirmary",
  name: "Infirmary",
  floor: 1,
  dimensions: { w: W, d: D, h: H },
  theme: {
    mood: "Clean linen and bitter herbs; quiet but for someone's breathing",
    fill: { color: "#8a887c", ground: "#24211c", intensity: 0.5 },
    lights: [
      { at: [0, 5.5, -3], color: "#efe8d8", intensity: 0.85, range: 18 },
      { at: [-1.5, 3.5, 10.5], color: "#ffb870", intensity: 0.9, range: 9, flicker: 0.1 },
    ],
    fog: { color: "#100f0d", start: 14, end: 50 },
    clear: "#060605",
  },
  shell: {
    wall: "plaster",
    floor: "paleFlag",
    ceiling: "timber",
    t: 1,
    skirtMat: "paleStone",
    openings: [
      ...[-8.25, -1.25, 5.75].map((z) => ({ side: "e", at: z, y0: 1.7, w: 1.4, h: 3.8, arch: "pointed", kind: "window", shaft: 4 })),
      ...[-4.75, 2.25].map((z) => ({ side: "w", at: z, y0: 1.7, w: 1.4, h: 3.8, arch: "pointed", kind: "window", shaft: 4 })),
    ],
  },
  exits: [
    { id: "gallery", to: "gatehouseAtrium", side: "w", at: -11, w: 2, h: 3.4, arch: "round", door: "single", spawn: [12, 7, 8], facing: -PI / 2 },
    { id: "aqueduct", to: "aqueductWalk", side: "e", at: 9, w: 2, h: 3.4, arch: "round", door: "single", spawn: [33.8, 0, 0], facing: -PI / 2 },
  ],
  props,
  npcSpawns: [
    {
      id: "corran", name: "Healer Ilse Corran", role: "healer", at: [-2.6, 12.1], facing: PI,
      lines: [
        "Sky-race season. I've a bed kept for every broken wrist Galecrest will bring me.",
        "If it's burns, sit. If it's an Emberhold student with burns, sit and don't tell me how.",
        "The bitterroot's drying on the rack. Don't eat it, whatever Stonereach tells you.",
      ],
    },
    {
      id: "tolley", name: "Bram Tolley", role: "student", order: "stonereach", at: [3.4, -3.8], facing: -PI / 2,
      lines: ["I fell off the glasshouse roof. I was not trying to get on the glasshouse roof."],
    },
    {
      id: "lark", name: "Saffi Lark", role: "student", order: "galecrest", at: [-3.1, 1.6], facing: PI / 2,
      lines: ["I'm visiting. Mostly I'm here because the Infirmary has the best view of the aqueduct."],
    },
  ],
  interactables: [
    {
      kind: "inspect", id: "ledger", at: [-2, 1, 9.7], r: 1.8, label: "Read the remedy ledger",
      title: "THE REMEDY LEDGER",
      text: "Frost-nip: warm stone and patience. Ember-burn: tidewater and silence. Wind-fall: splints, and a word with their Order. Root-sickness: ask Stonereach what they ate.",
    },
  ],

  build(k) {
    // a drying rack of herbs along the alcove's west wall
    beam(k, [-W / 2, 2.7, 9.2], [-W / 2 + 0.5, 2.7, 9.2], 0.08, 0.08, "darkWood");
    beam(k, [-W / 2, 2.7, 12.4], [-W / 2 + 0.5, 2.7, 12.4], 0.08, 0.08, "darkWood");
    beam(k, [-W / 2 + 0.45, 2.7, 9.2], [-W / 2 + 0.45, 2.7, 12.4], 0.06, 0.06, "darkWood");
    const bundle = k.template("herbBundle", (T) => {
      T.cyl(0, -0.45, 0, 0.45, 0.16, "#5a6b3a", { dBot: 0.04, dTop: 0.18, n: 6, jitter: 0.3 });
      T.cyl(0, -0.05, 0, 0.08, 0.05, "#8a6a42", { n: 5 });
    });
    for (let z = 9.5; z < 12.3; z += 0.45) k.inst(bundle, -W / 2 + 0.45, 2.66, z, z * 3);
    // the roof's beams
    for (let z = -12; z <= 12; z += 3) beam(k, [-W / 2, H - 0.3, z], [W / 2, H - 0.3, z], 0.3, 0.4, "darkWood");
  },
};
