// pit.js — the illegal fights at Cellar Nine, under Midtown. (Where it is and
// what it looks like: pitHall.js.)
//
// No ring, no gloves, no referee, no count: the best of three knockouts, with
// everything allowed. It's a fighting game: the camera stands side on, and you
// move the way you press on the screen —
//   • punches run on, one into the next (jab, cross, hook, uppercut), kicks too,
//     and one can go into the other: a combination ends with somebody on the floor;
//   • low kicks get under a guard, and two of them trip;
//   • a throw can't be blocked, only broken (press throw as you're caught),
//     jumped, or beaten to it by a punch;
//   • jump and hit: a flying kick; it goes over low kicks and grabs;
//   • a dodge goes through anything if it's timed, and the next blow counts more;
//   • somebody down can be stamped on, once;
//   • hits given and taken fill the rage bar: full, it's a Fury.
// Thrown to the edge you go through whatever stands there; the crowd shove you back.
//
// main.js treats it exactly like the boxing club (rings.js passes it on).
import { clamp, angDiff, LITE } from "./engine.js";
import { RENDER_SHIFT } from "./interiors.js";
import { fightPose, fistClip } from "./fistClips.js";
import { fightKeys } from "./fightKeys.js";
import { loadBoxer, loadFighter, makeOpponent, drawOpponent, dropOpponent, bruise, makeWrap } from "./boxer.js";
import { drawFolk, folkLook4 } from "./boxingHall.js";
import {
  PIT, EDGE, PDOOR, GATE, placePit, showPitFront, inCellar, buildCellar, dropCellar, drawOdds, roar, smashProp, mendProps, sprayAt, shadows, updateCellar,
} from "./pitHall.js";

const O = RENDER_SHIFT;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const ease = (v, to, dt, k) => v + (to - v) * (1 - Math.exp(-dt * k));
const rnd = (a, b) => a + (b - a) * Math.random();
const pickOf = (l) => l[Math.floor(Math.random() * l.length)];
let H = null; // hooks from main.js: the same as boxing.js's

// ---------------------------------------------------------------- who's there
// hp · pow (how hard) · spd · tell (how long you see it coming, s) · react (how
// fast they answer, s) · guard / dodge (how often) · rest (between attacks, s)
const LADDER = [
  { name: "Pockets", from: "owes everybody", style: "brawler", hp: 85, pow: 0.55, spd: 0.95, tell: 0.5, react: 0.4, guard: 0.1, dodge: 0, rest: [1.04, 1.69], purse: 200, say: "Here because he can't pay. Same as every week.",
    look: { skin: "#e2b08c", hair: "#6a4424", top: "#6f6a5c", trunks: "#3a4252", trim: "#22262e", boots: "#2a2622", pants: true, wraps: "#cfc7b4", wide: 0.95, high: 0.97, beard: true } },
  { name: "Big Tomas", from: "the meat market", style: "grappler", hp: 128, pow: 0.82, spd: 0.86, tell: 0.5, react: 0.38, guard: 0.15, dodge: 0, rest: [0.98, 1.62], purse: 320, say: "Carries sides of beef all day. Don't let him get his hands on you.",
    look: { skin: "#d9a27c", hair: "#1b1512", bald: true, top: "#e6e2d8", trunks: "#4b4f57", trim: "#8d1c17", boots: "#e4e4e0", pants: true, wraps: "#8d1c17", wide: 1.2, high: 1.05, beard: true } },
  { name: "Nightshift", from: "platform six", style: "kicker", hp: 122, pow: 0.84, spd: 1.12, tell: 0.4, react: 0.33, guard: 0.2, dodge: 0.08, rest: [0.78, 1.37], purse: 480, say: "All legs. Stay close, or stay out of the way.",
    look: { model: "npc1", skin: "#c08462", hair: "#15110f", top: "#2d5a4e", trunks: "#1a1b20", trim: "#4aa3c7", pants: true, wraps: "#1a1b20" } },
  { name: "Mad Dog Deacon", from: "nobody's sure", style: "rusher", hp: 138, pow: 0.84, spd: 1.16, tell: 0.36, react: 0.32, guard: 0.14, dodge: 0.05, rest: [0.52, 0.98], purse: 700, say: "Doesn't stop coming. Doesn't seem to feel it either.",
    look: { skin: "#e8bfa2", hair: "#a5492a", trunks: "#22252c", trim: "#d9a52a", boots: "#1a1a1c", pants: true, wraps: "#e6e0d0", wide: 1.04, high: 0.99, beard: true } },
  { name: "Glass", from: "the basketball courts", style: "dodger", hp: 122, pow: 0.9, spd: 1.28, tell: 0.31, react: 0.25, guard: 0.18, dodge: 0.3, rest: [0.72, 1.23], purse: 1000, say: "Nobody has ever hit Glass clean twice.",
    look: { model: "npc3", skin: "#dba57f", hair: "#c9a25e", top: "#3a3c42", trunks: "#8a8478", trim: "#8a8478", wraps: "#c9c9d2" } },
  { name: "Rust", from: "the scrapyards", style: "brawler", hp: 165, pow: 1, spd: 1.08, tell: 0.34, react: 0.28, guard: 0.3, dodge: 0.05, rest: [0.65, 1.17], purse: 1500, say: "They broke a chair on him last month. He kept the chair.",
    look: { skin: "#6f4732", hair: "#100d0c", bald: true, trunks: "#3b4a63", trim: "#22201e", boots: "#2a1e16", pants: true, wraps: "#d8d0bc", wide: 1.16, high: 1.04, beard: true } },
  { name: "Señor Nadie", from: "south of somewhere", style: "flyer", hp: 138, pow: 0.78, spd: 1.3, tell: 0.29, react: 0.24, guard: 0.26, dodge: 0.18, rest: [0.59, 1.10], purse: 2200, say: "Was a wrestler, on television. Was somebody else's name.",
    look: { skin: "#b67c57", hair: "#111111", top: "#1f4fa3", trunks: "#1f4fa3", trim: "#e2b93b", boots: "#e2b93b", pants: true, stripe: true, wraps: "#e2b93b", wide: 1.05, high: 1.0 } },
  { name: "The Accountant", from: "upstairs", style: "counter", hp: 148, pow: 0.92, spd: 1.3, tell: 0.27, react: 0.19, guard: 0.36, dodge: 0.2, rest: [0.78, 1.30], purse: 3200, say: "Comes down on Fridays, straight from work. Settles things.",
    look: { model: "npc2", skin: "#8a5a3e", hair: "#120f0d", top: "#1c3a66", trunks: "#1c3a66", trim: "#1c3a66", pants: true, wraps: "#c9c9d2", wide: 1.03, high: 1.04 } },
  { name: "Old Knuckles", from: "this very street", style: "grappler", hp: 178, pow: 0.94, spd: 1.2, tell: 0.27, react: 0.22, guard: 0.36, dodge: 0.08, rest: [0.59, 1.04], purse: 4600, say: "Taught half the people you've beaten. Badly, he says.",
    look: { skin: "#c99572", hair: "#a9a59c", top: "#3c4a2c", trunks: "#2a2b30", trim: "#17181c", boots: "#1a1714", pants: true, wraps: "#d8d0bc", wide: 1.2, high: 1.05, beard: true } },
  { name: "Nine", from: "here", style: "boss", hp: 178, pow: 0.86, spd: 1.42, tell: 0.25, react: 0.2, guard: 0.34, dodge: 0.17, rest: [0.52, 0.98], purse: 12000, boss: true, say: "It's his cellar. It's his name on the wall. Nobody has ever asked for a rematch.",
    look: { skin: "#7a4d35", hair: "#0d0c0c", trunks: "#101014", trim: "#c62a1c", boots: "#c62a1c", pants: true, stripe: true, wraps: "#c62a1c", wide: 1.12, high: 1.07 } },
];
const NAMES = ["Hatchet", "Sixpence", "Low Tide", "The Tenant", "Cinder", "Old Money", "Switch", "Halfway", "Brick", "The Nephew", "Cold Cuts", "Roulette"], DYES = ["#2f4f6b", "#5e2230", "#3c4a2c", "#1c1c22", "#6a5a3a", "#4b2a5e"];
function stranger(n) {
  const k = 1 + n * 0.045;
  return {
    name: NAMES[(n * 5 + 2) % 12], from: "out of town", style: ["rusher", "kicker", "counter", "grappler", "flyer", "dodger", "boss"][n % 7], hp: Math.round(178 * k), pow: 0.88 * k, spd: Math.min(1.8, 1.4 + n * 0.02), tell: Math.max(0.13, 0.25 - n * 0.008), react: Math.max(0.1, 0.2 - n * 0.006),
    guard: Math.min(0.58, 0.34 + n * 0.02), dodge: Math.min(0.4, 0.17 + n * 0.015), rest: [Math.max(0.25, 0.52 - n * 0.02), Math.max(0.55, 0.98 - n * 0.03)], purse: 6000 + n * 1500, say: "Heard there's somebody new running the cellar. Came to see.",
    look: { skin: ["#e6b592", "#8a5a3e", "#c48b63", "#5d3a29"][(n * 3) % 4], hair: ["#141010", "#5a3a20", "#2a1c12"][n % 3], bald: n % 4 === 2, beard: n % 3 === 1, top: n % 2 ? DYES[(n * 5 + 1) % 6] : undefined, trunks: DYES[(n * 5 + 3) % 6], trim: "#d8d8d8", pants: true, wraps: DYES[n % 6], boots: "#1c1c20", wide: 1 + ((n * 7) % 5) * 0.045, high: 0.98 + ((n * 3) % 4) * 0.03 },
  };
}
const foeAt = (i) => (i < LADDER.length ? LADDER[i] : stranger(i - LADDER.length));
const STORE = "cellar9";
let rec = { next: 0, w: 0, l: 0 };
try { rec = Object.assign(rec, JSON.parse(localStorage.getItem(STORE) || "{}")); } catch { /* a fresh start */ }
const save = () => { try { localStorage.setItem(STORE, JSON.stringify(rec)); } catch { /* not kept */ } };
const boss = () => rec.next >= LADDER.length, record = () => `${rec.w} won · ${rec.l} lost`;
const oddsRows = () => LADDER.map((f, i) => ({ name: f.name, note: i < rec.next ? "done" : `$${f.purse.toLocaleString()}`, state: i < rec.next ? "beaten" : i === rec.next ? "next" : "" }));

// ---------------------------------------------------------------- the moves
// reach: how far apart (m) it lands · near: where it's thrown from · stun: how
// long they're out of it (s) · push: how far back it sends them (m/s) · chain:
// how far through (0..1, after it lands) the next can start · up: off their
// feet, how hard (m/s) · g: what blocking it costs · low: gets under a guard
const MOVE = {
  jab: { clip: "jab", rate: 2.2, dmg: 4, reach: 1.6, near: 1.2, stun: 0.42, push: 0.7, chain: 0.12, g: 7, react: "hitHead2" },
  cross: { clip: "cross", rate: 2.05, dmg: 5.5, reach: 1.62, near: 1.2, stun: 0.48, push: 0.9, chain: 0.16, g: 10, react: "hitHead" },
  hook: { clip: "hook", rate: 1.95, dmg: 7, reach: 1.55, near: 1.12, stun: 0.55, push: 0.8, chain: 0.2, g: 14, react: "hitHead", heavy: true },
  upper: { clip: "uppercut", rate: 1.9, dmg: 10, reach: 1.5, near: 1.05, stun: 0.6, push: 1.6, chain: 0.95, g: 20, react: "hitHead", heavy: true, up: 4.4 },
  kick: { clip: "kick", rate: 1.95, dmg: 8, reach: 1.85, near: 1.4, stun: 0.5, push: 1.5, chain: 0.3, g: 14, react: "hitBody" },
  spin: { clip: "spin", rate: 1.8, dmg: 12, reach: 1.9, near: 1.42, stun: 0.7, push: 3.4, chain: 0.95, g: 24, react: "hitHead", heavy: true, up: 2.9 },
  knee: { clip: "knee", rate: 1.95, dmg: 9, reach: 1.35, near: 0.95, stun: 0.6, push: 0.6, chain: 0.3, g: 26, react: "hitBody", heavy: true },
  low: { clip: "stomp", rate: 2.1, dmg: 5, reach: 1.6, near: 1.15, stun: 0.42, push: 0.4, chain: 0.3, g: 6, react: "hitBody", low: true, lean: -0.12 },
  fly: { clip: "fly", rate: 1.35, dmg: 12, reach: 1.7, near: 1.15, stun: 0.7, push: 3.8, chain: 0.95, g: 20, react: "hitBody", heavy: true, up: 2.6, air: true },
  stamp: { clip: "stomp", rate: 1.9, dmg: 7, reach: 1.7, near: 0.7, stun: 0, push: 0, chain: 0.9, g: 0, react: "hitBody", heavy: true, floor: true },
};
const PUNCHES = ["jab", "cross", "hook", "upper"];
const FURY = ["cross", "hook", "knee", "hook", "cross", "spin"];
// you: how hard you're hit; them: how hard they are (up, down = harder)
const TUNE = { you: 1.3, them: 0.88, tell: 1 };
// what each kind of fighter does: far: how far off they stand; long: from there,
// close: near; press: how much they come forward
const STYLE = {
  brawler: { far: 1.75, press: 0.65, close: [["cross"], ["hook"], ["jab", "cross"], ["jab", "cross", "hook"], ["low"], ["hook", "upper"]], long: [["kick"]] },
  grappler: { far: 1.55, press: 0.8, close: [["grab"], ["grab"], ["jab", "grab"], ["knee"], ["hook"], ["jab", "cross"]], long: [["kick"]] },
  kicker: { far: 2.1, press: 0.35, close: [["kick"], ["low", "low"], ["kick", "spin"], ["low", "kick"], ["jab", "kick", "spin"]], long: [["kick", "spin"], ["spin"], ["fly"]] },
  rusher: { far: 1.4, press: 1, close: [["jab", "cross", "hook"], ["jab", "jab", "cross"], ["knee"], ["low", "low"], ["jab", "cross", "hook", "upper"], ["grab"]], long: [["fly"], ["kick"]] },
  dodger: { far: 2, press: 0.3, close: [["jab", "cross"], ["low", "low"], ["cross", "spin"], ["kick"], ["jab", "low", "spin"]], long: [["kick"], ["spin"]] },
  flyer: { far: 2.2, press: 0.5, close: [["grab"], ["jab", "cross", "spin"], ["low", "low"], ["kick", "spin"]], long: [["fly"], ["fly"], ["spin"]] },
  counter: { far: 1.95, press: 0.12, close: [["cross", "hook"], ["low", "low"], ["knee"], ["jab", "cross", "upper"], ["grab"]], long: [["kick"]] },
  boss: { far: 1.7, press: 0.65, close: [["jab", "cross", "hook", "upper"], ["low", "low"], ["grab"], ["jab", "low", "spin"], ["knee"], ["kick", "spin"], ["jab", "grab"]], long: [["fly"], ["kick", "spin"]] },
};

// ---------------------------------------------------------------- a fight
let B = null, wraps = null, coming = false;
export const inPit = () => inCellar(), boxLive = () => !!B;
const fighter = (hp, pow, spd, x) => ({ x, y: 0, z: 0, h: x < 0 ? Math.PI / 2 : -Math.PI / 2, vx: 0, vy: 0, vz: 0, wx: 0, wz: 0, hp, max: hp, gd: 100, rage: 0, pow, spd, act: null, block: false, blockT: 0, noBlock: 0, inv: 0, counterT: 0, hits: 0, hitAt: -9, lowAt: -9, juggle: 0, lean: 0, roll: 0, wins: 0, script: null, thrown: 0, landed: 0, dmgR: 0 });
export function initPit(hooks, busy) { H = hooks; makeHud(); return placePit(busy); }
export function pitFrame() { if (H && PIT.door) showPitFront(H.pos, H.away()); }
const atDoor = (p) => PIT.door && Math.abs(p.y - PIT.y) < 2 && Math.hypot(p.x - PIT.door.x, p.z - PIT.door.z) < 2.4;
export const boxingDoorPrompt = (p) => (!atDoor(p) ? "" : H.wanted() ? "The slot in the door stays shut: <b>not with the police after you</b>" : `<kbd>E</kbd> Knock at the steel door · <b>Cellar Nine</b> · ${boss() ? "you run it now" : "no rules, cash"}`);
export const boxingDoor = (p) => (!atDoor(p) ? null : H.wanted() ? { why: "A VOICE BEHIND THE DOOR<small>“You brought the police to my door? Lose them.”</small>" } : { go: true });
const FACES = ["npc1", "npc2", "npc3"];
function loadThem() { return Promise.all([loadBoxer(), ...(LITE ? [] : FACES.map(loadFighter))]); }
export function enterBoxing() { const at = buildCellar(oddsRows()); loadThem(); return at; }
export function leaveBoxing() { endBout(); dropCellar(); return PIT.out; }
const near = (p, q, r) => Math.hypot(p.x - O.x - q.x, p.z - O.z - q.z) < r;
export function boxingPrompt(p) {
  if (B) return "";
  if (near(p, PDOOR, 1.7)) return "<kbd>E</kbd> Back up to the street";
  if (near(p, GATE, 2)) return coming ? "They're coming…" : `<kbd>E</kbd> Step into the circle · next: <b>${foeAt(rec.next).name}</b>`;
  return "";
}
export function boxingInteract(p) {
  if (B) return null;
  if (near(p, PDOOR, 1.7)) return "leave";
  if (near(p, GATE, 2)) openCard();
  return null;
}
// ---- who you're about to fight, and what you put on it
let sel = 0, cardAt = 0, stake = 0;
const STAKES = [0, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000];
const stakes = () => STAKES.filter((s) => s === 0 || s <= H.cash());
const odds = (i) => (i < rec.next ? 0.25 : i >= LADDER.length - 1 ? 1.5 : 1);
async function openCard() {
  if (coming) return;
  coming = true;
  await Promise.race([loadThem(), new Promise((r) => setTimeout(r, 9000))]);
  coming = false;
  if (!inCellar() || B) return;
  sel = rec.next;
  B = { state: "card", t: 0, i: sel, foe: foeAt(sel) };
  cardAt = performance.now();
  showCard();
}
function showCard() {
  const f = foeAt(sel), bar = (v) => `<i><b style="width:${Math.round(clamp(v, 0.06, 1) * 100)}%"></b></i>`, again = sel < rec.next;
  if (!stakes().includes(stake)) stake = stakes().pop();
  ui.card.innerHTML = `<div class="pr">${f.boss ? "THE OWNER" : again ? "AGAIN" : "NEXT"} · BEST OF THREE</div>
<div class="pn">${f.name}<small>${f.from} · ${({ brawler: "brawler", grappler: "grabs and throws", kicker: "kicks", rusher: "never backs off", dodger: "hard to hit", flyer: "comes through the air", counter: "waits for your mistake", boss: "everything" })[f.style]}</small></div>
<p>${f.say}</p>
<div class="ps"><label>Power</label>${bar(f.pow / 1.2)}<label>Speed</label>${bar((f.spd - 0.7) / 0.85)}<label>Defence</label>${bar((f.guard + f.dodge) / 0.75)}<label>Toughness</label>${bar((f.hp - 50) / 170)}</div>
<div class="pp">Purse <b>$${(again ? Math.round(f.purse * 0.2) : f.purse).toLocaleString()}</b>　Your bet <kbd>S</kbd> <b class="bet">$${stake.toLocaleString()}</b> <kbd>W</kbd>${stake ? `　<small>win and it pays $${Math.round(stake * odds(sel)).toLocaleString()} more</small>` : ""}</div>
<div class="pk"><span><kbd>E</kbd> Fight</span>${rec.next ? "<span><kbd>A</kbd><kbd>D</kbd> Pick another</span>" : ""}<span><kbd>Q</kbd> Not now</span></div>`;
  ui.card.classList.add("on");
}
function startBout() {
  ui.card.classList.remove("on");
  const f = foeAt(sel);
  B = {
    i: sel, foe: f, state: "intro", t: 0, time: 0, round: 1, clock: 60, stake, slow: 0, slowK: 1, stop: 0,
    A: fighter(100, 1, 1, -1.6), D: fighter(f.hp, f.pow, f.spd, 1.6), p: pitTest.dry ? { root: null } : makeOpponent(f.look),
    ai: { cool: 1, plan: [], first: true, side: 1, sideT: 0, guardT: 0, seen: null, wait: 0, answer: null, last: "", streak: 0 },
    q: null, qT: 0, combo: 0, comboT: 0, comboD: 0, best: 0, kick: 0, tilt: 0, orbit: 0, beat: 0, throws: 0, breaks: 0, dodges: 0, ang: Math.PI / 2,
  };
  B.p.x = B.D.x; B.p.z = B.D.z;
  if (pitTest.dry) return;
  if (!wraps) {
    const [l, r] = H.palms() || [];
    if (l && r) {
      wraps = [makeWrap("#d8d0bc"), makeWrap("#d8d0bc")];
      wraps[0].parent = l; wraps[1].parent = r;
      for (const g of wraps) g.position.y = 0.045;
    }
  }
  if (wraps) for (const g of wraps) g.setEnabled(true);
  mendProps();
  document.body.classList.add("boxing");
  ui.d.textContent = f.name.toUpperCase();
  ui.hud.classList.add("on");
  big(f.name.toUpperCase(), f.from, 2300);
  H.sfx.crowd(0.8); roar(0.9); bars();
}
function endBout() {
  if (!B) return;
  if (B.p && B.p.root) dropOpponent(B.p);
  if (wraps) for (const g of wraps) g.setEnabled(false);
  B = null;
  shadows(null, null);
  mendProps();
  document.body.classList.remove("boxing");
  for (const e of [ui.hud, ui.card, ui.big]) e.classList.remove("on");
  fightKeys(null, "", "ring");
}
export const quitBout = () => endBout();

// ---------------------------------------------------------------- what you press
const WALK = /^(Key[WASDR]|Arrow\w+|Shift\w+)$/;
const KEYS = { Space: "jump", KeyQ: "dodge", KeyE: "grab", KeyC: "low", KeyF: "fury" };
export function boxKey(code, repeat) {
  if (!B) return false;
  if (code === "Escape") return false;
  if (repeat) return true;
  if (B.state === "card") {
    if (performance.now() - cardAt < 250) return true;
    const L = stakes(), at = L.indexOf(stake);
    if (code === "KeyE" || code === "Enter") startBout();
    else if (code === "KeyQ" || code === "Backspace") endBout();
    else if ((code === "KeyA" || code === "ArrowLeft") && sel > 0) { sel--; showCard(); H.sfx.blip(); }
    else if ((code === "KeyD" || code === "ArrowRight") && sel < rec.next) { sel++; showCard(); H.sfx.blip(); }
    else if (code === "KeyW" || code === "ArrowUp") { stake = L[Math.min(L.length - 1, at + 1)]; showCard(); H.sfx.blip(); }
    else if (code === "KeyS" || code === "ArrowDown") { stake = L[Math.max(0, at - 1)]; showCard(); H.sfx.blip(); }
    return true;
  }
  if (B.state === "over") {
    if (B.menu && B.t > 1.2) {
      if (code === "KeyE" || code === "Enter") { const n = B.won ? B.i + 1 : B.i; endBout(); sel = Math.min(n, rec.next); if (!stakes().includes(stake)) stake = stakes().pop(); startBout(); }
      else if (code === "KeyQ" || code === "Backspace") { endBout(); H.step(O.x + GATE.x, 0, O.z + GATE.z - 0.6); drawOdds(oddsRows()); }
    }
    return true;
  }
  if (B.state === "intro" && (code === "KeyE" || code === "Enter" || code === "Space")) { if (B.t > 0.5) B.t = 99; return true; }
  if (KEYS[code]) press(KEYS[code]);
  return !WALK.test(code) || code === "KeyR";
}
let leftWas = false, rightWas = false;
export function boxButtons(left, right) {
  if (B && B.state !== "card") { if (left && !leftWas) press("punch"); if (right && !rightWas) press("kick"); }
  leftWas = left; rightWas = right;
}
function press(what) {
  if (!B || B.state !== "fight") return;
  const a = B.A.act;
  if (a && a.kind === "held") { if (what === "grab" && a.t < 0.32) breakFree(B.A); return; }
  if (a && a.kind === "down") { a.wait -= 0.09; }
  if (what === "fury" && B.A.rage < 100) return word("NOT ANGRY ENOUGH", true);
  B.q = what; B.qT = 0.3;
}

// ---------------------------------------------------------------- the sim
const other = (f) => (f === B.A ? B.D : B.A), dist = () => Math.hypot(B.D.x - B.A.x, B.D.z - B.A.z);
const infoOf = (id) => (H.fists() && H.fists()[id]) || fistClip(id) || { dur: 1, hit: 0.35, back: 0.7 };
const floored = (f) => f.act && f.act.kind === "down";
function doMove(f, id, tell = 0, o = {}) {
  const d = MOVE[id], c = infoOf(d.clip);
  const hitU = d.clip === "fly" ? 0.3 : c.hit;
  f.act = { kind: "move", id, d, clip: d.clip, t: 0, tell, hitU, dur: c.dur / (d.rate * f.spd), u: 0, done: false, ...o };
  f.block = false;
  f.thrown++;
  if (d.air && f.y < 0.1) f.vy = 2.6;
  if (!tell && !pitTest.dry) H.sfx.swish(!!d.heavy);
}
function grab(f, tell = 0) { f.act = { kind: "grab", t: 0, tell, done: false }; f.block = false; if (!pitTest.dry) H.sfx.swish(true); }
function dodge(f, x, z) {
  const o = other(f);
  if (Math.hypot(x, z) < 0.2) { const l = dist() || 1; x = (f.x - o.x) / l; z = (f.z - o.z) / l; }
  const l = Math.hypot(x, z) || 1;
  f.act = { kind: "dodge", t: 0, dur: 0.42, dx: x / l, dz: z / l, side: ((x / l) * Math.cos(f.h) - (z / l) * Math.sin(f.h)) };
  f.inv = 0.3; f.block = false;
}
function jump(f, x, z) { f.act = { kind: "jump", t: 0, dx: x * 2.5, dz: z * 2.5 }; f.vy = 4.4; f.y = 0.01; f.block = false; }
function toAir(f, vx, vz, vy, o = {}) { f.act = { kind: "air", t: 0, dur: Math.max(0.35, (2 * vy) / 12.5), ...o }; f.vx = vx; f.vz = vz; f.vy = vy; f.y = Math.max(f.y, 0.02); f.script = null; }
const hurt = (f, clip, len) => { f.act = { kind: "hurt", clip, t: 0, dur: len }; f.script = null; };
function gain(f, n) {
  const was = f.rage;
  f.rage = Math.min(100, f.rage + n);
  if (f === B.A && was < 100 && f.rage >= 100) { word(H.touch ? "FURY READY" : "FURY READY — F"); H.sfx.chime(true); }
}
function breakFree(f) {
  const o = other(f), l = dist() || 1, ux = (f.x - o.x) / l, uz = (f.z - o.z) / l;
  f.act = o.act = null;
  f.vx = ux * 3; f.vz = uz * 3; o.vx = -ux * 3; o.vz = -uz * 3;
  f.inv = 0.25;
  word(f === B.A ? "BROKE FREE" : "THEY BROKE FREE", f !== B.A);
  H.sfx.blockHit();
}
function take(o, dmg, from) {
  o.hp -= dmg; o.dmgR += dmg;
  if (B.state !== "fight") o.hp = Math.max(1, o.hp);
  if (o === B.D) { B.comboD += dmg; } else flash(Math.min(0.7, 0.18 + dmg * 0.02));
  if (o.hp <= 0) { o.hp = 0; ko(o, from); return true; }
  return false;
}
function land(f, a) {
  const o = other(f), d = a.d, A = B.A, you = f === A, gap = dist(), l = gap || 1, ux = (o.x - f.x) / l, uz = (o.z - f.z) / l;
  a.done = true;
  const k = o.act && o.act.kind;
  const miss = () => { a.miss = true; f.script = null; a.dur *= 1.12; if (you) punish(); };
  if (!a.sure) {
    if (d.floor) { if (!floored(o) || o.act.stamped || gap > d.reach) return miss(); }
    else if (floored(o) || k === "up" || gap > d.reach + 0.05) return miss();
    else if ((d.low && o.y > 0.25) || (o.y > 1.25 && !d.up)) return miss();
    if (o.inv > 0) {
      miss();
      if (k === "dodge" && !o.act.ok) {
        o.act.ok = true; o.counterT = 1; gain(o, 12);
        if (o === A) { B.dodges++; word("DODGED — HIT THEM NOW"); B.slow = 0.35; B.slowK = 0.35; roar(0.5); H.sfx.crowd(0.4); }
      }
      return;
    }
  }
  if (k === "held" || k === "throwing") return miss();
  let dmg = d.dmg * f.pow * (you ? TUNE.them : TUNE.you) * rnd(0.92, 1.08);
  const mid = o.act && ((k === "move" && !o.act.done) || k === "grab"), counter = f.counterT > 0 || mid;
  if (f.counterT > 0) dmg *= 1.5; else if (mid) dmg *= 1.25;
  f.counterT = 0;
  const heavy = !!d.heavy || counter;
  if (d.floor) {
    o.act.stamped = true; o.act.wait += 0.25;
    effect(f, o, d, dmg, true, ux, uz, 0.25);
    gain(f, dmg); take(o, dmg, f);
    return;
  }
  if (o.block && !a.sure) {
    const furyIn = !!f.script;
    o.gd -= d.g * (0.7 + 0.3 * f.pow) * (you ? 1.1 : 1); o.blockT = 0.25;
    o.vx += ux * d.push * 0.8; o.vz += uz * d.push * 0.8;
    a.blocked = true;
    H.sfx.blockHit(); gain(o, 2.5);
    B.stop = Math.max(B.stop, 0.035);
    if (o.gd <= 0 || furyIn) {
      o.gd = 45; o.noBlock = 1.2; hurt(o, "hitHead", 1.05);
      word(you ? "GUARD BROKEN" : "YOUR GUARD'S GONE", !you); H.sfx.impact(true); roar(0.6);
    } else take(o, Math.min(o.hp - 1, dmg * (d.low ? 0.5 : 0.12)), f);
    return;
  }
  // ---- it lands
  f.landed++;
  if (you) { B.combo = B.comboT > 0 ? B.combo + 1 : ((B.comboD = 0), 1); B.comboT = 1.15; B.best = Math.max(B.best, B.combo); } else { B.combo = 0; }
  o.hits = B.time - o.hitAt < 0.95 ? o.hits + 1 : 1; o.hitAt = B.time;
  dmg *= Math.max(0.45, 1 - 0.09 * (o.hits - 1)); // (the longer it goes on, the less each one does)
  effect(f, o, d, dmg, heavy, ux, uz, d.low ? 0.45 : d.react === "hitBody" ? 1.1 : 1.6);
  gain(f, dmg * (you ? 0.95 : 0.85) + (counter ? 5 : 0)); gain(o, dmg * 0.55);
  if (counter && you) word("COUNTER!");
  const last = a.last || (d.up && !a.sure), inAir = o.y > 0.2 || k === "air";
  const trip = d.low && B.time - o.lowAt < 2.2;
  if (d.low) o.lowAt = trip ? -9 : B.time;
  if (inAir) o.juggle++;
  const dead = o.hp - dmg <= 0 && B.state === "fight";
  if (last || trip || inAir || dead || o.hits > 7) {
    const v = dead ? 3.1 : inAir ? Math.max(1.6, 3.4 - o.juggle * 0.9) : trip ? 2.2 : d.up || 3;
    toAir(o, ux * (d.push + (dead ? 2.2 : 0.8)), uz * (d.push + (dead ? 2.2 : 0.8)), v, { flat: trip });
    if (you && trip) word("TRIPPED");
  } else { hurt(o, d.react, (a.sure ? 0.85 : d.stun) * (counter ? 1.25 : 1)); o.vx = ux * d.push; o.vz = uz * d.push; }
  take(o, dmg, f);
}
function effect(f, o, d, dmg, heavy, ux, uz, y) {
  if (pitTest.dry) return;
  const you = f === B.A;
  sprayAt(o.x - ux * 0.12, o.y + y, o.z - uz * 0.12, ux, uz, heavy ? 28 : 10);
  B.kick = Math.max(B.kick, heavy ? 0.9 : 0.35);
  if (!you) B.tilt = (Math.random() < 0.5 ? -1 : 1) * (heavy ? 0.085 : 0.03);
  B.stop = Math.max(B.stop, heavy ? 0.085 : 0.045);
  H.sfx.impact(heavy); H.shake(heavy ? 0.24 : 0.09);
  roar(heavy ? 0.45 : 0.2);
  if (you && B.combo > 2 && B.combo % 3 === 0) { H.sfx.crowd(0.45); roar(0.6); }
}
// you missed: the better they are, the surer they make you pay
function punish() {
  const { ai, D } = B;
  if (D.act || D.y > 0 || dist() > 2.1 || Math.random() > 0.1 + B.i * 0.06) return;
  ai.plan = pickOf([["cross", "hook"], ["low", "low"], ["kick"], ["jab", "cross", "hook"]]).slice(); ai.first = ai.quick = true; ai.cool = 0;
}
function ko(o) {
  const w = other(o);
  w.wins++;
  B.state = "ko"; B.t = 0; B.fallen = o; B.q = null; w.script = null;
  B.final = w.wins >= 2;
  B.slow = B.final ? 2.1 : 1.1; B.slowK = B.final ? 0.2 : 0.3;
  if (!floored(o) && !(o.act && o.act.kind === "air")) toAir(o, o.vx, o.vz, 3.4);
  if (pitTest.dry) return;
  H.sfx.knockout(); H.sfx.crowd(1); H.shake(0.4); roar(1);
  if (o === B.D && B.p.kind) mark();
}
const mark = () => { if (B.p.model && !B.foe.look.model) bruise(B.foe.look, clamp(0.45 + 0.3 * B.A.wins, 0, 1)); };

// what the other one does: [toward you, sideways]
function think(dt) {
  const { A, D, ai, foe } = B, st = STYLE[foe.style], gap = dist(), a = A.act;
  ai.cool -= dt; ai.guardT -= dt; ai.sideT -= dt; ai.wait -= dt;
  if (ai.sideT <= 0) { ai.side = Math.random() < 0.5 ? -1 : 1; ai.sideT = rnd(0.7, 2); }
  D.block = false;
  if (a && (a.kind === "move" || a.kind === "grab") && a !== ai.seen) {
    ai.seen = a;
    const id = a.kind === "grab" ? "grab" : a.id;
    ai.streak = id === ai.last ? ai.streak + 1 : 0; ai.last = id;
    const wise = Math.min(0.34, ai.streak * 0.11), r = Math.random(); // (the same thing over and over: they learn it)
    const g = foe.guard + wise, dg = foe.dodge + wise * 0.4;
    ai.answer = gap > 2.6 ? null : id === "grab" ? (r < g + dg ? "jab" : null) : id === "fly" ? (r < dg ? "dodge" : r < dg + g ? (Math.random() < 0.4 ? "upper" : "guard") : null) : r < dg ? "dodge" : r < dg + g ? "guard" : null;
    ai.wait = a.sure ? 9 : foe.react * rnd(0.55, 1.1);
  }
  if (D.act) {
    // the next of a combination, once this one's landed (or been blocked)
    const m = D.act;
    if (m.kind === "move" && m.done && !m.miss && ai.plan.length && m.u > m.hitU + (1 - m.hitU) * m.d.chain) {
      const id = ai.plan.shift();
      if (id === "grab") grab(D, 0.1); else doMove(D, id, 0.05 * TUNE.tell);
      if (!ai.plan.length) ai.cool = rnd(...foe.rest);
    } else if (m.miss) ai.plan = [];
    return [0, 0];
  }
  if (ai.answer && ai.wait <= 0) {
    const w = ai.answer; ai.answer = null;
    if (a && !a.done) {
      if (w === "dodge") { const s = Math.random() < 0.5 ? 1 : -1, bk = Math.random() < 0.4; dodge(D, bk ? 0 : Math.cos(D.h) * s, bk ? 0 : -Math.sin(D.h) * s); ai.cool = Math.min(ai.cool, 0.15); return [0, 0]; }
      if (w === "guard") ai.guardT = rnd(0.35, 0.75);
      else { doMove(D, w, 0.02); return [0, 0]; }
    }
  }
  if (floored(A)) {
    ai.plan = [];
    if (!A.act.stamped && A.act.t < 0.3 && Math.random() < dt * (0.4 + B.i * 0.28) && gap < 2) { doMove(D, "stamp", 0.24); return [0, 0]; }
    return [gap < 1.7 ? -0.6 : 0, ai.side * 0.4];
  }
  if (ai.guardT > 0 && !D.noBlock) { D.block = true; return [0, 0]; }
  if (A.inv > 0.35) return [-0.3, ai.side * 0.4];
  if (ai.plan.length) {
    const id = ai.plan[0], reach = id === "fly" ? 3.1 : id === "fury" ? 1.9 : id === "grab" ? 1.35 : MOVE[id].near + 0.42;
    if (gap > reach) { ai.late = (ai.late || 0) + dt; if (ai.late > 0.8) { ai.plan = []; ai.late = 0; } return [1.25, 0]; }
    ai.late = 0; ai.plan.shift();
    const tell = foe.tell * TUNE.tell * (ai.quick ? 0.45 : 1);
    if (id === "fury") { D.rage = 0; D.script = FURY.slice(1); doMove(D, FURY[0], 0.6); word("LOOK OUT!", true); H.sfx.crowd(0.6); roar(0.8); }
    else if (id === "grab") grab(D, tell * 0.9);
    else doMove(D, id, tell);
    ai.quick = false;
    if (!ai.plan.length) ai.cool = rnd(...foe.rest) * (A.hp < A.max * 0.3 ? 0.75 : 1);
    return [0, 0];
  }
  if (ai.cool <= 0) {
    let c = pickOf(gap > 2.1 && Math.random() < 0.6 ? st.long : st.close);
    if (A.blockT > 0 && Math.random() < 0.25 + B.i * 0.06) c = pickOf([["grab"], ["low", "low"], ["knee"]]); // (hiding behind your arms)
    if (D.rage >= 100 && B.i > 1) c = ["fury"];
    ai.plan = c.slice(0, B.i < 1 ? 2 : 5); ai.late = 0;
  }
  return [gap > st.far + 0.15 ? 0.45 + 0.6 * st.press : gap < st.far - 0.25 ? -0.7 : 0, ai.side * (0.55 - 0.25 * st.press)];
}

function tick(dt) {
  const { A, D } = B, K = H.keys, live = B.state === "fight";
  B.time += dt;
  let ax = 0, az = 0;
  const gx = D.x - A.x, gz = D.z - A.z, gl = Math.hypot(gx, gz) || 1;
  if (live) {
    // the way you press on the screen: right is right, up is into the picture
    const r = (K.KeyD || K.ArrowRight ? 1 : 0) - (K.KeyA || K.ArrowLeft ? 1 : 0), f = (K.KeyW || K.ArrowUp ? 1 : 0) - (K.KeyS || K.ArrowDown ? 1 : 0);
    const s = Math.sin(B.view ?? 0), c = Math.cos(B.view ?? 0), n = Math.hypot(r, f) || 1;
    ax = (c * r + s * f) / n; az = (-s * r + c * f) / n;
    const m = D.act, coming = m && !m.done && (m.kind === "move" || m.kind === "grab") && gl < 2.6;
    A.block = !A.act && A.y <= 0 && !A.noBlock && (!!K.KeyR || (coming && m.kind === "move" && (ax * gx + az * gz) / gl < -0.45));
    if (B.q && B.qT > 0) { B.qT -= dt; yours(ax, az, gl); } else B.q = null;
    B.comboT -= dt;
    B.beat -= dt;
    if (B.beat <= 0) { const low = A.hp < A.max * 0.25; B.beat = low ? 0.72 : A.rage >= 100 ? 1.6 : 0.3; if (low) H.sfx.heart(); else if (A.rage >= 100) H.sfx.stomp(); }
  } else A.block = false;
  let [bf, br] = live ? think(dt) : [0, 0];
  if (!live) D.block = false;
  const sp = 1.9 * (0.75 + 0.25 * D.spd);
  const vA = [ax * 2.5 * (A.block ? 0.4 : 1), az * 2.5 * (A.block ? 0.4 : 1)], vD = [((-gx / gl) * bf + (-gz / gl) * br) * sp, ((-gz / gl) * bf - (-gx / gl) * br) * sp];
  for (const [f, v] of [[A, vA], [D, vD]]) {
    const o = other(f);
    f.lean = f.roll = 0;
    f.inv = Math.max(0, f.inv - dt); f.noBlock = Math.max(0, f.noBlock - dt); f.counterT = Math.max(0, f.counterT - dt);
    f.blockT = f.block ? f.blockT + dt : 0;
    f.gd = Math.min(100, f.gd + dt * (f.block ? 3 : 13));
    let mx = v[0], mz = v[1];
    const a = f.act;
    if (a) { mx = mz = 0; [mx, mz] = acting(f, o, a, dt); }
    f.wx = mx; f.wz = mz;
    const drag = Math.exp(-dt * (f.y > 0.02 ? 0.3 : 6.5));
    f.x += (mx + f.vx) * dt; f.z += (mz + f.vz) * dt; f.vx *= drag; f.vz *= drag;
    if (f.y > 0 || f.vy > 0) {
      f.vy -= 12.5 * dt; f.y += f.vy * dt;
      if (f.y <= 0) { f.y = 0; f.vy = 0; down(f); }
    }
    edge(f, o);
  }
  // not through each other
  const nx = D.x - A.x, nz = D.z - A.z, nl = Math.hypot(nx, nz) || 0.01, lying = floored(A) || floored(D), held = (A.act && /held|throwing/.test(A.act.kind)) || (D.act && /held|throwing/.test(D.act.kind));
  const min = lying ? 0.62 : A.y > 0.9 || D.y > 0.9 ? 0.55 : 0.92;
  if (nl < min && !held) { const p = (min - nl) / 2 / nl; A.x -= nx * p; A.z -= nz * p; D.x += nx * p; D.z += nz * p; }
  for (const f of [A, D]) {
    const o = other(f), k = f.act && f.act.kind;
    if (!(k && /air|down|up|dodge/.test(k)) && !(k === "move" && f.act.done)) { const w = Math.atan2(o.x - f.x, o.z - f.z); f.h += angDiff(w, f.h) * (1 - Math.exp(-dt * 13)); }
  }
}
// your queued button, as soon as it can start
function yours(ax, az, gap) {
  const { A, D } = B, a = A.act, q = B.q;
  if (a && a.kind === "jump") { if (q === "punch" || q === "kick") { doMove(A, "fly", 0, { from: a }); A.vy = Math.min(A.vy, 0.2); B.q = null; } return; }
  const chain = a && a.kind === "move" && a.done && !a.miss && !A.script && a.u > a.hitU + (1 - a.hitU) * a.d.chain;
  const late = a && a.kind === "move" && a.done && a.u > 0.72;
  if (a && !chain && !late && !(a.kind === "dodge" && a.t > 0.28)) return;
  if (A.y > 0) return;
  B.q = null;
  if (floored(D) && gap < 1.9 && !D.act.stamped && /punch|kick|grab|low/.test(q)) return doMove(A, "stamp");
  if (q === "punch") {
    const at = chain ? PUNCHES.indexOf(a.id) : -1;
    doMove(A, at >= 0 && at < 3 ? PUNCHES[at + 1] : chain ? "hook" : "jab");
  } else if (q === "kick") doMove(A, chain && a.id !== "low" ? "spin" : gap < 1.15 ? "knee" : "kick");
  else if (q === "low") doMove(A, "low");
  else if (q === "grab") grab(A);
  else if (q === "dodge") dodge(A, ax, az);
  else if (q === "jump") jump(A, ax, az);
  else if (q === "fury") { A.rage = 0; A.script = FURY.slice(1); doMove(A, FURY[0], 0.1); A.inv = 0.25; B.slow = 0.35; B.slowK = 0.3; word("FURY!"); H.sfx.crowd(0.8); roar(1); }
}
// one of them in the middle of something: how they move (m/s)
function acting(f, o, a, dt) {
  const tx = o.x - f.x, tz = o.z - f.z, l = Math.hypot(tx, tz) || 1, fx = tx / l, fz = tz / l;
  a.t += dt;
  switch (a.kind) {
    case "move": {
      const d = a.d;
      if (a.t < a.tell) { a.u = a.hitU * 0.42 * smooth(0, a.tell, a.t); if (a.t + dt >= a.tell && !pitTest.dry) H.sfx.swish(!!d.heavy); return [0, 0]; }
      a.u = (a.tell ? a.hitU * 0.42 : 0) + (a.t - a.tell) / a.dur;
      if (d.lean) f.lean = d.lean * Math.sin(Math.PI * clamp(a.u / 0.8, 0, 1));
      let s = 0;
      if (!a.done && l > d.near && l < d.near + (d.air ? 2.6 : a.sure ? 2 : 0.8)) s = Math.min((l - d.near) / dt, d.air ? 5.6 : a.sure ? 7 : 3.9);
      if (!a.done && a.u >= a.hitU) land(f, a);
      if (f.act === a) {
        if (f.script && a.done && !a.miss && f.script.length && a.u > a.hitU + 0.1) { const id = f.script.shift(), last = !f.script.length, sc = f.script; doMove(f, id, 0, { sure: true, last }); f.script = last ? null : sc; }
        else if (a.u >= (a.miss ? 0.95 : 0.82)) { f.act = null; f.script = null; }
      }
      return [fx * s, fz * s];
    }
    case "grab": {
      const t = a.t - a.tell;
      if (t < 0) return [0, 0];
      if (!a.done && t > 0.13) {
        a.done = true;
        const k = o.act && o.act.kind;
        if (l < 1.5 && o.y < 0.2 && o.inv <= 0 && !/air|down|up|held|throwing/.test(k || "") && !(k === "move" && !o.act.done && o.act.t > o.act.tell)) {
          f.act = { kind: "throwing", t: 0 }; o.act = { kind: "held", t: 0 }; o.block = false; o.script = null; o.vx = o.vz = 0;
          H.sfx.blockHit();
          if (o === B.A) word(H.touch ? "THROW — BREAK IT!" : "E — BREAK IT!", true);
          else o.act.free = Math.random() < 0.08 + B.i * 0.035 ? 0.24 : 0;
        } else { a.miss = true; if (f === B.A) punish(); }
      }
      if (t > (a.miss ? 0.62 : 0.4) && f.act === a) f.act = null;
      return !a.done && l > 0.95 ? [fx * 4.2, fz * 4.2] : [0, 0];
    }
    case "throwing": {
      if (!a.knee && a.t > 0.42) { a.knee = true; B.combo = f === B.A ? 1 : 0; B.comboT = 1.2; B.comboD = 0; const m = 5 * f.pow * (f === B.A ? TUNE.them : TUNE.you); effect(f, o, MOVE.knee, m, true, fx, fz, 1.05); gain(o, 3); take(o, m, f); if (B.state !== "fight") { f.act = null; return [0, 0]; } }
      if (!a.gone && a.t > 0.86) {
        a.gone = true;
        toAir(o, Math.sin(f.h) * 6.6, Math.cos(f.h) * 6.6, 2.7, { slam: 9 * f.pow * (f === B.A ? TUNE.them : TUNE.you) });
        o.y = 0.3; gain(f, 9);
        if (f === B.A) { B.throws++; }
        if (!pitTest.dry) { H.sfx.swish(true); H.sfx.crowd(0.5); roar(0.7); }
      }
      if (a.t > 1.2) f.act = null;
      return [0, 0];
    }
    case "held":
      if (!o.act || o.act.kind !== "throwing") { f.act = null; return [0, 0]; }
      if (a.free && a.t > a.free) { breakFree(f); return [0, 0]; }
      { const k = Math.min(1, dt * 14), hx = o.x + Math.sin(o.h) * 0.74, hz = o.z + Math.cos(o.h) * 0.74; f.x += (hx - f.x) * k; f.z += (hz - f.z) * k; }
      return [0, 0];
    case "dodge": {
      const s = 5.4 * (1 - smooth(0.12, a.dur, a.t)), k = Math.sin(Math.PI * clamp(a.t / a.dur, 0, 1));
      f.roll = -0.34 * a.side * k; f.lean = 0.16 * k * (a.dx * fx + a.dz * fz < -0.5 ? -1.2 : 1);
      if (a.t >= a.dur) f.act = null;
      return [a.dx * s, a.dz * s];
    }
    case "jump": if (a.t > 1.6) f.act = null; return l < 1 && a.dx * fx + a.dz * fz > 0 ? [0, 0] : [a.dx, a.dz];
    case "hurt": if (a.t >= a.dur) { f.act = null; f.inv = Math.max(f.inv, 0.06); } return [0, 0];
    case "down":
      if (f.hp > 0 && a.t > a.wait && B.state === "fight") { f.act = { kind: "up", t: 0 }; f.inv = 1.15; f.juggle = f.hits = 0; }
      return [0, 0];
    case "up": if (a.t > 0.85) f.act = null; return [0, 0];
  }
  return [0, 0];
}
// feet (or back) on the floor again
function down(f) {
  const a = f.act;
  if (!a) return;
  if (a.kind === "jump") { f.act = null; return; }
  if (a.kind !== "air") return;
  f.act = { kind: "down", t: 0, wait: f === B.D ? rnd(0.45, 0.95) : 0.8 };
  f.vx *= 0.45; f.vz *= 0.45;
  if (a.slam && B.state === "fight") take(f, a.slam, other(f));
  if (pitTest.dry) return;
  H.sfx.impact(true); H.shake(0.3); B.kick = Math.max(B.kick, 0.7); roar(0.5);
}
// the edge of the circle: through what stands there, or back in off the crowd
function edge(f, o) {
  const r = Math.hypot(f.x, f.z);
  if (r <= EDGE) return;
  const ux = f.x / r, uz = f.z / r, out = f.vx * ux + f.vz * uz;
  f.x = ux * EDGE; f.z = uz * EDGE;
  if (out < 2.1 || !f.act || !/air|hurt/.test(f.act.kind)) { if (out > 0) { f.vx -= ux * out; f.vz -= uz * out; } return; }
  const what = pitTest.dry ? null : smashProp(f.x, f.z, ux, uz);
  f.vx -= ux * out * 1.35; f.vz -= uz * out * 1.35;
  if (what) {
    B.breaks += f === B.D ? 1 : 0;
    word(what === "wood" ? "THROUGH THE CRATES!" : "INTO THE DRUMS!", f === B.A);
    if (what === "wood") H.sfx.smash(); else H.sfx.crash(6);
    H.sfx.crowd(0.9); H.shake(0.45); roar(1);
    B.slow = 0.5; B.slowK = 0.4;
    if (B.state === "fight") { gain(o, 6); take(f, 8, o); }
  } else if (f.act.kind === "hurt") {
    // shoved back in, still seeing stars
    f.act.dur += 0.25; f.vx -= ux * 2.4; f.vz -= uz * 2.4;
    word("SHOVED BACK IN", f === B.A); roar(0.6);
  }
}

// ---------------------------------------------------------------- the match
function newRound() {
  const { A, D } = B;
  for (const [f, s] of [[A, -1], [D, 1]]) Object.assign(f, { x: 1.5 * s, z: 0, y: 0, vx: 0, vy: 0, vz: 0, h: s < 0 ? Math.PI / 2 : -Math.PI / 2, hp: f.max, gd: 100, act: null, block: false, inv: 0, noBlock: 0, hits: 0, juggle: 0, script: null, dmgR: 0 });
  Object.assign(B, { state: "ready", t: 0, clock: 60, q: null, combo: 0, fallen: null, said: 0 });
  B.ai.plan = []; B.ai.cool = rnd(0.5, 1.1); B.ai.answer = null; B.ai.guardT = 0;
}
function finish(won) {
  const f = B.foe, first = B.i === rec.next;
  B.state = "over"; B.t = 0; B.won = won; B.menu = false; B.bonus = [];
  let cash = 0;
  if (won) {
    cash = first ? f.purse : Math.round(f.purse * 0.2);
    const add = (w, k) => B.bonus.push([w, Math.round(cash * k)]);
    if (!B.D.wins) add("Two straight", 0.3);
    if (B.best >= 6) add(`${B.best} hit combo`, 0.25);
    if (B.breaks) add("Broke the furniture", 0.2);
    if (B.throws >= 3) add("Thrower", 0.15);
    cash += B.bonus.reduce((t, b) => t + b[1], 0);
    B.bet = Math.round(B.stake * odds(B.i));
    rec.w++;
    if (first) rec.next++;
  } else { rec.l++; B.bet = -B.stake; }
  B.cash = cash;
  if (pitTest.dry) return;
  save();
  if (cash + B.bet) H.addCash(cash + B.bet);
  if (won) { H.sfx.crowd(1); roar(1); }
}
function overCard() {
  B.menu = true;
  const f = B.foe, n = foeAt(Math.min(B.won ? B.i + 1 : B.i, rec.next));
  ui.card.innerHTML = `<div class="pr">${B.A.wins} – ${B.D.wins}${B.i === LADDER.length - 1 && B.won ? " · THE CELLAR IS YOURS" : ""}</div><div class="pw ${B.won ? "w" : ""}">${B.won ? "YOU WIN" : "YOU LOSE"}</div>
<p>${B.won ? `Best combo ${B.best} · hits landed ${B.A.landed} of ${B.A.thrown}` : pickOf(["Somebody drags you to the side. “Breathe. Again?”", `${f.name} is already counting the money.`, "“Mind the throws,” says somebody. “Everybody forgets the throws.”"])}</p>
${B.bonus.length ? `<p class="bn">${B.bonus.map((b) => `${b[0]} <b>+$${b[1].toLocaleString()}</b>`).join(" · ")}</p>` : ""}
<div class="pp">${B.won ? `Purse <b>$${B.cash.toLocaleString()}</b>` : "No purse for losing"}${B.stake ? `　Bet <b class="${B.bet < 0 ? "no" : ""}">${B.bet < 0 ? "−" : "+"}$${Math.abs(B.bet).toLocaleString()}</b>` : ""}　<small>${record()}</small></div>
<div class="pk"><span><kbd>E</kbd> ${B.won ? "Next: " + n.name : "Again"}</span><span><kbd>Q</kbd> Leave the circle</span></div>`;
  ui.card.classList.add("on");
}
export function stepBoxing(dt) {
  if (!B || B.state === "card") return;
  B.t += dt;
  const { A, D } = B;
  switch (B.state) {
    case "intro": if (B.t > 2.6) { ui.big.classList.remove("on"); newRound(); } break;
    case "ready":
      if (!B.said) { B.said = 1; big(A.wins && D.wins ? "LAST ONE" : `ROUND ${B.round}`, "", 900); }
      if (B.t > 1.05) { B.state = "fight"; B.t = 0; big("FIGHT!", "", 600); H.sfx.crowd(0.7); roar(0.7); H.sfx.countKnock(); }
      break;
    case "fight": {
      const n = Math.min(4, Math.ceil(dt / 0.017));
      for (let i = 0; i < n && B.state === "fight"; i++) tick(dt / n);
      if (B.state !== "fight") break;
      B.clock -= dt;
      if (B.clock <= 0) {
        // time: whoever's less hurt has it
        const you = A.hp / A.max >= D.hp / D.max, l = you ? D : A;
        B.timeUp = true; big("TIME!", "", 1000);
        ko(l);
      }
      break;
    }
    case "ko": {
      tick(dt);
      if (!B.said2 && B.t > 0.45) { B.said2 = 1; big(B.timeUp ? "TIME!" : B.fallen === D ? "KNOCKED OUT" : "YOU'RE DOWN", B.final ? "" : `${A.wins} – ${D.wins}`, 1500); }
      if (B.t > (B.final ? 2.1 : 2.4)) {
        B.said2 = B.timeUp = false;
        if (B.final) finish(B.fallen === D); else { B.round++; newRound(); }
      }
      break;
    }
    case "over": tick(dt); if (!B.menu && B.t > 1.3) overCard(); break;
  }
  if (pitTest.dry || !B) return;
  poseThem(dt);
  bars();
}

// ---------------------------------------------------------------- drawing it
const JUMP = { id: "knee", u: 0.3 };
function poseOf(f, o = {}) {
  const a = f.act;
  o.id = f.block ? "block" : "stance"; o.u = 0.5;
  if (!a) return o;
  const span = (t, a0, a1, u0, u1) => u0 + (u1 - u0) * clamp((t - a0) / (a1 - a0), 0, 1);
  switch (a.kind) {
    case "move": o.id = a.clip; o.u = clamp(a.u, 0, 1); break;
    case "hurt": o.id = a.clip; o.u = clamp(a.t / Math.max(0.5, a.dur * 1.3), 0, 1) * 0.8; break;
    case "grab": o.id = "cross"; o.u = a.t < a.tell ? 0.18 * smooth(0, a.tell, a.t) : span(a.t - a.tell, 0, 0.14, 0.18, infoOf("cross").hit) + (a.t - a.tell > 0.3 ? 0.4 * (a.t - a.tell - 0.3) : 0); break;
    case "throwing": {
      const k = infoOf("knee").hit, h = infoOf("hook").hit;
      if (a.t < 0.56) { o.id = "knee"; o.u = span(a.t, 0.04, 0.42, 0.05, k) + (a.t > 0.42 ? (a.t - 0.42) * 0.7 : 0); } else { o.id = "hook"; o.u = span(a.t, 0.56, 0.86, 0, h) + (a.t > 0.86 ? (a.t - 0.86) * 1.2 : 0); }
      break;
    }
    case "held": o.id = "hitBody"; o.u = a.t < 0.42 ? 0.14 : 0.34; break;
    case "jump": o.id = JUMP.id; o.u = JUMP.u * smooth(0, 0.16, a.t); break;
    case "air": o.id = "ko"; o.u = 0.06 + 0.62 * smooth(0, 1, a.t / a.dur); break;
    case "down": o.id = "ko"; o.u = clamp(0.68 + a.t * 0.9, 0, 1); break;
    case "up": o.id = "getup"; o.u = clamp(0.12 + a.t / 0.95, 0, 1); break;
  }
  return o;
}
const PZ = {}, PA = {};
let look4 = null, lookFor = null;
function poseThem(dt) {
  const { A, D, p } = B, s = poseOf(D, PZ), won = B.state === "over" && !B.won;
  B.idle = ((B.idle || 0) + dt / 2) % 1;
  const u = s.id === "stance" ? B.idle : s.id === "block" ? 0.5 + 0.35 * Math.sin(B.time * 2.8) : s.u, again = !!D.act && D.act !== B.shown && D.act.kind !== "down";
  B.shown = D.act;
  p.x = D.x; p.z = D.z; p.heading = D.h;
  B.leanS = ease(B.leanS || 0, D.lean, dt, 20); B.rollS = ease(B.rollS || 0, D.roll, dt, 20);
  if (won !== !!p.won) { p.won = p.posed = won; p.state = won ? "surrender" : "brawl"; if (won) { p.ax = [2.9, 2.9]; p.az = [0.35, 0.35]; } }
  if (won) { const b = 0.14 * Math.sin(B.t * 7); p.ax[0] = 2.8 + b; p.ax[1] = 2.8 - b; }
  if (p.model && won) p.fight = null; else fightPose(p, s.id, u, again, 0, 0);
  if (!drawOpponent(p, dt, D.y, B.leanS, B.rollS)) {
    const l = B.foe.look, a = p.bArms || [1.25, 1.35, -0.2, -0.2], g = p.bLegs || [0.2, -0.2, 0.9, 0.9];
    if (lookFor !== l) { lookFor = l; look4 = folkLook4(l.top || l.skin, l.trunks, l.skin, l.bald ? l.skin : l.hair); }
    drawFolk(0, look4, D.x, D.y + (p.bLift || 0), D.z, D.h, { legL: g[0], legR: g[1], lx: -a[0], lz: -a[2], rx: -a[1], rz: a[3], le: g[2], re: g[3], stiff: true, wide: l.wide }, l.high || 1, true, (p.bLean || 0) + B.leanS, B.rollS);
  }
  shadows(A, D);
}
const MID = { x: 0, z: 0 };
export function updateBoxing(dt, cam) {
  if (!inCellar()) return;
  const on = B && B.A;
  MID.x = on ? (B.A.x + B.D.x) / 2 : 0; MID.z = on ? (B.A.z + B.D.z) / 2 : 0;
  updateCellar(dt, MID, cam.x - O.x, cam.z - O.z, !!on);
}
export const boxingAudio = () => (inCellar() ? [B && B.state !== "card" ? { style: "under", dist: 40, pan: 0 } : { style: "under", inside: true, vol: 0.3 }] : null);
export const boxingCrowd = () => (inCellar() ? (B && B.state !== "card" ? 1 : 0.45) : 0);

// ---------------------------------------------------------------- for main.js
export function boxTimeScale(rdt) {
  if (!B || B.state === "card") return 1;
  let s = 1;
  if (B.slow > 0) { B.slow -= rdt; s = B.slowK + (1 - B.slowK) * smooth(0.18, 0, B.slow); }
  if (B.stop > 0) { B.stop -= rdt; s = Math.min(s, 0.06); }
  return s;
}
const me = { x: 0, y: 0, z: 0, ground: 0, h: 0, vx: 0, vz: 0, still: false, lean: 0, roll: 0 };
export function boxPlayer(dt) {
  if (!B || !B.A) return null;
  const a = B.A;
  me.x = O.x + a.x; me.z = O.z + a.z; me.y = a.y; me.h = a.h;
  const walk = B.state === "fight" && !a.act;
  me.vx = walk ? a.wx : 0; me.vz = walk ? a.wz : 0; me.still = !walk;
  me.lean = ease(me.lean, a.lean, dt, 20); me.roll = ease(me.roll, a.roll, dt, 20);
  return me;
}
const fist = { gloved: true, act: null, u: 0, stance: 1, block: false, run: false };
export function boxFist() {
  if (!B || !B.A) return null;
  const s = poseOf(B.A, PA), over = B.state === "over" && !(B.A.act && /down|air/.test(B.A.act.kind));
  fist.act = s.id === "stance" || s.id === "block" ? null : s.id;
  fist.u = s.u; fist.block = s.id === "block";
  fist.stance = over ? 0 : 1; fist.armsUp = over && B.won;
  return fist;
}
// Side on, like a fighting game: you on the left of the picture.
const cam = { on: false, x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 0, fov: 0.9, roll: 0 };
export function boxCamera(dt, turn) {
  if (!B || !B.A) { cam.on = false; return null; }
  const { A, D } = B, dx = D.x - A.x, dz = D.z - A.z, gap = Math.hypot(dx, dz), now = Math.atan2(dx, dz), t = performance.now() / 1000;
  // (up close it can't swing round as they go past each other)
  B.ang += clamp(angDiff(now, B.ang), -1.2, 1.2) * (1 - Math.exp(-dt * (gap < 0.8 ? 0.6 : 3.6)));
  B.kick = Math.max(0, B.kick - dt * 3.2); B.tilt *= Math.exp(-dt * 4.2);
  B.orbit = clamp((B.orbit || 0) + turn, -0.5, 0.9);
  const wide = innerWidth / innerHeight < 1 ? 1.7 : 1, mx = (A.x + D.x) / 2, mz = (A.z + D.z) / 2, high = Math.max(A.y, D.y);
  let ang = B.ang - 1.32 + B.orbit, r = (2.75 + Math.max(0, gap - 1.1) * 0.72) * wide, h = 1.3, ox = mx, oz = mz, ty = 1.02, fov = 0.82, k = 7, view = "fight";
  cam.roll = B.tilt + 0.008 * Math.sin(t * 0.8);
  const down1 = floored(A) || floored(D);
  B.lowS = ease(B.lowS || 0, down1 ? 1 : 0, dt, 3);
  if (B.state === "intro") {
    const u = B.t / 2.6; view = u < 0.55 ? "in1" : "in2";
    if (u < 0.55) { ang = B.ang - 1.9 + u * 0.8; r = 5 - u * 1.6; h = 2 - u; } else { ang = D.h + Math.PI + 0.45 - u * 0.4; r = 2 - u * 0.5; h = 1.45; ox = D.x; oz = D.z; ty = 1.35; fov = 0.75; }
  } else if (B.state === "ko" && B.final) {
    // round whoever's falling, low
    const f = B.fallen; view = "ko"; ang = B.ang - 1.0 - B.t * 0.45; r = 2.7 * wide; h = 0.75; ox = f.x * 0.75 + mx * 0.25; oz = f.z * 0.75 + mz * 0.25; ty = 0.7 + f.y * 0.7; fov = 0.78; k = 5; cam.roll += 0.05;
  } else if (B.state === "over") {
    const w = B.won ? A : D; view = "over"; ang = w.h + Math.PI + 0.65 - B.t * 0.08; r = 2.7 * wide; h = 1.15; ox = w.x; oz = w.z; ty = 1.18; k = 3;
  } else {
    ang += 0.06 * Math.sin(t * 0.33);
    r += 0.02 * Math.sin(t * 1.1) - 0.3 * Math.min(1, B.kick);
    B.highS = ease(B.highS || 0, Math.max(high, A.act && A.act.id === "fly" ? 0.7 : 0), dt, 9);
    r += 0.75 * B.highS; h = 1.28 - 0.35 * B.lowS + 0.02 * Math.sin(t * 1.7); ty += 0.32 * B.highS - 0.22 * B.lowS;
    fov -= 0.05 * Math.min(1, B.kick);
    B.view = Math.atan2(mx - cam.x + O.x, mz - cam.z + O.z);
  }
  let x = ox - Math.sin(ang) * r, z = oz - Math.cos(ang) * r;
  // (never into the walls)
  const c = Math.max(Math.abs(x) / 8.2, z > 0 ? z / 7.4 : -z / 10); if (c > 1) { x /= c; z /= c; }
  const cut = !cam.on || (view !== B.camV && (view !== "fight" || B.camV !== "ko"));
  if (cut && view === "fight") B.ang = now;
  B.camV = view;
  const e = cut ? 1 : 1 - Math.exp(-dt * k);
  cam.on = true;
  cam.x += (O.x + x - cam.x) * e; cam.y += (h - cam.y) * e; cam.z += (O.z + z - cam.z) * e;
  cam.tx += (O.x + ox - cam.tx) * e; cam.ty += (ty - cam.ty) * e; cam.tz += (O.z + oz - cam.tz) * e;
  cam.fov = cut ? fov : ease(cam.fov, fov, dt, 14);
  if (view === "fight") B.view = Math.atan2(cam.tx - cam.x, cam.tz - cam.z);
  return cam;
}
export const boxMode = () => (!B ? null : B.state === "card" || B.state === "over" ? "menu" : B.A.rage >= 100 ? "pitfury" : "pit");

// ---------------------------------------------------------------- on the screen
let ui = null;
function makeHud() {
  if (ui) return;
  const css = document.createElement("style");
  css.textContent = `
#ptHud,#ptCard,#ptBig{position:fixed;z-index:16;pointer-events:none;font-family:system-ui,"Segoe UI",sans-serif;color:#fff}
#ptHud{inset:0;display:none}#ptHud.on{display:block}
#ptHud .top{position:absolute;top:18px;left:50%;transform:translateX(-50%);display:grid;grid-template-columns:minmax(0,1fr) 84px minmax(0,1fr);gap:12px;width:min(980px,94vw);align-items:start}
#ptHud .n{display:flex;align-items:center;gap:10px;font:900 italic 21px Impact,"Arial Narrow",sans-serif;letter-spacing:.5px;text-shadow:0 2px 3px #000;margin-bottom:3px;white-space:nowrap}#ptHud .r .n{flex-direction:row-reverse}
#ptHud .n i{width:13px;height:13px;transform:rotate(45deg);background:#0009;box-shadow:0 0 0 2px #fffb}#ptHud .n i.w{background:#ffc83d}
#ptHud .b{height:22px;background:#0b0c10cc;box-shadow:0 0 0 2px #fffc;position:relative;overflow:hidden;transform:skewX(-18deg)}#ptHud .r .b,#ptHud .r .s,#ptHud .r .f{transform:skewX(18deg)}
#ptHud .b u,#ptHud .b i{position:absolute;top:0;bottom:0;right:0;transition:width .12s}#ptHud .r .b u,#ptHud .r .b i{right:auto;left:0}
#ptHud .b u{background:#f4e6c4;transition:width .7s .25s}#ptHud .b i{background:linear-gradient(#ffe06a,#f29a1c)}#ptHud .b.low i{background:linear-gradient(#ff8a5a,#e0281a)}
#ptHud .s,#ptHud .f{height:5px;margin-top:5px;width:62%;background:#0b0c10aa;position:relative;transform:skewX(-18deg)}#ptHud .r .s,#ptHud .r .f{margin-left:38%}
#ptHud .s i,#ptHud .f i{position:absolute;top:0;bottom:0;right:0}#ptHud .r .s i,#ptHud .r .f i{right:auto;left:0}#ptHud .s i{background:#7fc4ff}#ptHud .f{height:9px}#ptHud .f i{background:linear-gradient(90deg,#ff2a1a,#ff8b2a)}
#ptHud .f.full{animation:ptf .45s infinite alternate}@keyframes ptf{from{box-shadow:0 0 0 2px #fff,0 0 14px 3px #ff4a1a}to{box-shadow:0 0 0 2px #ffcf5a,0 0 3px 1px #ff4a1a}}
#ptHud .fl{font:800 11px system-ui;color:#ffb27a;height:14px;margin-top:3px;text-shadow:0 1px 3px #000}#ptHud .r .fl{text-align:right}
#ptHud .c{text-align:center;font:900 44px/46px Impact,"Arial Narrow",sans-serif;text-shadow:0 2px 5px #000}#ptHud .c.end{color:#ff6a55}
#ptCombo{position:absolute;left:6vw;top:27%;font:900 italic 64px/1 Impact,"Arial Narrow",sans-serif;color:#ffcf3d;text-shadow:0 3px 0 #000,0 0 14px #000a;opacity:0;transition:opacity .3s}#ptCombo.on{opacity:1;transition:none}#ptCombo small{display:block;font-size:19px;color:#fff;margin-top:4px}
#ptWord{position:absolute;left:50%;top:24%;transform:translateX(-50%);font:900 italic 31px Impact,"Arial Narrow",sans-serif;letter-spacing:1px;color:#ffcf5a;text-shadow:0 2px 0 #000,0 0 12px #000b;opacity:0;transition:opacity .25s;white-space:nowrap}#ptWord.bad{color:#ff6a55}#ptWord.on{opacity:1;transition:none}
#ptFlash{position:absolute;inset:0;background:radial-gradient(ellipse at center,transparent 45%,#b3120b 130%);opacity:0}
#ptBig{left:0;right:0;top:36%;text-align:center;font:900 italic min(110px,13vw)/1 Impact,"Arial Narrow",sans-serif;text-shadow:0 5px 0 #000,0 0 30px #000;opacity:0;transform:scale(1.25);transition:opacity .15s,transform .18s}#ptBig.on{opacity:1;transform:none}#ptBig small{display:block;font:700 22px system-ui;margin-top:10px;color:#ffcf5a}
#ptCard{left:50%;bottom:4vh;transform:translateX(-50%);width:min(600px,92vw);box-sizing:border-box;padding:16px 26px 18px;background:rgba(14,13,13,.93);border-left:6px solid #c62a1c;border-radius:4px;text-align:center;display:none}#ptCard.on{display:block}
#ptCard .pr{font:800 13px system-ui;letter-spacing:.14em;color:#ff7a5c}#ptCard .pn{font:900 italic 40px/1.05 Impact,"Arial Narrow",sans-serif;margin:6px 0}#ptCard .pn small{display:block;font:600 14px system-ui;color:#b9b3a8;margin-top:5px}
#ptCard p{margin:7px 0;font-size:14.5px;color:#e2ddd2}#ptCard .bn{color:#ffcf5a;font-size:13.5px}#ptCard .bn b,#ptCard .pp b{color:#8dffb0}#ptCard .pp b.no{color:#ff7a62}#ptCard .pp b.bet{color:#ffcf5a;display:inline-block;min-width:64px}
#ptCard .ps{display:grid;grid-template-columns:auto 1fr auto 1fr;gap:7px 10px;align-items:center;font-size:13px;text-align:left;margin:10px 0}#ptCard .ps i{height:9px;background:#0008;display:block}#ptCard .ps i b{display:block;height:100%;background:linear-gradient(90deg,#ffb13a,#e0281a)}
#ptCard .pp{font-size:15px;margin:9px 0}#ptCard .pp small{color:#b9b3a8}#ptCard .pk{display:flex;justify-content:center;flex-wrap:wrap;gap:8px 20px;font-weight:700;font-size:15px;margin-top:11px}
#ptCard kbd{background:#f1ede2;color:#14120f;border-radius:4px;padding:2px 8px;font:800 13px system-ui;margin-right:3px;pointer-events:auto;cursor:pointer}
#ptCard .pw{font:900 italic 58px/1.1 Impact,"Arial Narrow",sans-serif;color:#ff6a55}#ptCard .pw.w{color:#ffcf5a}
@media (max-height:480px){#ptCard{padding:9px 16px}#ptCard p{margin:3px 0}#ptCard .pn{font-size:25px}#ptCard .pw{font-size:36px}#ptHud .top{top:8px}#ptCombo{font-size:40px}}`;
  document.head.appendChild(css);
  const el = (id, html) => { const e = document.createElement("div"); e.id = id; e.innerHTML = html; document.body.appendChild(e); return e; };
  const side = (c) => `<div class="${c}"><div class="n"><span>YOU</span><i></i><i></i></div><div class="b"><u></u><i></i></div><div class="s"><i></i></div><div class="f"><i></i></div><div class="fl"></div></div>`;
  const hud = el("ptHud", `<div id="ptFlash"></div><div class="top">${side("l")}<div class="c">60</div>${side("r")}</div><div id="ptCombo"></div><div id="ptWord"></div>`), q = (s) => hud.querySelector(s);
  ui = { hud, card: el("ptCard", ""), big: el("ptBig", ""), flash: q("#ptFlash"), combo: q("#ptCombo"), word: q("#ptWord"), d: q(".r .n span"), c: q(".c"), l: q(".l"), r: q(".r"), was: {} };
  // (the keys on the card can be tapped, on a phone)
  ui.card.addEventListener("pointerdown", (e) => { const k = e.target.closest("kbd"); if (k && B) { e.preventDefault(); e.stopPropagation(); boxKey("Key" + k.textContent.trim(), false); } });
}
let bigT = 0, wordT = 0, flashV = 0;
function big(a, b, ms) { if (pitTest.dry) return; ui.big.innerHTML = a + (b ? `<small>${b}</small>` : ""); ui.big.classList.add("on"); clearTimeout(bigT); bigT = setTimeout(() => ui.big.classList.remove("on"), ms); }
function word(s, bad = false) { if (pitTest.dry) return; ui.word.textContent = s; ui.word.classList.toggle("bad", bad); ui.word.classList.add("on"); clearTimeout(wordT); wordT = setTimeout(() => ui.word.classList.remove("on"), 850); }
function flash(v) { flashV = Math.max(flashV, v); }
function set(k, v, fn) { if (ui.was[k] !== v) { ui.was[k] = v; fn(v); } }
function bars() {
  const { A, D } = B, low = A.hp < A.max * 0.25;
  for (const [s, f, e] of [["l", A, ui.l], ["r", D, ui.r]]) {
    const w = (sel, v) => set(s + sel, Math.round(clamp(v, 0, 1) * 400) / 4 + "%", (x) => { for (const q of e.querySelectorAll(sel)) q.style.width = x; });
    w(".b i, .b u", f.hp / f.max); w(".s i", f.gd / 100); w(".f i", f.rage / 100);
    set(s + "low", f.hp < f.max * 0.25, (v) => e.querySelector(".b").classList.toggle("low", v));
    set(s + "full", f.rage >= 100 && (f === A || B.i > 1), (v) => e.querySelector(".f").classList.toggle("full", v));
    set(s + "wins", f.wins, (v) => e.querySelectorAll(".n i").forEach((q, i) => q.classList.toggle("w", i < v)));
  }
  set("fa", A.rage >= 100 ? (H.touch ? "FURY READY" : "F — FURY") : "", (v) => (ui.l.querySelector(".fl").textContent = v));
  set("fd", D.rage >= 100 && B.i > 1 ? "FURY COMING — DODGE IT" : "", (v) => (ui.r.querySelector(".fl").textContent = v));
  set("c", String(Math.max(0, Math.ceil(B.clock))), (v) => (ui.c.textContent = v));
  set("ce", B.clock < 10, (v) => ui.c.classList.toggle("end", v));
  const cb = B.combo > 1 && B.comboT > -0.4;
  set("cb", cb ? `${B.combo} HITS<small>${Math.round(B.comboD)} damage</small>` : "", (v) => { ui.combo.classList.toggle("on", !!v); if (v) ui.combo.innerHTML = v; });
  flashV = Math.max(low && B.state === "fight" ? 0.22 + 0.1 * Math.sin(performance.now() / 180) : 0, flashV - 0.03);
  set("fl", flashV.toFixed(2), (v) => (ui.flash.style.opacity = v));
  const m = D.act, held = A.act && A.act.kind === "held" && A.act.t < 0.32;
  const hot = held ? "KeyE" : m && m.kind === "move" && !m.done && D.script ? "KeyQ" : floored(D) && B.state === "fight" && !D.act.stamped ? "left" : A.rage >= 100 ? "KeyF" : "";
  fightKeys(B.state === "over" || B.state === "intro" ? null : "pit", hot, "ring");
}
// for the tests: play fights through without drawing them
export const pitTest = {
  TUNE, LADDER, dry: false, quit: endBout, get b() { return B; }, get rec() { return rec; }, press, startAt(i) { if (B) endBout(); sel = i; startBout(); }, MOVE,
};
