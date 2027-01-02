// fractalTree.js — broadleaf trees grown by one rule applied to itself: a
// branch runs a little way, then splits into two or three thinner, shorter
// copies of itself, and so on until the twigs, which each end in a clump of
// leaves. Used for the city's trees (nature.js), the isles' birches (isles.js)
// and the academy's courtyard trees (academy/props.js).
//
// A tree here is only a template: every world draws its copies as thin
// instances, turned and scaled, so a shape is grown once however many are
// planted. Each instance costs its triangles, though (London has thousands on
// screen), hence 3-sided twigs and 20-triangle clumps: about 560 triangles for
// the biggest city tree, no more than the four-ball trees these replaced.
//
// It has its own random numbers (o.seed), never the worlds' generators: those
// place everything else, and one extra call would move the whole city.
import { scene, LITE } from "./engine.js";

const TAU = Math.PI * 2;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const along = (a, d, k) => [a[0] + d[0] * k, a[1] + d[1] * k, a[2] + d[2] * k];
// two directions square to d (and to each other)
function frame(d) {
  const u = norm(cross(d, Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0]));
  return [u, cross(d, u)];
}

// o: seed
//    height, width   the whole tree, leaves and all (width: across the crown)
//    trunk           height of the first split
//    girth           the trunk's diameter at the ground
//    forks           how many each branch splits into, level by level: [3, 3, 2]
//    spread          how far a branch leans away from the one it grew from (radians)
//    lift            how much branches turn back up toward the light
//    shrink          a branch's length, as a share of its parent's
//    leaf            radius of a clump of leaves
//    tall            a clump's height, as a share of its width (0.8)
//    droop           0–1: how unequal the first branches are, the later ones
//                    lower and shorter, so the crown hangs down the trunk (0)
//    sides           sides of the trunk (each split has fewer, down to 3)
// → { segs: [{ a, b, ra, rb, level }], tips: [[x, y, z]] }
export function growTree(o) {
  let seed = o.seed || 1;
  const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const { forks, spread = 0.6, lift = 0.15, shrink = 0.72, leaf, tall = 0.8, droop = 0 } = o;
  const segs = [], tips = [];
  const grow = (a, dir, len, r, level) => {
    const b = along(a, dir, len), n = forks[level] || 0;
    // (the pipe rule: the children's cross-sections add up to the parent's)
    const rc = n ? r * 0.92 * Math.pow(n, -0.5) : 0;
    segs.push({ a, b, ra: r, rb: n ? Math.max(rc, r * 0.68) : r * 0.45, level });
    if (!n) { tips.push(b); return; }
    const [u, v] = frame(dir), turn = R() * TAU;
    for (let k = 0; k < n; k++) {
      const az = turn + ((k + (R() - 0.5) * 0.45) / n) * TAU, lean = spread * (0.75 + R() * 0.5);
      const cs = Math.cos(lean), su = Math.sin(lean) * Math.cos(az), sv = Math.sin(lean) * Math.sin(az);
      const d = norm([0, 1, 2].map((i) => dir[i] * cs + u[i] * su + v[i] * sv + (i === 1 ? lift : 0)));
      // (one carries on from the very end, the others leave a little before it)
      const from = k ? along(a, dir, len * (1 - R() * 0.2)) : b;
      grow(from, d, (level ? len * shrink : (o.height - o.trunk) * 0.42) * (0.85 + R() * 0.3) * (level ? 1 : 1 - (droop * k) / n), rc, level + 1);
    }
  };
  grow([0, 0, 0], [0, 1, 0], o.trunk, o.girth / 2, 0);
  // fitted to the size asked for: the crown is stretched, the trunk stays put
  let top = 0, wide = 0;
  for (const t of tips) { top = Math.max(top, t[1]); wide = Math.max(wide, Math.hypot(t[0], t[2])); }
  const ky = (o.height - leaf * tall - o.trunk) / (top - o.trunk), kw = (o.width / 2 - leaf) / wide;
  const fit = (p) => [p[0] * kw, p[1] > o.trunk ? o.trunk + (p[1] - o.trunk) * ky : p[1], p[2] * kw];
  for (const s of segs) { s.a = fit(s.a); s.b = fit(s.b); }
  return { segs, tips: tips.map(fit) };
}

function toMesh(name, g) {
  const vd = new BABYLON.VertexData();
  vd.positions = g.pos; vd.normals = g.nrm; vd.indices = g.idx;
  vd.uvs = new Array((g.pos.length / 3) * 2).fill(0); // (merging wants every part to have the same attributes)
  const m = new BABYLON.Mesh(name, scene);
  vd.applyToMesh(m);
  return m;
}
// a triangle, wound to face the way `out` points
function tri(g, i, j, k, out) {
  const p = (n) => [g.pos[n * 3], g.pos[n * 3 + 1], g.pos[n * 3 + 2]];
  const q = p(j), n = cross(sub(p(i), q), sub(p(k), q));
  if (n[0] * out[0] + n[1] * out[1] + n[2] * out[2] >= 0) g.idx.push(i, j, k);
  else g.idx.push(i, k, j);
}
function addBranch(g, s, sides) {
  const d = norm(sub(s.b, s.a)), [u, v] = frame(d), at = g.pos.length / 3, dirs = [];
  for (let i = 0; i < sides; i++) {
    const t = (i / sides) * TAU, c = Math.cos(t), n = Math.sin(t);
    const w = [0, 1, 2].map((k) => u[k] * c + v[k] * n);
    dirs.push(w);
    g.pos.push(...along(s.a, w, s.ra), ...along(s.b, w, s.rb));
    g.nrm.push(...w, ...w);
  }
  for (let i = 0; i < sides; i++) { // (open ends: they're inside the next branch, or the leaves)
    const j = (i + 1) % sides, out = along(dirs[i], dirs[j], 1);
    tri(g, at + i * 2, at + i * 2 + 1, at + j * 2, out);
    tri(g, at + j * 2, at + i * 2 + 1, at + j * 2 + 1, out);
  }
}
// a clump of leaves: a 20-sided ball knocked out of round
const PHI = (1 + Math.sqrt(5)) / 2;
const ICO = [[-1, PHI, 0], [1, PHI, 0], [-1, -PHI, 0], [1, -PHI, 0], [0, -1, PHI], [0, 1, PHI], [0, -1, -PHI], [0, 1, -PHI], [PHI, 0, -1], [PHI, 0, 1], [-PHI, 0, -1], [-PHI, 0, 1]].map(norm);
const ICO_F = [[0, 11, 5], [0, 5, 1], [0, 1, 7], [0, 7, 10], [0, 10, 11], [1, 5, 9], [5, 11, 4], [11, 10, 2], [10, 7, 6], [7, 1, 8], [3, 9, 4], [3, 4, 2], [3, 2, 6], [3, 6, 8], [3, 8, 9], [4, 9, 5], [2, 4, 11], [6, 2, 10], [8, 6, 7], [9, 8, 1]];
function addClump(g, c, r, tall, mid, R) {
  const at = g.pos.length / 3, away = norm(sub(c, mid)), turn = R() * TAU, cs = Math.cos(turn), sn = Math.sin(turn);
  for (const p of ICO) {
    const q = [p[0] * cs + p[2] * sn, p[1], p[2] * cs - p[0] * sn], k = r * (0.8 + R() * 0.4);
    g.pos.push(c[0] + q[0] * k, c[1] + q[1] * k * tall, c[2] + q[2] * k);
    // (lit partly as one big crown, so it doesn't read as separate balls)
    g.nrm.push(...norm(along(q, away, 0.6)));
  }
  for (const f of ICO_F) {
    const out = [0, 1, 2].map((i) => g.pos[(at + f[0]) * 3 + i] + g.pos[(at + f[1]) * 3 + i] + g.pos[(at + f[2]) * 3 + i] - 3 * c[i]);
    tri(g, at + f[0], at + f[1], at + f[2], out);
  }
}

// → { wood, leaves: [mesh, mesh] }: unpainted meshes, the clumps shared between
// two so that they can be two greens
export function fractalTree(o) {
  const { segs, tips } = growTree(o);
  const none = () => ({ pos: [], nrm: [], idx: [] });
  const wood = none(), green = [none(), none()];
  for (const s of segs) addBranch(wood, s, Math.max(3, (o.sides || 6) - s.level * 2));
  let seed = (o.seed || 1) + 977;
  const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const mid = [0, o.trunk + (o.height - o.trunk) * 0.35, 0];
  tips.forEach((t, i) => addClump(green[i % 2], t, o.leaf * (0.85 + R() * 0.3), o.tall || 0.8, mid, R));
  return { wood: toMesh("wood", wood), leaves: green.map((g, i) => toMesh("leaves" + i, g)) };
}

// ---------------------------------------------------------------- whole trees, for foliage.js
// One mesh, coloured by vertex, each vertex also carrying which way its ball or
// branch faces and what it's made of (uv, uv2: see foliage.js). The crown is
// painted darker inside and below, lighter outside and on top.
const LEAVES = 1, NEEDLES = 2;
const rgb = (h) => (typeof h === "string" ? [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) : h);
function finish(name, g, col, way, kind) {
  const n = g.pos.length / 3, uv = new Float32Array(n * 2), uv2 = new Float32Array(n * 2), c = new Float32Array(n * 4);
  for (let i = 0; i < n; i++) {
    uv[i * 2] = way[i][0]; uv[i * 2 + 1] = way[i][2]; uv2[i * 2] = way[i][1]; uv2[i * 2 + 1] = kind[i];
    c.set([...col[i], 1], i * 4);
  }
  const vd = new BABYLON.VertexData();
  vd.positions = g.pos; vd.normals = g.nrm; vd.indices = g.idx; vd.uvs = uv; vd.uvs2 = uv2; vd.colors = c;
  const m = new BABYLON.Mesh(name, scene);
  vd.applyToMesh(m);
  m.hasVertexAlpha = false;
  return m;
}
const normalAt = (g, i) => [g.nrm[i * 3], g.nrm[i * 3 + 1], g.nrm[i * 3 + 2]];

// o as for fractalTree; colours: bark, and the two greens ("#rrggbb" or [r, g, b])
export function leafyTree(name, o, bark, green, green2) {
  const { segs, tips } = growTree(o), g = { pos: [], nrm: [], idx: [] }, col = [], way = [], kind = [];
  const B = rgb(bark), G = [rgb(green), rgb(green2)];
  for (const s of segs) {
    addBranch(g, s, Math.max(3, (o.sides || 6) - s.level * 2));
    for (let i = col.length; i < g.pos.length / 3; i++) { way.push(normalAt(g, i)); kind.push(0); col.push(B.map((x) => x * (1 - s.level * 0.08))); }
  }
  let seed = (o.seed || 1) + 977;
  const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const tall = o.tall || 0.8, mid = [0, o.trunk + (o.height - o.trunk) * 0.35, 0], H = o.height - o.trunk;
  // (o.sprays, on MEDIUM and HIGH: so many sprays of leaves round each clump,
  // flat pieces standing out every way, and a smaller, darker ball inside. Their
  // random numbers are their own, so the tree is the same shape)
  let seed2 = (o.seed || 1) + 5003;
  const Q = () => (seed2 = (seed2 * 16807) % 2147483647) / 2147483647;
  tips.forEach((t, k) => {
    // (a bit bigger than a plain ball would be: its edge is nibbled away, but not on phones)
    let r = o.leaf * (0.85 + R() * 0.3) * (LITE ? 1.02 : 1.24);
    const tone = 0.93 + R() * 0.14;
    if (o.sprays) {
      const away = norm(sub(t, mid));
      for (let n = 0; n < o.sprays; n++) {
        // (evenly round the ball, a little shaken)
        const y = 1 - (2 * (n + 0.5)) / o.sprays, a = n * 2.39996 + Q() * 0.9, q = Math.sqrt(1 - y * y), out = [q * Math.cos(a), y, q * Math.sin(a)];
        const c = [t[0] + out[0] * r * 0.62, t[1] + out[1] * r * 0.62 * tall, t[2] + out[2] * r * 0.62];
        // it lies across the way it stands out, tipped about a good deal
        const face = norm([out[0] + (Q() - 0.5) * 1.3, out[1] * 0.8 + 0.25 + (Q() - 0.5) * 1.1, out[2] + (Q() - 0.5) * 1.3]), [u, v] = frame(face);
        const size = r * (0.5 + Q() * 0.24), turn = Q() * TAU, at = g.pos.length / 3, sides = o.spraySides || 5;
        const put = (p, rag) => {
          const w = norm(sub(p, t)), far = Math.min(1, Math.hypot(p[0] / (o.width / 2), (p[1] - mid[1]) / (H * 0.6), p[2] / (o.width / 2)));
          const lit = (0.50 + 0.38 * far + 0.28 * (w[1] * 0.5 + 0.5)) * tone * (0.92 + Q() * 0.16);
          g.pos.push(...p); g.nrm.push(...norm(along(along(w, away, 0.6), face, 0.35)));
          way.push(face); kind.push(LEAVES + rag); col.push(G[(k + n) % 2].map((x) => x * lit));
        };
        put(along(c, face, size * 0.16), 0.3); // (cupped)
        for (let i = 0; i < sides; i++) {
          const b = turn + (i / sides) * TAU, d = size * (0.85 + Q() * 0.3);
          put(along(along(c, u, Math.cos(b) * d), v, Math.sin(b) * d), 0.86);
        }
        for (let i = 0; i < sides; i++) tri(g, at, at + 1 + i, at + 1 + ((i + 1) % sides), face);
      }
      r *= 0.74;
    }
    addClump(g, t, r, tall, mid, R);
    for (let i = col.length; i < g.pos.length / 3; i++) {
      const p = [0, 1, 2].map((j) => g.pos[i * 3 + j]), w = norm([(p[0] - t[0]) / r, (p[1] - t[1]) / (r * tall), (p[2] - t[2]) / r]);
      const out = Math.min(1, Math.hypot(p[0] / (o.width / 2), (p[1] - mid[1]) / (H * 0.6), p[2] / (o.width / 2)));
      const lit = (0.58 + 0.34 * out + 0.24 * (w[1] * 0.5 + 0.5)) * tone;
      way.push(w); kind.push(LEAVES); col.push(G[k % 2].map((x) => x * lit));
    }
  });
  return finish(name, g, col, way, kind);
}

// The same tree with every leaf burnt off (fire.js): its branches, black.
export function bareTree(name, o, bark) {
  const { segs } = growTree(o), g = { pos: [], nrm: [], idx: [] }, col = [], way = [], kind = [];
  const B = rgb(bark);
  for (const s of segs) {
    addBranch(g, s, Math.max(3, (o.sides || 6) - s.level * 2));
    for (let i = col.length; i < g.pos.length / 3; i++) { way.push(normalAt(g, i)); kind.push(0); col.push(B.map((x) => x * (1 + s.level * 0.25))); }
  }
  return finish(name, g, col, way, kind);
}
// ... and a pine: a tapering pole with the stubs of its boughs
export function barePine(name, o, bark) {
  let seed = o.seed || 1;
  const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const g = { pos: [], nrm: [], idx: [] }, B = rgb(bark), H = o.height;
  addBranch(g, { a: [0, 0, 0], b: [0, H * 0.94, 0], ra: o.girth / 2, rb: o.girth * 0.05 }, 5);
  for (let i = 0; i < 17; i++) {
    const f = i / 17, y = o.trunk + (H * 0.88 - o.trunk) * f, a = i * 2.4 + R(), l = (o.width / 2) * (1 - f * 0.85) * (0.45 + R() * 0.5);
    addBranch(g, { a: [0, y, 0], b: [Math.cos(a) * l, y - H * 0.02 * R(), Math.sin(a) * l], ra: o.girth * 0.13 * (1 - f * 0.6), rb: o.girth * 0.03 }, 3);
  }
  const n = g.pos.length / 3, all = Array.from({ length: n }, (_, i) => i);
  return finish(name, g, all.map(() => B), all.map((i) => normalAt(g, i)), all.map(() => 0));
}

// A pine: tiers of drooping boughs, each a many-pointed cone with a ragged hem,
// closed from below. o: seed, height, width, trunk (bare part), girth, tiers,
// sides, under (false: no undersides, for thousands seen from a distance)
export function pineTree(name, o, bark, green, green2) {
  let seed = o.seed || 1;
  const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const g = { pos: [], nrm: [], idx: [] }, col = [], way = [], kind = [];
  const B = rgb(bark), G = [rgb(green), rgb(green2)], { height, trunk, tiers, sides } = o;
  addBranch(g, { a: [0, 0, 0], b: [0, trunk + (height - trunk) * 0.3, 0], ra: o.girth / 2, rb: o.girth * 0.3 }, 5);
  for (let i = 0; i < g.pos.length / 3; i++) { way.push(normalAt(g, i)); kind.push(0); col.push(B); }
  const put = (p, n, k, c) => { g.pos.push(...p); g.nrm.push(...norm(n)); way.push(norm(n)); kind.push(k); col.push(c); return way.length - 1; };
  const step = (height - trunk) / tiers;
  for (let t = 0; t < tiers; t++) {
    const f = t / tiers, y = trunk + step * t, top = t === tiers - 1 ? height : y + step * 2.1, r = (o.width / 2) * (1 - f * 0.86) * (0.94 + R() * 0.12);
    const turn = R() * TAU, c = rgb(G[t % 2]).map((x) => x * (0.82 + 0.34 * f)), rim = [];
    for (let k = 0; k < sides; k++) {
      const a = turn + (k / sides) * TAU, far = r * (k % 2 ? 0.8 : 1.12) * (0.94 + R() * 0.12), low = y - step * (k % 2 ? -0.06 : 0.22);
      rim.push([Math.cos(a) * far, low, Math.sin(a) * far]);
    }
    const rise = r / (top - y);
    for (let k = 0; k < sides; k++) {
      const p = rim[k], q = rim[(k + 1) % sides], m = [p[0] + q[0], 0, p[2] + q[2]], l = Math.hypot(m[0], m[2]) || 1;
      const n = (v) => { const d = Math.hypot(v[0], v[2]) || 1; return [v[0] / d, rise, v[2] / d]; };
      const i = put([0, top, 0], [m[0] / l, rise, m[2] / l], NEEDLES, c.map((x) => x * 0.72)), j = put(p, n(p), NEEDLES + 0.85, c.map((x) => x * 1.2)), h = put(q, n(q), NEEDLES + 0.85, c.map((x) => x * 1.2));
      tri(g, i, j, h, [m[0] / l, 0.4, m[2] / l]);
      if (o.under === false) continue;
      const dark = c.map((x) => x * 0.5), u = put([0, y + step * 0.5, 0], [0, -1, 0], NEEDLES, dark), v = put(p, [p[0] / r * 0.3, -1, p[2] / r * 0.3], NEEDLES + 0.85, dark), w = put(q, [q[0] / r * 0.3, -1, q[2] / r * 0.3], NEEDLES + 0.85, dark);
      tri(g, u, v, w, [0, -1, 0]);
    }
  }
  return finish(name, g, col, way, kind);
}
