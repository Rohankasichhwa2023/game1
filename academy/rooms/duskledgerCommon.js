// Duskledger Common Room — a merchant-guild hall: a great map table in the
// middle, painted with islands, ports and the routes between them; ledger
// shelves floor to ceiling; lanterns hanging on long chains; and round three
// sides a mezzanine where you can lean on the rail and watch everyone below.
// Duskledger: ambition and cunning.
import { WALL_YAW, beam, balustrade, pillar, stairs, fireplace } from "../builders.js";
import { HOUSES } from "../state.js";
import { guildMap } from "../art.js";

const PI = Math.PI;
const W = 18,
  D = 24,
  H = 9,
  MZ = 4; // the mezzanine's floor
const O = HOUSES.duskledger;
const WOOD = "#2a2438",
  BONE = "#e8e0cc",
  SILVER = "#b9c1cc",
  INDIGO = "#232a5c";

export default {
  id: "duskledgerCommon",
  name: "Duskledger Common Room",
  floor: 0,
  dimensions: { w: W, d: D, h: H },
  theme: {
    mood: "Lamplight on old paper; quiet voices; somebody always watching from the rail",
    fill: { color: "#4a4a6a", ground: "#0c0c16", intensity: 0.42 },
    lights: [
      { at: [0, 5, 0.5], color: "#ffcf8a", intensity: 1.1, range: 14, flicker: 0.08 },
      { at: [0, 7.5, 10.5], color: "#a8b8ff", intensity: 0.8, range: 18, flicker: 0.03 },
      { at: [0, 4, -8], color: O.glow, intensity: 0.7, range: 16, flicker: 0.03 },
    ],
    fog: { color: "#08080f", start: 18, end: 70 },
    clear: "#050508",
  },
  shell: {
    wall: "stone",
    floor: "paleFlag",
    ceiling: "timber",
    t: 1.2,
    openings: [-8, -2.5].flatMap((at) => [
      { side: "e", at, y0: 5.2, w: 1.2, h: 2.8, arch: "pointed", kind: "window" },
      { side: "w", at, y0: 5.2, w: 1.2, h: 2.8, arch: "pointed", kind: "window" },
    ]),
  },
  exits: [
    { id: "wing", to: "dormitoryWing", side: "s", at: 0, w: 2.2, h: 3.4, arch: "round", spawn: [-8, 0, 2.2], facing: PI },
  ],
  props: [
    { type: "rug", at: [0, 0.5], w: 7, d: 5, field: INDIGO, border: BONE },
    { type: "banner", house: "duskledger", at: [-3.5, 7.6, -D / 2], yaw: PI, w: 1.6, h: 4.2 },
    { type: "banner", house: "duskledger", at: [3.5, 7.6, -D / 2], yaw: PI, w: 1.6, h: 4.2 },
    { type: "crest", house: "duskledger", at: [0, 6.6, D / 2], w: 1.6, h: 1.9 },
    ...[[-3, -6], [3, -6], [-3, 0.5], [3, 0.5], [0, 5.5]].map(([x, z]) => ({ type: "hangingLantern", at: [x, 5.6, z], chain: H - 5.6 })),
    // the counting desk, the strongboxes, a corner to sit and scheme in
    { type: "desk", at: [-6.6, -7.5], yaw: PI / 2 },
    { type: "chair", at: [-7.5, -7.5], yaw: PI / 2 },
    { type: "table", at: [3.8, -7.5], w: 1.0, d: 0.8, h: 0.5 },
    { type: "armchair", at: [3.8, -9.0], yaw: PI, color: "#2a3060" },
    { type: "armchair", at: [3.8, -6.0], color: "#2a3060" },
    { type: "armchair", at: [2.3, -7.5], yaw: -PI / 2, color: "#3a3f6a" },
    // up on the mezzanine
    { type: "desk", at: [-3, 10.6], y: MZ },
    { type: "desk", at: [3, 10.6], y: MZ },
  ].map((p) => (p.y !== undefined ? { ...p, at: [p.at[0], p.y, p.at[1]] } : p)),
  npcSpawns: [
    {
      id: "corriveau", name: "Lise Corriveau", role: "student", order: "duskledger", at: [1.8, -1.9], facing: 0.4,
      lines: [
        "Every port on this table, somebody in this house has a cousin in. That's not luck. That's two hundred years of writing letters.",
        "Ambition's just a plan you haven't told anyone yet.",
      ],
    },
    {
      id: "vantrel", name: "Odo Vantrel", role: "student", order: "duskledger", at: [2, 9.5], y: MZ, facing: PI,
      lines: ["Best seat in the house, the rail. You see who talks to who. You see who doesn't."],
    },
  ],
  interactables: [
    {
      kind: "inspect", id: "map", at: [0, 1, -1.4], r: 2.6, label: "Study the map table",
      title: "THE MAP TABLE",
      text: "Islands, ports and the sea-roads between them, each route inked in by the student who first worked out what it was worth. The silver ships are moved every morning. Nobody admits to moving them.",
    },
    {
      kind: "inspect", id: "ledgers", at: [W / 2 - 1.3, 1, 1.2], r: 2.0, label: "Read the ledgers",
      title: "THE LEDGERS",
      text: "Debts, favours, promises and the dates they fall due — every one of them owed to the house, and every one of them kept.",
    },
  ],

  build(k, room) {
    for (let z = -10; z <= 10; z += 4) beam(k, [-W / 2, H - 0.35, z], [W / 2, H - 0.35, z], 0.35, 0.5, "darkWood");
    // the mezzanine round three sides, on pillars, with a rail and the stair up
    k.box(-W / 2, MZ - 0.35, 9, W / 2, MZ, D / 2, "planks", { solid: true });
    k.box(6, MZ - 0.35, -4, W / 2, MZ, 9, "planks", { solid: true });
    k.box(-W / 2, MZ - 0.35, -4, -6, MZ, 9, "planks", { solid: true });
    k.box(-6, MZ - 0.55, 8.85, 6, MZ - 0.35, 9.05, "darkWood");
    for (const x of [-6, 6]) k.box(x - 0.1, MZ - 0.55, -4, x + 0.1, MZ - 0.35, 9.05, "darkWood");
    for (const [x, z] of [[-6, -3.5], [-6, 2.5], [-6, 9], [6, -3.5], [6, 2.5], [6, 9], [-2, 9], [2, 9]]) pillar(k, x, z, { r: 0.26, h: MZ - 0.35, mat: "paleStone" });
    const rail = { mat: "paleStone", color: "#d8d2c0" };
    balustrade(k, -6, 9, 6, 9, MZ, rail);
    balustrade(k, -6, -4, -6, 9, MZ, rail);
    balustrade(k, 6, -4, 6, 9, MZ, rail);
    balustrade(k, -W / 2, -4, -6, -4, MZ, rail);
    k.at(7.5, -4 - 20 * 0.365, 0, () => stairs(k, { w: 2.4, n: 20, rise: MZ / 20, run: 0.365, rails: ["left"], mat: "paleStone", railColor: "#d8d2c0" }));
    // the hearth under the mezzanine
    k.at(0, D / 2, WALL_YAW.n, () => fireplace(k, { w: 2.2, h: 1.8, depth: 0.9, mat: "paleStone" }));

    // ledger shelves floor to ceiling: under the mezzanine, and again on it
    const ledgers = k.template("ledgerShelf", (Tm) => {
      const w = 2.3,
        h = 3.3,
        d = 0.45;
      Tm.box(-w / 2, 0, -d / 2, -w / 2 + 0.07, h, d / 2, WOOD);
      Tm.box(w / 2 - 0.07, 0, -d / 2, w / 2, h, d / 2, WOOD);
      Tm.box(-w / 2, h - 0.08, -d / 2 - 0.04, w / 2, h, d / 2, WOOD);
      Tm.box(-w / 2, 0, d / 2 - 0.03, w / 2, h, d / 2, WOOD);
      const C = [BONE, INDIGO, "#1a1a22", "#3a3f6a", "#d8cfb8"];
      for (let r = 0; r < 6; r++) {
        const y0 = 0.1 + r * 0.53;
        Tm.box(-w / 2, y0 - 0.04, -d / 2, w / 2, y0, d / 2, WOOD);
        let x = -w / 2 + 0.1,
          i = r * 7;
        while (x < w / 2 - 0.16) {
          const bw = 0.07 + (i % 3) * 0.015;
          Tm.box(x, y0, -d / 2 + 0.04, x + bw, y0 + 0.4, d / 2 - 0.06, C[(i * 7 + r) % C.length]);
          Tm.box(x, y0 + 0.28, -d / 2 + 0.035, x + bw, y0 + 0.31, -d / 2 + 0.045, SILVER);
          x += bw + 0.006;
          i++;
        }
      }
    });
    const shelf = (x, y, z, yaw) => {
      k.inst(ledgers, x, y, z, yaw);
      const along = Math.abs(Math.sin(yaw)) > 0.5;
      if (along) k.solid(x - 0.25, y, z - 1.15, x + 0.25, y + 3.3, z + 1.15);
      else k.solid(x - 1.15, y, z - 0.25, x + 1.15, y + 3.3, z + 0.25);
    };
    for (const x of [-6.4, -3.7, 3.7, 6.4]) shelf(x, 0, D / 2 - 0.25, 0);
    for (const z of [-1.5, 1.2, 3.9, 6.6]) {
      shelf(W / 2 - 0.25, 0, z, PI / 2);
      shelf(-W / 2 + 0.25, 0, z, -PI / 2);
    }
    for (const x of [-7.6, -5.1, -2.6, 2.6, 5.1, 7.6]) shelf(x, MZ, D / 2 - 0.25, 0);
    for (const z of [0, 3, 6]) {
      shelf(W / 2 - 0.25, MZ, z, PI / 2);
      shelf(-W / 2 + 0.25, MZ, z, -PI / 2);
    }

    // the map table: a painted map under the lamps, silver ships and brass dividers on it
    k.at(0, 0.5, 0, () => {
      k.box(-2.3, 0.8, -1.5, 2.3, 0.9, 1.5, "darkWood", { solid: true });
      for (const [x, z] of [[-2, -1.2], [2, -1.2], [-2, 1.2], [2, 1.2]]) k.box(x - 0.12, 0, z - 0.12, x + 0.12, 0.8, z + 0.12, "darkWood");
      k.box(-2.0, 0.08, -1.2, 2.0, 0.16, 1.2, "darkWood");
      const map = k.paintMat("guildMap", guildMap(4), { size: 512, h: 340 });
      k.flat(-2.15, -1.38, 2.15, 1.38, 0.905, map);
      k.box(-2.3, 0.9, -1.5, 2.3, 0.95, -1.4, "darkWood");
      k.box(-2.3, 0.9, 1.4, 2.3, 0.95, 1.5, "darkWood");
      k.box(-2.3, 0.9, -1.4, -2.2, 0.95, 1.4, "darkWood");
      k.box(2.2, 0.9, -1.4, 2.3, 0.95, 1.4, "darkWood");
      const ship = k.template("shipToken", (Tm) => {
        Tm.box(-0.09, 0, -0.035, 0.09, 0.05, 0.035, SILVER);
        Tm.box(-0.005, 0.05, -0.005, 0.005, 0.18, 0.005, SILVER);
        Tm.box(-0.004, 0.08, -0.05, 0.004, 0.16, 0.05, BONE);
      });
      for (const [x, z, a] of [[-1.2, -0.5, 0.4], [0.3, 0.6, -1.1], [1.4, -0.3, 2.2], [-0.4, -0.9, 1.0], [0.9, 0.9, 0.2]]) k.inst(ship, x, 0.905, z, a);
      const dividers = k.template("dividers", (Tm) => {
        Tm.box(-0.01, 0, -0.01, 0.01, 0.02, 0.3, "#a9853f", { rot: [0, 0.25, 0] });
        Tm.box(-0.01, 0, -0.01, 0.01, 0.02, 0.3, "#a9853f", { rot: [0, -0.25, 0] });
      });
      k.inst(dividers, -1.7, 0.905, 0.7, 0.6);
    });
    // a balance on the counting desk, strongboxes in the corner
    const scales = k.template("scales", (Tm) => {
      Tm.cyl(0, 0, 0, 0.04, 0.2, SILVER, { n: 8 });
      Tm.cyl(0, 0.04, 0, 0.4, 0.03, SILVER, { n: 5 });
      Tm.box(-0.25, 0.43, -0.01, 0.25, 0.45, 0.01, SILVER);
      for (const x of [-0.24, 0.24]) Tm.cyl(x, 0.22, 0, 0.02, 0.16, SILVER, { dBot: 0.1, n: 8 });
    });
    k.inst(scales, -6.6, 0.8, -7.0);
    const chest = k.template("strongbox", (Tm) => {
      Tm.box(-0.45, 0, -0.3, 0.45, 0.55, 0.3, INDIGO);
      for (const x of [-0.3, 0, 0.3]) Tm.box(x - 0.03, -0.01, -0.31, x + 0.03, 0.56, 0.31, SILVER);
      Tm.box(-0.08, 0.3, -0.32, 0.08, 0.44, -0.3, "#a9853f");
    });
    for (const [x, z, a] of [[-8.1, -10.9, 0.1], [-7.0, -11.1, -0.05], [-8.2, -9.8, PI / 2]]) {
      k.inst(chest, x, 0, z, a);
      k.solid(x - 0.45, 0, z - 0.45, x + 0.45, 0.55, z + 0.45);
    }
  },
};
