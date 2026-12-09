// The Dormitory Wing — the corridor off the Gatehouse Atrium where the four
// houses live, each behind its own way in:
//   Cindermarch  a heavy iron gate in the north wall; turn the wheel beside it
//                and the gate grinds up into the stone
//   Duskledger   a sealed round vault door marked with the fox; press the
//                sigil and the bolts draw back and the door swings open
//   Hollowmere   at the west end, on the cloister side, a round green door set
//                into a clipped hedge; knock and it opens for you
//   Skyglass     at the east end, the library nook, where a spiral stair rises
//                up through the ceiling
// Whichever way you came out is open behind you; the others are shut.
import { scene } from "../../engine.js";
import { WALL_YAW, beam } from "../builders.js";
import { HOUSES } from "../state.js";
import { emblem } from "../art.js";

const PI = Math.PI;
const W = 38,
  D = 8,
  H = 6.5;
const GATE_X = 4, // Cindermarch's gate (north wall)
  GATE_UP = 3.25;
const VAULT_X = -8, // Duskledger's vault (north wall)
  VAULT_OPEN = 1.75;
const ROUND_OPEN = 1.6; // Hollowmere's round door (west end)
const SX = 16.3, // Skyglass's spiral stair (east end)
  SZ = 0.6,
  SR = 1.45;
const IRON = "#2b2b2e",
  COPPER = "#b8693a",
  STEEL = "#4f5562",
  SILVER = "#b9c1cc",
  BRASS = "#a9853f",
  MOSS = "#4f6b33",
  OAK = "#8a6238";

export default {
  id: "dormitoryWing",
  name: "Dormitory Wing",
  floor: 0,
  dimensions: { w: W, d: D, h: H },
  theme: {
    mood: "A long warm corridor: four doors, four colours of light pooled on the flags",
    fill: { color: "#6a5a4a", ground: "#1a1512", intensity: 0.42 },
    lights: [
      { at: [-12, 4.8, 0], color: "#ffb26a", intensity: 0.95, range: 16, flicker: 0.12 },
      { at: [0, 4.8, 0], color: "#ffb26a", intensity: 0.95, range: 16, flicker: 0.12 },
      { at: [12, 4.8, 0], color: "#ffb26a", intensity: 0.95, range: 16, flicker: 0.12 },
    ],
    fog: { color: "#0d0a08", start: 16, end: 60 },
    clear: "#050403",
  },
  shell: {
    wall: "stone",
    floor: "flagstone",
    ceiling: "timber",
    t: 1,
    openings: [
      { side: "n", at: -13.5, y0: 2.2, w: 1.3, h: 3.2, arch: "round", kind: "window" },
      { side: "s", at: -13.5, y0: 2.2, w: 1.3, h: 3.2, arch: "round", kind: "window" },
      { side: "s", at: -3, y0: 2.2, w: 1.3, h: 3.2, arch: "round", kind: "window" },
      { side: "s", at: 4.5, y0: 2.2, w: 1.3, h: 3.2, arch: "round", kind: "window" },
    ],
  },
  exits: [
    { id: "atrium", to: "gatehouseAtrium", side: "s", at: 12, w: 2.6, h: 4, arch: "pointed", spawn: [-6.75, 0, 13.6], facing: PI },
    { id: "cindermarch", to: "cindermarchCommon", side: "n", press: true, at: GATE_X, w: 2.8, h: 3.6, arch: "round", door: "none", label: "Enter Cindermarch Common Room", spawn: [0, 0, -7.4], facing: 0 },
    { id: "duskledger", to: "duskledgerCommon", side: "n", press: true, at: VAULT_X, w: 2.8, h: 2.8, arch: "round", door: "none", label: "Enter Duskledger Common Room", spawn: [0, 0, -9.8], facing: 0 },
    { id: "hollowmere", to: "hollowmereCommon", pos: [-W / 2 + 1.7, 0, 0], r: 1.9, label: "Enter Hollowmere Common Room", spawn: [0, 0, -10.8], facing: 0 },
    { id: "skyglass", to: "skyglassCommon", pos: [SX - SR - 0.5, 0, SZ], r: 1.7, label: "Enter Skyglass Common Room", spawn: [-5.2, 0, 0], facing: PI / 2 },
  ],
  props: [
    { type: "rug", at: [0, 0], yaw: PI / 2, w: 2.4, d: 30, field: "#3a2620", border: "#9a7a3a" },
    { type: "torch", at: [-8.2, 3, -D / 2], yaw: PI },
    { type: "torch", at: [0.8, 3, -D / 2], yaw: PI },
    { type: "torch", at: [8.4, 3, -D / 2], yaw: PI },
    { type: "torch", at: [-11.2, 3, D / 2], yaw: 0 },
    { type: "torch", at: [-2, 3, D / 2], yaw: 0 },
    { type: "torch", at: [10, 3, D / 2], yaw: 0 },
    { type: "settle", at: [-3, -D / 2 + 0.35], yaw: PI, len: 2.4 },
    { type: "settle", at: [4.5, -D / 2 + 0.35], yaw: PI, len: 2.4 },
    { type: "plaque", at: [8.6, 1.9, -D / 2], yaw: PI, lines: ["The Dormitory Wing", "Cindermarch · Duskledger · Hollowmere · Skyglass", "Lights out at the second bell"], w: 1.4, h: 0.7 },
    // each house's crest over its way in, its banners beside it
    { type: "crest", house: "cindermarch", at: [GATE_X, 4.9, D / 2], w: 1.0, h: 1.2 },
    { type: "banner", house: "cindermarch", at: [GATE_X - 2.4, 6.0, D / 2], w: 1.1, h: 3.0 },
    { type: "crest", house: "duskledger", at: [VAULT_X, 4.2, D / 2], w: 1.0, h: 1.2 },
    { type: "banner", house: "duskledger", at: [VAULT_X - 2.3, 6.0, D / 2], w: 1.1, h: 3.0 },
    { type: "banner", house: "duskledger", at: [VAULT_X + 2.3, 6.0, D / 2], w: 1.1, h: 3.0 },
    { type: "crest", house: "hollowmere", at: [-W / 2, 5.6, 0], yaw: WALL_YAW.w, w: 0.85, h: 1.0 },
    { type: "banner", house: "hollowmere", at: [-16.3, 6.0, D / 2], w: 1.1, h: 3.0 },
    { type: "banner", house: "hollowmere", at: [-16.3, 6.0, -D / 2], yaw: PI, w: 1.1, h: 3.0 },
    { type: "pottedPlant", at: [-17.6, -3.2], scale: 1.2 },
    { type: "pottedPlant", at: [-17.6, 3.2], scale: 1.2 },
    { type: "crest", house: "skyglass", at: [16.8, 5.6, D / 2], w: 0.85, h: 1.0 },
    { type: "banner", house: "skyglass", at: [W / 2, 6.2, SZ], yaw: WALL_YAW.e, w: 1.1, h: 3.2 },
    // the library nook round the Skyglass stair
    { type: "bookshelf", at: [W / 2 - 0.25, -2.5], yaw: WALL_YAW.e, w: 2.4, h: 4.6, seed: 1 },
    { type: "bookshelf", at: [16.8, D / 2 - 0.25], w: 3.4, h: 4.4, seed: 2 },
    { type: "bookshelf", at: [16.8, -D / 2 + 0.25], yaw: PI, w: 3.4, h: 4.4, seed: 3 },
    { type: "lectern", at: [13.6, -2.6], yaw: -PI / 2 },
    { type: "hangingLantern", at: [14.4, 3.6, -2.4], chain: 2.9 },
  ],
  npcSpawns: [
    {
      id: "tamsin", name: "Tamsin Reed", role: "student", order: "hollowmere", at: [-14.8, -2.2], facing: -2.2,
      lines: [
        "Knock and wait. The door always opens for a knock — it's rude to just shove at it.",
        "Our hall's all glass up top. In winter we grow the infirmary's herbs in there for them.",
      ],
    },
    {
      id: "orrin", name: "Orrin Vale", role: "student", order: "skyglass", at: [12.6, 2.6], facing: 2.4,
      lines: [
        "The stair goes up past the bell line and out to the old lighthouse on the cliff. Two hundred and eleven steps. I counted.",
        "Cindermarch turn their wheel like they're angry at it. You only have to lean.",
      ],
    },
  ],
  interactables: [
    {
      kind: "inspect", id: "wingPlaque", at: [8.6, 1.4, -D / 2 + 1], r: 1.8, label: "Read the plaque",
      title: "THE DORMITORY WING",
      text: "Four houses, four doors. Every student is sorted into one by the end of their first week — by the house's elders, over a long supper, and never by chance.",
    },
  ],

  build(k, room) {
    for (let x = -16.5; x <= 16.5; x += 3) beam(k, [x, H - 0.3, -D / 2], [x, H - 0.3, D / 2], 0.3, 0.4, "darkWood");
    // each house's light pooled on the floor before its door
    k.pool(GATE_X, 0, D / 2 - 1.7, 1.9, HOUSES.cindermarch.glow);
    k.pool(VAULT_X, 0, D / 2 - 1.7, 1.9, HOUSES.duskledger.glow);
    k.pool(-W / 2 + 2.2, 0, 0, 1.9, HOUSES.hollowmere.glow);
    k.pool(SX - SR - 0.6, 0, SZ, 1.7, HOUSES.skyglass.glow);
    room.gate = cindermarchGate(k);
    room.vault = duskledgerVault(k);
    room.round = hollowmereDoor(k);
    skyglassStair(k);
  },

  setup(room) {
    const { k, inter, ctx } = room;
    const from = ctx.from;

    // Cindermarch: the wheel raises (or lowers) the gate
    const G = room.gate;
    let up = from === "cindermarchCommon";
    G.gate.position.y = up ? GATE_UP : 0;
    inter.add({
      id: "cinderWheel",
      kind: "use",
      at: [GATE_X + 2.6, 1.3, D / 2 - 0.9],
      r: 1.7,
      label: () => (up ? "Turn the wheel back to lower the gate" : "Turn the wheel to raise the gate"),
      async use(ctx) {
        if (G.busy) return;
        G.busy = true;
        const y0 = G.gate.position.y,
          y1 = up ? 0 : GATE_UP,
          r0 = G.wheel.rotation.z,
          dir = up ? -1 : 1;
        ctx.sfx.door();
        await k.tween(1.8, (t) => {
          G.gate.position.y = y0 + (y1 - y0) * t;
          G.wheel.rotation.z = r0 + dir * t * PI * 2.5;
        });
        up = !up;
        G.busy = false;
        if (up && !G.told) {
          G.told = true;
          ctx.toast("THE IRON GATE<small>It takes a shoulder to the wheel, every time. Cindermarch likes it that way.</small>", 3600);
        }
      },
    });
    inter.get("exit:cindermarch").enabled = () => up && !G.busy;

    // Duskledger: the fox sigil unseals the vault
    const V = room.vault;
    let unsealed = from === "duskledgerCommon";
    const glowOn = (f) => V.mat.emissiveColor.copyFromFloats(0.22 * f, 0.3 * f, 0.75 * f);
    if (unsealed) {
      glowOn(1);
      V.bolts.scaling.setAll(0.78);
      V.door.rotation.y = VAULT_OPEN;
    }
    inter.add({
      id: "vaultSigil",
      kind: "use",
      at: [VAULT_X, 1.4, D / 2 - 0.9],
      r: 1.6,
      enabled: () => !unsealed && !V.busy,
      label: "Press the fox sigil",
      async use(ctx) {
        V.busy = true;
        ctx.sfx.tick();
        await k.tween(0.6, glowOn);
        ctx.sfx.door();
        await k.tween(0.7, (t) => V.bolts.scaling.setAll(1 - 0.22 * t));
        await k.tween(1.6, (t) => (V.door.rotation.y = VAULT_OPEN * t));
        unsealed = true;
        V.busy = false;
        if (!V.told) {
          V.told = true;
          ctx.toast("THE SEALED VAULT<small>The fox knows its own. The bolts slide back; the door swings wide on silent hinges.</small>", 3600);
        }
      },
    });
    inter.get("exit:duskledger").enabled = () => unsealed && !V.busy;

    // Hollowmere: knock, and the round door opens
    const R = room.round;
    let open = from === "hollowmereCommon";
    if (open) R.door.rotation.y = WALL_YAW.w + ROUND_OPEN;
    inter.add({
      id: "roundDoor",
      kind: "use",
      at: [-W / 2 + 1.25, 1.2, 0],
      r: 1.9,
      enabled: () => !open && !R.busy,
      label: "Knock on the round door",
      async use(ctx) {
        R.busy = true;
        for (let i = 0; i < 3; i++) {
          ctx.sfx.door();
          await k.tween(0.14, (t) => (R.knocker.rotation.x = -0.5 * Math.sin(t * PI)));
          await k.tween(0.16, () => {});
        }
        await k.tween(0.5, () => {});
        await k.tween(1.3, (t) => (R.door.rotation.y = WALL_YAW.w + ROUND_OPEN * t));
        open = true;
        R.busy = false;
        if (!R.told) {
          R.told = true;
          ctx.toast("THE ROUND DOOR<small>Someone on the other side calls “Come in, come in!” and the door swings open.</small>", 3600);
        }
      },
    });
    inter.get("exit:hollowmere").enabled = () => open && !R.busy;
    return null;
  },
};

// ---------------------------------------------------------------- Cindermarch: the iron gate and its wheel
function cindermarchGate(k) {
  let gate, wheel;
  k.at(GATE_X, D / 2, WALL_YAW.n, () => {
    // the gate hangs in the wall's thickness and rises up into the stone
    gate = k.part(
      "cinderGate",
      (T) => {
        for (let x = -1.3; x <= 1.31; x += 0.26) {
          T.box(x - 0.045, 0.12, -0.045, x + 0.045, 3.7, 0.045, IRON);
          T.cyl(x, 0, 0, 0.14, 0.09, IRON, { dTop: 0.09, dBot: 0, n: 4 });
        }
        for (const y of [0.5, 1.5, 2.5, 3.4]) T.box(-1.42, y - 0.07, -0.07, 1.42, y + 0.07, 0.07, IRON);
        for (const y of [0.5, 1.5, 2.5]) for (let x = -1.17; x < 1.2; x += 0.52) T.sphere(x, y, -0.08, 0.08, COPPER, { seg: 4 });
      },
      0, 0, 0.35,
    );
    k.solid(-1.4, 0, 0.1, 1.4, 3.6, 0.6);
    // the wheel on its post to the right, the chain up over a pulley to the gate
    const wx = 2.6,
      wy = 1.5;
    k.box(wx - 0.2, 0, -0.45, wx + 0.2, wy - 0.12, -0.05, "darkStone", { solid: true });
    k.box(wx - 0.1, wy - 0.1, -0.42, wx + 0.1, wy + 0.1, 0, "iron");
    wheel = k.part(
      "cinderWheel",
      (T) => {
        T.torus(0, 0, 0, 1.5, 0.09, IRON, { rot: [PI / 2, 0, 0], n: 24 });
        for (let i = 0; i < 3; i++) T.box(-0.72, -0.035, -0.035, 0.72, 0.035, 0.035, IRON, { rot: [0, 0, (i * PI) / 3] });
        T.cyl(0, 0, 0, 0.2, 0.32, COPPER, { rot: [PI / 2, 0, 0], center: true, n: 10 });
        for (let i = 0; i < 6; i++) {
          const a = (i * PI) / 3;
          T.cyl(Math.cos(a) * 0.86, Math.sin(a) * 0.86, -0.1, 0.24, 0.07, "#5a3a24", { rot: [PI / 2, 0, 0], center: true, n: 6 });
        }
      },
      wx, wy, -0.5,
    );
    k.solid(wx - 0.85, wy - 0.85, -0.7, wx + 0.85, wy + 0.85, 0);
    beam(k, [wx, wy + 0.15, -0.4], [1.6, 4.35, -0.3], 0.05, 0.05, "iron");
    beam(k, [1.6, 4.4, -0.3], [0, 4.4, -0.3], 0.05, 0.05, "iron");
    beam(k, [0, 4.4, -0.3], [0, 3.9, 0.3], 0.05, 0.05, "iron");
    k.box(1.45, 4.25, -0.4, 1.75, 4.55, 0, "iron");
    // a brazier on the other side
    const brazier = k.template("brazier", (T) => {
      for (const a of [0, (2 * PI) / 3, (4 * PI) / 3]) T.box(-0.03, 0, -0.03, 0.03, 0.95, 0.03, IRON, { at: undefined, rot: [0.25, a, 0] });
      T.cyl(0, 0.8, 0, 0.3, 0.75, IRON, { dBot: 0.4, n: 10 });
      T.cyl(0, 1.05, 0, 0.06, 0.6, "#ff5a1f", { n: 10, glow: true });
      for (const [x, z, s] of [[0, 0, 1], [-0.15, 0.08, 0.7], [0.14, -0.06, 0.75]]) T.cyl(x, 1.08, z, 0.55 * s, 0.26 * s, "#ff8a2a", { dTop: 0, n: 6, glow: true });
    });
    k.inst(brazier, -2.4, 0, -0.6);
    k.solid(-2.8, 0, -1.0, -2.0, 1.1, -0.2);
    k.pool(-2.4, 1.4, -0.02, 1.6, "#ff8a3a", "wall");
  });
  return { gate, wheel };
}

// ---------------------------------------------------------------- Duskledger: the sealed vault door
function duskledgerVault(k) {
  let door, bolts, mat;
  k.at(VAULT_X, D / 2, WALL_YAW.n, () => {
    // fill the opening's square foot round the round door; a silver ring round it
    k.box(-1.4, 0, 0.05, 1.4, 0.1, 1, "darkStone");
    k.box(-1.4, 0, 0.05, -0.75, 0.5, 1, "darkStone");
    k.box(0.75, 0, 0.05, 1.4, 0.5, 1, "darkStone");
    const ring = k.template("vaultRing", (T) => {
      T.torus(0, 0, 0, 2.74, 0.16, SILVER, { rot: [PI / 2, 0, 0], n: 36 });
      for (let i = 0; i < 16; i++) {
        const a = (i * PI) / 8;
        T.sphere(Math.cos(a) * 1.37, Math.sin(a) * 1.37, -0.08, 0.09, "#d8dde4", { seg: 4 });
      }
    });
    k.inst(ring, 0, 1.4, -0.02);
    k.solid(-1.4, 0, 0.05, 1.4, 2.8, 0.6);
    // the door, hinged on its left edge; the bolts round its rim draw back into it
    door = k.part(
      "vaultDoor",
      (T) => {
        T.cyl(1.3, 0, 0, 0.32, 2.56, STEEL, { rot: [PI / 2, 0, 0], center: true, n: 32 });
        T.torus(1.3, 0, -0.17, 2.1, 0.07, SILVER, { rot: [PI / 2, 0, 0], n: 32 });
        T.torus(1.3, 0, -0.17, 1.2, 0.05, SILVER, { rot: [PI / 2, 0, 0], n: 28 });
        for (let i = 0; i < 12; i++) {
          const a = (i * PI) / 6;
          T.sphere(1.3 + Math.cos(a) * 0.82, Math.sin(a) * 0.82, -0.17, 0.08, SILVER, { seg: 4 });
        }
        for (const y of [-0.75, 0.75]) T.box(-0.12, y - 0.18, -0.14, 0.12, y + 0.18, 0.14, "#2a2c33");
      },
      -1.3, 1.4, 0.15,
    );
    bolts = k.part(
      "vaultBolts",
      (T) => {
        for (let i = 0; i < 8; i++) {
          const a = (i * PI) / 4 + PI / 8;
          T.cyl(Math.cos(a) * 1.25, Math.sin(a) * 1.25, 0, 0.36, 0.12, SILVER, { rot: [0, 0, a - PI / 2], center: true, n: 6 });
        }
      },
      0, 1.4, 0.15,
    );
    bolts.parent = door;
    bolts.position.set(1.3, 0, 0);
    bolts.rotation.set(0, 0, 0);
    // the fox sigil in the middle (lights up when pressed)
    const O = HOUSES.duskledger;
    mat = k.paintMat("duskSigil", (ctx, w, h) => {
      ctx.fillStyle = O.primary;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w / 2, 0, PI * 2);
      ctx.fill();
      ctx.strokeStyle = O.accent;
      ctx.lineWidth = w * 0.04;
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, w * 0.45, 0, PI * 2);
      ctx.stroke();
      emblem(ctx, "fox", w / 2, h / 2, w * 0.33, O.accent, "rgba(0,0,0,0.5)", O.secondary);
    }, { size: 256, spec: 0.5 });
    k.live.add(mat);
    const disc = BABYLON.MeshBuilder.CreateDisc(`${k.tag}_vaultSigil`, { radius: 0.5, tessellation: 28 }, scene);
    disc.material = mat;
    disc.parent = door;
    disc.position.set(1.3, 0, -0.18);
  });
  return { door, bolts, mat };
}

// ---------------------------------------------------------------- Hollowmere: the round door in the hedge
function hollowmereDoor(k) {
  let door, knocker;
  const r = 1.15,
    cy = 1.25;
  // (the west wall's frame: x runs along the room's z, +z out through the wall)
  k.at(-W / 2, 0, WALL_YAW.w, () => {
    k.box(-D / 2, 0, -0.9, -1.2, 4.4, 0, "hedge", { solid: true });
    k.box(1.2, 0, -0.9, D / 2, 4.4, 0, "hedge", { solid: true });
    k.box(-1.2, 2.4, -0.9, 1.2, 4.4, 0, "hedge");
    // round the hole: the hedge filled in above and below the circle, a strip at a time
    for (let i = 0; i < 12; i++) {
      const x0 = -1.2 + i * 0.2,
        x1 = x0 + 0.2;
      const xe = x0 < 0 && x1 > 0 ? 0 : Math.min(Math.abs(x0), Math.abs(x1));
      const s = xe < r ? Math.sqrt(r * r - xe * xe) : 0;
      if (cy + s < 2.4) k.box(x0, cy + s, -0.9, x1, 2.4, 0, "hedge");
      if (cy - s > 0.01) k.box(x0, 0, -0.9, x1, cy - s, 0, "hedge");
    }
    // a clipped, uneven top
    for (let x = -D / 2, i = 0; x < D / 2; x += 0.8, i++) k.box(x, 4.4, -0.85, x + 0.8, 4.52 + ((i * 37) % 5) * 0.06, -0.05, "hedge");
    k.solid(-1.2, 0, -0.9, 1.2, 2.4, 0);
    // the dark beyond the door, an oak ring round it
    const pts = [];
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * PI * 2;
      pts.push([Math.cos(a) * r, cy + Math.sin(a) * r, -0.1]);
    }
    k.poly(pts, [0, cy, 1], "void");
    const ring = k.template("roundDoorRing", (T) => T.torus(0, 0, 0, 2.42, 0.16, OAK, { rot: [PI / 2, 0, 0], n: 28 }));
    k.inst(ring, 0, cy, -0.9);
    door = k.part(
      "roundDoor",
      (T) => {
        T.cyl(1.12, 0, 0, 0.12, 2.24, MOSS, { rot: [PI / 2, 0, 0], center: true, n: 28 });
        for (const x of [-0.75, -0.37, 0, 0.37, 0.75]) {
          const hh = Math.sqrt(1.12 * 1.12 - x * x) * 0.95;
          T.box(1.12 + x - 0.015, -hh, -0.075, 1.12 + x + 0.015, hh, -0.06, "#3c5228");
        }
        T.sphere(1.12, 0, -0.1, 0.16, BRASS, { seg: 6 });
        for (const y of [-0.55, 0.55]) T.box(0, y - 0.05, -0.08, 0.7, y + 0.05, -0.06, "#3a3026");
      },
      -1.12, cy, -0.55,
    );
    knocker = k.part("roundKnocker", (T) => T.torus(0, -0.22, -0.05, 0.3, 0.035, BRASS, { rot: [PI / 2, 0, 0], n: 12 }), 0, cy + 0.02, -0.68);
    knocker.parent = door;
    knocker.position.set(1.12, 0.02, -0.13);
    knocker.rotation.set(0, 0, 0);
  });
  // a strip of lawn before it: the cloister side
  k.flat(-W / 2 + 0.9, -D / 2, -W / 2 + 2.6, D / 2, 0.012, "grass");
  return { door, knocker };
}

// ---------------------------------------------------------------- Skyglass: the spiral stair
function skyglassStair(k) {
  const N = 20,
    RISE = 0.33,
    STEP = (2 * PI) / 14,
    START = -PI / 2; // the first tread faces down the corridor
  const newel = k.template("newel", (T) => {
    T.cyl(0, 0, 0, H, 0.44, "#3a2a1e", { n: 10 });
    T.cyl(0, 0, 0, 0.3, 0.6, BRASS, { n: 10 });
  });
  k.inst(newel, SX, 0, SZ);
  const bal = k.template("spiralBaluster", (T) => T.cyl(0, 0, 0, 0.92, 0.05, BRASS, { n: 5 }));
  let prev = null;
  for (let i = 0; i < N; i++) {
    const a = START + i * STEP,
      y = (i + 1) * RISE;
    k.at(SX, SZ, a, () => {
      k.box(-0.36, y - 0.08, 0.15, 0.36, y, SR, "darkWood");
      k.box(-0.36, y - 0.01, SR - 0.06, 0.36, y + 0.02, SR, "brass");
    });
    const bx = SX + Math.sin(a) * (SR - 0.05),
      bz = SZ + Math.cos(a) * (SR - 0.05);
    if (i >= 2) {
      k.inst(bal, bx, y, bz);
      if (prev) beam(k, [prev[0], prev[1] + 0.92, prev[2]], [bx, y + 0.92, bz], 0.06, 0.06, "brass");
      prev = [bx, y, bz];
    }
  }
  k.solid(SX - SR, 0, SZ - SR, SX + SR, H, SZ + SR);
  const collar = k.template("stairCollar", (T) => T.torus(0, 0, 0, 3.3, 0.12, BRASS, { n: 28 }));
  k.inst(collar, SX, H - 0.08, SZ);
}
