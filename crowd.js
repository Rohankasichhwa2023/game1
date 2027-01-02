// crowd.js — Mixamo models for the people closest to you. Everyone else keeps
// the simple figures from people.js, and so does everybody when there are no
// models (models/npc1.glb ..., made by the NPC mode of tools/convert.html).
//
// people.js still runs each person. This only swaps what's drawn: a few times a
// second the closest people (those on screen first) get a model, and it follows
// them — standing / walking / running clips matched to how fast they really
// move, and their coded poses (phone calls, waving, hands up, fights ...)
// copied onto the skeleton, with bent elbows and knees.
//
// How it stays cheap: each kind of person is one light mesh, drawn once for
// everybody who looks like that. Their skeletons are worked out here (fingers
// don't move on their own, so ~25 bones) and written to a small texture, one
// row per person, which Babylon's crowd shader reads to bend each copy. (That
// shader normally plays pre-recorded frames: here every person's "recording" is
// one frame long — their own row — and it's rewritten every frame.)
//
// Same maths as hero.js: bones are worked out in the model's (glTF) space, the
// game's space mirrored left-right.
import {
  Q, qmul, qinv, qnorm, qmix, rotate, qbetween, qeuler, mirror, unit,
  readSkeleton, toModel, place, qaxis, readClip, prepareClip, eachFrame, importGlb, plainMaterial,
} from "./hero.js";
import { NPCS, NPC_CLIPS, boneName, clipFor } from "./heroClips.js";
import { LITE } from "./engine.js";
import { GFX } from "./gfx.js";
import { loadFists, fistsOn } from "./fistClips.js";

// ---------------------------------------------------------------- settings
// F4 steps through these: how many people get a model, and how close (m) they
// have to be. (Past 50 m people.js switches to its far-away figures.)
const LEVELS = [
  { max: 0, near: 0 },
  { max: 10, near: 25 },
  { max: 20, near: 35 },
  { max: 30, near: 45 },
];
if (GFX.crowd > 3) LEVELS.push({ max: 50, near: 60 }); // (HIGH)
let level = GFX.crowd;
export const ROWS = Math.max(...LEVELS.map((l) => l.max));
// How far the elbows bend (rad) in each coded pose. (The simple figures' arms
// are straight: the hand stays roughly where theirs would be.)
const BEND = { surrender: 0.7, cower: 1.9, flee: 1.3, dodge: 0.8, annoyed: 1.2, wave: 0.9, watch: 1.3, chat: 1.3, down: 0.3 };
const ACT_BEND = { call: 2.3, text: 1.6, shoe: 0.6, stretch: 0.3, watch: 1.6 };

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const smooth = (a, b, x) => {
  const u = clamp((x - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};
const frac = (x) => x - Math.floor(x);

// ---------------------------------------------------------------- one kind of person
const NEEDED = ["Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot"].flatMap((b) => ["Left" + b, "Right" + b]);
const isFinger = (name) => /^(Left|Right)Hand./.test(name);

export function buildKind(scene, res, name) {
  const root = res.meshes[0];
  const sk = readSkeleton(root);
  const { bones, byName } = sk, nb = bones.length, rest = sk.P[0];
  for (const b of NEEDED) if (!(b in byName)) throw new Error(`it has no "${b}" bone: it needs a Mixamo skeleton`);
  const skinned = res.meshes.filter((m) => m.skeleton && m.getTotalVertices() > 0);
  if (skinned.length !== 1) throw new Error("it isn't an NPC model: build it with the converter's NPC mode");
  const src = skinned[0];

  // ---- clips
  const clips = {};
  for (const g of res.animationGroups) {
    const id = clipFor(g.name);
    if (!NPC_CLIPS.includes(id) || clips[id]) continue;
    const c = readClip(id, g, sk);
    if (c) clips[id] = c;
  }
  for (const g of [...res.animationGroups]) g.dispose();
  if (!clips.idle || !clips.walk) throw new Error("it needs idle and walk animations");
  const soles = ["LeftFoot", "RightFoot", "LeftToeBase", "RightToeBase"].filter((k) => k in byName).map((k) => byName[k]);
  for (const id in clips) {
    const c = clips[id];
    prepareClip(c, sk, 1);
    // the clips were made for someone else's legs: put the feet back on the ground
    let low = Infinity;
    const at = [0, 0, 0];
    const hipsOf = (f) => {
      for (let k = 0; k < 3; k++) at[k] = rest[k] + c.hips[f * 3 + k];
      return at;
    };
    eachFrame(c, sk, hipsOf, (f, R, P) => {
      for (const i of soles) low = Math.min(low, P[i][1] - sk.P[i][1]);
    });
    for (let f = 0; f < c.n; f++) c.hips[f * 3 + 1] -= low;
  }

  // fist fights: the same moves as the player's
  const fights = fistsOn(sk);

  // ---- size: as tall as the model is (Mixamo's are in centimetres)
  const top = byName.HeadTop_End !== undefined ? sk.P[byName.HeadTop_End][1] : rest[1] * 1.8;
  const tall = clamp(top > 10 ? top / 100 : top, 1.55, 1.95);
  const size = tall / top;

  // ---- the ways they move, slowest first: how far a stride goes (m), and how
  // fast that is as it was recorded (m/s). In between, they're blended, strides
  // and all, so the feet keep to the ground at any speed.
  const gaits = ["walk", "jog", "run"].filter((id) => clips[id]).map((id) => {
    const c = clips[id], stride = strideOf(c, sk) * size;
    return { id, c, stride, v: (stride * c.cycles) / c.dur, w: 0 };
  });
  const [walk, mid, sprint] = gaits;
  function setGait(speed) {
    const on = mid ? smooth(1.75, 2.2, speed) : 0; // walking → jogging ...
    const fast = sprint ? clamp((speed - 2.1) / Math.max(0.5, sprint.v - 2.1), 0, 1) : 0; // ... → running
    walk.w = 1 - on;
    if (mid) mid.w = on * (1 - fast);
    if (sprint) sprint.w = on * fast;
    return gaits.reduce((sum, g) => sum + g.stride * g.w, 0);
  }

  // ---- the mesh: every corner moved to where it is at rest, with the fingers
  // relaxed (as in the idle clip). After that a hand is one solid piece.
  const relaxed = bones.map((b, i) => (isFinger(b.name) ? [...clips.idle.rot.subarray(i * 4, i * 4 + 4)] : b.rest));
  const R0 = bones.map(Q), P0 = bones.map(() => [0, 0, 0]);
  toModel(sk, relaxed, rest, R0, P0);
  const joints = []; // per joint of the file: its matrix (file → resting body) and which bone it moves with
  for (const b of src.skeleton.bones) {
    const i = sk.index.get(b.getTransformNode()) ?? 0, hand = /^(Left|Right)Hand./.exec(bones[i].name);
    joints[b.getIndex()] = {
      m: timesMatrix(R0[i], P0[i], sk.base.s, b.getAbsoluteInverseBindMatrix().m),
      bone: hand ? byName[hand[1] + "Hand"] : i,
    };
  }
  const K = BABYLON.VertexBuffer;
  const [pos, nor, uv, ji, jw] = [K.PositionKind, K.NormalKind, K.UVKind, K.MatricesIndicesKind, K.MatricesWeightsKind].map((k) => src.getVerticesData(k));
  const n = pos.length / 3, cols = [], colOf = new Map(); // the bones that move the mesh: a column (4 pixels) each
  const outP = new Float32Array(n * 3), outN = new Float32Array(n * 3), outI = new Float32Array(n * 4), outW = new Float32Array(n * 4);
  for (let a = 0; a < n; a++) {
    let x = 0, y = 0, z = 0, nx = 0, ny = 0, nz = 0, total = 0;
    for (let j = 0; j < 4; j++) total += jw[a * 4 + j];
    for (let j = 0; j < 4; j++) {
      const w = jw[a * 4 + j] / (total || 1);
      if (!w) continue;
      const { m, bone } = joints[ji[a * 4 + j]], px = pos[a * 3], py = pos[a * 3 + 1], pz = pos[a * 3 + 2];
      x += w * (m[0] * px + m[4] * py + m[8] * pz + m[12]);
      y += w * (m[1] * px + m[5] * py + m[9] * pz + m[13]);
      z += w * (m[2] * px + m[6] * py + m[10] * pz + m[14]);
      const qx = nor[a * 3], qy = nor[a * 3 + 1], qz = nor[a * 3 + 2];
      nx += w * (m[0] * qx + m[4] * qy + m[8] * qz);
      ny += w * (m[1] * qx + m[5] * qy + m[9] * qz);
      nz += w * (m[2] * qx + m[6] * qy + m[10] * qz);
      if (!colOf.has(bone)) {
        colOf.set(bone, cols.length);
        cols.push(bone);
      }
      outI[a * 4 + j] = colOf.get(bone);
      outW[a * 4 + j] = w;
    }
    const l = Math.hypot(nx, ny, nz) || 1;
    outP.set([-x * size, y * size, z * size], a * 3);
    outN.set([-nx / l, ny / l, nz / l], a * 3);
  }
  // (mirroring turns each triangle over, which is the way round Babylon wants them)
  const vd = new BABYLON.VertexData();
  vd.positions = outP;
  vd.normals = outN;
  vd.uvs = uv;
  vd.indices = src.getIndices();
  vd.matricesIndices = outI;
  vd.matricesWeights = outW;
  const mesh = new BABYLON.Mesh("crowd_" + name, scene);
  vd.applyToMesh(mesh);
  mesh.isPickable = false;
  // (stand-in bones: they only tell Babylon the mesh bends, the texture says how)
  const bendy = new BABYLON.Skeleton("crowd_" + name, "crowd_" + name, scene);
  cols.forEach((_, i) => new BABYLON.Bone("b" + i, bendy, null, BABYLON.Matrix.Identity()));
  mesh.skeleton = bendy;
  mesh.numBoneInfluencers = 4;
  mesh.material = plainMaterial(src.material, scene);

  // ---- the texture, one row per person
  const width = cols.length * 4, data = new Float32Array(width * ROWS * 4);
  const tex = BABYLON.RawTexture.CreateRGBATexture(
    data, width, ROWS, scene, false, false, BABYLON.Texture.NEAREST_NEAREST, BABYLON.Constants.TEXTURETYPE_FLOAT,
  );
  mesh.bakedVertexAnimationManager = new BABYLON.BakedVertexAnimationManager(scene);
  mesh.bakedVertexAnimationManager.texture = tex;
  mesh.registerInstancedBuffer(ROW_KIND, 4);
  mesh.instancedBuffers[ROW_KIND] = new BABYLON.Vector4(0, 0, 0, 0);
  mesh.setEnabled(false); // (only its copies are drawn)

  // ---- limbs that can follow the coded poses, as in hero.js
  const drive = new Array(nb).fill(null);
  for (const side of ["Left", "Right"])
    for (const [part, next] of [["Arm", "ForeArm"], ["ForeArm", "Hand"], ["UpLeg", "Leg"], ["Leg", "Foot"]]) {
      const i = byName[side + part], turn = qbetween(unit(sk.P[i], sk.P[byName[side + next]]), [0, -1, 0], Q());
      drive[i] = { turn, toBone: qmul(turn, sk.R[i], Q()), target: Q(), w: 0 };
    }
  const limb = (s, part) => drive[byName[s + part]];
  const limbs = ["Left", "Right"].map((s) => ({
    arm: limb(s, "Arm"), fore: limb(s, "ForeArm"), thigh: limb(s, "UpLeg"), shin: limb(s, "Leg"),
  }));
  const P = sk.P, span = (a, b) => Math.hypot(P[a][0] - P[b][0], P[a][1] - P[b][1], P[a][2] - P[b][2]);
  const legLen = (span(byName.LeftUpLeg, byName.LeftLeg) + span(byName.LeftLeg, byName.LeftFoot)) * size;
  const hand = byName.RightHand, handL = byName.LeftHand;

  // what was loaded has done its job (its textures live on in the new material)
  const old = src.material;
  for (const s of res.skeletons) s.dispose();
  root.dispose(false, false);
  old.dispose(false, false);

  // ---- every frame: a person's pose → their row
  const active = bones.map((_, i) => i).filter((i) => !isFinger(bones[i].name) && !/_End$/.test(bones[i].name));
  const loc = bones.map(Q), R = bones.map(Q), Pn = bones.map(() => [0, 0, 0]), at = [0, 0, 0], v = [0, 0, 0];
  const qa = Q(), qb = Q(), look = Q(), half = Q(), turnBack = cols.map((i) => qinv(R0[i], Q()));
  const handBack = qinv(qmul(limbs[1].fore.turn, sk.R[hand], Q()), Q()), handBackL = qinv(qmul(limbs[0].fore.turn, sk.R[handL], Q()), Q());
  const feet = [byName.LeftFoot, byName.RightFoot], headBones = [byName.Neck, byName.Head].filter((i) => i !== undefined);
  const ONE = Q(), e = { x: 0, y: 0, z: 0 };
  const euler = (x, z, o) => {
    e.x = x;
    e.z = z;
    return qeuler(e, o);
  };

  // (wl: another weight for the hips and legs)
  const lower = bones.map((b, i) => i === 0 || /^(Left|Right)(UpLeg|Leg|Foot|Toe)/.test(b.name)), spineI = byName.Spine, hipsQ = Q();
  function addClip(c, u, wu, wl = wu) {
    const x = clamp(u, 0, 1) * (c.n - 1), f0 = Math.min(c.n - 2, Math.floor(x)), t = x - f0, rot = c.rot, a0 = f0 * nb * 4;
    for (const i of active) {
      const q = loc[i], a = a0 + i * 4, b = a + nb * 4, w = lower[i] ? wl : wu;
      let d = 0;
      for (let k = 0; k < 4; k++) d += q[k] * (rot[a + k] + (rot[b + k] - rot[a + k]) * t);
      const s = d < 0 ? -w : w;
      for (let k = 0; k < 4; k++) q[k] += (rot[a + k] + (rot[b + k] - rot[a + k]) * t) * s;
    }
    for (let k = 0; k < 3; k++) at[k] += (c.hips[f0 * 3 + k] + (c.hips[f0 * 3 + 3 + k] - c.hips[f0 * 3 + k]) * t) * wl;
  }

  // m: this person's model (see wear), p: the person (people.js).
  function pose(m, p, dt) {
    // how fast they're really going (− backward), measured: in some states
    // people.js moves them without setting their speed
    if (m.x === undefined) {
      m.x = p.x;
      m.z = p.z;
    } else if (dt > 0) {
      const sn = Math.sin(p.heading), cs = Math.cos(p.heading), vx = p.x - m.x, vz = p.z - m.z;
      let went = (vx * sn + vz * cs) / dt, yaw = 0;
      if (p.fight && p.brawl) {
        // squared up to someone: they step whichever way they're going, the
        // legs turned under the body
        const right = (vx * cs - vz * sn) / dt, all = Math.hypot(went, right);
        if (all > 0.2) {
          const back = went < -0.25 * all;
          yaw = Math.atan2(right, went);
          if (back) yaw -= Math.PI * Math.sign(yaw);
          yaw = clamp(yaw, -1.15, 1.15);
          went = back ? -all : all;
        }
      }
      m.yaw += (yaw - m.yaw) * (1 - Math.exp(-dt * 9));
      const now = p.state === "down" || Math.abs(went) > 8 ? 0 : went;
      m.v += (now - m.v) * (1 - Math.exp(-dt * 10));
      m.x = p.x;
      m.z = p.z;
    }
    const speed = Math.abs(m.v), go = smooth(0.08, 0.5, speed);
    m.phase += (m.v * dt) / setGait(speed);
    m.idle = frac(m.idle + dt / clips.idle.dur);
    for (const i of active) loc[i][0] = loc[i][1] = loc[i][2] = loc[i][3] = 0;
    at[0] = at[1] = at[2] = 0;
    // a fist fight (melee.js): what they're doing over the standing and walking,
    // each move faded in over the one before. Circling you, their own legs walk.
    let free = 1, walks = 0;
    if (fights) {
      const F = p.fight, L = m.moves, top = L[L.length - 1];
      if (F && !(top && top.n === F.n)) L.push({ c: fights[F.id], n: F.n, u: F.u, w: m.fresh ? 1 : 0, id: F.id });
      const kIn = 1 - Math.exp(-dt * (F && /^(stance|block|getup)$/.test(F.id) ? 11 : 24)), kOut = 1 - Math.exp(-dt * 7);
      L.forEach((l, i) => {
        if (F && i === L.length - 1) {
          l.u = F.u;
          l.w += (1 - l.w) * kIn;
        } else if (!F) l.w -= l.w * kOut;
      });
      while (L.length > 1 && (L[L.length - 1].w > 0.985 || L.length > 4)) L.shift();
      if (L.length && L[L.length - 1].w < 0.01 && !F) L.length = 0;
      const stepping = F && (F.id === "stance" || F.id === "block") ? smooth(0.35, 0.9, speed) : 0;
      m.step += (stepping - m.step) * (1 - Math.exp(-dt * 12));
      walks = m.step;
      for (let i = L.length - 1; i >= 0; i--) {
        const l = L[i], w = l.w * free;
        if (w > 0.001) addClip(l.c, l.u, w, w * (1 - walks));
        free -= w;
      }
    }
    const lo = free + (1 - free) * walks;
    if (go < 1) addClip(clips.idle, m.idle, (1 - go) * free, (1 - go) * lo);
    for (const { c, w } of gaits) if (go * w > 0) addClip(c, frac(c.t0 + m.phase / c.cycles), go * w * free, go * w * lo);

    // coded poses: arms, a kick, crouching, where they're looking
    const down = p.state === "down", k = m.fresh ? 1 : 1 - Math.exp(-dt * 9);
    m.arms += ((p.posed || down ? 1 : 0) - m.arms) * k;
    const bend = (p.state === "act" ? ACT_BEND[p.act] : BEND[p.state]) ?? 0.2;
    m.bend += (bend - m.bend) * k;
    m.fresh = false;
    const low = clamp(p.crouch * 0.6, 0, legLen * 0.8), crouch = down ? 0 : smooth(0, 0.12, low);
    const knee = Math.acos(clamp(1 - low / legLen, 0.05, 1)), kick = p.state === "brawl" && p.bKick ? p.bKick : 0;
    limbs.forEach((l, s) => {
      const ax = p.ax[s];
      l.arm.w = l.fore.w = m.arms * free;
      if (l.arm.w > 0.001) {
        // (fists: guard up with the elbows bent, straight for a punch, and
        // tucked in tight again when covering up)
        const b = p.state === "brawl"
          ? 1.7 * clamp((1.62 - ax) / 0.25, 0.05, 1) + 2 * clamp((ax - 1.72) / 0.2, 0, 1)
          : m.bend * clamp(ax / 0.8, 0.1, 1);
        euler(b / 2 - ax, s ? p.az[1] : -p.az[0], qa);
        qmul(mirror(qa, l.arm.target), l.arm.toBone, l.arm.target);
        qmul(qa, euler(-b, 0, qb), qa);
        qmul(mirror(qa, l.fore.target), l.fore.toBone, l.fore.target);
      }
      const kicking = free > 0.5 && s === 1 ? clamp(kick * 2, 0, 1) : 0;
      l.thigh.w = l.shin.w = Math.max(crouch, kicking);
      if (l.thigh.w > 0.001) {
        euler(kicking ? -kick : -knee, 0, qa);
        qmul(mirror(qa, l.thigh.target), l.thigh.toBone, l.thigh.target);
        qmul(qa, euler(kicking ? 0.2 : 2 * knee, 0, qb), qa);
        qmul(mirror(qa, l.shin.target), l.shin.toBone, l.shin.target);
      }
    });
    e.x = p.headPivot.rotation.x;
    e.y = p.headPivot.rotation.y;
    e.z = 0;
    mirror(qeuler(e, look), look);
    e.y = 0;
    qmix(ONE, look, 0.5, half);

    // the skeleton, parents first
    for (const i of active) {
      const b = bones[i], d = drive[i];
      qmul(b.parent < 0 ? sk.base.q : i === spineI ? hipsQ : R[b.parent], qnorm(loc[i]), R[i]);
      if (!i) {
        for (let c = 0; c < 4; c++) hipsQ[c] = R[0][c];
        const turned = m.yaw * walks;
        if (Math.abs(turned) > 0.005) qmul(qaxis(0, 1, 0, -turned, qa), hipsQ, R[0]);
      }
      if (d && d.w > 0.001) qmix(R[i], d.target, d.w, R[i]);
      else if (crouch > 0.001 && feet.includes(i)) qmix(R[i], sk.R[i], crouch, R[i]); // (feet flat)
      else if (headBones.includes(i)) qmul(half, R[i], R[i]);
      if (b.parent < 0) for (let c = 0; c < 3; c++) Pn[i][c] = rest[c] + at[c] * (1 - crouch);
      else place(sk, i, R, Pn);
    }
    // each bone's turn and shift from rest, in the game's space, as a matrix
    let o = m.row * width * 4;
    for (let c = 0; c < cols.length; c++, o += 16) {
      const i = cols[c];
      qmul(R[i], turnBack[c], qa);
      rotate(qa, P0[i][0], P0[i][1], P0[i][2], v);
      const tx = -(Pn[i][0] - v[0]) * size, ty = (Pn[i][1] - v[1]) * size, tz = (Pn[i][2] - v[2]) * size;
      mirror(qa, qa);
      const [x, y, z, w] = qa;
      data[o] = 1 - 2 * (y * y + z * z);
      data[o + 1] = 2 * (x * y + z * w);
      data[o + 2] = 2 * (x * z - y * w);
      data[o + 3] = 0;
      data[o + 4] = 2 * (x * y - z * w);
      data[o + 5] = 1 - 2 * (x * x + z * z);
      data[o + 6] = 2 * (y * z + x * w);
      data[o + 7] = 0;
      data[o + 8] = 2 * (x * z + y * w);
      data[o + 9] = 2 * (y * z - x * w);
      data[o + 10] = 1 - 2 * (x * x + y * y);
      data[o + 11] = 0;
      data[o + 12] = tx;
      data[o + 13] = ty;
      data[o + 14] = tz;
      data[o + 15] = 1;
    }
    m.hand.position.set(-Pn[hand][0] * size, Pn[hand][1] * size, Pn[hand][2] * size);
    mirror(qmul(R[hand], handBack, qa), qa);
    m.hand.rotationQuaternion.copyFromFloats(qa[0], qa[1], qa[2], qa[3]);
    if (m.handL) {
      // (only those who asked for it: boxing.js's gloves)
      m.handL.position.set(-Pn[handL][0] * size, Pn[handL][1] * size, Pn[handL][2] * size);
      mirror(qmul(R[handL], handBackL, qa), qa);
      m.handL.rotationQuaternion.copyFromFloats(qa[0], qa[1], qa[2], qa[3]);
    }
    // (people.js bobs the simple figures as they walk: the clips already do)
    m.hand.position.y -= p.bob || 0;
    m.copy.position.y = -(p.bob || 0);
  }

  const rows = Array.from({ length: ROWS }, () => null); // each row's model, made when first needed
  const free = rows.map((_, i) => i).reverse();
  // Put a model on person p, or take it off again.
  function wear(p) {
    const row = free.pop();
    if (row === undefined) return null;
    let m = rows[row];
    if (!m) {
      const copy = mesh.createInstance(`crowd_${name}_${row}`);
      copy.isPickable = false;
      copy.instancedBuffers[ROW_KIND] = new BABYLON.Vector4(row, row, 0, 0); // (first frame, last frame, offset, speed)
      const node = new BABYLON.TransformNode(`crowd_${name}_hand${row}`, scene);
      node.rotationQuaternion = new BABYLON.Quaternion();
      m = rows[row] = { row, copy, hand: node, kind };
    }
    m.copy.parent = m.hand.parent = p.root;
    // (already walking, if they are, so the swap doesn't show)
    const v = p.state === "down" ? 0 : p.state === "cross" && p.cross && p.cross.phase === "go" ? p.walk : p.speed;
    Object.assign(m, { x: undefined, z: undefined, v, phase: Math.random(), idle: Math.random(), yaw: 0, step: 0, moves: [], arms: 0, bend: 0.2, fresh: true });
    m.copy.setEnabled(true);
    return m;
  }
  function takeOff(m) {
    m.copy.setEnabled(false);
    m.copy.parent = m.hand.parent = null;
    free.push(m.row);
  }
  const kind = {
    name, mesh, tall, gaits, boneNames: cols.map((i) => bones[i].name), joint: (n) => (n in byName ? [-sk.P[byName[n]][0] * size, sk.P[byName[n]][1] * size, sk.P[byName[n]][2] * size] : [0, 0, 0]), fights: !!fights, pose, wear, takeOff, cols, data, width,
    triangles: vd.indices.length / 3,
    used: 0,
    upload: () => tex.update(data),
  };
  return kind;
}
const ROW_KIND = "bakedVertexAnimationSettingsInstanced"; // (the name Babylon's shader looks for)

// (rotation q, then scale s, then move to p) × a 4×4 matrix (column by column)
function timesMatrix(q, p, s, b) {
  const X = rotate(q, s, 0, 0, [0, 0, 0]), Y = rotate(q, 0, s, 0, [0, 0, 0]), Z = rotate(q, 0, 0, s, [0, 0, 0]);
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) {
    const [x, y, z, w] = [b[c * 4], b[c * 4 + 1], b[c * 4 + 2], b[c * 4 + 3]];
    for (let r = 0; r < 3; r++) o[c * 4 + r] = X[r] * x + Y[r] * y + Z[r] * z + p[r] * w;
    o[c * 4 + 3] = w;
  }
  return o;
}

// How far one full stride (two steps) of a clip carries you (in the model's
// units): how fast the feet slide back while they're on the ground.
export function strideOf(c, sk) {
  const { byName, P: rest } = sk, hips = rest[0];
  let sum = 0, count = 0;
  for (const side of ["Left", "Right"]) {
    const toe = byName[side + "ToeBase"] ?? byName[side + "Foot"], y = [], z = [];
    const at = [0, 0, 0];
    eachFrame(c, sk, (f) => {
      for (let k = 0; k < 3; k++) at[k] = hips[k] + c.hips[f * 3 + k];
      return at;
    }, (f, R, P) => {
      y.push(P[toe][1]);
      z.push(P[toe][2]);
    });
    const ground = Math.min(...y) + hips[1] * 0.025;
    for (let f = 1; f < c.n; f++)
      if (y[f] < ground && y[f - 1] < ground && z[f] < z[f - 1]) {
        sum += z[f - 1] - z[f];
        count++;
      }
  }
  const perFrame = count ? sum / count : 0;
  // (something sensible if the feet can't be read)
  return clamp((perFrame * (c.n - 1)) / c.cycles, hips[1] * 1.0, hips[1] * 4);
}

// ---------------------------------------------------------------- the crowd
let kinds = [],
  people = [],
  showParts = null,
  timer = 0,
  worn = 0;
const PHONE = { x: 0, y: -0.62, z: 0.06, rx: Math.PI / 2 }; // where people.js holds it

// Loads the models (those there are). opts: { peds, showParts } from people.js.
// Resolves once they're ready to draw; a model that can't be used is left out.
export async function loadCrowd(scene, opts) {
  people = opts.peds;
  showParts = opts.showParts;
  // (on a phone — engine.js's lite — the models' textures and skeletons are
  // memory it hasn't got: everyone keeps the simple figures; ?crowd=1 for them)
  if (LITE && !/[?&]crowd=1\b/.test(location.search)) {
    console.info("lite: no Mixamo people (everyone keeps the simple figures)");
    return 0;
  }
  if (!scene.getEngine().getCaps().textureFloat) {
    console.info("No Mixamo people: this graphics card can't read the textures they need.");
    return 0;
  }
  await loadFists();
  const made = await Promise.all(NPCS.map(async (name) => {
    const url = `models/${name}.glb`;
    let res = null, kind = null;
    try {
      res = await importGlb(url, scene);
      if (!res) return null;
      kind = buildKind(scene, res, name);
      // (compiled now, not when someone first walks up; if it fails, nobody uses it)
      await kind.mesh.material.forceCompilationAsync(kind.mesh, { useInstances: true });
      return kind;
    } catch (err) {
      console.warn(`Couldn't use ${url} (its people keep the simple figures):`, err);
      if (kind) kind.mesh.dispose(false, true);
      else if (res && !res.meshes[0].isDisposed()) res.meshes[0].dispose(false, true);
      return null;
    }
  }));
  kinds = made.filter(Boolean);
  if (kinds.length)
    console.info("Mixamo people: " + kinds.map((t) => `${t.name} (${Math.round(t.triangles)} triangles, ${t.cols.length} bones, ${t.tall.toFixed(2)} m)`).join(", "));
  else console.info("No NPC models: everyone keeps the simple figures. (Make them with the NPC mode of tools/convert.html)");
  return kinds.length;
}

function undress(p) {
  const m = p.model;
  p.model = null;
  const ph = p.phone.mesh;     // (people.js's phone slot: the mesh while they're rigged)
  if (ph && p.arms) {
    ph.parent = p.arms[1];
    ph.position.set(PHONE.x, PHONE.y, PHONE.z);
    ph.rotation.x = PHONE.rx;
  }
  m.kind.takeOff(m);
  m.kind.used--;
  worn--;
  showParts(p);
}
function dress(p, i) {
  // always the same kind for the same person
  const kind = kinds[(p.look3d ??= i) % kinds.length], m = kind.wear(p);
  if (!m) return;
  p.model = m;
  const ph = p.phone.mesh;
  if (ph) {
    ph.parent = m.hand;
    ph.position.set(0, -0.1, 0.03);
    ph.rotation.x = 0;
  }
  kind.used++;
  worn++;
  showParts(p);
}

// Who gets a model: the closest, with those behind the camera counted as
// further off (so swaps mostly happen out of sight) and those who already have
// one as a little closer (so two people don't keep swapping).
const cands = [];
function choose(pos, camera) {
  const { max, near } = LEVELS[level], cam = camera.globalPosition, ahead = camera.getForwardRay(1).direction;
  cands.length = 0;
  people.forEach((p, i) => {
    // (not story characters or enemies: they have looks of their own; and only
    // someone rigged — people.js rigs those near the player)
    if (!p.far || p.char || p.goon || p.charred) {
      if (p.charred && p.model) undress(p);
      return;
    }
    let d = Infinity;
    if (max && p.body && !p.dormant && p.state !== "away" && p.root.isEnabled()) {
      const at = p.root.position;
      d = Math.hypot(at.x - pos.x, at.y - pos.y, at.z - pos.z);
      if (d > (p.model ? near + 4 : near)) d = Infinity;
      else {
        const behind = (at.x - cam.x) * ahead.x + (at.y - cam.y) * ahead.y + (at.z - cam.z) * ahead.z < -1;
        d += (behind ? 12 : 0) - (p.model ? 4 : 0);
        if (p.brawl || p.koT != null) d -= 100; // (whoever's fighting you, first of all)
      }
    }
    if (d < Infinity) cands.push({ p, i, d });
    else if (p.model) undress(p);
  });
  cands.sort((a, b) => a.d - b.d);
  for (const c of cands.slice(max)) if (c.p.model) undress(c.p);
  for (const c of cands.slice(0, max)) if (!c.p.model) dress(c.p, c.i);
}

// Each frame, after people.js has moved everyone.
export function updateCrowd(dt, pos, camera) {
  if (!kinds.length) return;
  timer -= dt;
  if (timer <= 0) {
    timer = 0.25;
    choose(pos, camera);
  }
  if (!worn) return;
  for (const p of people) if (p.model) p.model.kind.pose(p.model, p, dt);
  for (const t of kinds) if (t.used) t.upload();
}

// F4: the next level (off → 10 → 20 → 30 people). Returns what to tell the player.
export function cycleCrowd() {
  if (!kinds.length) return "NO NPC MODELS YET<small>make them with tools/convert.html (NPC mode)</small>";
  level = (level + 1) % LEVELS.length;
  timer = 0;
  const { max, near } = LEVELS[level];
  return max ? `MIXAMO PEOPLE: UP TO ${max}<small>within ${near} m · <kbd>F4</kbd> for more / off</small>` : "MIXAMO PEOPLE: OFF<small><kbd>F4</kbd> to turn them on</small>";
}
// for the F3 overlay
export function crowdStatus() {
  if (!kinds.length) return "";
  const { max } = LEVELS[level];
  return `people ${max ? `${worn} of up to ${max} Mixamo` : "Mixamo off"} (F4)`;
}
