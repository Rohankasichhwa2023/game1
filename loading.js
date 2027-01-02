// loading.js — choosing a world, and the pictures shown while it's built.
// (A plain script, not a module: it has to be up before main.js, whose
// pickWorld() waits for window.__world.)
//
// Building a world blocks the page for seconds at a time, when no timer runs.
// So the slideshow is only CSS animations of opacity and transform, all set up
// at the start: the browser plays them on its own thread, however busy the
// page is. Every slide runs the same loop, each starting a slide later. The
// next one fades in over the last (which stays till it's covered), so nothing
// darkens in between.
(() => {
  // ---- the graphics level: LOW, MEDIUM or HIGH (what each one does: gfx.js,
  // which reads window.__gfx as the game's modules load). Everything's built to
  // suit it, so changing it loads the page again. Phones are always LOW.
  const GFX_KEY = "gfxLevel", LEVELS = ["low", "medium", "high"];
  const ABOUT = {
    low: "Fastest. Lighter models, for everyday laptops.",
    medium: "Fuller models, finer textures and real reflections. Needs a good laptop.",
    high: "Everything at its best, near and far, and never turned down. Needs a strong graphics card.",
  };
  const Q = location.search, asked = (Q.match(/[?&]gfx=(\w+)/) || [])[1];
  const phone = !/[?&]lite=0\b/.test(Q) &&
    (/[?&]lite(=1)?(&|$)/.test(Q) || (matchMedia("(pointer: coarse)").matches && navigator.maxTouchPoints > 0)); // (as engine.js's LITE)
  const stored = (box, k, v) => { try { return v === undefined ? box.getItem(k) : v === null ? box.removeItem(k) : box.setItem(k, v); } catch { return null; } };
  const isLevel = (l) => LEVELS.includes(l);
  const saved = stored(localStorage, GFX_KEY);
  window.__gfx = phone ? "low" : isLevel(asked) ? asked : isLevel(saved) ? saved : "low";
  const swap = (level) => {
    stored(localStorage, GFX_KEY, level);
    const u = new URL(location.href);
    u.searchParams.delete("gfx"); // (the pick wins over the address)
    if (u.href === location.href) location.reload();
    else location.replace(u.href);
  };
  // The three buttons, in `box`. `onPick(level)` when one's chosen.
  function chooser(box, at, onPick) {
    box.innerHTML = `<span class="gfx-name">Graphics</span><div class="gfx-set" role="radiogroup" aria-label="Graphics level"></div><span class="gfx-about" aria-live="polite"></span>`;
    const set = box.querySelector(".gfx-set"), about = box.querySelector(".gfx-about");
    const show = (l) => (about.textContent = ABOUT[l]);
    const mark = (l) => {
      at = l;
      for (const b of set.children) {
        b.setAttribute("aria-checked", String(b.dataset.l === l));
        b.tabIndex = b.dataset.l === l ? 0 : -1;
      }
      show(l);
    };
    for (const l of LEVELS) {
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.l = l;
      b.setAttribute("role", "radio");
      b.textContent = l[0].toUpperCase() + l.slice(1);
      b.addEventListener("click", () => { mark(l); onPick(l); });
      b.addEventListener("pointerenter", () => show(l));
      b.addEventListener("pointerleave", () => show(at));
      set.append(b);
    }
    mark(at);
  }

  const SLIDE = 6, FADE = 1.2; // (seconds)
  const small = matchMedia("(pointer: coarse)").matches; // (a phone: smaller pictures)
  const src = (n) => `loading/${n}${small ? "-s" : ""}.jpg`;

  // name, title, words (and the words on a phone, where there are no keys)
  const P = {
    rooftop: ["midtown-rooftop", "Midtown", "Every rooftop is yours. Walk into a wall to climb it, or swing up on a web."],
    leap: ["leap-over-midtown", "Take the leap", "Click to shoot a web and hold on to swing between the towers.", "Shoot a web and hold on to swing between the towers."],
    car: ["supercar-saint-clair", "Saint-Clair", "Walk up to a parked car, press E to get in, and follow the avenue to the skyline.", "Walk up to a parked car, get in, and follow the avenue to the skyline."],
    jet: ["jet-over-the-city", "Own the sky", "Three kinds of plane wait at the airport. Walk up to one and press E.", "Three kinds of plane wait at the airport. Walk up to one and climb in."],
    clock: ["london-clock-tower", "London", "Cross the bridge under the clock tower, or dive into the river below it."],
    wheel: ["london-river-wheel", "The river", "From London, the Sea Line train runs out over the sea to the castle in the isles."],
    plaza: ["saint-clair-plaza", "The plaza", "Quiet streets, a fountain and good cafés. It doesn't always stay quiet."],
    bay: ["bay-bridge-skyline", "The bay", "Drive over the bridges, take a boat across, or swim and dive under them."],
    stupa: ["kathmandu-stupa", "Swayambhu", "Climb the stairways to the great stupa. North of the hill, the pass leads up to the Himalayas."],
    ktm: ["kathmandu-rooftops", "Kathmandu", "A maze of lanes and brick temples, where the story begins."],
    summit: ["everest-summit", "Everest", "8,848 metres. Climb all the way up and stand by the flag."],
    camp: ["everest-base-camp", "Base camp", "You're safe among the tents. Further up, keep an eye out for yetis."],
    dragon: ["dragon-ride", "Ride a dragon", "One waits in Ravensvik. Press E to climb on, Space to flap up, and click to breathe fire.", "One waits in Ravensvik. Climb on, fly, and breathe fire."],
    castle: ["castle-isles", "The castle", "It stands above the sea on Eldholm. Come by boat, or on the train from London."],
  };
  const SETS = {
    city: [P.rooftop, P.car, P.leap, P.clock, P.stupa, P.jet, P.plaza, P.bay],
    him: [P.summit, P.camp, P.stupa, P.ktm],
    isle: [P.dragon, P.castle, P.wheel, P.bay],
  };

  // the loop for `n` slides: in, held until the next has covered it, out
  // (one set of keyframes for each number of slides)
  const made = new Set();
  function loop(n) {
    if (made.has(n)) return;
    made.add(n);
    const pc = (s) => ((s / (n * SLIDE)) * 100).toFixed(3) + "%";
    const st = document.createElement("style");
    st.textContent = `
@keyframes lsFade${n} { 0% { opacity: 0 } ${pc(FADE)}, ${pc(SLIDE + FADE)} { opacity: 1 } ${pc(SLIDE + FADE * 2)}, 100% { opacity: 0 } }
@keyframes lsWords${n} { 0% { opacity: 0 } ${pc(FADE)}, ${pc(SLIDE - 0.3)} { opacity: 1 } ${pc(SLIDE + 0.3)}, 100% { opacity: 0 } }
@keyframes lsMove${n} { 0% { transform: scale(1.02) } ${pc(SLIDE + FADE * 2)}, 100% { transform: scale(1.1) } }`;
    document.head.appendChild(st);
  }

  // Puts `world`'s slideshow at the back of `box` (in place of any there).
  window.__loadSlides = (box, world) => {
    const set = SETS[world] || SETS.city, n = set.length;
    loop(n);
    box.querySelector(".lslides")?.remove();
    const el = document.createElement("div");
    el.className = "lslides";
    el.style.cssText = `--loop:${n * SLIDE}s;--fade:lsFade${n};--move:lsMove${n}`;
    set.forEach(([name, title, text, touch], i) => {
      const at = i * SLIDE - FADE; // (the first is there from the start)
      const f = document.createElement("figure");
      f.style.setProperty("--at", at + "s");
      const img = document.createElement("img");
      img.alt = "";
      img.src = src(name);
      const cap = document.createElement("figcaption"), b = document.createElement("b"), s = document.createElement("span");
      cap.style.cssText = `opacity:0;animation:lsWords${n} ${n * SLIDE}s linear ${at}s infinite;will-change:opacity`;
      b.textContent = title;
      s.textContent = (small && touch) || text;
      cap.append(b, s);
      f.append(img, cap);
      el.append(f);
    });
    box.prepend(el);
  };

  // ---- picking a world: the cards go; the slideshow, "Loading <world>…" and
  // the bar come up
  const load = document.getElementById("loading");
  const names = { city: "The City", him: "The Himalayas", isle: "The Stormholm Isles" };
  window.__pickWorld = (w) => {
    if (window.__world) return;
    window.__world = names[w] ? w : "city";
    load.dataset.world = window.__world;
    load.querySelector(".ltitle").textContent = "Loading " + names[window.__world] + "…";
    window.__loadSlides(load, window.__world);
    load.classList.add("picked");
    dispatchEvent(new Event("worldpick"));
  };
  for (const b of document.querySelectorAll("#worldPick button")) b.addEventListener("click", () => window.__pickWorld(b.dataset.w));

  // ---- choosing the graphics: on this screen...
  if (!phone) {
    const pick = document.getElementById("gfxPick"), STILL = "gfxStill";
    pick.hidden = document.getElementById("hintGfx").hidden = false;
    chooser(pick, window.__gfx, (l) => {
      if (l === window.__gfx || window.__world) return;
      stored(sessionStorage, STILL, "1");
      swap(l);
    });
    if (stored(sessionStorage, STILL)) {
      stored(sessionStorage, STILL, null);
      document.getElementById("worldPick").classList.add("still");
    }
    // ...and in the pause menu (Esc or F7: pause.js). It loads the game again and
    // puts you back where you were (main.js says where: window.__gfxPlace). Your
    // money and the story are saved as you go.
    const PLACE = "gfxPlace";
    window.__graphics = {
      level: window.__gfx,
      levels: LEVELS.map((l) => [l, l[0].toUpperCase() + l.slice(1), ABOUT[l]]),
      apply(l) {
        const at = window.__gfxPlace?.();
        if (at) stored(sessionStorage, PLACE, JSON.stringify(at));
        swap(l);
      },
    };
    // back from a change: straight into the same world (main.js reads the rest)
    const back = stored(sessionStorage, PLACE);
    if (back) {
      stored(sessionStorage, PLACE, null);
      try {
        window.__gfxBack = JSON.parse(back);
        window.__pickWorld(window.__gfxBack.world);
      } catch { /* (the cards, then) */ }
    }
  }

  // the pictures, fetched while you choose: each world's first two, then the rest
  const all = Object.values(SETS);
  const order = new Set([...all.flatMap((s) => s.slice(0, 2)), ...all.flat()].map((p) => p[0]));
  window.__slideCache = [...order].map((n) => Object.assign(new Image(), { src: src(n) }));
  addEventListener("worldpick", () => setTimeout(() => delete window.__slideCache, 0));
})();
