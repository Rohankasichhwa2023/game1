// isleFolk.js — the people of the Stormholm Isles' villages.
//
// Each villager is a little figure of instanced parts (tunic or long dress,
// belt, head, hair, beard or braid, arms and legs on pivots; a helmet and
// spear for guards, an axe for woodcutters, a rod for fishers), tinted per
// person with an instance colour — so the whole population is about a dozen
// draw calls. They live their day round their village (isles.js plans it):
//
//   villagers  walk between the doorways and the square, stop, look about,
//              and chat in pairs when they meet
//   workers    split logs at the woodpiles
//   fishers    go down the pier and fish off the end
//   guards     stand watch at the foot of the towers, pacing now and then
//
// Walk up to one on foot and they stop, turn to you and say something
// (updateFolk returns the line for main.js to show). Gunfire or an explosion
// close by sends them running. Only the villages near you are switched on,
// and only those move.
import { scene, C3 } from "./engine.js";
import { ISLE } from "./realm.js";
import { isleGround } from "./isleGen.js";

const MB = BABYLON.MeshBuilder;
let seed = 3307;
const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const rr = (a, b) => a + (b - a) * R();
const pick = (a) => a[Math.floor(R() * a.length)];
const C4 = (h, k = 1) => {
  const c = C3.FromHexString(h);
  return new BABYLON.Color4(c.r * k, c.g * k, c.b * k, 1);
};
const angDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

const TUNIC = ["#7a2f24", "#3d5a73", "#5b6b3a", "#8a7350", "#4a3b5c", "#6d6a66", "#9a5a2d", "#2f4a46"];
const PANTS = ["#3b3128", "#4b4035", "#2f3438", "#544637"];
const SKIN = ["#e8c0a0", "#d4a582", "#c38f6c", "#f0cdb0"];
const HAIR = ["#d9b26a", "#a8562a", "#4a3220", "#1f1813", "#cfcac0", "#e3cf96"];
const NAMES_M = ["Leif", "Halvard", "Ulf", "Eirik", "Torvald", "Knut", "Arne", "Sven", "Orm", "Gunnar", "Rolf", "Bjarne"];
const NAMES_F = ["Sigrid", "Ingrid", "Thyra", "Gudrun", "Solveig", "Ragnhild", "Hilda", "Yrsa", "Bodil", "Sæunn", "Tove", "Ase"];
const SAY = {
  villager: [
    "Hail, traveller! Welcome to {v}.",
    "A storm's coming — I can smell it on the wind.",
    "Have you climbed Jarnfell? The view's worth the cold.",
    "They say giants raised the Gate out of the sea.",
    "The hall is open to guests. Mind the mead.",
    "Careful on the cliffs past the fjord.",
    "Another grey day. Good weather for mending nets.",
    "You came through the mist? Few do.",
    "The ravens have been circling the peaks all morning.",
    "Skål, stranger!",
  ],
  guard: ["Keep the peace in {v}, stranger.", "No trouble here. Move along.", "I'm watching the sea, not you. Mostly."],
  fisher: ["Shh — you'll scare the fish.", "Herring are running. Good season.", "Mind the end of the pier, it's slippery."],
  worker: ["Winter's long out here. Every log counts.", "Mind the axe!", "Want to split a few? No? Thought not."],
};

let mat = null;
const T = {};
function templates(parent) {
  mat = new BABYLON.StandardMaterial("isleFolkM", scene);
  mat.diffuseColor = new C3(1, 1, 1);
  mat.specularColor = new C3(0.04, 0.04, 0.04);
  const src = (name, m) => {
    m.name = "isleFolk_" + name;
    m.material = mat;
    m.parent = parent;
    m.isPickable = false;
    m.registerInstancedBuffer("color", 4);
    m.instancedBuffers.color = new BABYLON.Color4(1, 1, 1, 1);
    m.setEnabled(false);
    T[name] = m;
  };
  const shift = (m, x, y, z) => {
    m.position.set(x, y, z);
    m.bakeCurrentTransformIntoVertices();
    return m;
  };
  src("leg", shift(MB.CreateBox("l", { width: 0.17, height: 0.88, depth: 0.2 }, scene), 0, -0.44, 0));
  src("arm", shift(MB.CreateBox("a", { width: 0.12, height: 0.64, depth: 0.13 }, scene), 0, -0.32, 0));
  src("tunic", shift(MB.CreateCylinder("t", { height: 0.72, diameterTop: 0.4, diameterBottom: 0.52, tessellation: 8 }, scene), 0, 1.24, 0));
  src("dress", shift(MB.CreateCylinder("d", { height: 1.28, diameterTop: 0.38, diameterBottom: 0.72, tessellation: 9 }, scene), 0, 0.96, 0));
  src("belt", shift(MB.CreateCylinder("b", { height: 0.08, diameter: 0.49, tessellation: 8 }, scene), 0, 1.0, 0));
  src("head", shift(MB.CreateSphere("h", { diameter: 0.25, segments: 6 }, scene), 0, 1.74, 0));
  src("hair", shift(MB.CreateSphere("hr", { diameter: 0.27, segments: 6, slice: 0.55 }, scene), 0, 1.76, -0.01));
  src("beard", shift(MB.CreateCylinder("bd", { height: 0.22, diameterTop: 0.2, diameterBottom: 0.04, tessellation: 6 }, scene), 0, 1.6, 0.08));
  src("braid", shift(MB.CreateCylinder("br", { height: 0.55, diameter: 0.07, tessellation: 5 }, scene), 0, 1.48, -0.13));
  src("helmet", shift(MB.CreateSphere("hm", { diameter: 0.29, segments: 6, slice: 0.5 }, scene), 0, 1.78, 0));
  {
    // a spear: shaft and point (held upright in the right hand)
    const s = shift(MB.CreateCylinder("sp", { height: 2.4, diameter: 0.045, tessellation: 5 }, scene), 0, 0.5, 0);
    const p = shift(MB.CreateCylinder("spp", { height: 0.3, diameterTop: 0, diameterBottom: 0.09, tessellation: 4 }, scene), 0, 1.85, 0);
    src("spear", BABYLON.Mesh.MergeMeshes([s, p], true, true));
    const h = shift(MB.CreateCylinder("ax", { height: 0.85, diameter: 0.05, tessellation: 5 }, scene), 0, -0.1, 0);
    const b = shift(MB.CreateBox("axb", { width: 0.05, height: 0.2, depth: 0.22 }, scene), 0, 0.26, 0.1);
    src("axe", BABYLON.Mesh.MergeMeshes([h, b], true, true));
    const r = shift(MB.CreateCylinder("rod", { height: 2.6, diameterTop: 0.015, diameterBottom: 0.04, tessellation: 4 }, scene), 0, 1.2, 0);
    src("rod", r);
  }
}
function inst(name, parent, col) {
  const m = T[name].createInstance(name);
  m.parent = parent;
  m.isPickable = false;
  m.instancedBuffers.color = col;
  return m;
}

// ---------------------------------------------------------------- making the people
const towns = [];
let built = false;
// towns: isles.js's plan.towns (local u, v: the square, the doors, the pier's end, the work spots, the towers, the houses)
export function buildFolk(planTowns, parent) {
  if (built) return;
  built = true;
  templates(parent);
  for (const t of planTowns) {
    const town = { t, root: new BABYLON.TransformNode("isleFolk_" + t.name, scene), folk: [], on: false };
    town.root.parent = parent;
    town.root.setEnabled(false);
    towns.push(town);
    const n = t.S.folk;
    const guards = Math.min(t.towers.length, t.S.main ? 4 : 1);
    const fishers = t.dockEnd ? (t.S.main ? 3 : 1) : 0;
    const workers = Math.min(t.work.filter((w) => !w.fish).length, t.S.main ? 3 : 2);
    for (let i = 0; i < n; i++) {
      const role = i < guards ? "guard" : i < guards + fishers ? "fisher" : i < guards + fishers + workers ? "worker" : "villager";
      town.folk.push(makePerson(town, role, i));
    }
  }
}
function makePerson(town, role, i) {
  const t = town.t;
  const woman = role === "villager" ? R() < 0.5 : role === "fisher" ? R() < 0.3 : role === "worker" ? R() < 0.2 : false;
  const root = new BABYLON.TransformNode("folk", scene);
  root.parent = town.root;
  const tunic = C4(pick(TUNIC), rr(0.8, 1.05)),
    pants = C4(pick(PANTS)),
    skin = C4(pick(SKIN)),
    hair = C4(pick(HAIR), rr(0.85, 1.05));
  inst(woman ? "dress" : "tunic", root, tunic);
  inst("belt", root, C4("#3a2a1c"));
  inst("head", root, skin);
  if (role === "guard") inst("helmet", root, C4("#8d9093"));
  else inst("hair", root, hair);
  if (!woman && R() < 0.75) inst("beard", root, hair);
  if (woman) inst("braid", root, hair);
  const hips = [-0.1, 0.1].map((x) => {
    const p = new BABYLON.TransformNode("hip", scene);
    p.parent = root;
    p.position.set(x, 0.9, 0);
    inst("leg", p, pants);
    return p;
  });
  const arms = [-0.26, 0.26].map((x) => {
    const p = new BABYLON.TransformNode("sh", scene);
    p.parent = root;
    p.position.set(x, 1.55, 0);
    inst("arm", p, tunic);
    return p;
  });
  // what they carry, in the right hand
  if (role === "guard") {
    const s = inst("spear", arms[1], C4("#6b5a44"));
    s.position.set(0, -0.6, 0.06);
  } else if (role === "worker") {
    const a = inst("axe", arms[1], C4("#5a4a38"));
    a.position.set(0, -0.62, 0.04);
  } else if (role === "fisher") {
    const r = inst("rod", arms[1], C4("#7a6448"));
    r.position.set(0, -0.6, 0.05);
    r.rotation.x = 1.0;
  }
  const scale = woman ? rr(0.92, 0.98) : rr(0.97, 1.08);
  root.scaling.setAll(scale);
  // where they start: somewhere round the square (guards at their tower, fishers on the pier)
  const p = {
    town,
    role,
    woman,
    name: pick(woman ? NAMES_F : NAMES_M),
    root,
    hips,
    arms,
    u: t.plaza.u + rr(-12, 12),
    v: t.plaza.v + rr(-12, 12),
    head: R() * 6.28,
    face: 0,
    speed: rr(1.1, 1.45),
    phase: R() * 6,
    state: "idle",
    timer: rr(1, 6),
    route: [],
    act: "stand",
    greeted: -1e9,
    stuck: 0,
    turn: R() < 0.5 ? 1 : -1,
    post: null,
  };
  if (role === "guard") {
    const [tu, tv] = t.towers[i % t.towers.length];
    p.post = { u: tu + 3, v: tv + 3, face: Math.atan2(tu - t.u, tv - t.v) };
  } else if (role === "fisher") p.post = { u: t.dockEnd.u, v: t.dockEnd.v, face: Math.atan2(t.dockDir.x, t.dockDir.z), viaDock: true };
  else if (role === "worker") {
    const w = t.work.filter((x) => !x.fish);
    const s = w[i % w.length];
    p.post = { u: s.u, v: s.v, face: s.face };
  }
  if (p.post && !p.post.viaDock) {
    p.u = p.post.u + rr(-2, 2);
    p.v = p.post.v + rr(-2, 2);
  }
  return p;
}

// ---------------------------------------------------------------- what they do
// somewhere to walk to next: a doorway, the square, or their post
function plan(p) {
  const t = p.town.t;
  p.route.length = 0;
  if (p.post && (p.role !== "guard" || R() < 0.7)) {
    if (p.post.viaDock) p.route.push({ u: t.plaza.u, v: t.plaza.v }, { u: t.dock.u, v: t.dock.v });
    p.route.push({ u: p.post.u, v: p.post.v, post: true });
    return;
  }
  if (p.role === "guard") {
    // a short pace about the tower
    p.route.push({ u: p.post.u + rr(-12, 12), v: p.post.v + rr(-12, 12) });
    return;
  }
  // villagers: through the square to a door, or out across it
  p.route.push({ u: t.plaza.u + rr(-10, 10), v: t.plaza.v + rr(-10, 10) });
  if (R() < 0.75 && t.doors.length) {
    const d = pick(t.doors);
    p.route.push({ u: d.u, v: d.v, door: true });
  }
}
// inside (or right up against) one of the village's houses?
function blocked(t, u, v) {
  for (const h of t.houses) {
    const du = u - h.u,
      dv = v - h.v;
    if (du * du + dv * dv > (h.len / 2 + 2) ** 2) continue;
    const c = Math.cos(h.yaw),
      s = Math.sin(h.yaw);
    const lx = du * c - dv * s,
      lz = du * s + dv * c;
    if (Math.abs(lx) < h.wid / 2 + 0.6 && Math.abs(lz) < h.len / 2 + 0.6) return true;
  }
  return false;
}
const yAt = (u, v) => {
  const g = isleGround(u, v);
  return g < 1.45 ? 1.45 : g; // (out over the water: on a pier deck)
};
let scareAt = null;
// gunfire / an explosion at world (x, z): the villagers within r run from it
export function folkScare(x, z, r) {
  scareAt = { x, z, r };
}
function step(p, dt, pl, t0) {
  const t = p.town.t;
  const wx = ISLE.x + p.u,
    wz = ISLE.z + p.v;
  const dpl = pl ? Math.hypot(pl.x - wx, pl.z - wz) : 1e9;
  if (scareAt && Math.hypot(scareAt.x - wx, scareAt.z - wz) < scareAt.r) {
    p.state = "flee";
    p.timer = rr(4, 7);
    p.from = { x: scareAt.x, z: scareAt.z };
  }
  let moving = false,
    sp = 0;
  if (p.state === "flee") {
    const a = Math.atan2(wx - p.from.x, wz - p.from.z);
    p.head += angDiff(a, p.head) * Math.min(1, dt * 6);
    sp = 4.2;
    moving = true;
    if ((p.timer -= dt) < 0) {
      p.state = "idle";
      p.timer = rr(2, 5);
      p.route.length = 0;
    }
  } else if (dpl < 3.2 && pl.onFoot) {
    // you've walked up: stop and turn to you
    p.state = "greet";
    p.head += angDiff(Math.atan2(pl.x - wx, pl.z - wz), p.head) * Math.min(1, dt * 4);
  } else if (p.state === "greet") {
    p.state = "idle";
    p.act = "stand";
    p.timer = rr(1, 3);
  } else if (p.state === "idle") {
    if ((p.timer -= dt) < 0) {
      if (!p.route.length) plan(p);
      p.state = "walk";
    }
  } else if (p.state === "walk") {
    const g = p.route[0];
    if (!g) {
      p.state = "idle";
      p.timer = rr(2, 6);
    } else {
      const du = g.u - p.u,
        dv = g.v - p.v,
        d = Math.hypot(du, dv);
      if (d < 0.8) {
        p.route.shift();
        p.stuck = 0;
        if (!p.route.length) {
          p.state = "idle";
          // at their post: stay a long while, doing their job
          if (g.post) {
            p.act = p.role === "worker" ? "chop" : p.role === "fisher" ? "fish" : "watch";
            p.timer = p.role === "guard" ? rr(20, 50) : rr(40, 120);
            p.face = p.post.face;
          } else {
            p.act = g.door ? "stand" : R() < 0.5 ? "look" : "stand";
            p.timer = g.door ? rr(3, 10) : rr(2, 8);
            p.face = p.head;
          }
        }
      } else {
        let a = Math.atan2(du, dv);
        // round the houses: if straight on is blocked, turn away until it isn't
        const ahead = (h) => blocked(t, p.u + Math.sin(h) * 1.2, p.v + Math.cos(h) * 1.2);
        if (ahead(a)) {
          let ok = false;
          for (const k of [0.5, 1, 1.5, 2]) {
            if (!ahead(a + k * p.turn)) {
              a += k * p.turn;
              ok = true;
              break;
            }
          }
          if (!ok) p.stuck += dt;
        }
        p.head += angDiff(a, p.head) * Math.min(1, dt * 5);
        sp = p.speed;
        moving = true;
        if (p.stuck > 3 || d > 600) {
          p.route.length = 0;
          p.stuck = 0;
          p.turn = -p.turn;
        }
      }
    }
  }
  if (p.state === "walk" || p.state === "flee") p.act = "walk";
  // move (never through a house, or into the sea off the end of a pier)
  if (moving) {
    const nu = p.u + Math.sin(p.head) * sp * dt,
      nv = p.v + Math.cos(p.head) * sp * dt;
    const wet = isleGround(nu, nv) < 1.2 && !(p.role === "fisher" && t.dock);
    if (!blocked(t, nu, nv) && !wet) {
      p.u = nu;
      p.v = nv;
    } else p.head += p.turn * dt * 2;
  }
  // keep out of your way
  if (dpl < 0.7 && pl) {
    const k = (0.7 - dpl) / (dpl || 1);
    p.u += (wx - pl.x) * k;
    p.v += (wz - pl.z) * k;
  }
  // pose
  const r = p.root;
  r.position.set(ISLE.x + p.u, yAt(p.u, p.v), ISLE.z + p.v);
  let yaw = p.head;
  if (p.state === "idle" && (p.act === "chop" || p.act === "fish" || p.act === "watch")) {
    p.head += angDiff(p.face, p.head) * Math.min(1, dt * 3);
    yaw = p.head;
  }
  r.rotation.y = yaw;
  const [hl, hr] = p.hips,
    [al, ar] = p.arms;
  if (moving) {
    p.phase += dt * sp * (sp > 3 ? 3.2 : 4.6);
    const sw = Math.sin(p.phase) * (sp > 3 ? 0.9 : 0.5);
    hl.rotation.x = sw;
    hr.rotation.x = -sw;
    al.rotation.x = -sw * 0.8;
    ar.rotation.x = p.role === "guard" ? -0.1 : sw * 0.8;
    al.rotation.z = ar.rotation.z = 0;
    if (p.state === "flee") al.rotation.x = ar.rotation.x = -2.6 + sw * 0.2; // (arms up, running)
    r.position.y += Math.abs(Math.cos(p.phase)) * 0.05;
  } else {
    hl.rotation.x += -hl.rotation.x * Math.min(1, dt * 8);
    hr.rotation.x += -hr.rotation.x * Math.min(1, dt * 8);
    const k = Math.min(1, dt * 6);
    let tl = 0,
      trx = 0,
      trz = 0;
    if (p.act === "chop") {
      // lift the axe, bring it down, again
      const c = (t0 * 1.1 + p.phase) % 1;
      trx = c < 0.6 ? -2.6 * (c / 0.6) : -2.6 + 2.9 * ((c - 0.6) / 0.4);
      tl = trx * 0.6;
    } else if (p.act === "fish") {
      trx = -0.9 + Math.sin(t0 * 0.7 + p.phase) * 0.05;
      tl = -0.5;
    } else if (p.state === "greet") {
      // a wave
      trx = -2.7;
      trz = 0.25 * Math.sin(t0 * 9);
    } else if (p.act === "look") {
      r.rotation.y = yaw + Math.sin(t0 * 0.6 + p.phase) * 0.7;
    } else if (p.role === "guard") trx = -0.15;
    al.rotation.x += (tl + Math.sin(t0 * 1.3 + p.phase) * 0.03 - al.rotation.x) * k;
    ar.rotation.x += (trx - ar.rotation.x) * k;
    ar.rotation.z += (trz - ar.rotation.z) * k;
  }
  // chatting: two idle villagers close together face each other and gesture
  if (p.state === "idle" && p.role === "villager" && p.act !== "look" && p.mate && p.mate.state === "idle") {
    const m = p.mate;
    p.head += angDiff(Math.atan2(m.u - p.u, m.v - p.v), p.head) * Math.min(1, dt * 3);
    r.rotation.y = p.head;
    al.rotation.x = -0.6 + Math.sin(t0 * 2.3 + p.phase) * 0.35;
  }
}
// pair up idle villagers standing near each other (every so often)
function findMates(town) {
  for (const p of town.folk) p.mate = null;
  const idle = town.folk.filter((p) => p.state === "idle" && p.role === "villager");
  for (let i = 0; i < idle.length; i++)
    for (let j = i + 1; j < idle.length; j++) {
      const a = idle[i],
        b = idle[j];
      if (!a.mate && !b.mate && Math.hypot(a.u - b.u, a.v - b.v) < 4) {
        a.mate = b;
        b.mate = a;
        a.timer = b.timer = Math.max(a.timer, b.timer, rr(6, 14));
      }
    }
}

// ---------------------------------------------------------------- per frame
let mateT = 0,
  t0 = 0,
  lastLine = -1e9;
// cam: the camera's world position; pl: { x, z, onFoot } (you), or null.
// → a line someone says to you (once in a while), or null
export function updateFolk(dt, cam, pl) {
  if (!built) return null;
  t0 += dt;
  let line = null;
  const now = performance.now();
  const matesDue = (mateT -= dt) < 0;
  if (matesDue) mateT = 1.5;
  for (const town of towns) {
    const t = town.t,
      d = Math.hypot(cam.x - (ISLE.x + t.u), cam.z - (ISLE.z + t.v)) - t.r;
    const on = d < 450 && cam.y < 700;
    if (on !== town.on) {
      town.on = on;
      town.root.setEnabled(on);
    }
    if (!on) continue;
    if (matesDue) findMates(town);
    for (const p of town.folk) {
      step(p, dt, pl, t0);
      // walked up to them: they say something (not too often)
      if (p.state === "greet" && now - p.greeted > 60000 && now - lastLine > 5000) {
        p.greeted = now;
        lastLine = now;
        line = { name: p.name, text: pick(SAY[p.role]).replace("{v}", t.name) };
      }
    }
  }
  scareAt = null;
  return line;
}
export const folkTowns = () => towns; // (for tests)
export function folkShown() {
  return towns.reduce((n, t) => n + (t.on ? t.folk.length : 0), 0);
}
