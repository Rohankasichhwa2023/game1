// bakeFists.mjs — packs the Mixamo fighting animations (models/fbx/fists/*.fbx,
// downloaded "without skin", 30 fps) into models/fists.bin, which fistClips.js
// plays on the player and on the people in the street.
//
//   npm i three@0.170.0        (anywhere above this file, or set THREE_DIR to
//                               the folder with node_modules in it)
//   node tools/bakeFists.mjs
//
// Several of Mixamo's clips have the same name, so each is known here by its
// file AND its length. Below: which frames are used (at 30 fps), when the blow
// lands, when it's back in the stance. To swap a move, change its line.
import fs from "node:fs";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
globalThis.window = globalThis;
const req = createRequire(process.env.THREE_DIR ? pathToFileURL(process.env.THREE_DIR + "/x.js") : import.meta.url);
const root = req.resolve("three").replace(/build[\\/].*$/, "");
const THREE = await import(pathToFileURL(root + "build/three.module.js").href);
// (the loader has to use this same copy of three; it's found from its own folder)
const { FBXLoader } = await import(pathToFileURL(root + "examples/jsm/loaders/FBXLoader.js").href);

const DIR = new URL("../models/fbx/fists/", import.meta.url), OUT = new URL("../models/fists.bin", import.meta.url);
const near = (a, b) => Math.abs(a - b) < 0.04;
// id: [file name starts with, seconds, first frame, last frame, { hit, back, move }]
//   move: what to do with where the body goes: "stay" (keep the sway, take out
//   the drift), "carry" (the game moves them: travel), "pin" (nowhere)
const CLIPS = {
  stance: ["Idle", 2.2, 0, 66, {}],
  block: ["Body Block", 3.43, 34, 44, {}],
  jab: ["Punching", 1.03, 7, 29, { hit: 15, back: 23 }],
  cross: ["Cross Punch", 2, 21, 48, { hit: 32, back: 42 }],
  hook: ["Punching", 1.27, 7, 35, { hit: 15, back: 25 }],
  uppercut: ["Boxing", 2.2, 7, 50, { hit: 21, back: 32 }],
  kick: ["Mma Kick", 1.6, 5, 44, { hit: 20, back: 32 }],
  spin: ["Mma Kick", 2.03, 8, 52, { hit: 28, back: 40 }],
  knee: ["Illegal Knee", 2.27, 8, 50, { hit: 22, back: 35 }],
  fly: ["Flying Kick", 1.5, 0, 44, { hit: 11, back: 33, move: "carry" }],
  stomp: ["Stomp", 1.87, 8, 52, { hit: 25, back: 38 }],
  hitHead: ["Head Hit", 1.17, 2, 33, {}],
  hitHead2: ["Head Hit", 1.23, 2, 34, {}],
  hitBody: ["Stomach Hit", 1.2, 2, 33, {}],
  ko: ["Knocked Out", 4.93, 31, 84, { move: "pin" }],
  getup: ["Getting Up", 8.33, 82, 188, { move: "pin" }],
};
const BONES = ["Hips", "Spine", "Spine1", "Spine2", "Neck", "Head", ...["Left", "Right"].flatMap((s) => ["Shoulder", "Arm", "ForeArm", "Hand", "UpLeg", "Leg", "Foot", "ToeBase"].map((b) => s + b))];
const SOLES = ["LeftFoot", "RightFoot", "LeftToeBase", "RightToeBase"];

const files = fs.readdirSync(DIR).filter((f) => /\.fbx$/i.test(f)).sort((a, b) => a.length - b.length || a.localeCompare(b)).map((f) => {
  const b = fs.readFileSync(new URL(encodeURIComponent(f), DIR)), warn = console.warn;
  console.warn = () => {};
  const g = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), "");
  console.warn = warn;
  return { f, g, clip: [...g.animations].sort((a, c) => c.duration - a.duration)[0], used: false };
});

const V = (o) => o.getWorldPosition(new THREE.Vector3()), W = (o) => o.getWorldQuaternion(new THREE.Quaternion());
const head = { bones: BONES, fps: 30, clips: {} }, parts = [];
let at = 0;
const put = (a) => { const o = at; parts.push(a); at += a.length; return o; };
const i16 = (v, k) => Math.max(-32767, Math.min(32767, Math.round(v * k)));

for (const [id, [name, secs, from, to, o]] of Object.entries(CLIPS)) {
  const file = files.find((x) => x.f.startsWith(name) && near(x.clip.duration, secs));
  if (!file) { console.log(`-- ${id}: no "${name}" of ${secs} s here (the game does without)`); continue; }
  file.used = true;
  const { g, clip } = file, N = {};
  g.traverse((n) => { N[n.name.replace(/^mixamorig\d*:?/, "")] ??= n; });
  // the T pose it's all measured from
  for (const n of Object.values(N)) if (n.userData.rest) { n.quaternion.copy(n.userData.rest.q); n.position.copy(n.userData.rest.p); }
    else n.userData.rest = { q: n.quaternion.clone(), p: n.position.clone() };
  g.updateMatrixWorld(true);
  const restQ = BONES.map((b) => W(N[b]).invert()), hipY = V(N.Hips).y, restY = SOLES.map((s) => V(N[s]).y);
  const mx = new THREE.AnimationMixer(g), n = to - from + 1;
  mx.clipAction(clip).play();
  const rot = new Int16Array(n * BONES.length * 4), hips = [], low = [], fig = new Int16Array(n * 9);
  mx.setTime(0);
  g.updateMatrixWorld(true);
  const p0 = V(N.Hips), last = new Array(BONES.length).fill(null);
  for (let f = 0; f < n; f++) {
    mx.setTime(Math.min((from + f) / 30, clip.duration - 1e-4));
    g.updateMatrixWorld(true);
    BONES.forEach((b, i) => {
      const q = W(N[b]).multiply(restQ[i]);                    // how far it has turned from the T pose
      if (last[i] && last[i].dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w);
      last[i] = q;
      rot.set([q.x, q.y, q.z, q.w].map((v) => i16(v, 32767)), (f * BONES.length + i) * 4);
    });
    const h = V(N.Hips);
    hips.push([(h.x - p0.x) / hipY, h.y / hipY - 1, (h.z - p0.z) / hipY]);
    low.push(Math.min(...SOLES.map((s, i) => V(N[s]).y - restY[i])) / hipY);
    // the simple figures: straight legs, arms with an elbow, a body that only tips
    const up = V(N.Neck).sub(h), lean = Math.atan2(up.z, up.y), c = Math.cos(-lean), s = Math.sin(-lean);
    const dir = (a, b) => { const d = V(N[b]).sub(V(N[a])).normalize(); return { x: d.x, y: d.y * c - d.z * s, z: d.y * s + d.z * c }; };
    const L = dir("LeftArm", "LeftHand"), R = dir("RightArm", "RightHand"), l = dir("LeftUpLeg", "LeftFoot"), r = dir("RightUpLeg", "RightFoot");
    const fwd = (d) => Math.atan2(d.z, -d.y), out = (x) => Math.asin(Math.max(-1, Math.min(1, x)));
    // (the hand is where it is in the clip, so the upper arm hangs back by half the bend)
    const bend = (a, b, c) => V(N[b]).sub(V(N[a])).angleTo(V(N[c]).sub(V(N[b])));
    const eL = Math.min(2.4, bend("LeftArm", "LeftForeArm", "LeftHand")), eR = Math.min(2.4, bend("RightArm", "RightForeArm", "RightHand"));
    fig.set([fwd(L) - eL / 2, fwd(R) - eR / 2, out(L.x), out(-R.x), lean, fwd(l), fwd(r), eL, eR].map((v) => i16(v, 8192)), f * 9);
  }
  const x0 = hips[0][0], z0 = hips[0][2], ex = hips[n - 1][0] - x0, ez = hips[n - 1][2] - z0;
  let travel = null;
  if (o.move === "pin") for (const h of hips) h[0] = h[2] = 0;
  else if (o.move === "carry") {
    travel = new Int16Array(n);
    const z = hips.map((h) => h[2]), sm = z.map((_, f) => { let s = 0; for (let k = -3; k <= 3; k++) s += z[Math.max(0, Math.min(n - 1, f + k))]; return s / 7; });
    hips.forEach((h, f) => { h[2] -= sm[f]; h[0] -= x0 + (ex * f) / (n - 1); travel[f] = i16(sm[f] - sm[0], 8192); });
  } else hips.forEach((h, f) => { const u = f / (n - 1), k = u * u * (3 - 2 * u); h[0] -= ex * k; h[2] -= ez * k; });
  const u = (f) => (f === undefined ? undefined : +((f - from) / (n - 1)).toFixed(4));
  head.clips[id] = {
    n, hit: u(o.hit), back: u(o.back),
    rot: put(rot), hips: put(Int16Array.from(hips.flat(), (v) => i16(v, 8192))), low: put(Int16Array.from(low, (v) => i16(v, 8192))), fig: put(fig),
    ...(travel ? { travel: put(travel) } : {}),
  };
  console.log(`${id.padEnd(9)} ${file.f} (${clip.duration.toFixed(2)} s), ${n} frames`);
}
for (const x of files) if (!x.used) console.log(`(not used: ${x.f}, ${x.clip.duration.toFixed(2)} s)`);
let json = Buffer.from(JSON.stringify(head));
json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 32)]);
const size = Buffer.alloc(4);
size.writeUInt32LE(json.length);
fs.writeFileSync(OUT, Buffer.concat([size, json, ...parts.map((a) => Buffer.from(a.buffer))]));
console.log(`models/fists.bin: ${(fs.statSync(OUT).size / 1024).toFixed(0)} KB`);
