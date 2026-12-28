// isleShaders.js — the Stormholm Isles' own shaders (isles.js makes the
// materials and feeds them the light, fog and weather every frame).
//
//   isleTerrain  grass on the flats, rock on the steep (banded like layered
//                cliffs), dark sand and pebbles at the water's edge, snow up
//                high — blended per pixel from the slope and height with
//                procedural noise breaking up every edge. Vertex colours
//                carry ambient occlusion, forest floor, wet banks and worn
//                paths. Lit by the sun and sky, with distance fog and a low
//                haze that pools near sea level.
//   isleSea      the ocean: travelling swells (bigger in a storm), deep and
//                shallow water colours, foam that rolls in on every shore
//                (the shore is read from a height texture of the islands),
//                whitecaps in a storm, sky reflection and sun glint.
//   isleRiver    rivers and waterfalls: water streaming along the ribbon,
//                white foam where it's steep.
//   isleSky      the dome: horizon haze into a moody sky, a moving layer of
//                overcast cloud with breaks in it, the sun glowing through.
//   isleCloud    cloud puffs you can fly through: camera-facing quads
//                expanded in the vertex shader, fading out as you get close.
//   isleMist     low sheets of mist lying in the valleys, fading out where
//                the land rises through them.
import { shadowGLSL } from "./shadows.js";

const S = BABYLON.Effect.ShadersStore;

// (a sine-free hash: the sine one breaks up at these distances from the
// origin; and the noise is read relative to the isles' centre, ISLE_C)
const NOISE = `
const vec2 ISLE_C = vec2(9600.0, 0.0);
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float vnoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm3(vec2 p) { return 0.5 * vnoise(p) + 0.25 * vnoise(p * 2.03 + 17.1) + 0.125 * vnoise(p * 4.11 + 5.3); }
`;
const FOG = `
uniform vec3 fogColor;
uniform vec2 fogRange;
uniform float hazeK;
vec3 applyFog(vec3 col, float dist, float y) {
  float f = clamp((dist - fogRange.x) / max(fogRange.y - fogRange.x, 1.0), 0.0, 1.0);
  // haze lying low over the sea and in the valleys
  float hf = hazeK * exp(-max(y, 0.0) / 85.0) * (1.0 - exp(-dist / 700.0));
  f = clamp(f + hf * (1.0 - f), 0.0, 1.0);
  return mix(col, fogColor, f);
}
`;
// the islands' height texture: R = fine (−64…64 m), G = coarse (0…1000 m)
const HMAP = `
uniform sampler2D hmap;
uniform vec4 hRect; // x0, z0, 1 / size
float landAt(vec2 p) {
  vec2 uv = (p - hRect.xy) * hRect.z;
  if (uv.x < 0.0 || uv.y < 0.0 || uv.x > 1.0 || uv.y > 1.0) return -100.0;
  vec4 t = texture2D(hmap, uv);
  return t.r < 0.995 ? t.r * 128.0 - 64.0 : t.g * 1000.0;
}
`;

// ---------------------------------------------------------------- terrain
S.isleTerrainVertexShader = `
precision highp float;
attribute vec3 position;
attribute vec3 normal;
attribute vec4 color;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vPos;
varying vec3 vNrm;
varying vec4 vCol;
void main() {
  vec4 wp = world * vec4(position, 1.0);
  vPos = wp.xyz;
  vNrm = normal;
  vCol = color;
  gl_Position = viewProjection * wp;
}`;
S.isleTerrainFragmentShader = `
precision highp float;
varying vec3 vPos;
varying vec3 vNrm;
varying vec4 vCol;
uniform vec3 camPos;
uniform vec3 sunDir;
uniform vec3 sunCol;
uniform vec3 skyAmb;
uniform vec3 groundAmb;
uniform float snowLine;
uniform float wet;
#ifdef TURF
uniform highp sampler2DArray sfColour;
#endif
#ifdef PCSS
${shadowGLSL}
#endif
${NOISE}
${FOG}
void main() {
  vec3 n = normalize(vNrm);
  float slope = 1.0 - n.y;
  float h = vPos.y;
  float dist = length(camPos - vPos);
  float near = clamp(1.0 - dist / 1400.0, 0.0, 1.0);
  vec2 p = vPos.xz - ISLE_C;
  float n1 = fbm3(p * 0.03);
  float n3 = fbm3(p * 0.0035 + 3.7);
  float n2 = near > 0.0 ? vnoise(p * 0.55) : 0.5;
  float n4 = near > 0.0 ? vnoise(p * 2.3 + 9.1) : 0.5;

  // grass: lush green, drier and yellower in patches, moss-dark under the trees
  vec3 grass = mix(vec3(0.19, 0.30, 0.10), vec3(0.34, 0.39, 0.16), smoothstep(0.32, 0.68, n3 + (n1 - 0.45) * 0.5));
  grass = mix(grass, vec3(0.11, 0.15, 0.07), vCol.g * 0.75);
  // heather and bare earth higher up
  grass = mix(grass, vec3(0.33, 0.29, 0.21), smoothstep(230.0, 400.0, h + (n1 - 0.45) * 90.0));
  grass *= 0.86 + 0.22 * n2 * near + 0.1 * n4 * near;
#ifdef TURF
  // close to: the blades of it (surface.js's grass, layer 8)
  grass *= mix(vec3(1.0), texture(sfColour, vec3(p / 1.8, 8.0)).rgb * 2.0, 1.0 - smoothstep(60.0, 160.0, dist));
#endif
  // worn earth: paths and the village ground
  grass = mix(grass, vec3(0.30, 0.25, 0.18) * (0.85 + 0.25 * n2), vCol.a);

  // rock: dark weathered stone, banded like layered cliffs
  vec3 rock = mix(vec3(0.25, 0.245, 0.24), vec3(0.42, 0.40, 0.37), n1);
  float strata = sin(h * 0.42 + n1 * 7.0 + n3 * 4.0) * 0.5 + 0.5;
  rock *= 0.78 + 0.3 * strata * (0.6 + 0.4 * near) + 0.12 * (n4 - 0.5) * near;
  rock = mix(rock, rock * vec3(0.85, 0.95, 0.8), smoothstep(0.55, 0.8, n3) * 0.6); // lichen

  // dark sand and pebbles at the waterline
  vec3 sand = mix(vec3(0.21, 0.195, 0.18), vec3(0.37, 0.34, 0.30), n2);
  sand *= 0.85 + 0.3 * n4 * near;

  vec3 snow = vec3(0.90, 0.93, 0.97) * (0.95 + 0.05 * n2);

  float rockW = smoothstep(0.27, 0.42, slope + (n1 - 0.45) * 0.22);
  float sandW = (1.0 - smoothstep(1.2, 4.0 + 2.0 * n1, h)) * (1.0 - smoothstep(0.38, 0.6, slope));
  float snowW = smoothstep(snowLine - 30.0, snowLine + 50.0, h + (n1 - 0.45) * 160.0 + (n3 - 0.5) * 120.0);
  snowW *= 1.0 - smoothstep(0.45 + 0.15 * smoothstep(snowLine, snowLine + 250.0, h), 0.68, slope);

  vec3 col = mix(grass, rock, rockW);
  col = mix(col, sand, sandW);
  col = mix(col, snow, snowW);
  // under the water: dark and wet
  col *= h < 0.0 ? 0.55 : 1.0;
  // wet: river banks, and everything in the rain
  float w = clamp(vCol.b + wet * (1.0 - snowW), 0.0, 1.0);
  col *= 1.0 - 0.3 * w;

  // light: sky above, ground bounce below, the sun; ambient occlusion
  float ao = vCol.r;
  float ndl = max(dot(n, sunDir), 0.0);
#ifdef PCSS
  float sunK = 1.0 - pcOcclusion(vPos, n, 1.5);
#else
  float sunK = 1.0;
#endif
  ndl *= sunK;
  vec3 amb = mix(groundAmb, skyAmb, n.y * 0.5 + 0.5) * ao;
  vec3 lit = col * (amb + sunCol * ndl * (0.55 + 0.45 * ao));
  // a little sheen on wet rock and snow toward the sun
  vec3 v = normalize(camPos - vPos);
  vec3 hv = normalize(v + sunDir);
  lit += sunCol * sunK * pow(max(dot(n, hv), 0.0), 40.0) * (0.12 * w + 0.15 * snowW);
  gl_FragColor = vec4(applyFog(lit, dist, h), 1.0);
}`;

// ---------------------------------------------------------------- the sea
S.isleSeaVertexShader = `
precision highp float;
attribute vec3 position;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vPos;
void main() {
  vec4 wp = world * vec4(position, 1.0);
  vPos = wp.xyz;
  gl_Position = viewProjection * wp;
}`;
S.isleSeaFragmentShader = `
precision highp float;
varying vec3 vPos;
uniform float time;
uniform float storm;
uniform vec3 camPos;
uniform vec3 toSun;
uniform vec3 sunCol;
uniform float dayLight;
uniform vec3 skyColor;
uniform vec3 deepColor;
uniform vec3 shallowColor;
${NOISE}
${FOG}
${HMAP}
vec2 wave(vec2 p, vec2 dir, float freq, float amp, float speed) {
  float ph = dot(p, dir) * freq + time * speed;
  return dir * (cos(ph) * freq * amp);
}
void main() {
  vec2 p = vPos.xz - ISLE_C;
  vec3 toCam = camPos - vPos;
  float dist = length(toCam);
  float near = clamp(1.0 - dist / 320.0, 0.0, 1.0);
  float sw = 1.0 + storm * 1.6;
  vec2 g = (wave(p, vec2(0.96, 0.28), 0.12, 0.16, 0.8)
          + wave(p, vec2(-0.37, 0.93), 0.21, 0.08, 1.1)
          + wave(p, vec2(0.62, -0.78), 0.45, 0.035, 1.7)) * sw
         + near * (wave(p, vec2(-0.88, -0.47), 1.3, 0.012, 2.9)
                 + wave(p, vec2(0.21, 0.98), 2.4, 0.006, 3.8)
                 + wave(p + vec2(13.0, 7.0), vec2(0.71, 0.70), 4.1, 0.003, 5.0)) * (1.0 + storm);
  vec3 n = normalize(vec3(-g.x, 1.0, -g.y));
  vec3 v = toCam / max(dist, 0.001);
  float ndv = max(dot(n, v), 0.0);
  float fres = 0.03 + 0.97 * pow(1.0 - ndv, 5.0);
  vec3 r = reflect(-v, n);
  vec3 sky = mix(fogColor, skyColor, clamp(r.y * 2.5, 0.0, 1.0));
  // shallow water over the shelf and in the coves; deep, cold water further out
  float depth = -landAt(vPos.xz);
  float shallow = 1.0 - smoothstep(0.0, 16.0, depth);
  float crest = clamp(0.5 + (g.x + g.y) * 1.6, 0.0, 1.0);
  vec3 body = mix(deepColor, shallowColor, shallow * 0.85) * (0.8 + 0.35 * crest);
  vec3 col = mix(body * dayLight, sky, clamp(fres, 0.0, 1.0));
  // foam: rolling in on the shore in bands, a line at the water's edge, and
  // whitecaps on the crests in a storm
  float fn = fbm3(p * 0.09 + vec2(time * 0.04, time * 0.03));
  float shore = 1.0 - smoothstep(0.0, 4.0 + storm * 5.0, depth);
  float bands = 0.5 + 0.5 * sin(depth * 1.5 - time * 1.4 + fn * 6.0);
  float foam = shore * smoothstep(0.45, 0.95, bands * 0.75 + fn * 0.55);
  foam += 1.0 - smoothstep(0.1, 0.9 + storm, depth);
  foam += storm * smoothstep(0.62, 0.9, crest * 0.7 + fn * 0.6) * (0.35 + 0.65 * near);
  foam = clamp(foam, 0.0, 1.0) * (depth > -0.5 ? 1.0 : 0.0);
  col = mix(col, vec3(0.86, 0.9, 0.92) * dayLight, foam * 0.85);
  // the sun on the water
  float s = pow(max(dot(r, toSun), 0.0), 180.0);
  col += sunCol * s * 2.2 * (0.4 + 0.6 * near) * (1.0 - storm * 0.8);
  gl_FragColor = vec4(applyFog(col, dist, 0.0), 1.0);
}`;

// ---------------------------------------------------------------- rivers + waterfalls
S.isleRiverVertexShader = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
attribute vec4 color;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vPos;
varying vec2 vUV;
varying vec4 vCol;
void main() {
  vec4 wp = world * vec4(position, 1.0);
  vPos = wp.xyz;
  vUV = uv;
  vCol = color;
  gl_Position = viewProjection * wp;
}`;
S.isleRiverFragmentShader = `
precision highp float;
varying vec3 vPos;
varying vec2 vUV;
varying vec4 vCol;
uniform float time;
uniform vec3 camPos;
uniform vec3 skyColor;
uniform float dayLight;
${NOISE}
${FOG}
void main() {
  float dist = length(camPos - vPos);
  float fall = vCol.r;
  float speed = 1.5 + vCol.g * 9.0;
  // streaks running downstream
  vec2 q = vec2(vUV.x * 5.0, vUV.y * 0.22 - time * speed * 0.22);
  float s1 = vnoise(q);
  float s2 = vnoise(q * vec2(2.0, 3.1) + 7.3);
  float edge = 1.0 - smoothstep(0.0, 0.22, min(vUV.x, 1.0 - vUV.x));
  vec3 water = mix(vec3(0.07, 0.13, 0.14), vec3(0.16, 0.25, 0.26), s1);
  water = mix(water, skyColor * 0.8, 0.25);
  float foam = clamp(fall * (0.55 + 0.6 * s2) + edge * 0.35 * s1 + smoothstep(0.7, 0.95, s2) * 0.4, 0.0, 1.0);
  vec3 col = mix(water, vec3(0.88, 0.92, 0.94), foam) * dayLight;
  gl_FragColor = vec4(applyFog(col, dist, vPos.y), 0.92 + 0.08 * fall);
}`;

// ---------------------------------------------------------------- the sky
S.isleSkyVertexShader = `
precision highp float;
attribute vec3 position;
uniform mat4 worldViewProjection;
varying vec3 vDir;
void main() {
  vDir = position;
  gl_Position = worldViewProjection * vec4(position, 1.0);
}`;
S.isleSkyFragmentShader = `
precision highp float;
varying vec3 vDir;
uniform vec3 zenith;
uniform vec3 horizon;
uniform vec3 sunDir;
uniform vec3 sunCol;
uniform vec3 cloudLit;
uniform vec3 cloudDark;
uniform float cover;
uniform float time;
uniform float flash;
${NOISE}
float fbm5(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += vnoise(p) * a; p = p * 2.07 + 13.7; a *= 0.5; }
  return s;
}
void main() {
  vec3 d = normalize(vDir);
  float up = clamp(d.y, 0.0, 1.0);
  vec3 sky = mix(horizon, zenith, pow(up, 0.5));
  float sd = max(dot(d, sunDir), 0.0);
  sky += sunCol * (pow(sd, 6.0) * 0.18 + pow(sd, 48.0) * 0.45);
  if (d.y > 0.0) {
    vec2 uv = d.xz / (d.y + 0.12) * 1.3 + vec2(time * 0.006, time * 0.002);
    float c = fbm5(uv);
    float cl = smoothstep(1.0 - cover - 0.12, 1.0 - cover + 0.28, c);
    float thick = smoothstep(0.35, 0.95, c);
    vec3 ccol = mix(cloudLit, cloudDark, thick * 0.85);
    // light through the thin edges toward the sun (a silver lining)
    ccol += sunCol * pow(sd, 5.0) * (1.0 - thick) * 0.7;
    float fade = smoothstep(0.0, 0.22, d.y);
    sky = mix(sky, ccol, cl * fade);
  } else sky = horizon;
  sky += vec3(0.55, 0.6, 0.75) * flash;
  gl_FragColor = vec4(sky, 1.0);
}`;

// ---------------------------------------------------------------- cloud puffs
S.isleCloudVertexShader = `
precision highp float;
attribute vec3 position; // the cloud's centre
attribute vec3 normal;   // this puff's offset from it
attribute vec2 uv;       // the quad's corner (0…1)
attribute vec2 uv2;      // size, spin
attribute vec4 color;    // shade, opacity, atlas cell, -
uniform mat4 viewProjection;
uniform vec3 camRight;
uniform vec3 camUp;
uniform vec2 drift;
uniform vec4 wrap;      // x0, z0, size, -
varying vec2 vUV;
varying vec4 vCol;
varying vec3 vPos;
varying float vV;
void main() {
  vec3 c = position;
  c.xz = wrap.xy + mod(c.xz + drift - wrap.xy, wrap.z);
  vec2 k = uv - 0.5;
  float cs = cos(uv2.y), sn = sin(uv2.y);
  vec2 r = vec2(k.x * cs - k.y * sn, k.x * sn + k.y * cs);
  vec3 wp = c + normal + (camRight * r.x + camUp * r.y) * uv2.x;
  float cell = floor(color.b * 3.0 + 0.5);
  vUV = (uv + vec2(mod(cell, 2.0), floor(cell / 2.0 + 0.25))) * 0.5;
  vCol = color;
  vPos = wp;
  vV = uv.y;
  gl_Position = viewProjection * vec4(wp, 1.0);
}`;
S.isleCloudFragmentShader = `
precision highp float;
varying vec2 vUV;
varying vec4 vCol;
varying vec3 vPos;
varying float vV;
uniform sampler2D puff;
uniform vec3 camPos;
uniform vec3 litCol;
uniform vec3 darkCol;
uniform vec3 sunDir;
uniform vec3 sunCol;
uniform float flash;
uniform vec3 fogColor;
uniform vec2 fogRange;
void main() {
  vec4 t = texture2D(puff, vUV);
  float dist = length(camPos - vPos);
  float a = t.a * vCol.g * smoothstep(25.0, 160.0, dist);
  if (a < 0.01) discard;
  vec3 col = mix(darkCol, litCol, clamp(t.r * 0.6 + vV * 0.5 + vCol.r * 0.3 - 0.15, 0.0, 1.0));
  vec3 toP = normalize(vPos - camPos);
  col += sunCol * pow(max(dot(toP, sunDir), 0.0), 8.0) * (1.0 - t.a) * 0.8;
  col += vec3(0.6, 0.65, 0.8) * flash;
  float f = clamp((dist - fogRange.x) / max(fogRange.y - fogRange.x, 1.0), 0.0, 1.0) * 0.85;
  gl_FragColor = vec4(mix(col, fogColor, f), a);
}`;

// ---------------------------------------------------------------- valley mist
S.isleMistVertexShader = `
precision highp float;
attribute vec3 position;
attribute vec2 uv;
uniform mat4 world;
uniform mat4 viewProjection;
varying vec3 vPos;
varying vec2 vUV;
void main() {
  vec4 wp = world * vec4(position, 1.0);
  vPos = wp.xyz;
  vUV = uv;
  gl_Position = viewProjection * wp;
}`;
S.isleMistFragmentShader = `
precision highp float;
varying vec3 vPos;
varying vec2 vUV;
uniform float time;
uniform vec3 camPos;
uniform vec3 mistCol;
uniform float alphaK;
${NOISE}
${FOG}
${HMAP}
void main() {
  vec2 p = vPos.xz - ISLE_C;
  float dist = length(camPos - vPos);
  float n = fbm3(p * 0.006 + vec2(time * 0.012, -time * 0.007)) * 0.7 + fbm3(p * 0.021 - vec2(time * 0.02, time * 0.015)) * 0.5;
  float edge = 1.0 - smoothstep(0.55, 1.0, length(vUV - 0.5) * 2.0);
  float above = smoothstep(0.0, 16.0, vPos.y - landAt(vPos.xz));
  float a = smoothstep(0.38, 0.85, n) * edge * above * smoothstep(8.0, 90.0, dist) * alphaK;
  if (a < 0.005) discard;
  gl_FragColor = vec4(applyFog(mistCol, dist * 0.6, vPos.y), a);
}`;

export const ISLE_SHADERS = true;
