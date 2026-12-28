// trafficRules.js — how the traffic gets through junctions and round the other
// cars without driving through them (vehicles.js moves the cars and asks here).
//
//   planTurn(t)        which road a car takes next, picked on the way there, and
//                      the curve across the junction from its lane to that one's
//   poseAhead(t, d)    where the car is on that way d metres further on
//   mayEnter(t)        a junction is taken in turns: only cars whose curves
//                      across it keep clear of each other are in it at once
//   wayBlocked(t, ..)  would its body touch another car's in the next metres?
import { clamp, pick, angDiff } from "./engine.js";
import { pathAt } from "./roads.js";

const P = { x: 0, z: 0, tx: 0, tz: 1 };
const PTS = 10;                                   // points a curve is checked at
export const POSE = { x: 0, z: 0, h: 0 };
// how far along its road a car is, the way it's going
const along = (t) => (t.dir > 0 ? t.s : t.e.len - t.s);
function lanePoint(e, dir, u, o) {
  const p = pathAt(e, dir > 0 ? u : e.len - u, P), fx = p.tx * dir, fz = p.tz * dir;
  o.x = p.x + fz * e.lane; o.z = p.z - fx * e.lane; o.fx = fx; o.fz = fz;
  return o;
}
// how far from a junction's middle its crossing begins, on each road
function reachOf(nd, e) {
  if (nd.reach === undefined) {
    let w = 0;
    for (const q of nd.edges) w = Math.max(w, q.w);
    nd.reach = nd.edges.length > 2 ? w / 2 + 2.5 : w / 2;
  }
  return Math.min(nd.reach, e.len * 0.45);
}
function makeTurn(e, dir) {
  const nd = dir > 0 ? e.b : e.a, opts = nd.edges.filter((q) => q !== e);
  const e2 = opts.length ? pick(opts) : e, dir2 = e2 === e ? -dir : e2.a === nd ? 1 : -1;
  const r1 = reachOf(nd, e), r2 = reachOf(nd, e2);
  const a = lanePoint(e, dir, e.len - r1, {}), b = lanePoint(e2, dir2, r2, {});
  const gap = Math.hypot(b.x - a.x, b.z - a.z), bend = Math.abs(angDiff(Math.atan2(b.fx, b.fz), Math.atan2(a.fx, a.fz)));
  const k = e2 === e ? Math.max(gap * 0.7, r1) : gap * (0.333 + 0.06 * Math.min(1, bend / 1.57));
  const T = { nd, e, dir, e2, dir2, r1, r2, a, b, k, bend, pts: [] };
  for (let i = 0; i <= PTS; i++) { onCurve(T, i / PTS, POSE); T.pts.push(POSE.x, POSE.z); }
  // (a car on the way across takes the bends slowly)
  T.speed = bend > 0.35 ? clamp(9.5 - bend * 2.6, 4.5, 9) : 99;
  return T;
}
function onCurve(T, w, o) {
  w = clamp(w, 0, 1);
  const { a, b, k } = T, v = 1 - w;
  const x1 = a.x + a.fx * k, z1 = a.z + a.fz * k, x2 = b.x - b.fx * k, z2 = b.z - b.fz * k;
  const c0 = v * v * v, c1 = 3 * v * v * w, c2 = 3 * v * w * w, c3 = w * w * w;
  o.x = a.x * c0 + x1 * c1 + x2 * c2 + b.x * c3;
  o.z = a.z * c0 + z1 * c1 + z2 * c2 + b.z * c3;
  const d0 = v * v, d1 = 2 * v * w, d2 = w * w;
  o.h = Math.atan2((x1 - a.x) * d0 + (x2 - x1) * d1 + (b.x - x2) * d2, (z1 - a.z) * d0 + (z2 - z1) * d1 + (b.z - z2) * d2);
  return o;
}
// t.turn: the turn it's coming to (or half way through); t.last: the one it's
// just coming out of. (Other modules may have moved the car: then start again.)
export function planTurn(t) {
  if (!t.turn || t.turn.e !== t.e || t.turn.dir !== t.dir) t.turn = makeTurn(t.e, t.dir);
  if (t.last && (t.last.e2 !== t.e || t.last.dir2 !== t.dir || along(t) > t.last.r2 + t.spec.hd)) t.last = null;
  return t.turn;
}
// over the end of its road: onto the next
export function takeTurn(t, over) {
  const T = planTurn(t);
  t.last = T;
  t.e = T.e2; t.dir = T.dir2;
  t.s = T.dir2 > 0 ? over : T.e2.len - over;
  t.turn = null;
  planTurn(t);
}
export function poseAhead(t, d, o = POSE) {
  const u = along(t) + d, L = t.last, T = t.turn;
  if (L && u < L.r2) return onCurve(L, (L.r1 + u) / (L.r1 + L.r2), o);
  const over = u - (t.e.len - T.r1);
  if (over > 0 && over < T.r1 + T.r2) return onCurve(T, over / (T.r1 + T.r2), o);
  if (over > 0) lanePoint(T.e2, T.dir2, u - t.e.len, o);
  else lanePoint(t.e, t.dir, u, o);
  o.h = Math.atan2(o.fx, o.fz);
  return o;
}
// the most it may do now, to be slow enough by the bend
export function bendSpeed(t) {
  if (t.last && along(t) < t.last.r2) return t.last.speed;
  const T = t.turn;
  if (T.speed > 50) return 99;
  return Math.sqrt(T.speed * T.speed + 9 * Math.max(0, t.e.len - T.r1 - along(t)));
}

// ---------------------------------------------------------------- junctions
function curvesMeet(A, B, wide) {
  const p = A.pts, q = B.pts, w2 = wide * wide;
  for (let i = 0; i < p.length; i += 2)
    for (let j = 0; j < q.length; j += 2) {
      const dx = p[i] - q[j], dz = p[i + 1] - q[j + 1];
      if (dx * dx + dz * dz < w2) return true;
    }
  return false;
}
const holds = (o, T) => !o.gone && !o.ctl && !o.drowned && !(o.knockT > 0) && (o.turn === T || o.last === T);
// How far the car's nose is from the line it must wait at (m); Infinity if it
// may cross. near(x, z, h, spec): is a standing car in that place?
export function mayEnter(t, now, standing) {
  const T = t.turn, nd = T.nd;
  if (nd.edges.length < 3) return Infinity;
  const line = t.e.len - T.r1 - along(t) - t.spec.hd - 0.6;
  if (line > 4 + t.speed * t.speed / 12) return Infinity;   // (not there yet)
  const Q = nd.inside || (nd.inside = []);
  let mine = null;
  for (let i = Q.length - 1; i >= 0; i--) {
    const q = Q[i];
    // (one let in that never came: its turn goes to the next)
    if (!holds(q.t, q.T) || (q.t !== t && now > q.until && q.t.turn === q.T && q.t.e.len - q.T.r1 - along(q.t) - q.t.spec.hd > 0)) Q.splice(i, 1);
    else if (q.t === t && q.T === T) mine = q;
  }
  if (mine) return Infinity;
  if (line < -1.5) { Q.push({ t, T, until: now + 6000 }); return Infinity; }   // (already in it)
  for (const q of Q) if (q.T.e !== T.e && curvesMeet(q.T, T, q.t.spec.hw + t.spec.hw + 0.7)) return line;
  // don't go in unless there's room to come out
  lanePoint(T.e2, T.dir2, Math.min(T.e2.len, T.r2 + t.spec.hd + 0.5), POSE);
  if (standing(POSE.x, POSE.z, Math.atan2(POSE.fx, POSE.fz), t)) return line;
  Q.push({ t, T, until: now + 6000 });
  return Infinity;
}

// ---------------------------------------------------------------- bodies
// Do two boxes on the ground (middle, heading, half width, half length) touch?
export function boxesTouch(ax, az, ah, aw, al, bx, bz, bh, bw, bl) {
  const dx = bx - ax, dz = bz - az, sa = Math.sin(ah), ca = Math.cos(ah), sb = Math.sin(bh), cb = Math.cos(bh);
  const c = Math.abs(ca * cb + sa * sb), s = Math.abs(sa * cb - ca * sb);
  return Math.abs(dx * sa + dz * ca) < al + bl * c + bw * s && Math.abs(dx * ca - dz * sa) < aw + bw * c + bl * s
    && Math.abs(dx * sb + dz * cb) < bl + al * c + aw * s && Math.abs(dx * cb - dz * sb) < bw + aw * c + al * s;
}
const W = { x: 0, z: 0, h: 0 };
let ids = 0;
// Is o in the way of t's next `far` metres?
export function wayBlocked(t, o, far) {
  const a = t.spec, b = o.spec, dx = o.vx - t.vx, dz = o.vz - t.vz, R = a.hd + b.hd + a.hw + b.hw + far;
  if (dx * dx + dz * dz > R * R) return false;
  t.id ??= ids++; o.id ??= ids++;
  const oncoming = Math.abs(angDiff(o.heading, t.heading)) > 2.4, m = oncoming ? 0.02 : 0.15;
  // (got into each other already, knocked or spawned so: one drives clear, the other waits)
  if (boxesTouch(t.vx, t.vz, t.heading, a.hw, a.hd, o.vx, o.vz, o.heading, b.hw, b.hd)) {
    const front = dx * Math.sin(t.heading) + dz * Math.cos(t.heading) > 0, back = dx * Math.sin(o.heading) + dz * Math.cos(o.heading) < 0;
    return front && (!back || o.id < t.id);
  }
  // (each in the other's way: one of them edges past as far as it can)
  if (o.by === t && t.by === o && t.id < o.id) far = Math.min(far, 1.3);
  return sweep(t, far, a.hw + m, o.vx, o.vz, o.heading, b.hw, b.hd);
}
function sweep(t, far, hw, x, z, h, bw, bl) {
  for (let d = Math.min(1.2, far); ; d += 1.2) {
    poseAhead(t, Math.min(d, far), W);
    if (boxesTouch(W.x, W.z, W.h, hw, t.spec.hd + 0.3, x, z, h, bw, bl)) return true;
    if (d >= far) return false;
  }
}
// ... or a car left standing there (its box in the city)? One parked at the kerb
// may be brushed past: a bus fills its lane to the edge.
export function parkedInWay(t, s, far) {
  const q = s.rot;
  return sweep(t, far, t.spec.hw * 0.8, q.cx, q.cz, Math.atan2(q.s, q.c), s.lx1, s.lz1);
}
