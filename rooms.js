// rooms.js — interior mapping: behind every window of a painted facade there's
// a room you can look into (MEDIUM and HIGH, gfx.js; `?norooms` to compare).
//
// None of it is there. Where a window's glass is drawn, surface.js follows the
// line of sight on into a box behind the wall and works out what it would have
// hit: a wall, the floor, the ceiling or one of a few pieces of furniture. So
// the rooms shift properly as you walk by, and cost no models and no draw calls.
//
//   homes     a living room, a bedroom or a dining room, with curtains
//   offices   rows of desks under ceiling lights, with blinds (two windows wide)
//   shops     shelves of goods, a counter, a display in the window
//
// By day the light comes in at the window, the sun's own patch of it lying where
// it really would. At night a room is lit in the colour its window has always
// had (textures.js's night pictures), or dark. Further off it fades into the
// plain painted glass. Which room is where comes from its place in the wall, so
// it's always the same one. textures.js marks the panes (alpha 64) and passes
// { cols, rows, cellW, cellH, pane: where in its cell the glass is }.
//
// Like skyGlsl.js, this is only shader code: surface.js puts it in its own.
import { GFX } from "./gfx.js";

export const ROOMS = !!GFX.rooms && !new URLSearchParams(location.search).has("norooms");
const [NEAR, FADE, FAR] = (GFX.rooms || [1, 2, 3]).map((x) => x.toFixed(1));

// what's behind a facade's windows, by its name
export function roomKind(name) {
  if (/^(shop|lonShop|lonPub)/.test(name)) return 2;
  if (/^(glass|office|deco)/.test(name)) return 1;
  return 0;
}
export const roomSpan = (name) => (/^(glass|office)$/.test(name) ? 2 : 1); // windows to a room

// (no semicolons in the comments: see surface.js's strip. Needs its sfHash.)
export const ROOM_GLSL = `
#ifdef SURF_ROOMS
// the nearest thing so far: how far off, which way it faces, its colour, what
// it is (0 plain, 1 books, 2 goods, 3 a screen, 4 a lamp)
float rmT = 0.0;
vec3 rmN = vec3(0.0), rmC = vec3(0.0);
float rmM = 0.0;
void rmBox(vec3 o, vec3 v, vec3 a, vec3 b, vec3 c, float m) {
  vec3 p = (a - o) * v, q = (b - o) * v, n = min(p, q), f = max(p, q);
  float t0 = max(n.x, max(n.y, n.z)), t1 = min(f.x, min(f.y, f.z));
  if (t0 < t1 && t0 > 0.0 && t0 < rmT) { rmT = t0; rmN = -sign(v) * step(vec3(t0), n); rmC = c; rmM = m; }
}
vec3 rmCloth(float h) { return mix(vec3(0.36), 0.5 + 0.5 * cos(6.2832 * (h + vec3(0.0, 0.10, 0.22))), 0.42) * 0.62; }
// things on shelves: rows of boxes (or books) of every colour
vec3 rmShelf(vec2 at, vec2 size, float seed, float fine) {
  vec2 k = at / size, c = floor(k), f = fract(k);
  float h = sfHash(c + seed), on = step(f.y, 0.5 + 0.38 * h) * step(0.06, f.x);
  vec3 item = mix(vec3(0.5), 0.5 + 0.5 * cos(6.2832 * (h * 5.0 + vec3(0.0, 0.2, 0.42))), 0.42) * (0.55 + 0.5 * sfHash(c + seed + 9.0));
  vec3 s = mix(vec3(0.10, 0.08, 0.07), item, on);
  s = mix(s, vec3(0.48, 0.37, 0.26), step(0.92, f.y));
  return mix(vec3(0.36, 0.30, 0.25), s, fine);
}
// at: where in the wall, in windows. d: the line of sight, along the wall, up,
// and in. sun: the way to the sun, the same way round. lamp: the window's light.
// wall: a number of this wall's own
vec3 sfRoomSeen(vec2 at, vec3 d, vec3 sun, float sunLit, vec3 lamp, float dist, float wall) {
  float W = sfRoomU.x, H = sfRoomU.y, kind = sfRoomU.w, day = sfTop.w;
  vec2 cell = vec2(at.x / sfRoomU.z, at.y), id = floor(cell);
  vec2 f = fract(cell) * vec2(W, H), one = fract(at);
  vec2 pane = (one - sfPaneU.xy) / (sfPaneU.zw - sfPaneU.xy);
  vec2 sd = id + wall * vec2(7.0, 13.0);
  float h1 = sfHash(sd), h2 = sfHash(sd + 31.0), h3 = sfHash(sd + 57.0), h4 = sfHash(sd + 83.0);
  float lo = 0.12, hi = H - 0.14, D = kind < 0.5 ? 3.6 + 1.3 * h4 : kind < 1.5 ? 6.0 + 2.5 * h4 : 5.0 + 1.5 * h4;
  float fine = 1.0 - smoothstep(${NEAR} * 0.35, ${NEAR}, dist);
  // (straight along or level would divide by nothing)
  d.x = abs(d.x) < 0.0005 ? 0.0005 : d.x;
  d.y = abs(d.y) < 0.0005 ? 0.0005 : d.y;
  d.z = max(d.z, 0.02);
  vec3 o = vec3(f.x, clamp(f.y, lo + 0.01, hi - 0.01), 0.0), v = 1.0 / d;

  // the bare room
  vec3 t = vec3((d.x > 0.0 ? W - o.x : -o.x) * v.x, (d.y > 0.0 ? hi - o.y : lo - o.y) * v.y, D * v.z);
  rmT = min(t.x, min(t.y, t.z));
  rmN = rmT == t.z ? vec3(0.0, 0.0, -1.0) : rmT == t.y ? vec3(0.0, -sign(d.y), 0.0) : vec3(-sign(d.x), 0.0, 0.0);
  rmM = 0.0;
  vec3 p = o + d * rmT;
  vec3 paint = kind < 0.5 ? mix(vec3(0.80, 0.76, 0.68), 0.55 + 0.25 * cos(6.2832 * (h2 + vec3(0.0, 0.12, 0.3))), 0.45) : kind < 1.5 ? vec3(0.74, 0.75, 0.75) : mix(vec3(0.76, 0.68, 0.56), vec3(0.50, 0.56, 0.54), step(0.5, h2));
  if (rmT == t.y) {
    if (d.y > 0.0) {
      rmC = vec3(0.84, 0.83, 0.80);
      if (kind > 0.5) {
        // light panels let into the ceiling
        vec2 q = abs(fract(p.xz / vec2(W * 0.5, 2.0)) - 0.5);
        if (q.x < 0.3 && q.y < 0.14) { rmM = 4.0; rmC = vec3(1.0); }
      }
    } else if (kind > 0.5 && kind < 1.5) rmC = mix(vec3(0.25, 0.28, 0.32), vec3(0.34, 0.30, 0.27), step(0.6, h2));
    else {
      // boards
      float b = floor(p.x / 0.14);
      rmC = mix(vec3(0.42, 0.28, 0.17), vec3(0.58, 0.43, 0.28), h3) * (1.0 + fine * 0.25 * (sfHash(vec2(b, floor(p.z / 1.1 + sfHash(vec2(b, 3.0)) * 4.0))) - 0.5));
      // and a rug
      vec2 q = abs(p.xz - vec2(W * 0.5, D * 0.55)) - vec2(W * 0.34, 0.95);
      if (kind < 0.5 && h1 < 0.7 && max(q.x, q.y) < 0.0) rmC = rmCloth(h4) * (max(q.x, q.y) > -0.09 ? 1.35 : 0.95);
    }
  } else {
    rmC = paint;
    if (rmT == t.z) {
      // the door, or a picture, on the far wall
      float dx = W * (h3 < 0.5 ? 0.2 : 0.8);
      vec2 q = vec2(abs(p.x - dx) - 0.42, p.y - lo - 2.05), r = abs(p.xy - vec2(W - dx, lo + 1.65)) - vec2(0.28, 0.22) - 0.14 * h2;
      if (kind < 1.5 && max(q.x, q.y) < 0.0) rmC = mix(vec3(0.33, 0.22, 0.14), vec3(0.78, 0.76, 0.72), step(0.45, h4)) * (max(q.x, q.y) > -0.06 ? 1.25 : 1.0);
      else if (kind < 0.5 && max(r.x, r.y) < 0.0) rmC = max(r.x, r.y) > -0.035 ? vec3(0.16, 0.12, 0.09) : mix(rmCloth(h1 + 0.3), rmCloth(h2), smoothstep(-0.1, 0.1, sin(p.x * 9.0 + h1 * 9.0) * 0.12 + p.y - lo - 1.65));
      else if (kind > 1.5) { rmM = 2.0; }
    }
    // the skirting board
    if (kind < 1.5 && p.y < lo + 0.1) rmC = vec3(0.80, 0.78, 0.74);
  }

  // the furniture
  if (dist < ${NEAR}) {
    vec3 A = rmCloth(h1 * 3.0 + 0.1), wood = mix(vec3(0.24, 0.15, 0.09), vec3(0.56, 0.42, 0.28), h2);
    float s = h3 < 0.5 ? 0.0 : 1.0;
    #define RB(x0, y0, z0, x1, y1, z1, c, m) rmBox(o, v, vec3(x0, lo + (y0), z0), vec3(x1, lo + (y1), z1), c, m)
    if (kind < 0.5) {
      float x = W * 0.5;
      if (h1 < 0.42) {
        // a sofa facing you, a low table, a bookcase down one side
        float w = min(W * 0.36, 0.98);
        RB(x - w, 0.12, D - 1.05, x + w, 0.44, D - 0.2, A, 0.0);
        RB(x - w, 0.12, D - 0.42, x + w, 0.88, D - 0.16, A * 0.92, 0.0);
        RB(x - w - 0.16, 0.05, D - 1.05, x - w, 0.62, D - 0.16, A * 0.96, 0.0);
        RB(x + w, 0.05, D - 1.05, x + w + 0.16, 0.62, D - 0.16, A * 0.96, 0.0);
        RB(x - w * 0.6, 0.45, D - 0.58, x - w * 0.6 + 0.42, 0.78, D - 0.44, rmCloth(h4 * 2.0), 0.0);
        RB(x - 0.5, 0.36, D - 2.05, x + 0.5, 0.42, D - 1.5, wood, 0.0);
        RB(x - 0.4, 0.0, D - 1.95, x + 0.4, 0.36, D - 1.6, wood * 0.35, 0.0);
        RB(s * (W - 0.32), 0.0, 1.1, s * (W - 0.32) + 0.32, 1.95, 2.4, wood, 1.0);
      } else if (h1 < 0.72) {
        // a bed end on, a wardrobe
        float b = mix(0.25, W - 1.75, s);
        RB(b, 0.0, D - 2.15, b + 1.5, 0.28, D - 0.1, wood, 0.0);
        RB(b + 0.03, 0.28, D - 2.12, b + 1.47, 0.52, D - 0.7, A, 0.0);
        RB(b + 0.03, 0.28, D - 0.7, b + 1.47, 0.48, D - 0.1, vec3(0.80, 0.78, 0.75), 0.0);
        RB(b + 0.12, 0.48, D - 0.6, b + 0.7, 0.62, D - 0.18, vec3(0.86, 0.85, 0.82), 0.0);
        RB(b + 0.8, 0.48, D - 0.6, b + 1.38, 0.62, D - 0.18, vec3(0.86, 0.85, 0.82), 0.0);
        RB(b - 0.04, 0.0, D - 0.1, b + 1.54, 1.05, D, wood, 0.0);
        RB((1.0 - s) * (W - 0.55), 0.0, 1.0, (1.0 - s) * (W - 0.55) + 0.55, 2.05, 2.2, mix(wood, vec3(0.78), step(0.5, h4)), 0.0);
      } else {
        // a table and chairs, a dresser
        RB(x - 0.72, 0.71, D * 0.5 - 0.45, x + 0.72, 0.76, D * 0.5 + 0.45, wood, 0.0);
        RB(x - 0.62, 0.0, D * 0.5 - 0.06, x - 0.52, 0.71, D * 0.5 + 0.06, wood * 0.7, 0.0);
        RB(x + 0.52, 0.0, D * 0.5 - 0.06, x + 0.62, 0.71, D * 0.5 + 0.06, wood * 0.7, 0.0);
        RB(x - 0.56, 0.42, D * 0.5 + 0.62, x - 0.14, 0.98, D * 0.5 + 0.67, wood * 0.8, 0.0);
        RB(x + 0.14, 0.42, D * 0.5 + 0.62, x + 0.56, 0.98, D * 0.5 + 0.67, wood * 0.8, 0.0);
        RB(x - 0.56, 0.42, D * 0.5 + 0.28, x + 0.56, 0.47, D * 0.5 + 0.67, wood * 0.8, 0.0);
        RB(x - 0.1, 0.76, D * 0.5 - 0.1, x + 0.1, 0.96, D * 0.5 + 0.1, rmCloth(h4 + 0.5), 0.0);
        RB(x - 0.7, 0.0, D - 0.45, x + 0.7, 0.9, D, wood, 0.0);
        RB(x - 0.65, 1.1, D - 0.3, x + 0.65, 1.9, D, wood, 1.0);
      }
      // the lamp, on its flex
      RB(x - 0.2, hi - lo - 0.72, D * 0.5 - 0.2, x + 0.2, hi - lo - 0.48, D * 0.5 + 0.2, vec3(0.92, 0.88, 0.78), 4.0);
      RB(x - 0.01, hi - lo - 0.48, D * 0.5 - 0.01, x + 0.01, hi - lo, D * 0.5 + 0.01, vec3(0.1), 0.0);
    } else if (kind < 1.5) {
      vec3 top = mix(vec3(0.72, 0.70, 0.66), vec3(0.55, 0.42, 0.29), step(0.6, h2));
      for (int i = 0; i < 2; i++) {
        float z = 1.2 + 2.3 * float(i), x = W * (0.27 + 0.04 * h1), x2 = W * 0.73;
        RB(0.25, 0.70, z, W - 0.25, 0.75, z + 0.8, top, 0.0);
        RB(0.3, 0.1, z + 0.05, W - 0.3, 0.70, z + 0.08, vec3(0.42, 0.44, 0.47), 0.0);
        RB(x - 0.28, 0.87, z + 0.3, x + 0.28, 1.2, z + 0.34, vec3(0.05), 3.0);
        RB(x2 - 0.28, 0.87, z + 0.3, x2 + 0.28, 1.2, z + 0.34, vec3(0.05), 3.0);
        RB(x - 0.24, 0.5, z + 1.15, x + 0.24, 1.12, z + 1.22, vec3(0.11, 0.12, 0.14), 0.0);
        RB(x2 - 0.24, 0.5, z + 1.05, x2 + 0.24, 1.12, z + 1.12, vec3(0.11, 0.12, 0.14), 0.0);
      }
      RB(W * 0.12, 0.0, D - 0.45, W * 0.55, 1.25, D, vec3(0.55, 0.57, 0.58), 0.0);
      RB(W * 0.12, 1.25, D - 0.4, W * 0.5, 1.6, D, wood, 1.0);
      RB(s * (W - 0.3), 0.0, 1.2, s * (W - 0.3) + 0.3, 2.0, 3.2, vec3(0.5), step(0.5, h4));
    } else {
      // shelves down both sides, a counter at the back, an island, the window's display
      RB(0.0, 0.0, 0.9, 0.38, 2.3, D, wood, 2.0);
      RB(W - 0.38, 0.0, 0.9, W, 2.3, D, wood, 2.0);
      RB(W * 0.3, 0.0, D - 1.5, W * 0.7, 1.0, D - 1.0, wood * 1.2, 0.0);
      RB(W * 0.27, 1.0, D - 1.55, W * 0.73, 1.05, D - 0.95, vec3(0.70, 0.67, 0.62), 0.0);
      RB(W * 0.36, 0.0, 1.9, W * 0.64, 1.25, 2.7, wood, 2.0);
      RB(0.1, 0.0, 0.1, W - 0.1, 0.42, 0.55, mix(vec3(0.82), wood, step(0.5, h3)), 0.0);
      RB(W * 0.22, 0.42, 0.2, W * 0.32, 0.72 + 0.3 * h1, 0.42, rmCloth(h1 * 4.0) * 1.5, 0.0);
      RB(W * 0.42, 0.42, 0.18, W * 0.56, 0.66 + 0.2 * h4, 0.44, rmCloth(h2 * 4.0) * 1.5, 0.0);
      RB(W * 0.67, 0.42, 0.2, W * 0.77, 0.78 + 0.3 * h3, 0.42, rmCloth(h3 * 4.0) * 1.5, 0.0);
    }
  }
  p = o + d * rmT;
  vec2 along = vec2(abs(rmN.x) > 0.5 ? p.z : p.x, p.y - lo);
  if (rmM > 0.5 && rmM < 2.5 && abs(rmN.y) < 0.5) rmC = rmShelf(along, rmM < 1.5 ? vec2(0.055, 0.33) : vec2(0.13 + 0.2 * h4, 0.4), h1 * 50.0 + rmN.x, fine);

  // the light: what comes in at the window, and the room's own
  float corner = smoothstep(0.0, 0.5, min(min(p.x, W - p.x), D - p.z) + 0.16) * smoothstep(-0.15, 0.4, hi - p.y) * smoothstep(-0.2, 0.35, p.y - lo);
  vec3 sky = mix(sfSky.rgb, vec3(0.85), 0.5) * day;
  vec3 light = sky * (1.0 * exp(-p.z * 0.27) * (0.72 - 0.28 * rmN.z + 0.12 * rmN.y) + 0.16);
  if (sun.z < -0.04 && sunLit > 0.01) {
    // followed back toward the sun: does it go out through the glass?
    vec2 q = vec2(0.0), c = p.xy - sun.xy * (p.z / sun.z);
    q = fract(vec2(c.x / W * sfRoomU.z, c.y / H));
    if (c.x > 0.0 && c.x < W && c.y > 0.0 && c.y < H && q.x > sfPaneU.x && q.x < sfPaneU.z && q.y > sfPaneU.y && q.y < sfPaneU.w) light += sfCol.rgb * 1.1 * sunLit * max(dot(rmN, sun), 0.0) * day;
  }
  vec3 by = vec3(W * 0.5, hi - 0.75, D * 0.5) - p;
  float near = kind < 0.5 ? (0.38 + 0.62 * max(dot(rmN, normalize(by)), 0.0)) * 1.9 / (1.0 + 0.42 * dot(by, by)) + 0.16 : 0.72 + 0.28 * max(-rmN.y, rmN.y);
  // (offices and shops keep theirs on by day, and the odd room at home)
  vec3 own = lamp + day * (kind < 0.5 ? step(h4, 0.16) * vec3(0.42, 0.34, 0.22) : kind < 1.5 ? step(h4, 0.7) * vec3(0.25, 0.27, 0.28) : vec3(0.50, 0.44, 0.35));
  light = (light + own * near) * mix(0.45, 1.0, corner);
  vec3 c = rmC * light;
  if (rmM > 3.5) c = rmC * (own * 1.5 + 0.35 * light);
  else if (rmM > 2.5) c = mix(vec3(0.03), vec3(0.20, 0.38, 0.55) * (0.5 + 0.5 * sfHash(floor(p.xy * 12.0) + h1)), step(0.35, h4) * step(0.5, rmN.z + 1.0) * max(day, step(0.2, lamp.g)));

  // what hangs in the window
  vec2 w1 = vec2(sfHash(floor(at) + wall * 3.0 + 5.0), sfHash(floor(at) + wall * 5.0 + 71.0));
  vec3 thru = own * 0.5;
  if (kind < 0.5 && w1.x < 0.68) {
    float wide = w1.y < 0.1 ? 0.52 : 0.10 + 0.2 * w1.y, in_ = min(pane.x, 1.0 - pane.x) + 0.012 * sin(pane.y * 7.0 + w1.x * 20.0);
    float fold = 0.78 + 0.22 * sin(pane.x * (70.0 + 30.0 * w1.y) + sin(pane.y * 3.0)) * fine;
    vec3 cloth = mix(vec3(0.78, 0.75, 0.69), rmCloth(w1.y * 7.0) * 1.3, step(0.45, fract(w1.x * 9.0)));
    c = mix(c, cloth * fold * (sky * 0.5 + sfCol.rgb * 0.25 * sunLit * day + thru), smoothstep(wide + 0.015, wide, in_));
  } else if (kind > 0.5 && kind < 1.5 && w1.x < 0.6) {
    float down = w1.y * w1.y * 0.85, slat = abs(fract(f.y / 0.07) - 0.5) * 2.0;
    vec3 blind = vec3(0.72, 0.72, 0.70) * mix(0.8, 0.55 + 0.45 * slat, fine) * (sky * 0.5 + sfCol.rgb * 0.25 * sunLit * day + thru);
    c = mix(c, blind, step(1.0 - down, pane.y) * 0.94);
  }
  // the glass sits back in the wall: the frame's shade lies along its top and sides
  return c * mix(0.55, 1.0, smoothstep(0.0, 0.07, 1.0 - pane.y)) * mix(0.75, 1.0, smoothstep(0.0, 0.05, min(pane.x, 1.0 - pane.x)));
}
#endif
`;
// before the reflections go on. (sgFar, sgLit: surface.js)
export const ROOM_MAIN = `
#ifdef SURF_ROOMS
if (sfGlazed * (1.0 - smoothstep(${FADE}, ${FAR}, sgFar)) > 0.01) {
  vec3 riD = (vPositionW - vEyePosition.xyz) / sgFar, riT = riWay * vec3(sfN0.z, 0.0, -sfN0.x);
  vec2 riAt = vMainUV1 * sfGridU.xy;
  vec3 riLamp = vec3(0.0);
#ifdef EMISSIVE
  // (the light of the room's first window, off its glazing bars)
  vec2 riOf = (vec2(floor(riAt.x / sfRoomU.z) * sfRoomU.z, floor(riAt.y)) + mix(sfPaneU.xy, sfPaneU.zw, vec2(0.42, 0.63))) / sfGridU.xy;
  riLamp = textureLod(emissiveSampler, vEmissiveUV + (riOf - vMainUV1) * sfGridU.w, 0.0).rgb * vEmissiveInfos.y;
#endif
  vec3 riC = sfRoomSeen(riAt, vec3(dot(riD, riT), riD.y, -dot(riD, sfN0)), vec3(dot(sfSun.xyz, riT), sfSun.y, -dot(sfSun.xyz, sfN0)), sgLit, riLamp, sgFar, floor(dot(vPositionW, sfN0) / 11.0));
  color.rgb = mix(color.rgb, riC, sfGlazed * (1.0 - smoothstep(${FADE}, ${FAR}, sgFar)));
}
#endif
`;
// (some night pictures light the glazing bars too: not with a room behind them)
export const ROOM_BARS = `
#if defined(SURF_ROOMS) && defined(EMISSIVE)
color.rgb *= 1.0 - 0.8 * max(emissiveColor.r, max(emissiveColor.g, emissiveColor.b)) * (1.0 - sfGlazed) * (1.0 - smoothstep(0.55, 0.8, baseColor.a)) * (1.0 - smoothstep(${FADE}, ${FAR}, length(vEyePosition.xyz - vPositionW)));
#endif
`;
