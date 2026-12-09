// The Gatehouse Atrium — the hub. You come in through the great doors from
// the mountain; ahead is the arch to the Convocation Hall, left the Cloister
// Garden, right the Hall of Honors. Twin flights climb the side walls to a
// gallery (the Infirmary east, the Faculty Lounge west); under the gallery,
// left of the hall arch, the way through to the Dormitory Wing. In the middle stand
// the four Orders' crystal pillars: each fills with its Order's light as it
// gains points (state.js), and you can read them.
import { stairs, balustrade, pillar, beam } from "../builders.js";
import { ORDERS, ORDER_IDS, points, maxPoints, onPoints } from "../state.js";
import { esc } from "../interact.js";

const PI = Math.PI;
const W = 28,
  D = 32,
  H = 18,
  G = 7; // the gallery's floor

export default {
  id: "gatehouseAtrium",
  name: "Gatehouse Atrium",
  floor: 0,
  dimensions: { w: W, d: D, h: H },
  theme: {
    mood: "Cold stone and torch smoke; the crystals' four colours on the flagstones",
    fill: { color: "#6a5a4a", ground: "#1a1512", intensity: 0.42 },
    lights: [
      {
        at: [0, 11.5, 0],
        color: "#ffb26a",
        intensity: 1.35,
        range: 34,
        flicker: 0.06,
      },
      {
        at: [0, 9.5, 13],
        color: "#ffa45a",
        intensity: 0.9,
        range: 20,
        flicker: 0.12,
      },
      {
        at: [0, 4, -12.5],
        color: "#ff9b4f",
        intensity: 1.0,
        range: 16,
        flicker: 0.18,
      },
    ],
    fog: { color: "#0d0a08", start: 18, end: 75 },
    clear: "#050403",
  },
  shell: {
    wall: "stone",
    floor: "flagstone",
    ceiling: "timber",
    t: 1.2,
    openings: [
      {
        side: "s",
        at: -8.5,
        y0: 7.5,
        w: 2.4,
        h: 7.5,
        arch: "pointed",
        kind: "window",
        shaft: 9,
      },
      {
        side: "s",
        at: 8.5,
        y0: 7.5,
        w: 2.4,
        h: 7.5,
        arch: "pointed",
        kind: "window",
        shaft: 9,
      },
      {
        side: "e",
        at: -1,
        y0: 9.5,
        w: 2.2,
        h: 6,
        arch: "pointed",
        kind: "window",
      },
      {
        side: "w",
        at: -1,
        y0: 9.5,
        w: 2.2,
        h: 6,
        arch: "pointed",
        kind: "window",
      },
    ],
  },
  entry: { spawn: [0, 0, -12.5], facing: 0 },
  exits: [
    {
      id: "greatDoors",
      to: "outside",
      side: "s",
      at: 0,
      w: 5,
      h: 9,
      arch: "pointed",
      door: "great",
    },
    {
      id: "hall",
      to: "convocationHall",
      side: "n",
      at: 0,
      w: 4,
      h: 5.4,
      arch: "round",
      spawn: [0, 0, -22.6],
      facing: 0,
    },
    {
      id: "honors",
      to: "hallOfHonors",
      side: "e",
      at: -10,
      w: 2.6,
      h: 4,
      arch: "pointed",
      spawn: [-11.8, 0, 0],
      facing: PI / 2,
    },
    {
      id: "cloister",
      to: "cloisterGarden",
      side: "w",
      at: -10,
      w: 2.6,
      h: 4,
      arch: "pointed",
      spawn: [12.8, 0, 0],
      facing: -PI / 2,
    },
    {
      id: "infirmary",
      to: "infirmary",
      side: "e",
      at: 8,
      y0: G,
      w: 2,
      h: 3.4,
      arch: "round",
      door: "single",
      spawn: [-3.8, 0, -11],
      facing: PI / 2,
    },
    {
      id: "lounge",
      to: "facultyLounge",
      side: "w",
      at: 8,
      y0: G,
      w: 2,
      h: 3.4,
      arch: "round",
      door: "single",
      spawn: [3.8, 0, 0],
      facing: -PI / 2,
    },
    {
      id: "dorms",
      to: "dormitoryWing",
      side: "n",
      at: -6.75,
      w: 2.6,
      h: 4,
      arch: "pointed",
      spawn: [12, 0, -2.4],
      facing: 0,
    },
  ],
  props: [
    // light: torches by the doors and along the walls (pools of light, no lights of their own)
    { type: "torch", at: [-4.2, 3.4, -D / 2], yaw: PI },
    { type: "torch", at: [4.2, 3.4, -D / 2], yaw: PI },
    { type: "torch", at: [W / 2, 3.2, -13.5], yaw: PI / 2 },
    { type: "torch", at: [-W / 2, 3.2, -13.5], yaw: -PI / 2 },
    { type: "torch", at: [W / 2, 9.6, 13], yaw: PI / 2 },
    { type: "torch", at: [-W / 2, 9.6, 13], yaw: -PI / 2 },
    { type: "chandelier", at: [0, 11, 0], scale: 1.7, chain: 7 },
    { type: "candelabra", at: [9.4, -8] },
    { type: "candelabra", at: [-9.4, -8] },
    // the Orders' banners over the gallery, portraits along it
    { type: "banner", order: "emberhold", at: [-6, 17, D / 2], w: 1.7, h: 4.4 },
    { type: "banner", order: "tidewatch", at: [-2, 17, D / 2], w: 1.7, h: 4.4 },
    { type: "banner", order: "galecrest", at: [2, 17, D / 2], w: 1.7, h: 4.4 },
    { type: "banner", order: "stonereach", at: [6, 17, D / 2], w: 1.7, h: 4.4 },
    { type: "portrait", at: [-11.5, 9.4, D / 2], seed: 1, w: 1.2, h: 1.5 },
    { type: "portrait", at: [-8.5, 9.4, D / 2], seed: 2, w: 1.2, h: 1.5 },
    { type: "portrait", at: [8.5, 9.4, D / 2], seed: 3, w: 1.2, h: 1.5 },
    { type: "portrait", at: [11.5, 9.4, D / 2], seed: 4, w: 1.2, h: 1.5 },
    // the founders flank the doors; settles under the windows
    { type: "statue", at: [-6.5, -12.5], yaw: PI, pose: "staff" },
    { type: "statue", at: [6.5, -12.5], yaw: PI, pose: "book" },
    { type: "settle", at: [-10.5, -15.3], yaw: PI, len: 3 },
    { type: "settle", at: [10.5, -15.3], yaw: PI, len: 3 },
    {
      type: "plaque",
      at: [W / 2, 1.8, -12.8],
      yaw: PI / 2,
      lines: [
        "The Founding Stone",
        "Hogwarts Academy · raised on the ley-line",
        "Year 912 of the Mountain Reckoning",
      ],
      w: 1.2,
      h: 0.6,
    },
  ],
  npcSpawns: [
    {
      id: "porter",
      name: "Brannoch the Porter",
      role: "porter",
      at: [3.8, -13.4],
      facing: 0,
      lines: [
        "Mind the flagstones by the doors — the frost gets under them every winter.",
        "The crystals count your Order's points. Watch them climb, or don't — they climb all the same.",
        "Hall's straight on. Honours to the right, the cloister to the left, and the stairs if you've business upstairs.",
        "Dormitories are through the door under the gallery, left of the hall. Mind which house's door you knock on.",
      ],
    },
    {
      id: "ysolde",
      name: "Ysolde Marrow",
      role: "student",
      order: "tidewatch",
      at: [-3.6, 4.8],
      facing: PI / 2,
      lines: [
        "Galecrest are ahead again. They train for the sky-race on the bell tower stairs, you know.",
        "They say the castle's built over a dragon's bones. You can feel the floor hum sometimes, down by the cellars.",
      ],
    },
    {
      id: "corvin",
      name: "Corvin Ashby",
      role: "student",
      order: "emberhold",
      at: [4.8, 4.4],
      facing: -2.4,
      lines: [
        "Emberhold's crystal was full to the cap last spring. It'll be full again.",
        "If you're lost, follow the torches. The Archive's past the Hall of Honors.",
      ],
    },
  ],
  interactables: [
    {
      kind: "inspect",
      id: "foundingStone",
      at: [W / 2 - 1, 1.6, -12.8],
      r: 2.2,
      label: "Read the founding stone",
      title: "THE FOUNDING STONE",
      text: "Here the founders found the ley-line rising, and under it, sleeping in the rock, the bones of something vast. They built over both, and lit the first lantern.",
    },
  ],

  build(k, room) {
    // the timber ceiling's beams
    for (let z = -14; z <= 14; z += 4)
      beam(k, [-W / 2, H - 0.4, z], [W / 2, H - 0.4, z], 0.45, 0.6, "darkWood");
    // the gallery: along the north wall, and the two landings the flights arrive at
    k.box(-W / 2, G - 0.4, 10, W / 2, G, D / 2, "flagstone", { solid: true });
    k.box(10.6, G - 0.4, 6, W / 2, G, 10, "flagstone", { solid: true });
    k.box(-W / 2, G - 0.4, 6, -10.6, G, 10, "flagstone", { solid: true });
    k.box(-10.6, G - 0.95, 9.75, 10.6, G - 0.4, 10.05, "paleStone");
    for (const x of [-9, -4.5, 4.5, 9])
      pillar(k, x, 10, { r: 0.42, h: G - 0.4, mat: "paleStone" });
    balustrade(k, -10.6, 10, 10.6, 10, G);
    balustrade(k, 10.6, 6.2, 10.6, 10, G);
    balustrade(k, -10.6, 6.2, -10.6, 10, G);
    // the twin flights up the side walls
    const flight = {
      w: 3.2,
      n: 38,
      rise: G / 38,
      run: 12 / 38,
      mat: "paleStone",
    };
    k.at(12.4, -6, 0, () => stairs(k, { ...flight, rails: ["left"] }));
    k.at(-12.4, -6, 0, () => stairs(k, { ...flight, rails: ["right"] }));

    // the four crystal pillars
    room.crystals = ORDER_IDS.map((id, i) =>
      crystal(k, room, ORDERS[id], -7.5 + 5 * i, 1.5),
    );
  },

  // the crystals fill to their Order's share of the leader's points, and
  // rise smoothly when points change
  setup(room) {
    const target = () => {
      const top = maxPoints();
      for (const c of room.crystals)
        c.target = Math.max(0.04, points(c.id) / top);
    };
    target();
    for (const c of room.crystals) c.level = c.target;
    room.k.track(onPoints(target));
    return (dt, t) => {
      for (const c of room.crystals) {
        c.level += (c.target - c.level) * Math.min(1, dt * 1.5);
        c.core.scaling.y = 3.9 * c.level;
        const p = 1 + 0.06 * Math.sin(t * 1.7 + c.ph);
        c.core.scaling.x = c.core.scaling.z = p * room.k.S; // (the room spread: kit.js)
        c.mote.position.y =
          0.9 + 3.9 * c.level + 0.25 + 0.08 * Math.sin(t * 2.3 + c.ph);
      }
    };
  },
};

// A crystal pillar: a stone plinth, a tall six-sided crystal tinted with the
// Order's light, a glowing core inside whose height is the Order's points,
// a mote of light riding its top.
function crystal(k, room, O, x, z) {
  k.box(x - 0.95, 0, z - 0.95, x + 0.95, 0.7, z + 0.95, "darkStone", {
    solid: true,
  });
  k.box(x - 1.05, 0.7, z - 1.05, x + 1.05, 0.85, z + 1.05, "paleStone", {
    solid: true,
  });
  const glass = k.color(O.glow, {
    alpha: 0.22,
    spec: 0.9,
    emissive: "#0a0a0a",
  });
  const r = 0.58,
    y0 = 0.85,
    y1 = 5.0,
    tip = 5.9;
  const P = [];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2 + PI / 6;
    P.push([x + Math.cos(a) * r, z + Math.sin(a) * r]);
  }
  for (let i = 0; i < 6; i++) {
    const [ax, az] = P[i],
      [bx, bz] = P[(i + 1) % 6];
    k.poly(
      [
        [ax, y0, az],
        [bx, y0, bz],
        [bx, y1, bz],
        [ax, y1, az],
      ],
      [x, (y0 + y1) / 2, z],
      glass,
      [
        [0, 0],
        [1, 0],
        [1, 1],
        [0, 1],
      ],
    );
    k.poly(
      [
        [ax, y1, az],
        [bx, y1, bz],
        [x, tip, z],
      ],
      [x, y1, z],
      glass,
      [
        [0, 0],
        [1, 0],
        [0.5, 1],
      ],
    );
  }
  k.solid(x - r, y0, z - r, x + r, tip, z + r);
  k.box(x - 0.66, y0, z - 0.66, x + 0.66, y0 + 0.12, z + 0.66, "brass");
  k.pool(x, 0, z, 2.6, O.glow, "up");
  const core = k.part(
    "crystalCore" + O.id,
    (T) => T.cyl(0, 0, 0, 1, 0.42, O.glow, { n: 6, glow: true }),
    x,
    y0 + 0.05,
    z,
  );
  const mote = k.part(
    "crystalMote" + O.id,
    (T) => T.sphere(0, 0, 0, 0.18, "#ffffff", { glow: true }),
    x,
    2,
    z,
  );
  room.inter.add({
    id: "crystal:" + O.id,
    kind: "inspect",
    at: [x, 1, z - 1.4],
    r: 2.0,
    label: `Read ${O.name}'s crystal`,
    use: (ctx) =>
      ctx.toast(
        `${esc(O.name.toUpperCase())} · ${points(O.id)} POINTS<small>${esc(O.motto)}</small>`,
        3600,
      ),
  });
  return { id: O.id, core, mote, level: 0, target: 0, ph: x };
}
