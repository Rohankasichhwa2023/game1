// nightlife.js — the city after dark.
//
// When night falls the city changes:
//   • street races: three race meets, each under a neon arch across a road
//     with a crowd and a searchlight. Stop at the start line in a car or on a
//     bike and three racers line up beside you: a countdown, then a run of
//     neon checkpoints through the streets. Prize money for the podium.
//   • rooftop parties: three roofs with a neon sign over the street, string
//     lights, a DJ, a crowd dancing and music you can hear from the street —
//     and two searchlights sweeping the sky over each, so you can find them
//     from across the city. Find one for a cash bonus (once a night each).
//   • neon tags: glowing gems hidden up on the rooftops, only out at night.
//     Each pays out (kept between visits); find them all for a bonus.
// By day the venues are shut and the tags are gone.
import { spawnOnRoad, dropTraffic, templatesOf } from "./vehicles.js";
import { edges, pathAt, WORLD, inAirport } from "./roads.js";
import { spawnGoon, removeGoon } from "./people.js";
import { scene, terrainH, clamp, angDiff, query, pointIn, hex, canvasTex, seaAt, glow } from "./engine.js";
import { roadDrive, driver, addCash, fromLocal } from "./events.js";

// hooks from main.js: pos, vehicle(), spec(vehicle), night(), busy() → why
// you can't race now (or ""), eventOn() (an events.js event is running),
// away() (indoors / another world), camDir(), toast(html, ms), sound(name)
let H = {};
export function initNight(hooks) {
  H = hooks;
  makeMaterials();
  placeVenues();
  buildHud();
}
const MB = BABYLON.MeshBuilder, V3 = BABYLON.Vector3, TN = BABYLON.TransformNode;
const me = () => H.pos;
const dist2 = (x, z) => Math.hypot(x - me().x, z - me().z);
function inView(x, z) {
  const cd = H.camDir();
  const dx = x - me().x, dz = z - me().z, d = Math.hypot(dx, dz) || 1;
  return (dx * cd.x + dz * cd.z) / d > 0.25;
}
// where the venues and tags go: the same every visit (their own seed, so the
// world's random numbers aren't disturbed)
let seed = 913377;
const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ---------------------------------------------------------------- materials
let beamTex = null, checkTex = null, darkM = null;
const glowMats = new Map();
function neonMat(col, k = 1) {
  const key = col + k;
  if (glowMats.has(key)) return glowMats.get(key);
  const m = new BABYLON.StandardMaterial("neon" + key, scene);
  m.disableLighting = true;
  m.emissiveColor = hex(col).scale(k);
  m.fogEnabled = false;
  glowMats.set(key, m);
  return m;
}
function makeMaterials() {
  // a searchlight: bright at its foot, fading up the beam
  beamTex = canvasTex(
    "nlBeam",
    64,
    (ctx, W, Hh) => {
      ctx.clearRect(0, 0, W, Hh);
      const g = ctx.createLinearGradient(0, Hh, 0, 0);
      g.addColorStop(0, "rgba(255,255,255,0.55)");
      g.addColorStop(0.25, "rgba(255,255,255,0.22)");
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, W, Hh);
    },
    false,
    256,
  );
  beamTex.hasAlpha = true;
  beamTex.wrapU = beamTex.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
  checkTex = canvasTex(
    "nlCheck",
    256,
    (ctx, W, Hh) => {
      const n = 16, s = W / n;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < 2; j++) {
          ctx.fillStyle = (i + j) % 2 ? "#111" : "#f4f4f4";
          ctx.fillRect(i * s, j * (Hh / 2), s, Hh / 2);
        }
    },
    true,
    32,
  );
  darkM = new BABYLON.StandardMaterial("nlDark", scene);
  darkM.diffuseColor = hex("#1a1b20");
  darkM.specularColor = new BABYLON.Color3(0.15, 0.15, 0.15);
}
// a dance floor's tiles (one each: the beat turns its brightness up and down)
function makeFloorTex(name) {
  return canvasTex(
    "nlFloor" + name,
    256,
    (ctx, W) => {
      const n = 6, s = W / n, cols = ["#ff2fd0", "#2ff3ff", "#7a3bff", "#ffcf2f", "#39ff7a", "#ff4d6d"];
      for (let i = 0; i < n; i++)
        for (let j = 0; j < n; j++) {
          ctx.fillStyle = cols[(i * 2 + j * 3) % cols.length];
          ctx.fillRect(i * s + 2, j * s + 2, s - 4, s - 4);
          ctx.fillStyle = "rgba(0,0,0,0.5)";
          ctx.fillRect(i * s + s * 0.15, j * s + s * 0.15, s * 0.7, s * 0.7);
        }
    },
    true,
  );
}
function beamMat(col) {
  const m = new BABYLON.StandardMaterial("nlBeamM" + col, scene);
  m.disableLighting = true;
  // (the colour, its fade from the texture's alpha: an emissive texture
  // would add to the colour and wash it out white)
  m.opacityTexture = beamTex;
  m.emissiveColor = hex(col);
  m.alphaMode = BABYLON.Engine.ALPHA_ADD;
  m.disableDepthWrite = true;
  m.backFaceCulling = false;
  m.fogEnabled = false;
  return m;
}
// glowing words: a tube of colour round the edge, white-hot letters
function neonSign(name, text, col, w, h) {
  const tex = canvasTex(
    "nlSign" + name,
    1024,
    (ctx, W, Hh) => {
      ctx.clearRect(0, 0, W, Hh);
      ctx.lineJoin = "round";
      ctx.shadowColor = col;
      ctx.shadowBlur = 26;
      ctx.strokeStyle = col;
      ctx.lineWidth = 9;
      const r = 34, x0 = 18, y0 = 18, x1 = W - 18, y1 = Hh - 18;
      ctx.beginPath();
      ctx.moveTo(x0 + r, y0);
      ctx.arcTo(x1, y0, x1, y1, r);
      ctx.arcTo(x1, y1, x0, y1, r);
      ctx.arcTo(x0, y1, x0, y0, r);
      ctx.arcTo(x0, y0, x1, y0, r);
      ctx.closePath();
      ctx.stroke();
      let fs = Hh * 0.56;
      ctx.font = `900 ${fs}px system-ui, sans-serif`;
      while (ctx.measureText(text).width > W * 0.86 && fs > 20) ctx.font = `900 ${(fs -= 4)}px system-ui, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 12;
      ctx.strokeText(text, W / 2, Hh / 2 + 4);
      ctx.shadowBlur = 14;
      ctx.fillStyle = "#fff8fc";
      ctx.fillText(text, W / 2, Hh / 2 + 4);
    },
    true,
    256,
  );
  tex.hasAlpha = true;
  const m = new BABYLON.StandardMaterial("nlSignM" + name, scene);
  m.disableLighting = true;
  m.emissiveTexture = tex;
  m.opacityTexture = tex;
  m.fogEnabled = false;
  m.backFaceCulling = true;
  const root = new TN("nlSign" + name, scene);
  // the letters on both faces (a plane shows from its -z side; the second is
  // turned round), a dark panel between
  for (const ry of [0, Math.PI]) {
    const p = MB.CreatePlane("nlSignP", { width: w, height: h }, scene);
    p.material = m;
    p.rotation.y = ry;
    p.position.z = ry ? 0.06 : -0.06;
    p.parent = root;
    p.isPickable = false;
    glow.addIncludedOnlyMesh(p);
  }
  const back = MB.CreateBox("nlSignB", { width: w * 0.98, height: h * 0.92, depth: 0.08 }, scene);
  back.material = darkM;
  back.parent = root;
  back.isPickable = false;
  return root;
}
function box(name, w, h, d, mat, parent, x, y, z, doGlow = false) {
  const b = MB.CreateBox(name, { width: w, height: h, depth: d }, scene);
  b.material = mat;
  b.parent = parent;
  b.position.set(x, y, z);
  b.isPickable = false;
  if (doGlow) glow.addIncludedOnlyMesh(b);
  return b;
}
// a searchlight on its pivot: sways round the sky
function searchlight(col, parent, x, y, z) {
  const pv = new TN("nlBeamPivot", scene);
  pv.parent = parent;
  pv.position.set(x, y, z);
  const c = MB.CreateCylinder("nlBeam", { height: 260, diameterTop: 22, diameterBottom: 1, tessellation: 14, cap: BABYLON.Mesh.NO_CAP }, scene);
  c.material = beamMat(col);
  c.parent = pv;
  c.position.y = 130;
  c.isPickable = false;
  return { pv, ph: R() * 6.28, sp: 0.25 + R() * 0.2 };
}

// ---------------------------------------------------------------- where everything is
const venues = []; // races and parties
const tags = [];
const RACES = [
  { name: "REDLINE", col: "#ff2fd0" },
  { name: "NITRO ALLEY", col: "#2ff3ff" },
  { name: "MIDNIGHT RUN", col: "#ffb52f" },
];
const PARTIES = [
  { name: "AFTERGLOW", col: "#b46bff" },
  { name: "SKYLINE", col: "#39ff7a" },
  { name: "NEON HEIGHTS", col: "#ff4d6d" },
];
const TAG_COLS = ["#ff2fd0", "#2ff3ff", "#ffcf2f", "#39ff7a", "#b46bff", "#ff6a3d"];
const farFrom = (x, z, list, d) => list.every((o) => Math.hypot(o.x - x, o.z - z) > d);
function placeVenues() {
  // races: a long, wide, straight-ish stretch of road
  const cands = edges.filter((e) => e.w >= 9 && e.len >= 90 && e.kind !== "airport" && e.kind !== "roundabout");
  for (let i = cands.length - 1; i > 0; i--) {
    const j = Math.floor(R() * (i + 1));
    [cands[i], cands[j]] = [cands[j], cands[i]];
  }
  const Q = { x: 0, z: 0, tx: 0, tz: 1 }, Q2 = { x: 0, z: 0, tx: 0, tz: 1 };
  for (const e of cands) {
    if (venues.length >= RACES.length) break;
    const s = e.len / 2;
    pathAt(e, s, Q);
    if (inAirport(Q.x, Q.z) || seaAt(Q.x, Q.z) || !farFrom(Q.x, Q.z, venues, 520)) continue;
    pathAt(e, s - 30, Q2);
    const h0 = Math.atan2(Q2.tx, Q2.tz);
    pathAt(e, s + 30, Q2);
    if (Math.abs(angDiff(Math.atan2(Q2.tx, Q2.tz), h0)) > 0.12) continue;
    pathAt(e, s, Q);
    // (somewhere a race can go: a long run of road either way from the line)
    const runs = (dir) => [0, 1, 2, 3].some(() => makeRoute(e, s, dir, 1600, R).total >= 1350);
    if (!runs(1) || !runs(-1)) continue;
    venues.push(makeRaceVenue(RACES[venues.length], e, s, Q));
  }
  // parties: big flat roofs, nothing on top of them
  // (well apart from each other; a little less so from the race meets)
  const apart = (x, z) => farFrom(x, z, venues.filter((v) => v.type === "party"), 340) && farFrom(x, z, venues, 200);
  for (let i = 0; i < 30000 && venues.length < RACES.length + PARTIES.length; i++) {
    const x = WORLD.x0 + R() * (WORLD.x1 - WORLD.x0), z = WORLD.z0 + R() * (WORLD.z1 - WORLD.z0);
    if (!apart(x, z)) continue;
    const roof = roofAt(x, z, 16, 90, 16, 9);
    if (roof && apart(roof.cx, roof.cz)) venues.push(makePartyVenue(PARTIES[venues.length - RACES.length], roof));
  }
  // the neon tags: on roofs all over, spread out
  for (let i = 0; i < 20000 && tags.length < 24; i++) {
    const x = WORLD.x0 + R() * (WORLD.x1 - WORLD.x0), z = WORLD.z0 + R() * (WORLD.z1 - WORLD.z0);
    if (!farFrom(x, z, tags, 130) || !farFrom(x, z, venues, 70)) continue;
    const roof = roofAt(x, z, 7, 120, 5, 1.5);
    if (roof && farFrom(roof.cx, roof.cz, tags, 130)) tags.push(makeTag(tags.length, roof));
  }
  loadTags();
}
// the roof over (x, z), if it's a flat one minH..maxH up, at least minW across,
// with nothing standing on it within clearR of its middle
function roofAt(x, z, minH, maxH, minW, clearR) {
  for (const s of query(x - 1, x + 1, z - 1, z + 1).slice()) {
    if (s.vehicle || s.off || !pointIn(s, x, s.maxY - 0.05, z, 0)) continue;
    const w = s.lx1 - s.lx0, d = s.lz1 - s.lz0;
    if (w < minW || d < minW || w > 110 || d > 110) continue;
    const lcx = (s.lx0 + s.lx1) / 2, lcz = (s.lz0 + s.lz1) / 2;
    const [cx, cz] = fromLocal(s, lcx, lcz);
    const g = terrainH(cx, cz), h = s.maxY - g;
    if (h < minH || h > maxH || s.minY > g + 3 || seaAt(cx, cz) || inAirport(cx, cz)) continue;
    // the top of the building, not a ledge: nothing higher right over it
    let clear = true;
    const pts = [[0, 0], [clearR, 0], [-clearR, 0], [0, clearR], [0, -clearR], [clearR * 0.7, clearR * 0.7], [-clearR * 0.7, -clearR * 0.7], [clearR * 0.7, -clearR * 0.7], [-clearR * 0.7, clearR * 0.7]];
    for (const [ox, oz] of pts) {
      const [px, pz] = fromLocal(s, lcx + ox, lcz + oz);
      if (!pointIn(s, px, s.maxY - 0.05, pz, 0)) clear = false;
      for (const o of query(px - 0.5, px + 0.5, pz - 0.5, pz + 0.5))
        if (o !== s && !o.vehicle && o.maxY > s.maxY + 0.15 && o.minY < s.maxY + 4 && pointIn(o, px, s.maxY + 1, pz, 0.6)) clear = false;
      if (!clear) break;
    }
    if (!clear) continue;
    const r = s.rot;
    return { s, cx, cz, y: s.maxY, g, h, w, d, yaw: r ? Math.atan2(r.s, r.c) : 0 };
  }
  return null;
}

// ---- a race meet: the arch over the road, the start box, a searchlight
function makeRaceVenue(info, e, s, Q) {
  const g = terrainH(Q.x, Q.z), w = e.w, half = w / 2 + 0.8;
  const root = new TN("nlRace" + info.name, scene);
  root.position.set(Q.x, g, Q.z);
  root.rotation.y = Math.atan2(Q.tx, Q.tz);
  const nm = neonMat(info.col), dm = darkM;
  for (const sx of [-1, 1]) {
    box("nlPillar", 0.55, 7.4, 0.55, dm, root, sx * half, 3.7, 0);
    box("nlTube", 0.1, 7, 0.1, nm, root, sx * (half - 0.33), 3.6, -0.3, true);
    box("nlTube", 0.1, 7, 0.1, nm, root, sx * (half - 0.33), 3.6, 0.3, true);
  }
  box("nlBar", half * 2 + 0.5, 0.4, 0.5, dm, root, 0, 7.3, 0);
  const sign = neonSign(info.name.replace(/ /g, ""), info.name, info.col, Math.min(half * 2 - 1, 13), Math.min(half * 2 - 1, 13) / 4);
  sign.parent = root;
  sign.position.set(0, 7.3 + Math.min(half * 2 - 1, 13) / 8 + 0.3, 0);
  // the start line, checkered, and the start box in neon on the road
  const line = MB.CreateGround("nlLine", { width: w, height: 1.2 }, scene);
  const lm = new BABYLON.StandardMaterial("nlLineM", scene);
  lm.diffuseTexture = checkTex;
  lm.emissiveTexture = checkTex;
  lm.emissiveColor = new BABYLON.Color3(0.35, 0.35, 0.35);
  lm.zOffset = -2;
  line.material = lm;
  line.parent = root;
  line.position.y = 0.04;
  line.isPickable = false;
  for (const sx of [-1, 1]) box("nlBoxEdge", 0.14, 0.03, 12, nm, root, sx * (w / 2 - 0.4), 0.05, 0, true);
  for (const sz of [-6, 6]) box("nlBoxEdge", w - 0.8, 0.03, 0.14, nm, root, 0, 0.05, sz, true);
  const beams = [searchlight(info.col, root, half + 1.5, 0.2, 0)];
  root.setEnabled(false);
  return { type: "race", name: info.name, col: info.col, e, s, x: Q.x, z: Q.z, y: g, tx: Q.tx, tz: Q.tz, w, root, beams, crowd: [], cool: 0 };
}

// ---- a rooftop party: the sign and searchlights (always there at night),
// the rest built when you come near
function makePartyVenue(info, roof) {
  const root = new TN("nlParty" + info.name, scene);
  root.position.set(roof.cx, roof.y, roof.cz);
  root.rotation.y = roof.yaw;
  // the sign: along the side of the roof nearest a road, facing out over it
  let best = null;
  for (const [lx, lz, ax, az] of [
    [roof.w / 2, 0, 1, 0],
    [-roof.w / 2, 0, -1, 0],
    [0, roof.d / 2, 0, 1],
    [0, -roof.d / 2, 0, -1],
  ]) {
    const wx = roof.cx + (lx + ax * 8) * Math.cos(roof.yaw) + (lz + az * 8) * Math.sin(roof.yaw);
    const wz = roof.cz - (lx + ax * 8) * Math.sin(roof.yaw) + (lz + az * 8) * Math.cos(roof.yaw);
    let rd = Infinity;
    for (const e of edges) {
      if (Math.abs(e.xs[0] - wx) > 400 || Math.abs(e.zs[0] - wz) > 400) continue;
      for (let i = 0; i < e.xs.length; i += 2) rd = Math.min(rd, Math.hypot(e.xs[i] - wx, e.zs[i] - wz));
    }
    if (!best || rd < best.rd) best = { lx, lz, ax, az, rd, span: ax ? roof.d : roof.w };
  }
  const sw = Math.min(best.span * 0.8, 15), sh = sw / 4;
  const sign = neonSign(info.name.replace(/ /g, ""), info.name, info.col, sw, sh);
  sign.parent = root;
  sign.position.set(best.lx - best.ax * 0.6, sh / 2 + 1.4, best.lz - best.az * 0.6);
  sign.rotation.y = Math.atan2(-best.ax, -best.az);
  for (const k of [-0.42, 0.42]) {
    const px = best.lx - best.ax * 0.6 + (best.ax ? 0 : sw * k), pz = best.lz - best.az * 0.6 + (best.az ? 0 : sw * k);
    box("nlSignPost", 0.16, 1.5, 0.16, darkM, root, px, 0.75, pz);
  }
  const bx = roof.w / 2 - 1.2, bz = roof.d / 2 - 1.2;
  const beams = [searchlight(info.col, root, -bx, 0.3, -bz), searchlight("#ffffff", root, bx, 0.3, bz)];
  root.setEnabled(false);
  return { type: "party", name: info.name, col: info.col, roof, x: roof.cx, z: roof.cz, y: roof.y, root, beams, built: null, visited: false, crowd: [] };
}

// ---- a neon tag: a spinning gem with a short beam over it
let tagMesh = null;
function makeTag(id, roof) {
  if (!tagMesh) {
    tagMesh = MB.CreatePolyhedron("nlTag", { type: 1, size: 0.42 }, scene);
    tagMesh.scaling.y = 1.5;
    tagMesh.isPickable = false;
    tagMesh.setEnabled(false);
  }
  const col = TAG_COLS[id % TAG_COLS.length];
  const m = tagMesh.clone("nlTag" + id);
  m.material = neonMat(col, 1.2);
  glow.addIncludedOnlyMesh(m);
  m.position.set(roof.cx, roof.y + 1.3, roof.cz);
  const beam = MB.CreateCylinder("nlTagBeam", { height: 16, diameterTop: 2.4, diameterBottom: 0.3, tessellation: 10, cap: BABYLON.Mesh.NO_CAP }, scene);
  beam.material = beamMat(col);
  beam.position.set(roof.cx, roof.y + 8, roof.cz);
  beam.isPickable = false;
  m.setEnabled(false);
  beam.setEnabled(false);
  return { id, x: roof.cx, z: roof.cz, y: roof.y, m, beam, got: false, ph: id * 1.7 };
}
const TAGS_KEY = "cityNeonTags";
function loadTags() {
  let got = [];
  try {
    got = JSON.parse(localStorage.getItem(TAGS_KEY) || "[]");
  } catch {}
  for (const t of tags) t.got = got.includes(t.id);
}
function saveTags() {
  try {
    localStorage.setItem(TAGS_KEY, JSON.stringify(tags.filter((t) => t.got).map((t) => t.id)));
  } catch {}
}

// ---------------------------------------------------------------- per frame
let wasNight = null, shown = false, clock = 0;
export function updateNight(dt) {
  clock += dt;
  const away = H.away(), night = H.night();
  // the venues and tags show at night, in the city
  const show = night && !away;
  if (show !== shown) {
    shown = show;
    for (const v of venues) v.root.setEnabled(show);
    for (const t of tags) {
      t.m.setEnabled(show && !t.got);
      t.beam.setEnabled(show && !t.got);
    }
  }
  if (wasNight !== null && night !== wasNight && !away) {
    if (night)
      H.toast("NIGHT FALLS<small>Street races and rooftop parties are on: follow the searchlights. Neon tags are out on the rooftops.</small>", 5200);
    else for (const v of venues) v.visited = false; // (a new night, new parties)
  }
  wasNight = night;
  if (race) updateRace(dt);
  if (!show) {
    for (const v of venues) {
      if (v.built) clearParty(v);
      if (v.crowd.length) clearCrowd(v);
    }
    nearRace = null;
    updateHud(dt);
    return;
  }
  // searchlights sweep
  for (const v of venues)
    for (const b of v.beams) {
      const k = clock * b.sp + b.ph;
      b.pv.rotation.x = Math.sin(k) * 0.38;
      b.pv.rotation.z = Math.cos(k * 0.8) * 0.38;
    }
  // tags spin; picked up when you touch one
  const p = me();
  for (const t of tags) {
    if (t.got) continue;
    if (Math.abs(t.x - p.x) > 120 || Math.abs(t.z - p.z) > 120) continue;
    t.m.rotation.y = clock * 2 + t.ph;
    t.m.position.y = t.y + 1.3 + Math.sin(clock * 2.4 + t.ph) * 0.18;
    if (Math.hypot(t.x - p.x, t.z - p.z) < 2.1 && Math.abs(p.y - (t.y + 0.4)) < 2.4) collectTag(t);
  }
  // parties and race meets: built near, cleared away from
  nearRace = null;
  for (const v of venues) {
    const d = dist2(v.x, v.z);
    if (v.type === "party") {
      if (!v.built && d < 230) buildParty(v);
      else if (v.built && d > 300) clearParty(v);
      if (v.built) updateParty(v, dt, d);
    } else {
      v.cool = Math.max(0, v.cool - dt);
      if (!v.crowd.length && d < 200) buildCrowd(v);
      else if (v.crowd.length && d > 260) clearCrowd(v);
      if (!race && d < 70) nearRace = v;
    }
  }
  if (nearRace) startCheck(nearRace, dt);
  else holdT = 0;
  updateHud(dt);
}

function collectTag(t) {
  t.got = true;
  t.m.setEnabled(false);
  t.beam.setEnabled(false);
  saveTags();
  const n = tags.filter((q) => q.got).length;
  addCash(75);
  H.sound("tag");
  if (n === tags.length) {
    addCash(1000);
    H.toast(`EVERY NEON TAG!<small>All ${n} found · +$75 and a $1,000 bonus</small>`, 4200);
  } else H.toast(`NEON TAG ${n}/${tags.length}<small>+$75</small>`, 1800);
}

// ---------------------------------------------------------------- people (party crowd, race crowd)
const LOOKS = [
  { shirt: "#ff2fd0", sleeve: "#ff2fd0", skin: "#e0b08c", hair: "#1a1a1a", pants: "#1d1f2a", build: 0.95 },
  { shirt: "#1b1b1f", sleeve: "#1b1b1f", skin: "#8d5a3c", hair: "#111111", pants: "#2c3e7a", build: 1.05 },
  { shirt: "#2ff3ff", sleeve: "#2ff3ff", skin: "#c08462", hair: "#3a2414", pants: "#222222", build: 1.0 },
  { shirt: "#f4f4f4", sleeve: "#f4f4f4", skin: "#e8c4a0", hair: "#d8b25a", pants: "#3a2a4a", build: 0.95 },
  { shirt: "#ffcf2f", sleeve: "#1b1b1f", skin: "#6b4430", hair: "#0d0d0d", pants: "#1b1b1f", build: 1.0 },
  { shirt: "#7a3bff", sleeve: "#7a3bff", skin: "#d9a17a", hair: "#7a2a1a", pants: "#202020", build: 0.9 },
];
let lookN = 0;
function guest(x, z, y, heading, style) {
  const n = lookN++ % LOOKS.length;
  const p = spawnGoon(x, z, { key: "nlGuest" + n, look: LOOKS[n], heading });
  p.gun.setEnabled(false);
  p.eventPed = true; // (fists and bullets pass them by: main.js asks events.js)
  p.yOff = y;
  p.state = "dance";
  p.danceStyle = style;
  p.beatOff = 0;
  p.speed = 0;
  p.heading = heading;
  return p;
}
function buildCrowd(v) {
  // along both kerbs by the arch, facing the road: cheering
  const nx = v.tz, nz = -v.tx;
  for (let i = 0; i < 7; i++) {
    const side = i % 2 ? 1 : -1, f = -7 + i * 2.3 + R() * 0.8, off = v.w / 2 + 1.8 + R() * 1.2;
    const x = v.x + v.tx * f + nx * off * side, z = v.z + v.tz * f + nz * off * side;
    v.crowd.push(guest(x, z, undefined, Math.atan2(-nx * side, -nz * side), i % 3 === 2 ? 0 : 1));
  }
}
function clearCrowd(v) {
  for (const p of v.crowd) removeGoon(p);
  v.crowd.length = 0;
}

// ---------------------------------------------------------------- a rooftop party
function buildParty(v) {
  const r = v.roof, root = v.root;
  const fw = Math.min(r.w - 4, 10), fd = Math.min(r.d - 7, 9);
  const B = { meshes: [], guests: [], fw, fd, flash: 0 };
  // the dance floor, lit from under
  const fl = MB.CreateGround("nlFloor", { width: fw, height: fd }, scene);
  const fm = new BABYLON.StandardMaterial("nlFloorM" + v.name, scene);
  fm.disableLighting = true;
  fm.emissiveTexture = makeFloorTex(v.name);
  fm.emissiveTexture.uScale = fw / 6;
  fm.emissiveTexture.vScale = fd / 6;
  fm.zOffset = -2;
  fl.material = fm;
  fl.parent = root;
  fl.position.y = 0.05;
  fl.isPickable = false;
  glow.addIncludedOnlyMesh(fl);
  B.floorM = fm;
  B.meshes.push(fl);
  // the DJ's booth and speakers at the back
  const bz = -fd / 2 - 1.1;
  B.meshes.push(box("nlBooth", 3, 1.1, 0.9, darkM, root, 0, 0.55, bz));
  B.meshes.push(box("nlBoothFront", 2.8, 0.12, 0.05, neonMat(v.col), root, 0, 0.85, bz + 0.47, true));
  for (const sx of [-1, 1]) {
    B.meshes.push(box("nlSpeaker", 0.9, 1.8, 0.8, darkM, root, sx * 2.3, 0.9, bz));
    B.meshes.push(box("nlSpeakerRing", 0.5, 0.06, 0.04, neonMat(v.col, 0.7), root, sx * 2.3, 1.3, bz + 0.42, true));
  }
  // string lights round the roof, sagging between posts
  const cols = ["#ffd27a", "#ff7ad8", "#7af3ff", "#a6ff7a"];
  const bulbs = cols.map((c) => {
    const s = MB.CreateSphere("nlBulb", { diameter: 0.16, segments: 4 }, scene);
    s.material = neonMat(c, 1.1);
    s.parent = root;
    s.isPickable = false;
    glow.addIncludedOnlyMesh(s);
    B.meshes.push(s);
    return { s, mats: [] };
  });
  const hx = r.w / 2 - 0.7, hz = r.d / 2 - 0.7;
  const corners = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]];
  let k = 0;
  for (let c = 0; c < 4; c++) {
    const [ax, az] = corners[c], [bx, bzz] = corners[(c + 1) % 4];
    B.meshes.push(box("nlPost", 0.1, 2.6, 0.1, darkM, root, ax, 1.3, az));
    const L = Math.hypot(bx - ax, bzz - az), n = Math.max(2, Math.floor(L / 1.1));
    for (let i = 0; i < n; i++) {
      const u = i / n, sag = Math.sin(u * Math.PI) * 0.45;
      bulbs[k++ % 4].mats.push(BABYLON.Matrix.Translation(ax + (bx - ax) * u, 2.5 - sag, az + (bzz - az) * u));
    }
  }
  for (const b of bulbs) {
    const buf = new Float32Array(b.mats.length * 16);
    b.mats.forEach((m, i) => m.copyToArray(buf, i * 16));
    b.s.thinInstanceSetBuffer("matrix", buf, 16);
  }
  // the crowd on the floor, facing the DJ; the DJ behind the decks
  const c = Math.cos(r.yaw), s = Math.sin(r.yaw);
  const toW = (lx, lz) => [r.cx + lx * c + lz * s, r.cz - lx * s + lz * c];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const gx = ((i % 3) - 1) * (fw / 3.2) + (Math.random() - 0.5) * 1.2, gz = (Math.floor(i / 3) - 1) * (fd / 3.4) + (Math.random() - 0.5) * 1.1;
    const [x, z] = toW(gx, gz);
    const h = Math.atan2(-gx * 0.4, bz - gz) + r.yaw + (Math.random() - 0.5) * 0.9;
    B.guests.push(guest(x, z, r.y, h, i % 3));
  }
  const [dx, dz] = toW(0, bz - 0.9);
  B.guests.push(guest(dx, dz, r.y, r.yaw, 3));
  v.built = B;
}
function clearParty(v) {
  const B = v.built;
  v.built = null;
  for (const p of B.guests) removeGoon(p);
  for (const m of B.meshes) m.dispose();
  B.floorM.emissiveTexture.dispose();
  B.floorM.dispose();
}
function updateParty(v, dt, d) {
  const B = v.built, p = me();
  // the floor pulses with the beat (124 bpm)
  const beat = Math.abs(Math.sin(performance.now() / 1000 * 6.4926));
  B.floorM.emissiveTexture.level = 0.45 + 0.6 * beat;
  // arrived: the crowd cheers (once a night per party, a bonus)
  const up = Math.abs(p.y - v.y) < 3.5, onRoof = up && d < Math.max(v.roof.w, v.roof.d) / 2 + 1;
  if (onRoof && !v.visited) {
    v.visited = true;
    addCash(100);
    H.sound("cheer");
    H.toast(`${v.name}<small>You found the party · +$100</small>`, 2800);
    for (const g of B.guests) if (g.danceStyle !== 3 && Math.random() < 0.7) {
      g.state = "wave";
      g.waveT = 1.6 + Math.random();
      g.heading = Math.atan2(p.x - g.x, p.z - g.z);
    }
  }
  for (const g of B.guests)
    if (g.state === "wave" && (g.waveT -= dt) <= 0) g.state = "dance";
}
// what the music needs: how far the nearest party is, which side, and whether
// you're down on the street under it (muffled)
export function partyAudio() {
  if (!shown) return null;
  let b = null, bd = Infinity;
  for (const v of venues)
    if (v.type === "party") {
      const d = Math.hypot(v.x - me().x, v.z - me().z, (v.y - me().y) * 0.5);
      if (d < bd) {
        bd = d;
        b = v;
      }
    }
  if (!b || bd > 220) return null;
  const cd = H.camDir(), dx = b.x - me().x, dz = b.z - me().z, l = Math.hypot(dx, dz) || 1;
  return { dist: bd, pan: (dx * cd.z - dz * cd.x) / l, below: me().y < b.y - 4 };
}

// ---------------------------------------------------------------- street races
let race = null, nearRace = null, holdT = 0;
const PRIZE = [800, 300, 120, 0];
const ORD = ["1ST", "2ND", "3RD", "4TH"];
export const raceActive = () => !!race;
function startCheck(v, dt) {
  const veh = H.vehicle(), p = me();
  // in the start box?
  const lx = (p.x - v.x) * v.tz - (p.z - v.z) * v.tx, lz = (p.x - v.x) * v.tx + (p.z - v.z) * v.tz;
  const inBox = Math.abs(lx) < v.w / 2 && Math.abs(lz) < 6.5 && Math.abs(p.y - v.y) < 3;
  let why = "";
  if (v.cool > 0) why = "The next race is being set up";
  else if (!veh || !(veh.kind === "car" || veh.kind === "bike") || H.spec(veh).name === "snowmobile") why = "Bring a car or a bike";
  else why = H.busy() || "";
  v.why = why;
  v.inBox = inBox;
  if (!why && inBox && Math.abs(veh.speed) < 3) {
    holdT += dt;
    if (holdT > 1.3) {
      holdT = 0;
      startRace(v, veh);
    }
  } else holdT = 0;
}
// a route from the start line: on along the roads, mostly straight on, the
// wider roads preferred, no road twice if it can be helped; ~1.4–2 km
function makeRoute(e0, s0, dir0, want, rnd = Math.random) {
  const Q = { x: 0, z: 0, tx: 0, tz: 1 };
  const segs = [{ e: e0, dir: dir0, a: s0, b: dir0 > 0 ? e0.len : 0 }];
  let L = Math.abs(segs[0].b - s0), cur = e0, dir = dir0;
  const used = new Set([e0]);
  for (let guard = 0; L < want && guard < 80; guard++) {
    const nd = dir > 0 ? cur.b : cur.a;
    pathAt(cur, dir > 0 ? Math.max(0, cur.len - 2) : Math.min(cur.len, 2), Q);
    const hin = Math.atan2(Q.tx * dir, Q.tz * dir);
    let best = null, bs = -Infinity;
    for (const e of nd.edges) {
      if (e === cur || e.kind === "airport" || e.w < 7 || e.len < 6) continue;
      const nd2 = e.a === nd ? 1 : -1;
      pathAt(e, nd2 > 0 ? Math.min(8, e.len) : Math.max(0, e.len - 8), Q);
      const turn = Math.abs(angDiff(Math.atan2(Q.x - nd.x, Q.z - nd.z), hin));
      if (turn > 2.0) continue;
      const sc = -turn * 0.7 + (e.w >= 10 ? 0.4 : 0) + rnd() * 1.2 - (used.has(e) ? 4 : 0);
      if (sc > bs) {
        bs = sc;
        best = { e, dir: nd2 };
      }
    }
    if (!best) break;
    segs.push({ e: best.e, dir: best.dir, a: best.dir > 0 ? 0 : best.e.len, b: best.dir > 0 ? best.e.len : 0 });
    used.add(best.e);
    L += best.e.len;
    cur = best.e;
    dir = best.dir;
  }
  // finish half-way along the last road, not in a junction
  const last = segs[segs.length - 1];
  if (segs.length > 1 && last.e.len > 40) {
    L -= Math.abs(last.b - last.a) / 2;
    last.b = (last.a + last.b) / 2;
  }
  const cum = [0];
  for (const sg of segs) cum.push(cum[cum.length - 1] + Math.abs(sg.b - sg.a));
  return { segs, cum, total: L };
}
// a point (and the way ahead) L along the route
function routeAt(rt, L, out) {
  let k = 0;
  while (k < rt.segs.length - 1 && rt.cum[k + 1] < L) k++;
  const sg = rt.segs[k];
  const s = clamp(sg.a + sg.dir * (L - rt.cum[k]), 0, sg.e.len);
  pathAt(sg.e, s, out);
  out.tx *= sg.dir;
  out.tz *= sg.dir;
  out.e = sg.e;
  out.k = k;
  out.s = s;
  return out;
}
function startRace(v, veh) {
  const p = me();
  // which way: the way you're facing along the road
  const fx = Math.sin(veh.heading), fz = Math.cos(veh.heading);
  const dir = fx * v.tx + fz * v.tz >= 0 ? 1 : -1;
  let rt = null;
  for (let i = 0; i < 10 && (!rt || rt.total < 1300); i++) {
    const r = makeRoute(v.e, v.s, dir, 1500 + Math.random() * 500);
    if (!rt || r.total > rt.total) rt = r;
  }
  if (!rt || rt.total < 700) {
    H.toast("NO RACE<small>Couldn't find a route from here</small>", 2000);
    v.cool = 10;
    return;
  }
  const n = Math.max(5, Math.round(rt.total / 230));
  const gates = [];
  const Q = { x: 0, z: 0, tx: 0, tz: 1 };
  for (let i = 1; i <= n; i++) {
    const L = (rt.total * i) / n;
    routeAt(rt, L, Q);
    gates.push({ L, x: Q.x, z: Q.z, tx: Q.tx, tz: Q.tz, w: Q.e.w, y: terrainH(Q.x, Q.z) });
  }
  const bike = veh.kind === "bike";
  const spec = H.spec(veh) || {};
  const pTop = (spec.max || 33) * (spec.boost || 1.25);
  // the grid: one beside you, two behind
  const tx = v.tx * dir, tz = v.tz * dir, nx = tz, nz = -tx;
  const lp = clamp((p.x - v.x) * nx + (p.z - v.z) * nz, -v.w / 2 + 1.2, v.w / 2 - 1.2);
  const fp = (p.x - v.x) * tx + (p.z - v.z) * tz;
  const other = lp > 0 ? Math.max(-v.w / 2 + 1.4, lp - 3.8) : Math.min(v.w / 2 - 1.4, lp + 3.8);
  const slots = [[0, other], [-9, lp], [-9, other]];
  // (the fastest of what you're on: superbikes for a bike, supercars for a car)
  const names = templatesOf(bike ? "superbike" : "supercar");
  for (let i = names.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [names[i], names[j]] = [names[j], names[i]];
  }
  const racers = [];
  slots.forEach(([f, l], i) => {
    const s = clamp(v.s + dir * (fp + f), 1, v.e.len - 1);
    const t = spawnOnRoad(names[i % names.length], v.e, s, dir);
    t.vx = v.x + tx * (fp + f) + nx * l;
    t.vz = v.z + tz * (fp + f) + nz * l;
    t.heading = Math.atan2(tx, tz);
    t.speed = 0;
    driver(t, racePick, bike ? 11 : 9.5, bike ? 4 : 5);
    t.d.off = t.d.offT = l;
    t.ri = 0;
    t.racer = { skill: 0.9 + Math.random() * 0.1, prog: 0, done: false, stuckT: 0, place: 0 };
    t.ctl = racerCtl;
    underglow(t, v.col);
    racers.push(t);
  });
  race = { v, rt, gates, cp: 0, racers, phase: "count", count: 3.2, beepN: 3, t: 0, done: 0, outT: 0, pTop, prog: 0, place: 1, dir, lastBeep: 4 };
  race.limit = rt.total / 11 + 40;
  makeGates();
  showGates();
  for (const g of v.crowd) g.danceStyle = 1;
  H.toast(`${v.name}<small>${(rt.total / 1000).toFixed(1)} km · ${n} checkpoints · 1st place pays $${PRIZE[0]}</small>`, 2600);
}
function underglow(t, col) {
  const sp = t.spec || {};
  const g = MB.CreateGround("nlGlow", { width: (sp.hw || 0.9) * 2 + 0.3, height: (sp.hd || 2) * 2 }, scene);
  const m = neonMat(col, 0.9);
  g.material = m;
  g.parent = t.mesh;
  g.position.y = 0.09;
  g.isPickable = false;
  glow.addIncludedOnlyMesh(g);
  t.glowPad = g;
}
// which way at each junction: the route's next road (off the route: any but back)
function racePick(t, nd) {
  const rt = race && race.racers.includes(t) ? race.rt : null;
  if (rt && t.ri !== undefined)
    for (let k = t.ri; k < rt.segs.length - 1; k++)
      if (rt.segs[k].e === t.e) {
        const end = rt.segs[k].dir > 0 ? t.e.b : t.e.a;
        if (end === nd) return rt.segs[k + 1].e;
        break;
      }
  const opts = nd.edges.filter((e) => e !== t.e && e.kind !== "airport");
  return opts.length ? opts[Math.floor(Math.random() * opts.length)] : t.e;
}
function racerCtl(t, dt) {
  const R0 = race, rc = t.racer;
  if (!R0 || !R0.racers.includes(t)) {
    roadDrive(t, dt, 15); // (after the race: cruising off)
    return;
  }
  if (R0.phase === "count") {
    t.speed = 0;
    return;
  }
  // keep to the route: which leg we're on, how far along
  const sg = R0.rt.segs;
  while (t.ri < sg.length - 1 && sg[t.ri].e !== t.e && sg[t.ri + 1].e === t.e) t.ri++;
  if (sg[t.ri].e === t.e) rc.prog = Math.max(rc.prog, R0.rt.cum[t.ri] + clamp((t.s - sg[t.ri].a) * sg[t.ri].dir, 0, Math.abs(sg[t.ri].b - sg[t.ri].a) + 30));
  // how fast: about your vehicle's pace, faster when behind you, easing off ahead
  const rb = clamp((R0.prog - rc.prog) / 320, -0.2, 0.24);
  let top = clamp(R0.pTop * rc.skill * (0.86 + rb), 18, 64);
  if (rc.done) top = 12;
  // you in the way: round you, or behind you
  const veh = H.vehicle(), p = me();
  if (veh) {
    const fx = Math.sin(t.heading), fz = Math.cos(t.heading), dx = p.x - t.vx, dz = p.z - t.vz;
    const f = dx * fx + dz * fz, lat = dx * fz - dz * fx;
    if (f > 1 && f < 16 && Math.abs(lat - t.d.off) < 2.4) {
      t.d.offT = lat > 0 ? lat - 3.6 : lat + 3.6;
      t.d.offT = clamp(t.d.offT, -t.e.w / 2 + 1, t.e.w / 2 - 1);
      t.d.passT = 1.5;
      if (f < 7 && Math.abs(lat) < 1.8) top = Math.min(top, Math.max(0, Math.abs(veh.speed) - 1));
    }
  }
  roadDrive(t, dt, top);
  // stuck, or off the route, out of sight: back on it a little further on
  rc.stuckT = Math.abs(t.speed) < 2 ? rc.stuckT + dt : 0;
  const onRoute = sg[t.ri].e === t.e || (sg[t.ri + 1] && sg[t.ri + 1].e === t.e);
  if (!onRoute) rc.offT = (rc.offT || 0) + dt;
  else rc.offT = 0;
  if ((rc.stuckT > 3 || rc.offT > 2) && !rc.done && (!inView(t.vx, t.vz) || dist2(t.vx, t.vz) > 70)) {
    const Q = routeAt(R0.rt, Math.min(R0.rt.total - 5, rc.prog + 12), { x: 0, z: 0, tx: 0, tz: 1 });
    t.e = Q.e;
    t.s = Q.s;
    t.ri = Q.k;
    t.dir = sg[Q.k].dir;
    t.vx = Q.x + Q.tz * t.e.lane;
    t.vz = Q.z - Q.tx * t.e.lane;
    t.heading = Math.atan2(Q.tx, Q.tz);
    t.speed = Math.max(t.speed, 10);
    t.d.next = null;
    t.d.off = t.d.offT = t.e.lane;
    rc.stuckT = rc.offT = 0;
  }
  if (!rc.done && rc.prog >= R0.rt.total) {
    rc.done = true;
    rc.place = ++R0.done;
  }
}
// the checkpoints: the next one bright, the one after dim; the finish checkered
let gateMeshes = null;
function makeGates() {
  if (gateMeshes) return;
  gateMeshes = [0, 1].map((i) => {
    const root = new TN("nlGate" + i, scene);
    const parts = [];
    for (const sx of [-1, 1]) {
      const p = MB.CreateBox("nlGateP", { width: 0.4, height: 6, depth: 0.4 }, scene);
      p.parent = root;
      p.position.set(sx, 3, 0);
      p.isPickable = false;
      glow.addIncludedOnlyMesh(p);
      parts.push(p);
    }
    const bar = MB.CreateBox("nlGateB", { width: 1, height: 0.4, depth: 0.4 }, scene);
    bar.parent = root;
    bar.position.y = 6;
    bar.isPickable = false;
    glow.addIncludedOnlyMesh(bar);
    parts.push(bar);
    const flag = MB.CreateGround("nlGateF", { width: 1, height: 1.4 }, scene);
    const fm = new BABYLON.StandardMaterial("nlFinishM" + i, scene);
    fm.disableLighting = true;
    fm.emissiveTexture = checkTex;
    fm.backFaceCulling = false;
    flag.material = fm;
    flag.parent = root;
    flag.rotation.x = -Math.PI / 2;
    flag.position.y = 6.9;
    flag.isPickable = false;
    root.setEnabled(false);
    return { root, parts, bar, flag };
  });
}
function showGates() {
  for (let i = 0; i < 2; i++) {
    const G = gateMeshes[i], g = race && race.gates[race.cp + i];
    G.root.setEnabled(!!g);
    if (!g) continue;
    const half = g.w / 2 + 0.6, fin = race.cp + i === race.gates.length - 1;
    G.root.position.set(g.x, g.y, g.z);
    G.root.rotation.y = Math.atan2(g.tx, g.tz);
    G.parts[0].position.x = -half;
    G.parts[1].position.x = half;
    G.bar.scaling.x = half * 2;
    G.flag.scaling.x = half * 2;
    G.flag.setEnabled(fin);
    const m = neonMat(fin ? "#ffffff" : race.v.col, i ? 0.3 : 1);
    for (const p of G.parts) p.material = m;
  }
}
function updateRace(dt) {
  const Rc = race, p = me(), veh = H.vehicle();
  Rc.racers = Rc.racers.filter((t) => !t.gone);
  if (H.away()) return endRace(false, "You left the race");
  if (Rc.phase === "count") {
    Rc.count -= dt;
    const n = Math.ceil(Rc.count - 0.2);
    if (n < Rc.lastBeep && n >= 1) {
      Rc.lastBeep = n;
      H.sound("beep");
    }
    if (Rc.count <= 0.2) {
      Rc.phase = "go";
      H.sound("go");
    }
    if (dist2(Rc.v.x, Rc.v.z) > 45) return endRace(false, "You left the start");
    return;
  }
  Rc.t += dt;
  // your progress: through the gates, and how close to the next one
  const g = Rc.gates[Rc.cp];
  const dg = Math.hypot(g.x - p.x, g.z - p.z);
  const prevL = Rc.cp ? Rc.gates[Rc.cp - 1].L : 0;
  Rc.prog = Math.max(prevL, g.L - dg);
  if (dg < Math.max(9, g.w / 2 + 5) && Math.abs(p.y - g.y) < 12) {
    Rc.cp++;
    if (Rc.cp >= Rc.gates.length) return finish();
    H.sound("cp");
    showGates();
  }
  // where you are in the field
  let ahead = 0;
  for (const t of Rc.racers) if (t.racer.done || t.racer.prog > Rc.prog) ahead++;
  Rc.place = ahead + 1;
  // out of the car too long, lost, too slow
  if (!veh) {
    Rc.outT += dt;
    if (Rc.outT > 10) return endRace(false, "You got out");
  } else Rc.outT = 0;
  if (dg > 600) return endRace(false, "You went the wrong way");
  if (Rc.t > Rc.limit) return endRace(false, "Too slow");
}
function finish() {
  const Rc = race;
  const place = Rc.done + 1;
  const pay = PRIZE[Math.min(place - 1, 3)];
  const tm = fmtT(Rc.t);
  if (pay) {
    addCash(pay);
    H.sound("win");
    H.toast(`${ORD[place - 1]} PLACE${place === 1 ? "!" : ""}<small>${Rc.v.name} · ${tm} · +$${pay}</small>`, 4200);
  } else {
    H.sound("lose");
    H.toast(`${ORD[Math.min(place - 1, 3)]} PLACE<small>${Rc.v.name} · ${tm} · no prize this time</small>`, 3600);
  }
  endRace(true);
}
function endRace(ok, msg) {
  const Rc = race;
  lastEnd = { ok, msg, cp: Rc.cp, place: Rc.place, p: [me().x, me().y, me().z], g: Rc.gates[Math.min(Rc.cp, Rc.gates.length - 1)] };
  race = null;
  if (!ok && msg) {
    H.sound("lose");
    H.toast(`RACE OVER<small>${msg}</small>`, 2800);
  }
  Rc.v.cool = 45;
  for (const g of Rc.v.crowd) g.danceStyle = 1;
  if (gateMeshes) for (const G of gateMeshes) G.root.setEnabled(false);
  // the racers drive off, and go once you're away or not looking
  for (const t of Rc.racers) {
    t.ctl = racerCtl;
    if (t.d) t.d.pick = racePick;
    leftover.push({ t, age: 0 });
  }
}
let lastEnd = null;
export function abortRace() {
  if (race) endRace(false, null);
}
const leftover = [];
function tidyLeftovers(dt) {
  for (let i = leftover.length - 1; i >= 0; i--) {
    const o = leftover[i];
    o.age += dt;
    const t = o.t;
    if (t.gone) {
      leftover.splice(i, 1);
      continue;
    }
    const d = dist2(t.vx, t.vz);
    if (o.age > 3 && (d > 220 || (d > 60 && !inView(t.vx, t.vz)) || o.age > 90)) {
      dropTraffic(t);
      leftover.splice(i, 1);
    }
  }
}
const fmtT = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, "0")}`;

// where the objective marker points: the next checkpoint
export function nightObjective() {
  if (!race) return null;
  if (race.phase === "count") return null;
  const g = race.gates[race.cp];
  return { x: g.x, z: g.z, label: race.cp === race.gates.length - 1 ? "Finish" : `Checkpoint ${race.cp + 1}`, target: true };
}
// the minimap: venues at night, tags close by
export function nightMarkers() {
  if (!shown) return [];
  const out = [];
  for (const v of venues) out.push({ x: v.x, z: v.z, kind: v.type, col: v.col });
  const p = me();
  for (const t of tags) if (!t.got && Math.abs(t.x - p.x) < 160 && Math.abs(t.z - p.z) < 160) out.push({ x: t.x, z: t.z, kind: "tag", col: "#7af3ff" });
  return out;
}

// ---------------------------------------------------------------- HUD
const hud = { card: null, title: null, task: null, bar: null, big: null, bigT: "" };
function buildHud() {
  const card = document.createElement("div");
  card.style.cssText =
    "position:fixed;left:50%;top:12px;transform:translateX(-50%);min-width:320px;padding:8px 16px 10px;border-radius:8px;background:rgba(14,10,22,.7);color:#fff;font:600 14px system-ui,sans-serif;text-align:center;z-index:15;pointer-events:none;display:none;box-shadow:0 0 14px rgba(255,47,208,.35)";
  card.innerHTML =
    '<div style="font:800 12px system-ui,sans-serif;letter-spacing:3px"></div><div style="margin-top:3px;font-variant-numeric:tabular-nums"></div><div style="margin-top:7px;height:5px;border-radius:3px;background:rgba(255,255,255,.18);overflow:hidden"><i style="display:block;height:100%;width:0%"></i></div>';
  document.body.appendChild(card);
  hud.card = card;
  [hud.title, hud.task] = card.querySelectorAll("div");
  hud.bar = card.querySelector("i");
  const big = document.createElement("div");
  big.style.cssText =
    "position:fixed;left:50%;top:44%;transform:translate(-50%,-50%);font:900 110px system-ui,sans-serif;color:#fff;z-index:16;pointer-events:none;display:none;letter-spacing:4px";
  document.body.appendChild(big);
  hud.big = big;
}
let hudHidden = false;
export function setNightHudHidden(h) {
  hudHidden = h;
}
function setCard(title, task, k, col) {
  hud.card.style.display = "block";
  if (hud.title.textContent !== title) hud.title.textContent = title;
  if (hud.task.textContent !== task) hud.task.textContent = task;
  hud.title.style.color = col;
  hud.bar.style.background = col;
  hud.bar.style.width = (clamp(k, 0, 1) * 100).toFixed(1) + "%";
  hud.card.style.boxShadow = `0 0 14px ${col}66`;
}
function updateHud(dt) {
  tidyLeftovers(dt);
  if (!hud.card) return;
  let big = "";
  if (hudHidden) hud.card.style.display = "none";
  else if (race) {
    const Rc = race, col = Rc.v.col;
    if (Rc.phase === "count") {
      setCard(`${Rc.v.name} · STREET RACE`, "Get ready…", 0, col);
      big = Rc.count > 0.2 ? String(Math.ceil(Rc.count - 0.2)) : "GO!";
    } else {
      setCard(
        `${Rc.v.name} · ${ORD[Rc.place - 1]} OF ${Rc.racers.length + 1}`,
        `Checkpoint ${Math.min(Rc.cp + 1, Rc.gates.length)}/${Rc.gates.length} · ${fmtT(Rc.t)}${Rc.outT > 0 ? ` · get back in! ${Math.ceil(10 - Rc.outT)}` : ""}`,
        Rc.prog / Rc.rt.total,
        col,
      );
      if (Rc.t < 0.9) big = "GO!";
    }
    hud.big.style.color = col;
    hud.big.style.textShadow = `0 0 24px ${col}, 0 0 6px #fff`;
  } else if (nearRace && !H.eventOn()) {
    const v = nearRace;
    const msg = v.why ? v.why : v.inBox ? (holdT > 0 ? "Hold it there…" : "Stop in the box to race") : "Stop at the start line in a car or on a bike to race";
    setCard(`${v.name} · STREET RACE`, `${msg} · 1st place pays $${PRIZE[0]}`, holdT / 1.3, v.col);
  } else hud.card.style.display = "none";
  if (hudHidden) big = "";
  if (big !== hud.bigT) {
    hud.bigT = big;
    hud.big.textContent = big;
    hud.big.style.display = big ? "block" : "none";
  }
}

// (for testing)
export const nightState = () => ({
  shown,
  near: nearRace && nearRace.name,
  lastEnd,
  holdT,
  venues: venues.map((v) => ({ type: v.type, name: v.name, x: Math.round(v.x), z: Math.round(v.z), y: +v.y.toFixed(1), built: !!v.built, crowd: v.crowd.length, visited: v.visited, tx: v.tx, tz: v.tz, w: v.w, why: v.why, inBox: v.inBox, cool: v.cool })),
  tags: tags.map((t) => ({ id: t.id, x: Math.round(t.x), y: +t.y.toFixed(1), z: Math.round(t.z), got: t.got })),
  race: race && {
    phase: race.phase,
    cp: race.cp,
    gates: race.gates.length,
    total: Math.round(race.rt.total),
    t: +race.t.toFixed(1),
    place: race.place,
    prog: Math.round(race.prog),
    gate: race.gates[race.cp] && { x: race.gates[race.cp].x, z: race.gates[race.cp].z, y: race.gates[race.cp].y, tx: race.gates[race.cp].tx, tz: race.gates[race.cp].tz },
    racers: race.racers.map((t) => ({ prog: Math.round(t.racer.prog), sp: +t.speed.toFixed(1), done: t.racer.done, name: t.tpl && t.tpl.name })),
  },
});
