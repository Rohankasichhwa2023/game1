// surface.js — what the city is made of, close to: asphalt, paving, brick,
// plaster, roof tiles, slate, stone and cobbles, each with a colour, a relief
// (normal) and a roughness map, and wear on top: cracked and patched roads
// with oil down the lanes. Everything else stays clean: no grime, streaks or
// moss on the houses, no cracks or stains on the pavements (the user's wish).
// The grass is here too, as seen from above; its blades are in grass.js.
//
//   installSurface({...})   engine.js, before any material is made
//   dress(m)                engine.js, textures.js: each material as it's made;
//                           the ones named in SURFACES get their maps
//
// The maps (surfaceMaps.js) are two stacks of pictures shared by everything, so
// this adds no draw calls and next to no loading. They go on top of what was
// there: a material keeps its own colour and painted texture (a facade's
// windows, say), and the maps multiply it. In a facade's painted texture the
// alpha channel, which nothing else reads, says what's wall and what's window
// (textures.js markWalls), so there are no bricks on the glass.
//
// Plain-coloured materials are drawn merged, many in one (engine.js, plainM):
// there each vertex says what it's made of, in with its shininess.
//
// The roads and squares are unlit materials, which bumps would do nothing for:
// they're lightened and darkened here as the sun would.
//
// Phones (lite) get the colours and wear at half the size, without
// relief or roughness. ?nosurface leaves it all out, for comparing.
// On HIGH the main ones are photographs of the real thing (surfaceMaps.js
// PHOTOS), and all of it reflects what's round it (env.js). ?nophoto: painted.
import { ROOMS, ROOM_GLSL, ROOM_MAIN, ROOM_BARS, roomKind, roomSpan } from "./rooms.js";
import { LAYERS, SIZES, PHOTOS, MORE, paintMaps } from "./surfaceMaps.js";
import { ENV, installEnv } from "./env.js";
import { GFX, RICH } from "./gfx.js";
import { SURFU, SKY, skyNoise } from "./skyGlsl.js";

const has = (k) => new RegExp("[?&]" + k + "\\b").test(location.search);
const PHOTO = !!GFX.pbr && !has("nophoto");
const KINDS = PHOTO ? [...LAYERS, ...MORE] : LAYERS;
// how wide a kind's picture is (m), and how much smaller than the painted one
const wide = KINDS.map((k, i) => (PHOTO && PHOTOS[k]) || SIZES[i]);
const finer = (k) => (PHOTO && PHOTOS[k] && SIZES[LAYERS.indexOf(k)] ? SIZES[LAYERS.indexOf(k)] / PHOTOS[k] : 1);
let S = null, on = false, col = null, nrm = null, ubo = null;
export const surfaceOn = () => on;
// (MEDIUM, HIGH) the sky overhead and how much it's day: main.js sets them with the time of day
export const skyLook = { top: null, day: 1, sunset: 0 };

// material name → [kind, how it's laid, relief, lanes]
// how it's laid: > 0: by its own texture coordinates × this; < 0: by the world,
// one repeat per this many metres; 0: by the world at the kind's own size
const SURFACES = {
  asphaltM: ["asphalt", 4.5, 0.8, 1], apRunwayM: ["asphalt", 6.5, 0.7],
  walkCityM: ["paving", 1, 1], walkParisM: ["paving", 1.5, 1], walkParkM: ["paving", 1, 1], walkLondonM: ["paving", 0.75, 1], walkKtmM: ["paving", 1.5, 1],
  cityGroundM: ["paving", -6, 0.8], londonGroundM: ["paving", -6, 0.8], ktmSquareM: ["paving", -3, 1], parisPaveM: ["cobble", 0, 1],
  islandGrassM: ["grass", 0, 1], plazaLawnM: ["grass", 0, 1], rbLawnM: ["grass", 0, 1], lonLawnM: ["grass", 0, 1],
  ktmSlabM: ["paving", 1, 1], swayPaveM: ["paving", 1, 1], swayStepM: ["paving", 0.5, 1], swaySummitM: ["paving", -3, 1],
  roofTileM: ["tile", 1, 1], ktmTileM: ["tile", 1, 1], roofSlateM: ["slate", 1, 1],
  ktmBrickM: ["brick", 0, 1], swayBrickM: ["brick", 0, 1], swayWallM: ["plaster", 0, 1], swaySideM: ["stone", 0, 1],
};
// plain colours: only what they're made of
const PLAIN = {
  stoneM: "stone", stoneDarkM: "stone", corniceM: "plaster", chimneyM: "brick", roofFlatM: "asphalt",
  lonStoneM: "stone", lonStoneDarkM: "stone", lonPlainMansionM: "brick",
  ktmStoneM: "stone", ktmWhiteM: "plaster", ktmConcreteM: "plaster",
  bridgeConcreteM: "plaster", swayParapetM: "plaster", swayShrineM: "plaster",
};
function facadeKind(name) {
  if (/^(brick|lonMansion|lon_(stock|red|dark)|ktm_brick)/.test(name)) return ["brick", 0, 1];
  if (/^(brown|deco)/.test(name)) return ["stone", 0, 0.8];
  if (/^glass/.test(name)) return null; // (all glass and steel)
  return ["plaster", 0, 0.8];
}
export function plainKind(name) {
  if (!on) return 0;
  const k = PLAIN[name] || (/^lonPlainM_/.test(name) ? (/_(stock|red|dark)$/.test(name) ? "brick" : "plaster") : null);
  return k ? KINDS.indexOf(PHOTO && /Concrete/.test(name) ? "concrete" : k) + 1 : 0;
}

// ---------------------------------------------------------------- the shader
// (its comments are taken out: Babylon breaks shader code at every semicolon)
const WEAR = LAYERS.indexOf("wear").toFixed(1);
// The grass is lusher here and drier there (grass.js's blades too: they must match)
export const GRASS = "#5b8f40";
export const grassTone = `
vec3 grassTone(vec2 p) {
  float a = textureLod(sfColour, vec3(p / 31.0, ${WEAR}), 0.0).b * 0.45 + textureLod(sfColour, vec3(p.yx / 127.0, ${WEAR}), 0.0).b * 0.55;
  return mix(vec3(0.80, 0.93, 0.78), vec3(1.18, 1.07, 1.0), smoothstep(0.34, 0.66, a))${RICH ? " * vec3(0.98, 0.81, 0.86)" : ""};
}
`;
const GLSL = `
#ifndef ENVSEEN
${SURFU}
#endif
uniform highp sampler2DArray sfColour;
#ifndef SURF_LITE
uniform highp sampler2DArray sfRelief;
#endif
const float sfSize[${PHOTO ? KINDS.length : 9}] = float[${PHOTO ? KINDS.length : 9}](${wide.slice(0, PHOTO ? KINDS.length : 9).map((x) => x.toFixed(2)).join(", ")});
vec3 sfN0 = vec3(0.0, 1.0, 0.0);
vec3 sfN = vec3(0.0, 1.0, 0.0);
float sfRough = 1.0;
float sfMade = 0.0;    // 1 where there's a surface here (0: glass, plain things)
${grassTone}
`;
// The windows, on MEDIUM and HIGH: they mirror the sky and the street's other
// side, each pane hung a hair out of true, so no two show quite the same.
const PANES = `
#ifdef SURF_GLASS
#ifndef ENVSEEN
${SKY}
#endif
float sfHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 sfStreet(vec3 r, vec3 at) {
  float l = max(length(r.xz), 0.05), rise = r.y / l;
  vec2 to = at.xz + r.xz / l * 26.0, lot = floor(to / 15.0);
  float a = sfHash(lot), b = sfHash(lot + 41.0), top = (16.0 + 62.0 * a * a - at.y) / 30.0;
  vec3 wall = mix(vec3(0.42, 0.38, 0.34), vec3(0.50, 0.50, 0.50), b) * (0.45 + 0.35 * a) * (0.1 + 0.9 * sfTop.w);
  vec2 pane = vec2((to.x + to.y) * 0.3, (at.y + rise * 30.0) * 0.3), f = abs(fract(pane) - 0.5);
  wall *= 1.0 - 0.45 * smoothstep(0.36, 0.28, f.x) * smoothstep(0.36, 0.26, f.y);
  vec3 c = mix(wall, skySeen(r), smoothstep(top - 0.02, top + 0.02, rise));
  vec3 road = mix(sfSky.rgb, vec3(0.5), 0.5) * (0.06 + 0.3 * sfTop.w);
  return mix(road, c, smoothstep(-0.03, 0.03, rise + at.y / 30.0));
}
#endif
${ROOMS ? ROOM_GLSL : ""}`;
const MAIN = `
#ifdef SURF_GLASS
// (the glass: what isn't wall, and is dark)
float sfPane = (1.0 - smoothstep(0.55, 0.8, baseColor.a)) * (1.0 - smoothstep(0.30, 0.46, dot(baseColor.rgb, vec3(0.3, 0.59, 0.11))));
#ifdef SURF_ROOMS
float sfGlazed = 1.0 - smoothstep(0.27, 0.42, baseColor.a);   // (textures.js marks the panes)
#endif
#endif
#ifdef SURF_VERTEX
float sfKind = floor((vPlainSpec + 0.5) * 0.5);
vec4 sfHow = vec4(sfKind, 0.0, 0.8, 0.0);
#else
vec4 sfHow = sfHowU;
float sfKind = sfHow.x;
#endif
#ifndef SURF_FLAT
sfN0 = normalW;
#endif
sfN = sfN0;
if (sfKind > 0.5) {
  float sfL = sfKind - 1.0, sfFar = length(vEyePosition.xyz - vPositionW), sfNear = 1.0 - smoothstep(60.0, 170.0, sfFar);
  bool sfWall = abs(sfN0.y) < 0.5;
  // where on the surface: along the wall and up it, or on the ground
  vec2 sfAt = sfWall ? vec2(dot(vPositionW.xz, normalize(vec2(sfN0.z, -sfN0.x) + 1e-5)), vPositionW.y) : vPositionW.xz;
  vec2 sfUv = sfAt / (sfHow.y < 0.0 ? -sfHow.y : sfSize[int(sfL)]);
#ifdef SURF_UV
  if (sfHow.y > 0.0) sfUv = vMainUV1 * sfHow.y;
#endif
  sfMade = 1.0;
#ifdef SURF_MASK
  sfMade = smoothstep(0.6, 0.95, baseColor.a);
#endif
  vec3 sfTint = texture(sfColour, vec3(sfUv, sfL)).rgb * 2.0;
#ifndef SURF_LITE
  vec3 sfR = texture(sfRelief, vec3(sfUv, sfL)).rgb;
  vec2 sfLean = (sfR.xy * 2.0 - 1.0) * sfHow.z * 1.25;
  sfRough = sfR.z;
#endif
${PHOTO ? `  if (sfKind < 1.5) {
    // (the road again, bigger and turned: coarser stones among the fine, and no repeat to see)
    vec3 sfMore = vec3(vec2(sfUv.x * 0.8 - sfUv.y * 0.6, sfUv.x * 0.6 + sfUv.y * 0.8) * 0.23, sfL);
    sfTint *= mix(vec3(1.0), texture(sfColour, sfMore).rgb * 2.0, 0.75);
    sfLean += (texture(sfRelief, sfMore).xy * 2.0 - 1.0) * sfHow.z * 0.6;
  }
` : ""}  vec3 sfDirt = vec3(1.0);
  if (sfKind > 8.5${PHOTO ? " && sfKind < 9.5" : ""}) sfTint *= grassTone(vPositionW.xz);
  if (!sfWall && sfKind < 1.5) {
    // the road: cracked in some places and not others, and stained
    vec2 sfT = vec2(vPositionW.x * 0.8 - vPositionW.z * 0.6, vPositionW.x * 0.6 + vPositionW.z * 0.8);
    vec4 sfW = texture(sfColour, vec3(vPositionW.xz / 9.0, ${WEAR}));
    vec4 sfV = texture(sfColour, vec3(sfT / 14.3, ${WEAR}));
    float sfOld = texture(sfColour, vec3(sfT / 97.0, ${WEAR})).b;
    float sfC1 = (1.0 - sfW.r) * smoothstep(0.48, 0.6, sfOld), sfC2 = (1.0 - sfV.r) * smoothstep(0.46, 0.34, sfOld);
    float sfC = max(sfC1, sfC2 * 0.8);
    float sfS = sfW.g * 0.55 + sfV.g * 0.6;
    sfDirt *= 1.0 - 0.2 * sfS;
    sfRough -= 0.12 * sfS;
#ifdef SURF_UV
    if (sfHow.w > 0.5) {
      // dug up and filled in again: darker, smoother, a line of tar round it
      float sfP = 1.0 - texture(sfColour, vec3(vMainUV1 * vec2(0.62, 0.31) + vec2(0.13, 0.0), ${WEAR})).a;
      float sfSeam = clamp(4.0 * sfP * (1.0 - sfP), 0.0, 1.0);
      sfDirt *= mix(1.0, 0.76, sfP) * (1.0 - 0.45 * sfSeam);
      sfTint = mix(sfTint, vec3(dot(sfTint, vec3(0.3333))) * 0.6 + 0.4, sfP);
      sfC *= 1.0 - sfP;
      // down each lane: oil dripped along the middle, tyres' polish either side
      float sfO = abs(abs(vMainUV1.x * 8.0) - 1.95);
      float sfOil = exp(-sfO * sfO * 9.0) * (0.35 + 0.9 * sfV.b), sfTyre = exp(-(sfO - 0.8) * (sfO - 0.8) * 14.0);
      sfDirt *= 1.0 - 0.3 * sfOil * (0.5 + sfS);
      sfDirt *= 1.0 + 0.09 * sfTyre;
      sfRough -= 0.16 * sfTyre + 0.18 * sfOil * sfS;
    }
#endif
    sfDirt *= 1.0 - 0.62 * sfC * sfNear;
${RICH ? "    sfDirt *= 1.0 + 0.28 * sfTop.w;   // (under the full sun it's greyer than it is at night)" : ""}
#ifndef SURF_LITE
    sfLean += (texture(sfRelief, vec3(vPositionW.xz / 9.0, ${WEAR})).xy * 2.0 - 1.0) * sfC1;
#endif
  }
  baseColor.rgb *= mix(vec3(1.0), sfTint, sfMade) * sfDirt;
#ifndef SURF_LITE
  // tip the surface by its relief (which way the picture lies on it: from how
  // its coordinates change across the screen)
  vec3 sfPx = dFdx(vPositionW), sfPy = dFdy(vPositionW);
  vec2 sfUx = dFdx(sfUv), sfUy = dFdy(sfUv);
  vec3 sfA = cross(sfPy, sfN0), sfB = cross(sfN0, sfPx);
  vec3 sfTu = sfA * sfUx.x + sfB * sfUy.x, sfTv = sfA * sfUx.y + sfB * sfUy.y;
  float sfInv = max(dot(sfTu, sfTu), dot(sfTv, sfTv));
  if (sfInv > 0.0) {
    float sfHand = dot(sfPx, sfA) < 0.0 ? -1.0 : 1.0;
    sfLean *= sfNear * sfMade * inversesqrt(sfInv) * sfHand;
    sfN = normalize(sfN0 + sfTu * sfLean.x + sfTv * sfLean.y);
    // (a wall turned from the sun gets none on its bumps either)
    sfN = normalize(sfN - sfSun.xyz * max(dot(sfN, sfSun.xyz), 0.0) * (1.0 - smoothstep(0.0, 0.12, dot(sfN0, sfSun.xyz))));
  }
#ifndef SURF_FLAT
  normalW = sfN;
#endif
  sfRough = mix(0.3, clamp(sfRough, 0.2, 1.0), sfMade);
#endif
}
`;
// after the light's added up: the sun's sheen, as wide as the surface is rough
const SHINE = `
#ifndef SURF_LITE
if (sfKind > 0.5) {
#if defined(PCSS_LIT) || defined(PCSS_FLAT)
  float sfLit = 1.0 - pcShade;
#else
  float sfLit = 1.0;
#endif
#ifdef SURF_FLAT
  float sfD = clamp(max(dot(sfN, sfSun.xyz), 0.0) / max(sfSun.y, 0.3), 0.25, 1.7);
  color.rgb *= 1.0 + sfSun.w * sfLit * (sfD - min(1.0, sfSun.y / 0.3));
#endif
  float sfNv = max(dot(sfN, viewDirectionW), 0.0), sfNl = max(dot(sfN, sfSun.xyz), 0.0);
  float sfA2 = sfRough * sfRough, sfP = 2.0 / max(sfA2 * sfA2, 0.002);
  float sfNh = max(dot(sfN, normalize(viewDirectionW + sfSun.xyz)), 0.0);
  float sfF = 0.04 + 0.96 * pow(1.0 - sfNv, 5.0) * (1.0 - sfRough * 0.75);
  color.rgb += sfCol.rgb * min(sfF * (sfP + 2.0) * 0.125 * pow(sfNh, sfP), 0.8) * sfNl * sfLit;
#ifdef ENVSEEN
  if (enOn.x > 0.01) {
    vec2 sfK = envAB(sfRough, clamp(dot(sfN, viewDirectionW), 0.0, 1.0));
    color.rgb += envSeen(reflect(-viewDirectionW, sfN), sfRough) * (0.04 * sfK.x + sfK.y) * sfMade * enOn.x;
  }
#else
  color.rgb = mix(color.rgb, sfSky.rgb, sfF * (1.0 - sfRough) * 0.55 * sfMade);
#endif
}
#endif
#ifdef SURF_GLASS
#ifdef SURF_ROOMS
// (which way along the wall its picture runs)
vec3 riAcross = vec3(sfN0.z, 0.0, -sfN0.x);
float riWay = dot(dFdx(vPositionW), riAcross) * dFdx(vMainUV1.x) + dot(dFdy(vPositionW), riAcross) * dFdy(vMainUV1.x) < 0.0 ? -1.0 : 1.0;
#endif
${ROOMS ? ROOM_BARS : ""}if (sfPane > 0.02) {
  vec2 sgId = floor(vMainUV1 * sfGridU.xy), sgW = vec2(sfHash(sgId), sfHash(sgId + 17.0)) - 0.5;
  float sgFar = length(vEyePosition.xyz - vPositionW);
  vec3 sgN = normalize(sfN0 + (vec3(sfN0.z, 0.0, -sfN0.x) * (sgW.x + 0.5 * (textureLod(skyNoise, vPositionW.xy * 0.02 + vPositionW.z * 0.02, 2.0).b - 0.5)) + vec3(0.0, sgW.y, 0.0)) * 0.03);
  float sgNv = clamp(dot(sgN, viewDirectionW), 0.0, 1.0), sgF = 1.0 - sgNv;
  float sgK = sfPane * (sfGridU.z + (0.96 - sfGridU.z) * sgF * sgF * sgF * sgF * sgF);
  vec3 sgR = reflect(-viewDirectionW, sgN), sgE = sfStreet(sgR, vPositionW);
#ifdef ENVSEEN
  // (near you: the street that's really there)
  float sgReal = enOn.x * (1.0 - smoothstep(25.0, 70.0, sgFar));
  if (sgReal > 0.01) sgE = mix(sgE, envSeen(sgR, 0.03), sgReal);
#endif
#if defined(PCSS_LIT) || defined(PCSS_FLAT)
  float sgLit = 1.0 - pcShade;
#else
  float sgLit = 1.0;
#endif
${ROOMS ? ROOM_MAIN : ""}  sgE += sfCol.rgb * 1.6 * pow(max(dot(sgR, sfSun.xyz), 0.0), 600.0) * sgLit * sfTop.w;
  color.rgb = color.rgb * (1.0 - sgK * (0.25 + 0.75 * sfTop.w)) + sgE * sgK;
}
#endif
`;
const strip = (s) => s.replace(/\/\/.*$/gm, "");

function makePlugin() {
  return class Surf extends BABYLON.MaterialPluginBase {
    // how: [kind, laid, relief, lanes], or null: each vertex says (plainM)
    constructor(material, how, mask) {
      super(material, "Surf", 350, { SURF: false, SURF_VERTEX: false, SURF_FLAT: false, SURF_MASK: false, SURF_UV: false, SURF_LITE: false, SURF_GLASS: false, SURF_ROOMS: false });
      this.how = how;
      this.grid = RICH && mask && mask.cols ? mask : null; // (a facade's windows: so many across and up)
      this.mask = mask;
      const q = ROOMS && this.grid && mask.pane; // (rooms.js)
      this.room = q ? [mask.cellW * roomSpan(mask.room), mask.cellH, roomSpan(mask.room), roomKind(mask.room), ...q] : null;
      this._enable(true);
    }
    getClassName() { return "Surf"; }
    prepareDefinesBeforeAttributes(defines) {
      if (this.grid || (this.how && this.how[1] > 0)) { defines._needUVs = true; defines.MAINUV1 = true; }
    }
    prepareDefines(defines) {
      defines.SURF = true;
      defines.SURF_VERTEX = !this.how;
      defines.SURF_FLAT = this._material.disableLighting;
      defines.SURF_MASK = !!this.mask;
      defines.SURF_UV = !!(this.how && this.how[1] > 0);
      defines.SURF_LITE = !nrm;
      defines.SURF_GLASS = !!this.grid;
      defines.SURF_ROOMS = !!this.room;
    }
    getSamplers(s) { s.push("sfColour", "sfRelief"); if (this.grid && !ENV) s.push("skyNoise"); }
    getUniformBuffersNames(u) { u.push("SurfU"); }
    getUniforms() {
      const u = { ubo: [{ name: "sfHowU", size: 4, type: "vec4" }], fragment: "uniform vec4 sfHowU;" };
      if (RICH) { u.ubo.push({ name: "sfGridU", size: 4, type: "vec4" }); u.fragment += "\nuniform vec4 sfGridU;"; }
      if (ROOMS) { u.ubo.push({ name: "sfRoomU", size: 4, type: "vec4" }, { name: "sfPaneU", size: 4, type: "vec4" }); u.fragment += "\nuniform vec4 sfRoomU;\nuniform vec4 sfPaneU;"; }
      return u;
    }
    bindForSubMesh(u, _scene, _engine, subMesh) {
      const h = this.how;
      if (h) u.updateFloat4("sfHowU", h[0], h[1], h[2], h[3]);
      if (this.grid) u.updateFloat4("sfGridU", this.grid.cols, this.grid.rows, h && h[0] ? 0.16 : this.room ? 0.24 : 0.36, this.mask.night ? 1 / this.mask.night.rep : 1);
      const r = this.room;
      if (r) { u.updateFloat4("sfRoomU", r[0], r[1], r[2], r[3]); u.updateFloat4("sfPaneU", r[4], r[5], r[6], r[7]); }
      const e = subMesh.effect;
      if (!e) return;
      e.bindUniformBuffer(ubo.getBuffer(), "SurfU"); // (as shadows.js bindShadows)
      e.setTexture("sfColour", col);
      if (nrm) e.setTexture("sfRelief", nrm);
      if (this.grid) e.setTexture("skyNoise", skyNoise(S.scene));
    }
    getCustomCode(type) {
      if (type === "vertex") return null;
      return {
        CUSTOM_FRAGMENT_DEFINITIONS: strip(GLSL + (RICH ? PANES : "")),
        CUSTOM_FRAGMENT_UPDATE_DIFFUSE: strip(MAIN),
        CUSTOM_FRAGMENT_BEFORE_FOG: strip(SHINE),
      };
    }
  };
}
export const isSurfacePlugin = (p) => p.name === "Surf" || p.name === "Leaf" || p.name === "Env"; // (Leaf: foliage.js)
let Surf = null;

// Give a material its maps, if it's one that has any. facade: its painted
// texture says what's wall (alpha); { cols, rows }: how many windows it shows.
export function dress(m, facade = false) {
  if (!on) return m;
  const s = facade ? facadeKind(m.name.replace(/M$/, "")) : SURFACES[m.name];
  if (!s && RICH && facade) { new Surf(m, [0, 0, 0, 0], facade); return m; } // (a glass tower)
  if (!s) return m;
  // (a photograph covers less ground than the painted one it stands in for)
  new Surf(m, [LAYERS.indexOf(s[0]) + 1, s[1] > 0 ? s[1] * finer(s[0]) : s[1] / finer(s[0]), s[2], s[3] || 0], facade);
  m.__paved = /^(asphalt|paving|cobble)$/.test(s[0]); // (grass.js: nothing grows there)
  return m;
}
// (for shaders of other files: the pictures, and with sun the light and the time)
export function bindSurface(effect, sun) {
  effect.setTexture("sfColour", col);
  if (sun) effect.bindUniformBuffer(ubo.getBuffer(), "SurfU");
}
export function dressPlain(m) { if (on) new Surf(m, null, false); }

export function installSurface(o) {
  S = o;
  const eng = o.engine;
  if (has("nosurface") || !eng.supportsUniformBuffers || eng.webGLVersion < 2) return;
  const N = o.LITE ? 256 : GFX.surf, T = BABYLON.Texture, blank = new Uint8Array(N * N * 4 * KINDS.length);
  // (flat and grey until the maps are ready: they take 2 s to paint, so a
  // worker does it while the city loads)
  const stack = (px, name) => {
    const data = blank.slice();
    new Uint32Array(data.buffer).fill(px);
    const t = new BABYLON.RawTexture2DArray(data, N, N, KINDS.length, BABYLON.Engine.TEXTUREFORMAT_RGBA, o.scene, true, false, T.TRILINEAR_SAMPLINGMODE);
    t.name = name;
    t.wrapU = t.wrapV = T.WRAP_ADDRESSMODE;
    t.anisotropicFilteringLevel = o.LITE ? 4 : GFX.aniso;
    return t;
  };
  col = stack(0xff808080, "surfaceColour");
  if (!o.LITE) nrm = stack(0xffd08080, "surfaceRelief");
  const ready = (m) => { col.update(m.col); if (nrm) nrm.update(m.nrm); };
  const here = () => ready(paintMaps(N, !o.LITE, null, PHOTO));
  try {
    const w = new Worker(new URL("./surfaceMaps.js", import.meta.url), { type: "module" });
    w.onmessage = (e) => { ready(e.data); w.terminate(); };
    w.onerror = () => { w.terminate(); here(); };
    w.postMessage({ size: N, relief: !o.LITE, photos: PHOTO });
  } catch { here(); }
  ubo = new BABYLON.UniformBuffer(eng, undefined, true, "SurfU");
  for (const k of ["sfSun", "sfCol", "sfSky", "sfTop"]) ubo.addUniform(k, 4);
  ubo.create();
  installEnv({ ...o, surf: () => ubo });
  Surf = makePlugin();
  on = true;
  o.scene.onBeforeRenderObservable.add(() => {
    const { sun, hemi, scene } = S, d = sun.direction, l = Math.hypot(d.x, d.y, d.z) || 1, I = sun.intensity, c = sun.diffuse, sky = scene.clearColor;
    const up = I * Math.max(0, -d.y / l);
    ubo.updateFloat4("sfSun", -d.x / l, -d.y / l, -d.z / l, up / (up + hemi.intensity + 0.001));
    ubo.updateFloat4("sfCol", c.r * I, c.g * I, c.b * I, 0);
    ubo.updateFloat4("sfSky", sky.r, sky.g, sky.b, (performance.now() / 1000) % 3600);
    const t = skyLook.top;
    ubo.updateFloat4("sfTop", t ? t.r : sky.r * 0.62, t ? t.g : sky.g * 0.72, t ? t.b : sky.b * 0.9, skyLook.day);
    ubo.update();
  });
}
