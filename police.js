// police.js — the wanted level and the police who come with it.
//
// Crimes (gunfire, running people over, the sword, ramming and taking cars,
// anything done to a cop; not a fist fight with a passer-by) add HEAT; heat buys STARS (1–5). Below one
// star the heat fades on its own; once you have a star it only goes when you
// shake the police off: stay out of their sight until the search runs out
// (the stars blink while they're looking). They see you from the street, so
// the way to lose them is up — over the rooftops — or round enough corners.
//
// Units are traffic entries (vehicles.js), so they crash, get knocked about,
// shot up and stolen like any other car; this module steers them (t.ctl):
// along the roads towards you (a distance field over the road graph), round
// slower traffic, and straight at you once they have you in sight — ramming
// your car, or pulling up and getting out if you're on foot. At one star the
// officers want to cuff you (stand still long enough and you're BUSTED); from
// two up they shoot, take cover to reload and work round to a clear shot. Four
// stars bring tactical teams and a tank, five a second tank and helicopters
// (policeHeli.js).
//
// They aren't tied to the roads: where you're off them (the airport, a park, a
// beach), cars leave the road and officers run, by the map in policeNav.js.
import { traffic, spawnPolice, dropTraffic, policeKit, specOf, knockTraffic, TANK_GUN } from "./vehicles.js";
import { nodes, edges, pathAt, otherEnd, nearestEdge } from "./roads.js";
import { spawnGoon, removeGoon, knockDown } from "./people.js";
import { blocked, freeSpot, stepToward, turn } from "./combat.js";
import { terrainH, clamp, angDiff, scene, litMat, hex } from "./engine.js";
import { initNav, navTo, navWork, navClear, navDist, navAim } from "./policeNav.js";
import { initHeli, buildHeli, updateHelis, resetHelis, heliSees, heliList, heliNear } from "./policeHeli.js";
export { heliTargets } from "./policeHeli.js";

// hooks from main.js: shotClear(a, b), hurtPlayer(n, fx, fz), tracer(a, b),
// spark(p, s, l), shotSound(x, z), bust(), ram(t, impact, nx, nz),
// toast(html, ms), camDir() → {x, z}, suppressed() → no heat right now
let H = {};
export function initPolice(hooks) {
  H = hooks || {};
  buildHud();
  buildHeli(policeKit()); // (now, not mid-chase)
  initNav((x, z) => (H.water ? H.water(x, z) : false));
  initHeli({ ...H, crime });
}

// ---------------------------------------------------------------- heat & stars
const STARS = [20, 80, 180, 320, 500];
const HEAT = {
  punch: 9, // a sword blow that lands on someone (bare hands are let off: main.js)
  down: 24, // someone knocked down (run over, shot, cut down)
  shot: 3, // each shot fired
  ram: 5, // a car rammed (more for a hard hit)
  jack: 12, // a car taken from its driver
  wreck: 30, // a car blown up
  arson: 16, // something set alight (dragon fire)
  hitCop: 60,
  copDown: 95,
  shootCop: 7, // (they take a good few hits)
  ramCop: 24,
  jackCop: 80,
};
// (engaged: a unit or an officer has actually had eyes on you; until then the
// search clock runs slow, so a star doesn't lapse before anyone has turned up)
export const wanted = { heat: 0, stars: 0, seen: false, engaged: false, searchT: 0, last: { x: 0, z: 0 } };
const starsOf = (h) => {
  let n = 0;
  while (n < 5 && h >= STARS[n]) n++;
  return n;
};
const searchTime = () => 7 + 3.5 * wanted.stars;
let me = { x: 0, y: 0, z: 0 }, pv = null, pvel = { x: 0, z: 0 };
// A crime at (x, z) (the player's spot if left out); amount overrides the table.
export function crime(kind, amount) {
  if (H.suppressed && H.suppressed(kind)) return;
  // (somewhere the police are thick on the ground — Scarlet Row at night — it counts for more)
  const add = (amount ?? HEAT[kind] ?? 5) * (H.heatScale ? H.heatScale(kind) : 1);
  const before = wanted.stars;
  wanted.heat = Math.min(640, wanted.heat + add);
  wanted.stars = Math.max(before, starsOf(wanted.heat));
  if (wanted.stars > 0) spotted(); // (someone's calling it in: they know where you are)
  if (wanted.stars > before) {
    hud.pulse = 1;
    if (!before && H.toast) H.toast("WANTED<small>Lose the police: get out of sight. Up on the rooftops their cars can't follow</small>", 3600);
    if (before < 4 && wanted.stars === 4 && H.toast) H.toast("TANK INBOUND<small>When its gun stops moving, it's about to fire: run</small>", 4200);
    else if (before < 5 && wanted.stars === 5 && H.toast) H.toast("HELICOPTERS INBOUND<small>Get something over your head, or shoot them down</small>", 4200);
  }
}
function spotted() {
  wanted.seen = true;
  wanted.searchT = 0;
  wanted.last.x = me.x;
  wanted.last.z = me.z;
}
export const isWanted = () => wanted.stars > 0;

// ---------------------------------------------------------------- the road graph: distance to the goal
// Dijkstra from the goal (where you are / were last seen) over every road
// node; a unit at a junction takes the road that's shortest from there.
let dist = null, goalE = null, goalS = 0, fieldT = 0;
let goalGap = 0; // how far off that road you are
let starts = []; // roads a new unit could come from: [edge, …]
const navGoal = { x: 1e9, z: 1e9 };
let navT = 0;
const field = { x: 1e9, z: 1e9 };
const hp = [], hd = []; // binary heap: node ids, their distances
function heapPush(id, d) {
  let i = hp.length;
  hp.push(id);
  hd.push(d);
  while (i > 0) {
    const j = (i - 1) >> 1;
    if (hd[j] <= d) break;
    hp[i] = hp[j];
    hd[i] = hd[j];
    i = j;
  }
  hp[i] = id;
  hd[i] = d;
}
function heapPop() {
  const id = hp[0], last = hp.length - 1;
  const lid = hp[last], ld = hd[last];
  hp.length = hd.length = last;
  if (last > 0) {
    let i = 0;
    for (;;) {
      let c = 2 * i + 1;
      if (c >= last) break;
      if (c + 1 < last && hd[c + 1] < hd[c]) c++;
      if (hd[c] >= ld) break;
      hp[i] = hp[c];
      hd[i] = hd[c];
      i = c;
    }
    hp[i] = lid;
    hd[i] = ld;
  }
  return id;
}
// distance s along e of the point on it nearest (x, z)
function project(e, x, z) {
  let best = Infinity, bs = 0;
  for (let i = 0; i < e.xs.length - 1; i++) {
    const ax = e.xs[i], az = e.zs[i], dx = e.xs[i + 1] - ax, dz = e.zs[i + 1] - az;
    const k = clamp(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    const qx = ax + dx * k - x, qz = az + dz * k - z, d = qx * qx + qz * qz;
    if (d < best) {
      best = d;
      bs = e.cum[i] + k * (e.cum[i + 1] - e.cum[i]);
    }
  }
  return bs;
}
// the road nearest (x, z): the quick lookup (roads within a cell or so), or
// failing that every road (once a field, and only when you're well off-road)
const box = new Map();
function roadNear(x, z) {
  const ne = nearestEdge(x, z);
  if (ne) return ne.e;
  let best = null, bd = Infinity;
  for (const e of edges) {
    let b = box.get(e);
    if (!b) box.set(e, (b = [Math.min(...e.xs), Math.max(...e.xs), Math.min(...e.zs), Math.max(...e.zs)]));
    const gx = Math.max(b[0] - x, 0, x - b[1]), gz = Math.max(b[2] - z, 0, z - b[3]);
    if (gx * gx + gz * gz >= bd) continue;
    const s = project(e, x, z), q = pathAt(e, s, Q), d = (q.x - x) ** 2 + (q.z - z) ** 2;
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  return best;
}
function buildField(x, z) {
  const e = roadNear(x, z);
  if (!e) return;
  field.x = x;
  field.z = z;
  goalE = e;
  goalS = project(e, x, z);
  if (!dist || dist.length !== nodes.length) dist = new Float64Array(nodes.length);
  dist.fill(1e9);
  hp.length = hd.length = 0;
  dist[e.a.id] = goalS;
  dist[e.b.id] = Math.min(dist[e.b.id], e.len - goalS);
  heapPush(e.a.id, dist[e.a.id]);
  heapPush(e.b.id, dist[e.b.id]);
  while (hp.length) {
    const d0 = hd[0], id = heapPop();
    if (d0 > dist[id]) continue;
    for (const ed of nodes[id].edges) {
      const o = otherEnd(ed, nodes[id]), d = d0 + ed.len;
      if (d < dist[o.id]) {
        dist[o.id] = d;
        heapPush(o.id, d);
      }
    }
  }
  for (const t of units) if (t.u) t.u.next = null; // (re-plan the next turn)
  const g = pathAt(e, goalS, Q);
  goalGap = Math.hypot(g.x - x, g.z - z);
  starts = edges.filter((ed) => ed.len >= 12 && Math.min(dist[ed.a.id], dist[ed.b.id]) < 700);
}
// road distance to the goal from s along e, driving in direction dir
function costFrom(e, s, dir) {
  if (e === goalE && (dir > 0 ? goalS >= s : goalS <= s)) return Math.abs(goalS - s);
  const nd = dir > 0 ? e.b : e.a;
  return (dir > 0 ? e.len - s : s) + dist[nd.id];
}
// the road to take at node nd (coming in along t.e)
function planNext(t, nd) {
  let best = t.e, bc = Infinity;
  const opts = nd.edges;
  if (t.u.wander) {
    const o = opts.filter((e) => e !== t.e);
    best = o.length ? o[Math.floor(Math.random() * o.length)] : t.e;
  } else
    for (const e of opts) {
      if (e === t.e && opts.length > 1) continue;
      const c = e === goalE ? (e.a === nd ? goalS : e.len - goalS) : e.len + dist[otherEnd(e, nd).id];
      if (c < bc) {
        bc = c;
        best = e;
      }
    }
  t.u.next = { from: nd, e: best };
  return best;
}
const Q = { x: 0, z: 0, tx: 0, tz: 1 };
// point `ahead` metres on along the planned route (forward tangent in tx, tz)
function along(t, ahead, out) {
  let e = t.e, dir = t.dir, s = t.s + dir * ahead;
  if (s > e.len || s < 0) {
    const over = s > e.len ? s - e.len : -s;
    const nd = dir > 0 ? e.b : e.a;
    const n = t.u.next && t.u.next.from === nd ? t.u.next.e : planNext(t, nd);
    if (n !== e) {
      dir = n.a === nd ? 1 : -1;
      s = dir > 0 ? over : n.len - over;
      e = n;
    }
    s = clamp(s, 0, e.len);
  }
  pathAt(e, s, out);
  out.tx *= dir;
  out.tz *= dir;
  return out;
}
// back on the road graph after driving off it (a chase, a crash)
function resnap(t) {
  const e = roadNear(t.vx, t.vz);
  if (!e) return;
  t.e = e;
  t.s = project(e, t.vx, t.vz);
  pathAt(e, t.s, Q);
  t.dir = Math.sin(t.heading) * Q.tx + Math.cos(t.heading) * Q.tz >= 0 ? 1 : -1;
  t.u.next = null;
}

// ---------------------------------------------------------------- units
const UNIT = {
  car: { top: 27, acc: 9, brake: 22, rmin: 5.5, crew: 2 },
  bike: { top: 30, acc: 11, brake: 24, rmin: 4, crew: 1 },
  tank: { top: 13, acc: 4.5, brake: 14, rmin: 4, crew: 0 },
};
const CARS = [0, 1, 2, 3, 4, 5],
  BIKES = [0, 1, 1, 2, 2, 3],
  TANKS = [0, 0, 0, 0, 1, 2],
  HELIS = [0, 0, 0, 0, 0, 2];
const units = []; // traffic entries we're driving
const patrols = []; // police in the ordinary traffic (they join a chase nearby)
let spawnT = 0;
const P1 = { x: 0, z: 0, tx: 0, tz: 1 }, P2 = { x: 0, z: 0, tx: 0, tz: 1 };

// a few patrol cars and bikes going about in the traffic (no lights)
export function spawnPatrols() {
  const kinds = [["city", 6, 2], ["london", 3, 1], ["paris", 2, 1], ["kathmandu", 1, 1]];
  for (const [district, cars, bikes] of kinds) {
    const pool = edges.filter((e) => e.district === district && e.len > 30);
    if (!pool.length) continue;
    for (let i = 0; i < cars + bikes; i++) {
      const e = pool[Math.floor(Math.random() * pool.length)];
      const t = spawnPolice(i < cars ? "car" : "bike", e, 5 + Math.random() * (e.len - 10), Math.random() < 0.5 ? 1 : -1);
      t.patrol = true;
      patrols.push(t);
    }
  }
}
// Officers standing about (Scarlet Row's beat cops): they're eyes too —
// anything you do in front of them is seen. { x, z } each, kept up to date
// by whoever owns them.
export const watchers = new Set();
// a patrol car put into the traffic 60–260 m from (x, z), out of your sight
// (Scarlet Row keeps a couple about at night)
export function spawnPatrolNear(x, z, kind = "car") {
  const cd = H.camDir ? H.camDir() : null;
  const near = edges.filter((e) => e.len > 24 && Math.abs(e.xs[0] - x) < 320 && Math.abs(e.zs[0] - z) < 320);
  for (let i = 0; i < 120 && near.length; i++) {
    const e = near[Math.floor(Math.random() * near.length)];
    const s = 4 + Math.random() * (e.len - 8), p = pathAt(e, s, Q);
    const d = Math.hypot(p.x - x, p.z - z), pd = Math.hypot(p.x - me.x, p.z - me.z);
    if (d < 60 || d > 260 || pd < 90) continue;
    if (cd && pd < 220 && ((p.x - me.x) * cd.x + (p.z - me.z) * cd.z) / pd > 0.3) continue;
    const t = spawnPolice(kind, e, s, Math.random() < 0.5 ? 1 : -1);
    t.patrol = true;
    t.beat = true;
    patrols.push(t);
    return t;
  }
  return null;
}
export const patrolsNear = (x, z, r) => patrols.filter((t) => !t.gone && Math.hypot(t.vx - x, t.vz - z) < r).length;
function activate(t) {
  const kit = policeKit();
  t.ctl = drive;
  t.u = {
    kind: t.police,
    U: UNIT[t.police],
    mode: "road",
    off: t.e.lane,
    offT: t.e.lane,
    next: null,
    wander: false,
    seeT: 0,
    sees: false,
    lostT: 0,
    stuck: 0,
    reverse: 0,
    ramCool: 0,
    crew: [],
    crewOut: false,
    crewCool: 0,
  };
  if (!t.beacon && t.police !== "tank") {
    t.beacon = (t.police === "bike" ? kit.bikeBeacon : kit.carBeacon).createInstance("beacon");
    t.beacon.parent = t.mesh;
  }
  units.push(t);
}
// stand a unit down: back into the traffic (a patrol), or off to be dropped
function release(t) {
  if (t.gone) return;
  if (t.u && t.u.mode !== "road") resnap(t);
  t.ctl = null;
  if (t.beacon) {
    t.beacon.dispose();
    t.beacon = null;
  }
  if (t.rider) t.rider.setEnabled(true);
  if (!t.patrol) t.leaving = true;
  t.u = null;
}
// a new unit on a road out of sight, 100–240 m away by road, headed for you
// (a random spot along a random road: the junctions alone are too few)
function spawnUnit(kind) {
  if (!dist) return null;
  const cd = H.camDir ? H.camDir() : null;
  if (!starts.length) return null;
  for (let tries = 0; tries < 240; tries++) {
    const strict = tries < 160; // (then: anywhere far enough, seen or not)
    const e = starts[Math.floor(Math.random() * starts.length)];
    if (e === goalE && e.len < 200) continue;
    const s = 4 + Math.random() * (e.len - 8);
    const ca = dist[e.a.id] + s, cb = dist[e.b.id] + e.len - s;
    const c = e === goalE ? Math.abs(s - goalS) : Math.min(ca, cb);
    // (few roads about, as out at the airport: from further off)
    if (c < 100 || c > (tries < 110 ? 240 : 700)) continue;
    const p = pathAt(e, s, Q);
    const ex = p.x - me.x, ez = p.z - me.z, eu = Math.hypot(ex, ez);
    if (eu < (strict ? 70 : 110) || eu > 400) continue;
    if (strict && cd && eu < 170 && (ex * cd.x + ez * cd.z) / eu > 0.3) continue; // (in view)
    const dir = e === goalE ? (goalS > s ? 1 : -1) : ca < cb ? -1 : 1;
    const t = spawnPolice(kind, e, s, dir);
    t.speed = UNIT[kind].top * 0.6;
    activate(t);
    return t;
  }
  return null;
}

// ---- driving (t.ctl: called from updateTraffic once the unit isn't being knocked about)
function drive(t, dt) {
  const u = t.u, U = u.U, sp = t.spec;
  if (u.knocked) {
    // just came out of a spin: find the road again
    u.knocked = false;
    resnap(t);
    u.mode = "road";
  }
  const fx = Math.sin(t.heading), fz = Math.cos(t.heading);
  const dx = me.x - t.vx, dz = me.z - t.vz, d = Math.hypot(dx, dz);
  const high = me.y - terrainH(me.x, me.z) > 3;
  const tank = u.kind === "tank";
  if (tank) {
    updateGun(t, dt, d);
    shove(t, fx, fz);
  }
  u.ramCool -= dt;
  u.crewCool -= dt;
  let target = U.top * (wanted.stars >= 3 ? 1.12 : 1);
  if (tank && d > 110) target = 21; // (hurrying to the scene)
  let wantH = t.heading;

  // can it go straight at you? (close, in sight, on the ground)
  u.seeT -= dt;
  if (u.seeT <= 0) {
    u.seeT = 0.3;
    u.sees = d < 40 && !high && H.shotClear && H.shotClear({ x: t.vx, y: terrainH(t.vx, t.vz) + 0.9, z: t.vz }, { x: me.x, y: me.y + 0.9, z: me.z });
  }
  if (u.mode === "parked") {
    // pulled up with the crew out: wait for them
    target = 0;
    if (!u.crewOut) {
      u.mode = "road";
      resnap(t);
    }
  } else if (u.mode === "direct") {
    if (!u.sees) u.lostT += dt;
    else u.lostT = 0;
    if (u.lostT > 0.8 || d > 48) {
      u.mode = "road";
      resnap(t);
    }
  } else if (u.sees && d < 30 && wanted.stars > 0) u.mode = "direct";
  else if (u.mode === "nav") {
    if (goalGap < 7 || !Number.isFinite(navDist(t.vx, t.vz))) {
      u.mode = "road";
      resnap(t);
    }
  } else if (goalGap > 10 && wanted.stars > 0) {
    // you're off the road: leave it where that's the shorter way
    const nd = navDist(t.vx, t.vz);
    if (nd < 330 && nd < costFrom(t.e, t.s, t.dir) + goalGap + 15) u.mode = "nav";
  }

  if (u.reverse > 0) {
    // backing off a wall / your car
    u.reverse -= dt;
    t.speed += clamp(-4 - t.speed, -U.brake * dt, U.acc * dt);
    move(t, dt, U);
    if (u.reverse <= 0) {
      resnap(t);
      u.mode = "road";
    }
    return;
  }
  if (u.mode === "direct") {
    // straight at you: lead a moving car a little; ram it. On foot: pull up
    // short and let the crew out.
    const lead = pv ? 0.45 : 0;
    const tx = me.x + pvel.x * lead, tz = me.z + pvel.z * lead;
    wantH = Math.atan2(tx - t.vx, tz - t.vz);
    if (pv && Math.abs(pv.speed) > 4) target = Math.min(target, Math.hypot(pvel.x, pvel.z) + 10);
    else {
      target = clamp((d - (tank ? 17 : pv ? 8 : 7)) * 1.6, 0, target);
      if (!tank && d < 22 && t.speed < 1.2 && !u.crewOut && u.crewCool <= 0) deploy(t);
    }
    if (Math.abs(angDiff(wantH, t.heading)) > 1.3) target = Math.min(target, 7);
    // a wall in the way: stop, back off
    const ax = t.vx + fx * (sp.hd + 0.6 + t.speed * 0.15), az = t.vz + fz * (sp.hd + 0.6 + t.speed * 0.15);
    if (t.speed > 0.5 && blocked(ax, az, terrainH(ax, az))) {
      target = 0;
      u.stuck += dt;
    } else u.stuck = Math.max(0, u.stuck - dt);
    if (u.stuck > 0.9) {
      u.stuck = 0;
      u.reverse = 1.1;
    }
  } else if (u.mode === "nav") {
    // over open ground, the way policeNav.js knows
    navAim(t.vx, t.vz, 3 + Math.round(t.speed * 0.22), P1);
    wantH = Math.atan2(P1.x - t.vx, P1.z - t.vz);
    navAim(t.vx, t.vz, 9, P2);
    const bend = Math.abs(angDiff(Math.atan2(P2.x - t.vx, P2.z - t.vz), t.heading));
    target = Math.min(target, tank ? 11 : 19) * clamp(1.15 - bend * 0.7, 0.3, 1);
    const nd = navDist(t.vx, t.vz), stopped = !pv || Math.abs(pv.speed) < 3;
    if (stopped && nd < (u.behind ? 45 : 24)) {
      target = Math.min(target, clamp((nd - 8) * 1.2, 0, target));
      if (u.behind) target = 0;
      if (!tank && t.speed < 1.2 && !u.crewOut && u.crewCool <= 0) deploy(t);
    }
    // up against something: back off; again and again: the rest on foot
    const ax = t.vx + fx * (sp.hd + 0.5 + t.speed * 0.12), az = t.vz + fz * (sp.hd + 0.5 + t.speed * 0.12);
    if (stop(ax, az)) {
      target = 0;
      u.stuck += dt;
    } else u.stuck = Math.max(0, u.stuck - dt * 0.5);
    if (u.stuck > 0.7) {
      u.stuck = 0;
      u.jams = (u.jams || 0) + 1;
      if (!tank && u.jams > 2 && nd < 130 && u.crewCool <= 0 && !u.crewOut) {
        u.jams = 0;
        t.speed = 0;
        deploy(t);
      } else u.reverse = 1.1;
    }
  } else if (u.mode === "road") {
    // along the roads: pure pursuit of a point ahead in the lane
    u.wander = !wanted.seen && Math.hypot(wanted.last.x - t.vx, wanted.last.z - t.vz) < 30;
    // a U-turn if the way to you is behind (braking for it first)
    u.uturn = false;
    if (!u.wander && dist) {
      const fwd = costFrom(t.e, t.s, t.dir), back = costFrom(t.e, t.s, -t.dir);
      if (back + 25 < fwd) {
        if (t.speed < 9) {
          t.dir = -t.dir;
          u.next = null;
        } else u.uturn = true;
      }
    }
    overtake(t, fx, fz, dt);
    u.off += clamp(u.offT - u.off, -3 * dt, 3 * dt);
    const look = 5 + Math.abs(t.speed) * 0.42;
    along(t, look, P1);
    const ox = P1.x + P1.tz * u.off, oz = P1.z - P1.tx * u.off;
    wantH = Math.atan2(ox - t.vx, oz - t.vz);
    // slow for the bends coming up
    along(t, look + 16, P2);
    const bend = Math.abs(angDiff(Math.atan2(P2.tx, P2.tz), t.heading));
    target *= clamp(1 - bend * 0.5, 0.32, 1);
    if (Math.abs(angDiff(wantH, t.heading)) > 1.2) target = Math.min(target, 6);
    if (u.blockV !== undefined) target = Math.min(target, u.blockV);
    if (u.uturn) target = 0;
    // you're right here (in sight of another unit, or up on a roof), or as
    // close as the road gets to you (you're off in a park, on the beach):
    // pull in and go after you on foot
    const stopped = !pv || Math.abs(pv.speed) < 3;
    const lx = wanted.seen ? me.x : wanted.last.x, lz = wanted.seen ? me.z : wanted.last.z;
    const dl = Math.hypot(lx - t.vx, lz - t.vz);
    const roadEnd = !tank && dl > 10 && dl < 110 && dist && costFrom(t.e, t.s, t.dir) < 12;
    if (stopped && ((wanted.seen && d < 24) || roadEnd)) {
      target = Math.min(target, roadEnd ? 0 : clamp((d - 9) * 1.5, 0, target));
      if (!tank && t.speed < 1.2 && !u.crewOut && u.crewCool <= 0) deploy(t);
    }
    // cursor along the road follows the car
    pathAt(t.e, t.s, Q);
    const ahead = (fx * Q.tx + fz * Q.tz) * t.dir;
    t.s += t.dir * Math.max(0, t.speed * ahead) * dt;
    let guard = 0;
    while ((t.s > t.e.len || t.s < 0) && guard++ < 4) {
      const over = t.s > t.e.len ? t.s - t.e.len : -t.s;
      const nd = t.dir > 0 ? t.e.b : t.e.a;
      const n = u.next && u.next.from === nd ? u.next.e : planNext(t, nd);
      u.next = null;
      if (n === t.e) {
        t.dir = -t.dir;
        t.s = t.dir > 0 ? over : t.e.len - over;
      } else {
        t.e = n;
        t.dir = n.a === nd ? 1 : -1;
        t.s = t.dir > 0 ? over : n.len - over;
      }
      u.off = u.offT = t.e.lane;
    }
    pathAt(t.e, t.s, Q);
    if (Math.hypot(Q.x - t.vx, Q.z - t.vz) > 14) resnap(t);
  }
  // off the roads there are no lanes: keep clear of the other units
  u.behind = false;
  if (u.mode !== "road" || goalGap > 10 || d < 45 || tank)
    for (const o of units) {
      if (o === t || o.gone || !o.u) continue;
      const ox = o.vx - t.vx, oz = o.vz - t.vz, l = Math.hypot(ox, oz) || 0.01, room = sp.hw + o.spec.hw + Math.min(sp.hd, o.spec.hd) * 0.7 + 0.6;
      const f = ox * fx + oz * fz, side = ox * fz - oz * fx;
      if (f > 0 && f < sp.hd + o.spec.hd + 3 + t.speed * 0.5 && Math.abs(side) < sp.hw + o.spec.hw + 0.3) {
        // (one in front: round it, or stop short of it)
        u.behind = o.speed < 1;
        target = Math.min(target, Math.max(o.speed, f > sp.hd + o.spec.hd + 1.5 ? 5 : 0));
        if (u.mode !== "parked") wantH += side >= 0 ? -0.6 : 0.6;
      }
      if (l < room && u.mode !== "parked") {
        const k = Math.min(1, dt * 5) * (room - l), nx = t.vx - (ox / l) * k + oz * 0.001, nz = t.vz - (oz / l) * k - ox * 0.001;
        if (!stop(nx, nz)) {
          t.vx = nx;
          t.vz = nz;
        }
      }
    }
  // (a tank with you in its sights stands and shoots)
  if (tank && u.gunSees && d < 48 && !(pv && Math.abs(pv.speed) > 6)) target = 0;
  t.speed += clamp(target - t.speed, -U.brake * dt, U.acc * dt);
  // steer (no tighter than the car can turn at this speed)
  const rate = Math.min(2.6, Math.max(0.6, Math.abs(t.speed)) / U.rmin);
  t.heading += clamp(angDiff(wantH, t.heading), -rate * dt, rate * dt);
  move(t, dt, U);
}
// slower traffic ahead in the lane: pull out past it (or slow behind it)
function overtake(t, fx, fz, dt) {
  const u = t.u, lane = t.e.lane;
  let same = Infinity, sameV = 0, other = Infinity;
  const otherLat = (u.offT > 0 ? -2 : 2) * lane;
  for (const o of traffic) {
    if (o === t || Math.abs(o.vx - t.vx) > 40 || Math.abs(o.vz - t.vz) > 40) continue;
    const dx = o.vx - t.vx, dz = o.vz - t.vz;
    const f = dx * fx + dz * fz;
    if (f < 1 || f > 38) continue;
    const lat = dx * fz - dz * fx;
    if (Math.abs(lat) < 1.9 && f < 26 && f < same) {
      same = f;
      sameV = (o.speed || 0) * Math.cos(angDiff(o.heading, t.heading));
    } else if (Math.abs(lat - otherLat) < 1.9 && f < other) other = f;
  }
  u.blockV = undefined;
  if (same < 26 && sameV < t.speed - 1) {
    if (other > 22) {
      u.offT = -u.offT;
      u.passT = 1.4;
    } else u.blockV = same < 9 ? 0 : Math.max(0, sameV);
  } else if ((u.passT = (u.passT || 0) - dt) <= 0 && u.offT < 0 && other > 12) u.offT = lane;
}
// move along the heading; ram the player's car; never sit inside it
function move(t, dt, U) {
  const fx = Math.sin(t.heading), fz = Math.cos(t.heading);
  t.vx += fx * t.speed * dt;
  t.vz += fz * t.speed * dt;
  if (!pv) return;
  const q = pv.mesh.position, ps = specOf(pv);
  const dx = q.x - t.vx, dz = q.z - t.vz, d = Math.hypot(dx, dz) || 0.01;
  const reach = t.spec.hd * 0.8 + Math.max(ps.hd, ps.hw) * 0.75;
  if (d < reach) {
    const nx = dx / d, nz = dz / d;
    const close = t.speed * (fx * nx + fz * nz) - (pvel.x * nx + pvel.z * nz);
    if (close > 3 && t.u.ramCool <= 0 && H.ram && Math.abs(pv.speed) > 2) {
      t.u.ramCool = 1.1;
      H.ram(t, close, nx, nz);
      t.speed *= 0.3;
    }
    // (pushed back out of your car)
    t.vx -= nx * (reach - d);
    t.vz -= nz * (reach - d);
  }
}

// ---------------------------------------------------------------- officers on foot
const COP_LOOKS = [
  { shirt: "#1f2d4d", sleeve: "#1f2d4d", skin: "#c08462", hair: "#1a1410", pants: "#141a2a", build: 1.15 },
  { shirt: "#1f2d4d", sleeve: "#1f2d4d", skin: "#8d5a3c", hair: "#0e0e0e", pants: "#141a2a", build: 1.2 },
  { shirt: "#1f2d4d", sleeve: "#1f2d4d", skin: "#e0b08c", hair: "#5a3a20", pants: "#141a2a", build: 1.05 },
];
const SWAT_LOOKS = [
  { shirt: "#17191c", sleeve: "#17191c", skin: "#c08462", hair: "#101010", pants: "#1d2023", build: 1.3 },
  { shirt: "#20241f", sleeve: "#20241f", skin: "#8d5a3c", hair: "#0e0e0e", pants: "#1a1d1a", build: 1.35 },
];
const cops = []; // { p, hp, unit, cool, burst, burstT, strafe, flipT, arrestT, back, deadT }
let lookN = 0;
const arrest = { k: 0 }; // 0..1: how close you are to being cuffed
function deploy(t) {
  const u = t.u;
  u.crewOut = true;
  u.mode = "parked";
  if (t.rider) t.rider.setEnabled(false);
  const rx = Math.cos(t.heading), rz = -Math.sin(t.heading);
  for (let i = 0; i < u.U.crew; i++) {
    const side = i ? -1 : 1;
    const [x, z] = freeSpot(t.vx + rx * side * 1.4, t.vz + rz * side * 1.4);
    const swat = wanted.stars >= 5 || (wanted.stars === 4 && i === 0);
    const looks = swat ? SWAT_LOOKS : COP_LOOKS, n = lookN++ % looks.length, K = swat ? SKILL.swat : SKILL.patrol;
    const p = spawnGoon(x, z, { key: (swat ? "swat" : "police") + n, look: looks[n], heading: t.heading });
    if (swat) p.gun.scaling.set(1.1, 2.3, 1.1); // (a carbine)
    p.cop = true;
    p.gun.setEnabled(wanted.stars >= 2);
    const c = { p, K, hp: K.hp, mag: K.mag, rush: lookN % 3 === 0, unit: t, cool: 0.6 + Math.random() * 0.8, burst: 0, burstT: 0, strafe: Math.random() < 0.5 ? -1 : 1, flipT: 2, arrestT: 0, back: false, deadT: 0, stagger: 0 };
    cops.push(c);
    u.crew.push(c);
  }
}
function board(c) {
  const t = c.unit;
  removeGoon(c.p);
  cops.splice(cops.indexOf(c), 1);
  if (t && t.u) {
    t.u.crew = t.u.crew.filter((q) => q !== c);
    if (!t.u.crew.length) {
      t.u.crewOut = false;
      t.u.crewCool = 4;
      if (t.rider) t.rider.setEnabled(true);
    }
  }
}
function copDown(c) {
  const p = c.p;
  if (p.dead) return;
  p.dead = true;
  p.speed = 0;
  c.deadT = 0;
  if (c.unit && c.unit.u) c.unit.u.crew = c.unit.u.crew.filter((q) => q !== c);
  // (nobody left to drive it: the car stays where it is — take it, if you like —
  // and another unit is sent)
  if (c.unit && c.unit.u && !c.unit.u.crew.length) {
    c.unit.u.empty = true;
    c.unit.u.emptyT = 0;
  }
  crime("copDown");
}
// An officer hit by you (main.js routes bullets / punches here). false: not a cop.
// (they flinch from a head shot or a heavy round, and now and then from any
// other: not from every bullet, or a fast gun would hold them where they stand)
export function policeHit(p, dmg, fx, fz, how = "bullet") {
  const c = cops.find((q) => q.p === p);
  if (!c) return false;
  if (p.dead) return true;
  c.hp -= how === "bullet" ? dmg : dmg * 1.8;
  c.hurt = true;
  if (how === "kick" || how === "punch") {
    c.stagger = how === "kick" ? 0.9 : 0.35;
    p.x += fx * (how === "kick" ? 1.4 : 0.5);
    p.z += fz * (how === "kick" ? 1.4 : 0.5);
  } else if (dmg >= 4 || !(c.steadyT > 0)) {
    c.stagger = dmg >= 4 ? 0.35 : 0.2;
    c.steadyT = 1.8;
  }
  if (c.hp <= 0) {
    knockDown(p, fx * 5, fz * 5);
    copDown(c);
  } else crime(how === "bullet" ? "shootCop" : "hitCop");
  return true;
}
function updateCops(dt) {
  const dead = H.playerDead && H.playerDead();
  const onFoot = !pv;
  let near = 0;
  firingNow = 0;
  for (const c of cops) if (c.burst > 0 && !c.p.dead) firingNow++;
  for (let i = cops.length - 1; i >= 0; i--) {
    const c = cops[i], p = c.p;
    const dx = me.x - p.x, dz = me.z - p.z, d = Math.hypot(dx, dz) || 0.01;
    if (p.dead) {
      if ((c.deadT += dt) > 30 || d > 160) {
        removeGoon(p);
        cops.splice(i, 1);
      }
      continue;
    }
    if (p.state === "down") {
      copDown(c);
      continue;
    }
    // run over
    if (pv && pv.kind !== "boat" && Math.abs(pv.speed) > 5) {
      const q = pv.mesh.position;
      if (Math.hypot(q.x - p.x, q.z - p.z) < specOf(pv).hd + 0.5) {
        knockDown(p, Math.sin(pv.heading) * pv.speed * 0.6, Math.cos(pv.heading) * pv.speed * 0.6);
        copDown(c);
        continue;
      }
    }
    const t = c.unit && !c.unit.gone && c.unit.u ? c.unit : null;
    if (c.unit && !t) c.unit = null;
    // back to the car: the chase has moved on (or ended)
    // (how far the trail is: you, or where you were last seen)
    const dk = wanted.seen ? d : Math.hypot(wanted.last.x - p.x, wanted.last.z - p.z);
    c.back = !!t && (wanted.stars === 0 || (pv && wanted.seen && (d > 22 || Math.abs(pv.speed) > 6)) || dk > 120);
    if (!t && (wanted.stars === 0 || (d > 120 && !inView(p.x, p.z)) || d > 200)) {
      removeGoon(p);
      cops.splice(i, 1);
      continue;
    }
    c.steadyT = (c.steadyT || 0) - dt;
    if (c.stagger > 0) {
      c.stagger -= dt;
      p.state = "stagger";
      p.speed = 0;
      continue;
    }
    if (c.back) {
      p.gun.setEnabled(false);
      const left = stepToward(p, t.vx, t.vz, 5.2, dt, "flee");
      c.backT = (c.backT || 0) + dt;
      // (in, or — out of your sight, or stuck behind something — just gone)
      if (left < 2.4 || ((c.backT > 10 || d > 70) && !inView(p.x, p.z)) || c.backT > 25) board(c);
      continue;
    }
    c.backT = 0;
    p.gun.setEnabled(wanted.stars >= 2);
    if (!wanted.seen && d > 12) {
      // lost sight of you: search round where you were last seen
      // (a new spot to look once there — or when a wall's in the way: one
      // off to the side, to get round it)
      if ((c.stuckT = (c.stuckT || 0) + dt) > 1.2) {
        c.stuckT = 0;
        if (c.was && Math.hypot(c.was.x - p.x, c.was.z - p.z) < 0.8) c.goal = { x: p.x + (Math.random() - 0.5) * 24, z: p.z + (Math.random() - 0.5) * 24 };
        c.was = { x: p.x, z: p.z };
      }
      if (!c.goal || Math.hypot(c.goal.x - p.x, c.goal.z - p.z) < 2.5) {
        const a = Math.random() * Math.PI * 2, r = Math.random() * 16;
        c.goal = { x: wanted.last.x + Math.cos(a) * r, z: wanted.last.z + Math.sin(a) * r };
      }
      stepToward(p, c.goal.x, c.goal.z, 3.4, dt, "flee");
      c.arrestT = 0;
      continue;
    }
    c.goal = null;
    if (wanted.stars <= 1) {
      // "Stop! Police!": run you down and cuff you
      const near1 = onFoot ? 1.3 : specOf(pv).hw + 0.9;
      if (d > near1) go(p, me.x, me.z, d > 4 ? 5.0 : 2.6, dt, d > 4 ? "flee" : "walk");
      else {
        p.speed = 0;
        p.state = "aim";
        p.heading = turn(p.heading, Math.atan2(dx, dz), dt * 8);
      }
      // (on foot, or sat in a car that's stopped: they open the door)
      const grab = onFoot
        ? d < 1.7 && Math.abs(me.y - terrainH(me.x, me.z)) < 0.8
        : d < specOf(pv).hw + 1.6 && Math.abs(pv.speed) < 1.5;
      c.arrestT = grab ? c.arrestT + dt : Math.max(0, c.arrestT - dt * 2);
      near = Math.max(near, c.arrestT / 1.6);
      continue;
    }
    // 2 stars up: a gunfight
    fight(c, dt, d, dx, dz, dead);
  }
  arrest.k = near;
  if (near >= 1 && !dead) busted();
}
// ---- a gunfight with one of them
// How good they are: patrol officers at two and three stars, and from four up
// half of each crew (then all of it) is a tactical team: armoured, faster on
// the trigger, longer bursts. acc: chance a shot hits you point blank, stood
// still, once they've settled their aim · cool: s between bursts · mag: shots
// before a reload.
const SKILL = {
  patrol: { hp: 10, acc: 0.29, dmg: 7, burst: [2, 4], rate: 0.16, cool: [1.2, 2.1], mag: 12, reload: 2.4, speed: 3.2 },
  swat: { hp: 18, acc: 0.34, dmg: 6, burst: [3, 5], rate: 0.11, cool: [1.1, 1.9], mag: 24, reload: 2.1, speed: 3.7 },
};
// only so many fire at once, however many are there (the rest move up)
const SHOOTERS = [0, 1, 2, 3, 3, 4];
let firingNow = 0;
const stop = (x, z) => blocked(x, z, terrainH(x, z)) || (H.water ? H.water(x, z) : false);
const NA = { x: 0, z: 0 };
// Towards (x, z), round walls when the way to you is known (policeNav.js).
function go(p, x, z, sp, dt, state = "flee") {
  const far = Math.hypot(x - p.x, z - p.z);
  if (far > 5 && Math.hypot(x - navGoal.x, z - navGoal.z) < 14 && navDist(p.x, p.z) < far * 6 + 40 && navAim(p.x, p.z, 2, NA)) {
    stepToward(p, NA.x, NA.z, sp, dt, state);
    return far;
  }
  return stepToward(p, x, z, sp, dt, state);
}
// Somewhere close you can't shoot at: behind their car, or round a corner.
function findCover(c, dx, dz, d) {
  const p = c.p, ux = dx / d, uz = dz / d;
  let best = null, bs = 1e9;
  const eye = { x: me.x, y: me.y + 1.4, z: me.z };
  for (const t of units) {
    const ddx = t.vx - p.x, ddz = t.vz - p.z, l = Math.hypot(ddx, ddz);
    if (t.u && t.u.kind === "bike" || l > 13 || Math.abs(t.speed) > 1) continue;
    // (the far side of it from you)
    const ax = t.vx - me.x, az = t.vz - me.z, al = Math.hypot(ax, az) || 1, k = t.spec.hd * 0.5 + t.spec.hw + 0.5;
    if (al < 6) continue;
    const x = t.vx + (ax / al) * k, z = t.vz + (az / al) * k, s = Math.hypot(x - p.x, z - p.z);
    if (s < bs && !stop(x, z)) {
      bs = s;
      best = { x, z };
    }
  }
  for (let i = 0; i < 12; i++) {
    const a = Math.random() * 6.283, r = 2.5 + Math.random() * 6.5, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r;
    if (r > bs || (x - p.x) * ux + (z - p.z) * uz > d * 0.5 || stop(x, z)) continue;
    if (H.shotClear && !H.shotClear({ x, y: terrainH(x, z) + 1.3, z }, eye)) {
      bs = r;
      best = { x, z };
    }
  }
  return best;
}
function fight(c, dt, d, dx, dz, dead) {
  const p = c.p, K = c.K, ux = dx / d, uz = dz / d, y = terrainH(p.x, p.z);
  // a clear shot? (looked up five times a second); expo: how long they've had you
  if ((c.losT = (c.losT || 0) - dt) <= 0) {
    c.losT = 0.18 + Math.random() * 0.06;
    c.los = d < 75 && (!H.shotClear || H.shotClear({ x: p.x, y: y + 1.5, z: p.z }, { x: me.x, y: me.y + 1.3, z: me.z }));
  }
  c.expo = c.los ? (c.expo || 0) + dt : Math.max(0, (c.expo || 0) - dt * 1.5);
  c.blind = c.los ? 0 : (c.blind || 0) + dt;
  c.flipT -= dt;
  if (c.flipT <= 0) {
    c.strafe = -c.strafe;
    c.flipT = 1.4 + Math.random() * 2.4;
  }
  // out of rounds, or badly hit: into cover while they reload
  if (c.mag <= 0 && !(c.reload > 0)) {
    c.reload = K.reload;
    c.cover = findCover(c, dx, dz, d);
  } else if (c.hurt && c.hp < K.hp * 0.55 && !c.fled) {
    c.fled = true;
    c.cover = findCover(c, dx, dz, d);
    c.coverT = 2.2;
  }
  c.hurt = false;
  if (c.reload > 0 && (c.reload -= dt) <= 0) c.mag = K.mag;
  if (c.coverT > 0) c.coverT -= dt;
  const hide = c.cover && (c.reload > 0 || c.coverT > 0);
  if (!hide) c.cover = null;

  const face = () => (p.heading = turn(p.heading, Math.atan2(dx, dz), dt * 8));
  if (dead) {
    p.speed = 0;
    p.state = "aim";
    face();
    return;
  }
  if (hide) {
    if (Math.hypot(c.cover.x - p.x, c.cover.z - p.z) > 0.5) {
      stepToward(p, c.cover.x, c.cover.z, 5, dt, "flee");
      return;
    }
    p.speed = 0;
    p.state = "aim";
    face();
  } else if ((d > 34 || c.blind > 0.7) && d > 3.5) {
    // too far off, or no shot from here: come and find you
    go(p, me.x, me.z, 5.3, dt, "flee");
    return;
  } else {
    // close in to their range, keep spread out, keep moving
    const r1 = c.rush ? 9 : 19, r0 = c.rush ? 4 : 9;
    let mx = -uz * c.strafe * 0.75, mz = ux * c.strafe * 0.75;
    if (d > r1) {
      mx += ux;
      mz += uz;
    } else if (d < r0) {
      mx -= ux;
      mz -= uz;
    }
    for (const o of cops) {
      if (o === c || o.p.dead) continue;
      const ox = p.x - o.p.x, oz = p.z - o.p.z, l = Math.hypot(ox, oz);
      if (l < 4 && l > 0.01) {
        mx += (ox / l) * (1 - l / 4) * 1.6;
        mz += (oz / l) * (1 - l / 4) * 1.6;
      }
    }
    const ml = Math.hypot(mx, mz), sp = d > 25 ? 5 : K.speed, step = sp * dt, n = Math.max(1, Math.ceil(step / 0.35));
    let moved = 0;
    if (ml > 0.1)
      for (let k = 0; k < n; k++) {
        const nx = p.x + (mx / ml) * (step / n), nz = p.z + (mz / ml) * (step / n);
        if (stop(nx, nz)) {
          c.strafe = -c.strafe;
          break;
        }
        p.x = nx;
        p.z = nz;
        moved = sp;
      }
    p.speed = moved;
    p.state = "aim";
    face();
  }
  // ---- fire: bursts, when there's a line of it
  if (c.burst > 0) {
    if (!c.los || c.mag <= 0) {
      c.burst = 0;
      return;
    }
    firingNow++;
    c.burstT -= dt;
    for (let k = 0; k < 2 && c.burst > 0 && c.burstT <= 0; k++) {
      c.burst--;
      c.mag--;
      c.burstT += K.rate;
      copShoot(c, d);
    }
  } else if ((c.cool -= dt) <= 0 && c.los && c.mag > 0 && !(c.reload > 0) && firingNow < SHOOTERS[wanted.stars]) {
    c.cool = K.cool[0] + Math.random() * (K.cool[1] - K.cool[0]);
    c.burst = K.burst[0] + Math.floor(Math.random() * (K.burst[1] - K.burst[0] + 1));
    c.burstT = 0;
    firingNow++;
  }
}
function copShoot(c, d) {
  const p = c.p, K = c.K;
  if (H.shotSound) H.shotSound(p.x, p.z);
  // (the first shots as you break cover go wide; so do ones at a runner)
  let chance = (K.acc + wanted.stars * 0.012) * clamp(1 - d / 75, 0.15, 1) * (0.4 + 0.6 * Math.min(1, c.expo / 1.2));
  const sp = Math.hypot(pvel.x, pvel.z);
  chance *= sp > 5 ? 0.58 : sp > 2.5 ? 0.8 : 1;
  if (me.y - terrainH(me.x, me.z) > 2) chance *= 0.6;
  if (Math.random() < chance && H.hurtPlayer) H.hurtPlayer(K.dmg * (0.85 + Math.random() * 0.3), (me.x - p.x) / (d || 1), (me.z - p.z) / (d || 1));
}

// ---------------------------------------------------------------- the tank
// It rolls up the road (or over the grass) to where it can see you, stops, and
// turns its turret on you. Then the gun holds still on that spot for a moment
// before it fires: that's when to move. The shell bursts where it lands.
const TANK = { range: 120, hold: 0.75, load: 4.2, shell: 85, turn: 1.0 };
const shells = [];
let shellT = null;
function updateGun(t, dt, d) {
  const u = t.u;
  if (!t.turret) return;
  if ((u.gunT = (u.gunT || 0) - dt) <= 0) {
    u.gunT = 0.25;
    const y = terrainH(t.vx, t.vz) + TANK_GUN.y;
    u.gunSees =
      wanted.stars > 0 && !hiddenNow && d < TANK.range && d > 7 && me.y > -1.2 && Math.abs(me.y - y) < d * 0.45 &&
      !(H.playerDead && H.playerDead()) &&
      (!H.shotClear || H.shotClear({ x: t.vx, y: y + 0.3, z: t.vz }, { x: me.x, y: me.y + 1.1, z: me.z }));
  }
  u.load = Math.max(0, (u.load ?? 2.5) - dt);
  let yaw = u.gunYaw ?? 0;
  if (u.hold > 0) {
    // locked on: a breath, then fire
    if ((u.hold -= dt) <= 0) {
      u.load = TANK.load + Math.random();
      for (const o of units) if (o.u && o !== t && o.u.kind === "tank") o.u.load = Math.max(o.u.load || 0, 2.4); // (turn about)
      fireShell(t, u.at);
      t.speed -= 1.2; // (it rocks back)
    }
    yaw = Math.atan2(u.at.x - t.vx, u.at.z - t.vz) - t.heading;
  } else {
    const want = u.gunSees ? Math.atan2(me.x + pvel.x * 0.5 - t.vx, me.z + pvel.z * 0.5 - t.vz) - t.heading : 0;
    const off = angDiff(want, yaw);
    yaw += clamp(off, -TANK.turn * dt, TANK.turn * dt);
    if (u.gunSees && u.load <= 0 && Math.abs(off) < 0.05 && !friendsNear(me.x, me.z, t)) {
      u.hold = TANK.hold;
      u.at = { x: me.x + pvel.x * 0.5, y: Math.max(me.y + 0.4, terrainH(me.x, me.z)), z: me.z + pvel.z * 0.5 };
      if (H.tankAims) H.tankAims(t.vx, t.vz);
    }
  }
  u.gunYaw = angDiff(yaw, 0);
  t.turret.rotation.y = u.gunYaw;
}
// (it won't shell its own officers)
const friendsNear = (x, z) => cops.some((c) => !c.p.dead && Math.hypot(c.p.x - x, c.p.z - z) < 5.5);
function fireShell(t, at) {
  const a = t.heading + (t.u.gunYaw || 0), y = terrainH(t.vx, t.vz) + TANK_GUN.y;
  const x = t.vx + Math.sin(a) * TANK_GUN.z, z = t.vz + Math.cos(a) * TANK_GUN.z;
  if (!shellT) {
    shellT = BABYLON.MeshBuilder.CreateSphere("tankShell", { diameter: 0.26, segments: 5 }, scene);
    shellT.material = litMat("tankShellM", hex("#191a1c"));
    shellT.setEnabled(false);
  }
  const m = shellT.createInstance("shell"), dx = at.x - x, dy = at.y - y, dz = at.z - z, l = Math.hypot(dx, dy, dz) || 1;
  m.scaling.z = 2.4;
  m.position.set(x, y, z);
  m.rotation.set(-Math.asin(dy / l), Math.atan2(dx, dz), 0);
  shells.push({ m, x, y, z, dx: dx / l, dy: dy / l, dz: dz / l, left: l });
  if (H.tankFires) H.tankFires(x, z);
}
function updateShells(dt) {
  for (let i = shells.length - 1; i >= 0; i--) {
    const s = shells[i], step = Math.min(s.left, TANK.shell * dt);
    const n = { x: s.x + s.dx * step, y: s.y + s.dy * step, z: s.z + s.dz * step };
    const wall = H.shotClear && !H.shotClear(s, { x: n.x + s.dx * 0.5, y: n.y + s.dy * 0.5, z: n.z + s.dz * 0.5 });
    if (!wall) {
      s.x = n.x;
      s.y = n.y;
      s.z = n.z;
      s.left -= step;
      s.m.position.set(s.x, s.y, s.z);
    }
    if (wall || s.left <= 0.01) {
      s.m.dispose();
      shells.splice(i, 1);
      if (H.blast) H.blast({ x: s.x, y: s.y, z: s.z }, 1);
    }
  }
}
// ordinary cars in its way are shoved aside
function shove(t, fx, fz) {
  if (t.speed < 1.5) return;
  for (const o of traffic) {
    if (o === t || o.u || o.knockT > 0 || o.fallen) continue;
    const dx = o.vx - t.vx, dz = o.vz - t.vz;
    if (Math.abs(dx) > 9 || Math.abs(dz) > 9) continue;
    const f = dx * fx + dz * fz, l = dx * fz - dz * fx;
    if (f > 0 && f < t.spec.hd + o.spec.hd && Math.abs(l) < t.spec.hw + o.spec.hw) knockTraffic(o, fz * (l >= 0 ? 1 : -1) + fx * 0.5, -fx * (l >= 0 ? 1 : -1) + fz * 0.5, 9, 2);
  }
}
function busted() {
  arrest.k = 0;
  for (const c of cops) c.arrestT = 0;
  if (H.bust) H.bust();
}

// ---------------------------------------------------------------- per frame
let lookT = 0, flashT = 0, hiddenNow = false, tankAt = 0;
function helis(dt, ctx) {
  const n = HELIS[wanted.stars];
  if (!n && !heliList().length) return;
  updateHelis(dt, {
    me, want: n, last: wanted.last, seen: wanted.seen, hidden: hiddenNow, speed: Math.hypot(pvel.x, pvel.z),
    dead: H.playerDead && H.playerDead(), camDir: H.camDir ? H.camDir() : null,
  });
}
// ctx: { pos, vehicle, vel: {x, z}, hidden (indoors) }
export function updatePolice(dt, now, ctx) {
  me = ctx.pos;
  pv = ctx.vehicle && ctx.vehicle.kind !== "train" && ctx.vehicle.kind !== "dragon" ? ctx.vehicle : null; // (over their heads: not running them down)
  if (ctx.vel) pvel = ctx.vel;
  // below a star, heat fades
  if (!wanted.stars) wanted.heat = Math.max(0, wanted.heat - dt * 2);
  // units gone (stolen, wrecked, dropped) or knocked about
  for (let i = units.length - 1; i >= 0; i--) {
    const t = units[i];
    if (t.gone || !t.u) {
      if (t.u) for (const c of t.u.crew) c.unit = null;
      units.splice(i, 1);
      continue;
    }
    if (t.knockT > 0) t.u.knocked = true;
    if (t.u.empty) {
      const far = Math.hypot(t.vx - me.x, t.vz - me.z);
      if ((t.u.emptyT += dt) > 20 && (far > 260 || (far > 40 && !inView(t.vx, t.vz)))) {
        dropTraffic(t);
        units.splice(i, 1);
      }
      continue;
    }
    // (left far behind: out of the chase, and another takes its place nearer you)
    const gone = Math.hypot(t.vx - me.x, t.vz - me.z);
    if (gone > (t.police === "tank" ? 430 : 560) && !t.u.crewOut) {
      release(t);
      units.splice(i, 1);
      continue;
    }
    // (stood down while its crew was out: off it goes once they're back in)
    if (t.u.standDown && !t.u.crewOut) {
      release(t);
      units.splice(i, 1);
    }
  }
  for (let i = patrols.length - 1; i >= 0; i--) {
    const t = patrols[i];
    // (a beat patrol that's wandered well off: gone, so they don't pile up)
    if (t.beat && !t.gone && !t.ctl && Math.hypot(t.vx - me.x, t.vz - me.z) > 480 && !inView(t.vx, t.vz)) dropTraffic(t);
    if (t.gone) patrols.splice(i, 1);
  }
  // stood-down units drive off and go once they're well away
  for (let i = traffic.length - 1; i >= 0; i--) {
    const t = traffic[i];
    if (!t.leaving) continue;
    const d = Math.hypot(t.vx - me.x, t.vz - me.z);
    if (d > 170 || (d > 90 && !inView(t.vx, t.vz))) dropTraffic(t);
  }
  updateHud(dt, now);
  flash(dt);
  hiddenNow = !!ctx.hidden;
  updateShells(dt);
  helis(dt, ctx);
  if (!wanted.stars) return;
  if (ctx.hidden) {
    // indoors: out of sight
    wanted.seen = false;
    search(dt);
    return;
  }
  // do they see you? (from the street: up high only from close by)
  if ((lookT -= dt) <= 0) {
    lookT = 0.25;
    const high = me.y - terrainH(me.x, me.z) > 14;
    const R = high ? 30 : 55 + 10 * wanted.stars;
    let seen = false;
    const eyeTo = { x: me.x, y: me.y + 1.2, z: me.z };
    const sees = (x, z, y) => {
      const d = Math.hypot(x - me.x, z - me.z);
      return d < 12 || (d < R && H.shotClear && H.shotClear({ x, y: y + 1.5, z }, eyeTo));
    };
    for (const t of units) if (!t.u.empty && sees(t.vx, t.vz, terrainH(t.vx, t.vz))) { seen = true; break; }
    if (!seen && heliSees()) seen = true; // (even up on a roof)
    if (!seen) for (const w of watchers) if (sees(w.x, w.z, terrainH(w.x, w.z))) { seen = true; break; }
    if (!seen) for (const c of cops) if (!c.p.dead && sees(c.p.x, c.p.z, terrainH(c.p.x, c.p.z))) { seen = true; break; }
    if (seen) {
      spotted();
      wanted.engaged = true;
    } else wanted.seen = false;
  }
  if (!wanted.seen) search(dt);
  if (!wanted.stars) return;
  // the road field: towards you when seen, where you were last seen if not
  const gx = wanted.seen ? me.x : wanted.last.x, gz = wanted.seen ? me.z : wanted.last.z;
  if ((fieldT -= dt) <= 0 && Math.hypot(gx - field.x, gz - field.z) > 5) {
    fieldT = 0.9;
    buildField(gx, gz);
  }
  if (!dist) buildField(gx, gz);
  // ... and over open ground, once it's needed: officers out, or you off the road
  navWork();
  if ((navT -= dt) <= 0 && (goalGap > 10 || cops.length) && (Math.hypot(gx - navGoal.x, gz - navGoal.z) > 4 || navT < -6)) {
    navT = 0.8;
    navGoal.x = gx;
    navGoal.z = gz;
    navTo(gx, gz);
  }
  // patrols nearby join in; more units as the stars go up
  const cap = CARS[wanted.stars] + BIKES[wanted.stars] + TANKS[wanted.stars];
  let working = 0;
  for (const t of units) if (t.u && !t.u.empty) working++;
  for (const t of patrols)
    if (working < cap && !t.ctl && !t.gone && Math.hypot(t.vx - me.x, t.vz - me.z) < 170 && !(t.knockT > 0)) {
      activate(t);
      working++;
    }
  if ((spawnT -= dt) <= 0) {
    spawnT = wanted.stars >= 3 ? 1.4 : 2.6;
    let cars = 0, bikes = 0, tanks = 0;
    for (const t of units) if (!t.u.empty) t.police === "bike" ? bikes++ : t.police === "tank" ? tanks++ : cars++;
    if (tanks < TANKS[wanted.stars] && now > tankAt) {
      if (spawnUnit("tank")) tankAt = now + 25000; // (another only after a while)
    } else if (cars < CARS[wanted.stars]) spawnUnit("car");
    else if (bikes < BIKES[wanted.stars]) spawnUnit("bike");
  }
}
// the lamps: red, red, blue, blue (every beacon out there flashes together)
function flash(dt) {
  flashT += dt;
  const kit = policeKit(), ph = Math.floor(flashT * 8) % 8;
  kit.red.emissiveColor.set(ph === 0 || ph === 2 ? 1 : 0.18, ph === 0 || ph === 2 ? 0.16 : 0.03, ph === 0 || ph === 2 ? 0.16 : 0.03);
  kit.blue.emissiveColor.set(ph === 4 || ph === 6 ? 0.16 : 0.03, ph === 4 || ph === 6 ? 0.36 : 0.06, ph === 4 || ph === 6 ? 1 : 0.18);
}
// police cars that aren't chasing you (events.js: a chase going by) — for the siren
export const extraSirens = new Set();
// The officers run every frame too (after the player has moved).
export function updatePoliceFoot(dt) {
  if (cops.length) updateCops(dt);
}
function search(dt) {
  // (they may have a long way to come: off the roads, longer still)
  wanted.searchT += dt * (wanted.engaged ? 1 : goalGap > 40 ? 0.2 : 0.4);
  if (wanted.searchT >= searchTime()) escaped();
}
function inView(x, z) {
  const cd = H.camDir ? H.camDir() : null;
  if (!cd) return true;
  const dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz) || 1;
  return (dx * cd.x + dz * cd.z) / d > 0.3;
}
function escaped() {
  wanted.heat = 0;
  wanted.stars = 0;
  wanted.seen = false;
  wanted.engaged = false;
  wanted.searchT = 0;
  for (let i = units.length - 1; i >= 0; i--) {
    const t = units[i];
    if (t.u.empty) continue;
    if (t.u.crewOut) t.u.standDown = true;
    else {
      release(t);
      units.splice(i, 1);
    }
  }
  if (H.toast) H.toast("LOST THEM<small>The police have given up the search</small>", 2600);
}
// Busted / taken down / off to another world: everything cleared at once
// (the screen is dark).
export function resetPolice() {
  wanted.heat = 0;
  wanted.stars = 0;
  wanted.seen = false;
  wanted.engaged = false;
  wanted.searchT = 0;
  arrest.k = 0;
  for (const t of units.slice()) {
    release(t);
    if (t.leaving) dropTraffic(t);
  }
  units.length = 0;
  for (const c of cops) removeGoon(c.p);
  cops.length = 0;
  for (let i = traffic.length - 1; i >= 0; i--) if (traffic[i].leaving) dropTraffic(traffic[i]);
  dist = null;
  field.x = field.z = 1e9;
  navGoal.x = navGoal.z = 1e9;
  navClear();
  resetHelis();
  for (const s of shells) s.m.dispose();
  shells.length = 0;
}

// ---------------------------------------------------------------- for main.js: siren, map, HUD
// the nearest unit with its lights on (for the siren), or null
export function sirenSource() {
  let best = null, bd = 260;
  for (const t of [...units, ...extraSirens]) {
    if (t.gone) continue;
    const d = Math.hypot(t.vx - me.x, t.vz - me.z);
    if (d < bd) {
      bd = d;
      best = t;
    }
  }
  return best ? { x: best.vx, z: best.vz, dist: bd } : null;
}
// units and officers for the minimap (blink = which colour this frame)
export function policeMarkers() {
  const out = [];
  for (const t of units) out.push({ x: t.vx, z: t.vz, car: true });
  for (const h of heliList()) out.push({ x: h.x, z: h.z, car: true });
  for (const c of cops) if (!c.p.dead) out.push({ x: c.p.x, z: c.p.z, car: false });
  return out;
}
export const heliSource = () => heliNear(me); // (its rotor, for the sound)
export const policeBlink = () => Math.floor(flashT * 4) % 2;
export const isPoliceCar = (t) => !!(t && t.police);

// the stars, top right under the clock
const hud = { el: null, stars: [], bar: null, barIn: null, shown: -1, pulse: 0, blinkWas: -1 };
function buildHud() {
  if (hud.el) return;
  const el = document.createElement("div");
  el.id = "wanted";
  el.style.cssText =
    "position:fixed;top:68px;right:34px;z-index:15;pointer-events:none;display:flex;gap:3px;font:700 26px/1 system-ui,sans-serif;opacity:0;transition:opacity .3s;text-shadow:0 1px 4px rgba(0,0,0,.7)";
  for (let i = 0; i < 5; i++) {
    const s = document.createElement("span");
    s.textContent = "★";
    s.style.cssText = "color:rgba(255,255,255,.16);transition:color .2s, transform .2s";
    el.appendChild(s);
    hud.stars.push(s);
  }
  document.body.appendChild(el);
  hud.el = el;
  const bar = document.createElement("div");
  bar.style.cssText =
    "position:fixed;left:50%;bottom:22%;transform:translateX(-50%);width:240px;padding:6px 10px 8px;border-radius:6px;background:rgba(20,22,26,.6);color:#fff;font:700 13px system-ui,sans-serif;letter-spacing:2px;text-align:center;z-index:15;pointer-events:none;display:none";
  bar.innerHTML = 'BEING ARRESTED — GET AWAY<div style="margin-top:5px;height:6px;border-radius:3px;background:rgba(255,255,255,.2);overflow:hidden"><i style="display:block;height:100%;width:0;background:#4f8dff"></i></div>';
  document.body.appendChild(bar);
  hud.bar = bar;
  hud.barIn = bar.querySelector("i");
}
function updateHud(dt, now) {
  if (!hud.el) return;
  const n = wanted.stars;
  // searching: the stars blink
  const blink = n && !wanted.seen ? Math.floor(now / 380) % 2 : 0;
  const key = n * 2 + blink;
  if (key !== hud.shown) {
    hud.shown = key;
    hud.el.style.opacity = n ? "1" : "0";
    hud.stars.forEach((s, i) => {
      s.style.color = i < n ? (blink ? "rgba(255,255,255,.35)" : "#ffffff") : "rgba(255,255,255,.16)";
    });
  }
  if (hud.pulse > 0) {
    hud.pulse = Math.max(0, hud.pulse - dt * 2.5);
    const k = 1 + hud.pulse * 0.35;
    hud.stars.forEach((s, i) => (s.style.transform = i === n - 1 ? `scale(${k.toFixed(2)})` : ""));
  }
  const a = arrest.k;
  if (a > 0.02) {
    hud.bar.style.display = "block";
    hud.barIn.style.width = Math.round(Math.min(1, a) * 100) + "%";
  } else if (hud.bar.style.display !== "none") hud.bar.style.display = "none";
}
// (for testing in the console)
export const policeTest = { units, cops, helis: heliList, navDist, get gap() { return goalGap; }, get starts() { return starts.length; } };
export const policeDebug = () => {
  let n = 0, inRange = 0;
  if (dist) for (const nd of nodes) { if (dist[nd.id] < 1e8) n++; if (dist[nd.id] >= 110 && dist[nd.id] <= 230) inRange++; }
  const u = units.map((t) => (dist ? Math.round(costFrom(t.e, t.s, t.dir)) : -1) + "/" + (t.e === goalE ? "G" : "") + (t.u && t.u.wander ? "w" : "") + (t.u && t.u.uturn ? "u" : ""));
  return { field: !!dist, reach: n, inRange, units: u, goal: goalE ? [Math.round(field.x), Math.round(field.z), goalE.id, Math.round(goalS)] : null };
};
