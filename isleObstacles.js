// isleObstacles.js — every tree and big boulder on the Stormholm Isles as
// something you bump into: you on foot, the horses, the brooms and the dragon.
//
// The forests are hundreds of thousands of thin instances, far too many to be
// solids in engine.js's grid (an object each, and everything that asks that
// grid — bullets, cars, cameras — would wade through them). So they live here
// instead, flat: one row per obstacle in a few typed arrays, bucketed into a
// 16 m grid (compressed: one offsets array + one index list). Asking "what's
// round me" reads the one to four cells you overlap — a handful of trees —
// with no allocations. Outside the isles every query finds nothing.
//
// Each obstacle has two radii: the trunk (people, horses, brooms push off
// that and walk under the branches) and the crown (the dragon's wings and
// body don't fit between the branches).
const CS = 16; // cell size (m)

let n = 0;
let X = null, Z = null, RT = null, RC = null, Y0 = null, Y1 = null;
let start = null, items = null, GW = 0, gx0 = 0, gz0 = 0;

// list: { x, z, rt, rc, y0, y1 } rows, as flat number arrays of equal length;
// box: world bounds [x0, z0, size]
export function setObstacles(rows, box) {
  n = rows.x.length;
  X = Float32Array.from(rows.x); Z = Float32Array.from(rows.z);
  RT = Float32Array.from(rows.rt); RC = Float32Array.from(rows.rc);
  Y0 = Float32Array.from(rows.y0); Y1 = Float32Array.from(rows.y1);
  [gx0, gz0] = box;
  GW = Math.ceil(box[2] / CS);
  // each obstacle goes in every cell its crown overlaps (so a query only
  // needs the cells its own circle overlaps)
  const counts = new Int32Array(GW * GW + 1);
  const span = (i, f) => {
    const r = Math.max(RT[i], RC[i]);
    const a0 = Math.max(0, Math.floor((X[i] - r - gx0) / CS)), a1 = Math.min(GW - 1, Math.floor((X[i] + r - gx0) / CS));
    const b0 = Math.max(0, Math.floor((Z[i] - r - gz0) / CS)), b1 = Math.min(GW - 1, Math.floor((Z[i] + r - gz0) / CS));
    for (let b = b0; b <= b1; b++) for (let a = a0; a <= a1; a++) f(b * GW + a);
  };
  for (let i = 0; i < n; i++) span(i, (c) => counts[c + 1]++);
  for (let c = 0; c < GW * GW; c++) counts[c + 1] += counts[c];
  start = counts;
  items = new Int32Array(counts[GW * GW]);
  const fill = start.slice(0, GW * GW);
  for (let i = 0; i < n; i++) span(i, (c) => { items[fill[c]++] = i; });
  return n;
}
export const obstacleCount = () => n;
// The trees (not the boulders, as wide at the crown as at the foot) with their
// trunk within r of (x, z): their numbers. For fire.js.
export function treesNear(x, z, r) {
  const out = [];
  if (!n) return out;
  const a0 = Math.max(0, Math.floor((x - r - gx0) / CS)), a1 = Math.min(GW - 1, Math.floor((x + r - gx0) / CS));
  const b0 = Math.max(0, Math.floor((z - r - gz0) / CS)), b1 = Math.min(GW - 1, Math.floor((z + r - gz0) / CS));
  for (let b = b0; b <= b1; b++)
    for (let a = a0; a <= a1; a++)
      for (let k = start[b * GW + a], e = start[b * GW + a + 1]; k < e; k++) {
        const i = items[k];
        if (RC[i] > RT[i] && Math.hypot(X[i] - x, Z[i] - z) < r && !out.includes(i)) out.push(i);
      }
  return out;
}
export const treeAt = (i) => ({ x: X[i], z: Z[i], y0: Y0[i], y1: Y1[i], r: RC[i] });
// its leaves are gone: only the trunk is in the way now
export function bareObstacle(i) { RC[i] = RT[i]; }

// Push circle c ({x, z}, radius r) out of every obstacle it overlaps whose
// height span meets [yLo, yHi]. crown: use the crowns (the dragon), else the
// trunks. → total distance pushed (0: clear)
let stamp = 0;
let seen = null;
export function pushCircle(c, r, yLo, yHi, crown = false) {
  if (!n) return 0;
  const a0 = Math.floor((c.x - r - gx0) / CS), a1 = Math.floor((c.x + r - gx0) / CS);
  const b0 = Math.floor((c.z - r - gz0) / CS), b1 = Math.floor((c.z + r - gz0) / CS);
  if (a1 < 0 || b1 < 0 || a0 >= GW || b0 >= GW) return 0;
  if (!seen) seen = new Uint32Array(n);
  stamp++;
  const RR = crown ? RC : RT;
  let moved = 0;
  for (let b = Math.max(0, b0); b <= Math.min(GW - 1, b1); b++)
    for (let a = Math.max(0, a0); a <= Math.min(GW - 1, a1); a++) {
      const cell = b * GW + a;
      for (let k = start[cell], e = start[cell + 1]; k < e; k++) {
        const i = items[k];
        if (seen[i] === stamp) continue;
        seen[i] = stamp;
        if (Y1[i] <= yLo || Y0[i] >= yHi) continue;
        const dx = c.x - X[i], dz = c.z - Z[i], need = r + RR[i];
        const d2 = dx * dx + dz * dz;
        if (d2 >= need * need) continue;
        const d = Math.sqrt(d2);
        const push = need - d;
        if (d > 1e-4) { c.x += (dx / d) * push; c.z += (dz / d) * push; }
        else c.x += push;
        moved += push;
      }
    }
  return moved;
}

// The highest crown top under circle (x, z, r) — 0 if none (for the dragon
// settling onto the canopy from above).
export function canopyTop(x, z, r) {
  if (!n) return 0;
  const a0 = Math.floor((x - r - gx0) / CS), a1 = Math.floor((x + r - gx0) / CS);
  const b0 = Math.floor((z - r - gz0) / CS), b1 = Math.floor((z + r - gz0) / CS);
  if (a1 < 0 || b1 < 0 || a0 >= GW || b0 >= GW) return 0;
  let top = 0;
  for (let b = Math.max(0, b0); b <= Math.min(GW - 1, b1); b++)
    for (let a = Math.max(0, a0); a <= Math.min(GW - 1, a1); a++) {
      const cell = b * GW + a;
      for (let k = start[cell], e = start[cell + 1]; k < e; k++) {
        const i = items[k];
        if (Y1[i] <= top) continue;
        const dx = x - X[i], dz = z - Z[i], need = r + RC[i];
        if (dx * dx + dz * dz < need * need) top = Y1[i];
      }
    }
  return top;
}
