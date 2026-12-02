// villain.js — the Gatekeeper: a swordswoman who guards the gate of
// Swayambhu (the one way in through the wall round the hill, swayambhu.js).
//
// She stands in the gateway facing the town. Come close on foot and she
// fights: she closes in (walking, jogging, running), keeps you at a sword's
// length and attacks — a side slash, an overhead chop, a backhand, a low
// spinning sweep, an advancing great-sword combo, and a running leap if you
// back off. Every attack shows its wind-up the way a brawler's does (melee.js:
// the HUD says COUNTER NOW / DODGE): block, parry or counter the normal ones;
// the spin and the leap can only be dodged. She blocks a lot herself (three
// blocks in a row and she hits straight back), staggers when hit hard,
// shrugs off light blows in the middle of an attack, breaks out of a beating
// with a spin, and turns bullets aside with her blade when she's facing you.
// Beaten, she drops to one knee; a while later (once you're away) she's back
// at her post. Lead her too far from the gate, or get away, and she walks
// back, healed.
//
// Her model and clips: models/villain.glb, made by the converter's Villain
// mode (her character with the sword in her hand, plus idle / walk / run and
// the sword clips, see heroClips.js). Without it there's no Gatekeeper.
//
// Same maths as hero.js: bones are worked out in the model's (glTF) space,
// the game's space mirrored left-right.
import { terrainH, radialTex, clamp, angDiff } from "./engine.js";
import { GATE } from "./swayambhu.js";
import { blocked } from "./combat.js";
import { foes, strikePlayer } from "./melee.js";
import { Q, qmul, qmix, qnorm, qaxis, qinv, rotate, readSkeleton, readClip, prepareClip, eachFrame, importGlb, plainMaterial, hipsLocal } from "./hero.js";
import { strideOf } from "./crowd.js";
import { VILLAIN_CLIPS, SWORD_CLIPS, clipFor } from "./heroClips.js";
import * as sfx from "./sound.js";

// ---------------------------------------------------------------- settings
export const VILLAIN = {
  url: "models/villain.glb",
  name: "The Gatekeeper",
  height: 1.74, // m
  hp: 650, // (a sword blow does 24-44, a punch 6-40)
  speed: 1.55, // her attacks play this much faster than they were recorded
  pause: [0.3, 0.85], // s between her attacks (shortest, longest)
  combo: 0.5, // chance she goes straight into another attack
  block: [0.55, 0.9], // chance she blocks a blow: normally / behind her guard
  riposte: 2, // blows blocked in a row before she hits straight back
  breakOut: 3, // blows in a row that stagger her before she spins out of it
  // below this much health she's furious: faster, no pauses, more combos
  rage: { below: 0.4, speed: 1.85, pause: [0.1, 0.4], combo: 0.75, block: 0.65 },
  sight: 14, // m: come this close (on foot) and she fights
  leash: 45, // m from the gate: lead her further and she goes back
  comeback: 150, // s: how long she stays beaten (then she's back at the gate)
  // her blows: damage; heavy (hurts through a guard); red: can't be blocked, dodge it
  attacks: {
    slash: { dmg: 18 },
    chop: { dmg: 25, heavy: true },
    backhand: { dmg: 20 },
    spin: { dmg: 22, heavy: true, red: true },
    lunge: { dmg: 13, heavy: true },
    leap: { dmg: 32, heavy: true, red: true },
  },
};
const CLOSE = ["slash", "chop", "backhand", "spin"];
// where she stands: in the gateway, facing the town (south)
const POST = { x: GATE.x, z: GATE.z + 1.2, heading: Math.PI };
// (the paving in and in front of the gate sits a little above the ground)
const floorY = (x, z) => terrainH(x, z) + (Math.abs(x - GATE.x) < 7 && z > GATE.z - 30 && z < GATE.z + 16 ? 0.07 : 0);

const rr = (a, b) => a + (b - a) * Math.random();
const frac = (x) => x - Math.floor(x);
const smooth = (a, b, x) => {
  const u = clamp((x - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const pickOne = (list) => list[Math.floor(Math.random() * list.length)];

let G = null; // her, once loaded
let H = null; // hooks from main.js: toast, pan, spark, shake

// Loads her (resolves true if she's there). hooks: { toast(html, ms),
// pan(x, z), spark(x, y, z, size, life), shake(amount) }.
export async function loadVillain(scene, hooks) {
  H = hooks;
  let res = null;
  try {
    res = await importGlb(VILLAIN.url, scene);
    if (!res) {
      console.info(`No ${VILLAIN.url}: nobody guards Swayambhu's gate. (Make her with tools/convert.html, Villain mode)`);
      return false;
    }
    G = buildVillain(scene, res);
    foes.push(G.me);
    return true;
  } catch (e) {
    console.warn(`Couldn't use ${VILLAIN.url}, so there's no Gatekeeper:`, e);
    if (res && !res.meshes[0].isDisposed()) res.meshes[0].dispose(false, true);
    G = null;
    return false;
  }
}

// Each frame (not indoors / in the mountains). ctx: { pos (your feet), vehicle, dead }
export function updateVillain(dt, ctx) {
  if (G) G.update(dt, ctx);
}
// For the gun (main.js raycast): [{ box, onHit }] while she can be shot.
const shootList = [];
export function villainShootables() {
  shootList.length = 0;
  if (G && G.shootable()) shootList.push(G.target);
  return shootList;
}
// Is she fighting you right now (close by)? main.js puts the sword in your hand.
export function villainFighting() {
  return !!G && G.me.shown && G.me.fighting() && G.me.d < 20;
}
// Keeps you from walking through her: how far to move you (or null).
export function villainPush(p) {
  return G ? G.push(p) : null;
}

// ---------------------------------------------------------------- her
export function buildVillain(scene, res) {
  const root = res.meshes[0];
  const sk = readSkeleton(root);
  const { bones, byName } = sk, nb = bones.length, rest = sk.P[0];
  for (const b of ["Spine", "LeftUpLeg", "RightUpLeg", "LeftFoot", "RightFoot", "RightHand"])
    if (!(b in byName)) throw new Error(`it has no "${b}" bone: it needs a Mixamo skeleton`);

  // ---- clips
  const clips = {};
  for (const g of res.animationGroups) {
    const id = clipFor(g.name);
    if (!VILLAIN_CLIPS.includes(id) || clips[id]) continue;
    const c = readClip(id, g, sk);
    if (c) clips[id] = c;
  }
  for (const g of [...res.animationGroups]) g.dispose();
  const attacks = Object.keys(VILLAIN.attacks).filter((id) => clips[id]);
  if (!clips.idle || !attacks.length) throw new Error("it needs her idle clip and some sword attacks (see the converter's Villain mode)");
  const soles = ["LeftFoot", "RightFoot", "LeftToeBase", "RightToeBase"].filter((k) => k in byName).map((k) => byName[k]);
  const SW = new Set(SWORD_CLIPS);
  for (const id in clips) {
    const c = clips[id];
    prepareClip(c, sk, 1);
    if (SW.has(id)) continue; // (the sword clips plant their own feet)
    // the others can be made for someone else's legs: feet on the ground
    let low = Infinity;
    const at = [0, 0, 0];
    eachFrame(c, sk, (f) => {
      for (let k = 0; k < 3; k++) at[k] = rest[k] + c.hips[f * 3 + k];
      return at;
    }, (f, R, P) => {
      for (const i of soles) low = Math.min(low, P[i][1] - sk.P[i][1]);
    });
    if (low < Infinity) for (let f = 0; f < c.n; f++) c.hips[f * 3 + 1] -= low;
  }
  const top = byName.HeadTop_End !== undefined ? sk.P[byName.HeadTop_End][1] : rest[1] * 1.75;
  const size = VILLAIN.height / top;
  const travelAt = (c, u) => {
    if (!c.travel) return 0;
    const x = clamp(u, 0, 1) * (c.n - 1), f = Math.min(c.n - 2, Math.floor(x));
    return (c.travel[f] + (c.travel[f + 1] - c.travel[f]) * (x - f)) * size;
  };

  // ---- how she walks: stride lengths, blended by speed (as crowd.js)
  const gaits = ["walk", "jog", "run"].filter((id) => clips[id]).map((id) => {
    const c = clips[id], stride = strideOf(c, sk) * size;
    return { id, c, stride, v: (stride * c.cycles) / c.dur, w: 0 };
  });
  const [walk, mid, sprint] = gaits;
  function setGait(speed) {
    if (!walk) return 1;
    const on = mid ? smooth(1.75, 2.2, speed) : 0;
    const fast = sprint ? clamp((speed - 2.1) / Math.max(0.5, sprint.v - 2.1), 0, 1) : 0;
    walk.w = 1 - on;
    if (mid) mid.w = on * (1 - fast);
    if (sprint) sprint.w = on * fast;
    return gaits.reduce((sum, g) => sum + g.stride * g.w, 0);
  }

  // ---- the poses she holds: ready (an attack's first frame), blocking, and
  // beaten: down on one knee (where the leap lands), else bowed over her sword
  const readyClip = clips[["slash", "chop", "backhand", "spin", "lunge", "leap"].find((id) => clips[id])];
  let kneelU = 0;
  if (clips.leap) {
    const c = clips.leap, f0 = Math.round(c.hits[0] * (c.n - 1));
    let low = f0;
    for (let f = f0; f < c.n; f++) if (c.hips[f * 3 + 1] < c.hips[low * 3 + 1]) low = f;
    kneelU = low / (c.n - 1);
  }
  const src = { idle: clips.idle, ready: readyClip, guard: clips.guard || readyClip, kneel: clips.leap || readyClip };
  for (const g of gaits) src[g.id] = g.c;
  for (const id of attacks) src["a_" + id] = clips[id];
  const CH = Object.keys(src), want = {}, W = {}, atkU = {};
  for (const ch of CH) want[ch] = W[ch] = 0;

  // ---- in the world
  const holder = new BABYLON.TransformNode("gatekeeper", scene);
  root.parent = holder;
  root.position.set(0, 0, 0);
  root.rotationQuaternion = new BABYLON.Quaternion();
  root.scaling.set(-size, size, size); // (glTF is right-handed: mirrored left-right)
  const swapped = new Map(), meshes = root.getChildMeshes(false);
  for (const m of meshes) {
    m.alwaysSelectAsActiveMesh = true; // (its box doesn't follow the animation)
    m.isPickable = false;
    if (!m.material) continue;
    if (!swapped.has(m.material)) swapped.set(m.material, plainMaterial(m.material, scene));
    m.material = swapped.get(m.material);
  }
  for (const old of swapped.keys()) old.dispose(false, false);
  const blob = BABYLON.MeshBuilder.CreateGround("gatekeeperShadow", { width: 1.3, height: 1.0 }, scene);
  const bm = new BABYLON.StandardMaterial("gatekeeperShadowM", scene);
  bm.diffuseTexture = radialTex("gatekeeperShadowT", [[0, "rgba(0,0,0,0.5)"], [0.6, "rgba(0,0,0,0.25)"], [1, "rgba(0,0,0,0)"]]);
  bm.useAlphaFromDiffuseTexture = true;
  bm.disableLighting = true;
  bm.emissiveColor = new BABYLON.Color3(0, 0, 0);
  bm.zOffset = -7;
  blob.material = bm;
  blob.parent = holder;
  blob.position.y = 0.04;
  blob.isPickable = false;

  // the bones that move (three.js copies a bone that two meshes share — her
  // body and her sword — as a child of itself: the copies just follow)
  const moving = bones.map((b, i) => i).filter((i) => !(bones[i].parent >= 0 && bones[bones[i].parent].name === bones[i].name));
  for (const b of bones) if (!b.node.rotationQuaternion) b.node.rotationQuaternion = BABYLON.Quaternion.FromEulerVector(b.node.rotation);
  const upper = moving.filter((i) => i > 0 && !/^(Left|Right)(UpLeg|Leg|Foot|Toe)/.test(bones[i].name));
  const spine = ["Spine", "Spine1", "Spine2", "Neck"].filter((s) => s in byName).map((s) => byName[s]);
  const bendAxis = spine.map((i) => rotate(qinv(sk.R[i], Q()), 1, 0, 0, [0, 0, 0]));

  const loc = bones.map(Q), hipsAt = [0, 0, 0], v = [0, 0, 0], qa = Q(), ov = Q();
  function addClip(c, u, w) {
    const x = clamp(u, 0, 1) * (c.n - 1), f0 = Math.min(c.n - 2, Math.floor(x)), t = x - f0, rot = c.rot, a0 = f0 * nb * 4;
    for (const i of moving) {
      const q = loc[i], a = a0 + i * 4, b = a + nb * 4;
      const x0 = rot[a] + (rot[b] - rot[a]) * t, y0 = rot[a + 1] + (rot[b + 1] - rot[a + 1]) * t,
        z0 = rot[a + 2] + (rot[b + 2] - rot[a + 2]) * t, w0 = rot[a + 3] + (rot[b + 3] - rot[a + 3]) * t;
      const s = q[0] * x0 + q[1] * y0 + q[2] * z0 + q[3] * w0 < 0 ? -w : w;
      q[0] += x0 * s; q[1] += y0 * s; q[2] += z0 * s; q[3] += w0 * s;
    }
    const h = c.hips, a = f0 * 3;
    for (let k = 0; k < 3; k++) hipsAt[k] += (h[a + k] + (h[a + 3 + k] - h[a + k]) * t) * w;
  }
  function clipRot(c, u, i, o) {
    const x = clamp(u, 0, 1) * (c.n - 1), f0 = Math.min(c.n - 2, Math.floor(x)), t = x - f0;
    const a = (f0 * nb + i) * 4, b = a + nb * 4;
    for (let k = 0; k < 4; k++) o[k] = c.rot[a + k] + (c.rot[b + k] - c.rot[a + k]) * t;
    return qnorm(o);
  }

  // ---- her state (she's also melee.js's foe: these are the fields it reads)
  const me = {
    foe: true, label: VILLAIN.name,
    x: POST.x, z: POST.z, y: floorY(POST.x, POST.z), heading: POST.heading,
    state: "post", t: 0, dur: 0, hp: VILLAIN.hp, max: VILLAIN.hp,
    v: 0, phase: 0, idleU: 0, guardU: 0,
    cool: 1, atk: null, last: null, blocks: 0, stag: 0, stagT: 0, breakOut: false,
    guarding: false, guardT: 0, lose: 0, met: false, pushX: 0, pushZ: 0, d: 99,
    flinch: 0, flinchV: 0, shown: true,
    alive: () => me.shown && me.state !== "down" && me.state !== "rise",
    fighting: () => me.state === "alert" || me.state === "fight" || me.state === "attack" || me.state === "block" || me.state === "hurt",
    hit: (def, ux, uz, how) => takeHit(def, ux, uz, how),
    threat: () => threat(),
    countered: () => {
      if (me.state !== "attack" || me.atk.A.red) return;
      stagger(1.1, 0, 0);
      me.flinchV += 4;
    },
  };
  const over = { ready: 0, guard: 0 };
  let dt0 = 0;
  const turnTo = (a, rate) => {
    me.heading += angDiff(a, me.heading) * Math.min(1, dt0 * rate);
  };
  // how she fights now: furious once she's badly hurt
  let raging = false;
  const calm = { speed: VILLAIN.speed, pause: VILLAIN.pause, combo: VILLAIN.combo, block: VILLAIN.block[0] };
  const tune = () => (raging ? VILLAIN.rage : calm);
  function checkRage() {
    if (raging || me.hp >= me.max * VILLAIN.rage.below || me.hp <= 0) return;
    raging = true;
    H.toast(`${VILLAIN.name.toUpperCase()} IS FURIOUS<small>faster · harder · no let-up</small>`, 2200);
    H.shake(0.15);
  }
  function toFight(cool) {
    me.state = "fight";
    me.t = 0;
    me.cool = cool;
    me.atk = null;
  }
  function stagger(dur, px, pz) {
    me.state = "hurt";
    me.t = 0;
    me.dur = dur;
    me.pushX = px;
    me.pushZ = pz;
    me.atk = null;
    me.guarding = false;
  }
  function engage(intro) {
    if (intro && !me.met) H.toast(`${VILLAIN.name.toUpperCase()}<small>None pass the gate of Swayambhu · <kbd>R</kbd> block · <kbd>Space</kbd> dodge</small>`, 3200);
    me.met = true;
    me.state = "alert";
    me.t = 0;
    me.cool = rr(0.3, 0.8);
    me.lose = 0;
  }
  function defeat() {
    me.state = "down";
    me.t = 0;
    me.hp = 0;
    me.atk = null;
    me.guarding = false;
    H.toast(`${VILLAIN.name.toUpperCase()} IS BEATEN<small>The gate is yours · for now</small>`, 3000);
  }
  function startAttack(id) {
    const c = clips[id], A = VILLAIN.attacks[id];
    const first = c.hits[0], last = c.hits[c.hits.length - 1];
    // (from just after its slow start until she's back in her stance)
    const from = Math.min(0.12 / c.dur, first * 0.3), cut = Math.max(c.back, Math.min(1, last + 0.3 / c.dur)), span = cut - from;
    const a = { id, c, A, from, span, dur: (c.dur * span) / tune().speed, hits: c.hits.map((h) => (h - from) / span), done: 0, swished: 0, t: 0, tscale: 1 };
    if (c.travel) {
      // (stretched or shortened to bring the first blow to you)
      const go = travelAt(c, first) - travelAt(c, from);
      if (go > 0.3) a.tscale = clamp((me.d - 1.5) / go, 0.35, 1.6);
    }
    me.atk = a;
    me.last = id;
    me.state = "attack";
    me.t = 0;
    me.guarding = false;
  }
  const threatOut = { left: 0, red: false, open: false };
  function threat() {
    if (me.state !== "attack") return null;
    const a = me.atk;
    if (a.done >= a.hits.length) return null;
    const u = a.t / a.dur, left = (a.hits[a.done] - u) * a.dur;
    const wind = (a.hits[a.done] - (a.done ? a.hits[a.done - 1] : 0)) * a.dur;
    threatOut.left = left;
    threatOut.red = !!a.A.red;
    threatOut.open = !a.A.red && me.d < 3.8 && left <= Math.max(0.2, wind * 0.3);
    return threatOut;
  }
  // a blow from you (ux, uz: from you to her)
  function takeHit(def, ux, uz, how) {
    if (!me.alive()) return "blocked";
    const facing = -(ux * Math.sin(me.heading) + uz * Math.cos(me.heading)) > 0.3;
    if (facing && !how.counter && (me.state === "fight" || me.state === "block")) {
      const chance = (me.guarding || me.state === "block" ? VILLAIN.block[1] : tune().block) - (def.heavy ? 0.15 : 0) + (how.weak ? 0.2 : 0);
      if (Math.random() < chance) {
        me.blocks++;
        me.state = "block";
        me.t = 0;
        me.flinchV += 1.2;
        return "blocked";
      }
    }
    me.blocks = 0;
    const was = me.state;
    if (was === "post" || was === "return") engage(false);
    me.hp -= def.dmg * (how.weak ? 0.4 : 1) * (how.counter ? 1.4 : 1) * (how.sword ? 1 : 0.85);
    if (me.hp <= 0) {
      defeat();
      return "down";
    }
    checkRage();
    me.flinchV += def.heavy || how.counter ? 6 : 3.5;
    // in the middle of an attack she shrugs off a light blow
    if (was === "attack" && !how.counter && !def.heavy) return "hit";
    me.stag = (me.stagT > 0 ? me.stag : 0) + 1;
    me.stagT = 2.5;
    const push = (def.push || 1.4) * 0.6;
    stagger(def.heavy || how.counter ? 0.55 : 0.28, ux * push, uz * push);
    // (no stun-locking her: a few blows in a row and she spins out of it)
    if (me.stag >= VILLAIN.breakOut && clips.spin) {
      me.breakOut = true;
      me.stag = 0;
      me.dur = 0.25;
    }
    return "hit";
  }
  // a bullet: turned aside by her blade if she's facing you and ready for it
  let you = null; // (your position, as main.js keeps it)
  function shot() {
    if (!me.alive() || !you) return;
    const dx = you.x - me.x, dz = you.z - me.z, l = Math.hypot(dx, dz) || 1;
    const facing = (dx * Math.sin(me.heading) + dz * Math.cos(me.heading)) / l > 0.5;
    if (me.state === "post" || me.state === "return") engage(true);
    if (facing && me.state !== "attack" && me.state !== "hurt") {
      H.spark(me.x + (dx / l) * 0.5, me.y + 1.3, me.z + (dz / l) * 0.5, 0.18, 0.06);
      sfx.blockHit(H.pan(me.x, me.z));
      me.flinchV += 0.8;
      return;
    }
    me.hp -= 9;
    me.flinchV += 3;
    if (me.hp <= 0) defeat();
    else checkRage();
  }
  const box = { lx0: 0, lx1: 0, lz0: 0, lz1: 0, minY: 0, maxY: 0 };
  const target = { box, onHit: shot };

  // one of her blows lands now (if you're in reach)
  function strike(a, d, ux, uz, reachable) {
    if (!reachable || d > a.c.reach * size + 0.55) return;
    if (a.id !== "spin" && ux * Math.sin(me.heading) + uz * Math.cos(me.heading) < 0.35) return; // (the spin goes all the way round)
    if (strikePlayer(a.A, ux, uz, H.pan(me.x, me.z)) === "parried") {
      stagger(0.9, -ux * 1.2, -uz * 1.2);
      me.flinchV += 5;
    }
  }

  // she walks where she's told, unless something's in the way (and never into you)
  function move(vx, vz, dt, P) {
    const sp = Math.hypot(vx, vz);
    if (sp < 0.01) return 0;
    const n = Math.max(1, Math.ceil((sp * dt) / 0.3));
    let went = 0;
    for (let i = 0; i < n; i++) {
      const nx = me.x + (vx * dt) / n, nz = me.z + (vz * dt) / n;
      if (blocked(nx, nz, floorY(nx, nz))) break;
      const pd = Math.hypot(nx - P.x, nz - P.z);
      if (pd < 0.85 && pd < Math.hypot(me.x - P.x, me.z - P.z)) break;
      went += ((nx - me.x) * Math.sin(me.heading) + (nz - me.z) * Math.cos(me.heading));
      me.x = nx;
      me.z = nz;
    }
    return went / dt; // (forward speed: − backing off)
  }

  // ---- her brain
  function think(dt, ctx) {
    const P = ctx.pos, ox = P.x - me.x, oz = P.z - me.z, d = Math.hypot(ox, oz) || 0.01, ux = ox / d, uz = oz / d;
    me.d = d;
    const fromPost = Math.hypot(P.x - POST.x, P.z - POST.z), toYou = Math.atan2(ox, oz);
    const reachable = !ctx.vehicle && !ctx.dead && Math.abs(P.y - me.y) < 2.2;
    const sees = reachable && d < VILLAIN.sight && fromPost < VILLAIN.leash;
    let vx = 0, vz = 0;
    const walkTo = (x, z, sp) => {
      const dx = x - me.x, dz = z - me.z, l = Math.hypot(dx, dz);
      if (l < 0.3) return true;
      turnTo(Math.atan2(dx, dz), 5);
      const k = Math.max(0, Math.cos(angDiff(Math.atan2(dx, dz), me.heading))); // (turn first, then go)
      vx = Math.sin(me.heading) * sp * k;
      vz = Math.cos(me.heading) * sp * k;
      return false;
    };
    me.t += dt;
    if (me.stagT > 0) me.stagT -= dt;
    // a car / bike driven into her
    const veh = ctx.vehicle;
    if (veh && me.alive() && veh.mesh && Math.abs(veh.speed) > 6) {
      const q = veh.mesh.position;
      if (Math.abs(q.y - me.y) < 2 && Math.hypot(q.x - me.x, q.z - me.z) < 2.2) {
        me.hp -= 60;
        H.shake(0.25);
        sfx.impact(true, H.pan(me.x, me.z));
        if (me.hp <= 0) defeat();
        else stagger(0.9, Math.sin(veh.heading) * 4, Math.cos(veh.heading) * 4);
      }
    }
    switch (me.state) {
      case "post":
        me.hp = Math.min(me.max, me.hp + (me.max * dt) / 6);
        if (me.hp > me.max * VILLAIN.rage.below) raging = false; // (calm again, back at her post)
        me.met = false;
        if (walkTo(POST.x, POST.z, 1.3)) turnTo(POST.heading, 2.5);
        if (sees) engage(true);
        break;
      case "return":
        if (walkTo(POST.x, POST.z, 1.5)) me.state = "post";
        else if (sees && me.t > 1.5) engage(false);
        break;
      case "alert":
        turnTo(toYou, 6);
        if (me.t > 0.7) toFight(me.cool);
        break;
      case "fight": {
        if (!reachable || fromPost > VILLAIN.leash) me.lose += dt;
        else me.lose = 0;
        if (me.lose > (ctx.dead ? 1.5 : 3.5)) {
          me.state = "return";
          me.t = 0;
          break;
        }
        turnTo(toYou, 7);
        // keep a sword's length: run / jog / walk in, back off if you're too close
        let sp = 0;
        if (reachable) sp = d > 6 ? 5 : d > 3.4 ? 2.8 : d > 2.3 ? 1.6 : d < 1.3 ? -1.1 : 0;
        const k = Math.max(0, Math.cos(angDiff(toYou, me.heading)));
        vx = Math.sin(me.heading) * sp * k;
        vz = Math.cos(me.heading) * sp * k;
        // now and then she settles behind her guard (and blocks far more)
        me.guardT -= dt;
        if (me.guardT <= 0) {
          me.guarding = d < 3.6 && Math.random() < 0.5;
          me.guardT = rr(0.6, 1.6);
        }
        me.cool -= dt;
        if (me.cool <= 0 && reachable && !ctx.dead) {
          const close = CLOSE.filter((id) => clips[id] && id !== me.last);
          let id = null;
          if (d <= 2.9 && close.length) id = pickOne(close);
          else if (d > 4.5 && d < 9.5 && clips.leap && Math.random() < 0.5) id = "leap";
          else if (d > 3.2 && d < 6.5 && clips.lunge && Math.random() < 0.5) id = "lunge";
          if (id) startAttack(id);
          else me.cool = 0.3;
        }
        break;
      }
      case "attack": {
        const a = me.atk;
        a.t += dt;
        const u = Math.min(1, a.t / a.dur), cu = a.from + u * a.span, cu0 = a.from + Math.min(1, (a.t - dt) / a.dur) * a.span;
        // she tracks you through the wind-up; once the first blow is out she's committed
        turnTo(toYou, a.done === 0 ? (a.A.red ? 3.5 : 6) : 1.2);
        if (a.c.travel) {
          let sp = ((travelAt(a.c, cu) - travelAt(a.c, cu0)) / dt) * a.tscale;
          if (d < 1.1) sp = Math.min(sp, 0);
          vx = Math.sin(me.heading) * sp;
          vz = Math.cos(me.heading) * sp;
        } else if (a.done === 0 && reachable && d > 1.9) {
          const sp = Math.min(2.5, (d - 1.7) / Math.max(0.1, (a.hits[0] - u) * a.dur));
          vx = ux * sp;
          vz = uz * sp;
        }
        if (a.swished <= a.done && a.done < a.hits.length && (a.hits[a.done] - u) * a.dur < 0.14) {
          a.swished = a.done + 1;
          sfx.swish(true, H.pan(me.x, me.z));
        }
        while (a.done < a.hits.length && u >= a.hits[a.done]) {
          a.done++;
          strike(a, d, ux, uz, reachable);
          if (me.state !== "attack") break;
        }
        if (me.state === "attack" && u >= 1) {
          // sometimes straight into another one
          const T = tune();
          toFight(d < 2.8 && Math.random() < T.combo ? 0.02 : rr(T.pause[0], T.pause[1]));
        }
        break;
      }
      case "block":
        turnTo(toYou, 8);
        if (me.t > 0.45) {
          // three blocked in a row: she hits straight back
          if (me.blocks >= VILLAIN.riposte && clips.slash) {
            me.blocks = 0;
            startAttack(clips.chop && Math.random() < 0.5 ? "chop" : "slash");
          } else toFight(Math.min(me.cool, 0.6));
        }
        break;
      case "hurt": {
        const k = Math.max(0, 1 - me.t / me.dur);
        vx = me.pushX * k * 2;
        vz = me.pushZ * k * 2;
        if (me.t >= me.dur) {
          if (me.breakOut) {
            me.breakOut = false;
            startAttack("spin");
          } else toFight(rr(0.1, 0.4));
        }
        break;
      }
      case "down":
        if (me.t > VILLAIN.comeback && d > 25) {
          me.state = "rise";
          me.t = 0;
        }
        break;
      case "rise":
        if (me.t > 1.1) {
          me.hp = me.max;
          raging = false;
          me.state = "return";
          me.t = 0;
        }
        break;
    }
    const sp = move(vx, vz, dt, P);
    me.v += (sp - me.v) * (1 - Math.exp(-dt * 10));
    me.y = floorY(me.x, me.z);
  }

  // ---- her pose
  function pose(dt) {
    for (const ch of CH) want[ch] = 0;
    const s = me.state, speed = Math.abs(me.v), go = smooth(0.1, 0.6, speed);
    let ovR = 0, ovG = 0, stride = 1;
    if (s === "attack") want["a_" + me.atk.id] = 1;
    else if (s === "down") want.kneel = 1;
    else if (s === "rise") {
      const u = smooth(0.15, 1.0, me.t);
      want.kneel = 1 - u;
      want.ready = u;
    } else {
      const stance = s === "post" || s === "return" ? 0 : 1, guard = s === "block" || me.guarding;
      const moving = gaits.length ? go : 0;
      want.idle = (1 - moving) * (1 - stance);
      want[guard ? "guard" : "ready"] += (1 - moving) * stance;
      stride = setGait(speed);
      for (const g of gaits) want[g.id] += moving * g.w;
      ovR = guard ? 0 : moving * stance;
      ovG = guard ? moving * stance : 0;
    }
    const k = 1 - Math.exp(-dt * (s === "attack" ? 14 : 9));
    for (const ch of CH) {
      W[ch] += (want[ch] - W[ch]) * k;
      if (W[ch] < 0.002) W[ch] = 0;
    }
    over.ready += (ovR - over.ready) * k;
    over.guard += (ovG - over.guard) * k;
    me.idleU = frac(me.idleU + dt / clips.idle.dur);
    if (clips.guard) me.guardU = frac(me.guardU + dt / clips.guard.dur);
    me.phase += (me.v * dt) / stride;
    if (s === "attack") atkU[me.atk.id] = me.atk.from + clamp(me.atk.t / me.atk.dur, 0, 1) * me.atk.span;
    // a hit rocks her back (a spring)
    me.flinchV -= (me.flinch * 70 + me.flinchV * 11) * dt;
    me.flinch = clamp(me.flinch + me.flinchV * dt, -0.2, 0.6);

    for (const i of moving) loc[i][0] = loc[i][1] = loc[i][2] = loc[i][3] = 0;
    hipsAt[0] = hipsAt[1] = hipsAt[2] = 0;
    let total = 0;
    for (const ch of CH) {
      const w = W[ch], c = src[ch];
      if (!w || !c) continue;
      const u = ch === "idle" ? me.idleU
        : ch === "guard" ? (clips.guard ? me.guardU : 0)
        : ch === "ready" ? 0
        : ch === "kneel" ? kneelU
        : ch.startsWith("a_") ? atkU[ch.slice(2)] || 0
        : frac(c.t0 + me.phase / c.cycles);
      addClip(c, u, w);
      total += w;
    }
    for (const i of moving) {
      if (total > 0) qnorm(loc[i]);
      else for (let j = 0; j < 4; j++) loc[i][j] = bones[i].rest[j];
    }
    for (let j = 0; j < 3; j++) hipsAt[j] = rest[j] + (total > 0 ? hipsAt[j] / total : 0);
    for (const ch in over) {
      const w = over[ch], c = src[ch];
      if (w < 0.002 || !c) continue;
      for (const i of upper) qmix(loc[i], clipRot(c, ch === "guard" && clips.guard ? me.guardU : 0, i, ov), w, loc[i]);
    }
    // beaten without a leap clip to kneel with: bowed over
    const bow = (s === "down" || s === "rise") && !clips.leap ? 0.9 * (s === "rise" ? 1 - smooth(0.15, 1, me.t) : 1) : 0;
    const bend = bow - me.flinch;
    if (Math.abs(bend) > 0.001)
      spine.forEach((i, n) => {
        const a = bendAxis[n];
        qmul(loc[i], qaxis(a[0], a[1], a[2], bend / spine.length, qa), loc[i]);
      });
    for (const i of moving) bones[i].node.rotationQuaternion.copyFromFloats(loc[i][0], loc[i][1], loc[i][2], loc[i][3]);
    hipsLocal(sk, hipsAt, v);
    bones[0].node.position.set(v[0], v[1], v[2]);
  }

  // ---- the boss bar (while she's fighting you)
  let bar = null, barOn = false, barW = -1;
  function showBar(on) {
    if (on && !bar) {
      const st = document.createElement("style");
      st.textContent = `
#bossBar{position:fixed;left:50%;top:26px;transform:translateX(-50%);width:min(420px,60vw);text-align:center;font:700 12px/1.2 system-ui,-apple-system,Segoe UI,sans-serif;letter-spacing:.22em;text-transform:uppercase;color:#fff;text-shadow:0 1px 3px rgba(0,0,0,.8);pointer-events:none;z-index:6;opacity:0;transition:opacity .3s}
#bossBar.on{opacity:1}
#bossBar .b{height:8px;margin-top:6px;background:rgba(0,0,0,.5);border-radius:4px;overflow:hidden;box-shadow:0 1px 6px rgba(0,0,0,.4)}
#bossBar .b i{display:block;height:100%;background:linear-gradient(90deg,#b8322a,#e8584a);border-radius:4px;transition:width .15s}`;
      document.head.appendChild(st);
      bar = document.createElement("div");
      bar.id = "bossBar";
      bar.innerHTML = `<div></div><div class="b"><i></i></div>`;
      bar.firstChild.textContent = VILLAIN.name;
      document.body.appendChild(bar);
    }
    if (!bar) return;
    if (on !== barOn) bar.classList.toggle("on", (barOn = on));
    const w = Math.round(clamp(me.hp / me.max, 0, 1) * 100);
    if (on && w !== barW) bar.querySelector("i").style.width = (barW = w) + "%";
  }

  function update(dt, ctx) {
    dt0 = dt;
    you = ctx.pos;
    const P = ctx.pos, far = Math.hypot(P.x - me.x, P.z - me.z) > 180;
    if (far) {
      // nobody's watching: she's simply back at her post (unless she's been beaten)
      if (me.shown) {
        holder.setEnabled(false);
        me.shown = false;
      }
      if (me.state !== "down" || me.t > VILLAIN.comeback) {
        Object.assign(me, { x: POST.x, z: POST.z, y: floorY(POST.x, POST.z), heading: POST.heading, state: "post", hp: me.max, atk: null, met: false, v: 0 });
      } else me.t += dt;
      showBar(false);
      return;
    }
    if (!me.shown) {
      holder.setEnabled(true);
      me.shown = true;
    }
    if (dt > 0) think(dt, ctx);
    pose(dt);
    holder.position.set(me.x, me.y, me.z);
    holder.rotation.y = me.heading;
    showBar(me.fighting() && me.d < 35);
    // (for bullets)
    box.lx0 = me.x - 0.35; box.lx1 = me.x + 0.35;
    box.lz0 = me.z - 0.35; box.lz1 = me.z + 0.35;
    box.minY = me.y; box.maxY = me.y + (me.state === "down" ? 1.1 : VILLAIN.height);
  }
  const pushOut = { x: 0, z: 0 };
  function push(p) {
    if (!me.shown || Math.abs(p.y - me.y) > 1.6) return null;
    const dx = p.x - me.x, dz = p.z - me.z, d = Math.hypot(dx, dz), r = 0.7;
    if (d >= r || d < 1e-4) return null;
    pushOut.x = (dx / d) * (r - d);
    pushOut.z = (dz / d) * (r - d);
    return pushOut;
  }
  console.info(`The Gatekeeper: ${nb} bones, ${(VILLAIN.height).toFixed(2)} m, clips: ${Object.keys(clips).join(", ")}`);
  return { me, update, push, target, shootable: () => me.shown && me.alive(), holder, size, clips, sk, W, over };
}
