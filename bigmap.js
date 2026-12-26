// bigmap.js — the full-screen map (M): the map itself, and a panel listing the
// places you can go. (How the city is drawn is in mapdraw.js, finding the way
// in navigate.js.)
//
//   look around   drag, or W A S D / the arrow keys; scroll, + / − to zoom;
//                 C: where you are; Z: the whole map
//   go somewhere  click a marker, a place in the list, or anywhere on the map:
//                 its card shows how far it is, and the way there. "Go here"
//                 (or Enter, or a double click) sets it as your destination;
//                 X clears it
//
// The tabs choose what's on the map and in the list (so their colours and icons
// also explain the markers). Markers that would pile up are drawn as one with a
// number, and labels only where there's room.
import { drawCityMap, drawMarker, drawPin, drawYou, iconSvg, SEA, ROUTE, PIN, STAR } from "./mapdraw.js";
import { nav, roadWay, setDestination, ownDestination, fmtDist } from "./navigate.js";
import { TOUCH } from "./touch.js";

const CATS = {
  place: { name: "Places", tab: "Places", colour: "#0a8a68", icon: "flag" },
  building: { name: "Buildings you can enter", tab: "Buildings", colour: "#d9760b", icon: "building" },
  person: { name: "Story characters", tab: "People", colour: "#d42f88", icon: "person" },
  travel: { name: "Planes and boats", tab: "Travel", colour: "#6949d1", icon: "plane" },
};
const HOME = "#2b8fd0";
const FONT = '"Segoe UI", system-ui, sans-serif';
const CAR = 20, RUN = 9; // m/s, for the times
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const $ = (id) => document.getElementById(id);

let o = null, // (see initBigMap)
  root, canvas, ctx, card, tabs, list,
  open = false,
  tab = "all",
  sel = null, // what's selected: a marker, or a spot that was clicked (see select)
  hover = null,
  hits = [], // the markers as last drawn: { x, y, r, m }
  W = 0, H = 0, // the canvas, in CSS pixels
  view = { x: 0, y: 0, z: 1 }, // the map unit in the middle, and pixels per unit
  fit = 1, // the zoom that shows everything
  fly = null,
  queued = false;

// o: {
//   city      the map from makeCityMap
//   labels    district names: [{ x, z, t, water? }]
//   places    what doesn't move: [{ key, cat, icon, x, z, name, desc }]
//   homes     [{ x, z }]
//   people()  story characters: [{ key, x, z, name }] (as they are now)
//   mission() its objective { x, z, label }, or null
//   him()     up in the Himalayas: its map (himMapData in himalaya.js), or null
//   climbers() the climbing teams up there: [{ x, z }]
//   here()    you: { x, z, heading }
//   straight() no roads for you right now (flying, sailing)?
//   area(x, z) what that part of the world is called
//   rails()   railway lines to draw in this world: [[[x, z]…]…]
//   close()   close the map
// }
export function initBigMap(opts) {
  o = opts;
  root = $("bigmap");
  canvas = $("bigmapCanvas");
  ctx = canvas.getContext("2d");
  card = $("bmCard");
  tabs = $("bmTabs");
  list = $("bmList");

  for (const [id, c] of [["all", { tab: "All", icon: "all" }], ...Object.entries(CATS)]) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.tab = id;
    b.innerHTML = iconSvg(c.icon);
    b.append(c.tab);
    if (c.colour) b.style.setProperty("--c", c.colour);
    b.onclick = () => {
      tab = id;
      showTabs();
      showList();
      draw();
    };
    tabs.append(b);
  }
  $("bigmapClose").onclick = () => o.close();
  $("bmIn").onclick = () => zoomBy(1.5);
  $("bmOut").onclick = () => zoomBy(1 / 1.5);
  $("bmMe").onclick = () => showMe();
  $("bmAll").onclick = () => showAll();

  canvas.addEventListener("wheel", (e) => {
    e.preventDefault();
    const by = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
    zoomBy(Math.exp(clamp(-by * 0.002, -0.7, 0.7)), e.offsetX, e.offsetY);
  }, { passive: false });
  let drag = null;
  // On a touch screen: two fingers pinch to zoom (about the point between
  // them) and pan together; one drags, as the mouse does.
  const fingers = new Map();
  let pinch = null;
  const pair = () => {
    const [a, b] = [...fingers.values()], r = canvas.getBoundingClientRect();
    return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), x: (a.x + b.x) / 2 - r.left, y: (a.y + b.y) / 2 - r.top };
  };
  const touchy = (e) => TOUCH && e.pointerType === "touch";
  canvas.addEventListener("pointerdown", (e) => {
    if (touchy(e)) {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (fingers.size === 2) {
        pinch = pair();
        drag = null;
        canvas.classList.remove("drag");
        canvas.setPointerCapture(e.pointerId);
        return;
      }
      if (fingers.size > 2) return;
    }
    if (e.button !== 0) return;
    fly = null;
    drag = { x: e.clientX, y: e.clientY, moved: 0 };
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (touchy(e) && fingers.has(e.pointerId)) {
      fingers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && fingers.size === 2) {
        const p = pair();
        fly = null;
        view.x -= (p.x - pinch.x) / view.z;
        view.y -= (p.y - pinch.y) / view.z;
        const k = p.d / pinch.d;
        pinch = p;
        zoomBy(k, p.x, p.y);
        return;
      }
    }
    if (drag) {
      const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
      drag.moved += Math.hypot(dx, dy);
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (drag.moved < 5) return; // (a click with a shaky hand)
      canvas.classList.add("drag");
      view.x -= dx / view.z;
      view.y -= dy / view.z;
      keepInside();
      draw();
      return;
    }
    const h = hitAt(e.offsetX, e.offsetY), key = h ? h.m.key : null;
    canvas.style.cursor = h ? "pointer" : "";
    if (key !== hover) {
      hover = key;
      draw();
    }
  });
  const drop = (click) => (e) => {
    if (touchy(e)) {
      fingers.delete(e.pointerId);
      if (pinch) {
        // (lifting one finger of the two: the other drags on, and isn't a tap)
        if (fingers.size < 2) pinch = null;
        const [f] = [...fingers.values()];
        drag = f ? { x: f.x, y: f.y, moved: 99 } : null;
        if (!f) canvas.classList.remove("drag");
        return;
      }
    }
    const was = drag;
    drag = null;
    canvas.classList.remove("drag");
    if (click && was && was.moved < 5) clickAt(e.offsetX, e.offsetY);
  };
  canvas.addEventListener("pointerup", drop(true));
  canvas.addEventListener("pointercancel", drop(false));
  canvas.addEventListener("pointerleave", () => {
    if (hover === null) return;
    hover = null;
    draw();
  });
  canvas.addEventListener("dblclick", () => sel && go());
  new ResizeObserver(() => open && resize()).observe(canvas.parentElement);
}

// ---------------------------------------------------------------- which map
// The city, or up in the Himalayas the range (m: metres to a map unit).
function layer() {
  const him = o.him();
  return him
    ? { him, w: him.canvas.width, h: him.canvas.height, m: him.scale, toMap: him.toMap }
    : { him: null, w: o.city.W, h: o.city.H, m: 1, toMap: o.city.toMap };
}
const toScreen = (x, z) => {
  const [a, b] = layer().toMap(x, z);
  return [W / 2 + (a - view.x) * view.z, H / 2 + (b - view.y) * view.z];
};
function toWorld(sx, sy) {
  const L = layer(), [a, b] = L.toMap(0, 0);
  return [(view.x + (sx - W / 2) / view.z - a) * L.m, (b - view.y - (sy - H / 2) / view.z) * L.m];
}

// ---------------------------------------------------------------- moving about
function resize() {
  const box = canvas.parentElement.getBoundingClientRect(), k = Math.min(2, window.devicePixelRatio || 1);
  W = Math.max(1, Math.round(box.width));
  H = Math.max(1, Math.round(box.height));
  canvas.width = Math.round(W * k);
  canvas.height = Math.round(H * k);
  const L = layer();
  fit = Math.min(W / L.w, H / L.h) * 0.97;
  view.z = clampZoom(view.z);
  keepInside();
  draw();
}
const clampZoom = (z) => clamp(z, fit * 0.8, Math.max(fit * 2, layer().him ? 8 : 6));
function keepInside() {
  const L = layer();
  view.x = clamp(view.x, 0, L.w);
  view.y = clamp(view.y, 0, L.h);
}
// Zoom round a point on the screen (it stays where it is).
function zoomBy(k, sx = W / 2, sy = H / 2) {
  fly = null;
  const z = clampZoom(view.z * k), dx = sx - W / 2, dy = sy - H / 2;
  view.x += dx / view.z - dx / z;
  view.y += dy / view.z - dy / z;
  view.z = z;
  keepInside();
  draw();
}
// Glide to a place (map units) at zoom z.
function flyTo(x, y, z) {
  fly = { x0: view.x, y0: view.y, z0: view.z, x, y, z: clampZoom(z), t0: performance.now() };
  draw();
}
function stepFly() {
  if (!fly) return;
  const t = clamp((performance.now() - fly.t0) / 380, 0, 1), e = 1 - (1 - t) ** 3;
  view.z = fly.z0 * (fly.z / fly.z0) ** e;
  view.x = fly.x0 + (fly.x - fly.x0) * e;
  view.y = fly.y0 + (fly.y - fly.y0) * e;
  if (t >= 1) fly = null;
  else draw();
}
const closeUp = () => (layer().him ? fit * 2.2 : 1.2);
function showMe() {
  const p = o.here();
  flyTo(...layer().toMap(p.x, p.z), Math.max(view.z, closeUp()));
}
function showAll() {
  const L = layer();
  flyTo(L.w / 2, L.h / 2, fit);
}
// Everything in a list of points [x, z], with some room round them.
function frame(points) {
  const at = points.map(([x, z]) => layer().toMap(x, z)), xs = at.map((p) => p[0]), ys = at.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const z = Math.min((W - 200) / Math.max(1, x1 - x0), (H - 200) / Math.max(1, y1 - y0));
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2, z: clampZoom(clamp(z, fit, closeUp())) };
}

export function openBigMap() {
  open = true;
  root.classList.add("show");
  root.classList.toggle("realm", !!o.him());
  $("bmTitle").textContent = o.him() ? o.him().title || "The Himalayas" : "Map";
  sel = hover = fly = null;
  if (o.him()) tab = "all";
  showTabs();
  showCard();
  showList();
  list.scrollTop = 0;
  resize();
  // where you are and where you're going; with nowhere to go, the whole map
  const L = layer(), p = o.here();
  view = nav.dest
    ? frame([[p.x, p.z], [nav.dest.x, nav.dest.z], ...(nav.route ? nav.route.pts : [])])
    : { x: L.w / 2, y: L.h / 2, z: fit };
  keepInside();
  draw();
}
export function closeBigMap() {
  open = false;
  fly = null;
  root.classList.remove("show");
  if (root.contains(document.activeElement)) document.activeElement.blur();
}
// A few times a second while it's open: you (and other people) may have moved.
export function refreshBigMap() {
  if (!open) return;
  if (sel) measure();
  showCard();
  draw();
}
// A key pressed while the map is open (M and Esc are main.js's).
export function bigMapKey(e) {
  const step = 90 / view.z, pan = (x, y) => {
    fly = null;
    view.x += x * step;
    view.y += y * step;
    keepInside();
    draw();
  };
  switch (e.code) {
    case "KeyW": case "ArrowUp": pan(0, -1); break;
    case "KeyS": case "ArrowDown": pan(0, 1); break;
    case "KeyA": case "ArrowLeft": pan(-1, 0); break;
    case "KeyD": case "ArrowRight": pan(1, 0); break;
    case "Equal": case "NumpadAdd": zoomBy(1.4); break;
    case "Minus": case "NumpadSubtract": zoomBy(1 / 1.4); break;
    case "KeyC": showMe(); break;
    case "KeyZ": showAll(); break;
    case "KeyX": stop(); break;
    case "Enter": case "NumpadEnter":
      // (on a button, Enter presses it)
      if (e.target instanceof HTMLButtonElement) return;
      if (sel) go();
      break;
    default: return;
  }
  e.preventDefault();
}

// ---------------------------------------------------------------- what's on it
// Every marker: { key, cat, icon, colour, x, z, name, desc, track? }.
function markers() {
  const L = layer(), out = [], goal = o.mission();
  if (goal)
    out.push({
      key: "mission", cat: "mission", icon: "star", colour: STAR, x: goal.x, z: goal.z, name: goal.label,
      desc: L.him ? (L.him.isle ? "The next sight" : "The way up") : "Your mission",
    });
  if (L.him) {
    const H = L.him,
      { camp, gate, labels } = H;
    out.push({ key: "camp", cat: "place", icon: H.isle ? "flag" : "tent", colour: CATS.place.colour, ...camp, name: H.campName || "Base camp", desc: H.campDesc || "Tents and climbers" });
    out.push({ key: "gate", cat: "place", icon: "flag", colour: CATS.travel.colour, ...gate, name: H.gateName || "Trail home", desc: H.gateDesc || "Back down to Kathmandu" });
    for (const p of labels)
      out.push({
        key: "peak " + p.t, cat: p.travel ? "travel" : "place", icon: p.icon || (p.village ? "flag" : p.sight || p.island ? "pin" : "mountain"),
        colour: p.travel ? CATS.travel.colour : p.everest ? STAR : "#4b6f97", x: p.x, z: p.z,
        name: p.t.replace(/\S+/g, (w) => w[0] + w.slice(1).toLowerCase()), desc: p.s + (p.everest && !H.isle ? ", the highest point on Earth" : p.everest ? ", the highest peak in the isles" : ""),
      });
    return out;
  }
  for (const p of o.places) if (tab === "all" || tab === p.cat) out.push({ ...p, colour: CATS[p.cat].colour });
  if (tab === "all" || tab === "person")
    for (const p of o.people())
      out.push({
        ...p, cat: "person", icon: "person", colour: CATS.person.colour, desc: "Walk up to them and press T to talk",
        track: () => o.people().find((q) => q.key === p.key) || null,
      });
  return out;
}

// ---------------------------------------------------------------- choosing somewhere
const isDest = (m) => {
  const d = ownDestination();
  return !!d && d.key === m.key;
};
// How far it is to what's selected, and the way there.
function measure() {
  if (sel.track) {
    const at = sel.track();
    if (!at) {
      sel = null;
      return;
    }
    sel.x = at.x;
    sel.z = at.z;
  }
  const p = o.here();
  if (isDest(sel) || (sel.key === "mission" && nav.dest && !nav.own)) {
    sel.way = null; // (its route is on the map already)
    sel.far = nav.left;
    sel.byRoad = !!nav.route;
    return;
  }
  // (worked out again only once one of you has moved a bit)
  if (sel.from && Math.hypot(sel.from[0] - p.x, sel.from[1] - p.z) < 10 && Math.hypot(sel.to[0] - sel.x, sel.to[1] - sel.z) < 10) return;
  sel.from = [p.x, p.z];
  sel.to = [sel.x, sel.z];
  const straight = Math.hypot(sel.x - p.x, sel.z - p.z);
  const r = layer().him || o.straight() || straight < 25 ? null : roadWay(p.x, p.z, sel.x, sel.z);
  sel.way = r;
  sel.byRoad = !!r;
  sel.far = r ? r.offStart + r.len + r.offEnd : straight;
}
function select(m, show) {
  sel = { ...m, from: null, way: null };
  measure();
  showCard();
  for (const b of list.querySelectorAll("button")) b.classList.toggle("on", !!sel && b.dataset.key === sel.key);
  if (show && sel) flyTo(...layer().toMap(sel.x, sel.z), Math.max(view.z, closeUp()));
  draw();
}
function go() {
  if (!sel) return;
  if (sel.key === "mission") setDestination(null); // (that's where it leads by itself)
  else setDestination({ key: sel.key, x: sel.x, z: sel.z, label: sel.name, track: sel.track });
  o.changed(); // (the route's there at once)
  sel = null;
  showCard();
  showList();
  if (nav.dest) {
    const p = o.here(), f = frame([[p.x, p.z], [nav.dest.x, nav.dest.z], ...(nav.route ? nav.route.pts : [])]);
    flyTo(f.x, f.y, f.z);
  } else draw();
}
function stop() {
  if (!ownDestination()) return;
  setDestination(null);
  o.changed();
  if (sel) sel.from = null;
  refreshBigMap();
  showList();
}
function hitAt(x, y) {
  let best = null, bd = Infinity;
  for (const h of hits) {
    const d = Math.hypot(h.x - x, h.y - y);
    if (d < h.r + 5 && d < bd) {
      bd = d;
      best = h;
    }
  }
  return best;
}
function clickAt(x, y) {
  const h = hitAt(x, y);
  if (h && h.m.group) {
    // several markers drawn as one: zoom in until they come apart (nothing's
    // selected, so a double click here can't send you somewhere)
    sel = null;
    showCard();
    const f = frame(h.m.group.map((m) => [m.x, m.z]));
    flyTo(f.x, f.y, Math.max(view.z * 1.8, f.z));
    return;
  }
  if (h) return select(h.m);
  const [wx, wz] = toWorld(x, y);
  select({ key: `spot ${Math.round(wx)} ${Math.round(wz)}`, cat: "spot", icon: "pin", colour: PIN, x: wx, z: wz, name: "This spot", desc: layer().him ? "" : o.area(wx, wz) });
}

// ---------------------------------------------------------------- the panel
function showTabs() {
  for (const b of tabs.children) b.setAttribute("aria-pressed", String(b.dataset.tab === tab));
}
const div = (cls, text = "") => {
  const d = document.createElement("div");
  d.className = cls;
  d.textContent = text;
  return d;
};
const button = (text, cls, fn) => {
  const b = document.createElement("button");
  b.type = "button";
  b.className = cls;
  b.textContent = text;
  b.onclick = fn;
  return b;
};
const badge = (icon, colour) => {
  const d = div("bm-badge");
  d.style.background = colour;
  d.innerHTML = iconSvg(icon);
  return d;
};
const minutes = (s) => (s < 50 ? "under 1 min" : `${Math.round(s / 60)} min`);
// "1.2 km by road", "1 min driving, 2 min running"
const distance = (m, byRoad) => fmtDist(m) + (byRoad ? " by road" : " in a straight line");
const times = (m) => `${minutes(m / CAR)} driving · ${minutes(m / RUN)} running`;
let cardWas = "";
function showCard() {
  // what to show: what's selected, or where you're going, or how it all works
  let m = null;
  if (sel)
    m = {
      kind: "sel", icon: sel.icon, colour: sel.colour, name: sel.name, desc: sel.desc, far: sel.far, byRoad: sel.byRoad,
      going: isDest(sel) ? "own" : sel.key === "mission" && nav.dest && !nav.own ? "mission" : "",
    };
  else if (nav.dest)
    m = {
      kind: "dest", icon: nav.own ? "pin" : "star", colour: nav.own ? PIN : STAR, name: nav.dest.label,
      desc: nav.own ? "You're going here" : layer().him ? "The way up" : "Your mission", far: nav.left, byRoad: !!nav.route, going: nav.own ? "own" : "mission",
    };
  // (only rebuilt when something changes: otherwise its buttons would be
  // swapped from under the mouse in the middle of a click)
  const now = JSON.stringify(m && { ...m, far: distance(m.far, m.byRoad) });
  if (now === cardWas && card.childElementCount) return;
  cardWas = now;
  card.replaceChildren();
  if (!m) {
    card.append(div("bm-hint", "Click a place, or anywhere on the map, to see the way there."));
    return;
  }
  const head = div("bm-head"), text = div("bm-text");
  text.append(div("bm-name", m.name));
  if (m.desc) text.append(div("bm-desc", m.desc));
  head.append(badge(m.icon, m.colour), text);
  if (m.kind === "sel") {
    const x = button("✕", "bm-x", () => {
      sel = null;
      showCard();
      showList();
      draw();
    });
    x.setAttribute("aria-label", "Close this place");
    head.append(x);
  }
  card.append(head, div("bm-far", distance(m.far, m.byRoad)));
  if (m.byRoad) card.append(div("bm-desc", times(m.far)));
  const row = div("bm-row");
  if (m.going === "own") row.append(button("Stop directions", "bm-btn stop", stop));
  else if (m.going === "mission") row.append(div("bm-note", m.byRoad ? "Follow the orange line on the minimap" : "Follow the orange arrow on the minimap"));
  else row.append(button("Go here", "bm-btn", go));
  if (m.kind === "dest") row.append(button("Show on map", "bm-btn plain", () => flyTo(...layer().toMap(nav.dest.x, nav.dest.z), Math.max(view.z, closeUp()))));
  card.append(row);
}
function showList() {
  const p = o.here(), all = markers().map((m) => ({ ...m, d: Math.hypot(m.x - p.x, m.z - p.z) }));
  list.replaceChildren();
  const part = (title, colour, items) => {
    if (!items.length) return;
    const h = div("bm-group", title);
    h.style.setProperty("--c", colour);
    list.append(h);
    for (const m of items.sort((a, b) => a.d - b.d)) {
      const b = button("", "bm-item", () => select(m, true)), text = div("bm-text");
      b.dataset.key = m.key;
      b.classList.toggle("on", !!sel && sel.key === m.key);
      text.append(div("bm-name", m.name));
      if (m.desc && m.cat !== "person" && m.cat !== "mission") text.append(div("bm-desc", m.desc));
      b.append(badge(m.icon, m.colour), text, div("bm-dist", isDest(m) ? "Going" : fmtDist(m.d)));
      list.append(b);
    }
  };
  part(layer().him ? "Goal" : "Mission", STAR, all.filter((m) => m.cat === "mission"));
  for (const [id, c] of Object.entries(CATS)) {
    if (layer().him) {
      if (id === "place") part(layer().him.listName || "Camp and peaks", "#4b6f97", all.filter((m) => m.cat === id));
      continue;
    }
    if (tab === "all" || tab === id) part(c.name, c.colour, all.filter((m) => m.cat === id));
    if (tab === "building" && id === "building") list.append(div("bm-hint", "You can also walk into many homes. Zoom in to see them as blue dots."));
  }
}

// ---------------------------------------------------------------- drawing
function draw() {
  if (queued || !open) return;
  queued = true;
  requestAnimationFrame(() => {
    queued = false;
    if (!open) return;
    stepFly();
    paint();
  });
}
function label(text, x, y, { size = 13, weight = 600, colour = "#1d2733", halo = "rgba(255,255,255,.92)", space = 0, italic = false } = {}) {
  ctx.font = `${italic ? "italic " : ""}${weight} ${size}px ${FONT}`;
  if ("letterSpacing" in ctx) ctx.letterSpacing = `${space}px`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineJoin = "round";
  ctx.lineWidth = Math.max(3, size * 0.26);
  ctx.strokeStyle = halo;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
  if ("letterSpacing" in ctx) ctx.letterSpacing = "0px";
}
function textWidth(text, size, weight, space = 0) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  return ctx.measureText(text).width + space * text.length;
}
function line(points, style, dashed) {
  const at = points.map(([x, z]) => toScreen(x, z));
  ctx.beginPath();
  at.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.lineCap = ctx.lineJoin = "round";
  ctx.setLineDash(dashed ? [1, 11] : []);
  ctx.strokeStyle = style.edge;
  ctx.lineWidth = 9.5;
  ctx.stroke();
  ctx.strokeStyle = style.line;
  ctx.lineWidth = 5.5;
  ctx.stroke();
  ctx.setLineDash([]);
}
// A route from where you are: along the roads, with dots for the bits off them.
function drawWay(way, from, to, style) {
  if (!way) return line([from, to], style, true);
  const { pts } = way;
  line([from, pts[0]], style, true);
  line([pts[pts.length - 1], to], style, true);
  line(pts, style, false);
}

function paint() {
  const L = layer(), k = canvas.width / W, me = o.here();
  ctx.setTransform(k, 0, 0, k, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = L.him ? L.him.bg || "#dfe8ef" : SEA;
  ctx.fillRect(0, 0, W, H);
  ctx.save();
  ctx.translate(W / 2, H / 2);
  ctx.scale(view.z, view.z);
  ctx.translate(-view.x, -view.y);
  if (L.him) {
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(L.him.canvas, 0, 0);
  } else {
    const hw = W / 2 / view.z, hh = H / 2 / view.z;
    drawCityMap(ctx, o.city, { z: view.z, x0: view.x - hw, y0: view.y - hh, x1: view.x + hw, y1: view.y + hh });
  }
  ctx.restore();

  // ---- railway lines: a dark line with white dashes, as on a printed map
  for (const pts of o.rails ? o.rails() : []) {
    ctx.beginPath();
    pts.forEach(([x, z], i) => (i ? ctx.lineTo(...toScreen(x, z)) : ctx.moveTo(...toScreen(x, z))));
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.strokeStyle = "#2b2f36";
    ctx.lineWidth = 4.5;
    ctx.stroke();
    ctx.setLineDash([6, 6]);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // ---- the way there: the one you're following, and (lighter) to what's selected
  if (nav.dest) {
    const style = nav.own ? ROUTE.own : ROUTE.mission, r = nav.route;
    drawWay(r && { pts: [[nav.x, nav.z], ...r.pts.slice(nav.i + 1)] }, [me.x, me.z], [nav.dest.x, nav.dest.z], style);
  }
  if (sel && !isDest(sel) && !(sel.key === "mission" && nav.dest && !nav.own)) {
    ctx.globalAlpha = 0.62;
    drawWay(sel.way, [me.x, me.z], [sel.x, sel.z], { line: "#2374f2", edge: "#ffffff" });
    ctx.globalAlpha = 1;
  }

  // ---- homes, once you're close enough to pick them out
  hits = [];
  if (!L.him && view.z > 1.3 && (tab === "all" || tab === "building"))
    for (const h of o.homes) {
      const [x, y] = toScreen(h.x, h.z);
      if (x < -9 || y < -9 || x > W + 9 || y > H + 9) continue;
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(x, y, 5.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = HOME;
      ctx.beginPath();
      ctx.arc(x, y, 3.8, 0, Math.PI * 2);
      ctx.fill();
      const key = `home ${Math.round(h.x)} ${Math.round(h.z)}`;
      hits.push({ x, y, r: 4, m: { key, cat: "home", icon: "home", colour: HOME, x: h.x, z: h.z, name: "Home", desc: "You can go inside" } });
    }
  if (L.him)
    for (const c of o.climbers()) {
      const [x, y] = toScreen(c.x, c.z);
      ctx.fillStyle = "#fff";
      ctx.beginPath();
      ctx.arc(x, y, 5.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#f2711c";
      ctx.beginPath();
      ctx.arc(x, y, 3.8, 0, Math.PI * 2);
      ctx.fill();
    }

  // ---- markers: buildings and people that would pile up become one with a number
  const special = (m) => m.key === hover || (sel && sel.key === m.key) || m.cat === "mission" || isDest(m);
  const shown = [];
  for (const m of markers()) {
    const [x, y] = toScreen(m.x, m.z);
    if (x < -40 || y < -40 || x > W + 40 || y > H + 40) continue;
    const pile = (m.cat === "building" || m.cat === "person") && !(sel && sel.key === m.key) && !isDest(m);
    const near = pile && shown.find((q) => q.pile && q.m.cat === m.cat && Math.hypot(q.x - x, q.y - y) < 27);
    if (near) {
      const n = near.all.push(m);
      near.x += (x - near.x) / n;
      near.y += (y - near.y) / n;
    } else shown.push({ m, x, y, pile, all: [m] });
  }
  for (const q of shown)
    if (q.all.length > 1) {
      const c = CATS[q.m.cat];
      q.m = { key: `group ${q.all.map((m) => m.key).sort()[0]} ${q.all.length}`, cat: q.m.cat, colour: c.colour, name: `${q.all.length} ${q.m.cat === "person" ? "people" : "buildings"}: click to zoom in`, group: q.all };
    }
  const rank = (m) => (special(m) ? 10 : 0) + (m.cat === "place" ? 3 : m.cat === "travel" ? 2 : 1);
  shown.sort((a, b) => rank(a.m) - rank(b.m)); // (the most important on top)
  for (const q of shown) {
    q.r = special(q.m) ? 15 : q.m.group || q.m.cat === "place" ? 12.5 : 11;
    drawMarker(ctx, q.x, q.y, q.r, q.m.colour, q.m.icon, q.m.group ? String(q.all.length) : "");
    hits.push({ x: q.x, y: q.y, r: q.r, m: q.m });
  }

  // ---- pins: your destination (if it isn't a marker), and a spot you've clicked
  const pin = (x, z, colour) => drawPin(ctx, ...toScreen(x, z), 32, colour);
  if (nav.dest && nav.own) pin(nav.dest.x, nav.dest.z, PIN);
  if (sel && sel.cat === "spot" && !isDest(sel)) pin(sel.x, sel.z, "#2374f2");
  // you
  const [ux, uy] = toScreen(me.x, me.z);
  ctx.fillStyle = "rgba(35, 116, 242, .2)";
  ctx.beginPath();
  ctx.arc(ux, uy, 25, 0, Math.PI * 2);
  ctx.fill();
  drawYou(ctx, ux, uy, 13, me.heading);

  // ---- labels, the most important first, each only if there's room for it
  const taken = [[ux - 17, uy - 17, ux + 17, uy + 17]];
  const free = (b) => taken.every((t) => b[0] > t[2] || b[2] < t[0] || b[1] > t[3] || b[3] < t[1]);
  const marks = shown.map((q) => [q.x - q.r - 2, q.y - q.r - 2, q.x + q.r + 2, q.y + q.r + 2]);
  const top = (q) => q.m.key === hover || (sel && sel.key === q.m.key);
  const name = (q, must) => {
    const bold = must || q.m.cat === "mission", size = bold ? 14 : 13, w = textWidth(q.m.name, size, 700) / 2 + 4;
    // under the marker, or else above, or to either side
    const spots = [[0, q.r + 13], [0, -q.r - 13], [q.r + 6 + w, 0], [-q.r - 6 - w, 0]];
    for (const [dx, dy] of must ? spots.slice(0, 1) : spots) {
      const x = q.x + dx, y = q.y + dy, b = [x - w, y - 9, x + w, y + 9];
      if (!must && (!free(b) || marks.some((t) => !(b[0] > t[2] || b[2] < t[0] || b[1] > t[3] || b[3] < t[1])))) continue;
      taken.push(b);
      q.named = () => label(q.m.name, x, y, { size, weight: 700, colour: q.m.cat === "mission" ? "#9a4b00" : "#1d2733" });
      return;
    }
  };
  for (const q of shown) if (top(q)) name(q, true);
  for (const q of shown) if (q.m.cat === "mission" && !q.named) name(q);
  // the districts' names (they fade out close up, where you can tell from the streets)
  const a = L.him ? 0 : clamp((2 - view.z) / 0.5, 0, 1);
  if (a > 0) {
    ctx.globalAlpha = a;
    for (const l of o.labels) {
      const [x, y] = toScreen(l.x, l.z), size = Math.round(clamp(view.z * (l.water ? 26 : 38), l.water ? 13 : 16, l.water ? 20 : 32)), space = size * 0.14;
      const text = l.water ? l.t : l.t.toUpperCase(), w = textWidth(text, size, 800, space) / 2 + 4, b = [x - w, y - size * 0.6, x + w, y + size * 0.6];
      if (!free(b)) continue;
      taken.push(b);
      if (l.water) label(text, x, y, { size, weight: 600, colour: "#ffffff", halo: "rgba(38, 104, 150, .55)", space, italic: true });
      else label(text, x, y, { size, weight: 800, colour: "#3a4554", space });
    }
    ctx.globalAlpha = 1;
  }
  for (const cat of ["place", "travel", "building", "person"])
    for (const q of shown)
      if (q.m.cat === cat && !q.named && !q.m.group && (cat === "place" || L.him || view.z > (cat === "travel" ? 0.3 : 0.7) || tab === cat)) name(q);
  for (const q of shown) if (q.named) q.named();
  // (a home under the mouse)
  const home = hover && hits.find((h) => h.m.cat === "home" && h.m.key === hover);
  if (home) label(home.m.name, home.x, home.y + 16, { size: 14, weight: 700 });

  scaleBar(L.m);
}
// How far is that? A round number of metres, bottom left.
function scaleBar(metres) {
  const per = metres / view.z; // metres to a pixel
  let len = 10;
  for (const n of [20, 50, 100, 200, 500, 1000, 2000, 5000]) if (n / per <= 150) len = n;
  const w = len / per, x = 22, y = H - 24;
  ctx.lineCap = "butt";
  ctx.lineJoin = "miter";
  for (const [colour, width] of [["rgba(255,255,255,.9)", 6], ["#1d2733", 2.2]]) {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.moveTo(x, y - 7);
    ctx.lineTo(x, y);
    ctx.lineTo(x + w, y);
    ctx.lineTo(x + w, y - 7);
    ctx.stroke();
  }
  label(len < 1000 ? `${len} m` : `${len / 1000} km`, x + w / 2, y - 15);
}
