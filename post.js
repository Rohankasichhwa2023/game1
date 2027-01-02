// post.js — what's done to the finished picture: ambient occlusion, a little
// bloom, ACES tone mapping, color grading (grade.js) and FXAA. (The haze is the
// fog's: main.js.)
//
//   installPost(...)     once, by engine.js   (?nopost leaves it all out; never on phones)
//   cyclePost()          F6: high / low / off
//
// Babylon's own SSAO2 draws the whole scene a second time to learn its depth
// and normals, and it's the number of draws that limits this game. So here the
// picture is drawn once, as ever, and the depth it left behind is copied; the
// occlusion is worked out from that alone (normals from how the depth slopes).
// Nothing in the scene is drawn twice.
//
//   scene ─┬─ ao (half size, HIGH) ─ aoBlur ─┐
//          ├─ bright (quarter) ─ blurH ─ blurV ─┤
//          └──────────── final: FXAA → × ao → + bloom → ACES → screen
//
// Bloom comes from the picture itself, so what a wall hides doesn't shine
// through it (as the glow layer's did).
import { GFX, keep } from "./gfx.js";
import { GRADING, GRADE_GLSL, bindGrade } from "./grade.js";
const STORE = keep("postQuality");
const NAMES = ["OFF", "LOW", "HIGH"];
let S = null, on = false, quality = 2, chain = null, attached = [];
let gl = null, eng = null, cam = null;
// copies of the scene's depth: the world's, and (in first person) the hands'
// and bars', which are drawn over the world on a cleared depth
const world = { tex: null, fb: null, it: null, w: 0, h: 0 }, hands = { ...world };
let smooth = true; // (the canvas smooths its own edges)
let split = false; // (this frame had both)

const DEPTH = `
uniform vec4 lens;    // near, far, tan(half fov) x, y
float lin(float d) { return lens.x * lens.y / (lens.y - d * (lens.y - lens.x)); }
`;
const FRAG = {
  // How much of what's round each point stands in the light's way. Writes the
  // light left, and the depth (two bytes) for the blur to stay inside edges.
  ao: `precision highp float; precision highp sampler2D;
varying vec2 vUV;
uniform sampler2D depthT;
uniform sampler2D handsT;
uniform vec4 look;    // radius (m), strength, fades out from / to (m)
uniform float split;
${DEPTH}
vec3 at(ivec2 p, ivec2 size) {
  p = clamp(p, ivec2(0), size - 1);
  float z = lin(texelFetch(depthT, p, 0).r);
  vec2 n = (vec2(p) + 0.5) / vec2(size) * 2.0 - 1.0;
  return vec3(n * lens.zw * z, z);
}
void main() {
  ivec2 size = textureSize(depthT, 0), p = ivec2(vUV * vec2(size));
  vec3 P = at(p, size);
  float k = clamp(P.z / 160.0, 0.0, 1.0) * 255.0, far = 1.0 - smoothstep(look.z, look.w, P.z);
  gl_FragColor = vec4(1.0, floor(k) / 255.0, fract(k), 1.0);
  if (far <= 0.0 || (split > 0.5 && texelFetch(handsT, p, 0).r < 1.0)) return;
  // the surface's facing: from the neighbours on the side nearer in depth
  vec3 r = at(p + ivec2(1, 0), size) - P, l = P - at(p - ivec2(1, 0), size);
  vec3 u = at(p + ivec2(0, 1), size) - P, d = P - at(p - ivec2(0, 1), size);
  vec3 N = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(d.z) ? u : d));
  if (dot(N, P) > 0.0) N = -N;
  float reach = min(look.x / (P.z * lens.w) * 0.5, 0.14);      // (of the picture's height)
  float px = reach * float(size.y);
  if (px < 2.0) return;
  // (each of a 4 by 4 block of pixels looks in directions of its own, evenly
  // spread; the blur, 4 by 4 too, puts them together)
  ivec2 c = ivec2(gl_FragCoord.xy) & 3;
  float turn = 6.2832 / 16.0 * float((c.x * 5 + c.y * 4 + (c.x & 1) * 8) & 15);
  float sum = 0.0;
  for (int i = 0; i < ${GFX.ao}; i++) {
    float t = (float(i) + 0.6) / ${GFX.ao}.0, a = float(i) * 2.39996 + turn;
    vec3 v = at(p + ivec2(vec2(cos(a), sin(a)) * px * t), size) - P;
    float dd = dot(v, v), in1 = max(0.0, 1.0 - dd / (look.x * look.x));
    sum += in1 * max(0.0, dot(v, N) - 0.012 - 0.0025 * P.z) / sqrt(dd + 0.0004);
  }
  float o = clamp(1.0 - sum * look.y / ${GFX.ao}.0, 0.0, 1.0);
  gl_FragColor.r = mix(1.0, o, far);
}`,
  aoBlur: `precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec2 step1;
void main() {
  vec4 m = texture2D(textureSampler, vUV);
  float z = m.g + m.b / 255.0, sum = 0.0, w = 0.0;
  for (int y = -2; y < 2; y++) for (int x = -2; x < 2; x++) {
    vec4 q = texture2D(textureSampler, vUV + (vec2(x, y) + 0.5) * step1);
    float k = max(0.02, 1.0 - abs(q.g + q.b / 255.0 - z) / (0.0015 + z * 0.03));
    sum += q.r * k; w += k;
  }
  gl_FragColor = vec4(sum / w, m.gb, 1.0);
}`,
  bright: `precision highp float;
varying vec2 vUV;
uniform sampler2D sceneT;
uniform vec2 step1;
vec3 b(vec2 o) {
  vec3 c = texture2D(sceneT, vUV + o * step1).rgb;
  // (nearly white, or a strong pure colour next to dark ones: not a blue sky)
  float hi = max(c.r, max(c.g, c.b)), lo = min(c.r, min(c.g, c.b));
  return c * max(smoothstep(0.84, 1.0, lo), smoothstep(0.9, 1.0, hi) * smoothstep(0.55, 0.75, hi - lo));
}
void main() {
  gl_FragColor = vec4((b(vec2(-1.0, -1.0)) + b(vec2(1.0, -1.0)) + b(vec2(-1.0, 1.0)) + b(vec2(1.0, 1.0))) * 0.25, 1.0);
}`,
  blur: `precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;
uniform vec2 step1;
void main() {
  vec3 c = texture2D(textureSampler, vUV).rgb * 0.1964;
  c += (texture2D(textureSampler, vUV + step1 * 1.4118).rgb + texture2D(textureSampler, vUV - step1 * 1.4118).rgb) * 0.2969;
  c += (texture2D(textureSampler, vUV + step1 * 3.2941).rgb + texture2D(textureSampler, vUV - step1 * 3.2941).rgb) * 0.0945;
  c += (texture2D(textureSampler, vUV + step1 * 5.1765).rgb + texture2D(textureSampler, vUV - step1 * 5.1765).rgb) * 0.0104;
  gl_FragColor = vec4(c, 1.0);
}`,
  final: `precision highp float;
varying vec2 vUV;
uniform sampler2D textureSampler;   // the bloom
uniform sampler2D sceneT;
uniform sampler2D aoT;
uniform vec2 px;                    // one of the scene's pixels
uniform vec3 mixK;                  // occlusion on, bloom, exposure
float luma(vec3 c) { return dot(c, vec3(0.299, 0.587, 0.114)); }
// FXAA (the short form): blur along an edge, never across it
vec3 fxaa() {
  vec3 m = texture2D(sceneT, vUV).rgb;
  float nw = luma(texture2D(sceneT, vUV + vec2(-1.0, -1.0) * px).rgb), ne = luma(texture2D(sceneT, vUV + vec2(1.0, -1.0) * px).rgb);
  float sw = luma(texture2D(sceneT, vUV + vec2(-1.0, 1.0) * px).rgb), se = luma(texture2D(sceneT, vUV + vec2(1.0, 1.0) * px).rgb), l = luma(m);
  float lo = min(l, min(min(nw, ne), min(sw, se))), hi = max(l, max(max(nw, ne), max(sw, se)));
  // (MEDIUM, HIGH: what's finer than its surroundings stands out a little more)
  float sharp = ${GFX.sharpen ? `clamp((l - (nw + ne + sw + se) * 0.25) * ${GFX.sharpen.toFixed(2)}, -0.03, 0.03)` : "0.0"};
  m += sharp;
  if (hi - lo < max(0.04, hi * 0.125)) return m;
  vec2 d = vec2(-((nw + ne) - (sw + se)), (nw + sw) - (ne + se));
  float r = 1.0 / (min(abs(d.x), abs(d.y)) + max((nw + ne + sw + se) * 0.03125, 0.0078));
  d = clamp(d * r, vec2(-8.0), vec2(8.0)) * px;
  vec3 a = 0.5 * (texture2D(sceneT, vUV - d / 6.0).rgb + texture2D(sceneT, vUV + d / 6.0).rgb);
  vec3 b = a * 0.5 + 0.25 * (texture2D(sceneT, vUV - d * 0.5).rgb + texture2D(sceneT, vUV + d * 0.5).rgb);
  float lb = luma(b);
  return (lb < lo || lb > hi ? a : b) + sharp;
}
// ACES, the reference curve as fitted by Stephen Hill
vec3 aces(vec3 c) {
  c = vec3(dot(c, vec3(0.59719, 0.35458, 0.04823)), dot(c, vec3(0.076, 0.90834, 0.01566)), dot(c, vec3(0.0284, 0.13383, 0.83777)));
  c = (c * (c + 0.0245786) - 0.000090537) / (c * (0.983729 * c + 0.432951) + 0.238081);
  c = vec3(dot(c, vec3(1.60475, -0.53108, -0.07367)), dot(c, vec3(-0.10208, 1.10813, -0.00605)), dot(c, vec3(-0.00327, -0.07276, 1.07602)));
  return clamp(c, 0.0, 1.0);
}
${GRADING ? GRADE_GLSL : ""}
void main() {
  vec3 c = fxaa();
  if (mixK.z == 0.0) { gl_FragColor = vec4(c, 1.0); return; }
  float l = luma(c);
  // (what shines by itself, or is bright in the sun, has no dark corners)
  if (mixK.x > 0.5) c *= mix(texture2D(aoT, vUV).r, 1.0, smoothstep(0.75, 1.0, l));
  c += texture2D(textureSampler, vUV).rgb * mixK.y;
  // The scene's colours stop at 1: its brightest are taken to be brighter than
  // that, for the curve to round off. Its darkest, which the curve would sink
  // into black, mostly stay as they were (nights are dark enough).
  float m = min(c.r, min(c.g, c.b)), m2 = m * m;
  vec3 t = pow(aces(pow(c, vec3(2.2)) * mixK.z * (1.0 + 1.5 * min(m2 * m2 * m2, 1.6)) / 0.6), vec3(1.0 / 2.2));
  // (the curve pales strong light colours, the sky most of all: half of that is
  // taken back)
  float lc = luma(c);
  t = mix(t, min(c * (luma(t) / max(lc, 0.001)), vec3(1.0)), 0.75);
  c = mix(t, c, 0.95 * exp(-lc * lc * 14.0));
${GRADING ? "  c = grade(c);" : ""}
  // (a grain too fine to see, so skies don't band)
  c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  gl_FragColor = vec4(c, 1.0);
}`,
};

// ---------------------------------------------------------------- the depth
function fit(D, w, h) {
  if (D.w === w && D.h === h) return;
  if (D.fb) { gl.deleteFramebuffer(D.fb); gl.deleteTexture(D.tex); }
  D.tex = gl.createTexture();
  const unit = gl.getParameter(gl.ACTIVE_TEXTURE), was = gl.getParameter(gl.TEXTURE_BINDING_2D);
  gl.bindTexture(gl.TEXTURE_2D, D.tex);
  gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT32F, w, h);   // (the format Babylon gives the scene's)
  for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
  for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
  gl.bindTexture(gl.TEXTURE_2D, was);
  gl.activeTexture(unit);
  D.fb = gl.createFramebuffer();
  const fb = eng._currentFramebuffer;
  gl.bindFramebuffer(gl.FRAMEBUFFER, D.fb);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, D.tex, 0);
  gl.drawBuffers([gl.NONE]);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  D.it = eng.wrapWebGLTexture(D.tex, false, BABYLON.Texture.NEAREST_SAMPLINGMODE, w, h);
  D.w = w; D.h = h;
}
let copied = 0;
function copyDepth(D) {
  const t = chain.ao.inputTexture;
  if (!t || eng._currentRenderTarget !== t) return;   // (some other picture: a shadow map, the glow)
  fit(D, t.width, t.height);
  const fb = eng._currentFramebuffer;
  gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
  gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, D.fb);
  gl.blitFramebuffer(0, 0, t.width, t.height, 0, 0, t.width, t.height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
  copied++;
}

// ---------------------------------------------------------------- the passes
// FXAA smooths the edges, so the canvas needn't as well (4 samples a pixel, a
// good 4 ms on a laptop): it's asked for only when the effects start off. (Can
// only be chosen as the canvas is made: engine.js asks before anything else.)
const wanted = () => {
  try { const q = localStorage.getItem(STORE); if (q !== null) return Math.max(0, Math.min(2, +q || 0)); } catch { /* ignore */ }
  return 2;
};
export function canvasSmooths(LITE) {
  return (smooth = LITE || /[?&]nopost\b/.test(location.search) || wanted() === 0);
}
function build() {
  const B = BABYLON, near = B.Texture.NEAREST_SAMPLINGMODE, soft = B.Texture.BILINEAR_SAMPLINGMODE;
  for (const k in FRAG) B.Effect.ShadersStore["post_" + k + "FragmentShader"] = FRAG[k];
  const pass = (name, frag, uniforms, samplers, ratio, mode) => {
    const p = new B.PostProcess("post_" + name, "post_" + frag, uniforms, samplers, ratio, null, mode, eng, false);
    p.externalTextureSamplerBinding = false;
    return p;
  };
  const GD = GRADING ? ["gdTone", "gdLow", "gdHigh"] : [];
  // (ratio: the size of what a pass reads; it writes at the next one's size)
  const c = {
    ao: pass("ao", "ao", ["lens", "look", "split"], ["depthT", "handsT"], 1, soft),
    aoBlur: pass("aoBlur", "aoBlur", ["step1"], null, 0.5, near),
    bright: pass("bright", "bright", ["step1"], ["sceneT"], 0.5, soft),
    // LOW: the scene goes straight into the bright pass
    first: pass("first", "bright", ["step1"], ["sceneT"], 1, soft),
    // OFF, on a canvas that doesn't smooth: FXAA alone
    plain: pass("plain", "final", ["px", "mixK", ...GD], ["sceneT", "aoT"], 1, soft),
    blurH: pass("blurH", "blur", ["step1"], null, 0.25, soft),
    blurV: pass("blurV", "blur", ["step1"], null, 0.25, soft),
    final: pass("final", "final", ["px", "mixK", ...GD], ["sceneT", "aoT"], 0.25, soft),
  };
  const head = () => (quality === 2 ? c.ao : c.first);
  c.ao.onApply = (e) => {
    const ty = Math.tan(cam.fov / 2);
    if (world.it) e._bindTexture("depthT", world.it);
    if (world.it) e._bindTexture("handsT", split ? hands.it : world.it);
    e.setFloat("split", split ? 1 : 0);
    e.setFloat4("lens", cam.minZ, cam.maxZ, ty * eng.getAspectRatio(cam), ty);
    e.setFloat4("look", 1.0, 1.9, 45, 95);
  };
  c.aoBlur.onApply = (e) => e.setFloat2("step1", 1 / c.aoBlur.width, 1 / c.aoBlur.height);
  c.bright.onApply = c.first.onApply = (e) => {
    const h = head();
    e.setTextureFromPostProcess("sceneT", h);
    e.setFloat2("step1", 1 / h.width, 1 / h.height);
  };
  c.blurH.onApply = (e) => e.setFloat2("step1", 1 / c.blurH.width, 0);
  c.blurV.onApply = (e) => e.setFloat2("step1", 0, 1 / c.blurV.height);
  c.plain.onApply = (e) => {
    e.setTextureFromPostProcess("sceneT", c.plain);
    e.setTextureFromPostProcess("aoT", c.plain);
    e.setFloat2("px", 1 / c.plain.width, 1 / c.plain.height);
    e.setFloat3("mixK", 0, 0, 0);
  };
  c.final.onApply = (e) => {
    const h = head(), ao = quality === 2 && !!world.it;
    e.setTextureFromPostProcess("sceneT", h);
    e.setTextureFromPostProcess("aoT", ao ? c.bright : c.final);
    e.setFloat2("px", 1 / h.width, 1 / h.height);
    e.setFloat3("mixK", ao ? 1 : 0, 0.22, 0.97);
    if (GRADING) bindGrade(e);
  };
  return c;
}
function wire() {
  for (const p of attached) cam.detachPostProcess(p);
  const c = chain;
  attached = quality === 2 ? [c.ao, c.aoBlur, c.bright, c.blurH, c.blurV, c.final] : quality === 1 ? [c.first, c.blurH, c.blurV, c.final] : smooth ? [] : [c.plain];
  for (const p of attached) cam.attachPostProcess(p);
}
export function installPost(o) {
  S = o; eng = o.engine; gl = eng._gl; cam = o.camera;
  if (o.LITE || eng.webGLVersion < 2 || /[?&]nopost\b/.test(location.search)) return;
  quality = wanted();
  chain = build();
  on = true;
  wire();
  // the world's depth: before anything clears it to draw over the top (the
  // hands, reticles), else once everything's drawn
  let early = false;
  o.scene.onBeforeRenderObservable.add(() => { early = split = false; });
  o.scene.onBeforeRenderingGroupObservable.add((info) => {
    if (quality !== 2 || info.renderingGroupId < 1 || early) return;
    const n = copied;
    copyDepth(world);
    early = copied > n;
  });
  o.scene.onAfterDrawPhaseObservable.add(() => {
    if (quality !== 2) return;
    const n = copied;
    copyDepth(early ? hands : world);
    split = early && copied > n;
  });
}
export function cyclePost() {
  if (!on) return "NO PICTURE EFFECTS HERE<small>Not on this device, or switched off in the address</small>";
  quality = (quality + 2) % 3; // high → low → off
  wire();
  try { localStorage.setItem(STORE, quality); } catch { /* ignore */ }
  return `PICTURE EFFECTS ${NAMES[quality]}<small>F6 to change</small>`;
}
// (the haze belongs to them: main.js)
export const postOn = () => on && quality > 0;
export const postState = () => ({ on, quality, split, w: world.w, h: world.h, copied });
