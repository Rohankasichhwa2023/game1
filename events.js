// events.js — things that happen in the city between missions.
//
// (Switched off: ORDER below is empty, so none of these starts by itself now.)
// Every minute or so (while you're in the city, not wanted, not in a fight)
// something kicked off near you, and you have about a minute to help:
//   • a purse snatcher on a scooter: stop them (ram, shoot, or catch up and
//     tackle them off it), pick up the bag, take it back to its owner;
//   • a car chase coming past: a getaway car with the police behind it — ram
//     or shoot it until it gives up;
//   • someone stuck up on a roof: get up there, grab them (walk into them),
//     carry them down to the street;
//   • a building on fire with people on its roof: the same, for everyone.
// Help in time and you're paid (cash, kept between visits).
import { traffic, spawnOnRoad, spawnPolice, dropTraffic, templateNamed, policeKit, knockTraffic } from "./vehicles.js";
import { edges, pathAt, nearestEdge, roadDist } from "./roads.js";
import { spawnGoon, removeGoon } from "./people.js";
import { scene, terrainH, clamp, angDiff, query, pointIn, radialTex, hex, litMat, seaAt } from "./engine.js";
import { extraSirens } from "./police.js";

// hooks from main.js: pos, vehicle(), onGround(), facing(), dead(), busy(),
// camDir(), toast(html, ms), hurtPlayer(n, fx, fz), sound(name, x, z)
let H = {};
export function initEvents(hooks) {
  H = hooks;
  buildHud();
}
const MB = BABYLON.MeshBuilder, V3 = BABYLON.Vector3;
const me = () => H.pos;
const dist2 = (x, z) => Math.hypot(x - me().x, z - me().z);
function inView(x, z) {
  const cd = H.camDir();
  const dx = x - me().x, dz = z - me().z, d = Math.hypot(dx, dz) || 1;
  return (dx * cd.x + dz * cd.z) / d > 0.25;
}

// ---------------------------------------------------------------- cash
let cash = 0;
try {
  cash = +localStorage.getItem("cityCash") || 0;
} catch {}
export const getCash = () => cash;
export function addCash(n) {
  cash += n;
  try {
    localStorage.setItem("cityCash", String(cash));
  } catch {}
  hud.cashPulse = 1;
}

// ---------------------------------------------------------------- the current event
let ev = null; // { kind, title, time, stage, ... }
const left = []; // what an event leaves behind: cleared once you're away / not looking
let nextIn = 22; // seconds until the next one (the first comes soon)
// (none of them comes along by itself any more: they crowded the screen. The
// code stays, for __events.start(kind) and in case any comes back.)
const ORDER = [];
let orderN = 0;
const KINDS = { snatch: startSnatch, chase: startChase, stuck: startStuck, fire: startFire };

// Start one now (the console / tests: __events.start("fire")); true if it began.
export function startEvent(kind) {
  if (ev) endEvent(false, null);
  const e = KINDS[kind] && KINDS[kind]();
  if (!e) return false;
  ev = e;
  ev.kind = kind;
  ev.max = ev.time;
  H.sound("start");
  H.toast(`${ev.title}<small>${ev.intro}</small>`, 3600);
  return true;
}
function endEvent(ok, msg, pay = 0) {
  if (!ev) return;
  const e = ev;
  ev = null;
  nextIn = 50 + Math.random() * 40;
  if (e.cleanup) e.cleanup(ok);
  if (ok) {
    if (pay) addCash(pay);
    H.sound("done");
    H.toast(`${msg}<small>+$${pay} · you have $${cash.toLocaleString()}</small>`, 3600);
  } else if (msg) H.toast(`TOO LATE<small>${msg}</small>`, 3200);
}
// (while a chase you're helping with is on, ramming and shooting aren't crimes)
export const eventActive = () => !!ev;
// (drop the current one, quietly: tests)
export const cancelEvent = () => endEvent(false, null);
export const eventCover = () => !!ev && (ev.kind === "snatch" || ev.kind === "chase") && ev.stage === "chase";
// the event's people: bullets and fists pass them by (main.js asks)
export const isEventPed = (p) => !!(p && p.eventPed);

// where the objective arrow points (main.js: minimap / route / marker)
export function eventObjective() {
  return ev && ev.objective ? ev.objective() : null;
}

// ---------------------------------------------------------------- per frame
export function updateEvents(dt) {
  // leftovers: gone when you're well away, or not looking
  for (let i = left.length - 1; i >= 0; i--) {
    const o = left[i];
    o.t += dt;
    const x = o.x(), z = o.z(), d = dist2(x, z);
    if (o.t > (o.min || 0) && (d > 160 || (d > 45 && !inView(x, z)) || o.t > 120)) {
      o.drop();
      left.splice(i, 1);
    }
  }
  if (!ev) {
    if (H.busy()) return;
    if ((nextIn -= dt) > 0) return;
    for (let k = 0; k < ORDER.length && !ev; k++) startEvent(ORDER[orderN++ % ORDER.length]);
    if (!ev) nextIn = 15; // (nowhere for one here: try again in a bit)
    return;
  }
  ev.time -= dt;
  ev.update(dt);
  if (ev && ev.time <= 0) endEvent(false, ev.late);
  if (ev && (H.realm() || H.home())) endEvent(false, null); // (gone somewhere else)
  updateHud(dt);
}
// after the people have been animated: someone you're carrying, the bag
export function updateEventsLate(dt) {
  if (carry.p) placeCarried();
  if (ev && ev.lateUpdate) ev.lateUpdate(dt);
}

// ---------------------------------------------------------------- helpers
const LOOKS = [
  { shirt: "#b04a6a", sleeve: "#b04a6a", skin: "#e0b08c", hair: "#5a3a20", pants: "#2f3a55", build: 0.95 },
  { shirt: "#3f7a5a", sleeve: "#3f7a5a", skin: "#8d5a3c", hair: "#111111", pants: "#3a3a3a", build: 1.05 },
  { shirt: "#d8c48a", sleeve: "#d8c48a", skin: "#c08462", hair: "#7a7a7a", pants: "#4a3a2a", build: 1.0 },
  { shirt: "#5a6fb0", sleeve: "#5a6fb0", skin: "#e8c4a0", hair: "#c9a04a", pants: "#202838", build: 0.95 },
];
let lookN = Math.floor(Math.random() * LOOKS.length);
function person(x, z, y, heading) {
  const n = lookN++ % LOOKS.length;
  const p = spawnGoon(x, z, { key: "evPerson" + n, look: LOOKS[n], heading });
  p.gun.setEnabled(false);
  p.eventPed = true;
  p.yOff = y;
  p.state = "wave";
  p.speed = 0;
  return p;
}
function leave(p, min = 3) {
  p.yOff = p.yOff !== undefined && Math.abs(p.yOff - terrainH(p.x, p.z)) < 0.3 ? undefined : p.yOff;
  left.push({ t: 0, min, x: () => p.x, z: () => p.z, drop: () => removeGoon(p) });
}
function leaveCar(t) {
  if (t.gone) return;
  t.ctl = stopCtl;
  left.push({ t: 0, min: 4, x: () => t.vx, z: () => t.vz, drop: () => { extraSirens.delete(t); if (!t.gone) dropTraffic(t); } });
}
function stopCtl(t, dt) {
  t.speed += clamp(-t.speed, -14 * dt, 14 * dt);
  t.vx += Math.sin(t.heading) * t.speed * dt;
  t.vz += Math.cos(t.heading) * t.speed * dt;
}
// a random spot on a road minD..maxD from you (cond(e, s, x, z) to be choosy)
function roadSpot(minD, maxD, cond = null) {
  const Q = { x: 0, z: 0, tx: 0, tz: 1 }, x0 = me().x, z0 = me().z;
  // (only the roads that come within reach: most of the map is far away)
  const near = edges.filter((e) => {
    if (e.len < 30) return false;
    let lo = Infinity;
    for (let i = 0; i < e.xs.length; i += 3) lo = Math.min(lo, Math.hypot(e.xs[i] - x0, e.zs[i] - z0));
    return lo < maxD + 10;
  });
  if (!near.length) return null;
  for (let i = 0; i < 300; i++) {
    const e = near[Math.floor(Math.random() * near.length)];
    const s = 8 + Math.random() * (e.len - 16);
    pathAt(e, s, Q);
    const d = dist2(Q.x, Q.z);
    if (d < minD || d > maxD || seaAt(Q.x, Q.z)) continue;
    if (cond && !cond(e, s, Q.x, Q.z)) continue;
    return { e, s, x: Q.x, z: Q.z, tx: Q.tx, tz: Q.tz };
  }
  return null;
}
// a world point from a solid's own (local) frame, and its outward directions
export function fromLocal(s, lx, lz) {
  const r = s.rot;
  if (!r) return [lx, lz];
  return [r.cx + lx * r.c + lz * r.s, r.cz - lx * r.s + lz * r.c];
}
export function dirLocal(s, ax, az) {
  const r = s.rot;
  if (!r) return [ax, az];
  return [ax * r.c + az * r.s, -ax * r.s + az * r.c];
}
// The top of a building minH..maxH tall, minD..maxD from you: the roof's
// edges (where someone can stand, nothing over them), outward directions.
function findRoof(minH, maxH, minD, maxD) {
  for (let i = 0; i < 400; i++) {
    const a = Math.random() * Math.PI * 2, r = minD + Math.random() * (maxD - minD);
    const x = me().x + Math.cos(a) * r, z = me().z + Math.sin(a) * r;
    // (a copy: query() hands back one shared array, and the check below queries again)
    for (const s of query(x - 4, x + 4, z - 4, z + 4).slice()) {
      if (s.vehicle || s.off) continue;
      const w = s.lx1 - s.lx0, d = s.lz1 - s.lz0;
      if (w < 6 || d < 6 || w > 90 || d > 90) continue;
      const [cx, cz] = fromLocal(s, (s.lx0 + s.lx1) / 2, (s.lz0 + s.lz1) / 2);
      const g = terrainH(cx, cz), h = s.maxY - g;
      if (h < minH || h > maxH || s.minY > g + 3) continue;
      // the four edge midpoints, 0.8 m in, with nothing on top of them
      const spots = [];
      for (const [lx, lz, ax, az] of [
        [s.lx1 - 0.8, (s.lz0 + s.lz1) / 2, 1, 0],
        [s.lx0 + 0.8, (s.lz0 + s.lz1) / 2, -1, 0],
        [(s.lx0 + s.lx1) / 2, s.lz1 - 0.8, 0, 1],
        [(s.lx0 + s.lx1) / 2, s.lz0 + 0.8, 0, -1],
      ]) {
        const [wx, wz] = fromLocal(s, lx, lz);
        let clear = true;
        for (const o of query(wx - 1.5, wx + 1.5, wz - 1.5, wz + 1.5))
          if (o !== s && !o.off && o.maxY > s.maxY + 0.2 && o.minY < s.maxY + 2.2 && pointIn(o, wx, s.maxY + 1, wz, 0.5)) clear = false;
        if (clear) spots.push({ x: wx, z: wz, y: s.maxY, out: dirLocal(s, ax, az) });
      }
      if (spots.length >= 2) return { s, cx, cz, g, h, spots };
    }
  }
  return null;
}

// ---- driving along the roads (a thief / a getaway car): pursuit of a point
// ahead in the lane, round slower traffic; pick(t, node) chooses each turn
const Q = { x: 0, z: 0, tx: 0, tz: 1 }, P1 = { x: 0, z: 0, tx: 0, tz: 1 }, P2 = { x: 0, z: 0, tx: 0, tz: 1 };
function nextAt(t, nd) {
  const d = t.d;
  if (d.next && d.next.from === nd) return d.next.e;
  const e = d.pick(t, nd);
  d.next = { from: nd, e };
  return e;
}
function along(t, ahead, out) {
  let e = t.e, dir = t.dir, s = t.s + dir * ahead;
  if (s > e.len || s < 0) {
    const over = s > e.len ? s - e.len : -s, nd = dir > 0 ? e.b : e.a, n = nextAt(t, nd);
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
function resnap(t) {
  const ne = nearestEdge(t.vx, t.vz);
  if (!ne) return;
  t.e = ne.e;
  t.s = project(ne.e, t.vx, t.vz);
  pathAt(t.e, t.s, Q);
  t.dir = Math.sin(t.heading) * Q.tx + Math.cos(t.heading) * Q.tz >= 0 ? 1 : -1;
  t.d.next = null;
}
export function roadDrive(t, dt, top) {
  const d = t.d;
  if (t.knockT > 0) d.knocked = true;
  else if (d.knocked) {
    d.knocked = false;
    resnap(t);
  }
  const fx = Math.sin(t.heading), fz = Math.cos(t.heading);
  // slower traffic in the lane: out past it
  let same = Infinity, sameV = 0, other = Infinity;
  const lane = t.e.lane, otherLat = (d.offT > 0 ? -2 : 2) * lane;
  for (const o of traffic) {
    if (o === t || Math.abs(o.vx - t.vx) > 34 || Math.abs(o.vz - t.vz) > 34) continue;
    const dx = o.vx - t.vx, dz = o.vz - t.vz, f = dx * fx + dz * fz;
    if (f < 1 || f > 32) continue;
    const lat = dx * fz - dz * fx;
    if (Math.abs(lat) < 1.8 && f < 22 && f < same) {
      same = f;
      sameV = (o.speed || 0) * Math.cos(angDiff(o.heading, t.heading));
    } else if (Math.abs(lat - otherLat) < 1.8 && f < other) other = f;
  }
  let cap = Infinity;
  if (same < 22 && sameV < t.speed - 1) {
    if (other > 18) {
      d.offT = -d.offT;
      d.passT = 1.3;
    } else cap = same < 8 ? 0 : Math.max(0, sameV);
  } else if ((d.passT = (d.passT || 0) - dt) <= 0 && d.offT < 0 && other > 10) d.offT = lane;
  d.off += clamp(d.offT - d.off, -3 * dt, 3 * dt);
  const look = 4 + Math.abs(t.speed) * 0.4;
  along(t, look, P1);
  const ox = P1.x + P1.tz * d.off, oz = P1.z - P1.tx * d.off;
  const wantH = Math.atan2(ox - t.vx, oz - t.vz);
  along(t, look + 14, P2);
  const bend = Math.abs(angDiff(Math.atan2(P2.tx, P2.tz), t.heading));
  let target = Math.min(cap, top * clamp(1 - bend * 0.5, 0.35, 1));
  if (Math.abs(angDiff(wantH, t.heading)) > 1.2) target = Math.min(target, 6);
  t.speed += clamp(target - t.speed, -20 * dt, d.acc * dt);
  const rate = Math.min(2.8, Math.max(0.6, Math.abs(t.speed)) / d.rmin);
  t.heading += clamp(angDiff(wantH, t.heading), -rate * dt, rate * dt);
  t.vx += Math.sin(t.heading) * t.speed * dt;
  t.vz += Math.cos(t.heading) * t.speed * dt;
  // the cursor along the road follows
  pathAt(t.e, t.s, Q);
  t.s += t.dir * Math.max(0, t.speed * (Math.sin(t.heading) * Q.tx + Math.cos(t.heading) * Q.tz) * t.dir) * dt;
  let guard = 0;
  while ((t.s > t.e.len || t.s < 0) && guard++ < 4) {
    const over = t.s > t.e.len ? t.s - t.e.len : -t.s, nd = t.dir > 0 ? t.e.b : t.e.a, n = nextAt(t, nd);
    d.next = null;
    if (n === t.e) {
      t.dir = -t.dir;
      t.s = t.dir > 0 ? over : t.e.len - over;
    } else {
      t.e = n;
      t.dir = n.a === nd ? 1 : -1;
      t.s = t.dir > 0 ? over : n.len - over;
    }
    d.off = d.offT = t.e.lane;
  }
  pathAt(t.e, t.s, Q);
  if (Math.hypot(Q.x - t.vx, Q.z - t.vz) > 12) resnap(t);
}
// turns: away from you (fleeing), or towards you (coming past)
export const awayPick = (t, nd) => away(t, nd);
export const stopCar = (t, dt) => stopCtl(t, dt);
const away = (t, nd) => best(t, nd, (o) => dist2(o.x, o.z) + Math.random() * 30);
const towards = (t, nd) => best(t, nd, (o) => -dist2(o.x, o.z) + Math.random() * 12);
function best(t, nd, score) {
  let b = t.e, bs = -Infinity;
  for (const e of nd.edges) {
    if (e === t.e && nd.edges.length > 1) continue;
    const o = e.a === nd ? e.b : e.a, sc = score(o) - (e.len < 14 ? 25 : 0);
    if (sc > bs) {
      bs = sc;
      b = e;
    }
  }
  return b;
}
export function driver(t, pick, acc, rmin) {
  t.d = { pick, next: null, off: t.e.lane, offT: t.e.lane, acc, rmin };
  t.event = true;
}

// ---------------------------------------------------------------- purse snatcher
const THIEF = ["#141414", "#262626", "#1b1b1b", "#c08462"];
let purseMesh = null;
function startSnatch() {
  // a stretch of road ahead-ish, 45–110 m off
  const r = roadSpot(45, 110, (e, s, x, z) => e.kind !== "mews" && e.kind !== "galli");
  if (!r) return null;
  // the victim on the pavement; the thief on a scooter pulling away from you
  const nx = r.tz, nz = -r.tx, off = r.e.w / 2 + 1.6;
  const victim = person(r.x + nx * off, r.z + nz * off, undefined, Math.atan2(-nx, -nz));
  victim.state = "annoyed";
  const dir = dist2(r.x + r.tx * 10, r.z + r.tz * 10) > dist2(r.x, r.z) ? 1 : -1;
  const t = spawnOnRoad(templateNamed("scooter2"), r.e, r.s, dir, THIEF);
  driver(t, away, 5, 3.5);
  t.ctl = (t, dt) => roadDrive(t, dt, 15.5);
  t.speed = 4;
  const e = {
    title: "PURSE SNATCHER",
    intro: "A thief on a scooter just grabbed a bag. Stop them: ram them, shoot the scooter, or catch up and tackle them off it",
    late: "The thief got away with the bag",
    time: 60,
    stage: "chase",
    task: "Stop the thief",
    t,
    victim,
    bag: null,
    objective() {
      if (this.stage === "chase") return { x: t.vx, z: t.vz, label: "Thief", target: true };
      if (this.stage === "bag") return { x: this.bag.x, z: this.bag.z, label: "The bag" };
      return { x: victim.x, z: victim.z, label: "Its owner" };
    },
    update(dt) {
      const p = me();
      if (this.stage === "chase") {
        // caught up with on foot (or a swing): tackled off it
        if (!H.vehicle() && !t.gone && t.rider && Math.hypot(t.vx - p.x, t.vz - p.z) < 2.4 && Math.abs(p.y - terrainH(t.vx, t.vz)) < 2.4) {
          knockTraffic(t, t.vx - p.x || Math.sin(H.facing()), t.vz - p.z || Math.cos(H.facing()), 16);
          H.toast("TACKLED!", 1200);
        }
        if (t.gone || !t.rider) {
          this.stage = "bag";
          this.task = "Pick up the bag";
          this.bag = { x: t.vx + 1.2, z: t.vz + 0.6, y: terrainH(t.vx, t.vz) };
          if (!purseMesh) purseMesh = makePurse();
          purseMesh.setEnabled(true);
          leaveCar(t);
        } else if (dist2(t.vx, t.vz) > 380) {
          this.time = 0;
        }
      } else if (this.stage === "bag") {
        if (Math.hypot(this.bag.x - p.x, this.bag.z - p.z) < 1.7 && Math.abs(p.y - this.bag.y) < 2.2) {
          this.stage = "return";
          this.task = "Take the bag back to its owner";
          purseMesh.setEnabled(false);
          H.sound("pick");
        }
      } else if (Math.hypot(victim.x - p.x, victim.z - p.z) < 2.6 && Math.abs(p.y - terrainH(victim.x, victim.z)) < 2.5) {
        victim.state = "wave";
        endEvent(true, "BAG RETURNED", 150);
      }
    },
    lateUpdate(dt) {
      if (this.stage === "bag" && purseMesh) {
        const k = performance.now() / 1000;
        purseMesh.position.set(this.bag.x, this.bag.y + 0.45 + Math.sin(k * 3) * 0.08, this.bag.z);
        purseMesh.rotation.y = k * 1.6;
      }
    },
    cleanup(ok) {
      if (purseMesh) purseMesh.setEnabled(false);
      if (!t.gone && t.ctl) leaveCar(t);
      if (!ok) victim.state = "annoyed";
      leave(victim);
    },
  };
  return e;
}
function makePurse() {
  const m = MB.CreateBox("purse", { width: 0.34, height: 0.24, depth: 0.12 }, scene);
  m.material = litMat("purseM", hex("#7a3b1c"), 0.3);
  m.material.emissiveColor = hex("#3a1a08");
  // the handle: a hoop standing up over it
  const strap = MB.CreateTorus("strap", { diameter: 0.24, thickness: 0.025, tessellation: 16 }, scene);
  strap.material = litMat("purseStrapM", hex("#2a1408"), 0.2);
  strap.rotation.x = Math.PI / 2;
  strap.position.y = 0.12;
  strap.parent = m;
  // a ring of light under it, so it's easy to spot
  const ring = MB.CreateTorus("purseRing", { diameter: 1.3, thickness: 0.06, tessellation: 32 }, scene);
  const rm = new BABYLON.StandardMaterial("purseRingM", scene);
  rm.disableLighting = true;
  rm.emissiveColor = hex("#ffcf4a");
  ring.material = rm;
  ring.parent = m;
  ring.position.y = -0.42;
  m.setEnabled(false);
  return m;
}

// ---------------------------------------------------------------- a car chase
// A getaway car with two police cars on its tail comes your way, then away.
// Each police car follows the getaway's trail.
function startChase() {
  const r = roadSpot(130, 220, (e) => e.w >= 8);
  if (!r) return null;
  const dir = dist2(r.x + r.tx * 10, r.z + r.tz * 10) < dist2(r.x, r.z) ? 1 : -1;
  const t = spawnOnRoad(templateNamed("suv0"), r.e, r.s, dir);
  driver(t, towards, 8, 6);
  t.speed = 16;
  const trail = { pts: [{ x: t.vx, z: t.vz, L: 0 }], L: 0 };
  let passT = 0, passing = true;
  t.ctl = (t, dt) => {
    // coming your way first, then off and away
    passT += dt;
    if (passing && (dist2(t.vx, t.vz) < 35 || passT > 22)) {
      passing = false;
      t.d.pick = away;
      t.d.next = null;
    }
    roadDrive(t, dt, 23);
    const P = trail.pts, q = P[P.length - 1], l = Math.hypot(t.vx - q.x, t.vz - q.z);
    if (l > 2) {
      trail.L += l;
      P.push({ x: t.vx, z: t.vz, L: trail.L });
    }
  };
  const cops = [];
  const kit = policeKit();
  for (let i = 0; i < 2; i++) {
    const s = clamp(r.s - dir * (16 + i * 14), 2, r.e.len - 2);
    const c = spawnPolice("car", r.e, s, dir);
    c.event = true;
    c.beacon = kit.carBeacon.createInstance("beacon");
    c.beacon.parent = c.mesh;
    c.speed = 14;
    c.gap = 15 + i * 13;
    c.ctl = (c, dt) => follow(c, dt, t, trail);
    extraSirens.add(c);
    cops.push(c);
  }
  const e = {
    title: "CAR CHASE",
    intro: "A getaway car is running from the police, heading your way. Ram it or shoot it until it gives up",
    late: "The getaway car escaped",
    time: 60,
    stage: "chase",
    task: "Stop the getaway car",
    objective: () => (t.gone ? null : { x: t.vx, z: t.vz, label: "Getaway car", target: true }),
    update() {
      if (t.gone || t.hits >= 2.4) {
        // done for: it pulls over, the police box it in
        this.stage = "done";
        if (!t.gone) t.ctl = stopCtl;
        endEvent(true, "GETAWAY STOPPED", 300);
      } else if (dist2(t.vx, t.vz) > 420) this.time = 0;
    },
    cleanup() {
      if (!t.gone) leaveCar(t);
      for (const c of cops) {
        // (they pull up behind it, lights going, then go)
        c.ctl = (c, dt) => follow(c, dt, t, trail, true);
        left.push({ t: 0, min: 12, x: () => c.vx, z: () => c.vz, drop: () => { extraSirens.delete(c); if (!c.gone) dropTraffic(c); } });
      }
    },
  };
  return e;
}
// A police car on the getaway's tail: aims at the trail point a little ahead
// of itself, keeping its gap (closing it right up once the car's stopped).
function follow(c, dt, t, trail, done = false) {
  const P = trail.pts;
  if (!c.ti) c.ti = 0;
  while (c.ti < P.length - 1 && Math.hypot(P[c.ti].x - c.vx, P[c.ti].z - c.vz) < 7) c.ti++;
  const aim = P[Math.min(P.length - 1, c.ti + 1)];
  const behind = trail.L - aim.L + Math.hypot(aim.x - c.vx, aim.z - c.vz);
  const stopped = done || t.gone || Math.abs(t.speed) < 1;
  const want = stopped ? 6 + (c.gap - 15) * 0.4 : c.gap;
  let target = clamp((t.gone ? 0 : Math.abs(t.speed)) + (behind - want) * 0.8, 0, 30);
  if (stopped && behind < want + 1) target = 0;
  const wantH = Math.atan2(aim.x - c.vx, aim.z - c.vz);
  if (Math.abs(angDiff(wantH, c.heading)) > 1.2) target = Math.min(target, 7);
  c.speed += clamp(target - c.speed, -22 * dt, 10 * dt);
  const rate = Math.min(2.6, Math.max(0.6, c.speed) / 5.5);
  c.heading += clamp(angDiff(wantH, c.heading), -rate * dt, rate * dt);
  c.vx += Math.sin(c.heading) * c.speed * dt;
  c.vz += Math.cos(c.heading) * c.speed * dt;
}

// ---------------------------------------------------------------- rescues (stuck on a roof / a fire)
// Get to them (walk into them up there) and they hold on; carry them down to
// the street and they let go.
const carry = { p: null, ev: null };
function rescueUpdate(e) {
  const p = me();
  if (carry.p) {
    // set down once you're on the street (or got into something)
    const g = terrainH(p.x, p.z);
    if ((H.onGround() && p.y - g < 1.2) || H.vehicle()) {
      const v = carry.p;
      carry.p = null;
      v.root.rotation.z = 0;
      v.root.rotation.x = 0;
      const rx = Math.cos(H.facing()), rz = -Math.sin(H.facing());
      v.x = p.x + rx * 0.9;
      v.z = p.z + rz * 0.9;
      v.yOff = undefined;
      v.state = "wave";
      v.heading = Math.atan2(p.x - v.x, p.z - v.z);
      v.saved = true;
      e.saved++;
      H.sound("pick");
      if (e.saved >= e.people.length) e.allSaved();
      else H.toast(`SAFE<small>${e.people.length - e.saved} more up there</small>`, 2200);
    }
    return;
  }
  for (const v of e.people) {
    if (v.saved) continue;
    if (Math.hypot(v.x - p.x, v.z - p.z) < 1.9 && Math.abs(p.y - v.yOff) < 1.7 && !H.vehicle()) {
      carry.p = v;
      v.state = "cower";
      H.sound("pick");
      H.toast("GOT THEM<small>Hold on! Get them down to the street</small>", 2200);
      break;
    }
  }
}
function placeCarried() {
  const v = carry.p, p = me(), f = H.facing();
  const rx = Math.cos(f), rz = -Math.sin(f);
  // over your shoulder: lying across it, feet to your left
  v.heading = f;
  v.x = p.x - rx * 0.85;
  v.z = p.z - rz * 0.85;
  v.yOff = p.y + 1.38;
  v.root.position.set(v.x, v.yOff, v.z);
  v.root.rotation.set(0, f, -Math.PI / 2);
}
function rescueObjective(e) {
  if (carry.p) return null;
  let b = null, bd = Infinity;
  for (const v of e.people)
    if (!v.saved) {
      const d = dist2(v.x, v.z);
      if (d < bd) {
        bd = d;
        b = v;
      }
    }
  return b ? { x: b.x, z: b.z, y: b.yOff, label: e.who, target: true } : null;
}
function dropCarried() {
  if (!carry.p) return;
  const v = carry.p;
  carry.p = null;
  v.root.rotation.z = 0;
  v.yOff = undefined;
}
function startStuck() {
  const roof = findRoof(18, 80, 55, 150);
  if (!roof) return null;
  const sp = roof.spots[Math.floor(Math.random() * roof.spots.length)];
  const v = person(sp.x, sp.z, sp.y, Math.atan2(sp.out[0], sp.out[1]));
  const e = {
    title: "STUCK ON A ROOF",
    intro: `Someone's trapped up on a roof ${Math.round(roof.h)} m up. Climb up, grab them, bring them down`,
    late: "The fire brigade had to get them down",
    time: 60,
    stage: "rescue",
    task: "Rescue them",
    who: "Help!",
    people: [v],
    saved: 0,
    cry: 0,
    objective() {
      return rescueObjective(this);
    },
    update(dt) {
      rescueUpdate(this);
      this.task = carry.p ? "Get them down to the street" : "Get up there and grab them";
      if ((this.cry -= dt) <= 0 && !carry.p && !v.saved) {
        this.cry = 3 + Math.random() * 2;
        H.sound("cry", v.x, v.z);
      }
    },
    allSaved() {
      endEvent(true, "RESCUED", 250);
    },
    cleanup() {
      if (carry.p === v) dropCarried();
      if (!v.saved) v.yOff = sp.y;
      leave(v, 4);
    },
  };
  return e;
}

// ---- a building on fire: flames up its front, smoke from the roof, two or
// three people on top. The flames hurt.
let fireTex = null, smokeTx = null;
function startFire() {
  const roof = findRoof(9, 38, 60, 160);
  if (!roof) return null;
  const s = roof.s;
  if (!fireTex) {
    fireTex = radialTex("evFire", [[0, "rgba(255,240,200,1)"], [0.35, "rgba(255,150,40,0.8)"], [1, "rgba(255,60,0,0)"]], 64);
    smokeTx = radialTex("evSmoke", [[0, "rgba(255,255,255,0.85)"], [0.5, "rgba(255,255,255,0.3)"], [1, "rgba(255,255,255,0)"]], 64);
  }
  // flames along the side facing the street (three spots at street level and
  // one up a floor), smoke pouring off the roof
  let face = null, fd = Infinity;
  for (const [lx, lz, ax, az] of [
    [s.lx1, (s.lz0 + s.lz1) / 2, 1, 0],
    [s.lx0, (s.lz0 + s.lz1) / 2, -1, 0],
    [(s.lx0 + s.lx1) / 2, s.lz1, 0, 1],
    [(s.lx0 + s.lx1) / 2, s.lz0, 0, -1],
  ]) {
    const [wx, wz] = fromLocal(s, lx + ax * 3, lz + az * 3), d = roadDist(wx, wz);
    if (d < fd) {
      fd = d;
      face = { lx, lz, ax, az };
    }
  }
  const side = face.ax ? [0, 1] : [1, 0], span = face.ax ? s.lz1 - s.lz0 : s.lx1 - s.lx0;
  const fires = [];
  const g = roof.g;
  for (const [k, up] of [[-0.3, 0.4], [0.05, 0.4], [0.32, 0.4], [-0.1, Math.min(4.5, roof.h * 0.35)]]) {
    const lx = face.lx + face.ax * 0.4 + side[0] * span * k, lz = face.lz + face.az * 0.4 + side[1] * span * k;
    const [wx, wz] = fromLocal(s, lx, lz);
    fires.push({ x: wx, z: wz, y: g + up, ps: flames(wx, g + up, wz, up > 1 ? 0.8 : 1.2) });
  }
  const smoke = smokeColumn(roof.cx, s.maxY, roof.cz, Math.max(s.lx1 - s.lx0, s.lz1 - s.lz0));
  const n = Math.min(roof.spots.length, roof.h > 16 ? 3 : 2);
  const people = roof.spots.slice(0, n).map((sp) => person(sp.x, sp.z, sp.y, Math.atan2(sp.out[0], sp.out[1])));
  let burnT = 0;
  const e = {
    title: "FIRE!",
    fires,
    centre: [roof.cx, roof.cz],
    intro: `A building's on fire with ${n} people trapped on the roof. Get them down before it's too late`,
    late: "The fire crew got there before you did",
    time: 75,
    stage: "rescue",
    task: "Rescue the people on the roof",
    who: "Trapped",
    people,
    saved: 0,
    cry: 0,
    objective() {
      return rescueObjective(this);
    },
    update(dt) {
      rescueUpdate(this);
      this.task = carry.p ? "Get them down to the street" : `Rescue the people on the roof (${this.saved}/${n})`;
      // the flames burn
      const p = me();
      if ((burnT -= dt) <= 0)
        for (const f of fires)
          if (Math.hypot(f.x - p.x, f.z - p.z) < 2.4 && p.y < f.y + 2.5 && p.y > f.y - 2.5) {
            burnT = 0.45;
            H.hurtPlayer(6, p.x - f.x, p.z - f.z);
            break;
          }
      if ((this.cry -= dt) <= 0 && !carry.p) {
        this.cry = 2.5 + Math.random() * 2;
        const v = people.find((q) => !q.saved);
        if (v) H.sound("cry", v.x, v.z);
      }
    },
    allSaved() {
      endEvent(true, "EVERYONE'S SAFE", 150 * n + 150);
    },
    cleanup(ok) {
      dropCarried();
      // a partial rescue still counts for something
      if (!ok && this.saved) {
        addCash(150 * this.saved);
        H.toast(`SOME SAVED<small>+$${150 * this.saved} for the ${this.saved} you got down</small>`, 3200);
      }
      for (const v of people) {
        if (!v.saved) v.yOff = v.yOff ?? terrainH(v.x, v.z);
        leave(v, 4);
      }
      // the fire dies down
      left.push({
        t: 0,
        min: 20,
        x: () => roof.cx,
        z: () => roof.cz,
        drop: () => {
          for (const f of fires) f.ps.dispose();
          smoke.dispose();
        },
      });
      for (const f of fires) f.ps.emitRate *= 0.5;
    },
  };
  return e;
}
function flames(x, y, z, size) {
  const ps = new BABYLON.ParticleSystem("evFlames", 220, scene);
  ps.particleTexture = fireTex;
  ps.emitter = new V3(x, y, z);
  ps.minEmitBox = new V3(-1.2 * size, 0, -1.2 * size);
  ps.maxEmitBox = new V3(1.2 * size, 0.6, 1.2 * size);
  ps.color1 = new BABYLON.Color4(1, 0.7, 0.25, 1);
  ps.color2 = new BABYLON.Color4(1, 0.35, 0.05, 0.9);
  ps.colorDead = new BABYLON.Color4(0.25, 0.05, 0, 0);
  ps.minSize = 0.7 * size;
  ps.maxSize = 1.8 * size;
  ps.minLifeTime = 0.35;
  ps.maxLifeTime = 0.9;
  ps.emitRate = 150;
  ps.direction1 = new V3(-0.4, 2.5, -0.4);
  ps.direction2 = new V3(0.4, 4.5, 0.4);
  ps.minEmitPower = 0.6;
  ps.maxEmitPower = 1.3;
  ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_ADD;
  ps.start();
  return ps;
}
function smokeColumn(x, y, z, w) {
  const ps = new BABYLON.ParticleSystem("evSmoke", 260, scene);
  ps.particleTexture = smokeTx;
  ps.emitter = new V3(x, y + 0.5, z);
  const r = Math.min(6, w * 0.3);
  ps.minEmitBox = new V3(-r, 0, -r);
  ps.maxEmitBox = new V3(r, 1, r);
  ps.color1 = new BABYLON.Color4(0.12, 0.11, 0.1, 0.7);
  ps.color2 = new BABYLON.Color4(0.25, 0.23, 0.22, 0.55);
  ps.colorDead = new BABYLON.Color4(0.3, 0.3, 0.3, 0);
  ps.minSize = 3;
  ps.maxSize = 7;
  ps.minLifeTime = 4;
  ps.maxLifeTime = 7;
  ps.emitRate = 26;
  ps.direction1 = new V3(-0.6, 3, -0.6);
  ps.direction2 = new V3(1.2, 5, 0.8);
  ps.minEmitPower = 0.8;
  ps.maxEmitPower = 1.4;
  ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
  ps.start();
  return ps;
}

// ---------------------------------------------------------------- HUD: the event card, cash
const hud = { card: null, title: null, task: null, bar: null, cash: null, cashShown: -1, cashPulse: 0 };
function buildHud() {
  if (hud.card) return;
  const card = document.createElement("div");
  card.style.cssText =
    "position:fixed;left:50%;top:12px;transform:translateX(-50%);min-width:300px;padding:8px 16px 10px;border-radius:8px;background:rgba(20,22,26,.62);color:#fff;font:600 14px system-ui,sans-serif;text-align:center;z-index:15;pointer-events:none;display:none;box-shadow:0 2px 10px rgba(0,0,0,.3)";
  card.innerHTML =
    '<div style="font:800 12px system-ui,sans-serif;letter-spacing:3px;color:#ffcf4a"></div><div style="margin-top:3px"></div><div style="margin-top:7px;height:5px;border-radius:3px;background:rgba(255,255,255,.18);overflow:hidden"><i style="display:block;height:100%;width:100%;background:#ffcf4a"></i></div>';
  document.body.appendChild(card);
  hud.card = card;
  [hud.title, hud.task] = card.querySelectorAll("div");
  hud.bar = card.querySelector("i");
  const c = document.createElement("div");
  c.style.cssText =
    "position:fixed;left:34px;top:62px;padding:4px 12px;border-radius:6px;background:rgba(20,22,26,.55);color:#9fe39a;font:700 19px system-ui,sans-serif;letter-spacing:1px;z-index:15;pointer-events:none;font-variant-numeric:tabular-nums;transition:transform .15s";
  document.body.appendChild(c);
  c.id = "cashHud";
  hud.cash = c;
  hud.cash.textContent = "$" + cash.toLocaleString();
}
function updateHud(dt) {
  if (!hud.card) return;
  if (ev) {
    hud.card.style.display = "block";
    hud.title.textContent = `${ev.title} · ${Math.max(0, Math.ceil(ev.time))}s`;
    hud.task.textContent = ev.task;
    const k = clamp(ev.time / ev.max, 0, 1);
    hud.bar.style.width = (k * 100).toFixed(1) + "%";
    hud.bar.style.background = ev.time < 15 ? "#ff5a4a" : "#ffcf4a";
  }
}
// (called every frame by main.js, event or not: hides the card, keeps the cash right)
export function updateEventHud(dt, hidden) {
  if (!hud.card) return;
  if (!ev || hidden) hud.card.style.display = "none";
  if (cash !== hud.cashShown) {
    hud.cashShown = cash;
    hud.cash.textContent = "$" + cash.toLocaleString();
  }
  hud.cash.style.display = hidden ? "none" : "";
  if (hud.cashPulse > 0) {
    hud.cashPulse = Math.max(0, hud.cashPulse - dt * 2);
    hud.cash.style.transform = `scale(${(1 + hud.cashPulse * 0.25).toFixed(2)})`;
  }
}
// (for testing)
export const eventState = () =>
  ev ? { kind: ev.kind, stage: ev.stage, time: +ev.time.toFixed(1), task: ev.task, carrying: !!carry.p, saved: ev.saved, fires: ev.fires && ev.fires.map((f) => [Math.round(f.x), +f.y.toFixed(1), Math.round(f.z)]), centre: ev.centre } : { next: +nextIn.toFixed(1), cash };
