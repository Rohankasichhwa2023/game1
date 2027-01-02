// sound.js — every sound in the game, made live with the Web Audio API.
// The engines use the recording in sound/car-sound.wav; everything else is
// synthesised (no other audio files).
//
//   vehicles   the recorded engine for every vehicle, pitched per type (deep
//              for trucks and buses, high for supercars and bikes) and by
//              revs / gear changes / throttle / boost; its start-up rev plays
//              when you get in; tyre screech; a horn (H); door clunk
//   moving     wind that grows with speed (driving, web-swinging, falling),
//              footsteps, a thump when you land a big drop
//   combat     gunshots, explosions, crashes, the web shooter's "thwip"
//   the city   a passing-traffic engine (panned left/right), a low city
//              hum, birdsong by day, crickets at night
//
// Browsers only allow audio after a click / key press, so main.js calls
// unlock() from those events. N toggles mute.
let ctx = null,
  master = null,
  uwF = null, // the underwater muffle
  outBus = null, // (after the muffle: the underwater hum goes straight here)
  noiseBuf = null,
  muted = false;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

function ensure() {
  if (ctx) return ctx;
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
  } catch {
    return null;
  }
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  master = ctx.createGain();
  master.gain.value = 0.85;
  // (under water everything goes through a low-pass: see setUnderwater)
  uwF = ctx.createBiquadFilter();
  uwF.type = "lowpass";
  uwF.frequency.value = 22000;
  uwF.Q.value = 0.5;
  master.connect(uwF);
  uwF.connect(comp);
  comp.connect(ctx.destination);
  outBus = comp;
  const N = ctx.sampleRate * 2;
  noiseBuf = ctx.createBuffer(1, N, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < N; i++) d[i] = Math.random() * 2 - 1;
  loadRecordings();
  return ctx;
}

// ---------------------------------------------------------------- recorded engines
//   car  sound/car-sound.wav (10.5 s): quiet idle, a start-up rev
//        (~1.0–3.7 s), then a steady running engine (~4.0–9.35 s) we loop
//   bike sound/bike-sound.mp3 (37.6 s, mono, 48 kHz): analysed when it loads
//        — the steadiest stretch is looped, the loudest burst becomes the
//        start-up rev, and it's levelled to match the car
// Cars, vans, trucks and buses use the car recording; bikes and superbikes
// the bike recording. Each is pitched per vehicle type and by revs; until a
// recording has loaded, the synth engine stands in.
const RECORDINGS = {
  car: { file: "sound/car-sound.wav", start: [0.95, 3.7], loop: [4.0, 9.35], gain: 1 },
  // sound/bike-sound.mp3 (37.6 s, mono): its start / loop / level are worked
  // out from the audio itself once decoded — see analyseEngine()
  bike: { file: "sound/bike-sound.mp3", auto: true, start: [0, 1.5], loop: [2, 8], gain: 1 },
  // sound/aeroplane-sound.mp3: every plane's engine (analysed like the bike)
  plane: { file: "sound/aeroplane-sound.mp3", auto: true, start: [0, 1.5], loop: [2, 8], gain: 1 },
};
// Find the useful parts of an engine recording: skip quiet lead-in / tail,
// loop the steadiest stretch, use the loudest burst as the start-up rev (if
// it clearly stands out), and level it to sound as loud as the car loop.
function analyseEngine(R, buf) {
  const sr = buf.sampleRate, W = Math.floor(sr * 0.1), chs = [];
  for (let c = 0; c < buf.numberOfChannels; c++) chs.push(buf.getChannelData(c));
  const rms = [];
  for (let i = 0; i + W <= buf.length; i += W) {
    let s = 0;
    for (let k = i; k < i + W; k += 2) for (const d of chs) s += d[k] * d[k];
    rms.push(Math.sqrt(s / ((W / 2) * chs.length)));
  }
  const n = rms.length, peak = Math.max(...rms);
  let a = 0, b = n - 1;
  while (a < n - 1 && rms[a] < peak * 0.12) a++;
  while (b > a && rms[b] < peak * 0.12) b--;
  const active = b - a + 1;
  // steadiest stretch: lowest variation (std / mean) over a sliding window
  const L = Math.max(10, Math.min(60, Math.floor(active * 0.5)));        // 1–6 s
  let best = a, bestCv = Infinity, loopMean = 0;
  for (let s = a; s + L <= b + 1; s++) {
    let m = 0; for (let k = s; k < s + L; k++) m += rms[k]; m /= L;
    let v = 0; for (let k = s; k < s + L; k++) v += (rms[k] - m) ** 2;
    const cv = Math.sqrt(v / L) / (m || 1);
    if (cv < bestCv) { bestCv = cv; best = s; loopMean = m; }
  }
  R.loop = [best * 0.1 + 0.05, (best + L) * 0.1 - 0.05];
  // start-up rev: the loudest ~1.6 s, if it's clearly louder than the loop
  const S = 16;
  let bs = a, bm = 0;
  for (let s = a; s + S <= b + 1; s++) {
    let m = 0; for (let k = s; k < s + S; k++) m += rms[k]; m /= S;
    if (m > bm) { bm = m; bs = s; }
  }
  R.start = bm > loopMean * 1.35 ? [Math.max(0, bs - 3) * 0.1, (bs + S) * 0.1] : [a * 0.1, Math.min(b, a + 15) * 0.1];
  R.gain = clamp(0.06 / (loopMean || 0.06), 0.4, 4);
  console.info(`engine sound ${R.file}: loop ${R.loop.map((x) => x.toFixed(2)).join("–")} s, start ${R.start.map((x) => x.toFixed(2)).join("–")} s, level ×${R.gain.toFixed(2)}`);
}
const LOOP_SEG = RECORDINGS.car.loop;          // passing traffic uses the car loop
// one-shot recordings (played whole)
const ONE_SHOTS = {
  explosion: { file: "sound/explosion-sound.wav" },  // 3 s, loud from the first frame
  wallHit: { file: "sound/wall-hit-crash.mp3" },     // vehicle into a wall / post / anything solid
  carHit: { file: "sound/car-hit-crash.mp3" },       // vehicle into another vehicle
  splash: { file: "sound/water-jump.wav" },          // player landing in the river / pond / sea
  npcDeath: { file: "sound/npc-death.mp3" },         // a pedestrian shot / run over / blown over
  roar: { file: "sound/dragon-roar.mp3" },           // a dragon's roar (dragon.js)
  fire: { file: "sound/dragon-fire-breath.mp3" },    // 7.6 s, its fire: looped while it breathes (fireBreath)
  swim: { file: "sound/swimming-sound.mp3" },        // 22 s, looped while swimming
};
// Casual remarks people make when you walk right up to them, played in a
// shuffled order (all five once, then reshuffle) so they don't repeat back to back.
const TALK_FILES = [
  "sound/casual-talk/freesound_community-076904_hello-can-i-help-you-38120.mp3",
  "sound/casual-talk/kittenstrike1-quothello-therequot-158832.mp3",
  "sound/casual-talk/voiceofruthie-excuse-me-loud-338197.mp3",
  "sound/casual-talk/voiceofruthie-pardon-me-338198.mp3",
  "sound/casual-talk/zoey03-im-sorry-what-338742.mp3",
];
TALK_FILES.forEach((file, i) => { ONE_SHOTS["talk" + i] = { file }; });
let talkBag = [];
// Play a one-shot recording; returns false if it isn't loaded (yet).
function playShot(key, vol, { rate = 1, pan = 0, bright = 20000 } = {}) {
  const buf = bufs[key];
  if (!buf) return false;
  const src = ctx.createBufferSource();
  src.buffer = buf;
  src.playbackRate.value = rate;
  chain(src, filt("lowpass", bright, 0.7), gain(vol), panner(pan), master);
  src.start();
  return true;
}
const bufs = {};
function loadRecordings() {
  for (const [key, R] of Object.entries({ ...RECORDINGS, ...ONE_SHOTS })) {
    fetch(encodeURI(R.file))
      .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
      .then((b) => ctx.decodeAudioData(b))
      .then((buf) => { if (R.auto) analyseEngine(R, buf); if (key === "fire") analyseFire(buf); bufs[key] = buf; })
      .catch((e) => console.warn(`${R.file} not loaded, using the synth engine:`, e));
  }
}
// which recording, base pitch (playback rate), brightness and loudness per vehicle type
const SAMPLE = {
  car: { rec: "car", rate: 1.0, bright: 4200, vol: 0.7 },
  SUV: { rec: "car", rate: 0.92, bright: 3600, vol: 0.75 },
  van: { rec: "car", rate: 0.84, bright: 3000, vol: 0.75 },
  truck: { rec: "car", rate: 0.62, bright: 1900, vol: 0.85 },
  bus: { rec: "car", rate: 0.6, bright: 1800, vol: 0.85 },
  "double-decker": { rec: "car", rate: 0.58, bright: 1700, vol: 0.85 },
  supercar: { rec: "car", rate: 1.22, bright: 7000, vol: 0.75 },
  // the garage's pair: a deep, hard-edged howl
  nightjar: { rec: "car", rate: 0.94, bright: 7600, vol: 0.9 },
  wraith: { rec: "bike", rate: 0.88, bright: 8200, vol: 0.8 },
  bike: { rec: "bike", rate: 1.0, bright: 6500, vol: 0.7 },
  superbike: { rec: "bike", rate: 1.15, bright: 9000, vol: 0.72 },
  // a cruiser's slow V-twin thump, a scooter's buzz, a dirt bike's crackle
  cruiser: { rec: "bike", rate: 0.74, bright: 3200, vol: 0.8 },
  scooter: { rec: "bike", rate: 1.42, bright: 4600, vol: 0.52 },
  "dirt bike": { rec: "bike", rate: 1.24, bright: 7200, vol: 0.66 },
  // a snowmobile's buzzy two-stroke
  snowmobile: { rec: "bike", rate: 1.28, bright: 5200, vol: 0.62 },
  // outboard motor: the bike recording, lower and muffled (heard over the water)
  boat: { rec: "bike", rate: 0.74, bright: 2400, vol: 0.62 },
  // the planes (planes.js): a propeller buzz, a jet's roar, an airliner's hum
  Sparrow: { rec: "plane", rate: 1.08, bright: 5200, vol: 0.72 },
  Falcon: { rec: "plane", rate: 1.22, bright: 9500, vol: 0.8 },
  Albatross: { rec: "plane", rate: 0.84, bright: 4200, vol: 0.82 },
};
const sampleOf = (name) => SAMPLE[name] || SAMPLE.car;
const bufFor = (name) => bufs[sampleOf(name).rec] || null;
function makeSampleEngine(name) {
  const S = sampleOf(name), R = RECORDINGS[S.rec];
  const src = ctx.createBufferSource();
  src.buffer = bufs[S.rec]; src.loop = true;
  src.loopStart = R.loop[0]; src.loopEnd = R.loop[1];
  src.playbackRate.value = S.rate * 0.8;
  const lp = filt("lowpass", S.bright * 0.6, 0.7), out = gain(0);
  chain(src, lp, out, master);
  src.start(0, R.loop[0]);
  return { sample: true, S, R, P: ENGINES[name] || ENGINES.car, src, lp, out, srcs: [src], rpm: 0, alive: true, fadeIn: 0 };
}
const live = () => ctx && ctx.state === "running" && !muted;
let held = false; // (paused: pause.js)
export function unlock() {
  const a = ensure();
  if (a && a.state === "suspended" && !held) a.resume();
}
export function hold(on) {
  held = on;
  if (ctx) on ? ctx.suspend() : ctx.resume();
}
export function toggleMute() {
  ensure();
  muted = !muted;
  if (master)
    master.gain.setTargetAtTime(muted ? 0 : 0.85, ctx.currentTime, 0.05);
  return muted;
}

// ---------------------------------------------------------------- building blocks
function noise(loop = false) {
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  s.loop = loop;
  if (!loop) s.playbackRate.value = 0.9 + Math.random() * 0.2;
  return s;
}
function filt(type, f, q = 0.7) {
  const b = ctx.createBiquadFilter();
  b.type = type;
  b.frequency.value = f;
  b.Q.value = q;
  return b;
}
function gain(v = 0) {
  const g = ctx.createGain();
  g.gain.value = v;
  return g;
}
function chain(...nodes) {
  for (let i = 0; i < nodes.length - 1; i++) nodes[i].connect(nodes[i + 1]);
  return nodes[nodes.length - 1];
}
function panner(p) {
  if (!ctx.createStereoPanner) return gain(1);
  const s = ctx.createStereoPanner();
  s.pan.value = clamp(p, -1, 1);
  return s;
}
// a decaying burst: [attack, decay] envelope on a gain node
function env(g, t0, peak, attack, decay) {
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
}
function burst({
  type = "lowpass",
  f = 1000,
  q = 0.7,
  peak = 0.5,
  attack = 0.002,
  decay = 0.2,
  sweepTo = null,
  pan = 0,
  at = 0,
}) {
  const t0 = ctx.currentTime + at,
    s = noise(),
    b = filt(type, f, q),
    g = gain(),
    p = panner(pan);
  if (sweepTo)
    b.frequency.exponentialRampToValueAtTime(sweepTo, t0 + attack + decay);
  env(g, t0, peak, attack, decay);
  chain(s, b, g, p, master);
  s.start(t0);
  s.stop(t0 + attack + decay + 0.05);
}
function tone({
  type = "sine",
  f = 200,
  to = null,
  peak = 0.3,
  attack = 0.005,
  decay = 0.2,
  pan = 0,
  at = 0,
}) {
  const t0 = ctx.currentTime + at,
    o = ctx.createOscillator(),
    g = gain(),
    p = panner(pan);
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + attack + decay);
  env(g, t0, peak, attack, decay);
  chain(o, g, p, master);
  o.start(t0);
  o.stop(t0 + attack + decay + 0.05);
}

// ---------------------------------------------------------------- one-shots
// kind: which gun (guns.js) — each has its own crack, body, thump, the clack
// of its action and a tail rolling off the walls. No two shots are quite the
// same (v). last: 0 … 1 as the magazine runs out — a hollow click comes
// through, so you hear it before you're empty.
const SHOT = {
  pistol: { crack: [1000, 0.9, 0.06], body: [2600, 0.6, 0.22, 320], thump: [155, 48, 0.65, 0.13], clack: [3400, 0.16, 0.035], tail: [1100, 0.13, 0.5] },
  smg: { crack: [1400, 0.72, 0.04], body: [3000, 0.45, 0.13, 520], thump: [185, 68, 0.48, 0.075], clack: [4200, 0.15, 0.025], tail: [1300, 0.06, 0.28] },
  rifle: { crack: [1150, 0.95, 0.055], body: [2700, 0.65, 0.2, 280], thump: [125, 40, 0.8, 0.12], clack: [3000, 0.16, 0.035], tail: [950, 0.11, 0.5] },
  shotgun: { crack: [650, 0.95, 0.1], body: [1600, 0.9, 0.45, 160], thump: [95, 30, 1, 0.28], clack: null, tail: [700, 0.26, 1.1] },
  sniper: { crack: [1500, 1, 0.06], body: [3200, 0.85, 0.4, 220], thump: [85, 27, 1, 0.34], clack: null, tail: [800, 0.32, 1.5] },
};
export function gunshot(kind = "pistol", last = 0) {
  if (!live()) return;
  const S = SHOT[kind] || SHOT.pistol, v = 0.94 + Math.random() * 0.12;
  burst({ type: "highpass", f: S.crack[0] * v, peak: S.crack[1], attack: 0.001, decay: S.crack[2] });
  burst({ type: "lowpass", f: S.body[0] * v, peak: S.body[1], attack: 0.001, decay: S.body[2], sweepTo: S.body[3] });
  tone({ f: S.thump[0] * v, to: S.thump[1], peak: S.thump[2], attack: 0.002, decay: S.thump[3] });
  if (S.clack) burst({ type: "bandpass", f: S.clack[0] * v, q: 4, peak: S.clack[1], attack: 0.001, decay: S.clack[2], at: 0.035 });
  burst({ type: "lowpass", f: S.tail[0] * v, peak: S.tail[1], attack: 0.03, decay: S.tail[2], sweepTo: 180, at: 0.04 });
  if (last > 0) tone({ type: "square", f: 1500 + 700 * last, peak: 0.05 + 0.07 * last, attack: 0.001, decay: 0.03 });
  if (kind === "shotgun") {
    // the pump
    burst({ type: "bandpass", f: 2600, q: 3, peak: 0.28, attack: 0.002, decay: 0.05, at: 0.42 });
    burst({ type: "bandpass", f: 1900, q: 3, peak: 0.34, attack: 0.002, decay: 0.06, at: 0.56 });
  } else if (kind === "sniper") {
    // the bolt: up and back, forward and down
    burst({ type: "bandpass", f: 2700, q: 4, peak: 0.24, attack: 0.002, decay: 0.045, at: 0.55 });
    burst({ type: "bandpass", f: 2000, q: 4, peak: 0.28, attack: 0.002, decay: 0.05, at: 0.68 });
    burst({ type: "bandpass", f: 2400, q: 4, peak: 0.26, attack: 0.002, decay: 0.045, at: 0.92 });
  }
}
// A round stopped by the Nightjar's armour: a dull knock with a ring to it.
export function armourHit() {
  if (!live()) return;
  const v = 0.9 + Math.random() * 0.25;
  burst({ type: "bandpass", f: 1900 * v, q: 2, peak: 0.5, attack: 0.001, decay: 0.03 });
  tone({ type: "triangle", f: 620 * v, to: 540 * v, peak: 0.2, attack: 0.001, decay: 0.16 });
  tone({ f: 170 * v, to: 90, peak: 0.3, attack: 0.001, decay: 0.08 });
}
// Your shot landing: a dry tick; a head, a bright "dink"; a last hit, a thump
// under it. (kind: "hit", "head" or "kill")
export function hitTick(kind = "hit", head = false) {
  if (!live()) return;
  burst({ type: "bandpass", f: 3300, q: 2.5, peak: 1.6, attack: 0.001, decay: 0.03 });
  tone({ type: "triangle", f: 1250, to: 760, peak: 0.5, attack: 0.001, decay: 0.045 });
  if (head) {
    tone({ f: 2350, to: 2250, peak: 0.42, attack: 0.001, decay: 0.2 });
    tone({ f: 3710, peak: 0.18, attack: 0.001, decay: 0.12 });
  }
  if (kind === "kill") {
    tone({ f: 210, to: 70, peak: 0.5, attack: 0.002, decay: 0.13, at: 0.03 });
    tone({ type: "triangle", f: 880, to: 620, peak: 0.16, attack: 0.002, decay: 0.09, at: 0.055 });
  }
}
// Reloading, a step at a time: 0 the magazine out · 1 the new one in · 2 the
// slide / bolt racked · 3 a single shell pushed in
export function reload(step = 0) {
  if (!live()) return;
  const c = (f, peak, decay, at = 0) => burst({ type: "bandpass", f, q: 4, peak: peak * 3, attack: 0.002, decay, at });
  if (step === 0) {
    c(1700, 0.24, 0.035);
    c(850, 0.22, 0.08, 0.06);
  } else if (step === 1) {
    c(900, 0.3, 0.05);
    c(1500, 0.32, 0.04, 0.07);
  } else if (step === 2) {
    c(2300, 0.3, 0.045);
    c(2900, 0.34, 0.04, 0.11);
  } else {
    c(1250, 0.26, 0.04);
    c(2100, 0.2, 0.03, 0.06);
  }
}
// the sights coming up (a rustle), and a spent case on the ground
export function sightsUp() {
  if (live()) burst({ type: "bandpass", f: 1500, q: 0.8, peak: 0.2, attack: 0.02, decay: 0.07 });
}
export function brass() {
  if (live()) tone({ type: "triangle", f: 4200 + Math.random() * 1500, peak: 0.07, attack: 0.001, decay: 0.07 });
}
// pulling the trigger on an empty magazine
export function dryFire() {
  if (!live()) return;
  burst({ type: "bandpass", f: 3000, q: 5, peak: 0.2, attack: 0.001, decay: 0.03 });
}
export function explosion(dist = 0, scale = 1, pan = 0) {
  if (!live()) return;
  const k = clamp(1 - dist / 260, 0.08, 1) * clamp(scale, 0.4, 1.3);
  if (bufs.explosion) {
    // the recorded blast: quieter and duller the further away it is,
    // placed left/right, slightly varied in pitch each time
    const t0 = ctx.currentTime, src = ctx.createBufferSource();
    src.buffer = bufs.explosion;
    src.playbackRate.value = (0.92 + Math.random() * 0.14) * (scale < 0.8 ? 1.1 : 1);
    const lp = filt("lowpass", 900 + 11000 * k * k, 0.7), g = gain(0.95 * k), p = panner(pan);
    chain(src, lp, g, p, master);
    src.start(t0);
    return;
  }
  burst({
    type: "lowpass",
    f: 1800,
    peak: 0.9 * k,
    attack: 0.004,
    decay: 1.6,
    sweepTo: 90,
    pan,
  });
  tone({ f: 70, to: 22, peak: 0.85 * k, attack: 0.01, decay: 1.2, pan });
  burst({
    type: "bandpass",
    f: 3000,
    q: 0.5,
    peak: 0.25 * k,
    attack: 0.001,
    decay: 0.25,
    pan,
  });
  // debris patter afterwards
  for (let i = 0; i < 6; i++)
    burst({
      type: "bandpass",
      f: 900 + Math.random() * 1800,
      q: 2,
      peak: 0.07 * k,
      decay: 0.06,
      at: 0.35 + Math.random() * 0.9,
      pan,
    });
}
// what = "vehicle" (hit another vehicle) or "wall" (anything else solid)
export function crash(impact, what = "wall") {
  if (!live()) return;
  const v = clamp(impact / 30, 0.12, 1);
  const vary = 0.94 + Math.random() * 0.12;
  if (playShot(what === "vehicle" ? "carHit" : "wallHit", 0.35 + 0.65 * v, { rate: vary, bright: 2500 + 17500 * v })) return;
  burst({
    type: "lowpass",
    f: 900 + impact * 60,
    peak: 0.85 * v,
    attack: 0.002,
    decay: 0.55,
  });
  for (const [f, type] of [
    [140 + Math.random() * 60, "square"],
    [430 + Math.random() * 200, "triangle"],
  ]) {
    tone({ type, f, to: f * 0.45, peak: 0.16 * v, decay: 0.45 });
  }
  for (let i = 0; i < 4; i++)
    burst({
      type: "bandpass",
      f: 2500 + Math.random() * 2500,
      q: 3,
      peak: 0.12 * v,
      decay: 0.08,
      at: 0.05 + Math.random() * 0.3,
    });
}
// A light knock: brushing a wall, nudging another car (impact ~2.5–5 m/s).
// An enemy's gun: duller and quieter with distance.
export function enemyShot(dist = 20, pan = 0) {
  if (!live()) return;
  const k = clamp(1 - dist / 150, 0.08, 1);
  burst({ type: "lowpass", f: 1500 + 3500 * k, peak: 0.75 * k, attack: 0.001, decay: 0.1, pan });
  burst({ type: "bandpass", f: 260, q: 1.2, peak: 0.45 * k, attack: 0.002, decay: 0.22, pan });
}
// A tank's gun: a crack and a long low boom. tankLock: its turret clunking to
// a stop on you, a moment before.
export function cannon(dist = 60, pan = 0) {
  if (!live()) return;
  const k = clamp(1 - dist / 420, 0.15, 1);
  burst({ type: "lowpass", f: 900 + 3200 * k, peak: 0.9 * k, attack: 0.001, decay: 0.16, pan });
  burst({ type: "lowpass", f: 240, q: 0.9, peak: 1.0 * k, attack: 0.004, decay: 0.85, sweepTo: 60, pan });
  tone({ type: "sine", f: 74, to: 30, peak: 0.6 * k, attack: 0.004, decay: 0.7, pan });
}
export function tankLock(dist = 60, pan = 0) {
  if (!live()) return;
  const k = clamp(1 - dist / 170, 0.2, 1);
  for (const at of [0, 0.13]) {
    burst({ type: "bandpass", f: 1250, q: 5, peak: 0.6 * k, attack: 0.001, decay: 0.06, pan, at });
    tone({ type: "square", f: 170, to: 120, peak: 0.12 * k, attack: 0.002, decay: 0.09, pan, at });
  }
}
// An animal's growl (rate: lower = bigger beast) — a rough, pulsing rumble.
export function growl(dist = 20, pan = 0, rate = 1, loud = 1) {
  if (!live()) return;
  const k = clamp(1 - dist / 120, 0.05, 1) * loud;
  const f = 95 * rate;
  for (let i = 0; i < 5; i++) {
    burst({ type: "bandpass", f: f * (1.6 + Math.random() * 0.6), q: 2.5, peak: 0.45 * k, attack: 0.02, decay: 0.12, pan, at: i * 0.11 });
    tone({ type: "sawtooth", f: f * (0.95 + Math.random() * 0.1), to: f * 0.8, peak: 0.12 * k, attack: 0.02, decay: 0.12, pan, at: i * 0.11 });
  }
}
// A dragon's roar (isles: dragon.js): long and low, a rasping snarl over a
// falling rumble; carries a long way (dist in metres).
export function roar(dist = 100, pan = 0) {
  if (!live()) return;
  const k = clamp(1 - dist / 1400, 0.06, 1);
  // the recording (sound/dragon-roar.mp3): fainter and duller further off, a
  // touch of pitch difference each time; the synth below until it has loaded
  if (playShot("roar", 0.95 * k, { rate: 0.94 + Math.random() * 0.1, pan, bright: 900 + 19000 * k * k })) return;
  burst({ type: "bandpass", f: 520, q: 1.4, peak: 0.42 * k, attack: 0.12, decay: 1.5, sweepTo: 180, pan });
  burst({ type: "lowpass", f: 260, q: 0.8, peak: 0.55 * k, attack: 0.2, decay: 1.7, sweepTo: 90, pan });
  tone({ type: "sawtooth", f: 92, to: 48, peak: 0.16 * k, attack: 0.15, decay: 1.6, pan });
  tone({ type: "sawtooth", f: 61, to: 37, peak: 0.12 * k, attack: 0.2, decay: 1.7, pan });
  for (let i = 0; i < 6; i++) burst({ type: "bandpass", f: 300 + Math.random() * 300, q: 3, peak: 0.2 * k, attack: 0.03, decay: 0.16, pan, at: 0.15 + i * 0.2 });
}
// A great wing-beat close by: a deep whoomph.
export function wingbeat(dist = 30, pan = 0) {
  if (!live()) return;
  const k = clamp(1 - dist / 160, 0, 1);
  if (k <= 0) return;
  burst({ type: "lowpass", f: 320, q: 0.7, peak: 0.5 * k, attack: 0.05, decay: 0.32, sweepTo: 90, pan });
}
// Horses (the isles: horse.js). One hoof striking the ground: a hollow
// knock over a dull thud, harder at a gallop (hard 0…1), fainter further off.
export function hoof(dist = 0, pan = 0, hard = 0.5) {
  if (!live()) return;
  const k = clamp(1 - dist / 60, 0, 1);
  if (k < 0.03) return;
  const f = 330 + 220 * hard + Math.random() * 70;
  tone({ type: "triangle", f, to: f * 0.55, peak: (0.06 + 0.07 * hard) * k, attack: 0.001, decay: 0.05, pan });
  burst({ type: "bandpass", f: 850 + 450 * hard, q: 1.6, peak: (0.04 + 0.05 * hard) * k, attack: 0.001, decay: 0.045, pan });
  burst({ type: "lowpass", f: 200, peak: (0.06 + 0.1 * hard) * k, attack: 0.002, decay: 0.09, pan });
}
// A whinny: a high cry, shaking faster as it falls away, then a breath out.
export function neigh(dist = 0, pan = 0) {
  if (!live()) return;
  const k = clamp(1 - dist / 250, 0.04, 1),
    t0 = ctx.currentTime,
    dur = 1.15;
  const o = ctx.createOscillator(),
    lfo = ctx.createOscillator(),
    lg = gain(0),
    g = gain(),
    bp = filt("bandpass", 1500, 1.2),
    p = panner(pan);
  o.type = "sawtooth";
  o.frequency.setValueAtTime(620, t0);
  o.frequency.linearRampToValueAtTime(1150, t0 + 0.12);
  o.frequency.exponentialRampToValueAtTime(820, t0 + 0.5);
  o.frequency.exponentialRampToValueAtTime(430, t0 + dur);
  lfo.frequency.setValueAtTime(11, t0);
  lfo.frequency.linearRampToValueAtTime(17, t0 + dur);
  lg.gain.setValueAtTime(40, t0);
  lg.gain.linearRampToValueAtTime(110, t0 + dur);
  lfo.connect(lg);
  lg.connect(o.frequency);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(0.15 * k, t0 + 0.06);
  g.gain.setValueAtTime(0.15 * k, t0 + 0.6);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  chain(o, bp, g, p, master);
  o.start(t0);
  lfo.start(t0);
  o.stop(t0 + dur + 0.05);
  lfo.stop(t0 + dur + 0.05);
  burst({ type: "bandpass", f: 700, q: 0.8, peak: 0.12 * k, attack: 0.02, decay: 0.3, pan, at: dur - 0.05 });
}
// A snort: air blown hard through the nose.
export function snort(dist = 0, pan = 0) {
  if (!live()) return;
  const k = clamp(1 - dist / 80, 0, 1);
  if (k < 0.03) return;
  burst({ type: "bandpass", f: 650, q: 1.1, peak: 0.2 * k, attack: 0.01, decay: 0.22, sweepTo: 300, pan });
  burst({ type: "lowpass", f: 400, peak: 0.12 * k, attack: 0.01, decay: 0.18, pan, at: 0.12 });
}
// The dragon's fire, from the recording (sound/dragon-fire-breath.mp3): each
// breath plays it from the start (the whoosh as it catches), then loops its
// steady middle for as long as the breath lasts, and fades out when it stops.
// The middle is found from the loudness when it loads (from where it first
// gets to half its loudest to where it last is), so a fade-out at the end of
// the file never makes the loop dip. → false until it has loaded (dragon.js
// then uses the synth flame below).
const FIRE = { loop: null };
function analyseFire(buf) {
  const d = buf.getChannelData(0),
    W = Math.round(buf.sampleRate * 0.05),
    rms = [];
  for (let i = 0; i + W <= d.length; i += W) {
    let s = 0;
    for (let k = i; k < i + W; k++) s += d[k] * d[k];
    rms.push(Math.sqrt(s / W));
  }
  const peak = Math.max(...rms, 1e-6);
  const a = rms.findIndex((r) => r >= peak * 0.5),
    b = rms.length - 1 - [...rms].reverse().findIndex((r) => r >= peak * 0.5);
  const s0 = (a + 6) * 0.05, // (a moment past the catch)
    s1 = (b + 1) * 0.05;
  FIRE.loop = s1 - s0 > 1 ? [s0, s1] : [0, buf.duration];
  FIRE.gain = clamp(0.22 / peak, 0.3, 2.5); // (levelled: as loud whatever the file's level)
  console.info(`dragon fire sound: loop ${FIRE.loop.map((x) => x.toFixed(2)).join("–")} s of ${buf.duration.toFixed(2)} s, level ×${FIRE.gain.toFixed(2)}`);
}
let fireSrc = null,
  fireG = null;
export function fireBreath(on) {
  if (!ctx || !bufs.fire || !FIRE.loop) return false;
  const t = ctx.currentTime;
  if (on && !fireSrc) {
    fireSrc = ctx.createBufferSource();
    fireSrc.buffer = bufs.fire;
    fireSrc.loop = true;
    fireSrc.loopStart = FIRE.loop[0];
    fireSrc.loopEnd = FIRE.loop[1];
    fireSrc.playbackRate.value = 0.96 + Math.random() * 0.08; // (never quite the same twice)
    fireG = gain(0);
    chain(fireSrc, fireG, master);
    fireG.gain.setTargetAtTime(0.9 * FIRE.gain, t, 0.03);
    fireSrc.start(t, 0);
  } else if (!on && fireSrc) {
    const s = fireSrc;
    fireG.gain.cancelScheduledValues(t);
    fireG.gain.setTargetAtTime(0, t, 0.12); // (it dies away)
    s.stop(t + 0.9);
    fireSrc = fireG = null;
  }
  return true;
}
// The synth fire (until the recording has loaded): a roaring rush of flame
// (played every ~0.2 s while it breathes, each overlapping the last).
export function flame(dist = 0, pan = 0) {
  if (!live()) return;
  const k = clamp(1 - dist / 400, 0, 1);
  if (k <= 0) return;
  burst({ type: "bandpass", f: 900 + Math.random() * 300, q: 0.9, peak: 0.26 * k, attack: 0.04, decay: 0.32, sweepTo: 420, pan });
  burst({ type: "lowpass", f: 300, q: 0.7, peak: 0.34 * k, attack: 0.05, decay: 0.3, sweepTo: 140, pan });
}
// Things burning round you (fire.js): a low rush of air and wood cracking.
// level 0 to 1, told every frame; made the first time anything burns.
let blaze = null, blazeAt = -1, blazeT = 0;
export function burning(level) {
  if (!ctx || (!blaze && level <= 0)) return;
  if (!blaze) {
    const N = ctx.sampleRate * 4, b = ctx.createBuffer(1, N, ctx.sampleRate), d = b.getChannelData(0);
    let low = 0;
    for (let i = 0; i < N; i++) {
      low += (Math.random() * 2 - 1 - low) * 0.035;
      d[i] = low * 1.5;
    }
    for (let k = 0; k < 110; k++) {
      const at = Math.floor(Math.random() * (N - 900)), n = 60 + Math.random() * 700, a = 0.1 + 0.6 * Math.random() ** 3;
      for (let i = 0; i < n; i++) d[at + i] += (Math.random() * 2 - 1) * a * (1 - i / n) ** 3;
    }
    const s = ctx.createBufferSource(), g = gain(0);
    s.buffer = b;
    s.loop = true;
    chain(s, g, master);
    s.start();
    blaze = g;
  }
  const t = ctx.currentTime;
  if (Math.abs(level - blazeAt) < 0.01 || t < blazeT) return;
  blazeAt = level;
  blazeT = t + 0.1;
  blaze.gain.setTargetAtTime(level * 0.75, t, 0.25);
}
// You've been hit.
export function hurt() {
  if (!live()) return;
  tone({ type: "sine", f: 95, to: 45, peak: 0.4, decay: 0.16 });
  burst({ type: "lowpass", f: 500, peak: 0.35, decay: 0.1 });
}
// A punch / kick: a swish, and a thud if it lands.
export function punch(landed) {
  if (!live()) return;
  burst({ type: "bandpass", f: 2200, q: 0.8, peak: 0.18, attack: 0.01, decay: 0.08, sweepTo: 900 });
  if (landed) burst({ type: "lowpass", f: 700, peak: 0.7, attack: 0.001, decay: 0.09, at: 0.04 });
}
// Hand-to-hand: the swish of a strike (heavier = lower, longer), the thud of
// it landing (with a low body thump), a guard taking a hit, and a knockout.
export function swish(heavy = false, pan = 0) {
  if (!live()) return;
  burst({ type: "bandpass", f: heavy ? 1500 : 2400, q: 0.9, peak: heavy ? 0.24 : 0.16, attack: 0.012, decay: heavy ? 0.16 : 0.09, sweepTo: heavy ? 500 : 900, pan });
}
export function impact(heavy = false, pan = 0) {
  if (!live()) return;
  burst({ type: "lowpass", f: heavy ? 900 : 1300, peak: heavy ? 0.85 : 0.6, attack: 0.001, decay: heavy ? 0.12 : 0.07, pan });
  burst({ type: "highpass", f: 2500, peak: heavy ? 0.22 : 0.14, attack: 0.001, decay: 0.03, pan });   // the slap of contact
  tone({ f: heavy ? 110 : 150, to: 50, peak: heavy ? 0.55 : 0.3, attack: 0.002, decay: heavy ? 0.16 : 0.09, pan });
}
export function blockHit(pan = 0) {
  if (!live()) return;
  burst({ type: "bandpass", f: 1100, q: 1.4, peak: 0.5, attack: 0.001, decay: 0.06, pan });
  tone({ type: "triangle", f: 230, to: 140, peak: 0.18, attack: 0.002, decay: 0.07, pan });
}
export function knockout(pan = 0) {
  if (!live()) return;
  impact(true, pan);
  tone({ f: 70, to: 32, peak: 0.6, attack: 0.004, decay: 0.45, pan, at: 0.02 });
  burst({ type: "lowpass", f: 400, peak: 0.4, attack: 0.01, decay: 0.3, pan, at: 0.32 });   // body hits the ground
}
// ---- the boxing hall (boxing.js): the bell (n strikes), the count rapped on
// the canvas, and the crowd going up
export function ringBell(n = 1) {
  if (!live()) return;
  for (let i = 0; i < n; i++) {
    for (const [f, a, d] of [[988, 0.22, 1.5], [1480, 0.1, 1.0], [2637, 0.09, 0.7], [3960, 0.05, 0.35]]) tone({ f, peak: a, attack: 0.002, decay: d, at: i * 0.32 });
    burst({ type: "bandpass", f: 3200, q: 2, peak: 0.2, attack: 0.001, decay: 0.04, at: i * 0.32 });
  }
}
export function countKnock() {
  if (!live()) return;
  tone({ f: 120, to: 60, peak: 0.45, attack: 0.002, decay: 0.12 });
  burst({ type: "lowpass", f: 900, peak: 0.35, attack: 0.001, decay: 0.06 });
}
// a crate coming apart
export function smash() {
  if (!live()) return;
  for (const [f, p, at, d] of [[700, 0.75, 0, 0.1], [1700, 0.45, 0.015, 0.07], [1100, 0.4, 0.06, 0.08], [2300, 0.25, 0.11, 0.05], [900, 0.25, 0.19, 0.07], [1500, 0.16, 0.28, 0.05]])
    burst({ type: "bandpass", f, q: 2.2, peak: p, attack: 0.001, decay: d, at });
  tone({ f: 130, to: 55, peak: 0.45, attack: 0.002, decay: 0.16 });
}
// your own heart, when it's going badly; the crowd's stamp, stamp, clap
export function heart() {
  if (!live()) return;
  tone({ f: 62, to: 38, peak: 0.5, attack: 0.008, decay: 0.13 });
  tone({ f: 54, to: 34, peak: 0.36, attack: 0.008, decay: 0.15, at: 0.2 });
}
export function stomp() {
  if (!live()) return;
  for (const at of [0, 0.36]) {
    burst({ type: "lowpass", f: 170, peak: 0.5, attack: 0.004, decay: 0.16, at });
    tone({ f: 70, to: 42, peak: 0.2, attack: 0.004, decay: 0.14, at });
  }
  for (const at of [0.72, 0.735, 0.752]) burst({ type: "bandpass", f: 1500, q: 0.9, peak: 0.17, attack: 0.001, decay: 0.06, at });
}
export function crowd(k = 0.5) {
  if (!live()) return;
  for (const [f, q, p, at] of [[620, 0.9, 0.42, 0], [1150, 1.1, 0.26, 0.06], [1900, 1.4, 0.12, 0.12]])
    burst({ type: "bandpass", f: f * 0.85, q, peak: p * k, attack: 0.22, decay: 1.2 + 1.3 * k, sweepTo: f * 1.12, at });
  // (a few whistles over it, when it's big)
  if (k > 0.6)
    for (let i = 0; i < 3; i++) tone({ f: 1900 + Math.random() * 700, to: 2700 + Math.random() * 500, peak: 0.022, attack: 0.05, decay: 0.28, at: 0.2 + Math.random() * 0.8, pan: Math.random() * 1.4 - 0.7 });
}
export function bump(impact, what = "wall") {
  if (!live()) return;
  const v = clamp((impact - 2) / 4, 0.1, 1);
  playShot(what === "vehicle" ? "carHit" : "wallHit", 0.12 + 0.18 * v, { rate: 1.1 + Math.random() * 0.1, bright: 1800 + 2500 * v });
}
// A pedestrian goes down; quieter / duller with distance, placed left-right.
let deathVoices = 0;
export function npcDeath(dist = 0, pan = 0) {
  if (!live() || dist > 90 || deathVoices >= 3) return;      // an explosion can drop a crowd: cap the overlap
  const k = clamp(1 - dist / 90, 0.15, 1);
  if (playShot("npcDeath", 0.85 * k, { rate: 0.92 + Math.random() * 0.16, pan, bright: 2500 + 15000 * k })) {
    deathVoices++;
    setTimeout(() => deathVoices--, 900);
  }
}
// Someone you've walked right up to says something (shuffled clips).
export function npcTalk(dist = 0, pan = 0) {
  if (!live()) return;
  if (!talkBag.length) {
    talkBag = TALK_FILES.map((_, i) => i).filter((i) => bufs["talk" + i]);
    for (let i = talkBag.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [talkBag[i], talkBag[j]] = [talkBag[j], talkBag[i]]; }
    if (!talkBag.length) return;                              // none loaded yet
  }
  const k = clamp(1 - dist / 8, 0.4, 1);
  playShot("talk" + talkBag.pop(), 0.75 * k, { rate: 0.95 + Math.random() * 0.1, pan });
}
// ---------------------------------------------------------------- under water
// k: 0 (in the air) … 1 (head right under). Every sound is low-passed down
// to a dull thud, and a deep, slowly swelling hum of the sea fades in.
let uwK = 0, uwSrc = null, uwG = null, uwLfo = null;
export function setUnderwater(k) {
  if (!live() || !uwF) return;
  k = clamp(k, 0, 1);
  if (Math.abs(k - uwK) < 0.01) return;
  uwK = k;
  const t = ctx.currentTime;
  uwF.frequency.setTargetAtTime(22000 * Math.pow(420 / 22000, k), t, 0.08);
  if (!uwSrc && k > 0) {
    uwSrc = noise(true);
    const lp = filt("lowpass", 240, 0.9);
    uwG = gain(0);
    // a slow swell in the hum
    uwLfo = ctx.createOscillator();
    uwLfo.frequency.value = 0.13;
    const depth = gain(0.035);
    chain(uwLfo, depth, uwG.gain);
    uwLfo.start();
    chain(uwSrc, lp, uwG, outBus);
    uwSrc.start(0, Math.random() * 1.5);
  }
  if (uwG) uwG.gain.setTargetAtTime(muted ? 0 : 0.11 * k, t, 0.25);
}
// a breath let out under water: a few bubbles glugging up (big = a lot of them)
export function bubbles(big = false) {
  if (!live()) return;
  const n = big ? 9 : 3 + Math.floor(Math.random() * 3);
  for (let i = 0; i < n; i++) {
    const f = 260 + Math.random() * (big ? 380 : 520);
    tone({ type: "sine", f, to: f * (1.6 + Math.random() * 0.8), peak: (big ? 0.09 : 0.06) * (0.6 + Math.random() * 0.4), attack: 0.004, decay: 0.05 + Math.random() * 0.05, at: i * (big ? 0.05 : 0.09) + Math.random() * 0.04, pan: (Math.random() - 0.5) * 0.4 });
  }
}
// one stroke of the arms under water: a soft rush of water
export function strokeUnder(strong = false) {
  if (!live()) return;
  burst({ type: "lowpass", f: 700, peak: strong ? 0.2 : 0.12, attack: 0.08, decay: 0.45, sweepTo: 250 });
}
// ---------------------------------------------------------------- down in the sewers
// Everything echoes off the brick (a convolver fed from the master bus, its
// tail straight out), water runs in the channel, drips fall here and there,
// and now and then something gurgles in the dark. sewerK: 0 (up in the
// street) … 1 (down there).
let echoIn = null, sewerK = 0, sw = null;
function makeEcho() {
  const conv = ctx.createConvolver(), len = Math.floor(ctx.sampleRate * 2.6), ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = ir.getChannelData(c);
    for (let i = 0; i < len; i++) {
      const t = i / ctx.sampleRate;
      d[i] = (Math.random() * 2 - 1) * Math.exp(-t * 2.1) * Math.min(1, t / 0.01) * 0.5;
    }
    // (the first slaps back off the barrel's walls)
    for (const [at, a] of [[0.027, 0.55], [0.049, 0.4], [0.083, 0.3], [0.121, 0.2]]) d[Math.floor((at + c * 0.004) * ctx.sampleRate)] += a;
  }
  conv.buffer = ir;
  echoIn = gain(0);
  master.connect(echoIn);
  chain(echoIn, conv, filt("lowpass", 3600, 0.5), gain(0.8), uwF);
}
function makeSewerLoops() {
  const n = noise(true), bp = filt("bandpass", 800, 0.45), lp = filt("lowpass", 2600, 0.5), g = gain(0);
  // (the water's rush swells and falls a little)
  const lfo = ctx.createOscillator(), depth = gain(0.012);
  lfo.frequency.value = 0.21;
  chain(lfo, depth, g.gain);
  lfo.start();
  chain(n, bp, lp, g, master);
  n.start(0, Math.random() * 1.5);
  sw = { g, bp, dripT: 0.5, gurgT: 3 };
}
function drip() {
  const f = 1300 + Math.random() * 1700, pan = Math.random() * 1.6 - 0.8, peak = 0.015 + Math.random() * 0.045;
  tone({ type: "sine", f, to: f * (1.4 + Math.random() * 0.5), peak, attack: 0.002, decay: 0.05 + Math.random() * 0.05, pan });
  if (Math.random() < 0.4) tone({ type: "sine", f: f * 1.7, to: f * 2.2, peak: peak * 0.35, attack: 0.002, decay: 0.03, pan, at: 0.06 + Math.random() * 0.05 });
}
function gurgle(k) {
  const n = 3 + Math.floor(Math.random() * 5), pan = Math.random() * 1.4 - 0.7;
  for (let i = 0; i < n; i++) {
    const f = 140 + Math.random() * 260;
    tone({ type: "sine", f, to: f * (1.5 + Math.random()), peak: (0.025 + Math.random() * 0.03) * (0.5 + k), attack: 0.01, decay: 0.06 + Math.random() * 0.08, pan, at: i * (0.07 + Math.random() * 0.08) });
  }
}
// w: { water, sky } from sewers.js, or null (not down there)
function sewerAmbience(dt, w) {
  const t = ctx.currentTime, k = w ? 1 : 0;
  if (k && !echoIn) makeEcho();
  if (echoIn && k !== sewerK) echoIn.gain.setTargetAtTime(0.6 * k, t, k ? 0.15 : 0.4);
  sewerK = k;
  if (!w) {
    if (sw) sw.g.gain.setTargetAtTime(0, t, 0.3);
    return;
  }
  if (!sw) makeSewerLoops();
  sw.g.gain.setTargetAtTime(muted ? 0 : 0.025 + 0.075 * w.water, t, 0.5);
  sw.bp.frequency.setTargetAtTime(520 + 520 * w.water, t, 0.6);
  if ((sw.dripT -= dt) <= 0) {
    sw.dripT = 0.25 + Math.random() * 1.5;
    drip();
  }
  if ((sw.gurgT -= dt) <= 0) {
    sw.gurgT = 4 + Math.random() * 9;
    gurgle(w.water);
  }
}
// a rat: a few quick high squeaks (dist: how far off, m)
export function squeak(dist = 5, pan = 0) {
  if (!live()) return;
  const k = clamp(1 - dist / 28, 0.05, 1), n = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < n; i++) {
    const f = 3300 + Math.random() * 1900;
    tone({ type: "triangle", f, to: f * (0.8 + Math.random() * 0.35), peak: 0.05 * k, attack: 0.004, decay: 0.045 + Math.random() * 0.05, at: i * (0.06 + Math.random() * 0.04), pan });
  }
  // (and the patter of its feet)
  for (let i = 0; i < 5; i++) burst({ type: "bandpass", f: 3800, q: 2, peak: 0.012 * k, decay: 0.012, at: 0.05 + i * 0.035, pan });
}
// ---------------------------------------------------------------- sea life
// (the calls only heard under water go straight out, past the muffle)
function outTone(dest, { type = "sine", f, to = null, mid = null, peak, attack, decay, at = 0, vib = 0, pan = 0 }) {
  const t0 = ctx.currentTime + at, o = ctx.createOscillator(), g = gain(), p = panner(pan);
  o.type = type;
  o.frequency.setValueAtTime(f, t0);
  if (mid) o.frequency.linearRampToValueAtTime(mid, t0 + (attack + decay) * 0.45);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t0 + attack + decay);
  if (vib) {
    const l = ctx.createOscillator(), lg = gain(vib);
    l.frequency.value = 5.5;
    chain(l, lg, o.frequency);
    l.start(t0);
    l.stop(t0 + attack + decay + 0.1);
  }
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t0 + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + attack + decay);
  chain(o, g, p, dest);
  o.start(t0);
  o.stop(t0 + attack + decay + 0.1);
}
// kind: "song" (a whale, far off and low), "dolphin" (clicks and a whistle),
// "blow" (a whale breathing out at the surface), "splash" (a dolphin's leap)
export function seaSound(kind, dist = 20) {
  if (!live()) return;
  if (kind === "song") {
    const k = clamp(1 - dist / 230, 0.08, 1) * 0.16, f = 110 + Math.random() * 90;
    outTone(outBus, { f, mid: f * (1.6 + Math.random() * 0.6), to: f * (1.05 + Math.random() * 0.3), peak: k, attack: 1.2, decay: 2.6, vib: 4 });
    outTone(outBus, { f: f * 2, mid: f * 3.2, to: f * 2.2, peak: k * 0.35, attack: 1.3, decay: 2.4, vib: 6 });
    if (Math.random() < 0.6) outTone(outBus, { f: f * 1.4, to: f * 0.7, peak: k * 0.7, attack: 0.6, decay: 1.8, at: 3.6, vib: 3 });
  } else if (kind === "dolphin") {
    const k = clamp(1 - dist / 50, 0.1, 1) * 0.07, pan = (Math.random() - 0.5) * 0.8;
    const n = 6 + Math.floor(Math.random() * 10);
    for (let i = 0; i < n; i++) outTone(outBus, { type: "square", f: 2600 + Math.random() * 800, peak: k * 0.5, attack: 0.001, decay: 0.012, at: i * 0.035, pan });
    const f = 4200 + Math.random() * 2000;
    outTone(outBus, { f, mid: f * 1.5, to: f * 0.9, peak: k, attack: 0.05, decay: 0.55, at: n * 0.035 + 0.1, vib: 300, pan });
  } else if (kind === "blow") {
    const k = clamp(1 - dist / 160, 0.05, 1);
    burst({ type: "bandpass", f: 900, q: 0.6, peak: 0.35 * k, attack: 0.05, decay: 1.3, sweepTo: 500 });
  } else if (kind === "splash") {
    const k = clamp(1 - dist / 90, 0.05, 1);
    burst({ type: "lowpass", f: 1800, peak: 0.3 * k, attack: 0.005, decay: 0.45, sweepTo: 400 });
  }
}
// a shark's bite: a heavy wet crunch
export function sharkBite() {
  if (!live()) return;
  burst({ type: "lowpass", f: 900, peak: 0.7, attack: 0.004, decay: 0.35, sweepTo: 120 });
  tone({ type: "sawtooth", f: 90, to: 45, peak: 0.25, attack: 0.005, decay: 0.25 });
}
// Landing in water; speed = how fast you were falling.
export function splash(speed = 8) {
  if (!live()) return;
  const k = clamp(speed / 20, 0.35, 1);
  if (playShot("splash", 0.45 + 0.5 * k, { rate: 1.08 - k * 0.12 + Math.random() * 0.06 })) return;
  burst({ type: "lowpass", f: 1400, peak: 0.5 * k, attack: 0.005, decay: 0.6, sweepTo: 300 });
  for (let i = 0; i < 6; i++) burst({ type: "bandpass", f: 1200 + Math.random() * 2500, q: 3, peak: 0.08 * k, decay: 0.05, at: 0.15 + Math.random() * 0.6 });
}
export function webShot(strength = 1) {
  if (!live()) return;
  burst({
    type: "bandpass",
    f: 3500,
    q: 1.4,
    peak: 0.35 * strength,
    attack: 0.003,
    decay: 0.14,
    sweepTo: 700,
  });
  tone({
    type: "triangle",
    f: 1400,
    to: 380,
    peak: 0.08 * strength,
    decay: 0.12,
  });
}
export function footstep(running) {
  if (!live()) return;
  // (down in the sewers: a wet slap on the stone)
  if (sewerK > 0.5) burst({ type: "highpass", f: 1400, peak: running ? 0.06 : 0.035, attack: 0.002, decay: 0.06 });
  burst({
    type: "lowpass",
    f: running ? 900 : 650,
    peak: running ? 0.16 : 0.09,
    attack: 0.002,
    decay: 0.07,
  });
  burst({
    type: "bandpass",
    f: 2200,
    q: 1,
    peak: running ? 0.03 : 0.015,
    decay: 0.03,
  });
}
export function land(speed) {
  if (!live()) return;
  const k = clamp(speed / 25, 0.2, 1);
  tone({ f: 95, to: 38, peak: 0.55 * k, decay: 0.22 });
  burst({ type: "lowpass", f: 500, peak: 0.4 * k, decay: 0.25 });
}
export function door() {
  if (!live()) return;
  tone({ type: "triangle", f: 160, to: 70, peak: 0.25, decay: 0.12 });
  burst({ type: "lowpass", f: 1200, peak: 0.25, decay: 0.08 });
  burst({ type: "bandpass", f: 3000, q: 3, peak: 0.05, decay: 0.03, at: 0.02 });
}
export function blip() {
  if (!live()) return;
  tone({ type: "sine", f: 880, to: 1320, peak: 0.05, decay: 0.08 });
}
// A big bronze bell: a low strike with a few inharmonic partials ringing out.
export function bell(dist = 0, pan = 0) {
  if (!live()) return;
  const k = clamp(1 - dist / 400, 0.15, 1);
  const f0 = 146;
  for (const [m, a, d] of [[1, 0.32, 4.5], [2.0, 0.16, 3.2], [2.76, 0.1, 2.4], [5.4, 0.05, 1.2], [0.5, 0.14, 5.5]])
    tone({ type: "sine", f: f0 * m, peak: a * k, attack: 0.004, decay: d, pan });
  burst({ type: "bandpass", f: 900, q: 2, peak: 0.12 * k, attack: 0.001, decay: 0.06, pan });
}
// A steam whistle: three reedy notes held together, breathy, ~1.5 s
// (dist: how far off it blows, m; long: the long blast as it sets off)
export function trainWhistle(dist = 0, pan = 0, long = false) {
  if (!live()) return;
  const k = clamp(1 - dist / 900, 0.1, 1),
    t0 = ctx.currentTime,
    hold = long ? 1.6 : 0.8;
  const shape = (g, peak) => {
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(peak, t0 + 0.09);
    g.gain.setValueAtTime(peak, t0 + hold);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + hold + 0.35);
  };
  for (const [f, a] of [[466, 0.05], [587, 0.04], [698, 0.035]]) {
    const o = ctx.createOscillator(),
      g = gain(),
      p = panner(pan);
    o.type = "triangle";
    o.frequency.setValueAtTime(f * 0.94, t0);
    o.frequency.exponentialRampToValueAtTime(f, t0 + 0.12);
    shape(g, a * k);
    chain(o, g, p, master);
    o.start(t0);
    o.stop(t0 + hold + 0.45);
  }
  const s = noise(true),
    b = filt("bandpass", 1500, 1.2),
    g = gain(),
    p = panner(pan);
  shape(g, 0.05 * k);
  chain(s, b, g, p, master);
  s.start(t0);
  s.stop(t0 + hold + 0.45);
}
// One chuff of a steam engine (loud: 0 … 1)
export function chuff(loud = 1, pan = 0) {
  if (!live()) return;
  burst({ type: "lowpass", f: 700, q: 0.8, peak: 0.12 * loud, attack: 0.006, decay: 0.16, sweepTo: 260, pan });
  burst({ type: "bandpass", f: 2400, q: 1.5, peak: 0.035 * loud, attack: 0.004, decay: 0.1, pan });
}
// Your phone buzzing with a message / call.
export function phoneBuzz() {
  if (!live()) return;
  for (let i = 0; i < 2; i++) {
    tone({ type: "square", f: 180, peak: 0.035, attack: 0.01, decay: 0.16, at: i * 0.28 });
    tone({ type: "sine", f: 1320, peak: 0.04, attack: 0.005, decay: 0.09, at: i * 0.28 });
  }
}
// One tick of a countdown (higher and sharper in the last seconds).
export function tick(urgent = false) {
  if (!live()) return;
  tone({ type: "triangle", f: urgent ? 1560 : 1040, peak: urgent ? 0.07 : 0.04, attack: 0.002, decay: 0.05 });
}

// ---------------------------------------------------------------- engine
// pitch range (Hz at idle / redline), gears, waveform and how gritty it is
const ENGINES = {
  boat: {
    idle: 40,
    top: 150,
    gears: 1,
    wave: "sawtooth",
    grit: 0.4,
    lp: [600, 2400],
    vol: 0.5,
  },
  car: {
    idle: 34,
    top: 150,
    gears: 5,
    wave: "sawtooth",
    grit: 0.25,
    lp: [700, 3200],
    vol: 0.5,
  },
  SUV: {
    idle: 30,
    top: 125,
    gears: 5,
    wave: "sawtooth",
    grit: 0.3,
    lp: [600, 2600],
    vol: 0.55,
  },
  van: {
    idle: 26,
    top: 105,
    gears: 5,
    wave: "sawtooth",
    grit: 0.4,
    lp: [500, 2200],
    vol: 0.55,
  },
  truck: {
    idle: 20,
    top: 80,
    gears: 6,
    wave: "sawtooth",
    grit: 0.6,
    lp: [380, 1600],
    vol: 0.65,
  },
  bus: {
    idle: 21,
    top: 78,
    gears: 4,
    wave: "sawtooth",
    grit: 0.55,
    lp: [380, 1500],
    vol: 0.65,
  },
  "double-decker": {
    idle: 20,
    top: 74,
    gears: 4,
    wave: "sawtooth",
    grit: 0.6,
    lp: [360, 1400],
    vol: 0.65,
  },
  supercar: {
    idle: 48,
    top: 290,
    gears: 6,
    wave: "sawtooth",
    grit: 0.35,
    lp: [900, 5200],
    vol: 0.55,
  },
  bike: {
    idle: 52,
    top: 240,
    gears: 5,
    wave: "square",
    grit: 0.35,
    lp: [800, 3800],
    vol: 0.42,
  },
  superbike: {
    idle: 64,
    top: 340,
    gears: 6,
    wave: "square",
    grit: 0.3,
    lp: [1000, 5600],
    vol: 0.45,
  },
  cruiser: {
    idle: 38,
    top: 170,
    gears: 5,
    wave: "sawtooth",
    grit: 0.45,
    lp: [600, 2600],
    vol: 0.48,
  },
  scooter: {
    idle: 70,
    top: 260,
    gears: 1,
    wave: "square",
    grit: 0.25,
    lp: [900, 3400],
    vol: 0.34,
  },
  "dirt bike": {
    idle: 60,
    top: 300,
    gears: 5,
    wave: "square",
    grit: 0.5,
    lp: [900, 4800],
    vol: 0.42,
  },
};
let eng = null;
ENGINES.nightjar = ENGINES.supercar;
ENGINES.wraith = ENGINES.superbike;
function makeEngine(P) {
  const o1 = ctx.createOscillator(),
    o2 = ctx.createOscillator(),
    sub = ctx.createOscillator();
  o1.type = P.wave;
  o2.type = P.wave;
  sub.type = "sine";
  o2.detune.value = 7;
  const n = noise(true),
    nb = filt("bandpass", 400, 0.8),
    ng = gain(P.grit * 0.5);
  const mix = gain(1),
    lp = filt("lowpass", P.lp[0], 1.2);
  // firing pulses: amplitude-modulate at the firing rate for that chuggy texture
  const trem = gain(0.75),
    lfo = ctx.createOscillator(),
    lfoG = gain(0.25);
  lfo.type = "sine";
  lfo.connect(lfoG);
  lfoG.connect(trem.gain);
  const out = gain(0);
  const g1 = gain(0.45),
    g2 = gain(0.3),
    gs = gain(0.5);
  o1.connect(g1);
  o2.connect(g2);
  sub.connect(gs);
  g1.connect(mix);
  g2.connect(mix);
  gs.connect(mix);
  n.connect(nb);
  nb.connect(ng);
  ng.connect(mix);
  chain(mix, lp, trem, out, master);
  for (const s of [o1, o2, sub, n, lfo]) s.start();
  return {
    P,
    o1,
    o2,
    sub,
    nb,
    ng,
    lp,
    lfo,
    out,
    srcs: [o1, o2, sub, n, lfo],
    rpm: 0,
    alive: true,
  };
}
function killEngine(e, fade = 0.4) {
  if (!e) return;
  const t = ctx.currentTime;
  e.out.gain.setTargetAtTime(0, t, fade / 3);
  e.alive = false;
  setTimeout(
    () => {
      for (const s of e.srcs)
        try {
          s.stop();
        } catch {
          /* already stopped */
        }
    },
    fade * 1000 + 200,
  );
}
// Starter crank and a rev as you get in.
export function engineStart(specName) {
  if (!live()) return;
  if (bufFor(specName)) {
    // the recording's own start-up rev, then the running loop fades in under it
    const S = sampleOf(specName), R = RECORDINGS[S.rec], t0 = ctx.currentTime;
    const one = ctx.createBufferSource(), lp = filt("lowpass", S.bright, 0.7), g = gain(0);
    one.buffer = bufs[S.rec]; one.playbackRate.value = S.rate;
    const v = S.vol * R.gain, seg = R.start[1] - R.start[0], len = seg / S.rate;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(v, t0 + 0.05);
    g.gain.setValueAtTime(v, t0 + Math.max(0.1, len - 0.6));
    g.gain.linearRampToValueAtTime(0, t0 + len);
    chain(one, lp, g, master);
    one.start(t0, R.start[0], seg);
    if (eng) killEngine(eng, 0.1);
    eng = makeSampleEngine(specName);
    eng.name = specName;
    eng.fadeIn = t0 + Math.max(0.3, len - 0.7);
    return;
  }
  const P = ENGINES[specName] || ENGINES.car;
  for (let i = 0; i < 4; i++)
    tone({
      type: "square",
      f: P.idle * 1.4,
      to: P.idle,
      peak: 0.05,
      decay: 0.07,
      at: i * 0.09,
    });
  if (eng) killEngine(eng, 0.1);
  eng = makeEngine(P);
  eng.name = specName;
  eng.rpm = 0.9; // the start-up blip, settles to idle
}

// ---------------------------------------------------------------- loops: wind, horn, traffic, ambience
let loops = null;
// A siren: a sawtooth (and a softer triangle an octave down) swept up and
// down by a slow LFO; lowpassed by distance.
function makeSiren() {
  const o1 = ctx.createOscillator(),
    o2 = ctx.createOscillator(),
    lfo = ctx.createOscillator(),
    depth = gain(330),
    depth2 = gain(165),
    mix2 = gain(0.5),
    lp = filt("lowpass", 1800, 0.8),
    g = gain(0),
    pan = panner(0);
  o1.type = "sawtooth";
  o1.frequency.value = 960;
  o2.type = "triangle";
  o2.frequency.value = 480;
  lfo.type = "sine";
  lfo.frequency.value = 0.3;
  lfo.connect(depth);
  depth.connect(o1.frequency);
  lfo.connect(depth2);
  depth2.connect(o2.frequency);
  o1.connect(lp);
  chain(o2, mix2, lp);
  chain(lp, g, pan, master);
  o1.start();
  o2.start();
  lfo.start();
  return { o1, o2, lfo, lp, g, pan };
}
// A helicopter: blades chopping the air (noise pulsing eleven times a second)
// over the turbine's whine.
function makeRotor() {
  const s = noise(true), lp = filt("lowpass", 420, 0.9), chop = gain(0.5), lfo = ctx.createOscillator(), depth = gain(0.5);
  const whine = ctx.createOscillator(), wg = gain(0.025), g = gain(0), pan = panner(0);
  lfo.type = "sawtooth";
  lfo.frequency.value = 11;
  lfo.connect(depth);
  depth.connect(chop.gain);
  whine.type = "triangle";
  whine.frequency.value = 610;
  chain(s, lp, chop, g);
  chain(whine, wg, g);
  chain(g, pan, master);
  s.start();
  lfo.start();
  whine.start();
  return { lp, g, pan };
}
// ---- party music (nightlife.js's rooftop parties): a little house track
// played live, 124 bpm — kick, clap, hats, a bass line and chord stabs —
// through one bus that's turned down and muffled with distance (more so
// from the street below the roof). Sixteenth notes are scheduled a fraction
// of a second ahead, only while it's audible.
const BPM = 124,
  STEP16 = 60 / BPM / 4;
const BASS = [45, 0, 45, 0, 0, 45, 0, 48, 0, 45, 0, 0, 52, 0, 50, 0];
const CHORDS = [
  [57, 60, 64],
  [53, 57, 60],
  [48, 55, 64],
  [55, 59, 62],
]; // Am F C G
const BASS_ROOT = [0, -4, -9, -2];
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
// Three styles (Scarlet Row's venues pick theirs): house (the clubs, the
// rooftop parties), a swung jazz combo (the lounges) and a pop backing track
// with its "vocal" line on a lead synth (the karaoke bar).
const STYLE_BPM = { house: BPM, jazz: 116, pop: 100, under: 142 };
function makeMusic(style = "house") {
  const bus = gain(0),
    lp = filt("lowpass", 900, 0.8),
    pan = panner(0);
  chain(bus, lp, pan, master);
  return { bus, lp, pan, next: 0, step: 0, on: false, style, step16: 60 / STYLE_BPM[style] / 4 };
}
// a note's envelope into the bus
function voice(M, at, node, peak, a, d) {
  const g = gain(0);
  g.gain.setValueAtTime(0, at);
  g.gain.linearRampToValueAtTime(peak, at + a);
  g.gain.exponentialRampToValueAtTime(0.0008, at + a + d);
  node.connect(g);
  g.connect(M.bus);
  return g;
}
function osc(type, m, at, len, det = 0) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = hz(m);
  o.detune.value = det;
  o.start(at);
  o.stop(at + len);
  return o;
}
function hit(M, at, type, f, q, peak, a, d) {
  const n = noise(),
    b = filt(type, f, q);
  n.connect(b);
  voice(M, at, b, peak, a, d);
  n.start(at);
  n.stop(at + a + d + 0.05);
}
function musicStep(M, step, at) {
  if (M.style === "jazz") return jazzStep(M, step, at);
  if (M.style === "pop") return popStep(M, step, at);
  if (M.style === "under") return underStep(M, step, at);
  const s = step % 16,
    bar = Math.floor(step / 16) % 4;
  const v = (node, peak, a, d) => voice(M, at, node, peak, a, d);
  // kick: four on the floor
  if (s % 4 === 0) {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(150, at);
    o.frequency.exponentialRampToValueAtTime(42, at + 0.13);
    v(o, 0.95, 0.004, 0.28);
    o.start(at);
    o.stop(at + 0.35);
  }
  // clap on two and four
  if (s === 4 || s === 12) hit(M, at, "bandpass", 1400, 1.2, 0.5, 0.003, 0.14);
  // hats: open on the off-beats, a tick on every sixteenth
  {
    const open = s % 4 === 2;
    hit(M, at, "highpass", 7500, 0.7, open ? 0.18 : 0.05, 0.002, open ? 0.12 : 0.03);
  }
  // bass
  if (BASS[s]) {
    const o = osc("sawtooth", BASS[s] + BASS_ROOT[bar], at, 0.22),
      f = filt("lowpass", 420, 4);
    o.connect(f);
    v(f, 0.34, 0.006, 0.17);
  }
  // chord stabs on the off-beats
  if (s === 2 || s === 6 || s === 10 || s === 14) {
    const f = filt("lowpass", 2200, 1);
    for (const m of CHORDS[bar]) for (const det of [-7, 7]) osc("sawtooth", m + 12, at, 0.18, det).connect(f);
    v(f, 0.055, 0.004, 0.13);
  }
}
// ---- under (the fights at Cellar Nine, pit.js): half time, a long sub bass
// that slides, a hard snare on three, hats that stutter
const U_BASS = [[29, 0, 0, 0, 0, 0, 29, 0, 0, 0, 32, 0, 0, 0, 0, 0], [29, 0, 0, 0, 0, 0, 0, 0, 0, 0, 27, 0, 27, 0, 24, 0]];
function underStep(M, step, at) {
  const s = step % 16, bar = Math.floor(step / 16) % 4, m = U_BASS[bar % 2][s];
  if (m) {
    const o = ctx.createOscillator(), f = filt("lowpass", 260, 1);
    o.type = "triangle";
    o.frequency.setValueAtTime(hz(m) * 2.6, at);
    o.frequency.exponentialRampToValueAtTime(hz(m), at + 0.05);
    o.connect(f);
    voice(M, at, f, 0.85, 0.004, 0.55);
    o.start(at);
    o.stop(at + 0.65);
  }
  if (s === 8) {
    hit(M, at, "bandpass", 1900, 0.8, 0.62, 0.001, 0.17);
    hit(M, at, "highpass", 4200, 0.7, 0.2, 0.001, 0.09);
  }
  if (s % 2 === 0 || (bar === 3 && s > 11) || (bar === 1 && s === 7)) hit(M, at, "highpass", 8200, 0.7, s % 4 ? 0.1 : 0.06, 0.001, 0.03);
  // two notes, over and over, like something's wrong
  if (bar % 2 === 0 && (s === 0 || s === 3 || s === 6)) {
    const o = osc("square", s === 3 ? 61 : 60, at, 0.2), f = filt("lowpass", 900, 3);
    o.connect(f);
    voice(M, at, f, 0.07, 0.004, 0.16);
  }
}
// ---- jazz: ii–V–I–VI, walking bass, ride and brushes, Rhodes comping and a
// muted horn line (the off-beat eighths swung late)
const J_CHORDS = [
  [62, 65, 69, 72],
  [59, 62, 65, 67],
  [60, 64, 67, 71],
  [61, 64, 67, 69],
]; // Dm7 G7 Cmaj7 A7
const J_BASS = [
  [38, 41, 45, 48],
  [43, 47, 50, 49],
  [48, 45, 43, 40],
  [45, 49, 47, 39],
];
const J_MEL = [
  [74, 0, 77, 0, 0, 0, 76, 0, 74, 0, 72, 0, 0, 0, 69, 0],
  [71, 0, 0, 0, 74, 0, 77, 0, 0, 0, 76, 0, 74, 0, 0, 0],
  [72, 0, 0, 0, 0, 0, 67, 0, 71, 0, 0, 0, 72, 0, 74, 0],
  [76, 0, 0, 0, 73, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
];
function jazzStep(M, step, at) {
  const s = step % 16,
    bar = Math.floor(step / 16) % 4,
    phrase = Math.floor(step / 64) % 2;
  if (s % 2) return; // (an eighth-note grid)
  if (s % 4 === 2) at += M.step16 * 0.55; // swing
  // walking bass on every beat
  if (s % 4 === 0) {
    const o = osc("triangle", J_BASS[bar][s / 4], at, 0.5),
      f = filt("lowpass", 700, 2);
    o.connect(f);
    voice(M, at, f, 0.5, 0.012, 0.38);
  }
  // ride: ding, ding-a ding, ding-a
  if ([0, 4, 6, 8, 12, 14].includes(s)) hit(M, at, "highpass", 6200, 0.9, s % 4 === 2 ? 0.035 : 0.05, 0.002, 0.26);
  // brushes and the hi-hat foot on two and four
  if (s === 4 || s === 12) {
    hit(M, at, "bandpass", 2600, 0.5, 0.07, 0.03, 0.18);
    hit(M, at, "highpass", 8000, 1, 0.04, 0.001, 0.04);
  }
  // Rhodes: the "Charleston" (one, and the and of two)
  if (s === 0 || s === 6) {
    const f = filt("lowpass", 2400, 0.7);
    for (const m of J_CHORDS[bar]) {
      osc("sine", m, at, 0.9).connect(f);
      osc("triangle", m + 12, at, 0.5, 4).connect(f);
    }
    voice(M, at, f, s ? 0.028 : 0.04, 0.012, s ? 0.4 : 0.75);
  }
  // the horn: on the second time round
  const m = phrase ? J_MEL[bar][s] : 0;
  if (m) {
    const o = osc("sawtooth", m - 12, at, 0.5),
      f = filt("bandpass", 1300, 1.4);
    o.connect(f);
    voice(M, at, f, 0.09, 0.05, 0.32);
  }
}
// ---- pop (the karaoke bar's backing track): C G Am F, the tune on a lead
const P_CHORDS = [
  [60, 64, 67],
  [59, 62, 67],
  [57, 60, 64],
  [57, 60, 65],
];
const P_ROOT = [36, 43, 45, 41];
const P_MEL = [
  [72, 0, 72, 0, 74, 0, 76, 0, 0, 0, 76, 0, 74, 0, 72, 0],
  [71, 0, 0, 0, 67, 0, 0, 0, 74, 0, 72, 0, 71, 0, 0, 0],
  [69, 0, 72, 0, 76, 0, 0, 0, 79, 0, 0, 0, 77, 0, 76, 0],
  [77, 0, 0, 0, 76, 0, 74, 0, 72, 0, 0, 0, 0, 0, 0, 0],
];
function popStep(M, step, at) {
  const s = step % 16,
    bar = Math.floor(step / 16) % 4;
  if (s === 0 || s === 8 || s === 10) {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(130, at);
    o.frequency.exponentialRampToValueAtTime(45, at + 0.12);
    voice(M, at, o, 0.8, 0.004, 0.25);
    o.start(at);
    o.stop(at + 0.3);
  }
  if (s === 4 || s === 12) hit(M, at, "bandpass", 1800, 0.8, 0.4, 0.002, 0.16);
  if (s % 2 === 0) hit(M, at, "highpass", 8000, 0.7, 0.05, 0.002, 0.04);
  if (s % 2 === 0) {
    const o = osc("sawtooth", P_ROOT[bar], at, 0.25),
      f = filt("lowpass", 380, 3);
    o.connect(f);
    voice(M, at, f, 0.28, 0.006, 0.2);
  }
  if (s % 4 === 0) {
    const f = filt("lowpass", 2600, 0.7);
    for (const m of P_CHORDS[bar]) osc("triangle", m, at, 0.5).connect(f);
    voice(M, at, f, 0.06, 0.006, 0.4);
  }
  const m = P_MEL[bar][s];
  if (m) {
    const f = filt("lowpass", 3000, 1);
    osc("square", m, at, 0.4).connect(f);
    osc("square", m, at, 0.4, 9).connect(f);
    voice(M, at, f, 0.035, 0.02, 0.3);
  }
}
// ---- a busker on Scarlet Row: a fingerpicked guitar
const B_ARP = [
  [45, 52, 57, 60, 64, 60, 57, 52],
  [41, 48, 53, 57, 60, 57, 53, 48],
  [48, 55, 60, 64, 67, 64, 60, 55],
  [43, 50, 55, 59, 62, 59, 55, 50],
];
function buskStep(B, step, at) {
  const bar = Math.floor(step / 8) % 4,
    m = B_ARP[bar][step % 8];
  const f = filt("lowpass", 2200, 0.8);
  osc("triangle", m, at, 0.9).connect(f);
  osc("sine", m + 12, at, 0.5).connect(f);
  voice(B, at, f, step % 8 === 0 ? 0.22 : 0.13, 0.004, 0.75);
}
// countdown beeps (go = the long high one)
export function raceBeep(go = false) {
  if (!ensure()) return;
  tone({ type: "square", f: go ? 1318 : 659, peak: 0.07, attack: 0.005, decay: go ? 0.6 : 0.22 });
}
// a neon tag picked up / a checkpoint: a quick rising arpeggio
export function chime(high = false) {
  if (!ensure()) return;
  const b = high ? 1046 : 784;
  [1, 1.26, 1.5, 2].forEach((k, i) =>
    tone({ type: "triangle", f: b * k, peak: 0.045, attack: 0.004, decay: 0.16, at: i * 0.055 }),
  );
}

function makeLoops() {
  const windN = noise(true),
    windB = filt("lowpass", 400, 0.5),
    windG = gain(0);
  chain(windN, windB, windG, master);
  windN.start();
  const hornG = gain(0),
    hornLp = filt("lowpass", 2200, 0.7);
  for (const f of [392, 494]) {
    const o = ctx.createOscillator();
    o.type = "square";
    o.frequency.value = f;
    o.connect(hornLp);
    o.start();
  }
  chain(hornLp, hornG, master);
  // nearest traffic car: its own small engine, panned to where it is
  const tO = ctx.createOscillator(),
    tLp = filt("lowpass", 600, 1),
    tG = gain(0),
    tPan = panner(0);
  tO.type = "sawtooth";
  tO.frequency.value = 40;
  const tN = noise(true),
    tNB = filt("bandpass", 300, 0.6),
    tNG = gain(0.25);
  tN.connect(tNB);
  tNB.connect(tNG);
  tNG.connect(tLp);
  chain(tO, tLp, tG, tPan, master);
  tO.start();
  tN.start();
  // city hum
  const humN = noise(true),
    humB = filt("lowpass", 220, 0.4),
    humG = gain(0);
  chain(humN, humB, humG, master);
  humN.start();
  loops = {
    windG,
    windB,
    hornG,
    tO,
    tLp,
    tG,
    tPan,
    humG,
    chirpT: 2,
    cricketT: 1,
  };
}

function chirp(pan) {
  // a little bird: 2–4 quick rising whistles
  const base = 2600 + Math.random() * 1800,
    n = 2 + Math.floor(Math.random() * 3);
  for (let i = 0; i < n; i++)
    tone({
      f: base,
      to: base * (1.15 + Math.random() * 0.3),
      peak: 0.025,
      attack: 0.01,
      decay: 0.07,
      at: i * 0.11,
      pan,
    });
}
function cricket(pan) {
  for (let i = 0; i < 3; i++)
    tone({
      type: "triangle",
      f: 4300 + Math.random() * 300,
      peak: 0.012,
      attack: 0.004,
      decay: 0.035,
      at: i * 0.06,
      pan,
    });
}

// ---------------------------------------------------------------- per frame
// s = {
//   vehicle: { name, speed, max, throttle 0..1, boost } | null,
//   windSpeed, horn, night, inside, sewer ({ water, sky }: down in the sewers),
//   traffic: { dist, speed, pan } | null,
// }
export function update(dt, s) {
  if (!ctx || ctx.state !== "running") return;
  if (!loops) makeLoops();
  const t = ctx.currentTime,
    L = loops;

  // ---- player's engine
  const v = s.vehicle;
  if (v) {
    // (re)build the engine voice if the vehicle changed, or the recording
    // finished loading while the synth stand-in was running
    const rec = bufFor(v.name);
    if (!eng || !eng.alive || eng.name !== v.name || !!eng.sample !== !!rec) {
      if (eng) killEngine(eng, 0.1);
      eng = rec ? makeSampleEngine(v.name) : makeEngine(ENGINES[v.name] || ENGINES.car);
      eng.name = v.name;
    }
    if (v.plane && eng.sample) {
      // a plane's engine follows the throttle, not the road speed (no gears)
      const S = eng.S;
      const target = 0.1 + 0.9 * v.throttle + (v.boost ? 0.15 : 0);
      eng.rpm += (target - eng.rpm) * Math.min(1, dt * 1.6);
      eng.src.playbackRate.setTargetAtTime(S.rate * (0.62 + 0.55 * eng.rpm), t, 0.08);
      eng.lp.frequency.setTargetAtTime(S.bright * (0.3 + 0.7 * eng.rpm) * (v.boost ? 1.25 : 1), t, 0.08);
      eng.out.gain.setTargetAtTime(S.vol * eng.R.gain * (0.35 + 0.6 * eng.rpm), t, 0.2);
    } else {
    const P = eng.P,
      sp = Math.abs(v.speed),
      max = Math.max(5, v.max);
    const span = max / P.gears,
      gear = Math.min(P.gears - 1, Math.floor(sp / span));
    const within = clamp((sp - gear * span) / span, 0, 1);
    const target = sp < 0.6 ? 0.08 + v.throttle * 0.25 : 0.22 + 0.78 * within;
    eng.rpm +=
      (target - eng.rpm) * Math.min(1, dt * (target < eng.rpm ? 6 : 9));
    const load = 0.35 + 0.65 * v.throttle;
    if (eng.sample) {
      // pitch the recording with revs (drops on each gear change), open up
      // the tone and volume with throttle
      const S = eng.S;
      const rate = S.rate * (0.78 + 0.72 * eng.rpm) * (1 + gear * 0.025) * (v.boost ? 1.06 : 1);
      eng.src.playbackRate.setTargetAtTime(rate, t, 0.04);
      eng.lp.frequency.setTargetAtTime(S.bright * (0.45 + 0.55 * load) * (v.boost ? 1.2 : 1), t, 0.05);
      const warm = t < eng.fadeIn ? 0.15 : 1;            // quiet under the start-up rev
      eng.out.gain.setTargetAtTime(S.vol * eng.R.gain * warm * (0.5 + 0.3 * load + 0.25 * eng.rpm), t, warm < 1 ? 0.05 : 0.25);
    } else {
    const f =
      (P.idle + (P.top - P.idle) * eng.rpm) *
      (v.boost ? 1.08 : 1) *
      (1 + gear * 0.03);
    eng.o1.frequency.setTargetAtTime(f, t, 0.03);
    eng.o2.frequency.setTargetAtTime(f * 1.005, t, 0.03);
    eng.sub.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    eng.lfo.frequency.setTargetAtTime(f * 0.5, t, 0.03);
    eng.nb.frequency.setTargetAtTime(f * 3, t, 0.05);
    eng.lp.frequency.setTargetAtTime(
      P.lp[0] + (P.lp[1] - P.lp[0]) * eng.rpm * load * (v.boost ? 1.25 : 1),
      t,
      0.05,
    );
    eng.out.gain.setTargetAtTime(
      P.vol * (0.32 + 0.38 * load + 0.3 * eng.rpm),
      t,
      0.05,
    );
    }
    }
  } else if (eng && eng.alive) killEngine(eng, 0.5);

  // ---- tyres

  // ---- wind: only on foot (web-swinging, falling) — silent while driving
  // (in a plane: the rush of air past the cockpit)
  // (on the dragon: main.js says how much — a roar diving, a hush gliding)
  const dw = s.dragonWind >= 0;
  const w = dw ? s.dragonWind : v ? (v.plane ? clamp(Math.abs(v.speed) / 120, 0, 1) * 0.7 : 0) : clamp(s.windSpeed / 45, 0, 1);
  L.windG.gain.setTargetAtTime(w * w * (dw ? 0.42 : 0.32), t, dw ? 0.35 : 0.15);
  L.windB.frequency.setTargetAtTime(250 + w * 1600, t, dw ? 0.35 : 0.15);

  // ---- horn
  L.hornG.gain.setTargetAtTime(s.horn ? 0.12 : 0, t, 0.015);

  // ---- swimming: the recording loops (started on first swim, then just
  // faded in / out); louder while stroking than while treading water
  if (bufs.swim && !L.swimSrc && s.swim >= 0) {
    L.swimSrc = ctx.createBufferSource();
    L.swimSrc.buffer = bufs.swim; L.swimSrc.loop = true;
    L.swimG = gain(0);
    chain(L.swimSrc, L.swimG, master);
    L.swimSrc.start(0, Math.random() * Math.max(0, bufs.swim.duration - 2));
  }
  if (L.swimG) L.swimG.gain.setTargetAtTime(s.swim >= 0 ? 0.25 + 0.45 * s.swim : 0, t, s.swim >= 0 ? 0.15 : 0.3);

  // ---- passing traffic
  const tr = s.traffic;
  if (bufs.car && !L.tSrc) {
    // the car recording, looped, for the nearest traffic car (replaces the synth)
    L.tSrc = ctx.createBufferSource();
    L.tSrc.buffer = bufs.car; L.tSrc.loop = true;
    L.tSrc.loopStart = LOOP_SEG[0]; L.tSrc.loopEnd = LOOP_SEG[1];
    L.tSLp = filt("lowpass", 1200, 0.7); L.tSG = gain(0);
    chain(L.tSrc, L.tSLp, L.tSG, L.tPan);
    L.tSrc.start(0, LOOP_SEG[0] + Math.random() * 3);
    L.tG.gain.setTargetAtTime(0, t, 0.1);
  }
  if (L.tSrc) {
    if (tr && !s.inside) {
      const k = clamp(1 - tr.dist / 45, 0, 1);
      L.tSG.gain.setTargetAtTime(k * k * 0.32, t, 0.12);
      L.tSrc.playbackRate.setTargetAtTime(0.62 + clamp(tr.speed / 16, 0, 1) * 0.45, t, 0.2);
      L.tSLp.frequency.setTargetAtTime(700 + k * 2200, t, 0.15);
      if (L.tPan.pan) L.tPan.pan.setTargetAtTime(clamp(tr.pan, -0.9, 0.9), t, 0.1);
    } else L.tSG.gain.setTargetAtTime(0, t, 0.2);
  } else if (tr && !s.inside) {
    const k = clamp(1 - tr.dist / 45, 0, 1);
    L.tG.gain.setTargetAtTime(k * k * 0.16, t, 0.12);
    L.tO.frequency.setTargetAtTime(28 + tr.speed * 4, t, 0.15);
    L.tLp.frequency.setTargetAtTime(350 + tr.speed * 40 + k * 400, t, 0.15);
    if (L.tPan.pan)
      L.tPan.pan.setTargetAtTime(clamp(tr.pan, -0.9, 0.9), t, 0.1);
  } else L.tG.gain.setTargetAtTime(0, t, 0.2);

  // ---- police siren (the nearest unit on a chase): a slow wail far off, a
  // fast yelp up close
  if (s.siren && !s.inside) {
    if (!L.siren) L.siren = makeSiren();
    const S = L.siren,
      k = clamp(1 - s.siren.dist / 240, 0, 1),
      yelp = s.siren.dist < 40;
    S.g.gain.setTargetAtTime(k * k * 0.1, t, 0.2);
    S.lfo.frequency.setTargetAtTime(yelp ? 3.4 : 0.3, t, 0.4);
    S.lp.frequency.setTargetAtTime(1100 + k * 2600, t, 0.2);
    if (S.pan.pan) S.pan.pan.setTargetAtTime(clamp(s.siren.pan, -0.9, 0.9), t, 0.1);
  } else if (L.siren) L.siren.g.gain.setTargetAtTime(0, t, 0.3);

  // ---- a police helicopter overhead
  if (s.heli && !s.inside) {
    if (!L.rotor) L.rotor = makeRotor();
    const k = clamp(1 - s.heli.dist / 420, 0, 1);
    L.rotor.g.gain.setTargetAtTime(k * k * k * 0.75, t, 0.15);
    L.rotor.lp.frequency.setTargetAtTime(160 + k * k * 700, t, 0.2);
    if (L.rotor.pan.pan) L.rotor.pan.pan.setTargetAtTime(clamp(s.heli.pan, -0.9, 0.9), t, 0.1);
  } else if (L.rotor) L.rotor.g.gain.setTargetAtTime(0, t, 0.4);

  // ---- a rooftop party's music: louder and clearer the closer you are
  const pa = s.party && !s.inside ? s.party : null,
    pk = pa ? clamp(1 - pa.dist / 210, 0, 1) : 0;
  if (pk > 0 || (L.music && L.music.on)) {
    if (!L.music) L.music = makeMusic();
    const M = L.music;
    if (pk > 0 && !M.on) {
      M.on = true;
      M.next = t + 0.05;
    }
    M.bus.gain.setTargetAtTime(pk * pk * 0.42, t, 0.3);
    M.lp.frequency.setTargetAtTime((350 + pk * pk * 9000) * (pa && pa.below ? 0.3 : 1), t, 0.3);
    if (M.pan.pan && pa) M.pan.pan.setTargetAtTime(clamp(pa.pan * (1 - pk * 0.6), -0.8, 0.8), t, 0.2);
    if (pk <= 0 && M.bus.gain.value < 0.002) M.on = false;
    if (M.on) {
      if (M.next < t) M.next = t + 0.02; // (the tab was in the background: pick up the beat again)
      while (M.next < t + 0.18) {
        musicStep(M, M.step++, M.next);
        M.next += STEP16;
      }
    }
  }

  // ---- Scarlet Row: each kind of music from its nearest door, muffled by
  // the walls (or all round you, inside); one player per style
  const want = {};
  for (const c of s.club || []) want[c.style] = c;
  if (!L.clubs) L.clubs = {};
  for (const style of ["house", "jazz", "pop"]) {
    const c = want[style] || null,
      ck = c ? (c.inside ? 1 : clamp(1 - c.dist / 75, 0, 1)) : 0;
    let M = L.clubs[style];
    if (ck <= 0 && !(M && M.on)) continue;
    if (!M) M = L.clubs[style] = makeMusic(style);
    if (ck > 0 && !M.on) {
      M.on = true;
      M.next = t + 0.05;
    }
    M.bus.gain.setTargetAtTime(c && c.inside ? c.vol ?? 0.5 : ck * ck * 0.38, t, c && c.inside ? 0.15 : 0.3);
    M.lp.frequency.setTargetAtTime(c && c.inside ? 14000 : 260 + ck * ck * 1500, t, 0.3);
    if (M.pan.pan) M.pan.pan.setTargetAtTime(c && !c.inside ? clamp(c.pan * (1 - ck * 0.5), -0.8, 0.8) : 0, t, 0.2);
    if (ck <= 0 && M.bus.gain.value < 0.002) M.on = false;
    if (M.on) {
      if (M.next < t) M.next = t + 0.02;
      while (M.next < t + 0.2) {
        musicStep(M, M.step++, M.next);
        M.next += M.step16;
      }
    }
  }
  // a room full of people talking (inside a venue)
  const inClub = (s.club || []).some((c) => c.inside);
  if (inClub || L.murmur) {
    if (!L.murmur) {
      const n = noise(true),
        b = filt("bandpass", 520, 0.6),
        g = gain(0),
        lfo = ctx.createOscillator(),
        lg = gain(0.012);
      lfo.frequency.value = 0.31;
      chain(lfo, lg, g.gain);
      chain(n, b, g, master);
      n.start();
      lfo.start();
      L.murmur = g;
    }
    L.murmur.gain.setTargetAtTime(inClub ? 0.045 : 0, t, 0.4);
  }
  // the boxing crowd: always there, swelling and dropping
  if (s.crowd || L.hall) {
    if (!L.hall) {
      const n = noise(true), b = filt("bandpass", 700, 0.55), g = gain(0);
      chain(n, b, g, master);
      n.start();
      L.hall = g;
    }
    L.hall.gain.setTargetAtTime((s.crowd || 0) * (0.05 + 0.018 * Math.sin(t * 0.9) + 0.012 * Math.sin(t * 2.3)), t, 0.5);
  }
  // the busker
  const bk = s.busk ? clamp(1 - s.busk.dist / 32, 0, 1) : 0;
  if (bk > 0 || (L.busk && L.busk.on)) {
    if (!L.busk) L.busk = { ...makeMusic("house"), step16: 60 / 84 / 2 };
    const B = L.busk;
    if (bk > 0 && !B.on) {
      B.on = true;
      B.next = t + 0.05;
    }
    B.bus.gain.setTargetAtTime(bk * bk * 0.5, t, 0.3);
    B.lp.frequency.setTargetAtTime(1200 + bk * 6000, t, 0.3);
    if (B.pan.pan && s.busk) B.pan.pan.setTargetAtTime(clamp(s.busk.pan * (1 - bk * 0.5), -0.8, 0.8), t, 0.2);
    if (bk <= 0 && B.bus.gain.value < 0.002) B.on = false;
    if (B.on) {
      if (B.next < t) B.next = t + 0.02;
      while (B.next < t + 0.2) {
        buskStep(B, B.step++, B.next);
        B.next += B.step16 * (B.step % 2 ? 1.12 : 0.88); // (a lilt)
      }
    }
  }

  // ---- ambience: city hum, birds (day), crickets (night); muffled indoors
  // (down in the sewers: the street only comes down the grates)
  L.humG.gain.setTargetAtTime(s.sewer ? 0.006 + 0.06 * s.sewer.sky : s.inside ? 0.01 : s.night ? 0.03 : 0.05, t, 0.5);
  sewerAmbience(dt, s.sewer || null);
  if (!s.inside && !v) {
    L.chirpT -= dt;
    L.cricketT -= dt;
    if (!s.night && L.chirpT <= 0) {
      L.chirpT = 2.5 + Math.random() * 6;
      chirp(Math.random() * 1.6 - 0.8);
    }
    if (s.night && L.cricketT <= 0) {
      L.cricketT = 0.4 + Math.random() * 1.2;
      cricket(Math.random() * 1.6 - 0.8);
    }
  }
}
