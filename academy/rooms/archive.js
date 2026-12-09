// The Archive — the academy's library: tall double-sided stacks either side
// of a reading aisle, rolling ladders, the archivist's desk by the door. At
// the far end an iron grille closes off the Sealed Stacks, its gate chained
// and warded. Three glyph dials on the grille hold the ward: set them in the
// order the warden's verse gives (it's on the archivist's desk) and the
// chains drop and the gates swing open. Solved stays solved (state.js).
import { beam } from "../builders.js";

const PI = Math.PI;
const W = 22,
  D = 36,
  H = 12,
  GRILLE = 10; // the Sealed Stacks start here (z)
const ANSWER = ["wave", "mountain", "flame"];
const FACES = ["flame", "wave", "wind", "mountain"];

const props = [];
// the stacks: four rows each side of the aisle, three double-sided cases a row
[-7.5, -3.5, 0.5, 4.5].forEach((z, r) => {
  for (const x of [-9.25, -6.75, -4.25, 4.25, 6.75, 9.25])
    props.push({
      type: "bookshelf",
      at: [x, z],
      w: 2.5,
      h: 5.2,
      d: 0.6,
      double: true,
      seed: r + Math.round(x),
    });
});
// reading desks down the aisle
for (const z of [-6, -1.5, 3]) {
  for (const x of [-1.3, 1.3]) {
    props.push({ type: "desk", at: [x, z] });
    props.push({ type: "chair", at: [x, z - 0.85], yaw: PI });
  }
}
props.push(
  { type: "candelabra", at: [-2.4, -9.2] },
  { type: "candelabra", at: [2.4, -9.2] },
  { type: "candelabra", at: [-2.4, 7.4] },
  { type: "candelabra", at: [2.4, 7.4] },
  { type: "chandelier", at: [0, 8, -6], chain: 4, scale: 1.2 },
  { type: "chandelier", at: [0, 8, 3], chain: 4, scale: 1.2 },
  // the archivist's corner by the door
  { type: "table", at: [-5, -15], w: 2.4, d: 1.1, candles: true },
  { type: "books", at: [-5.7, 0.78, -15.1] },
  { type: "chair", at: [-5, -15.9], yaw: 0 },
  { type: "cabinet", at: [1.6, -17.5], yaw: 0 },
  { type: "cabinet", at: [3.0, -17.5], yaw: 0 },
  { type: "armillary", at: [7, -15.5] },
  {
    type: "rug",
    at: [-5, -14],
    w: 4.4,
    d: 3.2,
    field: "#3a2a1a",
    border: "#8a6a32",
  },
  // the Sealed Stacks: shelves round the walls, the chained tome on its lectern
  { type: "bookshelf", at: [-7.5, 17.5], w: 2.6, h: 5.6, seed: 7 },
  { type: "bookshelf", at: [-2.6, 17.5], w: 2.6, h: 5.6, seed: 8 },
  { type: "bookshelf", at: [2.6, 17.5], w: 2.6, h: 5.6, seed: 9 },
  { type: "bookshelf", at: [7.5, 17.5], w: 2.6, h: 5.6, seed: 10 },
  {
    type: "bookshelf",
    at: [-10.6, 13.6],
    yaw: -PI / 2,
    w: 2.6,
    h: 5.6,
    seed: 11,
  },
  {
    type: "bookshelf",
    at: [10.6, 13.6],
    yaw: PI / 2,
    w: 2.6,
    h: 5.6,
    seed: 12,
  },
  { type: "lectern", at: [0, 14.2], yaw: PI },
  {
    type: "plaque",
    at: [0, 7.15, GRILLE - 0.12],
    lines: [
      "The Sealed Stacks",
      "By order of the Chancery · no reader unaccompanied",
    ],
    w: 2.4,
    h: 0.8,
  },
  {
    type: "plaque",
    at: [-W / 2, 1.8, -14.6],
    yaw: -PI / 2,
    lines: [
      "The Archive of Hogwarts",
      "Silence · Candles · No ink near the stacks",
    ],
    w: 1.2,
    h: 0.6,
  },
);

export default {
  id: "archive",
  name: "Archive",
  floor: 0,
  dimensions: { w: W, d: D, h: H },
  theme: {
    mood: "Dust in candlelight, the smell of old vellum; something colder past the grille",
    fill: { color: "#5a4a38", ground: "#140e0a", intensity: 0.34 },
    lights: [
      {
        at: [0, 7, -12],
        color: "#ffb46a",
        intensity: 1.0,
        range: 20,
        flicker: 0.08,
      },
      {
        at: [0, 7, 1],
        color: "#ffb46a",
        intensity: 1.0,
        range: 20,
        flicker: 0.08,
      },
      {
        at: [0, 4, 14],
        color: "#86aaff",
        intensity: 0.85,
        range: 12,
        flicker: 0.04,
      },
    ],
    fog: { color: "#0b0907", start: 16, end: 60 },
    clear: "#040302",
  },
  shell: {
    wall: "stone",
    floor: "planks",
    ceiling: "darkWood",
    t: 1.2,
    openings: [
      ...[-4, 4, 14].flatMap((z) => [
        {
          side: "e",
          at: z,
          y0: 6.6,
          w: 1.8,
          h: 4.4,
          arch: "pointed",
          kind: "window",
        },
        {
          side: "w",
          at: z,
          y0: 6.6,
          w: 1.8,
          h: 4.4,
          arch: "pointed",
          kind: "window",
        },
      ]),
    ],
  },
  exits: [
    {
      id: "honors",
      to: "hallOfHonors",
      side: "w",
      at: -12,
      w: 2.6,
      h: 4,
      arch: "pointed",
      spawn: [11.8, 0, 0],
      facing: -PI / 2,
    },
    {
      id: "bridge",
      to: "coveredBridge",
      side: "e",
      at: -14,
      w: 2.4,
      h: 3.8,
      arch: "pointed",
      spawn: [0, 0, -18],
      facing: 0,
    },
  ],
  props,
  npcSpawns: [
    {
      id: "marsh",
      name: "Archivist Quillon Marsh",
      role: "archivist",
      at: [-5, -16.6],
      facing: 0,
      lines: [
        "Candles stay on the desks. If I find one in the stacks I will find out whose it is.",
        "The Sealed Stacks? The ward answers to a verse. The verse is on my desk. The verse has always been on my desk. Nobody reads it.",
        "Most of what's past the grille is about the ley-line. Some of it is about what sleeps under the castle. None of it is cheerful.",
      ],
    },
    {
      id: "fenn",
      name: "Lio Fenn",
      role: "student",
      order: "galecrest",
      at: [2.2, 2.1],
      facing: -PI / 2,
      lines: [
        "I'm looking for anything on sky-race lines from before the hoops were iron. There's nothing. There's never anything.",
      ],
    },
  ],
  interactables: [
    {
      kind: "inspect",
      id: "verse",
      at: [-5, 1, -14.3],
      r: 2,
      label: "Read the warden's verse",
      title: "THE WARDEN'S VERSE",
      text: "“Water first, to still the dust. Stone next, to bear the weight. Flame last, to read by.”",
    },
    ...[0, 1, 2].map((i) => ({
      kind: "dial",
      id: "seal" + i,
      at: [-3.4 - 1.6 * i, 1.5, GRILLE - 0.2],
      yaw: 0,
      faces: FACES,
      start: [2, 1, 3][i],
      label: `Turn the ${["first", "second", "third"][i]} seal`,
      onTurn: (idx, ctx, room) => room.checkSeal(ctx),
    })),
  ],

  build(k, room) {
    // rolling ladders against some of the stacks
    for (const [x, z] of [
      [-6.75, -7.5 - 0.3],
      [6.75, 0.5 - 0.3],
      [-4.25, 4.5 - 0.3],
    ]) {
      for (const dx of [-0.25, 0.25])
        beam(
          k,
          [x + dx, 0, z - 1.3],
          [x + dx, 4.9, z - 0.05],
          0.06,
          0.06,
          "paleWood",
        );
      for (let i = 1; i < 14; i++) {
        const t = i / 14;
        k.box(
          x - 0.25,
          4.9 * t - 0.02,
          z - 1.3 + 1.25 * t - 0.03,
          x + 0.25,
          4.9 * t + 0.02,
          z - 1.3 + 1.25 * t + 0.03,
          "paleWood",
        );
      }
    }
    // ceiling beams
    for (let z = -16; z <= 16; z += 4)
      beam(
        k,
        [-W / 2, H - 0.35, z],
        [W / 2, H - 0.35, z],
        0.4,
        0.5,
        "darkWood",
      );
    // the grille across the hall, the gate in its middle, a stone lintel over it
    const bar = k.template("grilleBar", (T) => {
      T.cyl(0, 0, 0, 6.2, 0.05, "#26262a", { n: 5 });
      T.cyl(0, 6.2, 0, 0.25, 0.1, "#26262a", { dTop: 0, n: 4 });
    });
    for (let x = -W / 2 + 0.1; x < W / 2; x += 0.2)
      if (Math.abs(x) > 1.7) k.inst(bar, x, 0, GRILLE);
    for (const y of [0.05, 2.4, 6.0])
      for (const [a, b] of [
        [-W / 2, -1.6],
        [1.6, W / 2],
      ])
        k.box(a, y, GRILLE - 0.05, b, y + 0.1, GRILLE + 0.05, "iron");
    k.solid(-W / 2, 0, GRILLE - 0.08, -1.6, 6.5, GRILLE + 0.08);
    k.solid(1.6, 0, GRILLE - 0.08, W / 2, 6.5, GRILLE + 0.08);
    k.box(-2.6, 6.5, GRILLE - 0.12, 2.6, 7.8, GRILLE + 0.3, "darkStone", {
      solid: true,
    });
    for (const x of [-1.85, 1.85])
      k.box(
        x - 0.25,
        0,
        GRILLE - 0.2,
        x + 0.25,
        6.5,
        GRILLE + 0.2,
        "darkStone",
        { solid: true },
      );
    const leaf = (side) =>
      k.part(
        "gateLeaf",
        (T) => {
          const x0 = side < 0 ? 0 : -1.6,
            x1 = side < 0 ? 1.6 : 0;
          for (let x = x0 + 0.1; x < x1; x += 0.2)
            T.cyl(x, 0, 0, 6.0, 0.05, "#26262a", { n: 5 });
          for (const y of [0.1, 2.4, 5.9])
            T.box(x0, y, -0.05, x1, y + 0.1, 0.05, "#26262a");
        },
        side * 1.6,
        0,
        GRILLE,
      );
    room.leaves = [leaf(-1), leaf(1)];
    room.gateSolid = k.solid(-1.6, 0, GRILLE - 0.08, 1.6, 6.2, GRILLE + 0.08);
    // the chains and their padlock
    room.chains = k.part(
      "chains",
      (T) => {
        for (const s of [-1, 1])
          for (let i = 0; i < 16; i++) {
            const t = i / 15;
            T.torus(
              s * (1.5 - 3 * t),
              0.6 +
                1.9 * Math.abs(Math.sin(t * PI)) * 0.5 +
                (s > 0 ? t : 1 - t) * 0.9,
              0,
              0.12,
              0.025,
              "#3a3836",
              { n: 8, rot: [PI / 2, i % 2 ? PI / 2 : 0, s * 0.6] },
            );
          }
        T.box(-0.15, 1.35, -0.1, 0.15, 1.7, 0.06, "#9a7a3a");
        T.torus(0, 1.75, -0.02, 0.18, 0.035, "#9a7a3a", {
          n: 10,
          rot: [PI / 2, 0, 0],
        });
      },
      0,
      0,
      GRILLE - 0.12,
    );
    // the chained tome glows faintly on its lectern
    k.inst(
      k.template("tomeGlow", (T) =>
        T.sphere(0, 0, 0, 0.16, "#9fc4ff", { glow: true }),
      ),
      0,
      1.45,
      14.0,
    );
    room.inter.add({
      id: "tome",
      kind: "inspect",
      at: [0, 1, 13.4],
      r: 1.8,
      label: "Read the chained tome",
      enabled: () => room.sealOpen,
      use: (ctx) =>
        ctx.toast(
          "ON THE LINE BENEATH<small>The founders' hand: the ley-line runs north to south under the castle, and where it crosses the old bones it is strongest. The crystal they set there must never go dark.</small>",
          6500,
        ),
    });
  },

  setup(room) {
    const { k, ctx, inter } = room;
    const dials = [0, 1, 2].map((i) => inter.get("seal" + i));
    const open = (instant) => {
      room.sealOpen = true;
      room.gateSolid.off = true;
      for (const d of dials) d.lock();
      if (instant) {
        room.chains.setEnabled(false);
        room.leaves[0].rotation.y = -1.6;
        room.leaves[1].rotation.y = 1.6;
        return;
      }
      k.tween(0.9, (t) => (room.chains.position.y = -1.4 * t * t)).then(() =>
        room.chains.setEnabled(false),
      );
      setTimeout(() => {
        if (k.disposed) return;
        ctx.sfx.door();
        k.tween(1.6, (t) => {
          room.leaves[0].rotation.y = -1.6 * t;
          room.leaves[1].rotation.y = 1.6 * t;
        });
      }, 700);
    };
    room.checkSeal = (c) => {
      if (room.sealOpen) return;
      if (dials.every((d, i) => d.value === ANSWER[i])) {
        c.setFlag("archive.sealOpen");
        c.toast(
          "THE WARD GIVES WAY<small>The chains drop. The Sealed Stacks are open.</small>",
          4200,
        );
        open(false);
      }
    };
    if (ctx.flag("archive.sealOpen")) open(true);
    return null;
  },
};
