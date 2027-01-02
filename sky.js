// sky.js — the sky over the city on MEDIUM and HIGH (gfx.js): blue that deepens
// overhead, a sun with its glow, and clouds with lit tops and shaded
// undersides. (LOW has the plain sky and the flat puffs of cloud: main.js. The
// Himalayas and the isles have skies of their own.)
//
//   buildSky(camera)      main.js, once
//   showSky(on)           not in the other worlds, nor under the water
//
// It's drawn last of the solid things, as far off as anything can be, so only
// where there's nothing else in front. At night main.js's stars come up over it.
import { scene } from "./engine.js";
import { LEVEL, GFX } from "./gfx.js";
import { surfaceOn, bindSurface } from "./surface.js";
import { SURFU, SKY, skyNoise } from "./skyGlsl.js";

const strip = (s) => s.replace(/\/\/.*$/gm, "");
const STEPS = LEVEL === "high" ? 22 : 11;
BABYLON.Effect.ShadersStore.cloudSkyVertexShader = `
precision highp float;
attribute vec3 position;
uniform mat4 viewProjection;
uniform vec3 eye;
varying vec3 vWay;
void main() {
  vWay = position;
  vec4 p = viewProjection * vec4(eye + position, 1.0);
  gl_Position = vec4(p.xy, p.w * 0.9999999, p.w);
}`;
BABYLON.Effect.ShadersStore.cloudSkyFragmentShader = strip(`
precision highp float;
precision highp sampler2DArray;
varying vec3 vWay;
${SURFU}
${SKY}
// How thick the cloud is at p (km), h of the way up through the layer: flat
// underneath, billowing on top.
float cloud(vec2 p, float h, float lod) {
  // (read a little aside the higher up, or it would be made of upright pillars)
  float n = textureLod(skyNoise, p * 0.043 + h * vec2(0.021, -0.013), lod).r + (textureLod(skyNoise, p * 0.0071 + 0.37, 0.0).r - 0.5) * 0.45;
  float d = n - 0.545 - h * h * 0.17;
  if (d < -0.02) return 0.0;
  d -= (1.0 - textureLod(skyNoise, p * 0.13 + h * vec2(-0.15, 0.19), lod).g) * 0.07 * (0.4 + h);
  d -= (1.0 - textureLod(skyNoise, p * 0.37 + h * vec2(0.43, 0.37), lod).g) * 0.045;
  return clamp(d * 7.0, 0.0, 1.0) * smoothstep(0.0, 0.12, h);
}
void main() {
  vec3 d = normalize(vWay);
  vec3 c = skyAir(d);
  float day = sfTop.w, s = dot(d, sfSun.xyz);
  // the sun itself
  c += sfCol.rgb * day * (smoothstep(0.99985, 0.99995, s) * 3.0 + 0.5 * pow(max(s, 0.0), 900.0));
  if (d.y > 0.012 && day > 0.02) {
    vec2 wind = sfSky.w * vec2(0.011, 0.005);
    // high up: thin wisps
    vec2 q = d.xz / (d.y + 0.05) * 7.0;
    float w = smoothstep(0.56, 0.85, textureLod(skyNoise, q * vec2(0.011, 0.03) + wind * 0.02, 0.0).b) * smoothstep(0.35, 0.7, textureLod(skyNoise, q * 0.006 + 0.2, 0.0).r);
    c = mix(c, mix(sfSky.rgb, vec3(0.96), 0.6), w * 0.30 * smoothstep(0.03, 0.25, d.y));
    // through the layer of clouds, near side first (the ground is round, so
    // they come down to the horizon)
    float R = 420.0, lo = 1.5, hi = 2.5, b = R * d.y;
    float t0 = sqrt(b * b + 2.0 * R * lo + lo * lo) - b, t1 = sqrt(b * b + 2.0 * R * hi + hi * hi) - b;
    float seen = 1.0, dt = (t1 - t0) / ${STEPS.toFixed(1)}, t = t0 + dt * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
    float lod = clamp(log2(t0 / 9.0), 0.0, 4.0);
    vec3 sum = vec3(0.0), warm = sfCol.rgb / max(max(sfCol.r, max(sfCol.g, sfCol.b)), 0.01);
    vec3 top = mix(vec3(0.97), warm, 0.55) * mix(0.72, 1.0, smoothstep(0.0, 0.4, sfSun.y)), under = mix(sfSky.rgb, sfTop.rgb, 0.45) * 0.78 + 0.04;
    vec2 off = sfSun.xz / max(sfSun.y, 0.35) * 0.3;
    float rim = pow(max(s, 0.0), 10.0) * 0.35;
    for (int i = 0; i < ${STEPS}; i++) {
      float h = (float(i) + 0.5) / ${STEPS.toFixed(1)};
      vec2 p = d.xz * t + wind;
      float a = cloud(p, h, lod);
      if (a > 0.01) {
        float deep = cloud(p + off, min(h + 0.28, 0.98), lod + 1.0) * 1.5 + a * (1.0 - h) * 0.9;
        float lit = exp(-deep * 1.25);
        vec3 col = mix(under, top, clamp(lit * 0.95 + h * 0.16, 0.0, 1.0)) + warm * rim * lit;
        float k = 1.0 - exp(-a * dt * 5.5);
        sum += col * k * seen;
        seen *= 1.0 - k;
        if (seen < 0.03) break;
      }
      t += dt;
    }
    float far = smoothstep(0.03, 0.2, d.y) * smoothstep(0.02, 0.35, day);
    c = mix(c, sum + c * seen, far);
  }
  gl_FragColor = vec4(min(c, vec3(1.0)), 1.0);
}`);

let dome = null;
export function buildSky() {
  if (!GFX.rich || !surfaceOn()) return false;
  const tex = skyNoise(scene);
  const m = new BABYLON.ShaderMaterial("cloudSkyM", scene, { vertex: "cloudSky", fragment: "cloudSky" }, {
    attributes: ["position"], uniforms: ["viewProjection", "eye"], samplers: ["skyNoise"], uniformBuffers: ["SurfU"],
    needAlphaBlending: true, // (so it's drawn after everything solid: only where it's seen)
  });
  m.backFaceCulling = false;
  m.disableDepthWrite = true;
  m.setTexture("skyNoise", tex);
  m.onBindObservable.add(() => {
    const e = m.getEffect();
    e.setVector3("eye", scene.activeCamera.globalPosition);
    bindSurface(e, true);
  });
  dome = BABYLON.MeshBuilder.CreateBox("cloudSky", { size: 20 }, scene);
  dome.material = m;
  dome.isPickable = false;
  dome.alwaysSelectAsActiveMesh = true;
  dome.doNotSyncBoundingInfo = true;
  dome.freezeWorldMatrix();
  dome.alphaIndex = -1; // (but before the stars and the moon)
  dome.infiniteDistance = true; // (underwater.js hides all that are)
  return true;
}
export function showSky(on) { if (dome && dome.isEnabled(false) !== on) dome.setEnabled(on); }
