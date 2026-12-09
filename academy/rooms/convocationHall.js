// The Convocation Hall — where the academy eats and gathers. Four long
// tables, one per Order, run toward the faculty dais under an enchanted
// vault: a slow aurora over a starfield, always night up there. Lanterns
// float over the tables, bobbing and turning (one instanced mesh, its
// matrices rewritten each frame). A side door on the dais leads to the
// Waiting Vestibule.
import { beam, WALL_YAW } from "../builders.js";
import { enchantedCeiling } from "../sky.js";
import { rng } from "../art.js";

const PI = Math.PI;
const W = 24,
  D = 50,
  H = 16,
  DAIS = 0.6;
const TABLES = [
  ["stonereach", -8.25],
  ["tidewatch", -2.75],
  ["emberhold", 2.75],
  ["galecrest", 8.25],
];
const T0 = -21,
  T1 = 11; // the tables run from z = T0 to T1

const props = [];
for (const [, x] of TABLES) {
  props.push({ type: "longTable", at: [x, (T0 + T1) / 2], len: T1 - T0 });
  props.push({ type: "bench", at: [x - 0.95, (T0 + T1) / 2], len: T1 - T0 });
  props.push({ type: "bench", at: [x + 0.95, (T0 + T1) / 2], len: T1 - T0 });
  for (let z = T0 + 2; z < T1; z += 4) props.push({ type: "candles", at: [x, 0.8, z] });
}
// the dais: the faculty's table and chairs, the lectern
props.push({ type: "longTable", at: [0, DAIS, 20.2], yaw: PI / 2, len: 14 });
for (let x = -6; x <= 6.01; x += 1.5) props.push({ type: "highChair", at: [x, DAIS, 21.4] });
for (const x of [-5, 0, 5]) props.push({ type: "candles", at: [x, DAIS + 0.8, 20.2] });
props.push({ type: "lectern", at: [0, DAIS, 17.4], yaw: PI });
// banners behind the dais, in the tables' order; torches between the windows
TABLES.forEach(([order], i) => props.push({ type: "banner", order, at: [[-10, -6.2, 6.2, 10][i], 14.5, D / 2], w: 1.9, h: 5 }));
for (const z of [-15, -7, 1, 9])
  for (const side of ["e", "w"]) props.push({ type: "torch", at: [side === "e" ? W / 2 : -W / 2, 4, z], yaw: WALL_YAW[side] });
props.push({ type: "torch", at: [-W / 2, 4.2, 17], yaw: WALL_YAW.w });
props.push({ type: "portrait", at: [-W / 2, 3.2, 21], yaw: WALL_YAW.w, seed: 11, w: 1.1, h: 1.4 });

export default {
  id: "convocationHall",
  name: "Convocation Hall",
  floor: 0,
  dimensions: { w: W, d: D, h: H },
  theme: {
    mood: "Lantern-light on long tables; the aurora moving overhead; the hum of four hundred voices",
    fill: { color: "#41506e", ground: "#2a1c12", intensity: 0.5 },
    lights: [
      { at: [0, 6.5, 19], color: "#ffb36a", intensity: 1.1, range: 18, flicker: 0.08 },
      { at: [0, 9, -2], color: "#ffbf7a", intensity: 1.0, range: 28, flicker: 0.05 },
      { at: [0, 8, -17], color: "#ffb36a", intensity: 0.9, range: 22, flicker: 0.06 },
    ],
    fog: { color: "#0c0b10", start: 22, end: 90 },
    clear: "#040408",
  },
  shell: {
    wall: "stone",
    floor: "flagstone",
    ceiling: null,
    t: 1.2,
    openings: [
      ...[-19, -11, -3, 5].flatMap((z) => [
        { side: "e", at: z, y0: 4.5, w: 2.4, h: 8.5, arch: "pointed", kind: "window" },
        { side: "w", at: z, y0: 4.5, w: 2.4, h: 8.5, arch: "pointed", kind: "window" },
      ]),
      { side: "n", at: 0, y0: 6.5, w: 6, h: 6, arch: "round", kind: "window" },
    ],
  },
  exits: [
    { id: "atrium", to: "gatehouseAtrium", side: "s", at: 0, w: 4, h: 5.4, arch: "round", spawn: [0, 0, 13.6], facing: PI },
    { id: "vestibule", to: "waitingVestibule", side: "e", at: 17, y0: DAIS, w: 2, h: 3.6, arch: "pointed", door: "single", spawn: [-2, 0, 0], facing: PI / 2 },
  ],
  props,
  npcSpawns: [
    {
      id: "venn", name: "Headmistress Aldra Venn", role: "faculty", at: [0, 22.8], y: DAIS, facing: PI,
      lines: [
        "The vault shows the sky over the ley-line as it was the night the first lantern was lit. It has never once shown rain.",
        "Points are won by the Order, not by the student. Remember that when you're tempted to show off.",
        "The sky-race trials begin when the passes clear. Galecrest have been insufferable all winter.",
      ],
    },
    {
      id: "hale", name: "Master Oswin Hale", role: "faculty", at: [-4.2, 22.8], y: DAIS, facing: PI,
      lines: ["Wardcraft is the art of being somewhere else when the blow lands. Mostly.", "If you see the Wardcraft hall's walls move, don't stand next to them."],
    },
    {
      id: "lusk", name: "Mistress Peri Lusk", role: "faculty", at: [4.4, 22.8], y: DAIS, facing: PI,
      lines: ["Nothing in my laboratory is edible. Nothing. I have to say it every year."],
    },
    {
      id: "rook", name: "Tamsin Rook", role: "student", order: "stonereach", at: [-5.5, -12], facing: 0.3,
      lines: ["Stonereach doesn't win quickly. We win eventually.", "The lanterns follow you if you sit alone. Nobody knows why. It's nice, though."],
    },
    {
      id: "pell", name: "Arin Pell", role: "student", order: "galecrest", at: [5.6, -4], facing: -0.6,
      lines: ["Sky-race hoops go up on the north ridge next month. I've been practising turns off the bell tower."],
    },
    {
      id: "dace", name: "Mira Dace", role: "student", order: "tidewatch", at: [0, 4], facing: PI,
      lines: ["Have you looked up yet? Properly? Lie on a bench some evening. It's worth it."],
    },
  ],
  interactables: [
    {
      kind: "inspect", id: "vault", at: [0, 1, -8], r: 3, label: "Look up at the vault",
      title: "THE AURORA VAULT",
      text: "No roof is up there that anyone can find: only the night over the peaks, the lights drifting across it, and stars that are not quite the stars outside.",
    },
  ],

  build(k, room) {
    // the dais, its three steps up across the hall's width
    k.box(-W / 2, 0, 16, W / 2, DAIS, D / 2, "paleFlag", { solid: true, skip: ["-y"] });
    k.box(-W / 2, 0, 15.1, W / 2, 0.4, 16, "paleStone", { solid: true, walkOver: true, skip: ["-y"] });
    k.box(-W / 2, 0, 14.2, W / 2, 0.2, 15.1, "paleStone", { solid: true, walkOver: true, skip: ["-y"] });
    k.flat(-7.5, 16.6, 7.5, 24, DAIS + 0.015, k.paintMat("rugDais", (ctx, w, h) => {
      ctx.fillStyle = "#4a1414";
      ctx.fillRect(0, 0, w, h);
      ctx.strokeStyle = "#c4a03c";
      ctx.lineWidth = w / 40;
      ctx.strokeRect(w * 0.04, h * 0.04, w * 0.92, h * 0.92);
    }));
    // a stone band where the walls meet the vault
    k.box(-W / 2, H - 0.6, D / 2 - 0.35, W / 2, H, D / 2, "paleStone");
    k.box(-W / 2, H - 0.6, -D / 2, W / 2, H, -D / 2 + 0.35, "paleStone");
    k.box(W / 2 - 0.35, H - 0.6, -D / 2, W / 2, H, D / 2, "paleStone");
    k.box(-W / 2, H - 0.6, -D / 2, -W / 2 + 0.35, H, D / 2, "paleStone");
    // hammer beams: they reach in from the walls and stop, leaving the sky clear
    for (let z = -22; z <= 22; z += 7.33) {
      for (const s of [-1, 1]) {
        const wx = s * (W / 2);
        k.box(Math.min(wx, wx - s * 0.6), 8.6, z - 0.3, Math.max(wx, wx - s * 0.6), 9.2, z + 0.3, "paleStone");
        beam(k, [wx, 11.6, z], [wx - s * 3.4, 11.6, z], 0.45, 0.55, "darkWood");
        beam(k, [wx - s * 0.3, 9.2, z], [wx - s * 3.2, 11.4, z], 0.3, 0.3, "darkWood");
        beam(k, [wx - s * 3.2, 11.6, z], [wx - s * 1.2, H - 0.6, z], 0.35, 0.4, "darkWood");
      }
    }
    enchantedCeiling(k, -W / 2, -D / 2, W / 2, D / 2, H, { tintA: "#2fe0a0", tintB: "#8a4ae0" });

    // floating lanterns over the tables
    const R = rng(4242);
    const lt = k.template("floatLantern", (T) => {
      T.box(-0.16, 0, -0.16, 0.16, 0.05, 0.16, "#8a6a32");
      T.box(-0.13, 0.05, -0.13, 0.13, 0.42, 0.13, "#ffcf7a", { glow: true });
      for (const [x, z] of [[-0.14, -0.14], [0.14, -0.14], [-0.14, 0.14], [0.14, 0.14]]) T.box(x - 0.015, 0.05, z - 0.015, x + 0.015, 0.42, z + 0.015, "#5a4422");
      T.cyl(0, 0.42, 0, 0.16, 0.36, "#8a6a32", { dTop: 0.05, n: 4 });
    });
    lt.animated = true;
    room.lanterns = [];
    for (let i = 0; i < 64; i++) {
      const [, tx] = TABLES[i % 4];
      const L = { x: tx + (R() - 0.5) * 4.2, y: 6.5 + R() * 4.5, z: T0 + R() * (T1 - T0 + 6), yaw: R() * PI, ph: R() * 10, sp: 0.6 + R() * 0.5 };
      room.lanterns.push(L);
      k.inst(lt, L.x, L.y, L.z, L.yaw);
    }
    room.lanternTpl = lt;
  },

  setup(room) {
    const { k, lanterns, lanternTpl } = room;
    return (dt, t) =>
      k.setMatrices(lanternTpl, (m) => {
        for (let i = 0; i < lanterns.length; i++) {
          const L = lanterns[i],
            o = i * 16;
          const a = L.yaw + t * 0.15 * L.sp,
            c = Math.cos(a),
            s = Math.sin(a);
          m[o] = c;
          m[o + 2] = -s;
          m[o + 8] = s;
          m[o + 10] = c;
          m[o + 12] = L.x + Math.sin(t * 0.21 * L.sp + L.ph) * 0.3;
          m[o + 13] = L.y + Math.sin(t * 0.7 * L.sp + L.ph) * 0.22;
          m[o + 14] = L.z + Math.cos(t * 0.17 * L.sp + L.ph) * 0.3;
        }
      });
  },
};
