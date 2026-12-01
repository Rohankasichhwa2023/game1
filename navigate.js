// navigate.js — finding the way: the shortest route along the roads to where
// you're going, kept up to date as you move. (No drawing here: bigmap.js and
// the minimap draw the route, navhud.js the arrow and the marker.)
//
//   initRoads(edges)          once the road graph exists (roads.js)
//   roadWay(x0, z0, x1, z1)   the way by road from one point to another, or
//                             null if going straight there makes more sense
//   setDestination(d)         where to go: { x, z, label, track? }; null: nowhere
//                             (track: for something that moves, a function
//                             giving where it is now, or null once it's gone)
//   updateNavigation(dt, s)   every frame
//   nav                       the result (see below)
//
// With no destination of your own, it leads to the mission's objective.

// ---------------------------------------------------------------- the road graph
// Its own copy of the graph: every road with its stops — the junctions along it,
// in order: { s: how far along, n: the junction { x, z, id, links } }. A link
// { r, s0, s1, to } is the stretch of road r to the next junction. Usually a
// road only has a junction at each end, but some (Broadway) run straight across
// other streets: you can turn there, so those crossings are junctions too.
let edges = [],
  nodeCount = 0;
const AT_END = 3; // m: a crossing this close to a road's end is its end
let onLand = () => true;
// land(x, z): is that on land (not out at sea)?
export function initRoads(list, land) {
  if (land) onLand = land;
  const byNode = new Map();
  nodeCount = 0;
  const junction = (x, z) => ({ x, z, id: nodeCount++, links: [] });
  const nodeFor = (n) => {
    if (!byNode.has(n)) byNode.set(n, junction(n.x, n.z));
    return byNode.get(n);
  };
  edges = list.map((e) => ({
    e,
    x0: Math.min(...e.xs), x1: Math.max(...e.xs),
    z0: Math.min(...e.zs), z1: Math.max(...e.zs),
    // narrow lanes count as longer than they are, so it keeps to proper roads
    // (except the narrow bridges between the islands)
    cost: e.w < 8 && e.district !== "park" ? 1.3 : 1,
    stops: [{ s: 0, n: nodeFor(e.a) }, { s: e.len, n: nodeFor(e.b) }],
  }));
  for (let i = 0; i < edges.length; i++)
    for (let j = i + 1; j < edges.length; j++) {
      const p = edges[i],
        q = edges[j];
      if (p.x0 > q.x1 || q.x0 > p.x1 || p.z0 > q.z1 || q.z0 > p.z1) continue;
      for (const [sp, sq, x, z] of crossings(p, q)) {
        const endP = sp < AT_END ? p.stops[0] : p.e.len - sp < AT_END ? p.stops[p.stops.length - 1] : null,
          endQ = sq < AT_END ? q.stops[0] : q.e.len - sq < AT_END ? q.stops[q.stops.length - 1] : null;
        if (endP && endQ) continue; // (they meet at a proper junction)
        const n = endP ? endP.n : endQ ? endQ.n : junction(x, z);
        // (kept in order: the ends stay first and last)
        if (!endP) p.stops.splice(p.stops.findIndex((o) => o.s > sp), 0, { s: sp, n });
        if (!endQ) q.stops.splice(q.stops.findIndex((o) => o.s > sq), 0, { s: sq, n });
      }
    }
  for (const r of edges)
    for (let k = 1; k < r.stops.length; k++) {
      const a = r.stops[k - 1],
        b = r.stops[k];
      a.n.links.push({ r, s0: a.s, s1: b.s, to: b.n });
      b.n.links.push({ r, s0: b.s, s1: a.s, to: a.n });
    }
}
// Where roads p and q cross: [how far along p, how far along q, x, z] each time.
function crossings(p, q) {
  const out = [],
    { xs: px, zs: pz, cum: pc } = p.e,
    { xs: qx, zs: qz, cum: qc } = q.e;
  for (let i = 1; i < px.length; i++) {
    const ax = px[i - 1], az = pz[i - 1], bx = px[i] - ax, bz = pz[i] - az;
    if (Math.max(ax, px[i]) < q.x0 || Math.min(ax, px[i]) > q.x1 || Math.max(az, pz[i]) < q.z0 || Math.min(az, pz[i]) > q.z1) continue;
    for (let j = 1; j < qx.length; j++) {
      const cx = qx[j - 1], cz = qz[j - 1], dx = qx[j] - cx, dz = qz[j] - cz, den = bx * dz - bz * dx;
      if (!den) continue;
      const t = ((cx - ax) * dz - (cz - az) * dx) / den, u = ((cx - ax) * bz - (cz - az) * bx) / den;
      // (a crossing exactly on a point of a road counts once, not for both its halves)
      if (t < 0 || t >= 1 || u < 0 || u >= 1) continue;
      out.push([pc[i - 1] + t * (pc[i] - pc[i - 1]), qc[j - 1] + u * (qc[j] - qc[j - 1]), ax + bx * t, az + bz * t]);
    }
  }
  return out;
}

// The nearest point on any road: { r, s, x, z, d } (s: how far along it, d: how
// far away it is), or null.
export function nearestRoad(x, z) {
  let best = null,
    bd = Infinity;
  for (const r of edges) {
    const ox = Math.max(r.x0 - x, 0, x - r.x1),
      oz = Math.max(r.z0 - z, 0, z - r.z1);
    if (ox * ox + oz * oz >= bd) continue;
    const { xs, zs, cum } = r.e;
    for (let i = 1; i < xs.length; i++) {
      const dx = xs[i] - xs[i - 1],
        dz = zs[i] - zs[i - 1],
        t = Math.max(0, Math.min(1, ((x - xs[i - 1]) * dx + (z - zs[i - 1]) * dz) / (dx * dx + dz * dz || 1))),
        px = xs[i - 1] + dx * t,
        pz = zs[i - 1] + dz * t,
        d = (px - x) ** 2 + (pz - z) ** 2;
      if (d < bd) {
        bd = d;
        best = { r, s: cum[i - 1] + (cum[i] - cum[i - 1]) * t, x: px, z: pz, d: 0 };
      }
    }
  }
  if (best) best.d = Math.sqrt(bd);
  return best;
}

// Add the stretch of road e from s0 to s1 (either way round) to a list of points.
function addStretch(out, e, s0, s1) {
  const { xs, zs, cum } = e;
  const at = (s) => {
    let i = 1;
    while (i < cum.length - 1 && cum[i] < s) i++;
    const t = (s - cum[i - 1]) / (cum[i] - cum[i - 1] || 1);
    return [xs[i - 1] + (xs[i] - xs[i - 1]) * t, zs[i - 1] + (zs[i] - zs[i - 1]) * t];
  };
  const add = (p) => {
    const l = out[out.length - 1];
    if (!l || Math.hypot(l[0] - p[0], l[1] - p[1]) > 0.05) out.push(p);
  };
  add(at(s0));
  if (s1 >= s0) {
    for (let i = 0; i < cum.length; i++) if (cum[i] > s0 && cum[i] < s1) add([xs[i], zs[i]]);
  } else for (let i = cum.length - 1; i >= 0; i--) if (cum[i] < s0 && cum[i] > s1) add([xs[i], zs[i]]);
  add(at(s1));
}

// The shortest way by road (A*): { pts: [[x, z] ...], cum, len, from, to }, where
// pts runs along the roads, cum is the distance to each point, and from / to are
// the two ends as asked for (they can be a little way off the road).
export function findRoute(x0, z0, x1, z1) {
  const A = nearestRoad(x0, z0),
    B = nearestRoad(x1, z1);
  if (!A || !B) return null;
  // the junctions either side of each end
  const beside = ({ r, s }) => {
    let k = 1;
    while (k < r.stops.length - 1 && r.stops[k].s < s) k++;
    return [r.stops[k - 1], r.stops[k]];
  };
  const fromA = beside(A),
    toB = beside(B);
  const best = new Float64Array(nodeCount).fill(Infinity),
    came = new Array(nodeCount).fill(null), // how we got here: { link, prev } (or { s } from the start)
    done = new Uint8Array(nodeCount);
  // a binary heap of [estimate, node]
  const heap = [];
  const push = (f, n) => {
    let i = heap.push([f, n]) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (heap[p][0] <= heap[i][0]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  };
  const pop = () => {
    const top = heap[0],
      last = heap.pop();
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        let c = 2 * i + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[i][0] <= heap[c][0]) break;
        [heap[c], heap[i]] = [heap[i], heap[c]];
        i = c;
      }
    }
    return top;
  };
  const guess = (n) => Math.hypot(n.x - B.x, n.z - B.z);
  const reach = (n, cost, how) => {
    if (cost >= best[n.id]) return;
    best[n.id] = cost;
    came[n.id] = how;
    push(cost + guess(n), n);
  };
  // finishing: straight along the same stretch of road, or in from the junction
  // on either side
  let end = fromA[0] === toB[0] ? Math.abs(A.s - B.s) * A.r.cost : Infinity,
    last = null;
  for (const stop of fromA) reach(stop.n, Math.abs(stop.s - A.s) * A.r.cost, { s: stop.s });
  while (heap.length) {
    const [f, n] = pop();
    if (f >= end) break;
    if (done[n.id]) continue;
    done[n.id] = 1;
    for (const stop of toB) {
      const cost = best[n.id] + Math.abs(stop.s - B.s) * B.r.cost;
      if (stop.n === n && cost < end) {
        end = cost;
        last = stop;
      }
    }
    for (const link of n.links)
      if (!done[link.to.id]) reach(link.to, best[n.id] + Math.abs(link.s1 - link.s0) * link.r.cost, { link, prev: n });
  }
  if (end === Infinity) return null;

  const pts = [];
  if (!last) addStretch(pts, A.r.e, A.s, B.s);
  else {
    const links = [];
    let n = last.n;
    while (came[n.id].prev) {
      links.unshift(came[n.id].link);
      n = came[n.id].prev;
    }
    addStretch(pts, A.r.e, A.s, came[n.id].s);
    for (const { r, s0, s1 } of links) addStretch(pts, r.e, s0, s1);
    addStretch(pts, B.r.e, last.s, B.s);
  }
  const cum = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  return { pts, cum, len: cum[cum.length - 1], from: [x0, z0], to: [x1, z1], offStart: A.d, offEnd: B.d };
}

// The way by road, if that makes sense. It doesn't when an end is out at sea, or
// when it's further to walk to the road and from it than to go straight there.
// (On land an end can be well off the road, like the stupa up on its hill: it's
// the road as far as it goes, then straight on.)
export function roadWay(x0, z0, x1, z1) {
  const r = findRoute(x0, z0, x1, z1);
  if (!r || r.pts.length < 2 || r.offStart + r.offEnd > 0.8 * Math.hypot(x1 - x0, z1 - z0)) return null;
  const ok = (off, [x, z]) => off < 60 || (off < 900 && onLand(x, z));
  return ok(r.offStart, r.from) && ok(r.offEnd, r.to) ? r : null;
}

// ---------------------------------------------------------------- where we're going
export const nav = {
  dest: null, // where: { x, z, label }, yours or the mission's
  own: false, // you chose it (it's not the mission's)
  route: null, // the way by road from here (null: just head straight there)
  i: 0, // we're between points i and i + 1 of it ...
  x: 0, // ... here (the nearest point on it)
  z: 0,
  left: 0, // metres to go (along the route, or straight)
  ahead: null, // a point [x, z] a little further on: which way to head now
};
const ARRIVE = 14; // m: there
const OFF_ROUTE = 28; // m from the route: find a new one
const LOOK = 28; // m: how far ahead the arrow looks
let own = null,
  timer = 0,
  wait = 0,
  lastX = 0,
  lastZ = 0, // where we were when we last looked for a route ...
  lastTX = 0,
  lastTZ = 0, // ... and where it was to
  fresh = true;

export function setDestination(d) {
  own = d;
  fresh = true;
  if (!d) clear();
}
export const ownDestination = () => own;
function clear() {
  nav.dest = nav.route = nav.ahead = null;
  nav.own = false;
  nav.left = 0;
}

// s: { x, z, mission (its objective or null), straight (in a plane or a boat, up
// in the mountains ...: no roads) }. Returns "arrived" or "lost" (what we were
// following has gone) once, when that happens to your own destination.
export function updateNavigation(dt, s) {
  timer -= dt;
  wait -= dt;
  if (timer > 0 && !fresh) return null;
  timer = 0.2;
  if (own && own.track) {
    const at = own.track();
    if (!at) {
      setDestination(null);
      return "lost";
    }
    own.x = at.x;
    own.z = at.z;
  }
  const target = own || s.mission;
  if (!target) {
    if (nav.dest) clear();
    fresh = true;
    return null;
  }
  const direct = Math.hypot(target.x - s.x, target.z - s.z);
  if (own && direct < ARRIVE) {
    setDestination(null);
    return "arrived";
  }
  if (nav.own !== !!own) fresh = true;
  nav.dest = target;
  nav.own = !!own;
  if (s.straight || direct < 25) {
    nav.route = null;
    nav.left = direct;
    nav.ahead = [target.x, target.z];
    fresh = true; // (look again once we're back on the roads)
    return null;
  }

  // where are we along the route?
  let off = Infinity;
  if (nav.route) {
    const { pts } = nav.route;
    for (let i = 0; i < pts.length - 1; i++) {
      const [ax, az] = pts[i],
        dx = pts[i + 1][0] - ax,
        dz = pts[i + 1][1] - az,
        t = Math.max(0, Math.min(1, ((s.x - ax) * dx + (s.z - az) * dz) / (dx * dx + dz * dz || 1))),
        d = Math.hypot(ax + dx * t - s.x, az + dz * t - s.z);
      if (d < off) {
        off = d;
        nav.i = i;
        nav.x = ax + dx * t;
        nav.z = az + dz * t;
      }
    }
  }
  // a new one: new destination, it has moved, or we've left the route (looked
  // for at most about once a second, and only once we've moved a bit)
  const moved = Math.hypot(s.x - lastX, s.z - lastZ) > 12,
    gone = Math.hypot(target.x - lastTX, target.z - lastTZ) > 15;
  if (fresh || (wait <= 0 && (gone || (moved && off > OFF_ROUTE)))) {
    fresh = false;
    lastX = s.x;
    lastZ = s.z;
    lastTX = target.x;
    lastTZ = target.z;
    nav.route = roadWay(s.x, s.z, target.x, target.z);
    wait = nav.route ? 0.8 : 2;
    if (nav.route) {
      nav.i = 0;
      [nav.x, nav.z] = nav.route.pts[0];
      off = nav.route.offStart;
    }
  }
  const r = nav.route;
  if (!r || direct < off) {
    // (no route, or we're closer to the place itself than to the road)
    nav.route = null;
    nav.left = direct;
    nav.ahead = [target.x, target.z];
    return null;
  }
  const along = r.cum[nav.i] + Math.hypot(nav.x - r.pts[nav.i][0], nav.z - r.pts[nav.i][1]);
  nav.left = off + (r.len - along) + r.offEnd;
  // the point LOOK metres further on (or the destination itself, near the end)
  if (r.len - along < LOOK) nav.ahead = [target.x, target.z];
  else {
    let k = nav.i + 1;
    while (k < r.pts.length - 1 && r.cum[k] < along + LOOK) k++;
    const t = (along + LOOK - r.cum[k - 1]) / (r.cum[k] - r.cum[k - 1] || 1);
    nav.ahead = [r.pts[k - 1][0] + (r.pts[k][0] - r.pts[k - 1][0]) * t, r.pts[k - 1][1] + (r.pts[k][1] - r.pts[k - 1][1]) * t];
  }
  return null;
}

// "340 m", "1.2 km"
export const fmtDist = (m) => (m < 995 ? `${Math.max(0, Math.round(m / (m < 100 ? 5 : 10)) * (m < 100 ? 5 : 10))} m` : `${(m / 1000).toFixed(1)} km`);
