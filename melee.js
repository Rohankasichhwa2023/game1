// melee.js — hand-to-hand fighting, "freeflow" style (think Arkham / Skyrim).
//
// It's meant to be a real fight, not a button-mash: every strike, dodge and
// blocked blow costs STAMINA (tired = slow, weak blows, a guard that breaks);
// people block and slip your punches, cover up when you pile on, shrug off
// light blows if they're tough, and hit back hard. Counters only work in the
// last moment of their wind-up; raising your guard just as a blow lands is a
// PARRY. Takedowns only finish someone who's already badly hurt.
//
//   You      Q (or left click with fists out) strikes. You step in to whoever
//            is in the direction you're pushing (or looking) and chain into
//            the next move (jab, cross, hook, uppercut); 12 clean hits in a row and
//            the next is a COMBO TAKEDOWN (it finishes someone below 40%).
//            R / right click: COUNTER when the bolt over an attacker's head
//            flares (the last moment of their wind-up); otherwise it raises
//            your guard — BLOCK while held, a PARRY if it goes up just as the
//            blow lands. Space in a fight DODGEs (front / back flip, cartwheel
//            to the side) — the only answer to a red-bolt charge.
//            With the SWORD (F, if player.glb has its clips) the moves are the
//            model's clips: slash → chop → backhand → low spin, the advancing
//            great-sword combo as the combo takedown, a running leap at anyone
//            further off, the chop as the counter; R blocks / parries.
//   People   Have health and POISE: a blow rocks them but they keep fighting
//            until several land in quick succession and they stagger; they
//            cover up if you keep piling on, block and slip punches, throw
//            combinations, and hit back after a block. Badly hurt, a heavy
//            blow floors them (they get back up); out of health they're
//            KNOCKED OUT — down for a good while, then they come round and get
//            away. Brave people fight back (a friend / a couple of tough types
//            nearby may join in); timid ones take the hit and run.
//
//   Foes     Enemies who aren't people (the Gatekeeper, villain.js) take part
//            through `foes`: you can target and hit them, counter their
//            wind-ups, and their blows go through your guard / dodge / parry.
//
// melee.js owns the moves, the brawlers' brains and the HUD; people.js just
// animates a brawling ped from the pose values set here, and main.js applies
// the player's movement / facing / pose (see the hooks in initMelee).
import { scene, clamp, rr, rand, angDiff, terrainH } from "./engine.js";
import { peds, enterBrawl, leaveBrawl, knockDown, scare, KO_SPEED, GETUP } from "./people.js";
import { fistsLoaded, fistClip, fightPose } from "./fistClips.js";
import { blocked } from "./combat.js";
import * as sfx from "./sound.js";
import { fightKeys } from "./fightKeys.js";

const TAU = Math.PI * 2;
const smooth = (u) => u * u * (3 - 2 * u);
const wrapAng = (a) => a - TAU * Math.round(a / TAU);
const turn = (a, b, k) => a + angDiff(b, a) * Math.min(1, k);

// ---------------------------------------------------------------- player poses
// Joint values for the player rig (same conventions as main.js's poses):
//   aLx / aRx  shoulder swing (−π/2 = arm straight out in front, more = up)
//   aLz / aRz  arm raised out to the side (outward +, either side)
//   eL / eR    elbow (− folds the forearm forward / up)
//   hLx / hRx  hip (− = leg forward / up)     hLz / hRz  leg out to the side
//   kL / kR    knee bend   lean  body tips forward (+) / back (−)
//   twist      upper body turned right (+) / left (−)   roll  leans left (+)
//   y          body raised / lowered (m)   spin / flip / cart  whole-body
//              turns round the waist (vertical / forward / sideways axis)
const GUARD = {
  aLx: -0.75, aLz: 0.12, eL: -1.9, aRx: -0.62, aRz: 0.18, eR: -2.0,
  hLx: -0.32, hLz: 0.06, kL: 0.32, hRx: 0.24, hRz: 0.06, kR: 0.4,
  lean: 0.1, twist: 0.15, roll: 0, y: -0.06, spin: 0, flip: 0, cart: 0,
};
const J = Object.keys(GUARD);
const LEGS = new Set(["hLx", "hLz", "kL", "hRx", "hRz", "kR", "y"]);
const BLOCK = { ...GUARD, aLx: -1.0, aLz: 0.05, eL: -2.5, aRx: -0.95, aRz: 0.05, eR: -2.55, lean: 0.2, y: -0.12, kL: 0.45, kR: 0.5, twist: 0.05 };

// A move: duration (s), when in it the blow(s) land (0..1), damage, reach,
// how far it knocks them back, and keyframes [t, joints] (missing joints are
// the guard stance). heavy: a big blow (floors someone already hurt);
// floor: always floors; kick: hits lower; units: damage to a mission gunman.
function M(name, o) {
  const kf = o.kf.map(([t, q]) => [t, { ...GUARD, ...q }]);
  if (kf[0][0] > 0) kf.unshift([0, { ...GUARD }]);
  if (kf[kf.length - 1][0] < 1) kf.push([1, { ...GUARD }]);
  return { name, dur: 0.4, hits: [0.45], dmg: 12, reach: 1.3, units: 1, heavy: false, floor: false, kick: false, step: 0.2, push: 1.4, ...o, kf };
}
const H2 = (o) => [o, o];   // hold a pose across two keyframes

// Your bare-hand moves without the fighting animations (models/fists.bin
// missing, or no character model); with them it's FIST_MOVES, below.
const FISTS = {
  // the chain, in order
  moves: [
    M("Jab", { dur: 0.3, hits: [0.4], dmg: 11, kf: [[0.38, { aLx: -1.62, aLz: 0.05, eL: -0.05, twist: 0.45, lean: 0.16 }], [0.55, { aLx: -1.58, aLz: 0.05, eL: -0.12, twist: 0.42, lean: 0.15 }]] }),
    M("Cross", { dur: 0.34, hits: [0.42], dmg: 14, kf: [[0.4, { aRx: -1.62, aRz: 0.05, eR: -0.02, twist: -0.45, lean: 0.22, hRx: 0.42, kR: 0.55 }], [0.56, { aRx: -1.58, aRz: 0.05, eR: -0.1, twist: -0.42, lean: 0.2, hRx: 0.4, kR: 0.5 }]] }),
    M("Left hook", { dur: 0.38, hits: [0.5], dmg: 16, reach: 1.2, kf: [[0.24, { twist: -0.2, aLx: -1.25, aLz: 0.8, eL: -1.7 }], [0.5, { twist: 0.75, aLx: -1.45, aLz: 1.25, eL: -1.45, lean: 0.14 }], [0.62, { twist: 0.7, aLx: -1.4, aLz: 1.2, eL: -1.5, lean: 0.12 }]] }),
    M("Uppercut", { dur: 0.5, hits: [0.5], dmg: 24, units: 2, heavy: true, floor: true, push: 2.2, kf: [[0.3, { aRx: -0.25, aRz: 0.25, eR: -1.9, y: -0.2, lean: 0.3, twist: 0.15, kL: 0.65, kR: 0.7, hLx: -0.55, hRx: 0.0 }], [0.5, { aRx: -2.5, aRz: 0.1, eR: -1.35, y: 0.05, lean: -0.18, twist: -0.5 }], [0.66, { aRx: -2.45, aRz: 0.1, eR: -1.4, y: 0.03, lean: -0.15, twist: -0.45 }]] }),
  ],
  // the combo takedown, and the blow after a counter
  finisher: M("Haymaker", { dur: 0.62, hits: [0.52], dmg: 40, units: 4, heavy: true, floor: true, push: 3, step: 0.5, kf: [[0.3, { aRx: -0.9, aRz: 1.1, eR: -1.4, twist: 0.55, lean: -0.05, y: -0.05 }], [0.52, { aRx: -1.85, aRz: 0.55, eR: -0.35, twist: -0.75, lean: 0.3, hRx: 0.45, kR: 0.5 }], [0.7, { aRx: -1.5, aRz: 0.4, eR: -0.5, twist: -0.7, lean: 0.28, hRx: 0.4, kR: 0.5 }]] }),
  counter: M("Slip & cross", { dur: 0.5, hits: [0.55], dmg: 22, units: 2, heavy: true, push: 2.2, kf: [[0.25, { roll: 0.3, y: -0.16, twist: 0.4, lean: 0.2, kL: 0.6, kR: 0.6 }], [0.55, { aRx: -1.62, eR: 0, aRz: 0.05, twist: -0.5, lean: 0.22, roll: -0.05 }], [0.7, { aRx: -1.55, eR: -0.1, twist: -0.45, lean: 0.2 }]] }),
};
// someone floored at your feet: a hard blow (knocks them out if they're badly hurt)
const TAKEDOWN = M("Ground takedown", { dur: 0.6, hits: [0.55], dmg: 30, units: 4, heavy: true, reach: 1.8, step: 0.1, kf: [[0.3, { y: -0.3, lean: 0.55, kL: 1.0, kR: 1.1, hLx: -0.8, hRx: -0.2, aRx: -2.6, eR: -0.6, aLx: -0.5 }], [0.55, { y: -0.5, lean: 0.8, kL: 1.4, kR: 1.5, hLx: -1.0, hRx: -0.5, aRx: -0.6, eR: -0.1 }], [0.75, { y: -0.45, lean: 0.75, kL: 1.35, kR: 1.45, hLx: -0.95, hRx: -0.45, aRx: -0.7, eR: -0.15 }]] });
const SPECIAL_AT = 12;    // clean hits in a row for a combo takedown
const isFinisher = (def) => def === FISTS.finisher || !!def.finisher;
const STAM_MAX = 100;

// ---------------------------------------------------------------- your moves, animated
// Each is a clip in fistClips.js. speed: how much faster than recorded; stand:
// how far from them it lands best (m); body: it lands on the body, not the head;
// fp: roughly the same thing for the first-person arms (at the moment it lands).
const FIST_MOVES = {
  jab: { dmg: 11, speed: 1.7, stand: 0.95, push: 1.2, fp: { aLx: -1.62, aLz: 0.05, eL: -0.05, twist: 0.45, lean: 0.16 } },
  cross: { dmg: 14, speed: 1.5, stand: 0.95, push: 1.4, fp: { aRx: -1.62, aRz: 0.05, eR: -0.02, twist: -0.45, lean: 0.22 } },
  hook: { dmg: 16, speed: 1.65, stand: 0.95, push: 1.6, fp: { twist: 0.75, aLx: -1.45, aLz: 1.25, eL: -1.45, lean: 0.14 } },
  uppercut: { dmg: 20, speed: 1.75, stand: 1.32, units: 2, heavy: true, body: true, push: 1.8, fp: { aRx: -1.3, aRz: 0.1, eR: -0.9, twist: -0.5, lean: 0.2 } },
  kick: { dmg: 24, speed: 1.6, stand: 1.3, units: 2, heavy: true, kick: true, body: true, floor: true, push: 2.6, fp: { aLx: -0.9, aLz: 0.4, eL: -1.4, aRx: -0.4, aRz: 0.7, eR: -0.8, lean: -0.12 } },
  spin: { dmg: 40, speed: 1.5, stand: 1.15, units: 4, heavy: true, kick: true, floor: true, push: 3.2, finisher: true, fp: { aLx: -0.6, aLz: 0.9, eL: -0.9, aRx: -0.5, aRz: 0.9, eR: -0.8, lean: -0.2 } },
  knee: { dmg: 24, speed: 1.6, stand: 0.85, units: 2, heavy: true, kick: true, body: true, push: 2.2, fp: { aLx: -1.35, aLz: 0.1, eL: -1.0, aRx: -1.35, aRz: 0.1, eR: -1.0 } },
  fly: { dmg: 28, speed: 1.05, stand: 1.25, units: 3, heavy: true, kick: true, floor: true, push: 3.4, fp: { aLx: -1.2, aLz: 0.5, eL: -0.8, aRx: -0.6, aRz: 0.9, eR: -0.8, y: 0.3 } },
  stomp: { dmg: 30, speed: 1.6, stand: 0.95, units: 4, heavy: true, kick: true, push: 0.4, takedown: true, fp: { aLx: -0.8, aLz: 0.5, eL: -1.0, aRx: -0.8, aRz: 0.5, eR: -1.0, y: -0.15, lean: 0.2 } },
};
// a jab snaps the head straight back; the bigger ones turn it aside
const headClip = (blow) => (blow === "jab" && fistClip("hitHead2") ? "hitHead2" : "hitHead");
// the string you throw by just attacking: left and right in turn
const FIST_CHAINS = [["jab", "cross", "hook", "uppercut", "kick"], ["jab", "uppercut", "hook", "kick"]];
const FLY_FROM = 2.6, FLY_TO = 6; // (m) someone this far off: the flying kick
let fistsFor = null, fistDefs = {};
// The move for clip id (null: no such clip).
function fistDef(id) {
  const info = H.fistClips && H.fistClips();
  if (!info || !info[id]) return null;
  if (fistsFor !== info) {
    fistsFor = info;
    fistDefs = {};
  }
  if (fistDefs[id]) return fistDefs[id];
  const c = info[id], { speed, stand, fp, ...o } = FIST_MOVES[id], hit = c.hit;
  return (fistDefs[id] = M(id, {
    ...o,
    fist: id, from: 0, span: 1,
    info: id === "fly" ? { travel: true, travelAt: c.travelAt, hits: [hit] } : null,
    dur: c.dur / speed,
    hits: [hit],
    // (straight on into the next one while this arm or leg is still coming back)
    recover: hit + (c.back - hit) * 0.7,
    reach: stand / 0.75,
    step: 0.25,
    kf: [[hit * 0.55, { twist: -(fp.twist || 0) * 0.4 }], [hit, fp], [Math.min(0.95, hit + 0.1), fp], [Math.min(0.99, c.back), {}]],
  }));
}
const fistMove = (n) => {
  const chain = FIST_CHAINS[fistDef("cross") ? 0 : 1];
  return fistDef(chain[n % chain.length]);
};

// ---------------------------------------------------------------- the sword
// Its moves are the character model's clips (hero.js); H.blade() says how long
// each is, when its blows land and how far it carries you. They're played
// faster than recorded, from LEAD before the first blow (the wind-up before
// that is cut) until it's back in the stance; FOLLOW after the last blow you
// can go straight into the next move, or walk off. (Both in s of the clip.)
const SWORD_SPEED = 1.9, LEAD = 0.5, FOLLOW = 0.28;
const SWORD = {
  slash: { dmg: 30, units: 2, push: 1.6 },
  chop: { dmg: 36, units: 3, heavy: true, push: 2 },
  backhand: { dmg: 32, units: 2, push: 1.8 },
  spin: { dmg: 34, units: 3, heavy: true, push: 2.4 },
  lunge: { dmg: 24, units: 2, heavy: true, push: 1.2, speed: 1.6, finisher: true },
  leap: { dmg: 44, units: 4, heavy: true, floor: true, push: 3, speed: 1.5 },
};
const SWORD_CHAIN = ["slash", "chop", "backhand", "spin"];
// (a rough swing for the first-person arms; the model plays the real thing)
const swingKf = (h) => [
  [h * 0.55, { aRx: -2.7, aRz: 0.5, eR: -0.9, aLx: -1.0, eL: -1.4, twist: 0.45, lean: -0.05 }],
  [h, { aRx: -1.45, aRz: -0.1, eR: -0.1, aLx: -0.8, eL: -1.2, twist: -0.55, lean: 0.25 }],
  [Math.min(0.98, h + 0.15), { aRx: -1.2, aRz: -0.2, eR: -0.2, twist: -0.5, lean: 0.2 }],
];
let swordFor = null, swordDefs = {};
// The move for sword clip id (null: no such clip). `takedown`: the same blow,
// finishing someone who's down.
function swordDef(id, takedown = false) {
  const info = H.blade();
  if (!info || !info[id]) return null;
  if (swordFor !== info) {
    swordFor = info;
    swordDefs = {};
  }
  const key = id + (takedown ? "!" : "");
  if (swordDefs[key]) return swordDefs[key];
  const c = info[id], o = SWORD[id] || SWORD.slash, speed = o.speed ?? SWORD_SPEED;
  const first = c.hits[0], last = c.hits[c.hits.length - 1];
  // (the lunge and the leap keep their run-up: it carries you there)
  const from = Math.max(Math.min(0.2 / c.dur, first * 0.3), o.speed ? 0 : first - LEAD / c.dur), cut = Math.max(c.back, Math.min(1, last + 0.3 / c.dur)), span = cut - from;
  const hits = c.hits.map((h) => (h - from) / span);
  return (swordDefs[key] = M((takedown ? "Finishing " : "") + id, {
    ...o,
    clip: id, from, span, info: c,
    dur: (c.dur * span) / speed,
    hits,
    recover: Math.min(1, (last + FOLLOW / c.dur - from) / span),
    reach: clamp(c.reach + 0.45, 1.7, 3.2),
    step: 0,
    takedown,
    heavy: o.heavy || takedown,
    kf: swingKf(hits[0]),
  }));
}
// where in its clip a sword move is at time t (0..1)
const clipU = (a, t = a.t) => a.def.from + clamp(t / (a.def.dur * a.dm), 0, 1) * a.def.span;

// ---------------------------------------------------------------- foes
// Enemies who aren't people (villain.js), each an object with:
//   foe: true, x, y (feet), z, heading, label
//   alive()        can be hit
//   fighting()     squared up to you (the camera pulls back, you face them)
//   hit(def, ux, uz, how) → "blocked" | "hit" | "down"   (how: { counter, weak, sword })
//   threat()       null, or her wind-up: { left (s), red (dodge it), open (counter it now) }
//   countered()    your counter caught her wind-up
export const foes = [];

// ---------------------------------------------------------------- enemy attacks
// wind: telegraph time (the bolt shows; counter any time in it), stand: how
// close they step in, red: unblockable / uncounterable — dodge it.
// quick: a fast follow-up jab (combos, and hitting back after a block / slip)
// clip: the animation (fistClips.js) they do it with; body: it lands on yours.
const ATK = {
  jab: { name: "jab", pose: "jab", wind: 0.45, dmg: 9, range: 1.75, stand: 1.0, clip: "jab" },
  quick: { name: "quick", pose: "jab", wind: 0.4, dmg: 7, range: 1.75, stand: 1.0, clip: "cross" },
  cross: { name: "cross", pose: "jab", wind: 0.52, dmg: 12, range: 1.8, stand: 1.0, clip: "cross" },
  hay: { name: "hay", pose: "hay", wind: 0.66, dmg: 16, range: 1.85, stand: 1.0, heavy: true, clip: "hook" },
  upper: { name: "upper", pose: "hay", wind: 0.68, dmg: 15, range: 2.0, stand: 1.32, heavy: true, body: true, clip: "uppercut" },
  knee: { name: "knee", pose: "kick", wind: 0.6, dmg: 14, range: 1.6, stand: 0.9, heavy: true, body: true, clip: "knee" },
  spin: { name: "spin", pose: "kick", wind: 0.85, dmg: 19, range: 2.0, stand: 1.2, heavy: true, clip: "spin" },
  kick: { name: "kick", pose: "kick", wind: 0.58, dmg: 13, range: 2.1, stand: 1.35, heavy: true, body: true, clip: "kick" },
  rush: { name: "rush", pose: "rush", wind: 0.8, dmg: 22, range: 2.3, stand: 1.15, heavy: true, red: true, body: true, clip: "fly" },
};
// the counter window: the last part of a wind-up (never shorter than 0.25 s)
const counterWin = (A) => Math.max(0.25, A.wind * 0.4);
// ped arm poses [axL, axR, azL, azR] (+ax = forward / up, +az = outward)
const PG = [1.25, 1.35, -0.25, -0.25];

// ---------------------------------------------------------------- state
let H = null;              // hooks from main.js
let P = null;              // player position (V3, feet)
export const brawlers = []; // { p, state, t, ... }
const F = {
  seq: 0, lastEnd: -9, now: 0,
  combo: 0, comboT: 0, best: 0, special: 0,
  act: null, queued: null,
  vx: 0, vz: 0, kx: 0, kz: 0, face: null,
  blockHeld: false, blocking: false, invuln: 0,
  ready: 0, focus: null, ko: 0,
  guardW: 0, poseW: 0, viewW: 0, cam: 0, engaged: false, glidePh: 0,
  hitstop: 0, slowmo: 0, gcool: 0, lastTarget: null, threat: null, fightN: 0,
  stam: STAM_MAX, stamT: 0, blockAt: -9, flash: "", flashT: 0,
};
// stamina: n > 0 spends (and pauses the recovery a moment), n < 0 gives back
function spend(n) {
  F.stam = clamp(F.stam - n, 0, STAM_MAX);
  if (n > 0) F.stamT = 0.9;
}
function flash(text) {
  F.flash = text;
  F.flashT = 0.9;
}
const S = { ...GUARD };    // the sampled move / dodge / block pose
const V = { ...GUARD };    // what the arms show in first person

export function initMelee(hooks) {
  H = hooks;
  P = hooks.pos;
}

// ---------------------------------------------------------------- queries for main.js
export const meleeLocked = () => !!F.act;                         // a move is driving the body
export const meleeBlocking = () => F.blocking;
export const meleeEngaged = () => F.engaged;
export const meleeCam = () => F.cam;                              // 0..1, the camera pulls back in a fight
export const meleeVel = () => ({ x: F.vx, z: F.vz });             // root motion this frame (m/s)
export const meleeFacing = () => F.face;                          // null = leave facing alone
export const meleeEyeY = () => clamp(S.y * F.poseW, -0.5, 0.7);  // first person: crouches / jumps move the eyes
export function meleeView() {                                     // first-person arms (null = keep them down)
  return F.viewW > 0.05 || (F.guardW > 0.05 && F.engaged) ? V : null;
}
// The sword for the character model (hero.js): null unless it's the weapon.
// act: the clip of the move being made (u: how far into it), else the stance
// (0..1) — blocking, or ready.
const blade = { out: true, act: null, u: 0, stance: 0, block: false };
export function meleeBlade() {
  if (!H || !H.blade()) return null;
  const a = F.act, clip = a && a.kind === "move" && a.def.clip;
  blade.act = clip || null;
  blade.u = clip ? clipU(a) : 0;
  blade.stance = F.guardW;
  blade.block = F.blocking;
  return blade;
}
// The same for bare hands (null: the sword's out, or there are no clips).
const fistState = { act: null, u: 0, stance: 0, block: false, run: false };
export function meleeFist() {
  if (!H || H.blade() || !H.fistClips()) return null;
  const a = F.act;
  fistState.act = (a && ((a.kind === "move" && a.def.fist) || (a.kind === "hurt" && a.clip))) || null;
  fistState.u = !fistState.act ? 0 : a.kind === "move" ? clipU(a) : clamp((a.t * 1.5) / H.fistClips()[a.clip].dur, 0, 1);
  fistState.run = !!(a && a.kind === "glide"); // (stepping up to them)
  fistState.stance = F.guardW;
  fistState.block = F.blocking;
  return fistState;
}
// For the camera: whoever you're squared up to (null: nobody), and how much the
// last one going down should be made of (0..1).
export const meleeFocus = () => (F.engaged ? F.focus : null);
// how far back the camera wants to be: close for one, further for a crowd (m)
export const meleeRoom = () => {
  let n = 0;
  for (const b of brawlers) if (!b.timid && b.d < 8) n++;
  return (H && H.blade() ? 5.2 : 4.1) + 0.8 * clamp(n - 1, 0, 3);
};
export const meleeKO = () => clamp(F.ko, 0, 1);
// a blow landing (or taken): a nudge of the camera the way it went
const jolt = (ux, uz, k) => H.jolt && H.jolt(ux, uz, k);
// Hit-stop on every blow (the world freezes for a beat), slow motion on the
// last knockout of a fight.
export function meleeTimeScale(rdt) {
  let s = 1;
  if (F.hitstop > 0) { F.hitstop -= rdt; s = 0.12; }
  if (F.slowmo > 0) { F.slowmo -= rdt; s = Math.min(s, 0.28 + 0.72 * smooth(clamp(1 - F.slowmo / 0.9, 0, 1))); }
  return s;
}

// ---------------------------------------------------------------- input
export function meleeAttack() {
  if (!H || !H.canFight()) return false;
  const a = F.act;
  if (!a) { startAttack(); return true; }
  // freeflow: once the blow has landed you can go straight into the next
  if (a.kind === "move" && !a.whiff && a.done >= a.def.hits.length && a.t / (a.def.dur * a.dm) > recoverAt(a.def)) {
    endAct();
    startAttack();
    return true;
  }
  if (a.kind !== "hurt") F.queued = "attack";
  return true;
}
// Counter whoever is winding up on you; false = nobody to counter (block instead).
export function meleeCounter() {
  if (!H || !H.canFight()) return false;
  const b = counterable();
  if (!b || F.stam < 8) return false;          // too early (or too tired): it's just your guard going up
  if (F.act && F.act.kind === "move" && F.act.counter && F.act.done < F.act.def.hits.length) { F.queued = "counter"; return true; }
  if (F.act && F.act.kind === "hurt") return true;
  spend(8);
  doCounter(b);
  return true;
}
export function meleeBlock(held) {
  if (held && !F.blockHeld) F.blockAt = F.now;  // (raised just as a blow lands = a parry)
  F.blockHeld = held;
}
export function meleeWantsDodge() {
  return !!H && H.canFight() && H.onGround() && (F.engaged || (!!F.act && F.act.kind === "move")) && !(F.act && F.act.kind === "dodge");
}
export function meleeDodge() {
  const inp = H.input();
  let dx = inp.x, dz = inp.z, l = Math.hypot(dx, dz);
  const fa = H.facing();
  if (l < 0.1) { dx = -Math.sin(fa); dz = -Math.cos(fa); l = 1; }   // no direction: flip back out of it
  dx /= l; dz /= l;
  const fwd = dx * Math.sin(fa) + dz * Math.cos(fa), side = dx * Math.cos(fa) - dz * Math.sin(fa);
  const mode = Math.abs(side) > Math.abs(fwd) ? "side" : fwd > 0 ? "front" : "back";
  endAct();
  const tired = F.stam < 18;                    // out of breath: a stumbling half-step
  spend(18);
  F.act = tired
    ? { kind: "dodge", t: 0, dur: 0.35, dx, dz, mode: "side", sgn: side >= 0 ? 1 : -1, dist: 1.5, small: true }
    : { kind: "dodge", t: 0, dur: 0.5, dx, dz, mode, sgn: side >= 0 ? 1 : -1, dist: mode === "back" ? 3.2 : 3.8 };
  F.invuln = tired ? 0.12 : 0.3;
  F.queued = null;
  sfx.swish(!tired);
}

// ---------------------------------------------------------------- targets
const groundY = (p) => (p.foe ? p.y : p.yOff ?? terrainH(p.x, p.z));
function validTarget(p) {
  if (p && p.foe) return p.alive() && Math.abs(p.y - P.y) < 1.4;
  if (!p || p.dead || p.dormant || p.state === "away" || p.state === "down" || !p.root.isEnabled()) return false;
  return Math.abs(groundY(p) - P.y) < 1.4;
}
const EVERYONE = [peds, foes];
// Who a strike goes for: someone in the direction you're pushing (or facing /
// looking), near ones first, people already fighting you preferred.
function pickTarget(maxD) {
  const inp = H.input();
  let dx = inp.x, dz = inp.z;
  const il = Math.hypot(dx, dz);
  if (il > 0.1) { dx /= il; dz /= il; }
  else { const y = H.yaw(); dx = Math.sin(y); dz = Math.cos(y); }
  let best = null, bs = Infinity;
  for (const list of EVERYONE) for (const p of list) {
    const ox = p.x - P.x, oz = p.z - P.z;
    if (Math.abs(ox) > maxD || Math.abs(oz) > maxD || !validTarget(p)) continue;
    const d = Math.hypot(ox, oz);
    if (d > maxD) continue;
    const c = d > 0.01 ? (ox * dx + oz * dz) / d : 1;
    if (c < 0.25 && d > 1.6) continue;
    let s = d * (1.7 - c);
    if (p.foe) s *= 0.5;                        // (the one who's really fighting you)
    else if (p.__b) s *= p.__b.state === "floored" ? 0.85 : 0.6;
    if (s < bs) { bs = s; best = p; }
  }
  return best;
}
function inFront(r) {
  const f = H.facing(), fx = Math.sin(f), fz = Math.cos(f);
  let best = null, bd = r;
  for (const list of EVERYONE) for (const p of list) {
    const ox = p.x - P.x, oz = p.z - P.z;
    if (Math.abs(ox) > r || Math.abs(oz) > r || !validTarget(p)) continue;
    const d = Math.hypot(ox, oz);
    if (d > bd || (ox * fx + oz * fz) / (d || 1) < 0.35) continue;
    bd = d;
    best = p;
  }
  return best;
}
// whoever's winding up on you and readable now (a brawler, or a foe)
function counterable() {
  let best = null, bt = Infinity;
  for (const b of brawlers) {
    if (b.state !== "windup" || b.atk.red || b.d > 3.2) continue;
    const left = b.atk.wind - b.t;
    if (left > counterWin(b.atk)) continue;     // too early to read it
    if (left < bt) { bt = left; best = b; }
  }
  for (const f of foes) {
    const t = f.alive() && f.threat();
    if (!t || t.red || !t.open || Math.hypot(f.x - P.x, f.z - P.z) > 4) continue;
    if (t.left < bt) { bt = t.left; best = f; }
  }
  return best;
}

// ---------------------------------------------------------------- your moves
// when in a move you can flow into the next one (after the blow, and some recovery)
const recoverAt = (def) => def.recover ?? Math.max(def.hits[def.hits.length - 1] + 0.18, 0.8);
function startAttack() {
  const sword = !!H.blade();
  const animated = !sword && !!fistDef("jab");
  let tgt = pickTarget(sword ? 9 : animated ? FLY_TO : 4.5);
  const b = tgt && tgt.__b;
  let def = null;
  if (sword) {
    const d = tgt ? Math.hypot(tgt.x - P.x, tgt.z - P.z) : 0;
    if (b && b.state === "floored") def = swordDef("chop", true);
    else if (tgt && F.special >= SPECIAL_AT && (def = swordDef("lunge"))) F.special = 0;   // combo takedown
    else if (tgt && d > 4.2) def = swordDef("leap");                                         // too far for a step in: leap at them
    if (!def) {
      if (F.now - F.lastEnd > 1.2) F.seq = 0;
      for (let k = 0; k < SWORD_CHAIN.length && !def; k++) def = swordDef(SWORD_CHAIN[(F.seq + k) % SWORD_CHAIN.length]);
      def = def || swordDef("lunge") || swordDef("leap");
      F.seq++;
    }
    if (!def) return;
  } else if (animated) {
    let d = tgt ? Math.hypot(tgt.x - P.x, tgt.z - P.z) : 0;
    if (d > 4.5 && !b) { tgt = null; d = 0; }  // (someone just walking by over there)
    if (b && b.state === "floored") def = fistDef("stomp");
    else if (tgt && F.special >= SPECIAL_AT && (def = fistDef("spin"))) F.special = 0;       // combo takedown
    else if (tgt && d > FLY_FROM && F.stam > 25) def = fistDef("fly");                       // too far for a step in
    if (!def) {
      if (F.now - F.lastEnd > 0.9) F.seq = 0;
      def = fistMove(F.seq++);
    }
  } else if (b && b.state === "floored") def = TAKEDOWN;
  else if (tgt && F.special >= SPECIAL_AT) { def = FISTS.finisher; F.special = 0; }   // combo takedown
  else {
    if (F.now - F.lastEnd > 0.9) F.seq = 0;
    def = FISTS.moves[F.seq % FISTS.moves.length];
    F.seq++;
  }
  const cost = (isFinisher(def) ? 25 : def.heavy || def.kick ? 16 : 10) * (sword ? 0.5 : 1); // (the sword swings twice as often)
  const tired = F.stam < cost;                  // tired: slow and weak
  spend(cost);
  begin(def, tgt, null, tired);
}
const mkMove = (def, target, counter, tired) => ({ kind: "move", def, t: 0, target, done: 0, counter, swished: false, dm: tired ? (def.clip ? 1.25 : 1.6) : 1, weak: tired, whiff: false, tscale: travelScale(def, target) });
// A move that carries you (sword lunge / leap): stretched or shortened to
// bring the first blow to whoever it's aimed at.
function travelScale(def, tgt) {
  const c = def.info;
  if (!c || !c.travel || !tgt) return 1;
  const go = c.travelAt(c.hits[0]) - c.travelAt(def.from);
  if (go < 0.3) return 1;
  return clamp((Math.hypot(tgt.x - P.x, tgt.z - P.z) - def.reach * (def.fist ? 0.75 : 0.6)) / go, 0.35, def.fist ? 5 : 1.6);
}
function begin(def, tgt, counter, tired = false) {
  if (tgt && !(def.info && def.info.travel)) {
    const d = Math.hypot(tgt.x - P.x, tgt.z - P.z), stand = def.reach * 0.8;
    // a few steps away: step in first (a quick shuffle, not a flying leap)
    if (d - stand > 1.0) {
      F.act = { kind: "glide", t: 0, max: Math.min(0.55, (d - stand) / 8 + 0.08), def, target: tgt, counter, tired };
      return;
    }
  }
  F.act = mkMove(def, tgt, counter, tired);
}
function doCounter(b) {
  const who = b.foe ? b : b.p;
  if (b.foe) b.countered();
  else {
    b.state = "countered";
    b.t = 0;
  }
  endAct();
  F.queued = null;
  F.invuln = 0.65;
  sfx.blockHit(H.pan(who.x, who.z));
  begin((H.blade() && swordDef("chop")) || fistDef("knee") || FISTS.counter, who, b);
}
function endAct() {
  if (F.act && F.act.kind === "move") F.lastEnd = F.now;
  F.act = null;
}
function faceTo(ox, oz, dt, rate) {
  const f = H.facing();
  return f + angDiff(Math.atan2(ox, oz), f) * Math.min(1, dt * rate);
}
function stepAct(a, dt) {
  if (a.kind === "glide") {
    a.t += dt;
    F.glidePh += dt * 16;
    const p = a.target;
    if (!validTarget(p)) { F.act = mkMove(a.def, null, null, a.tired); return; }
    const ox = p.x - P.x, oz = p.z - P.z, d = Math.hypot(ox, oz) || 0.01;
    const left = d - a.def.reach * 0.8, sp = 8;
    if (left <= sp * dt || a.t >= a.max) {
      const v = Math.max(0, Math.min(sp, left / dt));
      F.vx = (ox / d) * v;
      F.vz = (oz / d) * v;
      F.act = mkMove(a.def, p, a.counter, a.tired);
    } else {
      F.vx = (ox / d) * sp;
      F.vz = (oz / d) * sp;
    }
    F.face = faceTo(ox, oz, dt, 20);
    return;
  }
  if (a.kind === "move") {
    const def = a.def, dur = def.dur * a.dm;
    a.t += dt;
    const u = a.t / dur;
    const lastHit = def.hits[def.hits.length - 1];
    if (def.info && def.info.travel) {
      // the clip carries you (stretched to reach them; never into / through them)
      const c = def.info, f = H.facing(), p = a.target;
      let v = ((c.travelAt(clipU(a)) - c.travelAt(clipU(a, a.t - dt))) / dt) * a.tscale;
      if (p && validTarget(p)) {
        const ox = p.x - P.x, oz = p.z - P.z, d = Math.hypot(ox, oz) || 0.01;
        if (a.done < def.hits.length) F.face = faceTo(ox, oz, dt, a.done ? 6 : 14);
        if (d < Math.max(0.9, def.reach * (def.fist ? 0.7 : 0.5))) v = Math.min(v, 0);
      }
      if (def.fist && a.done) v = Math.min(v, 1.2); // (it's landed: come down there)
      F.vx = Math.sin(f) * v;
      F.vz = Math.cos(f) * v;
    } else if (a.target && a.done < def.hits.length && validTarget(a.target)) {
      // close the last bit of distance by the time the blow lands; never overlap them
      const p = a.target, ox = p.x - P.x, oz = p.z - P.z, d = Math.hypot(ox, oz) || 0.01;
      const stand = def.reach * 0.75, rem = Math.max(dt, def.hits[a.done] * dur - a.t + dt);
      if (d > stand) {
        const v = Math.min(6, (d - stand) / rem);
        F.vx = (ox / d) * v;
        F.vz = (oz / d) * v;
      } else if (d < 0.7) {
        F.vx = (-ox / d) * 2;
        F.vz = (-oz / d) * 2;
      }
      F.face = faceTo(ox, oz, dt, 22);
    } else if (u < lastHit) {
      const f = H.facing(), v = def.step / Math.max(0.05, def.hits[0] * dur);
      F.vx = Math.sin(f) * v;
      F.vz = Math.cos(f) * v;
    }
    if (!a.swished && u >= def.hits[0] - 0.2) {
      a.swished = true;
      sfx.swish(def.heavy || def.kick);
    }
    while (a.done < def.hits.length && u >= def.hits[a.done]) {
      resolveHit(a);
      a.done++;
      if (F.act !== a) return;      // blocked: your fist bounced off (that reaction takes over)
    }
    // (a sword move's slow return to the stance: walking off cuts it short)
    if ((def.clip || def.fist) && a.done >= def.hits.length && u >= recoverAt(def)) {
      const i = H.input();
      if (Math.hypot(i.x, i.z) > 0.1) { endAct(); return; }
    }
    // a whiffed / blocked swing leaves you open a little longer
    // (not the sword: a miss flows on nearly as fast)
    const end = !a.whiff ? 1 : def.clip ? Math.min(1, recoverAt(def) + 0.1) : 1.3;
    if (F.queued && u >= (a.whiff ? end : recoverAt(def))) {
      const q = F.queued;
      F.queued = null;
      endAct();
      if (q === "attack") startAttack();
      else { const b = counterable(); if (b && F.stam >= 8) { spend(8); doCounter(b); } }
      return;
    }
    if (u >= end) endAct();
    return;
  }
  if (a.kind === "dodge") {
    a.t += dt;
    const u = Math.min(1, a.t / a.dur), sp = (a.dist / a.dur) * 2 * (1 - u);
    F.vx = a.dx * sp;
    F.vz = a.dz * sp;
    if (u >= 1) {
      F.act = null;
      if (F.queued === "attack") { F.queued = null; startAttack(); }
    }
    return;
  }
  if (a.kind === "hurt") {
    a.t += dt;
    const u = Math.min(1, a.t / a.dur), sp = (a.light ? 1.2 : 3.2) * (1 - u);
    F.vx = a.ux * sp;
    F.vz = a.uz * sp;
    if (u >= 1) F.act = null;
  }
}
function resolveHit(a) {
  const def = a.def;
  let p = a.target;
  const cp = a.counter && (a.counter.foe ? a.counter : a.counter.p);
  if (cp && validTarget(cp)) p = cp;                                   // counters always connect
  else if (!validTarget(p) || Math.hypot(p.x - P.x, p.z - P.z) > def.reach + 0.7) p = inFront(def.reach + 0.3);
  if (!p) { a.whiff = true; return; }                                  // a whiff (the swish already played)
  const ox = p.x - P.x, oz = p.z - P.z, d = Math.hypot(ox, oz) || 0.01;
  if (!a.counter && d > def.reach + 0.7) { a.whiff = true; return; }
  // the low spin catches everyone round you
  if (def.clip === "spin") {
    for (const q of peds) {
      if (q === p || Math.abs(q.x - P.x) > def.reach || Math.abs(q.z - P.z) > def.reach || !validTarget(q)) continue;
      const qd = Math.hypot(q.x - P.x, q.z - P.z) || 0.01;
      if (qd < def.reach) landHit(q, def, (q.x - P.x) / qd, (q.z - P.z) / qd, false, a.weak);
    }
  }
  if (p.foe) { hitFoe(p, def, a, ox / d, oz / d); return; }
  // they see it coming: blocked or slipped
  if (p.__b && !a.counter && defend(p.__b, def, a, ox / d, oz / d)) return;
  landHit(p, def, ox / d, oz / d, !!a.counter, a.weak);
}
// A blow at a foe: she decides whether it gets through.
function hitFoe(p, def, a, ux, uz) {
  const how = p.hit(def, ux, uz, { counter: !!a.counter, weak: a.weak, sword: !!def.clip });
  const pan = H.pan(p.x, p.z), heavy = def.heavy || !!a.counter;
  F.lastTarget = p;
  if (how === "blocked") {
    sfx.blockHit(pan);
    H.spark(p.x - ux * 0.45, p.y + 1.35, p.z - uz * 0.45, 0.22, 0.07);
    F.hitstop = 0.05;
    a.whiff = true;
    F.combo = 0;
    F.special = 0;
    flash("BLOCKED");
    if (!heavy) {
      // your blow bounces off her blade: a moment off balance
      endAct();
      F.act = { kind: "hurt", t: 0, dur: 0.3, side: rand() < 0.5 ? -1 : 1, ux: -ux * 0.6, uz: -uz * 0.6, light: true };
      spend(6);
    }
    return;
  }
  F.combo++;
  F.comboT = 2.8;
  F.best = Math.max(F.best, F.combo);
  if (!isFinisher(def)) F.special++;
  H.spark(p.x - ux * 0.25, p.y + (def.kick ? 1.1 : 1.4), p.z - uz * 0.25, heavy ? 0.36 : 0.24, heavy ? 0.12 : 0.08);
  H.shake(heavy ? 0.2 : 0.1);
  F.hitstop = heavy ? 0.085 : 0.05;
  jolt(ux, uz, heavy ? 1 : 0.45);
  if (how === "down") {
    sfx.knockout(pan);
    H.shake(0.3);
    F.slowmo = 0.9;
  } else sfx.impact(heavy, pan);
}
// A brawler squared up and facing you may block (arms up, a little gets
// through; heavy blows wear the guard down until it breaks) or slip a punch
// (a step back / aside — and then they come straight back at you).
function defend(b, def, a, ux, uz) {
  const p = b.p, st = b.state;
  if (st !== "circle" && st !== "recover" && st !== "cover") return false;
  if (-ux * Math.sin(p.heading) - uz * Math.cos(p.heading) < 0.4) return false;   // not looking at you
  const heavy = def.heavy || def.kick, r = rand();
  let act = null;
  // (slow, tired swings are easy to read; bare arms can't block a sword, only get out of its way)
  if (def.clip) {
    if (!heavy && st !== "cover" && r < b.skill * 0.35 + (a.weak ? 0.3 : 0)) act = "slip";
  } else if (st === "cover") act = "block";
  else if (r < b.skill * 0.5 + (a.weak ? 0.3 : 0)) act = "block";
  else if (!heavy && r < b.skill * 0.75 + (a.weak ? 0.3 : 0)) act = "slip";
  if (!act) return false;
  const pan = H.pan(p.x, p.z);
  F.lastTarget = p;
  if (act === "slip") {
    b.state = "slip";
    b.t = 0;
    b.side = rand() < 0.5 ? -1 : 1;
    b.vx = ux * 2.2 - uz * b.side * 1.6;
    b.vz = uz * 2.2 + ux * b.side * 1.6;
    a.whiff = true;
    F.combo = 0;
    F.special = 0;
    sfx.swish(false, pan);
    flash("SLIPPED");
    return true;
  }
  if (p.hp === undefined) p.hp = b.max;
  p.hp -= def.dmg * (heavy ? 0.35 : 0.1) * (a.weak ? 0.5 : 1);    // a little gets through
  sfx.blockHit(pan);
  H.spark(p.x - ux * 0.3, groundY(p) + 1.5, p.z - uz * 0.3, 0.16, 0.06);
  F.hitstop = 0.03;
  F.special = 0;
  if (p.hp <= 0) { knockOut(p, ux, uz); return true; }
  if (heavy && --b.guard <= 0) {
    // smashed through the guard: they reel
    b.guard = b.guardMax;
    b.state = "hurt";
    b.t = 0;
    b.dur = 0.65;
    b.vx = ux * 1.4;
    b.vz = uz * 1.4;
    b.snap = 0;
    b.stag = 0;
    flash("GUARD BROKEN");
    return true;
  }
  // (already covered up: they stay behind the guard until it's time to hit back)
  if (st !== "cover") {
    b.state = "cover";
    b.t = 0;
    b.dur = 0.5;
  }
  b.riposte = true;
  a.whiff = true;
  F.combo = 0;
  if (!heavy) {
    // your fist bounces off their arms: a moment off balance
    endAct();
    F.act = { kind: "hurt", t: 0, dur: 0.28, side: rand() < 0.5 ? -1 : 1, ux: -ux * 0.5, uz: -uz * 0.5, light: true };
    spend(6);
  }
  flash("BLOCKED");
  return true;
}
function landHit(p, def, ux, uz, counter, weak) {
  const b0 = p.__b, max = b0 ? b0.max : maxHp(p);
  if (p.hp === undefined) p.hp = maxHp(p);
  // takedowns only finish someone who's already in a bad way
  const takedown = def === TAKEDOWN || def.takedown;
  const ko = (takedown && p.hp <= max * 0.3) || (isFinisher(def) && p.hp <= max * 0.4);
  const heavy = def.heavy || counter || ko;
  F.combo++;
  F.comboT = 2.8;
  F.best = Math.max(F.best, F.combo);
  if (!takedown && !ko) F.special++;
  F.lastTarget = p;
  const y = groundY(p) + (def.kick ? 1.15 : 1.45);
  H.spark(p.x - ux * 0.22, y, p.z - uz * 0.22, heavy ? 0.36 : 0.24, heavy ? 0.12 : 0.08);
  H.shake(heavy ? 0.2 : 0.09);
  F.hitstop = heavy ? 0.095 : 0.05;
  jolt(ux, uz, heavy ? 1 : 0.45);
  const pan = H.pan(p.x, p.z);
  // a mission gunman: their own health (a few punches, or one takedown)
  if (p.goon) {
    H.hitGoon(p, ko ? 4 : weak ? 1 : def.units, ux, uz, def.kick || heavy ? "kick" : "punch");
    sfx.impact(heavy, pan);
    return;
  }
  if (H.onAssault) H.onAssault(p); // (a passer-by: that's a crime — police.js)
  p.hp -= ko ? 9999 : def.dmg * (weak ? 0.35 : 1);
  // story characters / mission targets: they get hurt and knocked out, but don't brawl
  if (p.char || p.scripted) {
    if (p.hp <= 0) knockOut(p, ux, uz);
    else {
      sfx.impact(heavy, pan);
      p.state = "annoyed";
      p.timer = 1.2;
    }
    return;
  }
  const b = engage(p, true);
  if (p.hp <= 0) { knockOut(p, ux, uz); return; }
  sfx.impact(heavy, pan);
  // hit while down and not finished: they scramble back up
  if (b.state === "floored") { b.state = "rise"; b.t = 0; return; }
  const floor = (def.floor && p.hp < b.max * 0.35) || (heavy && p.hp < b.max * 0.2);
  // POISE: a blow rocks them (head snaps back) but they keep fighting — even
  // keep swinging — until enough lands in quick succession to stagger them.
  // Kicks / heavy blows / counters break it much faster.
  if (!floor && b.state !== "hurt" && b.state !== "cover") {
    const light = !def.heavy && !def.kick && !counter;
    b.poise -= def.dmg * (light ? 1 : 2.4);
    b.poiseT = 0.7;
    if (b.poise > 0) {
      b.flinch = 0;                    // (between swings, it shows)
      b.hitClip = def.body ? "hitBody" : headClip(def.fist);
      p.nod = -0.35;
      p.look = (rand() - 0.5) * 0.7;
      return;
    }
    b.poise = b.poiseMax;
  }
  if (floor) {
    b.state = "floored";
    b.t = 0;
    b.vx = ux * def.push * 1.3;
    b.vz = uz * def.push * 1.3;
  } else {
    b.state = "hurt";
    b.t = 0;
    b.dur = heavy ? 0.6 : 0.3 + rand() * 0.1;
    b.hitClip = def.body ? "hitBody" : headClip(def.fist);
    b.vx = ux * def.push;
    b.vz = uz * def.push;
    // which way the head snaps: from the side the blow came from
    b.snap = (def.kf.some((k) => k[1].twist < 0) ? 1 : -1) * (0.5 + rand() * 0.4);
    // pile on and they cover up (then hit back) — no stun-locking anyone
    b.stag = (b.stagT > 0 ? b.stag : 0) + 1;
    b.stagT = 1.8;
    if (!counter && b.stag >= (b.skill > 0.6 ? 2 : 3)) b.coverNext = true;
  }
  b.cool = Math.max(b.cool, 0.3);
  b.poise = b.poiseMax;
}
function knockOut(p, ux, uz) {
  const pan = H.pan(p.x, p.z);
  if (p.__b) dropBrawler(p.__b, null);
  const f = p.fight, lying = f && ((f.id === "ko" && f.u > 0.5) || (f.id === "getup" && f.u < 0.5)) ? 9 : 0; // (already down)
  p.ko = true;                     // (no death cry: they're out cold, not dead)
  knockDown(p, ux * 5, uz * 5);
  p.ko = false;
  if (p.state === "down") p.koT = lying;
  if (p.state === "down" && !p.dead) p.timer = rr(12, 18);
  p.hp = undefined;                // back to full when they come round
  sfx.knockout(pan);
  H.shake(0.3);
  F.hitstop = 0.12;
  scare(p.x, p.z, 12);             // onlookers back off (the curious ones film it)
  const left = brawlers.some((b) => b.d < 15 && !b.timid);
  if (!left && (F.fightN >= 2 || F.combo >= 5)) { F.slowmo = 0.9; F.ko = 1.6; }       // the last one down: slow motion
}
const maxHp = (p) => (p.persona.elderly ? 50 : 95 + p.persona.brave * 85);

// ---------------------------------------------------------------- brawlers
function engage(p, provoked) {
  if (p.__b) return p.__b;
  enterBrawl(p);
  const timid = p.persona.elderly || p.persona.brave < 0.3;
  if (p.hp === undefined) p.hp = maxHp(p);
  // skill: how well they read you (blocks, slips, combos, how often they swing);
  const brave = p.persona.brave, skill = clamp(0.2 + brave * 0.6 + rand() * 0.25, 0, 1);
  const guardMax = 2 + Math.round(skill * 2);
  const b = {
    p, state: "circle", t: 0, dur: 0, max: maxHp(p), cool: rr(0.5, 1.2), side: rand() < 0.5 ? -1 : 1,
    flipT: rr(1.5, 3), ring: rr(1.8, 2.5), vx: 0, vz: 0, d: 99, timid, atk: null, snap: 0, away: 0, marker: null,
    skill, guard: guardMax, guardMax,
    // poise: how much punishment they take before a blow staggers them (comes back fast)
    poiseMax: 14 + skill * 22 + (brave > 0.8 ? 12 : 0), poise: 0, poiseT: 0,
    stag: 0, stagT: 0, coverNext: false, riposte: false,
  };
  b.poise = b.poiseMax;
  p.__b = b;
  brawlers.push(b);
  if (provoked && !timid) rally(p);
  return b;
}
// Someone picks a fight with you (a job's troublemaker); calm(p): they break off
export function provoke(p) {
  const b = engage(p, false);
  b.cool = rr(0.4, 1.4);
  return b;
}
export function calm(p, how = "flee") {
  if (p.__b) dropBrawler(p.__b, how);
}
// friends, and anyone else tough nearby, wade in
function rally(p) {
  let n = 0;
  for (const o of peds) {
    if (brawlers.length >= 5 || n >= 2) break;
    if (o === p || o.__b || o.goon || o.char || o.scripted || o.dormant || o.dead || o.persona.elderly) continue;
    if (o.state === "down" || o.state === "away" || o.state === "flee" || o.state === "cower") continue;
    if (Math.abs(o.x - p.x) > 10 || Math.abs(o.z - p.z) > 10 || Math.hypot(o.x - p.x, o.z - p.z) > 10) continue;
    const friend = o.leader === p || p.leader === o;
    if (!(friend && o.persona.brave > 0.3) && o.persona.brave < 0.8) continue;
    engage(o, false).cool = rr(1.2, 2.8);
    n++;
  }
}
// straight back at you after covering up / slipping a punch
function startRiposte(b) {
  b.t = 0;
  if (b.riposte && b.d < 3.5 && !H.dead()) {
    b.riposte = false;
    b.atk = rand() < 0.6 ? ATK.quick : ATK.hay;
    b.fresh = true;
    b.state = "windup";
    return;
  }
  b.riposte = false;
  b.state = "circle";
  b.cool = rr(0.3, 0.9);
}
function dropBrawler(b, how) {
  const i = brawlers.indexOf(b);
  if (i >= 0) brawlers.splice(i, 1);
  if (b.marker) { b.marker.setEnabled(false); markerPool.push(b.marker); b.marker = null; }
  b.p.__b = null;
  if (how) leaveBrawl(b.p, how, P.x, P.z);
}
function pickAttack(p) {
  const r = rand(), { brave } = p.persona;
  if (brave > 0.8 && r < 0.2) return ATK.rush;
  if (!fistsLoaded()) return r < 0.4 ? ATK.jab : r < 0.74 ? ATK.hay : ATK.kick;
  if (brave > 0.65 && r > 0.94) return ATK.spin;
  return r < 0.27 ? ATK.jab : r < 0.42 ? ATK.cross : r < 0.56 ? ATK.hay : r < 0.7 ? ATK.upper : r < 0.86 ? ATK.kick : ATK.knee;
}
// set a brawling ped's pose (people.js eases the arms toward these)
function pose(p, arms, lean = 0.08, twist = 0, kick = 0, lift = 0, roll = 0, crouch = 0) {
  p.bArms = arms;
  p.bLean = lean;
  p.bTwist = twist;
  p.bKick = kick;
  p.bLift = lift;
  p.bRoll = roll;
  p.bCrouch = crouch;
}
// The same, with the fighting animations: what they're doing, as a clip and how
// far into it. (b.fu: into the blow they're throwing.)
const RUN_UP = 0.42;                  // the flying kick leaves the ground this long before it lands (s)
function animate(b, dt) {
  const p = b.p;
  const stance = (lean = 0, roll = 0) => fightPose(p, "stance", (F.now / 2.2 + b.ring * 5) % 1, false, lean, roll);
  if (b.flinch !== undefined) b.flinch += dt;
  switch (b.state) {
    case "cover":
      fightPose(p, "block", 0.5 + 0.3 * Math.sin(F.now * 3));
      return;
    case "slip": {
      const s = Math.sin(Math.PI * clamp(b.t / 0.35, 0, 1));
      stance(-0.28 * s, b.side * 0.25 * s);
      return;
    }
    case "windup": case "countered": {
      const { clip, wind } = b.atk, { hit } = fistClip(clip);
      if (b.state === "windup") {
        // slow at first (so it can be read), then all at once
        let k = clamp(b.t / wind, 0, 1);
        if (clip === "fly") {
          if (wind - b.t > RUN_UP) { p.fight = p.bLegs = null; pose(p, [0.9, 0.7, 0.2, 0.2], 0.25); return; } // (running at you)
          k = 1 - (wind - b.t) / RUN_UP;
        } else k = 0.55 * k + 0.45 * k * k * k;
        b.fu = hit * k;
        fightPose(p, clip, b.fu, b.fresh);
        b.fresh = false;
      } else fightPose(p, clip, Math.min(b.fu || 0, hit * 0.8));
      return;
    }
    case "strike": case "recover": {
      const { clip } = b.atk;
      b.fu += (dt * 1.35) / fistClip(clip).dur;
      if (b.fu < 1) fightPose(p, clip, b.fu);
      else stance();
      return;
    }
    case "hurt": {
      const c = fistClip(b.hitClip || "hitHead");
      fightPose(p, c.id, 0.04 + (b.t * 1.45) / c.dur, b.t <= dt);
      return;
    }
    case "floored":
      fightPose(p, "ko", (b.t * KO_SPEED) / fistClip("ko").dur);
      return;
    case "rise":
      fightPose(p, "getup", b.t / GETUP);
      return;
    default:
      // (rocked, but still on their feet)
      if (b.flinch < 0.4) {
        const c = fistClip(b.hitClip);
        fightPose(p, c.id, 0.04 + (b.flinch * 1.5) / c.dur, b.flinch <= dt);
      } else stance();
  }
}
const mixA = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k, a[3] + (b[3] - a[3]) * k];
function windPose(b, u) {
  const A = b.atk, p = b.p, k = smooth(clamp(u, 0, 1));
  if (A.pose === "jab") pose(p, mixA(PG, [1.15, 1.0, -0.2, 0.1], k), 0.08 - 0.12 * k, -0.25 * k);
  else if (A.pose === "hay") pose(p, mixA(PG, [1.1, -0.35, -0.2, 0.95], k), 0.08 - 0.2 * k, 0.6 * k);
  else if (A.pose === "kick") pose(p, PG, 0.08 - 0.22 * k, 0, 0.7 * k);
  else pose(p, mixA(PG, [0.7, 0.7, 0.7, 0.7], k), 0.08 + 0.3 * k, 0, 0, 0, 0, 0.35 * k);   // rush: crouched to charge
}
function strikePose(b) {
  const A = b.atk, p = b.p;
  if (A.pose === "jab") pose(p, [1.7, 1.1, -0.05, -0.2], 0.25, 0.35);
  else if (A.pose === "hay") pose(p, [0.8, 1.65, -0.25, -0.1], 0.32, -0.55);
  else if (A.pose === "kick") pose(p, PG, -0.3, 0, 1.5);
  else pose(p, [1.5, 1.5, 0.3, 0.3], 0.55);
}
function enemyStrike(b, d, ux, uz) {
  const A = b.atk, p = b.p, pan = H.pan(p.x, p.z);
  sfx.swish(!!A.heavy, pan);
  const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
  if (d > A.range || ux * fx + uz * fz < 0.3 || Math.abs(P.y - groundY(p)) > 1.2 || H.dead() || !H.canFight()) return;
  if (strikePlayer(A, ux, uz, pan) === "parried") {
    // PARRY: guard up just in time — they're thrown off balance
    b.state = "hurt";
    b.t = 0;
    b.dur = 0.85;
    b.vx = -ux * 1.2;
    b.vz = -uz * 1.2;
    b.snap = 0;
  }
}
// A blow A ({ dmg, heavy, red }) landing on you, from direction (ux, uz) (the
// way it pushes you). Your dodge, guard and parry decide what it does:
// "dodged" | "parried" | "blocked" | "hit" (the attacker reacts to a parry).
export function strikePlayer(A, ux, uz, pan = 0) {
  if (!H || H.dead()) return "dodged";
  if (!H.canFight()) {                                        // (swimming, mid-air ...: no guard, no reaction)
    sfx.impact(!!A.heavy, pan);
    H.hurtPlayer(A.dmg * (0.85 + rand() * 0.3), ux, uz);
    return "hit";
  }
  if (F.invuln > 0) return "dodged";                          // dodged / mid-counter
  let mult = 1;
  if (F.blocking && !A.red) {
    const pf = H.facing();
    if (-ux * Math.sin(pf) - uz * Math.cos(pf) > 0.2) {        // facing them: the guard takes it
      if (F.now - F.blockAt < 0.22) {
        sfx.blockHit(pan);
        H.shake(0.1);
        F.hitstop = 0.08;
        spend(-10);
        flash("PARRY");
        return "parried";
      }
      const cost = A.dmg * 1.8;
      if (F.stam >= cost) {
        spend(cost);
        sfx.blockHit(pan);
        H.shake(0.07);
        F.kx += ux * 1.6;
        F.kz += uz * 1.6;
        if (A.heavy) H.hurtPlayer(A.dmg * 0.2, ux, uz);         // a big one still hurts through the arms
        flash("BLOCKED");
        return "blocked";
      }
      // too tired to hold it: the guard caves in
      spend(STAM_MAX);
      mult = 0.6;
      flash("GUARD BROKEN");
    }
  }
  sfx.impact(!!A.heavy, pan);
  jolt(ux, uz, A.heavy ? 1.3 : 0.8);
  F.hitstop = A.heavy ? 0.07 : 0.04;
  H.hurtPlayer(A.dmg * mult * (0.85 + rand() * 0.3), ux, uz);
  endAct();
  const dur = A.red ? 0.95 : A.heavy ? 0.62 : 0.5, kb = A.red ? 2.2 : A.heavy ? 1.3 : 1;
  F.act = { kind: "hurt", t: 0, dur, side: rand() < 0.5 ? -1 : 1, ux: ux * kb, uz: uz * kb, clip: A.body ? "hitBody" : headClip(A.clip) };
  F.queued = null;
  F.combo = 0;
  F.special = 0;
  return "hit";
}
function updateBrawlers(dt, can) {
  let attacking = 0;
  for (const b of brawlers) if (b.state === "windup" || b.state === "strike") attacking++;
  F.gcool -= dt;
  F.threat = null;
  for (let i = brawlers.length - 1; i >= 0; i--) {
    const b = brawlers[i], p = b.p;
    if (!p.brawl || p.state === "down" || p.dead || p.state === "away") { dropBrawler(b, null); continue; }
    const ox = P.x - p.x, oz = P.z - p.z, d = Math.hypot(ox, oz) || 0.01, ux = ox / d, uz = oz / d;
    b.d = d;
    const reachable = can && Math.abs(P.y - groundY(p)) < 2.5;
    // lost you: drove off, swung away, went down, ran for it
    b.away = reachable && d < 16 ? 0 : b.away + dt;
    if (b.away > (H.dead() ? 1.5 : 5) || d > 45) { dropBrawler(b, b.timid ? "flee" : "annoyed"); continue; }
    b.t += dt;
    if (b.stagT > 0) b.stagT -= dt;
    if (b.poiseT > 0) b.poiseT -= dt;
    else b.poise = Math.min(b.poiseMax, b.poise + dt * 40);
    let mvx = 0, mvz = 0;
    const faceMe = (rate = 10) => { p.heading = turn(p.heading, Math.atan2(ox, oz), dt * rate); };
    let lookT = 0, nodT = 0;
    switch (b.state) {
      case "circle": {
        if (b.timid) { dropBrawler(b, "flee"); continue; }
        faceMe();
        b.flipT -= dt;
        if (b.flipT <= 0) { b.side = -b.side; b.flipT = rr(1.4, 3.2); }
        // hold a ring round you (further out while others are swinging), strafing
        const radial = d - (b.ring + (attacking >= 2 ? 0.9 : 0));
        const rs = clamp(radial * 2, -1.8, d > 6 ? 4.2 : 2.4);
        mvx = ux * rs - uz * b.side * 1.1;
        mvz = uz * rs + ux * b.side * 1.1;
        for (const o of brawlers) {
          if (o === b) continue;
          const sx = p.x - o.p.x, sz = p.z - o.p.z, sd = Math.hypot(sx, sz);
          if (sd < 1.4 && sd > 0.01) { mvx += (sx / sd) * (1.4 - sd) * 3; mvz += (sz / sd) * (1.4 - sd) * 3; }
        }
        if (b.fu !== undefined && b.fu < 1 && fistsLoaded()) b.fu = 1;
        const bounce = Math.sin(F.now * 7 + i) * 0.06;
        pose(p, [PG[0] + bounce, PG[1] - bounce, PG[2], PG[3]], 0.1);
        b.cool -= dt;
        if (reachable && !H.dead() && b.cool <= 0 && F.gcool <= 0 && attacking < 2 && d < 4.2) {
          b.atk = pickAttack(p);
          b.fresh = true;
          b.state = "windup";
          b.t = 0;
          attacking++;
          F.gcool = rr(0.2, 0.55);
        }
        break;
      }
      case "cover": {            // arms up round the head, waiting for a gap
        faceMe(12);
        pose(p, [1.95, 1.95, -0.5, -0.5], 0.18, 0, 0, 0, 0, 0.12);
        if (b.t >= b.dur) startRiposte(b);
        break;
      }
      case "slip": {             // ducked / stepped out of the way
        const u = clamp(b.t / 0.35, 0, 1), k = 1 - u;
        faceMe(12);
        mvx = b.vx * k * 2;
        mvz = b.vz * k * 2;
        pose(p, PG, -0.25 * Math.sin(Math.PI * u), b.side * 0.4 * k, 0, 0, b.side * 0.25 * Math.sin(Math.PI * u), 0.25 * Math.sin(Math.PI * u));
        if (b.t >= 0.35) startRiposte(b);
        break;
      }
      case "windup": {
        const A = b.atk;
        faceMe(A.red ? 4 : 10);
        if (d > A.stand) {
          const v = Math.min(A.red ? 8 : 5.5, (d - A.stand) / Math.max(0.05, A.wind - b.t));
          mvx = ux * v;
          mvz = uz * v;
        }
        windPose(b, b.t / A.wind);
        if (!F.threat || A.wind - b.t < F.threat.left) F.threat = { red: !!A.red, left: A.wind - b.t, open: A.wind - b.t <= counterWin(A) && d < 3.2 };
        if (b.t >= A.wind) {
          b.state = "strike";
          b.t = 0;
          strikePose(b);
          enemyStrike(b, d, ux, uz);
        }
        break;
      }
      case "strike":
        if (b.t >= 0.24) {
          // the good ones put combinations together
          if (reachable && b.atk !== ATK.rush && b.atk !== ATK.quick && rand() < b.skill * 0.45) {
            b.atk = ATK.quick;
            b.fresh = true;
            b.state = "windup";
          } else b.state = "recover";
          b.t = 0;
        }
        break;
      case "recover":
        faceMe(6);
        mvx = -ux * 0.9;
        mvz = -uz * 0.9;
        pose(p, mixA([0.9, 0.9, 0.1, 0.1], PG, clamp(b.t / 0.5, 0, 1)), 0.05);
        if (b.t > (fistsLoaded() ? 0.55 : 0.4)) { b.state = "circle"; b.cool = rr(0.5, 1.5) * (1.3 - b.skill * 0.6); }
        break;
      case "countered":          // caught mid-swing: frozen until your counter lands
        faceMe(12);
        windPose(b, 0.85);
        if (b.t > 1.3) { b.state = "circle"; b.cool = rr(1, 2); }
        break;
      case "hurt": {
        const u = clamp(b.t / b.dur, 0, 1), k = 1 - u;
        mvx = b.vx * k * 1.8;
        mvz = b.vz * k * 1.8;
        pose(p, [0.5 + 0.4 * u, 0.4 + 0.5 * u, 0.7 * k, 0.6 * k], -0.38 * k * k + 0.05);
        nodT = -0.55 * k;
        lookT = b.snap * k;
        if (b.t >= b.dur) {
          b.t = 0;
          if (b.coverNext && !b.timid) {
            b.coverNext = false;
            b.stag = 0;
            b.state = "cover";
            b.dur = 0.8;
            b.riposte = true;
          } else if (!b.timid && b.d < 3 && rand() < b.skill * 0.35) {
            b.riposte = true;            // shake it off and fire straight back
            startRiposte(b);
          } else b.state = "circle";
        }
        break;
      }
      case "floored": {
        const k = Math.max(0, 1 - b.t / 0.5);
        mvx = b.vx * k * 2;
        mvz = b.vz * k * 2;
        pose(p, [0.3, 0.25, 1.1, 1.0], -1.45, 0, 0.2, 0.13);
        nodT = 0.3;
        if (b.t > (fistsLoaded() ? 2.3 : 1.8)) { b.state = "rise"; b.t = 0; }
        break;
      }
      case "rise": {
        const u = clamp(b.t / 0.7, 0, 1);
        pose(p, mixA([0.3, 0.25, 1.1, 1.0], PG, u), -1.45 * (1 - smooth(u)) + 0.08 * u, 0, 0, 0.13 * (1 - u), 0, 0.3 * Math.sin(Math.PI * u));
        if (b.t > (fistsLoaded() ? GETUP : 0.7)) { b.state = "circle"; b.cool = rr(0.6, 1.4); }
        break;
      }
    }
    if (fistsLoaded()) {
      animate(b, dt);
      if (p.model && p.model.kind.fights) lookT = nodT = 0;   // (it's in the clip)
    }
    p.look += (lookT - p.look) * Math.min(1, dt * 14);
    p.nod += (nodT - p.nod) * Math.min(1, dt * 14);
    // move (split up so nobody walks through a wall; never into you)
    const sp = Math.hypot(mvx, mvz);
    let moved = 0;
    if (sp > 0.01) {
      const step = sp * dt, n = Math.max(1, Math.ceil(step / 0.3));
      for (let s = 0; s < n; s++) {
        const nx = p.x + (mvx * dt) / n, nz = p.z + (mvz * dt) / n;
        if (blocked(nx, nz, terrainH(nx, nz))) break;
        if (Math.hypot(nx - P.x, nz - P.z) < 0.8 && Math.hypot(nx - P.x, nz - P.z) < Math.hypot(p.x - P.x, p.z - P.z)) break;
        p.x = nx;
        p.z = nz;
        moved = sp;
      }
    }
    p.speed = b.state === "floored" || b.state === "rise" || b.state === "hurt" ? 0 : moved;
    // the warning bolt over their head while they wind up
    if (b.state === "windup" || b.state === "countered")
      showMarker(b, b.atk.red, b.state === "countered" || b.atk.red || b.atk.wind - b.t <= counterWin(b.atk));
    else if (b.marker) { b.marker.setEnabled(false); markerPool.push(b.marker); b.marker = null; }
  }
}

// ---------------------------------------------------------------- warning bolts
let boltMats = null;
const markerPool = [];
function boltMat(name, col, glow) {
  const t = new BABYLON.DynamicTexture(name + "T", { width: 128, height: 128 }, scene, true);
  t.hasAlpha = true;
  const c = t.getContext();
  c.clearRect(0, 0, 128, 128);
  c.shadowColor = glow;
  c.shadowBlur = 16;
  c.fillStyle = col;
  c.beginPath();
  for (const [x, y] of [[76, 6], [34, 70], [60, 70], [46, 122], [96, 50], [69, 50], [86, 6]]) c.lineTo(x, y);
  c.closePath();
  c.fill();
  c.fill();
  t.update();
  const m = new BABYLON.StandardMaterial(name, scene);
  m.disableLighting = true;
  m.diffuseColor = new BABYLON.Color3(0, 0, 0);
  m.emissiveTexture = t;
  m.opacityTexture = t;
  m.fogEnabled = false;
  m.backFaceCulling = false;
  m.disableDepthWrite = true;
  return m;
}
function showMarker(b, red, open) {
  if (!boltMats) boltMats = { blue: boltMat("boltBlue", "#bfe8ff", "#2f9bff"), red: boltMat("boltRed", "#ffd0c8", "#ff3020") };
  if (!b.marker) {
    let m = markerPool.pop();
    if (!m) {
      m = BABYLON.MeshBuilder.CreatePlane("bolt", { size: 1 }, scene);
      m.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
      m.renderingGroupId = 1;
      m.isPickable = false;
    }
    b.marker = m;
    m.setEnabled(true);
  }
  const m = b.marker, p = b.p;
  m.material = red ? boltMats.red : boltMats.blue;
  m.position.set(p.x, groundY(p) + 2.3, p.z);
  // a small warning as they wind up; it flares when it's time to counter
  m.scaling.setAll(open ? 0.62 + 0.05 * Math.sin(F.now * 40) : 0.3);
}

// ---------------------------------------------------------------- per frame (before the player moves)
export function updateMelee(dt) {
  if (!H) return;
  F.now += dt;
  F.vx = F.vz = 0;
  F.face = null;
  F.invuln = Math.max(0, F.invuln - dt);
  if (F.comboT > 0 && (F.comboT -= dt) <= 0) { F.combo = 0; F.special = 0; }
  if (F.flashT > 0) F.flashT -= dt;
  // stamina comes back once you stop spending it (slowly behind a raised guard)
  if (F.stamT > 0) F.stamT -= dt;
  else F.stam = Math.min(STAM_MAX, F.stam + dt * (F.blocking ? 9 : 24));
  const can = H.canFight();
  if (!can && F.act) { F.act = null; F.queued = null; }
  if (F.act) stepAct(F.act, dt);
  updateBrawlers(dt, can);
  let fighters = 0;
  for (const b of brawlers) if (!b.timid) fighters++;
  let near = null, nd = 4.5;
  F.engaged = false;
  for (const b of brawlers) {
    if (b.timid) continue;
    if (b.d < 9) F.engaged = true;
    if (b.d < nd && b.state !== "floored") { nd = b.d; near = b.p; }
  }
  for (const f of foes) {
    if (!f.alive() || !f.fighting()) continue;
    fighters++;
    const d = Math.hypot(f.x - P.x, f.z - P.z);
    if (d < 12) F.engaged = true;
    if (d < nd + 1.5) { nd = d; near = f; }
    const t = f.threat();
    if (t && d < 6 && (!F.threat || t.left < F.threat.left)) F.threat = t;
  }
  F.fightN = fighters ? Math.max(F.fightN, fighters) : 0;
  F.engaged = F.engaged && can;
  F.focus = near || (F.engaged ? F.focus : null);
  if (F.focus && F.focus.state === "away") F.focus = null;
  if (F.ko > 0) F.ko -= dt;
  F.ready = F.engaged || F.act || F.blockHeld ? 2.2 : Math.max(0, F.ready - dt);
  F.cam += ((F.engaged ? 1 : 0) - F.cam) * Math.min(1, dt * 2.5);
  F.blocking = can && F.blockHeld && !F.act && H.onGround();
  // squared up: keep facing the nearest one (you can still circle round them)
  if (!F.act && F.face === null && near && can) F.face = faceTo(near.x - P.x, near.z - P.z, dt, 8);
  // knocked back off a block
  F.vx += F.kx;
  F.vz += F.kz;
  const kk = Math.exp(-dt * 7);
  F.kx *= kk;
  F.kz *= kk;
  if (Math.abs(F.kx) < 0.05) F.kx = 0;
  if (Math.abs(F.kz) < 0.05) F.kz = 0;
  updateHud();
}

// ---------------------------------------------------------------- player pose (after the normal walk pose and stunts)
function samplePose(a, out) {
  Object.assign(out, GUARD);
  if (a.kind === "move") {
    const kf = a.def.kf, u = clamp(a.t / (a.def.dur * a.dm), 0, 1);
    let i = 0;
    while (i < kf.length - 2 && u > kf[i + 1][0]) i++;
    const [t0, A] = kf[i], [t1, B] = kf[i + 1];
    const k = t1 > t0 ? smooth(clamp((u - t0) / (t1 - t0), 0, 1)) : 1;
    for (const j of J) out[j] = A[j] + (B[j] - A[j]) * k;
  } else if (a.kind === "glide") {
    const s = Math.sin(F.glidePh);
    out.lean = 0.42;
    out.y = -0.1;
    out.hLx = -0.9 * s;
    out.hRx = 0.9 * s;
    out.kL = 0.4 + 0.9 * Math.max(0, -s);
    out.kR = 0.4 + 0.9 * Math.max(0, s);
    out.twist = 0.05;
  } else if (a.kind === "dodge") {
    const u = clamp(a.t / a.dur, 0, 1), e = smooth(u), b = Math.sin(Math.PI * u) * (a.small ? 0.25 : 1);
    if (a.mode === "side") {
      out.cart = a.small ? 0 : -a.sgn * TAU * e;   // cartwheel (tired: just a stumble aside)
      out.y = 0.35 * b;
      out.aLz = out.aRz = 0.2 + 2.7 * b;
      out.aLx = out.aRx = -0.2;
      out.eL = out.eR = -0.1;
      out.hLz = out.hRz = 0.7 * b;
      out.kL = out.kR = 0.1;
      out.hLx = out.hRx = 0;
      out.lean = 0;
      out.twist = 0;
    } else {
      out.flip = (a.mode === "front" ? 1 : -1) * TAU * e;   // front / back flip, tucked
      out.y = 0.65 * b;
      out.kL = out.kR = 0.3 + 1.9 * b;
      out.hLx = out.hRx = -0.2 - 1.4 * b;
      out.aLx = out.aRx = -0.5 - 1.4 * b;
      out.eL = out.eR = -1.2;
      out.twist = 0;
      out.lean = 0;
    }
  } else if (a.kind === "hurt") {
    const u = clamp(a.t / a.dur, 0, 1), b = Math.sin(Math.PI * Math.min(1, u * 1.3));
    out.lean = -0.38 * b;
    out.aLx = -0.4;
    out.aLz = 0.6;
    out.eL = -0.7;
    out.aRx = -0.3;
    out.aRz = 0.7;
    out.eR = -0.6;
    out.twist = a.side * 0.45 * b;
    out.y = -0.1 * b;
    out.hLx = -0.1;
    out.hRx = 0.35;
    out.kL = 0.3;
    out.kR = 0.5;
  }
  out.spin = wrapAng(out.spin);
  out.flip = wrapAng(out.flip);
  out.cart = wrapAng(out.cart);
}
const lerp = (a, b, k) => a + (b - a) * k;
// How much of each part of the body the fight poses have hold of (0..1): the
// character model (hero.js) follows the rig there instead of its clips.
// (with the sword, its stance and its moves are the model's clips: the rig
// only has the dodges and the stagger)
const meleeW = { body: 0, arms: 0, legs: 0 };
export function meleeWeights() {
  const pw = F.poseW, gw = H && (H.blade() || H.fistClips()) ? 0 : F.guardW;
  meleeW.body = meleeW.arms = Math.max(pw, gw);
  meleeW.legs = H ? Math.max(pw, gw * (H.speed() > 1 ? 0 : 1)) : 0;
  return meleeW;
}
export function poseMelee(dt) {
  if (!H) return;
  const R = H.rig, can = H.canFight() && !H.swimming(), fists = !H.blade() && !!H.fistClips(), sword = !!H.blade() || fists;
  const a = can ? F.act : null, byClip = !!(a && ((a.kind === "move" && (a.def.clip || a.def.fist)) || (fists && (a.kind === "hurt" || a.kind === "glide"))));
  if (a) samplePose(a, S);
  else if (F.blocking) Object.assign(S, BLOCK);
  const activeT = (a && !byClip) || (F.blocking && !sword) ? 1 : 0, viewT = a || F.blocking ? 1 : 0;
  F.poseW += (activeT - F.poseW) * Math.min(1, dt * (activeT ? 30 : 12));
  F.viewW += (viewT - F.viewW) * Math.min(1, dt * (viewT ? 30 : 12));
  F.guardW += ((can && !H.gunUp() && (F.engaged || (sword ? F.ready > 0 : H.fists())) ? 1 : 0) - F.guardW) * Math.min(1, dt * 6);
  if (!can) { F.poseW = 0; F.viewW = 0; F.guardW = 0; }
  const pw = F.poseW, gw = sword ? 0 : F.guardW;
  // first-person arms: the same pose, from the guard
  for (const j of J) V[j] = lerp(GUARD[j], S[j], F.viewW);
  if (pw < 0.001 && gw < 0.001) {
    R.legL.hip.rotation.z = R.legR.hip.rotation.z = 0;
    R.body.rotation.y = R.body.rotation.z = 0;
    return;
  }
  const legG = gw * (H.speed() > 1 ? 0 : 1);   // walking: the legs keep walking
  const val = (j, base) => {
    const g = lerp(base, GUARD[j], LEGS.has(j) ? legG : gw);
    return lerp(g, S[j], pw);
  };
  const L = R.armL, Rr = R.armR;
  L.sh.rotation.x = val("aLx", L.sh.rotation.x);
  L.sh.rotation.z = -val("aLz", -L.sh.rotation.z);
  L.el.rotation.x = val("eL", L.el.rotation.x);
  Rr.sh.rotation.x = val("aRx", Rr.sh.rotation.x);
  Rr.sh.rotation.z = val("aRz", Rr.sh.rotation.z);
  Rr.el.rotation.x = val("eR", Rr.el.rotation.x);
  R.legL.hip.rotation.x = val("hLx", R.legL.hip.rotation.x);
  R.legL.hip.rotation.z = -val("hLz", 0);
  R.legL.knee.rotation.x = val("kL", R.legL.knee.rotation.x);
  R.legR.hip.rotation.x = val("hRx", R.legR.hip.rotation.x);
  R.legR.hip.rotation.z = val("hRz", 0);
  R.legR.knee.rotation.x = val("kR", R.legR.knee.rotation.x);
  R.body.rotation.x = val("lean", R.body.rotation.x);
  R.body.rotation.y = val("twist", 0);
  R.body.rotation.z = val("roll", 0);
  R.body.position.y += lerp(GUARD.y * legG, S.y, pw);
  R.stuntPivot.rotation.x += S.flip * pw;
  R.stuntPivot.rotation.y += S.spin * pw;
  R.stuntPivot.rotation.z += S.cart * pw;
}

// ---------------------------------------------------------------- HUD
let hudEl = null, hudHtml = "", hudOn = false, keysFor = "", keysTill = 0;
function updateHud() {
  if (!hudEl) {
    const st = document.createElement("style");
    st.textContent = `
#meleeHud{position:fixed;left:32px;top:30%;text-align:left;font:600 13px/1.25 system-ui,-apple-system,Segoe UI,sans-serif;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.7);pointer-events:none;z-index:6;opacity:0;transition:opacity .25s}
#meleeHud.on{opacity:1}
#meleeHud .st{letter-spacing:.2em;font-size:11px;opacity:.85;text-transform:uppercase}
#meleeHud .cb{font-size:40px;font-weight:800;line-height:1;margin:4px 0 0}
#meleeHud .cb small{font-size:13px;font-weight:700;opacity:.7;margin-left:4px;letter-spacing:.12em}
#meleeHud .tg{margin-top:8px;font-size:11px;letter-spacing:.06em;opacity:.95}
#meleeHud .bar{display:inline-block;width:110px;height:6px;background:rgba(0,0,0,.45);border-radius:3px;overflow:hidden;vertical-align:middle;margin-left:6px}
#meleeHud .bar i{display:block;height:100%;background:#e8584a;border-radius:3px}
#meleeHud .tip{margin-top:10px;font-size:13px;font-weight:800;letter-spacing:.1em}
#meleeHud .tip.ctr{color:#8fd6ff}
#meleeHud .tip.dge{color:#ff7262}
#meleeHud .tip.tkd{color:#ffc23d}
#meleeHud .sm{margin-top:6px;font-size:10px;letter-spacing:.14em;opacity:.9}
#meleeHud .sm .bar{width:90px;height:5px}
#meleeHud .fl{margin-top:8px;font-size:17px;font-weight:800;letter-spacing:.14em;color:#fff}`;
    document.head.appendChild(st);
    hudEl = document.createElement("div");
    hudEl.id = "meleeHud";
    document.body.appendChild(hudEl);
  }
  const show = H.canFight() && (H.fists() || F.engaged || F.combo > 0);
  if (show !== hudOn) {
    hudOn = show;
    hudEl.classList.toggle("on", show);
  }
  // the buttons: in a fight, and for a while after your hands (or the sword) come up
  const arm = !show ? "" : H.blade() ? "sword" : "fists";
  if (arm !== keysFor) { keysFor = arm; keysTill = F.now + 12; }
  if (F.engaged || F.combo > 0) keysTill = Math.max(keysTill, F.now + 3);
  fightKeys(arm && F.now < keysTill ? arm : null, F.threat && F.threat.red ? "Space" : F.threat && F.threat.open ? "KeyR" : F.special >= SPECIAL_AT ? "KeyQ" : "");
  if (!show) return;
  let h = `<div class="st">${H.blade() ? "Sword" : "Fists"}</div>`;
  const sp = Math.round(F.stam / 2) * 2, scol = sp < 15 ? "#ff5a4a" : sp < 35 ? "#ffc23d" : "#7bd88f";
  h += `<div class="sm">${sp < 15 ? "TIRED" : "STAMINA"}<span class="bar"><i style="width:${sp}%;background:${scol}"></i></span></div>`;
  if (F.combo >= 2) h += `<div class="cb">${F.combo}<small>HIT COMBO</small></div>`;
  const t = F.lastTarget;
  if (t && t.__b && !t.dead && t.state !== "down" && t.hp > 0) {
    h += `<div class="tg">${t.__b.state === "floored" ? "DOWN · Q to finish" : "Opponent"}<span class="bar"><i style="width:${Math.round(clamp(t.hp / t.__b.max, 0, 1) * 100)}%"></i></span></div>`;
  }
  if (F.threat && F.threat.red) h += `<div class="tip dge">DODGE · <kbd>Space</kbd></div>`;
  else if (F.threat && F.threat.open) h += `<div class="tip ctr">COUNTER NOW · <kbd>R</kbd> / <kbd>Right click</kbd></div>`;
  else if (F.special >= SPECIAL_AT) h += `<div class="tip tkd">COMBO TAKEDOWN READY · <kbd>Q</kbd></div>`;
  if (F.flashT > 0) h += `<div class="fl">${F.flash}</div>`;
  if (h !== hudHtml) {
    hudHtml = h;
    hudEl.innerHTML = h;
  }
}
