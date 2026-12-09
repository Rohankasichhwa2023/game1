// Gryffinmarch Common Room — a round war-hall of charcoal stone: a sunken
// hearth pit in the middle with a copper hood over the fire, banners of the
// hound hanging from the roof beams, weapon racks of blunted practice steel,
// and through the far arch a balcony over the house's training yard below.
// Gryffinmarch: courage and action.
import { roundShell, roundPoint, beam, balustrade, wallBanner } from "../builders.js";
import { HOUSES } from "../state.js";

const PI = Math.PI;
const R = 10,
  N = 14,
  H = 9,
  T = 1.2;
const DOOR = 7, // the side facing -z: back to the Dormitory Wing
  YARD = 0; // the side facing +z: the balcony over the yard
const PIT = 3.4, // the pit: the floor steps down 0.4 at PIT, again at PIT_IN
  PIT_IN = 2.8;
const AP = R * Math.cos(PI / N);
const RACK = roundPoint(N, 4, AP - 1.6); // where you stand to look at the east rack
const O = HOUSES.cindermarch;
const IRON = "#2b2b2e",
  COPPER = "#b8693a",
  WOOD = "#4a3424";

export default {
  id: "cindermarchCommon",
  name: "Gryffinmarch Common Room",
  floor: 0,
  dimensions: { w: 2 * R, d: 2 * R, h: H },
  theme: {
    mood: "Smoke, copper, the roar of the pit fire; the clash of practice steel from the yard",
    fill: { color: "#5a4234", ground: "#140c08", intensity: 0.38 },
    lights: [
      { at: [0, 0.6, 0], color: O.glow, intensity: 1.7, range: 18, flicker: 0.25 },
      { at: [0, 6.5, 5.5], color: "#ff9a50", intensity: 0.8, range: 20, flicker: 0.08 },
      { at: [0, 2.6, AP + 4], color: "#ffa060", intensity: 0.9, range: 24, flicker: 0.15 },
    ],
    fog: { color: "#0c0806", start: 18, end: 75 },
    clear: "#070504",
  },
  exits: [
    { id: "wing", to: "dormitoryWing", pos: [0, 0, -(AP - 1.1)], r: 1.9, spawn: [4, 0, 2.2], facing: PI },
  ],
  props: [
    // benches round the pit, facing the fire
    ...[[PI / 2, 4.4], [-PI / 2, 4.4], [PI / 4, 5.6], [-PI / 4, 5.6]].map(([a, d]) => ({ type: "bench", at: [Math.sin(a) * d, Math.cos(a) * d], yaw: a + PI / 2, len: 3 })),
    { type: "rug", at: [6.4, 0], w: 2.4, d: 3.4, field: "#3a2a20", border: COPPER },
    { type: "rug", at: [-6.4, 0], w: 2.4, d: 3.4, field: "#3a2a20", border: COPPER },
    { type: "table", at: [-6.4, -3.6], w: 1.4, d: 1.0, candles: true },
    { type: "chair", at: [-6.4, -2.7] },
    { type: "crest", house: "cindermarch", at: [0, 5.4, -AP], yaw: PI, w: 1.4, h: 1.7 },
    { type: "barrel", at: [6.2, -5.6] },
    { type: "crate", at: [7.0, -4.7], yaw: 0.3 },
  ],
  npcSpawns: [
    {
      id: "brask", name: "Brask Holloway", role: "student", order: "cindermarch", at: [3.8, 4.6], facing: -2.4,
      lines: [
        "Whoever banks the pit fire last at night goes first in the yard in the morning. House rule.",
        "We drill on the yard whatever the weather. Sky-race season, we drill on the roofs.",
      ],
    },
    {
      id: "ida", name: "Ida Fenwick", role: "student", order: "cindermarch", at: [-3.0, 6.9], facing: 2.6,
      lines: ["Hound on the banner because a hound goes in first and doesn't stop to ask why. Mostly that's a compliment."],
    },
  ],
  interactables: [
    {
      kind: "inspect", id: "pit", at: [0, 0.4, -3.9], r: 2.2, label: "Look into the hearth pit",
      title: "THE PIT FIRE",
      text: "It has not gone out since the house was founded — or so Gryffinmarch says. Every first-year carries one log down the steps on their first night.",
    },
    {
      kind: "inspect", id: "rack", at: [RACK.x, 1, RACK.z], r: 2.0, label: "Look over the practice blades",
      title: "THE RACKS",
      text: "Blunted swords, ash spears, shields dented a hundred times. Each has a name burned into the grip, and a list of who has broken it.",
    },
  ],

  build(k, room) {
    roundShell(k, {
      R, n: N, h: H, t: T, wall: "darkStone", floor: null, ceiling: "timber",
      openings: [
        { seg: DOOR, w: 2.6, h: 3.8, arch: "round", kind: "door", door: "double" },
        { seg: YARD, w: 3.6, h: 4.6, arch: "round", kind: "arch", void: false },
        { seg: 3, y0: 5, w: 0.6, h: 2.4, arch: "round", kind: "window" },
        { seg: 11, y0: 5, w: 0.6, h: 2.4, arch: "round", kind: "window" },
      ],
    });
    // the floor, stepping down twice into the pit
    const E = R + T;
    k.box(-E, -0.5, -E, E, 0, -PIT, "flagstone", { solid: true });
    k.box(-E, -0.5, PIT, E, 0, E, "flagstone", { solid: true });
    k.box(-E, -0.5, -PIT, -PIT, 0, PIT, "flagstone", { solid: true });
    k.box(PIT, -0.5, -PIT, E, 0, PIT, "flagstone", { solid: true });
    const ring = (a, b, y0, y1, mat) => {
      k.box(-a, y0, -a, a, y1, -b, mat, { solid: true, walkOver: true });
      k.box(-a, y0, b, a, y1, a, mat, { solid: true, walkOver: true });
      k.box(-a, y0, -b, -b, y1, b, mat, { solid: true, walkOver: true });
      k.box(b, y0, -b, a, y1, b, mat, { solid: true, walkOver: true });
    };
    ring(PIT, PIT_IN, -0.9, -0.4, "darkStone");
    k.box(-PIT_IN, -1.3, -PIT_IN, PIT_IN, -0.8, PIT_IN, "darkStone", { solid: true });
    k.box(-PIT - 0.08, -0.02, -PIT - 0.08, PIT + 0.08, 0.02, -PIT, "iron");
    k.box(-PIT - 0.08, -0.02, PIT, PIT + 0.08, 0.02, PIT + 0.08, "iron");
    k.box(-PIT - 0.08, -0.02, -PIT, -PIT, 0.02, PIT, "iron");
    k.box(PIT, -0.02, -PIT, PIT + 0.08, 0.02, PIT, "iron");
    // the fire bowl, and the copper hood and flue over it
    const bowl = k.template("fireBowl", (Tm) => {
      Tm.cyl(0, 0, 0, 0.55, 2.3, "#3a3634", { dTop: 2.4, n: 14 });
      Tm.cyl(0, 0.5, 0, 0.06, 2.0, "#ff5a1f", { n: 14, glow: true });
      for (const [x, z, s] of [[0, 0, 1.3], [-0.45, 0.2, 0.9], [0.5, -0.15, 1], [0.1, 0.5, 0.8], [-0.2, -0.5, 0.85]]) {
        Tm.cyl(x, 0.52, z, 1.0 * s, 0.42 * s, "#ff8a2a", { dTop: 0, n: 6, glow: true });
        Tm.cyl(x, 0.52, z, 0.65 * s, 0.24 * s, "#ffd27a", { dTop: 0, n: 6, glow: true });
      }
    });
    k.inst(bowl, 0, -0.8, 0);
    k.solid(-1.2, -0.8, -1.2, 1.2, 0.4, 1.2);
    k.pool(0, -0.8, 0, 3.0, O.glow, "up");
    const hood = k.template("cinderHood", (Tm) => {
      Tm.cyl(0, 0, 0, 1.4, 3.2, COPPER, { dTop: 0.9, n: 16 });
      Tm.torus(0, 0, 0, 3.2, 0.08, "#8a4a26", { n: 24 });
      Tm.cyl(0, 1.4, 0, H - 6.2 - 1.4, 0.85, "#7a4426", { n: 12 });
    });
    k.inst(hood, 0, 6.2, 0);
    for (let i = 0; i < 4; i++) {
      const a = PI / 4 + (i * PI) / 2;
      beam(k, [Math.sin(a) * 1.5, 6.3, Math.cos(a) * 1.5], [Math.sin(a) * 2.6, H, Math.cos(a) * 2.6], 0.06, 0.06, "iron");
    }
    // the roof beams, and the house's banners hanging from them round the pit
    for (let i = 0; i < N; i++) {
      const p = roundPoint(N, i + 0.5, R - 0.4);
      beam(k, [0, H - 0.35, 0], [p.x, H - 0.35, p.z], 0.35, 0.5, "darkWood");
    }
    for (let i = 0; i < 4; i++) {
      const p = roundPoint(4, i + 0.5, 5.4);
      k.at(p.x, p.z, p.yaw, () => wallBanner(k, "cindermarch", 0, H - 0.6, 0, 1.3, 3.6)); // (facing the pit)
    }
    // banners on the walls either side of the yard arch, shields between
    for (const s of [1, 13]) {
      const p = roundPoint(N, s, AP);
      k.at(p.x, p.z, p.yaw, () => wallBanner(k, "cindermarch", 0, 6.8, -0.06, 1.5, 4.2));
    }
    const shield = k.template("roundShield", (Tm) => {
      Tm.cyl(0, 0, 0, 0.08, 1.0, "#5a3a24", { rot: [PI / 2, 0, 0], center: true, n: 16 });
      Tm.torus(0, 0, -0.04, 1.0, 0.05, COPPER, { rot: [PI / 2, 0, 0], n: 16 });
      Tm.sphere(0, 0, -0.06, 0.22, COPPER, { seg: 6 });
    });
    for (const s of [2, 5, 9, 12]) {
      const p = roundPoint(N, s, AP - 0.06);
      k.inst(shield, p.x, 3.3, p.z, p.yaw);
    }
    // the weapon racks
    const rack = k.template("weaponRack", (Tm) => {
      for (const x of [-1.2, 1.2]) Tm.box(x - 0.07, 0, -0.07, x + 0.07, 2.0, 0.07, WOOD);
      Tm.box(-1.3, 1.85, -0.09, 1.3, 1.97, 0.09, WOOD);
      Tm.box(-1.3, 0.35, -0.35, 1.3, 0.45, 0.05, WOOD);
      for (let i = 0; i < 4; i++) {
        const x = -0.9 + i * 0.6;
        Tm.cyl(x, 0.45, -0.25, 2.1, 0.05, "#8a6a44", { n: 6, rot: [0.1, 0, 0] });
        Tm.cyl(x, 2.5, -0.05, 0.3, 0.09, "#9aa0a6", { dTop: 0, n: 4, rot: [0.1, 0, 0] });
      }
      for (const x of [-0.6, 0.6]) {
        Tm.box(x - 0.04, 0.9, -0.2, x + 0.04, 1.75, -0.17, "#a6acb2");
        Tm.box(x - 0.16, 0.86, -0.21, x + 0.16, 0.9, -0.15, IRON);
        Tm.box(x - 0.025, 0.62, -0.2, x + 0.025, 0.86, -0.17, "#5a3a24");
      }
    });
    for (const s of [4, 10]) {
      const p = roundPoint(N, s, AP - 0.45);
      k.at(p.x, p.z, p.yaw, () => {
        k.inst(rack, 0, 0, 0);
        k.solid(-1.35, 0, -0.45, 1.35, 2.2, 0.2);
      });
    }

    // the balcony out through the yard arch, and the training yard far below
    k.at(0, AP, 0, () => {
      k.box(-3.4, -0.5, T, 3.4, 0, T + 3.4, "flagstone", { solid: true, skip: ["-y"] });
      k.box(-3.4, -1.1, T, 3.4, -0.5, T + 3.4, "darkStone");
      balustrade(k, -3.4, T + 3.3, 3.4, T + 3.3, 0, { mat: "darkStone", color: "#4a4440" });
      balustrade(k, -3.3, T, -3.3, T + 3.4, 0, { mat: "darkStone", color: "#4a4440" });
      balustrade(k, 3.3, T, 3.3, T + 3.4, 0, { mat: "darkStone", color: "#4a4440" });
      for (const x of [-2.6, 0, 2.6]) beam(k, [x, -0.6, T + 3.2], [x, -3.0, T + 0.2], 0.25, 0.25, "darkStone");
      // the yard: sand, a ring of posts, straw targets, practice dummies, walls round it
      const Y = -7,
        z0 = T,
        z1 = T + 22;
      k.box(-14, Y - 0.5, z0, 14, Y, z1, "soil", { skip: ["-y"] });
      k.box(-14, Y, z0 - 0.5, 14, 0, z0, "darkStone");
      k.box(-15, Y, z0, -14, 1, z1, "darkStone");
      k.box(14, Y, z0, 15, 1, z1, "darkStone");
      k.box(-15, Y, z1, 15, 1, z1 + 1, "darkStone");
      for (let x = -13; x <= 13; x += 2.6) k.box(x - 0.3, 0.8, z1, x + 0.3, 1.5, z1 + 1, "darkStone");
      const post = k.template("yardPost", (Tm) => {
        Tm.cyl(0, 0, 0, 1.4, 0.22, WOOD, { n: 6 });
      });
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * PI * 2;
        k.inst(post, Math.cos(a) * 7, Y, 12 + Math.sin(a) * 5);
      }
      const dummy = k.template("dummy", (Tm) => {
        Tm.cyl(0, 0, 0, 1.6, 0.14, WOOD, { n: 6 });
        Tm.cyl(0, 0.8, 0, 0.8, 0.55, "#b89a5a", { n: 8, jitter: 0.2 });
        Tm.sphere(0, 1.75, 0, 0.36, "#c2a868", { seg: 6 });
        Tm.box(-0.6, 1.3, -0.05, 0.6, 1.4, 0.05, WOOD);
      });
      for (const [x, z] of [[-3, 10], [0, 13], [3, 10], [-1.5, 16], [2, 16.5]]) k.inst(dummy, x, Y, z);
      const target = k.template("strawTarget", (Tm) => {
        Tm.cyl(0, 0, 0, 0.3, 1.4, "#c8b070", { rot: [PI / 2, 0, 0], center: true, n: 16 });
        Tm.cyl(0, 0, -0.16, 0.02, 0.9, "#8e1a1a", { rot: [PI / 2, 0, 0], center: true, n: 16 });
        Tm.cyl(0, 0, -0.17, 0.02, 0.35, "#d6a73a", { rot: [PI / 2, 0, 0], center: true, n: 12 });
      });
      for (const x of [-9, -6.5, 6.5, 9]) k.inst(target, x, Y + 1.4, z1 - 0.3);
      const torch = k.template("yardTorch", (Tm) => {
        Tm.cyl(0, 0, 0, 2.2, 0.1, IRON, { n: 5 });
        Tm.cyl(0, 2.2, 0, 0.2, 0.26, IRON, { dBot: 0.12, n: 6 });
        Tm.cyl(0, 2.3, 0, 0.5, 0.24, "#ff8a2a", { dTop: 0, n: 6, glow: true });
      });
      for (const [x, z] of [[-11, 6], [11, 6], [-11, 19], [11, 19]]) {
        k.inst(torch, x, Y, z);
        k.pool(x, Y, z, 3.2, "#ff9a4a", "up");
      }
    });
  },
};
