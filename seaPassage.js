// seaPassage.js — the Sea Line's passage across open water: a painted scene
// of the train steaming over the sea on its trestle, shown while the world
// on the far side is switched in (and built, the first time) behind it.
//
// It stands in for the fade-to-black and the loading screen on the train
// only. Everything that moves in it is a CSS animation of transform or
// opacity, which the browser runs off the main thread: the waves, the
// trestle posts, the smoke, the passing mist and the wheels keep going
// smoothly even while the isles are being built in big blocking chunks.
//
// seaPassage({ toward: "isle" | "city", night, sub, minMs }) → { show, hide }
//   show(): mist up over the 3D view, then the scene; resolves once it's
//           covering the screen (realmJump does its work after that)
//   hide(): when at least minMs have passed, mist up again, the scene goes,
//           and the mist clears off the 3D view (resolves as it starts to clear)
import * as sfx from "./sound.js";

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// (a frame or two drawn: a style change is committed before the next block of work)
const frames = (n = 2) => new Promise((r) => {
  const step = () => (--n <= 0 ? r() : requestAnimationFrame(step));
  requestAnimationFrame(step);
});

// ---------------------------------------------------------------- the art
const svgURI = (svg) => `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;

// the train, side on, facing right (engine at x 725–1000, rails at y 214)
function trainSVG() {
  const car = (x0) => `
  <rect x="${x0 + 6}" y="176" width="183" height="10" fill="#17120f"/>
  <rect x="${x0 + 20}" y="182" width="40" height="8" rx="2" fill="#221b16"/>
  <rect x="${x0 + 135}" y="182" width="40" height="8" rx="2" fill="#221b16"/>
  <rect x="${x0}" y="92" width="195" height="88" rx="5" fill="var(--car)"/>
  <rect x="${x0}" y="92" width="195" height="88" rx="5" fill="url(#shade)"/>
  <rect x="${x0 - 5}" y="80" width="205" height="15" rx="7" fill="#2a2321"/>
  <rect x="${x0}" y="99" width="195" height="3" fill="#c9a24a"/>
  <rect x="${x0}" y="150" width="195" height="4" fill="#c9a24a"/>
  ${[0, 1, 2, 3, 4, 5].map((j) => `<rect x="${x0 + 14 + j * 29}" y="108" width="21" height="32" rx="3" fill="url(#win)"/>`).join("")}
  <rect x="${x0 + 194}" y="160" width="12" height="6" fill="#17120f"/>`;
  return `<svg viewBox="0 0 1000 230" preserveAspectRatio="xMidYMax meet" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <linearGradient id="win" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="var(--win1)"/><stop offset="1" stop-color="var(--win2)"/>
    </linearGradient>
    <linearGradient id="shade" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#fff" stop-opacity=".12"/><stop offset=".5" stop-color="#000" stop-opacity="0"/>
      <stop offset="1" stop-color="#000" stop-opacity=".35"/>
    </linearGradient>
    <linearGradient id="boiler" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#4a5a50"/><stop offset=".35" stop-color="#26332c"/><stop offset="1" stop-color="#101612"/>
    </linearGradient>
  </defs>
  ${car(10)}${car(215)}${car(420)}
  <!-- tender -->
  <rect x="625" y="176" width="92" height="10" fill="#17120f"/>
  <path d="M627 122 L715 122 L715 180 L627 180 Z" fill="url(#boiler)"/>
  <path d="M630 122 Q650 104 668 112 Q690 100 712 122 Z" fill="#0d0b0a"/>
  <rect x="627" y="150" width="88" height="3" fill="#b08a3a"/>
  <!-- engine: cab, boiler, smokebox, chimney -->
  <rect x="725" y="80" width="72" height="100" fill="url(#boiler)"/>
  <rect x="719" y="70" width="84" height="13" rx="5" fill="#121815"/>
  <rect x="740" y="93" width="38" height="30" rx="4" fill="url(#win)"/>
  <rect x="795" y="110" width="160" height="64" rx="10" fill="url(#boiler)"/>
  ${[830, 875, 920].map((x) => `<rect x="${x}" y="110" width="4" height="64" fill="#b08a3a"/>`).join("")}
  <ellipse cx="868" cy="110" rx="17" ry="12" fill="#b9913f"/>
  <ellipse cx="868" cy="105" rx="9" ry="5" fill="#d8b866"/>
  <rect x="948" y="104" width="26" height="74" rx="6" fill="#121815"/>
  <path d="M922 64 L952 64 L946 78 L942 110 L932 110 L928 78 Z" fill="#121815"/>
  <rect x="920" y="60" width="34" height="6" rx="2" fill="#0a0d0b"/>
  <circle cx="966" cy="98" r="8" fill="var(--lamp)"/>
  <rect x="788" y="172" width="192" height="6" fill="#0c0f0d"/>
  <rect x="960" y="170" width="32" height="10" fill="#7a2420"/>
  <path d="M968 180 L998 214 L956 214 L956 180 Z" fill="#5a1c18"/>
  <!-- (a fixed coupling rod across the drivers) -->
  <rect x="806" y="194" width="122" height="5" rx="2" fill="#8b8f93"/>
</svg>`;
}
// wheels: [cx, cy, r] in the train's 1000 × 230 frame (HTML, so they can spin off the main thread)
const WHEELS = [
  ...[10, 215, 420].flatMap((x0) => [x0 + 28, x0 + 52, x0 + 143, x0 + 167].map((x) => [x, 199, 14])),
  [648, 199, 14], [694, 199, 14],
  [760, 199, 14],
  [818, 190, 23], [866, 190, 23], [914, 190, 23],
  [962, 201, 12],
];

const WAVES = (w, h, n, sw, col) => {
  // a tile of short wave crests, staggered: it repeats seamlessly across x
  let d = "";
  for (let i = 0; i < n; i++) {
    const x = ((i * 0.618) % 1) * w,
      y = (0.15 + ((i * 0.37) % 0.75)) * h,
      l = w * (0.08 + ((i * 0.29) % 1) * 0.12);
    d += `M${x.toFixed(1)} ${y.toFixed(1)} q${(l / 2).toFixed(1)} ${(-h * 0.12).toFixed(1)} ${l.toFixed(1)} 0 `;
    // (wrapped round: whatever runs off the right comes back in on the left)
    if (x + l > w) d += `M${(x - w).toFixed(1)} ${y.toFixed(1)} q${(l / 2).toFixed(1)} ${(-h * 0.12).toFixed(1)} ${l.toFixed(1)} 0 `;
  }
  return svgURI(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><path d="${d}" fill="none" stroke="${col}" stroke-width="${sw}" stroke-linecap="round"/></svg>`);
};
// far-off rocks, skerries and a lighthouse on the horizon (one 1600-px tile)
const ISLETS = (col, lamp) =>
  svgURI(`<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="80" viewBox="0 0 1600 80" preserveAspectRatio="none">
  <path d="M60 80 L90 58 L120 62 L150 44 L185 60 L230 80 Z" fill="${col}"/>
  <path d="M420 80 L436 70 L452 72 L470 80 Z" fill="${col}"/>
  <path d="M640 80 L700 50 L730 54 L770 26 L800 40 L840 34 L900 62 L960 80 Z" fill="${col}"/>
  <path d="M1180 80 L1200 66 L1216 68 L1226 60 L1240 80 Z" fill="${col}"/>
  <rect x="1206" y="34" width="9" height="28" fill="${col}"/><circle cx="1210.5" cy="32" r="5" fill="${lamp}"/>
  <path d="M1380 80 L1410 70 L1450 74 L1490 80 Z" fill="${col}"/>
</svg>`);

const CSS = `
#seaPassage{position:fixed;inset:0;z-index:62;overflow:hidden;opacity:0;pointer-events:none;background:#000;
  --sky1:#7d98b4;--sky2:#c9d4dc;--sky3:#e3e7e6;--sea1:#7f99a8;--sea2:#3d5f73;--sea3:#163042;--glow:rgba(255,244,214,.75);
  --car:#5b1d22;--win1:#fbe7b5;--win2:#d9b06a;--lamp:#f6e4a8;--crest:rgba(255,255,255,.55);--deck:#3a2e25;--post:#2b221b;
  --cloud:rgba(255,255,255,.55);--wisp:rgba(238,242,245,.5);--smoke:rgba(236,236,232,.85)}
#seaPassage.night{--sky1:#08101f;--sky2:#1c2b45;--sky3:#3a4a63;--sea1:#2a3a52;--sea2:#14223a;--sea3:#070d18;--glow:rgba(220,230,255,.55);
  --car:#3e1418;--win1:#ffe39a;--win2:#ff9d3a;--lamp:#fff1b8;--crest:rgba(190,210,240,.35);--deck:#1c1612;--post:#140f0c;
  --cloud:rgba(140,160,190,.28);--wisp:rgba(170,185,210,.3);--smoke:rgba(150,150,155,.7)}
#seaPassage.on{opacity:1}
#seaPassage *{position:absolute;box-sizing:border-box}
#seaPassage .w{inset:0;animation:spSway 9s ease-in-out infinite alternate}
#seaPassage.city .w{transform:scaleX(-1);animation-name:spSwayM}
#seaPassage .sky{inset:0;background:linear-gradient(var(--sky1) 0%,var(--sky2) 38%,var(--sky3) 52%)}
#seaPassage .sun{left:62%;top:14%;width:22vw;height:22vw;margin:-11vw;border-radius:50%;
  background:radial-gradient(circle,var(--glow) 0 9%,rgba(255,255,255,.18) 24%,transparent 62%)}
#seaPassage .stars{inset:0 0 50% 0;opacity:0;background:
  radial-gradient(1.5px 1.5px at 12% 18%,#fff,transparent),radial-gradient(1px 1px at 27% 8%,#fff,transparent),
  radial-gradient(1.5px 1.5px at 41% 26%,#dfe8ff,transparent),radial-gradient(1px 1px at 58% 12%,#fff,transparent),
  radial-gradient(1.5px 1.5px at 73% 30%,#fff,transparent),radial-gradient(1px 1px at 86% 16%,#dfe8ff,transparent),
  radial-gradient(1px 1px at 93% 34%,#fff,transparent),radial-gradient(1px 1px at 6% 36%,#fff,transparent)}
#seaPassage.night .stars{opacity:.9}
#seaPassage .clouds{left:0;top:4%;width:200%;height:36%;animation:spPan 110s linear infinite;background:
  radial-gradient(ellipse 9% 22% at 10% 40%,var(--cloud),transparent 70%),radial-gradient(ellipse 14% 16% at 24% 62%,var(--cloud),transparent 70%),
  radial-gradient(ellipse 11% 20% at 38% 30%,var(--cloud),transparent 70%),radial-gradient(ellipse 7% 12% at 47% 70%,var(--cloud),transparent 70%);
  background-size:50% 100%;background-repeat:repeat-x}
#seaPassage .islets{left:0;top:calc(52% - 4.6vh);height:4.8vh;width:calc(100% + 1600px);background-size:1600px 100%;background-repeat:repeat-x;
  animation:spIslets 80s linear infinite}
#seaPassage .sea{left:0;right:0;top:52%;bottom:0;background:linear-gradient(var(--sea1) 0%,var(--sea2) 30%,var(--sea3) 100%)}
#seaPassage .shine{left:48%;top:52%;width:30vw;height:40vh;margin-left:-15vw;
  background:radial-gradient(ellipse 50% 100% at 50% 0%,var(--glow),transparent 70%);opacity:.45}
#seaPassage .haze{left:0;right:0;top:45%;height:14%;background:linear-gradient(transparent,rgba(232,238,242,.55) 50%,transparent)}
#seaPassage.night .haze{background:linear-gradient(transparent,rgba(120,140,170,.25) 50%,transparent)}
#seaPassage .wv{left:0;background-repeat:repeat}
#seaPassage .wv1{top:52.5%;height:10%;width:calc(100% + 160px);background-size:160px 24px;animation:spW1 7s linear infinite;opacity:.55}
#seaPassage .wv2{top:62%;height:16%;width:calc(100% + 320px);background-size:320px 46px;animation:spW2 3.2s linear infinite;opacity:.75}
#seaPassage .wv3{top:77%;height:23%;width:calc(100% + 560px);background-size:560px 80px;animation:spW3 1.5s linear infinite}
#seaPassage .deck{left:0;right:0;top:70%;height:1.5vh;background:linear-gradient(#8a8278 0 14%,#4a4038 14% 30%,var(--deck) 30%)}
#seaPassage .posts{left:0;top:calc(70% + 1.5vh);height:7vh;width:calc(100% + 110px);
  background:repeating-linear-gradient(90deg,var(--post) 0 9px,transparent 9px 110px);animation:spPost .2s linear infinite}
#seaPassage .posts.r{top:calc(70% + 8.5vh);height:5vh;opacity:.25;transform-origin:top;animation-name:spPostR}
#seaPassage .train{--tw:min(72vw,1150px);width:var(--tw);height:calc(var(--tw) * .23);left:calc(50% - var(--tw) / 2);
  bottom:calc(30% - var(--tw) * .0165);animation:spDrift 17s ease-in-out infinite alternate}
#seaPassage .bob{inset:0;animation:spBob .38s ease-in-out infinite alternate}
#seaPassage .bob svg{position:absolute;inset:0;width:100%;height:100%}
#seaPassage .wh{border-radius:50%;border:.18vw solid #0f0c0a;
  background:radial-gradient(circle,#b08a3a 0 16%,transparent 17%),repeating-conic-gradient(#3b322a 0 9deg,#14110e 9deg 30deg);
  animation:spSpin .3s linear infinite}
#seaPassage .wh.big{animation-duration:.48s}
#seaPassage .puff{width:5.5%;aspect-ratio:1;left:93.6%;top:27%;margin:-2.75% 0 0 -2.75%;border-radius:50%;opacity:0;
  background:radial-gradient(circle,var(--smoke) 0,rgba(220,220,215,.45) 42%,transparent 70%);animation:spPuff 2.8s linear infinite}
#seaPassage .wisp{left:0;width:70vw;height:34vh;opacity:0;
  background:radial-gradient(ellipse 50% 50% at 50% 50%,var(--wisp),transparent 72%);animation:spWisp 6s linear infinite}
#seaPassage .vig{inset:0;background:radial-gradient(ellipse at 50% 55%,transparent 55%,rgba(0,0,0,.45))}
#seaPassage .bar{left:0;right:0;height:9vh;background:#000}
#seaPassage .bar.t{top:0}#seaPassage .bar.b{bottom:0}
#seaPassage .cap{left:5vw;bottom:2.4vh;color:#e9e2d2;font-family:Georgia,'Times New Roman',serif;opacity:0;animation:spCap 1.6s ease 1.2s forwards}
#seaPassage .cap b{position:static;display:block;font:600 12px system-ui,-apple-system,Segoe UI,sans-serif;letter-spacing:.38em;color:#d6b877}
#seaPassage .cap i{position:static;display:block;font-size:17px;margin-top:4px;letter-spacing:.04em}
#seaPassageMist{position:fixed;inset:0;z-index:63;pointer-events:none;opacity:0;transition:opacity .9s ease;
  background:radial-gradient(ellipse at 50% 55%,#f4f6f7,#d9e1e6)}
#seaPassageMist.night{background:radial-gradient(ellipse at 50% 55%,#5a6678,#2a3344)}
#seaPassageMist.on{opacity:1}
#seaPassageMist.slow{transition-duration:1.8s}
@keyframes spPan{to{transform:translateX(-50%)}}
@keyframes spIslets{to{transform:translateX(-1600px)}}
@keyframes spW1{to{transform:translateX(-160px)}}
@keyframes spW2{to{transform:translateX(-320px)}}
@keyframes spW3{to{transform:translateX(-560px)}}
@keyframes spPost{to{transform:translateX(-110px)}}
@keyframes spPostR{from{transform:scaleY(-1)}to{transform:scaleY(-1) translateX(-110px)}}
@keyframes spBob{to{transform:translateY(.12vw)}}
@keyframes spDrift{from{transform:translateX(-4vw)}to{transform:translateX(3vw)}}
@keyframes spSpin{to{transform:rotate(360deg)}}
@keyframes spSway{from{transform:translateY(0) scale(1.03)}to{transform:translateY(-.8vh) scale(1.03)}}
@keyframes spSwayM{from{transform:scaleX(-1) translateY(0) scale(1.03)}to{transform:scaleX(-1) translateY(-.8vh) scale(1.03)}}
@keyframes spPuff{0%{opacity:0;transform:translate(0,0) scale(.35)}7%{opacity:.95}
  60%{opacity:.5}100%{opacity:0;transform:translate(-1150%,-240%) scale(3.2)}}
@keyframes spWisp{0%{opacity:0;transform:translateX(115vw)}12%{opacity:1}88%{opacity:1}100%{opacity:0;transform:translateX(-80vw)}}
@keyframes spCap{to{opacity:1}}
`;

let root = null,
  mist = null;
function build() {
  if (root) return;
  const st = document.createElement("style");
  st.textContent = CSS;
  document.head.appendChild(st);
  root = document.createElement("div");
  root.id = "seaPassage";
  const pct = (v, of) => ((v / of) * 100).toFixed(3) + "%";
  const wheels = WHEELS.map(
    ([x, y, r]) =>
      `<div class="wh${r > 20 ? " big" : ""}" style="left:${pct(x - r, 1000)};top:${pct(y - r, 230)};width:${pct(2 * r, 1000)};height:${pct(2 * r, 230)}"></div>`,
  ).join("");
  const puffs = Array.from({ length: 11 }, (_, i) => `<div class="puff" style="animation-delay:${(-i * 0.255).toFixed(3)}s"></div>`).join("");
  const wisps = [
    [18, 7.5, 0], [58, 5.2, -2.1], [34, 9, -4.4], [72, 6.4, -1.2], [8, 8.2, -6.0],
  ]
    .map(([top, dur, delay]) => `<div class="wisp" style="top:${top}%;animation-duration:${dur}s;animation-delay:${delay}s"></div>`)
    .join("");
  root.innerHTML = `
<div class="w">
  <div class="sky"></div><div class="stars"></div><div class="sun"></div><div class="clouds"></div>
  <div class="sea"></div><div class="shine"></div><div class="islets"></div><div class="haze"></div>
  <div class="wv wv1"></div><div class="wv wv2"></div>
  <div class="posts r"></div><div class="deck"></div><div class="posts"></div>
  <div class="train"><div class="bob">${trainSVG()}${wheels}${puffs}</div></div>
  <div class="wv wv3"></div>
  ${wisps}
</div>
<div class="vig"></div><div class="bar t"></div><div class="bar b"></div>
<div class="cap"><b>THE SEA LINE</b><i></i></div>`;
  document.body.appendChild(root);
  mist = document.createElement("div");
  mist.id = "seaPassageMist";
  document.body.appendChild(mist);
}
function paint(night) {
  const crest = getComputedStyle(root).getPropertyValue("--crest").trim() || "rgba(255,255,255,.5)";
  root.querySelector(".wv1").style.backgroundImage = WAVES(160, 24, 9, 1.2, crest);
  root.querySelector(".wv2").style.backgroundImage = WAVES(320, 46, 10, 2, crest);
  root.querySelector(".wv3").style.backgroundImage = WAVES(560, 80, 9, 3.2, crest);
  root.querySelector(".islets").style.backgroundImage = ISLETS(night ? "rgba(18,26,40,.85)" : "rgba(84,100,116,.6)", night ? "#ffe9a0" : "#f3e3b0");
}

export function seaPassage({ toward = "isle", night = false, sub = "", minMs = 6000 } = {}) {
  build();
  let shownAt = 0,
    beat = null,
    whistle = null;
  // the engine working steadily: four beats to a turn of the drivers, the first the strongest
  const startSound = () => {
    let i = 0;
    beat = setInterval(() => sfx.chuff([0.42, 0.26, 0.34, 0.26][i++ % 4], 0), 150);
    whistle = setTimeout(() => sfx.trainWhistle(120, 0, true), 2600);
  };
  const stopSound = () => {
    clearInterval(beat);
    clearTimeout(whistle);
    beat = whistle = null;
  };
  return {
    async show() {
      root.className = (toward === "city" ? "city" : "isle") + (night ? " night" : "");
      mist.className = night ? "night" : "";
      paint(night);
      root.querySelector(".cap i").textContent = sub;
      // (restart the caption's fade)
      const cap = root.querySelector(".cap");
      cap.style.animation = "none";
      void cap.offsetWidth;
      cap.style.animation = "";
      // the 3D view's mist thickens to white …
      await frames();
      mist.classList.add("on");
      await wait(920);
      // … and clears on the open sea
      root.classList.add("on");
      await frames();
      mist.classList.add("slow");
      mist.classList.remove("on");
      startSound();
      await frames(); // (the fade is under way, on the compositor, before any work starts)
      shownAt = performance.now();
    },
    async hide() {
      const left = minMs - (performance.now() - shownAt);
      if (left > 0) await wait(left);
      mist.classList.remove("slow");
      mist.classList.add("on");
      await wait(920);
      stopSound();
      root.classList.remove("on");
      await frames();
      mist.classList.add("slow");
      mist.classList.remove("on"); // (the 3D world's own mist takes over from here)
      await frames();
    },
  };
}
