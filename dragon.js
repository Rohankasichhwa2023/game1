// dragon.js — dragons over the Stormholm Isles, and the one you can ride.
//
// The model is models/dragon.glb: a rigged black dragon, converted from
// models/dragon/"Dragon 2.5_fbx.fbx" (vertices welded, one material, the
// UVs turned the glTF way up). Its animations were Blender Game Engine
// logic, so none came with it: everything it does is posed here, bone by
// bone — the wing-beat (a wave from the shoulder out to the fingers, the
// wings swept back a little on the upstroke), long glides on held wings,
// the legs tucked up, the tail swinging, the head turning into its turns
// and the jaw opening when it roars. Its skin is models/dragon/textures/
// Dragon_ground_color.jpg, on the model's second UV set.
//
// Two wild ones wander the isles: circling the peaks, running down the
// fjords, passing low over the villages (the villagers scatter), climbing on
// beating wings and gliding down. Now and then one roars.
//
// The third is tame: it waits by Ravensvik, standing on all fours with its
// wings folded, and you can climb on (E) and fly it — see rideDragon. Let it
// go in the air and it flies home and lands where it stood; leave it on the
// ground somewhere and it waits there a while, then flies home.
//
// Bones are posed in the model's own (glTF) space, as in hero.js: a turn
// about a model axis through a bone's pivot is that axis taken into the
// parent's rest frame, applied before the bone's rest rotation. The feet
// hang off the armature (they were Blender IK targets), so each is swung
// round the same hip / shoulder as its leg.
import { scene, angDiff, addSolidR, removeSolid, query, circleHit, pushOut, drawLast } from "./engine.js";
import { pushCircle, canopyTop } from "./isleObstacles.js";
import { ISLE, inIsleBox, himH, HIM } from "./realm.js";
import {
  isleGround,
  gatePast,
  PEAKS,
  SETTLEMENTS,
  FJORDS,
  ARCHES,
} from "./isleGen.js";
import { Q, qmul, qinv, qaxis, rotate, importGlb } from "./hero.js";
import { folkScare } from "./isleFolk.js";
import * as sfx from "./sound.js";

export const DRAGON = {
  url: "models/dragon.glb",
  skin: "models/dragon/textures/Dragon_ground_color.jpg",
  count: 2, // wild ones (and the tame one besides)
  span: 26, // m, wingtip to wingtip
  speed: [27, 44], // m/s: climbing on beating wings … diving on a glide
  beat: 0.62, // wing-beats a second
  roar: [22, 55], // s between roars (whichever dragon is nearest)
  hear: 1400, // m: a roar carries this far
  shown: 4200, // m: further off than this, not drawn
  posed: 1600, // m: further off than this the bones aren't moved (too small to see)
  // the one you ride
  ride: {
    cruise: 20, // m/s: what it settles to with nothing pressed
    max: 80, // m/s: beating hard (W held)
    dive: 150, // m/s: in a dive (Shift)
    climb: 12, // m/s up (Space)
    sink: 17, // m/s down (Shift)
    noseMax: [0.85, 1.5], // rad: furthest the nose goes down … up (arrow keys; 1.5 ≈ 86°, standing on its tail)
    noseRate: 1.0, // rad/s: how fast the nose tips (hold the key longer, it goes further)
    turn: [1.2, 0.72], // rad/s: hovering … flat out
    ceiling: 1500, // m
    land: 15, // m/s: slower than this it can touch down
    wait: 40, // s: left on the ground away from home (and you far off), it flies back
  },
};
// (glTF units: the wingspan; the middle of the body, which it turns about;
// how high that is over its feet when it stands; where a rider sits)
const MODEL_SPAN = 151.4,
  MODEL_MID = [0, 16, -8],
  MODEL_STAND = 16.2,
  MODEL_SEAT = [0, 19.4, -3];
const B = BABYLON;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const S_ = DRAGON.span / MODEL_SPAN;
const STAND = MODEL_STAND * S_; // m: body middle over the ground, standing
// where the rider sits, in the dragon's own frame (metres, +z ahead)
export const DRAGON_SEAT = [
  0,
  (MODEL_SEAT[1] - MODEL_MID[1]) * S_,
  (MODEL_SEAT[2] - MODEL_MID[2]) * S_,
];

// ---------------------------------------------------------------- the rig
// Every bone it moves, with its rest pose and the model's three axes as seen
// from its parent (so a turn "about the model's x" is one quaternion).
function readRig(root) {
  const nodes = root.getChildTransformNodes(false),
    by = {};
  for (const n of nodes) by[n.name] = n;
  // each node's frame in model space, in the rest pose
  const F = new Map();
  const frame = (n) => {
    if (F.has(n)) return F.get(n);
    const p =
      n.parent && n.parent !== root
        ? frame(n.parent)
        : { R: Q(), P: [0, 0, 0], S: 1 };
    const q = n.rotationQuaternion,
      lq = q ? [q.x, q.y, q.z, q.w] : Q();
    const v = rotate(
      p.R,
      n.position.x * p.S,
      n.position.y * p.S,
      n.position.z * p.S,
      [0, 0, 0],
    );
    const f = {
      R: qmul(p.R, lq, Q()),
      P: [p.P[0] + v[0], p.P[1] + v[1], p.P[2] + v[2]],
      S: p.S * n.scaling.x,
    };
    F.set(n, f);
    return f;
  };
  const bones = {};
  const bone = (name) => {
    const n = by[name];
    if (!n) return null;
    if (bones[name]) return bones[name];
    if (!n.rotationQuaternion)
      n.rotationQuaternion = B.Quaternion.FromEulerVector(n.rotation);
    const q = n.rotationQuaternion;
    const p =
      n.parent && n.parent !== root
        ? frame(n.parent)
        : { R: Q(), P: [0, 0, 0], S: 1 };
    const inv = qinv(p.R, Q());
    const b = {
      n,
      rest: [q.x, q.y, q.z, q.w],
      restP: [n.position.x, n.position.y, n.position.z],
      ax: [
        rotate(inv, 1, 0, 0, [0, 0, 0]),
        rotate(inv, 0, 1, 0, [0, 0, 0]),
        rotate(inv, 0, 0, 1, [0, 0, 0]),
      ],
      parent: p,
      at: frame(n).P,
    };
    bones[name] = b;
    return b;
  };
  return { by, bone, frame };
}
const _d = Q(),
  _t = Q(),
  _o = Q(),
  _v = [0, 0, 0];
// turn bone b by rx, ry, rz (radians) about the model's x, y, z through its pivot
function pose(b, rx, ry, rz) {
  if (!b) return;
  qaxis(b.ax[1][0], b.ax[1][1], b.ax[1][2], ry, _d);
  qmul(_d, qaxis(b.ax[2][0], b.ax[2][1], b.ax[2][2], rz, _t), _d);
  qmul(_d, qaxis(b.ax[0][0], b.ax[0][1], b.ax[0][2], rx, _t), _d);
  qmul(_d, b.rest, _o);
  b.n.rotationQuaternion.set(_o[0], _o[1], _o[2], _o[3]);
}
// swing bone b (and everything on it) by rx about the model's x through the
// model-space point c — for the feet, which aren't children of their legs
function swing(b, c, rx) {
  if (!b) return;
  const p = b.parent,
    inv = qinv(p.R, Q());
  const pc = rotate(
    inv,
    (c[0] - p.P[0]) / p.S,
    (c[1] - p.P[1]) / p.S,
    (c[2] - p.P[2]) / p.S,
    [0, 0, 0],
  );
  qaxis(b.ax[0][0], b.ax[0][1], b.ax[0][2], rx, _d);
  rotate(_d, b.restP[0] - pc[0], b.restP[1] - pc[1], b.restP[2] - pc[2], _v);
  b.n.position.set(pc[0] + _v[0], pc[1] + _v[1], pc[2] + _v[2]);
  qmul(_d, b.rest, _o);
  b.n.rotationQuaternion.set(_o[0], _o[1], _o[2], _o[3]);
}
// The wings folded, for standing on the ground: turns (about the model's y,
// then z) of each wing bone. Found by a search that kept every joint of the
// folded wing beside or above the body (never across it, never under the
// ground), and checked on the skin: almost no triangle is stretched. The
// elbows stand up over the back; the long fingers run back along the flanks
// to the tail.
const FOLD = {
  f1: [
    [0.25, 1.23],
    [0.25, 0.46],
    [-0.52, 0.37],
  ], // w1 w4 w7
  f2: [
    [0.89, -0.54],
    [0.53, 0],
    [0.58, 0],
  ], // w2 w5 w8
  f3: [
    [0.06, 0],
    [-0.13, 0],
    [0.3, 0],
    [-0.35, 0],
  ], // w3 w6 w9 w3_001
};

// ---------------------------------------------------------------- where they go
// Places to make for (world x, z; y: how high to pass over them, metres
// above the sea). Peaks are circled for a while; the rest are flown through.
const WAYS = [];
function setupWays() {
  WAYS.length = 0;
  const add = (u, v, y, circle = 0) =>
    WAYS.push({ x: ISLE.x + u, z: ISLE.z + v, y, circle });
  for (const p of PEAKS)
    if (p.name) add(p.u, p.v, isleGround(p.u, p.v) + 170, 420 + p.r * 0.25);
  for (const s of SETTLEMENTS) add(s.u, s.v, isleGround(s.u, s.v) + 85);
  for (const f of FJORDS) {
    const m = f.pts[Math.floor(f.pts.length / 2)];
    add(m[0], m[1], 70);
    add(f.pts[0][0], f.pts[0][1], 60);
  }
  for (const a of ARCHES) if (a.name) add(a.u, a.v, a.top + 70);
  // and out over the sea round the coasts
  for (const [u, v] of [
    [-4300, -1500],
    [-3900, 3600],
    [600, -3900],
    [4800, -1000],
    [2200, 4300],
    [-2200, -3600],
  ])
    add(u, v, 90);
}

// ---------------------------------------------------------------- building them
const dragons = [];
let tame = null,
  roarT = 30,
  t0 = 0;
export const dragonsBuilt = () => dragons.length + (tame ? 1 : 0);
// parent: the isles' root (switched off with them); perch: where the tame one
// waits ({ x, z, h }, world), or null for none
export async function buildDragons(parent, perch = null) {
  setupWays();
  let mat = null;
  const n = DRAGON.count + (perch ? 1 : 0);
  for (let i = 0; i < n; i++) {
    const res = await importGlb(DRAGON.url, scene);
    if (!res) {
      console.info(`No ${DRAGON.url}: no dragons over the isles.`);
      return 0;
    }
    if (!mat) {
      mat = new B.StandardMaterial("dragonM", scene);
      const tex = new B.Texture(DRAGON.skin, scene, false, false); // (the glTF way up, as the loader's own)
      tex.coordinatesIndex = 1;
      mat.diffuseTexture = tex;
      mat.specularColor = new B.Color3(0.14, 0.13, 0.12);
      mat.specularPower = 24;
      mat.backFaceCulling = false; // (the wing membranes are single sheets)
      mat.twoSidedLighting = true;
    }
    for (const g of res.animationGroups) g.dispose();
    const root = res.meshes[0];
    const holder = new B.TransformNode("dragon" + i, scene);
    holder.parent = parent;
    holder.rotationQuaternion = new B.Quaternion();
    root.parent = holder;
    root.rotationQuaternion = new B.Quaternion();
    root.scaling.set(-S_, S_, S_); // (glTF is right-handed: mirrored left-right)
    root.position.set(
      MODEL_MID[0] * S_,
      -MODEL_MID[1] * S_,
      -MODEL_MID[2] * S_,
    );
    const skinned = root.getChildMeshes(false);
    for (const m of skinned) {
      if (m.material && m.material !== mat) m.material.dispose(false, true);
      m.material = mat;
      m.isPickable = false;
      m.alwaysSelectAsActiveMesh = true; // (its box doesn't follow the wings)
    }
    // The feet, the eye and head targets and a few helpers hang straight off
    // the armature node, which the skinned mesh also hangs off. Babylon makes
    // that node their parent *bone* as well, so its turn (and the model's
    // scale) went into their skinning twice: the toes were drawn metres
    // under the body. As root bones they skin like the rest.
    for (const m of skinned) {
      const sk = m.skeleton;
      if (!sk) continue;
      for (const b of sk.bones) {
        const tn = b.getTransformNode();
        if (
          b.getParent() &&
          tn &&
          (tn.parent === m.parent || tn.parent === root)
        )
          b.setParent(null);
      }
    }
    const rig = readRig(root);
    const side = (k) => ({
      k,
      root: rig.bone(`w_C_${k}`),
      f1: ["w1", "w4", "w7"].map((w) => rig.bone(`${w}_${k}`)),
      f2: ["w2", "w5", "w8"].map((w) => rig.bone(`${w}_${k}`)),
      f3: ["w3", "w6", "w9", `w3_${k}001`].map((w) =>
        rig.bone(w.includes("_") ? w : `${w}_${k}`),
      ),
    });
    const d = {
      holder,
      root,
      rig,
      wings: [side("L"), side("R")],
      tail: ["tail_1", "tail_2", "tail_3", "ik_ACT_tail_5"].map((nm) =>
        rig.bone(nm),
      ),
      neck: ["ACT_neck_4", "ACT_neck_3", "ACT_neck_2", "ACT_neck_1"].map((nm) =>
        rig.bone(nm),
      ),
      jaw: rig.bone("Bone"),
      // flying: where, which way, how fast
      x: 0,
      y: 0,
      z: 0,
      h: 0,
      vy: 0,
      pitch: 0,
      nose: 0, // (ridden: where you've tipped the nose with the arrow keys)
      bank: 0,
      turn: 0,
      speed: 32,
      way: null,
      wayT: 0,
      circA: 0,
      phase: Math.random() * 6.28,
      amp: 0.6, // how hard the wings beat (0: held out, gliding)
      beatK: 1, // (faster beats when hovering)
      flapping: true,
      cycleT: 6 + Math.random() * 6,
      jawOpen: 0,
      roaring: 0,
      fold: 0, // 1: wings folded (standing)
      tuck: 1, // 1: legs drawn up (flying)
      tuckShown: -1,
      look: 0, // (standing: where the head is turned)
      lookT: 0,
      lookTo: 0,
      shown: true,
      posed: true,
    };
    tuckLegs(d);
    if (i < DRAGON.count) {
      // start somewhere over the isles, well apart
      const w = WAYS[(i * 7 + 3) % WAYS.length];
      d.x = w.x + (i ? 600 : -600);
      d.z = w.z;
      d.y = Math.max(w.y, isleGround(d.x - ISLE.x, d.z - ISLE.z) + 150);
      d.h = Math.random() * 6.28;
      pickWay(d);
      dragons.push(d);
    } else {
      // the tame one: standing at its perch
        tame = d;
      d.realm = "isle"; // (which world it's in: false the city, "him", "isle")
      d.root = parent;
      d.top = 0; // (standing on a roof: how high its middle is)
      d.goal = null; // (coming down there, let go of in the air away from home)
      d.perch = { x: perch.x, z: perch.z, h: perch.h };
      d.mode = "perched"; // perched · ridden · home (flying back to its perch)
      d.x = perch.x;
      d.z = perch.z;
      d.h = perch.h;
      d.speed = 0;
      d.amp = 0;
      d.fold = 1;
      d.tuck = 0;
      d.onGround = true;
      d.idleT = 0;
      d.solid = null;
      steer(d, 0, NO_KEYS);
      tuckLegs(d);
      animate(d, 0, 0); // (wings folded from the start, even before you're near)
      setSolid(d, true);
    }
  }
  return dragonsBuilt();
}
// in flight the legs are drawn up (k = 1): back legs swept back, front ones
// folded under; k = 0: standing on them
function tuckLegs(d) {
  const { bone } = d.rig,
    k = d.tuck;
  d.tuckShown = k;
  for (const s of ["L", "R"]) {
    const thigh = bone(`Oberschenkel_${s}`),
      arm = bone(`upper_arm_${s}`);
    if (thigh) {
      pose(thigh, 0.95 * k, 0, 0);
      swing(bone(`back_food_${s}`), thigh.at, 0.95 * k);
    }
    if (arm) {
      pose(arm, 0.6 * k, 0, 0);
      swing(bone(`Hand_${s}`), arm.at, 0.6 * k);
    }
  }
}
function pickWay(d) {
  let w;
  do w = WAYS[Math.floor(Math.random() * WAYS.length)];
  while (w === d.way && WAYS.length > 1);
  d.way = w;
  d.wayT = w.circle ? 25 + Math.random() * 25 : 0;
  d.circA = Math.atan2(d.x - w.x, d.z - w.z);
}

// ---------------------------------------------------------------- flying (the wild ones)
// How high the land (or the sea) is, in whichever world (x, z) is in, and
// whether it's dry: the isles know their own; the city and the Himalayas are
// asked of main.js (setDragonWorld: (x, z, realm, y) => { y, water }).
let landAt = null;
export function setDragonWorld(fn) { landAt = fn; }
const _land = { y: 0, dry: true };
function land(x, z) {
  if (!tame || tame.realm === "isle" || !landAt || inIsleBox(x, z)) {
    const raw = isleGround(x - ISLE.x, z - ISLE.z);
    _land.y = Math.max(0, raw);
    _land.dry = raw >= 0.8;
  } else {
    const g = landAt(x, z, tame.realm, tame.y);
    _land.y = g.y;
    _land.dry = !g.water;
  }
  return _land;
}
const ground = (x, z) => land(x, z).y;
function fly(d, dt) {
  const w = d.way;
  // where to steer for: the place itself, or round it (a peak: circled for a while)
  let tx = w.x,
    tz = w.z;
  const dist = Math.hypot(w.x - d.x, w.z - d.z);
  if (w.circle && dist < w.circle * 1.6) {
    d.circA += (d.speed / w.circle) * dt;
    tx = w.x + Math.sin(d.circA + 0.5) * w.circle;
    tz = w.z + Math.cos(d.circA + 0.5) * w.circle;
    if ((d.wayT -= dt) < 0) pickWay(d);
  } else if (!w.circle && dist < 220) pickWay(d);
  // (out past the islands: back in toward the middle)
  if (
    Math.abs(d.x - ISLE.x) > ISLE.ext - 900 ||
    Math.abs(d.z - ISLE.z) > ISLE.ext - 900
  ) {
    tx = ISLE.x;
    tz = ISLE.z;
  }
  const want = Math.atan2(tx - d.x, tz - d.z);
  const turnT = clamp(angDiff(want, d.h) * 0.7, -0.42, 0.42);
  d.turn += (turnT - d.turn) * Math.min(1, dt * 1.5);
  d.h += d.turn * dt;
  // height: the place's, and always well clear of the land ahead
  let wantY = w.y;
  const sx = Math.sin(d.h),
    sz = Math.cos(d.h);
  // (looking further ahead the faster it's going: cliffs come up quickly)
  for (const a of [0, 60, 140, 260, 420, 650])
    wantY = Math.max(
      wantY,
      ground(d.x + sx * a * (d.speed / 32), d.z + sz * a * (d.speed / 32)) +
        (a < 150 ? 90 : 75),
    );
  // a wall of rock right ahead: climb hard (beating), and ease off the speed
  const gap = wantY - d.y;
  const vyT = clamp(gap * 0.25, -13, gap > 40 ? 16 : 9);
  d.vy += (vyT - d.vy) * Math.min(1, dt * (gap > 40 ? 1.8 : 0.9));
  // wings: beat when climbing (or slow), glide when coming down; on the level,
  // a spell of beating, then a long glide
  if ((d.cycleT -= dt) < 0) {
    d.flapping = !d.flapping;
    d.cycleT = d.flapping ? 4 + Math.random() * 4 : 6 + Math.random() * 8;
  }
  const beat =
    d.vy > 2.5 || d.speed < DRAGON.speed[0] + 2 || (d.flapping && d.vy > -3);
  const ampT = beat ? (d.vy > 4 ? 0.75 : 0.58) : 0;
  d.amp += (ampT - d.amp) * Math.min(1, dt * (ampT > d.amp ? 1.6 : 0.9));
  d.phase +=
    dt * Math.PI * 2 * DRAGON.beat * (0.35 + 0.65 * Math.min(1, d.amp / 0.5));
  // speed: picks up gliding down, drops climbing
  const spT = clamp(
    34 - d.vy * 1.4 - d.amp * 4,
    DRAGON.speed[0],
    DRAGON.speed[1],
  );
  d.speed += (spT - d.speed) * Math.min(1, dt * 0.4);
  d.pitch = Math.atan2(d.vy, d.speed);
  d.bank += (-d.turn * 1.5 - d.bank) * Math.min(1, dt * 2);
  const ch = Math.cos(d.pitch);
  d.x += sx * d.speed * ch * dt;
  d.z += sz * d.speed * ch * dt;
  d.y += d.vy * dt;
  // (the body rises a little on each downstroke)
  const bob = -Math.sin(d.phase + 0.6) * d.amp * 0.9;
  d.holder.position.set(d.x, d.y + bob, d.z);
  B.Quaternion.RotationYawPitchRollToRef(
    d.h,
    -d.pitch,
    d.bank,
    d.holder.rotationQuaternion,
  );
}

// ---------------------------------------------------------------- flying (the tame one)
// K: which way it's being told to go ({ fwd, back, left, right, up, down },
// from your keys, or from homeKeys when it's flying itself home).
// It can hover (beating hard, the body tipped up), so there's no stalling;
// slow enough over dry land and coming down, it lands; faster, it skims the
// ground or the sea and won't go through it. Out by the sea mist it turns
// back (a dragon won't fly into it): the return value says so.
const NO_KEYS = {};
function steer(d, dt, K) {
  const R = DRAGON.ride;
  const sx = Math.sin(d.h),
    sz = Math.cos(d.h);
  let mist = false;
  if (d.onGround) {
    // standing: turning on the spot; up / forward: off it goes
    const tT = ((K.right ? 1 : 0) - (K.left ? 1 : 0)) * 0.75;
    d.turn += (tT - d.turn) * Math.min(1, dt * 4);
    d.h += d.turn * dt;
    d.speed = 0;
    d.vy = 0;
    d.nose = 0;
    if (K.up || K.fwd || (d.top && !roofUnder(d))) {
      d.top = 0;
      d.onGround = false;
      d.vy = K.up ? 10 : 6;
      d.speed = K.fwd ? 12 : 0;
      d.amp = 0.75; // (a great downstroke to lift off)
      d.phase = -Math.PI / 2;
      setSolid(d, false);
    }
  } else {
    const sp = d.speed;
    // speed: W beats harder, S holds back (down to a hover); left alone it
    // settles back toward an easy cruise (or keeps hovering)
    if (K.fwd) d.speed = Math.min(R.max, sp + 10 * dt);
    else if (K.back) d.speed = Math.max(0, sp - 14 * dt);
    else if (sp > R.cruise) d.speed = Math.max(R.cruise, sp - 3 * dt);
    else if (sp > 8) d.speed = Math.min(R.cruise, sp + 2 * dt);
    // the nose: ↑ tips it up, ↓ down; let go and it eases back to level.
    // It points the flight: nose up climbs (and bleeds speed), nose down
    // dives (and picks it up)
    if (!Number.isFinite(d.nose)) d.nose = 0; // (unset)
    const nT = K.noseUp ? R.noseMax[1] : K.noseDown ? -R.noseMax[0] : null;
    if (nT !== null)
      d.nose += clamp(nT - d.nose, -R.noseRate * dt, R.noseRate * dt);
    else d.nose -= clamp(d.nose, -R.noseRate * 0.6 * dt, R.noseRate * 0.6 * dt);
    if (d.nose > 0.05)
      d.speed = Math.max(6, d.speed - 9.8 * Math.sin(d.nose) * 0.6 * dt);
    // up and down: Space climbs (flapping), Shift glides down (faster the
    // steeper), on top of where the nose points
    const vyT =
      d.speed * Math.sin(d.nose) + (K.up ? R.climb : K.down ? -R.sink : 0);
    d.vy += (vyT - d.vy) * Math.min(1, dt * 2.2);
    if (d.vy < -5 && d.speed > 8)
      d.speed = Math.min(R.dive, d.speed - d.vy * 0.45 * dt);
    if (d.vy > 4 && d.speed > 22) d.speed -= 2.5 * dt;
    // turning: tighter when slow
    const rate =
      R.turn[0] + (R.turn[1] - R.turn[0]) * clamp(d.speed / R.max, 0, 1);
    let tT = ((K.right ? 1 : 0) - (K.left ? 1 : 0)) * rate;
    // out by the mist (or past the outer islets to the south): back round
    // toward the middle of the isles, and no further out
    // (ridden, it flies on through the mist: main.js carries you across.
    // South of the isles there's nothing to fly to)
    const u = d.x - ISLE.x,
      v = d.z - ISLE.z;
    let out = -1e9;
    if (d.realm === "isle") {
      out = -(v + ISLE.ext - 1000);
      if (d.mode !== "ridden") {
        const gp = gatePast(u, v);
        out = Math.max(out, gp.w, gp.e, gp.n);
      }
    }
    if (out > -380) {
      mist = true;
      const home = Math.atan2(-u, -v);
      tT = clamp(angDiff(home, d.h) * 2, -R.turn[0], R.turn[0]);
      d.speed = Math.min(d.speed, 26);
      if (out > -140) {
        // (pushed back in toward the middle: never through)
        const l = Math.hypot(u, v) || 1,
          k = Math.min(out + 140, 30 * dt + 2);
        d.x -= (u / l) * k;
        d.z -= (v / l) * k;
      }
    }
    d.turn += (tT - d.turn) * Math.min(1, dt * 3);
    d.h += d.turn * dt;
    const ox = d.x,
      oz = d.z;
    const ch = Math.cos(Math.atan2(d.vy, Math.max(d.speed, 1)));
    d.x += Math.sin(d.h) * d.speed * ch * dt;
    d.z += Math.cos(d.h) * d.speed * ch * dt;
    d.y += d.vy * dt;
    // (over the Himalayas: high enough to clear Everest)
    d.y = Math.min(d.y, d.realm === "him" ? Math.max(R.ceiling, himH(HIM.x + 150, HIM.z + 2350) + 400) : R.ceiling);
    // a hillside is a wall, not a ramp: it never carries the dragon up a slope
    // by itself — you take it up (Space, or the nose up)
    hillWall(d, ox, oz);
    // houses and trees: its body won't go through them (from above it can
    // settle on a roof or the treetops)
    const perch = bodyHits(d);
    // the ground (or the sea): land on it, or skim it
    const { y: g, dry } = land(d.x, d.z);
    let floor = g + STAND + (dry ? 0 : 1.2); // (over the water: feet just clear of it)
    const onTop = perch > floor;
    if (onTop) floor = perch;
    if (d.y <= floor) {
      // (down on the ground, or on a roof; not in the treetops)
      const roof = onTop && onRoof && (d.mode === "ridden" || d.goal);
      if ((roof || (!onTop && dry)) && d.speed < R.land && !K.up) {
        d.onGround = true;
        d.top = roof ? perch + 0.6 : 0;
        d.speed = 0;
        d.turn *= 0.3;
        if (dt > 0 && d.vy < -6) sfx.bump(Math.min(10, -d.vy * 0.6), "wall");
        d.vy = 0;
      } else {
        d.y = floor;
        if (d.vy < 0) d.vy = 0;
      }
    }
  }
  // the body: standing, it follows the slope (front feet to hind); flying,
  // nose up as it climbs, tipped right up when hovering, banked into turns
  let pitchT, bankT;
  if (d.onGround) {
    const gF = ground(d.x + sx * 3.1, d.z + sz * 3.1),
      gB = ground(d.x - sx * 1.4, d.z - sz * 1.4),
      gC = ground(d.x, d.z);
    d.y = d.top || Math.max(gC, (gF + gB) / 2) + STAND;
    pitchT = d.top ? 0 : clamp(Math.atan2(gF - gB, 4.5), -0.3, 0.3);
    bankT = 0;
  } else {
    pitchT =
      Math.atan2(d.vy, Math.max(d.speed, 10)) * 0.85 +
      0.32 * (1 - Math.min(1, d.speed / 16));
    // ridden: the body follows the nose you've set with the arrows, right up
    // to standing on its tail (even once the climb has bled off its speed)
    if (d.nose > 0) pitchT = Math.max(pitchT, d.nose);
    else if (d.nose < 0) pitchT = Math.min(pitchT, d.nose);
    bankT = -d.turn * clamp(d.speed / 26, 0.25, 1.3);
  }
  const kp = Math.min(1, dt * 3);
  d.pitch += (pitchT - d.pitch) * kp;
  d.bank += (bankT - d.bank) * kp;
  // the wings: folded on the ground; beating hard to hover or climb; steady
  // while pushing on; spells of gliding when cruising; held out in a dive
  let ampT = 0,
    beatK = 1;
  if (!d.onGround) {
    if ((d.cycleT -= dt) < 0) {
      d.flapping = !d.flapping;
      d.cycleT = d.flapping ? 3 + Math.random() * 3 : 4 + Math.random() * 5;
    }
    if (d.speed < 12) {
      ampT = 0.72;
      beatK = 1.55;
    } else if (d.vy > 3) {
      ampT = 0.75;
      beatK = 1.15;
    } else if (d.vy < -4) ampT = 0;
    else if (K.fwd) ampT = 0.6;
    else ampT = d.flapping ? 0.5 : 0;
  }
  d.amp += (ampT - d.amp) * Math.min(1, dt * (ampT > d.amp ? 2.2 : 1.1));
  d.beatK += (beatK - d.beatK) * Math.min(1, dt * 2);
  d.phase +=
    dt *
    Math.PI *
    2 *
    DRAGON.beat *
    d.beatK *
    (0.35 + 0.65 * Math.min(1, d.amp / 0.5));
  // wings fold once it's down (and open at once to take off); legs come down
  // for landing — low and slow — and go up once it's away
  const agl = d.top ? 0 : d.y - ground(d.x, d.z) - STAND;
  d.fold +=
    ((d.onGround ? 1 : 0) - d.fold) * Math.min(1, dt * (d.onGround ? 1.3 : 4));
  const legsDown = d.onGround || (agl < 14 && d.speed < 18);
  d.tuck += ((legsDown ? 0 : 1) - d.tuck) * Math.min(1, dt * 1.6);
  const bob = d.onGround
    ? Math.sin(t0 * 1.3) * 0.03
    : -Math.sin(d.phase + 0.6) * d.amp * 0.9;
  d.holder.position.set(d.x, d.y + bob, d.z);
  B.Quaternion.RotationYawPitchRollToRef(
    d.h,
    -d.pitch,
    d.bank,
    d.holder.rotationQuaternion,
  );
  return {
    x: d.x,
    y: d.y,
    z: d.z,
    h: d.h,
    pitch: d.pitch,
    speed: d.speed,
    vy: d.vy,
    onGround: !!d.onGround,
    amp: d.amp, // how hard the wings beat (0: held out, gliding)
    agl: Math.max(0, agl),
    mist,
  };
}
// ---------------------------------------------------------------- bumping into things (ridden)
const NOSE = 7, // m: how far ahead of the body's middle its head reaches
  STEEP = 0.18, // a slope steeper than this (≈10°) is a wall to it
  BODY_R = 2.4, // m: its body's half-width
  BODY_AHEAD = 2.2; // m: the body's middle is this far ahead of its pivot
// would the body (or the head) be in the hillside at (x, z), heading (ux, uz)?
function hillBlocked(d, x, z, ux, uz) {
  const gC = ground(x, z),
    gN = ground(x + ux * NOSE, z + uz * NOSE);
  if (gC + STAND <= d.y + 0.05 && gN + 1.2 <= d.y) return false; // clear of it
  const up = (ground(x + ux * 4, z + uz * 4) - ground(x - ux * 4, z - uz * 4)) / 8;
  return up > STEEP;
}
// moved from (ox, oz) into a steep slope: slide along it (across the slope)
// if that way's clear, else stay put; either way it loses the speed it had
// into the hill
function hillWall(d, ox, oz) {
  const mx = d.x - ox,
    mz = d.z - oz,
    run = Math.hypot(mx, mz);
  if (run < 1e-4) return;
  if (!hillBlocked(d, d.x, d.z, mx / run, mz / run)) return;
  const gx = ground(d.x + 3, d.z) - ground(d.x - 3, d.z),
    gz = ground(d.x, d.z + 3) - ground(d.x, d.z - 3),
    gl = Math.hypot(gx, gz) || 1;
  let tx = -gz / gl,
    tz = gx / gl,
    along = mx * tx + mz * tz;
  if (along < 0) {
    tx = -tx;
    tz = -tz;
    along = -along;
  }
  const sx = ox + tx * along,
    sz = oz + tz * along;
  if (along > 0.01 && !hillBlocked(d, sx, sz, tx, tz)) {
    d.x = sx;
    d.z = sz;
  } else {
    d.x = ox;
    d.z = oz;
    along = 0;
  }
  const keep = along / run; // 0 head on … 1 grazing
  bump(d, d.speed * (1 - keep));
  d.speed *= keep;
}
// The body against houses (any solid) and trees: pushed back out of them,
// losing speed. Coming down on top of one it settles there instead.
// → the height its middle can rest at on a roof / the treetops (0: none)
const _b = { x: 0, z: 0 };
let onRoof = false; // (what bodyHits says it can rest on is a roof, not the treetops)
// is the roof it's standing on still there?
function roofUnder(d) {
  for (const s of query(d.x - 2, d.x + 2, d.z - 2, d.z + 2)) if (!s.vehicle && Math.abs(s.maxY + STAND - d.top) < 1.2) return true;
  return false;
}
// the highest thing built round (x, z)
function tallest(x, z) {
  let y = 0;
  for (const s of query(x - 12, x + 12, z - 12, z + 12)) y = Math.max(y, s.maxY);
  return y;
}
// Open, dry, level ground to come down on, as near as there is (null: none)
function openGround(x0, z0) {
  for (let r = 0; r <= 260; r += 13)
    for (let k = 0, n = Math.max(1, Math.round(r / 2.5)); k < n; k++) {
      const a = (k / n) * Math.PI * 2,
        x = x0 + Math.cos(a) * r,
        z = z0 + Math.sin(a) * r,
        { y, dry } = land(x, z);
      if (!dry) continue;
      let ok = true;
      for (const [ax, az] of [[6, 0], [-6, 0], [0, 6], [0, -6]]) {
        const q = land(x + ax, z + az);
        if (!q.dry || Math.abs(q.y - y) > 1.2) ok = false;
      }
      if (!ok) continue;
      for (const s of query(x - 8, x + 8, z - 8, z + 8)) if (s.maxY > y + 0.4) { ok = false; break; }
      if (ok) return { x, z, h: a };
    }
  return null;
}
function bodyHits(d) {
  const fx = Math.sin(d.h),
    fz = Math.cos(d.h);
  const bx = (_b.x = d.x + fx * BODY_AHEAD),
    bz = (_b.z = d.z + fz * BODY_AHEAD);
  const yb = d.y - STAND + 0.6, // its belly (legs tucked)
    yt = d.y + 2.4; // its back
  let perch = 0,
    pushed = 0;
  onRoof = false;
  for (const s of query(bx - BODY_R - 0.1, bx + BODY_R + 0.1, bz - BODY_R - 0.1, bz + BODY_R + 0.1)) {
    if (s.walkOver || s.vehicle || s.maxY <= yb || s.minY >= yt) continue;
    if (!circleHit(s, _b.x, _b.z, BODY_R)) continue;
    if (yb > s.maxY - 1.5) {
      perch = Math.max(perch, s.maxY + STAND - 0.6);
      onRoof = true;
      continue;
    }
    const px = _b.x,
      pz = _b.z;
    if (pushOut(s, _b, BODY_R)) pushed += Math.hypot(_b.x - px, _b.z - pz);
  }
  const top = canopyTop(_b.x, _b.z, BODY_R);
  if (top > 0 && yb > top - 2.5) {
    if (top + STAND - 0.6 > perch) onRoof = false;
    perch = Math.max(perch, top + STAND - 0.6);
  }
  else pushed += pushCircle(_b, BODY_R, yb, yt, true);
  if (pushed > 0) {
    d.x += _b.x - bx;
    d.z += _b.z - bz;
    bump(d, d.speed * 0.5);
    d.speed *= 0.6;
  }
  return perch;
}
// a thump when it hits something hard enough (not every frame it's pressed on)
function bump(d, sp) {
  const now = performance.now();
  if (sp < 6 || now - (d.bumpAt || 0) < 700) return;
  d.bumpAt = now;
  sfx.bump(Math.min(10, sp * 0.25), "wall");
}

// standing still: a solid body to walk round (not when it's flying)
function setSolid(d, on) {
  if (d.solid) {
    removeSolid(d.solid);
    d.solid = null;
  }
  if (!on) return;
  const sx = Math.sin(d.h),
    sz = Math.cos(d.h),
    g = d.top ? d.top - STAND : ground(d.x, d.z);
  d.solid = addSolidR(
    d.x + sx * 0.9,
    d.z + sz * 0.9,
    d.h,
    1.3,
    4.6,
    g - 1,
    g + 3.6,
  );
}
// Flying itself home: up clear of the land, across to its perch, down onto it.
function homeKeys(d) {
  const p = d.goal || d.perch,
    dx = p.x - d.x,
    dz = p.z - d.z,
    dist = Math.hypot(dx, dz);
  const K = {};
  const want = Math.atan2(dx, dz),
    off = angDiff(want, d.h);
  if (dist > 25) {
    if (off > 0.08) K.right = true;
    else if (off < -0.08) K.left = true;
  }
  // how high: well over the land on the way (looking ahead), then down
  const sx = Math.sin(d.h),
    sz = Math.cos(d.h);
  let clear = 0;
  for (const a of [0, 60, 150, 300])
    clear = Math.max(clear, ground(d.x + sx * a, d.z + sz * a), d.goal ? tallest(d.x + sx * a, d.z + sz * a) : 0);
  const gy = ground(p.x, p.z);
  const wantY =
    dist > 260
      ? clear + 70
      : dist > 40
        ? Math.max(clear + 25, gy + 35)
        : dist > 10
          ? gy + 14
          : gy;
  if (d.y < wantY - 4) K.up = true;
  else if (d.y > wantY + 6 && dist < 260) K.down = true;
  // speed: on across (slowly while it comes round), slowing to a hover over the perch
  let spT = clamp(dist * 0.12, 2, 40);
  if (Math.abs(off) > 0.8) spT = Math.min(spT, 12);
  if (d.speed < spT - 1) K.fwd = true;
  else if (d.speed > spT + 2) K.back = true;
  return K;
}

// ---------------------------------------------------------------- the bones, this frame
function animate(d, t, dt) {
  const A = d.amp,
    ph = d.phase,
    F = d.fold,
    G = 1 - F;
  for (const s of d.wings) {
    const sg = s.k === "L" ? 1 : -1;
    // the shoulder: up and down about the body's length, held a little up
    // (dihedral) when gliding; swept back a touch on the upstroke
    const lift =
      G * (0.12 + A * Math.sin(ph) + (A < 0.05 ? 0.03 * Math.sin(t * 0.9) : 0));
    const sweep = G * 0.28 * A * Math.max(0, Math.cos(ph));
    pose(s.root, 0, sg * sweep, sg * lift);
    // the wave runs out along the fingers, each a little behind the last
    // (blended with the folded pose: they fold up as it lands)
    s.f1.forEach((b, i) =>
      pose(
        b,
        0,
        sg * FOLD.f1[i][0] * F,
        sg * (FOLD.f1[i][1] * F + G * (0.32 * A * Math.sin(ph - 0.7) + 0.03)),
      ),
    );
    s.f2.forEach((b, i) =>
      pose(
        b,
        0,
        sg * FOLD.f2[i][0] * F,
        sg * (FOLD.f2[i][1] * F + G * (0.26 * A * Math.sin(ph - 1.3) + 0.04)),
      ),
    );
    s.f3.forEach((b, i) =>
      pose(
        b,
        0,
        sg * FOLD.f3[i][0] * F,
        sg * (FOLD.f3[i][1] * F + G * (0.2 * A * Math.sin(ph - 1.9) + 0.05)),
      ),
    );
  }
  // standing: now and then it looks round
  if (F > 0.5) {
    if ((d.lookT -= dt) < 0) {
      d.lookT = 2.5 + Math.random() * 5;
      d.lookTo = Math.random() < 0.35 ? 0 : (Math.random() - 0.5) * 1.6;
    }
  } else d.lookTo = 0;
  d.look += (d.lookTo - d.look) * Math.min(1, dt * 1.2);
  // the tail: a slow swing, trailing out of the turn, bending with the climb
  d.tail.forEach((b, i) =>
    pose(
      b,
      -d.pitch * 0.15 * G - 0.03 * Math.sin(ph - i),
      -d.turn * 0.35 +
        (0.09 + 0.05 * F) * Math.sin(t * (1.1 - 0.5 * F) - i * 0.8),
      0,
    ),
  );
  // the neck: head up a little, looking into the turn (or round about)
  d.neck.forEach((b, i) =>
    pose(
      b,
      -0.06 +
        (i === 0 ? 0.04 * Math.sin(ph + 1) * A : 0) +
        F * 0.03 * Math.sin(t * 1.3 + i),
      -d.turn * 0.3 + d.look * 0.25,
      0,
    ),
  );
  d.jawOpen +=
    ((d.roaring > 0 || d.breathing ? 1 : 0) - d.jawOpen) * Math.min(1, dt * 6);
  pose(d.jaw, d.jawOpen * 0.55, 0, 0);
  if (Math.abs(d.tuck - d.tuckShown) > 0.002) tuckLegs(d);
}

// ---------------------------------------------------------------- per frame
// (away: you're not in the isles: only the tame one, if it's come with you)
export function updateDragons(dt, cam, away = false) {
  if (away ? !tame || tame.realm === "isle" : !dragons.length && !tame) return;
  t0 += dt;
  const c = cam.position;
  const fwd = cam.getDirection(B.Axis.Z),
    fh = Math.atan2(fwd.x, fwd.z);
  const pan = (x, z) => Math.sin(angDiff(Math.atan2(x - c.x, z - c.z), fh));
  let nearest = null,
    nd = 1e9;
  const all = away ? [tame] : tame && tame.realm === "isle" ? dragons.concat([tame]) : dragons;
  all.forEach((d) => {
    if (d !== tame) fly(d, dt);
    else if (d.mode === "home") {
      steer(d, dt, homeKeys(d));
      if (d.onGround) {
        // down: settle facing the way it stood
        d.mode = "perched";
        d.goal = null;
        d.idleT = 0;
        setSolid(d, true);
      }
    } else if (d.mode === "perched") {
      // (back round to face the way it stood, once it's home)
      // (in another world it waits for you, however long)
      const atHome = d.realm === "isle" && Math.hypot(d.x - d.perch.x, d.z - d.perch.z) < 40;
      const off = atHome ? angDiff(d.perch.h, d.h) : 0;
      steer(
        d,
        dt,
        off > 0.1 ? { right: true } : off < -0.1 ? { left: true } : NO_KEYS,
      );
      if (Math.abs(off) > 0.1 && d.solid) setSolid(d, true);
      // left somewhere else (and you far off): it flies home
      const gone = d.realm === "isle" && Math.hypot(d.x - c.x, d.z - c.z) > 900;
      d.idleT = atHome || !gone ? 0 : d.idleT + dt;
      if (d.idleT > DRAGON.ride.wait) {
        d.mode = "home";
        steer(d, dt, { up: true });
      }
    }
    // (ridden: rideDragon moved it, before this)
    const dist = Math.hypot(d.x - c.x, d.y - c.y, d.z - c.z);
    const shown = dist < DRAGON.shown;
    if (shown !== d.shown) {
      d.holder.setEnabled(shown);
      d.shown = shown;
    }
    if (shown && dist < DRAGON.posed) animate(d, t0, dt);
    if (dist < nd && d.mode !== "ridden") {
      nd = dist;
      nearest = d;
    }
    // a great wing-beat close by: heard at the bottom of each downstroke
    const s = Math.sin(d.phase);
    // (the one you ride: every beat, even the gentle ones, and a little louder)
    const ridden = d.mode === "ridden";
    if (
      (d.beatSide || 0) > -0.6 &&
      s <= -0.6 &&
      d.amp > (ridden ? 0.15 : 0.3) &&
      dist < 160
    )
      sfx.wingbeat(
        ridden ? Math.max(0, dist - 20) : dist,
        ridden ? 0 : pan(d.x, d.z),
      );
    d.beatSide = s;
    // low over a village: everyone runs (not from the chief's own dragon)
    if (d !== tame && d.y - Math.max(0, isleGround(d.x - ISLE.x, d.z - ISLE.z)) < 140)
      for (const st of SETTLEMENTS)
        if (
          Math.hypot(d.x - (ISLE.x + st.u), d.z - (ISLE.z + st.v)) <
          st.r + 150
        )
          folkScare(d.x, d.z, st.r + 200);
    d.roaring = Math.max(0, d.roaring - dt);
  });
  // now and then the nearest one roars (if it's near enough to hear)
  if ((roarT -= dt) < 0) {
    roarT = DRAGON.roar[0] + Math.random() * (DRAGON.roar[1] - DRAGON.roar[0]);
    if (nearest && nd < DRAGON.hear) {
      nearest.roaring = 1.8;
      sfx.roar(nd, pan(nearest.x, nearest.z));
    }
  }
}
// where they are (for the map)
export const dragonSpots = () =>
  dragons.map((d) => ({ x: d.x, z: d.z, h: d.h }));

// ---------------------------------------------------------------- riding the tame one
// The world's changed (to: false the city, "him", "isle"). Ridden, it comes
// too; left behind out there, it finds its own way home to Ravensvik.
export function dragonRealm(to) {
  const d = tame;
  if (!d || d.realm === to) return;
  if (d.mode === "ridden") {
    d.realm = to;
    d.holder.parent = to === "isle" ? d.root : null; // (the isles' root is off while you're away)
    return;
  }
  if (d.realm === "isle") return;
  setSolid(d, false);
  Object.assign(d, { realm: "isle", mode: "perched", goal: null, top: 0, onGround: true, x: d.perch.x, z: d.perch.z, h: d.perch.h, speed: 0, vy: 0, nose: 0, turn: 0, amp: 0, fold: 1, tuck: 0, idleT: 0 });
  d.holder.parent = d.root;
  steer(d, 0, NO_KEYS);
  setSolid(d, true);
}
// Put the one you're on somewhere else in the air (through the mist, over the
// pass): moved by (dx, dy, dz), turned to face h if given.
export function shiftDragon(dx, dy, dz, h = null) {
  tame.x += dx;
  tame.y += dy;
  tame.z += dz;
  if (h !== null) {
    tame.h = h;
    tame.turn = 0;
    tame.nose = 0;
    tame.vy = 0;
    tame.speed = Math.max(tame.speed, 25);
    tame.onGround = false;
    tame.top = 0;
  }
  return steer(tame, 0, NO_KEYS);
}
// where it is, for the map, once it's away from home (null: it isn't)
export const dragonAway = () => (tame && tame.realm !== "isle" && tame.mode !== "ridden" ? { x: tame.x, z: tame.z } : null);
// Standing and free to climb on, in this world: where it is, else null.
export function tameDragon(realm) {
  if (!tame || tame.realm !== realm || tame.mode !== "perched" || !tame.onGround) return null;
  return {
    x: tame.x,
    y: tame.y,
    z: tame.z,
    h: tame.h,
    holder: tame.holder,
    stand: STAND,
  };
}
// You're on: it's yours to fly (see steer). → how it stands (as rideDragon)
export function mountDragon() {
  tame.mode = "ridden";
  tame.idleT = 0;
  setSolid(tame, false);
  return steer(tame, 0, NO_KEYS);
}
// keys: the pressed keys (by code). → { x, y, z, h, pitch, speed, vy,
// onGround, agl (m of air under its feet), mist (turning back from it) }
export function rideDragon(dt, keys) {
  return steer(tame, dt, {
    fwd: keys.KeyW,
    back: keys.KeyS,
    left: keys.KeyA || keys.ArrowLeft,
    right: keys.KeyD || keys.ArrowRight,
    noseUp: keys.ArrowUp,
    noseDown: keys.ArrowDown,
    up: keys.Space,
    down: keys.ShiftLeft || keys.ShiftRight || keys.KeyC,
  });
}
// You're off. On the ground it waits where it is (and in a while, if you
// wander off, flies home); in the air it flies itself home.
export function dismountDragon() {
  breatheFire(0, false);
  if (tame.onGround) {
    tame.mode = "perched";
    tame.idleT = 0;
    setSolid(tame, true);
  } else {
    // (in another world: down near where you left it, to wait for you)
    tame.mode = "home";
    tame.goal = tame.realm === "isle" ? null : openGround(tame.x, tame.z) || { x: tame.x, z: tame.z, h: tame.h };
  }
}
// Left click held: the one you're on breathes fire — a jet of flame from its
// jaws (opened wide), along the way its head points, carried on at its own
// speed, swelling and fading out 35-60 m ahead. aim: the way you're looking,
// which it turns the jet to as far as its neck goes. → while it breathes, where
// the jet starts and its way ({ x, y, z, dx, dy, dz }: fire.js), else null.
let fire = null,
  flameT = 0;
const _mw = new B.Vector3(),
  _hw = new B.Vector3();
function fireSystem() {
  if (fire) return fire;
  const tex = new B.DynamicTexture("dragonFireT", 64, scene, false);
  {
    const ctx = tex.getContext(),
      g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,230,1)");
    g.addColorStop(0.35, "rgba(255,190,90,0.85)");
    g.addColorStop(0.7, "rgba(255,90,20,0.35)");
    g.addColorStop(1, "rgba(255,40,0,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    tex.update();
    tex.hasAlpha = true;
  }
  const ps = new B.ParticleSystem("dragonFire", 1400, scene);
  ps.particleTexture = tex;
  ps.emitter = new B.Vector3();
  ps.minEmitBox = new B.Vector3(-0.15, -0.15, -0.15);
  ps.maxEmitBox = new B.Vector3(0.15, 0.15, 0.15);
  ps.color1 = new B.Color4(1, 0.78, 0.35, 1);
  ps.color2 = new B.Color4(1, 0.42, 0.08, 1);
  ps.colorDead = new B.Color4(0.25, 0.06, 0.02, 0);
  ps.addSizeGradient(0, 0.5, 0.8);
  ps.addSizeGradient(0.4, 2.6, 3.4);
  ps.addSizeGradient(1, 5.5, 7.5);
  ps.minLifeTime = 0.55;
  ps.maxLifeTime = 0.95;
  ps.emitRate = 700;
  ps.minEmitPower = 0.85;
  ps.maxEmitPower = 1.15;
  ps.gravity = new B.Vector3(0, 5, 0); // (hot: it rises as it fades)
  ps.minAngularSpeed = -2;
  ps.maxAngularSpeed = 2;
  ps.blendMode = B.ParticleSystem.BLENDMODE_ADD;
  ps.direction1 = new B.Vector3();
  ps.direction2 = new B.Vector3();
  ps.updateSpeed = 1 / 60;
  drawLast(ps);
  fire = { ps, on: false };
  return fire;
}
const NECK = 0.55; // rad
export function breatheFire(dt, on, aim = null) {
  if (!tame) return null;
  const d = tame;
  if (!on) {
    if (fire && fire.on) {
      fire.ps.stop();
      fire.on = false;
      sfx.fireBreath(false);
    }
    d.breathing = false;
    return null;
  }
  const f = fireSystem();
  // from the mouth, the way the head points (head bone → mouth)
  const head = d.rig.by.head,
    mouth = d.rig.by.mouth_Cont || d.rig.by.Bone;
  head.computeWorldMatrix(true);
  mouth.computeWorldMatrix(true);
  _hw.copyFrom(head.getAbsolutePosition());
  _mw.copyFrom(mouth.getAbsolutePosition());
  const dir = _mw.subtract(_hw).normalize();
  // (aimed a little down: at the ground ahead, when it's low)
  dir.y -= 0.12;
  dir.normalize();
  if (aim) {
    const off = Math.acos(clamp(B.Vector3.Dot(dir, aim), -1, 1));
    if (off > 1e-3) B.Vector3.SlerpToRef ? B.Vector3.SlerpToRef(dir, aim, Math.min(1, NECK / off), dir) : B.Vector3.LerpToRef(dir, aim, Math.min(1, NECK / off), dir);
    dir.y -= 0.08;
    dir.normalize();
  }
  f.ps.emitter.copyFrom(_mw).addInPlace(dir.scale(0.8));
  // the jet: ~62 m/s out of its jaws, plus its own speed (so it isn't left behind)
  const ch = Math.cos(d.pitch),
    vx = Math.sin(d.h) * d.speed * ch,
    vz = Math.cos(d.h) * d.speed * ch,
    vy = d.vy;
  const sp = 62,
    spread = 5.5;
  f.ps.direction1.set(
    dir.x * sp + vx - spread,
    dir.y * sp + vy - spread,
    dir.z * sp + vz - spread,
  );
  f.ps.direction2.set(
    dir.x * sp + vx + spread,
    dir.y * sp + vy + spread,
    dir.z * sp + vz + spread,
  );
  if (!f.on) {
    f.ps.start();
    f.on = true;
    flameT = 0;
  }
  d.breathing = true;
  // the roar of it (sound/dragon-fire-breath.mp3, looped for as long as the
  // breath lasts; the synth bursts until that has loaded)
  if (!sfx.fireBreath(true) && (flameT -= dt) <= 0) {
    flameT = 0.2;
    sfx.flame(0, 0);
  }
  return { x: _mw.x, y: _mw.y, z: _mw.z, dx: dir.x, dy: dir.y, dz: dir.z };
}
// R: the one you're on roars
export function dragonRoar() {
  if (!tame || tame.roaring > 0.4) return false;
  tame.roaring = 1.8;
  sfx.roar(18, 0);
  return true;
}
