// The Dormitory Wing: four house entrances, each with its own trial.
import { WALL_YAW, beam } from "../builders.js";
import { HOUSES } from "../state.js";

const PI = Math.PI;
const W = 38, D = 8, H = 6.5;
const GATE_X = 4, WALL_X = -8;
const ROUND_X = -13.2;
const PASSWORDS = ["EMBERFALL", "THE RED HOUND", "FIRST LIGHT", "ASH AND OAK", "THE LONG WATCH"];
let passwordTurn = 0;
const passwordNow = () => PASSWORDS[(Math.floor(performance.now() / 90000) + passwordTurn) % PASSWORDS.length];
const norm = (s) => String(s || "").toLocaleLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim().replace(/^(a|an|the) /, "");

export default {
  id: "dormitoryWing",
  name: "Dormitory Wing",
  floor: 0,
  dimensions: { w: W, d: D, h: H },
  theme: {
    mood: "A lantern-lit corridor: a portrait murmurs, barrels wait to be tapped, and old stone hides its secrets",
    fill: { color: "#6a5a4a", ground: "#1a1512", intensity: 0.42 },
    lights: [
      { at: [-12, 4.8, 0], color: "#ffb26a", intensity: 0.95, range: 16, flicker: 0.12 },
      { at: [0, 4.8, 0], color: "#ffb26a", intensity: 0.95, range: 16, flicker: 0.12 },
      { at: [12, 4.8, 0], color: "#ffb26a", intensity: 0.95, range: 16, flicker: 0.12 },
    ],
    fog: { color: "#0d0a08", start: 16, end: 60 }, clear: "#050403",
  },
  shell: {
    wall: "stone", floor: "flagstone", ceiling: "timber", t: 1,
    openings: [
      { side: "n", at: -13.5, y0: 2.2, w: 1.3, h: 3.2, arch: "round", kind: "window" },
      { side: "s", at: -13.5, y0: 2.2, w: 1.3, h: 3.2, arch: "round", kind: "window" },
      { side: "s", at: -3, y0: 2.2, w: 1.3, h: 3.2, arch: "round", kind: "window" },
      { side: "s", at: 4.5, y0: 2.2, w: 1.3, h: 3.2, arch: "round", kind: "window" },
    ],
  },
  exits: [
    { id: "atrium", to: "gatehouseAtrium", side: "s", at: 12, w: 2.6, h: 4, arch: "pointed", spawn: [-6.75, 0, 13.6], facing: PI },
    { id: "gryffinmarch", to: "cindermarchCommon", side: "n", at: GATE_X, w: 2.8, h: 3.6, arch: "round", door: "none", label: "Enter Gryffinmarch Common Room", spawn: [0, 0, -5.2], facing: 0 },
    { id: "slytheger", to: "duskledgerCommon", side: "n", at: WALL_X, w: 2.8, h: 2.8, arch: "round", door: "none", label: "Enter Slytheger Common Room", spawn: [0, 0, -9.8], facing: 0 },
    { id: "hufflemere", to: "hollowmereCommon", side: "w", at: 0, w: 2.6, h: 3.2, arch: "round", door: "none", label: "Enter Hufflemere Common Room", spawn: [0, 0, -10.8], facing: 0 },
    { id: "ravenglass", to: "skyglassCommon", side: "e", at: 0, w: 2.6, h: 3.2, arch: "pointed", door: "none", label: "Enter Ravenglass Common Room", spawn: [-3.9, 0, 0], facing: PI / 2 },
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
    { type: "plaque", at: [8.6, 1.9, -D / 2], yaw: PI, lines: ["THE DORMITORY WING", "Gryffinmarch · Slytheger · Hufflemere · Ravenglass", "Lights out at the second bell"], w: 1.8, h: 0.8 },
    { type: "crest", house: "cindermarch", at: [GATE_X, 4.9, D / 2], w: 1.0, h: 1.2 },
    { type: "banner", house: "cindermarch", at: [GATE_X - 2.4, 6.0, D / 2], w: 1.1, h: 3.0 },
    { type: "crest", house: "duskledger", at: [WALL_X, 4.2, D / 2], w: 1.0, h: 1.2 },
    { type: "banner", house: "duskledger", at: [WALL_X - 2.3, 6.0, D / 2], w: 1.1, h: 3.0 },
    { type: "banner", house: "duskledger", at: [WALL_X + 2.3, 6.0, D / 2], w: 1.1, h: 3.0 },
    { type: "crest", house: "hollowmere", at: [-W / 2, 5.6, 0], yaw: WALL_YAW.w, w: 0.85, h: 1.0 },
    { type: "banner", house: "hollowmere", at: [-16.3, 6.0, D / 2], w: 1.1, h: 3.0 },
    { type: "banner", house: "hollowmere", at: [-16.3, 6.0, -D / 2], yaw: PI, w: 1.1, h: 3.0 },
    { type: "crest", house: "skyglass", at: [16.8, 5.6, D / 2], w: 0.85, h: 1.0 },
    { type: "banner", house: "skyglass", at: [W / 2, 6.2, 0], yaw: WALL_YAW.e, w: 1.1, h: 3.2 },
    { type: "plaque", at: [-12.4, 2.6, 3.7], lines: ["THE HUFFLEMERE BEAT", "2 · 4 · 1 · 3", "Keep an even rhythm"], w: 1.6, h: 0.8 },
  ],
  npcSpawns: [
    { id: "tamsin", name: "Tamsin Reed", role: "student", order: "hollowmere", at: [-14.8, -2.2], facing: -2.2, lines: ["The barrels answer to a steady hand. Hufflemere has never liked a hurried knock.", "The glass roof keeps the rain out. Mostly."] },
    { id: "orrin", name: "Orrin Vale", role: "student", order: "skyglass", at: [12.6, 2.6], facing: 2.4, lines: ["A riddle is only a door that wants you to look at it properly.", "The password changes. Dame Brindle forgets nothing, which makes her very cross about it."] },
  ],
  interactables: [
    { kind: "inspect", id: "wingPlaque", at: [8.6, 1.4, -D / 2 + 1], r: 1.8, label: "Read the plaque", title: "THE DORMITORY WING", text: "Four houses, four doors. Each entrance asks something different of the person who would enter." },
  ],
  build(k, room) {
    for (let x = -16.5; x <= 16.5; x += 3) beam(k, [x, H - 0.3, -D / 2], [x, H - 0.3, D / 2], 0.3, 0.4, "darkWood");
    k.pool(GATE_X, 0, D / 2 - 1.7, 1.9, HOUSES.cindermarch.glow);
    k.pool(WALL_X, 0, D / 2 - 1.7, 1.9, HOUSES.duskledger.glow);
    k.pool(-W / 2 + 2.2, 0, 0, 1.9, HOUSES.hollowmere.glow);
    k.pool(W / 2 - 2.2, 0, 0, 1.7, HOUSES.skyglass.glow);
    room.gate = gryffinmarchGate(k);
    room.hidden = slythegerWall(k);
    room.huffDoor = hufflemereDoor(k);
    room.riddleDoor = ravenglassDoor(k);
    room.rhythm = hufflemereBarrels(k);
  },
  setup(room) {
    const { k, inter, ctx } = room;
    const from = ctx.from;

    // Gryffinmarch: Dame Brindle's current password opens the portcullis.
    const G = room.gate;
    let gryffinOpen = from === "cindermarchCommon";
    G.gate.position.y = gryffinOpen ? 3.8 : 0;
    G.solid.off = gryffinOpen;
    let passwordBusy = false;
    inter.get("exit:gryffinmarch").enabled = () => gryffinOpen && !passwordBusy;
    inter.add({
      id: "brindlePortrait", kind: "use", at: [GATE_X + 2.3, 1.4, D / 2 - 1.1], r: 2.0,
      label: "Ask Dame Brindle for the password",
      async use(c) {
        const word = passwordNow();
        G.mouth.position.y = 1.39;
        await k.tween(0.36, (t) => (G.mouth.position.y = 1.39 + Math.sin(t * PI * 6) * 0.06));
        G.mouth.position.y = 1.39;
        c.toast(`DAME BRINDLE QUILL<small>“A password? Of course. It is <b>${word}</b>. And do try to remember it for longer than a minute.”</small>`, 5200);
      },
    });
    inter.add({
      id: "gryffinPassword", kind: "use", at: [GATE_X, 1.2, D / 2 - 1.0], r: 1.65,
      enabled: () => !gryffinOpen && !passwordBusy,
      label: "Speak the current password",
      async use(c) {
        passwordBusy = true;
        const answer = await c.ask({ title: "DAME BRINDLE'S PORTRAIT", prompt: "Speak the password she just gave you.", placeholder: "Password", submit: "Speak" });
        if (norm(answer) !== norm(passwordNow())) {
          if (answer !== null) c.toast("THE PORTRAIT SNORTS<small>“That is not the password I gave you. Listen properly.”</small>", 3000);
          passwordBusy = false;
          return;
        }
        const start = G.gate.position.y;
        c.sfx.door();
        await k.tween(1.2, (t) => (G.gate.position.y = start + (3.8 - start) * t));
        G.solid.off = true;
        gryffinOpen = true;
        passwordTurn++;
        c.toast("THE PORTCULLIS RISES<small>Dame Brindle changes the password as the gate lifts. It will be different next time.</small>", 3600);
        passwordBusy = false;
      },
    });

    // Slytheger: one of the five matching stones releases the concealed wall.
    const S = room.hidden;
    let slythegerOpen = from === "duskledgerCommon";
    S.door.rotation.y = slythegerOpen ? S.openYaw : S.closedYaw;
    S.solid.off = slythegerOpen;
    inter.get("exit:slytheger").enabled = () => slythegerOpen && !S.busy;
    S.stones.forEach((stone, i) => inter.add({
      id: `slythegerStone${i}`, kind: "use", at: [stone.x, 1.45, D / 2 - 0.25], r: 0.95, dy: 1.7,
      label: "Press the dungeon stone",
      async use(c) {
        if (S.busy || slythegerOpen) return;
        S.busy = true;
        c.sfx.tick();
        const y = stone.node.position.y;
        await k.tween(0.12, (t) => (stone.node.position.y = y - 0.08 * Math.sin(t * PI)));
        if (i !== S.correct) {
          c.toast("A STONE CLICKS<small>The wall stays seamless. This is not the right stone.</small>", 2200);
          S.busy = false;
          return;
        }
        c.sfx.door();
        await k.tween(1.2, (t) => (S.door.rotation.y = S.closedYaw + (S.openYaw - S.closedYaw) * t));
        S.solid.off = true;
        slythegerOpen = true;
        c.toast("THE HIDDEN WALL TURNS<small>The stonework swings inward, revealing the Slytheger stair.</small>", 3600);
        S.busy = false;
      },
    }));

    // Hufflemere: tap the four barrels in order, keeping the beat.
    const R = room.huffDoor;
    let hufflemereOpen = from === "hollowmereCommon";
    R.door.rotation.y = hufflemereOpen ? R.openYaw : R.closedYaw;
    R.solid.off = hufflemereOpen;
    inter.get("exit:hufflemere").enabled = () => hufflemereOpen && !R.busy;
    const rhythm = [1, 3, 0, 2];
    let progress = 0, lastTap = 0;
    room.rhythm.forEach((drum, i) => inter.add({
      id: `hufflemereDrum${i}`, kind: "use", at: [drum.x, 0.9, drum.z], r: 1.05, dy: 1.6,
      label: `Knock barrel ${i + 1}`,
      async use(c) {
        if (R.busy || hufflemereOpen) return;
        const now = performance.now();
        if (now - lastTap < 150) return; // ignore an accidental double-press
        // Allow time to walk between barrels; only a long pause loses the beat.
        const late = progress > 0 && now - lastTap > 6000;
        if (late) progress = 0;
        lastTap = now;
        c.sfx.door();
        drum.node.position.y = 0.08;
        await k.tween(0.1, (t) => (drum.node.position.y = 0.08 * (1 - t)));
        if (i !== rhythm[progress]) {
          progress = i === rhythm[0] ? 1 : 0;
          if (late) c.toast("THE BEAT FADES<small>Too long a pause. Start again: 2 - 4 - 1 - 3.</small>", 2100);
          else c.toast("THE BEAT BREAKS<small>Start again: 2 · 4 · 1 · 3, steady and clear.</small>", 2100);
          return;
        }
        progress++;
        if (progress < rhythm.length) return;
        R.busy = true;
        c.sfx.door();
        await k.tween(1.1, (t) => (R.door.rotation.y = R.closedYaw + (R.openYaw - R.closedYaw) * t));
        R.solid.off = true;
        hufflemereOpen = true;
        c.toast("THE HUFFLEMERE DOOR OPENS<small>The final beat rolls through the corridor, and the round door swings aside.</small>", 3600);
        R.busy = false;
      },
    }));

    // Ravenglass: accept the riddle's answer in ordinary wording or a synonym.
    const V = room.riddleDoor;
    let ravenglassOpen = from === "skyglassCommon";
    V.door.rotation.y = ravenglassOpen ? V.openYaw : V.closedYaw;
    V.solid.off = ravenglassOpen;
    inter.get("exit:ravenglass").enabled = () => ravenglassOpen && !V.busy;
    const answers = new Set(["clock", "watch", "timepiece", "time keeper", "timekeeper", "wall clock", "grandfather clock", "hour clock"]);
    inter.add({
      id: "ravenglassRiddle", kind: "use", at: [W / 2 - 1.0, 1.4, 0], r: 1.7,
      enabled: () => !ravenglassOpen && !V.busy,
      label: "Answer the Ravenglass riddle",
      async use(c) {
        V.busy = true;
        const answer = await c.ask({ title: "THE RAVENGLASS DOOR", prompt: "I have a face but no eyes, hands but no fingers, and I mark every passing hour. What am I?", placeholder: "Your answer", submit: "Answer" });
        const spoken = norm(answer);
        const correctAnswer = answers.has(spoken) || /\b(clock|watch|timepiece|timekeeper|horologe|chronometer)\b/.test(spoken);
        if (!correctAnswer) {
          if (answer !== null) c.toast("THE RIDDLE REMAINS<small>“That answer does not mark the hours.”</small>", 2600);
          V.busy = false;
          return;
        }
        c.sfx.door();
        await k.tween(1.0, (t) => (V.door.rotation.y = V.closedYaw + (V.openYaw - V.closedYaw) * t));
        V.solid.off = true;
        ravenglassOpen = true;
        c.toast("THE RIDDLE DOOR OPENS<small>The answer is accepted. A narrow stair winds up into Ravenglass.</small>", 3400);
        V.busy = false;
      },
    });
    return null;
  },
};

function gryffinmarchGate(k) {
  let gate, mouth;
  k.at(GATE_X, D / 2, WALL_YAW.n, () => {
    gate = k.part("gryffinmarchPortcullis", (T) => {
      for (let x = -1.25; x <= 1.26; x += 0.25) {
        T.box(x - 0.045, 0.08, -0.045, x + 0.045, 3.55, 0.045, "iron");
        T.cyl(x, 0, 0, 0.12, 0.09, "iron", { n: 5 });
      }
      for (const y of [0.45, 1.45, 2.45, 3.4]) T.box(-1.4, y - 0.06, -0.07, 1.4, y + 0.06, 0.07, "brass");
    }, 0, 0, 0.34);
  });
  const solid = k.solid(GATE_X - 1.4, 0, D / 2 + 0.08, GATE_X + 1.4, 3.65, D / 2 + 0.62);
  k.box(GATE_X + 1.7, 0, D / 2 - 0.75, GATE_X + 3.1, 2.2, D / 2 - 0.25, "darkWood");
  k.box(GATE_X + 1.82, 0.14, D / 2 - 0.2, GATE_X + 2.98, 2.06, D / 2 - 0.12, "gold");
  k.part("dameBrindlePortrait", (T) => {
    T.box(-0.48, -0.1, 0, 0.48, 1.85, 0.08, "paleStone");
    T.sphere(0, 1.25, -0.08, 0.39, "#d8b99a", { seg: 10 });
    T.sphere(-0.14, 1.3, -0.39, 0.045, "#211b18", { seg: 6 });
    T.sphere(0.14, 1.3, -0.39, 0.045, "#211b18", { seg: 6 });
    T.box(-0.13, 0.94, -0.4, 0.13, 1.0, -0.38, "#6f2f28");
    T.box(-0.38, 0.35, -0.05, 0.38, 0.84, 0.12, "#7a2633");
    T.sphere(0, 1.73, -0.02, 0.12, "#eee4cb", { seg: 7 });
  }, GATE_X + 2.4, 0.25, D / 2 - 0.62);
  mouth = k.part("dameBrindleMouth", (T) => T.box(-0.13, -0.025, -0.01, 0.13, 0.025, 0.01, "#6f2f28"), GATE_X + 2.4, 1.39, D / 2 - 0.99);
  return { gate, solid, mouth };
}

function slythegerWall(k) {
  let door;
  const stones = [];
  k.at(WALL_X, D / 2, WALL_YAW.n, () => {
    door = k.part("slythegerHiddenWall", (T) => {
      T.box(0, 0, -0.08, 2.8, 2.8, 0.12, "darkStone");
      for (let y = 0.28; y < 2.7; y += 0.62) for (let x = 0.22; x < 2.7; x += 0.67) {
        const shift = Math.floor(y / 0.62) % 2 ? 0.26 : 0;
        T.box(x + shift - 0.06, y, 0.13, x + shift + 0.5, y + 0.48, 0.2, "stone");
      }
    }, -1.4, 0, 0.18);
    const xs = [-1.05, -0.52, 0, 0.52, 1.05];
    for (const [i, x] of xs.entries()) {
      const node = k.part(`slythegerPressStone${i}`, (T) => {
        T.box(-0.16, -0.16, -0.03, 0.16, 0.16, 0.05, "mossStone");
        T.sphere(0, 0, -0.04, 0.09, i === 2 ? "#83936a" : "#666459", { seg: 6 });
      }, x, 1.55, -0.16);
      stones.push({ x: WALL_X + x, node });
    }
  });
  const solid = k.solid(WALL_X - 1.4, 0, D / 2 + 0.06, WALL_X + 1.4, 2.8, D / 2 + 0.5);
  k.box(WALL_X - 1.8, 0, D / 2 - 0.55, WALL_X + 1.8, 0.12, D / 2 + 0.3, "mossStone");
  return { door, solid, stones, correct: 2, busy: false, closedYaw: door.rotation.y, openYaw: door.rotation.y + PI / 2 };
}

function hufflemereDoor(k) {
  let door;
  k.at(-W / 2, 0, WALL_YAW.w, () => {
    const ring = k.template("hufflemereOakRing", (T) => T.torus(0, 0, 0, 1.46, 0.12, "paleWood", { rot: [PI / 2, 0, 0], n: 28 }));
    k.inst(ring, 0, 1.45, -0.3);
    door = k.part("hufflemereRoundDoor", (T) => {
      T.cyl(1.12, 0, 0, 0.1, 2.22, HOUSES.hollowmere.primary, { rot: [PI / 2, 0, 0], center: true, n: 28 });
      for (const y of [-0.65, 0, 0.65]) T.box(0.05, y - 0.045, -0.07, 2.18, y + 0.045, -0.04, "paleWood");
      T.torus(1.12, 0, -0.12, 0.12, 0.035, "brass", { rot: [PI / 2, 0, 0], n: 12 });
    }, -1.12, 1.12, -0.52);
  });
  const solid = k.solid(-W / 2 - 0.52, 0, -1.2, -W / 2 + 0.62, 2.5, 1.2);
  return { door, solid, closedYaw: door.rotation.y, openYaw: door.rotation.y + PI / 2, busy: false };
}

function hufflemereBarrels(k) {
  const out = [];
  const zs = [-2.4, -0.8, 0.8, 2.4];
  zs.forEach((z, i) => {
    const x = ROUND_X;
    const node = k.part(`hufflemereRhythmBarrel${i}`, (T) => {
      T.cyl(0, 0.52, 0, 0.43, 0.52, i % 2 ? "paleWood" : "darkWood", { n: 12 });
      T.torus(0, 0.29, 0, 0.44, 0.045, "iron", { n: 12 });
      T.torus(0, 0.76, 0, 0.44, 0.045, "iron", { n: 12 });
      T.cyl(0, 0.8, 0, 0.12, 0.04, "brass", { n: 8 });
    }, x, 0, z);
    k.solid(x - 0.48, 0, z - 0.48, x + 0.48, 1.05, z + 0.48);
    out.push({ x, z, node });
  });
  return out;
}

function ravenglassDoor(k) {
  let door;
  k.at(W / 2, 0, WALL_YAW.e, () => {
    door = k.part("ravenglassRiddleDoor", (T) => {
      T.box(0, 0, -0.08, 2.6, 3.2, 0.12, "darkWood");
      T.box(0.18, 0.18, 0.14, 2.42, 3.02, 0.2, "#272840");
      for (const x of [0.42, 2.18]) T.box(x - 0.05, 0.25, 0.22, x + 0.05, 2.92, 0.27, "brass");
      T.sphere(1.3, 1.95, 0.3, 0.42, "#b9a0ff", { seg: 10, glow: true });
      T.torus(1.3, 1.95, 0.29, 0.65, 0.035, "gold", { n: 24 });
      for (let i = 0; i < 8; i++) {
        const a = (i * PI) / 4;
        T.sphere(1.3 + Math.cos(a) * 0.82, 1.95 + Math.sin(a) * 0.82, 0.3, 0.06, "wax", { seg: 5, glow: true });
      }
    }, -1.3, 0, -0.52);
  });
  const solid = k.solid(W / 2 - 0.52, 0, -1.3, W / 2 + 0.62, 3.2, 1.3);
  k.box(W / 2 - 0.4, 1.2, -3.6, W / 2 - 0.28, 2.6, -1.4, "darkWood");
  return { door, solid, closedYaw: door.rotation.y, openYaw: door.rotation.y - PI / 2, busy: false };
}