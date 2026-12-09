// academy/sky.js — skies for the academy, all from one small shader:
//   enchantedCeiling  the Convocation Hall's ceiling: a slow aurora over a
//                     starfield, always night up there whatever the hour
//   skyDome           the open sky over the outdoor connectors (cloister,
//                     bridge, belfry, aqueduct): day (clouds) or night
//                     (stars, a faint aurora), from the world's clock
// and the mountain-top setting round them: rings of far peaks fading into
// the haze, and a sea of cloud below the castle. One draw call each; the
// shader's clock is the only thing that changes per frame.
import { scene, hex } from "../engine.js";
import { rng } from "./art.js";

const VS = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 worldViewProjection;
varying vec3 vP;
varying vec2 vUV;
void main(void) {
  vP = position;
  vUV = uv;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}`;
const FS = `
precision highp float;
varying vec3 vP;
varying vec2 vUV;
uniform float time;
uniform float dome;   // 1: a sky dome round the viewer, 0: a flat ceiling (uv)
uniform float day;    // 0 night … 1 day
uniform float aurora; // how strong the aurora is
uniform vec2 scale;   // ceiling: its size in metres / 10
uniform vec3 tintA;
uniform vec3 tintB;
uniform vec3 haze;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 1.7; a *= 0.5; }
  return s;
}
void main(void) {
  vec2 p;
  float up = 1.0;
  if (dome > 0.5) {
    vec3 d = normalize(vP);
    up = d.y;
    p = d.xz / (0.25 + max(d.y, 0.0)) * 1.6;
  } else {
    p = (vUV - 0.5) * scale * 2.0;
  }
  // night: deep blue, stars that twinkle
  vec3 night = mix(vec3(0.015, 0.02, 0.05), vec3(0.04, 0.06, 0.13), clamp(1.0 - up, 0.0, 1.0));
  vec2 g = p * 38.0;
  vec2 id = floor(g);
  float h = hash(id);
  vec2 f = fract(g) - 0.5 - (vec2(hash(id + 3.1), hash(id + 7.7)) - 0.5) * 0.7;
  float star = step(0.975, h) * smoothstep(0.09, 0.0, length(f)) * (0.55 + 0.45 * sin(time * (1.0 + 3.0 * h) + h * 60.0));
  float dust = fbm(p * 1.3 + 4.0) * 0.06;
  night += vec3(star) * 1.4 + vec3(dust * 0.6, dust * 0.7, dust);
  // the aurora: three drifting curtains with fine rays
  float a = 0.0;
  for (int i = 0; i < 3; i++) {
    float fi = float(i);
    float y = p.y * 0.55 + 0.45 * sin(p.x * 0.8 + time * 0.11 + fi * 1.7) + 0.22 * sin(p.x * 2.1 - time * 0.17 + fi * 2.3);
    float band = exp(-pow((y - (fi - 1.0) * 0.85) * 2.4, 2.0));
    float rays = 0.45 + 0.55 * fbm(vec2(p.x * 4.0 + fi * 5.0 - time * 0.05, time * 0.12));
    a += band * rays * (0.75 - fi * 0.15);
  }
  float hue = clamp(0.5 + 0.5 * sin(p.x * 0.5 + p.y * 0.3 + time * 0.07), 0.0, 1.0);
  night += mix(tintA, tintB, hue) * a * aurora;
  // day: a high blue with drifting cloud
  vec3 dayc = mix(vec3(0.62, 0.74, 0.88), vec3(0.3, 0.5, 0.8), clamp(up * 1.4, 0.0, 1.0));
  float cl = smoothstep(0.42, 0.78, fbm(p * 0.7 + vec2(time * 0.008, time * 0.003)));
  dayc = mix(dayc, vec3(0.96, 0.96, 0.98), cl * 0.85);
  vec3 col = mix(night, dayc, day);
  if (dome > 0.5) col = mix(haze, col, smoothstep(-0.02, 0.28, up));
  gl_FragColor = vec4(col, 1.0);
}`;
BABYLON.Effect.ShadersStore.acadSkyVertexShader = VS;
BABYLON.Effect.ShadersStore.acadSkyFragmentShader = FS;

function skyMat(k, name, o) {
  const m = new BABYLON.ShaderMaterial(`${k.tag}_${name}`, scene, "acadSky", {
    attributes: ["position", "uv"],
    uniforms: ["worldViewProjection", "time", "dome", "day", "aurora", "scale", "tintA", "tintB", "haze"],
  });
  m.setFloat("dome", o.dome ? 1 : 0);
  m.setFloat("day", o.day || 0);
  m.setFloat("aurora", o.aurora ?? 1);
  m.setVector2("scale", new BABYLON.Vector2(...(o.scale || [1, 1])));
  m.setColor3("tintA", hex(o.tintA || "#2fe0a0"));
  m.setColor3("tintB", hex(o.tintB || "#7a4ad8"));
  m.setColor3("haze", hex(o.haze || "#3a4250"));
  m.setFloat("time", 0);
  m.backFaceCulling = false;
  k.live.add(m);
  k.onUpdate((dt, t) => m.setFloat("time", t));
  return m;
}

// A flat enchanted ceiling (x0..x1, z0..z1 at height y), facing down.
export function enchantedCeiling(k, x0, z0, x1, z1, y, o = {}) {
  // (in the spread room: see kit.js)
  const w = (x1 - x0) * k.s,
    d = (z1 - z0) * k.s;
  const [cx, cz] = k.real((x0 + x1) / 2, (z0 + z1) / 2);
  const m = skyMat(k, "ceiling", { ...o, dome: false, day: 0, scale: [w / 10, d / 10] });
  const mesh = BABYLON.MeshBuilder.CreateGround(`${k.tag}_ceiling`, { width: w, height: d, subdivisions: 1 }, scene);
  mesh.position.set(cx, y, cz);
  mesh.rotation.y = k.yaw;
  mesh.rotation.x = Math.PI; // (face down)
  mesh.material = m;
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.freezeWorldMatrix();
  return mesh;
}
// The open sky (a big inside-out sphere round the room's middle).
export function skyDome(k, o = {}) {
  const day = o.day ?? (k.night ? 0 : 1);
  const m = skyMat(k, "sky", { ...o, dome: true, day, aurora: o.aurora ?? 0.45 });
  const mesh = BABYLON.MeshBuilder.CreateSphere(`${k.tag}_sky`, { diameter: 2 * (o.r || 700), segments: 16, sideOrientation: BABYLON.Mesh.BACKSIDE }, scene);
  mesh.material = m;
  mesh.alwaysSelectAsActiveMesh = true;
  mesh.infiniteDistance = false;
  mesh.freezeWorldMatrix();
  return mesh;
}

// Rings of far peaks: jagged silhouettes, nearer ones darker, all fading to
// the haze colour (unlit, unfogged: they're painted, not lit).
export function peaks(k, { haze = "#3a4250", snow = "#c9d2dc", seed = 5, base = -260 } = {}) {
  const R = rng(seed);
  const H = hex(haze);
  const rings = [
    { r: 620, top: [120, 300], k: 0.82 },
    { r: 470, top: [60, 210], k: 0.62 },
  ];
  for (const ring of rings) {
    const c = H.scale(ring.k);
    const m = k.color(c.toHexString(), { unlit: true });
    m.fogEnabled = false;
    m.__always = true;
    const snowM = k.color(snow, { unlit: true });
    snowM.fogEnabled = false;
    snowM.__always = true;
    const n = 72;
    const tops = [];
    for (let i = 0; i < n; i++) tops.push(ring.top[0] + (ring.top[1] - ring.top[0]) * Math.pow(R(), 1.6));
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2,
        a1 = ((i + 1) / n) * Math.PI * 2;
      const p0 = [Math.cos(a0) * ring.r, Math.sin(a0) * ring.r],
        p1 = [Math.cos(a1) * ring.r, Math.sin(a1) * ring.r];
      const t0 = tops[i] * 0.5 + (tops[i] * 0.5 * (i % 2 ? 0.6 : 1)),
        t1 = tops[(i + 1) % n] * 0.5 + (tops[(i + 1) % n] * 0.5 * ((i + 1) % 2 ? 0.6 : 1));
      k.poly([[p0[0], base, p0[1]], [p1[0], base, p1[1]], [p1[0], t1, p1[1]], [p0[0], t0, p0[1]]], [0, 0, 0], m, [[0, 0], [1, 0], [1, 1], [0, 1]]);
      // a snow cap on the tall ones
      const s0 = t0 - 30,
        s1 = t1 - 30;
      if (t0 > ring.top[1] * 0.75 || t1 > ring.top[1] * 0.75)
        k.poly([[p0[0] * 0.995, Math.max(s0, t0 - 6), p0[1] * 0.995], [p1[0] * 0.995, Math.max(s1, t1 - 6), p1[1] * 0.995], [p1[0] * 0.995, t1, p1[1] * 0.995], [p0[0] * 0.995, t0, p0[1] * 0.995]], [0, 0, 0], snowM, [[0, 0], [1, 0], [1, 1], [0, 1]]);
    }
  }
}
// A sea of cloud below the castle (a big soft-edged disc at height y).
export function cloudSea(k, { y = -40, color = "#8a93a0", r = 650 } = {}) {
  const m = k.paintMat("cloudSea" + color, (ctx, w, h) => {
    const R = rng(77);
    ctx.clearRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      const x = R() * w,
        yy = R() * h,
        rad = 8 + R() * 40;
      const dx = x / w - 0.5,
        dy = yy / h - 0.5;
      const edge = Math.max(0, 1 - Math.hypot(dx, dy) * 2);
      const g = ctx.createRadialGradient(x, yy, 0, x, yy, rad);
      g.addColorStop(0, `rgba(255,255,255,${0.16 * edge})`);
      g.addColorStop(1, "rgba(255,255,255,0)");
      ctx.fillStyle = g;
      ctx.fillRect(x - rad, yy - rad, rad * 2, rad * 2);
    }
  }, { size: 512, alpha: true, unlit: true });
  m.emissiveColor = hex(color).scale(0.25);
  m.opacityTexture = m.emissiveTexture;
  m.fogEnabled = false;
  m.disableDepthWrite = true;
  m.__always = true;
  k.flat(-r, -r, r, r, y, m);
}

// An open-air room's surroundings: the sky, the far peaks, and (o.cloud:
// its height) the sea of cloud below — tinted by the room's air.
export function outdoors(k, room, { cloud = null, peaks: withPeaks = true } = {}) {
  const haze = (room.theme.fog && room.theme.fog.color) || "#3a4250";
  skyDome(k, { haze, tintA: "#3fe0a8", tintB: "#7a5ae0" });
  if (withPeaks) peaks(k, { haze: k.night ? "#1a2030" : "#6c7a8c", snow: k.night ? "#55607a" : "#e6ecf2" });
  if (cloud !== null) cloudSea(k, { y: cloud, color: k.night ? "#2a3244" : "#c8d0dc" });
}
