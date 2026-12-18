// broom.js — flying brooms on the castle grounds, and riding one.
//
// Six brooms wait round the castle (BROOM_SPOTS): two in the viaduct
// courtyard outside the entrance hall, two on the sky-race pitch, one by the hut
// at the forest's edge and one in the clock tower courtyard. Each hovers a hand's
// breadth under hip height, bobbing gently. Walk up to one and press E to ride
// (main.js: vehicle kind "broom").
//
// It flies with the dragon's controls (dragon.js steer): W faster (up to
// 200 km/h), S slower (down to a hover), A / D turn, Space up, Shift / C
// down, ↑ / ↓ tip the nose. Brought down slowly near the ground it settles
// into a hover where you can step off. Let go of it in the air and it sinks
// gently to the ground and waits there.
//
// Unlike the dragon it is small enough to fly round the castle, so it runs
// into walls (pushed out of solids, losing speed) and skims rooftops.
import { scene, angDiff, query, circleHit, pushOut } from "./engine.js";
import { pushCircle } from "./isleObstacles.js";
import { ISLE, isleRawH } from "./realm.js";
import { gatePast } from "./isleGen.js";
import { CASTLE, GHF, ghToLocal, PITCH, HUT } from "./castleLayout.js";
import * as sfx from "./sound.js";

export const BROOM = {
  cruise: 18, // m/s: what it settles to with nothing pressed
  max: 200 / 3.6, // m/s: flat out (W held), 200 km/h
  accel: 16, // m/s² (W)
  brake: 22, // m/s² (S)
  climb: 11, // m/s up (Space)
  sink: 14, // m/s down (Shift)
  noseMax: [0.9, 1.25], // rad: furthest the nose goes down … up
  noseRate: 1.3, // rad/s
  turn: [1.9, 0.95], // rad/s: hovering … flat out
  ceiling: 1500, // m
  hover: 0.95, // m: the handle over the ground, hovering
  land: 6, // m/s: slower than this at the ground, it settles to a hover
  r: 0.55, // m: how wide it (and you) are, for running into things
  shown: 650, // m: further off than this, not drawn
};
// the rider's origin (about 0.8 m under where they sit), from the handle's middle
export const BROOM_SEAT = [0, -0.8, -0.22];

const B = BABYLON;
const PI = Math.PI;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// ---------------------------------------------------------------- where they wait
// castle-local [X, Y] (X east, Y north) and the way the broom points
// (a castle-local direction)
const GH_A = [Math.cos(GHF.ang), Math.sin(GHF.ang)];
const PITCH_A = [Math.cos(PITCH.ang), Math.sin(PITCH.ang)];
const HUT_ANG = Math.atan2(-HUT.y, -HUT.x);
const pitchAt = (a, b) => [PITCH.x + a * PITCH_A[0] - b * PITCH_A[1], PITCH.y + a * PITCH_A[1] + b * PITCH_A[0]];
const hutAt = (a, b) => [HUT.x + a * Math.cos(HUT_ANG) - b * Math.sin(HUT_ANG), HUT.y + a * Math.sin(HUT_ANG) + b * Math.cos(HUT_ANG)];
export const BROOM_SPOTS = [
  { at: ghToLocal(53, 6), dir: GH_A, where: "the viaduct courtyard" },
  { at: ghToLocal(55, -18), dir: GH_A, where: "the viaduct courtyard" },
  { at: pitchAt(-12, 2), dir: PITCH_A, where: "the sky-race pitch" },
  { at: pitchAt(12, -2), dir: [-PITCH_A[0], -PITCH_A[1]], where: "the sky-race pitch" },
  { at: hutAt(0.5, -7.5), dir: [Math.cos(HUT_ANG), Math.sin(HUT_ANG)], where: "the hut by the forest" },
  { at: [-222, -67], dir: [1, 0], where: "the clock tower courtyard" },
];

// the ground under (x, z) for something at height y: main.js gives its
// supportHeight (the land, or the top of a floor / roof / step under you)
let groundFn = (x, z) => Math.max(0, isleRawH(x, z));
export function setBroomGround(fn) {
  groundFn = fn;
}
// the floor a broom hovers over (the sea's surface, over water)
function floorAt(x, z, y) {
  const raw = isleRawH(x, z);
  if (raw < 0.05) return 0.6; // (over the sea: skimming the waves)
  return Math.max(raw, groundFn(x, z, y));
}
// something in the way at (x, z), from just under the handle to over the rider's
// head? (anything lower it simply rises over: see floorAt)
function blockedAt(x, z, y, r) {
  for (const s of query(x - r - 0.1, x + r + 0.1, z - r - 0.1, z + r + 0.1)) {
    if (s.walkOver || s.maxY <= y - 0.1 || s.minY >= y + 1.0) continue;
    if (circleHit(s, x, z, r)) return true;
  }
  return false;
}

// ---------------------------------------------------------------- the model
// A long ash handle with a knob at the front, the bristles bound in two brass
// bands at the back. One merged mesh (three materials), cloned per broom.
let proto = null;
function makeProto() {
  const mat = (name, hex, spec = 0.08) => {
    const m = new B.StandardMaterial(name, scene);
    m.diffuseColor = B.Color3.FromHexString(hex);
    m.specularColor = new B.Color3(spec, spec, spec);
    return m;
  };
  const wood = mat("broomWood", "#6b4528", 0.18),
    straw = mat("broomStraw", "#c7a058", 0.05),
    brass = mat("broomBrass", "#b08a3c", 0.5);
  const handle = B.MeshBuilder.CreateCylinder("bH", { height: 2.05, diameterTop: 0.042, diameterBottom: 0.056, tessellation: 8 }, scene);
  handle.rotation.x = PI / 2; // (its top forward, +z)
  handle.position.z = 0.32;
  const knob = B.MeshBuilder.CreateSphere("bK", { diameter: 0.07, segments: 6 }, scene);
  knob.position.z = 1.34;
  const bristles = B.MeshBuilder.CreateCylinder("bB", { height: 0.9, diameterTop: 0.09, diameterBottom: 0.36, tessellation: 12 }, scene);
  bristles.rotation.x = PI / 2; // (narrow end forward, toward the handle)
  bristles.position.z = -1.08;
  const tips = B.MeshBuilder.CreateCylinder("bT", { height: 0.12, diameterTop: 0.36, diameterBottom: 0.3, tessellation: 12 }, scene);
  tips.rotation.x = PI / 2;
  tips.position.z = -1.59;
  const bands = [-0.7, -0.8].map((z, i) => {
    const t = B.MeshBuilder.CreateTorus("bR" + i, { diameter: 0.11 + i * 0.03, thickness: 0.026, tessellation: 12 }, scene);
    t.rotation.x = PI / 2;
    t.position.z = z;
    return t;
  });
  const w = B.Mesh.MergeMeshes([handle, knob], true, true),
    s = B.Mesh.MergeMeshes([bristles, tips], true, true),
    b = B.Mesh.MergeMeshes(bands, true, true);
  w.material = wood;
  s.material = straw;
  b.material = brass;
  const m = B.Mesh.MergeMeshes([w, s, b], true, true, undefined, false, true);
  m.name = "broomProto";
  m.isPickable = false;
  m.setEnabled(false);
  return m;
}

// ---------------------------------------------------------------- building them
const brooms = [];
let ridden = null,
  T = 0;
export const broomList = () => brooms; // (for the map, and tests)

// a clear spot near castle-local (X, Y): nothing solid round it at hip height
function clearSpot(x, z) {
  for (let ring = 0; ring <= 8; ring++) {
    const n = ring ? ring * 6 : 1;
    for (let i = 0; i < n; i++) {
      const a = (2 * PI * i) / n,
        px = x + Math.cos(a) * ring * 1.5,
        pz = z + Math.sin(a) * ring * 1.5;
      const g = floorAt(px, pz, isleRawH(px, pz) + 0.5);
      if (!blockedAt(px, pz, g + BROOM.hover, 1.2)) return [px, pz];
    }
  }
  return [x, z];
}

// parent: the isles' root (switched off with them)
export function buildBrooms(parent) {
  if (!proto) proto = makeProto();
  BROOM_SPOTS.forEach((sp, i) => {
    const [x, z] = clearSpot(ISLE.x + CASTLE.u + sp.at[0], ISLE.z + CASTLE.v + sp.at[1]);
    const holder = new B.TransformNode("broom" + i, scene);
    holder.parent = parent;
    holder.rotationQuaternion = new B.Quaternion();
    const mesh = proto.clone("broomMesh" + i, holder);
    mesh.setEnabled(true);
    mesh.isPickable = false;
    const b = {
      i,
      holder,
      mesh,
      where: sp.where,
      x,
      z,
      y: 0,
      h: Math.atan2(sp.dir[0], sp.dir[1]),
      speed: 0,
      vy: 0,
      nose: 0,
      turn: 0,
      pitch: 0,
      bank: 0,
      parked: true, // (hovering still, over the ground)
      settling: false, // (let go of in the air: sinking down to a hover)
      seed: Math.random() * 10,
      shown: true,
      bump: 0,
      mist: false,
    };
    b.y = floorAt(x, z, isleRawH(x, z) + 0.5) + BROOM.hover;
    place(b, 0);
    brooms.push(b);
  });
  return brooms.length;
}

// the holder where the broom is (bob: hovering's gentle rise and fall)
function place(b, bob) {
  b.holder.position.set(b.x, b.y + bob, b.z);
  B.Quaternion.RotationYawPitchRollToRef(b.h, -b.pitch, b.bank, b.holder.rotationQuaternion);
}

// ---------------------------------------------------------------- flying
// moved by (dx, dz) in steps no longer than 0.5 m, pushed out of anything in
// the way → how far it was pushed (0: a clear run)
const _c = { x: 0, z: 0 };
function moveThrough(b, dx, dz) {
  const L = Math.hypot(dx, dz),
    n = Math.max(1, Math.ceil(L / 0.5)),
    r = BROOM.r;
  let hit = 0;
  for (let k = 0; k < n; k++) {
    b.x += dx / n;
    b.z += dz / n;
    _c.x = b.x;
    _c.z = b.z;
    for (const s of query(b.x - r - 0.1, b.x + r + 0.1, b.z - r - 0.1, b.z + r + 0.1)) {
      if (s.walkOver || s.maxY <= b.y - 0.1 || s.minY >= b.y + 1.0) continue;
      const ox = _c.x,
        oz = _c.z;
      if (pushOut(s, _c, r)) hit += Math.hypot(_c.x - ox, _c.z - oz);
    }
    hit += pushCircle(_c, r, b.y - 0.1, b.y + 1.0); // (tree trunks and boulders, out on the isles)
    b.x = _c.x;
    b.z = _c.z;
  }
  return hit;
}

// K: { fwd, back, left, right, noseUp, noseDown, up, down } (as the dragon's)
function steer(b, dt, K) {
  const R = BROOM;
  b.bump = 0;
  b.mist = false;
  if (b.parked) {
    // hovering still: turning on the spot; up / forward and away it goes
    const tT = ((K.right ? 1 : 0) - (K.left ? 1 : 0)) * 1.4;
    b.turn += (tT - b.turn) * Math.min(1, dt * 5);
    b.h += b.turn * dt;
    b.speed = 0;
    b.vy = 0;
    b.nose = 0;
    b.y = floorAt(b.x, b.z, b.y - 0.5) + R.hover;
    if (K.up || K.fwd) {
      b.parked = false;
      b.vy = K.up ? 5 : 1.5;
      b.speed = K.fwd ? 5 : 0;
    }
  } else {
    const sp = b.speed;
    // speed: W pushes on, S holds back (down to a hover); left alone it
    // settles back toward an easy cruise (or keeps hovering)
    if (b.settling) b.speed = Math.max(0, sp - 8 * dt); // (riderless: slowing)
    else if (K.fwd) b.speed = Math.min(R.max, sp + R.accel * dt);
    else if (K.back) b.speed = Math.max(0, sp - R.brake * dt);
    else if (sp > R.cruise) b.speed = Math.max(R.cruise, sp - 4 * dt);
    else if (sp > 4) b.speed = Math.min(R.cruise, sp + 3 * dt);
    // the nose: ↑ tips it up, ↓ down; let go and it eases back to level
    const nT = K.noseUp ? R.noseMax[1] : K.noseDown ? -R.noseMax[0] : null;
    if (nT !== null) b.nose += clamp(nT - b.nose, -R.noseRate * dt, R.noseRate * dt);
    else b.nose -= clamp(b.nose, -R.noseRate * 0.7 * dt, R.noseRate * 0.7 * dt);
    if (b.nose > 0.05) b.speed = Math.max(3, b.speed - 9.8 * Math.sin(b.nose) * 0.4 * dt);
    // up and down: Space climbs, Shift sinks, on top of where the nose points
    const vyT = b.settling ? -3 : b.speed * Math.sin(b.nose) + (K.up ? R.climb : K.down ? -R.sink : 0);
    b.vy += (vyT - b.vy) * Math.min(1, dt * 3);
    if (b.vy < -5 && b.speed > 6) b.speed = Math.min(R.max, b.speed - b.vy * 0.35 * dt);
    // turning: tighter when slow
    const rate = R.turn[0] + (R.turn[1] - R.turn[0]) * clamp(b.speed / R.max, 0, 1);
    let tT = ((K.right ? 1 : 0) - (K.left ? 1 : 0)) * rate;
    // out by the sea mist: back round toward the middle of the isles
    const u = b.x - ISLE.x,
      v = b.z - ISLE.z,
      gp = gatePast(u, v);
    const out = Math.max(gp.w, gp.e, gp.n, -(v + ISLE.ext - 1000));
    if (out > -380) {
      b.mist = true;
      const home = Math.atan2(-u, -v);
      tT = clamp(angDiff(home, b.h) * 2, -R.turn[0], R.turn[0]);
      b.speed = Math.min(b.speed, 26);
      if (out > -140) {
        const l = Math.hypot(u, v) || 1,
          k = Math.min(out + 140, 30 * dt + 2);
        b.x -= (u / l) * k;
        b.z -= (v / l) * k;
      }
    }
    b.turn += (tT - b.turn) * Math.min(1, dt * 4);
    b.h += b.turn * dt;
    const ch = Math.cos(Math.atan2(b.vy, Math.max(b.speed, 1)));
    const hit = moveThrough(b, Math.sin(b.h) * b.speed * ch * dt, Math.cos(b.h) * b.speed * ch * dt);
    if (hit > 0.02 && b.speed > 6) {
      // ran into a wall: knocked back to a crawl
      b.bump = b.speed;
      b.speed *= 0.3;
    }
    b.y = Math.min(b.y + b.vy * dt, R.ceiling);
    // the ground (or a roof, or the sea): settle to a hover on it, or skim it
    const floor = floorAt(b.x, b.z, b.y - 0.5) + R.hover;
    if (b.y <= floor) {
      if (b.speed < R.land && !K.up) {
        b.parked = true;
        if (b.vy < -6) b.bump = Math.max(b.bump, -b.vy);
        b.speed = 0;
        b.turn *= 0.3;
      }
      b.y = floor;
      if (b.vy < 0) b.vy = 0;
    }
  }
  // the broom: nose up as it climbs, banked into turns
  const pitchT = b.parked ? 0 : Math.atan2(b.vy, Math.max(b.speed, 8)) * 0.8 + (b.nose > 0 ? Math.max(0, b.nose - 0.2) : Math.min(0, b.nose + 0.2)) * 0.6;
  const bankT = b.parked ? 0 : -b.turn * clamp(b.speed / 20, 0.3, 1.2) * 0.6;
  const kp = Math.min(1, dt * 4);
  b.pitch += (pitchT - b.pitch) * kp;
  b.bank += (bankT - b.bank) * kp;
  if (b.bump > 0 && b === ridden) sfx.bump(Math.min(10, b.bump * 0.25), "wall");
  place(b, b.parked ? Math.sin(T * 1.7 + b.seed) * 0.04 : 0);
  return info(b);
}
function info(b) {
  const g = floorAt(b.x, b.z, b.y - 0.5);
  return {
    broom: b,
    x: b.x,
    y: b.y,
    z: b.z,
    h: b.h,
    pitch: b.pitch,
    speed: b.speed,
    vy: b.vy,
    onGround: b.parked,
    agl: Math.max(0, b.y - BROOM.hover - g),
    bump: b.bump,
    mist: b.mist,
  };
}

// ---------------------------------------------------------------- per frame (the riderless ones)
// cam: the camera (what's near enough to draw)
const NO_KEYS = {};
export function updateBrooms(dt, cam) {
  if (!brooms.length) return;
  T += dt;
  const c = cam.position;
  for (const b of brooms) {
    if (b === ridden) continue;
    const shown = Math.hypot(b.x - c.x, b.z - c.z) < BROOM.shown;
    if (shown !== b.shown) {
      b.shown = shown;
      b.holder.setEnabled(shown);
    }
    if (b.settling) {
      // let go of in the air: slowing, sinking gently down to a hover
      b.nose = 0;
      steer(b, dt, NO_KEYS);
      if (b.parked) b.settling = false;
      continue;
    }
    if (!shown) continue;
    // waiting: bobbing, swaying a little
    b.bank = Math.sin(T * 0.9 + b.seed) * 0.05;
    b.pitch = Math.sin(T * 0.7 + b.seed * 2) * 0.025;
    place(b, Math.sin(T * 1.7 + b.seed) * 0.05);
  }
}

// ---------------------------------------------------------------- riding one
// The broom (not ridden, waiting) you're standing beside → the broom, or null
export function broomNear(x, y, z) {
  let best = null,
    bd = 1.9;
  for (const b of brooms) {
    if (b === ridden || b.settling || !b.shown || Math.abs(y + 0.9 - b.y) > 1.4) continue;
    const fx = Math.sin(b.h),
      fz = Math.cos(b.h),
      dx = x - b.x,
      dz = z - b.z,
      along = clamp(dx * fx + dz * fz, -1.5, 1.3);
    const d = Math.hypot(dx - fx * along, dz - fz * along);
    if (d < bd) {
      bd = d;
      best = b;
    }
  }
  return best;
}
// You're on: it's yours to fly until you get off
export function mountBroom(b) {
  ridden = b;
  b.settling = false;
  b.parked = true;
  b.pitch = b.bank = 0;
  b.turn = 0;
  return steer(b, 0, NO_KEYS);
}
// keys: the pressed keys (by code), as the dragon's → { x, y, z, h, pitch,
// speed, vy, onGround (hovering still), agl, bump, mist }
export function rideBroom(dt, keys) {
  T += dt;
  return steer(ridden, dt, {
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
// You're off: hovering, it waits where it is; in the air, it sinks gently
// down and waits wherever it comes to rest
export function dismountBroom() {
  const b = ridden;
  if (!b) return;
  ridden = null;
  b.turn = 0;
  if (!b.parked) b.settling = true;
}
