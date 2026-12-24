// people.js — pedestrians with personalities and everyday behaviour.
//
// Bodies have a separate head (looks around, tracks the player, looks down at
// a phone) and arms on shoulder pivots, so people can actually *do* things:
//
//   everyday   walk with swinging arms, stop and look around, take a phone
//              call, text while walking, window-shop, tie a shoelace,
//              stretch, check the time, chat with someone they meet (with
//              hand gestures), walk in pairs with a friend, jog, cross the
//              road (look both ways, wait for traffic, then cross),
//              keep personal space and step round people
//   social     glance at the player, wave at them, get annoyed when barged
//              into (shake a fist), dive out of the way of a speeding car
//   danger     raise their hands when a gun is pointed at them, run *away*
//              from gunfire / explosions, some freeze and cower first, the
//              curious ones stop at a distance and film it on their phone
//   time       most people go home at night; night owls stay out
//
// Public API is unchanged: peds[], spawnPeds, updatePeds, knockDown, scare.
// A ped's state is one of: walk, act, chat, follow, cross, wave, annoyed,
// dodge, surrender, cower, flee, watch, down, away — or brawl (in a fist
// fight with the player: melee.js moves and poses them, we just animate).
import { scene, rand, rr, pick, clamp, hex, litMat, colorTemplate, angDiff, terrainH, state as world } from "./engine.js";
import { edges, pathAt, nearestEdge } from "./roads.js";

export const peds = [];
const MB = BABYLON.MeshBuilder;
let torsoTs = [], headTs = [], legTs = [], armTs = {}, phoneT = null, templatesMade = false;
const SHOULDER_Y = 1.47, SHOULDER_X = 0.25;
// Two ways of drawing an everyday person (see "the crowd" below):
//   rigged   within RIG_IN m of the player: a body, head, arms, legs and a
//            phone, each a node (what crowd.js's Mixamo models and anything
//            held hang off); handed back past RIG_OUT m
//   crowd    everyone else awake: one copy of a single mesh, all of them in
//            one draw, posed on the graphics card from a few numbers each
// Story characters, gunmen and others in their own clothes are always rigged.
const RIG_IN = 30, RIG_OUT = 36, RIG_MAX = 36;
const SKIN_HEX = ["#e0b08c", "#c08462", "#8d5a3c", "#5c3a26"];
const HAIR_HEX = ["#2a1d14", "#5a3a20", "#b08a50", "#111111", "#7a7a7a"];
const SHIRT_HEX = ["#c0392b", "#2c3e50", "#ecf0f1", "#27ae60", "#f1c40f", "#8e44ad", "#3d6fa8", "#d35400", "#1d1d1d", "#7f8c8d"];
const PANTS_HEX = ["#2b3a55", "#1d1d1d", "#b8a27a", "#4a4a4a"];

function initTemplates() {
  if (templatesMade) return;
  templatesMade = true;
  const skins = SKIN_HEX.map((h, i) => litMat("skin" + i, hex(h), 0.15));
  const hairs = HAIR_HEX.map((h, i) => litMat("hair" + i, hex(h)));
  const shirts = SHIRT_HEX.map((h, i) => litMat("shirt" + i, hex(h), 0.05));
  torsoTs = shirts.map((shirt, i) => {
    const t = MB.CreateCapsule("t", { radius: 0.19, height: 0.66, tessellation: 10, subdivisions: 1 }, scene);
    t.position.y = 1.2; t.scaling.set(1.1, 1, 0.72);
    return { tpl: colorTemplate("pedTorso" + i, [{ mesh: t, mat: shirt }]), si: i };
  });
  // heads pivot at the neck (origin), so they can turn and nod
  skins.forEach((skin, si) => hairs.forEach((hair, hi) => {
    const head = MB.CreateSphere("h", { diameter: 0.23, segments: 8 }, scene);
    head.position.y = 0.12;
    const hr = MB.CreateSphere("hr", { diameter: 0.25, segments: 8, slice: 0.55 }, scene);
    hr.position.y = 0.14;
    const nose = MB.CreateBox("ns", { width: 0.04, height: 0.05, depth: 0.05 }, scene);
    nose.position.set(0, 0.11, 0.115);
    const neck = MB.CreateCylinder("n", { diameter: 0.1, height: 0.12, tessellation: 6 }, scene);
    neck.position.y = -0.01;
    headTs.push({ tpl: colorTemplate(`pedHead${si}_${hi}`, [{ mesh: head, mat: skin }, { mesh: hr, mat: hair }, { mesh: nose, mat: skin }, { mesh: neck, mat: skin }]), si, hi });
  }));
  // arms pivot at the shoulder and hang down -y
  shirts.forEach((shirt, i) => skins.forEach((skin, si) => {
    const arm = MB.CreateCapsule("a", { radius: 0.058, height: 0.6, tessellation: 8, subdivisions: 1 }, scene);
    arm.position.y = -0.28;
    const hand = MB.CreateSphere("hd", { diameter: 0.1, segments: 6 }, scene);
    hand.position.y = -0.6;
    armTs[`${i}_${si}`] = colorTemplate(`pedArm${i}_${si}`, [{ mesh: arm, mat: shirt }, { mesh: hand, mat: skin }]);
  }));
  legTs = PANTS_HEX.map((h, i) => {
    const leg = MB.CreateCapsule("leg", { radius: 0.082, height: 0.88, tessellation: 8, subdivisions: 1 }, scene);
    leg.position.y = -0.44;
    return colorTemplate("pedLeg" + i, [{ mesh: leg, mat: litMat("pants" + i, hex(h)) }]);
  });
  const ph = MB.CreateBox("phone", { width: 0.075, height: 0.14, depth: 0.015 }, scene);
  const scr = MB.CreateBox("phoneScr", { width: 0.065, height: 0.12, depth: 0.004 }, scene);
  scr.position.z = 0.009;
  const glowM = litMat("phoneScrM", hex("#6fb7ff"), 0.3); glowM.emissiveColor = hex("#3c78b8");
  phoneT = colorTemplate("pedPhone", [{ mesh: ph, mat: litMat("phoneM", hex("#151618"), 0.4) }, { mesh: scr, mat: glowM }]);
}

function pickEdge(district = null) {
  const list = district ? edges.filter((e) => e.district === district && e.len > 6)
    : edges.filter((e) => e.district !== "park" || rand() < 0.3);
  const total = list.reduce((a, e) => a + e.len, 0);
  let r = rand() * total;
  for (const e of list) { r -= e.len; if (r <= 0) return e; }
  return list[0];
}

// A one-off outfit for a story character: own shirt / skin / hair / trouser
// colours (built once, so the character is recognisable from a distance).
function customLook(id, o) {
  const skin = litMat(id + "Skin", hex(o.skin), 0.15), hair = litMat(id + "Hair", hex(o.hair));
  const shirt = litMat(id + "Shirt", hex(o.shirt), 0.05), sleeve = litMat(id + "Sleeve", hex(o.sleeve || o.shirt), 0.05);
  const t = MB.CreateCapsule("t", { radius: 0.19, height: 0.66, tessellation: 10, subdivisions: 1 }, scene);
  t.position.y = 1.2; t.scaling.set(o.build ?? 1.1, 1, 0.72);
  const torso = { tpl: colorTemplate(id + "Torso", [{ mesh: t, mat: shirt }]) };
  const head = MB.CreateSphere("h", { diameter: 0.23, segments: 8 }, scene); head.position.y = 0.12;
  const parts = [{ mesh: head, mat: skin }];
  if (!o.bald) { const hr = MB.CreateSphere("hr", { diameter: 0.25, segments: 8, slice: o.longHair ? 0.75 : 0.55 }, scene); hr.position.y = o.longHair ? 0.1 : 0.14; parts.push({ mesh: hr, mat: hair }); }
  const nose = MB.CreateBox("ns", { width: 0.04, height: 0.05, depth: 0.05 }, scene); nose.position.set(0, 0.11, 0.115); parts.push({ mesh: nose, mat: skin });
  const neck = MB.CreateCylinder("n", { diameter: 0.1, height: 0.12, tessellation: 6 }, scene); neck.position.y = -0.01; parts.push({ mesh: neck, mat: skin });
  if (o.beard) { const b = MB.CreateSphere("bd", { diameter: 0.2, segments: 6 }, scene); b.scaling.set(1, 0.7, 0.8); b.position.set(0, 0.04, 0.05); parts.push({ mesh: b, mat: hair }); }
  const headT = { tpl: colorTemplate(id + "Head", parts) };
  const arm = MB.CreateCapsule("a", { radius: 0.058, height: 0.6, tessellation: 8, subdivisions: 1 }, scene); arm.position.y = -0.28;
  const hand = MB.CreateSphere("hd", { diameter: 0.1, segments: 6 }, scene); hand.position.y = -0.6;
  const armT = colorTemplate(id + "Arm", [{ mesh: arm, mat: sleeve }, { mesh: hand, mat: skin }]);
  const leg = MB.CreateCapsule("leg", { radius: 0.082, height: 0.88, tessellation: 8, subdivisions: 1 }, scene);
  leg.position.y = -0.44;
  const legT = colorTemplate(id + "Leg", [{ mesh: leg, mat: litMat(id + "Pants", hex(o.pants)) }]);
  return { torso, head: headT, armT, legT };
}

// The phone a person holds: whether it's out, and (while they're rigged) the
// mesh showing it. (p.phone.setEnabled / isEnabled as for a mesh.)
class PhoneSlot {
  constructor() { this.on = false; this.mesh = null; }
  setEnabled(v) { this.on = !!v; if (this.mesh) this.mesh.setEnabled(this.on); }
  isEnabled() { return this.on; }
}

function makePed(e, look = null) {
  // (the same random picks, in the same order, as ever: the seeded city after
  // this is unchanged)
  const torso = look ? look.torso : pick(torsoTs), head = look ? look.head : pick(headTs);
  const root = new BABYLON.TransformNode("ped", scene);
  const armT = look ? look.armT : armTs[`${torso.si}_${head.si}`];
  const legT = look ? look.legT : pick(legTs);
  let col = null;
  if (!look) {
    const c = [SHIRT_HEX[torso.si], PANTS_HEX[legTs.indexOf(legT)], SKIN_HEX[head.si], HAIR_HEX[head.hi]].map(hex);
    col = new Float32Array([c[0].r, c[0].g, c[0].b, c[1].r, c[1].g, c[1].b, c[2].r, c[2].g, c[2].b, c[3].r, c[3].g, c[3].b]);
  }
  const persona = {
    brave: rand(), social: rand(), curious: rand(), phoneAddict: rand() < 0.3,
    jogger: rand() < 0.07, elderly: rand() < 0.1, nightOwl: rand() < 0.35,
  };
  if (persona.jogger) persona.elderly = false;
  const walk = persona.jogger ? rr(2.7, 3.2) : persona.elderly ? rr(0.75, 1.0) : rr(1.1, 1.6);
  const p = {
    // far: an everyday person (drawn in the crowd when not rigged); kit: the
    // templates their rig is made from; col: their colours for the crowd
    root, body: null, headM: null, headPivot: null, arms: null, legs: null, phone: new PhoneSlot(), persona, far: !look,
    kit: { torso, head, armT, legT }, col, legL: 0, legR: 0,
    e, dir: rand() < 0.5 ? 1 : -1, s: rr(2, e.len - 2), side: 1,
    lat: rr(0.35, 0.65), walk, speed: walk, phase: rand() * 6,
    state: "walk", act: null, timer: 0, cool: rr(3, 20), x: 0, z: 0, heading: 0, vx: 0, vz: 0, push: 0,
    look: 0, nod: 0, crouch: 0, lean: 0, ax: [0, 0], az: [0, 0],
    threat: null, partner: null, leader: null, cross: null, fx: 0, fz: 1,
  };
  if (look) rig(p);
  place(p, 0, true);
  peds.push(p);
  listIn(p);
  return p;
}

// ---------------------------------------------------------------- rigs
// A rig's parts are instances of the person's templates. Handed back, they wait
// (switched off) in a pool per template for the next person who looks the same
// part, so walking or driving through a crowd doesn't make and throw away
// thousands of meshes.
const pools = new Map(), pivots = [];
let rigCount = 0;
function take(tpl, name) {
  const l = pools.get(tpl), m = l && l.pop();
  return m || tpl.createInstance(name);
}
function give(m) {
  if (!m) return;
  m.setEnabled(false);
  m.parent = null;
  let l = pools.get(m.sourceMesh);
  if (!l) pools.set(m.sourceMesh, (l = []));
  l.push(m);
}
function rig(p) {
  if (p.body) return;
  const k = p.kit, root = p.root;
  const put = (m, parent, x = 0, y = 0, z = 0) => {
    m.parent = parent;
    m.position.set(x, y, z);
    m.rotation.set(0, 0, 0);
    m.setEnabled(true);
    return m;
  };
  p.body = put(take(k.torso.tpl, "pt"), root);
  const hp = pivots.pop() || new BABYLON.TransformNode("pedHeadPivot", scene);
  p.headPivot = put(hp, root, 0, 1.55, 0);
  p.headM = put(take(k.head.tpl, "ph"), hp);
  p.arms = [-1, 1].map((sx) => put(take(k.armT, "pa"), root, sx * SHOULDER_X, SHOULDER_Y, 0));
  const ph = put(take(phoneT, "pp"), p.arms[1], 0, -0.62, 0.06);
  ph.rotation.x = Math.PI / 2;
  ph.setEnabled(p.phone.on);
  p.phone.mesh = ph;
  p.legs = [-0.1, 0.1].map((x) => put(take(k.legT, "pl"), root, x, 0.9, 0));
  if (p.far) rigCount++;
  posePartsOf(p);
}
function unrig(p) {
  if (!p.body || p.model) return;
  give(p.phone.mesh);
  give(p.headM);
  for (const a of p.arms) give(a);
  for (const l of p.legs) give(l);
  give(p.body);
  p.headPivot.setEnabled(false);
  p.headPivot.parent = null;
  pivots.push(p.headPivot);
  p.body = p.headM = p.headPivot = p.arms = p.legs = p.phone.mesh = null;
  if (p.far) rigCount--;
}
// (p's pose, worked out by animate, onto its rig's parts)
function posePartsOf(p) {
  const a = p.arms;
  a[0].rotation.x = -p.ax[0]; a[0].rotation.z = -p.az[0];
  a[1].rotation.x = -p.ax[1]; a[1].rotation.z = p.az[1];
  p.headPivot.rotation.y = p.look;
  p.headPivot.rotation.x = p.state === "cower" ? 0.5 : p.nod;
  p.legs[0].rotation.x = p.legL;
  p.legs[1].rotation.x = p.legR;
}
// Rigged or not, by how far they are from the player (d, metres).
function rigFor(p, d) {
  if (p.body) { if (d > RIG_OUT && !p.brawl) unrig(p); }
  else if (d < RIG_IN && (rigCount < RIG_MAX || d < 10)) rig(p);
}

// ---------------------------------------------------------------- the crowd
// Everyone awake and not rigged is drawn as one mesh with a copy per person
// (Babylon "thin instances"): a single draw call and no scene nodes, however
// many there are. The mesh is the rig's own shapes merged, each vertex marked
// with its part (leg, arm, head ...) and which of the person's four colours it
// takes; per copy the card gets where they stand and how they're turned, their
// colours, and the angles of their legs, arms and head (what animate works
// out for everyone). The vertex shader turns each part about its joint as the
// rig's nodes would be turned, so a person looks the same either way.
class CrowdFig extends BABYLON.MaterialPluginBase {
  constructor(material) {
    super(material, "CrowdFig", 210, { CROWDFIG: false });
    this._enable(true);
  }
  prepareDefines(defines) { defines.CROWDFIG = true; }
  getClassName() { return "CrowdFig"; }
  getAttributes(attributes) { attributes.push("crowdPart", "crowdC0", "crowdC1", "crowdC2", "crowdP0", "crowdP1"); }
  getCustomCode(shaderType) {
    if (shaderType === "vertex")
      return {
        CUSTOM_VERTEX_DEFINITIONS: `attribute float crowdPart;
attribute vec4 crowdC0;
attribute vec4 crowdC1;
attribute vec4 crowdC2;
attribute vec4 crowdP0;
attribute vec4 crowdP1;
varying vec3 vCrowdCol;
vec3 crX(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c); }
vec3 crY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s); }
vec3 crZ(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z); }`,
        // (parts: 0 / 1 legs, 2 body, 3 / 4 arms, 5 head; colours: shirt,
        // trousers, skin, hair. Turned as Babylon turns a node: z, then x, then y.)
        CUSTOM_VERTEX_UPDATE_POSITION: `
float crPart = floor(crowdPart * 0.25 + 0.01), crSlot = crowdPart - crPart * 4.0;
vec3 crP = vec3(0.0);
if (crPart < 1.5) {
  crP = vec3(crPart < 0.5 ? -0.1 : 0.1, 0.9, 0.0);
  float a = crPart < 0.5 ? crowdP0.x : crowdP0.y;
  positionUpdated = crX(positionUpdated - crP, a) + crP;
#ifdef NORMAL
  normalUpdated = crX(normalUpdated, a);
#endif
} else if (crPart > 2.5 && crPart < 4.5) {
  bool crL = crPart < 3.5;
  crP = vec3(crL ? -${SHOULDER_X.toFixed(3)} : ${SHOULDER_X.toFixed(3)}, ${SHOULDER_Y.toFixed(3)}, 0.0);
  float rx = crL ? crowdP1.x : crowdP1.z, rz = crL ? crowdP1.y : crowdP1.w;
  positionUpdated = crX(crZ(positionUpdated - crP, rz), rx) + crP;
#ifdef NORMAL
  normalUpdated = crX(crZ(normalUpdated, rz), rx);
#endif
} else if (crPart > 4.5) {
  crP = vec3(0.0, 1.55, 0.0);
  positionUpdated = crY(crX(positionUpdated - crP, crowdP0.w), crowdP0.z) + crP;
#ifdef NORMAL
  normalUpdated = crY(crX(normalUpdated, crowdP0.w), crowdP0.z);
#endif
}
vCrowdCol = crSlot < 0.5 ? crowdC0.rgb : crSlot < 1.5 ? vec3(crowdC0.a, crowdC1.rg) : crSlot < 2.5 ? vec3(crowdC1.ba, crowdC2.r) : crowdC2.gba;
`,
      };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: "varying vec3 vCrowdCol;",
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: "diffuseColor = vCrowdCol;",
    };
  }
}
let crowd = null;
const CROWD_KINDS = [["matrix", 16], ["crowdC0", 4], ["crowdC1", 4], ["crowdC2", 4], ["crowdP0", 4], ["crowdP1", 4]];
function crowdMesh() {
  if (crowd) return crowd;
  // the rig's shapes (a little coarser: no one in the crowd is close), in the
  // body's frame, each with its part * 4 + colour
  const pos = [], nrm = [], idx = [], code = [];
  const add = (m, part, slot, x, y, z) => {
    m.position.x += x; m.position.y += y; m.position.z += z;
    m.bakeCurrentTransformIntoVertices();
    const P = m.getVerticesData(BABYLON.VertexBuffer.PositionKind), N = m.getVerticesData(BABYLON.VertexBuffer.NormalKind), I = m.getIndices();
    const base = pos.length / 3;
    for (let i = 0; i < P.length; i++) { pos.push(P[i]); nrm.push(N[i]); }
    for (let i = 0; i < I.length; i++) idx.push(I[i] + base);
    for (let i = 0; i < P.length / 3; i++) code.push(part * 4 + slot);
    m.dispose();
  };
  const SHIRT = 0, PANTS = 1, SKIN = 2, HAIR = 3;
  [-0.1, 0.1].forEach((x, i) => {
    const leg = MB.CreateCapsule("cl", { radius: 0.082, height: 0.88, tessellation: 6, capSubdivisions: 2 }, scene);
    leg.position.y = -0.44;
    add(leg, i, PANTS, x, 0.9, 0);
  });
  const t = MB.CreateCapsule("ct", { radius: 0.19, height: 0.66, tessellation: 8, capSubdivisions: 3 }, scene);
  t.position.y = 1.2; t.scaling.set(1.1, 1, 0.72);
  add(t, 2, SHIRT, 0, 0, 0);
  [-1, 1].forEach((sx, i) => {
    const arm = MB.CreateCapsule("ca", { radius: 0.058, height: 0.6, tessellation: 6, capSubdivisions: 2 }, scene);
    arm.position.y = -0.28;
    add(arm, 3 + i, SHIRT, sx * SHOULDER_X, SHOULDER_Y, 0);
    const hand = MB.CreateSphere("chd", { diameter: 0.1, segments: 3 }, scene);
    hand.position.y = -0.6;
    add(hand, 3 + i, SKIN, sx * SHOULDER_X, SHOULDER_Y, 0);
  });
  const head = MB.CreateSphere("ch", { diameter: 0.23, segments: 6 }, scene);
  head.position.y = 0.12;
  add(head, 5, SKIN, 0, 1.55, 0);
  const hr = MB.CreateSphere("chr", { diameter: 0.25, segments: 6, slice: 0.55 }, scene);
  hr.position.y = 0.14;
  add(hr, 5, HAIR, 0, 1.55, 0);
  const nose = MB.CreateBox("cn", { width: 0.04, height: 0.05, depth: 0.05 }, scene);
  nose.position.set(0, 0.11, 0.115);
  add(nose, 5, SKIN, 0, 1.55, 0);
  const neck = MB.CreateCylinder("cnk", { diameter: 0.1, height: 0.12, tessellation: 5 }, scene);
  neck.position.y = -0.01;
  add(neck, 5, SKIN, 0, 1.55, 0);
  const mesh = new BABYLON.Mesh("pedCrowd", scene);
  const vd = new BABYLON.VertexData();
  vd.positions = pos; vd.normals = nrm; vd.indices = idx;
  vd.applyToMesh(mesh, false);
  mesh.setVerticesData("crowdPart", new Float32Array(code), false, 1);
  const mat = litMat("pedCrowdM", new BABYLON.Color3(1, 1, 1), 0.08);   // (as the rigs' vertex-colour material)
  new CrowdFig(mat);
  mesh.material = mat;
  mesh.isPickable = false;
  mesh.alwaysSelectAsActiveMesh = true;   // (it's everywhere: never culled as one)
  mesh.doNotSyncBoundingInfo = true;
  crowd = { mesh, cap: 0, n: 0, fresh: false, buf: {} };
  growCrowd(256);
  mesh.isVisible = false;
  // a frame the crowd wasn't brought up to date (indoors, another world): none of it
  scene.onBeforeRenderObservable.add(() => {
    if (!crowd.fresh) mesh.isVisible = false;
    crowd.fresh = false;
  });
  return crowd;
}
function growCrowd(cap) {
  const C = crowd;
  for (const [kind, stride] of CROWD_KINDS) {
    const b = new Float32Array(cap * stride);
    if (C.buf[kind]) b.set(C.buf[kind]);
    C.buf[kind] = b;
    C.mesh.thinInstanceSetBuffer(kind, b, stride, false);
  }
  C.cap = cap;
}
const crQ = new BABYLON.Quaternion(), crM = new BABYLON.Matrix();
// Everyone to draw in the crowd this frame: where they are and how they stand
// (as animate left them; people updated every 2nd / 4th frame keep theirs).
function drawCrowd() {
  const C = crowdMesh(), cam = scene.activeCamera;
  let n = 0;
  if (cam) {
    const at = cam.globalPosition, cx = at.x, cz = at.z;
    const fog = scene.fogMode === BABYLON.Scene.FOGMODE_LINEAR ? scene.fogEnd + 2 : Infinity;
    const planes = scene.frustumPlanes && scene.frustumPlanes.length === 6 ? scene.frustumPlanes : null;
    let B = C.buf;
    people: for (let i = 0; i < awakePeds.length; i++) {
      const p = awakePeds[i];
      if (p.body || !p.far || p.dormant || p.state === "away") continue;
      const r = p.root;
      if (!r.isEnabled(false)) continue;
      const q = r.position, dx = q.x - cx, dz = q.z - cz;
      if (dx * dx + dz * dz > fog * fog) continue;                 // in the fog
      // out of view (as the last frame saw it; a sphere round the person)
      if (planes) for (let k = 0; k < 6; k++) {
        const pl = planes[k], nn = pl.normal;
        if (nn.x * q.x + nn.y * (q.y + 0.9) + nn.z * q.z + pl.d <= -1.3) continue people;
      }
      if (n === C.cap) { growCrowd(C.cap * 2); B = C.buf; }
      const rot = r.rotation;
      BABYLON.Quaternion.RotationYawPitchRollToRef(rot.y, rot.x, rot.z, crQ);
      BABYLON.Matrix.ComposeToRef(r.scaling, crQ, q, crM);
      crM.copyToArray(B.matrix, n * 16);
      const c = p.col, o = n * 4;
      B.crowdC0[o] = c[0]; B.crowdC0[o + 1] = c[1]; B.crowdC0[o + 2] = c[2]; B.crowdC0[o + 3] = c[3];
      B.crowdC1[o] = c[4]; B.crowdC1[o + 1] = c[5]; B.crowdC1[o + 2] = c[6]; B.crowdC1[o + 3] = c[7];
      B.crowdC2[o] = c[8]; B.crowdC2[o + 1] = c[9]; B.crowdC2[o + 2] = c[10]; B.crowdC2[o + 3] = c[11];
      B.crowdP0[o] = p.legL; B.crowdP0[o + 1] = p.legR; B.crowdP0[o + 2] = p.look; B.crowdP0[o + 3] = p.state === "cower" ? 0.5 : p.nod;
      B.crowdP1[o] = -p.ax[0]; B.crowdP1[o + 1] = -p.az[0]; B.crowdP1[o + 2] = -p.ax[1]; B.crowdP1[o + 3] = p.az[1];
      n++;
    }
  }
  C.n = n;
  C.fresh = true;
  C.mesh.thinInstanceCount = n;
  C.mesh.isVisible = n > 0;
  if (n) for (const [kind] of CROWD_KINDS) C.mesh.thinInstanceBufferUpdated(kind);
}

// An extra crowd that lives in one district (Kathmandu's busy lanes). They
// stay there (respawning there too), and while the player is far away they go
// dormant — hidden and not updated — so the crowd costs nothing elsewhere.
export function spawnDistrictPeds(district, count) {
  initTemplates();
  for (let i = 0; i < count; i++) {
    const p = makePed(pickEdge(district));
    p.home = district;
    if (!p.persona.jogger && rand() < 0.25 && i + 1 < count) {          // friends / family walking together
      const f = makePed(p.e);
      f.home = district; f.leader = p; f.state = "follow"; p.hasFollower = true;
      f.persona.jogger = false; f.walk = p.walk; f.speed = p.walk;
      f.persona.nightOwl = p.persona.nightOwl;
      f.dir = p.dir; f.s = p.s; f.lat = p.lat > 0.5 ? p.lat - 0.32 : p.lat + 0.32;
      place(f, 0, true);
      i++;
    }
  }
}
export function spawnPeds(count = 190) {
  initTemplates();
  while (peds.length < count) {
    const p = makePed(pickEdge());
    // ~15% walk with a friend
    if (!p.persona.jogger && rand() < 0.15 && peds.length < count) {
      const f = makePed(p.e);
      f.leader = p; f.state = "follow"; p.hasFollower = true;
      f.persona.jogger = false; f.walk = p.walk; f.speed = p.walk;
      f.persona.nightOwl = p.persona.nightOwl;
      f.dir = p.dir; f.s = p.s; f.lat = p.lat > 0.5 ? p.lat - 0.32 : p.lat + 0.32;
      place(f, 0, true);
    }
  }
}

// ---------------------------------------------------------------- story characters
// characters.js drives these: it gives them a look, a daily schedule (a route
// to walk along the road graph, then a "work" pose at their spot) and handles
// conversations. The usual street reactions (dodging cars, hands up at a gun,
// fleeing gunfire, getting knocked down) still apply, and are reported back
// through pedHooks so the character can remember them.
export const pedHooks = { onHurt: null, onGun: null, onScare: null, onBarged: null, onDown: null, onNear: null };
// onDown(p): anyone knocked down (main.js plays the death sound)
// onNear(p, d): the player has walked right up to someone (casual remark)
export function spawnCharacter(def, e, s) {
  const p = makePed(e, customLook("chr_" + def.id, def.look));
  p.char = def;
  p.s = clamp(s, 1, e.len - 1);
  p.walk = def.walkSpeed ?? 1.35; p.speed = 0;
  Object.assign(p.persona, { brave: def.persona.brave, social: 0, curious: def.persona.curious ?? 0.5, nightOwl: true, jogger: false, elderly: !!def.persona.elderly });
  p.state = "work"; p.pose = "stand";
  place(p, 0, true);
  return p;
}
// ---------------------------------------------------------------- gunmen
// Mission enemies: a person with a pistol, driven entirely by the mission's
// combat code (it sets x / z / heading / speed / state); this module only
// animates them. Once knocked down (killed) they fall like anyone else.
let goonGunT = null;
const goonLooks = {};
export function spawnGoon(x, z, o = {}) {
  initTemplates();
  const key = o.key || "goon";
  const look = goonLooks[key] || (goonLooks[key] = customLook("goon_" + key, o.look || { shirt: "#1d1f24", sleeve: "#24272d", skin: "#c08462", hair: "#111111", pants: "#22252b", build: 1.15 }));
  const p = makePed(edges[0], look);
  p.goon = true; p.char = null;
  p.state = "aim"; p.speed = 0; p.walk = 0;
  p.x = x; p.z = z; p.heading = o.heading || 0;
  Object.assign(p.persona, { jogger: false, elderly: false, nightOwl: true, phoneAddict: false });
  if (!goonGunT) {
    const b = MB.CreateBox("gg", { width: 0.06, height: 0.24, depth: 0.12 }, scene);
    goonGunT = colorTemplate("goonGun", [{ mesh: b, mat: litMat("goonGunM", hex("#111214"), 0.4) }]);
  }
  const g = goonGunT.createInstance("goonGunI");
  g.parent = p.arms[1]; g.position.set(0, -0.68, 0.04);
  p.gun = g;
  p.root.position.set(x, terrainH(x, z), z);
  p.root.setEnabled(true);
  p.dormant = false;
  return p;
}
// ---------------------------------------------------------------- thrown riders
// Someone riding a bike in the traffic (vehicles.js), thrown off it (the
// player took the bike, or it was hit): they land at (x, z) sliding with
// (vx, vz), lie there a moment, then get up and go — off, or at the player.
// look: [jacket, helmet, trousers, skin] (their riding clothes).
const riderLooks = {};
export function spawnFallenRider(x, z, vx = 0, vz = 0, look = null) {
  initTemplates();
  const ne = nearestEdge(x, z),
    e = ne ? ne.e : edges[0];
  let lk = null;
  if (look) {
    const id = "rider_" + look.join("").replace(/#/g, "");
    lk = riderLooks[id] || (riderLooks[id] = customLook(id, { shirt: look[0], skin: look[3], hair: "#1d1a17", pants: look[2] }));
  }
  const p = makePed(e, lk);
  // (their spot on the pavement: the nearest point of that street, their side of it)
  let bs = 0, bd = Infinity;
  for (let s = 0; s <= e.len; s += 1.5) {
    const q = pathAt(e, s, {}), d = (q.x - x) ** 2 + (q.z - z) ** 2;
    if (d < bd) { bd = d; bs = s; }
  }
  p.s = clamp(bs, 1, e.len - 1);
  const q = pathAt(e, p.s, {});
  p.side = (x - q.x) * q.tz - (z - q.z) * q.tx >= 0 ? p.dir : -p.dir;
  p.x = x; p.z = z;
  p.heading = Math.atan2(vx, vz) || 0;
  p.state = "down"; p.timer = rr(2.2, 3.5);
  p.vx = vx; p.vz = vz;
  p.root.position.set(x, terrainH(x, z) + 0.1, z);
  p.root.rotation.x = -Math.PI / 2 + 0.08;
  return p;
}
// Someone standing at (x, z) in their own clothes (look: customLook's
// options; key: its cache name), an ordinary person otherwise: they live on
// the nearest street, and can be drawn into a fist fight (melee.js).
const streetLooks = {};
export function spawnStreetPed(x, z, look, key, heading = 0) {
  initTemplates();
  const ne = nearestEdge(x, z), e = ne ? ne.e : edges[0];
  const lk = streetLooks[key] || (streetLooks[key] = customLook("street_" + key, look));
  const p = makePed(e, lk);
  let bs = 0, bd = Infinity;
  for (let s = 0; s <= e.len; s += 1.5) {
    const q = pathAt(e, s, {}), d = (q.x - x) ** 2 + (q.z - z) ** 2;
    if (d < bd) { bd = d; bs = s; }
  }
  p.s = clamp(bs, 1, e.len - 1);
  const q = pathAt(e, p.s, {});
  p.side = (x - q.x) * q.tz - (z - q.z) * q.tx >= 0 ? p.dir : -p.dir;
  p.persona.nightOwl = true;
  p.persona.elderly = false;
  p.persona.jogger = false;
  p.x = x; p.z = z; p.heading = heading;
  p.state = "work"; p.pose = "argue"; p.speed = 0; p.faceYaw = heading;
  p.root.position.set(x, terrainH(x, z), z);
  p.root.rotation.y = heading;
  return p;
}
export function removeGoon(p) {
  const i = peds.indexOf(p);
  if (i >= 0) peds.splice(i, 1);
  listOut(p);
  p.__li = -1;
  p.root.dispose(false, false);
}

// People nobody else runs (a club's crowd, while the city isn't updated):
// their caller moves them, this poses them.
export function animateGoons(list, dt) {
  for (const p of list) animate(p, dt, 0);
}
export function placePed(p) { p.push = 0; place(p, 0, true); p.heading = Math.atan2(p.fx, p.fz); }
export function fleePed(p, x, z) { p.threat = { x, z }; startFlee(p, rr(4, 7)); }
export function sideHeading(p, towardRoad) {
  return towardRoad ? Math.atan2(-p.fz * p.side, p.fx * p.side) : Math.atan2(p.fz * p.side, -p.fx * p.side);
}

// ---------------------------------------------------------------- path helpers
const sideOffset = (p) => p.e.w / 2 + p.e.sw * p.lat + p.push;
const Q = { x: 0, z: 0, tx: 0, tz: 1 };
function place(p, dt, snap = false, offScale = 1) {
  const q = pathAt(p.e, p.s, Q);
  const fx = q.tx * p.dir, fz = q.tz * p.dir;
  p.fx = fx; p.fz = fz;
  const off = sideOffset(p) * p.side * offScale;
  const x = q.x + fz * off, z = q.z - fx * off;
  const gx = x - p.x, gz = z - p.z, gap = Math.hypot(gx, gz);
  if (snap || gap < 0.05) { p.x = x; p.z = z; }
  else {
    // Catch up with the path point, but never faster than a person can move:
    // after being knocked a few metres off the pavement they run back to it
    // instead of sliding / teleporting there.
    const maxStep = (Math.max(p.speed, 1.2) + (p.state === "dodge" ? 6 : 1.5)) * dt;
    const step = Math.min(gap, maxStep);
    p.x += (gx / gap) * step; p.z += (gz / gap) * step;
  }
  return Math.atan2(fx, fz);
}
function turnTo(p, h, dt, rate = 8) { p.heading += angDiff(h, p.heading) * Math.min(1, dt * rate); }
function faceXZ(p, x, z, dt, rate = 6) { turnTo(p, Math.atan2(x - p.x, z - p.z), dt, rate); }
// heading toward the buildings on this ped's side of the street
const outward = (p) => Math.atan2(p.fz * p.side, -p.fx * p.side);
function nextEdge(p, overflow) {
  const nd = p.dir > 0 ? p.e.b : p.e.a;
  // a character on its way somewhere follows its planned route
  if (p.route && p.route.length) {
    const e = p.route.shift();
    if (e.a === nd || e.b === nd) {
      p.e = e;
      if (e.a === nd) { p.dir = 1; p.s = overflow; } else { p.dir = -1; p.s = e.len - overflow; }
      return;
    }
    p.route = null;
  }
  // a scripted runner (mission target) picks its own way at every junction
  if (p.chooser) {
    const opts2 = nd.edges.filter((e) => e !== p.e);
    const e = opts2.length ? p.chooser(p, nd, opts2) : p.e;
    if (e === p.e) { p.dir = -p.dir; p.s = p.dir > 0 ? overflow : e.len - overflow; return; }
    p.e = e;
    if (e.a === nd) { p.dir = 1; p.s = overflow; } else { p.dir = -1; p.s = e.len - overflow; }
    return;
  }
  const opts = nd.edges.filter((e) => e !== p.e);
  const e = opts.length && rand() < 0.92 ? pick(opts) : p.e;
  if (e === p.e) { p.dir = -p.dir; p.s = p.dir > 0 ? overflow : e.len - overflow; return; }
  p.e = e;
  if (e.a === nd) { p.dir = 1; p.s = overflow; } else { p.dir = -1; p.s = e.len - overflow; }
  // sometimes cross over right after turning the corner
  if (!p.leader && !p.char && p.state === "walk" && rand() < 0.12) p.crossAt = p.dir > 0 ? overflow + 5 : e.len - overflow - 5;
}
function advance(p, ds) {
  p.s += p.dir * ds;
  let guard = 0;
  while ((p.s > p.e.len || p.s < 0) && guard++ < 4) nextEdge(p, p.s > p.e.len ? p.s - p.e.len : -p.s);
}
const crossable = (e) => !["roundabout", "circus", "bridge", "parkway", "plaza"].includes(e.kind) && e.w <= 15;

// ---------------------------------------------------------------- reactions (public)
export function knockDown(p, fx = 0, fz = 0) {
  if (p.dead || p.state === "away") return;
  if (p.brawl) clearBrawl(p);
  if (p.state === "down") { if (pedHooks.onDown && p.scripted) pedHooks.onDown(p, Math.hypot(fx, fz)); return; }   // a target can still be finished off
  if (p.char && pedHooks.onHurt) pedHooks.onHurt(p);
  if (pedHooks.onDown) pedHooks.onDown(p, Math.hypot(fx, fz));
  endSocial(p);
  p.state = "down";
  p.timer = rr(3.5, 5.5);
  p.vx = fx; p.vz = fz;
  p.phone.setEnabled(false);
}
// Something scary happened at (x, z): people near it run away from it (or
// freeze and cower first); curious, braver people further out stop to watch
// and film it.
export function scare(x, z, r) {
  for (const p of peds) {
    if (p.state === "down" || p.state === "away" || p.scripted || p.brawl) continue;
    const d = Math.hypot(p.x - x, p.z - z);
    if (d > r * 1.6) continue;
    if (p.char && pedHooks.onScare) pedHooks.onScare(p, x, z, d / r);
    endSocial(p);
    p.threat = { x, z };
    p.cross = null; p.crossAt = undefined;
    if (d > r || (d > r * 0.55 && p.persona.curious > 0.6 && p.persona.brave > 0.45)) {
      if (p.state === "flee" || p.state === "cower") continue;
      if (p.persona.curious > 0.45) { p.state = "watch"; p.timer = rr(5, 10); p.phone.setEnabled(rand() < 0.75); }
      continue;
    }
    p.phone.setEnabled(false);
    if (p.state !== "flee" && p.persona.brave < 0.3 && d < r * 0.6 && rand() < 0.6) { p.state = "cower"; p.timer = rr(1.5, 3.5); continue; }
    startFlee(p, rr(5, 9));
  }
}
// ---------------------------------------------------------------- fist fights (driven by melee.js)
// While brawling, p.x / p.z / p.heading / p.speed are set by melee.js, and
// these shape the pose: bArms [axL, axR, azL, azR], bLean, bTwist (upper-body
// turn), bRoll, bLift (lying on the ground), bKick (right leg raised), bCrouch.
export function enterBrawl(p) {
  endSocial(p);
  p.cross = null; p.crossAt = undefined; p.act = null; p.threat = null;
  p.phone.setEnabled(false);
  rig(p);
  p.state = "brawl"; p.brawl = true; p.speed = 0;
}
function clearBrawl(p) {
  p.brawl = false;
  p.bArms = null; p.bLean = p.bTwist = p.bRoll = p.bLift = p.bKick = p.bCrouch = 0;
  p.root.rotation.z = 0;
}
// how: "flee" (run off), "annoyed" (shake a fist, then go about their day)
export function leaveBrawl(p, how = "annoyed", x = 0, z = 0) {
  if (!p.brawl) return;
  clearBrawl(p);
  if (p.state === "down" || p.dead) return;
  if (how === "flee") { p.threat = { x, z }; startFlee(p, rr(5, 8)); }
  else { p.state = "annoyed"; p.timer = rr(1.5, 2.5); }
}
function startFlee(p, t) {
  p.state = "flee"; p.timer = t;
  p.phone.setEnabled(false);
  if (p.threat) {
    // run along the street in the direction that takes us away from it
    const q = pathAt(p.e, p.s, Q);
    if ((p.x - p.threat.x) * q.tx * p.dir + (p.z - p.threat.z) * q.tz * p.dir < 0) p.dir = -p.dir;
  } else if (rand() < 0.5) p.dir = -p.dir;
}
function endSocial(p) {
  if (p.partner) { const o = p.partner; p.partner = null; if (o.partner === p) { o.partner = null; if (o.state === "chat") toWalk(o); } }
  if (p.leader && p.state !== "follow") p.leader = null;
}
function toWalk(p) {
  p.state = p.leader ? "follow" : "walk"; p.act = null; p.cross = null;
  p.phone.setEnabled(false);
  p.cool = rr(6, 22);
  if (p.char) p.replan = true;          // characters work out where they were going again
}

// Is pedestrian p inside the footprint of vehicle v (plus a small margin)?
function underVehicle(v, p) {
  const s = v.spec || { hw: 0.95, hd: 2.2 };
  const h = v.heading, q = v.mesh.position;
  const dx = p.x - q.x, dz = p.z - q.z;
  const fwd = dx * Math.sin(h) + dz * Math.cos(h), lat = dx * Math.cos(h) - dz * Math.sin(h);
  return Math.abs(fwd) < s.hd + 0.4 && Math.abs(lat) < s.hw + 0.45;
}
// Speeding car heading for p? → +1/-1 = which side of its path p is on.
function inCarPath(v, sp, p) {
  const s = v.spec || { hw: 0.95, hd: 2.2 };
  const h = v.heading + (sp < 0 ? Math.PI : 0), q = v.mesh.position;
  const dx = p.x - q.x, dz = p.z - q.z;
  const fwd = dx * Math.sin(h) + dz * Math.cos(h), lat = dx * Math.cos(h) - dz * Math.sin(h);
  const reach = s.hd + Math.min(16, Math.abs(sp) * 1.1);
  return fwd > 0 && fwd < reach && Math.abs(lat) < s.hw + 1.3 ? (lat >= 0 ? 1 : -1) : 0;
}

// ---------------------------------------------------------------- everyday activities
const ACTS = {
  look:    { t: [2, 5],   move: 0 },     // stop, look around
  call:    { t: [5, 12],  move: 0 },     // phone call, pacing slightly
  text:    { t: [5, 12],  move: 0.65 },  // text while walking, head down
  shop:    { t: [3, 7],   move: 0 },     // window-shopping
  shoe:    { t: [2.2, 3.2], move: 0 },   // tie a shoelace
  stretch: { t: [1.6, 2.4], move: 0 },
  watch:   { t: [1.2, 1.8], move: 0 },   // check the time
};
function pickActivity(p) {
  const P = p.persona;
  const r = rand();
  if (P.phoneAddict && r < 0.55) return rand() < 0.5 ? "text" : "call";
  if (r < 0.25) return "look";
  if (r < 0.4) return "shop";
  if (r < 0.52) return "call";
  if (r < 0.64) return "text";
  if (r < 0.74 && !P.elderly) return "shoe";
  if (r < 0.84) return "stretch";
  return "watch";
}

// ---------------------------------------------------------------- update
const CELL = 4;
const cells = new Map();
const ck = (x, z) => (Math.floor(x / CELL) + 4000) * 16384 + (Math.floor(z / CELL) + 4000);
let lastPX = null, lastPZ = 0, playerSpeed = 0;
let awayCheck = 0;

// Everyone is in one of two lists. awake: updated (each frame near the player,
// every 2nd / 4th further out). asleep: far off (dormant) or gone home for the
// night — hidden and not moved; a slice of them is looked at each frame, so
// each is seen every SLEEP_SLICE frames, to wake those the player has come
// near (or bring people back out in the morning). Thousands are asleep at any
// time; this way a frame doesn't even walk past them all.
export const awakePeds = [];
const awake = awakePeds, asleep = [];
const SLEEP_SLICE = 8;
let sleepAt = 0;
function listIn(p) { p.__sl = false; p.__li = awake.length; awake.push(p); }
function listOut(p) {
  const L = p.__sl ? asleep : awake, i = p.__li;
  if (L[i] !== p) return;
  const last = L.pop();
  if (last !== p) { L[i] = last; last.__li = i; }
}
function sleep(p, on) {
  if (!!p.__sl === on) return;
  listOut(p);
  const L = on ? asleep : awake;
  p.__sl = on; p.__li = L.length; L.push(p);
}
function visitSleepers(pos) {
  const n = Math.ceil(asleep.length / SLEEP_SLICE), now = performance.now();
  for (let k = 0; k < n && asleep.length; k++) {
    if (sleepAt >= asleep.length) sleepAt = 0;
    const p = asleep[sleepAt];
    let woke = false;
    if (p.state === "away") {
      // gone home: back out in the day, somewhere out of sight (about every
      // 6 s each, as when they were looked at every half second at 0.08)
      const el = Math.min(2, (now - (p.seen || now)) / 1000);
      p.seen = now;
      if (!world.night && rand() < 0.16 * el) {
        const e = pickEdge(p.home), s = rr(2, e.len - 2), q = pathAt(e, s, Q);
        if (Math.hypot(q.x - pos.x, q.z - pos.z) > 80) {
          p.e = e; p.s = s; p.side = 1; p.push = 0; p.root.setEnabled(true);
          toWalk(p); p.x = q.x; p.z = q.z; place(p, 0, true);
          p.dormant = false; p.acc = 0;
          woke = true;
        }
      }
    } else if (Math.max(Math.abs(p.x - pos.x), Math.abs(p.z - pos.z)) <= 140) {
      p.dormant = false; p.root.setEnabled(true); p.acc = 0;
      woke = true;
    }
    if (woke) sleep(p, false);          // (the last one is swapped into this place: seen next)
    else sleepAt++;
  }
}

// ctx: { pos, vehicle, vehicleSpeed, traffic, armed, aimYaw }
const cellPool = [];
let frameNo = 0;
export function updatePeds(dtFrame, ctx) {
  const pos = ctx.pos;
  frameNo++;
  if (lastPX !== null && dtFrame > 0) playerSpeed += (Math.hypot(pos.x - lastPX, pos.z - lastPZ) / dtFrame - playerSpeed) * Math.min(1, dtFrame * 8);
  lastPX = pos.x; lastPZ = pos.z;
  const pAbove = pos.y - terrainH(pos.x, pos.z);   // player's height above the ground (hills)
  const onFoot = !ctx.vehicle && pAbove < 1.5;
  const aimX = Math.sin(ctx.aimYaw ?? 0), aimZ = Math.cos(ctx.aimYaw ?? 0);

  // spatial hash of standing / walking people (for personal space + chats)
  // (cell arrays are pooled: a fresh array per cell per frame was steady GC churn)
  for (const c of cells.values()) { c.length = 0; cellPool.push(c); }
  cells.clear();
  for (let i = 0; i < awake.length; i++) {
    const p = awake[i];
    if (p.state === "down" || p.state === "away" || p.dormant) continue;
    const k = ck(p.x, p.z);
    let c = cells.get(k);
    if (!c) { c = cellPool.pop() || []; cells.set(k, c); }
    c.push(p);
  }

  // night: most people go home (only when out of sight), back in the morning
  awayCheck -= dtFrame;
  const checkAway = awayCheck <= 0;
  if (checkAway) awayCheck = 0.5;

  // the asleep (far off, or gone home): a few each frame, to see who wakes
  visitSleepers(pos);

  // (backwards: someone dozing off is swapped out for the last, already done)
  for (let pi = awake.length - 1; pi >= 0; pi--) {
    const p = awake[pi];
    if (p.goon && p.state !== "down") {                 // mission gunmen: the mission moves them, we animate
      animate(p, dtFrame, 0);                           // (places the body at x / z / heading too)
      continue;
    }
    if (p.brawl && p.state !== "down") {                // in a fist fight: melee.js moves them
      p.state = "brawl";
      animate(p, dtFrame, 0);
      continue;
    }
    const far = Math.abs(p.x - pos.x) > 70 || Math.abs(p.z - pos.z) > 70;
    if (!p.char) {
      // (gone home: with the asleep, who come back in the morning)
      if (p.state === "away") { if (p.body) unrig(p); sleep(p, true); continue; }
      if (checkAway && world.night && !p.persona.nightOwl && far && rand() < 0.04 && ["walk", "act", "follow"].includes(p.state)) {
        endSocial(p);
        p.state = "away"; p.root.setEnabled(false); p.x = p.z = 1e6;
        if (p.body) unrig(p);
        sleep(p, true);
        continue;
      }
    }
    if (p.state === "away") continue;
    // far from the player: dormant (hidden, not updated) until you come near —
    // they're specks in the haze out there, and this keeps the crowds cheap.
    // Story characters always stay awake.
    const qd = Math.max(Math.abs(p.x - pos.x), Math.abs(p.z - pos.z));
    if (!p.char && qd > 150) {
      // (a little hysteresis: they wake at 140 m, so people right at the
      // edge don't flicker on and off)
      p.dormant = true; p.root.setEnabled(false); p.acc = 0;
      if (p.body && p.far) unrig(p);
      sleep(p, true);
      continue;
    }
    // Level of detail in time: people close to you update every frame; further
    // out every 2nd / 4th frame with the skipped time added up, so they still
    // walk at the right speed (at that distance the step is invisible). Each
    // ped has its own phase so the work is spread evenly over the frames.
    p.acc = (p.acc || 0) + dtFrame;
    if (!p.char && p.state !== "down" && qd > 40) {
      const every = qd > 85 ? 4 : 2;
      if ((frameNo + (p.slot ??= (rand() * 4) | 0)) % every) continue;
    }
    const dt = Math.min(p.acc, 0.2);
    p.acc = 0;
    if (p.far && qd < RIG_OUT + 8) rigFor(p, Math.hypot(p.x - pos.x, p.z - pos.z));
    else if (p.body && p.far) unrig(p);

    // ---- knocked down
    if (p.state === "down") {
      p.timer -= dt;
      p.x += p.vx * dt; p.z += p.vz * dt;
      const k = Math.exp(-5 * dt); p.vx *= k; p.vz *= k;
      p.root.position.set(p.x, terrainH(p.x, p.z) + 0.1, p.z);
      p.root.rotation.x += (-Math.PI / 2 + 0.08 - p.root.rotation.x) * Math.min(1, dt * 10);
      p.root.rotation.y = p.heading;
      poseArms(p, dt, -0.4, -0.4, 1.2, 1.2);
      p.look = p.nod = 0;
      if (p.headPivot) p.headPivot.rotation.set(0, 0, 0);
      p.bob = 0;
      if (p.dead) continue;                // killed: stays where they fell
      if (p.timer <= 0) {
        p.root.rotation.x = 0;
        if (p.persona.brave > 0.75 && onFoot && Math.hypot(pos.x - p.x, pos.z - p.z) < 6) { p.state = "annoyed"; p.timer = rr(2, 3); }
        else startFlee(p, rr(4, 7));
      }
      continue;
    }

    p.timer -= dt;
    p.cool -= dt;
    const dx = pos.x - p.x, dz = pos.z - p.z;
    const d = Math.hypot(dx, dz);
    const near = d < 25;
    // walked right up to someone calm: they may say something (once per ~25 s each)
    if (onFoot && d < 2.6 && pedHooks.onNear && !["down", "flee", "cower", "surrender", "dodge", "talk", "away"].includes(p.state)) {
      const now = performance.now();
      if (!(p.talkAt > now)) { p.talkAt = now + 25000; pedHooks.onNear(p, d); }
    }

    // ---- run over by the player's vehicle
    if (ctx.vehicle && near && Math.abs(ctx.vehicleSpeed) > 3.5 && pAbove < 2 && underVehicle(ctx.vehicle, p)) {
      const h = ctx.vehicle.heading, sp = ctx.vehicleSpeed;
      knockDown(p, Math.sin(h) * sp * 0.6 - (dx / (d || 1)) * 3, Math.cos(h) * sp * 0.6 - (dz / (d || 1)) * 3);
      scare(p.x, p.z, 25);
      continue;
    }
    // ---- hit by a car the player jumped out of (still rolling on its own)
    if (ctx.loose && ctx.loose.length) {
      let lv = null;
      for (const o of ctx.loose) {
        const q = o.mesh.position;
        if (Math.abs(o.speed) > 3.5 && Math.abs(q.x - p.x) < 8 && Math.abs(q.z - p.z) < 8 && underVehicle(o, p)) { lv = o; break; }
      }
      if (lv) {
        const h = lv.heading, sp = lv.speed, q = lv.mesh.position;
        const ox = p.x - q.x, oz = p.z - q.z, od = Math.hypot(ox, oz) || 1;
        knockDown(p, Math.sin(h) * sp * 0.6 + (ox / od) * 3, Math.cos(h) * sp * 0.6 + (oz / od) * 3);
        scare(p.x, p.z, 25);
        continue;
      }
    }
    // ---- dive out of the way of a speeding car
    if (ctx.vehicle && near && Math.abs(ctx.vehicleSpeed) > 6 && !["dodge", "flee", "cower"].includes(p.state)) {
      const sd = inCarPath(ctx.vehicle, ctx.vehicleSpeed, p);
      if (sd) {
        endSocial(p);
        p.state = "dodge"; p.timer = 0.9; p.cross = null;
        // which way along the street's normal takes us away from the car's line?
        const nx = p.fz * p.side, nz = -p.fx * p.side;
        const h = ctx.vehicle.heading, rx = Math.cos(h) * sd, rz = -Math.sin(h) * sd;
        p.dodgeDir = nx * rx + nz * rz > 0 ? 1 : -1;
      }
    }
    // ---- a gun pointed at them
    if (ctx.armed && onFoot && d < 14 && !p.scripted && !["flee", "cower", "dodge", "surrender"].includes(p.state)) {
      const cosA = (-dx * aimX - dz * aimZ) / (d || 1);
      if (cosA > 0.93) {
        endSocial(p);
        p.cross = null; p.phone.setEnabled(false);
        if (p.char && pedHooks.onGun) pedHooks.onGun(p);
        if (p.persona.brave < 0.2 && d > 6) { p.threat = { x: pos.x, z: pos.z }; startFlee(p, rr(5, 8)); }
        else { p.state = "surrender"; p.timer = rr(1.5, 2.5); }
      }
    }

    switch (p.state) {
      case "surrender": {
        p.speed = 0;
        faceXZ(p, pos.x, pos.z, dt);
        if (ctx.armed && d < 16) {
          const cosA = (-dx * aimX - dz * aimZ) / (d || 1);
          if (cosA > 0.88) p.timer = Math.max(p.timer, 0.6);
        }
        if (p.timer <= 0) { p.threat = { x: pos.x, z: pos.z }; startFlee(p, rr(4, 7)); }
        break;
      }
      case "cower":
        p.speed = 0;
        if (p.timer <= 0) startFlee(p, rr(4, 7));
        break;
      case "flee":
        if (p.timer <= 0) { toWalk(p); p.threat = null; }
        break;
      case "watch":
        p.speed = 0;
        if (p.threat) faceXZ(p, p.threat.x, p.threat.z, dt, 4);
        if (p.timer <= 0) { toWalk(p); p.threat = null; }
        break;
      case "dodge":
        p.push = clamp(p.push + p.dodgeDir * dt * 7, -2.6, 2.6);
        if (p.timer <= 0) {
          if (p.persona.brave > 0.6) { p.state = "annoyed"; p.timer = rr(1.5, 2.5); }
          else { p.threat = { x: pos.x, z: pos.z }; startFlee(p, rr(3, 5)); }
        }
        break;
      case "annoyed":
        p.speed = 0;
        faceXZ(p, pos.x, pos.z, dt);
        if (p.timer <= 0) toWalk(p);
        break;
      case "wave":
        p.speed = 0;
        faceXZ(p, pos.x, pos.z, dt);
        if (p.timer <= 0) toWalk(p);
        break;
      case "chat": {
        p.speed = 0;
        const o = p.partner;
        if (!o || o.partner !== p) { toWalk(p); break; }
        faceXZ(p, o.x, o.z, dt, 4);
        if (p.timer <= 0) { endSocial(p); toWalk(p); }
        break;
      }
      case "act":
        if (p.timer <= 0) toWalk(p);
        break;
      case "work":                         // a character at their spot, doing their thing
        p.speed = 0;
        if (p.faceYaw !== undefined) turnTo(p, p.faceYaw, dt, 3);
        break;
      case "talk":                         // a character in conversation with the player
        p.speed = 0;
        faceXZ(p, pos.x, pos.z, dt, 5);
        break;
      case "follow": {
        const L = p.leader;
        if (!L || L.state === "away" || L.state === "down" || L.state === "flee") { p.leader = null; toWalk(p); break; }
        if (L.state === "walk" || L.state === "follow" || (L.state === "act" && ACTS[L.act].move > 0)) {
          // stay beside the leader, matching their street and direction
          if (p.e !== L.e) { p.e = L.e; p.s = L.s; }
          p.side = L.side; p.dir = L.dir;
          p.s += (L.s - p.s) * Math.min(1, dt * 3);
          p.speed = L.speed;
        } else {
          p.speed = 0;
          faceXZ(p, L.x, L.z, dt, 4);
        }
        break;
      }
    }

    // ---- calm states: notice the player, start activities / chats / crossings
    if (p.char && !p.scripted && (p.state === "walk" || p.state === "work") && onFoot && d < 0.9 && playerSpeed > 2.2 && p.cool <= 0) {
      p.cool = 4;
      if (pedHooks.onBarged) pedHooks.onBarged(p);
      p.prevState = p.state; p.state = "annoyed"; p.timer = rr(1.8, 2.8);
    }
    if (p.state === "walk" && near && !p.char) {
      if (onFoot && d < 0.9 && playerSpeed > 2.2) {
        // barged into
        if (p.persona.brave > 0.45) { p.state = "annoyed"; p.timer = rr(1.8, 2.8); }
        else p.push = clamp(p.push + (p.lat > 0.5 ? -1 : 1) * 0.6, -1.4, 1.4);
      } else if (onFoot && !ctx.armed && d > 2.5 && d < 6 && playerSpeed < 3 && p.cool <= 0 && p.persona.social > 0.8 && rand() < dt * 0.6) {
        p.state = "wave"; p.timer = rr(1.6, 2.4);
      }
    }
    if (p.state === "walk" && p.cool <= 0 && !p.persona.jogger && !p.char) {
      if (p.hasFollower) p.crossAt = undefined;
      if (p.crossAt !== undefined && crossable(p.e) && Math.abs(p.s - p.crossAt) < 1.5) {
        p.crossAt = undefined;
        p.state = "cross"; p.cross = { phase: "look", t: 0, timer: rr(1.2, 2) };
      } else if (rand() < dt * 0.05) {
        if (!p.hasFollower && crossable(p.e) && p.e.w <= 10 && rand() < 0.3 && p.s > 8 && p.s < p.e.len - 8) {
          p.state = "cross"; p.cross = { phase: "look", t: 0, timer: rr(1.2, 2) };
        } else {
          p.state = "act"; p.act = pickActivity(p);
          p.timer = rr(...ACTS[p.act].t);
          p.phone.setEnabled(p.act === "call" || p.act === "text");
          if (p.act === "shop") p.shopYaw = outward(p);
        }
      } else if (p.persona.social > 0.45) {
        // bump into someone you know?
        const c = cells.get(ck(p.x, p.z));
        if (c) for (const o of c) {
          if (o === p || o.state !== "walk" || o.cool > 0 || o.persona.social < 0.45 || o.leader === p || p.leader === o) continue;
          if (Math.hypot(o.x - p.x, o.z - p.z) > 2.4 || rand() > dt * 1.5) continue;
          const t = rr(6, 14);
          p.state = o.state = "chat"; p.partner = o; o.partner = p; p.timer = o.timer = t;
          p.cool = o.cool = 999;
          break;
        }
      }
    }

    // ---- movement
    let target = 0, offScale = 1, moveHeading = null;
    if (p.state === "walk") target = p.walk;
    else if (p.state === "follow") target = p.speed;
    else if (p.state === "act") target = p.walk * ACTS[p.act].move;
    else if (p.state === "flee") target = p.persona.elderly ? 2.2 : 3.6 + p.persona.brave * 0.6;   // a real sprint, ~3.6–4.2 m/s
    else if (p.state === "dodge") target = 0.6;

    // (something interrupted a crossing without ending it — a punch, a scare:
    // just carry on walking rather than reading a crossing that isn't there)
    if (p.state === "cross" && !p.cross) toWalk(p);
    if (p.state === "cross") {
      const C = p.cross;
      C.timer -= dt;
      const kerbLook = Math.sin(C.timer * 3.2) * 1.1;
      if (C.phase === "look") {
        target = 0; p.lookTarget = kerbLook;
        if (C.timer <= 0) C.phase = "wait";
      } else if (C.phase === "wait") {
        target = 0; p.lookTarget = kerbLook;
        let clear = !(ctx.vehicle && Math.abs(ctx.vehicleSpeed) > 1.5 && d < 18);
        if (clear && ctx.traffic) for (const t of ctx.traffic) {
          if (Math.abs(t.vx - p.x) < 18 && Math.abs(t.vz - p.z) < 18 && t.speed > 1.5) { clear = false; break; }
        }
        if (clear) { C.phase = "go"; C.len = 2 * (p.e.w / 2 + p.e.sw * p.lat); }
        else if (C.timer < -12) toWalk(p);                // gave up waiting
      } else {
        C.t = Math.min(1, C.t + (dt * p.walk * 1.15) / C.len);
        offScale = 1 - 2 * C.t;
        moveHeading = Math.atan2(-p.fz * p.side, p.fx * p.side);   // straight across
        p.lookTarget = 0;
        if (C.t >= 1) { p.side = -p.side; offScale = 1; toWalk(p); p.cool = rr(4, 12); }
      }
    }

    const acc = p.state === "flee" || p.state === "dodge" ? 6 : 3;
    p.speed += clamp(target - p.speed, -acc * dt, acc * dt);

    // personal space: step round people in front, slow behind slower ones
    if (p.speed > 0.3 && (p.state === "walk" || p.state === "act" || p.state === "flee")) {
      const c = cells.get(ck(p.x + p.fx * 1.2, p.z + p.fz * 1.2));
      if (c) for (const o of c) {
        if (o === p || o === p.leader || o.leader === p) continue;
        const ox = o.x - p.x, oz = o.z - p.z;
        const ahead = ox * p.fx + oz * p.fz;
        if (ahead <= 0 || ahead > 1.6) continue;
        const lat = ox * p.fz - oz * p.fx;
        if (Math.abs(lat) > 0.7) continue;
        p.push = clamp(p.push + (lat > 0 ? -1 : 1) * p.side * dt * 2.2, -1.4, 1.4);
        if (o.dir === p.dir && o.e === p.e && o.speed < p.speed) p.speed = Math.max(o.speed, p.speed - dt * 2);
      }
    }
    // side-step the player standing in the way
    if (!ctx.vehicle && d < 1.1 && pAbove < 1.5 && p.state !== "dodge") p.push = clamp(p.push + dt * 2.5 * (p.lat > 0.5 ? -1 : 1), -1.4, 1.4);
    else if (p.state !== "dodge") p.push *= Math.exp(-dt * 0.6);

    if (p.state !== "follow") advance(p, p.speed * dt);
    else p.s = clamp(p.s, 0, p.e.len);
    const pathH = place(p, dt, false, offScale);

    // facing
    if (moveHeading !== null) turnTo(p, moveHeading, dt);
    else if (p.state === "act" && p.act === "shop") turnTo(p, p.shopYaw, dt, 3);
    else if (p.state === "act" && p.act === "call") turnTo(p, pathH + Math.sin(p.timer * 0.7) * 1.2, dt, 1.5);
    else if (p.state === "cross") turnTo(p, Math.atan2(-p.fz * p.side, p.fx * p.side) + (p.cross.phase === "go" ? 0 : 0.6 * p.side), dt, 4);
    else if (!["surrender", "annoyed", "wave", "chat", "watch", "work", "talk"].includes(p.state) && !(p.state === "follow" && p.speed < 0.1)) turnTo(p, pathH, dt);

    // head: look at the player when they're close, otherwise glance around
    let look = 0, nod = 0;
    if (p.lookTarget !== undefined && p.state === "cross") look = p.lookTarget;
    else if (near && d < 9 && ["walk", "act", "follow", "chat"].includes(p.state)) {
      look = clamp(angDiff(Math.atan2(dx, dz), p.heading), -1.2, 1.2);
    } else if (p.state === "work" && d < 6 && !["sleep", "paint", "read", "busk"].includes(p.pose)) {
      look = clamp(angDiff(Math.atan2(dx, dz), p.heading), -1.1, 1.1);
    } else if (p.state === "work" && p.pose === "inspect") look = Math.sin(performance.now() / 1300 + p.phase) * 0.9;
    if (p.state === "work" && ["read", "paint", "phone", "sleep"].includes(p.pose)) nod = p.pose === "sleep" ? 0.7 : 0.35;
    if (p.state === "talk" && p.emotion === "sad") nod = 0.4; else if (p.state === "act" && p.act === "look") look = Math.sin(p.timer * 1.3) * 1.1;
    else if (p.state === "flee") look = Math.sin(p.phase * 0.25) * 0.5;
    if (p.state === "act" && (p.act === "text" || p.act === "watch")) nod = 0.45;
    if (p.state === "act" && p.act === "shoe") nod = 0.6;
    if (p.state === "chat") nod = Math.sin(p.phase * 0.5 + p.timer * 3) * 0.08;
    p.look += (look - p.look) * Math.min(1, dt * 5);
    p.nod += (nod - p.nod) * Math.min(1, dt * 5);

    animate(p, dt, d);
  }
  drawCrowd();
}

// Show the rig's parts — or none of them while crowd.js has put a Mixamo model
// on them (p.model).
export function showParts(p) {
  if (!p.body) return;
  const show = !p.model;
  p.body.setEnabled(show); p.headPivot.setEnabled(show);
  for (const a of p.arms) a.setEnabled(show);      // (the phone hangs off an arm)
  for (const l of p.legs) l.setEnabled(show);
}

// ---------------------------------------------------------------- animation
// Arm targets: ax = forward raise (+ = forward/up, PI = straight up),
// az = outward spread. L/R = the ped's left/right arm.
function poseArms(p, dt, axL, axR, azL, azR, rate = 10) {
  const k = Math.min(1, dt * rate);
  p.ax[0] += (axL - p.ax[0]) * k; p.ax[1] += (axR - p.ax[1]) * k;
  p.az[0] += (azL - p.az[0]) * k; p.az[1] += (azR - p.az[1]) * k;
  if (p.arms) {
    p.arms[0].rotation.x = -p.ax[0]; p.arms[0].rotation.z = -p.az[0];
    p.arms[1].rotation.x = -p.ax[1]; p.arms[1].rotation.z = p.az[1];
  }
}
function animate(p, dt, d) {
  const moving = p.speed > 0.15;
  p.phase += dt * (moving ? p.speed * 4.2 : 0);
  const run = p.speed > 2.2;
  const t = performance.now() / 1000;
  let legSw = moving ? Math.sin(p.phase) * (run ? 0.75 : 0.45) : 0;
  let crouch = 0, lean = run ? 0.12 : p.persona.elderly ? 0.1 : 0, twist = 0;
  const sw = Math.sin(p.phase) * (run ? 0.9 : 0.35);
  let L = [sw, -sw, 0.08, 0.08];                         // natural arm swing, opposite the legs
  if (run && !["flee"].includes(p.state)) L = [sw * 0.7 + 1.1, -sw * 0.7 + 1.1, 0.15, 0.15];   // jogger: bent arms
  const natural = L;

  switch (p.state) {
    case "surrender": L = [2.9, 2.9, 0.35, 0.35]; lean = -0.05; break;
    case "aim": L = [1.42, 1.58, -0.14, 0.06]; lean = moving ? 0.06 : -0.02; break;          // pistol up, two hands
    case "stagger": L = [0.7, 0.5, 0.6, 0.5]; lean = -0.28; legSw = 0; break;
    case "brawl":
      L = p.bArms || [1.25, 1.35, -0.25, -0.25];        // fists up
      lean = p.bLean || 0; crouch = p.bCrouch || 0;
      if (!moving) legSw = 0.22;                          // staggered fighting stance
      break;
    case "cower": L = [2.5, 2.5, -0.9, -0.9]; crouch = 0.45; lean = 0.35; legSw = 0; break;
    case "flee": L = [sw * 1.2 + 0.4, -sw * 1.2 + 0.4, 0.5 + Math.sin(t * 9) * 0.2, 0.5 + Math.cos(t * 9) * 0.2]; break;
    case "dodge": L = [1.8, 1.8, 0.8, 0.8]; lean = -0.25; break;
    case "dance": {
      // to the beat (124 bpm: nightlife.js's music): a bounce on every beat,
      // a sway every two; each dancer has their own move
      const w = t * (p.beatW || 12.985) + (p.beatOff || 0), b = Math.abs(Math.sin(w / 2)), sw2 = Math.sin(w / 2);
      switch (p.danceStyle || 0) {
        case 0: L = [0.35, 2.55 + Math.sin(w) * 0.4, 0.1, 0.15]; break;                        // fist pump
        case 1: L = [2.75 + sw2 * 0.18, 2.75 - sw2 * 0.18, 0.35 + sw2 * 0.25, 0.35 - sw2 * 0.25]; break;   // hands up
        case 2: L = [0.95 + Math.sin(w) * 0.35, 0.95 - Math.sin(w) * 0.35, -0.2, -0.2]; legSw = sw2 * 0.22; break;   // groove
        case 3: L = [1.15, 2.35, -0.35, -0.65]; break;                                          // the DJ: a hand on the decks, one on the headphones
        default: L = [0.6 + b * 0.5, 0.6 + (1 - b) * 0.5, 0.2, 0.2];
      }
      crouch = 0.03 + 0.07 * b;
      twist = (p.danceStyle === 3 ? 0.08 : 0.28) * sw2;
      p.nod = 0.06 + 0.16 * b;
      break;
    }
    case "annoyed": L = [0.1, 2.3 + Math.sin(t * 14) * 0.35, 0.05, -0.15]; break;
    case "wave": L = [0.05, 2.7, 0.05, 0.35 + Math.sin(t * 9) * 0.35]; break;
    case "watch": L = p.phone.isEnabled() ? [0.6, 1.55, -0.2, -0.25] : [0.2, 0.2, 0.1, 0.1]; break;
    case "chat": {
      const g = Math.sin(t * 2.3 + p.timer), h = Math.sin(t * 1.7 + p.timer * 1.3);
      L = [0.4 + Math.max(0, g) * 0.9, 0.4 + Math.max(0, h) * 0.9, 0.15, 0.2 + Math.max(0, -h) * 0.3];
      break;
    }
    case "cross":
      if (p.cross && p.cross.phase === "go" && p.speed < 0.2) { legSw = Math.sin(t * p.walk * 4.2) * 0.45; L = [legSw * 0.7, -legSw * 0.7, 0.08, 0.08]; }
      break;
    case "work": {
      // what a story character does at their spot
      const k = t + p.phase;
      switch (p.pose) {
        case "vendor": L = [0.6, 1.2 + Math.max(0, Math.sin(k * 1.3)) * 1.4, 0.1, 0.2 + Math.max(0, Math.sin(k * 1.3)) * 0.3]; break;
        case "lean": L = [1.0, 1.0, -0.75, -0.75]; break;                                   // arms folded
        case "phone": L = [0.15 + Math.sin(k * 1.4) * 0.25, 2.5, 0.1, -0.55]; break;
        case "eat": case "drink": { const up = Math.max(0, Math.sin(k * 0.9)) ** 3; L = [0.3, 0.9 + up * 1.4, 0.1, -0.2 - up * 0.3]; break; }
        case "read": L = [1.15, 1.15, -0.35, -0.35]; break;
        case "feed": L = [0.3, 0.9 + Math.max(0, Math.sin(k * 2.2)) * 0.8, 0.1, 0.25]; lean = 0.15; break;
        case "busk": L = [1.05, 0.65 + Math.sin(k * 11) * 0.12, -0.25, -0.35]; break;
        case "sweep": L = [0.85 + Math.sin(k * 3) * 0.35, 0.95 + Math.sin(k * 3) * 0.35, -0.15, -0.2]; lean = 0.18; break;
        case "serve": L = [0.2, 1.45, 0.1, -0.1]; break;
        case "smoke": { const up = Math.max(0, Math.sin(k * 0.7)) ** 4; L = [0.9, 0.5 + up * 1.8, -0.6, -0.15 - up * 0.4]; break; }
        case "paint": L = [0.9, 1.45 + Math.sin(k * 2.1) * 0.35, -0.2, 0.15 + Math.sin(k * 1.3) * 0.15]; break;
        case "inspect": L = [-0.45, -0.45, -0.12, -0.12]; break;                           // hands behind the back
        case "beg": L = [0.1, 1.2, 0.05, 0.1]; lean = 0.12; break;
        case "argue": L = [0.3 + Math.max(0, Math.sin(k * 3.1)) * 0.6, 2.1 + Math.sin(k * 13) * 0.35, 0.1, -0.15]; lean = 0.1 + Math.sin(k * 2) * 0.05; break;
        case "sleep": L = [0.8, 0.8, -0.5, -0.5]; crouch = 0.55; lean = 0.35; legSw = 0; break;
        case "stretch": L = [3.0, 3.0, 0.3, 0.3]; lean = -0.1; break;
        // seated (on a stool / a banquette: p.yOff puts the hips on the seat), a
        // glass raised now and then
        case "sit": { const up = Math.max(0, Math.sin(k * 0.6)) ** 6; L = [0.55, 0.55 + up * 1.1, -0.2, -0.2 - up * 0.3]; legSw = 0; break; }
        case "cheer": L = [2.6 + Math.sin(k * 7) * 0.25, 2.6 - Math.sin(k * 7) * 0.25, 0.3, 0.3]; break;
        default: L = [0.05, 0.05, 0.08, 0.08];
      }
      break;
    }
    case "talk": {
      const g = Math.sin(t * 2.4 + p.phase), h = Math.sin(t * 1.9 + p.phase * 1.3);
      switch (p.emotion) {
        case "angry": L = [0.2, 2.2 + Math.sin(t * 12) * 0.3, 0.05, -0.15]; lean = 0.08; break;
        case "scared": L = [1.9, 1.9, 0.6, 0.6]; lean = -0.12; break;
        case "wary": L = [1.0, 1.0, -0.75, -0.75]; break;
        case "sad": L = [0.05, 0.05, 0.02, 0.02]; lean = 0.06; break;
        case "amused": L = [0.3 + Math.max(0, g) * 0.6, 0.3, 0.2, 0.2]; lean = Math.abs(Math.sin(t * 9)) * 0.06; break;
        case "happy": L = [0.4 + Math.max(0, g) * 0.8, 0.4 + Math.max(0, h) * 0.8, 0.2, 0.25]; break;
        default: L = [0.3 + Math.max(0, g) * 0.6, 0.3 + Math.max(0, h) * 0.5, 0.15, 0.2];
      }
      break;
    }
    case "act":
      switch (p.act) {
        case "call": L = [0.1 + Math.sin(t * 1.5) * 0.1, 2.5, 0.05, -0.55]; break;
        case "text": L = [1.2, 1.25, -0.3, -0.25]; break;
        case "shop": L = [0.05, 0.05, -0.15, -0.15]; break;
        case "shoe": L = [1.4, 1.5, 0.1, 0.1]; crouch = 0.55; lean = 0.6; legSw = 0; break;
        case "stretch": L = [3.0, 3.0, 0.3 + Math.sin(t * 2) * 0.1, 0.3]; lean = -0.12; break;
        case "watch": L = [1.4, 0.1, -0.6, 0.05]; break;
        case "look": L = [0.05, 0.05, 0.1, 0.1]; break;
      }
      break;
  }
  // are the arms doing something in particular? (crowd.js; crossing the road is just walking)
  p.posed = L !== natural && p.state !== "cross";
  // a walking ped who stopped (follow / waiting) shouldn't swing
  if (!moving && ["walk", "follow", "cross"].includes(p.state) && !(p.state === "cross" && p.cross && p.cross.phase === "go")) L = [0.05, 0.05, 0.08, 0.08];

  // only bother with fine arm/head animation near the player
  if (d < 90) {
    poseArms(p, dt, ...L, p.state === "brawl" ? 26 : 10);   // punches are quick
    if (p.headPivot) {
      p.headPivot.rotation.y = p.look;
      p.headPivot.rotation.x = p.state === "cower" ? 0.5 : p.nod;
    }
  }
  p.crouch += (crouch - p.crouch) * Math.min(1, dt * 8);
  const brawl = p.state === "brawl";
  p.lean += (lean - p.lean) * Math.min(1, dt * (brawl ? 16 : 6));
  if (p.state === "work" && p.pose === "sit") { p.legL = -1.42; p.legR = -1.5; }
  else if (p.crouch > 0.2) { p.legL = -1.3 * p.crouch / 0.55; p.legR = 0.5; }
  else { p.legL = legSw; p.legR = -legSw; }
  if (brawl && p.bKick) p.legR = -p.bKick;
  if (p.legs) { p.legs[0].rotation.x = p.legL; p.legs[1].rotation.x = p.legR; }
  const bob = p.bob = moving ? Math.abs(Math.cos(p.phase)) * (run ? 0.07 : 0.04) : 0;
  // (yOff: standing on something that isn't the ground — a boat's deck)
  p.root.position.set(p.x, (p.yOff ?? terrainH(p.x, p.z)) + bob - p.crouch * 0.6 + (brawl ? p.bLift || 0 : 0), p.z);
  p.root.rotation.y = p.heading + (brawl ? p.bTwist || 0 : 0) + twist;
  p.root.rotation.x = p.lean;
  if (brawl) p.root.rotation.z = p.bRoll || 0;
}
