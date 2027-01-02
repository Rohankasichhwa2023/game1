// grade.js — color grading, on MEDIUM and HIGH (gfx.js): the last touch on the
// finished picture, as a film's colorist would. Each place has a look of its
// own, and the hour changes it: cool shadows and clean light by day, amber and
// violet as the sun goes down, blue at night. You cross from one to the next
// over a couple of seconds. (`?nograde` to compare. F6 off takes it away with
// the rest of the picture effects.)
//
//   GRADE_GLSL           the shader's part: post.js's last pass calls grade()
//   bindGrade(effect)    its numbers, each time that's drawn
//   updateGrade(dt, c)   once a frame: where you are (main.js)
//
// Black stays black and white stays white: a look only leans the tones in
// between, so nights stay clear. The writing on the screen isn't touched.
import { GFX } from "./gfx.js";

export const GRADING = GFX.grade > 0 && !new URLSearchParams(location.search).has("nograde");

// contrast, saturation, vibrance (more color for the duller ones only),
// what the shadows lean toward (added), what the bright parts do (times)
const TINT = 1.6; // (all the leanings, stronger or weaker)
const look = (contrast, sat, vib, lo, hi) => [contrast, sat, vib, ...lo.map((v) => v * TINT), ...hi.map((v) => 1 + (v - 1) * TINT)];
const PLACES = {
  city: look(0.2, 0.97, 0.1, [-0.012, 0.002, 0.016], [1.025, 1.005, 0.97]),          // steel and glass: teal shadows
  paris: look(0.14, 1.0, 0.1, [0.01, 0.0, 0.004], [1.035, 1.01, 0.955]),              // cream stone, soft
  london: look(0.18, 0.88, 0.04, [-0.01, 0.004, 0.01], [0.985, 1.0, 1.005]),          // cool and a little grey
  kathmandu: look(0.2, 1.04, 0.14, [0.014, 0.002, -0.006], [1.04, 1.005, 0.94]),      // brick and dust: warm
  coast: look(0.16, 1.0, 0.14, [-0.012, 0.004, 0.014], [1.02, 1.005, 0.98]),          // the shore, the park, the airport
  him: look(0.22, 0.95, 0.06, [-0.014, 0.002, 0.026], [0.995, 1.0, 1.015]),           // thin air: hard light, blue shade
  isle: look(0.2, 0.9, 0.04, [-0.008, 0.006, 0.01], [0.99, 1.005, 0.985]),            // the north: muted and green
  storm: look(0.26, 0.72, 0.0, [-0.01, 0.002, 0.014], [0.95, 0.985, 1.01]),
  deep: look(0.14, 1.06, 0.1, [-0.014, 0.006, 0.014], [0.98, 1.01, 1.01]),            // under the water
  // indoors the hour makes no difference
  home: look(0.1, 1.0, 0.06, [0.008, 0.002, -0.002], [1.025, 1.005, 0.965]),
  club: look(0.16, 1.1, 0.1, [0.006, -0.006, 0.014], [1.01, 0.99, 1.03]),
  ring: look(0.2, 1.0, 0.04, [-0.004, 0.0, 0.01], [1.02, 1.0, 0.98]),
  cellar: look(0.24, 0.82, 0.0, [0.0, 0.006, -0.002], [1.03, 1.0, 0.92]),
  sewer: look(0.16, 0.86, 0.0, [-0.006, 0.01, 0.0], [0.985, 1.015, 0.95]),
  academy: look(0.18, 0.98, 0.06, [0.012, 0.002, -0.004], [1.045, 1.0, 0.92]),        // candles and old wood
};
const INSIDE = new Set(["home", "club", "ring", "cellar", "sewer", "academy"]);
// what the hour adds to a place out of doors
const SUNSET = look(0.05, 1.06, 0.06, [0.012, -0.008, 0.022], [1.06, 0.995, 0.89]);
const NIGHT = look(-0.08, 0.98, 0.16, [-0.012, 0.0, 0.03], [1.005, 1.0, 1.0]);

const now = [...PLACES.city], to = [...now];
let fresh = true;
// c: { place (a key above), day (0 night to 1), sunset (0 to 1) }
export function updateGrade(dt, c) {
  if (!GRADING) return;
  const P = PLACES[c.place] || PLACES.coast, out = !INSIDE.has(c.place);
  const night = out ? 1 - c.day : 0, dusk = out && c.place !== "deep" ? c.sunset * 0.85 : 0;
  const k = fresh ? 1 : 1 - Math.exp(-dt * 1.8);
  fresh = false;
  for (let i = 0; i < 9; i++) {
    to[i] = P[i] + (NIGHT[i] - P[i]) * 0.65 * night;
    to[i] += (SUNSET[i] - to[i]) * dusk;
    now[i] += (to[i] - now[i]) * k;
  }
}
export const gradeState = () => now.map((v) => +v.toFixed(3));

export const GRADE_GLSL = `
uniform vec3 gdTone;    // contrast, saturation, vibrance
uniform vec3 gdLow;
uniform vec3 gdHigh;
vec3 grade(vec3 c) {
  c = clamp(c, 0.0, 1.0);
  // an S through black, the middle and white
  c = mix(c, c * c * (3.0 - 2.0 * c), gdTone.x);
  float l = dot(c, vec3(0.299, 0.587, 0.114)), low = l * (1.0 - l) * (1.0 - l) * 6.75;
  c = (c + gdLow * low) * mix(vec3(1.0), gdHigh, smoothstep(0.15, 0.8, l));
  float g = dot(c, vec3(0.299, 0.587, 0.114)), dull = 1.0 - clamp(max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b)), 0.0, 1.0);
  c = mix(vec3(g), c, gdTone.y + gdTone.z * dull);
${GFX.vignette ? `  // the corners, a touch darker
  vec2 q = (vUV - 0.5) * vec2(1.15, 1.0);
  c *= 1.0 - ${GFX.vignette.toFixed(2)} * smoothstep(0.16, 0.62, dot(q, q) * 1.35) * smoothstep(0.04, 0.3, l);` : ""}
  return clamp(c, 0.0, 1.0);
}
`;
export function bindGrade(e) {
  const k = GFX.grade;
  e.setFloat3("gdTone", now[0] * k, 1 + (now[1] - 1) * k, now[2] * k);
  e.setFloat3("gdLow", now[3] * k, now[4] * k, now[5] * k);
  e.setFloat3("gdHigh", 1 + (now[6] - 1) * k, 1 + (now[7] - 1) * k, 1 + (now[8] - 1) * k);
}
