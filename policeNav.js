// policeNav.js — the way to you over open ground, for the police: a car
// leaving the road for the airport's runway, a park, a beach or a hillside,
// and officers on foot getting round walls.
//
// A square of ground round the goal, in cells CELL metres across, each with how
// far it is to walk or drive to the goal from there (round walls, water and
// drops). It's worked out a little each frame, nearest first, and swapped in
// when it's done; whether a cell is clear is only ever looked up once.
import { terrainH, query, pointIn } from "./engine.js";

const CELL = 3, N = 210, HALF = N / 2; // (315 m each way: the runway is 260 m from its road)
const FAR = 65535;
const BUDGET = 900; // cells a frame
const KEEP = 400000; // cells remembered

let water = () => false; // (x, z) → can't be crossed: main.js knows
export function initNav(isWater) {
  water = isWater;
}

// ---- is a cell clear? (nothing standing within CELL / 2 of its middle: that
// also catches a thin wall between two cells). Its ground height if so, else null.
const known = new Map();
function clearAt(cx, cz) {
  const k = (cx + 32768) * 65536 + (cz + 32768);
  let v = known.get(k);
  if (v !== undefined) return v;
  const x = (cx + 0.5) * CELL, z = (cz + 0.5) * CELL, R = CELL / 2;
  v = terrainH(x, z);
  if (water(x, z)) v = null;
  else
    for (const s of query(x - R, x + R, z - R, z + R)) {
      if (s.vehicle || s.off || s.maxY <= v + 0.45 || s.minY >= v + 1.9) continue;
      if (pointIn(s, x, Math.min(Math.max(v + 0.9, s.minY), s.maxY), z, R)) {
        v = null;
        break;
      }
    }
  if (known.size > KEEP) known.clear();
  known.set(k, v);
  return v;
}

// ---- the field
const make = () => ({ cost: new Uint16Array(N * N).fill(FAR), x0: 0, z0: 0, gx: 0, gz: 0, ok: false });
let front = make(), back = make();
let job = null; // the search under way
const buckets = Array.from({ length: 8 }, () => []); // (steps cost 5 or 7: Dial's queue)
const at = (f, cx, cz) => {
  const i = cx - f.x0, j = cz - f.z0;
  return i < 0 || j < 0 || i >= N || j >= N ? -1 : j * N + i;
};
// Start working out the way to (x, z) (dropped if one's still under way).
export function navTo(x, z) {
  if (job) return;
  const f = back, cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  f.cost.fill(FAR);
  f.x0 = cx - HALF;
  f.z0 = cz - HALF;
  f.gx = x;
  f.gz = z;
  f.ok = false;
  for (const b of buckets) b.length = 0;
  // from the clear cells nearest to you (you may be stood against a wall, or
  // on a roof: then it's the foot of the building)
  for (let r = 0; r <= 12 && !f.ok; r++)
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++) {
        if (Math.max(Math.abs(i), Math.abs(j)) !== r || clearAt(cx + i, cz + j) === null) continue;
        const k = at(f, cx + i, cz + j);
        f.cost[k] = 0;
        buckets[0].push(k);
        f.ok = true;
      }
  if (f.ok) job = { f, d: 0, idle: 0 };
}
const DIRS = [[1, 0, 5], [-1, 0, 5], [0, 1, 5], [0, -1, 5], [1, 1, 7], [1, -1, 7], [-1, 1, 7], [-1, -1, 7]];
// a little more of it (every frame while the police are after you)
export function navWork() {
  if (!job) return;
  const f = job.f, cost = f.cost;
  let n = BUDGET;
  while (n > 0) {
    const b = buckets[job.d & 7];
    if (!b.length) {
      job.d++;
      if (++job.idle > 8) {
        // done: in with the new
        job = null;
        back = front;
        front = f;
        return;
      }
      continue;
    }
    job.idle = 0;
    const k = b.pop();
    if (cost[k] !== job.d) continue; // (a shorter way was found since)
    n--;
    const i = k % N, j = (k - i) / N, cx = f.x0 + i, cz = f.z0 + j, h = clearAt(cx, cz);
    for (const [a, c, w] of DIRS) {
      const i2 = i + a, j2 = j + c;
      if (i2 < 0 || j2 < 0 || i2 >= N || j2 >= N) continue;
      const k2 = j2 * N + i2, d2 = job.d + w;
      if (cost[k2] <= d2) continue;
      const h2 = clearAt(cx + a, cz + c);
      if (h2 === null || Math.abs(h2 - h) > 2.6) continue;
      if (a && c && (clearAt(cx + a, cz) === null || clearAt(cx, cz + c) === null)) continue; // (no cutting corners)
      cost[k2] = d2;
      buckets[d2 & 7].push(k2);
    }
  }
}
export const navBusy = () => !!job;
export function navClear() {
  job = null;
  front.ok = back.ok = false;
}
// the cell at (x, z), or the best one next to it (stood close to a wall)
function cellAt(x, z) {
  if (!front.ok) return -1;
  const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
  let k = at(front, cx, cz);
  if (k >= 0 && front.cost[k] < FAR) return k;
  let best = -1, bc = FAR;
  for (let r = 1; r <= 2 && best < 0; r++)
    for (let i = -r; i <= r; i++)
      for (let j = -r; j <= r; j++) {
        k = at(front, cx + i, cz + j);
        if (k >= 0 && front.cost[k] < bc) {
          bc = front.cost[k];
          best = k;
        }
      }
  return best;
}
// metres from (x, z) to the goal over the ground (Infinity: no way known)
export function navDist(x, z) {
  const k = cellAt(x, z);
  return k < 0 ? Infinity : (front.cost[k] * CELL) / 5;
}
// is the straight line from (x, z) to the middle of cell k over clear cells?
function straight(x, z, k) {
  const i = k % N, tx = (front.x0 + i + 0.5) * CELL, tz = (front.z0 + (k - i) / N + 0.5) * CELL;
  const n = Math.ceil(Math.hypot(tx - x, tz - z) / (CELL * 0.5));
  for (let s = 2; s < n; s++) { // (not where it's stood: that may be close to a wall)
    const c = at(front, Math.floor((x + ((tx - x) * s) / n) / CELL), Math.floor((z + ((tz - z) * s) / n) / CELL));
    if (c < 0 || front.cost[c] === FAR) return false;
  }
  return true;
}
// A point to head for from (x, z), `ahead` cells along the way
// (or as far as it can go straight for): out.x, out.z.
// false: no way known.
export function navAim(x, z, ahead, out) {
  let k = cellAt(x, z);
  if (k < 0) return false;
  for (let n = 0; n < ahead && front.cost[k] > 0; n++) {
    const i = k % N, j = (k - i) / N;
    let b = k;
    for (const [a, c] of DIRS) {
      const i2 = i + a, j2 = j + c;
      if (i2 < 0 || j2 < 0 || i2 >= N || j2 >= N) continue;
      if (front.cost[j2 * N + i2] < front.cost[b]) b = j2 * N + i2;
    }
    if (b === k || (n > 0 && !straight(x, z, b))) break;
    k = b;
  }
  const i = k % N;
  if (front.cost[k] === 0) {
    out.x = front.gx;
    out.z = front.gz;
  } else {
    out.x = (front.x0 + i + 0.5) * CELL;
    out.z = (front.z0 + (k - i) / N + 0.5) * CELL;
  }
  return true;
}
