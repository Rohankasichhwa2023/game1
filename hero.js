// hero.js — the player's character model: a Mixamo character in
// models/player.glb (made with tools/convert.html), worn over the game's own
// coded rig (the jointed figure in main.js).
//
// Two things move its skeleton, blended bone by bone every frame:
//   clips  the Mixamo animations in the .glb (see heroClips.js): standing,
//          jogging, sprinting, jumping, falling, swinging, landing from a
//          swing, swimming, aim-walking. They follow what the game is really
//          doing, not a timer: the jog / run / walk keep to its walk cycle (so
//          the feet match the footstep sounds), the jump to the actual jump,
//          the swing to where you are on the arc, and the landing's backflip
//          to when you'll touch down.
//   rig    everything the game poses in code — the arm holding a web, zips,
//          tricks and dives, the gun arm, fist fights, riding bikes, climbing
//          slopes, the parachute, ordinary landings. The rig's joints are
//          copied onto the matching bones, whatever the character's proportions.
// A clip that isn't in the file just means the rig does that bit. With no
// models/player.glb at all, the game keeps its built-in figure.
//
// The sword (melee.js, weapon F) is all clips: a sword appears in the right
// hand, and its attacks, its block and its ready stance are played as melee.js
// says (s.blade). There's only a sword if player.glb has some of its clips.
// Fist fights work the same way (s.fist), with the clips in fistClips.js.
//
// Maths: bones are worked out in the model's own (glTF) space. That's the
// player's space mirrored left-right, so a rotation (x, y, z, w) in one is
// (x, −y, −z, w) in the other. Quaternions are plain [x, y, z, w] arrays.
import { CLIPS, SWORD_CLIPS, clipFor, boneName } from "./heroClips.js";
import { loadFists, fistsOn, fistTravel } from "./fistClips.js";
import { ENV, physical } from "./env.js";

// ---------------------------------------------------------------- settings
export const HERO = {
  url: "models/player.glb",
  height: 1.85, // how tall the character stands (m)
  lift: 0, // raise (+) / lower (−) the model if the feet sink in or float (m)
  shine: 0.08, // how shiny its materials are (0 matt … 1)
  // how high the hips are relative to the water: swimming (back, shoulders and
  // head above it, the arms coming out on each stroke), and treading water
  // (shoulders and head above it) (m)
  swimY: 0.05,
  treadY: -0.22,
  gunPos: [0, -0.11, 0.05], // the gun in the right hand (−y: toward the fingertips)
  // the sword (m): blade length, and how much further up the hand it's held
  // (+ toward the blade, if it looks too far into the fist / out of it)
  sword: { blade: 0.86, grip: 0 },
  // where the sword clips come from if player.glb hasn't got them
  swordFrom: "models/villain.glb",
};
const LOADER = "https://cdn.jsdelivr.net/npm/babylonjs-loaders@7.54.3/babylonjs.loaders.min.js";

// ---------------------------------------------------------------- quaternions
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const Q = () => [0, 0, 0, 1];
function qmul(a, b, o) {
  const ax = a[0], ay = a[1], az = a[2], aw = a[3], bx = b[0], by = b[1], bz = b[2], bw = b[3];
  o[0] = aw * bx + ax * bw + ay * bz - az * by;
  o[1] = aw * by - ax * bz + ay * bw + az * bx;
  o[2] = aw * bz + ax * by - ay * bx + az * bw;
  o[3] = aw * bw - ax * bx - ay * by - az * bz;
  return o;
}
function qinv(a, o) {
  o[0] = -a[0]; o[1] = -a[1]; o[2] = -a[2]; o[3] = a[3];
  return o;
}
function qnorm(o) {
  const l = Math.hypot(o[0], o[1], o[2], o[3]) || 1;
  o[0] /= l; o[1] /= l; o[2] /= l; o[3] /= l;
  return o;
}
// from a to b the short way round (o may be a or b)
function qmix(a, b, t, o) {
  const s = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -t : t, r = 1 - t;
  for (let i = 0; i < 4; i++) o[i] = a[i] * r + b[i] * s;
  return qnorm(o);
}
// keeps q within max radians of last
function turnLimit(last, q, max) {
  const d = Math.abs(last[0] * q[0] + last[1] * q[1] + last[2] * q[2] + last[3] * q[3]);
  const ang = 2 * Math.acos(Math.min(1, d));
  if (ang > max) qmix(last, q, max / ang, q);
}
function qaxis(x, y, z, ang, o) {
  const s = Math.sin(ang / 2);
  o[0] = x * s; o[1] = y * s; o[2] = z * s; o[3] = Math.cos(ang / 2);
  return o;
}
function rotate(q, x, y, z, o) {
  const tx = 2 * (q[1] * z - q[2] * y), ty = 2 * (q[2] * x - q[0] * z), tz = 2 * (q[0] * y - q[1] * x);
  o[0] = x + q[3] * tx + q[1] * tz - q[2] * ty;
  o[1] = y + q[3] * ty + q[2] * tx - q[0] * tz;
  o[2] = z + q[3] * tz + q[0] * ty - q[1] * tx;
  return o;
}
// the shortest rotation taking unit vector a to unit vector b
function qbetween(a, b, o) {
  const d = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (d < -0.9999) return qaxis(0, 0, 1, Math.PI, o);
  o[0] = a[1] * b[2] - a[2] * b[1];
  o[1] = a[2] * b[0] - a[0] * b[2];
  o[2] = a[0] * b[1] - a[1] * b[0];
  o[3] = 1 + d;
  return qnorm(o);
}
// a Babylon node's .rotation (yaw, then pitch, then roll)
const _y = Q(), _x = Q(), _z = Q();
function qeuler(r, o) {
  qmul(qmul(qaxis(0, 1, 0, r.y, _y), qaxis(1, 0, 0, r.x, _x), o), qaxis(0, 0, 1, r.z, _z), o);
  return o;
}
function mirror(q, o) {
  o[0] = q[0]; o[1] = -q[1]; o[2] = -q[2]; o[3] = q[3];
  return o;
}
const unit = (a, b) => {
  const v = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], l = Math.hypot(...v) || 1;
  return v.map((c) => c / l);
};

// ---------------------------------------------------------------- the skeleton
const nodeQ = (n) => {
  const q = n.rotationQuaternion;
  return q ? [q.x, q.y, q.z, q.w] : qeuler(n.rotation, Q());
};
// The bones (parents first) in their rest pose, read from the loaded nodes.
function readSkeleton(root) {
  const all = root.getChildTransformNodes(false);
  const hips = all.find((n) => boneName(n.name) === "Hips");
  if (!hips) throw new Error('no "Hips" bone in the model: it needs a Mixamo skeleton');
  // what's above the hips never moves: fold it into one transform
  const above = [];
  for (let n = hips.parent; n && n !== root; n = n.parent) above.unshift(n);
  const base = { q: Q(), p: [0, 0, 0], s: 1 }, v = [0, 0, 0];
  for (const n of above) {
    rotate(base.q, n.position.x * base.s, n.position.y * base.s, n.position.z * base.s, v);
    for (let i = 0; i < 3; i++) base.p[i] += v[i];
    qmul(base.q, nodeQ(n), base.q);
    base.s *= n.scaling.x;
  }
  const bones = [], index = new Map(), byName = {};
  (function walk(n, parent) {
    if (n instanceof BABYLON.AbstractMesh) return;
    const i = bones.length, name = boneName(n.name);
    bones.push({ node: n, name, parent, rest: nodeQ(n), off: [n.position.x, n.position.y, n.position.z] });
    index.set(n, i);
    if (!(name in byName)) byName[name] = i;
    for (const c of n.getChildTransformNodes(true)) walk(c, i);
  })(hips, -1);
  const sk = { bones, index, byName, base };
  // rest pose in model space: each bone's rotation (R) and place (P)
  sk.R = bones.map(Q);
  sk.P = bones.map(() => [0, 0, 0]);
  toModel(sk, bones.map((b) => b.rest), hipsModel(sk, bones[0].off, [0, 0, 0]), sk.R, sk.P);
  return sk;
}
// the hips' own position → model space, and back
function hipsModel({ base }, p, o) {
  rotate(base.q, p[0] * base.s, p[1] * base.s, p[2] * base.s, o);
  for (let i = 0; i < 3; i++) o[i] += base.p[i];
  return o;
}
const _bi = Q();
function hipsLocal({ base }, m, o) {
  rotate(qinv(base.q, _bi), m[0] - base.p[0], m[1] - base.p[1], m[2] - base.p[2], o);
  for (let i = 0; i < 3; i++) o[i] /= base.s;
  return o;
}
function place(sk, i, R, P) {
  const b = sk.bones[i], p = P[b.parent], s = sk.base.s;
  rotate(R[b.parent], b.off[0] * s, b.off[1] * s, b.off[2] * s, P[i]);
  P[i][0] += p[0]; P[i][1] += p[1]; P[i][2] += p[2];
}
function toModel(sk, loc, hips, R, P) {
  for (let i = 0; i < sk.bones.length; i++) {
    const par = sk.bones[i].parent;
    qmul(par < 0 ? sk.base.q : R[par], loc[i], R[i]);
    if (par < 0) for (let k = 0; k < 3; k++) P[i][k] = hips[k];
    else place(sk, i, R, P);
  }
}

// ---------------------------------------------------------------- the clips
const CLIP_FPS = 30;
const FLIP_TIME = 0.65; // s: the part of the landing clip before the feet touch down (its backflip)
const PINNED = new Set(["jump", "swing"]); // hips held at standing height: the game moves the body
const FLOATS = new Set(["fall", "swim", "tread"]); // the game sets their height: they only bob round it
const STEPS = new Set(["walk", "back", "left", "right", "jog", "run"]); // follow the walk cycle

// Store bone i's rotation in frame f, with the same sign as the frame before
// (so frames can simply be averaged).
function putRot(rot, nb, f, i, q) {
  const o = (f * nb + i) * 4, p = o - nb * 4;
  const s = f && rot[p] * q[0] + rot[p + 1] * q[1] + rot[p + 2] * q[2] + rot[p + 3] * q[3] < 0 ? -1 : 1;
  for (let j = 0; j < 4; j++) rot[o + j] = q[j] * s;
}
// Calls fn(f, R, P) with every frame's bones in model space, the hips at hipsOf(f).
function eachFrame(c, sk, hipsOf, fn) {
  const nb = sk.bones.length, R = sk.bones.map(Q), P = sk.bones.map(() => [0, 0, 0]), loc = sk.bones.map(Q);
  for (let f = 0; f < c.n; f++) {
    for (let i = 0; i < nb; i++) for (let j = 0; j < 4; j++) loc[i][j] = c.rot[(f * nb + i) * 4 + j];
    toModel(sk, loc, hipsOf(f), R, P);
    fn(f, R, P);
  }
}
// The same clip with left and right swapped.
function mirrorClip(c, sk) {
  const { bones, byName } = sk, nb = bones.length;
  const other = bones.map((b) => {
    const m = /^(Left|Right)(.*)$/.exec(b.name);
    return m ? byName[(m[1] === "Left" ? "Right" : "Left") + m[2]] : byName[b.name];
  });
  const rot = new Float32Array(c.rot.length), hips = c.hips.slice();
  for (let f = 0; f < c.n; f++) hips[f * 3] *= -1;
  const R2 = bones.map(Q), q = Q(), inv = Q();
  eachFrame(c, sk, () => sk.P[0], (f, R) => {
    for (let i = 0; i < nb; i++) {
      const j = other[i], par = bones[i].parent, pr = par < 0 ? sk.base.q : R2[par];
      if (j === undefined) qmul(pr, bones[i].rest, R2[i]);
      else {
        // how far its opposite number has turned from rest, mirrored
        qmul(R[j], qinv(sk.R[j], inv), q);
        qmul(mirror(q, q), sk.R[i], R2[i]);
      }
      putRot(rot, nb, f, i, qmul(qinv(pr, inv), R2[i], q));
    }
  });
  return { ...c, rot, hips };
}

// An animation as evenly spaced frames: every bone's rotation, and the hips' place.
function readClip(id, group, sk) {
  const tracks = [];
  let from = Infinity, to = -Infinity, fps = 60;
  for (const { animation: a, target } of group.targetedAnimations) {
    const i = sk.index.get(target), keys = a.getKeys();
    if (i === undefined || !keys.length) continue;
    const isRot = a.targetProperty === "rotationQuaternion";
    if (!isRot && !(i === 0 && a.targetProperty === "position")) continue;
    tracks.push({ i, isRot, keys });
    from = Math.min(from, keys[0].frame);
    to = Math.max(to, keys[keys.length - 1].frame);
    fps = a.framePerSecond;
  }
  if (!tracks.length) return null;
  const dur = Math.max(1 / CLIP_FPS, (to - from) / fps),
    n = Math.max(2, Math.round(dur * CLIP_FPS) + 1),
    nb = sk.bones.length,
    rot = new Float32Array(n * nb * 4),
    hips = new Float32Array(n * 3);
  for (let f = 0; f < n; f++) {
    for (let i = 0; i < nb; i++) rot.set(sk.bones[i].rest, (f * nb + i) * 4);
    hips.set(sk.P[0], f * 3);
  }
  const q = Q(), a = Q(), b = Q(), v = [0, 0, 0];
  for (const { i, isRot, keys } of tracks) {
    let k = 0;
    for (let f = 0; f < n; f++) {
      const t = from + ((to - from) * f) / (n - 1);
      while (k < keys.length - 2 && keys[k + 1].frame <= t) k++;
      const A = keys[k], B = keys[Math.min(k + 1, keys.length - 1)];
      const u = B.frame > A.frame ? clamp((t - A.frame) / (B.frame - A.frame), 0, 1) : 0;
      const va = A.value, vb = B.value;
      if (isRot) {
        a[0] = va.x; a[1] = va.y; a[2] = va.z; a[3] = va.w;
        b[0] = vb.x; b[1] = vb.y; b[2] = vb.z; b[3] = vb.w;
        qmix(a, b, u, q);
        putRot(rot, nb, f, i, q);
      } else {
        v[0] = va.x + (vb.x - va.x) * u;
        v[1] = va.y + (vb.y - va.y) * u;
        v[2] = va.z + (vb.z - va.z) * u;
        hips.set(hipsModel(sk, v, v), f * 3);
      }
    }
  }
  return { id, n, dur, rot, hips, cycles: 1, t0: 0, a0: 0, a1: 1 };
}

// Where in the swing clip the bottom of the arc (c.a0) and the moment of letting
// go (c.a1) are, and which hand it hangs from (c.hand).
function readSwing(c, sk, y) {
  const { n } = c, B = sk.byName;
  const up = { Left: [], Right: [] }; // how far each hand is above the head
  const head = B.Head ?? B.Neck ?? B.LeftArm;
  eachFrame(c, sk, () => sk.P[0], (f, R, P) => {
    for (const s in up) up[s].push(P[B[s + "Hand"]][1] - P[head][1]);
  });
  const early = Math.max(2, Math.round(n * 0.4));
  const mean = (a) => a.slice(0, early).reduce((t, v) => t + v, 0) / early;
  c.hand = mean(up.Left) >= mean(up.Right) ? "Left" : "Right";
  // it lets go just before that hand starts to drop
  const h = up[c.hand], high = mean(h);
  let go = high > 0 ? h.findIndex((v, f) => f >= early && v < high * 0.85) : -1;
  go = go > 0 ? Math.max(early, go - Math.round(0.1 * CLIP_FPS)) : Math.round(n * 0.55);
  let low = 1;
  for (let f = 2; f < go; f++) if (y[f] < y[low]) low = f;
  c.a0 = clamp(low, go * 0.2, go * 0.8) / (n - 1);
  c.a1 = go / (n - 1);
}
// The landing clip: find the touchdown (c.a1; its backflip starts at c.a0). Up
// to there the body turns round its hips wherever the game has it; from there
// on it stands on its planted feet.
function prepareLanding(c, sk, scaleY) {
  const { n, hips } = c, rest = sk.P[0], B = sk.byName;
  const soles = ["LeftFoot", "RightFoot", "LeftToeBase", "RightToeBase"].filter((k) => k in B).map((k) => B[k]);
  const low = [], feet = [];
  for (let k = 0; k < hips.length; k++) hips[k] *= scaleY;
  eachFrame(c, sk, (f) => hips.subarray(f * 3, f * 3 + 3), (f, R, P) => {
    low.push(Math.min(...soles.map((i) => P[i][1])));
    feet.push([0, 2].map((k) => (P[B.LeftFoot][k] + P[B.RightFoot][k]) / 2));
  });
  const floor = Math.min(...low) + rest[1] * 0.06;
  let touch = n - 1;
  while (touch > 0 && low[touch - 1] < floor) touch--;
  if (touch < 3 || touch > n - 4) touch = Math.round(n * 0.67);
  const planted = [0, 1].map((k) => feet.slice(touch).reduce((t, p) => t + p[k], 0) / (n - touch));
  for (let f = touch; f < n; f++) {
    hips[f * 3] -= planted[0];
    hips[f * 3 + 1] -= rest[1];
    hips[f * 3 + 2] -= planted[1];
  }
  for (let f = 0; f < touch; f++) {
    const u = clamp((f - touch + 6) / 6, 0, 1), k = u * u * (3 - 2 * u);
    for (let j = 0; j < 3; j++) hips[f * 3 + j] = hips[touch * 3 + j] * k;
  }
  c.a0 = Math.max(0, touch - Math.round(FLIP_TIME * CLIP_FPS)) / (n - 1);
  c.a1 = touch / (n - 1);
}
// ---- the sword clips
const SWORD = new Set(SWORD_CLIPS);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
// A sword in the right hand, in the hand bone's own space: where it's held
// (grip), which way the blade points (axis) and which way its edge faces
// (edge), and the palm's length (palm, wrist to knuckles). Worked out from the
// fingers so it fits any Mixamo character; the numbers are the Gatekeeper's
// own sword in her hand (it leaves the fist on the index-finger side, tilted
// toward the fingertips). null without finger bones.
export function swordFrame(sk) {
  const at = (n) => (sk.byName["RightHand" + n] !== undefined ? sk.bones[sk.byName["RightHand" + n]].off : null);
  const mid = at("Middle1"), ix = at("Index1"), pk = at("Pinky1");
  if (!mid || !ix || !pk) return null;
  const palm = Math.hypot(mid[0], mid[1], mid[2]), Y = norm(mid);
  const across = [ix[0] - pk[0], ix[1] - pk[1], ix[2] - pk[2]], d = dot(across, Y);
  const X = norm([across[0] - d * Y[0], across[1] - d * Y[1], across[2] - d * Y[2]]), Z = cross(X, Y);
  const hand = (x, y, z) => [0, 1, 2].map((k) => X[k] * x + Y[k] * y + Z[k] * z);
  const axis = norm(hand(0.846, 0.518, -0.13));
  const e = dot(Y, axis);
  return { grip: hand(-0.34 * palm, 0.6 * palm, 0.18 * palm), axis, edge: norm([Y[0] - e * axis[0], Y[1] - e * axis[1], Y[2] - e * axis[2]]), palm };
}
// Sword clips: the feet planted as they are at the start (they can be made
// for someone else's legs); a clip that ends up well ahead of where it started
// carries you, and that part is taken out (c.travel: how far forward by each
// frame, in the model's units; the game moves you); and when its blows land
// (c.hits, 0..1: when the blade's point moves fastest), how far in front they
// reach then (c.reach, model units), and when it's back in the stance it
// started from (c.back, 0..1).
function prepareSword(c, sk, scaleY) {
  const { n, hips } = c, rest = sk.P[0], B = sk.byName;
  const x0 = hips[0], z0 = hips[2];
  for (let f = 0; f < n; f++) {
    hips[f * 3] -= x0;
    hips[f * 3 + 1] = hips[f * 3 + 1] * scaleY - rest[1];
    hips[f * 3 + 2] -= z0;
  }
  c.travel = null;
  if (hips[(n - 1) * 3 + 2] > rest[1] * 0.5) {
    // (smoothed: the hips sway about as the feet step, the body shouldn't)
    const z = Float32Array.from({ length: n }, (_, f) => hips[f * 3 + 2]), K = 4;
    c.travel = new Float32Array(n);
    for (let f = 0; f < n; f++) {
      let s = 0;
      for (let k = -K; k <= K; k++) s += z[clamp(f + k, 0, n - 1)];
      c.travel[f] = s / (2 * K + 1);
    }
    const t0 = c.travel[0];
    for (let f = 0; f < n; f++) {
      c.travel[f] -= t0;
      hips[f * 3 + 2] -= c.travel[f];
    }
  }
  const at = [0, 0, 0], hipsOf = (f) => {
    for (let k = 0; k < 3; k++) at[k] = rest[k] + hips[f * 3 + k];
    return at;
  };
  const soles = ["LeftFoot", "RightFoot", "LeftToeBase", "RightToeBase"].filter((k) => k in B).map((k) => B[k]);
  const restLow = Math.min(...soles.map((i) => sk.P[i][1]));
  let low = Infinity;
  eachFrame({ ...c, n: 1 }, sk, hipsOf, (f, R, P) => {
    low = Math.min(...soles.map((i) => P[i][1]));
  });
  if (low < Infinity) for (let f = 0; f < n; f++) hips[f * 3 + 1] += restLow - low;
  // the blade's point, through the clip
  const fr = swordFrame(sk), hand = B.RightHand, s = sk.base.s;
  c.hits = [0.4];
  c.reach = rest[1] * 1.2;
  c.back = 1;
  if (!fr || hand === undefined) return;
  const tip = fr.grip.map((g, k) => (g + fr.axis[k] * fr.palm * 7) * s), v = [0, 0, 0], T = [], Hd = [];
  eachFrame(c, sk, hipsOf, (f, R, P) => {
    rotate(R[hand], tip[0], tip[1], tip[2], v);
    T.push([P[hand][0] + v[0], P[hand][1] + v[1], P[hand][2] + v[2]]);
    Hd.push([P[hand][0], P[hand][1], P[hand][2], P[0][1]]);
  });
  const speed = T.map((_, f) => (f > 0 && f < n - 1 ? Math.hypot(...[0, 1, 2].map((k) => T[f + 1][k] - T[f - 1][k])) : 0));
  const sm = speed.map((_, f) => (speed[Math.max(0, f - 1)] + 2 * speed[f] + speed[Math.min(n - 1, f + 1)]) / 4);
  const top = Math.max(...sm), gap = Math.round(0.35 * CLIP_FPS), hits = [];
  for (let f = 1; f < n - 1; f++) {
    if (sm[f] < top * 0.6) continue;
    let peak = true;
    for (let k = Math.max(0, f - gap); k <= Math.min(n - 1, f + gap) && peak; k++) if (sm[k] > sm[f]) peak = false;
    if (peak && !(hits.length && f - hits[hits.length - 1] < gap)) hits.push(f);
  }
  if (!hits.length) return;
  c.hits = hits.map((f) => f / (n - 1));
  // (how far ahead of where you stand the point sweeps, round each blow)
  const before = Math.round(0.25 * CLIP_FPS), after = Math.round(0.1 * CLIP_FPS);
  let reach = 0;
  for (const h of hits) for (let f = Math.max(0, h - before); f <= Math.min(n - 1, h + after); f++) reach = Math.max(reach, T[f][2]);
  c.reach = reach;
  // back in the stance: the sword hand (and the hips' height) where they started
  const near = (f) => Math.hypot(Hd[f][0] - Hd[0][0], Hd[f][1] - Hd[0][1], Hd[f][2] - Hd[0][2]) < rest[1] * 0.12 && Math.abs(Hd[f][3] - Hd[0][3]) < rest[1] * 0.06;
  for (let f = hits[hits.length - 1] + 1; f < n; f++)
    if (near(f)) {
      c.back = f / (n - 1);
      break;
    }
}

// The climbing clips (wall climbs): the climb itself taken out (the game
// moves you up or down the slope; c.travel: how far one play of the clip
// climbs, model units), the body's sway kept. c.wall: how far in front of
// the hips the wall is (where the hands and feet grip it), so the game can
// lay that plane on the slope.
const CLIMBS = new Set(["climbup", "climbdown"]);
function prepareClimb(c, sk, scaleY) {
  const { n, hips } = c, rest = sk.P[0], B = sk.byName;
  for (let f = 0; f < n; f++) hips[f * 3 + 1] *= scaleY;
  c.travel = Math.abs(hips[(n - 1) * 3 + 1] - hips[1]);
  for (const k of [0, 1, 2]) {
    const p0 = hips[k],
      drift = hips[(n - 1) * 3 + k] - p0;
    let mean = 0;
    for (let f = 0; f < n; f++) {
      hips[f * 3 + k] -= p0 + (drift * f) / (n - 1);
      mean += hips[f * 3 + k] / n;
    }
    // (side to side and up and down: round the rest pose; front to back: as
    // far from the wall as the clip has it)
    for (let f = 0; f < n; f++) hips[f * 3 + k] -= k === 2 ? rest[2] - p0 : mean;
  }
  const grip = ["LeftHand", "RightHand", "LeftToeBase", "RightToeBase", "LeftFoot", "RightFoot"].filter((k) => k in B).map((k) => B[k]);
  const at = [0, 0, 0],
    front = [];
  eachFrame(c, sk, (f) => {
    for (let k = 0; k < 3; k++) at[k] = rest[k] + hips[f * 3 + k];
    return at;
  }, (f, R, P) => {
    front.push(Math.max(...grip.map((i) => P[i][2])));
  });
  front.sort((a, b) => a - b);
  c.wall = front[Math.floor(front.length * 0.85)];
  c.cycles = 1;
}
// Get a clip ready: take out any travel, and find its key moments.
function prepareClip(c, sk, scaleY) {
  if (c.id === "land") return prepareLanding(c, sk, scaleY);
  if (CLIMBS.has(c.id)) return prepareClimb(c, sk, scaleY);
  if (SWORD.has(c.id)) return prepareSword(c, sk, scaleY);
  const { n, hips } = c, rest = sk.P[0];
  // (hips stored as an offset from the rest pose; for clips off the ground, up
  // and down is only kept as movement round its average)
  const y = new Float32Array(n);
  for (let f = 0; f < n; f++) y[f] = hips[f * 3 + 1] * scaleY;
  if (c.id === "jump") {
    // the part in the air: from rising past standing height to coming back down to it
    let top = 0;
    for (let f = 1; f < n; f++) if (y[f] > y[top]) top = f;
    let a = Math.round(n * 0.25), b = Math.round(n * 0.75);
    if (y[top] - y[0] > rest[1] * 0.08) {
      for (a = top; a > 0 && y[a] > y[0]; ) a--;
      for (b = top; b < n - 1 && y[b] > y[0]; ) b++;
    }
    c.a0 = a / (n - 1);
    c.a1 = Math.max(b, a + 1) / (n - 1);
  }
  if (c.id === "swing") readSwing(c, sk, y);
  if (PINNED.has(c.id)) {
    hips.fill(0);
    return;
  }
  let meanY = 0;
  for (let f = 0; f < n; f++) meanY += y[f] / n;
  for (let f = 0; f < n; f++) hips[f * 3 + 1] = FLOATS.has(c.id) ? y[f] - meanY : y[f] - rest[1];
  for (const k of [0, 2]) {
    if (FLOATS.has(c.id)) {
      for (let f = 0; f < n; f++) hips[f * 3 + k] = 0;
      continue;
    }
    const p0 = hips[k], drift = hips[(n - 1) * 3 + k] - p0;
    let mean = 0;
    for (let f = 0; f < n; f++) {
      hips[f * 3 + k] -= p0 + (drift * f) / (n - 1);
      mean += hips[f * 3 + k] / n;
    }
    for (let f = 0; f < n; f++) hips[f * 3 + k] -= mean;
  }
  if (!STEPS.has(c.id)) return;
  // How far the left foot is ahead of the right one through the clip (or, for
  // side steps, how far apart they are): its strongest wave says how many full
  // strides the clip holds and when the left foot is furthest forward.
  const L = sk.byName.LeftFoot, Rt = sk.byName.RightFoot;
  if (L === undefined || Rt === undefined) return;
  const m = n - 1, dx = [], dz = []; // (the last frame is the first one again)
  eachFrame(c, sk, () => rest, (f, R, P) => {
    if (f === m) return;
    dx.push(P[L][0] - P[Rt][0]);
    dz.push(P[L][2] - P[Rt][2]);
  });
  const spread = (d) => Math.max(...d) - Math.min(...d);
  const d = spread(dz) >= spread(dx) ? dz : dx;
  let best = -1;
  for (let k = 1; k <= 4; k++) {
    let cs = 0, sn = 0;
    for (let f = 0; f < m; f++) {
      const a = (2 * Math.PI * k * f) / m;
      cs += d[f] * Math.cos(a);
      sn += d[f] * Math.sin(a);
    }
    const power = cs * cs + sn * sn;
    if (power > best) {
      best = power;
      c.cycles = k;
      c.t0 = Math.atan2(sn, cs) / (2 * Math.PI * k);
    }
  }
}

// ---------------------------------------------------------------- loading
let loaderScript = null;
function ensureLoader() {
  if (BABYLON.SceneLoader.IsPluginForExtensionAvailable(".glb")) return;
  // (asked for once, even if several models are loading)
  return (loaderScript ??= new Promise((ok, bad) => {
    const s = document.createElement("script");
    s.src = LOADER;
    s.onload = ok;
    s.onerror = () => bad(new Error("couldn't download the glTF loader script"));
    document.head.appendChild(s);
  }));
}
// Loads a .glb made by tools/convert.html; null if there's no such file.
async function importGlb(url, scene) {
  const head = await fetch(url, { method: "HEAD" });
  if (!head.ok) return null;
  await ensureLoader();
  BABYLON.SceneLoader.ShowLoadingScreen = false;
  const obs = BABYLON.SceneLoader.OnPluginActivatedObservable.add((p) => {
    if (p.name !== "gltf") return;
    p.animationStartMode = 0; // we play the clips ourselves
    p.useSRGBBuffers = false; // (plain materials want plain textures)
    p.alwaysComputeSkeletonRootNode = true; // (three.js exports can name the wrong root bone)
  });
  const cut = url.lastIndexOf("/") + 1;
  try {
    return await BABYLON.SceneLoader.ImportMeshAsync("", url.slice(0, cut), url.slice(cut), scene);
  } finally {
    BABYLON.SceneLoader.OnPluginActivatedObservable.remove(obs);
  }
}
// (the crowd's models, crowd.js, are built from the same pieces)
export {
  Q, qmul, qinv, qnorm, qmix, qaxis, rotate, qbetween, qeuler, mirror, unit,
  readSkeleton, toModel, place, readClip, prepareClip, eachFrame, importGlb, plainMaterial, hipsLocal,
};
// Plain materials like the rest of the game's, so it's lit the same day and night.
// The colours of the sleeves and of the hands: each material's texture read
// where the vertices mostly moved by a forearm (the sleeve) or by a hand or its
// fingers map to, averaged. (Several meshes share one vertex buffer, split by
// material: each only counts the vertices its own triangles use.)
async function limbColors(meshes) {
  const acc = { sleeve: [0, 0, 0, 0], hand: [0, 0, 0, 0] };
  const pixels = new Map(); // texture → its pixels
  for (const m of meshes) {
    const sk = m.skeleton,
      t = m.material && m.material.diffuseTexture;
    if (!sk || !t) continue;
    const I = m.getVerticesData(BABYLON.VertexBuffer.MatricesIndicesKind),
      W = m.getVerticesData(BABYLON.VertexBuffer.MatricesWeightsKind),
      uv = m.getVerticesData(BABYLON.VertexBuffer.UVKind),
      tris = m.getIndices();
    if (!I || !W || !uv || !tris) continue;
    const kind = sk.bones.map((b) =>
      /(Left|Right)ForeArm$/.test(b.name) ? acc.sleeve : /(Left|Right)Hand/.test(b.name) ? acc.hand : null,
    );
    if (!pixels.has(t)) pixels.set(t, await t.readPixels());
    const px = pixels.get(t),
      { width: w, height: h } = t.getSize();
    if (!px) continue;
    const seen = new Set(tris);
    for (const v of seen) {
      let best = 0;
      for (let j = 1; j < 4; j++) if (W[v * 4 + j] > W[v * 4 + best]) best = j;
      const a = W[v * 4 + best] >= 0.7 && kind[I[v * 4 + best]];
      if (!a) continue;
      const x = Math.min(w - 1, (((uv[v * 2] % 1) + 1) % 1) * w) | 0,
        y = Math.min(h - 1, (((uv[v * 2 + 1] % 1) + 1) % 1) * h) | 0,
        i = (y * w + x) * 4;
      if (px[i + 3] < 128) continue; // (cut-out)
      a[0] += px[i];
      a[1] += px[i + 1];
      a[2] += px[i + 2];
      a[3]++;
    }
  }
  const col = (a) => (a[3] ? BABYLON.Color3.FromInts(a[0] / a[3], a[1] / a[3], a[2] / a[3]) : null);
  const sleeve = col(acc.sleeve),
    hand = col(acc.hand);
  return sleeve && hand ? { sleeve, hand } : null;
}
function plainMaterial(pbr, scene) {
  const m = new BABYLON.StandardMaterial("hero_" + pbr.name, scene);
  if (pbr.albedoColor) m.diffuseColor = pbr.albedoColor.toGammaSpace();
  const t = pbr.albedoTexture;
  if (t) {
    m.diffuseTexture = t;
    // see-through parts (hair, lashes) are cut out: no sorting trouble
    t.hasAlpha = !!pbr.transparencyMode;
    if (t.hasAlpha) {
      m.transparencyMode = BABYLON.Material.MATERIAL_ALPHATEST;
      m.alphaCutOff = pbr.transparencyMode === 1 ? pbr.alphaCutOff : 0.5;
    }
  } else if (pbr.alpha < 0.5) m.alpha = 0; // (clear shells over the eyes)
  if (pbr.bumpTexture) {
    m.bumpTexture = pbr.bumpTexture;
    m.invertNormalMapX = pbr.invertNormalMapX;
    m.invertNormalMapY = pbr.invertNormalMapY;
  }
  if (pbr.emissiveTexture) {
    m.emissiveTexture = pbr.emissiveTexture;
    m.emissiveColor = pbr.emissiveColor.toGammaSpace();
  }
  m.backFaceCulling = pbr.backFaceCulling;
  m.specularColor = new BABYLON.Color3(HERO.shine, HERO.shine, HERO.shine);
  m.specularPower = 32;
  // (HIGH: skin, cloth, leather and metal each shine their own way. The model has
  // no such maps: these were made for it, tools/bakeHeroMaps.py)
  if (ENV && /^Ch06_body1?$/.test(pbr.name)) {
    heroRough ??= new BABYLON.Texture("models/player-rough.webp", scene, { invertY: false });
    physical(m, { map: heroRough, from: pbr.name === "Ch06_body1" ? 0.5 : 0, width: 0.5 });
  }
  return m;
}
let heroRough = null;

// A plain longsword (m), held at its middle of its grip (the origin): the
// blade along +y, its edges along ±x. One mesh, three materials.
function makeSword(scene, blade) {
  const MB = BABYLON.MeshBuilder, parts = [];
  const mat = (name, r, g, b, spec, power) => {
    const m = new BABYLON.StandardMaterial("sword_" + name, scene);
    m.diffuseColor = new BABYLON.Color3(r, g, b);
    m.specularColor = new BABYLON.Color3(spec, spec, spec);
    m.specularPower = power;
    return m;
  };
  const steel = mat("steel", 0.7, 0.72, 0.76, 0.9, 64), gold = mat("gold", 0.72, 0.55, 0.2, 0.6, 32), wrap = mat("grip", 0.13, 0.08, 0.06, 0.05, 8);
  const part = (m, material, y, flat = 1) => {
    m.position.y = y;
    m.scaling.z = flat;
    m.material = material;
    parts.push(m);
  };
  // (four-sided cylinders: a diamond across, flattened into a blade)
  const len = Math.max(0.3, blade) - 0.15;
  part(MB.CreateCylinder("swBlade", { height: len, diameterBottom: 0.056, diameterTop: 0.048, tessellation: 4 }, scene), steel, 0.1 + len / 2, 0.16);
  part(MB.CreateCylinder("swTip", { height: 0.15, diameterBottom: 0.048, diameterTop: 0, tessellation: 4 }, scene), steel, 0.1 + len + 0.075, 0.16);
  part(MB.CreateBox("swGuard", { width: 0.24, height: 0.028, depth: 0.045 }, scene), gold, 0.086);
  part(MB.CreateCylinder("swGrip", { height: 0.17, diameter: 0.034, tessellation: 10 }, scene), wrap, -0.015);
  part(MB.CreateSphere("swPommel", { diameter: 0.05, segments: 6 }, scene), gold, -0.115);
  const sword = BABYLON.Mesh.MergeMeshes(parts, true, true, undefined, false, true);
  sword.name = "heroSword";
  sword.isPickable = false;
  return sword;
}

// Loads the character. rig: the game's joints { body, armL, armR, legL, legR };
// parent: the node the rig's body hangs from. Resolves to null (and says why in
// the console) if it can't: the built-in figure stays.
export async function loadHero(scene, rig, parent) {
  let root = null;
  try {
    const [res] = await Promise.all([importGlb(HERO.url, scene), loadFists()]);
    if (!res) {
      console.info(`No ${HERO.url}: using the built-in character. (Make one with tools/convert.html)`);
      return null;
    }
    root = res.meshes[0];
    // no sword clips of its own: borrow the Gatekeeper's (same Mixamo bones)
    let borrowed = null;
    if (!res.animationGroups.some((g) => SWORD.has(clipFor(g.name)))) {
      try {
        borrowed = await borrowClips(HERO.swordFrom, root, scene);
      } catch (e) {
        console.warn(`Couldn't borrow the sword clips from ${HERO.swordFrom}:`, e);
      }
    }
    const groups = [...res.animationGroups, ...(borrowed ? borrowed.groups : [])];
    try {
      return buildHero(scene, { ...res, animationGroups: groups }, rig, parent);
    } finally {
      if (borrowed) borrowed.dispose();
    }
  } catch (e) {
    console.warn(`Couldn't use ${HERO.url}, so the built-in character stays:`, e);
    if (root) root.dispose(false, true);
    return null;
  }
}
// The sword clips in another model's file (e.g. villain.glb), moved onto this
// character's bones (matched by name). null if there's no such file or no
// sword clips in it. dispose() once they've been read.
async function borrowClips(url, root, scene) {
  const head = await fetch(url, { method: "HEAD" });
  if (!head.ok) return null;
  await ensureLoader();
  const obs = BABYLON.SceneLoader.OnPluginActivatedObservable.add((p) => {
    if (p.name !== "gltf") return;
    p.animationStartMode = 0;
    p.skipMaterials = true; // (only its animations are wanted)
  });
  const cut = url.lastIndexOf("/") + 1;
  let box;
  try {
    box = await BABYLON.SceneLoader.LoadAssetContainerAsync(url.slice(0, cut), url.slice(cut), scene);
  } finally {
    BABYLON.SceneLoader.OnPluginActivatedObservable.remove(obs);
  }
  const mine = new Map();
  for (const n of root.getChildTransformNodes(false)) if (!mine.has(boneName(n.name))) mine.set(boneName(n.name), n);
  const groups = [];
  for (const g of box.animationGroups) {
    if (!SWORD.has(clipFor(g.name))) continue;
    const copy = new BABYLON.AnimationGroup(g.name, scene);
    for (const { animation, target } of g.targetedAnimations) {
      const n = target && mine.get(boneName(target.name));
      if (n) copy.addTargetedAnimation(animation, n);
    }
    if (copy.targetedAnimations.length) groups.push(copy);
    else copy.dispose();
  }
  // (the copies are buildHero's to dispose, once it has read them)
  const dispose = () => box.dispose();
  if (!groups.length) {
    dispose();
    return null;
  }
  console.info(`Sword clips borrowed from ${url}: ${groups.map((g) => g.name).join(", ")}`);
  return { groups, dispose };
}

// ---------------------------------------------------------------- the character
export function buildHero(scene, res, rig, parent) {
  const root = res.meshes[0];
  const sk = readSkeleton(root);
  const { bones, byName } = sk, nb = bones.length;
  for (const b of ["LeftArm", "LeftForeArm", "LeftHand", "LeftUpLeg", "LeftLeg", "LeftFoot"])
    for (const s of [b, b.replace("Left", "Right")])
      if (!(s in byName)) throw new Error(`the model has no "${s}" bone: it needs a Mixamo skeleton`);
  const rest = sk.P[0];

  // ---- clips
  const clips = {};
  for (const g of res.animationGroups) {
    const id = clipFor(g.name);
    if (id && !clips[id]) {
      const c = readClip(id, g, sk);
      if (c) clips[id] = c;
    }
  }
  for (const g of [...res.animationGroups]) g.dispose();
  // clips saved at another scale (metres / centimetres, another character): match the hips
  let scaleY = 1;
  if (clips.idle) {
    let m = 0;
    for (let f = 0; f < clips.idle.n; f++) m += clips.idle.hips[f * 3 + 1] / clips.idle.n;
    if (m > 0 && (m / rest[1] < 0.75 || m / rest[1] > 1.2)) scaleY = (rest[1] * 0.985) / m;
  }
  for (const id in clips) prepareClip(clips[id], sk, scaleY);
  // the swing clip hangs from one hand: its mirror image does the other
  const swingBy = { Left: null, Right: null };
  if (clips.swing) {
    const { hand } = clips.swing;
    swingBy[hand] = clips.swing;
    swingBy[hand === "Left" ? "Right" : "Left"] = mirrorClip(clips.swing, sk);
  }
  // what each movement plays (the next best clip, or nothing: the rig does it)
  const pick = (...ids) => clips[ids.find((id) => clips[id])] || null;
  const src = {
    idle: pick("idle"),
    walk: pick("walk", "jog", "run"),
    back: pick("back", "walk", "jog"),
    left: pick("left", "walk", "jog"),
    right: pick("right", "walk", "jog"),
    jog: pick("jog", "run", "walk"),
    run: pick("run", "jog", "walk"),
    jump: pick("jump"),
    fall: pick("fall"),
    hangLeft: swingBy.Left, // on a web, held in this hand ...
    hangRight: swingBy.Right,
    flyLeft: swingBy.Left, // ... and just after letting go of it
    flyRight: swingBy.Right,
    flip: pick("land"), // coming in to land from a swing ...
    land: pick("land"), // ... and down
    swim: pick("swim"),
    tread: pick("tread"),
    climbup: pick("climbup", "climbdown"),
    climbdown: pick("climbdown", "climbup"),
    rig: null,
  };
  // the sword: each attack is a channel of its own (so one can fade out as the
  // next one starts); the ready stance is an attack's first frame
  const attacks = SWORD_CLIPS.filter((id) => id !== "guard" && clips[id]);
  for (const id of attacks) src["sw_" + id] = clips[id];
  const readyClip = clips[["slash", "chop", "backhand", "spin", "lunge", "leap"].find((id) => clips[id])] || null;
  src.ready = readyClip;
  src.guard = clips.guard || readyClip;
  // fist fights (fistClips.js): the stance, the guard, each blow and each hit taken
  const fists3 = fistsOn(sk);
  if (fists3) for (const id in fists3) src["fi_" + id] = fists3[id];
  const swU = {}; // where each attack is (0..1), kept while it fades out
  const backwards = !clips.back; // no clip for it: the forward one, played in reverse
  const CH = Object.keys(src);
  const want = {}, W = {}, play = {};
  for (const ch of CH) want[ch] = W[ch] = play[ch] = 0;

  // ---- size and place: holder follows the rig's body, the model sits in it
  const top = byName.HeadTop_End !== undefined
    ? sk.P[byName.HeadTop_End][1]
    : byName.Head !== undefined && byName.Neck !== undefined
      ? sk.P[byName.Head][1] + (sk.P[byName.Head][1] - sk.P[byName.Neck][1]) * 1.8
      : rest[1] * 1.8;
  const size = HERO.height / top;
  const holder = new BABYLON.TransformNode("hero", scene);
  holder.parent = parent;
  holder.rotationQuaternion = new BABYLON.Quaternion();
  root.parent = holder;
  root.position.set(0, HERO.lift, 0);
  root.rotationQuaternion = new BABYLON.Quaternion();
  root.scaling.set(-size, size, size); // (glTF is right-handed: mirrored left-right)

  // ---- materials
  const swapped = new Map(), meshes = root.getChildMeshes(false);
  for (const m of meshes) {
    m.alwaysSelectAsActiveMesh = true; // (its box doesn't follow the animation)
    m.isPickable = false;
    if (!m.material) continue;
    if (!swapped.has(m.material)) swapped.set(m.material, plainMaterial(m.material, scene));
    m.material = swapped.get(m.material);
  }
  for (const old of swapped.keys()) old.dispose(false, false); // (the textures live on)

  // ---- limbs the rig drives. The rig's zero pose has the arms and legs hanging
  // straight down; turn[i] takes the bone from its rest (T) pose to that.
  const DOWN = [0, -1, 0];
  const drive = new Array(nb).fill(null);
  const limbs = [];
  for (const [side, arm, leg] of [["Left", rig.armL, rig.legL], ["Right", rig.armR, rig.legR]]) {
    for (const [name, next, a, b, kind] of [
      ["Arm", "ForeArm", arm.sh, null, "arm"],
      ["ForeArm", "Hand", arm.sh, arm.el, "arm"],
      ["UpLeg", "Leg", leg.hip, null, "leg"],
      ["Leg", "Foot", leg.hip, leg.knee, "leg"],
    ]) {
      const i = byName[side + name], j = byName[side + next];
      const turn = qbetween(unit(sk.P[i], sk.P[j]), DOWN, Q());
      const l = { i, a, b, kind, side, turn, toBone: qmul(turn, sk.R[i], Q()), target: Q(), w: 0, last: [...bones[i].rest] };
      drive[i] = l;
      limbs.push(l);
    }
  }
  const soles = ["LeftFoot", "RightFoot", "LeftToeBase", "RightToeBase"].filter((k) => k in byName).map((k) => byName[k]);
  const spine = ["Spine", "Spine1", "Spine2"].filter((s) => s in byName).map((s) => byName[s]);
  // the upper body: what the sword stance holds while the legs walk
  const upper = bones.map((b, i) => i).filter((i) => i > 0 && !/^(Left|Right)(UpLeg|Leg|Foot|Toe)/.test(bones[i].name));
  // each spine bone's own axis for bending forward
  const bendAxis = spine.map((i) => rotate(qinv(sk.R[i], Q()), 1, 0, 0, [0, 0, 0]));

  // ---- resting pose for what the rig doesn't move: the rest pose, with the
  // fingers relaxed as they are in the idle clip; and the fingers as a fist
  const relaxed = bones.map((b) => [...b.rest]);
  const fists = []; // { i, side, q }
  const group = new Array(nb).fill("body"); // whose weight each bone goes with
  bones.forEach((b, i) => {
    const m = /^(Left|Right)(Shoulder$|Arm|ForeArm|Hand|UpLeg|Leg|Foot|Toe)/.exec(b.name);
    if (m && m[2] !== "Shoulder") group[i] = (/Arm|Hand/.test(m[2]) ? "arm" : "leg") + m[1];
    const hand = /^(Left|Right)Hand(.*)$/.exec(b.name);
    if (!hand) return;
    if (clips.idle) for (let j = 0; j < 4; j++) relaxed[i][j] = clips.idle.rot[i * 4 + j];
    const f = /^(Index|Middle|Ring|Pinky)([123])$/.exec(hand[2]);
    const tip = f && byName[`${hand[1]}Hand${f[1]}${+f[2] + 1}`];
    if (!f) return;
    // curl from straight toward the palm (which faces down in the T pose)
    const dir = tip !== undefined ? unit(sk.P[i], sk.P[tip]) : [hand[1] === "Left" ? 1 : -1, 0, 0];
    const l = Math.hypot(dir[0], dir[2]) || 1;
    const ax = rotate(qinv(sk.R[i], Q()), dir[2] / l, 0, -dir[0] / l, [0, 0, 0]);
    const curl = qaxis(ax[0], ax[1], ax[2], [1.25, 1.5, 0.9][f[2] - 1], Q());
    fists.push({ i, side: hand[1], q: qmul(b.rest, curl, Q()) });
  });

  // ---- hands: nodes that follow them (the gun, and where a web leaves)
  const hands = ["Left", "Right"].map((side) => {
    const node = new BABYLON.TransformNode("hero" + side + "Hand", scene);
    node.parent = holder;
    node.rotationQuaternion = new BABYLON.Quaternion();
    const palm = new BABYLON.TransformNode("hero" + side + "Palm", scene);
    palm.parent = node;
    palm.position.set(0, -0.07, 0.02);
    const i = byName[side + "Hand"];
    // (its turn away from the rig's zero pose: undo the rest pose and the T pose)
    const undo = qinv(qmul(drive[byName[side + "ForeArm"]].turn, sk.R[i], Q()), Q());
    return { node, palm, i, undo };
  });
  const gunMount = new BABYLON.TransformNode("heroGun", scene);
  gunMount.parent = hands[1].node;
  gunMount.position.set(...HERO.gunPos);
  gunMount.rotation.y = Math.PI; // grip toward the palm

  // ---- the sword: in the right hand (its bone's own space), shown while it's out
  let sword = null;
  const grip = attacks.length ? swordFrame(sk) : null;
  if (grip) {
    sword = makeSword(scene, HERO.sword.blade);
    sword.parent = bones[byName.RightHand].node;
    // (metres → the hand bone's units)
    const u = 1 / (size * sk.base.s), g = grip.grip, a = grip.axis;
    sword.scaling.setAll(u);
    sword.position.set(g[0] + a[0] * HERO.sword.grip * u, g[1] + a[1] * HERO.sword.grip * u, g[2] + a[2] * HERO.sword.grip * u);
    // its blade along +y, its edge along +x
    const yA = new BABYLON.Vector3(...a), xA = new BABYLON.Vector3(...grip.edge);
    sword.rotationQuaternion = BABYLON.Quaternion.RotationQuaternionFromAxis(xA, yA, BABYLON.Vector3.Cross(xA, yA));
    sword.setEnabled(false);
    meshes.push(sword);
  }
  let swordOut = false;
  // what the game needs to know about each attack: its length (s), when its
  // blows land (0..1), when it's back in the stance (0..1), how far ahead they
  // reach (m), and how far it carries you by a point in it (m)
  const swordInfo = {};
  for (const id of attacks) {
    const c = clips[id];
    swordInfo[id] = {
      dur: c.dur,
      hits: c.hits,
      back: c.back,
      reach: c.reach * size,
      travel: c.travel ? c.travel[c.n - 1] * size : 0,
      travelAt: (u) => {
        if (!c.travel) return 0;
        const x = clamp(u, 0, 1) * (c.n - 1), f = Math.min(c.n - 2, Math.floor(x));
        return (c.travel[f] + (c.travel[f + 1] - c.travel[f]) * (x - f)) * size;
      },
    };
  }

  // ---- every frame
  const loc = bones.map(Q), R = bones.map(Q), P = bones.map(() => [0, 0, 0]);
  const hipsAt = [0, 0, 0], v = [0, 0, 0];
  const bodyQ = Q(), holdQ = Q(), holdI = Q(), qa = Q(), qb = Q();
  const ONE = Q();
  const climbE = { x: 0, y: 0, z: 0 };
  const both = (a, b) => 1 - (1 - a) * (1 - b);
  // the fight / stunt poses' weights, eased (they can switch off in one frame)
  const melee = { body: 0, arms: 0, legs: 0 }, stunt = { arms: 0, legs: 0 };
  const follow = (w, to, dt) => {
    for (const p in w) w[p] += (to[p] - w[p]) * (1 - Math.exp(-dt * (to[p] > w[p] ? 30 : 12)));
  };
  let started = false, full = 0, aimW = 0, aim2W = 0, jumping = false, jumpV = 7, wasGround = true, fistL = 0, fistR = 0;
  // the sword stance over the upper body while walking: ready / blocking
  const over = { ready: 0, guard: 0, fi_stance: 0, fi_block: 0 };
  const ov = Q(), hipsQ = Q();
  let runPh = 0; // (a quick run up to someone, in a fight)
  let legYaw = 0; // squared up and stepping sideways: the hips turned that way (rad)
  const spineI = byName.Spine;
  // the sword carried: that arm hangs, and hardly swings, as you walk and run
  const swordArm = ["RightArm", "RightForeArm", "RightHand"].map((n) => byName[n]).filter((i) => i !== undefined);
  let carry = 0;

  // ---- swinging, and landing from it
  let onWeb = null, // the swing we're on (a new one is a new object)
    side = "Left", // the hand that holds / held it
    backAng = 1, // how far behind the anchor it started (rad)
    flyT = -1, // after letting go: 0..1 through the rest of the swing clip (-1: not playing)
    flipT = -1, // the landing backflip: 0..1, 1 = touching down (-1: not flipping)
    flipped = false, // one per flight
    flipOver = 0, // how long it's been ready to touch down
    landT = -1, // seconds since landing from a swing (-1: not landing)
    landHold = 1, // drops once you move off
    landings = 0;
  const hang = { Left: 0, Right: 0 }; // where on the arc: 0 behind the anchor, ½ under it, 1 ahead
  const hold = { Left: 0, Right: 0 }; // how much each arm reaches up its web (follows the rig)
  const SWING_AHEAD = 1.0; // rad past the anchor for the end of the swing clip
  function updateSwinging(dt, s) {
    const free = !s.onGround && !s.busy && !s.swimming;
    if (s.swing !== onWeb) {
      if (s.swing) {
        side = s.webArm;
        backAng = clamp(-s.swingAng, 0.35, 1.1);
        // a new swing starts from the start of the clip (or eases back to it
        // if the last one's still on show)
        if (W["hang" + side] < 0.05) hang[side] = 0;
        flyT = -1;
      } else if (free) flyT = 0;
      onWeb = s.swing;
    }
    if (onWeb) {
      const a = s.swingAng,
        to = clamp(0.5 + 0.5 * (a < 0 ? a / backAng : a / SWING_AHEAD), 0, 1);
      hang[side] += clamp((to - hang[side]) * (1 - Math.exp(-dt * 10)), -2.5 * dt, 2.5 * dt);
    }
    for (const h in hold) {
      const to = s.armsUp || (onWeb && h === side) ? 1 : 0; // (armsUp: a boxing match won)
      hold[h] += (to - hold[h]) * (1 - Math.exp(-dt * (to ? 20 : 12)));
    }
    if (flyT >= 0) {
      const c = src["fly" + side];
      flyT += c ? dt / (c.dur * (1 - c.a1) || 1) : 1;
      if (flyT >= 1 || !free) flyT = -1;
    }
    // the backflip: starts when there's just time for it, and speeds up or
    // slows down so the feet come round as we touch down
    if (!s.webAir || !free) {
      flipT = -1;
      flipped = false;
    } else if (flipT < 0) {
      if (src.flip && !flipped && !s.noFlip && s.landIn < FLIP_TIME * 1.1 && s.landIn > FLIP_TIME * 0.6) {
        flipT = flipOver = 0;
        flipped = true;
      }
    } else {
      flipT = Math.min(1, flipT + dt * clamp((1 - flipT) / Math.max(s.landIn, 0.05), 0.6 / FLIP_TIME, 2 / FLIP_TIME));
      if (flipT >= 1) flipOver += dt;
      if (s.trick || flipOver > 0.25) flipT = -1; // (what we were landing on has gone past)
    }
    // down: into the crouch, then up out of it (sooner if you move off)
    if (s.landings !== landings) {
      landings = s.landings;
      landT = src.land ? 0 : -1;
      landHold = 1;
    } else if (landT >= 0) {
      landT += dt;
      if (s.move > 0.1 && landT > 0.15) landHold -= dt / 0.25;
      if (landHold <= 0 || landWeight() <= 0 || s.busy || s.swimming || s.full > 0.5 || s.melee.body > 0.3 || (!s.onGround && landT > 0.1))
        landT = -1;
    }
  }
  function landWeight() {
    if (landT < 0) return 0;
    const u = clamp((landT - src.land.dur * (1 - src.land.a1)) / 0.4, 0, 1);
    return clamp(landHold, 0, 1) * (1 - u * u * (3 - 2 * u));
  }
  // where in its clip each of these is (0..1)
  const swingAt = {
    hangLeft: (c) => hangAt(c, hang.Left),
    hangRight: (c) => hangAt(c, hang.Right),
    flyLeft: (c) => flyAt(c),
    flyRight: (c) => flyAt(c),
    flip: (c) => (lastFlip = flipT < 0 ? lastFlip : c.a0 + (c.a1 - c.a0) * flipT),
    land: (c) => (lastLand = landT < 0 ? lastLand : Math.min(1, c.a1 + landT / c.dur)),
  };
  // (while they fade out, they stay where they were)
  let lastFly = 1, lastFlip = 1, lastLand = 1;
  const hangAt = (c, h) => (h < 0.5 ? c.a0 * h * 2 : c.a0 + (c.a1 - c.a0) * (h * 2 - 1));
  const flyAt = (c) => (lastFly = flyT < 0 ? lastFly : c.a1 + (1 - c.a1) * flyT);

  // Adds clip c at fraction u (0..1), weight w, to loc / hipsAt.
  function addClip(c, u, w, liftBy) {
    const x = clamp(u, 0, 1) * (c.n - 1), f0 = Math.min(c.n - 2, Math.floor(x)), t = x - f0;
    const rot = c.rot, o0 = f0 * nb * 4, o1 = o0 + nb * 4;
    for (let i = 0; i < nb; i++) {
      const q = loc[i], a = o0 + i * 4, b = o1 + i * 4;
      const x0 = rot[a] + (rot[b] - rot[a]) * t,
        y0 = rot[a + 1] + (rot[b + 1] - rot[a + 1]) * t,
        z0 = rot[a + 2] + (rot[b + 2] - rot[a + 2]) * t,
        w0 = rot[a + 3] + (rot[b + 3] - rot[a + 3]) * t;
      const s = q[0] * x0 + q[1] * y0 + q[2] * z0 + q[3] * w0 < 0 ? -w : w;
      q[0] += x0 * s; q[1] += y0 * s; q[2] += z0 * s; q[3] += w0 * s;
    }
    const h = c.hips, a = f0 * 3;
    for (let k = 0; k < 3; k++) hipsAt[k] += (h[a + k] + (h[a + 3 + k] - h[a + k]) * t) * w;
    hipsAt[1] += liftBy * w;
  }
  // bone i's turn in clip c at fraction u
  function clipRot(c, u, i, o) {
    const x = clamp(u, 0, 1) * (c.n - 1), f0 = Math.min(c.n - 2, Math.floor(x)), t = x - f0;
    const a = (f0 * nb + i) * 4, b = a + nb * 4;
    for (let k = 0; k < 4; k++) o[k] = c.rot[a + k] + (c.rot[b + k] - c.rot[a + k]) * t;
    return qnorm(o);
  }

  // s: what the player is doing (see syncHero in main.js). dt = 0 just
  // re-poses with the rig as it is now; snapAim puts the gun arm up at once.
  function update(dt, s, snapAim = false) {
    // ---- which clips, how much of each
    if (dt > 0) {
      if (s.onGround || s.busy || s.swimming) jumping = false;
      else if (wasGround && s.vy > 3) {
        jumping = true;
        jumpV = s.vy;
      } else if (jumping && s.vy < -jumpV * 1.2) jumping = false;
      wasGround = s.onGround;
      updateSwinging(dt, s);
    }
    for (const ch of CH) want[ch] = 0;
    // the sword (melee.js): an attack takes the whole body; the ready / block
    // stance takes it standing, and the upper body walking
    // (and bare hands the same, with the fist-fight clips)
    const bl = s.blade || null, ft = !bl && fists3 ? s.fist : null, fi = bl || ft,
      name = fi && fi.act ? (bl ? "sw_" : "fi_") + fi.act : null,
      act = name && src[name] ? name : null,
      stance = fi && !act && !onWeb && !s.swimming ? clamp(fi.stance, 0, 1) : 0,
      readyCh = bl ? "ready" : "fi_stance", guardCh = bl ? "guard" : "fi_block";
    if (act) swU[act] = fi.u;
    const out = !!(bl && bl.out);
    if (sword && out !== swordOut) sword.setEnabled((swordOut = out));
    const landW = act ? 0 : landWeight(), // (landing from a swing goes over everything else)
      rest1 = 1 - landW;
    if (landW > 0) want.land = landW;
    const add = (ch, w) => {
      if (w > 0) want[src[ch] ? ch : "rig"] += w * rest1;
    };
    if (act) want[act] = 1;
    else if (onWeb && s.swing) add("hang" + side, 1);
    else if (s.swimming) {
      add("swim", s.swimMove);
      add("tread", 1 - s.swimMove);
    } else {
      // on a steep face: climbing (up it, or down it facing the rock),
      // moving or holding on; the rest of the weight walks as usual
      const climbing = src.climbup ? clamp((s.climbUp || 0) + (s.climbDown || 0), 0, 1) * (1 - s.air) : 0;
      if (climbing > 0) {
        add("climbup", (s.climbUp || 0) * (1 - s.air));
        add("climbdown", (s.climbDown || 0) * (1 - s.air));
      }
      const ground = (1 - s.air) * (1 - climbing),
        go = (ft && ft.run ? 1 : Math.min(1, s.move / 0.6)) * ground,
        fast = clamp((s.move - 0.6) / 0.4, 0, 1);
      add("idle", (ground - go) * (1 - stance));
      if (stance > 0) add(fi.block ? guardCh : readyCh, (ground - go) * stance);
      if (ft && ft.run) add("jog", go);
      else if (s.slow && ft) {
        // (the legs walk the way you're going, turned under the body: see legYaw)
        add(s.moveF >= -0.2 ? "walk" : "back", go);
      } else if (s.slow) {
        // squared up to something: step whichever way we're going
        const sum = Math.abs(s.moveF) + Math.abs(s.moveR) || 1;
        add(s.moveF >= 0 ? "walk" : "back", (go * Math.abs(s.moveF)) / sum);
        add(s.moveR >= 0 ? "right" : "left", (go * Math.abs(s.moveR)) / sum);
      } else {
        add("jog", go * (1 - fast));
        add("run", go * fast);
      }
      add(flipT >= 0 ? "flip" : jumping ? "jump" : flyT >= 0 ? "fly" + side : "fall", s.air);
    }
    // (from one swing to the next, the legs go all the way from kicked out in
    // front to trailing behind: give them time)
    // (and from one sword move into the next)
    const gentle = ((onWeb || flyT >= 0) && flipT < 0 && landT < 0) || !!act;
    const k = started ? 1 - Math.exp(-dt * (act && ft ? 24 : gentle ? 7 : 13)) : 1; // (fists are quick)
    let sum = 0;
    for (const ch of CH) {
      W[ch] += (want[ch] - W[ch]) * k;
      if (W[ch] < 0.002) W[ch] = 0;
      sum += W[ch];
    }
    const kf = started ? 1 - Math.exp(-dt * 14) : 1;
    // (the rig's landing crouch, unless the landing clip is doing it)
    full += (Math.max(s.full, landT >= 0 ? 0 : s.crouch) - full) * kf;
    aimW = snapAim ? 1 : aimW + ((s.aim ? 1 : 0) - aimW) * (started ? 1 - Math.exp(-dt * 20) : 1);
    // (a long gun: the left arm holds it too)
    aim2W = snapAim && s.aim2 ? 1 : aim2W + ((s.aim2 ? 1 : 0) - aim2W) * (started ? 1 - Math.exp(-dt * 20) : 1);
    fistL += (s.fistL - fistL) * kf;
    fistR += (s.fistR - fistR) * kf;
    const walkStance = stance * (ft && ft.run ? 1 : Math.min(1, s.move / 0.6)) * (1 - s.air);
    if (ft && ft.run) runPh += dt * 13;
    for (const ch in over) over[ch] += ((fi && ch === (fi.block ? guardCh : readyCh) ? walkStance : 0) - over[ch]) * kf;
    let yawT = 0;
    if (ft && s.slow && walkStance > 0) {
      yawT = Math.atan2(s.moveR, s.moveF);
      if (s.moveF < -0.2) yawT -= Math.PI * Math.sign(yawT);
      yawT = clamp(yawT, -1.15, 1.15) * walkStance;
    }
    legYaw += (yawT - legYaw) * (started ? 1 - Math.exp(-dt * 9) : 1);
    follow(melee, s.melee, dt);
    follow(stunt, s.stunt, dt);
    started = true;

    // ---- blend the clips
    for (const q of loc) q[0] = q[1] = q[2] = q[3] = 0;
    hipsAt[0] = hipsAt[1] = hipsAt[2] = 0;
    const stride = (s.phase + runPh) / (2 * Math.PI) - 0.25; // (whole numbers: left foot furthest forward)
    let clipW = 0;
    for (const ch of CH) {
      const c = src[ch];
      if (!c) continue;
      let u, lift = 0;
      if (STEPS.has(ch)) {
        const rev = ch === "back" && backwards ? -1 : 1;
        u = c.t0 + (rev * stride) / c.cycles;
        u -= Math.floor(u);
      } else if (swingAt[ch]) {
        u = swingAt[ch](c);
      } else if (ch === "ready") {
        u = 0;
      } else if (ch === "fi_block") {
        // (held: the arms up round the head, just breathing)
        play[ch] = (play[ch] + dt * 0.45) % 1;
        u = 0.5 + 0.35 * Math.sin(play[ch] * 2 * Math.PI);
      } else if (ch.startsWith("sw_") || (ch.startsWith("fi_") && ch !== "fi_stance")) {
        u = swU[ch] || 0;
      } else if (ch === "jump") {
        u = c.a0 + (c.a1 - c.a0) * clamp((jumpV - s.vy) / (2 * jumpV), 0, 1);
      } else if (CLIMBS.has(ch)) {
        // hand over hand as far as you've really climbed (still: held where it is)
        u = (s.climbDist || 0) / Math.max(0.2, c.travel * size);
        u -= Math.floor(u);
      } else {
        const rate = ch === "swim" ? s.swimRate : 1;
        play[ch] = (play[ch] + (dt * rate) / c.dur) % 1;
        u = play[ch];
        // (metres above the player's origin → an offset from the rest pose)
        if (ch === "swim" || ch === "tread")
          lift = (s.sink + (ch === "swim" ? HERO.swimY : HERO.treadY) - HERO.lift) / size - rest[1];
      }
      if (W[ch] > 0) {
        addClip(c, u, W[ch], lift);
        clipW += W[ch];
      }
    }
    // how much of each part follows the rig instead
    const base = clipW > 0 ? both(1 - clipW / sum, full) : 1;
    const wBody = both(base, melee.body),
      wLeg = both(both(base, melee.legs), stunt.legs),
      wArms = both(both(base, melee.arms), stunt.arms),
      wArmL = both(both(wArms, hold.Left), aim2W),
      wArmR = both(both(wArms, hold.Right), aimW);
    const weight = { body: both(wBody, Math.max(stunt.arms, stunt.legs)), armLeft: wArmL, armRight: wArmR, legLeft: wLeg, legRight: wLeg };
    for (let i = 0; i < nb; i++) {
      if (clipW > 0) {
        qnorm(loc[i]);
        const w = weight[group[i]];
        if (w > 0) qmix(loc[i], relaxed[i], w, loc[i]);
      } else for (let j = 0; j < 4; j++) loc[i][j] = relaxed[i][j];
    }
    carry += ((out && !act && s.onGround && !onWeb && !s.swimming ? 0.75 : 0) - carry) * kf;
    if (carry > 0.002 && src.idle)
      for (const i of swordArm) qmix(loc[i], clipRot(src.idle, 0, i, ov), carry * Math.min(1, s.move / 0.6) * (1 - stance), loc[i]);
    for (const ch in over) {
      const w = over[ch], c = src[ch];
      if (w < 0.002 || !c) continue;
      const u = ch === "ready" ? 0 : ch === "fi_block" ? 0.5 : play[ch], side = ch === "ready" || ch === "guard";
      for (const i of upper) {
        clipRot(c, u, i, ov);
        // (the sword's stance is side-on: the chest goes by that, not by where
        // the walking hips point, or the head ends up looking off to the side)
        if (side && i === spineI) {
          qmul(clipRot(c, u, 0, qa), ov, qb);
          qmul(qinv(loc[0], qa), qb, ov);
        }
        qmix(loc[i], ov, w, loc[i]);
      }
    }
    for (let j = 0; j < 3; j++) hipsAt[j] = rest[j] + (clipW > 0 ? (hipsAt[j] / clipW) * (1 - wBody) : 0);
    // the back rounds as both knees come up (tucks, sitting), arches a little as they trail
    const bend = clamp(-(rig.legL.hip.rotation.x + rig.legR.hip.rotation.x) * 0.11, -0.1, 0.35);
    spine.forEach((i, n) => {
      const a = bendAxis[n];
      qmul(loc[i], qaxis(a[0], a[1], a[2], (bend * weight.body) / spine.length, qa), loc[i]);
    });
    for (const f of fists) {
      const w = f.side === "Left" ? fistL : fistR;
      if (w > 0.001) qmix(loc[f.i], f.q, w, loc[f.i]);
    }

    // ---- follow the rig: first its body (lean, crouch, twist) ...
    qeuler(rig.body.rotation, bodyQ);
    qmix(ONE, bodyQ, wBody, holdQ);
    holder.rotationQuaternion.copyFromFloats(holdQ[0], holdQ[1], holdQ[2], holdQ[3]);
    const bp = rig.body.position;
    holder.position.set(bp.x * wBody, bp.y * wBody, bp.z * wBody);
    // Climbing: the clip is a climb up (or down) a wall in front of the body.
    // Turned round to face the rock when climbing down, then tipped forward
    // until that wall lies along the slope (through your feet): the body lies
    // parallel to the face, hands and feet on it.
    const cw = (W.climbup || 0) + (W.climbdown || 0);
    if (cw > 0.002 && src.climbup) {
      climbE.x = (s.climbTilt || 0) * Math.min(1, cw);
      climbE.y = Math.PI * (W.climbdown || 0);
      climbE.z = 0;
      qeuler(climbE, qa);
      qmul(holdQ, qa, qb);
      holder.rotationQuaternion.copyFromFloats(qb[0], qb[1], qb[2], qb[3]);
      const wall = ((src.climbup.wall * (W.climbup || 0) + src.climbdown.wall * (W.climbdown || 0)) / cw) * size;
      rotate(qb, 0, 0, -wall * Math.min(1, cw), v);
      holder.position.x += v[0];
      holder.position.y += v[1];
      holder.position.z += v[2];
    }
    // ... then where its limbs point
    qmul(qinv(holdQ, holdI), bodyQ, holdI);
    for (const l of limbs) {
      l.w = l.kind === "leg" ? wLeg : l.side === "Left" ? wArmL : wArmR;
      if (l.w < 0.001) continue;
      qmul(holdI, qeuler(l.a.rotation, qa), qb);
      if (l.b) qmul(qb, qeuler(l.b.rotation, qa), qb);
      qmul(mirror(qb, qb), l.toBone, l.target);
    }
    // Changing hands between swings, an arm goes from overhead to behind the
    // back: nearly opposite poses, where the short way round can switch sides in
    // a single frame. So while swinging, arms can only turn so fast.
    const swinging = W.hangLeft + W.hangRight + W.flyLeft + W.flyRight + W.flip + W.land > 0.01;
    for (let i = 0; i < nb; i++) {
      const b = bones[i], l = drive[i], pr = b.parent < 0 ? sk.base.q : R[b.parent];
      if (i === spineI && Math.abs(legYaw) > 0.005) {
        // (the hips have been turned under it: the body itself hasn't)
        qmul(hipsQ, loc[i], qb);
        qmul(qinv(pr, qa), qb, loc[i]);
      }
      if (l && l.w >= 0.001) qmix(loc[i], qmul(qinv(pr, qa), l.target, qb), l.w, loc[i]);
      if (l && l.kind === "arm") {
        // (never the gun arm: it has to point where you shoot)
        if (swinging && !(l.side === "Right" && aimW > 0.02)) turnLimit(l.last, loc[i], 25 * dt);
        for (let j = 0; j < 4; j++) l.last[j] = loc[i][j];
      }
      qmul(pr, loc[i], R[i]);
      if (!i && Math.abs(legYaw) > 0.005) {
        for (let j = 0; j < 4; j++) hipsQ[j] = R[0][j];
        qmul(qaxis(0, 1, 0, -legYaw, qa), hipsQ, R[0]);
        qmul(qinv(pr, qa), R[0], loc[0]);
      }
      if (b.parent < 0) for (let j = 0; j < 3; j++) P[i][j] = hipsAt[j];
      else place(sk, i, R, P);
      const q = b.node.rotationQuaternion || (b.node.rotationQuaternion = new BABYLON.Quaternion());
      q.copyFromFloats(loc[i][0], loc[i][1], loc[i][2], loc[i][3]);
    }
    // Blending into and out of the landing crouch can push the feet into the
    // ground: lift the whole body back up by as much.
    if (W.land > 0.001 && s.onGround) {
      let low = Infinity;
      for (const i of soles) low = Math.min(low, P[i][1] - sk.P[i][1]);
      const up = Math.max(0, -low - 0.01 * rest[1]) * Math.min(1, W.land * 20);
      if (up > 0) for (const p of P) p[1] += up;
      hipsAt[1] += up;
    }
    hipsLocal(sk, hipsAt, v);
    bones[0].node.position.set(v[0], v[1], v[2]);

    for (const h of hands) {
      const p = P[h.i];
      h.node.position.set(-p[0] * size, p[1] * size + HERO.lift, p[2] * size);
      mirror(qmul(R[h.i], h.undo, qa), qa);
      h.node.rotationQuaternion.copyFromFloats(qa[0], qa[1], qa[2], qa[3]);
    }
  }

  const missing = CLIPS.filter((c) => c.need && !clips[c.id]).map((c) => c.id);
  console.info(
    `Character loaded: ${nb} bones, clips: ${Object.keys(clips).join(", ") || "none"}` +
      (missing.length ? ` (coded poses for: ${missing.join(", ")})` : "") +
      (sword ? "" : ". No sword: add its clips to player.glb with tools/convert.html"),
  );
  const sh = sk.P[byName.RightArm];
  const dist3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const limbTint = limbColors(meshes).catch((e) => {
    console.warn("Couldn't read the character's colours:", e);
    return null;
  });
  const armI = ["Left", "Right"].map((s) => byName[s + "Arm"]);
  return {
    // Where a shoulder is (in the rig body's space: the holder follows the body
    // while the rig drives the limbs), and how long the arm is from there to
    // the elbow and on to the middle of the palm: for putting hands on things.
    shoulder(left, out) {
      const p = P[armI[left ? 0 : 1]];
      out.x = -p[0] * size;
      out.y = p[1] * size + HERO.lift;
      out.z = p[2] * size;
      return out;
    },
    // what the sleeves and the hands look like ({ sleeve, hand }: Color3s, or
    // null): for the first-person arms, so they're this character's own
    limbColors: limbTint,
    armLen: [
      dist3(sk.P[byName.RightArm], sk.P[byName.RightForeArm]) * size,
      dist3(sk.P[byName.RightForeArm], sk.P[byName.RightHand]) * size + 0.07,
    ],
    holder,
    meshes,
    update,
    canSwing: !!src.hangLeft, // there's a clip for hanging from a web
    canClimb: !!src.climbup, // ... and for climbing steep faces
    get flipping() {
      return flipT >= 0; // doing the backflip before a landing
    },
    gunMount,
    // the sword's attacks (null: no sword clips, so no sword)
    sword: sword ? swordInfo : null,
    // the fist-fight clips (null: none, the rig does it): { dur (s), hit, back (0..1), travelAt(u) (m) }
    fists: fists3
      ? Object.fromEntries(Object.values(fists3).map((c) => [c.id, { dur: c.dur, hit: c.hit, back: c.back, travelAt: (u) => fistTravel(c.id, u, rest[1] * size) }]))
      : null,
    palmL: hands[0].palm,
    palmR: hands[1].palm,
    // the right shoulder, for lining up the gun arm
    shoulderX: Math.abs(sh[0]) * size,
    shoulderY: sh[1] * size + HERO.lift,
  };
}
