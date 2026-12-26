// timesSquare.js — Broadway plaza dressed as a city-centre square: every
// building round it is hung with LED screens, vertical marquee signs and news
// tickers.
//
// How it stays cheap however many screens there are:
//   * every ad (and each of its animation frames) is painted once, at load, into
//     ONE atlas texture; all the screens are ONE merged mesh using it — a single
//     draw call, and no texture is ever redrawn or re-uploaded while playing.
//   * a screen "plays" by pointing its four UVs at another cell of the atlas: a
//     few floats rewritten now and then, uploaded only when something changed,
//     and only while you're near enough to see it.
//   * every ticker band is ONE more mesh sharing one strip texture, scrolled by
//     moving the texture's offset (free: no geometry or texture changes at all).
//   * the backing frames go into the city's merged building geometry.
//   * nothing here uses the shared seeded rand(), so the city layout is untouched.
import { scene, glow, addBox, setXF, clearXF, setLift, xfp, LITE, releaseCanvas, scaledCtx } from "./engine.js";
import { roadDist } from "./roads.js";

// own little RNG (deterministic, separate from the city's build stream)
let seed = 0x7a11e5;
const R = () => {
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const Rr = (a, b) => a + (b - a) * R();
const Rp = (a) => a[Math.floor(R() * a.length)];

// ---------------------------------------------------------------- the ads (all made-up brands)
const ADS = [
  { t: "NOVA COLA", s: "Taste the spark", c: ["#d4142a", "#ffffff", "#ffcf3a"], art: "bottle" },
  { t: "ZENITH X", s: "The phone that thinks ahead", c: ["#101820", "#7cf0ff", "#ffffff"], art: "phone" },
  { t: "BROADWAY NIGHTS", s: "Now playing · 8 PM", c: ["#3a0b52", "#ffd447", "#ff5fa2"], art: "stars" },
  { t: "SKYLINE AIR", s: "Fly further for less", c: ["#0b4ea2", "#ffffff", "#9fd3ff"], art: "plane" },
  { t: "ORBIT BURGER", s: "Out of this world", c: ["#ff8c1a", "#2b1300", "#fff2c2"], art: "burger" },
  { t: "LUMEN", s: "Watches for the bold", c: ["#121212", "#e8c46a", "#ffffff"], art: "ring" },
  { t: "METRO BANK", s: "Your city. Your money.", c: ["#0f6b3f", "#ffffff", "#bff5d6"], art: "bars" },
  { t: "AURORA", s: "Eau de parfum", c: ["#f3c6d7", "#4a1630", "#ffffff"], art: "waves" },
  { t: "HYPERION", s: "The musical · Tickets on sale", c: ["#0a0a1e", "#ff3df2", "#3df2ff"], art: "stars" },
  { t: "PIXEL PLAY", s: "Game on. All night.", c: ["#1b0b3a", "#39ff88", "#ffe14d"], art: "blocks" },
  { t: "VOLT MOTORS", s: "Zero to sixty. Zero emissions.", c: ["#06141f", "#2ee6ff", "#ffffff"], art: "bolt" },
  { t: "CITY PULSE", s: "News · Live · 24/7", c: ["#b00012", "#ffffff", "#ffd400"], art: "bars" },
];
const PORTRAIT = [
  { t: "THEATRE", c: ["#1a0610", "#ffcf5a", "#ff3b3b"] },
  { t: "LIVE", c: ["#05121f", "#3df2ff", "#ff3df2"] },
  { t: "HOTEL", c: ["#120a00", "#ffb02e", "#ffffff"] },
  { t: "SHOWS", c: ["#16002a", "#ff5fd0", "#ffe14d"] },
];
const NEWS =
  "  CITY PULSE ★ MARKETS UP 2.4% ★ HYPERION BREAKS BOX OFFICE RECORD ★ CLEAR SKIES TONIGHT, LOW OF 12° ★ " +
  "SKYLINE AIR ADDS 40 NEW ROUTES ★ METRO LINE 7 RUNNING ALL NIGHT ★ NOVA COLA · TASTE THE SPARK ★ ";

// atlas: 2048 × 2048 — 6 rows of 4 landscape cells (512 × 256, 12 ads × 2 frames)
// then a band of 8 portrait cells (256 × 512, 4 signs × 2 frames)
const AW = 2048, LW = 512, LH = 256, PW = 256, PH = 512, PY = 6 * LH;
const landCell = (ad, f) => { const i = ad * 2 + f; return { x: (i % 4) * LW, y: Math.floor(i / 4) * LH, w: LW, h: LH }; };
const portCell = (s, f) => ({ x: (s * 2 + f) * PW, y: PY, w: PW, h: PH });

function art(ctx, kind, x, y, s, col, f) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = col; ctx.strokeStyle = col; ctx.lineWidth = s * 0.06;
  const r = (a, b, w, h) => ctx.fillRect(a * s, b * s, w * s, h * s);
  ctx.beginPath();
  switch (kind) {
    case "bottle": r(-0.12, -0.5, 0.24, 0.18); ctx.roundRect(-0.25 * s, -0.32 * s, 0.5 * s, 0.82 * s, 0.12 * s); ctx.fill(); break;
    case "phone": ctx.roundRect(-0.28 * s, -0.5 * s, 0.56 * s, s, 0.09 * s); ctx.stroke(); r(-0.2, -0.38, 0.4, 0.74); break;
    case "stars": for (let i = 0; i < 5; i++) { const a = (i / 5) * Math.PI * 2 + f; ctx.moveTo(0, 0); ctx.arc(Math.cos(a) * s * 0.3, Math.sin(a) * s * 0.3, s * 0.12, 0, 7); } ctx.fill(); break;
    case "plane": ctx.moveTo(-0.5 * s, 0.1 * s); ctx.lineTo(0.5 * s, -0.1 * s); ctx.lineTo(-0.1 * s, -0.45 * s); ctx.lineTo(0.05 * s, 0); ctx.lineTo(-0.3 * s, 0.35 * s); ctx.closePath(); ctx.fill(); break;
    case "burger": ctx.arc(0, -0.05 * s, 0.4 * s, Math.PI, 0); ctx.fill(); r(-0.42, 0.02, 0.84, 0.1); r(-0.4, 0.16, 0.8, 0.12); break;
    case "ring": ctx.arc(0, 0, 0.36 * s, 0, 7); ctx.stroke(); ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -0.28 * s); ctx.moveTo(0, 0); ctx.lineTo(0.2 * s, 0.05 * s); ctx.stroke(); break;
    case "bars": for (let i = 0; i < 5; i++) r(-0.45 + i * 0.19, 0.45 - (0.3 + ((i * 7 + f * 3) % 5) * 0.14), 0.14, 0.3 + ((i * 7 + f * 3) % 5) * 0.14); break;
    case "waves": for (let i = 0; i < 3; i++) { ctx.moveTo(-0.5 * s, (i * 0.25 - 0.25) * s); ctx.bezierCurveTo(-0.2 * s, (i * 0.25 - 0.45) * s, 0.2 * s, (i * 0.25 - 0.05) * s, 0.5 * s, (i * 0.25 - 0.25) * s); } ctx.stroke(); break;
    case "blocks": for (let i = 0; i < 9; i++) if ((i + f) % 3 !== 1) r(-0.45 + (i % 3) * 0.32, -0.45 + Math.floor(i / 3) * 0.32, 0.26, 0.26); break;
    case "bolt": ctx.moveTo(0.1 * s, -0.5 * s); ctx.lineTo(-0.25 * s, 0.05 * s); ctx.lineTo(0, 0.05 * s); ctx.lineTo(-0.1 * s, 0.5 * s); ctx.lineTo(0.25 * s, -0.08 * s); ctx.lineTo(0, -0.08 * s); ctx.closePath(); ctx.fill(); break;
  }
  ctx.restore();
}

function drawLand(ctx, ad, f, { x, y, w, h }) {
  const [c0, c1, c2] = ad.c;
  ctx.save();
  ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
  const g = ctx.createLinearGradient(x, y, x + w, y + h);
  g.addColorStop(0, f ? c2 : c0); g.addColorStop(1, c0);
  ctx.fillStyle = g; ctx.fillRect(x, y, w, h);
  // diagonal light streaks
  ctx.globalAlpha = 0.12; ctx.fillStyle = c1;
  for (let i = -2; i < 8; i++) { ctx.beginPath(); ctx.moveTo(x + i * 90 + f * 45, y + h); ctx.lineTo(x + i * 90 + 40 + f * 45, y + h); ctx.lineTo(x + i * 90 + 140 + f * 45, y); ctx.lineTo(x + i * 90 + 100 + f * 45, y); ctx.fill(); }
  ctx.globalAlpha = 1;
  ctx.textBaseline = "middle";
  if (f === 0) {
    art(ctx, ad.art, x + w * 0.8, y + h * 0.5, h * 0.62, f ? c0 : c2, f);
    ctx.textAlign = "left"; ctx.fillStyle = c1;
    ctx.font = `900 ${ad.t.length > 11 ? 50 : 64}px Impact, Arial Black, sans-serif`;
    ctx.fillText(ad.t, x + 26, y + h * 0.4, w * 0.62);
    ctx.font = "600 26px Segoe UI, Arial, sans-serif"; ctx.fillStyle = c2;
    ctx.fillText(ad.s, x + 28, y + h * 0.72, w * 0.62);
  } else {
    art(ctx, ad.art, x + w * 0.2, y + h * 0.5, h * 0.7, c1, f);
    ctx.textAlign = "center"; ctx.fillStyle = c1;
    ctx.font = "900 46px Impact, Arial Black, sans-serif";
    ctx.fillText(ad.t, x + w * 0.64, y + h * 0.36, w * 0.6);
    ctx.fillStyle = c0; ctx.fillRect(x + w * 0.36, y + h * 0.58, w * 0.56, 52);
    ctx.font = "700 24px Segoe UI, Arial, sans-serif"; ctx.fillStyle = c1;
    ctx.fillText(ad.s.toUpperCase(), x + w * 0.64, y + h * 0.58 + 27, w * 0.54);
  }
  // LED border
  ctx.strokeStyle = f ? c1 : c2; ctx.lineWidth = 8; ctx.strokeRect(x + 4, y + 4, w - 8, h - 8);
  ctx.restore();
}

function drawPortrait(ctx, sg, f, { x, y, w, h }) {
  const [c0, c1, c2] = sg.c;
  ctx.fillStyle = c0; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = c2; ctx.lineWidth = 10; ctx.strokeRect(x + 6, y + 6, w - 12, h - 12);
  // marquee bulbs round the edge, alternate ones lit per frame
  let k = 0;
  const bulb = (bx, by) => { ctx.fillStyle = (k++ + f) % 2 ? c1 : "rgba(255,255,255,0.15)"; ctx.beginPath(); ctx.arc(bx, by, 7, 0, 7); ctx.fill(); };
  for (let i = 0; i <= 6; i++) { bulb(x + 22 + i * ((w - 44) / 6), y + 22); bulb(x + 22 + i * ((w - 44) / 6), y + h - 22); }
  for (let i = 1; i < 14; i++) { bulb(x + 22, y + 22 + i * ((h - 44) / 14)); bulb(x + w - 22, y + 22 + i * ((h - 44) / 14)); }
  // letters stacked top to bottom
  ctx.fillStyle = f ? c2 : c1; ctx.textAlign = "center"; ctx.textBaseline = "middle";
  const n = sg.t.length, step = (h - 90) / n;
  ctx.font = `900 ${Math.min(76, step * 0.95)}px Impact, Arial Black, sans-serif`;
  for (let i = 0; i < n; i++) ctx.fillText(sg.t[i], x + w / 2, y + 45 + step * (i + 0.5));
}

function makeAtlas() {
  // (lite: half size, drawn scaled — UVs are fractions, so nothing else changes)
  const S = LITE ? AW / 2 : AW;
  const t = new BABYLON.DynamicTexture("timesAtlas", { width: S, height: S }, scene, true);
  const ctx = t.getContext();
  if (S !== AW) scaledCtx(ctx, S / AW, S / AW);
  ctx.fillStyle = "#000"; ctx.fillRect(0, 0, AW, AW);
  ADS.forEach((ad, i) => { drawLand(ctx, ad, 0, landCell(i, 0)); drawLand(ctx, ad, 1, landCell(i, 1)); });
  PORTRAIT.forEach((s, i) => { drawPortrait(ctx, s, 0, portCell(i, 0)); drawPortrait(ctx, s, 1, portCell(i, 1)); });
  t.update();
  t.wrapU = t.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
  if (LITE) releaseCanvas(t); // (drawn once: lite lets its canvas go)
  return t;
}
function makeTickerTex() {
  const W = 2048, H = 64;
  const t = new BABYLON.DynamicTexture("timesTicker", { width: W, height: H }, scene, true);
  const ctx = t.getContext();
  ctx.fillStyle = "#050505"; ctx.fillRect(0, 0, W, H);
  ctx.font = "700 40px Segoe UI, Arial, sans-serif"; ctx.textBaseline = "middle";
  let x = 0;
  const parts = NEWS.split("★");
  for (let i = 0; x < W; i++) {
    const s = parts[i % parts.length];
    ctx.fillStyle = i % 2 ? "#ffd400" : "#ffffff"; ctx.fillText(s, x, H / 2 + 2); x += ctx.measureText(s).width;
    ctx.fillStyle = "#ff3b3b"; ctx.fillText("★", x, H / 2 + 2); x += ctx.measureText("★").width;
  }
  t.update();
  t.wrapU = BABYLON.Texture.WRAP_ADDRESSMODE; t.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
  return t;
}

// ---------------------------------------------------------------- building the screens
const screens = []; // { v0: first vertex, cells: [cell...], k, timer, period }
let screenMesh = null, tickerMesh = null, tickerTex = null, uvs = null, uvDirty = false, center = null;
const pos = [], nrm = [], ind = [], uv0 = [];
const tPos = [], tNrm = [], tInd = [], tUv = [];

// a quad on a building face, in the building's frame: (lx, y) is the bottom-
// left corner as seen from the street, `side` says which face it is on
function quad(P, N, I, U, xf, face, a, y, w, h, out, uvq) {
  // face: "front" (local -z), "left" (local -x), "right" (local +x)
  const pts = [];
  const local = (u, v) => {
    if (face.n === "front") return [a + u, -face.d - out];
    // (seen from outside, "left to right" runs along local -z on the -x wall
    // and along +z on the +x wall: otherwise the ads would read mirrored)
    if (face.n === "left") return [-face.d - out, -(a + u)];
    return [face.d + out, a + u];
  };
  // normal in world space
  const [n0x, n0z] = face.n === "front" ? [0, -1] : face.n === "left" ? [-1, 0] : [1, 0];
  const nx = n0x * xf.c + n0z * xf.s, nz = -n0x * xf.s + n0z * xf.c;
  for (const [u, v] of [[0, 0], [w, 0], [w, h], [0, h]]) {
    const [lx, lz] = local(u, v);
    const [wx, wz] = xfp(xf, lx, lz);
    pts.push([wx, y + v, wz]);
  }
  const base = P.length / 3;
  for (const p of pts) { P.push(...p); N.push(nx, 0, nz); }
  U.push(...uvq);
  I.push(base, base + 2, base + 1, base, base + 3, base + 2);
  return base;
}
// UVs of an atlas cell for the quad's 4 corners (bottom-left, bottom-right, top-right, top-left)
function cellUV(c) {
  const u0 = c.x / AW, u1 = (c.x + c.w) / AW, v0 = 1 - (c.y + c.h) / AW, v1 = 1 - c.y / AW;
  return [u0, v0, u1, v0, u1, v1, u0, v1];
}

// list: [{ xf, hw, hd, h, lift }] — buildings round the plaza (h: height)
// back: accumulator for the dark frames behind the screens
export function buildTimesSquare(T, list, back) {
  center = T;
  let adNext = 0, signNext = 0;
  const nextAd = () => adNext++ % ADS.length;
  for (const b of list) {
    const { xf, hw, hd, h } = b;
    const lift = b.lift || 0;
    const W = hw * 2;
    if (h < 12 || W < 8) continue;
    setXF(xf);
    setLift(lift);
    const faces = [{ n: "front", d: hd, half: hw }];
    // a side wall that also looks onto a street gets screens too
    for (const [n, sx] of [["left", -1], ["right", 1]]) {
      const [wx, wz] = xfp(xf, sx * (hw + 3), 0);
      if (roadDist(wx, wz) < 0) faces.push({ n, d: hw, half: hd });
    }
    for (const face of faces) {
      const half = face.half, FW = half * 2;
      if (FW < 8) continue;
      const box = (a0, y0, a1, y1, depth) => {
        // backing frame, in the local frame of this face
        if (face.n === "front") addBox(a0, y0, -face.d - depth, a1, y1, -face.d, back);
        else if (face.n === "left") addBox(-face.d - depth, y0, -a1, -face.d, y1, -a0, back);
        else addBox(face.d, y0, a0, face.d + depth, y1, a1, back);
      };
      // news ticker band just above the shopfronts
      {
        const a = -half + 0.3, w = FW - 0.6, y = 5.0, th = 1.1;
        box(a - 0.15, y - 0.15, a + w + 0.15, y + th + 0.15, 0.3);
        const along = w / (th * 32); // keep the strip's 32:1 aspect
        const o = Rr(0, 1);
        quad(tPos, tNrm, tInd, tUv, xf, face, a, y + lift, w, th, 0.32, [o, 0, o + along, 0, o + along, 1, o, 1]);
      }
      // the screens: stacked up the wall, each as wide as the wall allows
      let y = 7.2;
      const top = Math.min(h - 2, 46 + Rr(0, 20));
      let guard = 0;
      while (y < top - 5 && guard++ < 4) {
        const w = Math.min(FW - 1.2, Rr(14, 30));
        const sh = Math.min(top - y, w * Rr(0.45, 0.58));
        if (sh < 4.5) break;
        // ad screens play two frames; most also rotate through a few ads
        const a = Rr(-half + 0.6, half - 0.6 - w);
        const ads = [nextAd(), nextAd(), nextAd()];
        const cells = ads.flatMap((ad) => [landCell(ad, 0), landCell(ad, 1)]);
        box(a - 0.3, y - 0.3, a + w + 0.3, y + sh + 0.3, 0.45);
        const v0 = quad(pos, nrm, ind, uv0, xf, face, a, y + lift, w, sh, 0.47, cellUV(cells[0]));
        screens.push({ v0, cells, k: 0, timer: Rr(0.5, 3), period: Rr(1.4, 3.2) });
        y += sh + Rr(1.2, 3.5);
      }
      // a tall marquee sign at one corner of a wide front
      if (face.n === "front" && FW > 16 && h > 26) {
        const s = signNext++ % PORTRAIT.length, sw = 4, shh = Math.min(12, h - 12);
        const a = R() < 0.5 ? -half + 0.4 : half - 0.4 - sw;
        box(a - 0.2, 7 - 0.2, a + sw + 0.2, 7 + shh + 0.2, 1.1);
        const cells = [portCell(s, 0), portCell(s, 1)];
        const v0 = quad(pos, nrm, ind, uv0, xf, face, a, 7 + lift, sw, shh, 1.12, cellUV(cells[0]));
        screens.push({ v0, cells, k: 0, timer: Rr(0.2, 0.6), period: 0.55 });
      }
    }
    clearXF();
    setLift(0);
  }

  // one mesh for every screen
  const mat = new BABYLON.StandardMaterial("timesScreensM", scene);
  const atlas = makeAtlas();
  mat.diffuseTexture = atlas; mat.emissiveTexture = atlas; mat.disableLighting = true;
  mat.backFaceCulling = false;
  screenMesh = new BABYLON.Mesh("timesScreens", scene);
  uvs = new Float32Array(uv0);
  const vd = new BABYLON.VertexData();
  vd.positions = pos; vd.normals = nrm; vd.indices = ind; vd.uvs = uvs;
  vd.applyToMesh(screenMesh, true);
  screenMesh.material = mat;
  screenMesh.isPickable = false;
  screenMesh.freezeWorldMatrix();
  glow.addIncludedOnlyMesh(screenMesh);

  // one mesh for every ticker
  const tm = new BABYLON.StandardMaterial("timesTickerM", scene);
  tickerTex = makeTickerTex();
  tm.diffuseTexture = tickerTex; tm.emissiveTexture = tickerTex; tm.disableLighting = true;
  tm.backFaceCulling = false;
  tickerMesh = new BABYLON.Mesh("timesTickers", scene);
  const td = new BABYLON.VertexData();
  td.positions = tPos; td.normals = tNrm; td.indices = tInd; td.uvs = tUv;
  td.applyToMesh(tickerMesh, false);
  tickerMesh.material = tm;
  tickerMesh.isPickable = false;
  tickerMesh.freezeWorldMatrix();
  glow.addIncludedOnlyMesh(tickerMesh);
  return screens.length;
}

// Play the screens. Cheap: off entirely when you're far away; otherwise a few
// UV floats change and the UV buffer is re-sent at most once a frame.
export function updateTimesSquare(dt, cam) {
  if (!screenMesh) return;
  const d = Math.hypot(cam.x - center.x, cam.z - center.z);
  const on = d < 650;
  if (screenMesh.isEnabled() !== on) { screenMesh.setEnabled(on); tickerMesh.setEnabled(on); }
  if (!on) return;
  tickerTex.uOffset = (tickerTex.uOffset + dt * 0.035) % 1;
  if (d > 260) return; // (from far away nobody can tell the frames apart)
  for (const s of screens) {
    s.timer -= dt;
    if (s.timer > 0) continue;
    s.timer = s.period;
    s.k = (s.k + 1) % s.cells.length;
    const q = cellUV(s.cells[s.k]);
    uvs.set(q, s.v0 * 2);
    uvDirty = true;
  }
  if (uvDirty) {
    screenMesh.updateVerticesData(BABYLON.VertexBuffer.UVKind, uvs);
    uvDirty = false;
  }
}
