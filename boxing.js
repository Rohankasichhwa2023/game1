// boxing.js — the fights at the Iron Corner, Midtown's boxing club.
//
// Up the steps to the ring (E) there's always somebody next: a ladder of
// eleven named boxers, the last of them the champion, then challengers without
// end. Each one hits harder, takes more, sees more coming and gives you less
// time than the one before, and each boxes their own way (STYLE).
//
// A bout is a real boxing match: three one-minute rounds (five for the title),
// a bell, a minute's breather in the corner, judges scoring ten points a round,
// a count of ten when somebody's down, three times down in a round and it's
// stopped. It doesn't use melee.js (street fighting): here both boxers follow
// the same rules —
//   • health goes with every clean punch and only partly comes back between rounds;
//   • stamina goes with every punch thrown, blocked or missed: tired punches
//     are slow and weak, and a guard with nothing left behind it breaks;
//   • a raised guard stops most of a head shot, nothing of a body shot;
//   • slip a punch and yours, straight back, counts for nearly double.
//
// main.js moves nobody while a bout is on: stepBoxing() works out where both
// boxers are and what they're doing, and main.js puts the player there
// (boxPlayer), plays the clips (boxFist) and the camera (boxCamera).
import { clamp, angDiff, LITE } from "./engine.js";
import { RENDER_SHIFT } from "./interiors.js";
import { fightPose, fistClip } from "./fistClips.js";
import { fightKeys } from "./fightKeys.js";
import { loadBoxer, makeOpponent, drawOpponent, dropOpponent, makeGlove, bruise } from "./boxer.js";
import {
  CLUB, RING_Y, RING, DOOR, STEPS, placeClub, showFront, inHall, buildHall, dropHall, updateHall, drawFolk, drawBoard, drawLadder, cheer, folkLook4, hitBag, clearRopes, spray,
} from "./boxingHall.js";

const O = RENDER_SHIFT;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const rnd = (a, b) => a + (b - a) * Math.random();
const pickOf = (l) => l[Math.floor(Math.random() * l.length)];

// hooks from main.js: pos, wanted(), away(), night(), toast(html, ms), cash(),
// addCash(n), sfx, keys, palms() ([left, right] nodes), fists() (clip lengths),
// punching() ({ id, u, n } of the player's own street moves), shake(k)
let H = null;

// ---------------------------------------------------------------- the ladder
// hp: how much they take · pow: how hard they hit · spd: how fast · tell: how
// long you see it coming (s) · guard / slip: how often they stop / slip yours ·
// rest: how long between attacks (s) · combo: the most punches in one go
const LADDER = [
  { name: "Benny Walsh", nick: "Doorbell", from: "the Riverside", style: "slugger", hp: 92, pow: 0.55, spd: 1.0, tell: 0.5, guard: 0.12, slip: 0, rest: [1.7, 2.8], combo: 1, purse: 150, say: "First night in the ring for him too.",
    look: { skin: "#e6b592", hair: "#a5642e", trunks: "#3c7a44", trim: "#f0ead8", gloves: "#3c7a44", wide: 1.02, high: 0.98 } },
  { name: "Marcus Odell", nick: "Slow Train", from: "the Rail Yards", style: "slugger", hp: 112, pow: 0.68, spd: 0.95, tell: 0.46, guard: 0.18, slip: 0, rest: [1.6, 2.7], combo: 2, purse: 250, say: "You'll see it coming. Just don't be there when it arrives.",
    look: { skin: "#8a5a3e", hair: "#15110f", trunks: "#d08a1c", trim: "#1a1a1e", gloves: "#1f1f24", wide: 1.12, high: 1.02, beard: true } },
  { name: "Leo Fontaine", nick: "Long Distance", from: "Saint-Clair", style: "outboxer", hp: 114, pow: 0.68, spd: 1.16, tell: 0.36, guard: 0.25, slip: 0.08, rest: [1.2, 2.1], combo: 2, purse: 400, say: "All jab, all night. Get inside it.",
    look: { skin: "#d8a27c", hair: "#2a1c12", trunks: "#e9e6de", trim: "#1d3fa0", gloves: "#1d3fa0", wide: 0.96, high: 1.04 } },
  { name: "Dusty Rourke", nick: "Hayloft", from: "the Valley", style: "swarmer", hp: 128, pow: 0.68, spd: 1.14, tell: 0.34, guard: 0.2, slip: 0.04, rest: [1.2, 2.0], combo: 3, purse: 600, say: "Comes forward. Only forward.",
    look: { skin: "#e9bd9e", hair: "#b0482a", trunks: "#7a2430", trim: "#e6c25a", gloves: "#a3141f", wide: 1.06, high: 0.98, beard: true } },
  { name: "Andre Vance", nick: "Metronome", from: "Midtown", style: "boxer", hp: 138, pow: 0.74, spd: 1.22, tell: 0.31, guard: 0.32, slip: 0.12, rest: [1.1, 1.9], combo: 3, purse: 850, say: "One-two. One-two. Then the one you didn't count.",
    look: { skin: "#6f4732", hair: "#100d0c", trunks: "#1c1c22", trim: "#d9a836", gloves: "#d9a836", wide: 1.03, high: 1.02 } },
  { name: "Viktor Hale", nick: "Cellar Door", from: "the Docks", style: "body", hp: 146, pow: 0.73, spd: 1.2, tell: 0.29, guard: 0.32, slip: 0.1, rest: [1.1, 1.9], combo: 3, purse: 1200, say: "He goes to the body. By the third you can't lift your arms.",
    look: { skin: "#e2b593", hair: "#3b3b40", bald: true, trunks: "#3a3f4a", trim: "#c0c6d0", gloves: "#5a2f1c", wide: 1.1, high: 1.0, beard: true } },
  { name: "Silas Quade", nick: "The Mirror", from: "the Heights", style: "counter", hp: 168, pow: 0.95, spd: 1.28, tell: 0.27, guard: 0.36, slip: 0.3, rest: [1.2, 2.1], combo: 2, purse: 1600, say: "He waits. Miss, and he won't.",
    look: { skin: "#b67c57", hair: "#14100e", trunks: "#5b2a86", trim: "#d8d8e4", gloves: "#5b2a86", wide: 0.99, high: 1.03 } },
  { name: "Oren Strand", nick: "Anvil", from: "the Foundry", style: "slugger", hp: 194, pow: 1.16, spd: 1.16, tell: 0.33, guard: 0.32, slip: 0, rest: [1.1, 1.9], combo: 2, purse: 2200, say: "Forty-one fights. Nobody has heard the last bell.",
    look: { skin: "#dba57f", hair: "#1b1512", bald: true, trunks: "#1f2f6b", trim: "#c4202a", gloves: "#c4202a", wide: 1.2, high: 1.07 } },
  { name: "Kit Moreno", nick: "Static", from: "Scarlet Row", style: "swarmer", hp: 164, pow: 0.64, spd: 1.46, tell: 0.21, guard: 0.35, slip: 0.22, rest: [1.1, 1.9], combo: 5, purse: 3000, say: "Hands so quick the bell's still ringing.",
    look: { skin: "#c48b63", hair: "#2b1a3a", trunks: "#ff3d9a", trim: "#19191d", gloves: "#ff3d9a", wide: 0.97, high: 0.98 } },
  { name: "Dante Crowe", nick: "The Surgeon", from: "Midtown", style: "boxer", hp: 180, pow: 0.78, spd: 1.42, tell: 0.21, guard: 0.45, slip: 0.25, rest: [1.4, 2.4], combo: 3, purse: 4200, say: "Finds the one spot. Goes back to it.",
    look: { skin: "#5d3a29", hair: "#0e0c0b", trunks: "#f2f2f2", trim: "#0f7f86", gloves: "#0f7f86", wide: 1.06, high: 1.04, beard: true } },
  { name: "Ezekiel Stone", nick: "The Verdict", from: "the Iron Corner", style: "champion", hp: 194, pow: 0.79, spd: 1.48, tell: 0.18, guard: 0.5, slip: 0.28, rest: [1.5, 2.6], combo: 4, purse: 10000, rounds: 5, title: true, say: "The champion. Nine years. No one has gone the distance.",
    look: { skin: "#7a4d35", hair: "#141010", trunks: "#0f0f12", trim: "#d9a836", gloves: "#101014", boots: "#d9a836", wide: 1.13, high: 1.06, beard: true } },
];
// after the belt: challengers, each a bit more than the last
const FIRST = ["Rafe", "Cole", "Jonah", "Emmett", "Nico", "Boyd", "Tariq", "Ansel", "Rhys", "Malik", "Otis", "Gideon"], LAST = ["Harker", "Bellamy", "Stroud", "Vega", "Holloway", "Pike", "Okoro", "Lindqvist", "Marsh", "Draven", "Kincaid", "Sorrel"];
const NICKS = ["Thunderhead", "Nightshift", "The Ledger", "Coldwater", "Sledge", "Second Wind", "The Landlord", "Blackout", "Switchback", "Granite", "The Toll", "Red Line"];
const TONES = ["#e6b592", "#8a5a3e", "#c48b63", "#5d3a29", "#dba57f", "#6f4732"], DYES = ["#a3141f", "#1d3fa0", "#1c1c22", "#3c7a44", "#d9a836", "#5b2a86", "#0f7f86", "#e9e6de", "#ff6a1f"];
function challenger(n) {
  const k = 1 + n * 0.07, st = ["boxer", "slugger", "swarmer", "counter", "body", "outboxer"][n % 6], d = DYES[(n * 5 + 2) % 9];
  return {
    name: `${FIRST[(n * 7 + 3) % 12]} ${LAST[(n * 5 + n / 12 + 1) % 12 | 0]}`, nick: NICKS[(n * 11 + 5) % 12], from: "the title queue", style: st,
    hp: Math.round(202 * (1 + n * 0.07)), pow: 0.9 * k, spd: Math.min(1.85, 1.48 + n * 0.025), tell: Math.max(0.1, 0.18 - n * 0.006), guard: Math.min(0.7, 0.5 + n * 0.02), slip: Math.min(0.45, 0.28 + n * 0.015),
    rest: [Math.max(0.5, 1.45 - n * 0.05), Math.max(1, 2.5 - n * 0.07)], combo: Math.min(7, 4 + (n >> 2)), purse: 6000 + n * 1500, rounds: 5, title: true, say: `Title defence number ${n + 1}. They want your belt.`,
    look: { skin: TONES[(n * 5) % 6], hair: ["#141010", "#5a3a20", "#2a1c12"][n % 3], bald: n % 4 === 2, beard: n % 3 === 1, trunks: d, trim: DYES[(n * 5 + 6) % 9], gloves: d, wide: 1 + ((n * 7) % 5) * 0.045, high: 0.98 + ((n * 3) % 4) * 0.03 },
  };
}
const foeAt = (i) => (i < LADDER.length ? LADDER[i] : challenger(i - LADDER.length));

const STORE = "boxing";
let rec = { next: 0, w: 0, l: 0, d: 0, ko: 0 };
try { rec = Object.assign(rec, JSON.parse(localStorage.getItem(STORE) || "{}")); } catch { /* a fresh start */ }
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(rec)); } catch { /* not kept */ } };
const belt = () => rec.next >= LADDER.length;
const record = () => `${rec.w}–${rec.l}${rec.d ? "–" + rec.d : ""} · ${rec.ko} KO`;
const rankOf = (i) => (i < LADDER.length - 1 ? "#" + (LADDER.length - 1 - i) : i === LADDER.length - 1 ? "CHAMPION" : "CHALLENGER");
function ladderRows() {
  const rows = LADDER.map((f, i) => ({ rank: i === LADDER.length - 1 ? "★" : LADDER.length - 1 - i, name: f.name, beaten: i < rec.next, next: i === rec.next })).reverse();
  if (belt()) rows.unshift({ rank: "★", name: "YOU, THE CHAMPION", next: false, beaten: false });
  return rows;
}

// ---------------------------------------------------------------- the punches
// rate: how fast the clip is played · dmg · cost: stamina · reach: how far apart
// (m, body to body) it still lands · near: where it's thrown from · chain: how
// far into it (0..1) the next one can start
const PUNCH = {
  jab: { clip: "jab", rate: 2.0, dmg: 4.2, cost: 4, reach: 1.56, near: 1.24, chain: 0.5, react: "hitHead2" },
  cross: { clip: "cross", rate: 1.85, dmg: 8.4, cost: 7.5, reach: 1.56, near: 1.24, chain: 0.58, react: "hitHead" },
  hook: { clip: "hook", rate: 1.75, dmg: 10.5, cost: 9.5, reach: 1.42, near: 1.13, chain: 0.52, react: "hitHead", heavy: true },
  upper: { clip: "uppercut", rate: 1.95, dmg: 13, cost: 12.5, reach: 1.38, near: 1.1, chain: 0.5, react: "hitHead", heavy: true },
  // (the power punch: only with the power bar full. Slow to come, and it goes through a guard)
  hay: { clip: "cross", rate: 1.45, dmg: 27, cost: 6, reach: 1.68, near: 1.24, chain: 0.95, react: "hitHead", heavy: true, hay: true },
  body: { clip: "hook", rate: 1.8, dmg: 7.5, cost: 8, reach: 1.44, near: 1.14, chain: 0.5, react: "hitBody", low: true, lean: 0.17 },
};
// how much of a punch's dmg counts, on you and on them (tuned with bots of three
// skills playing the whole ladder), and what you get up with, time after time
// you: how hard you're hit, them: how hard they are (up, down = harder)
const TUNE = { you: 0.6, them: 0.56, tell: 0.9, rush: 0.7, rise: [0, 0.55, 0.42, 0.32, 0.24] };
const STYLE = {
  slugger: { far: 1.42, press: 0.75, combos: [["cross"], ["hook"], ["jab", "cross"], ["hook", "upper"], ["body", "hook"]] },
  outboxer: { far: 1.75, press: 0.2, combos: [["jab"], ["jab", "jab"], ["jab", "cross"], ["jab", "jab", "cross"]] },
  swarmer: { far: 1.3, press: 1, combos: [["jab", "cross", "hook"], ["body", "body", "hook"], ["hook", "hook"], ["jab", "body", "upper"], ["jab", "cross", "hook", "body", "upper"]] },
  boxer: { far: 1.5, press: 0.5, combos: [["jab", "cross"], ["jab", "jab", "cross"], ["jab", "cross", "hook"], ["jab", "body", "hook"], ["cross", "hook", "cross", "upper"]] },
  body: { far: 1.38, press: 0.8, combos: [["body"], ["jab", "body"], ["body", "body", "upper"], ["jab", "body", "hook"], ["body", "hook"]] },
  counter: { far: 1.65, press: 0.15, combos: [["cross"], ["jab"], ["cross", "hook"], ["upper"]] },
  champion: { far: 1.4, press: 0.6, combos: [["jab", "cross"], ["jab", "body", "hook"], ["jab", "cross", "body", "upper"], ["hook", "cross"], ["jab", "jab", "cross", "hook", "upper"], ["upper"]] },
};

// ---------------------------------------------------------------- a bout
let B = null; // { foe def, i, A (you), D (them), state, t, round, clock, ... }
let gloves = null, loadingFoe = false;
export const boxLive = () => !!B;
// (the round itself: the main camera, crosshair and prompts stand aside from the card on)
const boxer = (hp, pow, spd, x, z) => ({
  x, z, h: Math.atan2(-x, -z), vx: 0, vz: 0, hp, max: hp, st: 100, pow, spd, act: null, block: false, held: 0, lean: 0, roll: 0,
  counterT: 0, dazed: 0, rush: 0, hurtN: 0, tough: 0, downs: 0, roundDowns: 0, dealt: 0, landed: 0, thrown: 0, idle: Math.random(), openT: 0, hitAt: -9, step: 0,
});

export function initBoxing(hooks, busy) {
  H = hooks;
  makeHud();
  return placeClub(busy);
}
export const boxingClub = () => CLUB;
export function boxingFrame(dt) {
  if (H && CLUB.door) showFront(H.pos, H.away(), H.night());
  if (inHall() && !B) {
    // round the hall on your own two feet: the bags take a punch
    const p = H.punching();
    if (p && p.n !== bagN && p.u > 0.3) {
      bagN = p.n;
      if (hitBag(H.pos.x - O.x, H.pos.z - O.z, Math.sin(p.h), Math.cos(p.h), p.heavy ? 1.9 : 1.2)) { H.sfx.impact(!!p.heavy); H.shake(0.05); }
    }
  }
}
let bagN = -1;
const atDoor = (p) => CLUB.door && Math.abs(p.y - CLUB.y) < 2 && Math.hypot(p.x - CLUB.door.x, p.z - CLUB.door.z) < 1.9;
export function boxingDoorPrompt(p) {
  if (!atDoor(p)) return "";
  return H.wanted() ? "The doorman shakes his head: <b>not with the police after you</b>" : `<kbd>E</kbd> Go into the <b>Iron Corner</b> · boxing club · ${belt() ? "you're the champion" : "cash fights"}`;
}
export function boxingDoor(p) {
  if (!atDoor(p)) return null;
  return H.wanted() ? { why: "THE DOORMAN<small>“Not with the cops on your tail. Lose them first.”</small>" } : { go: true };
}
export function enterBoxing() {
  const at = buildHall(ladderRows());
  loadBoxer();
  idleBoard();
  return at;
}
export function leaveBoxing() {
  endBout();
  dropHall();
  return CLUB.out;
}
const near = (p, q, r) => Math.hypot(p.x - O.x - q.x, p.z - O.z - q.z) < r;
export function boxingPrompt(p) {
  if (B) return "";
  if (near(p, DOOR, 1.6)) return "<kbd>E</kbd> Leave the Iron Corner";
  if (near(p, STEPS, 2.1)) return loadingFoe ? "They're on their way to the ring…" : `<kbd>E</kbd> Step up to the ring · next: <b>${foeAt(rec.next).name}</b>`;
  return "";
}
export function boxingInteract(p) {
  if (B) return null;
  if (near(p, DOOR, 1.6)) return "leave";
  if (near(p, STEPS, 2.1)) openCard();
  return null;
}
const idleBoard = () => drawBoard("NEXT", foeAt(rec.next).name.split(" ")[1].toUpperCase(), "VS", belt() ? "TITLE DEFENCE" : "FIGHT NIGHT");

// ---- the card: who you're about to fight
let sel = 0, cardAt = 0;
async function openCard() {
  if (loadingFoe) return;
  loadingFoe = true;
  await Promise.race([loadBoxer(), new Promise((r) => setTimeout(r, 9000))]);
  loadingFoe = false;
  if (!inHall() || B) return;
  sel = rec.next;
  B = { state: "card", t: 0, i: sel, foe: foeAt(sel) };
  cardAt = performance.now();
  showCard();
}
function showCard() {
  const f = foeAt(sel), bar = (v) => `<i><b style="width:${Math.round(clamp(v, 0.06, 1) * 100)}%"></b></i>`;
  const again = sel < rec.next, purse = again ? Math.round(f.purse * 0.2) : f.purse;
  ui.card.innerHTML = `<div class="bxr">${f.title ? (sel >= LADDER.length ? "TITLE DEFENCE" : "FOR THE TITLE") : again ? "REMATCH" : "NEXT FIGHT"} · ${f.rounds || 3} ROUNDS</div>
<div class="bxn"><div><small>${record()}</small>YOU</div><em>VS</em><div><small>${rankOf(sel)} · ${f.from}</small>${f.name}<span>“${f.nick}”</span></div></div>
<p>${f.say}</p>
<div class="bxs"><label>Power</label>${bar(f.pow / 1.35)}<label>Speed</label>${bar((f.spd - 0.75) / 1)}<label>Defence</label>${bar((f.guard + f.slip) / 1)}<label>Chin</label>${bar((f.hp - 50) / 200)}</div>
<div class="bxp">Purse <b>$${purse.toLocaleString()}</b></div>
<div class="bxk"><span><kbd>E</kbd> Fight</span>${rec.next ? "<span><kbd>A</kbd><kbd>D</kbd> Pick another</span>" : ""}<span><kbd>Q</kbd> Not now</span></div>
<div class="bxh"><b>Left click</b> jab, cross · <b>Q</b> hook · <b>E</b> uppercut · <b>C</b> body shot<br><b>Right click</b> guard · <b>Space</b> + a direction: slip it, then hit back · <b>F</b> power punch, when the purple bar is full</div>`;
  ui.card.classList.remove("low");
  ui.card.classList.add("on");
}
function startBout() {
  ui.card.classList.remove("on");
  const f = foeAt(sel);
  B = {
    i: sel, foe: f, state: "intro", t: 0, round: 1, rounds: f.rounds || 3, clock: 60, cards: [[0, 0], [0, 0], [0, 0]], slow: 0, slowK: 1, stop: 0,
    A: boxer(100, 1, 1, -1.9, -1.9), D: boxer(f.hp, f.pow, f.spd, 1.9, 1.9), p: boxTest.dry ? { root: null } : makeOpponent(f.look),
    ai: { cool: 1.2, plan: [], think: 0, side: 1, sideT: 0, guardT: 0, up: false, seen: null, reactT: 0, streak: 0, last: "" },
    counters: 0, tape: [], tapeT: 0, kick: 0, tilt: 0, beat: 0, q: null, qT: 0, combo: 0, comboT: 0, ref: { x: 1.8, z: 0 }, orbit: 0, count: 0, mash: 0,
  };
  B.p.x = B.D.x; B.p.z = B.D.z;
  if (!gloves) {
    const [l, r] = H.palms() || [];
    if (l && r) {
      gloves = [makeGlove("#c4202a", "L"), makeGlove("#c4202a", "R")];
      gloves[0].parent = l; gloves[1].parent = r;
      for (const g of gloves) { g.position.y = 0.045; g.scaling.setAll(1.14); }
    }
  }
  if (gloves) for (const g of gloves) g.setEnabled(true);
  document.body.classList.add("boxing");
  ui.a.textContent = "YOU"; ui.d.textContent = f.name.toUpperCase();
  ui.dn.textContent = `“${f.nick}”`; ui.an.textContent = belt() ? "THE CHAMPION" : record();
  ui.hud.classList.add("on");
  if (boxTest.dry) return;
  big(f.name.toUpperCase(), `“${f.nick}” · from ${f.from}`, 2600);
  H.sfx.crowd(0.7);
  cheer(0.8);
  bars();
}
function endBout() {
  if (!B) return;
  if (B.p && B.p.root) dropOpponent(B.p);
  if (gloves) for (const g of gloves) g.setEnabled(false);
  B = null;
  clearRopes(0, 0);
  document.body.classList.remove("boxing");
  ui.hud.classList.remove("on"); ui.card.classList.remove("on"); ui.big.classList.remove("on"); ui.rep.classList.remove("on"); fightKeys(null, "", "ring");
}
// (when the page is left, or something else takes you out of there)
export function quitBout() { endBout(); }

// ---------------------------------------------------------------- what you press
// returns true when the key belongs to the bout
const MOVE = /^(Key[WASDR]|Arrow\w+|Shift\w+)$/;
export function boxKey(code, repeat) {
  if (!B) return false;
  if (code === "Escape") return false;
  if (repeat) return true;
  if (B.state === "card") {
    if (performance.now() - cardAt < 250) return true;
    if (code === "KeyE" || code === "Enter") startBout();
    else if (code === "KeyQ" || code === "Backspace") { endBout(); }
    else if ((code === "KeyA" || code === "ArrowLeft") && sel > 0) { sel--; showCard(); H.sfx.blip(); }
    else if ((code === "KeyD" || code === "ArrowRight") && sel < rec.next) { sel++; showCard(); H.sfx.blip(); }
    return true;
  }
  if (B.state === "over") {
    if (B.replay && B.replay.t > 0.12 && /^(KeyE|Enter|Space)$/.test(code)) B.replay.t = 99;
    else if (B.t > 1.6 && B.menu) {
      if (code === "KeyE" || code === "Enter") { const n = B.won && B.i + 1 <= rec.next ? B.i + 1 : B.i; endBout(); sel = n; startBout(); }
      else if (code === "KeyQ" || code === "Backspace") { endBout(); H.step(O.x + STEPS.x, 0, O.z + STEPS.z - 0.7); drawLadder(ladderRows()); idleBoard(); }
    }
    return true;
  }
  if ((B.state === "intro" || B.state === "rest") && (code === "KeyE" || code === "Enter" || code === "Space")) { if (B.t > 0.6) B.t = 99; return true; }
  if (code === "Space") press("slip");
  else if (code === "KeyQ") press("hook");
  else if (code === "KeyE") press("upper");
  else if (code === "KeyC") press("body");
  else if (code === "KeyF") press("hay");
  return !MOVE.test(code) || code === "KeyR";
}
let leftWas = false, rightHeld = false;
export function boxButtons(left, right) {
  if (left && !leftWas) {
    if (B && B.state === "card") { /* the keys choose */ } else press("one");
  }
  leftWas = left;
  rightHeld = right;
}
function press(what) {
  if (!B) return;
  if (B.state === "down" && B.fallen === B.A) { B.mash++; H.sfx.blip(); return; }
  if (B.state !== "fight") return;
  if (what === "hay" && B.A.rush < 100) return word("POWER NOT READY", true);
  B.q = what;
  B.qT = 0.32;
}

// ---------------------------------------------------------------- the sim
const dist = () => Math.hypot(B.D.x - B.A.x, B.D.z - B.A.z);
const other = (f) => (f === B.A ? B.D : B.A);
const infoOf = (id) => H.fists()?.[id] || fistClip(id) || { dur: 1, hit: 0.35, back: 0.7 };
const tired = (f) => (f.st < 18 ? 0.72 : f.st < 38 ? 0.88 : 1);
function throwPunch(f, id, tell = 0) {
  const d = PUNCH[id], c = infoOf(d.clip);
  f.act = { kind: "punch", id, d, clip: d.clip, t: 0, tell, hitU: c.hit, dur: c.dur / (d.rate * f.spd * tired(f)), u: 0, done: false };
  f.st = Math.max(0, f.st - d.cost * (f === B.A ? 1 : 0.62));
  f.block = false;
  f.thrown++;
  if (d.hay) {
    // everybody in the hall sees this one coming
    f.rush = 0;
    if (f === B.A) { B.slow = 0.3; B.slowK = 0.45; } else word("LOOK OUT!", true);
    H.sfx.crowd(0.5); cheer(0.7);
  }
  if (!tell) H.sfx.swish(!!d.heavy);
}
function slip(f, x, z) {
  // x, z: the way to go (world); none: whichever side is free
  const o = other(f), dx = (o.x - f.x), dz = (o.z - f.z), l = Math.hypot(dx, dz) || 1, fx = dx / l, fz = dz / l;
  let r = x * fz - z * fx, a = x * fx + z * fz;
  if (Math.abs(r) + Math.abs(a) < 0.2) { r = f.lastSlip === 1 ? -1 : 1; a = 0; }
  const back = a < -0.5 && Math.abs(r) < 0.6;
  if (!back) { r = Math.sign(r) || 1; f.lastSlip = r; }
  f.act = { kind: "slip", t: 0, dur: 0.44, r: back ? 0 : r, back, ok: false };
  f.st = Math.max(0, f.st - 6);
  f.block = false;
}
function hurt(f, clip, len) { f.act = { kind: "hurt", clip, t: 0, dur: len }; }

function land(f, act) {
  const o = other(f), d = act.d, A = B.A, you = f === A;
  act.done = true;
  const gap = dist();
  if (gap > d.reach + 0.06 || (o.act && o.act.kind === "down")) { act.miss = true; f.st = Math.max(0, f.st - 3); if (you) punish(); return; }
  if (o.act && o.act.kind === "slip" && o.act.t > 0.02 && o.act.t < 0.36 && !d.low) {
    act.miss = true;
    act.dur *= 1.25; // (off balance)
    f.st = Math.max(0, f.st - 4);
    if (!o.act.ok) {
      o.act.ok = true;
      o.counterT = 0.95;
      gain(o, 12);
      if (o === A) {
        word(d.hay ? "MADE HIM MISS — HE'S WIDE OPEN!" : "SLIPPED"); B.slow = d.hay ? 0.45 : 0.22; B.slowK = 0.35; cheer(d.hay ? 0.9 : 0.35);
        if (d.hay) { f.dazed = 1.7; act.dur *= 1.3; H.sfx.crowd(0.7); }
      } else B.ai.cool = Math.min(B.ai.cool, 0.05), B.ai.plan = [pickOf(["cross", "hook"])];
    }
    return;
  }
  let dmg = d.dmg * f.pow * (you ? TUNE.them : TUNE.you) * rnd(0.9, 1.1) * (f.st < 18 ? 0.6 : f.st < 38 ? 0.82 : 1);
  const mid = o.act && o.act.kind === "punch" && !o.act.done, counter = f.counterT > 0 || mid;
  if (f.counterT > 0) dmg *= 1.75; else if (mid) dmg *= 1.3;
  if (o.dazed > 0) dmg *= 1.2;
  if (counter && you && f.counterT > 0) B.counters++;
  f.counterT = 0;
  if (o.block && !d.low) {
    const through = d.hay ? 0.5 : d.clip === "uppercut" ? 0.42 : d.heavy ? 0.26 : 0.14;
    o.st -= dmg * (you ? 0.75 : 1.15);
    o.held = 0.2;
    H.sfx.blockHit();
    gain(f, 1.5); gain(o, 2);
    if (d.hay) o.st = 0;
    if (o.st <= 0) {
      // nothing left behind the gloves: the guard breaks
      o.st = 22; o.block = false; o.noBlock = 1.1;
      hurt(o, "hitHead", 0.8);
      word(you ? "GUARD BROKEN" : "YOUR GUARD'S GONE", !you);
      H.sfx.impact(true); H.shake(0.2);
      hp(o, dmg * 0.7, f);
    } else hp(o, dmg * through, f, true);
    B.stop = Math.max(B.stop, 0.03);
    return;
  }
  f.landed++; f.dealt += dmg;
  if (d.low) o.st = Math.max(0, o.st - dmg * 1.7);
  if (you) { B.combo = B.comboT > 0 ? B.combo + 1 : 1; B.comboT = 1.5; } else { B.combo = 0; }
  const big1 = d.heavy || counter;
  gain(f, dmg * (you ? TUNE.rush : 1.05) + (counter ? 6 : 0)); gain(o, dmg * 0.35);
  // how it shows: the sweat flying, the camera thrown about
  const sx = Math.sin(f.h), sz = Math.cos(f.h);
  spray(o.x - sx * 0.12, RING_Y + (d.low ? 1.1 : 1.62), o.z - sz * 0.12, sx, sz, big1 ? 26 : 9);
  if (you) B.kick = Math.max(B.kick, d.hay ? 1.6 : big1 ? 0.8 : 0.25);
  else { B.kick = Math.max(B.kick, big1 ? 0.5 : 0.2); B.tilt = (d.clip === "hook" ? -1 : 1) * (d.hay ? 0.16 : big1 ? 0.085 : 0.035); }
  H.sfx.impact(!!big1);
  B.stop = Math.max(B.stop, big1 ? 0.085 : 0.045);
  H.shake(you ? (big1 ? 0.12 : 0.05) : big1 ? 0.34 : 0.16);
  if (!you) flash(Math.min(0.75, 0.2 + dmg * 0.025));
  if (counter && f.act) { if (you) word("COUNTER!"); cheer(0.6); H.sfx.crowd(0.45); }
  else if (you && B.combo >= 3) { word(`${B.combo} PUNCH COMBO`); cheer(0.3 + B.combo * 0.08); if (B.combo % 3 === 0) H.sfx.crowd(0.4); }
  else if (big1) cheer(0.3);
  // rocked by it (not for ever: after a few in a row they cover up)
  if (d.hay || (big1 && counter && o.hp < o.max * 0.5 && o.dazed <= 0 && Math.random() < 0.45)) {
    o.dazed = d.hay ? 2.1 : 1.4;
    o.tough = 0; o.hurtN = 0; o.block = false;
    word(o === A ? "YOU'RE ROCKED — COVER UP!" : "HE'S ROCKED — FINISH IT!", o === A);
    H.sfx.crowd(0.9); cheer(1);
    if (o === B.D) { B.ai.plan = []; B.ai.up = false; } else B.ai.cool = Math.min(B.ai.cool, 0.35);
  }
  if (o.tough <= 0) {
    hurt(o, d.react, big1 ? 0.5 : 0.3);
    if (++o.hurtN >= (o === B.A ? 3 : 4)) { o.tough = 1.3; o.hurtN = 0; if (o === B.D) { B.ai.up = true; B.ai.guardT = 0.9; } }
  }
  const ux = Math.sin(f.h), uz = Math.cos(f.h), push = big1 ? 1.5 : 0.7;
  o.vx += ux * push; o.vz += uz * push;
  hp(o, dmg, f);
}
function gain(f, n) {
  const was = f.rush;
  f.rush = Math.min(100, f.rush + n);
  if (f === B.A && was < 100 && f.rush >= 100) { word(H.touch ? "POWER PUNCH READY" : "POWER PUNCH READY — F"); H.sfx.chime(true); }
}
// you missed: the better they are, the surer they make you pay
function punish() {
  const { ai, D } = B;
  if (D.act || D.dazed > 0 || dist() > 1.9 || Math.random() > 0.12 + B.i * 0.055) return;
  ai.plan = [pickOf(["cross", "hook", "jab"])]; ai.first = true; ai.quick = true; ai.cool = 0;
}
function hp(o, dmg, from, blocked) {
  o.hp -= dmg;
  o.hitAt = B.time;
  B.taken = B.taken || [0, 0];
  B.taken[o === B.A ? 0 : 1] += dmg;
  if (o.hp <= 0 && blocked) o.hp = 1;
  if (o.hp <= 0) knockdown(o, from);
}
function knockdown(o) {
  o.hp = 0;
  o.downs++; o.roundDowns++;
  o.act = { kind: "down", t: 0, up: 0 };
  o.block = false;
  other(o).act = null;
  B.fallen = o;
  B.state = "down"; B.t = 0; B.count = 0; B.mash = 0; B.q = null;
  B.slow = 1.3; B.slowK = 0.28;
  H.sfx.knockout(); H.sfx.crowd(1); H.shake(0.35);
  cheer(1);
  const them = o === B.D;
  // the fight's stopped, or whether they'll beat the count: worked out now
  B.stopped = o.roundDowns >= 3;
  o.dazed = 0;
  if (them) bruiseThem();
  const heart = clamp(0.98 - o.downs * 0.3 + B.i * 0.022, 0, 0.94);
  B.rises = them ? !B.stopped && Math.random() < heart : false;
  B.riseAt = Math.floor(rnd(4 + o.downs, 10));
  B.need = 7 + o.downs * 6 + Math.min(10, B.i);
  big("DOWN!", "", 1100);
}

// what the opponent does
function think(dt) {
  const { A, D, ai, foe } = B, st = STYLE[foe.style], gap = dist();
  D.block = false;
  ai.cool -= dt; ai.guardT -= dt; ai.sideT -= dt;
  if (ai.sideT <= 0) { ai.side = Math.random() < 0.5 ? -1 : 1; ai.sideT = rnd(0.8, 2.4); }
  if (D.dazed > 0) { ai.plan = []; ai.cool = Math.max(ai.cool, 0.4); return [-0.45, ai.side * 0.4]; } // (just staying up)
  // yours coming in: seen (or not) as it starts, answered a moment later
  const a = A.act;
  if (a && a.kind === "punch" && a !== ai.seen) {
    ai.seen = a;
    ai.streak = a.id === ai.last ? ai.streak + 1 : 0;
    ai.last = a.id;
    // (the same one over and over: they learn it)
    const wise = Math.min(0.35, Math.max(0, ai.streak - 1) * 0.12), r = Math.random();
    ai.answer = gap > 1.7 ? null : r < foe.slip + wise * 0.5 && !a.d.low ? "slip" : r < foe.slip + foe.guard + wise ? "guard" : null;
  }
  const busy = D.act;
  if (!busy && ai.answer && a && a === ai.seen && !a.done && !D.noBlock) {
    if (ai.answer === "slip" && a.u > a.hitU * 0.35) { ai.answer = null; const s = Math.random() < 0.5 ? 1 : -1; slip(D, Math.cos(D.h) * s, -Math.sin(D.h) * s); return [0, 0]; }
    if (ai.answer === "guard") { ai.up = true; ai.guardT = Math.max(ai.guardT, 0.35); ai.answer = null; }
  }
  if (ai.guardT <= 0) {
    // between attacks: hands up for a while, or down (your chance)
    ai.up = Math.random() < foe.guard * (gap < 1.5 ? 1.25 : 0.5) + (D.hp < D.max * 0.3 ? 0.18 : 0);
    ai.guardT = ai.up ? rnd(0.4, 1.1) : rnd(0.5, 1.2);
  }
  let f = 0, r = 0;
  if (!busy) {
    // the next of a combination, or a new one
    if (ai.plan.length) {
      const id = ai.plan[0], d = PUNCH[id];
      if (gap > d.reach + 0.12) { f = 1.25; if ((ai.think += dt) > 0.7) { ai.plan = []; ai.think = 0; } }
      else {
        ai.plan.shift(); ai.think = 0;
        throwPunch(D, id, d.hay ? 0.62 : foe.tell * TUNE.tell * (ai.quick ? 0.6 : ai.first ? 1 : d.heavy ? 0.5 : 0.18));
        // (the good ones show you one and throw another)
        if (ai.first && !ai.quick && !d.hay && B.i > 3 && Math.random() < 0.08 + (B.i - 3) * 0.022) { D.act.feint = true; D.thrown--; ai.plan = [id === "body" ? "hook" : pickOf(["body", "hook", "cross"])]; ai.first = true; return [0, 0]; }
        ai.first = ai.quick = false; if (!ai.plan.length) ai.cool = rnd(...foe.rest) * (D.st < 30 ? 1.7 : 1) * (A.hp < A.max * 0.3 ? 0.75 : 1); return [0, 0]; }
    } else if ((ai.cool <= 0 || (A.st < 14 && B.i > 2 && ai.cool < 0.5)) && D.st > 16) {
      let c = pickOf(st.combos).slice(0, foe.combo);
      if (A.block && Math.random() < 0.3 + B.i * 0.04) c = c.map((p) => (Math.random() < 0.6 ? "body" : p)); // (hiding behind your gloves: round them)
      if (D.rush >= 100 && B.i > 2) c = ["hay"];
      ai.plan = c; ai.first = true; ai.think = 0;
    } else {
      const far = D.st < 25 ? 2 : A.act && A.act.kind === "hurt" ? 1.1 : st.far;
      f = gap > far + 0.12 ? 0.55 + 0.5 * st.press : gap < far - 0.2 ? -0.8 : 0;
      r = ai.side * (0.35 + 0.3 * (1 - st.press));
      // (off the ropes)
      if (Math.max(Math.abs(D.x), Math.abs(D.z)) > RING - 0.35 && f < 0) { f = 0; r = ai.side; }
      D.block = ai.up && !D.noBlock;
    }
  }
  return [f, r];
}

function tick(dt) {
  const { A, D } = B, K = H.keys;
  B.time = (B.time || 0) + dt;
  const live = B.state === "fight";
  // ---- you
  let ax = 0, az = 0;
  if (live) {
    const f = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0), r = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0);
    const dx = D.x - A.x, dz = D.z - A.z, l = Math.hypot(dx, dz) || 1, fx = dx / l, fz = dz / l;
    ax = fx * f + fz * r; az = fz * f - fx * r;
    const n = Math.hypot(ax, az) || 1;
    ax /= n; az /= n;
    A.block = !A.act && !A.noBlock && (rightHeld || !!K.KeyR);
    if (B.q && B.qT > 0) {
      B.qT -= dt;
      const a = A.act, can = !a || (a.kind === "punch" && a.done && a.u > a.hitU + (1 - a.hitU) * a.d.chain * 0.5) || (a.kind === "slip" && a.t > 0.26);
      if (can) {
        if (B.q === "slip") slip(A, ax, az);
        else {
          // one after another: jab, cross, and on a phone a hook to finish
          const id = B.q !== "one" ? B.q : a && a.id === "jab" ? "cross" : a && a.id === "cross" && H.touch ? "hook" : B.lastOne === "jab" && B.time - B.oneAt < 0.7 ? "cross" : "jab";
          if (B.q === "one") { B.lastOne = id; B.oneAt = B.time; }
          throwPunch(A, id);
        }
        B.q = null; B.qT = 0;
      }
    }
    B.comboT -= dt;
    // your heart in your ears; the crowd stamping for the big one
    B.beat -= dt;
    if (B.beat <= 0) {
      const low = A.hp < A.max * 0.28;
      B.beat = low ? 0.72 : A.rush >= 100 ? 1.5 : 0.3;
      if (low) H.sfx.heart(); else if (A.rush >= 100) H.sfx.stomp();
    }
  } else A.block = false;
  // ---- them
  let [bf, br] = live ? think(dt) : [0, 0];
  if (!live) D.block = false;
  const spdB = 1.75 * (0.8 + 0.2 * D.spd) * (D.block ? 0.55 : 1);
  const vA = [ax * 2.15, az * 2.15].map((v) => v * (A.block ? 0.55 : 1) * (A.act ? 0.25 : 1) * (0.75 + 0.25 * tired(A)));
  const ex = A.x - D.x, ez = A.z - D.z, el = Math.hypot(ex, ez) || 1;
  const vD = D.act ? [0, 0] : [((ex / el) * bf + (ez / el) * br) * spdB, ((ez / el) * bf - (ex / el) * br) * spdB];
  for (const [f, v] of [[A, vA], [D, vD]]) {
    const o = other(f), a = f.act;
    f.lean = f.roll = 0;
    if (f.noBlock) f.noBlock = Math.max(0, f.noBlock - dt);
    f.counterT = Math.max(0, f.counterT - dt);
    f.tough = Math.max(0, f.tough - dt);
    if (f.dazed > 0) {
      // legs gone: swaying on the spot
      f.dazed -= dt; f.block = f.block && f === A;
      f.roll = 0.09 * Math.sin(B.time * 5.2); f.lean = 0.05 + 0.05 * Math.sin(B.time * 3.7);
      v[0] *= 0.45; v[1] *= 0.45;
    }
    if (!a && f.hurtN && B.time - f.hitAt > 1) f.hurtN = 0;
    if (a) {
      a.t += dt;
      if (a.kind === "punch") {
        // drawn back while you can see it coming, then thrown
        if (a.t < a.tell) { a.u = a.hitU * 0.42 * smooth(0, a.tell, a.t); if (a.t + dt >= a.tell) H.sfx.swish(!!a.d.heavy); }
        else a.u = (a.tell ? a.hitU * 0.42 : 0) + ((a.t - a.tell) / a.dur);
        if (a.feint && a.t > a.tell * 0.75) { f.act = null; }
        const to = o.x - f.x, tz = o.z - f.z, l = Math.hypot(to, tz) || 1;
        if (!a.done && a.t >= a.tell && l > a.d.near && l < a.d.near + 0.85) { const s = Math.min((l - a.d.near) / dt, 3.6); v[0] = (to / l) * s; v[1] = (tz / l) * s; }
        const k = a.d.lean ? Math.sin(Math.PI * clamp(a.u / 0.75, 0, 1)) : 0;
        f.lean = (a.d.lean || 0) * k;
        if (!a.done && !a.feint && a.u >= a.hitU) land(f, a);
        if (f.act === a && a.u >= 0.8) f.act = null;
      } else if (a.kind === "slip") {
        const k = Math.sin(Math.PI * clamp(a.t / a.dur, 0, 1)), s = a.t < 0.2 ? 1.9 : 0.2;
        if (a.back) { f.lean = -0.2 * k; v[0] = -Math.sin(f.h) * s; v[1] = -Math.cos(f.h) * s; }
        else { f.roll = -0.24 * a.r * k; f.lean = 0.1 * k; v[0] = Math.cos(f.h) * a.r * s; v[1] = -Math.sin(f.h) * a.r * s; }
        if (a.t >= a.dur) f.act = null;
      } else if (a.kind === "hurt" && a.t >= a.dur) f.act = null;
    }
    // breath coming back: not while throwing, slowly behind the guard
    if (!a || a.kind === "hurt") f.st = Math.min(100, f.st + dt * (f.block ? 6 : live ? 15 : 0));
    if (live && B.time - f.hitAt > 3.5) f.hp = Math.min(f.hp + dt * 1.1, Math.max(f.hp, f.max * 0.62));
    f.vx *= Math.exp(-7 * dt); f.vz *= Math.exp(-7 * dt);
    f.wx = v[0] + f.vx; f.wz = v[1] + f.vz;
    f.x += f.wx * dt; f.z += f.wz * dt;
  }
  // never inside each other, never through the ropes, always squared up
  const gx = D.x - A.x, gz = D.z - A.z, g = Math.hypot(gx, gz) || 0.01, MIN = 1.02 + 0.3 * ((B.foe.look.wide || 1) - 1);
  if (g < MIN && B.state !== "down") { const s = (MIN - g) / 2; A.x -= (gx / g) * s; A.z -= (gz / g) * s; D.x += (gx / g) * s; D.z += (gz / g) * s; }
  for (const f of [A, D]) {
    f.x = clamp(f.x, -RING, RING); f.z = clamp(f.z, -RING, RING);
    const o = other(f);
    if (!(f.act && f.act.kind === "down") && B.state !== "rest") f.h += angDiff(Math.atan2(o.x - f.x, o.z - f.z), f.h) * Math.min(1, dt * 14);
  }
}
const corner = (f, k) => { const s = k ? 1 : -1; f.x = 2.15 * s; f.z = 2.15 * s; f.h = Math.atan2(-s, -s); f.act = null; f.block = false; f.vx = f.vz = 0; };

function toRound(n) {
  B.round = n; B.clock = 60; B.state = "ready"; B.t = 0;
  B.A.roundDowns = B.D.roundDowns = 0; B.taken = [0, 0]; B.beeped = 0;
  B.A.x = B.A.z = -0.95; B.D.x = B.D.z = 0.95;
  B.A.h = Math.PI / 4; B.D.h = Math.PI / 4 + Math.PI;
  B.A.act = B.D.act = null;
  B.q = null; B.ai.cool = rnd(0.7, 1.4); B.ai.plan = [];
  B.orbit = 0;
  big(n === B.rounds ? "FINAL ROUND" : `ROUND ${n}`, "", 1300);
}
function endRound() {
  const { A, D } = B;
  // the judges: ten for whoever did more, nine for the other, one off for each time down
  const [ta, td] = B.taken;
  B.cards.forEach((c) => {
    const s = td - ta + rnd(-5, 5), you = s >= 0;
    c[0] += (you ? 10 : 9) - A.roundDowns;
    c[1] += (you ? 9 : 10) - D.roundDowns;
  });
  H.sfx.ringBell(3); H.sfx.crowd(0.6); cheer(0.5);
  A.act = D.act = null;
  if (B.round >= B.rounds) return decide();
  B.state = "rest"; B.t = 0;
  corner(A, 0); corner(D, 1);
  const t = B.cards[0], up = t[0] - t[1];
  const tip = B.A.st < 25 ? "Breathe. Don't throw what you can't pay for." : ta > td + 12 ? "Hands up! Slip him and hit back — that's where he's open." : B.ai.streak > 2 ? "He's reading you. Mix it up, go downstairs." : B.foe.guard > 0.3 ? "He's hiding behind his gloves. Body shots — C — bring them down." : "Good. Behind the jab, then the right hand. Again.";
  big(`END OF ROUND ${B.round}`, `“${tip}”<br>${up > 0 ? "You're ahead on the cards" : up < 0 ? "You're behind on the cards" : "Even on the cards"}`, 5200);
  if (B.round < B.rounds) bruiseThem();
  for (const f of [A, D]) { f.dazed = 0; f.hp = Math.min(f.max, f.hp + (f.max - f.hp) * 0.3 + f.max * 0.05); f.st = 100; }
}
function decide() {
  const w = B.cards.map((c) => Math.sign(c[0] - c[1])), you = w.filter((x) => x > 0).length, them = w.filter((x) => x < 0).length;
  finish(you > them ? 1 : them > you ? -1 : 0, you === 3 || them === 3 ? "UNANIMOUS DECISION" : you === them ? "DRAW" : "SPLIT DECISION");
}
function finish(won, how) {
  B.state = "over"; B.t = 0; B.menu = false;
  B.won = won > 0; B.result = won; B.how = how;
  const f = B.foe, first = B.i === rec.next, stop = /KNOCKOUT|STOPPED/.test(how);
  let cash = 0;
  if (won > 0) {
    rec.w++; if (stop) rec.ko++;
    cash = first ? f.purse : Math.round(f.purse * 0.2);
    // something on top for doing it in style
    B.bonus = [];
    const add = (what, k) => B.bonus.push([what, Math.round(cash * k)]);
    if (stop && B.round === 1) add("First-round finish", 0.5);
    if (!B.A.downs) add("Never went down", 0.25);
    if (B.counters >= 4) add("Counter puncher", 0.25);
    if (B.A.thrown > 14 && B.A.landed / B.A.thrown > 0.7) add("Sharpshooter", 0.25);
    cash += B.bonus.reduce((t, b) => t + b[1], 0);
    if (first) rec.next++;
  } else if (won < 0) { rec.l++; cash = Math.round(f.purse * 0.08); } else { rec.d++; cash = Math.round(f.purse * 0.15); }
  save();
  if (cash) H.addCash(cash);
  B.cash = cash; B.newBelt = won > 0 && first && B.i === LADDER.length - 1;
  drawLadder(ladderRows());
  if (won > 0) { cheer(1); H.sfx.crowd(1); }
  if (/KNOCKOUT|STOPPED/.test(how) && B.tape.length > 10 && !boxTest.dry) B.replay = { t: 0, end: B.tape[B.tape.length - 1].at - B.tape[0].at };
}
function overCard() {
  const c = B.cards, stop = /KNOCKOUT|STOPPED/.test(B.how), next = foeAt(B.won ? Math.min(B.i + 1, rec.next) : B.i);
  ui.card.innerHTML = `<div class="bxr">${B.how}${stop ? ` · ROUND ${B.round}` : ""}</div>
<div class="bxw ${B.won ? "w" : ""}">${B.newBelt ? "NEW CHAMPION!" : B.result > 0 ? "YOU WIN" : B.result < 0 ? "YOU LOSE" : "A DRAW"}</div>
${stop ? "" : `<p>Judges: ${c.map((x) => x.join("–")).join(" · ")}</p>`}
<p>Punches landed: you ${B.A.landed} of ${B.A.thrown} · ${B.foe.name.split(" ")[0]} ${B.D.landed} of ${B.D.thrown}</p>
${B.bonus && B.bonus.length ? `<p class="bxb">${B.bonus.map((b) => `${b[0]} <b>+$${b[1].toLocaleString()}</b>`).join(" · ")}</p>` : ""}
<div class="bxp">${B.result > 0 ? "Purse" : "Show money"} <b>$${B.cash.toLocaleString()}</b> · Record ${record()}</div>
<div class="bxk"><span><kbd>E</kbd> ${B.won ? `Next: ${next.name}` : "Fight again"}</span><span><kbd>Q</kbd> Leave the ring</span></div>`;
  ui.card.classList.add("on", "low");
  B.menu = true;
}

// Every frame a bout is on (dt already slowed by boxTimeScale).
export function stepBoxing(dt) {
  if (!B) return;
  if (B.state === "card") return;
  B.t += dt;
  const { A, D } = B;
  if (B.state === "intro") {
    corner(A, 0); corner(D, 1);
    if (B.t > 3.4) toRound(1);
  } else if (B.state === "ready") {
    if (B.t > 1.5) { B.state = "fight"; B.t = 0; H.sfx.ringBell(1); H.sfx.crowd(0.5); big("FIGHT!", "", 650); }
  } else if (B.state === "rest") {
    if (B.t > 5.4) toRound(B.round + 1);
  } else if (B.state === "down") {
    const o = B.fallen, act = o.act, n = Math.floor((B.t - 1.5) / 0.92);
    // the other one goes to a neutral corner
    const w = other(o), nx = -2.1 * Math.sign(o.x || 1), nz = 2.1 * Math.sign(o.z || 1), dx = nx - w.x, dz = nz - w.z, l = Math.hypot(dx, dz);
    if (l > 0.1 && B.t > 1) { w.vx = (dx / l) * 1.5; w.vz = (dz / l) * 1.5; } else w.vx = w.vz = 0;
    if (act.up) {
      act.up += dt;
      if (act.up > 2.3) {
        o.act = null; o.hp = o.max * TUNE.rise[Math.min(4, o.downs)]; o.st = 65; o.tough = 1; o.noBlock = 0;
        B.state = "fight"; B.ai.cool = rnd(0.9, 1.4); B.ai.plan = [];
        big("FIGHT!", "", 600);
      }
    } else {
      if (B.stopped && B.t > 2.4) { finish(o === D ? 1 : -1, "FIGHT STOPPED"); return; }
      if (!B.stopped && n > B.count && n <= 10) {
        B.count = n;
        big(String(n), o === A ? "Get up! Hammer <b>Space</b> or <b>click</b>" : "", 860);
        H.sfx.countKnock();
      }
      if (n > 10) { finish(o === D ? 1 : -1, "KNOCKOUT"); return; }
      if (B.count > 2 && (o === D ? B.rises && B.count >= B.riseAt : B.mash >= B.need)) { act.up = 0.001; big("", "", 0); if (o === A) H.sfx.crowd(0.8); cheer(0.7); }
      if (o === A) { B.mash = Math.max(0, B.mash - dt * 1.1); ui.mash.style.width = clamp(B.mash / B.need, 0, 1) * 100 + "%"; }
    }
  } else if (B.state === "over") {
    const r = B.replay;
    if (r && B.t > 0.7) {
      if (!r.on) { r.on = true; big("", "", 0); ui.rep.classList.add("on"); }
      // (slowest just as it lands)
      const gone = r.t / r.end;
      r.t += dt * (gone > 0.28 && gone < 0.62 ? 0.22 : 0.5);
      if (r.t >= r.end) { B.replay = null; B.show = null; B.t = 1; ui.rep.classList.remove("on"); }
      else B.show = tapeAt(r.t);
    }
    if (!B.menu && !B.replay && B.t > 2.2) overCard();
  }
  ui.mashW.classList.toggle("on", B.state === "down" && B.fallen === A && !A.act?.up && !B.stopped);
  // (small steps, so slow frames play the same)
  const n = Math.max(1, Math.ceil(dt / 0.02));
  for (let i = 0; i < n && B; i++) {
    tick(dt / n);
    if (B.state === "fight") {
      B.clock -= dt / n;
      if (B.clock < 10 && B.clock > 0 && Math.ceil(B.clock) !== B.beeped) { B.beeped = Math.ceil(B.clock); if (B.beeped === 10) H.sfx.countKnock(); }
      if (B.clock <= 0) { B.clock = 0; endRound(); }
    }
  }
  if (boxTest.dry) return;
  poseThem(dt);
  bars();
}
// ---- the last few seconds, kept to be seen again
function keepTape(dt, a, d) {
  if (B.state !== "fight" && !(B.state === "down" && B.t < 1.35)) return;
  if (B.state === "fight" && B.wasDown) B.tape.length = 0;
  B.wasDown = B.state === "down";
  const one = (f, s) => ({ x: f.x, z: f.z, h: f.h, id: s.id, u: s.u, lean: f.lean, roll: f.roll, key: f.act });
  B.tapeT += dt;
  B.tape.push({ at: B.tapeT, A: one(B.A, a), D: one(B.D, d) });
  while (B.tape.length && B.tapeT - B.tape[0].at > (B.wasDown ? 2.6 : 1.25)) B.tape.shift();
}
function tapeAt(t) {
  const T = B.tape, at = T[0].at + t;
  let i = 0;
  while (i < T.length - 2 && T[i + 1].at < at) i++;
  const p = T[i], q = T[i + 1], k = clamp((at - p.at) / Math.max(1e-4, q.at - p.at), 0, 1);
  const mix = (a, b) => ({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, h: a.h + angDiff(b.h, a.h) * k, id: a.id, u: a.id === b.id && a.key === b.key && b.u >= a.u ? a.u + (b.u - a.u) * k : a.u, lean: a.lean + (b.lean - a.lean) * k, roll: a.roll + (b.roll - a.roll) * k, key: a.key });
  return { A: mix(p.A, q.A), D: mix(p.D, q.D) };
}
const bruiseThem = () => { if (B.p && B.p.model) bruise(B.foe.look, clamp(1.15 - B.D.hp / B.D.max + B.D.downs * 0.15, 0, 1)); };
const smoothTo = (v, to, dt, k) => v + (to - v) * (1 - Math.exp(-dt * k));
// a clip and how far into it, for either of them
function poseOf(f, o = {}) {
  const a = f.act;
  o.id = f.block ? "block" : "stance"; o.u = 0.5;
  if (!a) {
    return o;
  }
  if (a.kind === "punch") { o.id = a.clip; o.u = clamp(a.u, 0, 1); }
  else if (a.kind === "hurt") { o.id = a.clip; o.u = clamp(a.t / Math.max(0.45, a.dur * 1.35), 0, 1) * 0.8; }
  else if (a.kind === "down") { if (a.up) { o.id = "getup"; o.u = clamp(a.up / 2.3, 0, 1); } else { o.id = "ko"; o.u = clamp(a.t / 1.25, 0, 1); } }
  return o;
}
const PZ = {}, PT = {};
let lookD = null, lookRef = null, lookCut = null;
function poseThem(dt) {
  const show = B.show, D = show ? show.D : B.D, A = show ? show.A : B.A, p = B.p, s = show ? D : poseOf(D, PZ), key = show ? D.key : D.act;
  if (!show) keepTape(dt, poseOf(A, PT), s);
  B.idle = ((B.idle || 0) + dt / 2.2) % 1;
  const u = s.id === "stance" ? B.idle : s.id === "block" ? 0.5 + 0.35 * Math.sin(B.t * 2.8) : s.u, again = !!key && key !== B.shown;
  B.shown = key;
  p.x = D.x; p.z = D.z; p.heading = D.h;
  B.leanS = smoothTo(B.leanS || 0, D.lean, dt, 20); B.rollS = smoothTo(B.rollS || 0, D.roll, dt, 20);
  const won = B.state === "over" && !show && B.result < 0;
  if (won !== !!p.won) {
    // (their gloves in the air: the "hands up" pose does it)
    p.won = p.posed = won; p.state = won ? "surrender" : "brawl";
    if (won) { p.ax = [2.9, 2.9]; p.az = [0.35, 0.35]; }
  }
  if (won) { const b = 0.14 * Math.sin(B.t * 7); p.ax[0] = 2.8 + b; p.ax[1] = 2.8 - b; }
  if (p.model && !show && !D.act && (B.state === "rest" || B.state === "over")) p.fight = null;
  else fightPose(p, s.id, u, again, 0, 0);
  if (!drawOpponent(p, dt, RING_Y, B.leanS, B.rollS)) {
    // no model on this machine: the light figure, in their colours
    const l = B.foe.look, a = p.bArms || [1.25, 1.35, -0.2, -0.2], g = p.bLegs || [0.2, -0.2, 0.9, 0.9];
    lookD = B.lookD || (B.lookD = folkLook4(l.skin, l.trunks, l.skin, l.bald ? l.skin : l.hair));
    drawFolk(0, lookD, D.x, RING_Y + (p.bLift || 0), D.z, D.h, { legL: g[0], legR: g[1], lx: -a[0], lz: -a[2], rx: -a[1], rz: a[3], le: g[2], re: g[3], stiff: true, wide: l.wide }, l.high || 1, true, (p.bLean || 0) + B.leanS, B.rollS);
  }
  // ---- the referee: to one side of them both, out of the camera's way; over
  // whoever's down, counting
  const R = B.ref, down = B.state === "down", mx = (A.x + D.x) / 2, mz = (A.z + D.z) / 2;
  const cx = (B.cx ?? 0) - mx, cz = (B.cz ?? -4) - mz, cl = Math.hypot(cx, cz) || 1;
  let tx = mx - (cx / cl) * 1.75, tz = mz - (cz / cl) * 1.75;
  if (down) { tx = B.fallen.x - (cx / cl) * 1.15; tz = B.fallen.z - (cz / cl) * 1.15; }
  if (B.state === "over" && !show) {
    // beside whoever won, as the camera sees it, on the side with more room
    const w = B.result < 0 ? D : A, qx = (B.cx ?? 0) - w.x, qz = (B.cz ?? 0) - w.z, ql = Math.hypot(qx, qz) || 1;
    if (!B.refSide || B.refT > 0) B.refSide = (qz * w.x - qx * w.z) > 0 ? -1 : 1;
    tx = w.x + (qz / ql) * B.refSide - (qx / ql) * 0.25; tz = w.z - (qx / ql) * B.refSide - (qz / ql) * 0.25;
  }
  tx = clamp(tx, -2.75, 2.75); tz = clamp(tz, -2.75, 2.75);
  if (B.refT > 0) { B.refT -= dt; R.x = tx; R.z = tz; } // (after a cut: there already, not walking across the picture)
  const rx = R.x, rz = R.z;
  const dx = tx - rx, dz = tz - rz, l = Math.hypot(dx, dz), go = Math.min(l, dt * (l > 1.2 ? 3.2 : 1.6));
  if (l > 0.12) { R.x += (dx / l) * go; R.z += (dz / l) * go; }
  R.v = smoothTo(R.v || 0, dt > 0 && l > 0.12 ? Math.min(1, go / dt / 1.6) : 0, dt, 8); R.ph = (R.ph || 0) + go * 5;
  const face = down ? B.fallen : { x: mx, z: mz }, sw = Math.sin(R.ph) * 0.45 * R.v, cnt = down && !B.fallen.act?.up && B.count > 0 ? Math.abs(Math.sin(B.t * 3.4)) : 0;
  lookRef ||= folkLook4("#f1f1ee", "#15161a", "#d9a17a", "#2a1c12"); lookCut ||= [folkLook4("#8f1420", "#1c1c20", "#c08462", "#1a1a1a", 0.8), folkLook4("#1d3fa0", "#1c1c20", "#8d5a3c", "#111111", 0.8)];
  drawFolk(1, lookRef, R.x, RING_Y, R.z, Math.atan2(face.x - R.x, face.z - R.z), { legL: sw, legR: -sw, lx: -0.25 - sw * 0.6, rx: cnt ? -1.1 - 1.4 * cnt : -0.25 + sw * 0.6, le: 0.7, re: cnt ? 0.4 : 0.7, nod: down ? 0.35 : 0.1 });
  // the corner men: on the apron between rounds, on the floor by the stool in them
  [[-1, 0], [1, 1]].forEach(([s, i]) => {
    const rest = B.state === "rest" || B.state === "intro", q = rest ? 2.95 : 4.15, b = Math.sin(B.t * 2 + i);
    drawFolk(i, lookCut[i], q * s, rest ? RING_Y : 0, (rest ? 2.25 : 4.15) * s, Math.atan2(-s, -s), { lx: rest ? -1.2 + 0.2 * b : -0.7, rx: rest ? -1.1 - 0.2 * b : -0.7 - 0.5 * Math.max(0, b), le: 0.6, re: 0.9 });
  });
}
// The hall itself (before a bout, and round one).
const MID = { x: 0, z: 0 };
export function updateBoxing(dt, cam) {
  if (!inHall()) return;
  if (B && B.A) { MID.x = (B.A.x + B.D.x) / 2; MID.z = (B.A.z + B.D.z) / 2; } else MID.x = MID.z = 0;
  updateHall(dt, MID, cam.x - O.x, cam.z - O.z);
}
export const boxingAudio = () => (inHall() ? (B && B.state !== "card" ? [{ style: "house", dist: 71, pan: 0 }] : [{ style: "house", inside: true, vol: 0.2 }]) : null);
export const boxingCrowd = () => (inHall() ? (B && B.state !== "card" ? 1 : 0.35) : 0);

// ---------------------------------------------------------------- for main.js
export function boxTimeScale(rdt) {
  if (!B || B.state === "card") return 1;
  let s = 1;
  if (B.stop > 0) { B.stop -= rdt; s = 0.08; }
  if (B.slow > 0) { B.slow -= rdt; s = Math.min(s, B.slowK + (1 - B.slowK) * smooth(0.25, 0, B.slow)); }
  return s;
}
// where the player stands: null while the card is up (stay as you are)
const me = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0, lean: 0, roll: 0 };
export function boxPlayer(dt) {
  if (!B || !B.A) return null;
  const a = B.show ? B.show.A : B.A;
  me.x = O.x + a.x; me.z = O.z + a.z; me.y = RING_Y; me.h = a.h;
  const idle = B.state === "rest" || B.state === "intro" || B.state === "ready";
  me.vx = idle || B.show ? 0 : a.wx || 0; me.vz = idle ? 0 : a.wz || 0;
  me.still = !!(a.act && a.act.kind !== "slip");
  me.lean = smoothTo(me.lean, a.lean, dt, 20); me.roll = smoothTo(me.roll, a.roll, dt, 20);
  return me;
}
const fist = { gloved: true, act: null, u: 0, stance: 1, block: false, run: false }, PA = {};
export function boxFist() {
  if (!B || !B.A) return null;
  const s = B.show ? B.show.A : poseOf(B.A, PA);
  fist.act = s.id === "stance" || s.id === "block" ? null : s.id;
  fist.u = s.u;
  fist.block = s.id === "block";
  fist.stance = B.state === "rest" || (B.state === "over" && !B.show) ? 0 : 1; // (hands down)
  fist.armsUp = B.state === "over" && !B.show && B.result > 0;
  return fist;
}
// The fight's own camera: low, over your shoulder and off to the side, both of
// you in the picture; the mouse swings it round a little. cam: { x, y, z, tx,
// ty, tz, fov }, world coordinates.
const cam = { on: false, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, fov: 0.9 };
export function boxCamera(dt, turn) {
  if (!B || !B.A) { cam.on = false; return null; }
  const A = B.show ? B.show.A : B.A, D = B.show ? B.show.D : B.D, dx = D.x - A.x, dz = D.z - A.z, gap = Math.hypot(dx, dz), now = Math.atan2(dx, dz);
  // (it follows you round a little late, so circling feels like circling)
  B.ang = B.ang === undefined || !cam.on ? now : B.ang + angDiff(now, B.ang) * (1 - Math.exp(-dt * 4.5));
  const base = B.state === "fight" ? B.ang : now;
  B.kick = Math.max(0, B.kick - dt * (B.kick > 0.9 ? 1.6 : 3.4)); B.tilt *= Math.exp(-dt * 4.2);
  cam.roll = 0;
  B.orbit = clamp((B.orbit || 0) + turn, -1.1, 0.75);
  let x, y, z, tx, ty, tz, fov = 0.8, k = 7;
  const at = (a, r, h, ox, oz) => { x = ox - Math.sin(a) * r; z = oz - Math.cos(a) * r; y = RING_Y + h; };
  const wide = innerWidth / innerHeight < 1 ? 1.5 : 1;
  if (B.state === "intro") {
    // round the ring, then up to the opponent
    const u = B.t / 3.4;
    if (u < 0.5) { at(0.6 + u * 1.6, 7.4 - u * 2, 2.4 - u, 0, 0); tx = 0; ty = RING_Y + 1; tz = 0; }
    else { at(D.h + Math.PI + 0.5 - u * 0.5, 2.1 - u * 0.5, 1.45, D.x, D.z); tx = D.x; ty = RING_Y + 1.35; tz = D.z; if (!B.cut) { B.cut = 1; cam.on = false; } }
  } else if (B.state === "rest") { at(A.h + Math.PI + 0.45 + B.t * 0.03, 2.2, 1.5, A.x, A.z); tx = A.x; ty = RING_Y + 1.3; tz = A.z; }
  else if (B.show) {
    // the replay: low, from the other side, closing in as it lands
    const u = B.replay ? B.replay.t / B.replay.end : 1;
    B.repAng ??= now - 1.75;
    at(B.repAng + u * 0.55, 3.1 - 1.0 * smooth(0, 0.45, u), 0.75 + 0.35 * u, A.x + dx * 0.5, A.z + dz * 0.5);
    tx = A.x + dx * 0.6; ty = RING_Y + 1.25 - 0.55 * smooth(0.5, 0.95, u); tz = A.z + dz * 0.6; fov = 0.72; k = 9; cam.roll = 0.05;
  }
  else if (B.state === "over") { const w = B.result < 0 ? D : A; at(w.h + Math.PI + 0.7 - B.t * 0.09, 2.7, 1.2, w.x, w.z); tx = w.x; ty = RING_Y + 1.2; tz = w.z; k = 3; }
  else if (B.state === "down" && B.t > 0.13) {
    // (the punch is seen to land from where you were; then cut: going round
    // would be through your back)
    const f = B.fallen;
    // (from the side the other one isn't on)
    at(base + (f === D ? 1.85 : 0.95) + B.t * 0.03, 2.9 * wide, 1.05, f.x, f.z); tx = f.x; ty = RING_Y + 0.55; tz = f.z; k = 2.6;
  } else {
    // (the camera is behind you and to the right: base + a bit)
    // closer as you trade, lower behind your guard; out again as you part
    const t = performance.now() / 1000, tight = smooth(2.1, 1.2, gap), hot = Math.min(1, B.kick);
    B.tight = smoothTo(B.tight || 0, tight, dt, 2.2); B.low = smoothTo(B.low || 0, A.block ? 1 : 0, dt, 6);
    const last = D.hp < D.max * 0.25 || A.hp < A.max * 0.25 ? 1 : 0;
    B.last = smoothTo(B.last || 0, last, dt, 1);
    // (further round to the side up close, or your own back hides them)
    const a = base - 0.6 + B.orbit + 0.05 * Math.sin(t * 0.31) - 0.36 * B.tight, r = (2.3 + gap * 0.55 - 0.32 * B.tight - 0.25 * B.low - 0.2 * B.last) * wide, m = 0.52;
    // (somebody's holding it: it breathes, and leans when you're hit or out on your feet)
    cam.roll = B.tilt + 0.006 * Math.sin(t * 0.9) + (A.dazed > 0 ? 0.075 * Math.sin(t * 3.1) : 0) - 0.03 * (A.act && A.act.kind === "slip" ? A.act.r * Math.sin(Math.PI * clamp(A.act.t / A.act.dur, 0, 1)) : 0);
    fov -= 0.09 * hot + 0.03 * B.last - (A.dazed > 0 ? 0.04 * Math.sin(t * 2.3) : 0);
    at(a, r, 1.6 - 0.16 * B.low - 0.1 * B.tight + 0.018 * Math.sin(t * 1.7), A.x + dx * m, A.z + dz * m); tx = A.x + dx * 0.56; ty = RING_Y + 1.18; tz = A.z + dz * 0.56;
    if (A.act && A.act.kind === "punch" && A.act.d.hay && !A.act.done) fov -= 0.1;
  }
  const from = B.camState, view = B.show ? "replay" : B.state === "ready" || (B.state === "down" && B.t <= 0.13) ? "fight" : B.state;
  const cut = !cam.on || (view !== from && (view === "replay" || from === "replay" || view === "down" || view === "over" || view === "rest" || from === "rest"));
  B.camState = view;
  if (cut) B.refT = 0.12;
  const e = cut ? 1 : 1 - Math.exp(-dt * k);
  cam.on = true;
  cam.fov ||= fov;
  cam.x += (O.x + x - cam.x) * e; cam.y += (y - cam.y) * e; cam.z += (O.z + z - cam.z) * e;
  cam.tx += (O.x + tx - cam.tx) * e; cam.ty += (ty - cam.ty) * e; cam.tz += (O.z + tz - cam.tz) * e;
  cam.fov = cut ? fov : cam.fov + (fov - cam.fov) * (1 - Math.exp(-dt * 16));
  B.cx = cam.x - O.x; B.cz = cam.z - O.z;
  clearRopes(B.cx, B.cz);
  return cam;
}
// for touch.js: what the thumb buttons are
export const boxMode = () => (!B || B.state === "card" || B.state === "over" ? (B ? "menu" : null) : B.A.rush >= 100 ? "power" : "fight");

// ---------------------------------------------------------------- on the screen
let ui = null;
function makeHud() {
  const css = document.createElement("style");
  css.textContent = `
#bxHud,#bxCard,#bxBig{position:fixed;z-index:16;pointer-events:none;font-family:system-ui,"Segoe UI",sans-serif;color:#fff}
#bxHud{inset:0;display:none}#bxHud.on{display:block}
#bxHud .top{position:absolute;top:18px;left:50%;transform:translateX(-50%);display:grid;grid-template-columns:minmax(0,340px) 118px minmax(0,340px);gap:12px;width:min(840px,94vw);align-items:start}
#bxHud .n{font:900 19px/1.1 Impact,"Arial Narrow",sans-serif;letter-spacing:.8px;text-shadow:0 2px 4px #000;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#bxHud .n small{font:600 11px system-ui;letter-spacing:.4px;color:#ffcf5a;margin:0 7px}
#bxHud .r{text-align:right}
#bxHud .b{height:17px;background:rgba(8,9,13,.78);border-radius:3px;overflow:hidden;margin-top:5px;position:relative;box-shadow:0 0 0 1.5px rgba(255,255,255,.28)}
#bxHud .b i,#bxHud .b u{position:absolute;top:0;bottom:0;left:0;width:100%}
#bxHud .b u{background:#ffd9a0;transition:width .5s .25s}
#bxHud .b i{background:linear-gradient(#ff5a4a,#b3121e)}#bxHud .r .b i{background:linear-gradient(#4f8dff,#173fae)}
#bxHud .r .b i,#bxHud .r .b u{left:auto;right:0}
#bxHud .s{height:6px;background:rgba(8,9,13,.7);border-radius:3px;overflow:hidden;margin-top:4px;position:relative}
#bxHud .s i{position:absolute;inset:0 auto 0 0;background:#ffd23e}#bxHud .r .s i{left:auto;right:0}#bxHud .s.low i{background:#ff7a2e}
#bxHud .p{height:8px;background:rgba(8,9,13,.7);border-radius:3px;overflow:hidden;margin-top:4px;position:relative}
#bxHud .p i{position:absolute;inset:0 auto 0 0;background:linear-gradient(90deg,#7b3bff,#ff4fd8)}#bxHud .r .p i{left:auto;right:0}
#bxHud .p.full{box-shadow:0 0 0 2px #fff,0 0 14px 3px #ff4fd8;animation:bxp .5s infinite alternate}@keyframes bxp{to{box-shadow:0 0 0 2px #fff,0 0 4px 1px #ff4fd8}}
#bxHud .pl{font:800 11px system-ui;color:#ff9be8;margin-top:3px;height:14px;text-shadow:0 1px 3px #000}#bxHud .r .pl{text-align:right}
#bxRep{position:absolute;left:0;right:0;top:0;bottom:0;border:solid #000;border-width:9vh 0;display:none}#bxRep.on{display:block;pointer-events:auto}#bxRep:before{content:"";position:absolute;inset:-9vh 0;background:#000;opacity:0;animation:bxw .45s ease-out}@keyframes bxw{0%,30%{opacity:1}100%{opacity:0}}#bxRep b{position:absolute;left:4vw;top:-6.6vh;font:900 italic 4.4vh Impact,"Arial Narrow",sans-serif;letter-spacing:2px;color:#ff5a4a}#bxRep span{position:absolute;right:4vw;top:-5.6vh;font:600 2vh system-ui}
#bxCard .bxb{color:#ffcf5a;font-size:13.5px}#bxCard .bxb b{color:#7dffa4}
#bxHud .c{background:rgba(8,9,13,.82);border-radius:6px;text-align:center;padding:5px 0 6px;box-shadow:0 0 0 1.5px rgba(255,255,255,.28)}
#bxHud .c b{display:block;font:900 30px/1 Impact,"Arial Narrow",sans-serif;letter-spacing:1px}#bxHud .c small{font:700 11px system-ui;color:#ffcf5a}
#bxHud .c.end b{color:#ff5a4a}
#bxWord{position:absolute;left:50%;top:27%;transform:translateX(-50%);font:900 italic 30px Impact,"Arial Narrow",sans-serif;letter-spacing:1px;color:#ffcf5a;text-shadow:0 2px 0 #000,0 0 12px rgba(0,0,0,.7);opacity:0;transition:opacity .25s}
#bxWord.bad{color:#ff6a55}#bxWord.on{opacity:1;transition:none}
#bxMash{position:absolute;left:50%;top:62%;transform:translateX(-50%);width:min(360px,70vw);height:18px;border-radius:4px;background:rgba(8,9,13,.8);box-shadow:0 0 0 2px #fff;overflow:hidden;display:none}#bxMash.on{display:block}#bxMash i{position:absolute;inset:0 auto 0 0;width:0;background:#5fd38a}
#bxFlash{position:absolute;inset:0;background:radial-gradient(ellipse at center,rgba(190,10,10,0) 45%,rgba(190,10,10,.75));opacity:0}
#bxBig{left:50%;top:39%;transform:translate(-50%,-50%);text-align:center;opacity:0;transition:opacity .3s;width:92vw}#bxBig.on{opacity:1;transition:none}#bxBig.low{top:72%}#bxCard.low{top:auto;bottom:4vh;transform:translateX(-50%)}
#bxBig>b{display:block;font:900 clamp(46px,9vw,104px)/1 Impact,"Arial Narrow",sans-serif;letter-spacing:2px;text-shadow:0 4px 0 #000,0 0 28px rgba(0,0,0,.8)}
#bxBig span{font-size:19px;font-weight:600;line-height:1.5;text-shadow:0 1px 4px #000,0 0 8px #000}
#bxCard{left:50%;top:50%;transform:translate(-50%,-50%);width:min(560px,92vw);max-height:94vh;overflow:auto;box-sizing:border-box;background:linear-gradient(115deg,#4d0d13f2,#0f1118f5 45%,#0f1118f5 55%,#10245af2);border:2px solid #d9a836;border-radius:8px;padding:18px 24px;text-align:center;display:none;box-shadow:0 14px 50px rgba(0,0,0,.6)}
#bxCard.on{display:block}
#bxCard .bxr{font-weight:800;font-size:13px;letter-spacing:1.5px;color:#ffcf5a}
#bxCard .bxn{display:grid;grid-template-columns:1fr auto 1fr;gap:12px;align-items:center;font:900 30px/1.05 Impact,"Arial Narrow",sans-serif;margin:10px 0 4px}
#bxCard .bxn em{color:#d9a836;font-size:24px}#bxCard .bxn small{display:block;font:600 12px system-ui;color:#c9ced8;margin-bottom:4px}#bxCard .bxn span{display:block;font:italic 600 15px system-ui;color:#ffcf5a;margin-top:4px}
#bxCard p{margin:8px 0;font-size:14.5px;color:#dfe2ea}
#bxCard .bxs{display:grid;grid-template-columns:auto 1fr auto 1fr;gap:7px 10px;align-items:center;font-size:13px;text-align:left;margin:10px 0}
#bxCard .bxs i{height:9px;background:#0008;border-radius:3px;overflow:hidden;display:block}#bxCard .bxs i b{display:block;height:100%;background:linear-gradient(90deg,#ffcf5a,#ff5a3a)}
#bxCard .bxp{font-size:15px;margin:8px 0}#bxCard .bxp b{color:#7dffa4;font-size:18px}
#bxCard .bxk{display:flex;justify-content:center;flex-wrap:wrap;gap:8px 20px;font-weight:700;font-size:15px;margin-top:10px}
#bxCard kbd{background:#fff;color:#111;border-radius:4px;padding:2px 8px;font:800 13px system-ui;margin-right:3px;pointer-events:auto}
#bxCard .bxh{margin-top:12px;font-size:12.5px;line-height:1.6;color:#b9bfcc}html.touch #bxCard .bxh{display:none}
#bxCard .bxw{font:900 56px/1.1 Impact,"Arial Narrow",sans-serif;color:#ff6a55}#bxCard .bxw.w{color:#ffcf5a}
@media (max-height:480px){#bxCard{padding:10px 18px}#bxCard p{margin:4px 0}#bxCard .bxn{font-size:22px;margin:4px 0}#bxHud .top{top:8px}#bxCard .bxw{font-size:36px}}
body.boxing .hud,body.boxing #meleeHud,body.boxing #missionHud{visibility:hidden!important}`;
  document.head.appendChild(css);
  const el = (id, html, parent = document.body) => { const e = document.createElement("div"); e.id = id; e.innerHTML = html; parent.appendChild(e); return e; };
  const hud = el("bxHud", `<div id="bxFlash"></div><div class="top"><div class="l"><div class="n"><span></span><small></small></div><div class="b"><u></u><i></i></div><div class="s"><i></i></div><div class="p"><i></i></div><div class="pl"></div></div><div class="c"><b></b><small></small></div><div class="r"><div class="n"><small></small><span></span></div><div class="b"><u></u><i></i></div><div class="s"><i></i></div><div class="p"><i></i></div><div class="pl"></div></div></div><div id="bxRep"><b>REPLAY</b><span></span></div>
<div id="bxWord"></div><div id="bxMash"><i></i></div>`);
  const q = (s) => hud.querySelector(s);
  ui = {
    hud, card: el("bxCard", ""), big: el("bxBig", ""), flash: q("#bxFlash"), word: q("#bxWord"), mashW: q("#bxMash"), mash: q("#bxMash i"),
    a: q(".l .n span"), an: q(".l .n small"), d: q(".r .n span"), dn: q(".r .n small"), c: q(".c"), clock: q(".c b"), rd: q(".c small"),
    ah: q(".l .b i"), au: q(".l .b u"), dh: q(".r .b i"), du: q(".r .b u"), as: q(".l .s"), ds: q(".r .s"), ap: q(".l .p"), dp: q(".r .p"), al: q(".l .pl"), dl: q(".r .pl"), rep: q("#bxRep"),
  };
  ui.rep.querySelector("span").textContent = H.touch ? "Tap to skip" : "E — skip";
  ui.rep.addEventListener("pointerdown", (e) => { e.stopPropagation(); if (B && B.replay && B.replay.t > 0.12) B.replay.t = 99; });
}
let bigT = 0, wordT = 0, flashV = 0;
function big(a, b, ms) {
  clearTimeout(bigT);
  ui.big.classList.toggle("low", B.state === "rest" || B.state === "intro");
  ui.big.innerHTML = `<b>${a}</b><span>${b}</span>`;
  ui.big.classList.toggle("on", ms > 0);
  bigT = setTimeout(() => ui.big.classList.remove("on"), ms);
}
function word(t, bad = false) {
  clearTimeout(wordT);
  ui.word.textContent = t;
  ui.word.className = (bad ? "bad " : "") + "on";
  wordT = setTimeout(() => ui.word.classList.remove("on"), 750);
}
function flash(k) { flashV = Math.max(flashV, k); }
const shown = {};
function set(key, el, v, write) { if (shown[key] !== v) { shown[key] = v; write(el, v); } }
function bars() {
  const { A, D } = B, w = (e, v) => (e.style.width = v), pct = (v) => (clamp(v, 0, 1) * 100).toFixed(1) + "%";
  set("ah", ui.ah, pct(A.hp / A.max), w); set("au", ui.au, pct(A.hp / A.max), w);
  set("dh", ui.dh, pct(D.hp / D.max), w); set("du", ui.du, pct(D.hp / D.max), w);
  set("as", ui.as.firstChild, pct(A.st / 100), w); set("ds", ui.ds.firstChild, pct(D.st / 100), w);
  set("ap", ui.ap.firstChild, pct(A.rush / 100), w); set("dp", ui.dp.firstChild, pct(D.rush / 100), w);
  ui.ap.classList.toggle("full", A.rush >= 100); ui.dp.classList.toggle("full", D.rush >= 100 && B.i > 2);
  set("al", ui.al, A.rush >= 100 ? (H.touch ? "POWER PUNCH READY" : "F — POWER PUNCH") : "", (e, v) => (e.textContent = v));
  set("dl", ui.dl, D.rush >= 100 && B.i > 2 ? "BIG ONE COMING — SLIP IT" : "", (e, v) => (e.textContent = v));
  ui.as.classList.toggle("low", A.st < 30); ui.ds.classList.toggle("low", D.st < 30);
  const s = Math.ceil(B.clock), clock = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`, tx = (e, v) => (e.textContent = v);
  set("cl", ui.clock, clock, tx); set("rd", ui.rd, `ROUND ${B.round} OF ${B.rounds}`, tx);
  ui.c.classList.toggle("end", B.clock <= 10);
  flashV = Math.max(A.hp < A.max * 0.25 && B.state === "fight" ? 0.22 + 0.1 * Math.sin(performance.now() / 180) : 0, flashV - 0.03);
  set("fl", ui.flash, flashV.toFixed(2), (e, v) => (e.style.opacity = v));
  // the buttons: there all fight, the one to press now lit up
  const foeHay = D.act && D.act.d && D.act.d.hay && !D.act.done, floored = B.state === "down" && B.fallen === A;
  fightKeys(B.state === "over" || B.state === "intro" ? null : "ring", foeHay ? "Space" : floored ? "left" : A.rush >= 100 ? "KeyF" : A.dazed > 0 ? "right" : "", "ring");
  drawBoard("YOU", B.foe.name.split(" ")[1].toUpperCase(), B.state === "down" && B.count ? String(B.count) : clock, B.state === "over" ? B.how : `ROUND ${B.round}`);
}
// for tests
export const boxTest = {
  TUNE, dry: false, // (bouts played through without drawing them)
  get b() { return B; }, get rec() { return rec; }, startAt(i) { if (B) endBout(); sel = i; startBout(); }, openCard, press, foeAt, LADDER,
};
