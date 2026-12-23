// nightjobs.js — work on Scarlet Row (scarlet.js), from Roxy, who runs PULSE.
//
// Walk up to her at night (outside PULSE) and she has something for you —
// one of three jobs, in turn:
//   • TROUBLE AT THE DOOR — a couple of drunks are giving one of the venues
//     grief. Get there and throw them out: a real fist fight (melee.js), and
//     they're to be knocked out, not shot.
//   • PROTECTION — a rival crew is leaning on a venue, their car at the kerb
//     with the takings in it. Beat the crew, then the driver floors it: chase
//     the car down and ram (or shoot) it until it gives up.
//   • VIP RIDE — someone important needs taking across town. Pick them up
//     outside the venue in a car (or on a bike) and get them there in time.
//     The tip is better the faster you are, worse the more you dent the car,
//     and nobody important rides along on a police chase.
// While a job's on, what you have to do for it isn't a crime (the punches,
// the knockouts, ramming the getaway car); everything else still is.
import { scarletVenues, scarletRoxy, scarletEdge } from "./scarlet.js";
import { spawnStreetPed, spawnGoon, removeGoon } from "./people.js";
import { provoke, calm } from "./melee.js";
import { spawnOnRoad, dropTraffic, templateNamed } from "./vehicles.js";
import { edges, pathAt, districtAt, inAirport } from "./roads.js";
import { roadDrive, driver, addCash, awayPick, stopCar } from "./events.js";
import { clamp } from "./engine.js";

// hooks from main.js: pos, vehicle(), vehicleHealth(), onFoot(), night(),
// wanted(), busy() → why you can't take work now (or ""), camDir(),
// toast(html, ms), sound(name)
let H = {};
export function initJobs(hooks) {
  H = hooks;
  buildHud();
}
const me = () => H.pos;
const dist2 = (x, z) => Math.hypot(x - me().x, z - me().z);
function inView(x, z) {
  const cd = H.camDir(), dx = x - me().x, dz = z - me().z, d = Math.hypot(dx, dz) || 1;
  return (dx * cd.x + dz * cd.z) / d > 0.25;
}
const pickOf = (a) => a[Math.floor(Math.random() * a.length)];
// a venue's local frame → the world (as scarlet.js builds them)
const W = (v, lx, lz) => [v.fx + lx * v.c + lz * v.sn, v.fz - lx * v.sn + lz * v.c];

let job = null;
let cool = 0; // (a breather between jobs)
let nextKind = 0;
const KINDS = ["door", "vip", "protect"];
let lastVenue = null;
export const jobActive = () => !!job;
// what a job has you do isn't a crime
export const jobCover = (kind) => !!job && ["punch", "down", "ram", "wreck", "shot", "jack"].includes(kind);

// ---------------------------------------------------------------- Roxy
const roxyNear = () => {
  const r = scarletRoxy();
  return r && H.onFoot() && dist2(r.x, r.z) < 2.4 && Math.abs(me().y - r.root.position.y) < 3 ? r : null;
};
export function jobPrompt() {
  if (!roxyNear()) return "";
  if (job) return "<b>Roxy</b> · “You've got a job to do. Go!”";
  const why = H.busy();
  if (why) return `<b>Roxy</b> · ${why}`;
  if (cool > 0) return "<b>Roxy</b> · “Nothing right now, sugar. Give it a minute.”";
  return "<kbd>E</kbd> Talk to <b>Roxy</b> · she runs PULSE, and has work";
}
// E near Roxy: true if that's what E was for
export function jobInteract() {
  if (!roxyNear()) return false;
  if (job || H.busy() || cool > 0) return true;
  const kind = KINDS[nextKind % KINDS.length];
  if (startJob(kind)) nextKind++;
  return true;
}
// start one (the console / tests: __jobs.start("vip"))
export function startJob(kind) {
  if (job) return false;
  const venues = scarletVenues().filter((v) => v !== lastVenue);
  const v = pickOf(kind === "vip" ? venues : venues.filter((x) => x.name !== "PULSE"));
  if (!v) return false;
  lastVenue = v;
  const j = kind === "door" ? doorJob(v) : kind === "protect" ? protectJob(v) : vipJob(v);
  if (!j) return false;
  job = j;
  job.t = 0;
  job.timeMax = job.time;
  H.toast(`ROXY<small>“${job.brief}”</small>`, 4200);
  H.sound("start");
  return true;
}
function endJob(ok, title, msg, pay = 0) {
  if (!job) return;
  const j = job;
  job = null;
  cool = ok ? 12 : 20;
  if (pay) addCash(pay);
  H.toast(`${title}<small>${msg}${pay ? ` · +$${pay}` : ""}</small>`, 4200);
  H.sound(ok ? "done" : "fail");
  if (j.cleanup) j.cleanup(ok);
}
export function abortJob() {
  if (job) endJob(false, "JOB OFF", "You let it go");
}

// ---------------------------------------------------------------- leftovers
// people / cars a job leaves behind: cleared once you're away or not looking
const left = [];
function leave(x, z, drop, min = 6) {
  left.push({ t: 0, min, x, z, drop });
}
function tidy(dt) {
  for (let i = left.length - 1; i >= 0; i--) {
    const l = left[i];
    l.t += dt;
    const d = dist2(l.x(), l.z());
    if (l.t > l.min && (d > 120 || (d > 45 && !inView(l.x(), l.z())))) {
      l.drop();
      left.splice(i, 1);
    }
  }
}

// ---------------------------------------------------------------- people
const DRUNKS = [
  { shirt: "#6a8caf", sleeve: "#6a8caf", skin: "#e3bc98", hair: "#5a3a22", pants: "#3a3f4a", build: 1.12 },
  { shirt: "#c9b28a", sleeve: "#c9b28a", skin: "#a8724f", hair: "#1a1a1a", pants: "#2a2d35", build: 1.18, beard: true },
  { shirt: "#8a2b2b", sleeve: "#8a2b2b", skin: "#f0cfb2", hair: "#b8863a", pants: "#24324a", build: 1.05 },
];
const CREW = { shirt: "#b3122e", sleeve: "#141416", skin: "#8d5a3c", hair: "#0d0d0d", pants: "#141416", build: 1.25, bald: true };
const CREW2 = { shirt: "#b3122e", sleeve: "#141416", skin: "#c99772", hair: "#1a1a1a", pants: "#141416", build: 1.2, beard: true };
// someone squaring up to a venue's bouncer
function troublemaker(v, lx, lz, look, key, brave, hp) {
  const [x, z] = W(v, lx, lz);
  const [bx, bz] = W(v, -1.7, 1.0);
  const h = Math.atan2(bx - x, bz - z);
  const p = spawnStreetPed(x, z, look, key, h);
  p.persona.brave = brave;
  p.hp = hp;
  return p;
}
// they stay in the job's hands (arguing at the door) until the fight starts
function holdArguing(list) {
  for (const p of list) if (p.state === "work") p.timer = 5;
}
// anyone who's backed off mid-fight (got away from you for a moment) comes back for more
function keepFighting(list) {
  for (const p of list) if (!out(p) && !p.brawl && p.state !== "work" && dist2(p.x, p.z) < 30) provoke(p);
}
const out = (p) => p.dead || p.state === "down" || p.state === "away" || ((p.state === "flee" || p.state === "walk") && !p.brawl);

// ---------------------------------------------------------------- TROUBLE AT THE DOOR
function doorJob(v) {
  const n = Math.random() < 0.5 ? 2 : 3;
  const crew = [];
  for (let i = 0; i < n; i++) crew.push(troublemaker(v, -2.6 - i * 0.9, 2.3 + (i % 2) * 0.7, DRUNKS[i], "drunk" + i, 0.55 + Math.random() * 0.2, 70 + Math.random() * 30));
  if (v.bouncer) v.bouncer.pose = "argue";
  let fighting = false;
  return {
    kind: "door",
    title: `TROUBLE AT ${v.name}`,
    col: v.col,
    brief: `${n === 2 ? "Two" : "Three"} drunks are giving ${v.name} grief and my guy's on his own. Throw them out — fists only.`,
    time: 150,
    task: () => (fighting ? `Knock them out · ${crew.filter((p) => !out(p)).length} left` : `Get to ${v.name}`),
    objective: () => (fighting ? null : { x: v.door.x, z: v.door.z, label: v.name, target: true }),
    update() {
      if (!fighting) {
        holdArguing(crew);
        if (H.onFoot() && dist2(v.door.x, v.door.z) < 11) {
          fighting = true;
          for (const p of crew) provoke(p);
          H.toast("THROW THEM OUT<small>Q to punch · R to block / counter · Space to dodge</small>", 3200);
        } else if (dist2(v.door.x, v.door.z) > 400) return endJob(false, "JOB LOST", `You never showed up at ${v.name}`);
        return;
      }
      if (crew.some((p) => p.dead)) return endJob(false, "JOB BLOWN", "“I said throw them out, not take them out!”");
      keepFighting(crew);
      if (crew.every(out)) return endJob(true, "DOOR CLEARED", `${v.name} is quiet again`, 250);
      if (dist2(v.door.x, v.door.z) > 90) return endJob(false, "JOB LOST", "You walked away from the fight");
    },
    cleanup() {
      if (v.bouncer) v.bouncer.pose = "lean";
      for (const p of crew) {
        calm(p, "flee");
        leave(() => p.x, () => p.z, () => removeGoon(p));
      }
    },
  };
}

// ---------------------------------------------------------------- PROTECTION
// a car at the kerb by the venue (its own side of the road)
function kerbCar(v, name) {
  const E = scarletEdge(), tpl = templateNamed(name);
  for (const dir of [1, -1]) {
    const t = spawnOnRoad(tpl, E, clamp(v.s + 3, 4, E.len - 4), dir);
    const q = pathAt(E, v.s, {}), nx = -q.tz * v.side, nz = q.tx * v.side;
    if ((t.vx - q.x) * nx + (t.vz - q.z) * nz > 0) {
      // over to the kerb
      t.vx += nx * 1.6;
      t.vz += nz * 1.6;
      t.event = true;
      t.speed = 0;
      t.ctl = stopCar;
      return t;
    }
    dropTraffic(t);
  }
  return null;
}
function protectJob(v) {
  const car = kerbCar(v, "suv0");
  if (!car) return null;
  const crew = [
    troublemaker(v, -2.6, 2.6, CREW, "crew0", 0.95, 150),
    troublemaker(v, -3.6, 1.9, CREW2, "crew1", 0.9, 140),
    troublemaker(v, 2.8, 2.4, CREW, "crew0", 0.9, 140),
  ];
  if (v.bouncer) v.bouncer.pose = "argue";
  let stage = "go";
  const J = {
    kind: "protect",
    title: `PROTECTION · ${v.name}`,
    col: "#ff3b3b",
    brief: `The Red Ring crew are squeezing ${v.name} for money again. Run them off, and get that money back.`,
    time: 210,
    task: () =>
      stage === "go"
        ? `Get to ${v.name}`
        : stage === "fight"
          ? `Beat the crew · ${crew.filter((p) => !out(p)).length} left`
          : `Stop the getaway car · ${Math.round(clamp(car.hits / 2.4, 0, 1) * 100)}%`,
    objective: () =>
      stage === "go"
        ? { x: v.door.x, z: v.door.z, label: v.name, target: true }
        : stage === "chase" && !car.gone
          ? { x: car.vx, z: car.vz, label: "Getaway car", target: true }
          : null,
    update() {
      if (stage === "go") {
        holdArguing(crew);
        if (H.onFoot() && dist2(v.door.x, v.door.z) < 13) {
          stage = "fight";
          for (const p of crew) provoke(p);
          H.toast("THE RED RING<small>Three of them, and they hit hard. Block, counter, dodge</small>", 3200);
        } else if (dist2(v.door.x, v.door.z) > 400) return endJob(false, "JOB LOST", `You never showed up at ${v.name}`);
        return;
      }
      if (stage === "fight") {
        keepFighting(crew);
        if (crew.every(out)) {
          // the driver panics and floors it, the money with him
          stage = "chase";
          car.hits = 0;
          driver(car, awayPick, 8, 6);
          car.speed = 4;
          car.ctl = (t, dt) => roadDrive(t, dt, 16); // (catchable once you grab a car)
          this.time = Math.max(this.time, 70);
          H.toast("THE DRIVER'S GOT THE MONEY<small>Take a car and stop him: ram it or shoot it until it gives up</small>", 3600);
          H.sound("start");
        } else if (dist2(v.door.x, v.door.z) > 90) return endJob(false, "JOB LOST", "You walked away from the fight");
        return;
      }
      if (car.gone || car.hits >= 2.4) {
        if (!car.gone) car.ctl = stopCar;
        return endJob(true, "MONEY BACK", `The Red Ring won't be back at ${v.name} in a hurry`, 500);
      }
      if (dist2(car.vx, car.vz) > 600) return endJob(false, "GOT AWAY", "The getaway car lost you");
    },
    cleanup() {
      if (v.bouncer) v.bouncer.pose = "lean";
      for (const p of crew) {
        calm(p, "flee");
        leave(() => p.x, () => p.z, () => removeGoon(p));
      }
      if (!car.gone) {
        car.ctl = stopCar;
        leave(() => car.vx, () => car.vz, () => !car.gone && dropTraffic(car), 4);
      }
    },
  };
  return J;
}

// ---------------------------------------------------------------- VIP RIDE
const VIPS = [
  { name: "Mr. Vance", look: { shirt: "#f2efe8", sleeve: "#f2efe8", skin: "#a8724f", hair: "#1a1a1a", pants: "#f2efe8", build: 1.0 }, lines: ["Faster, I'm fashionably late as it is.", "Mind the paintwork, darling, it's not mine.", "I tip for speed. And for silence."] },
  { name: "Lady Marisol", look: { shirt: "#d8b04a", sleeve: "#d8b04a", skin: "#e0b08c", hair: "#2a1c12", pants: "#14141a", build: 0.86, longHair: true }, lines: ["Is this the scenic route?", "Wake me when we're there.", "Ooh, the lights! Don't slow down for them."] },
  { name: "DJ Kova", look: { shirt: "#2ff3ff", sleeve: "#101014", skin: "#7a5038", hair: "#0d0d0d", pants: "#101014", build: 1.0 }, lines: ["My set starts in ten. No pressure.", "Keep the bass… I mean the speed… up.", "If I miss the drop, you're paying."] },
  { name: "Countess Ilse", look: { shirt: "#3b1a5a", sleeve: "#3b1a5a", skin: "#f0cfb2", hair: "#d8c8a0", pants: "#3b1a5a", build: 0.88, longHair: true }, lines: ["I've had smoother rides on a camel.", "Do try to keep all four wheels down.", "Splendid. Now, faster."] },
];
const PLACES = {
  city: ["an after-party in Midtown", "a rooftop gala in Midtown", "a penthouse in Midtown"],
  paris: ["a hotel in Saint-Clair", "a gallery opening in Saint-Clair"],
  london: ["a private members' club in London", "a supper club in London"],
  kathmandu: ["a rooftop bar in Kathmandu"],
};
// somewhere 650–1300 m away, on a decent road, somewhere with a name
function vipSpot(from) {
  for (let i = 0; i < 400; i++) {
    const e = edges[Math.floor(Math.random() * edges.length)];
    if (e.len < 30 || e.w < 8 || e.kind === "roundabout") continue;
    const s = 10 + Math.random() * (e.len - 20), q = pathAt(e, s, {});
    if (inAirport(q.x, q.z)) continue;
    const d = Math.hypot(q.x - from.x, q.z - from.z);
    if (d < 650 || d > 1300) continue;
    const places = PLACES[districtAt(q.x, q.z)];
    if (!places) continue;
    return { x: q.x, z: q.z, d, label: pickOf(places) };
  }
  return null;
}
function vipJob(v) {
  const dest = vipSpot({ x: v.door.x, z: v.door.z });
  if (!dest) return null;
  const who = pickOf(VIPS);
  const [x, z] = W(v, 1.6, 2.8);
  const p = spawnGoon(x, z, { key: "vip" + who.name.replace(/\W/g, ""), look: who.look, heading: v.ry });
  p.gun.setEnabled(false);
  p.eventPed = true;
  p.state = "work";
  p.pose = "phone";
  p.speed = 0;
  let stage = "pickup", boardT = 0, outT = 0, ride = null, h0 = 0, talkT = 12, lineN = 0;
  const J = {
    kind: "vip",
    title: `VIP RIDE · ${who.name.toUpperCase()}`,
    col: "#ffd76a",
    brief: `${who.name} needs to get to ${dest.label}, and doesn't do taxis. Pick them up outside ${v.name}, in a car or on a bike.`,
    time: Math.round(60 + (dest.d * 1.45) / 15),
    task: () =>
      stage === "pickup"
        ? `Pick up ${who.name} outside ${v.name}${H.vehicle() ? "" : " · get a car first"}`
        : stage === "board"
          ? `${who.name} is getting in…`
          : `Take ${who.name} to ${dest.label}${outT > 0 ? ` · get back in! ${Math.ceil(12 - outT)}` : ""}`,
    objective: () =>
      stage === "pickup" || stage === "board"
        ? { x: p.x, z: p.z, label: who.name, target: true }
        : { x: dest.x, z: dest.z, label: dest.label, target: true },
    update(dt) {
      const veh = H.vehicle();
      const ok = veh && (veh.kind === "car" || veh.kind === "bike");
      if (stage === "pickup") {
        if (ok && dist2(p.x, p.z) < 9 && Math.abs(veh.speed) < 3) {
          stage = "board";
          boardT = 0;
          ride = veh;
          p.state = "walk";
        } else if (dist2(p.x, p.z) > 420) return endJob(false, "NO-SHOW", `${who.name} found another ride`);
        // (they face whoever's pulling up)
        p.heading = Math.atan2(me().x - p.x, me().z - p.z);
        return;
      }
      if (stage === "board") {
        // over to the car, and in
        boardT += dt;
        const dx = me().x - p.x, dz = me().z - p.z, d = Math.hypot(dx, dz);
        p.heading = Math.atan2(dx, dz);
        p.speed = d > 1.2 ? 1.6 : 0;
        if (d > 1.2) {
          p.x += (dx / d) * 1.6 * dt;
          p.z += (dz / d) * 1.6 * dt;
        }
        if (H.vehicle() !== ride || Math.abs(ride.speed) > 4) {
          stage = "pickup";
          p.state = "work";
          p.speed = 0;
          return;
        }
        if (d < 1.4 || boardT > 4) {
          p.root.setEnabled(false);
          stage = "ride";
          h0 = H.vehicleHealth() ?? 0;
          H.toast(`${who.name.toUpperCase()}<small>“${dest.label[0].toUpperCase() + dest.label.slice(1)}. Chop chop.”</small>`, 3000);
        }
        return;
      }
      // the ride
      p.x = me().x;
      p.z = me().z;
      if (H.wanted()) return endJob(false, "VIP BAILED", `${who.name} jumped out: “I don't do police chases.”`);
      if (H.vehicle() !== ride) {
        outT += dt;
        if (outT > 12) return endJob(false, "VIP STRANDED", `${who.name} got tired of waiting`);
      } else outT = 0;
      if ((talkT -= dt) <= 0) {
        talkT = 22 + Math.random() * 10;
        H.toast(`${who.name.toUpperCase()}<small>“${who.lines[lineN++ % who.lines.length]}”</small>`, 2600);
      }
      if (H.vehicle() === ride && dist2(dest.x, dest.z) < 16 && Math.abs(ride.speed) < 4) {
        const dent = Math.max(0, h0 - (H.vehicleHealth() ?? h0));
        const fast = clamp(this.time / this.timeMax, 0, 1);
        const pay = Math.max(120, Math.round(200 + 300 * fast - dent * 4));
        // out they get
        p.root.setEnabled(true);
        p.x = me().x + 2;
        p.z = me().z + 1;
        p.state = "walk";
        p.speed = 1.3;
        endJob(true, "DROPPED OFF", `${who.name}: “${dent > 20 ? "I've known smoother rides. Here." : fast > 0.4 ? "Now that's service. Keep the change." : "About time. Here."}”`, pay);
      }
    },
    cleanup(okEnd) {
      p.root.setEnabled(true);
      if (!okEnd && stage === "ride") {
        p.x = me().x + 2;
        p.z = me().z + 1;
      }
      p.state = "walk";
      p.speed = 1.3;
      const hd = Math.random() * Math.PI * 2;
      p.heading = hd;
      leave(
        () => p.x,
        () => p.z,
        () => removeGoon(p),
        3,
      );
      walkers.push({ p, hd });
    },
  };
  return J;
}
// a VIP strolling off after the ride (goons are moved by whoever owns them)
const walkers = [];
function stroll(dt) {
  for (let i = walkers.length - 1; i >= 0; i--) {
    const w = walkers[i];
    if (w.p.root.isDisposed()) {
      walkers.splice(i, 1);
      continue;
    }
    w.p.x += Math.sin(w.hd) * 1.3 * dt;
    w.p.z += Math.cos(w.hd) * 1.3 * dt;
  }
}

// ---------------------------------------------------------------- every frame
export function updateJobs(dt) {
  cool = Math.max(0, cool - dt);
  tidy(dt);
  stroll(dt);
  if (job) {
    job.t += dt;
    job.time -= dt;
    job.update(dt);
    if (job && job.time <= 0) endJob(false, "OUT OF TIME", job.kind === "vip" ? "Your VIP gave up on you" : "Roxy found someone else");
  }
  updateHud();
}
export function jobObjective() {
  return job ? job.objective() : null;
}
// a mark over Roxy's head on the minimap (at night, when there's work)
export function jobMarkers() {
  const r = scarletRoxy();
  return r && !job ? [{ x: r.x, z: r.z, col: "#ffd76a" }] : [];
}

// ---------------------------------------------------------------- HUD
const hud = { card: null, title: null, task: null, bar: null };
let hudHidden = false;
export function setJobHudHidden(h) {
  hudHidden = h;
}
function buildHud() {
  const card = document.createElement("div");
  card.style.cssText =
    "position:fixed;left:50%;top:12px;transform:translateX(-50%);min-width:320px;padding:8px 16px 10px;border-radius:8px;background:rgba(14,10,22,.72);color:#fff;font:600 14px system-ui,sans-serif;text-align:center;z-index:15;pointer-events:none;display:none";
  card.innerHTML =
    '<div style="font:800 12px system-ui,sans-serif;letter-spacing:3px"></div><div style="margin-top:3px;font-variant-numeric:tabular-nums"></div><div style="margin-top:7px;height:5px;border-radius:3px;background:rgba(255,255,255,.18);overflow:hidden"><i style="display:block;height:100%;width:0%"></i></div>';
  document.body.appendChild(card);
  hud.card = card;
  [hud.title, hud.task] = card.querySelectorAll("div");
  hud.bar = card.querySelector("i");
}
function updateHud() {
  if (!hud.card) return;
  if (!job || hudHidden) {
    hud.card.style.display = "none";
    return;
  }
  const t = Math.max(0, job.time);
  const title = `${job.title} · ${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, "0")}`;
  const task = job.task();
  hud.card.style.display = "block";
  if (hud.title.textContent !== title) hud.title.textContent = title;
  if (hud.task.textContent !== task) hud.task.textContent = task;
  hud.title.style.color = job.col;
  hud.bar.style.background = job.col;
  hud.bar.style.width = ((t / job.timeMax) * 100).toFixed(1) + "%";
  hud.card.style.boxShadow = `0 0 14px ${job.col}66`;
}
export const jobState = () => ({ job: job && { kind: job.kind, title: job.title, time: Math.round(job.time), task: job.task() }, cool, left: left.length, next: KINDS[nextKind % KINDS.length] });
