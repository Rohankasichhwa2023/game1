// The Hall of Honors — a long gallery between the atrium and the Archive:
// glass cases of trophies in two rows, brass plaques on the walls, the
// founders in stone by the doors. In the middle of the floor is a square
// slot: pull the lever on the north wall and the Sky-Race Cup rises out of
// it on its column, lit from above (and stays up until you lower it).
import { WALL_YAW } from "../builders.js";

const PI = Math.PI;
const W = 28,
  D = 12,
  H = 8;

const PLAQUES = [
  ["Sky-Race Cup", "Galecrest · Year 1187"],
  ["The Kindled Shield", "Emberhold · Duelling, 1189"],
  ["The Patience Medal", "Tidewatch · under the ice, 1171"],
  ["The Root-Warden's Prize", "Stonereach · 1190"],
  ["The Founders' Lamp", "first lit · Year 912"],
  ["Wardcraft Laurels", "O. Hale, champion · 1175"],
  ["The Frost Rose", "the Glasshouse Medal · 1183"],
  ["The Long Night", "who kept the lanterns lit · 1160"],
];
const CASES = [
  [-9, -2.6, ["cup", "medal", "shield"], "galecrest"],
  [-4.5, -2.6, ["orb", "book"], "tidewatch"],
  [4.5, -2.6, ["shield", "cup"], "emberhold"],
  [9, -2.6, ["staff", "medal"], "stonereach"],
  [-9, 2.6, ["shield", "orb"], "tidewatch"],
  [-4.5, 2.6, ["cup", "cup", "medal"], "stonereach"],
  [4.5, 2.6, ["book", "orb"], "galecrest"],
  [9, 2.6, ["medal", "shield"], "emberhold"],
];

const props = [];
for (const [x, z, items, order] of CASES) props.push({ type: "displayCase", at: [x, z], w: 1.9, d: 0.8, items, order });
[-11, -7, 7, 11].forEach((x, i) => {
  props.push({ type: "plaque", at: [x, 1.7, D / 2], lines: PLAQUES[i] });
  props.push({ type: "plaque", at: [-x, 1.7, -D / 2], yaw: PI, lines: PLAQUES[i + 4] });
});
for (const x of [-9, 9]) {
  props.push({ type: "torch", at: [x, 3.1, D / 2], yaw: WALL_YAW.n });
  props.push({ type: "torch", at: [x, 3.1, -D / 2], yaw: WALL_YAW.s });
}
["emberhold", "tidewatch", "galecrest", "stonereach"].forEach((order, i) => {
  const x = -4.5 + i * 3;
  props.push({ type: "banner", order, at: [x, 7.6, i % 2 ? -D / 2 : D / 2], yaw: i % 2 ? PI : 0, w: 1.4, h: 3.2 });
});
props.push(
  { type: "statue", at: [-12, 3.6], yaw: PI / 2, pose: "raised", h: 2.2 },
  { type: "statue", at: [-12, -3.6], yaw: PI / 2, pose: "book", h: 2.2 },
  { type: "statue", at: [12, 3.6], yaw: -PI / 2, pose: "staff", h: 2.2 },
  { type: "statue", at: [12, -3.6], yaw: -PI / 2, pose: "raised", h: 2.2 },
);

export default {
  id: "hallOfHonors",
  name: "Hall of Honors",
  floor: 0,
  dimensions: { w: W, d: D, h: H },
  theme: {
    mood: "Polished brass and old glory; the hush of a museum",
    fill: { color: "#6a5844", ground: "#18120c", intensity: 0.4 },
    lights: [
      { at: [-7, 6, 0], color: "#ffbb78", intensity: 0.95, range: 16, flicker: 0.06 },
      { at: [7, 6, 0], color: "#ffbb78", intensity: 0.95, range: 16, flicker: 0.06 },
      { at: [0, 4.6, 0], color: "#cfe4ff", intensity: 0, range: 9 },
    ],
    fog: { color: "#0b0907", start: 18, end: 55 },
    clear: "#050403",
  },
  shell: { wall: "paleStone", floor: "paleFlag", ceiling: "darkWood", t: 1 },
  exits: [
    { id: "atrium", to: "gatehouseAtrium", side: "w", at: 0, w: 2.6, h: 4, arch: "pointed", spawn: [11.8, 0, -10], facing: -PI / 2 },
    { id: "archive", to: "archive", side: "e", at: 0, w: 2.6, h: 4, arch: "pointed", spawn: [-8.8, 0, -12], facing: PI / 2 },
  ],
  props,
  npcSpawns: [
    {
      id: "brask", name: "Odo Brask", role: "student", order: "stonereach", at: [-6.6, -4.5], facing: 0.4,
      lines: [
        "Stonereach has the fewest cups and the most plaques. Plaques are for things that took a long time.",
        "There's a lever by the north wall. Everybody pulls it the first time. Go on.",
      ],
    },
  ],
  interactables: [
    {
      kind: "lever", id: "cupLever", at: [0, D / 2 - 1.0], yaw: PI, flag: "honors.cupRaised",
      labels: ["Pull the lever", "Lower the Sky-Race Cup"],
      onChange: (on, ctx, room) => room.raiseCup(on, ctx),
    },
  ],

  build(k, room) {
    // the slot in the floor, and the column that rises from it
    k.box(-0.75, 0, -0.75, 0.75, 0.03, -0.62, "iron");
    k.box(-0.75, 0, 0.62, 0.75, 0.03, 0.75, "iron");
    k.box(-0.75, 0, -0.62, -0.62, 0.03, 0.62, "iron");
    k.box(0.62, 0, -0.62, 0.75, 0.03, 0.62, "iron");
    k.flat(-0.62, -0.62, 0.62, 0.62, 0.012, "void");
    room.cup = k.part(
      "skyCup",
      (T) => {
        T.box(-0.55, -1.3, -0.55, 0.55, 0.95, 0.55, "#a69d8c");
        T.box(-0.62, 0.95, -0.62, 0.62, 1.05, 0.62, "#c4a03c");
        T.cyl(0, 1.05, 0, 0.1, 0.36, "#c4a03c", { n: 14 });
        T.cyl(0, 1.15, 0, 0.3, 0.08, "#c4a03c", { n: 8 });
        T.cyl(0, 1.45, 0, 0.42, 0.5, "#d6b24a", { dBot: 0.14, n: 16 });
        T.torus(-0.28, 1.65, 0, 0.22, 0.03, "#d6b24a", { rot: [PI / 2, 0, 0], n: 12 });
        T.torus(0.28, 1.65, 0, 0.22, 0.03, "#d6b24a", { rot: [PI / 2, 0, 0], n: 12 });
        // the hoop on top: the sky-race's
        T.torus(0, 2.25, 0, 0.5, 0.035, "#bfe6ff", { rot: [PI / 2, 0, 0], n: 20, glow: true });
      },
      0, 0, 0,
    );
    room.cupSolid = k.solid(-0.6, 0, -0.6, 0.6, 2.4, 0.6);
  },

  setup(room) {
    const { k, ctx } = room;
    const light = k.lights.find((l) => l.name.endsWith("light3"));
    const DOWN = -2.45;
    const set = (v) => {
      room.cup.position.y = DOWN * (1 - v);
      if (light) light.intensity = 1.3 * v;
      room.cupSolid.off = v < 0.5;
    };
    set(ctx.flag("honors.cupRaised") ? 1 : 0);
    room.raiseCup = (on, c) => {
      const a = room.cup.position.y / DOWN; // (1 = down)
      k.tween(2.2, (t) => set(on ? (1 - a) + a * t : (1 - a) * (1 - t)));
      if (on) c.toast("THE SKY-RACE CUP<small>Galecrest's, these three years running. The hoop on top is from the first race, flown through by the founders' daughter.</small>", 5200);
    };
    return null;
  },
};
