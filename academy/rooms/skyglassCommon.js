// Ravenglass Common Room — the old lighthouse on the cliff, made a library: a
// reading ramp spirals up round the inside of the tower past shelf after
// shelf to a landing high over the door; a brass orrery turns slowly in the
// middle; star charts hang where the ramp runs high; the great lamp still
// burns above the oculus; and through the seaward arch a glass-floored deck
// hangs out over the drop to the sea. Ravenglass: curiosity and knowledge.
import { roundShell, roundPoint, balustrade, beam } from "../builders.js";
import { placeProp } from "../props.js";
import { skyDome } from "../sky.js";
import { HOUSES } from "../state.js";
import { starChart } from "../art.js";

const PI = Math.PI;
const R = 7.5,
  N = 16,
  H = 14,
  T = 1.2;
const AP = R * Math.cos(PI / N);
const DOOR = 12, // west: back to the Dormitory Wing
  DECK = 10; // south-west: the observation deck
// the reading ramp: one full turn up round the wall from just past the door
const RIN = 5.6,
  ROUT = 7.45,
  TREADS = 36,
  CLIMB = 6,
  START = -PI / 2 + 0.35,
  STEP = (2 * PI) / TREADS;
const O = HOUSES.skyglass;
const BRASS = "#a9853f",
  GOLD = "#f0dc96";
const DOOR_AT = roundPoint(N, DOOR, AP - 1.1),
  DECK_IN = roundPoint(N, DECK, AP - 1.2),
  ON_DECK = roundPoint(N, DECK, AP + T + 2.6);

export default {
  id: "skyglassCommon",
  name: "Ravenglass Common Room",
  floor: 0,
  dimensions: { w: 2 * R, d: 2 * R, h: H },
  theme: {
    mood: "Hush, old paper and lamp oil; the sea far below; the orrery ticking round",
    fill: { color: "#6a5a8a", ground: "#120c1c", intensity: 0.45 },
    lights: [
      {
        at: [0, 2.3, 0],
        color: "#ffe6a0",
        intensity: 1.1,
        range: 14,
        flicker: 0.03,
      },
      {
        at: [0, 10, 0],
        color: O.glow,
        intensity: 0.9,
        range: 18,
        flicker: 0.02,
      },
      {
        at: [DECK_IN.x, 2.5, DECK_IN.z],
        color: GOLD,
        intensity: 0.6,
        range: 10,
        flicker: 0.02,
      },
    ],
    fog: { color: "#1a1430", start: 60, end: 520 },
    clear: "#1a1430",
  },
  exits: [
    {
      id: "wing",
      to: "dormitoryWing",
      pos: [DOOR_AT.x, 0, DOOR_AT.z],
      r: 1.8,
      label: "Down the spiral stair",
      spawn: [17, 0, 0.6],
      facing: -PI / 2,
    },
  ],
  props: [
    {
      type: "rug",
      at: [0, 0],
      w: 6.4,
      d: 6.4,
      field: O.primary,
      border: O.secondary,
    },
    ...[2, 5, 14].flatMap((s) => {
      const p = roundPoint(N, s, 4.0),
        q = roundPoint(N, s, 3.2);
      return [
        { type: "desk", at: [p.x, p.z], yaw: p.yaw + PI },
        { type: "chair", at: [q.x, q.z], yaw: p.yaw + PI },
      ];
    }),
    {
      type: "crest",
      house: "skyglass",
      at: [roundPoint(N, 4, AP).x, 4.6, roundPoint(N, 4, AP).z],
      yaw: roundPoint(N, 4, AP).yaw,
      w: 1.2,
      h: 1.4,
    },
    {
      type: "lectern",
      at: [DECK_IN.x * 0.6, DECK_IN.z * 0.6],
      yaw: DECK_IN.yaw + PI,
    },
  ],
  npcSpawns: [
    {
      id: "selwyn",
      name: "Selwyn Marsh",
      role: "student",
      order: "skyglass",
      at: [roundPoint(N, 3, 3.4).x, roundPoint(N, 3, 3.4).z],
      facing: -2.0,
      lines: [
        "The orrery's off by a day every four years. Nobody's fixed it because everybody wants to be the one who works out why.",
        "Take any book you like. Write in the margin what you thought of it. That's the only rule.",
      ],
    },
    {
      id: "pell",
      name: "Annick Pell",
      role: "student",
      order: "skyglass",
      at: [
        ON_DECK.x + 1.2 * Math.cos(ON_DECK.yaw),
        ON_DECK.z - 1.2 * Math.sin(ON_DECK.yaw),
      ],
      facing: ON_DECK.yaw,
      lines: [
        "Stand on the glass and look down. Everyone's scared the first time. Then you come back every night.",
      ],
    },
  ],
  interactables: [
    {
      kind: "inspect",
      id: "orrery",
      at: [0, 1.2, 0],
      r: 3.0,
      label: "Watch the orrery",
      title: "THE ORRERY",
      text: "Brass worlds on brass arms round a little lamp of a sun, wound every morning by whoever is up first. One of the moons has been added by a student and is not, as far as anyone knows, real.",
    },
    {
      kind: "inspect",
      id: "charts",
      at: [roundPoint(N, 8, AP - 1).x, 1.5, roundPoint(N, 8, AP - 1).z],
      r: 2.4,
      label: "Study the star charts",
      title: "THE CHARTS",
      text: "The sky over Hogwarts, drawn season by season, with the sky-race course pricked out in violet ink among the stars.",
    },
  ],

  build(k, room) {
    roundShell(k, {
      R,
      n: N,
      h: H,
      t: T,
      wall: "stone",
      floor: "paleFlag",
      ceiling: null,
      openings: [
        {
          seg: DOOR,
          w: 1.8,
          h: 3.4,
          arch: "round",
          kind: "door",
          door: "single",
        },
        { seg: DECK, w: 3.0, h: 3.8, arch: "round", kind: "arch", void: false },
        ...[0, 2, 4, 6, 8, 14].map((seg) => ({
          seg,
          y0: 8.6,
          w: 0.9,
          h: 3.2,
          arch: "round",
          kind: "window",
        })),
      ],
    });
    // the ceiling, with an oculus up into the lamp room; the great lamp turning above
    const E = R + T,
      h = 1.3;
    k.box(-E, H, -E, E, H + 0.5, -h, "timber", { solid: true });
    k.box(-E, H, h, E, H + 0.5, E, "timber", { solid: true });
    k.box(-E, H, -h, -h, H + 0.5, h, "timber", { solid: true });
    k.box(h, H, -h, E, H + 0.5, h, "timber", { solid: true });
    for (const [x0, z0, x1, z1] of [
      [-h, -h - 0.2, h, -h],
      [-h, h, h, h + 0.2],
      [-h - 0.2, -h, -h, h],
      [h, -h, h + 0.2, h],
    ])
      k.box(x0, H, z0, x1, H + 3, z1, "darkStone");
    k.box(-h - 0.2, H + 3, -h - 0.2, h + 0.2, H + 3.3, h + 0.2, "darkStone");
    room.lamp = k.part(
      "greatLamp",
      (Tm) => {
        Tm.sphere(0, 0, 0, 1.0, "#fff0b8", { seg: 10, glow: true });
        for (let i = 0; i < 6; i++)
          Tm.box(-0.03, -0.7, -0.03, 0.03, 0.7, 0.03, BRASS, {
            rot: [0, (i * PI) / 3, 0.45],
          });
        Tm.torus(0, 0, 0, 1.3, 0.05, BRASS, { n: 20 });
      },
      0,
      H + 1.6,
      0,
    );
    for (let i = 0; i < N; i++) {
      const p = roundPoint(N, i + 0.5, R - 0.3);
      beam(
        k,
        [p.x * (h / R), H - 0.3, p.z * (h / R)],
        [p.x, H - 0.3, p.z],
        0.25,
        0.4,
        "darkWood",
      );
    }

    // the reading ramp: treads you walk up, a parapet on the inside, shelves on the wall side
    for (let i = 0; i < TREADS + 3; i++) {
      const a = START + (i + 0.5) * STEP,
        y = Math.min(CLIMB, ((i + 1) * CLIMB) / TREADS);
      k.at(0, 0, a, () => {
        k.box(-0.64, y - 0.22, RIN, 0.64, y, ROUT, "darkWood", {
          solid: true,
          walkOver: true,
        });
        k.box(-0.64, y - 0.02, RIN - 0.02, 0.64, y + 0.01, RIN + 0.08, "brass");
        if (i >= 2)
          k.box(-0.62, y, RIN - 0.16, 0.62, y + 1.0, RIN, "paleStone", {
            solid: true,
          });
        if (i >= 2)
          k.box(
            -0.64,
            y + 1.0,
            RIN - 0.2,
            0.64,
            y + 1.08,
            RIN + 0.04,
            "darkWood",
          );
      });
      if (i % 3 === 1 && i < TREADS)
        placeProp(k, {
          type: "bookshelf",
          at: [Math.sin(a) * (ROUT - 0.25), y, Math.cos(a) * (ROUT - 0.25)],
          yaw: a,
          w: 1.15,
          h: 2.2,
          d: 0.4,
          seed: i,
        });
    }
    // a reading seat on the landing at the top
    const top = START + (TREADS + 1.5) * STEP;
    placeProp(k, {
      type: "chair",
      at: [Math.sin(top) * 6.6, CLIMB, Math.cos(top) * 6.6],
      yaw: top + PI / 2,
    });

    // star charts where the ramp runs high overhead
    for (const [s, seed] of [
      [7, 3],
      [8, 5],
      [9, 8],
      [11, 13],
    ]) {
      const p = roundPoint(N, s, AP);
      k.at(p.x, p.z, p.yaw, () => {
        k.box(-0.8, 1.2, -0.06, 0.8, 3.0, 0, "darkWood");
        k.atlasQuad(
          "starcharts",
          starChart(seed),
          (m, uv) => k.quad(0, 2.1, -0.08, 1.45, 1.65, m, uv),
          { cols: 2, cell: 256, cellH: 256 },
        );
      });
    }

    // the orrery: a sun on a pedestal, worlds on arms that turn, a rail round it
    const base = k.template("orreryBase", (Tm) => {
      Tm.cyl(0, 0, 0, 0.2, 1.1, "#3a2a1e", { n: 12 });
      Tm.cyl(0, 0.2, 0, 1.3, 0.3, BRASS, { dTop: 0.16, n: 10 });
      Tm.torus(0, 1.5, 0, 4.4, 0.04, BRASS, { n: 32, rot: [0.08, 0, 0] });
      Tm.sphere(0, 1.9, 0, 0.5, "#ffe6a0", { seg: 10, glow: true });
      for (let i = 0; i < 8; i++) {
        const a = (i * PI) / 4;
        Tm.cyl(Math.cos(a) * 2.05, 0, Math.sin(a) * 2.05, 0.9, 0.06, BRASS, {
          n: 5,
        });
      }
      Tm.torus(0, 0.9, 0, 4.1, 0.05, BRASS, { n: 32 });
    });
    k.inst(base, 0, 0, 0);
    k.solid(-1.45, 0, -1.45, 1.45, 1.0, 1.45);
    k.at(0, 0, PI / 4, () => k.solid(-1.45, 0, -1.45, 1.45, 1.0, 1.45));
    const worlds = [
      { r: 0.8, y: 1.9, d: 0.14, c: "#c8a070", speed: 0.6 },
      { r: 1.25, y: 1.85, d: 0.2, c: "#6a8acb", speed: 0.38, moon: true },
      { r: 1.65, y: 1.8, d: 0.17, c: "#b8583a", speed: 0.26 },
      { r: 2.1, y: 1.75, d: 0.32, c: "#d8c08a", speed: 0.15, ring: true },
    ];
    room.worlds = worlds.map((w, i) =>
      k.part(
        "orreryArm" + i,
        (Tm) => {
          Tm.box(0, -0.015, -0.015, w.r, 0.015, 0.015, BRASS);
          Tm.cyl(w.r, -0.12, 0, 0.12, 0.02, BRASS, { n: 4 });
          Tm.sphere(w.r, 0, 0, w.d, w.c, { seg: 8 });
          if (w.moon)
            Tm.sphere(w.r + 0.2, 0.05, 0, 0.06, "#d8d8d8", { seg: 4 });
          if (w.ring)
            Tm.torus(w.r, 0, 0, w.d * 1.9, 0.015, "#c8b07a", {
              n: 16,
              rot: [0.4, 0, 0],
            });
        },
        0,
        w.y,
        0,
        i * 1.7,
      ),
    );

    // the observation deck out through the seaward arch: a glass floor in a brass frame
    const dk = roundPoint(N, DECK, AP);
    k.at(dk.x, dk.z, dk.yaw, () => {
      const glass = k.color("#cfe6ff", {
        alpha: 0.18,
        spec: 1,
        emissive: "#060810",
      });
      k.box(-2.4, -0.06, T, 2.4, 0, T + 4.2, glass, { solid: true });
      for (const x of [-2.4, -0.8, 0.8, 2.4])
        k.box(x - 0.05, -0.12, T, x + 0.05, 0.01, T + 4.2, "brass");
      for (const z of [T, T + 2.1, T + 4.2])
        k.box(-2.45, -0.12, z - 0.05, 2.45, 0.01, z + 0.05, "brass");
      balustrade(k, -2.4, T + 4.1, 2.4, T + 4.1, 0, {
        mat: "brass",
        color: BRASS,
      });
      balustrade(k, -2.35, T, -2.35, T + 4.2, 0, {
        mat: "brass",
        color: BRASS,
      });
      balustrade(k, 2.35, T, 2.35, T + 4.2, 0, { mat: "brass", color: BRASS });
      for (const x of [-2.2, 2.2])
        beam(
          k,
          [x, -0.1, T + 4.0],
          [x * 0.6, -3.5, T + 0.1],
          0.1,
          0.1,
          "brass",
        );
    });
    // the cliff the tower stands on, and the sea far below
    // (cut back flush with the tower under the deck, so the deck hangs over the drop)
    k.at(0, 0, roundPoint(N, DECK, 1).yaw, () =>
      k.box(-R - 3, -150, -R - 3, R + 3, -0.5, AP + T, "darkStone"),
    );
    k.box(R + 3, -150, -R - 14, R + 40, -2, R + 30, "darkStone");
    k.box(-R - 30, -150, R + 3, R + 3, -4, R + 40, "darkStone");
    const sea = k.paintMat(
      "skySea",
      (ctx, w, hh) => {
        ctx.fillStyle = "#16243a";
        ctx.fillRect(0, 0, w, hh);
        for (let i = 0; i < 300; i++) {
          ctx.fillStyle = `rgba(200,215,255,${0.05 + ((i * 37) % 17) / 100})`;
          ctx.fillRect((i * 97) % w, (i * 61) % hh, 3 + (i % 5), 1);
        }
      },
      { size: 128, spec: 0.6 },
    );
    k.flat(-900, -900, 900, 900, -150, sea, [0, 0, 120, 120]);
    skyDome(k, {
      haze: room.theme.fog.color,
      tintA: "#b9a0ff",
      tintB: "#f0dc96",
    });
  },

  setup(room) {
    return (dt) => {
      room.lamp.rotation.y += dt * 0.25;
      room.worlds.forEach(
        (w, i) => (w.rotation.y += dt * [0.6, 0.38, 0.26, 0.15][i] * 0.5),
      );
    };
  },
};
