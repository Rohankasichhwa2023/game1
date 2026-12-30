// folk.js — the everyday people of the city as they're drawn: five characters
// (models/quaternius_cc0-*, made light by tools/bakeFolk.mjs into folkData.js),
// each in a "near" (1,500 triangles) and a "far" (420) version.
//
// Everyone who looks the same is drawn together (Babylon "thin instances"), so
// the whole crowd is at most ten draw calls however many there are, and nobody
// needs scene nodes. Per person the graphics card gets where they stand, their
// own colours (shirt, trousers, skin, hair) and the angles of their legs, arms
// and head; the vertex shader turns each part about its joint.
//
// Used by people.js (pedestrians, gunmen, a club's guests) and plazaCrowd.js:
//   packLook(...)      a person's colours, once
//   folkPut(...)       draw this person this frame (call again every frame)
// Whoever wasn't put since the last frame isn't drawn.
import { scene, litMat } from "./engine.js";
import DATA from "./folkData.js";

export const FOLK_KINDS = DATA.length;
export const FOLK_NEAR = 24;                       // near version within this (m)
// each kind's joints: [leg, leg, -, arm, arm, neck], -x first, as [x, y, z]
export const FOLK_JOINTS = DATA.map((k) => k[0].piv);
const WORLD_LAYER = 0x0fffffff;
const TURN = 3.5, STEPS = 4095, K = STEPS / (TURN * 2);

class FolkFig extends BABYLON.MaterialPluginBase {
  constructor(material) {
    super(material, "FolkFig", 210, { FOLKFIG: false });
    this._enable(true);
  }
  prepareDefines(defines) { defines.FOLKFIG = true; }
  getClassName() { return "FolkFig"; }
  getAttributes(attributes) { attributes.push("folkPart", "folkPiv", "folkCol", "folkPose"); }
  getCustomCode(shaderType) {
    if (shaderType === "vertex")
      return {
        CUSTOM_VERTEX_DEFINITIONS: `attribute vec2 folkPart;
attribute vec3 folkPiv;
attribute vec4 folkCol;
attribute vec4 folkPose;
varying vec3 vFolkCol;
varying vec3 vFolkGlow;
vec3 fkX(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x, v.y * c - v.z * s, v.y * s + v.z * c); }
vec3 fkY(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c + v.z * s, v.y, v.z * c - v.x * s); }
vec3 fkZ(vec3 v, float a) { float c = cos(a), s = sin(a); return vec3(v.x * c - v.y * s, v.x * s + v.y * c, v.z); }
vec2 fkAng(float f) { float h = floor(f / 4096.0); return vec2(h, f - h * 4096.0) / ${K.toFixed(5)} - ${TURN.toFixed(1)}; }
// (an arm: 9 bits forward, 8 out, 7 the elbow)
vec3 fkArm(float f) { float h = floor(f / 32768.0), r = f - h * 32768.0, o = floor(r / 128.0); return vec3(h / 73.0 - 3.5, o / 63.75 - 2.0, (r - o * 128.0) / 50.0); }
vec3 fkRgb(float f) { float r = floor(f / 65536.0), g = floor((f - r * 65536.0) / 256.0); return vec3(r, g, f - r * 65536.0 - g * 256.0) / 255.0; }`,
        // (part: 0 / 1 legs, 2 body, 3 / 4 arms, 5 head, times 8, plus the colour;
        // folkPart.y: how firmly it follows that part. Turned z, then x, then y.)
        CUSTOM_VERTEX_UPDATE_POSITION: `
float fkP = floor(folkPart.x * 0.125 + 0.01), fkS = folkPart.x - fkP * 8.0, fkW = folkPart.y;
vec3 fkV = positionUpdated - folkPiv;
#ifdef NORMAL
vec3 fkN = normalUpdated;
#else
vec3 fkN = vec3(0.0);
#endif
if (fkP < 1.5) {
  vec2 legs = fkAng(abs(folkPose.x));
  float a = fkP < 0.5 ? legs.x : legs.y;
  // the knee: the trailing leg bends as it comes through, and so does one held out to sit
  // (not in a kick: the legs' number is negative then)
  float kb = (a > 0.0 ? a * 0.8 : step(0.0, folkPose.x) * smoothstep(0.75, 1.3, -a) * 1.35) * (1.0 - smoothstep(-0.44, -0.32, fkV.y));
  vec3 kn = vec3(0.0, -0.38, 0.0);
  fkV = fkX(fkX(fkV - kn, kb) + kn, a * fkW);
  fkN = fkX(fkX(fkN, kb), a * fkW);
} else if (fkP > 2.5 && fkP < 4.5) {
  vec3 r = fkArm(fkP < 3.5 ? folkPose.z : folkPose.w);
  float eb = -r.z * (1.0 - smoothstep(-0.36, -0.24, fkV.y));
  vec3 el = vec3(0.0, -0.3, 0.0);
  r *= fkW;
  fkV = fkX(fkV - el, eb) + el;
  fkN = fkX(fkN, eb);
  fkV = fkX(fkZ(fkV, r.y), r.x);
  fkN = fkX(fkZ(fkN, r.y), r.x);
} else if (fkP > 4.5) {
  vec2 r = fkAng(folkPose.y) * fkW;
  fkV = fkY(fkX(fkV, r.y), r.x);
  fkN = fkY(fkX(fkN, r.y), r.x);
}
positionUpdated = fkV + folkPiv;
#ifdef NORMAL
normalUpdated = fkN;
#endif
float fkLit = step(16777216.0, folkCol.x), fkRoom = step(16777216.0, folkCol.y);
vec3 fkShirt = fkRgb(folkCol.x - fkLit * 16777216.0);
vFolkCol = fkS < 0.5 ? fkShirt : fkS < 1.5 ? fkRgb(folkCol.y - fkRoom * 16777216.0) : fkS < 2.5 ? fkRgb(folkCol.z) : fkS < 3.5 ? fkRgb(folkCol.w)
  : fkS < 4.5 ? fkShirt * 0.55 + 0.02 : fkS < 5.5 ? vec3(0.07, 0.065, 0.065) : vec3(0.8, 0.79, 0.76);
vFolkGlow = (fkLit * vec3(0.16, 0.15, 0.17) + fkRoom * 0.32) * vFolkCol;
`,
      };
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: "varying vec3 vFolkCol;\nvarying vec3 vFolkGlow;",
      CUSTOM_FRAGMENT_UPDATE_DIFFUSE: "diffuseColor = vFolkCol;",
      CUSTOM_FRAGMENT_BEFORE_FOG: "color.rgb += vFolkGlow;",
    };
  }
}

const bytes = (s) => { const b = atob(s), o = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o.buffer; };
let batches = null;                                // [kind * 2 + (near ? 0 : 1)]
function build() {
  batches = [];
  const mat = litMat("folkM", new BABYLON.Color3(1, 1, 1), 0.06);
  new FolkFig(mat);
  DATA.forEach((lods, k) => lods.forEach((d, l) => {
    const mesh = new BABYLON.Mesh(`folk${k}${l ? "far" : "near"}`, scene), vd = new BABYLON.VertexData();
    vd.positions = Float32Array.from(new Int16Array(bytes(d.p)), (v) => (v / 32767) * 2);
    vd.normals = Float32Array.from(new Int8Array(bytes(d.n)), (v) => v / 127);
    vd.indices = Uint32Array.from(new Uint16Array(bytes(d.i)));
    vd.applyToMesh(mesh, false);
    const code = new Uint8Array(bytes(d.a)), w = new Uint8Array(bytes(d.w)), part = new Float32Array(code.length * 2), piv = new Float32Array(code.length * 3);
    for (let i = 0; i < code.length; i++) { part[i * 2] = code[i]; part[i * 2 + 1] = w[i] / 255; piv.set(d.piv[code[i] >> 3], i * 3); }
    mesh.setVerticesData("folkPart", part, false, 2);
    mesh.setVerticesData("folkPiv", piv, false, 3);
    mesh.material = mat;
    mesh.isPickable = false;
    mesh.alwaysSelectAsActiveMesh = true;          // (they're everywhere: never culled as one)
    mesh.doNotSyncBoundingInfo = true;
    mesh.isVisible = false;
    const B = { mesh, cap: 0, n: 0, m: null, c: null, p: null };
    grow(B, 32);
    batches.push(B);
  }));
  scene.onBeforeRenderObservable.add(flush);
}
function grow(B, cap) {
  for (const [key, kind, stride] of [["m", "matrix", 16], ["c", "folkCol", 4], ["p", "folkPose", 4]]) {
    const b = new Float32Array(cap * stride);
    if (B[key]) b.set(B[key]);
    B[key] = b;
    B.mesh.thinInstanceSetBuffer(kind, b, stride, false);
  }
  B.cap = cap;
}
let layer = WORLD_LAYER;
function flush() {
  for (const B of batches) {
    const n = B.n, mesh = B.mesh;
    B.n = 0;
    mesh.isVisible = n > 0;
    if (!n) continue;
    mesh.layerMask = layer;
    mesh.thinInstanceCount = n;
    mesh.thinInstanceBufferUpdated("matrix");
    mesh.thinInstanceBufferUpdated("folkCol");
    mesh.thinInstanceBufferUpdated("folkPose");
  }
  layer = WORLD_LAYER;
}
export function folkReady() { if (!batches) build(); }
// (a room's guests: seen by the camera inside only)
export function folkLayer(mask) { layer = mask; }

const rgb = (c, o) => Math.round(c[o] * 255) * 65536 + Math.round(c[o + 1] * 255) * 256 + Math.round(c[o + 2] * 255);
// Colours (12 numbers 0..1: shirt, trousers, skin, hair) as folkPut takes them,
// into out at o.
export function packLook(c, out = new Float32Array(4), o = 0) {
  for (let i = 0; i < 4; i++) out[o + i] = rgb(c, i * 3);
  return out;
}
const ang = (a) => ((a < -TURN ? -TURN : a > TURN ? TURN : a) + TURN) * K + 0.5 | 0;
const lim = (v, m) => (v < 0 ? 0 : v > m ? m : v + 0.5 | 0);
const arm = (x, z, e) => lim((x + TURN) * 73, 511) * 32768 + lim((z + 2) * 63.75, 255) * 128 + lim(e * 50, 127);
const two = (a, b) => ang(a) * 4096 + ang(b);
// Draw someone: their kind, near or far version, colours (cols at co), extra
// light on them (0 none, 1 the plaza's screens, 2 a dim room), and their pose:
// legs, head turn and nod, each arm forward (x) and out (z), as node angles,
// and how far each elbow is bent (kick: a leg held out stays straight).
// Returns where in folkAt.m the caller then writes their matrix.
export const folkAt = { m: null };
export function folkPut(kind, near, cols, co, light, legL, legR, look, nod, lx, lz, rx, rz, le = 0, re = 0, kick = false) {
  const B = batches[kind * 2 + (near ? 0 : 1)];
  if (B.n === B.cap) grow(B, B.cap * 2);
  const i = B.n++, o = i * 4, c = B.c, p = B.p;
  c[o] = cols[co] + (light === 1 ? 16777216 : 0); c[o + 1] = cols[co + 1] + (light === 2 ? 16777216 : 0);
  c[o + 2] = cols[co + 2]; c[o + 3] = cols[co + 3];
  p[o] = kick ? -two(legL, legR) : two(legL, legR); p[o + 1] = two(look, nod); p[o + 2] = arm(lx, lz, le); p[o + 3] = arm(rx, rz, re);
  folkAt.m = B.m;
  return i * 16;
}
