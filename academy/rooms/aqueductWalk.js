// The Aqueduct Walk — a paved walk along the top of the aqueduct, from the
// belfry across to the Infirmary's floor: the glacier-water channel running
// beside you in its stone trough, lamp-posts on the parapet, and under your
// feet the arches stepping down into the cloud.
import { wall } from "../builders.js";
import { outdoors } from "../sky.js";
import { rng } from "../art.js";

const PI = Math.PI;
const W = 72,
  D = 5,
  H = 6;

export default {
  id: "aqueductWalk",
  name: "Aqueduct Walk",
  floor: 2,
  dimensions: { w: W, d: D, h: H },
  theme: {
    mood: "Running water, open air, a long way down",
    fill: { color: "#ccd6e6", ground: "#4a4238", intensity: 0.95, dir: [0.3, 1, -0.2] },
    lights: [
      { at: [-12, 2.6, -2.7], color: "#ffb56a", intensity: 0.6, range: 14, flicker: 0.08 },
      { at: [12, 2.6, -2.7], color: "#ffb56a", intensity: 0.6, range: 14, flicker: 0.08 },
    ],
    fog: { color: "#9ea9b8", start: 90, end: 900 },
    clear: "#9ea9b8",
    night: {
      fill: { color: "#3a4a6a", ground: "#0c0c12", intensity: 0.42 },
      fog: { color: "#121826", start: 60, end: 650 },
      clear: "#0b0e16",
    },
  },
  shell: { sides: ["e", "w"], wall: "stone", floor: "paleFlag", ceiling: null, t: 1, wallH: 7, skirting: false },
  exits: [
    { id: "belfry", to: "belfry", side: "w", at: 0, w: 2, h: 3.2, arch: "round", spawn: [2.5, 0, 0], facing: -PI / 2 },
    { id: "infirmary", to: "infirmary", side: "e", at: 0, w: 2, h: 3.2, arch: "round", spawn: [3.8, 0, 9], facing: -PI / 2 },
  ],
  props: [-24, -12, 0, 12, 24].map((x) => ({ type: "lanternPost", at: [x, 1.0, -2.75] })),
  npcSpawns: [
    {
      id: "tarrow", name: "Nell Tarrow", role: "student", order: "tidewatch", at: [9, -1.4], facing: 0.2,
      lines: [
        "The water comes down off the glacier. It's colder than anything has a right to be.",
        "At night the channel glows a little, right where it crosses over the ley-line. Tidewatch has a theory. Tidewatch always has a theory.",
      ],
    },
  ],
  interactables: [
    {
      kind: "inspect", id: "channel", at: [-6, 1, 0.6], r: 2, label: "Look into the channel",
      title: "THE GLACIER CHANNEL",
      text: "Clear water, fast and silent, running the length of the aqueduct to the castle's cisterns. Something pale glints far down at the bottom of the trough and is gone.",
    },
  ],

  build(k, room) {
    outdoors(k, room, { cloud: -55 });
    const x0 = -W / 2,
      x1 = W / 2;
    // parapets
    k.box(x0, 0, D / 2, x1, 1.0, D / 2 + 0.5, "stone", { solid: true });
    k.box(x0, 0, -D / 2 - 0.5, x1, 1.0, -D / 2, "stone", { solid: true });
    k.box(x0, 1.0, D / 2 - 0.05, x1, 1.12, D / 2 + 0.55, "paleStone");
    k.box(x0, 1.0, -D / 2 - 0.55, x1, 1.12, -D / 2 + 0.05, "paleStone");
    // the channel: a raised stone trough along the north side, the water in it running west
    k.box(x0, 0, 0.75, x1, 0.55, 1.0, "paleStone", { solid: true });
    k.box(x0, 0, 1.0, x1, 0.15, D / 2, "darkStone");
    k.solid(x0, 0, 1.0, x1, 0.55, D / 2);
    const R = rng(808);
    const water = k.paintMat("aqWater", (ctx, w, h) => {
      ctx.fillStyle = "#2c5a66";
      ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 140; i++) {
        ctx.strokeStyle = `rgba(200,235,245,${0.08 + R() * 0.18})`;
        ctx.lineWidth = 1 + R() * 2;
        const y = R() * h,
          x = R() * w,
          l = 20 + R() * 60;
        ctx.beginPath();
        ctx.moveTo(x, y);
        ctx.quadraticCurveTo(x + l / 2, y + (R() - 0.5) * 6, x + l, y);
        ctx.stroke();
      }
    }, { size: 256, spec: 0.9 });
    water.alpha = 0.9;
    water.emissiveColor = k.night ? new BABYLON.Color3(0.05, 0.16, 0.2) : new BABYLON.Color3(0.08, 0.1, 0.12);
    k.live.add(water);
    k.flat(x0, 1.0, x1, D / 2, 0.42, water, [0, 0, W / 4, 1]);
    room.water = water;
    // the arches under the walk, stepping down into the cloud
    const ops = [];
    for (let x = -30; x <= 30; x += 12) ops.push({ x, w: 8, y0: 25, h: 50, arch: "round" });
    k.at(0, -D / 2 - 0.5, 0, () => wall(k, W + 2, { h: 89.5, y0: -90, t: D + 1, mat: "stone", openings: ops }));
    // gate towers at both ends, wider than the walk
    for (const s of [-1, 1]) {
      const x = s * (W / 2);
      k.box(Math.min(x, x + s * 3), -0.5, -7, Math.max(x, x + s * 3), 10, -D / 2, "stone", { solid: true });
      k.box(Math.min(x, x + s * 3), -0.5, D / 2, Math.max(x, x + s * 3), 10, 7, "stone", { solid: true });
      for (let z = -7; z < 7; z += 1.4) k.box(Math.min(x, x + s * 3), 10, z, Math.max(x, x + s * 3), 10.8, z + 0.7, "stone");
    }
  },

  setup(room) {
    return (dt) => {
      room.water.diffuseTexture.uOffset += dt * 0.35;
    };
  },
};
