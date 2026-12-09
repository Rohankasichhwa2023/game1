// The Covered Bridge — a timber-roofed bridge from the Archive to the Bell
// Tower, slung across a gorge high over the sea of cloud. Open sides between
// the posts, a lattice under the rails, the peaks all round.
import { beam } from "../builders.js";
import { outdoors } from "../sky.js";

const PI = Math.PI;
const W = 4.5,
  D = 40,
  H = 4.6;
const EAVE = 3.2;

const OUTSIDE = {
  fill: { color: "#c9d4e4", ground: "#4a4038", intensity: 0.95, dir: [0.3, 1, -0.2] },
  fog: { color: "#9aa6b6", start: 80, end: 900 },
  clear: "#9aa6b6",
  night: {
    fill: { color: "#3a4a6a", ground: "#0c0c12", intensity: 0.42 },
    fog: { color: "#121826", start: 50, end: 650 },
    clear: "#0b0e16",
  },
};

export default {
  id: "coveredBridge",
  name: "Covered Bridge",
  floor: 0,
  dimensions: { w: W, d: D, h: H },
  theme: {
    mood: "Wind through the lattice; the boards creak; cloud below as far as the peaks",
    ...OUTSIDE,
    lights: [
      { at: [0, 2.2, -9], color: "#ffb56a", intensity: 0.7, range: 12, flicker: 0.1 },
      { at: [0, 2.2, 8.5], color: "#ffb56a", intensity: 0.7, range: 12, flicker: 0.1 },
    ],
  },
  shell: { sides: ["n", "s"], wall: "stone", floor: "planks", ceiling: null, t: 1, wallH: 7, skirting: false },
  exits: [
    { id: "archive", to: "archive", side: "s", at: 0, w: 2.2, h: 3.2, arch: "round", spawn: [8.8, 0, -14], facing: -PI / 2 },
    { id: "tower", to: "bellTower", side: "n", at: 0, w: 2.2, h: 3.2, arch: "round", spawn: [0, 0, -2.5], facing: 0 },
  ],
  props: [
    { type: "hangingLantern", at: [0, 2.0, -9], chain: 1.2 },
    { type: "hangingLantern", at: [0, 2.0, 8.5], chain: 1.2 },
  ],
  npcSpawns: [
    {
      id: "moor", name: "Kestrel Moor", role: "student", order: "stonereach", at: [-1.3, 5.5], facing: -PI / 2,
      lines: [
        "On a clear day you can see the lights at Lantern Halt from here. The carts come up from there.",
        "The sky-race goes under this bridge. Under it. I've seen Galecrest do it blind.",
      ],
    },
  ],
  interactables: [
    {
      kind: "inspect", id: "view", at: [1.6, 1, -2], r: 2.2, label: "Look out over the cloud",
      title: "THE CLOUD SEA",
      text: "The castle stands on the last peak before the plain. Below, the cloud fills the valleys like water; the sky-race hoops on the north ridge catch the light above it.",
    },
  ],

  build(k, room) {
    outdoors(k, room, { cloud: -60 });
    const z0 = -D / 2,
      z1 = D / 2;
    // the gatehouse faces at both ends, wider than the bridge
    for (const z of [z0, z1]) {
      const s = Math.sign(z);
      k.box(-8, -0.5, z, -W / 2 - 1, 9, z + s * 2, "stone", { solid: true });
      k.box(W / 2 + 1, -0.5, z, 8, 9, z + s * 2, "stone", { solid: true });
      k.box(-8, 7, z, 8, 9, z + s * 2, "stone");
      // the abutments down into the gorge
      k.box(-7, -90, z + s * 0.0, 7, -0.5, z + s * 6, "stone");
    }
    // posts, rails, lattice, roof
    for (let z = z0 + 1; z <= z1 - 1 + 1e-6; z += 2.5) {
      for (const s of [-1, 1]) {
        const x = s * (W / 2 - 0.1);
        k.box(x - 0.11, 0, z - 0.11, x + 0.11, EAVE, z + 0.11, "darkWood");
        beam(k, [x, EAVE - 0.7, z], [x, EAVE, z + 0.7], 0.08, 0.1, "darkWood");
        beam(k, [x, EAVE - 0.7, z], [x, EAVE, z - 0.7], 0.08, 0.1, "darkWood");
      }
      beam(k, [-W / 2, EAVE, z], [W / 2, EAVE, z], 0.16, 0.2, "darkWood");
      beam(k, [-W / 2 - 0.3, EAVE - 0.05, z], [0, H, z], 0.14, 0.16, "darkWood");
      beam(k, [W / 2 + 0.3, EAVE - 0.05, z], [0, H, z], 0.14, 0.16, "darkWood");
    }
    for (const s of [-1, 1]) {
      const x = s * (W / 2 - 0.1);
      k.box(x - 0.08, 1.0, z0, x + 0.08, 1.1, z1, "darkWood");
      k.box(x - 0.06, 0.12, z0, x + 0.06, 0.22, z1, "darkWood");
      for (let z = z0 + 1; z < z1 - 1; z += 2.5) {
        beam(k, [x, 0.22, z], [x, 1.0, z + 2.5], 0.05, 0.07, "timber");
        beam(k, [x, 1.0, z], [x, 0.22, z + 2.5], 0.05, 0.07, "timber");
      }
      k.solid(x - 0.15, 0, z0, x + 0.15, 1.15, z1);
      // the roof: slates over, boards under
      const ex = s * (W / 2 + 0.45);
      k.poly([[ex, EAVE - 0.05, z0], [ex, EAVE - 0.05, z1], [0, H + 0.08, z1], [0, H + 0.08, z0]], [0, 0, 0], "slate");
      k.poly([[ex, EAVE - 0.15, z0], [ex, EAVE - 0.15, z1], [0, H - 0.04, z1], [0, H - 0.04, z0]], [0, 10, 0], "timber");
    }
    // the deck's stringers and the trusses under it
    for (const x of [-1.6, 0, 1.6]) beam(k, [x, -0.7, z0], [x, -0.7, z1], 0.3, 0.4, "darkWood");
    for (let z = z0 + 2; z < z1; z += 4) {
      beam(k, [-2.2, -0.9, z], [2.2, -0.9, z], 0.25, 0.25, "darkWood");
      beam(k, [-1.8, -0.9, z], [0, -3.6, z + 2], 0.2, 0.2, "darkWood");
      beam(k, [1.8, -0.9, z], [0, -3.6, z + 2], 0.2, 0.2, "darkWood");
    }
    beam(k, [0, -3.6, z0 + 1], [0, -3.6, z1 - 1], 0.35, 0.35, "darkWood");
  },
};
