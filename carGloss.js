// carGloss.js — clearcoat paint, reflecting windows and shiny metal for the
// vehicles (vehicles.js, cockpit.js).
//
// The world a car reflects is worked out in the shader, not drawn: a real
// reflection (a cube map) means drawing the city again from the car, and draw
// calls are what limit this game. So: the real sky's colours for the time of
// day, some cloud, the road below, and between them a made-up row of buildings.
// The buildings are fixed to the ground, not to the car, so they slide over
// its windows and doors as it drives by, as real ones do.
//
//   gloss(material, kind)     one kind for the whole material
//   GLOSS.VERTEX              ... or per vertex, in the colour's alpha (the far
//                             models, all of a car in one mesh: glossAlpha)
//
// The sun's own glint is the material's ordinary specular light: that way the
// soft shadows (shadows.js) put it out in the shade, with the rest of the sun.
import { scene, engine, sun, hemi, skyLight, clamp } from "./engine.js";
import { ENV } from "./env.js";

export const GLOSS = { PAINT: 1, GLASS: 2, METAL: 3, VERTEX: 4, LENS: 5 }; // (LENS: a tail lamp, close up only)
// a kind as a vertex colour's alpha (1: not glossy)
export const glossAlpha = (kind) => (kind ? 1 - kind / 4 : 1);

const ok = engine.supportsUniformBuffers && engine.webGLVersion >= 2;
let ubo = null;

// (no comments inside: Babylon splits shader code at every semicolon)
const GLSL = `
layout(std140) uniform CarSky {
  vec4 csZenith;
  vec4 csHorizon;
  vec4 csGround;
  vec4 csWall;
};
float csHash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float csNoise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(csHash(i), csHash(i + vec2(1.0, 0.0)), f.x), mix(csHash(i + vec2(0.0, 1.0)), csHash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec3 csWorld(vec3 r, vec3 at) {
  float flatLen = max(length(r.xz), 0.05), rise = r.y / flatLen;
  vec3 sky = mix(csHorizon.rgb, csZenith.rgb, smoothstep(0.0, 0.75, r.y));
  float cloud = smoothstep(0.5, 0.78, csNoise(r.xz / (max(r.y, 0.0) + 0.22) * 1.6 + 7.0));
  sky += csZenith.w * cloud * smoothstep(0.05, 0.3, r.y);
  vec2 far = at.xz + r.xz / flatLen * 20.0;
  vec2 lot = floor(far / 13.0);
  float a = csHash(lot), b = csHash(lot + 41.0);
  float top = 0.12 + 0.75 * a * a;
  vec3 wall = csWall.rgb * (0.55 + 0.6 * b);
  vec2 pane = vec2((far.x + far.y) * 0.4, rise * 9.0);
  vec2 pf = abs(fract(pane) - 0.5);
  float win = (1.0 - smoothstep(0.22, 0.34, pf.x)) * (1.0 - smoothstep(0.2, 0.34, pf.y));
  float lit = step(0.55, csHash(floor(pane) + lot * 7.0));
  wall = mix(wall, mix(wall * 0.6, vec3(1.0, 0.78, 0.45), csWall.w * lit), win * 0.7);
  vec3 c = mix(wall, sky, smoothstep(top - 0.03, top + 0.03, rise));
  return mix(csGround.rgb * (1.0 + 1.6 * smoothstep(-0.7, 0.0, rise)), c, smoothstep(-0.05, 0.03, rise));
}
vec3 csGloss(vec3 c, float kind, vec3 n, vec3 v, vec3 at) {
  float nv = clamp(dot(n, v), 0.0, 1.0), f = 1.0 - nv;
  float f2 = f * f;
  vec3 e = csWorld(reflect(-v, n), at);
  if (kind < 1.5) {
    float up = max(n.y, 0.0);
    vec3 deep = c * (0.5 + 0.62 * nv * nv);
    deep += (c * 0.6 + 0.02) * mix(csHorizon.rgb, csZenith.rgb, up) * (0.2 + 0.55 * up * up);
    return mix(deep, e, 0.11 + 0.72 * f2 * f);
  }
  if (kind < 2.5) return mix(c * 0.6, e * 0.9, 0.13 + 0.72 * f2 * f);
  if (kind > 4.5) {
    float rib = abs(fract(at.y * 46.0) - 0.5) * 2.0;
    vec3 lens = c * (0.55 + 0.45 * rib) + c * 1.6 * csWall.w;
    return mix(lens, e, 0.05 + 0.6 * f2 * f);
  }
  return mix(c * 0.55, e * (0.45 + c * 0.75), 0.6 + 0.3 * f2);
}
`;

// On HIGH: paint, glass and metal as they are, lit by what's really round the
// car (env.js). Paint is two layers: a metallic coat that mirrors softly, in its
// own colour, with flakes that glitter in the sun, under a clear one that
// mirrors sharply (more than in life: colours are mixed here as the screen has
// them, where faint light counts for less). CARGLOSS_ROUGH: how rough a metal is (hundredths).
const REAL = `
varying vec3 vCgAt;
vec3 csReal(vec3 c, float kind, vec3 n, vec3 v, float rough, float lit) {
  float nv = clamp(dot(n, v), 0.0, 1.0), f = 1.0 - nv, f5 = 0.9 * f * f * f + 0.1 * f;
  vec3 r = reflect(-v, n);
  if (kind < 1.5) {
    vec3 body = c * (0.72 + 0.2 * nv) + (c * 1.3 + 0.02) * (envSeen(r, 0.45) * 0.55 + envSeen(normalize(n + vec3(0.0, 0.35, 0.0)), 0.8) * 0.4);
    float off = length(vEyePosition.xyz - vPositionW);
    if (off < 9.0 && lit > 0.0) {
      vec3 cell = floor(vCgAt * 620.0);
      float a = csHash(cell.xy + cell.z * 17.3), b = csHash(cell.yz + cell.x * 31.7);
      vec3 fn = normalize(n + (vec3(a, b, fract(a * 7.0 + b * 3.0)) - 0.5) * 0.7);
      body += c * sfCol.rgb * lit * 2.2 * step(0.72, a) * pow(max(dot(fn, normalize(v + sfSun.xyz)), 0.0), 90.0) * (1.0 - smoothstep(3.0, 9.0, off));
    }
    return mix(body, envSeen(r, 0.0), 0.21 + 0.75 * f5);
  }
  if (kind < 2.5) return mix(c * 0.6, envSeen(r, 0.0), 0.22 + 0.74 * f5);
  vec2 k = envAB(rough, nv);
  return c * 0.15 + envSeen(r, rough) * (min(c * 0.6 + 0.6, vec3(1.05)) * k.x + k.y);
}
`;

class CarGloss extends BABYLON.MaterialPluginBase {
  constructor(material, kind) {
    super(material, "CarGloss", 250, { CARGLOSS: false, CARGLOSS_KIND: 0, CARGLOSS_ROUGH: 0 });
    this.kind = kind;
    this._enable(true);
  }
  getClassName() { return "CarGloss"; }
  prepareDefines(defines) {
    defines.CARGLOSS = true;
    defines.CARGLOSS_KIND = this.kind;
    defines.CARGLOSS_ROUGH = this._material.specularPower > 150 ? 7 : this._material.specularPower > 80 ? 14 : 26; // (chrome, polished, alloy wheels)
  }
  getUniformBuffersNames(u) { u.push("CarSky"); }
  bindForSubMesh(_ubo, _scene, _engine, subMesh) {
    // (the buffer itself, every time: as shadows.js bindShadows)
    if (subMesh.effect) subMesh.effect.bindUniformBuffer(ubo.getBuffer(), "CarSky");
  }
  getCustomCode(type) {
    if (type === "vertex") return ENV ? { CUSTOM_VERTEX_DEFINITIONS: "varying vec3 vCgAt;", CUSTOM_VERTEX_MAIN_END: "vCgAt = position;" } : null;
    return {
      CUSTOM_FRAGMENT_DEFINITIONS: `#ifdef CARGLOSS\n${GLSL}\n${ENV ? REAL : ""}\n#endif`,
      CUSTOM_FRAGMENT_BEFORE_FOG: `#ifdef CARGLOSS
#if CARGLOSS_KIND == 4
float cgKind = floor((1.0 - vColor.a) * 4.0 + 0.5);
#else
float cgKind = float(CARGLOSS_KIND);
#endif
${ENV ? `#ifdef PCSS_LIT
float cgLit = 1.0 - pcShade;
#else
float cgLit = 1.0;
#endif
if (cgKind > 0.5 && cgKind < 4.5 && enOn.x > 0.01) color.rgb = csReal(color.rgb, cgKind, normalize(normalW), viewDirectionW, float(CARGLOSS_ROUGH) * 0.01, cgLit);
else ` : ""}if (cgKind > 0.5) color.rgb = csGloss(color.rgb, cgKind, normalize(normalW), viewDirectionW, vPositionW);
#endif`,
    };
  }
}

export function gloss(m, kind) {
  m.__gloss = kind;
  if (!ok) return m;
  if (!ubo) start();
  new CarGloss(m, kind);
  return m;
}

function start() {
  ubo = new BABYLON.UniformBuffer(engine, undefined, true, "CarSky");
  for (const k of ["csZenith", "csHorizon", "csGround", "csWall"]) ubo.addUniform(k, 4);
  ubo.create();
  scene.onBeforeRenderObservable.add(() => {
    // day: 0 night … 1 noon (main.js applyTimeOfDay: the sky's light is 0.3 … 0.78)
    const day = clamp((skyLight() - 0.3) / 0.48, 0, 1), s = scene.clearColor, h = hemi.diffuse, sd = sun.diffuse;
    const lum = 0.16 + 0.84 * day;
    // (deeper blue overhead, paler down at the horizon)
    ubo.updateFloat4("csZenith", s.r * 0.62, s.g * 0.72, s.b * 0.9, 0.3 * day);
    ubo.updateFloat4("csHorizon", s.r * 0.8 + 0.22 * day * sd.r, s.g * 0.8 + 0.22 * day * sd.g, s.b * 0.8 + 0.2 * day * sd.b, 0);
    ubo.updateFloat4("csGround", 0.2 * lum * h.r, 0.2 * lum * h.g, 0.21 * lum * h.b, 0);
    ubo.updateFloat4("csWall", 0.5 * lum * h.r, 0.46 * lum * h.g, 0.43 * lum * h.b, 1 - day);
    ubo.update();
  });
}
