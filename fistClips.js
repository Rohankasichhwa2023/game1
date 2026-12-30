// fistClips.js — the fist-fight animations (Mixamo's, packed into
// models/fists.bin by tools/bakeFists.mjs), for everyone who fights: the player
// (hero.js), the full models on people near you (crowd.js), and the light
// figures everyone else is drawn as (people.js), who get the same moves with
// straight arms and legs.
//
// The moves are stored as how far each bone has turned from the T pose, so
// they fit any Mixamo skeleton whatever its proportions.
//
//   melee.js says what a person is doing with fightPose(p, id, u): the clip and
//   how far into it (0..1). p.fight is that; crowd.js blends between them.
// Without models/fists.bin everything falls back to the coded poses.
import { Q, qmul, qinv, toModel, eachFrame } from "./hero.js";

let raw = null, loading = null;
export const fistsLoaded = () => !!raw;
export function loadFists() {
  return (loading ??= (async () => {
    try {
      const res = await fetch("models/fists.bin");
      if (!res.ok) throw new Error("models/fists.bin: " + res.status);
      const buf = await res.arrayBuffer(), n = new DataView(buf).getUint32(0, true);
      const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n)));
      const data = new Int16Array(buf, 4 + n);
      for (const [id, c] of Object.entries(head.clips)) {
        c.id = id;
        c.dur = (c.n - 1) / head.fps;
      }
      raw = { ...head, data };
    } catch (e) {
      console.warn("No fighting animations (fist fights use the coded poses):", e);
    }
    return raw;
  })());
}
export const fistClip = (id) => (raw && raw.clips[id]) || null;

// Every clip on skeleton sk, as hero.js and crowd.js play them: { id, n, dur,
// rot (each bone's own turn, frame by frame), hips (from rest, model units),
// hit, back (0..1) }. null if they haven't been loaded.
export function fistsOn(sk) {
  if (!raw) return null;
  const { bones, byName } = sk, nb = bones.length, rest = sk.P[0], { data } = raw, m = raw.bones.length;
  const from = bones.map((b, i) => (byName[b.name] === i ? raw.bones.indexOf(b.name) : -1));
  const soles = ["LeftFoot", "RightFoot", "LeftToeBase", "RightToeBase"].filter((k) => k in byName).map((k) => byName[k]);
  const R = bones.map(Q), inv = Q(), d = Q(), q = Q(), out = {};
  for (const c of Object.values(raw.clips)) {
    const { n } = c, rot = new Float32Array(n * nb * 4), hips = new Float32Array(n * 3);
    for (let f = 0; f < n; f++) {
      for (let i = 0; i < nb; i++) {
        const pr = bones[i].parent < 0 ? sk.base.q : R[bones[i].parent];
        if (from[i] < 0) qmul(pr, bones[i].rest, R[i]);
        else {
          const o = c.rot + (f * m + from[i]) * 4;
          for (let k = 0; k < 4; k++) d[k] = data[o + k] / 32767;
          qmul(d, sk.R[i], R[i]);
        }
        qmul(qinv(pr, inv), R[i], q);
        const o = (f * nb + i) * 4, b = o - nb * 4;
        const s = f && rot[b] * q[0] + rot[b + 1] * q[1] + rot[b + 2] * q[2] + rot[b + 3] * q[3] < 0 ? -1 : 1;
        for (let k = 0; k < 4; k++) rot[o + k] = q[k] * s;
      }
      for (let k = 0; k < 3; k++) hips[f * 3 + k] = (data[c.hips + f * 3 + k] / 8192) * rest[1];
    }
    const clip = { id: c.id, n, dur: c.dur, rot, hips, hit: c.hit, back: c.back, cycles: 1, t0: 0 };
    // legs of another length: as high off the ground as the soles were
    const at = [0, 0, 0];
    eachFrame(clip, sk, (f) => {
      for (let k = 0; k < 3; k++) at[k] = rest[k] + hips[f * 3 + k];
      return at;
    }, (f, _, P) => {
      if (hips[f * 3 + 1] < -0.45 * rest[1]) return;          // (lying down: by the hips)
      let low = Infinity;
      for (const i of soles) low = Math.min(low, P[i][1] - sk.P[i][1]);
      hips[f * 3 + 1] += (data[c.low + f] / 8192) * rest[1] - low;
    });
    out[c.id] = clip;
  }
  return out;
}

// How far (m, for someone whose hips are `leg` m up) a clip has carried them by u.
export function fistTravel(id, u, leg = 0.98) {
  const c = fistClip(id);
  if (!c || c.travel === undefined) return 0;
  const x = Math.max(0, Math.min(1, u)) * (c.n - 1), f = Math.min(c.n - 2, Math.floor(x)), a = raw.data[c.travel + f];
  return ((a + (raw.data[c.travel + f + 1] - a) * (x - f)) / 8192) * leg;
}

// Person p (people.js) is u (0..1) into clip id. `again`: from its start, even
// if it's the one already playing. lean / roll: the whole body tipped as well.
let count = 0;
export function fightPose(p, id, u, again = false, lean = 0, roll = 0) {
  const F = p.fight || (p.fight = { id: null, u: 0, n: 0 });
  if (F.id !== id || again) {
    F.id = id;
    F.n = ++count;
  }
  F.u = u < 0 ? 0 : u > 1 ? 1 : u;
  p.bTwist = p.bKick = p.bCrouch = 0;
  p.bRoll = roll;
  if (p.model && p.model.kind.fights) {
    p.bLean = lean;
    p.bLift = 0;
    p.bLegs = null;
    return;
  }
  // a light figure: straight legs, arms with an elbow, and a body that tips over from the feet
  const c = raw.clips[id], x = F.u * (c.n - 1), f = Math.min(c.n - 2, Math.floor(x)), t = x - f, o = c.fig + f * 9, { data } = raw;
  const v = (k) => (data[o + k] + (data[o + 9 + k] - data[o + k]) * t) / 8192;
  const a = p.bArms && p.bArms.own ? p.bArms : (p.bArms = Object.assign([0, 0, 0, 0], { own: true })), l = p.bLegs || (p.bLegs = [0, 0, 0, 0]);   // (legs, elbows)
  for (let k = 0; k < 4; k++) a[k] = v(k);
  p.bLean = v(4) + lean;
  l[0] = -v(5);
  l[1] = -v(6);
  l[2] = v(7);
  l[3] = v(8);
  p.bLift = 0.13 * Math.min(1, Math.abs(p.bLean) / 1.4);
  if (id === "fly") p.bLift = 0.4 * Math.sin(Math.PI * Math.max(0, Math.min(1, (F.u - 0.1) / 0.36)));   // (off the ground)
}
