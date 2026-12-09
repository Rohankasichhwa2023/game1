// The Faculty Lounge — the staff's room off the atrium gallery: a deep
// fireplace, armchairs round a low table, shelves of their own books, an
// armillary sphere nobody admits to adjusting. The fire can be doused and
// lit again (it remembers).
import { fireplace, WALL_YAW } from "../builders.js";

const PI = Math.PI;
const W = 12,
  D = 10,
  H = 5;

export default {
  id: "facultyLounge",
  name: "Faculty Lounge",
  floor: 1,
  dimensions: { w: W, d: D, h: H },
  theme: {
    mood: "Firelight, old leather, pipe smoke; nobody is supposed to be in here",
    fill: { color: "#5a4232", ground: "#160e09", intensity: 0.32 },
    lights: [{ at: [0, 1.3, 3.5], color: "#ffb870", intensity: 0.75, range: 9, flicker: 0.12 }],
    fog: { color: "#0a0705", start: 12, end: 40 },
    clear: "#050302",
  },
  shell: {
    wall: "plaster",
    floor: "planks",
    ceiling: "darkWood",
    t: 0.9,
    skirtMat: "darkWood",
    corniceMat: "darkWood",
    openings: [
      { side: "n", at: -4.2, y0: 1.3, w: 1.4, h: 2.8, arch: "round", kind: "window" },
      { side: "n", at: 4.2, y0: 1.3, w: 1.4, h: 2.8, arch: "round", kind: "window" },
    ],
  },
  exits: [
    { id: "gallery", to: "gatehouseAtrium", side: "e", at: 0, w: 2, h: 3.2, arch: "round", door: "single", spawn: [-12, 7, 8], facing: PI / 2 },
    { id: "staffStair", to: "waitingVestibule", side: "s", at: -3.5, w: 1.6, h: 3, arch: "round", door: "single", label: "Down the staff stair", spawn: [2, 0, 2.5], facing: PI },
  ],
  props: [
    { type: "rug", at: [0, 1.2], w: 4.4, d: 3.6, field: "#5a1f1f", border: "#c99a3d" },
    { type: "armchair", at: [-1.5, 2.2], yaw: PI * 0.8, color: "#6b2a24" },
    { type: "armchair", at: [1.5, 2.2], yaw: -PI * 0.8, color: "#2a4a3a" },
    { type: "armchair", at: [-1.7, -0.6], yaw: PI * 0.25, color: "#3a3a5a" },
    { type: "armchair", at: [1.7, -0.6], yaw: -PI * 0.25, color: "#6b4a24" },
    { type: "table", at: [0, 0.8], w: 1.0, d: 0.8, h: 0.5 },
    { type: "books", at: [0.1, 0.5, 0.9] },
    { type: "bookshelf", at: [-W / 2 + 0.3, -2.2], yaw: -PI / 2, w: 2.6, h: 4.2, seed: 4 },
    { type: "bookshelf", at: [-W / 2 + 0.3, 1.6], yaw: -PI / 2, w: 2.6, h: 4.2, seed: 5 },
    { type: "table", at: [3.8, -3], w: 2.2, d: 1.1, candles: true },
    { type: "chair", at: [3.2, -2.1], yaw: PI },
    { type: "chair", at: [4.4, -2.1], yaw: PI },
    { type: "chair", at: [3.8, -3.9] },
    { type: "armillary", at: [4.6, 2.6] },
    { type: "portrait", at: [-1.8, 2.5, -D / 2], yaw: PI, seed: 31 },
    { type: "portrait", at: [1.2, 2.5, -D / 2], yaw: PI, seed: 32 },
    { type: "shelfWall", at: [W / 2, 2.2, 2.8], yaw: PI / 2, w: 1.4 },
    { type: "candles", at: [-1.4, 2.4, D / 2 - 0.6] },
    { type: "candles", at: [1.4, 2.4, D / 2 - 0.6] },
    { type: "torch", at: [W / 2, 2.6, -3], yaw: WALL_YAW.e, pool: true },
  ],
  npcSpawns: [
    {
      id: "thorne", name: "Master Edda Thorne", role: "faculty", at: [2.6, 3.0], facing: PI * 0.85,
      lines: [
        "This room is for faculty. You're very nearly faculty-shaped, I suppose. Don't touch the armillary.",
        "The glasshouses flooded again. Stonereach blames the aqueduct; the aqueduct, I am told, blames no one.",
        "If you douse the fire, light it again before Master Hale comes up. He sulks.",
      ],
    },
  ],

  build(k, room) {
    k.at(0, D / 2, 0, () => {
      room.fireAt = fireplace(k, { w: 2.2, h: 1.7, depth: 0.9, mat: "paleStone", breast: 2.0 });
    });
  },

  // the fire: E to douse it (its flames, its light, its glow on the floor) or light it again
  setup(room) {
    const { k, ctx } = room;
    const flames = k.tpls.get("hearthFlames");
    const light = k.lights.find((l) => l.name.endsWith("light1"));
    let lit = !ctx.flag("lounge.fireDoused");
    const show = () => {
      for (const m of [flames.lit, flames.glow]) if (m) m.setEnabled(lit);
      if (light) light.intensity = lit ? 0.75 : 0.0;
      const f = k.flicker.find((f) => f.l === light);
      if (f) f.base = lit ? 0.75 : 0;
    };
    show();
    room.inter.add({
      id: "fire",
      kind: "toggle",
      at: [room.fireAt[0], 1, room.fireAt[2] - 0.6],
      r: 2.2,
      label: () => (lit ? "Douse the fire" : "Light the fire"),
      use(c) {
        lit = !lit;
        c.setFlag("lounge.fireDoused", !lit);
        c.sfx.flame && lit ? c.sfx.flame(0) : c.sfx.door();
        show();
      },
    });
    return null;
  },
};
