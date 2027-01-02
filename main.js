// main.js — builds the world (roads → buildings → lamps → nature → vehicles →
// people), then runs the game: third-person player, shooting, driving,
// night mode, camera, HUD, minimap and the main loop.
import {
  V3,
  C3,
  canvas,
  engine,
  scene,
  camera,
  hemi,
  dayLight,
  skyLight,
  sun,
  glow,
  SKY,
  NIGHT_SKY,
  state,
  rand,
  rr,
  clamp,
  hex,
  angDiff,
  flatMats,
  interiorMats,
  litMat,
  canvasTex,
  radialTex,
  emissiveTemplate,
  flushAccs,
  query,
  circleHit,
  toLocal,
  pushOut,
  pointIn,
  rayBox,
  xfp,
  makeXF,
  xfl,
  removeSolid,
  terrainH,
  terrainSlope,
  addTerrainFlat,
  landH,
  groundAt,
  SWAY,
  beginStatic,
  flushStatic,
  updateAmbient,
  holdMaterials,
  releaseMaterials,
  releaseStaticData,
  LITE,
} from "./engine.js";
import { createFacades, facadeList } from "./textures.js";
import {
  generateRoads,
  buildRoadMeshes,
  buildLamps,
  lampPools,
  bulbMats,
  edges,
  districtAt,
  PARIS,
  WORLD,
  landmarks,
  roadDist,
  reserved,
  nodes,
  pathAt,
} from "./roads.js";
import {
  planBuildings,
  buildBuildings,
  mapBuildings,
  roofs,
  enterables,
  postFlush,
  homes,
  pulseHomeMarkers,
} from "./buildings.js";
import {
  nearestHome,
  enterHome,
  leaveHome,
  atExit,
  WORLD_MASK,
  INSIDE_MASK,
  SEWER_MASK,
  BOTH_MASK,
  RENDER_SHIFT,
} from "./interiors.js";
import { buildGround, buildNature, POND } from "./nature.js";
import { RW, river, riverDist } from "./london.js";
import {
  initMission,
  updateMission,
  missionObjective,
  setMarkerOverride,
  missionOnPedDown,
  missionShootables,
  setMissionUIHidden,
  missionHitGoon,
  missionRespawn,
  missionOnRespawn,
  missionTimeScale,
  missionJumpSpot,
} from "./mission.js";
import {
  buildLondonGround,
  buildLondonWorld,
  updateLondon,
} from "./londonWorld.js";
import { KTM, KTM_CORE, HILL } from "./kathmandu.js";
import { buildSwayambhu } from "./swayambhu.js";
import {
  initWildlife,
  updateWildlife,
  wildlifeShootables,
  wildlifeRespawn,
  wildlifeOnRespawn,
} from "./wildlife.js";
import {
  buildHimalaya,
  buildHimalayaGateway,
  tintBackdrop,
  himAtmosphere,
  enterHimalaya,
  leaveHimalaya,
  himTrigger,
  himPassMist,
  altitudeAt,
  updateHimalaya,
  showRealmLoading,
  setRealmProgress,
  hideRealmLoading,
  himalayaBuilt,
  himalayaRoot,
  himMapData,
  himObjective,
  climberSpots,
  WORLD_GATE,
} from "./himalaya.js";
import { HIM, REALM, ISLE, MIST, isleSea } from "./realm.js";
import { gateLine, gatePast } from "./isleGen.js";
import {
  buildIsles,
  enterIsles,
  leaveIsles,
  updateIsles,
  isleAtmosphere,
  isleMapData,
  isleObjective,
  isleRespawn,
  islesBuilt,
  islesRoot,
  isleStorm,
  toggleIsleStorm,
  setThunderHandler,
  updateIsleFolk,
  isleScare,
  isleGrass,
  isleLight,
} from "./isles.js";
import { installGrass } from "./grass.js";
import { installFire, breathOn, updateFire, fireState } from "./fire.js";
import { isleHouses, chimneysOut } from "./isles.js";
import { folkBurn } from "./isleFolk.js";
import { packLook } from "./folk.js";
// gunfire and explosions frighten people: the town's, and out in the isles the villagers
function scare(x, z, r) {
  pedScare(x, z, r);
  plazaScare(x, z, r);
  isleScare(x, z, r);
}
import { TERRAIN_BOX } from "./terrain.js";
import { buildBridges, seaAt, deckAt, landSdf, onBridge } from "./water.js";
import { buildUnderwater, updateUnderwater, underwaterNow, seabedH, waterDepth, wetAt, breathe, SURF_Y } from "./underwater.js";
import { setUnderSky } from "./waterMat.js";
import { RICH } from "./gfx.js";
import { buildSky, showSky } from "./sky.js";
import { skyLook } from "./surface.js";
import { updateEnv, envState } from "./env.js";
import { updateGrade, gradeState } from "./grade.js";
import {
  initRings, rings, ringAt, boxingFrame, boxingDoorPrompt, boxingDoor, enterRing, leaveRing, boxingPrompt, boxingInteract,
  boxLive, boxKey, boxButtons, stepBoxing, updateBoxing, boxingAudio, boxingCrowd, boxTimeScale, boxPlayer, boxFist, boxCamera, boxMode, boxTest, pitTest,
} from "./rings.js";
import { planSewers, buildSewers, setSewerShown, setSewerSky, updateSewers, sewerFloor, sewerHere, manholeNear, ladderNear, sewerDebug, sewerPoint, sewerChamber, sewerSound, shafts as sewerShafts } from "./sewers.js";
import { buildSeaLife, updateSeaLife } from "./sealife.js";
import {
  buildCoast,
  buildBridgeStructures,
  buildDocks,
  animateSea,
} from "./coast.js";
import {
  buildKathmanduWorld,
  initKathmanduCulling,
  updateKathmandu,
} from "./ktmBuild.js";
import {
  initVehicleTemplates,
  spawnParked,
  spawnBoats,
  driveBoat,
  sinkMesh,
  updateSinking,
  spawnTraffic,
  updateTraffic,
  vehicles,
  traffic,
  VEH,
  specOf,
  vehicleSolid,
  stealTraffic,
  swapToBurnt,
  driveVehicle,
  knockTraffic,
  trafficHooks,
  dropTraffic,
  prewarmRiders,
  prewarmWrecks,
} from "./vehicles.js";
import { buildGarage, updateGarage, GARAGE } from "./garage.js";
import {
  spawnPeds,
  spawnDistrictPeds,
  updatePeds,
  peds,
  awakePeds,
  knockDown,
  scare as pedScare,
  fleePed,
  pedHooks,
  showParts,
  spawnFallenRider,
} from "./people.js";
import { loadCrowd, updateCrowd, cycleCrowd, crowdStatus } from "./crowd.js";
import { spawnPlazaCrowd, updatePlazaCrowd, plazaScare, plazaBurn, plazaCrowdStatus } from "./plazaCrowd.js";
import { updateTimesSquare } from "./timesSquare.js";
import { pushCircle as pushOffTrees } from "./isleObstacles.js";
import * as sfx from "./sound.js";
import { installPause, pause, paused, pausedRedraw } from "./pause.js";
import { GUNS, GUN_ORDER, FOREGRIP, STOCK, MODELS as GUN_MODELS, HEADSHOT, buildHandGuns, buildViewGuns } from "./guns.js";
import {
  kickRecoil,
  stepRecoil,
  absorbRecoil,
  resetRecoil,
  flinch,
  spreadNow,
  drawCrosshair,
  hitMark,
  killNote,
  hitFrom,
  drawHitFrom,
  throwCase,
  updateCases,
} from "./gunfeel.js";
import {
  buildAirport,
  airportMap,
  spawnPlanes,
  flyPlane,
  updatePlanes,
  wreckPlane,
  forgetPlane,
  planeBoard,
  planeParked,
  planeAxes,
  planeGround,
  AIRPORT_RESPAWN,
} from "./planes.js";
import { cycleShadows, shadowState } from "./shadows.js";
import { cyclePost, postOn, postState } from "./post.js";
import { perfBegin, perfEnd, togglePerfOverlay, setPerfNote } from "./perf.js";
import { TOUCH, initTouch } from "./touch.js";
import {
  makeCityMap,
  bakeCityMap,
  drawPin,
  drawYou,
  drawMarker,
  SEA,
  ROUTE,
  PIN,
} from "./mapdraw.js";
import {
  initRoads,
  updateNavigation,
  setDestination,
  ownDestination,
  nav,
} from "./navigate.js";
import {
  initBigMap,
  openBigMap,
  closeBigMap,
  refreshBigMap,
  bigMapKey,
} from "./bigmap.js";
import { updateNavHud } from "./navhud.js";
import {
  initMelee,
  updateMelee,
  poseMelee,
  meleeAttack,
  meleeCounter,
  meleeBlock,
  meleeBlocking,
  meleeWantsDodge,
  meleeDodge,
  meleeLocked,
  meleeVel,
  meleeFacing,
  meleeCam,
  meleeFocus,
  meleeKO,
  meleeRoom,
  meleeFist,
  meleeView,
  meleeEyeY,
  meleeTimeScale,
  meleeWeights,
  meleeBlade,
} from "./melee.js";
import { loadHero } from "./hero.js";
import { makeCockpit } from "./cockpit.js";
import { hostiles as missionHostiles } from "./combat.js";
import {
  initPolice,
  spawnPatrols,
  updatePolice,
  updatePoliceFoot,
  resetPolice,
  crime,
  policeHit,
  policeMarkers,
  policeBlink,
  sirenSource,
  heliSource,
  heliTargets,
  policeTest,
  wanted,
} from "./police.js";
import {
  initEvents,
  updateEvents,
  updateEventsLate,
  updateEventHud,
  eventObjective,
  eventCover,
  eventActive,
  getCash,
  addCash,
} from "./events.js";
import {
  initNight,
  updateNight,
  setNightHudHidden,
  nightObjective,
  nightMarkers,
  partyAudio,
  raceActive,
  abortRace,
} from "./nightlife.js";
import {
  initScarlet,
  updateScarlet,
  scarletPrompt,
  scarletDoor,
  scarletExit,
  scarletAudio,
  scarletBusk,
  scarletMarkers,
  scarletNear,
  scarletVenues,
} from "./scarlet.js";
import {
  initJobs,
  updateJobs,
  jobPrompt,
  jobInteract,
  jobObjective,
  jobMarkers,
  jobActive,
  jobCover,
  abortJob,
  setJobHudHidden,
} from "./nightjobs.js";
import {
  initAlleys,
  updateAlleys,
  alleyPrompt,
  alleyInteract,
  alleyHit,
  alleyCover,
  alleyMarkers,
  resetAlleys,
  dealPrompt,
  dealInteract,
} from "./alleys.js";
import {
  initClubs,
  enterClub,
  leaveClub,
  updateClub,
  clubPrompt,
  clubInteract,
  clubLight,
  clubAudio,
  inClub,
} from "./clubs.js";
import { tameDragon, mountDragon, rideDragon, dismountDragon, dragonRoar, breatheFire, DRAGON_SEAT, setDragonWorld, dragonRealm, shiftDragon, dragonAway, updateDragons } from "./dragon.js";
import { horseNear, mountHorse, rideHorse, dismountHorse, horseNeigh, HORSE_SEAT } from "./horse.js";
import { broomNear, mountBroom, rideBroom, dismountBroom, setBroomGround, BROOM, BROOM_SEAT } from "./broom.js";
import { TRAIN, buildCityLine, stationNear, beginRide, rideStep, rideJumped, rideCamera, endRide, updateTrains, trainMapData, onSeaLinePier, seaLinePier } from "./train.js";
import { seaPassage } from "./seaPassage.js";
import { academy } from "./academy/roomManager.js";
import { CASTLE, GHF } from "./castleLayout.js";
import {
  loadVillain,
  updateVillain,
  villainShootables,
  villainPush,
  villainFighting,
} from "./villain.js";
import {
  spawnCharacters,
  updateCharacters,
  hideCharacterUI,
  inConversation,
  talkPrompt,
  characterMarkers,
} from "./characters.js";

// Where you are, when it isn't town: "him" up in the Himalayas (himalaya.js),
// "isle" out in the Stormholm Isles (isles.js) — only that world is drawn.
// (Anything that only cares "not in town" just tests it as true / false.)
let realm = false;

// ---------------------------------------------------------------- build the world
// The build is one long piece of work, so it's done in stages with a short
// pause between them: the loading screen's progress bar gets to repaint.
// The city's steps are given as 0-100 and fill the first part of the bar:
// nearly all of it if you start in the city, CITY_SHARE_REALM of it if you
// start in the Himalayas or the isles (that world is built after it, raw: true).
const CITY_SHARE_REALM = 0.6;
function setLoadBar(pct, label) {
  const el = document.getElementById("loading");
  if (!el) return;
  const bar = el.querySelector(".lbar i"),
    lab = el.querySelector(".lstep");
  if (bar) bar.style.width = pct.toFixed(1) + "%";
  if (lab && label !== undefined) lab.textContent = label;
}
// If the page dies while loading (a phone out of memory closes the tab), the
// next visit says where it got to, under the bar.
// (phones only: lite)
const LOAD_KEY = "loadReached";
try {
  const was = LITE && localStorage.getItem(LOAD_KEY);
  const box = document.querySelector("#loading .lbar");
  if (was && box) {
    const n = document.createElement("div");
    n.textContent = `Last time the page closed while loading, at “${was}”.`;
    Object.assign(n.style, { marginTop: "14px", font: "13px system-ui, sans-serif", color: "#e9c27a", textAlign: "center", opacity: ".85" });
    box.after(n);
  }
} catch {
  /* private mode */
}
async function loadStep(pct, label, raw = false) {
  const share = window.__world === "him" || window.__world === "isle" ? CITY_SHARE_REALM : 0.95;
  setLoadBar(raw ? pct : pct * share, label);
  try {
    if (LITE) localStorage.setItem(LOAD_KEY, label);
  } catch {
    /* ignore */
  }
  // let the browser paint it (a frame, then out of the frame callback); in a
  // background tab frames don't come, so carry on after a moment anyway
  await new Promise((r) => {
    let done = false;
    const go = () => {
      if (!done) {
        done = true;
        setTimeout(r, 0);
      }
    };
    requestAnimationFrame(go);
    setTimeout(go, 80);
  });
}
// ---- where you begin: picked on the loading screen before anything is built
// (index.html #worldPick keeps the pick in window.__world and puts up
// "Loading <world>…"). Nothing heavy runs until then: the build blocks the
// page in long stretches, and behind the cards that made them stutter. The
// worlds are all joined, so this is only the starting point.
// (?world=city|him|isle picks in the address; a test spot asked for there —
// ?at, ?b, ?jump, ?m, ?ride, ?academy — means the city.)
let startToast = null; // (shown once the loading screen has gone)
function pickWorld() {
  const q = new URLSearchParams(location.search);
  const box = document.getElementById("worldPick");
  const pick = q.get("world") || (["at", "b", "jump", "m", "ride", "academy"].some((k) => q.get(k) !== null) ? "city" : null);
  if (pick) {
    if (window.__pickWorld) window.__pickWorld(pick); // (puts up "Loading <world>…")
    else window.__world = pick;
  }
  if (!box || window.__world) return Promise.resolve(window.__world || "city");
  return new Promise((r) => addEventListener("worldpick", () => r(window.__world), { once: true }));
}
const pickT0 = performance.now();
const startWorld = await pickWorld();
const t0 = performance.now();
await loadStep(6, "Painting the streets");
createFacades();
await loadStep(12, "Laying out the roads");
generateRoads();
// the districts are islands: roads over the sea become bridges (water.js)
buildBridges(edges, pathAt);
// Kathmandu's hillside: level terraces for the temple squares and Durbar Square
// (before anything is built on the terrain)
for (const q of landmarks.ktmSquares || [])
  addTerrainFlat(q.x, q.z, q.r + 4, 60);
if (landmarks.ktmDurbar)
  addTerrainFlat(landmarks.ktmDurbar.x, landmarks.ktmDurbar.z, 46, 75);
for (const q of landmarks.hillSquares || []) addTerrainFlat(q.x, q.z, q.r + 4, 45); // (the hill town's)
// the sewers: their routes and depths (sewers.js), off the road network (once
// the ground's final: the manholes sit on it)
planSewers();

// The old start point in the middle of Saint-Clair: no longer where you spawn,
// but still the reference for which Midtown towers get interiors and where the
// park keeps a clear view (so moving the spawn doesn't reshuffle the world).
const PARIS_START = (() => {
  const fallback = { x: PARIS.x + 14, z: PARIS.z, yaw: Math.PI / 2 };
  const r = (n) => Math.hypot(n.x - PARIS.x, n.z - PARIS.z);
  let best = null,
    bd = Infinity;
  for (const n of nodes) {
    if (n.edges.length < 3 || n.edges.some((e) => e.district !== "paris"))
      continue;
    if (r(n) < 70) continue; // not on the plaza ring itself
    // the radial boulevard leading outward from this junction (so we face inward)
    const e = n.edges.find(
      (x) =>
        x.kind === "radial" && x.len > 40 && r(x.a === n ? x.b : x.a) > r(n),
    );
    if (!e) continue;
    if (r(n) < bd) {
      bd = r(n);
      best = { n, e };
    }
  }
  if (!best) return fallback;
  const { n, e } = best;
  const atA = e.a === n,
    s0 = atA ? 15 : e.len - 15,
    dir = atA ? -1 : 1; // dir: +1 = walking toward the node along +s
  const at = (s, off) => {
    const q = pathAt(e, s, {});
    const fx = q.tx * dir,
      fz = q.tz * dir;
    return { x: q.x + fz * off, z: q.z - fx * off, h: Math.atan2(fx, fz) };
  };
  const walk = e.w / 2 + e.sw * 0.55,
    kerb = e.w / 2 - 1.15;
  const p = at(s0, walk);
  return {
    x: p.x,
    z: p.z,
    yaw: p.h,
    parked: [
      { key: "superbike", ...at(s0 - dir * 3.2, walk) },
      { key: "bike", ...at(s0 - dir * 5.0, walk) },
      { key: "cruiser", ...at(s0 - dir * 6.9, walk) },
      { key: "scooter", ...at(s0 - dir * 8.7, walk) },
      { key: "dirtbike", ...at(s0 - dir * 10.4, walk) },
      { key: "supercar", ...at(s0 - dir * 9, kerb) },
      { key: "suv", ...at(s0 - dir * 15.5, kerb) },
    ],
  };
})();
// Saint-Clair's north shore, just east of the bridge to Kathmandu, by the garage:
// where you used to start, still a viewpoint on the map.
const BAY_VIEW = { x: PARIS.x + 22, z: PARIS.z + 352 };
// You start in the middle of Midtown: on the pavement of the roundabout's
// island (clear of the traffic going round it), at its east side, looking west
// past the column to Broadway's screens. The bikes stand along the kerb to your
// left, the cars at the kerb of the street behind you.
const START = (() => {
  const c = landmarks.roundabout,
    walk = c.r + 3.2, // (the pavement: from c.r + 1 out to the kerb at c.r + 5)
    a0 = -0.09; // where you stand, round the circle from due east
  const parked = ["superbike", "bike", "cruiser", "scooter", "dirtbike"].map((key, i) => {
    const a = a0 - 0.2 - i * 0.1,
      r = c.r + 3.7;
    // side by side, facing the road
    return { key, x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r, h: Math.PI / 2 - a - 0.35 };
  });
  // the street that leaves the roundabout to the east
  let road = null;
  for (const e of edges) {
    if (e.district !== "city" || e.kind !== "street") continue;
    for (const n of [e.a, e.b]) {
      const d = Math.hypot(n.x - (c.x + c.r + 11), n.z - c.z);
      if (!road || d < road.d) road = { e, d, out: n === e.a };
    }
  }
  if (road)
    for (const [key, along] of [
      ["supercar", 20],
      ["suv", 27],
    ]) {
      const { e, out } = road,
        q = pathAt(e, out ? along : e.len - along, {});
      const side = out ? 1 : -1, // (on the right, pointing away from the roundabout)
        kerb = (e.w / 2 - 1.15) * side;
      parked.push({
        key,
        x: q.x + q.tz * kerb,
        z: q.z - q.tx * kerb,
        h: Math.atan2(q.tx * side, q.tz * side),
      });
    }
  return { x: c.x + Math.cos(a0) * walk, z: c.z + Math.sin(a0) * walk, yaw: -1.658, parked };
})();
await loadStep(20, "Paving the roads");
beginStatic(); // static props are batched into thin instances (see engine.js)
buildRoadMeshes();
buildGround();
buildLondonGround();
await loadStep(28, "Raising the buildings");
planBuildings(PARIS_START);
buildBuildings();
await loadStep(46, "Street lamps and trees");
buildLamps();
buildNature(PARIS_START);
await loadStep(52, "London");
buildLondonWorld();
await loadStep(58, "Kathmandu");
{
  // Kathmandu: ground, squares + temples, Durbar Square palace
  const k = buildKathmanduWorld(landmarks);
  mapBuildings.push(...k.map);
  roofs.push(...k.roofs);
}
const BURNABLE = mapBuildings.filter((b) => b.pts).map((b) => ({ pts: b.pts, homeDoor: b.homeDoor, y0: Math.min(...b.pts.map(([x, z]) => terrainH(x, z))) })); // (what dragon fire can bring down: not the stupa, the airport or the garage)
// Swayambhu: the forested hill north of the town, its stairway and the great stupa
await loadStep(65, "Swayambhu hill and the great stupa");
mapBuildings.push(...buildSwayambhu().map);
// islands: sea, beaches, bridges, and jetties with boats round the bay
await loadStep(73, "The sea and the islands");
buildCoast();
buildUnderwater(); // (the sea floor, light shafts, bubbles: only drawn while you're under)
buildSeaLife(); // (kelp, coral, fish, sharks, dolphins, a whale)
buildBridgeStructures();
buildSewers(); // (the brick sewers and the Cistern: only drawn while you're down in them)
// Saint-Clair airport, on its island off Saint-Clair's west shore (planes.js)
buildAirport();
mapBuildings.push(...airportMap);
const MOORINGS = buildDocks([
  { x: KTM.x0 - 45, z: 830 }, // Kathmandu's west shore
  { x: PARIS.x, z: PARIS.z + 368 }, // Saint-Clair's north shore
  { x: -150, z: 470 }, // Midtown's north-west corner
]);
await loadStep(80, "Putting it all together");
for (const b of bulbMats) b.m.__noMerge = true; // (lit at night: kept apart from the plain-colour merge, engine.js)
flushAccs();
flushStatic();
initKathmanduCulling();
for (const f of postFlush) f();
releaseStaticData(true); // (phones: the merged city's JS copies go now)
// the Sea Line: London's pier station and its track out to the mist (train.js)
try {
  buildCityLine(terrainH);
} catch (e) {
  console.warn("no Sea Line", e);
}
await loadStep(86, "Cars and traffic");
initVehicleTemplates();
spawnParked(START);
spawnBoats(MOORINGS);
spawnPlanes();
spawnTraffic();
spawnPatrols(); // (police cars and bikes in the traffic: police.js)
prewarmRiders([["scooter", ["#141414", "#262626", "#1b1b1b", "#c08462"]]]); // (every rider a bike can get, incl. events.js's bag snatcher)
prewarmWrecks(); // (and every model's burnt wreck)
await loadStep(91, "People");
spawnPeds(3000);
spawnPlazaCrowd(landmarks.times); // Broadway plaza's crowd (its own cheap, instanced system)
spawnDistrictPeds("kathmandu", 300); // Kathmandu's busy lanes, and the town round Swayambhu (dormant while you're elsewhere)
// the garage on the shore, 60 m along from the start, with the Nightjar and the
// Wraith in it (after everything seeded: it moves nothing). It stands between
// two of the shore road's trees.
{
  const a = 13.85 * Math.PI / 180, r = 354.7;
  buildGarage(PARIS.x + Math.sin(a) * r, PARIS.z + Math.cos(a) * r, a + Math.PI);
  mapBuildings.push(...GARAGE.map);
}
await loadStep(95, "The story");
spawnCharacters();
buildHimalayaGateway(); // the pass north of Swayambhu (the range itself is only built when you first walk up it)
// (no far snow-peak backdrop in the world: the mountains only exist inside the Himalayas)
initWildlife({
  hurtPlayer: (n, fx, fz) => hurtPlayer(n, fx, fz),
  playerDead: () => playerDead,
  toast: (html, ms) => toast(html, ms),
  dist: (x, z) => Math.hypot(x - pos.x, z - pos.z),
  pan: (x, z) => panOf(x, z),
});
initMission({
  moorings: MOORINGS,
  combat: {
    hurtPlayer: (n, fx, fz) => hurtPlayer(n, fx, fz),
    // (gunshots show no muzzle flash or tracer: only the sound and the hit)
    tracer: () => {},
    spark: () => {},
    shotClear: (a, b) => shotClear(a, b),
    shotSound: (x, z) =>
      sfx.enemyShot(Math.hypot(x - pos.x, z - pos.z), panOf(x, z)),
    deathSound: (x, z) =>
      sfx.npcDeath(Math.hypot(x - pos.x, z - pos.z), panOf(x, z)),
    playerVehicle: () => vehicle,
    playerDead: () => playerDead,
    flushAccs: () => flushAccs(),
    setTime: (h) => setTime(h),
    explode: (at, scale) => explode(at, scale),
    smokeOn: (mesh) => {
      try {
        return missionSmoke(mesh);
      } catch {
        return null;
      }
    }, // (null while the world is still being built)
    shake: (k) => {
      shake = Math.max(shake, k);
    },
    roofs,
    bellAt: (x, z) => sfx.bell(Math.hypot(x - pos.x, z - pos.z), panOf(x, z)),
  },
});
// the police (police.js): hooks into the player's health, the HUD and the camera
initPolice({
  shotClear: (a, b) => shotClear(a, b),
  hurtPlayer: (n, fx, fz) => hurtPlayer(n, fx, fz),
  tracer: () => {}, // (no muzzle flash or tracer, as for every gun)
  spark: () => {},
  shotSound: (x, z) =>
    sfx.enemyShot(Math.hypot(x - pos.x, z - pos.z), panOf(x, z)),
  playerDead: () => playerDead,
  bust: () => die("BUSTED"),
  water: (x, z) => inWater(x, z, terrainH(x, z)),
  blast: (at, k) => blast(at, k),
  tankAims: (x, z) => sfx.tankLock(Math.hypot(x - pos.x, z - pos.z), panOf(x, z)),
  tankFires: (x, z) => sfx.cannon(Math.hypot(x - pos.x, z - pos.z), panOf(x, z)),
  ram: (t, impact, nx, nz) => {
    if (!vehicle || !vehicle.mesh) return;
    const q = vehicle.mesh.position;
    onCrash(vehicle, { impact, x: q.x - nx * 1.2, z: q.z - nz * 1.2, dir: 1 });
    if (vehicle) vehicle.speed *= 0.75;
  },
  toast: (html, ms) => toast(html, ms),
  camDir: () => ({ x: Math.sin(yaw), z: Math.cos(yaw) }),
  // (a mission's gunfight: the police leave that to you; so's stopping a
  // thief or a getaway car — but not anything done to a cop)
  suppressed: (kind) =>
    missionHostiles().length > 0 ||
    (eventCover() && !/Cop$/.test(kind)) ||
    (raceActive() && (kind === "ram" || kind === "wreck")) || // (racing is rough)
    jobCover(kind) || // (a job on Scarlet Row: the fight, the chase)
    alleyCover(kind), // (a gunfight in a back alley: self-defence)
  // Scarlet Row at night: police on every corner — it all counts for more
  heatScale: () => (state.night && !home && scarletNear(pos.x, pos.z, 40) ? 1.6 : 1),
});
// things going on in the city (events.js): a thief, a chase, a rescue, a fire
setMarkerOverride(() => (realm ? null : eventObjective() || jobObjective() || nightObjective()));
initEvents({
  get pos() {
    return pos; // (declared further down)
  },
  vehicle: () => vehicle,
  onGround: () => onGround,
  facing: () => facing,
  realm: () => realm,
  home: () => !!home,
  // (not now: indoors, off in another world, in a fight, wanted, mid-talk…)
  busy: () =>
    !!home ||
    !!realm ||
    homeBusy ||
    playerDead ||
    wanted.stars > 0 ||
    raceActive() ||
    jobActive() ||
    missionHostiles().length > 0 ||
    inConversation() ||
    (!!vehicle &&
      ["plane", "boat", "train", "dragon", "broom", "horse"].includes(vehicle.kind)),
  camDir: () => ({ x: Math.sin(yaw), z: Math.cos(yaw) }),
  toast: (html, ms) => toast(html, ms),
  hurtPlayer: (n, fx, fz) => hurtPlayer(n, fx, fz),
  sound: (what, x, z) => {
    if (what === "start") sfx.phoneBuzz();
    else if (what === "done") sfx.bell(0, 0);
    else if (what === "pick") sfx.blip();
    else if (what === "cry") sfx.npcTalk(Math.hypot(x - pos.x, z - pos.z), panOf(x, z));
  },
});
// the city at night (nightlife.js): street races, rooftop parties, neon tags
initNight({
  get pos() {
    return pos;
  },
  vehicle: () => vehicle,
  spec: (v) => specOf(v),
  night: () => !!state.night,
  away: () => !!home || !!realm,
  eventOn: () => eventActive(),
  // why a race can't start now ("" = it can)
  busy: () =>
    wanted.stars > 0
      ? "Lose the police first"
      : eventActive() || jobActive() || missionHostiles().length > 0 || inConversation() || homeBusy
        ? "Finish what you're doing first"
        : "",
  camDir: () => ({ x: Math.sin(yaw), z: Math.cos(yaw) }),
  toast: (html, ms) => toast(html, ms),
  sound: (what) => {
    if (what === "beep") sfx.raceBeep(false);
    else if (what === "go") sfx.raceBeep(true);
    else if (what === "cp") sfx.chime(false);
    else if (what === "tag") sfx.chime(true);
    else if (what === "win" || what === "cheer") sfx.bell(0, 0);
    else if (what === "lose") sfx.blip();
  },
});
// Scarlet Row (scarlet.js): the night district's street; its clubs and
// lounges (clubs.js) you can walk into
initScarlet({
  get pos() {
    return pos;
  },
  night: () => !!state.night,
  wanted: () => wanted.stars > 0,
  away: () => !!home || !!realm,
  camDir: () => ({ x: Math.sin(yaw), z: Math.cos(yaw) }),
  toast: (html, ms) => toast(html, ms),
});
// Midtown's boxing club (boxing.js) and the illegal fights (pit.js), by way of rings.js
let bagHit = { id: null, u: 0, n: 0, h: 0, heavy: false };
initRings(
  {
    get pos() {
      return pos;
    },
    get keys() {
      return keys;
    },
    touch: TOUCH,
    wanted: () => wanted.stars > 0,
    away: () => !!home || !!realm,
    night: () => !!state.night,
    toast: (html, ms) => toast(html, ms),
    addCash: (n) => addCash(n),
    cash: () => getCash(),
    sfx,
    shake: (k) => (shake = Math.max(shake, k)),
    palms: () => (hero ? [hero.palmL, hero.palmR] : null),
    fists: () => (hero && hero.fists) || null,
    step: (x, y, z) => boxStep(x, y, z),
    // (your own punches, out of the ring: at the bags)
    punching: () => {
      const f = meleeFist();
      if (!f || !f.act || /^hit|ko|getup/.test(f.act)) {
        bagHit.id = null;
        return null;
      }
      if (f.act !== bagHit.id || f.u < bagHit.u - 0.05) bagHit.n++;
      bagHit.id = f.act;
      bagHit.u = f.u;
      bagHit.h = facing;
      bagHit.heavy = /hook|uppercut|kick|spin|knee/.test(f.act);
      return bagHit;
    },
  },
  (x, z) => !!nearestHome(x, z, terrainH(x, z)) || enterables.some((e) => Math.hypot((e.x ?? e.xf?.cx ?? 1e9) - x, (e.z ?? e.xf?.cz ?? 1e9) - z) < 14),
);
// Midtown's back alleys (alleys.js): gangs and muggers after dark
initAlleys({
  get pos() {
    return pos;
  },
  night: () => !!state.night,
  away: () => !!home || !!realm || homeBusy,
  onFoot: () => !vehicle,
  vehicle: () => vehicle,
  busy: () => wanted.stars > 0 || jobActive() || eventActive() || raceActive() || missionHostiles().length > 0 || inConversation(),
  dead: () => playerDead,
  armed: () => weapon === "gun",
  camDir: () => ({ x: Math.sin(yaw), z: Math.cos(yaw) }),
  toast: (html, ms) => toast(html, ms),
  sound: (what) => {
    if (what === "cash") sfx.bell(0, 0);
    else if (what === "start") sfx.phoneBuzz();
    else if (what === "alarm") sfx.phoneBuzz();
    else sfx.blip();
  },
  scare: (x, z, r) => scare(x, z, r),
});
// work on Scarlet Row (nightjobs.js): Roxy's jobs
initJobs({
  get pos() {
    return pos;
  },
  vehicle: () => vehicle,
  vehicleHealth: () => (vehicle ? vehicle.health ?? fullHealth(specOf(vehicle)) : null),
  onFoot: () => !vehicle,
  night: () => !!state.night,
  wanted: () => wanted.stars > 0,
  busy: () =>
    wanted.stars > 0
      ? "“Not with the cops on you. Lose them first.”"
      : eventActive() || raceActive() || missionHostiles().length > 0 || inConversation() || homeBusy
        ? "“Finish what you're doing first.”"
        : "",
  camDir: () => ({ x: Math.sin(yaw), z: Math.cos(yaw) }),
  toast: (html, ms) => toast(html, ms),
  sound: (what) => {
    if (what === "start") sfx.phoneBuzz();
    else if (what === "done") sfx.bell(0, 0);
    else sfx.blip();
  },
});
initClubs({
  toast: (html, ms) => toast(html, ms),
  cash: () => getCash(),
  addCash: (n) => addCash(n),
  sound: (what) => {
    if (what === "cheer") sfx.bell(0, 0);
    else if (what === "drink") sfx.chime(false);
    else sfx.blip();
  },
});
console.log(
  `World built in ${Math.round(performance.now() - t0)} ms — ${edges.length} roads, ${mapBuildings.length} buildings (${homes.length} homes), ${traffic.length} cars, ${peds.length} people`,
);

// ---------------------------------------------------------------- player model
const MB = BABYLON.MeshBuilder;
const skinMat = litMat("playerSkin", hex("#c08462"), 0.18);
skinMat.specularPower = 24;
// Outfit: teal hooded street jacket with burnt-orange trim, charcoal cargo
// joggers, orange high-tops on white soles, black fingerless gloves, dark
// swept-up hair and amber wraparound shades.
const jacketMat = litMat("pJacket", hex("#1d5560"), 0.12);
jacketMat.specularPower = 18;
const jacketDarkMat = litMat("pJacketDk", hex("#143c44"), 0.08);
const trimMat = litMat("pTrim", hex("#e2672b"), 0.15);
const pantsMat = litMat("pPants", hex("#2e3036"), 0.04);
const pocketMat = litMat("pPocket", hex("#24262b"), 0.04);
const shoeMat = litMat("pShoe", hex("#e2672b"), 0.2);
const soleMat = litMat("pSole", hex("#eeeae2"), 0.1);
const gloveMat = litMat("pGlove", hex("#18191c"), 0.25);
// The first-person arms (on foot, on a bike, at the wheel): the rig's own
// sleeve / cuff / glove until the character model is on, then that model's
// sleeves and hands, read off its textures (wearHero).
const fpSleeveMat = litMat("fpSleeve", jacketMat.diffuseColor.clone(), 0.12);
fpSleeveMat.specularPower = 18;
const fpCuffMat = litMat("fpCuff", trimMat.diffuseColor.clone(), 0.15);
const fpHandMat = litMat("fpHand", gloveMat.diffuseColor.clone(), 0.25);
const hairMat = litMat("pHair", hex("#1b1512"), 0.22);
hairMat.specularPower = 40;
const shadesMat = litMat("pShades", hex("#2a1a0a"), 0.9);
shadesMat.specularPower = 96;
shadesMat.emissiveColor = hex("#3a1e05"); // faint amber tint so they read at night
const player = new BABYLON.TransformNode("player", scene);
const cap = (r, h, mat, parent, x, y, z, sx = 1, sy = 1, sz = 1) => {
  const m = MB.CreateCapsule(
    "c",
    { radius: r, height: h, tessellation: 12, subdivisions: 2 },
    scene,
  );
  m.material = mat;
  m.parent = parent;
  m.position.set(x, y, z);
  m.scaling.set(sx, sy, sz);
  return m;
};
const sph = (d, mat, parent, x, y, z, sx = 1, sy = 1, sz = 1) => {
  const m = MB.CreateSphere("s", { diameter: d, segments: 12 }, scene);
  m.material = mat;
  m.parent = parent;
  m.position.set(x, y, z);
  m.scaling.set(sx, sy, sz);
  return m;
};
const pivot = (parent, x, y, z) => {
  const n = new BABYLON.TransformNode("p", scene);
  n.parent = parent;
  n.position.set(x, y, z);
  return n;
};
// stunt pivot at the waist (flips / rolls / twirls / banking spin the body round
// it); the body itself still hangs from the feet, as the normal poses expect
const stuntPivot = pivot(player, 0, 1.0, 0);
const stuntOff = pivot(stuntPivot, 0, -1.0, 0);
const body = pivot(stuntOff, 0, 0, 0);
cap(0.17, 0.34, pantsMat, body, 0, 0.98, 0, 1.3, 1, 0.95); // hips
cap(0.17, 0.42, jacketMat, body, 0, 1.2, 0, 1.15, 1, 0.85); // waist
sph(0.46, jacketMat, body, 0, 1.4, 0, 1.45, 0.75, 0.82); // chest
sph(0.4, jacketMat, body, 0, 1.3, -0.02, 1.5, 0.85, 0.7); // back
sph(0.16, jacketMat, body, -0.12, 1.52, -0.02, 1.2, 0.8, 1);
sph(0.16, jacketMat, body, 0.12, 1.52, -0.02, 1.2, 0.8, 1);
cap(0.06, 0.16, skinMat, body, 0, 1.58, 0); // neck
sph(0.24, skinMat, body, 0, 1.72, 0.01, 0.9, 1.05, 1); // head
sph(0.19, jacketMat, body, -0.31, 1.47, 0); // shoulders
sph(0.19, jacketMat, body, 0.31, 1.47, 0);
// jacket details: orange chest band, high collar, hood bunched at the back,
// dark hem and a belt showing under it
sph(0.46, trimMat, body, 0, 1.355, 0, 1.47, 0.1, 0.845);
{
  const collar = MB.CreateTorus(
    "collar",
    { diameter: 0.17, thickness: 0.06, tessellation: 18 },
    scene,
  );
  collar.material = trimMat;
  collar.parent = body;
  collar.position.set(0, 1.55, -0.005);
  collar.rotation.x = -0.12;
  const belt = MB.CreateTorus(
    "belt",
    { diameter: 0.33, thickness: 0.045, tessellation: 20 },
    scene,
  );
  belt.material = gloveMat;
  belt.parent = body;
  belt.position.set(0, 1.065, 0);
  belt.scaling.set(1.14, 1, 0.86);
}
sph(0.3, jacketDarkMat, body, 0, 1.53, -0.14, 1.15, 0.55, 0.7); // hood
cap(0.172, 0.36, jacketDarkMat, body, 0, 1.13, 0, 1.17, 0.35, 0.87); // hem
sph(0.04, trimMat, body, 0, 1.065, 0.15, 1.3, 1, 0.5); // buckle
// head: swept-up hair with a quiff, wraparound amber shades
sph(0.25, hairMat, body, 0, 1.765, -0.02, 0.96, 0.86, 1.0);
sph(0.13, hairMat, body, 0.015, 1.825, 0.06, 1.3, 0.75, 1.1);
sph(0.24, shadesMat, body, 0, 1.735, 0.014, 0.955, 0.19, 1.02);
function makeArm(side) {
  const sh = pivot(body, side * 0.33, 1.46, 0);
  sh.rotation.z = side * 0.16;
  cap(0.08, 0.34, jacketMat, sh, 0, -0.16, 0); // sleeve
  const el = pivot(sh, 0, -0.3, 0);
  el.rotation.x = -0.3;
  cap(0.066, 0.3, jacketMat, el, 0, -0.14, 0);
  const cuff = MB.CreateCylinder(
    "cuff",
    { diameter: 0.14, height: 0.05, tessellation: 14 },
    scene,
  );
  cuff.material = trimMat;
  cuff.parent = el;
  cuff.position.set(0, -0.255, 0);
  sph(0.1, gloveMat, el, 0, -0.31, 0.01); // gloved fist
  const hand = pivot(el, 0, -0.33, 0.02); // where a web leaves the wrist
  return { sh, el, hand };
}
function makeLeg(side) {
  const hip = pivot(body, side * 0.11, 0.93, 0);
  cap(0.105, 0.24, pantsMat, hip, 0, -0.07, 0);
  cap(0.1, 0.46, pantsMat, hip, 0, -0.22, 0); // thigh
  // cargo pocket on the outside of the thigh
  const pocket = MB.CreateBox(
    "pocket",
    { width: 0.045, height: 0.13, depth: 0.11 },
    scene,
  );
  pocket.material = pocketMat;
  pocket.parent = hip;
  pocket.position.set(side * 0.092, -0.27, 0);
  const knee = pivot(hip, 0, -0.45, 0);
  cap(0.08, 0.44, pantsMat, knee, 0, -0.2, 0); // shin
  // jogger cuff at the ankle
  const ankle = MB.CreateCylinder(
    "ankle",
    { diameter: 0.15, height: 0.05, tessellation: 14 },
    scene,
  );
  ankle.material = pocketMat;
  ankle.parent = knee;
  ankle.position.set(0, -0.37, 0);
  // high-top sneaker: orange upper, white sole, white toe cap
  for (const [w, h, d, y, z, mat] of [
    [0.12, 0.09, 0.25, -0.41, 0.045, shoeMat],
    [0.13, 0.035, 0.28, -0.46, 0.05, soleMat],
    [0.115, 0.05, 0.06, -0.43, 0.165, soleMat],
  ]) {
    const b = MB.CreateBox("shoe", { width: w, height: h, depth: d }, scene);
    b.material = mat;
    b.parent = knee;
    b.position.set(0, y, z);
  }
  return { hip, knee };
}
const armL = makeArm(-1),
  armR = makeArm(1);
const legL = makeLeg(-1),
  legR = makeLeg(1);
const gun = pivot(armR.el, 0, -0.33, 0.04);
// the guns (guns.js): one model each in the hand, the one you've picked shown
const handGuns = buildHandGuns(scene, gun);
// The character model (models/player.glb, see hero.js), worn over the rig
// above: the rig's joints still move it, its shapes are hidden. Null until
// it's loaded, or if there isn't one.
let hero = null;
const rigShapes = player
  .getChildMeshes(false)
  .filter((m) => !m.isDescendantOf(gun));
const heroLoading = loadHero(scene, { body, armL, armR, legL, legR }, stuntOff);
// ... and models for the people closest to you (models/npc1.glb ..., see crowd.js)
const crowdLoading = loadCrowd(scene, { peds, showParts }).catch((e) =>
  console.error("Couldn't load the NPC models:", e),
);
// ... and the Gatekeeper at Swayambhu's gate (models/villain.glb, see villain.js)
const villainLoading = loadVillain(scene, {
  toast: (html, ms) => toast(html, ms),
  pan: (x, z) => panOf(x, z),
  spark: (x, y, z, size, life) => spark(new V3(x, y, z), size, life),
  shake: (a) => (shake = Math.max(shake, a)),
}).catch((e) => console.error("Couldn't load the Gatekeeper:", e));
setPerfNote(() => [crowdStatus(), plazaCrowdStatus()].filter(Boolean).join("\n"));
const blobTex = radialTex("blob", [
  [0, "rgba(0,0,0,0.5)"],
  [0.6, "rgba(0,0,0,0.25)"],
  [1, "rgba(0,0,0,0)"],
]);
const blob = MB.CreateGround("blob", { width: 1.5, height: 1.1 }, scene);
const blobMat = new BABYLON.StandardMaterial("blobMat", scene);
blobMat.diffuseTexture = blobTex;
blobMat.useAlphaFromDiffuseTexture = true;
blobMat.disableLighting = true;
blobMat.emissiveColor = new C3(0, 0, 0);
blobMat.zOffset = -7;
blob.material = blobMat;

// ---------------------------------------------------------------- effects
const tracerT = emissiveTemplate(
  "tracer",
  MB.CreateBox("tracer", { size: 1 }, scene),
  hex("#ffe9a0"),
);
const sparkT = emissiveTemplate(
  "spark",
  MB.CreateSphere("spark", { diameter: 1, segments: 6 }, scene),
  hex("#ffb347"),
);
const flashT = emissiveTemplate(
  "flash",
  MB.CreateSphere("flash", { diameter: 1, segments: 10 }, scene),
  hex("#ff9a3c"),
);
const effects = [];
function addEffect(mesh, life, update) {
  effects.push({ mesh, t: 0, life, update });
}
function updateEffects(dt) {
  for (let i = effects.length - 1; i >= 0; i--) {
    const e = effects[i];
    e.t += dt;
    if (e.t >= e.life) {
      e.mesh.dispose();
      effects.splice(i, 1);
      continue;
    }
    if (e.update) e.update(e.t / e.life, e.mesh);
  }
}
function spark(p, size = 0.28, life = 0.12) {
  const s = sparkT.createInstance("s");
  s.position.copyFrom(p);
  addEffect(s, life, (k, m) => m.scaling.setAll(size * (1 - k * 0.7)));
}
function tracer(a, b) {
  const len = V3.Distance(a, b);
  if (len < 0.1) return;
  const t = tracerT.createInstance("t");
  t.position = V3.Center(a, b);
  t.scaling.set(0.035, 0.035, len);
  t.lookAt(b);
  addEffect(t, 0.06);
}
const smokeTex = radialTex(
  "smoke",
  [
    [0, "rgba(255,255,255,0.9)"],
    [0.5, "rgba(255,255,255,0.35)"],
    [1, "rgba(255,255,255,0)"],
  ],
  64,
);
function smoke(pos, seconds) {
  const ps = new BABYLON.ParticleSystem("smoke", 180, scene);
  ps.particleTexture = smokeTex;
  ps.emitter = pos.clone();
  ps.minEmitBox = new V3(-0.8, 0.5, -0.8);
  ps.maxEmitBox = new V3(0.8, 1.2, 0.8);
  ps.color1 = new BABYLON.Color4(0.22, 0.2, 0.19, 0.55);
  ps.color2 = new BABYLON.Color4(0.08, 0.08, 0.08, 0.5);
  ps.colorDead = new BABYLON.Color4(0, 0, 0, 0);
  ps.minSize = 1.2;
  ps.maxSize = 3.2;
  ps.minLifeTime = 2.5;
  ps.maxLifeTime = 4.5;
  ps.emitRate = 22;
  ps.direction1 = new V3(-0.6, 3.5, -0.6);
  ps.direction2 = new V3(0.6, 5, 0.6);
  ps.minEmitPower = 0.6;
  ps.maxEmitPower = 1.2;
  ps.gravity = new V3(0.4, 0.3, 0.2);
  ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
  ps.start();
  setTimeout(() => ps.stop(), seconds * 1000);
  setTimeout(() => ps.dispose(), (seconds + 6) * 1000);
  const fire = new BABYLON.ParticleSystem("fire", 120, scene);
  fire.particleTexture = smokeTex;
  fire.emitter = pos.clone();
  fire.minEmitBox = new V3(-0.7, 0.3, -0.9);
  fire.maxEmitBox = new V3(0.7, 0.9, 0.9);
  fire.color1 = new BABYLON.Color4(1, 0.6, 0.15, 0.9);
  fire.color2 = new BABYLON.Color4(1, 0.3, 0.05, 0.8);
  fire.colorDead = new BABYLON.Color4(0.2, 0.05, 0, 0);
  fire.minSize = 0.5;
  fire.maxSize = 1.3;
  fire.minLifeTime = 0.3;
  fire.maxLifeTime = 0.8;
  fire.emitRate = 60;
  fire.direction1 = new V3(-0.3, 2, -0.3);
  fire.direction2 = new V3(0.3, 3.5, 0.3);
  fire.blendMode = BABYLON.ParticleSystem.BLENDMODE_ADD;
  fire.start();
  setTimeout(() => fire.stop(), seconds * 600);
  setTimeout(() => fire.dispose(), seconds * 600 + 2000);
}

// ---------------------------------------------------------------- night mode
const starTex = canvasTex(
  "stars",
  2048,
  (ctx, W, H) => {
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, "#02040a");
    g.addColorStop(0.45, "#0a1226");
    g.addColorStop(0.5, "#0d1830");
    g.addColorStop(1, "#02040a");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 2600; i++) {
      ctx.fillStyle = `rgba(255,255,${rr(220, 255) | 0},${rr(0.25, 1)})`;
      const s = rand() < 0.04 ? 2.2 : rr(0.8, 1.5);
      ctx.fillRect(rand() * W, rand() * H * 0.48, s, s);
    }
  },
  true,
  1024,
);
const skyDome = MB.CreateSphere(
  "sky",
  { diameter: 6300, segments: 16, sideOrientation: BABYLON.Mesh.BACKSIDE }, // (the far Himalayan skyline sits inside it)
  scene,
);
const skyMat = new BABYLON.StandardMaterial("skyM", scene);
skyMat.disableLighting = true;
skyMat.emissiveTexture = starTex;
skyMat.fogEnabled = false;
skyMat.backFaceCulling = false;
skyDome.material = skyMat;
skyDome.infiniteDistance = true;
skyDome.setEnabled(false);
const moonTex = radialTex("moon", [
  [0, "rgba(255,252,235,1)"],
  [0.42, "rgba(245,240,220,1)"],
  [0.48, "rgba(200,210,240,0.35)"],
  [1, "rgba(160,180,230,0)"],
]);
const moon = MB.CreatePlane("moon", { size: 120 }, scene);
const moonMat = new BABYLON.StandardMaterial("moonM", scene);
moonMat.disableLighting = true;
moonMat.emissiveTexture = moonTex;
moonMat.opacityTexture = moonTex;
moonMat.fogEnabled = false;
moon.material = moonMat;
moon.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
moon.infiniteDistance = true;
moon.position.set(-700, 520, 650);
moon.setEnabled(false);

// ---------------------------------------------------------------- sun disc + clouds
// The daytime sky is the clear colour; on it sit a sun (a glowing billboard
// where the sun light comes from) and a ring of soft clouds drifting slowly
// round the horizon. Both are "infinitely far" (they move with the camera),
// unfogged, and tinted by the time of day: white at noon, gold at sunrise /
// sunset, dim blue-grey at night.
const sunTex = radialTex(
  "sunDisc",
  [
    [0, "rgba(255,255,248,1)"],
    [0.1, "rgba(255,250,225,1)"],
    [0.14, "rgba(255,236,170,0.75)"],
    [0.3, "rgba(255,214,140,0.22)"],
    [0.6, "rgba(255,200,130,0.06)"],
    [1, "rgba(255,200,130,0)"],
  ],
  256,
);
const sunDisc = MB.CreatePlane("sunDisc", { size: 260 }, scene);
const sunDiscMat = new BABYLON.StandardMaterial("sunDiscM", scene);
sunDiscMat.disableLighting = true;
sunDiscMat.emissiveTexture = sunTex;
sunDiscMat.opacityTexture = sunTex;
sunDiscMat.fogEnabled = false;
sunDiscMat.disableDepthWrite = true;
sunDiscMat.backFaceCulling = false;
sunDisc.material = sunDiscMat;
sunDisc.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
sunDisc.infiniteDistance = true;
sunDisc.isPickable = false;
// cloud textures: puffs of soft overlapping blobs, flat-ish underneath and a
// touch greyer there
function cloudTex(name, seed) {
  let s = seed;
  const R = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const t = canvasTex(
    name,
    256,
    (ctx, W, H) => {
      ctx.clearRect(0, 0, W, H);
      const n = 11 + Math.floor(R() * 6);
      for (let i = 0; i < n; i++) {
        const x = W * (0.18 + R() * 0.64),
          y = H * (0.42 + R() * 0.3),
          r = H * (0.17 + R() * 0.2);
        const g = ctx.createRadialGradient(x, y - r * 0.25, 0, x, y, r);
        g.addColorStop(0, "rgba(255,255,255,0.95)");
        g.addColorStop(0.55, "rgba(246,248,252,0.75)");
        g.addColorStop(1, "rgba(228,233,242,0)");
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fill();
      }
      // a soft grey underside
      ctx.globalCompositeOperation = "source-atop";
      const u = ctx.createLinearGradient(0, H * 0.45, 0, H);
      u.addColorStop(0, "rgba(180,188,204,0)");
      u.addColorStop(1, "rgba(170,178,196,0.6)");
      ctx.fillStyle = u;
      ctx.fillRect(0, 0, W, H);
      ctx.globalCompositeOperation = "source-over";
    },
    false,
    128,
  );
  t.hasAlpha = true;
  t.wrapU = t.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
  return t;
}
const cloudMats = [11, 47, 83].map((seed, i) => {
  const tex = cloudTex("cloud" + i, seed);
  const m = new BABYLON.StandardMaterial("cloudM" + i, scene);
  m.disableLighting = true;
  m.emissiveTexture = tex;
  m.opacityTexture = tex;
  m.fogEnabled = false;
  m.disableDepthWrite = true;
  m.backFaceCulling = false;
  return m;
});
const clouds = [];
for (let i = 0; i < 16; i++) {
  const w = rr(300, 560);
  const c = MB.CreatePlane("cloud", { width: w, height: w * 0.5 }, scene);
  c.material = cloudMats[i % cloudMats.length];
  c.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
  c.infiniteDistance = true;
  c.isPickable = false;
  clouds.push({
    m: c,
    a: (i / 16) * Math.PI * 2 + rr(-0.15, 0.15),
    d: rr(1000, 1180),
    y: rr(150, 380),
    sp: rr(0.6, 1.4),
  });
}
// (MEDIUM, HIGH: a real sky with clouds of its own, in place of the disc and the puffs)
const cloudSky = buildSky();
let cloudDrift = 0;
function updateSky(dt) {
  cloudDrift += dt * 0.0035; // a slow drift round the sky
  for (const c of clouds) {
    if (c.m.isEnabled() !== (!realm && !cloudSky)) c.m.setEnabled(!realm && !cloudSky); // (the range and the isles have their own clouds)
    const a = c.a + cloudDrift * c.sp;
    c.m.position.set(Math.cos(a) * c.d, c.y, Math.sin(a) * c.d);
  }
}
updateSky(0);
// called from applyTimeOfDay: f = 0 night … 1 day, warmth = golden hour, elev = sun height
function tintSky(f, warmth, elev) {
  const d = sun.direction;
  const far = realm ? 8 : 1; // up in the range the peaks are kilometres off: the sky sits beyond them
  sunDisc.position.set(-d.x * 1050 * far, -d.y * 1050 * far, -d.z * 1050 * far);
  sunDisc.scaling.setAll(far);
  const sv = smooth(-0.04, 0.12, elev);
  sunDisc.setEnabled(sv > 0.01 && !(cloudSky && !realm));
  sunDiscMat.alpha = sv;
  sunTex.level = 1;
  sunDiscMat.emissiveColor = lerpC(
    new C3(0, 0, 0),
    new C3(0.25, 0.1, 0.0),
    warmth,
  );
  // clouds: bright by day, gold-edged at dusk, dim at night
  const lvl = 0.14 + 0.86 * f;
  const tint = lerpC(
    new C3(0.02, 0.03, 0.06),
    new C3(0.32, 0.13, 0.03),
    warmth * (0.4 + 0.6 * f),
  );
  for (const m of cloudMats) {
    m.emissiveTexture.level = lvl * (1 - 0.25 * warmth);
    m.emissiveColor = tint;
    m.alpha = 0.55 + 0.4 * f;
  }
}
const beamTex = canvasTex(
  "beam",
  256,
  (ctx, S) => {
    ctx.clearRect(0, 0, S, S);
    const g = ctx.createLinearGradient(0, S, 0, 0);
    g.addColorStop(0, "rgba(255,245,215,0.75)");
    g.addColorStop(1, "rgba(255,245,215,0)");
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(S * 0.38, S);
    ctx.lineTo(S * 0.62, S);
    ctx.lineTo(S, 0);
    ctx.lineTo(0, 0);
    ctx.closePath();
    ctx.fill();
  },
  false,
);
beamTex.hasAlpha = true;
beamTex.wrapU = beamTex.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
const beamMat = new BABYLON.StandardMaterial("beamM", scene);
beamMat.disableLighting = true;
beamMat.emissiveTexture = beamTex;
beamMat.opacityTexture = beamTex;
beamMat.alphaMode = BABYLON.Engine.ALPHA_ADD;
beamMat.backFaceCulling = false;
beamMat.zOffset = -6;
const beam = MB.CreateGround("beam", { width: 9, height: 16 }, scene);
beam.material = beamMat;
beam.setEnabled(false);

// ---------------------------------------------------------------- day / night cycle
// Time of day (hours, 0–24) advances continuously; every light, sky colour,
// lit window, street lamp and interior is blended from it. A full day takes
// DAY_LENGTH real seconds.
const DAY_LENGTH = 720; // 12 real minutes per game day
let tod = 9.5; // start mid-morning
const SUNSET = hex("#f4925a"),
  DUSK_LIGHT = hex("#ffbe8a");
// (MEDIUM, HIGH) the haze at the horizon, the sky overhead, and the light's tints
const HAZE = hex("#b9cedf"), DAY_TOP = hex("#2f67ad"), DUSK_TOP = hex("#4d6391"), NIGHT_TOP = hex("#05080f"),
  SKY_TINT = hex("#e2eeff"), BOUNCE = hex("#f2ebe0"), SUN_TINT = hex("#fff3e0");
const NIGHT_HEMI = hex("#8fa3d6"),
  NIGHT_GROUND = hex("#1c2233"),
  DAY_GROUND = new C3(0.5, 0.5, 0.53);
const NIGHT_IN = new C3(0.5, 0.47, 0.4),
  WARM = new C3(0.55, 0.5, 0.42);
for (const m of interiorMats)
  m.__nightEm = m.diffuseTexture ? WARM.clone() : m.diffuseColor.multiply(WARM);
for (const f of facadeList) {
  f.mat.emissiveTexture = f.nightTex;
  f.nightTex.level = 0;
}
for (const b of bulbMats) {
  b.dayC = hex(b.day);
  b.nightC = hex(b.night);
}
const poolTex = scene.getMaterialByName("poolM").emissiveTexture;
skyMat.alpha = 0;
moonMat.alpha = 0;
const lerpC = (a, b, t) => C3.Lerp(a, b, clamp(t, 0, 1));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
let lampsOn = null,
  innerNight = null;

function applyTimeOfDay() {
  // sun travels east (+x) → overhead → west between 06:00 and 18:00
  const ang = ((tod - 6) / 12) * Math.PI;
  const elev = Math.sin(ang);
  const f = smooth(-0.24, 0.2, elev); // 0 night … 1 full day (long twilight)
  const warmth = clamp(1 - Math.abs(elev - 0.02) / 0.24, 0, 1); // golden hour around sunrise/sunset
  state.night = f < 0.45;

  let sky = lerpC(NIGHT_SKY, SKY, f);
  const rich = RICH && !realm && !!cloudSky; // (MEDIUM, HIGH: a real sky: sky.js)
  if (rich) sky = lerpC(sky, HAZE, 0.5 * f);
  sky = lerpC(sky, SUNSET, warmth * (rich ? 0.55 : 0.75) * (0.35 + 0.65 * f));
  scene.clearColor = new BABYLON.Color4(sky.r, sky.g, sky.b, 1);
  scene.fogColor = sky;
  setUnderSky(sky); // (what shows through the surface from under the water)
  // (state.viewK < 1: perf.js has pulled the view in to hold the frame rate)
  const vk = state.viewK ?? 1;
  // (a little haze by day with the picture effects on: the air begins to show
  // nearer to you. Nights stay clear.)
  scene.fogStart = (90 + (postOn() ? 50 : 230) * f) * vk;
  scene.fogEnd = (700 + 700 * f) * vk;

  hemi.intensity = 0.3 + 0.48 * f;
  hemi.diffuse = lerpC(
    lerpC(NIGHT_HEMI, new C3(1, 1, 1), f),
    DUSK_LIGHT,
    Math.max(0, warmth) * 0.5,
  );
  hemi.groundColor = lerpC(NIGHT_GROUND, DAY_GROUND, f);
  const sx = Math.cos(ang),
    sy = Math.max(0.05, elev);
  sun.direction = new V3(-sx, -sy, -0.35).normalize();
  sun.intensity = 0.5 * smooth(0, 0.25, elev) + 0.06;
  sun.diffuse = lerpC(new C3(1, 1, 1), DUSK_LIGHT, Math.max(0, warmth));
  skyLook.day = f;
  skyLook.sunset = warmth;
  skyLook.top = rich ? lerpC(lerpC(NIGHT_TOP, DAY_TOP, f), DUSK_TOP, warmth * 0.6 * f) : null;
  dayLight.as = hemi.intensity;
  if (rich) {
    // the sun gives more of the light and the sky less (and bluer): shaded
    // sides and shadows are properly darker than what's in the sun
    hemi.intensity -= 0.13 * f;
    sun.intensity += 0.34 * smooth(0, 0.25, elev);
    hemi.diffuse = hemi.diffuse.multiply(lerpC(C3.White(), SKY_TINT, f));
    hemi.groundColor = hemi.groundColor.multiply(lerpC(C3.White(), BOUNCE, f));
    sun.diffuse = sun.diffuse.multiply(SUN_TINT);
  }
  dayLight.set = hemi.intensity;
  showSky(rich);
  if (RICH) scene.fogDensity = rich ? 1 : 0.1; // (gfx.js)

  for (const fm of flatMats) {
    const k = fm.k + (1 - fm.k) * f;
    if (fm.tex) fm.tex.level = k;
    else fm.m.emissiveColor = fm.day.scale(k);
  }
  const lit = 1 - smooth(0.3, 0.8, f); // windows / lamps switch on at dusk
  for (const fc of facadeList) {
    fc.nightTex.level = lit;
    if (fc.imat) fc.imat.emissiveColor = lerpC(fc.imat.__dayEm, NIGHT_IN, lit);
  }
  if (innerNight !== lit > 0.5) {
    innerNight = lit > 0.5;
    for (const fc of facadeList)
      if (fc.imat) fc.imat.diffuseTexture = innerNight ? fc.itexN : fc.itex;
  }
  for (const m of interiorMats)
    m.emissiveColor = lerpC(m.__dayEm, m.__nightEm, lit);
  for (const b of bulbMats) b.m.emissiveColor = lerpC(b.dayC, b.nightC, lit);
  poolTex.level = lit;
  if (lampsOn !== lit > 0.02) {
    lampsOn = lit > 0.02;
    for (const p of lampPools) p.isVisible = lampsOn;
  }

  skyMat.alpha = 1 - smooth(0.0, 0.6, f);
  skyDome.setEnabled(skyMat.alpha > 0.01);
  moonMat.alpha = skyMat.alpha;
  moon.setEnabled(skyMat.alpha > 0.01);
  {
    const far = realm ? 8 : 1;
    moon.position.set(
      -sx * 800 * far,
      Math.max(120, -elev * 700 + 250) * far,
      450 * far,
    ); // rises opposite the sun
    moon.scaling.setAll(far);
    skyDome.scaling.setAll(realm ? 2.8 : 1);
  }
  tintSky(f, warmth, elev);
  tintBackdrop(f, warmth);
  if (realm === "him") himAtmosphere(f, warmth);
  else if (realm === "isle") isleAtmosphere(f, warmth, elev);
  glow.intensity = 0.42 + 0.55 * lit;
  // bloom only once it's getting dark (lamps / windows / headlights matter);
  // in full daylight it was the biggest GPU cost for very little to see
  // (not out in the city: the glow pass knows nothing of the buildings, so lamps
  // and neon behind them showed through as pale blobs hanging in the air)
  glow.isEnabled = lit > 0.02 && !!(home || realm);
  if (inClub()) clubLight(); // (inside a club: its own light, not the sky's)
  if (home && home.boxing) boxingLight();
  setSewerSky(f); // (what comes down through the grates)
  if (home && home.sewer) sewerLight();
  document.body.classList.toggle("night", state.night);

  const hh = Math.floor(tod),
    mm = Math.floor((tod - hh) * 60);
  const ct = `${state.night ? "☾" : "☀"} ${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
  // (only touch the DOM when the minute changes: rewriting it every 0.15 s
  // re-laid-out the HUD for nothing)
  if (clockEl.__t !== ct) {
    clockEl.__t = ct;
    clockEl.textContent = ct;
  }
}
const clockEl = document.getElementById("clock");
let todTimer = 0;
function updateTimeOfDay(dt) {
  tod = (tod + (dt * 24) / DAY_LENGTH) % 24;
  todTimer -= dt;
  if (todTimer <= 0) {
    todTimer = 0.15;
    applyTimeOfDay();
  }
}
// N jumps ahead to the next night or morning.
function skipTime() {
  tod = state.night ? 7.0 : 20.5;
  applyTimeOfDay();
}
function setTime(h) {
  tod = ((h % 24) + 24) % 24;
  applyTimeOfDay();
}

// ---------------------------------------------------------------- input
const controlsEl = document.getElementById("controls");
// The controls panel (Tab) lights up the card for what you're doing now.
function markControls() {
  const now = vehicle ? (vehicle.kind === "plane" ? "fly" : "drive") : weapon;
  if (controlsEl.dataset.now !== now) controlsEl.dataset.now = now;
}
const keys = {};
let meleeQueued = false,
  counterQueued = false,
  reloadQueued = false,
  fistRight = false; // right mouse held with fists out (block)
let interactQueued = false,
  swingQueued = false,
  zipQueued = false;
window.addEventListener("keydown", (e) => {
  sfx.unlock(); // browsers only allow audio after a key / click
  if (e.code === "KeyK" && !e.repeat) {
    toast(
      sfx.toggleMute()
        ? "SOUND OFF<small>K to turn it back on</small>"
        : "SOUND ON<small>K to mute</small>",
    );
    return;
  }
  if (e.code === "Tab") {
    e.preventDefault();
    if (!e.repeat) {
      markControls();
      controlsEl.classList.toggle("show"); // (held down, it used to flicker open and shut)
    }
    return;
  }
  if (e.code === "Escape" && !e.repeat) {
    // (what's open closes first: the controls, the map, a conversation)
    if (controlsEl.classList.contains("show")) controlsEl.classList.remove("show");
    else if (!bigMapOpen && !inConversation()) return pause();
  }
  // F3: frame-rate / performance overlay
  if (e.code === "F3") {
    e.preventDefault();
    if (!e.repeat) togglePerfOverlay();
    return;
  }
  // F2: soft shadows (high / low / off)
  if (e.code === "F2") {
    e.preventDefault();
    if (!e.repeat) toast(cycleShadows(), 2000);
    return;
  }
  // F6: picture effects: occlusion, bloom, tone mapping (high / low / off)
  if (e.code === "F6") {
    e.preventDefault();
    if (!e.repeat) toast(cyclePost(), 2000);
    return;
  }
  // F4: how many people get Mixamo models (off / 10 / 20 / 30), to compare with F3
  if (e.code === "F4" && !e.altKey) {
    e.preventDefault();
    if (!e.repeat) toast(cycleCrowd(), 2600);
    return;
  }
  if (e.code === "Space" && !bigMapOpen) e.preventDefault(); // (on the map it presses buttons)
  if (boxLive() && !homeBusy) {
    // up in the ring (boxing.js): the keys are the fight's
    if (!boxKey(e.code, e.repeat) || e.code === "KeyR") keys[e.code] = true;
    return;
  }
  // in a fist fight Space dodges (flip / cartwheel) instead of jumping
  if (e.code === "Space" && !e.repeat && !bigMapOpen && meleeWantsDodge()) {
    meleeDodge();
    return;
  }
  // Full map (M) — while it is open the game ignores movement keys.
  if (e.code === "KeyM" && !e.repeat) {
    if (home && home.sewer && !bigMapOpen) toast("No map down here<small>Find your own way — listen for the street through the grates</small>", 2200);
    else toggleBigMap();
    return;
  }
  if (bigMapOpen) {
    if (e.code === "Escape") toggleBigMap(false);
    else bigMapKey(e);
    return;
  }
  keys[e.code] = true;
  if (e.repeat) return;
  if (e.code === "KeyE" || e.code === "Enter") interactQueued = true;
  if (e.code === "KeyQ") meleeQueued = true;
  if (e.code === "KeyF") toggleWeapon();
  if (e.code === "KeyN") skipTime();
  if (e.code === "KeyV") toggleFirstPerson();
  if (e.code === "KeyG" && weapon === "gun" && !vehicle) nextGun();
  // 1–5: that gun (unless the number is an answer to someone)
  const slot = /^Digit([1-5])$/.exec(e.code);
  if (slot && !vehicle && !swordFight && !inConversation() && getComputedStyle(document.getElementById("missionChoice")).display === "none") {
    if (weapon !== "gun") setWeapon("gun");
    pickGun(GUN_ORDER[slot[1] - 1]);
  }
  // counter (or block while held); with a gun out, reload
  if (e.code === "KeyR") (weapon === "gun" && !vehicle ? (reloadQueued = true) : (counterQueued = true));
  // out in the Stormholm Isles: call up (or clear) a storm
  if (e.code === "KeyO") {
    if (realm !== "isle")
      toast("ONLY IN THE ISLES<small>Sail or fly off the west, south or east coast, into the sea mist</small>", 2200);
    else
      toast(
        toggleIsleStorm()
          ? "A STORM IS COMING<small>Rain, lightning, high seas — <kbd>O</kbd> to let it pass</small>"
          : "THE STORM PASSES<small><kbd>O</kbd> to bring it back</small>",
        2600,
      );
  }
});
window.addEventListener("keyup", (e) => {
  keys[e.code] = false;
  if (e.code === "KeyR") meleeBlock(!!(fistRight && handToHand()));
});
function letGoKeys() {
  for (const k in keys) keys[k] = false;
  fistRight = false;
  meleeBlock(false);
  firing = false;
  aiming = false;
  webHeld = false;
  zipHeld = false;
}
window.addEventListener("blur", letGoKeys);

let yaw = 0,
  pitch = 0.12,
  camDist = 6;
let firing = false,
  aiming = false,
  lastMouseAt = 0;
// Left click uses the selected tool: "gun" (shoot, right click aims) or
// "web" (press = shoot a web line, hold = swing, release = let go; right
// click = web zip), "fists" or "sword" (strike; right click counters /
// blocks). F toggles. (The sword needs its clips in player.glb.)
let weapon = "fists", // (what you start with)
  webHeld = false,
  zipHeld = false;
// Which gun "gun" is (guns.js: G for the next one, remembered between visits),
// what's left in each one's magazine, and the reload under way (seconds left).
const GUN_STORE = "gun";
let gunId = "pistol";
try {
  const g = localStorage.getItem(GUN_STORE);
  if (GUNS[g]) gunId = g;
} catch (e) {}
const GUN = () => GUNS[gunId];
const ammo = {};
for (const id of GUN_ORDER) ammo[id] = GUNS[id].mag;
let reloadT = 0,
  reloadLen = 1, // (the reload under way: how long in all, and which of its sounds are done)
  reloadCue = 0,
  reloadHeld = false; // (the trigger held since before it started)
let drawT = 0; // a gun just taken out: seconds till it's up
let vmGuns = null; // (the first-person models: built with the view model, below)
// Down the sights: seen from the eyes, whichever view you're in (the third
// person camera moves in to them, and back out when you let go).
const sighted = () => weapon === "gun" && aiming && !vehicle && !swimming;
// ... the sniper rifle: looking down its scope
const scoped = () => sighted() && !!GUN().scope;
let adsT = 0, // how far the sights have come up (0 … 1, at a steady rate)
  ads = 0; // ... eased
function showGun() {
  for (const id of GUN_ORDER) handGuns.mesh[id].setEnabled(id === gunId);
  if (vmGuns) for (const id of GUN_ORDER) vmGuns.mesh[id].setEnabled(id === gunId);
}
function nextGun(step = 1) {
  if (weapon !== "gun") return setWeapon("gun");
  const n = GUN_ORDER.length;
  pickGun(GUN_ORDER[(GUN_ORDER.indexOf(gunId) + step + n) % n]);
}
function pickGun(id) {
  if (id === gunId) return;
  gunId = id;
  try {
    localStorage.setItem(GUN_STORE, gunId);
  } catch (e) {}
  reloadT = 0;
  firing = false;
  drawT = 0.32;
  adsT = 0;
  gunRaise = 0;
  shotCooldown = Math.max(shotCooldown, 0.28);
  resetRecoil();
  showGun();
  sfx.reload(2);
  const g = GUN();
  toast(`${g.name.toUpperCase()}<small>${g.desc}${TOUCH ? "" : " · <kbd>1</kbd>–<kbd>5</kbd> or <kbd>G</kbd> to change"}</small>`, 1600);
}
function startReload() {
  const g = GUN();
  if (weapon !== "gun" || reloadT > 0 || ammo[gunId] >= g.mag) return;
  // (a shotgun: shell by shell, with a moment first to tip it over)
  reloadLen = reloadT = g.shell ? g.shell + 0.25 : g.reload;
  reloadCue = 0;
  reloadHeld = firing;
}
function updateReload(dt) {
  drawT = Math.max(0, drawT - dt);
  if (!firing) reloadHeld = false;
  if (weapon !== "gun") return;
  const g = GUN();
  if (reloadT <= 0) {
    // (run dry and the trigger let go: it reloads by itself)
    if (ammo[gunId] <= 0 && !firing && shotCooldown <= 0 && drawT <= 0) startReload();
    return;
  }
  reloadT -= dt;
  if (g.shell) {
    if (reloadT > 0) return;
    ammo[gunId]++;
    sfx.reload(3);
    if (ammo[gunId] < g.mag) reloadLen = reloadT = g.shell;
    else {
      reloadT = 0;
      shotCooldown = Math.max(shotCooldown, 0.3);
      sfx.reload(2);
    }
    return;
  }
  // the magazine out, the new one in, the bolt racked: heard as the hands do it
  const k = 1 - reloadT / reloadLen;
  while (reloadCue < 3 && k >= RELOAD_CUES[reloadCue]) sfx.reload(reloadCue++);
  if (reloadT <= 0) {
    reloadT = 0;
    ammo[gunId] = g.mag;
  }
}
const RELOAD_CUES = [0.14, 0.56, 0.8];
const handToHand = () => weapon === "fists" || weapon === "sword";
const swordReady = () => !!(hero && hero.sword);
// (on a touch screen there's no mouse to capture: the game is always "locked",
// and touch.js looks round, shoots and aims through initTouch, below)
const locked = () => TOUCH || document.pointerLockElement === canvas;
// Pointer events (Babylon's preventDefault on pointerdown suppresses mouse
// events). Buttons come from the bitmask so left+right together works.
// The click that captures the mouse must not also shoot / fire a web: its
// buttons are ignored until they've been released.
let swallowClick = false,
  fistLeft = false,
  mouseLeft = false; // (held: on the dragon, it breathes fire)
const syncButtons = (e) => {
  if (!locked() || TOUCH) return;
  if (swallowClick) {
    if (e.buttons === 0) swallowClick = false;
    return;
  }
  const left = (e.buttons & 1) !== 0;
  mouseLeft = left;
  if (boxLive()) {
    fistLeft = left;
    fistRight = false;
    boxButtons(left, (e.buttons & 2) !== 0);
    return;
  }
  if (mounted()) {
    // (the vehicle's own guns: updateMounted)
    firing = aiming = webHeld = zipHeld = fistLeft = fistRight = false;
    return;
  }
  if (handToHand()) {
    // left: strike · right: counter (press) / block (hold)
    if (left && !fistLeft) meleeQueued = true;
    fistLeft = left;
    const right = (e.buttons & 2) !== 0;
    if (right && !fistRight) counterQueued = true;
    fistRight = right;
    meleeBlock(right || !!keys.KeyR);
    firing = aiming = false;
    webHeld = zipHeld = false;
  } else if (weapon === "gun") {
    firing = left;
    aiming = (e.buttons & 2) !== 0;
  } else {
    if (left && !webHeld) swingQueued = true; // fresh press → fire a web
    webHeld = left;
    const right = (e.buttons & 2) !== 0;
    if (right && !zipHeld) zipQueued = true; // fresh right press → web zip
    zipHeld = right;
    firing = false;
    aiming = false;
  }
};
function toggleWeapon() {
  // (squared up to the Gatekeeper it's the sword, until the fight is over)
  if (swordFight) {
    toast("SWORD ONLY<small>while you're fighting the Gatekeeper</small>", 1400);
    return;
  }
  setWeapon(
    weapon === "gun"
      ? "web"
      : weapon === "web"
        ? "fists"
        : weapon === "fists" && swordReady()
          ? "sword"
          : "gun",
  );
}
// The Gatekeeper fights sword to sword: the sword comes out when she engages
// you, and whatever you had goes back in your hand when it's over.
let swordFight = false,
  weaponBefore = null;
function checkSwordFight() {
  const on = swordReady() && !vehicle && !home && !realm && villainFighting();
  if (on === swordFight) return;
  swordFight = on;
  if (on) {
    weaponBefore = weapon;
    if (weapon !== "sword") {
      setWeapon("sword");
      toast("SWORD DRAWN<small>the Gatekeeper fights blade to blade</small>", 1800);
    }
  } else if (weaponBefore && weaponBefore !== "sword" && weapon === "sword") {
    setWeapon(weaponBefore);
    weaponBefore = null;
  }
}
function setWeapon(w) {
  weapon = w;
  fistLeft = fistRight = false;
  meleeBlock(false);
  firing = false;
  aiming = false;
  webHeld = false;
  zipHeld = false; // a swing in progress lets go
  reloadT = adsT = ads = gunRaise = 0;
  resetRecoil();
  if (!vehicle) gun.setEnabled(weapon === "gun");
}
const weaponLabel = () =>
  weapon === "gun"
    ? `${GUN().name} <b class="ammo${ammo[gunId] <= GUN().mag * 0.25 ? " low" : ""}">${reloadT > 0 && !GUN().shell ? "reloading" : `${ammo[gunId]} / ${GUN().mag}`}</b> <small><kbd>1</kbd>–<kbd>5</kbd> guns · <kbd>R</kbd> reload · <kbd>F</kbd> switch</small>`
    : weapon === "web"
      ? "Web shooter <small><kbd>F</kbd> switch</small>"
      : weapon === "sword"
        ? "Sword <small><kbd>F</kbd> switch</small>"
        : "Fists <small><kbd>F</kbd> switch</small>";
gun.setEnabled(weapon === "gun");
showGun();
canvas.addEventListener("pointerdown", (e) => {
  if (TOUCH) return;
  if (!locked()) {
    swallowClick = true;
    firing = false;
    aiming = false;
    webHeld = false;
    zipHeld = false;
    const p = canvas.requestPointerLock && canvas.requestPointerLock();
    if (p && p.catch) p.catch(() => {});
    return;
  }
  syncButtons(e);
});
window.addEventListener("pointerup", syncButtons);
canvas.addEventListener("contextmenu", (e) => e.preventDefault());
document.addEventListener("pointerlockchange", () => {
  document.getElementById("clickToPlay").style.display = locked()
    ? "none"
    : "block";
  if (!locked()) {
    mouseLeft = false;
    firing = false;
    aiming = false;
    webHeld = false;
    zipHeld = false;
    fistLeft = fistRight = false;
    meleeBlock(!!keys.KeyR);
  }
});
document.addEventListener("pointermove", (e) => {
  if (!locked() || TOUCH) return;
  syncButtons(e);
  // (aimed, slower: and slower still the further a gun zooms in)
  const sens = aiming ? 0.0025 + (0.0013 * Math.min(1, GUN().aimFov / 0.62) ** 0.7 - 0.0025) * ads : 0.0025;
  yaw += e.movementX * sens;
  pitch = clamp(pitch + e.movementY * sens * 0.8, -1.45, 1.25); // -1.45 ≈ looking almost straight up
  absorbRecoil(e.movementX * sens, e.movementY * sens * 0.8);
  if (Math.abs(e.movementX) > 1) lastMouseAt = performance.now();
  if (Math.abs(e.movementY) > 1) lastMouseYAt = performance.now();
});
let lastMouseYAt = 0,
  wheelAt = 0;
canvas.addEventListener(
  "wheel",
  (e) => {
    // (from the eyes there's no distance to change: the wheel goes through the guns)
    if (firstPerson && weapon === "gun" && !vehicle && locked()) {
      const now = performance.now();
      if (now - wheelAt > 140 && e.deltaY) {
        wheelAt = now;
        nextGun(Math.sign(e.deltaY));
      }
    } else camDist = clamp(camDist + Math.sign(e.deltaY) * 0.8, 2, 18);
    e.preventDefault();
  },
  { passive: false },
);
if (TOUCH) document.getElementById("clickToPlay").style.display = "none";
// Touch: a finger dragged on the right of the screen looks round (as the
// mouse does), the big button is the left mouse button, the one by it the
// right (a toggle for the gun's sights: a thumb can't hold it and drag too).
const boxThumbs = { l: false, r: false };
initTouch({
  look(dx, dy) {
    const k = (aiming ? 1.6 * Math.min(1, GUN().aimFov / 0.62) ** 0.7 : 3.4) / Math.max(innerWidth, 1);
    yaw += dx * k;
    pitch = clamp(pitch + dy * k * 0.8, -1.45, 1.25);
    absorbRecoil(dx * k, dy * k * 0.8);
    const now = performance.now();
    if (Math.abs(dx) > 0.5) lastMouseAt = now;
    if (Math.abs(dy) > 0.5) lastMouseYAt = now;
  },
  fire(on) {
    mouseLeft = on;
    if (boxLive()) return void boxButtons((boxThumbs.l = on), boxThumbs.r);
    if (vehicle) return;
    if (handToHand()) {
      if (on && !fistLeft) meleeQueued = true;
      fistLeft = on;
    } else if (weapon === "gun") firing = on;
    else {
      if (on && !webHeld) swingQueued = true;
      webHeld = on;
    }
  },
  alt(on) {
    if (boxLive()) return void boxButtons(boxThumbs.l, (boxThumbs.r = on));
    if (vehicle) return;
    if (handToHand()) {
      if (on && !fistRight) counterQueued = true;
      fistRight = on;
      meleeBlock(on || !!keys.KeyR);
    } else if (weapon === "gun") {
      if (on) aiming = !aiming;
    } else {
      if (on && !zipHeld) zipQueued = true;
      zipHeld = on;
    }
  },
  // the phone's steering wheel: how far it's turned (−1 … 1), or null when it's
  // not out; the cars read it in place of A / D (vehicles.js steerWheel)
  steer(x) {
    if (x === null) delete keys.__steer;
    else keys.__steer = x;
  },
  mode: () => ({
    playing: !document.getElementById("loading") && !bigMapOpen && !playerDead,
    veh: vehicle ? vehicle.kind : null,
    guns: !!mounted(),
    weapon,
    box: boxMode(),
    aiming,
    swim: vehicle ? null : diving ? "dive" : swimming ? (diveSpot() ? "deep" : "swim") : null,
    jet: !!(vehicle && vehicle.kind === "plane" && vehicle.spec && vehicle.spec.boostK),
    gun: GUN().short,
    ammo: reloadT > 0 && !GUN().shell ? "…" : `${ammo[gunId]}/${GUN().mag}`,
  }),
  unlock: () => sfx.unlock(),
});

// ---------------------------------------------------------------- on-foot physics
const RADIUS = 0.4,
  STEP = 0.42,
  HEIGHT = 1.8,
  GRAV = 22;
const pos = new V3(START.x, terrainH(START.x, START.z), START.z);
let home = null; // the home we're inside (its interior is the only thing drawn)
let homeBusy = false; // fading in / out
let vy = 0,
  onGround = true,
  facing = 0,
  walkPhase = 0,
  visY = null, // the body's displayed height (steps smoothed)
  visOff = null,
  visRef = null, // the height the body's smoothed against (see the stairs, below)
  visBuilt = false, // … and whether that's a bridge / floor over the land
  climbS = 0, // -1 going down steps … +1 going up
  moveAmt = 0;
let pushX = 0,
  pushZ = 0,
  aimTimer = 0,
  vehicle = null;

// height of the player above the bare ground (not counting roofs etc.)
const aboveGround = () => pos.y - (sewerFloor(pos.x, pos.z, pos.y + 0.5) ?? terrainH(pos.x, pos.z));
function supportHeight(x, z, y) {
  // the ground itself (hilly in Kathmandu), or a bridge deck if you're up on it
  let best = groundAt(x, z, y);
  for (const s of query(x - 0.3, x + 0.3, z - 0.3, z + 0.3)) {
    if (s.maxY > y + STEP || s.maxY <= best) continue;
    if (circleHit(s, x, z, 0.28)) best = s.maxY;
  }
  return best;
}
function ceilingAt(x, z, y) {
  let c = Infinity;
  for (const s of query(x - 0.25, x + 0.25, z - 0.25, z + 0.25)) {
    if (s.minY < y + 1.0 || s.minY >= c) continue;
    if (circleHit(s, x, z, 0.22)) c = s.minY;
  }
  return c;
}
function collideHoriz(p) {
  const list = query(
    p.x - RADIUS - 0.1,
    p.x + RADIUS + 0.1,
    p.z - RADIUS - 0.1,
    p.z + RADIUS + 0.1,
  ).slice();
  for (const b of list) {
    if (b.walkOver) continue; // stair treads: stood on, never walked into
    if (b.maxY <= p.y + STEP || b.minY >= p.y + HEIGHT - 0.05) continue;
    pushOut(b, p, RADIUS);
  }
  // the isles' trees and boulders (isleObstacles.js: finds nothing elsewhere)
  if (realm === "isle") pushOffTrees(p, RADIUS, p.y + STEP, p.y + HEIGHT - 0.05);
}
function inEnterable(e, x, z) {
  const [lx, lz] = xfl(e.xf, x, z);
  return lx > e.minX && lx < e.maxX && lz > e.minZ && lz < e.maxZ;
}
function indoorsNow() {
  for (const e of enterables)
    if (pos.y < e.F * e.fh - 0.5 && inEnterable(e, pos.x, pos.z)) return e;
  return null;
}

// ---------------------------------------------------------------- web swinging
// With the web shooter selected the game keeps a web target picked for you: a
// spot on a building above and ahead (the way you're travelling / looking),
// marked by a white reticle. Left click shoots a web at it: hold to swing on it
// as a pendulum, release to let go and fly on with your momentum, click again
// mid-air to chain. Right click is a web zip to the roof edge under the amber
// reticle (near the crosshair): it yanks you there and you vault up onto it.
// Swinging: W pumps and steers toward the camera, A / D carve, S brakes, Shift
// pumps harder. From the street the first web launches you up off your feet.
// Swinging up level with the anchor lets go automatically with a fling.
const WEB_RANGE = 70,
  SWING_MAX = 46,
  HAND = 1.6,
  ZIP_RANGE = 55,
  ZIP_MAX = 34,
  ROPE_GIVE = 0.25; // s: how long a new web stretches while it takes your weight
let lastWebAt = 0;
let swing = null; // { ax, ay, az, len, reelTo, reelRate, launch, vx, vy, vz, age, shot, shotDur, arm }
let zip = null; // { ax, ay, az, nx, nz, top, vx, vy, vz, t, age, shot, shotDur, arm, best, bestT }
const airVel = { x: 0, z: 0 }; // horizontal momentum carried through the air after a swing / zip
// (for the character model's landing animation, see hero.js)
let webAir = false, // flying on after letting go of a swing
  landIn = Infinity, // ... how long until we touch down (s; Infinity: not soon)
  landInT = 0, // ... when to work that out again
  webLandings = 0; // how many times we've landed from a swing
const pvel = { x: 0, y: 0, z: 0 }; // measured player velocity (smoothed), see trackVelocity
const lastPos = pos.clone();
const vel = { x: 0, y: 0, z: 0 },
  mom = { x: 0, y: 0, z: 0 };

function trackVelocity(dt) {
  if (dt <= 0) return;
  const vx = (pos.x - lastPos.x) / dt,
    vy2 = (pos.y - lastPos.y) / dt,
    vz = (pos.z - lastPos.z) / dt;
  lastPos.copyFrom(pos);
  if (Math.abs(vx) + Math.abs(vy2) + Math.abs(vz) > 150) return; // teleported (doors, cars, start)
  const k = Math.min(1, dt * 15);
  pvel.x += (vx - pvel.x) * k;
  pvel.y += (vy2 - pvel.y) * k;
  pvel.z += (vz - pvel.z) * k;
}
// The player's current velocity (exact while on a web, measured otherwise).
function playerVel() {
  const w = swing || zip;
  if (w) {
    vel.x = w.vx;
    vel.y = w.vy;
    vel.z = w.vz;
  } else if (vehicle) {
    vel.x = Math.sin(vehicle.heading) * vehicle.speed;
    vel.y = 0;
    vel.z = Math.cos(vehicle.heading) * vehicle.speed;
  } else {
    vel.x = pvel.x;
    vel.y = pvel.y;
    vel.z = pvel.z;
  }
  return vel;
}
// The momentum a new web starts from, so attaching never stops you dead.
function takeMomentum() {
  const w = swing || zip;
  if (w) {
    mom.x = w.vx;
    mom.y = w.vy;
    mom.z = w.vz;
  } else if (onGround) {
    mom.x = pvel.x;
    mom.y = 0;
    mom.z = pvel.z;
  } else if (airVel.x || airVel.z) {
    mom.x = airVel.x;
    mom.y = vy;
    mom.z = airVel.z;
  } else {
    mom.x = pvel.x;
    mom.y = vy;
    mom.z = pvel.z;
  }
  return mom;
}

// ---- targeting
// Distance along a ray to the first building/wall (not vehicles), or null.
function rayToSolid(o, d, max) {
  let best = max,
    hit = false;
  for (let t = 0; t < best; t += 8) {
    const t2 = Math.min(t + 8, best);
    const ax = o.x + d.x * t,
      az = o.z + d.z * t,
      bx = o.x + d.x * t2,
      bz = o.z + d.z * t2;
    for (const s of query(
      Math.min(ax, bx),
      Math.max(ax, bx),
      Math.min(az, bz),
      Math.max(az, bz),
    )) {
      if (s.vehicle || s.off || s.maxY < 4) continue;
      const th = rayBox(o, d, s, 0.5, best);
      if (th !== null && th < best) {
        best = th;
        hit = true;
      }
    }
  }
  return hit ? best : null;
}
const _ro = new V3(),
  _rd = new V3();
// Can a web from the hand reach (x, y, z)? `slack`: how far short of it a hit may be (the wall it sticks to).
function losClear(x, y, z, slack) {
  const hx = pos.x,
    hy = pos.y + HAND,
    hz = pos.z;
  const dx = x - hx,
    dy = y - hy,
    dz = z - hz,
    dist = Math.hypot(dx, dy, dz);
  if (dist < 0.5) return true;
  _ro.set(hx, hy, hz);
  _rd.set(dx / dist, dy / dist, dz / dist);
  const t = rayToSolid(_ro, _rd, dist + 0.5);
  return t === null || t >= dist - slack;
}
// Point on the footprint of a (rotated) box nearest the ideal point (ix, iz), on
// a face the player at (hx, hz) can see, pushed `out` m off the wall; plus its
// outward normal. Results in SP (world). False when the player is over / inside it.
const SP = { x: 0, z: 0, nx: 0, nz: 0 };
function surfacePoint(r, x0, x1, z0, z1, ix, iz, hx, hz, out) {
  let lx = ix,
    lz = iz,
    px = hx,
    pz = hz;
  if (r) {
    let dx = ix - r.cx,
      dz = iz - r.cz;
    lx = dx * r.c - dz * r.s;
    lz = dx * r.s + dz * r.c;
    dx = hx - r.cx;
    dz = hz - r.cz;
    px = dx * r.c - dz * r.s;
    pz = dx * r.s + dz * r.c;
  }
  const ex0 = x0 - px,
    ex1 = px - x1,
    ez0 = z0 - pz,
    ez1 = pz - z1;
  if (ex0 <= 0 && ex1 <= 0 && ez0 <= 0 && ez1 <= 0) return false;
  let cx = clamp(lx, x0, x1),
    cz = clamp(lz, z0, z1),
    nx = lx - cx,
    nz = lz - cz;
  if ((nx === 0 && nz === 0) || (px - cx) * nx + (pz - cz) * nz <= 0) {
    // ideal point inside the footprint (or round the back): use the face toward the player
    if (ex0 >= ex1 && ex0 >= ez0 && ex0 >= ez1) {
      cx = x0;
      cz = clamp(lz, z0, z1);
      nx = -1;
      nz = 0;
    } else if (ex1 >= ez0 && ex1 >= ez1) {
      cx = x1;
      cz = clamp(lz, z0, z1);
      nx = 1;
      nz = 0;
    } else if (ez0 >= ez1) {
      cz = z0;
      cx = clamp(lx, x0, x1);
      nx = 0;
      nz = -1;
    } else {
      cz = z1;
      cx = clamp(lx, x0, x1);
      nx = 0;
      nz = 1;
    }
  } else {
    const nl = Math.hypot(nx, nz);
    nx /= nl;
    nz /= nl;
  }
  cx += nx * out;
  cz += nz * out;
  if (r) {
    SP.x = r.cx + cx * r.c + cz * r.s;
    SP.z = r.cz - cx * r.s + cz * r.c;
    SP.nx = nx * r.c + nz * r.s;
    SP.nz = -nx * r.s + nz * r.c;
  } else {
    SP.x = cx;
    SP.z = cz;
    SP.nx = nx;
    SP.nz = nz;
  }
  return true;
}
// A few best-scoring candidates (reused objects), checked for line of sight best-first.
const POOL = 4,
  pool = [];
for (let i = 0; i < POOL; i++)
  pool.push({ x: 0, y: 0, z: 0, nx: 0, nz: 0, top: 0, score: 0 });
let poolN = 0;
function poolAdd(x, y, z, score, nx = 0, nz = 0, top = 0) {
  if (poolN === POOL && score <= pool[POOL - 1].score) return;
  let i = poolN < POOL ? poolN++ : POOL - 1;
  const slot = pool[i];
  while (i > 0 && pool[i - 1].score < score) {
    pool[i] = pool[i - 1];
    i--;
  }
  pool[i] = slot;
  slot.x = x;
  slot.y = y;
  slot.z = z;
  slot.nx = nx;
  slot.nz = nz;
  slot.top = top;
  slot.score = score;
}
const anchorT = { ok: false, ground: false, aimed: false, x: 0, y: 0, z: 0 };
const zipT = { ok: false, x: 0, y: 0, z: 0, nx: 0, nz: 0, top: 0 };

// Swing anchor: on a building wall above and ahead. Ideal: ~reach m ahead (further
// the faster you go), ~idealRise m up; side walls along the street are preferred
// over a wall straight across the path (you'd swing into it) unless you can clear it.
// Smart aim: the web goes exactly where the crosshair is when it's on a building
// the web can reach (crosshair glows blue), otherwise to the auto pick below.
// Crosshair aim: where the screen centre meets a building, if a web from the hand
// can reach it and it's high enough to hang from.
const _ao = new V3(),
  _ad = new V3();
function aimAnchor(ground) {
  camera.getDirectionToRef(BABYLON.Axis.Z, _ad);
  _ao.copyFrom(camera.position);
  const hx = pos.x,
    hy = pos.y + HAND,
    hz = pos.z;
  const along =
    (hx - _ao.x) * _ad.x + (hy - _ao.y) * _ad.y + (hz - _ao.z) * _ad.z; // the player's depth on the ray
  const t = rayToSolid(_ao, _ad, Math.max(0, along) + WEB_RANGE + 2);
  if (t === null || t < along - 0.5) return false; // sky, or something behind the player
  const b = t - 0.25; // just off the surface
  const x = _ao.x + _ad.x * b,
    y = _ao.y + _ad.y * b,
    z = _ao.z + _ad.z * b;
  const dy = y - hy,
    dist = Math.hypot(x - hx, dy, z - hz);
  if (dist > WEB_RANGE || dist < 4 || dy < (ground ? 6 : 2)) return false;
  if (!losClear(x, y, z, 1.5)) return false;
  anchorT.ok = true;
  anchorT.aimed = true;
  anchorT.x = x;
  anchorT.y = y;
  anchorT.z = z;
  return true;
}
function scanAnchor() {
  anchorT.ok = false;
  anchorT.aimed = false;
  const hx = pos.x,
    hy = pos.y + HAND,
    hz = pos.z;
  const ground =
    onGround || pos.y - supportHeight(pos.x, pos.z, pos.y + 0.01) < 1.2;
  anchorT.ground = ground;
  if (aimAnchor(ground)) return;
  const v = playerVel(),
    hs = Math.hypot(v.x, v.z),
    w = Math.min(1, hs / 16) * 0.8;
  let fx = Math.sin(yaw),
    fz = Math.cos(yaw);
  if (hs > 1) {
    fx += (v.x / hs) * w;
    fz += (v.z / hs) * w;
  }
  const fl = Math.hypot(fx, fz);
  if (fl < 0.1) {
    fx = Math.sin(yaw);
    fz = Math.cos(yaw);
  } else {
    fx /= fl;
    fz /= fl;
  }
  const rx = fz,
    rz = -fx;
  const reach = clamp(15 + hs * 0.4, 15, 32);
  const minRise = ground ? 8 : 4,
    idealRise = ground ? 17 : clamp(11 + hs * 0.15, 11, 17);
  const qx = hx + fx * 26,
    qz = hz + fz * 26,
    R = 46;
  const sw = swing;
  poolN = 0;
  for (const s of query(qx - R, qx + R, qz - R, qz + R)) {
    if (s.vehicle || s.maxY < 8 || s.maxY - 0.3 < hy + minRise) continue;
    if (s.lx1 - s.lx0 < 2.5 || s.lz1 - s.lz0 < 2.5) continue; // lamp posts, trees, signs
    const lo = Math.max(s.minY + 2, hy + minRise),
      hi = s.maxY - 0.3;
    if (lo > hi) continue;
    const ay = clamp(hy + idealRise, lo, hi),
      dy = ay - hy;
    for (let k = -1; k <= 1; k++) {
      const ix = hx + fx * reach + rx * k * 7,
        iz = hz + fz * reach + rz * k * 7;
      if (
        !surfacePoint(s.rot, s.lx0, s.lx1, s.lz0, s.lz1, ix, iz, hx, hz, 0.25)
      )
        break;
      const dx = SP.x - hx,
        dz = SP.z - hz,
        dist = Math.hypot(dx, dy, dz);
      if (dist > WEB_RANGE || dist < 7) continue;
      const fwd = dx * fx + dz * fz,
        lat = dx * rx + dz * rz;
      if (fwd < 2.5 || Math.abs(lat) > fwd * 1.3 + 4) continue;
      if (
        sw &&
        Math.abs(SP.x - sw.ax) + Math.abs(ay - sw.ay) + Math.abs(SP.z - sw.az) <
          5
      )
        continue;
      const headOn = -(SP.nx * fx + SP.nz * fz);
      let score =
        -Math.abs(fwd - reach) * 0.5 -
        Math.max(0, Math.abs(lat) - 6) * 0.35 -
        Math.abs(dy - idealRise) * 0.45;
      if (headOn > 0.6) score -= Math.max(0, s.maxY - hy - 12) * 0.6 * headOn;
      else if (Math.abs(lat) > 3) score += 2.5;
      poolAdd(SP.x, ay, SP.z, score);
    }
  }
  for (let i = 0; i < poolN; i++) {
    const c = pool[i];
    if (losClear(c.x, c.y, c.z, 1.5)) {
      anchorT.ok = true;
      anchorT.x = c.x;
      anchorT.y = c.y;
      anchorT.z = c.z;
      return;
    }
  }
}
// Zip point: just outside the rim of a roof near the crosshair.
const _cd = new V3();
function scanZip() {
  zipT.ok = false;
  camera.getDirectionToRef(BABYLON.Axis.Z, _cd);
  const hx = pos.x,
    hy = pos.y + HAND,
    hz = pos.z;
  const chl = Math.hypot(_cd.x, _cd.z) || 1,
    cfx = _cd.x / chl,
    cfz = _cd.z / chl;
  poolN = 0;
  for (const r of roofs) {
    const ddx = r.xf.cx - hx,
      ddz = r.xf.cz - hz;
    if (Math.abs(ddx) > ZIP_RANGE + 30 || Math.abs(ddz) > ZIP_RANGE + 30)
      continue;
    if (r.top < pos.y + 1 || r.top > hy + 45) continue;
    const dc = Math.hypot(ddx, ddz);
    if (
      !surfacePoint(
        r.xf,
        -r.hw,
        r.hw,
        -r.hd,
        r.hd,
        hx + cfx * dc,
        hz + cfz * dc,
        hx,
        hz,
        0.75,
      )
    )
      continue;
    const ty = r.top + 1.6; // body arrives with its feet just above the rim
    const dx = SP.x - hx,
      dy = ty - hy,
      dz = SP.z - hz,
      dist = Math.hypot(dx, dy, dz);
    if (dist > ZIP_RANGE || dist < 4) continue;
    const cosA = (dx * _cd.x + dy * _cd.y + dz * _cd.z) / dist;
    if (cosA < 0.85) continue;
    poolAdd(SP.x, ty, SP.z, cosA - dist * 0.002, SP.nx, SP.nz, r.top);
  }
  for (let i = 0; i < poolN; i++) {
    const c = pool[i];
    if (losClear(c.x, c.y, c.z, 0.4)) {
      zipT.ok = true;
      zipT.x = c.x;
      zipT.y = c.y;
      zipT.z = c.z;
      zipT.nx = c.nx;
      zipT.nz = c.nz;
      zipT.top = c.top;
      return;
    }
  }
}

// ---- web line, reticles, puffs
const webMat = new BABYLON.StandardMaterial("webM", scene);
webMat.disableLighting = true;
webMat.emissiveColor = new C3(0.9, 0.92, 0.95);
const ropeT = MB.CreateCylinder(
  "webSeg",
  { diameter: 0.045, height: 1, tessellation: 5 },
  scene,
);
ropeT.rotation.x = Math.PI / 2;
ropeT.bakeCurrentTransformIntoVertices(); // length along +z
ropeT.material = webMat;
ropeT.isPickable = false;
ropeT.setEnabled(false);
const ROPE_N = 10,
  ropeSegs = [],
  ropePts = [];
for (let i = 0; i < ROPE_N; i++) {
  const m = ropeT.createInstance("webSeg");
  m.isPickable = false;
  m.setEnabled(false);
  ropeSegs.push(m);
}
for (let i = 0; i <= ROPE_N; i++) ropePts.push(new V3());
let ropeOn = false,
  ropeFx = null; // ropeFx: { kind: "miss" | "release", t, ... }
function hideRope() {
  if (!ropeOn) return;
  ropeOn = false;
  for (const m of ropeSegs) m.setEnabled(false);
}
// The web as a chain of short segments: straight when taut, sagging in the middle
// when slack and rippling sideways (`wave`) just after it's shot.
function drawRope(hx, hy, hz, ex, ey, ez, sag, wave, phase) {
  const lx = ex - hx,
    ly = ey - hy,
    lz = ez - hz;
  const hl = Math.hypot(lx, lz) || 1,
    px = -lz / hl,
    pz = lx / hl;
  for (let i = 0; i <= ROPE_N; i++) {
    const t = i / ROPE_N,
      b = 4 * t * (1 - t),
      rip = wave * Math.sin(t * 9.4 - phase) * b;
    ropePts[i].set(
      hx + lx * t + px * rip,
      hy + ly * t - sag * b + rip * 0.4,
      hz + lz * t + pz * rip,
    );
  }
  for (let i = 0; i < ROPE_N; i++) {
    const a = ropePts[i],
      b = ropePts[i + 1],
      m = ropeSegs[i];
    const dx = b.x - a.x,
      dy = b.y - a.y,
      dz = b.z - a.z;
    m.position.set((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    m.scaling.z = Math.hypot(dx, dy, dz) + 0.02;
    m.rotation.x = Math.atan2(-dy, Math.hypot(dx, dz));
    m.rotation.y = Math.atan2(dx, dz);
    if (!ropeOn) m.setEnabled(true);
  }
  ropeOn = true;
}
// Bring a node's matrix, and everything above it, up to date now.
function forceWorld(n) {
  if (n.parent) forceWorld(n.parent);
  n.computeWorldMatrix(true);
}
// World position of a hand (forces the arm's matrices so the web starts there this frame).
function handPos(arm) {
  if (fpWas) {
    const a = arm === armL ? vmL : vmR;
    if (a.sh.isEnabled()) return vmWorld(a.hand);
  }
  if (hero) {
    const palm = arm === armL ? hero.palmL : hero.palmR;
    forceWorld(palm);
    return palm.getAbsolutePosition();
  }
  player.computeWorldMatrix(true);
  stuntPivot.computeWorldMatrix(true);
  stuntOff.computeWorldMatrix(true);
  body.computeWorldMatrix(true);
  arm.sh.computeWorldMatrix(true);
  arm.el.computeWorldMatrix(true);
  arm.hand.computeWorldMatrix(true);
  return arm.hand.getAbsolutePosition();
}
const puffT = emissiveTemplate(
  "webPuff",
  MB.CreateSphere("webPuff", { diameter: 1, segments: 6 }, scene),
  new C3(0.85, 0.88, 0.95),
);
function webPuff(x, y, z, n, size) {
  for (let i = 0; i < n; i++) {
    const m = puffT.createInstance("wp");
    const a = Math.random() * Math.PI * 2,
      sp = 1.5 + Math.random() * 2.5,
      up = (Math.random() - 0.3) * 1.6;
    const vx = Math.cos(a) * sp,
      vyy = up * sp * 0.6,
      vz = Math.sin(a) * sp,
      s0 = size * (0.6 + Math.random() * 0.6);
    const life = 0.25 + Math.random() * 0.12;
    m.position.set(x, y, z);
    m.scaling.setAll(s0);
    addEffect(m, life, (k, mesh) => {
      const t = k * life;
      mesh.position.set(x + vx * t, y + vyy * t - 3 * t * t, z + vz * t);
      mesh.scaling.setAll(s0 * (1 - k));
    });
  }
}
function reticleTex(name, col) {
  const t = canvasTex(
    name,
    128,
    (ctx, S) => {
      ctx.clearRect(0, 0, S, S);
      ctx.strokeStyle = "rgba(0,0,0,0.45)";
      ctx.lineWidth = 16;
      ctx.beginPath();
      ctx.arc(S / 2, S / 2, S * 0.33, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = col;
      ctx.lineWidth = 9;
      ctx.beginPath();
      ctx.arc(S / 2, S / 2, S * 0.33, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(S / 2, S / 2, S * 0.09, 0, Math.PI * 2);
      ctx.fill();
    },
    false,
  );
  t.hasAlpha = true;
  t.wrapU = t.wrapV = BABYLON.Texture.CLAMP_ADDRESSMODE;
  return t;
}
function reticleMesh(name, col) {
  const tex = reticleTex(name + "T", col);
  const mat = new BABYLON.StandardMaterial(name + "M", scene);
  mat.disableLighting = true;
  mat.diffuseColor = new C3(0, 0, 0);
  mat.emissiveTexture = tex;
  mat.opacityTexture = tex;
  mat.fogEnabled = false;
  mat.backFaceCulling = false;
  mat.disableDepthWrite = true;
  const m = MB.CreatePlane(name, { size: 1 }, scene);
  m.material = mat;
  m.billboardMode = BABYLON.Mesh.BILLBOARDMODE_ALL;
  m.renderingGroupId = 1;
  m.isPickable = false;
  m.setEnabled(false);
  return m;
}
const anchorRet = reticleMesh("anchorRet", "#ffffff"),
  zipRet = reticleMesh("zipRet", "#ffc23d");
let scanTimer = 0,
  retPulse = 0;
function placeReticle(m, t, size, dt) {
  if (!t.ok) {
    if (m.isEnabled()) m.setEnabled(false);
    return;
  }
  const p = m.position;
  if (
    !m.isEnabled() ||
    Math.abs(p.x - t.x) + Math.abs(p.y - t.y) + Math.abs(p.z - t.z) > 6
  )
    p.set(t.x, t.y, t.z);
  else {
    const k = Math.min(1, dt * 18);
    p.x += (t.x - p.x) * k;
    p.y += (t.y - p.y) * k;
    p.z += (t.z - p.z) * k;
  }
  const c = camera.position,
    d = Math.hypot(p.x - c.x, p.y - c.y, p.z - c.z);
  m.scaling.setAll(d * size * (1 + 0.08 * Math.sin(retPulse * 7)));
  if (!m.isEnabled()) m.setEnabled(true);
}
// Re-pick the targets ~10 times a second (not every frame) and keep the reticles on them.
function updateWebTargets(dt) {
  const active =
    weapon === "web" && !vehicle && !home && !homeBusy && downTimer <= 0;
  scanTimer -= dt;
  if (active && scanTimer <= 0) {
    scanTimer = 0.1;
    if (indoorsNow()) anchorT.ok = zipT.ok = false;
    else {
      scanAnchor();
      if (!zip) scanZip();
      else zipT.ok = false;
    }
  }
  if (!active) anchorT.ok = zipT.ok = false;
  retPulse += dt;
  placeReticle(anchorRet, anchorT, 0.032, dt);
  placeReticle(zipRet, zipT, 0.026, dt);
}

// Draws the web each frame: attached (swing / zip), missed, or just released.
function updateRope(dt) {
  if (vehicle || home) {
    ropeFx = null;
    hideRope();
    return;
  }
  const w = swing || zip;
  if (w) {
    const hp = handPos(w.arm);
    const e = 1 - (1 - w.shot) * (1 - w.shot); // ease-out as it shoots
    const ex = hp.x + (w.ax - hp.x) * e,
      ey = hp.y + (w.ay - hp.y) * e,
      ez = hp.z + (w.az - hp.z) * e;
    let slack = 0;
    if (swing)
      slack = clamp(
        swing.len - Math.hypot(pos.x - w.ax, pos.y + HAND - w.ay, pos.z - w.az),
        0,
        4,
      );
    const sag = (1 - w.shot) * 0.6 + slack * 0.35;
    const wave = 0.45 * Math.exp(-Math.max(0, w.age - w.shotDur) * 6) * w.shot;
    if (w.shot >= 1 && !w.puffed) {
      w.puffed = true;
      webPuff(w.ax, w.ay, w.az, 6, 0.22);
    }
    drawRope(hp.x, hp.y, hp.z, ex, ey, ez, sag, wave, w.age * 30);
    return;
  }
  const f = ropeFx;
  if (!f) {
    hideRope();
    return;
  }
  f.t += dt;
  if (f.kind === "release") {
    // let go: the web leaves the hand and whips back toward where it was stuck, going slack
    const T = 0.22;
    if (f.t >= T) {
      ropeFx = null;
      hideRope();
      return;
    }
    const k = f.t / T,
      kk = k * k;
    const sx = f.hx + (f.ax - f.hx) * kk,
      sy = f.hy + (f.ay - f.hy) * kk,
      sz = f.hz + (f.az - f.hz) * kk;
    const L = Math.hypot(f.ax - sx, f.ay - sy, f.az - sz);
    drawRope(
      sx,
      sy,
      sz,
      f.ax,
      f.ay,
      f.az,
      L * 0.12 * k + 0.2,
      0.3 * (1 - k),
      f.t * 40,
    );
  } else {
    // nothing to stick to: the web shoots out ~22 m and drops away
    const T = 0.38;
    if (f.t >= T) {
      ropeFx = null;
      hideRope();
      return;
    }
    const hp = handPos(armR);
    const out = Math.min(1, f.t / 0.12) * 22,
      droop = Math.max(0, f.t - 0.12) * 18;
    drawRope(
      hp.x,
      hp.y,
      hp.z,
      hp.x + f.dx * out,
      hp.y + f.dy * out - droop,
      hp.z + f.dz * out,
      0.4 + droop * 0.3,
      0.2,
      f.t * 40,
    );
  }
}
function releaseRope(w) {
  if (w.shot < 1) {
    ropeFx = null;
    return;
  }
  const hp = handPos(w.arm);
  ropeFx = {
    kind: "release",
    t: 0,
    ax: w.ax,
    ay: w.ay,
    az: w.az,
    hx: hp.x,
    hy: hp.y,
    hz: hp.z,
  };
  webPuff(hp.x, hp.y, hp.z, 3, 0.12);
}
function webMissShot() {
  const fx = Math.sin(yaw),
    fz = Math.cos(yaw);
  ropeFx = { kind: "miss", t: 0, dx: fx * 0.78, dy: 0.62, dz: fz * 0.78 };
  sfx.webShot(0.6);
}

// ---- swing
function canWeb() {
  return !vehicle && !home && downTimer <= 0 && !indoorsNow();
}
// Which hand shoots: the one on the anchor's side.
function armToward(x, z) {
  const f = fpActive() ? yaw : facing;
  return (x - pos.x) * Math.cos(f) - (z - pos.z) * Math.sin(f) >= 0
    ? armR
    : armL;
}
function startSwing() {
  if (!canWeb()) return false;
  scanAnchor(); // fresh pick for the click
  if (!anchorT.ok) {
    webMissShot();
    return false;
  }
  const m = takeMomentum(),
    ground = anchorT.ground;
  const ax = anchorT.x,
    ay = anchorT.y,
    az = anchorT.z;
  const dx = ax - pos.x,
    dy = ay - pos.y - HAND,
    dz = az - pos.z,
    dist = Math.hypot(dx, dy, dz);
  let vx = m.x,
    vy0 = m.y,
    vz = m.z,
    reelTo,
    reelRate;
  if (ground) {
    // From the street: the web yanks you up off your feet toward the anchor,
    // reels you in, then the rope goes taut and you swing on through.
    vx += (dx / dist) * 7;
    vz += (dz / dist) * 7;
    vy0 = Math.max(vy0, 9 + (dy / dist) * 4);
    reelTo = Math.max(8, dist * 0.6);
    reelRate = 16;
    pos.y += 0.05;
  } else {
    reelTo = Math.max(6, dist * 0.88);
    reelRate = 2.5;
  }
  zip = null;
  swing = {
    ax,
    ay,
    az,
    len: dist,
    len0: dist,
    stuckT: -1, // time since the web stuck (-1: still flying out)
    reelTo,
    reelRate,
    launch: ground,
    vx,
    vy: vy0,
    vz,
    age: 0,
    shot: 0,
    shotDur: clamp(dist / 320, 0.05, 0.18),
    arm: armToward(ax, az),
    puffed: false,
  };
  onGround = false;
  ropeFx = null;
  sfx.webShot(1);
  return true;
}
function endSwing(fling) {
  const s = swing;
  if (!s) return;
  airVel.x = s.vx;
  airVel.z = s.vz;
  vy = s.vy;
  if (fling) {
    // a timed release on the up-swing gives a little lift and carry (none on the down-swing)
    const up = clamp(s.vy / 12, 0, 1);
    vy += 1.5 + 3.5 * up;
    const k = 1 + 0.06 * up;
    airVel.x *= k;
    airVel.z *= k;
  }
  onGround = false;
  swing = null;
  webAir = true;
  landIn = Infinity;
  landInT = 0;
  releaseRope(s);
  if (fling) stuntOnRelease();
}
// Walls: slide along them, losing only the speed going into them. Returns that
// speed; the wall's outward normal is left in lastWN.
const lastWN = { x: 0, z: 0 };
function wallSlide(o) {
  const bx = pos.x,
    bz = pos.z;
  collideHoriz(pos);
  const nx = pos.x - bx,
    nz = pos.z - bz,
    nl = Math.hypot(nx, nz);
  if (nl < 1e-4) return 0;
  lastWN.x = nx / nl;
  lastWN.z = nz / nl;
  const vn = (o.vx * nx + o.vz * nz) / nl;
  if (vn < 0) {
    o.vx -= (vn * nx) / nl;
    o.vz -= (vn * nz) / nl;
  }
  return Math.min(0, vn);
}
// Web moves (swing / zip) only slid along walls sideways; swinging up under an
// overhang or into a roof edge at an angle could leave the body inside the
// building. After each step: stop under anything overhead, and if still
// inside a solid, stand on it (came down onto it) or go back to where we were.
function unstick(px, py, pz, o) {
  if (o.vy > 0) {
    const c = ceilingAt(pos.x, pos.z, py);
    if (pos.y + HEIGHT > c) {
      pos.y = Math.max(py, c - HEIGHT);
      o.vy = Math.min(0, o.vy);
    }
  }
  for (const b of query(pos.x - 0.3, pos.x + 0.3, pos.z - 0.3, pos.z + 0.3)) {
    if (b.vehicle || b.maxY <= pos.y + STEP || b.minY >= pos.y + HEIGHT - 0.05)
      continue;
    if (!pointIn(b, pos.x, pos.y + 0.9, pos.z, 0.05)) continue;
    if (py >= b.maxY - 0.6)
      pos.y = b.maxY; // dropped onto it: on top
    else {
      // came in from the side / below: back out, losing the speed into it
      const ix = pos.x - px,
        iz = pos.z - pz,
        il = Math.hypot(ix, iz);
      pos.x = px;
      pos.z = pz;
      if (pos.y + HEIGHT > b.minY && py + HEIGHT <= b.minY + 0.05)
        pos.y = Math.min(pos.y, py);
      if (il > 1e-4) {
        const vn = (o.vx * ix + o.vz * iz) / il;
        if (vn > 0) {
          o.vx -= (vn * ix) / il;
          o.vz -= (vn * iz) / il;
        }
      }
    }
    break;
  }
}
// Touch down from the air: crouch into it; a fast landing rolls on a little.
function touchDown(fallSpeed, hx, hz) {
  if (inWater(pos.x, pos.z)) {
    if (fallSpeed > 3) {
      sfx.splash(fallSpeed);
      lastSplashAt = performance.now();
    }
  } else {
    if (fallSpeed > 7) sfx.land(fallSpeed);
    if ((webAir || swing) && (fallSpeed > 3 || Math.hypot(hx, hz) > 5))
      webLandings++;
  }
  webAir = false;
  landT = Math.max(
    landT,
    clamp(fallSpeed / 24 + Math.hypot(hx, hz) / 70, 0, 1),
  );
  if (fallSpeed > 16)
    shake = Math.max(shake, clamp((fallSpeed - 16) / 60, 0, 0.3));
  pushX += hx * 0.4;
  pushZ += hz * 0.4;
}
// Mouse steering: the travel direction turns toward where the camera looks
// (rad/s, speed is kept). Small look offsets → gentle curve; big ones → full rate;
// looking far off to the side / behind (> ~120°) fades it out so you can look around.
const MOUSE_STEER = 1.9;
function mouseSteer(vx, vz, w) {
  const diff = angDiff(yaw, Math.atan2(vx, vz)),
    ad = Math.abs(diff);
  if (ad < 0.02) return 0;
  const fade = ad < 1.6 ? 1 : Math.max(0, 1 - (ad - 1.6) / 0.6);
  return (
    Math.sign(diff) *
    Math.min(1, ad / 0.7) *
    fade *
    MOUSE_STEER *
    (w ? 1.35 : 1)
  );
}
function updateSwing(dt) {
  const s = swing;
  s.age += dt;
  s.shot = Math.min(1, s.shot + dt / s.shotDur);
  const taut = s.shot >= 1; // the rope only acts once the web has stuck
  if (taut && s.stuckT < 0) {
    // you keep moving while the web flies out: the rope starts from where you
    // are now (starting from the length at the click yanked you back onto the
    // arc, up to a few metres in one frame); the extra is wound in below
    s.stuckT = 0;
    s.len = Math.max(
      s.len,
      Math.hypot(pos.x - s.ax, pos.y + HAND - s.ay, pos.z - s.az),
    );
  }
  const fx = Math.sin(yaw),
    fz = Math.cos(yaw);
  const W = keys.KeyW || keys.ArrowUp,
    brake = keys.KeyS || keys.ArrowDown;
  const steer =
    (keys.KeyD || keys.ArrowRight ? 1 : 0) -
    (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  // Rope length: a slow reel-in gives the swing its dip and tug; from the street
  // a hard yank comes first; and it never gets so long that the bottom of the
  // arc would scrape the street / roof below (reeled in smoothly instead).
  if (s.launch && s.len <= s.reelTo + 0.05) {
    s.launch = false;
    s.reelTo = Math.max(6, s.len * 0.88);
    s.reelRate = 2.5;
  }
  let reelTo = s.reelTo,
    rate = s.reelRate;
  // What's below you jumps from the street to a roof the instant you pass
  // over a building; reacting to that raw yanked you up the rope at up to
  // 18 m/s — a jolt high up. The floor is smoothed and the reel eased.
  const floorT = supportHeight(pos.x, pos.z, pos.y);
  if (s.floorS === undefined) s.floorS = floorT;
  s.floorS +=
    (floorT - s.floorS) * (1 - Math.exp(-dt * (floorT > s.floorS ? 2.5 : 6)));
  const clearLen = s.ay - HAND - s.floorS - 1.0;
  if (clearLen < reelTo) {
    reelTo = Math.max(3, clearLen);
    rate = Math.max(rate, Math.min(9, (s.len - reelTo) * 2.5));
  }
  if (!s.launch) {
    // wind in whatever the rope gave when it caught you...
    if (s.len > s.len0)
      rate = Math.max(rate, Math.min(6, (s.len - s.len0) * 3));
    // ...and ease to a stop at the final length (the reel switching on and off
    // there tugged at the body every frame)
    rate = Math.max(0, Math.min(rate, (s.len - reelTo) * 6));
  }
  const sp0 = Math.hypot(s.vx, s.vy, s.vz);
  // sub-step so we can't tunnel through walls, and (at least 120 steps a
  // second) so the arc doesn't depend on the frame rate
  const n = Math.max(1, Math.ceil((sp0 * dt) / 0.3), Math.ceil(dt * 120));
  const h = dt / n;
  let hitWall = 0;
  for (let i = 0; i < n && swing; i++) {
    let ox = pos.x - s.ax,
      oy = pos.y + HAND - s.ay,
      oz = pos.z - s.az;
    const d = Math.hypot(ox, oy, oz) || 1;
    ox /= d;
    oy /= d;
    oz /= d; // unit vector anchor → hand
    s.vy -= GRAV * h;
    if (taut) {
      const below = clamp(-oy, 0, 1); // 1 at the bottom of the arc
      const sp = Math.hypot(s.vx, s.vy, s.vz),
        hs = Math.hypot(s.vx, s.vz);
      // pump: push along the arc the way the camera faces (strongest at the bottom)
      let pump = W ? 9 : 0;
      if (sp < 7 && s.age > 0.3) pump += 6; // never stall dangling under the web
      if (pump && below > 0.05) {
        const fd = fx * ox + fz * oz;
        const tx = fx - ox * fd,
          ty = -oy * fd,
          tz = fz - oz * fd,
          tl = Math.hypot(tx, ty, tz);
        if (tl > 0.05) {
          const a = (pump * below * h) / tl;
          s.vx += tx * a;
          s.vy += ty * a;
          s.vz += tz * a;
        }
      }
      // steer: A / D carve, W drifts the swing round toward the camera (speed is kept)
      if (hs > 2) {
        let turn = steer * 1.3 + mouseSteer(s.vx, s.vz, W);
        if (turn) {
          const a = turn * h,
            c = Math.cos(a),
            sn = Math.sin(a);
          const nvx = s.vx * c + s.vz * sn;
          s.vz = -s.vx * sn + s.vz * c;
          s.vx = nvx;
        }
      }
    }
    if (brake) {
      const k = Math.exp(-1.6 * h);
      s.vx *= k;
      s.vz *= k;
    }
    let hx = pos.x + s.vx * h,
      hy = pos.y + HAND + s.vy * h,
      hz = pos.z + s.vz * h;
    if (taut) {
      // rope: can't get further than len from the anchor (projected back onto the sphere)
      s.stuckT += h;
      let reel = 0; // how fast the rope is really being wound in this step
      if (s.len > reelTo) {
        const l0 = s.len;
        s.len = Math.max(reelTo, l0 - rate * h);
        reel = (l0 - s.len) / h;
      }
      let qx = hx - s.ax,
        qy = hy - s.ay,
        qz = hz - s.az;
      const q = Math.hypot(qx, qy, qz);
      if (q > s.len) {
        qx /= q;
        qy /= q;
        qz /= q;
        const vr = s.vx * qx + s.vy * qy + s.vz * qz,
          over = vr + reel; // outward speed the rope has to take (reeling pulls you in at the reel speed)
        // A fresh web stretches a little and takes the load over a moment,
        // stiffening as it goes, instead of stopping you dead in one step
        // (not near the ground: there you need all the rope's pull).
        const give =
          over > 0 && !s.launch && s.stuckT < ROPE_GIVE && pos.y - floorT > 3;
        if (give) s.len = q;
        else {
          hx = s.ax + qx * s.len;
          hy = s.ay + qy * s.len;
          hz = s.az + qz * s.len;
        }
        if (over > 0) {
          const dv = give
              ? over *
                (1 -
                  Math.exp(
                    (-16 * h) / Math.max(0.05, 1 - s.stuckT / ROPE_GIVE),
                  ))
              : over,
            left = vr - dv; // outward speed still there after this step
          s.vx -= qx * dv;
          s.vy -= qy * dv;
          s.vz -= qz * dv;
          // the rope catching a fall turns part of that speed into swing instead of killing it
          const caught = Math.min(give ? dv : Infinity, vr - 3);
          if (caught > 0) {
            let tx = s.vx - qx * left,
              ty = s.vy - qy * left,
              tz = s.vz - qz * left,
              tl = Math.hypot(tx, ty, tz);
            if (tl < 0.5) {
              const fd = fx * qx + fz * qz;
              tx = fx - qx * fd;
              ty = -qy * fd;
              tz = fz - qz * fd;
              tl = Math.hypot(tx, ty, tz) || 1;
            }
            const a = (caught * 0.5) / tl;
            s.vx += tx * a;
            s.vy += ty * a;
            s.vz += tz * a;
          }
        }
      }
    }
    // soft speed cap (eases back instead of clamping)
    const sp = Math.hypot(s.vx, s.vy, s.vz);
    if (sp > SWING_MAX) {
      const k = (sp - (sp - SWING_MAX) * Math.min(1, 3 * h)) / sp;
      s.vx *= k;
      s.vy *= k;
      s.vz *= k;
    }
    const px = pos.x,
      py = pos.y,
      pz = pos.z;
    pos.set(hx, hy - HAND, hz);
    hitWall = Math.min(hitWall, wallSlide(s));
    unstick(px, py, pz, s);
    // the street / a roof: skim it during the launch, land on it afterwards
    const gh = supportHeight(pos.x, pos.z, pos.y);
    if (pos.y <= gh) {
      pos.y = gh;
      if (s.launch || s.age < 0.35) {
        if (s.vy < 2) s.vy = 2;
      } else if (s.vy <= 0) {
        touchDown(-s.vy, s.vx, s.vz);
        swing = null;
        releaseRope(s);
        vy = 0;
        onGround = true;
        airVel.x = airVel.z = 0;
      }
    }
  }
  // swung into a wall: plant the feet and push off it (still on the web)
  if (hitWall < -8 && swing) {
    const push = Math.min(9, -hitWall * 0.45) + 1.5;
    s.vx += lastWN.x * push;
    s.vz += lastWN.z * push;
    s.vy += 2;
    braceT = 0.45;
    if (hitWall < -12) {
      shake = Math.max(shake, clamp(-hitWall / 80, 0.1, 0.35));
      sfx.bump(-hitWall * 0.5, "wall");
    }
  }
  if (!swing) return;
  clampToWorld();
  // swung up level with the anchor, or let go → release with a fling
  if (taut && !s.launch && pos.y + HAND > s.ay - 1.2 && s.vy > 0)
    endSwing(true);
  else if (!webHeld && s.age > 0.12) endSwing(true);
}

// ---- web zip
function startZip() {
  if (!canWeb()) return false;
  scanZip();
  if (!zipT.ok) {
    webMissShot();
    return false;
  }
  const m = takeMomentum();
  const dx = zipT.x - pos.x,
    dy = zipT.y - pos.y - HAND,
    dz = zipT.z - pos.z,
    dist = Math.hypot(dx, dy, dz);
  swing = null;
  zip = {
    ax: zipT.x,
    ay: zipT.y,
    az: zipT.z,
    nx: zipT.nx,
    nz: zipT.nz,
    top: zipT.top,
    vx: m.x,
    vy: m.y,
    vz: m.z,
    t: 0,
    age: 0,
    shot: 0,
    shotDur: clamp(dist / 320, 0.05, 0.16),
    arm: armToward(zipT.x, zipT.z),
    best: Infinity,
    bestT: 0,
    puffed: false,
  };
  if (onGround) {
    zip.vy = Math.max(zip.vy, 3);
    pos.y += 0.05;
  } // hop off the ground
  onGround = false;
  ropeFx = null;
  airVel.x = airVel.z = 0;
  sfx.webShot(1.15);
  return true;
}
function endZip() {
  const z = zip;
  airVel.x = z.vx;
  airVel.z = z.vz;
  vy = z.vy;
  zip = null;
  releaseRope(z);
}
// Arrived under the rim: vault up over it and drift in onto the roof.
function arriveZip() {
  const z = zip;
  zip = null;
  releaseRope(z);
  vy = Math.sqrt(2 * GRAV * Math.max(0.6, z.top + 1.4 - pos.y));
  airVel.x = -z.nx * 5.5 + z.vx * 0.25;
  airVel.z = -z.nz * 5.5 + z.vz * 0.25;
  onGround = false;
  startTrick("vault"); // tucked flip up over the rim
}
function updateZip(dt) {
  const z = zip;
  z.age += dt;
  z.shot = Math.min(1, z.shot + dt / z.shotDur);
  if (z.shot >= 1) z.t += dt;
  const sp0 = Math.max(Math.hypot(z.vx, z.vy, z.vz), ZIP_MAX * 0.5);
  const n = Math.max(1, Math.ceil((sp0 * dt) / 0.3));
  const h = dt / n;
  let d = 0;
  for (let i = 0; i < n; i++) {
    const dx = z.ax - pos.x,
      dy = z.ay - (pos.y + 1.0),
      dz = z.az - pos.z;
    d = Math.hypot(dx, dy, dz);
    if (d < 0.9) {
      arriveZip();
      return;
    }
    if (z.shot >= 1) {
      // pulled along the web: speed ramps up, eases off on the final approach, and
      // the current velocity blends into it (no snap from whatever you were doing)
      const sp = Math.min(ZIP_MAX, 12 + z.t * 80, 6 + d * 5),
        k = 1 - Math.exp(-10 * h);
      z.vx += ((dx / d) * sp - z.vx) * k;
      z.vy += ((dy / d) * sp - z.vy) * k;
      z.vz += ((dz / d) * sp - z.vz) * k;
    } else z.vy -= GRAV * 0.5 * h; // web still flying out: keep drifting
    const px = pos.x,
      py = pos.y,
      pz = pos.z;
    pos.x += z.vx * h;
    pos.y += z.vy * h;
    pos.z += z.vz * h;
    wallSlide(z);
    unstick(px, py, pz, z);
    const gh = supportHeight(pos.x, pos.z, pos.y);
    if (pos.y < gh) {
      pos.y = gh;
      if (z.vy < 0) z.vy = 0;
    }
  }
  clampToWorld();
  // stuck behind something, or taking too long: let go with what we have
  if (d < z.best - 0.5) {
    z.best = d;
    z.bestT = z.age;
  } else if (z.age - z.bestT > 0.35 || z.age > 2.2) endZip();
}

// Pose while on a web (swing or zip): the shooting arm reaches up the line, the
// free arm balances, the body leans with the arc, knees tuck on the down-swing.
// Everything eases toward its target, so nothing snaps.
function poseWeb(dt, w, zipping) {
  airT = 1;
  const vx = w.vx,
    vyy = w.vy,
    vz = w.vz,
    hs = Math.hypot(vx, vz);
  if (hs > 1)
    facing += angDiff(Math.atan2(vx, vz), facing) * Math.min(1, dt * 7);
  player.position.copyFrom(pos);
  player.rotation.y = facing;
  blob.setEnabled(true);
  const shadowY = supportHeight(pos.x, pos.z, pos.y + 0.01);
  blob.position.set(pos.x, shadowY + 0.1, pos.z);
  blob.rotation.y = facing;
  const bs = Math.max(0.3, 1 - (pos.y - shadowY) * 0.25);
  blob.scaling.set(bs, 1, bs);
  const k = Math.min(1, dt * 7),
    ka = Math.min(1, dt * 14);
  const rising = clamp(vyy / 12, -1, 1);
  const tgtLean = zipping
    ? 0.5
    : 0.2 + (Math.min(hs, 30) / 30) * 0.35 - rising * 0.2;
  body.rotation.x += (tgtLean - body.rotation.x) * k;
  body.position.y += (0 - body.position.y) * k;
  // shooting arm: aim the shoulder at the anchor in body space
  const dx = w.ax - pos.x,
    dy = w.ay - (pos.y + 1.46),
    dz = w.az - pos.z;
  const c = Math.cos(facing),
    sn = Math.sin(facing);
  const fwd = dx * sn + dz * c,
    right = dx * c - dz * sn,
    r = Math.hypot(fwd, right, dy) || 1;
  const roll = Math.asin(clamp(right / r, -0.85, 0.85));
  let p = Math.atan2(-fwd, -dy);
  if (p > 0.5) p -= Math.PI * 2;
  p = clamp(p, -3.7, 0.4) - body.rotation.x;
  const A = w.arm,
    B = A === armR ? armL : armR,
    side = A === armR ? 1 : -1;
  A.sh.rotation.x += (p - A.sh.rotation.x) * ka;
  A.sh.rotation.z += (roll - A.sh.rotation.z) * ka;
  A.el.rotation.x += (-0.05 - A.el.rotation.x) * ka;
  B.sh.rotation.x += (-0.5 - rising * 0.4 - B.sh.rotation.x) * k;
  B.sh.rotation.z +=
    (-side * (0.5 + 0.4 * Math.max(0, -rising)) - B.sh.rotation.z) * k;
  B.el.rotation.x += (-0.9 - B.el.rotation.x) * k;
  const tuck = zipping ? 0.6 : clamp(-rising, 0, 1);
  legL.hip.rotation.x += (-0.4 - tuck * 0.9 - legL.hip.rotation.x) * k;
  legL.knee.rotation.x += (0.4 + tuck * 1.2 - legL.knee.rotation.x) * k;
  legR.hip.rotation.x += (0.15 - tuck * 0.5 - legR.hip.rotation.x) * k;
  legR.knee.rotation.x += (0.25 + tuck * 0.8 - legR.knee.rotation.x) * k;
}

// ---------------------------------------------------------------- stunts
// Body tricks layered over the normal poses, spun round the waist pivot:
//  · let go on a strong up-swing → front / back / side flip, 360 twirl or
//    corkscrew (a double flip when flung really high); a fast flat release →
//    twirl / corkscrew. Only when there's the air time to finish it.
//  · web zip onto a roof → a tucked vault flip over the rim
//  · fly into a wall off the web → kick off it with a backflip; on the web →
//    plant the feet and push off (see updateSwing)
//  · swinging / flying close along a wall → lean off it and run along it
//  · about to hit a wall → tuck and brace
//  · carving a turn → bank into it; a long fall → dive head-first, pulling
//    out in time for the landing
const TAU = Math.PI * 2;
const TRICKS = {
  frontflip: { x: TAU, dur: 0.62, tuck: 1 },
  backflip: { x: -TAU, dur: 0.68, tuck: 1 },
  sideflip: { z: TAU, dur: 0.66, tuck: 0.7, mirror: true },
  twirl: { y: TAU, dur: 0.6, tuck: 0.15, arms: 1, mirror: true },
  corkscrew: { y: TAU, z: TAU, dur: 0.85, tuck: 0.55, arms: 0.4, mirror: true },
  doubleflip: { x: TAU * 2, dur: 1.0, tuck: 1 },
  vault: { x: TAU, dur: 0.5, tuck: 1 },
};
const trick = { kind: null, t: 0, dur: 1, x: 0, y: 0, z: 0, tuck: 0, arms: 0 };
const srot = { x: 0, y: 0, z: 0 };
let lastTrick = "",
  bank = 0,
  dive = 0,
  wallAmt = 0,
  wallSide = 0,
  wallDir = 1,
  wallPhase = 0,
  wallTimer = 0,
  braceT = 0,
  prevHead = 0;
const wrapAng = (a) => a - TAU * Math.round(a / TAU);
function startTrick(kind) {
  const d = TRICKS[kind],
    s = d.mirror && Math.random() < 0.5 ? -1 : 1;
  trick.kind = kind;
  trick.t = 0;
  trick.dur = d.dur;
  trick.x = d.x || 0;
  trick.y = (d.y || 0) * s;
  trick.z = (d.z || 0) * s;
  trick.tuck = d.tuck || 0;
  trick.arms = d.arms || 0;
  lastTrick = kind;
}
// Seconds until we'd hit whatever is below, at the current vertical speed.
function airTime() {
  const h = Math.max(0, pos.y - supportHeight(pos.x, pos.z, pos.y + 0.01));
  return (vy + Math.sqrt(Math.max(0, vy * vy + 2 * GRAV * h))) / GRAV;
}
function pickTrick(list) {
  const l = list.filter((k) => k !== lastTrick);
  return l[Math.floor(Math.random() * l.length)];
}
// Just let go of a web with a fling: maybe throw a trick.
function stuntOnRelease() {
  if (trick.kind) return;
  const hs = Math.hypot(airVel.x, airVel.z),
    t = airTime();
  let kind = null;
  if (vy > 13 && t > 1.25)
    kind = pickTrick(["doubleflip", "corkscrew", "frontflip"]);
  else if (vy > 6)
    kind =
      Math.random() < 0.8
        ? pickTrick(["frontflip", "backflip", "sideflip", "twirl"])
        : null;
  else if (hs > 22)
    kind = Math.random() < 0.6 ? pickTrick(["twirl", "corkscrew"]) : null;
  if (kind && t > TRICKS[kind].dur + 0.2) startTrick(kind);
}
function mixRot(node, axis, v, a) {
  if (a > 0.001)
    node.rotation[axis] += (v - node.rotation[axis]) * Math.min(1, a);
}
const DIVE_MIN = 1.75, // body tilt in a dive (0 upright, 1.57 flat, 3.14 straight down)
  DIVE_MAX = 2.45;
// The stunt pose goes on top of the walk / air / web pose, which eases from
// where the joints were last frame. Those have to be the joints without the
// stunt pose: left in, the two poses pulled against each other by an amount
// that depends on the frame time, so with frames of 17 and 33 ms the arms
// trembled ~5 degrees every frame on the way down.
const POSE_JOINTS = [armL, armR]
  .flatMap((a) => [
    [a.sh, "x"],
    [a.sh, "z"],
    [a.el, "x"],
  ])
  .concat(
    [legL, legR].flatMap((l) => [
      [l.hip, "x"],
      [l.knee, "x"],
    ]),
  );
const poseBase = POSE_JOINTS.map(() => 0);
let poseMixed = false;
function unmixPose() {
  if (!poseMixed) return;
  poseMixed = false;
  POSE_JOINTS.forEach(([n, ax], i) => (n.rotation[ax] = poseBase[i]));
}
// How long until we come down on something (Infinity: not within T seconds)?
// Follows the arc ahead: what's straight below jumps between roofs and the
// street as they pass underneath.
function landingIn(T) {
  const v = playerVel();
  let above = Infinity; // height over what's below, one step earlier
  for (let t = 0.1; t <= T + 0.01; t += 0.1) {
    const y = pos.y + Math.max(-45 * t, vy * t - 0.5 * GRAV * t * t),
      h = y - supportHeight(pos.x + v.x * t, pos.z + v.z * t, pos.y);
    // (it happened part of the way through this step)
    if (h <= 0) return above < Infinity ? t - (0.1 * -h) / (above - h || 1) : t;
    above = h;
  }
  return Infinity;
}
const landsWithin = (T) => landingIn(T) < Infinity;
let diveOn = false,
  diveV = 0, // speed of the dive blend (it's a critically damped spring)
  diveHold = 0, // after pulling out: how long before diving again
  diveAng = DIVE_MIN; // how far over the body goes in a full dive
const stuntW = { arms: 0, legs: 0 }; // how much the stunt pose has hold of the limbs (for hero.js)
function resetStunts() {
  trick.kind = null;
  stuntW.arms = stuntW.legs = 0;
  srot.x = srot.y = srot.z = 0;
  bank = dive = wallAmt = braceT = 0;
  diveOn = poseMixed = false;
  diveV = diveHold = 0;
  diveAng = DIVE_MIN;
  stuntPivot.rotation.set(0, 0, 0);
}
function updateStunts(dt) {
  if (vehicle || home || swimming || downTimer > 0 || wallClimb) {
    resetStunts();
    return;
  }
  const w = swing || zip,
    air = !!w || !onGround;
  const v = playerVel(),
    hs = Math.hypot(v.x, v.z);
  const hAbove = pos.y - supportHeight(pos.x, pos.z, pos.y + 0.01);

  // the trick in progress (eased spin); cut short by a new web or the ground,
  // then the body unwinds to upright the short way round
  let tuck = 0,
    arms = 0;
  if (trick.kind) {
    trick.t += dt;
    const p = Math.min(1, trick.t / trick.dur),
      e = 0.5 - 0.5 * Math.cos(Math.PI * p),
      b = Math.sin(Math.PI * p);
    srot.x = trick.x * e;
    srot.y = trick.y * e;
    srot.z = trick.z * e;
    tuck = trick.tuck * Math.min(1, b * 1.6);
    arms = trick.arms * b;
    if (p >= 1 || !air || w) {
      trick.kind = null;
      srot.x = wrapAng(srot.x);
      srot.y = wrapAng(srot.y);
      srot.z = wrapAng(srot.z);
    }
  } else {
    const k = Math.min(1, dt * 10);
    srot.x -= srot.x * k;
    srot.y -= srot.y * k;
    srot.z -= srot.z * k;
  }

  // bank into turns (from how fast the travel direction is turning)
  const head = Math.atan2(v.x, v.z);
  let bankT = 0;
  if (air && hs > 6) {
    bankT = clamp(
      -(angDiff(head, prevHead) / Math.max(dt, 1e-3)) * 0.3,
      -0.6,
      0.6,
    );
    if (swing) bankT -= (swing.arm === armR ? 1 : -1) * 0.12; // hang toward the web arm
  }
  prevHead = head;
  bank += (bankT - bank) * Math.min(1, dt * 5);

  // walls beside / ahead (probed ~12× a second, not every frame)
  wallTimer -= dt;
  diveHold -= dt;
  const flipping = !!hero && hero.flipping; // (the landing backflip: no poses on top of it)
  const canDive =
    !w && !onGround && !trick.kind && !chute && vy < -6 && !flipping;
  if (!canDive) diveOn = false;
  if (wallTimer <= 0) {
    wallTimer = 0.08;
    if (canDive) {
      if (diveOn && landsWithin(0.95)) {
        diveOn = false;
        diveHold = 0.5;
      } else if (!diveOn && diveHold <= 0 && !landsWithin(1.25)) diveOn = true;
    }
    wallSide = 0;
    if (air && hs > 7 && hAbove > 2 && !trick.kind && !flipping) {
      const rx = Math.cos(facing),
        rz = -Math.sin(facing),
        y = pos.y + 1;
      if (pointBlocked(pos.x + rx * 1.8, y, pos.z + rz * 1.8)) wallSide = 1;
      else if (pointBlocked(pos.x - rx * 1.8, y, pos.z - rz * 1.8))
        wallSide = -1;
      const la = clamp(hs * 0.3, 2, 7);
      if (pointBlocked(pos.x + (v.x / hs) * la, y, pos.z + (v.z / hs) * la))
        braceT = Math.max(braceT, 0.35);
    }
    if (wallSide) wallDir = wallSide;
  }
  wallAmt += ((wallSide ? 1 : 0) - wallAmt) * Math.min(1, dt * 6);
  braceT = Math.max(0, braceT - dt);

  // long fall: dive head-first, pull out in time to land on the feet
  // (judged from where we'll land, and once out of it we stay out for a bit:
  // judged from the height straight below, the body flipped between diving and
  // upright as rooftops went by)
  const diveT = diveOn ? clamp((-vy - 6) / 10, 0, 1) : 0;
  // head down along the way we're falling: the steeper the fall, the further over
  if (diveOn)
    diveAng +=
      (clamp(Math.PI / 2 + Math.atan2(-vy, hs), DIVE_MIN, DIVE_MAX) - diveAng) *
      (1 - Math.exp(-dt * 3));
  {
    const k = diveT > dive ? 4.5 : onGround ? 14 : w ? 10 : 5.5,
      e = dive - diveT,
      j = (diveV + k * e) * dt,
      ex = Math.exp(-k * dt);
    dive = diveT + (e + j) * ex;
    diveV = (diveV - k * j) * ex;
  }

  stuntPivot.rotation.set(
    srot.x + dive * diveAng,
    srot.y,
    srot.z + bank + wallDir * 0.55 * wallAmt,
  );

  // limbs on top of the pose (the arm holding a web is left alone)
  const A = w ? w.arm : null,
    gunArm = aiming || aimTimer > 0;
  const tk = Math.max(tuck, Math.min(1, braceT / 0.35) * 0.8);
  const ao = Math.max(arms, dive) * (1 - tk); // arms out: twirls, spread-eagle dive
  const wr = wallAmt * (1 - tk); // running along a wall
  // (only while there's a stunt pose: the fight / slope poses that come after
  // this one ease from the joints as they left them)
  poseMixed = Math.max(tk, ao, wr, dive) > 0.01;
  stuntW.arms = clamp(Math.max(tk, ao), 0, 1);
  stuntW.legs = clamp(Math.max(tk, wr, dive), 0, 1);
  if (poseMixed)
    POSE_JOINTS.forEach(([n, ax], i) => (poseBase[i] = n.rotation[ax]));
  if (tk > 0.01) {
    mixRot(legL.hip, "x", -1.6, tk);
    mixRot(legR.hip, "x", -1.5, tk);
    mixRot(legL.knee, "x", 2.1, tk);
    mixRot(legR.knee, "x", 2.0, tk);
    if (A !== armL) {
      mixRot(armL.sh, "x", -0.9, tk);
      mixRot(armL.sh, "z", -0.35, tk);
      mixRot(armL.el, "x", -1.5, tk);
    }
    if (A !== armR && !gunArm) {
      mixRot(armR.sh, "x", -0.9, tk);
      mixRot(armR.sh, "z", 0.35, tk);
      mixRot(armR.el, "x", -1.5, tk);
    }
  }
  if (ao > 0.01) {
    // (swept back a little in a dive)
    const az = 1.4 - 0.35 * dive,
      ax = -0.3 + 0.65 * dive;
    if (A !== armL) {
      mixRot(armL.sh, "z", -az, ao);
      mixRot(armL.sh, "x", ax, ao);
      mixRot(armL.el, "x", -0.2, ao);
    }
    if (A !== armR && !gunArm) {
      mixRot(armR.sh, "z", az, ao);
      mixRot(armR.sh, "x", ax, ao);
      mixRot(armR.el, "x", -0.2, ao);
    }
  }
  if (wr > 0.01) {
    wallPhase += dt * 13;
    const s1 = Math.sin(wallPhase);
    mixRot(legL.hip, "x", -0.4 - s1 * 0.8, wr);
    mixRot(legR.hip, "x", -0.4 + s1 * 0.8, wr);
    mixRot(legL.knee, "x", 0.6 + Math.max(0, s1) * 1.0, wr);
    mixRot(legR.knee, "x", 0.6 + Math.max(0, -s1) * 1.0, wr);
  }
  if (dive > 0.01) {
    // legs trailing in the dive
    mixRot(legL.hip, "x", 0.25, dive);
    mixRot(legR.hip, "x", 0.1, dive);
    mixRot(legL.knee, "x", 0.5, dive);
    mixRot(legR.knee, "x", 0.3, dive);
  }
}

// Swimming: on foot, at the surface of open water (river away from bridges,
// pond, sea). Slower, the gun goes away, the body sits half under the water
// tilted forward doing a front crawl; Space kicks up onto a bank / wall.
let swimming = false,
  swimMove = 0,
  swimPhase = 0,
  lastSplashAt = 0;
// Diving: Space in the water takes you under (see updateDive).
let diving = false,
  breath = 1, // 1 = full lungs … 0 = out of air (AIR_TIME seconds of it)
  divePitch = 0, // the body tipped head down (+) / up (−) the way you're swimming
  diveArmed = false, // (Space has been let go since the dive: now it means "up")
  bubbleT = 0,
  strokeT = 0,
  drownT = 0,
  spaceHold = false; // (Space still down from the dive / surfacing: ignored until it's let go)
const diveVel = new V3(0, 0, 0);
const AIR_TIME = 45,
  DIVE_SINK = 1.0; // (the hips sit this far up the body from its feet)
let stepF = 1, // stepping forward (1) … back (-1), and right (1) … left (-1), of where we face
  stepR = 0,
  stepSlow = false; // squared up to something (aiming, blocking, fighting): side steps
let airT = 0,
  landT = 0; // air-pose blend (0 grounded … 1 airborne), landing crouch (decays)
function easeRot(node, axis, v, k) {
  node.rotation[axis] += (v - node.rotation[axis]) * k;
}

// ---------------------------------------------------------------- wall climbing
// With the web shooter out, walking (or flying) square into the wall of a
// building or house sticks you to it: W / S climb up and down it, A / D go
// sideways along it (and round its corners), Shift climbs faster, Space leaps
// off. Climb past the top and you pull yourself up onto the roof; climb down
// to the ground and you step off. The body uses the character's climbing clip
// (the one for the mountains' steep faces), stood upright against the wall.
const CLIMB_SPEED = 2.4,
  CLIMB_FAST = 5.5, // (Shift)
  WALL_GAP = RADIUS + 0.02; // the body's centre line from the wall while on it
let wallClimb = null, // { nx, nz, jumpHeld }: on a wall (nx, nz: its outward normal)
  wallCool = 0, // s after leaving a wall before one can catch you again
  wallPush = 0, // s spent walking into a wall (on the ground it takes a moment to grab it)
  climbPhase = 0, // the rig's hand over hand (when there's no climbing clip)
  pullT = 0; // s left of pulling up over the top of a wall
const PULL_TIME = 0.3,
  pullFrom = new V3(0, 0, 0); // where the body was, hanging on the wall
// The nearest wall face round (x, z), within r, of anything solid between
// heights y0 and y1: its outward normal, distance, top and width in wallHit
// (false if there's none).
const wallHit = { nx: 0, nz: 0, d: 0, top: 0, wide: 0 };
function wallNear(x, z, y0, y1, r) {
  let bd = r,
    found = false;
  for (const b of query(x - r, x + r, z - r, z + r)) {
    if (b.vehicle || b.walkOver || b.maxY <= y0 || b.minY >= y1) continue;
    const at = toLocal(b, x, z),
      dx = at.x - clamp(at.x, b.lx0, b.lx1),
      dz = at.z - clamp(at.z, b.lz0, b.lz1),
      d = Math.hypot(dx, dz);
    if (d < 1e-4) continue; // (inside it: not a wall we're on)
    // (boxes stacked in one face, like a pitched roof's steps over its gable
    // end: the face's top is the highest of them)
    if (found && d >= bd - 0.05 && d < bd + 0.05)
      wallHit.top = Math.max(wallHit.top, b.maxY);
    if (d >= bd) continue;
    const near = found && d >= bd - 0.05;
    bd = d;
    found = true;
    const q = b.rot; // (local → world, as pushOut does it)
    wallHit.nx = q ? (dx * q.c + dz * q.s) / d : dx / d;
    wallHit.nz = q ? (-dx * q.s + dz * q.c) / d : dz / d;
    wallHit.d = d;
    wallHit.top = near ? Math.max(wallHit.top, b.maxY) : b.maxY;
    wallHit.wide = Math.max(wallHit.wide * (near ? 1 : 0), b.lx1 - b.lx0, b.lz1 - b.lz0);
  }
  return found;
}
// Pushing into a wall (ix, iz: the way we're going) with the web shooter out:
// grab it, if it's a real wall (wide, and going on up past your head: not a
// post, a kerb or a low wall you'd hop over).
function tryWallCatch(dt, ix, iz, ground) {
  const il = Math.hypot(ix, iz);
  if (
    weapon !== "web" ||
    wallCool > 0 ||
    home ||
    swimming ||
    downTimer > 0 ||
    meleeLocked() ||
    il < 1e-4 ||
    !wallNear(pos.x, pos.z, pos.y + 0.4, pos.y + 1.6, RADIUS + 0.15) ||
    -(ix * wallHit.nx + iz * wallHit.nz) / il < 0.6 ||
    wallHit.wide < 1.2
  ) {
    wallPush = 0;
    return false;
  }
  const nx = wallHit.nx,
    nz = wallHit.nz,
    d = wallHit.d;
  if (!wallNear(pos.x, pos.z, pos.y + 2.0, pos.y + 2.8, RADIUS + 0.4)) {
    wallPush = 0;
    return false;
  }
  if (ground && (wallPush += dt) < 0.12) return false;
  wallPush = 0;
  pos.x += nx * (WALL_GAP - d);
  pos.z += nz * (WALL_GAP - d);
  if (ground) pos.y += 0.1;
  wallClimb = { nx, nz, jumpHeld: !!keys.Space };
  onGround = false;
  vy = 0;
  airVel.x = airVel.z = 0;
  pushX = pushZ = 0;
  webAir = false;
  return true;
}
// Let go of the wall: falling (leap: pushed off it and up), or stood on the
// ground / a roof.
function leaveWall(how, up = 0, side = 0) {
  const w = wallClimb;
  wallClimb = null;
  wallCool = how === "leap" ? 0.45 : 0.3;
  visOff = null;
  if (how === "stand") {
    onGround = true;
    vy = 0;
    return;
  }
  onGround = false;
  if (how === "leap") {
    // away from the wall, carried on sideways; up if you were climbing
    vy = up > 0 ? 9.5 : 6.5;
    airVel.x = w.nx * 7 - w.nz * side * 4;
    airVel.z = w.nz * 7 + w.nx * side * 4;
    facing = Math.atan2(airVel.x, airVel.z);
    webAir = true;
    landIn = Infinity;
    landInT = 0;
  } else vy = 0;
}
// Is there room to stand at (x, y, z)? (for pulling up over the top)
function roomAt(x, y, z) {
  if (ceilingAt(x, z, y) < y + HEIGHT) return false;
  for (const b of query(x - RADIUS, x + RADIUS, z - RADIUS, z + RADIUS)) {
    if (b.vehicle || b.walkOver || b.maxY <= y + STEP || b.minY >= y + HEIGHT)
      continue;
    if (circleHit(b, x, z, 0.15)) return false; // (just clear of: the push-out sees to the rest)
  }
  return true;
}
function updateWallClimb(dt) {
  const w = wallClimb;
  // web shooter put away, in a car, knocked down...: let go
  if (weapon !== "web" || vehicle || home || downTimer > 0)
    return leaveWall("fall");
  const tx = -w.nz,
    tz = w.nx; // along the wall: your right as you face it
  // A / D as the camera sees them (from behind you, as usual: your right)
  const camSide = Math.cos(yaw) * tx - Math.sin(yaw) * tz;
  const up =
      (keys.KeyW || keys.ArrowUp ? 1 : 0) - (keys.KeyS || keys.ArrowDown ? 1 : 0),
    side =
      ((keys.KeyD || keys.ArrowRight ? 1 : 0) -
        (keys.KeyA || keys.ArrowLeft ? 1 : 0)) *
      (camSide < -0.2 ? -1 : 1);
  if (keys.Space && !w.jumpHeld) return leaveWall("leap", up, side);
  w.jumpHeld = !!keys.Space;
  const sp = keys.ShiftLeft || keys.ShiftRight ? CLIMB_FAST : CLIMB_SPEED,
    l = Math.hypot(up, side),
    px = pos.x,
    py = pos.y,
    pz = pos.z;
  if (l > 0) {
    pos.y += (up / l) * sp * dt;
    const ds = (side / l) * sp * 0.8 * dt;
    pos.x += tx * ds;
    pos.z += tz * ds;
    // (stop under anything overhead: a balcony, a ledge)
    if (pos.y > py) {
      const c = ceilingAt(pos.x, pos.z, py);
      if (pos.y + HEIGHT > c) pos.y = Math.max(py, c - HEIGHT);
    }
    collideHoriz(pos);
  }
  // still on the wall? (sideways off the end of it: stay at the end)
  const band = () =>
    wallNear(pos.x, pos.z, pos.y + 0.3, pos.y + 1.5, WALL_GAP + 0.5);
  let on = band();
  if (!on && (pos.x !== px || pos.z !== pz)) {
    pos.x = px;
    pos.z = pz;
    on = band();
  }
  if (!on) return leaveWall("fall");
  // hold on at arm's length (round a corner the wall turns with you)
  pos.x += wallHit.nx * (WALL_GAP - wallHit.d);
  pos.z += wallHit.nz * (WALL_GAP - wallHit.d);
  w.nx = wallHit.nx;
  w.nz = wallHit.nz;
  const top = wallHit.top;
  // over the top: pull yourself up onto whatever's there (a flat roof, the
  // first steps of a pitched one)
  if (up > 0 && top < pos.y + 1.4) {
    const x = pos.x - w.nx * (WALL_GAP + 0.55),
      z = pos.z - w.nz * (WALL_GAP + 0.55),
      gy = supportHeight(x, z, top + 0.6);
    if (gy >= top - 0.05 && roomAt(x, gy, z)) {
      pullFrom.copyFrom(player.position); // (the body rises from the wall onto it)
      pullT = PULL_TIME;
      pos.set(x, gy, z);
      leaveWall("stand");
      landT = 0.45; // (up on one knee for a moment)
      sfx.land(8);
      return;
    }
    // nowhere to stand, and no more wall above: hang on at the top
    if (!wallNear(pos.x, pos.z, pos.y + 1.4, pos.y + 2.2, WALL_GAP + 0.5))
      pos.y = Math.min(pos.y, Math.max(py, top - 1.4));
  }
  // down to the ground: step off
  const g = supportHeight(pos.x, pos.z, pos.y);
  if (pos.y <= g) {
    pos.y = g;
    return leaveWall("stand");
  }
  climbPhase += Math.hypot(pos.x - px, pos.y - py, pos.z - pz) * 2.6;
  placeWallBody(dt, l > 0);
}
// The body on the wall: facing it, hands on it (the climbing clip lays itself
// on the wall in front of the player's origin; the rig is posed hand over
// hand, for when there's no clip).
function placeWallBody(dt, moving) {
  const w = wallClimb;
  facing += angDiff(Math.atan2(-w.nx, -w.nz), facing) * Math.min(1, dt * 12);
  airT = landT = vy = climbSl = climbS = 0;
  climbMul = 1;
  moveAmt += ((moving ? 0.6 : 0) - moveAmt) * Math.min(1, dt * 10);
  const gap = hero && hero.canClimb ? WALL_GAP - 0.05 : WALL_GAP - 0.3;
  player.position.set(pos.x - w.nx * gap, pos.y, pos.z - w.nz * gap);
  player.rotation.y = facing;
  visY = pos.y;
  visOff = null;
  const sh = supportHeight(pos.x, pos.z, pos.y + 0.01);
  blob.setEnabled(true);
  blob.position.set(pos.x, sh + 0.1, pos.z);
  blob.rotation.y = facing;
  const bs = Math.max(0.3, 1 - (pos.y - sh) * 0.25);
  blob.scaling.set(bs, 1, bs);
  const s = Math.sin(climbPhase),
    a = Math.max(0, s),
    b = Math.max(0, -s),
    k = Math.min(1, dt * 14);
  easeRot(body, "x", 0.12, k);
  body.position.y = 0;
  easeRot(armL.sh, "x", -2.5 + 0.45 * s, k);
  easeRot(armR.sh, "x", -2.5 - 0.45 * s, k);
  easeRot(armL.sh, "z", -0.35, k);
  easeRot(armR.sh, "z", 0.35, k);
  easeRot(armL.el, "x", -0.5 - 0.5 * b, k);
  easeRot(armR.el, "x", -0.5 - 0.5 * a, k);
  easeRot(legL.hip, "x", -0.55 - 0.45 * a, k);
  easeRot(legR.hip, "x", -0.55 - 0.45 * b, k);
  easeRot(legL.knee, "x", 0.9 + 0.6 * a, k);
  easeRot(legR.knee, "x", 0.9 + 0.6 * b, k);
}

function updatePlayer(dt) {
  unmixPose();
  slopeMoving = false;
  wallCool = Math.max(0, wallCool - dt);
  if (swing || zip) wallClimb = null; // (a web shot off the wall)
  if (wallClimb) {
    swimming = false;
    updateWallClimb(dt);
    if (wallClimb) return;
  }
  if (swing || zip) {
    if (swing) updateSwing(dt);
    else updateZip(dt);
    if (swing || zip) poseWeb(dt, swing || zip, !swing);
    else {
      player.position.copyFrom(pos);
      player.rotation.y = facing;
    }
    swimming = false;
    return;
  }
  if (diving) {
    updateDive(dt);
    if (diving) return;
  }
  const wasSwimming = swimming;
  swimming = !home && onGround && pos.y < 0.3 && inWater(pos.x, pos.z);
  if (swimming) {
    aiming = false;
    firing = false;
    aimTimer = 0;
    if (!wasSwimming && performance.now() - lastSplashAt > 600) {
      sfx.splash(4);
      lastSplashAt = performance.now();
    }
  }
  gun.setEnabled(weapon === "gun" && !swimming);
  const fwdX = Math.sin(yaw),
    fwdZ = Math.cos(yaw),
    rightX = Math.cos(yaw),
    rightZ = -Math.sin(yaw);
  let mx = 0,
    mz = 0;
  const downed = downTimer > 0; // thrown from a crash: lie there for a moment
  if (downed) downTimer -= dt;
  if (!downed) {
    if (keys.KeyW || keys.ArrowUp) {
      mx += fwdX;
      mz += fwdZ;
    }
    if (keys.KeyS || keys.ArrowDown) {
      mx -= fwdX;
      mz -= fwdZ;
    }
    if (keys.KeyD || keys.ArrowRight) {
      mx += rightX;
      mz += rightZ;
    }
    if (keys.KeyA || keys.ArrowLeft) {
      mx -= rightX;
      mz -= rightZ;
    }
  }
  if (meleeLocked()) mx = mz = 0; // a strike / dodge is moving the body
  const len = Math.hypot(mx, mz);
  const blocking = meleeBlocking();
  const running = (keys.ShiftLeft || keys.ShiftRight) && !aiming && !blocking;
  const speed = swimming
    ? running
      ? 3.6
      : 2.3
    : aiming || blocking
      ? 2.6
      : running
        ? 9
        : 4.2;
  const gunUp = aiming || aimTimer > 0;

  // momentum left over from a web swing / zip carries us through the air; the
  // keys steer it (and can slow it) but can't push it past a run
  const flying = !onGround && (airVel.x !== 0 || airVel.z !== 0);
  let dx = 0,
    dz = 0;
  climbSl = 0;
  climbMul = 1;
  if (flying) {
    if (len > 0) {
      const cap = Math.max(Math.hypot(airVel.x, airVel.z), 9);
      airVel.x += (mx / len) * 14 * dt;
      airVel.z += (mz / len) * 14 * dt;
      const hs = Math.hypot(airVel.x, airVel.z);
      if (hs > cap) {
        airVel.x *= cap / hs;
        airVel.z *= cap / hs;
      }
    }
    // mouse steering carries on between swings (same feel as on the web)
    const turn =
      Math.hypot(airVel.x, airVel.z) > 4
        ? mouseSteer(airVel.x, airVel.z, false) * 0.8 * dt
        : 0;
    if (turn) {
      const c = Math.cos(turn),
        sn = Math.sin(turn),
        nvx = airVel.x * c + airVel.z * sn;
      airVel.z = -airVel.x * sn + airVel.z * c;
      airVel.x = nvx;
    }
    const ak = Math.exp(-0.12 * dt);
    airVel.x *= ak;
    airVel.z *= ak;
    dx += airVel.x * dt;
    dz += airVel.z * dt;
  } else if (len > 0) {
    // up in the mountains: hard going up the steep stuff
    let climb = 1;
    if (realm && onGround) {
      const sl = footSlope(mx / len, mz / len);
      climbSl = sl;
      if (sl > 0.35) climb = clamp(1 - (sl - 0.35) * 0.55, 0.38, 1);
      if (sl < -0.6) climb = 0.7; // picking your way down
      // the steep faces: climbing, hand over hand, up or down them — at a
      // climber's pace along the rock (the climbing clips are matched to it)
      const steep = smooth(0.8, 1.0, Math.abs(sl));
      if (steep > 0) {
        const along = (running ? 1.3 : 0.9) / Math.sqrt(1 + sl * sl);
        climb += (Math.min(climb, along / speed) - climb) * steep;
      }
    }
    climbMul = climb;
    dx += (mx / len) * speed * dt * climb;
    dz += (mz / len) * speed * dt * climb;
  }
  dx += pushX * dt;
  dz += pushZ * dt;
  {
    const mv = meleeVel(); // lunges, dodges, knock-back in a fist fight
    dx += mv.x * dt;
    dz += mv.z * dt;
  }
  const pk = Math.exp(-4 * dt);
  pushX *= pk;
  pushZ *= pk;
  const sx = pos.x,
    sz = pos.z,
    wantX = dx,
    wantZ = dz;
  const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.15));
  for (let i = 0; i < n; i++) {
    pos.x += dx / n;
    pos.z += dz / n;
    collideHoriz(pos);
    if (onGround) {
      const g = supportHeight(pos.x, pos.z, pos.y);
      if (g > pos.y) pos.y = g;
    }
  }
  // web shooter out, pushing (or flying) into a wall: stick to it
  if (!downed && !gunUp && (len > 0 || flying)) {
    if (
      tryWallCatch(
        dt,
        len > 0 ? mx : airVel.x,
        len > 0 ? mz : airVel.z,
        onGround,
      )
    ) {
      placeWallBody(dt, false);
      return;
    }
  } else wallPush = 0;
  // flew into a wall: keep the speed along it, lose only the part going into it
  if (flying) {
    const gx = wantX - (pos.x - sx),
      gz = wantZ - (pos.z - sz),
      gl = Math.hypot(gx, gz);
    if (gl > 1e-4) {
      const vn = (airVel.x * gx + airVel.z * gz) / gl;
      if (vn > 0) {
        airVel.x -= (gx / gl) * vn;
        airVel.z -= (gz / gl) * vn;
        // hit a wall hard off the web: kick off it with a backflip
        if (vn > 9 && pos.y - supportHeight(pos.x, pos.z, pos.y + 0.01) > 3) {
          const k = vn * 0.45 + 2;
          airVel.x -= (gx / gl) * k;
          airVel.z -= (gz / gl) * k;
          vy = Math.max(vy, 6.5);
          startTrick("backflip");
          shake = Math.max(shake, 0.12);
        }
      }
    }
  }
  // bump into pedestrians
  for (const p of peds) {
    if (
      p.state === "down" ||
      Math.abs(p.x - pos.x) > 1 ||
      Math.abs(p.z - pos.z) > 1 ||
      aboveGround() > 1.5
    )
      continue;
    const ddx = pos.x - p.x,
      ddz = pos.z - p.z,
      d = Math.hypot(ddx, ddz);
    if (d < 0.7 && d > 0.01) {
      pos.x += (ddx / d) * (0.7 - d) * 0.5;
      pos.z += (ddz / d) * (0.7 - d) * 0.5;
    }
  }
  if (gunUp) {
    // face the point under the crosshair (not just the camera yaw — the
    // camera sits over the right shoulder, so they differ up close)
    const { o, d } = aimRay();
    poseToward(o.x + d.x * 30, o.y + d.y * 30, o.z + d.z * 30, dt);
  } else if (flying && Math.hypot(airVel.x, airVel.z) > 2)
    facing +=
      angDiff(Math.atan2(airVel.x, airVel.z), facing) * Math.min(1, dt * 6);
  else if (len > 0)
    facing += angDiff(Math.atan2(mx, mz), facing) * Math.min(1, dt * 12);
  {
    const mf = meleeFacing();
    if (mf !== null && (meleeLocked() || !gunUp)) facing = mf;
    // which way we're stepping compared to where we face
    if (len > 0) {
      const c = Math.cos(facing),
        sn = Math.sin(facing);
      stepF = (mx * sn + mz * c) / len;
      stepR = (mx * c - mz * sn) / len;
    }
    stepSlow =
      (gunUp || blocking || mf !== null) && (aiming || blocking || stepF < 0.6);
  }
  moveAmt +=
    ((len > 0 ? (running ? 1 : 0.6) : 0) - moveAmt) * Math.min(1, dt * 10);
  updateSprintTip(
    dt,
    onGround && len > 0 && !running && !swimming && !aiming && !downed,
    onGround && len > 0 && running && !swimming,
  );

  if (!keys.Space) spaceHold = false;
  if (onGround && keys.Space && !spaceHold && !downed && !meleeLocked()) {
    // in the water: under you go, right from the shore (by a wall or a jetty: up onto it)
    if (swimming && diveSpot()) {
      startDive();
      return;
    }
    vy = swimming ? 6.8 : 7.2;
    onGround = false;
  }
  const vyWas = onGround ? null : vy;
  vy = Math.max(-45, vy - GRAV * dt);
  updateChute(dt);
  const gh = supportHeight(pos.x, pos.z, pos.y);
  // in the air, move at the frame's average speed: using the speed at its end
  // made long frames fall further than short ones (an uneven, jittery fall)
  let ny = pos.y + (vyWas === null ? vy : (vyWas + vy) / 2) * dt;
  if (vy > 0) {
    const c = ceilingAt(pos.x, pos.z, pos.y);
    if (ny + HEIGHT > c) {
      ny = c - HEIGHT;
      vy = 0;
    }
  }
  if (!onGround && vy <= 0 && ny <= gh) touchDown(-vy, airVel.x, airVel.z);
  if (vy <= 0 && ny <= gh) {
    pos.y = gh;
    vy = 0;
    onGround = true;
    airVel.x = airVel.z = 0;
  } else if (onGround && vy <= 0 && pos.y - gh < 0.45) {
    pos.y = gh;
    vy = 0;
  } else {
    pos.y = ny;
    onGround = false;
  }
  clampToWorld();

  for (const t of traffic) {
    const ddx = pos.x - t.vx,
      ddz = pos.z - t.vz,
      d = Math.hypot(ddx, ddz);
    if (d < 2.6 && d > 0.01 && aboveGround() < 1.5 && Math.abs(t.box.minY - pos.y) < 2.5) {
      pos.x += (ddx / d) * (2.6 - d);
      pos.z += (ddz / d) * (2.6 - d);
    }
  }

  // Stairs and kerbs: the body glides up and down each step instead of popping
  // (physics stays exactly on the tread; only what you see is smoothed). It's
  // smoothed relative to the ground, so plain slopes are followed exactly.
  {
    // Up on something built over the land (a bridge deck, a pier, a floor),
    // the land below isn't what you walk on: hold the reference where it was,
    // so a hill falling away under a bridge doesn't drag the body down with it.
    const land = terrainH(pos.x, pos.z),
      built = onGround && visRef !== null && pos.y - land > 0.6,
      gref = built ? visRef : land;
    if (visOff !== null && visRef !== null && built !== visBuilt) visOff -= gref - visRef; // (no jump as you step on or off)
    visRef = gref;
    visBuilt = built;
    const off = pos.y - gref;
    if (
      visOff === null ||
      !onGround ||
      swimming ||
      Math.abs(off - visOff) > 0.9
    )
      visOff = off;
    else visOff += (off - visOff) * (1 - Math.exp(-dt * 11));
    const vy0 = visY;
    visY = gref + visOff;
    // how much we're climbing (+) or descending (−) per metre walked
    const hv = len > 0 ? speed : 0;
    const want =
      onGround && hv > 0.5 && vy0 !== null && dt > 0
        ? clamp((visY - vy0) / dt / hv / 0.45, -1, 1)
        : 0;
    climbS += (want - climbS) * (1 - Math.exp(-dt * 7));
  }
  player.position.copyFrom(pos);
  player.position.y = visY;
  if (pullT > 0) {
    // pulling up over the top of a wall: the body rises from it onto the roof
    pullT = Math.max(0, pullT - dt);
    const u = 1 - pullT / PULL_TIME,
      e = u * u * (3 - 2 * u);
    player.position.x = pullFrom.x + (pos.x - pullFrom.x) * e;
    player.position.y = pullFrom.y + (visY - pullFrom.y) * e;
    player.position.z = pullFrom.z + (pos.z - pullFrom.z) * e;
  }
  player.rotation.y = facing;
  const shadowY = supportHeight(pos.x, pos.z, pos.y + 0.01);
  blob.position.set(pos.x, shadowY + 0.1, pos.z);
  blob.rotation.y = facing;
  const s = Math.max(0.3, 1 - (pos.y - shadowY) * 0.25);
  blob.scaling.set(s, 1, s);

  if (swimming) {
    airT = 0;
    landT = 0;
    poseSwim(dt, len > 0, running);
    return;
  }
  blob.setEnabled(true);
  const stepBefore = Math.floor(walkPhase / Math.PI);
  walkPhase +=
    dt * (running ? 11 : 7.5) * (len > 0 ? 1 : 0) * Math.max(0.5, climbMul);
  if (
    onGround &&
    len > 0 &&
    !downed &&
    Math.floor(walkPhase / Math.PI) !== stepBefore
  )
    sfx.footstep(running);
  // Pose = walk cycle blended with an air pose (knees tucked rising, legs reaching
  // and arms out falling), plus a landing crouch; every joint eases toward it.
  airT += ((onGround ? 0 : 1) - airT) * Math.min(1, dt * (onGround ? 16 : 8));
  landT = Math.max(0, landT - dt * 3);
  const cUp = Math.max(0, climbS),
    cDn = Math.max(0, -climbS); // climbing / descending steps
  const a = moveAmt * 0.75,
    sw = Math.sin(walkPhase),
    g = 1 - airT,
    au = airT,
    L = landT;
  const up = clamp(vy / 9, -1, 1) * 0.5 + 0.5,
    fall = au * (1 - up);
  const k = Math.min(1, dt * 18);
  easeRot(
    legL.hip,
    "x",
    -sw * a * g +
      au * (-0.75 * up - 0.15 * (1 - up)) -
      L * 0.75 -
      Math.max(0, sw) * g * (cUp * 0.6 + cDn * 0.15),
    k,
  );
  easeRot(
    legR.hip,
    "x",
    sw * a * g +
      au * (-0.15 * up + 0.2 * (1 - up)) -
      L * 0.55 -
      Math.max(0, -sw) * g * (cUp * 0.6 + cDn * 0.15),
    k,
  );
  easeRot(
    legL.knee,
    "x",
    Math.max(0, Math.sin(walkPhase + 1.2)) * a * 1.3 * g +
      au * (1.15 * up + 0.35 * (1 - up)) +
      L * 1.3 +
      (Math.max(0, sw) * (cUp * 0.9 + cDn * 0.35) + cDn * 0.18) * g,
    k,
  );
  easeRot(
    legR.knee,
    "x",
    Math.max(0, -Math.sin(walkPhase + 1.2)) * a * 1.3 * g +
      au * (0.55 * up + 0.25 * (1 - up)) +
      L * 1.1 +
      (Math.max(0, -sw) * (cUp * 0.9 + cDn * 0.35) + cDn * 0.18) * g,
    k,
  );
  easeRot(armL.sh, "x", sw * a * 0.9 * g - au * (0.45 + 0.9 * (1 - up)), k);
  easeRot(armL.sh, "z", -0.16 - fall * 0.9, k);
  easeRot(armL.el, "x", (-0.3 - moveAmt * 0.5) * g - au * 0.6, k);
  if (gunUp) {
    armR.sh.rotation.x = -Math.PI / 2 - aimElev;
    armR.sh.rotation.z = 0.05;
    armR.el.rotation.x = 0;
    if (weapon === "gun" && GUN().two) poseLongGun();
  } else {
    easeRot(armR.sh, "x", -sw * a * 0.9 * g - au * (0.45 + 0.9 * (1 - up)), k);
    easeRot(armR.sh, "z", 0.16 + fall * 0.9, k);
    easeRot(armR.el, "x", (-0.3 - moveAmt * 0.5) * g - au * 0.6, k);
  }
  aimTimer = Math.max(0, aimTimer - dt);
  body.position.y =
    (Math.abs(Math.cos(walkPhase)) * 0.05 * moveAmt +
      Math.sin(performance.now() / 500) * 0.006) *
      g -
    L * 0.24;
  // thrown: tumble flat onto the back, then get up again
  const lean = downed
    ? -1.5
    : L * 0.35 + fall * 0.12 + cUp * 0.13 * g - cDn * 0.04 * g;
  body.rotation.x +=
    (lean - body.rotation.x) * Math.min(1, dt * (downed ? 7 : 5));
  if (downed) {
    body.position.y = 0.12;
    legL.hip.rotation.x = -0.3;
    legR.hip.rotation.x = 0.15;
    legL.knee.rotation.x = 0.5;
    legR.knee.rotation.x = 0.2;
    armL.sh.rotation.x = -2.4;
    armR.sh.rotation.x = -2.1;
  }
  slopeMoving = len > 0 && !downed && onGround && !swimming;
}
// The slope underfoot along (dx, dz): the land's, unless you're up on
// something built over it (a bridge deck, a pier, a floor), which is level
// whatever the hillside below is doing.
function footSlope(dx, dz) {
  if (pos.y - terrainH(pos.x, pos.z) > 0.6) return 0;
  return terrainSlope(pos.x, pos.z, dx, dz);
}
// Up in the mountains the body follows the ground: leaning into a hike up a
// slope (high knees, arms pumping), down on all fours scrambling up the steep
// faces (hands reaching up the rock in turn, knees pushing), crouched and
// leaning back with arms out for balance coming down. Blended over the walk.
let climbSl = 0,
  slopeMoving = false,
  climbMul = 1,
  slHike = 0,
  slCrawl = 0,
  slDown = 0;
function poseSlope(dt, moving) {
  const k = Math.min(1, dt * 6);
  const sl = moving ? climbSl : 0;
  slHike += (smooth(0.3, 0.7, sl) - slHike) * k;
  slCrawl += (smooth(0.8, 1.25, sl) - slCrawl) * k;
  slDown += (smooth(0.3, 0.85, -sl) - slDown) * k;
  body.position.z = 0;
  if (slHike + slCrawl + slDown < 0.01 || slopeGunUp() || strikeLocked())
    return;
  const s = Math.sin(walkPhase),
    s2 = Math.sin(walkPhase + 1.2);
  const mix = (node, axis, v, w) => {
    if (w > 0.001) node.rotation[axis] += (v - node.rotation[axis]) * w;
  };
  const H = slHike * (1 - slCrawl),
    C = slCrawl,
    D = slDown;
  if (H > 0.001) {
    mix(body, "x", 0.34, H);
    mix(armL.sh, "x", 0.7 * s - 0.35, H);
    mix(armR.sh, "x", -0.7 * s - 0.35, H);
    mix(armL.el, "x", -1.0, H);
    mix(armR.el, "x", -1.0, H);
    mix(legL.hip, "x", -0.65 * s - 0.25, H);
    mix(legR.hip, "x", 0.65 * s - 0.25, H);
    mix(legL.knee, "x", 0.35 + 0.95 * Math.max(0, s2), H);
    mix(legR.knee, "x", 0.35 + 0.95 * Math.max(0, -s2), H);
  }
  if (C > 0.001) {
    // Flat on your chest along the face (tipped forward from the feet by
    // 90° minus the slope's angle, so the body lies parallel to it), held off
    // the snow by the body's thickness along the slope's normal; arms reach
    // up the slope hand over hand, knees bent and splayed out like a
    // spider's, drawing up in turn.
    const a = Math.atan(Math.max(climbSl, 0.7));
    mix(body, "x", Math.PI / 2 - a, C);
    body.position.y += 0.3 * Math.cos(a) * C;
    body.position.z = -0.3 * Math.sin(a) * C;
    const sl = Math.max(0, s),
      sr = Math.max(0, -s);
    mix(armL.sh, "x", -2.85 + 0.5 * s, C);
    mix(armR.sh, "x", -2.85 - 0.5 * s, C);
    mix(armL.sh, "z", -0.5, C);
    mix(armR.sh, "z", 0.5, C);
    mix(armL.el, "x", -0.45 - 0.5 * sr, C);
    mix(armR.el, "x", -0.45 - 0.5 * sl, C);
    mix(legL.hip, "x", -0.3 - 0.25 * sl, C);
    mix(legR.hip, "x", -0.3 - 0.25 * sr, C);
    mix(legL.hip, "z", -(0.45 + 0.5 * sl), C);
    mix(legR.hip, "z", 0.45 + 0.5 * sr, C);
    mix(legL.knee, "x", 0.55 + 0.7 * sl, C);
    mix(legR.knee, "x", 0.55 + 0.7 * sr, C);
  }
  if (D > 0.001) {
    mix(body, "x", -0.24, D);
    body.position.y += -0.14 * D;
    mix(armL.sh, "x", -0.55, D);
    mix(armR.sh, "x", -0.55, D);
    mix(armL.sh, "z", -0.75, D);
    mix(armR.sh, "z", 0.75, D);
    mix(armL.el, "x", -0.45, D);
    mix(armR.el, "x", -0.45, D);
    mix(legL.hip, "x", -0.4 * s - 0.25, D);
    mix(legR.hip, "x", 0.4 * s - 0.25, D);
    mix(legL.knee, "x", 0.65 + 0.4 * Math.max(0, s2), D);
    mix(legR.knee, "x", 0.65 + 0.4 * Math.max(0, -s2), D);
  }
}
const slopeGunUp = () => aiming || aimTimer > 0;
const strikeLocked = () => meleeLocked() || meleeBlocking();

// Pose the character model (hero.js) for this frame, once the rig is posed: what
// we're doing picks its clips; `full` (0..1) is how much the whole body follows
// the rig instead (web zips, riding, parachuting, knocked down, on a steep
// slope; and swinging, if there's no clip for it), `crouch` the same for an
// ordinary landing. snapAim: the gun arm goes up this instant (firing).
const heroState = { melee: null, stunt: stuntW };
let climbDist = 0; // (m climbed on steep faces: where the climbing clips are)
const climbAt = { x: 0, y: 0, z: 0 };
function syncHero(dt, snapAim = false) {
  if (!hero || !player.isEnabled()) return;
  const s = heroState,
    w = swing || zip,
    m = meleeWeights(),
    downed = downTimer > 0;
  s.melee = m;
  s.onGround = onGround || !!wallClimb; // (on a wall: held there, not falling)
  s.busy = !!(w || vehicle);
  s.swimming = swimming && !s.busy;
  s.swimMove = swimMove;
  s.swimRate = keys.ShiftLeft || keys.ShiftRight ? 1.4 : 1;
  s.sink = diving ? DIVE_SINK : pos.y - player.position.y; // (diving: the body's tipped over, measure along it)
  s.air = wallClimb ? 0 : airT;
  s.vy = wallClimb ? 0 : vy;
  s.move = moveAmt;
  s.phase = walkPhase;
  s.moveF = stepF;
  s.moveR = stepR;
  s.slow = stepSlow;
  s.aim = !s.busy && !downed && !swimming && (aiming || aimTimer > 0);
  s.aim2 = s.aim && weapon === "gun" && GUN().two; // (a long gun: both hands on it)
  const onSwing = !!swing && hero.canSwing;
  // On a steep face (in the mountains / the isles, on foot): the climbing
  // clips, up it or down it, laid along the slope. Moving or not: stopped on
  // the rock you hold on where you are. (wallSl: the slope the way you're
  // going, or the way you face when still.)
  let climbUp = 0,
    climbDown = 0;
  if (hero.canClimb && realm && onGround && !s.busy && !swimming && !downed && !home && !slopeGunUp() && !strikeLocked()) {
    const still = moveAmt < 0.05;
    const sl = still ? footSlope(Math.sin(facing), Math.cos(facing)) : climbSl;
    climbUp = smooth(0.8, 1.0, sl);
    climbDown = smooth(0.8, 1.0, -sl);
    s.climbTilt = Math.PI / 2 - Math.atan(Math.max(0.8, Math.abs(sl)));
  }
  // On a building's wall (web shooter): the climbing clip stood upright on it;
  // climbing down plays it backwards, still facing the wall
  const onWall = !!wallClimb && hero.canClimb && !s.busy;
  if (onWall) {
    climbUp = 1;
    s.climbTilt = 0;
  }
  if (climbUp + climbDown > 0 && dt > 0) {
    const d = Math.hypot(pos.x - climbAt.x, pos.y - climbAt.y, pos.z - climbAt.z);
    climbDist += onWall && pos.y < climbAt.y - 1e-4 ? -d : d;
  }
  climbAt.x = pos.x;
  climbAt.y = pos.y;
  climbAt.z = pos.z;
  s.climbUp = climbUp;
  s.climbDown = climbDown;
  s.climbDist = climbDist;
  if ((s.busy && !onSwing) || downed || (chute && chute.open)) s.full = 1;
  else if (onSwing || slopeGunUp() || strikeLocked()) s.full = 0;
  // (the climbing clips take over from the coded scramble on all fours)
  else if (wallClimb) s.full = hero.canClimb ? 0 : 1; // (no clip: the rig's hand over hand)
  else s.full = hero.canClimb ? Math.max(slHike, slDown) * (1 - climbUp - climbDown) : Math.max(slHike, slCrawl, slDown);
  s.crouch = swimming || onSwing ? 0 : Math.min(1, landT * 1.6);
  // swinging: how far along the arc we are (the web's angle from straight up,
  // the way we face: − the anchor is ahead … + it's behind), and in which hand
  s.swing = onSwing ? swing : null;
  if (onSwing) {
    s.webArm = swing.arm === armL ? "Left" : "Right";
    s.swingAng = Math.atan2(
      (pos.x - swing.ax) * Math.sin(facing) +
        (pos.z - swing.az) * Math.cos(facing),
      Math.max(0.5, swing.ay - pos.y - HAND),
    );
  }
  // flying on after one: when we'll touch down
  if (onGround || s.busy || swimming || home || downed || chute) webAir = false;
  if (webAir && dt > 0) {
    landIn -= dt;
    landInT -= dt;
    if (landInT <= 0) {
      landInT = 0.08;
      landIn = landingIn(0.9);
    }
  }
  s.webAir = webAir;
  s.landIn = landIn;
  s.landings = webLandings;
  s.trick = !!trick.kind;
  // (no backflip on top of a trick, a dive, a tuck or aiming: just the landing)
  s.noFlip =
    s.trick || s.aim || dive > 0.15 || Math.max(stuntW.arms, stuntW.legs) > 0.3;
  s.blade = meleeBlade(); // (the sword: null unless it's in hand)
  s.fist = boxFist() || (s.blade ? null : meleeFist());
  s.armsUp = !!(s.fist && s.fist.armsUp);
  if (s.armsUp) {
    // both gloves in the air, pumping
    const t = performance.now() / 1000;
    for (const [a, o] of [[armL, -1], [armR, 1]]) {
      const b = Math.sin(t * 7 + o * 0.5);
      a.sh.rotation.set(-2.75 + 0.12 * b, 0, o * 0.4);
      a.el.rotation.set(-0.45 - 0.35 * b, 0, 0);
    }
  }
  const balled = s.fist ? (s.fist.act || s.fist.gloved ? 1 : s.fist.stance) : 0;
  s.fistL = vehicle || (w && w.arm === armL) ? 1 : Math.max(balled, m.arms);
  s.fistR =
    vehicle || (w && w.arm === armR) || gun.isEnabled() || s.blade ? 1 : Math.max(balled, m.arms);
  hero.update(dt, s, snapAim);
}

// Front crawl: body sunk to the waist and tilted forward (more upright when
// treading water), arms windmilling in turn, a flutter kick, a gentle bob.
function poseSwim(dt, moving, sprint) {
  const k = Math.min(1, dt * 5);
  swimMove += ((moving ? 1 : 0) - swimMove) * k;
  swimPhase += dt * (moving ? (sprint ? 7 : 5) : 1.6);
  const lean = 0.15 + 0.45 * swimMove; // forward tilt
  const sink = 1.1 - 0.15 * swimMove; // waist under, shoulders / head above
  const bob = Math.sin(performance.now() / 420) * 0.04;
  player.position.set(pos.x, pos.y - sink + bob, pos.z);
  player.rotation.y = facing;
  blob.setEnabled(false);
  body.position.y = 0;
  body.rotation.x += (lean - body.rotation.x) * k;
  if (moving) {
    // each arm goes all the way round, half a turn apart
    armR.sh.rotation.x = -(swimPhase % (Math.PI * 2));
    armR.sh.rotation.z = 0.25;
    armR.el.rotation.x = -0.25;
    armL.sh.rotation.x = -((swimPhase + Math.PI) % (Math.PI * 2));
    armL.sh.rotation.z = -0.25;
    armL.el.rotation.x = -0.25;
  } else {
    // treading water: arms sculling out to the sides
    const s = Math.sin(swimPhase * 2.4) * 0.35;
    armR.sh.rotation.x = -1.2 + s;
    armR.sh.rotation.z = 0.6;
    armR.el.rotation.x = -0.5;
    armL.sh.rotation.x = -1.2 - s;
    armL.sh.rotation.z = -0.6;
    armL.el.rotation.x = -0.5;
  }
  const kick =
    Math.sin(swimPhase * (moving ? 2.2 : 3)) * (moving ? 0.35 : 0.25);
  legL.hip.rotation.x = kick;
  legR.hip.rotation.x = -kick;
  legL.knee.rotation.x = 0.25 + Math.max(0, kick);
  legR.knee.rotation.x = 0.25 + Math.max(0, -kick);
}

// ---------------------------------------------------------------- diving
// In the sea or London's river, right from the water's edge, Space takes you
// under. Then you swim
// where you look (W / S, A / D to the side), Space up, C down, Shift faster;
// let go and you drift slowly up. You've 45 s of air (less, sprinting): it
// refills as soon as your head's out. Run out and the water starts to hurt;
// stay down and you drown. Swim up to the surface, or in against the shore (you
// rise along it), and you're swimming on top again.
const airWrap = document.createElement("div");
airWrap.style.cssText =
  "position:fixed;left:34px;bottom:346px;width:230px;height:7px;background:rgba(0,0,0,.55);border-radius:4px;overflow:hidden;z-index:15;pointer-events:none;opacity:0;transition:opacity .4s;box-shadow:0 1px 6px rgba(0,0,0,.4)";
const airBar = document.createElement("div");
airBar.style.cssText = "height:100%;width:100%;background:#5cc8f0";
airWrap.appendChild(airBar);
const airLabel = document.createElement("div");
airLabel.textContent = "AIR";
airLabel.style.cssText =
  "position:fixed;left:34px;bottom:356px;font:700 10px/1 system-ui,sans-serif;letter-spacing:.12em;color:#bfe9ff;text-shadow:0 1px 3px rgba(0,0,0,.7);z-index:15;pointer-events:none;opacity:0;transition:opacity .4s";
document.body.appendChild(airWrap);
document.body.appendChild(airLabel);
let airShown = -1;
function updateAirHud() {
  const show = diving || breath < 0.999;
  const o = show && !home && !realm ? "1" : "0";
  if (airWrap.style.opacity !== o) airWrap.style.opacity = airLabel.style.opacity = o;
  const v = Math.round(breath * 200) / 2;
  if (v !== airShown) {
    airShown = v;
    airBar.style.width = v + "%";
    airBar.style.background = v > 30 ? "#5cc8f0" : v > 12 ? "#e0b13a" : "#d8423a";
  }
}
// Water to dive in (it's deep enough everywhere), and not right by something to climb out onto?
function diveSpot() {
  if (realm || home || vehicle || wallClimb) return false;
  if (waterDepth(pos.x, pos.z) < 2) return false;
  const ax = pos.x + Math.sin(facing) * 0.9,
    az = pos.z + Math.cos(facing) * 0.9;
  return supportHeight(ax, az, 1.2) <= pos.y + 0.25;
}
function startDive() {
  diving = true;
  diveArmed = false;
  swimming = true;
  onGround = true;
  vy = 0;
  pos.y = SURF_Y - 0.7;
  // head first: down and on the way you were facing
  diveVel.set(Math.sin(facing) * 1.4, -2.6, Math.cos(facing) * 1.4);
  divePitch = 0.9;
  bubbleT = 0.4;
  sfx.splash(5);
  breathe(pos.x, pos.y + 0.3, pos.z, true);
}
// surfaced: back to swimming on top (or a teleport / a fade took you away)
function endDive(surfaced) {
  diving = false;
  divePitch = 0;
  player.rotation.x = 0;
  diveVel.set(0, 0, 0);
  if (surfaced) {
    spaceHold = true;
    pos.y = 0; // (the water's surface: what you swim on — not the bridge deck over you)
    if (breath < 0.6) sfx.bubbles(true); // (a gasp for air)
  }
}
// how far you look up (−) or down (+) for swimming (the third-person camera
// looks a little down at rest: that much is level)
function diveLook() {
  const p = fpActive() ? pitch : (pitch - 0.15) * 1.3;
  const dz = fpActive() ? 0.05 : 0.12;
  return clamp(Math.sign(p) * Math.max(0, Math.abs(p) - dz), -1.35, 1.35);
}
const _divePos = new V3();
function updateDive(dt) {
  // out of the water some other way (a teleport, a cutscene, a respawn)
  if (home || realm || vehicle || pos.y > 0.2 || !inWater(pos.x, pos.z)) {
    endDive(false);
    return;
  }
  swimming = true;
  onGround = true;
  vy = 0;
  airVel.x = airVel.z = 0;
  aiming = firing = false;
  aimTimer = 0;
  gun.setEnabled(false);
  blob.setEnabled(false);
  if (!keys.Space) diveArmed = true;
  // which way you want to go
  const lp = diveLook(),
    cl = Math.cos(lp),
    sl = Math.sin(lp);
  const fx = Math.sin(yaw) * cl,
    fy = -sl,
    fz = Math.cos(yaw) * cl,
    rx = Math.cos(yaw),
    rz = -Math.sin(yaw);
  let wx = 0,
    wy = 0,
    wz = 0;
  if (downTimer <= 0) {
    if (keys.KeyW || keys.ArrowUp) (wx += fx), (wy += fy), (wz += fz);
    if (keys.KeyS || keys.ArrowDown) (wx -= fx), (wy -= fy), (wz -= fz);
    if (keys.KeyD || keys.ArrowRight) (wx += rx), (wz += rz);
    if (keys.KeyA || keys.ArrowLeft) (wx -= rx), (wz -= rz);
    if (keys.Space && diveArmed) wy += 1;
    if (keys.KeyC) wy -= 1;
  }
  const wl = Math.hypot(wx, wy, wz),
    fast = keys.ShiftLeft || keys.ShiftRight,
    spd = fast ? 4.4 : 2.7;
  let tx = 0,
    ty = 0.22, // (left alone, you float slowly up)
    tz = 0;
  if (wl > 0.01) {
    tx = (wx / wl) * spd;
    ty = (wy / wl) * spd;
    tz = (wz / wl) * spd;
  }
  const k = 1 - Math.exp(-dt * (wl > 0.01 ? 2.4 : 1.3)); // (the water holds you back)
  diveVel.x += (tx - diveVel.x) * k;
  diveVel.y += (ty - diveVel.y) * k;
  diveVel.z += (tz - diveVel.z) * k;
  // across: never through a pier, never up onto land
  const ox = pos.x,
    oz = pos.z,
    mx = diveVel.x * dt,
    mz = diveVel.z * dt,
    n = Math.max(1, Math.ceil(Math.hypot(mx, mz) / 0.15));
  for (let i = 0; i < n; i++) {
    pos.x += mx / n;
    pos.z += mz / n;
    _divePos.set(pos.x, pos.y - 0.55, pos.z);
    collideHoriz(_divePos);
    pos.x = _divePos.x;
    pos.z = _divePos.z;
  }
  if (!inWater(pos.x, pos.z)) {
    pos.x = ox;
    pos.z = oz;
    diveVel.x = diveVel.z = 0;
    // (swimming in against the shore: up along it)
    if (wl > 0.01 && fy > -0.35 && !wetAt(ox + (wx / wl) * 0.6, oz + (wz / wl) * 0.6)) diveVel.y = Math.max(diveVel.y, 1.6);
  }
  clampToWorld();
  // up and down: not into the sea floor, nor up through a bridge that's low
  // over the water; at the top, out you come
  const oy = pos.y;
  pos.y += diveVel.y * dt;
  if (diveVel.y > 0 && !inWater(pos.x, pos.z)) {
    pos.y = oy;
    diveVel.y = 0;
  }
  const bed = seabedH(pos.x, pos.z) + 0.45;
  if (pos.y < bed) {
    pos.y = bed;
    if (diveVel.y < 0) diveVel.y = 0;
  }
  if (pos.y > SURF_Y - 0.45 && diveVel.y > -0.2) {
    endDive(true);
    return;
  }
  // air
  const moving = Math.hypot(diveVel.x, diveVel.y, diveVel.z) > 0.6;
  breath = Math.max(0, breath - (dt / AIR_TIME) * (fast && wl > 0.01 ? 1.6 : 1));
  const head = { x: pos.x + Math.sin(facing) * Math.cos(divePitch) * 0.55, y: pos.y + 0.35, z: pos.z + Math.cos(facing) * Math.cos(divePitch) * 0.55 };
  if ((bubbleT -= dt) <= 0) {
    bubbleT = 2.4 + Math.random() * 1.8;
    breathe(head.x, head.y, head.z);
    sfx.bubbles();
  }
  if (moving && (strokeT -= dt) <= 0) {
    strokeT = fast ? 0.75 : 1.1;
    sfx.strokeUnder(fast);
  }
  if (breath <= 0) {
    if ((drownT += dt) > 1) {
      drownT = 0;
      breathe(head.x, head.y, head.z, true);
      sfx.bubbles(true);
      if (playerHP <= 12) die("YOU DROWNED");
      else hurtPlayer(12);
    }
  } else drownT = 0;
  poseDive(dt, moving, fast);
}
// The body: the swimming stroke laid along the way you're going (head down
// diving, head up surfacing), or upright treading water when you stop. It's
// turned about the hips, which stay where you are.
function poseDive(dt, moving, fast) {
  const hs = Math.hypot(diveVel.x, diveVel.z);
  if (hs > 0.3) facing += angDiff(Math.atan2(diveVel.x, diveVel.z), facing) * Math.min(1, dt * 5);
  const want = moving ? clamp(-Math.atan2(diveVel.y, Math.max(hs, 0.05)), -1.25, 1.25) : 0;
  divePitch += (want - divePitch) * Math.min(1, dt * 3);
  const k = Math.min(1, dt * 5);
  swimMove += ((moving ? 1 : 0) - swimMove) * k;
  swimPhase += dt * (moving ? (fast ? 7 : 5) : 1.6);
  const off = DIVE_SINK + 0.05 - 0.27 * (1 - swimMove), // (treading, the hips hang lower)
    sp = Math.sin(divePitch),
    bob = moving ? 0 : Math.sin(performance.now() / 600) * 0.05;
  player.position.set(
    pos.x - sp * Math.sin(facing) * off,
    pos.y - Math.cos(divePitch) * off + bob,
    pos.z - sp * Math.cos(facing) * off,
  );
  player.rotation.set(divePitch, facing, 0);
  body.position.y = 0;
  airT = 0;
  landT = 0;
  visY = null;
}
// A shark's bite (sealife.js): it hurts, knocks you back, and it swims off.
function sharkBite(n, sx, sz) {
  const dx = pos.x - sx,
    dz = pos.z - sz,
    d = Math.hypot(dx, dz) || 1;
  sfx.sharkBite();
  breathe(pos.x, pos.y + 0.3, pos.z, true);
  diveVel.x += (dx / d) * 3;
  diveVel.z += (dz / d) * 3;
  shake = Math.max(shake, 0.35);
  toast("SHARK!<small>It's had a taste and swum off — keep clear of them, or get out of the water</small>", 2800);
  if (playerHP <= n) die("TAKEN BY A SHARK");
  else hurtPlayer(n, dx / d, dz / d);
}
// Once a frame: is the camera under the sea? Then the world is the sea's
// (fog, colours, the floor, the light coming down); back up, the sky's again.
const _toSun = new V3();
let uwWas = false;
function updateUnderwaterView(dt) {
  const c = camera.position;
  const city = !home && !realm;
  const on = city && c.y < SURF_Y && (diving || wetAt(c.x, c.z)); // (diving by the shore, the camera may be back under the land's edge)
  const light = clamp((skyLight() - 0.3) / 0.48, 0, 1);
  _toSun.copyFrom(sun.direction).scaleInPlace(-1).normalize();
  updateUnderwater(dt, camera, on, light, _toSun);
  if (uwWas && !on && !realm && !home) applyTimeOfDay();
  updateSeaLife(dt, camera.position, {
    city: !home && !realm,
    under: on,
    light,
    player: pos,
    diving,
    bite: sharkBite,
    sound: sfx.seaSound,
  });
  uwWas = on;
  sfx.setUnderwater(on ? 1 : 0);
  // air back as soon as your head's out
  if (!diving && breath < 1) breath = Math.min(1, breath + dt * 0.3);
  updateAirHud();
}

// ---------------------------------------------------------------- vehicles
function playerFits(x, y, z) {
  for (const s of query(x - 0.6, x + 0.6, z - 0.6, z + 0.6)) {
    if (s.maxY <= y + STEP || s.minY >= y + HEIGHT) continue;
    if (circleHit(s, x, z, 0.45)) return false;
  }
  return true;
}
// Vehicles the player jumped out of while they were still moving: nobody at
// the wheel, so they roll on under their own momentum (losing speed the way a
// car does off the throttle) until they stop - a riderless bike topples over
// and slides. See updateLoose.
const loose = [];
const NO_KEYS = {};
// ---- hands on the bars: two-bone IK from each shoulder to its grip
// Worked out in the body's own space (the arms hang off it), from wherever the
// shoulder really is: the character model's (its proportions and the round of
// its back on a bike aren't the rig's) or, without one / seen from the seat,
// the rig's own. The elbows go out and down, as they do holding bars.
const _gS = new V3(),
  _gG = new V3(),
  _gE = new V3(),
  _gU = new V3(),
  _gF = new V3(),
  _gX = new V3(),
  _gY = new V3(),
  _gZ = new V3(),
  _gP = new V3(),
  _gQ = new BABYLON.Quaternion();
function reachArm(arm, side, gx, gy, gz, rigArm) {
  // shoulder and arm lengths
  let a = 0.3,
    b = 0.31;
  if (hero && !rigArm) {
    hero.shoulder(side < 0, _gS);
    a = hero.armLen[0];
    b = hero.armLen[1];
  } else _gS.copyFrom(arm.sh.position);
  _gG.set(gx, gy, gz);
  _gG.subtractToRef(_gS, _gU);
  let d = _gU.length();
  if (d < 1e-4) return;
  _gU.scaleInPlace(1 / d);
  d = clamp(d, Math.abs(a - b) + 0.02, a + b - 0.002);
  // the elbow: along the line, and out from it toward the pole
  const x = (a * a - b * b + d * d) / (2 * d),
    h = Math.sqrt(Math.max(0, a * a - x * x));
  _gP.set(side * 0.9, -0.75, -0.25);
  let k = V3.Dot(_gP, _gU);
  _gP.subtractFromFloatsToRef(_gU.x * k, _gU.y * k, _gU.z * k, _gP).normalize();
  _gE.copyFrom(_gS);
  _gE.addInPlaceFromFloats(_gU.x * x + _gP.x * h, _gU.y * x + _gP.y * h, _gU.z * x + _gP.z * h);
  // upper arm (u) and forearm (f) directions
  _gE.subtractToRef(_gS, _gU).normalize();
  _gG.subtractToRef(_gE, _gF).normalize();
  // the shoulder's frame: it hangs along −y, the elbow hinges about its x and
  // bends the forearm toward +z (the side away from the pole)
  _gY.copyFrom(_gU).scaleInPlace(-1);
  _gZ.copyFrom(_gP).scaleInPlace(-1);
  k = V3.Dot(_gZ, _gU);
  _gZ.subtractFromFloatsToRef(_gU.x * k, _gU.y * k, _gU.z * k, _gZ).normalize();
  V3.CrossToRef(_gY, _gZ, _gX);
  BABYLON.Quaternion.RotationQuaternionFromAxisToRef(_gX, _gY, _gZ, _gQ);
  _gQ.toEulerAnglesToRef(arm.sh.rotation);
  arm.el.rotation.set(-Math.acos(clamp(V3.Dot(_gU, _gF), -1, 1)), 0, 0);
}
// Bike space → the body's (the rider sits at player.position, the body set
// back by body.position and leaned forward about its hips: see enterVehicle).
const _bk = { x: 0, y: 0, z: 0 };
function bikeToBody(x, y, z) {
  const lean = body.rotation.x,
    c = Math.cos(lean),
    s = Math.sin(lean);
  const dy = y - player.position.y - body.position.y,
    dz = z - player.position.z - body.position.z;
  // (undoing the lean, a turn about x: y' = y c + z s, z' = −y s + z c)
  _bk.x = x - player.position.x - body.position.x;
  _bk.y = dy * c + dz * s;
  _bk.z = -dy * s + dz * c;
  return _bk;
}
const HIP_Y = 0.93, // the rig's hip joints (body space) ...
  THIGH = 0.45, // ... and its leg: hip → knee → ankle
  SHIN = 0.41;
// Where your eyes are on a bike, seen from the seat (bike space): far enough
// back over the tank to have the bars and the clocks in view below.
const bikeEye = (g) => [0, g[1] + 0.5, g[2] - 0.55];
// A leg from its hip to a foot rest: the knee bends forward (hinged about x),
// the thigh splayed out as far as the peg is wide of the hip.
function reachLeg(leg, side, tx, ty, tz) {
  const hx = side * 0.11,
    dy = ty - HIP_Y,
    dz = tz,
    dx = tx - hx;
  let d = Math.hypot(dy, dz);
  if (d < 1e-4) return;
  const beta = Math.atan2(-dz, -dy); // the line to the foot (0: straight down)
  d = clamp(d, 0.1, THIGH + SHIN - 0.002);
  const gam = Math.acos(clamp((THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d), -1, 1));
  leg.hip.rotation.set(beta - gam, 0, side * clamp(Math.atan2(side * dx, d), 0, 0.35));
  leg.knee.rotation.set(
    Math.PI - Math.acos(clamp((THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN), -1, 1)),
    0,
    0,
  );
}
// The rider's hands to the grips of the bike they're on and feet to its pegs
// (every frame: the model's shoulders settle as it takes the pose). fp: seen
// from the seat, where the shoulders are brought to just under the camera.
function gripBars(fp = false) {
  const v = vehicle,
    sp = v && v.kind === "bike" && specOf(v);
  const g = sp && sp.grip;
  if (!g) return;
  for (const side of [-1, 1]) {
    const arm = side < 0 ? armL : armR;
    if (fp) {
      const e = bikeEye(g),
        b = bikeToBody(side * 0.2, e[1] - 0.3, e[2] + 0.1);
      arm.sh.position.set(b.x, b.y, b.z);
    }
    const t = bikeToBody(side * g[0], g[1], g[2]);
    reachArm(arm, side, t.x, t.y, t.z, fp);
    const r = sp.ride;
    if (r) {
      // (the ankle just over the peg / footboard)
      const f = bikeToBody(side * r.peg[2], r.peg[0] + 0.07, r.peg[1]);
      reachLeg(side < 0 ? legL : legR, side, f.x, f.y, f.z);
    }
  }
}
// the shoulders back where they belong (seen from the seat they're moved)
function shouldersHome() {
  armL.sh.position.set(-0.33, 1.46, 0);
  armR.sh.position.set(0.33, 1.46, 0);
}
function enterVehicle(v) {
  if (v.kind === "dragon") {
    onDragon(v);
    return;
  }
  if (v.kind === "horse") {
    onHorse(v);
    return;
  }
  if (v.kind === "broom") {
    onBroom(v);
    return;
  }
  if (v.kind === "train") {
    onTrain(v);
    return;
  }
  const li = loose.indexOf(v);
  if (li >= 0) loose.splice(li, 1);
  swing = null;
  wallClimb = null;
  zip = null;
  ropeFx = null;
  hideRope();
  airVel.x = airVel.z = 0;
  vehicle = v;
  bikeSeat = true;
  v.wheel = v.wheelV = 0; // (steering wheel straight: see steerWheel in vehicles.js)
  sfx.door();
  // (a plane's engine spools up with the throttle instead of a starter rev)
  if (v.kind !== "plane" && !specOf(v).rowed) sfx.engineStart(specOf(v).name);
  v.solid.off = true;
  // (a vehicle that's still rolling keeps its speed: you take it over on the move)
  if (v.kind === "boat") v.speed = 0;
  if (v.fall) {
    // a bike lying on its side: pulled back upright
    v.fall = 0;
    v.lean = 0;
  }
  v.mesh.unfreezeWorldMatrix();
  if (v.kind === "plane") {
    planeBoard(v);
    pcInit = false;
    camera.minZ = 0.8; // (the camera stays well back: depth precision for the ground far below)
    const jet = !!v.spec.boostK;
    toast(
      `${v.spec.name.toUpperCase()}<small><kbd>W</kbd>/<kbd>S</kbd> throttle · <kbd>A</kbd>/<kbd>D</kbd> steer, then bank ·
       <kbd>↑</kbd>/<kbd>↓</kbd> nose up / down — full throttle down the runway, <kbd>↑</kbd> past ${Math.round(v.spec.vRot * 3.6)} km/h to lift off${jet ? " · <kbd>Shift</kbd> afterburner" : ""}</small>`,
      7000,
    );
  }
  if (specOf(v).guns)
    toast(
      specOf(v).armoured
        ? `NIGHTJAR<small>${TOUCH ? "Shoot" : "Left click"} fires the guns · nothing gets through its armour</small>`
        : `WRAITH<small>${TOUCH ? "Shoot" : "Left click"} fires the guns · it can't be wrecked, but you can be hit</small>`,
      4500,
    );
  firing = false;
  aiming = false;
  aimTimer = 0;
  resetStunts();
  blob.setEnabled(false);
  gun.setEnabled(false);
  yaw = v.heading;
  lastMouseAt = 0;
  if (v.kind === "car" || v.kind === "plane") player.setEnabled(false);
  else {
    player.parent = v.mesh;
    // (rider origin sits ~0.82 m below the seat top, as on the bikes)
    const seat = specOf(v).seat;
    if (seat) player.position.set(seat[0], seat[1], seat[2]);
    else if (v.kind === "boat") player.position.set(0.2, -0.1, -0.3);
    else player.position.set(0, 0.1, -0.22);
    player.rotation.y = 0;
    body.position.y = 0;
    body.position.z = 0; // (in case you were crawling up a slope)
    // (sat as the bike has you: tucked on a superbike, feet forward on a
    // cruiser, upright on a scooter; see the specs' pose)
    const ps = specOf(v).pose || {},
      rd = specOf(v).ride;
    body.rotation.x = ps.lean ?? 0.28;
    if (rd) {
      // a bike: hips on its seat, leaned forward about them (not about the
      // feet, which slid the whole body up the tank), hands and feet to its
      // grips and pegs (gripBars)
      // (no further down than ~43°: the model's back rounds on top of it)
      const L = Math.min(rd.lean, 0.75);
      player.position.set(0, rd.hip[0] - HIP_Y, rd.hip[1]);
      body.rotation.x = L;
      body.position.set(0, HIP_Y * (1 - Math.cos(L)), -HIP_Y * Math.sin(L));
    }
    legL.hip.rotation.x = legR.hip.rotation.x = ps.hip ?? -1.35;
    legL.knee.rotation.x = legR.knee.rotation.x = ps.knee ?? 1.3;
    armL.sh.rotation.x = armR.sh.rotation.x = ps.sh ?? -1.05;
    armL.el.rotation.x = armR.el.rotation.x = ps.el ?? -0.35;
    armR.sh.rotation.z = 0.16;
    gripBars(); // (hands on the grips)
  }
}
// carry: the player bailed out on purpose (the interact key) - the vehicle keeps
// rolling and the player leaves with its momentum (a tumble at speed). Without
// it (teleports, deaths, crashes) the vehicle is left standing.
function exitVehicle(carry = false) {
  if (vehicle.kind === "dragon") {
    offDragon(vehicle.info.onGround ? "ground" : "drop");
    return;
  }
  if (vehicle.kind === "horse") {
    offHorse();
    return;
  }
  if (vehicle.kind === "broom") {
    offBroom(vehicle.info.onGround ? "ground" : "drop");
    return;
  }
  if (vehicle.kind === "train") {
    offTrain(endRide()); // (cut short: onto the platform at whichever end you're at)
    return;
  }
  const v = vehicle,
    c = specOf(v);
  if (v.kind === "plane") {
    planeParked(v);
    camera.minZ = realm ? 0.2 : 0.12;
  }
  const sp = carry && v.kind !== "boat" && v.kind !== "plane" ? v.speed : 0,
    dirT = v.travel ?? v.heading;
  v.speed = sp;
  sfx.door();
  const p = v.mesh.position,
    h = v.heading,
    side = c.hw + 0.9;
  const opts = [
    [-Math.cos(h) * side, Math.sin(h) * side],
    [Math.cos(h) * side, -Math.sin(h) * side],
    [-Math.sin(h) * (c.hd + 1), -Math.cos(h) * (c.hd + 1)],
    [Math.sin(h) * (c.hd + 1), Math.cos(h) * (c.hd + 1)],
  ];
  let spot = null;
  if (v.kind === "boat") {
    // look round the boat for somewhere dry to step onto (jetty, beach)
    for (let r = c.hw + 0.8; r <= 6 && !spot; r += 0.8) {
      for (let k = 0; k < 16; k++) {
        const a = (k / 16) * Math.PI * 2,
          x = p.x + Math.sin(a) * r,
          z = p.z + Math.cos(a) * r,
          y = supportHeight(x, z, 1.5);
        if (!inWater(x, z, y) && playerFits(x, y, z)) {
          spot = [x, y, z];
          break;
        }
      }
    }
    // nowhere to stand: over the side into the water
    if (!spot) spot = [opts[0][0] + p.x, 0, opts[0][1] + p.z];
  } else
    for (const [ox, oz] of opts) {
      const x = p.x + ox,
        z = p.z + oz,
        y = supportHeight(x, z, p.y + 0.3);
      if (playerFits(x, y, z)) {
        spot = [x, y, z];
        break;
      }
    }
  if (!spot) spot = [p.x, p.y + c.ht + 0.1, p.z];
  vehicle = null;
  if (v.solid) removeSolid(v.solid);
  v.solid = vehicleSolid(v);
  // a car left on a hill stays tilted with it (nose up / down, and sideways)
  v.mesh.rotation.z = v.kind === "car" || c.groundRoll ? v.roll || 0 : 0;
  v.mesh.rotation.x = v.pitch || 0;
  if (v.kind === "boat") {
    v.vx = v.vz = 0;
    v.lean = 0;
  }
  v.wobble = 0;
  const rolling = Math.abs(sp) > 0.3;
  if (rolling) {
    v.fall = 0;
    v.fallT = 0;
    loose.push(v);
  } else {
    v.speed = 0;
    v.mesh.freezeWorldMatrix();
  }
  beam.setEnabled(false);
  player.parent = null;
  player.setEnabled(true);
  body.rotation.x = 0;
  // (the arms and legs as they hang: gripBars turned them every way)
  for (const a of [armL, armR]) {
    a.sh.rotation.set(0, 0, (a === armL ? -1 : 1) * 0.16);
    a.el.rotation.set(-0.3, 0, 0);
  }
  shouldersHome();
  legL.hip.rotation.z = legR.hip.rotation.z = 0;
  body.position.set(0, 0, 0);
  blob.setEnabled(true);
  gun.setEnabled(weapon === "gun");
  pos.set(spot[0], spot[1], spot[2]);
  vy = 0;
  onGround = true;
  facing = h;
  pushX = pushZ = 0;
  if (rolling) {
    // you leave at the speed the vehicle was going: a step or two to catch
    // yourself when it was slow, a tumble along the road when it was fast
    const vx = Math.sin(dirT) * sp,
      vz = Math.cos(dirT) * sp;
    if (Math.abs(sp) > 8) {
      pushX = vx * 0.85;
      pushZ = vz * 0.85;
      vy = 2.5;
      onGround = false;
      downTimer = clamp(0.7 + Math.abs(sp) * 0.045, 0.9, 2.2);
      shake = Math.max(shake, clamp(Math.abs(sp) * 0.012, 0.1, 0.35));
      sfx.bump(Math.min(12, Math.abs(sp) * 0.5), "wall");
      if (sp < 0) facing = h + Math.PI;
    } else {
      pushX = vx * 0.6;
      pushZ = vz * 0.6;
    }
  }
}
// Move the driverless vehicles on (see loose).
function updateLoose(dt) {
  for (let i = loose.length - 1; i >= 0; i--) {
    const v = loose[i];
    if (v === vehicle || v.wrecked || !vehicles.includes(v)) {
      loose.splice(i, 1);
      continue;
    }
    const c = specOf(v),
      bike = v.kind === "bike";
    const res = driveVehicle(v, dt, NO_KEYS, enterables, supportHeight);
    if (bike) {
      // nobody balancing it: it runs on upright for a moment, then goes over
      // (sooner the slower it is) and slides along on its side
      v.fallT = (v.fallT || 0) + dt;
      if (v.fallT > 0.45 || Math.abs(v.speed) < 4) {
        const was = v.fall || 0;
        v.fall = Math.min(1, was + dt * (0.8 + was * 3));
        if (was < 1 && v.fall >= 1)
          sfx.bump(Math.min(10, 3 + Math.abs(v.speed) * 0.4), "wall");
      }
      if (v.fall >= 1)
        v.speed -= Math.sign(v.speed) * Math.min(Math.abs(v.speed), 6 * dt);
      v.lean = 0;
      const f = v.fall || 0;
      v.mesh.rotation.z = 1.35 * f * f + (c.groundRoll ? v.roll || 0 : 0);
      v.mesh.position.y += 0.15 * f;
    }
    if (res.impact > 5) {
      const I = res.impact;
      crashFX(
        new V3(res.x, v.mesh.position.y + Math.min(c.ht * 0.5, 1.0), res.z),
        I,
        res.traffic || res.vehicle ? "vehicle" : "wall",
      );
      scare(res.x, res.z, 35);
      if (!bike) v.wobble = Math.min(0.14, I * 0.006);
      if (res.traffic) {
        const t = res.traffic;
        knockTraffic(
          t,
          t.vx - v.mesh.position.x,
          t.vz - v.mesh.position.z,
          I,
          (c.hd * c.hw) / 2.1,
        );
        t.hits += I / 7;
      }
      if (v.health === undefined) v.health = fullHealth(c);
      if (!c.unique) v.health -= crashDamage(c, I, 1.1);
      if (v.health <= 0) {
        loose.splice(i, 1);
        removeSolid(v.solid);
        v.solid = null;
        wreck(v);
        v.solid = vehicleSolid(v);
        continue;
      }
      updateDamageSmoke(v);
    } else if (res.impact > 2.5)
      sfx.bump(res.impact, res.traffic || res.vehicle ? "vehicle" : "wall");
    if (!bike) bodyTilt(v, dt);
    const p = v.mesh.position;
    // rolled into the sea / river: it goes down
    if (inWater(p.x, p.z, p.y)) {
      loose.splice(i, 1);
      if (v.solid) removeSolid(v.solid);
      v.solid = null;
      if (v.smokePS) {
        v.smokePS.dispose();
        v.smokePS = null;
      }
      const k = vehicles.indexOf(v);
      if (k >= 0) vehicles.splice(k, 1);
      sinkMesh(
        v.mesh,
        Math.sin(v.heading) * v.speed * 0.4,
        Math.cos(v.heading) * v.speed * 0.4,
      );
      sfx.splash(Math.min(12, 4 + Math.abs(v.speed) * 0.4));
      continue;
    }
    // its box goes with it (so you, traffic and other cars bump into it)
    if (v.solid) removeSolid(v.solid);
    v.solid = vehicleSolid(v);
    if (
      Math.abs(v.speed) < 0.05 &&
      !(bike && (v.fall || 0) < 1) &&
      !(v.wobble > 0.002)
    ) {
      v.speed = 0;
      v.mesh.freezeWorldMatrix();
      loose.splice(i, 1);
    }
  }
}
// The body's attitude: the slope it sits on (pitch + roll), plus a decaying
// shudder after an impact.
function bodyTilt(v, dt) {
  const car = v.kind === "car";
  if (v.wobble > 0.002) {
    const t = performance.now() / 1000;
    v.mesh.rotation.x = (v.pitch || 0) + Math.sin(t * 28) * v.wobble;
    if (car)
      v.mesh.rotation.z = (v.roll || 0) + Math.sin(t * 21) * v.wobble * 0.6;
    v.wobble *= Math.exp(-5 * dt);
  } else {
    v.wobble = 0;
    v.mesh.rotation.x = v.pitch || 0;
    if (car) v.mesh.rotation.z = v.roll || 0;
  }
}
const vehicleIsBoat = () => !!vehicle && vehicle.kind === "boat";
// The player's car / bike has gone into the water: out you come, swimming,
// and the vehicle goes down (and is gone for good).
function drownVehicle(v) {
  const sp = v.speed;
  exitVehicle();
  if (v.solid) removeSolid(v.solid);
  v.solid = null;
  if (v.smokePS) {
    v.smokePS.dispose();
    v.smokePS = null;
  }
  const i = vehicles.indexOf(v);
  if (i >= 0) vehicles.splice(i, 1);
  sinkMesh(
    v.mesh,
    Math.sin(v.heading) * sp * 0.4,
    Math.cos(v.heading) * sp * 0.4,
  );
  // in the water beside it, swimming
  pos.y = 0;
  vy = 0;
  onGround = true;
  sfx.splash(Math.min(12, 4 + Math.abs(sp) * 0.4));
  lastSplashAt = performance.now();
  shake = Math.max(shake, 0.15);
}
function nearestUsable() {
  let best = null,
    bestD = Infinity;
  for (const v of vehicles) {
    if (v.wrecked || v.locked) continue;
    if (v.kind === "plane") {
      const S = v.spec,
        fx = Math.sin(v.heading),
        fz = Math.cos(v.heading),
        q = v.mesh.position;
      const dx = pos.x - q.x,
        dz = pos.z - q.z,
        along = clamp(dx * fx + dz * fz, -S.hd, S.hd);
      const d = Math.hypot(dx - fx * along, dz - fz * along);
      if (d < S.hw + 2.4 && d < bestD && Math.abs(pos.y - q.y) < 3) {
        best = v;
        bestD = d;
      }
      continue;
    }
    const d =
      v.kind === "boat"
        ? Math.hypot(v.mesh.position.x - pos.x, v.mesh.position.z - pos.z)
        : V3.Distance(v.mesh.position, pos);
    const reach =
      v.kind === "car"
        ? specOf(v).hd + 1.6
        : v.kind === "boat"
          ? specOf(v).hd + 1.2
          : 2.6;
    if (d < reach && d < bestD) {
      best = v;
      bestD = d;
    }
  }
  for (const t of traffic) {
    if (t.police === "tank") continue; // (buttoned up)
    const d = Math.hypot(t.vx - pos.x, t.vz - pos.z);
    if (d < t.spec.hd + 1.6 && d < bestD && aboveGround() < 2 && Math.abs(t.box.minY - pos.y) < 2.5) {
      best = t;
      bestD = d;
    }
  }
  // Ravensvik's dragon, standing: walk up beside it (anywhere from its
  // shoulders to its hips)
  if (!best && !home) {
    const t = tameDragon(realm);
    if (t) {
      const fx = Math.sin(t.h),
        fz = Math.cos(t.h),
        dx = pos.x - t.x,
        dz = pos.z - t.z,
        along = clamp(dx * fx + dz * fz, -2, 4);
      const d = Math.hypot(dx - fx * along, dz - fz * along);
      if (d < 5.5 && Math.abs(pos.y - (t.y - t.stand)) < 3) {
        dragonV.mesh = t.holder;
        dragonV.heading = t.h;
        best = dragonV;
      }
    }
  }
  // a village's horse: walk up beside it (shoulder to rump)
  if (realm === "isle" && !best && onGround) {
    const h = horseNear(pos.x, pos.y, pos.z);
    if (h) {
      horseV.mesh = h.holder;
      horseV.heading = h.h;
      horseV.horse = h;
      best = horseV;
    }
  }
  // a broom waiting on the castle grounds: walk up beside it
  if (realm === "isle" && !best && onGround) {
    const b = broomNear(pos.x, pos.y, pos.z);
    if (b) {
      broomV.mesh = b.holder;
      broomV.heading = b.h;
      broomV.broom = b;
      best = broomV;
    }
  }
  // on the Sea Line's platform (London's pier, or the castle cove)
  if (!best && !home && onGround) {
    const l = stationNear(pos.x, pos.y, pos.z, realm);
    if (l) {
      trainV.line = l;
      trainV.mesh = l.train.cars[0].node;
      trainV.spec.label = l.label;
      best = trainV;
    }
  }
  return best;
}

// ---------------------------------------------------------------- riding the dragon (dragon.js)
// While you ride it, it's `vehicle` (kind "dragon"): its own flying (no
// stalls, it hovers), its own chase camera, you astride its back.
const dragonV = {
  kind: "dragon",
  spec: { name: "Dragon", label: "Ride the dragon", hw: 1.5, hd: 8, camDist: 19, camH: 2.5, max: 50 },
  mesh: null,
  heading: 0,
  speed: 0,
  info: null,
};
let roarHeld = false;
function onDragon(v) {
  const li = loose.indexOf(v);
  if (li >= 0) loose.splice(li, 1);
  swing = null;
  wallClimb = null;
  zip = null;
  ropeFx = null;
  hideRope();
  airVel.x = airVel.z = 0;
  firing = false;
  aiming = false;
  aimTimer = 0;
  resetStunts();
  vehicle = v;
  v.info = mountDragon();
  v.heading = v.info.h;
  v.speed = 0;
  blob.setEnabled(false);
  gun.setEnabled(false);
  yaw = v.heading;
  pitch = 0.3;
  lastMouseAt = 0;
  pcInit = false;
  camera.minZ = 0.5;
  sfx.door();
  // astride its back, just behind the shoulders, holding on
  player.parent = v.mesh;
  player.position.set(DRAGON_SEAT[0], DRAGON_SEAT[1] - 0.8, DRAGON_SEAT[2]);
  player.rotation.y = 0;
  body.position.y = 0;
  body.position.z = 0;
  body.rotation.x = 0.35;
  for (const [L, s] of [[legL, -1], [legR, 1]]) {
    L.hip.rotation.x = -1.15;
    L.hip.rotation.z = s * 0.55;
    L.knee.rotation.x = 1.45;
  }
  armL.sh.rotation.x = armR.sh.rotation.x = -0.95;
  armL.el.rotation.x = armR.el.rotation.x = -0.45;
  armL.sh.rotation.z = -0.12;
  armR.sh.rotation.z = 0.12;
  toast(
    `THE DRAGON<small><kbd>Space</kbd> flap up · <kbd>Shift</kbd> glide down · <kbd>↑</kbd><kbd>↓</kbd> nose · <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> fly · <kbd>Click</kbd> fire</small>`,
    5000,
  );
}
// how: "ground" (stepping down beside it) · "drop" (low over the ground: a
// short fall) · "chute" (high up: a jump, and the parachute)
function offDragon(how) {
  const v = vehicle,
    r = v.info;
  const seat = player.getAbsolutePosition().clone();
  dismountDragon();
  vehicle = null;
  player.parent = null;
  player.setEnabled(true);
  body.rotation.x = 0;
  legL.hip.rotation.z = legR.hip.rotation.z = 0;
  armL.sh.rotation.z = -0.16;
  armR.sh.rotation.z = 0.16;
  blob.setEnabled(true);
  gun.setEnabled(weapon === "gun");
  camera.minZ = realm ? 0.2 : 0.12;
  beam.setEnabled(false);
  const h = r.h;
  facing = h;
  yaw = h;
  pushX = pushZ = 0;
  airVel.x = airVel.z = 0;
  if (how === "ground") {
    // down off its left side (or its right, or behind its tail)
    let spot = null;
    for (const [side, fwd] of [[-3.8, 1], [3.8, 1], [-3.8, -1.5], [3.8, -1.5], [0, -14]]) {
      const x = r.x + Math.cos(h) * side + Math.sin(h) * fwd,
        z = r.z - Math.sin(h) * side + Math.cos(h) * fwd,
        y = supportHeight(x, z, r.y + 1);
      if (playerFits(x, y, z)) {
        spot = [x, y, z];
        break;
      }
    }
    if (!spot) spot = [r.x + Math.cos(h) * -3.8, terrainH(r.x, r.z), r.z - Math.sin(h) * -3.8];
    pos.set(spot[0], spot[1], spot[2]);
    vy = 0;
    onGround = true;
    return;
  }
  // off in the air: you fall (on with its speed, a little)
  pos.set(seat.x, seat.y + 0.6, seat.z);
  vy = 3;
  onGround = false;
  airVel.x = Math.sin(h) * r.speed * 0.4 || 0.01;
  airVel.z = Math.cos(h) * r.speed * 0.4;
  if (how === "chute") {
    chute = { t: 0, open: false };
    toast(
      `OFF THE DRAGON<small>The parachute opens in a moment — <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to steer it down. ${realm === "isle" ? "The dragon flies itself home to Ravensvik." : "The dragon comes down near here and waits for you (the orange dot on the map)."}</small>`,
      3600,
    );
  }
}
// E on its back: on the ground, get down; low, drop off; high, jump (and chute)
function leaveDragon() {
  const r = vehicle.info;
  offDragon(r.onGround ? "ground" : r.agl < 9 ? "drop" : "chute");
}
let dragonMistAt = 0;
function updateDragonRide(dt) {
  const v = vehicle;
  beam.setEnabled(false);
  if (keys.KeyR && !roarHeld) dragonRoar();
  roarHeld = !!keys.KeyR;
  const r = rideDragon(dt, keys);
  // the jet goes where you're looking, as far as its neck turns; what it
  // washes over catches light (fire.js), and everyone near runs
  const jet = breatheFire(dt, mouseLeft, camera.getDirection(BABYLON.Axis.Z));
  if (jet) {
    const end = breathOn(jet, dt);
    scare(end.x, end.z, 45);
  }
  v.info = r;
  v.speed = r.speed;
  v.heading = r.h;
  pos.set(r.x, r.y, r.z);
  if (r.mist && performance.now() > dragonMistAt) {
    dragonMistAt = performance.now() + 9000;
    toast(
      "THE DRAGON TURNS BACK<small>Nothing but ocean south of the isles — the city is out through the mist, west, east or north</small>",
      3400,
    );
  }
  // north over the pass at the top of the city's map: the Himalayas. Out of
  // the range again, any way: back over the pass
  if (!planeRealmBusy && !homeBusy) {
    if (!realm && pos.z > WORLD.z1 - 20 && pos.x < MIST.e) planeWarp(true);
    else if (realm === "him" && Math.max(Math.abs(pos.x - HIM.x), Math.abs(pos.z - HIM.z)) > 5200) planeWarp(false);
  }
}
// How much of the way from (x, y, z) out along `off` is clear of buildings, 0.25 to 1
let dragonCamK = 1;
function clearView(x, y, z, off) {
  const l = off.length();
  if (l < 1) return 1;
  _ro.set(x, y, z);
  _rd.set(off.x / l, off.y / l, off.z / l);
  let best = l + 1;
  for (let t = 0; t < best; t += 8) {
    const u = Math.min(t + 8, l + 1);
    for (const s of query(Math.min(x + _rd.x * t, x + _rd.x * u) - 0.5, Math.max(x + _rd.x * t, x + _rd.x * u) + 0.5, Math.min(z + _rd.z * t, z + _rd.z * u) - 0.5, Math.max(z + _rd.z * t, z + _rd.z * u) + 0.5)) {
      if (s.vehicle || s.maxY - s.minY < 0.6) continue;
      const th = rayBox(_ro, _rd, s, 0.5, best);
      if (th !== null && th < best) best = th;
    }
    if (u >= l) break;
  }
  return clamp((best - 1) / l, 0.25, 1);
}
// The chase camera on the dragon: behind and above it, looking past its head;
// the mouse swings the view round, and left alone it settles back.
function dragonCamera(dt) {
  const r = vehicle.info;
  if (performance.now() - Math.max(lastMouseAt, lastMouseYAt) > 1500) {
    const k = Math.min(1, dt * 2.5);
    yaw += angDiff(r.h, yaw) * k;
    pitch += (clamp(0.26 - r.pitch * 0.6, -0.5, 1.0) - pitch) * k;
  }
  pitch = clamp(pitch, -0.9, 1.25);
  const d = (r.onGround ? 15 : 19 + 7 * clamp(r.speed / 50, 0, 1)) * (camDist / 6),
    cp = Math.cos(pitch);
  const wx = -Math.sin(yaw) * cp * d,
    wy = Math.sin(pitch) * d,
    wz = -Math.cos(yaw) * cp * d;
  if (!pcInit) {
    pcOff.set(wx, wy, wz);
    pcInit = true;
  }
  const k = 1 - Math.exp(-dt * 6);
  pcOff.x += (wx - pcOff.x) * k;
  pcOff.y += (wy - pcOff.y) * k;
  pcOff.z += (wz - pcOff.z) * k;
  const tx = r.x,
    ty = r.y + 2.4,
    tz = r.z;
  // (a building in between: in front of it, at once; back out again slowly)
  const free = clearView(tx, ty, tz, pcOff);
  dragonCamK = free < dragonCamK ? free : dragonCamK + (free - dragonCamK) * Math.min(1, dt * 2);
  let cy = ty + pcOff.y * dragonCamK;
  const cx = tx + pcOff.x * dragonCamK,
    cz = tz + pcOff.z * dragonCamK;
  const gy = planeGround(cx, cz, realm).y + 1.5;
  if (cy < gy) cy = gy;
  camera.position.set(cx, cy, cz);
  camBase.copyFrom(camera.position);
  if (shake > 0.001) {
    const s2 = shake * shake * 0.8;
    camera.position.addInPlaceFromFloats((Math.random() - 0.5) * s2, (Math.random() - 0.5) * s2, (Math.random() - 0.5) * s2);
    shake = Math.max(0, shake - dt * 1.6);
  }
  camTarget.set(tx + Math.sin(r.h) * 5, ty + Math.sin(r.pitch) * 5, tz + Math.cos(r.h) * 5);
  camera.setTarget(camTarget);
  keepCameraLevel();
  camera.fov += (1.0 + 0.15 * clamp((r.speed - 20) / 40, 0, 1) - camera.fov) * Math.min(1, dt * 2);
}

// ---------------------------------------------------------------- what burns (fire.js)
setDragonWorld((x, z, realm2, y) => {
  const g = planeGround(x, z, realm2);
  // (under a bridge, the sea is what's below it)
  return !realm2 && !g.water && y < g.y - 1 && seaAt(x, z) ? { y: 0, water: true } : g;
});
// People alight: they run a few seconds, then go down for good, burnt; a while
// later (and not where you'd see it) someone else is about in their place.
const burning = []; // { p, t, run, fell }
const COAL_LOOK = packLook(new Array(12).fill(0.05));
function burnPeople(x, y, z, r) {
  const level = (gx, gz) => Math.abs(planeGround(gx, gz, realm).y + 1 - y) < r + 1.5;
  if (realm === "isle") return level(x, z) ? folkBurn(x, z, r) : [];
  if (realm) return [];
  const out = level(x, z) ? plazaBurn(x, z, r) : [];
  for (const p of awakePeds) {
    if (Math.abs(p.x - x) > r || Math.abs(p.z - z) > r || p.burning || p.dead || p.dormant || p.eventPed || p.state === "away") continue;
    if (Math.hypot(p.x - x, p.z - z) > r || !level(p.x, p.z)) continue;
    p.burning = true;
    burning.push({ p, t: 0, run: 1.8 + Math.random() * 2, fell: false });
    if (!p.goon && !p.cop && !p.alley && !p.brawl && p.state !== "down") fleePed(p, x, z);
    out.push({
      get x() { return p.x; },
      get y() { return terrainH(p.x, p.z); },
      get z() { return p.z; },
      get down() { return p.state === "down"; },
    });
  }
  return out;
}
function updateBurning(dt) {
  for (let i = burning.length - 1; i >= 0; i--) {
    const b = burning[i],
      p = b.p;
    b.t += dt;
    if (!b.fell) {
      if (b.t < b.run) continue;
      b.fell = true;
      if (p.cop) policeHit(p, 60, 0, 0, "fire");
      else if (p.alley) alleyHit(p, 60, 0, 0, "fire");
      else if (p.goon) missionHitGoon(p, 60, 0, 0, "fire");
      else {
        knockDown(p, 0, 0);
        // (the story's people get up again)
        if (!p.char && !p.scripted) b.dead = p.dead = true;
        crime("down");
      }
      if (p.folk && p.dead) {
        b.col = p.col;
        p.col = COAL_LOOK;
        p.charred = true;
      }
      continue;
    }
    if (!b.dead) {
      if (b.t > 14 || !peds.includes(p)) {
        p.burning = false;
        burning.splice(i, 1);
      }
      continue;
    }
    if (b.t < 40 || (b.t < 180 && Math.hypot(p.x - pos.x, p.z - pos.z) < 60)) continue;
    p.col = b.col ?? p.col;
    p.charred = p.dead = p.burning = false;
    p.root.rotation.x = 0;
    p.state = "away";
    p.root.setEnabled(false);
    p.x = p.z = 1e6;
    burning.splice(i, 1);
  }
}
let isleBurnable = null;
const nearVehicles = [];
installFire({
  realm: () => realm,
  ground: (x, z) => planeGround(x, z, realm),
  buildings: () => {
    if (!realm) return BURNABLE;
    if (realm !== "isle") return [];
    return (isleBurnable ??= isleHouses().map((h) => {
      const xf = makeXF(h.x, h.z, h.yaw);
      return { pts: [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => xfp(xf, a * (h.hw + 0.3), b * (h.hd + 0.3))), y0: h.y0 };
    }));
  },
  people: burnPeople,
  // cars, bikes, boats, planes with (x, z) within r of them (at about y, if given)
  vehicles: (x, z, r, y) => {
    nearVehicles.length = 0;
    for (const v of vehicles) {
      if (v === vehicle || v.wrecked || v.mesh.isDisposed()) continue;
      const q = v.mesh.position,
        sp = specOf(v);
      if (Math.abs(q.x - x) < 30 && Math.abs(q.z - z) < 30 && Math.hypot(q.x - x, q.z - z) < r + (sp.hd || 2) * 0.7 && (y === undefined || Math.abs(q.y + 1 - y) < r + 1.5)) nearVehicles.push(v);
    }
    if (!realm)
      for (const t of traffic)
        if (Math.hypot(t.vx - x, t.vz - z) < r + t.spec.hd * 0.7 && (y === undefined || Math.abs(t.box.minY + 1 - y) < r + 1.5)) nearVehicles.push(t);
    return nearVehicles.slice();
  },
  vehicle: (v0) => {
    let v = v0;
    const sp = v0.spec || specOf(v0);
    if (traffic.includes(v0)) v0.stopUntil = performance.now() + 60000; // (whoever's driving pulls up)
    return {
      hd: sp.hd || 2,
      hw: sp.hw || 0.9,
      ht: sp.ht || 1.4,
      immune: !!sp.unique,
      fuse: v0.police === "tank" ? 9 : (v0.kind || sp.kind) === "bike" ? 3.5 : 5 + Math.random() * 2,
      heading: () => v.heading || 0,
      at: () => {
        if (traffic.includes(v)) return { x: v.vx, y: v.box.minY, z: v.vz };
        if (v.gone || !v.mesh || v.mesh.isDisposed()) return null;
        const q = v.mesh.position;
        return { x: q.x, y: q.y, z: q.z };
      },
      boom: () => {
        if (traffic.includes(v)) {
          v = stealTraffic(v);
          crime("wreck");
        }
        if (v.wrecked) return;
        if (v === vehicle) throwPlayer(v, 10, 1);
        const ground = v.kind === "car" || v.kind === "bike";
        if (ground && v.solid) v.solid.off = true;
        wreck(v);
        if (ground) v.solid = vehicleSolid(v);
      },
    };
  },
  targets: () => (home ? [] : [...wildlifeShootables(), ...(realm ? [] : heliTargets())]),
  // a building b, h m tall, comes down
  collapse: (b, h) => {
    const d = Math.hypot(b.cx - pos.x, b.cz - pos.z);
    sfx.explosion(d, clamp(h / 40, 0.45, 1.1), panOf(b.cx, b.cz));
    shake = Math.max(shake, clamp((0.35 + h / 90) * (1 - d / 220), 0, 0.8));
    scare(b.cx, b.cz, 60);
    crime("wreck");
    const inside = (x, z, m) => x > b.box[0] - m && x < b.box[2] + m && z > b.box[1] - m && z < b.box[3] + m && inPoly(b.pts, x, z, m);
    if (realm === "isle") return chimneysOut((x, z) => inside(x, z, 1));
    const drop = (list, x, z, m) => {
      for (let i = list.length - 1; i >= 0; i--) if (inside(x(list[i]), z(list[i]), m)) list.splice(i, 1);
    };
    // (no home, no floors to stand on, no roof to swing from)
    if (b.homeDoor) drop(homes, (q) => q.tx, (q) => q.tz, 2.5);
    drop(enterables, (q) => q.xf.cx, (q) => q.xf.cz, 0);
    drop(roofs, (q) => q.xf.cx, (q) => q.xf.cz, 0);
  },
  crime: () => crime("arson"),
  you: () => (vehicle || home || homeBusy || playerDead ? null : pos),
  hurt: (n) => hurtPlayer(n),
});
// is (x, z) in this outline, or within m of it?
function inPoly(pts, x, z, m) {
  let area = 0,
    out = -1e9;
  pts.forEach((a, i) => { const c = pts[(i + 1) % pts.length]; area += a[0] * c[1] - c[0] * a[1]; });
  pts.forEach((a, i) => {
    const c = pts[(i + 1) % pts.length],
      ex = c[0] - a[0],
      ez = c[1] - a[1];
    out = Math.max(out, (((x - a[0]) * ez - (z - a[1]) * ex) / (Math.hypot(ex, ez) || 1)) * Math.sign(area));
  });
  return out < m;
}

// ---------------------------------------------------------------- riding a horse (horse.js)
// While you ride one it's `vehicle` (kind "horse"): its own going (W a brisk
// trot, Shift a gallop, Space a jump), its own chase camera, you in the
// saddle (on its seat node, which rises and falls with its back).
const horseV = {
  kind: "horse",
  spec: { name: "Horse", label: "Ride the horse", hw: 0.4, hd: 1.2, camDist: 6, camH: 2.2, max: 15 },
  mesh: null,
  heading: 0,
  speed: 0,
  info: null,
  horse: null,
};
let neighHeld = false,
  balkToastAt = 0;
function onHorse(v) {
  swing = null;
  wallClimb = null;
  zip = null;
  ropeFx = null;
  hideRope();
  airVel.x = airVel.z = 0;
  firing = false;
  aiming = false;
  aimTimer = 0;
  resetStunts();
  vehicle = v;
  v.info = mountHorse(v.horse);
  v.heading = v.info.h;
  v.speed = 0;
  blob.setEnabled(false);
  gun.setEnabled(false);
  yaw = v.heading;
  pitch = 0.25;
  lastMouseAt = 0;
  pcInit = false;
  sfx.door();
  // in the saddle: knees out round its barrel, feet in the stirrups, hands on the reins
  player.parent = v.info.seat;
  player.position.set(HORSE_SEAT[0], HORSE_SEAT[1], HORSE_SEAT[2]);
  player.rotation.y = 0;
  body.position.y = 0;
  body.position.z = 0;
  body.rotation.x = 0.12;
  for (const [L, s] of [[legL, -1], [legR, 1]]) {
    L.hip.rotation.x = -1.05;
    L.hip.rotation.z = s * 0.42;
    L.knee.rotation.x = 1.25;
  }
  armL.sh.rotation.x = armR.sh.rotation.x = -0.75;
  armL.el.rotation.x = armR.el.rotation.x = -0.75;
  armL.sh.rotation.z = -0.1;
  armR.sh.rotation.z = 0.1;
  toast(
    `ON HORSEBACK<small><kbd>W</kbd> trot · <kbd>Shift</kbd>+<kbd>W</kbd> gallop · <kbd>S</kbd> pull up / back · <kbd>A</kbd><kbd>D</kbd> turn · <kbd>Space</kbd> jump · <kbd>H</kbd> whinny · <kbd>E</kbd> get down</small>`,
    5500,
  );
}
// Down off its left side (or its right, or behind it); it stays there
function offHorse() {
  const r = vehicle.info;
  dismountHorse();
  vehicle = null;
  player.parent = null;
  player.setEnabled(true);
  body.rotation.x = 0;
  legL.hip.rotation.z = legR.hip.rotation.z = 0;
  armL.sh.rotation.z = -0.16;
  armR.sh.rotation.z = 0.16;
  blob.setEnabled(true);
  gun.setEnabled(weapon === "gun");
  beam.setEnabled(false);
  const h = r.h;
  facing = h;
  yaw = h;
  pushX = pushZ = 0;
  airVel.x = airVel.z = 0;
  let spot = null;
  for (const [side, fwd] of [[-1.1, 0.1], [1.1, 0.1], [-1.1, -0.8], [1.1, -0.8], [0, -2.2], [0, 2.4]]) {
    const x = r.x + Math.cos(h) * side + Math.sin(h) * fwd,
      z = r.z - Math.sin(h) * side + Math.cos(h) * fwd,
      y = supportHeight(x, z, r.y + 1);
    if (Math.abs(y - r.y) < 1.2 && !inWater(x, z, y) && playerFits(x, y, z)) {
      spot = [x, y, z];
      break;
    }
  }
  if (!spot) spot = [r.x, r.y + 1.7, r.z]; // (nowhere to step down: off over its back)
  pos.set(spot[0], spot[1], spot[2]);
  vy = 0;
  onGround = spot[1] <= supportHeight(spot[0], spot[2], spot[1] + 0.1) + 0.05;
}
function updateHorseRide(dt) {
  const v = vehicle;
  beam.setEnabled(false);
  if (keys.KeyH && !neighHeld) horseNeigh();
  neighHeld = !!keys.KeyH;
  const r = rideHorse(dt, keys);
  v.info = r;
  v.speed = r.speed;
  v.heading = r.h;
  pos.set(r.x, r.y, r.z);
  if (r.bump > 0) {
    sfx.bump(r.bump, "wall");
    shake = Math.max(shake, Math.min(0.5, r.bump * 0.03));
  }
  if (r.balk && performance.now() > balkToastAt) {
    balkToastAt = performance.now() + 6000;
    toast(
      `THE HORSE WON'T GO ON<small>${isleSea(r.x + Math.sin(r.h) * 2 * Math.sign(r.speed || 1), r.z + Math.cos(r.h) * 2 * Math.sign(r.speed || 1)) ? "It wades the shallows but won't swim — take a rowing boat across" : "Too steep for it — find a way round"}</small>`,
      2600,
    );
  }
}
// The chase camera on horseback: behind and a little above, looking past its
// head; the mouse swings it round, and left alone it settles back behind.
function horseCamera(dt) {
  const r = vehicle.info;
  if (performance.now() - Math.max(lastMouseAt, lastMouseYAt) > 1500) {
    const k = Math.min(1, dt * 2.5);
    yaw += angDiff(r.h, yaw) * k;
    pitch += (0.24 - pitch) * k;
  }
  pitch = clamp(pitch, -0.45, 1.2);
  const d = (5.2 + 2.2 * clamp(Math.abs(r.speed) / 15, 0, 1)) * (camDist / 6),
    cp = Math.cos(pitch);
  const wx = -Math.sin(yaw) * cp * d,
    wy = Math.sin(pitch) * d,
    wz = -Math.cos(yaw) * cp * d;
  if (!pcInit) {
    pcOff.set(wx, wy, wz);
    pcInit = true;
  }
  const k = 1 - Math.exp(-dt * 7);
  pcOff.x += (wx - pcOff.x) * k;
  pcOff.y += (wy - pcOff.y) * k;
  pcOff.z += (wz - pcOff.z) * k;
  const tx = r.x,
    ty = r.y + 2.1,
    tz = r.z;
  let cy = ty + pcOff.y;
  const gy = terrainH(tx + pcOff.x, tz + pcOff.z) + 0.6;
  if (cy < gy) cy = gy;
  camera.position.set(tx + pcOff.x, cy, tz + pcOff.z);
  camBase.copyFrom(camera.position);
  if (shake > 0.001) {
    const s2 = shake * shake * 0.8;
    camera.position.addInPlaceFromFloats((Math.random() - 0.5) * s2, (Math.random() - 0.5) * s2, (Math.random() - 0.5) * s2);
    shake = Math.max(0, shake - dt * 1.6);
  }
  camTarget.set(tx + Math.sin(r.h) * 2.5, ty, tz + Math.cos(r.h) * 2.5);
  camera.setTarget(camTarget);
  keepCameraLevel();
  camera.fov += (1.0 + 0.12 * clamp((Math.abs(r.speed) - 6) / 9, 0, 1) - camera.fov) * Math.min(1, dt * 2);
}
// ---------------------------------------------------------------- riding a broom (broom.js)
// While you ride one it's `vehicle` (kind "broom"): the dragon's controls,
// up to 200 km/h, its own chase camera, you astride the handle.
const broomV = {
  kind: "broom",
  spec: { name: "Broom", label: "Ride the broom", hw: 0.3, hd: 1.2, camDist: 6, camH: 1.6, max: BROOM.max },
  mesh: null,
  heading: 0,
  speed: 0,
  info: null,
  broom: null,
};
setBroomGround(supportHeight);
let broomMistAt = 0;
function onBroom(v) {
  swing = null;
  wallClimb = null;
  zip = null;
  ropeFx = null;
  hideRope();
  airVel.x = airVel.z = 0;
  firing = false;
  aiming = false;
  aimTimer = 0;
  resetStunts();
  vehicle = v;
  v.info = mountBroom(v.broom);
  v.heading = v.info.h;
  v.speed = 0;
  blob.setEnabled(false);
  gun.setEnabled(false);
  yaw = v.heading;
  pitch = 0.2;
  lastMouseAt = 0;
  pcInit = false;
  camera.minZ = 0.2;
  sfx.swish(false, 0);
  // astride the handle, leaning over it, both hands on it ahead, knees bent
  player.parent = v.mesh;
  player.position.set(BROOM_SEAT[0], BROOM_SEAT[1], BROOM_SEAT[2]);
  player.rotation.y = 0;
  body.position.y = 0;
  body.position.z = 0;
  body.rotation.x = 0.42;
  for (const [L, s] of [[legL, -1], [legR, 1]]) {
    L.hip.rotation.x = -1.25;
    L.hip.rotation.z = s * 0.22;
    L.knee.rotation.x = 1.75;
  }
  armL.sh.rotation.x = armR.sh.rotation.x = -1.2;
  armL.el.rotation.x = armR.el.rotation.x = -0.2;
  armL.sh.rotation.z = -0.08;
  armR.sh.rotation.z = 0.08;
  toast(
    `ON A BROOM<small><kbd>W</kbd> faster (to 200 km/h) · <kbd>S</kbd> slower · <kbd>A</kbd><kbd>D</kbd> turn · <kbd>Space</kbd> rise · <kbd>Shift</kbd> sink · <kbd>↑</kbd><kbd>↓</kbd> nose · <kbd>E</kbd> get off</small>`,
    5500,
  );
}
// how: "ground" (stepping off beside it, hovering) · "drop" (low: a short
// fall) · "chute" (high up: a jump, and the parachute)
function offBroom(how) {
  const r = vehicle.info;
  const seat = player.getAbsolutePosition().clone();
  dismountBroom();
  vehicle = null;
  player.parent = null;
  player.setEnabled(true);
  body.rotation.x = 0;
  legL.hip.rotation.z = legR.hip.rotation.z = 0;
  armL.sh.rotation.z = -0.16;
  armR.sh.rotation.z = 0.16;
  blob.setEnabled(true);
  gun.setEnabled(weapon === "gun");
  camera.minZ = realm ? 0.2 : 0.12;
  beam.setEnabled(false);
  const h = r.h;
  facing = h;
  yaw = h;
  pushX = pushZ = 0;
  airVel.x = airVel.z = 0;
  if (how === "ground") {
    // off to its left (or its right, or behind / ahead of it)
    const floor = r.y - BROOM.hover;
    let spot = null;
    for (const [side, fwd] of [[-0.9, 0], [0.9, 0], [0, -2], [0, 1.9]]) {
      const x = r.x + Math.cos(h) * side + Math.sin(h) * fwd,
        z = r.z - Math.sin(h) * side + Math.cos(h) * fwd,
        y = supportHeight(x, z, floor + 0.5);
      if (Math.abs(y - floor) < 1.2 && playerFits(x, y, z)) {
        spot = [x, y, z];
        break;
      }
    }
    if (!spot) spot = [r.x, supportHeight(r.x, r.z, floor + 0.5), r.z];
    pos.set(spot[0], spot[1], spot[2]);
    vy = 0;
    onGround = true;
    return;
  }
  // off in the air: you fall (on with its speed, a little)
  pos.set(seat.x, seat.y + 0.3, seat.z);
  vy = 1;
  onGround = false;
  airVel.x = Math.sin(h) * r.speed * 0.4 || 0.01;
  airVel.z = Math.cos(h) * r.speed * 0.4;
  if (how === "chute") {
    chute = { t: 0, open: false };
    toast(
      "OFF THE BROOM<small>The parachute opens in a moment — <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to steer it down. The broom sinks gently to the ground and waits there.</small>",
      3600,
    );
  }
}
// E on a broom: hovering over land, step off; low, drop off; high, jump (and chute)
function leaveBroom() {
  const r = vehicle.info;
  offBroom(r.onGround && !isleSea(r.x, r.z) ? "ground" : r.agl < 9 ? "drop" : "chute");
}
function updateBroomRide(dt) {
  const v = vehicle;
  beam.setEnabled(false);
  const r = rideBroom(dt, keys);
  v.info = r;
  v.speed = r.speed;
  v.heading = r.h;
  pos.set(r.x, r.y, r.z);
  if (r.bump > 8) shake = Math.max(shake, Math.min(0.6, r.bump * 0.02));
  if (r.mist && performance.now() > broomMistAt) {
    broomMistAt = performance.now() + 9000;
    toast(
      "THE BROOM TURNS BACK<small>It won't fly into the sea mist (or out past the last islets) — sail a boat home instead</small>",
      3400,
    );
  }
}
// The chase camera on a broom: close behind and a little above, looking past
// its tip; the mouse swings it round, and left alone it settles back. It
// pulls back and widens as you pick up speed.
function broomCamera(dt) {
  const r = vehicle.info;
  if (performance.now() - Math.max(lastMouseAt, lastMouseYAt) > 1500) {
    const k = Math.min(1, dt * 3);
    yaw += angDiff(r.h, yaw) * k;
    pitch += (clamp(0.22 - r.pitch * 0.6, -0.5, 1.0) - pitch) * k;
  }
  pitch = clamp(pitch, -0.9, 1.25);
  const d = (r.onGround ? 4.6 : 5.4 + 3.6 * clamp(r.speed / BROOM.max, 0, 1)) * (camDist / 6),
    cp = Math.cos(pitch);
  const wx = -Math.sin(yaw) * cp * d,
    wy = Math.sin(pitch) * d,
    wz = -Math.cos(yaw) * cp * d;
  if (!pcInit) {
    pcOff.set(wx, wy, wz);
    pcInit = true;
  }
  const k = 1 - Math.exp(-dt * 8);
  pcOff.x += (wx - pcOff.x) * k;
  pcOff.y += (wy - pcOff.y) * k;
  pcOff.z += (wz - pcOff.z) * k;
  const tx = r.x,
    ty = r.y + 0.9,
    tz = r.z;
  let cy = ty + pcOff.y;
  const gy = planeGround(tx + pcOff.x, tz + pcOff.z, realm).y + 0.8;
  if (cy < gy) cy = gy;
  camera.position.set(tx + pcOff.x, cy, tz + pcOff.z);
  camBase.copyFrom(camera.position);
  if (shake > 0.001) {
    const s2 = shake * shake * 0.8;
    camera.position.addInPlaceFromFloats((Math.random() - 0.5) * s2, (Math.random() - 0.5) * s2, (Math.random() - 0.5) * s2);
    shake = Math.max(0, shake - dt * 1.6);
  }
  camTarget.set(tx + Math.sin(r.h) * 3, ty + Math.sin(r.pitch) * 3, tz + Math.cos(r.h) * 3);
  camera.setTarget(camTarget);
  keepCameraLevel();
  camera.fov += (1.0 + 0.25 * clamp((r.speed - 15) / 40, 0, 1) - camera.fov) * Math.min(1, dt * 2);
}
// ---------------------------------------------------------------- the Sea Line (train.js)
// Board at either station and it's `vehicle` (kind "train") until you're
// off at the far end: nothing to steer, the camera cuts between set shots,
// and halfway the worlds switch (realmJump) behind the fade.
const trainV = {
  kind: "train",
  spec: { name: "Sea Line", label: "Board the train", hw: 1.5, hd: 36, camDist: 6, camH: 3, max: 80 },
  mesh: null,
  heading: 0,
  speed: 0,
  info: null,
  line: null,
};
let trainBoarding = false,
  trainJumping = false;
async function onTrain(v) {
  if (trainBoarding) return;
  trainBoarding = true;
  homeBusy = true;
  for (const k in keys) keys[k] = false;
  firing = false;
  aiming = false;
  aimTimer = 0;
  swing = null;
  wallClimb = null;
  zip = null;
  ropeFx = null;
  hideRope();
  resetStunts();
  sfx.door();
  fadeEl.classList.add("on");
  await wait(380);
  vehicle = v;
  v.speed = 0;
  player.setEnabled(false);
  blob.setEnabled(false);
  gun.setEnabled(false);
  beam.setEnabled(false);
  v.info = beginRide(v.line);
  v.heading = v.info.h;
  pos.set(v.info.x, v.info.y, v.info.z);
  lastPos.copyFrom(pos);
  airVel.x = airVel.z = 0;
  vy = 0;
  camera.minZ = 0.3;
  updateCamera(1);
  await wait(150);
  fadeEl.classList.remove("on");
  homeBusy = false;
  trainBoarding = false;
  toast(
    `THE SEA LINE<small>${v.line.realm === "isle" ? "From the castle cove to London" : "From London to the castle cove"}, across the sea — sit back and enjoy the view</small>`,
    4500,
  );
}
// spot: where you get off (train.js endRide), or null
function offTrain(spot) {
  const from = trainV.line;
  vehicle = null;
  trainJumping = false;
  player.parent = null;
  player.setEnabled(true);
  blob.setEnabled(true);
  gun.setEnabled(weapon === "gun");
  camera.minZ = realm ? 0.2 : 0.12;
  if (!spot) return;
  pos.set(spot.x, spot.y, spot.z);
  lastPos.copyFrom(pos);
  vy = 0;
  onGround = true;
  airVel.x = airVel.z = 0;
  pushX = pushZ = 0;
  yaw = facing = spot.h;
  pitch = 0.1;
  pcInit = false;
  if (spot.line !== from)
    toast(
      spot.line.realm === "isle"
        ? "THE CASTLE COVE<small>Along the jetty, through the boathouse and up the steps to the castle</small>"
        : "LONDON<small>Down the ramp off the pier and into the streets</small>",
      5000,
    );
}
function updateTrainRide(dt) {
  const v = vehicle;
  const r = rideStep(dt);
  v.info = r;
  v.speed = r.speed;
  v.heading = r.h;
  pos.set(r.x, r.y, r.z);
  if (r.phase === "jump" && !trainJumping) {
    // into the mist: across to the other world, behind the fade
    trainJumping = true;
    let across = false;
    const sub = r.to === "isle" ? "across the sea to the castle" : "across the sea to London";
    // (no loading screen: the passage over open sea plays while the far world is switched in)
    const cover = seaPassage({
      toward: r.to === "isle" ? "isle" : "city",
      night: !!state.night,
      sub: sub[0].toUpperCase() + sub.slice(1),
      minMs: TRAIN.passage * 1000,
    });
    realmJump(r.to, sub, () => {
      const p = rideJumped();
      if (!p) return;
      across = true;
      pos.set(p.x, p.y, p.z);
      lastPos.copyFrom(pos);
    }, cover).then((ok) => {
      trainJumping = false;
      // (that world couldn't be built, or has no station: off onto the nearest platform)
      if (!ok || !across) offTrain(endRide());
    });
  } else if (r.phase === "arrived") offTrain(endRide());
}
// The ride's camera: train.js's set shots (kept above the ground and the sea)
function trainCamera(dt) {
  const c = rideCamera();
  if (!c) return;
  const gy = planeGround(c.px, c.pz, realm).y + 1.2;
  camera.position.set(c.px, Math.max(c.py, gy), c.pz);
  camBase.copyFrom(camera.position);
  camTarget.set(c.tx, c.ty, c.tz);
  camera.setTarget(camTarget);
  keepCameraLevel();
  camera.fov += (c.fov - camera.fov) * (c.cut ? 1 : Math.min(1, dt * 2));
}
let steepToastAt = 0;
function updateVehicle(dt) {
  const v = vehicle;
  if (v.kind === "plane") {
    updatePlane(dt);
    return;
  }
  if (v.kind === "dragon") {
    updateDragonRide(dt);
    return;
  }
  if (v.kind === "horse") {
    updateHorseRide(dt);
    return;
  }
  if (v.kind === "broom") {
    updateBroomRide(dt);
    return;
  }
  if (v.kind === "train") {
    updateTrainRide(dt);
    return;
  }
  const boat = v.kind === "boat";
  const res = boat
    ? driveBoat(v, dt, keys)
    : driveVehicle(v, dt, keys, enterables, supportHeight);
  if (res.steep && performance.now() > steepToastAt) {
    steepToastAt = performance.now() + 5000;
    toast(
      "TOO STEEP<small>The snowmobile only goes on the flatter ground round base camp</small>",
      2200,
    );
  }
  if (mounted()) updateMounted(dt);
  if (res.impact > 5) {
    onCrash(v, res);
    if (vehicle !== v) return;
  } // may have thrown us out
  else if (res.impact > 1.5) {
    shake = Math.max(shake, 0.08);
    if (res.impact > 2.5)
      sfx.bump(res.impact, res.traffic || res.vehicle ? "vehicle" : "wall");
  }
  if (!boat) tyreFx(v, res, dt); // drifting / skidding: smoke off the back tyres
  if (res.scrape && Math.random() < 0.6) {
    // grinding along a wall
    const side = Math.random() < 0.5 ? -1 : 1,
      sp = specOf(v);
    crashSparks.emitter = new V3(
      v.mesh.position.x + Math.cos(v.heading) * sp.hw * side,
      0.5,
      v.mesh.position.z - Math.sin(v.heading) * sp.hw * side,
    );
    crashSparks.manualEmitCount = 6;
  }
  // body wobble after an impact (pitch + a little roll, decaying), on top of
  // the slope the vehicle is sitting on (boats rock on their own)
  if (!boat) bodyTilt(v, dt); // (driveBoat sets the hull's attitude)
  // drove into the sea / river: you're thrown out, the vehicle sinks
  if (
    !boat &&
    inWater(v.mesh.position.x, v.mesh.position.z, v.mesh.position.y)
  ) {
    drownVehicle(v);
    return;
  }
  if (performance.now() - lastMouseAt > 1200 && Math.abs(v.speed) > 2)
    yaw += angDiff(v.heading, yaw) * Math.min(1, dt * 2.5);
  if (realm === "him") {
    // (the snowmobile stays in the walkable part of the range, like you)
    const p = v.mesh.position,
      L = HIM.walk;
    p.x = clamp(p.x, HIM.x - L, HIM.x + L);
    p.z = clamp(p.z, HIM.z - L, HIM.z + L);
  }
  pos.copyFrom(v.mesh.position);
  if (state.night) {
    beam.setEnabled(true);
    const off = specOf(v).hd + 7.8;
    beam.position.set(
      pos.x + Math.sin(v.heading) * off,
      pos.y + 0.2,
      pos.z + Math.cos(v.heading) * off,
    );
    beam.rotation.y = v.heading;
  } else beam.setEnabled(false);
}

// ---------------------------------------------------------------- flying (planes.js)
// While you fly, the plane is `vehicle`. Crashing blows it up (or sinks it),
// and a moment later you're "taken down" — back on your feet at the airport
// (or at base camp, in the Himalayas). Flying near the range switches it on
// and the town off (behind a loading screen the first time); flying away
// switches back. Far out over the empty ocean you're turned round.
const SKY_POS = new V3(0, -1e4, 1e7);
let crashRespawn = null,
  planeRealmBusy = false,
  farToastAt = 0;
const cloudEl = document.createElement("div");
cloudEl.style.cssText =
  "position:fixed;inset:0;pointer-events:none;z-index:13;opacity:0;background:#eef1f5;transition:opacity .35s";
document.body.appendChild(cloudEl);
function updatePlane(dt) {
  const v = vehicle;
  beam.setEnabled(false);
  const res = flyPlane(v, dt, keys, realm);
  pos.copyFrom(v.mesh.position);
  if (res.crash) {
    crashPlane(v, res);
    return;
  }
  v.stall = res.stall && !v.onGround;
  if (res.touchdown) {
    const k = res.touchdown / v.spec.maxSink;
    shake = Math.max(shake, 0.04 + k * 0.25);
    if (k > 0.3) sfx.bump(3 + k * 6, "wall");
  }
  if (res.bump > 1) {
    shake = Math.max(shake, 0.15);
    sfx.bump(res.bump + 2, "vehicle");
  }
  // the Himalayas: close enough to the range, it's switched on
  const L = Math.max(Math.abs(pos.x - HIM.x), Math.abs(pos.z - HIM.z));
  if (!planeRealmBusy) {
    // flying north over the pass (the top of the map, anywhere across it): the
    // loading screen, and you come out flying up the Khumbu valley to Everest
    // (out east past the mist instead, you're heading for the isles)
    if (!realm && pos.z > WORLD.z1 - 20 && pos.x < MIST.e)
      planeWarp(true);
    // (or the long way round, over the sea to the range itself)
    else if (!realm && L < 9000) planeRealm(true);
    // out of the mountains: back over the pass, heading home
    else if (realm === "him" && L > 9300) planeWarp(false);
  }
  // nothing but ocean out past here: swing it back round toward the islands
  // (the Stormholm Isles: south of their outer islets — west, east and north
  // the mist takes you home before you get this far)
  const far =
    realm === "isle"
      ? pos.z - ISLE.z < -(ISLE.ext - 700) ||
        Math.abs(pos.x - ISLE.x) > ISLE.ext - 250 ||
        pos.z - ISLE.z > ISLE.ext - 250
      : !realm && Math.hypot(pos.x - 300, pos.z - 600) > 14000;
  if (far) {
    if (performance.now() > farToastAt) {
      farToastAt = performance.now() + 9000;
      toast(
        realm === "isle"
          ? "TURNING BACK<small>Nothing but ocean south of the isles — home is out through the mist, west, east or north</small>"
          : "TURNING BACK<small>Nothing but ocean out there — the Himalayas lie north over the pass, the Stormholm Isles through the mist off any other coast</small>",
        3200,
      );
    }
    const hx = realm === "isle" ? ISLE.x : 300,
      hz = realm === "isle" ? ISLE.z : 600;
    const d = angDiff(Math.atan2(hx - pos.x, hz - pos.z), v.heading);
    BABYLON.Quaternion.RotationAxis(
      BABYLON.Axis.Y,
      clamp(d, -1, 1) * 0.6 * dt,
    ).multiplyToRef(v.q, v.q);
  }
}
// E in a plane: only once it's stopped on the ground (and somewhere you can walk from)
function leavePlane() {
  const v = vehicle;
  if (!v.onGround) {
    ejectFrom(v);
    return;
  }
  if (Math.abs(v.speed) > 3) {
    toast(
      "STOP FIRST<small>Brake to a stop (<kbd>Space</kbd>), then press <kbd>E</kbd></small>",
      2200,
    );
    return;
  }
  const p = v.mesh.position;
  const out =
    realm === "isle"
      ? Math.max(Math.abs(p.x - ISLE.x), Math.abs(p.z - ISLE.z)) > ISLE.ext - 20
      : realm
    ? Math.max(Math.abs(p.x - HIM.x), Math.abs(p.z - HIM.z)) > HIM.walk - 20
    : p.x < WORLD.x0 + 4 ||
      p.x > WORLD.x1 - 4 ||
      p.z < WORLD.z0 + 4 ||
      p.z > WORLD.z1 - 4;
  if (out) {
    toast(
      "NOWHERE TO GO<small>Too far out to walk anywhere from here — fly on</small>",
      2400,
    );
    return;
  }
  v.speed = 0;
  exitVehicle();
}
// A crash never kills you: into the sea you swim clear as it goes down; on
// land it blows up and you're thrown clear of the wreck (knocked down for a
// moment, like coming off a totalled car).
function crashPlane(v, res) {
  const S = v.spec,
    p = v.mesh.position,
    sp = v.speed,
    h = v.heading;
  shake = Math.max(shake, 0.75);
  v.throttle = 0;
  if (res.water) {
    sfx.splash(Math.min(14, 6 + sp * 0.2));
    lastSplashAt = performance.now();
    forgetPlane(v);
    sinkMesh(v.mesh, Math.sin(h) * sp * 0.25, Math.cos(h) * sp * 0.25);
    v.speed = 0;
    outOfWreck(p.x - Math.cos(h) * (S.hw + 1.5), 0, p.z + Math.sin(h) * (S.hw + 1.5));
    vy = 0;
    onGround = true;
    facing = h;
    return;
  }
  // it blows up; the burnt-out wreck comes to rest where the plane was
  const at = new V3(res.x, res.y + 1, res.z);
  explode(at, S.boom);
  crashFX(at, 30, "vehicle");
  scare(res.x, res.z, 80);
  const g = planeGround(p.x, p.z, realm);
  if (g.water) {
    forgetPlane(v);
    sinkMesh(v.mesh, 0, 0);
  } else {
    wreckPlane(v, p.x, g.y, p.z);
    try {
      v.smokePS = missionSmoke(v.mesh);
    } catch {
      /* no smoke */
    }
  }
  v.speed = 0;
  // thrown clear: beside the wreck, flung on the way it was going
  const x = p.x - Math.cos(h) * (S.hw + 2),
    z = p.z + Math.sin(h) * (S.hw + 2),
    gy = planeGround(x, z, realm);
  outOfWreck(x, gy.water ? 0 : gy.y + 1, z);
  const fling = clamp(sp * 0.3, 6, 18);
  pushX = Math.sin(h) * fling;
  pushZ = Math.cos(h) * fling;
  vy = clamp(4 + sp * 0.05, 5, 9);
  onGround = false;
  downTimer = 2.2;
  facing = h;
}
// out of a crashed plane, on foot (or swimming) at (x, y, z)
function outOfWreck(x, y, z) {
  vehicle = null;
  beam.setEnabled(false);
  player.parent = null;
  player.setEnabled(true);
  body.rotation.x = 0;
  armR.sh.rotation.z = 0.16;
  blob.setEnabled(true);
  gun.setEnabled(weapon === "gun");
  camera.minZ = realm ? 0.2 : 0.12;
  pos.set(x, y, z);
}
// Flying through the pass: a loading screen, the range switched on (or off),
// and the plane put back in the air at the other end, still flying — up the
// Khumbu valley toward Everest, or south over the pass toward the town.
const EVEREST_L = { u: 150, v: 2350 }; // (himalaya.js PEAKS[0])
const VALLEY_IN = { u: 0, v: -3000 }; // where a plane comes in: down the valley, south of base camp
async function planeWarp(entering) {
  planeRealmBusy = true;
  const v = vehicle;
  const ok = await realmJump(entering ? "him" : false, entering ? "flying in over the pass" : "back over the pass", () => {
    if (!v || vehicle !== v) return;
    if (entering) {
      const x = HIM.x + VALLEY_IN.u,
        z = HIM.z + VALLEY_IN.v;
      warpPlane(
        v,
        x,
        z,
        Math.atan2(EVEREST_L.u - VALLEY_IN.u, EVEREST_L.v - VALLEY_IN.v),
      );
    } else warpPlane(v, WORLD_GATE.x, WORLD.z1 - 260, Math.PI);
  });
  if (ok) toast(
    entering
      ? "THE HIMALAYAS<small>Everest is dead ahead, at the head of the valley — climb past 8,850 m to fly over the summit. Base camp is the flat ground below. Fly out of the range to go home</small>"
      : "HOMEWARD<small>Back over the pass — Swayambhu's hill and Kathmandu ahead</small>",
    6000,
  );
  planeRealmBusy = false;
}
// Put a plane in the air at (x, z) heading h, well clear of everything in the
// next few kilometres ahead, flying at a safe speed.
function warpPlane(v, x, z, h) {
  const S = v.spec;
  if (v.kind === "dragon") {
    // (lower and slower: just clear of what's round it)
    let top = -1e9;
    for (let d = -60; d <= 700; d += 40)
      for (const side of [-60, 0, 60]) top = Math.max(top, planeGround(x + Math.sin(h) * d + Math.cos(h) * side, z + Math.cos(h) * d - Math.sin(h) * side, realm).y);
    v.info = shiftDragon(x - v.info.x, top + 90 - v.info.y, z - v.info.z, h);
    v.heading = h;
    pos.set(v.info.x, v.info.y, v.info.z);
    yaw = h;
    pitch = 0.26;
    pcInit = false;
    return;
  }
  let top = -1e9;
  for (let d = -200; d <= 3000; d += 100)
    for (const side of [-300, 0, 300]) {
      const px = x + Math.sin(h) * d + Math.cos(h) * side,
        pz = z + Math.cos(h) * d - Math.sin(h) * side;
      top = Math.max(top, planeGround(px, pz, realm).y);
    }
  v.mesh.position.set(x, top + 320, z);
  BABYLON.Quaternion.RotationYawPitchRollToRef(h, 0, 0, v.q);
  v.mesh.rotationQuaternion.copyFrom(v.q);
  v.heading = h;
  v.onGround = false;
  v.vs = v.rr = v.rp = v.gPitch = 0;
  v.speed = Math.max(v.speed, S.stall * 1.6);
  v.throttle = Math.max(v.throttle, 0.7);
  planeAxes(v);
  pos.copyFrom(v.mesh.position);
  yaw = h;
  pitch = 0.16;
  pcInit = false;
}
// ---- ejecting: E / Enter in the air
// The seat fires you up and out with some of the plane's speed; a second
// later the parachute opens and you float down (WASD steers it). The empty
// plane noses over into a spiral dive and goes in somewhere.
const ghosts = []; // { v, t, realm }
const GHOST_KEYS = { ArrowDown: true, KeyD: true };
let chute = null; // { t, open }
function ejectFrom(v) {
  planeAxes(v);
  const F = v.F,
    U = v.U,
    p = v.mesh.position,
    sp = v.speed;
  vehicle = null;
  player.parent = null;
  player.setEnabled(true);
  blob.setEnabled(true);
  gun.setEnabled(weapon === "gun");
  camera.minZ = realm ? 0.2 : 0.12;
  // out through the canopy: above the plane, clear of its tail
  const up = U.y > 0.2 ? U : new V3(0, 1, 0);
  pos.set(
    p.x + up.x * (v.spec.camH + 1.5),
    p.y + up.y * (v.spec.camH + 1.5),
    p.z + up.z * (v.spec.camH + 1.5),
  );
  vy = 14 + Math.max(0, F.y * sp * 0.3);
  onGround = false;
  airVel.x = F.x * sp * 0.3 || 0.01;
  airVel.z = F.z * sp * 0.3;
  pushX = pushZ = 0;
  facing = v.heading;
  yaw = v.heading;
  chute = { t: 0, open: false };
  shake = Math.max(shake, 0.35);
  sfx.explosion(25, 0.3, 0); // the seat's charge
  toast(
    "EJECTED<small>The parachute opens in a moment — <kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> to steer it down</small>",
    3000,
  );
  // the plane flies on without you, and not for long
  v.locked = true;
  v.throttle = Math.max(v.throttle, 0.5);
  ghosts.push({ v, t: 0, realm });
}
function updateGhosts(dt) {
  for (let i = ghosts.length - 1; i >= 0; i--) {
    const g = ghosts[i],
      v = g.v;
    g.t += dt;
    if (g.realm !== realm || g.t > 90) {
      // (out of this world now: gone)
      ghosts.splice(i, 1);
      forgetPlane(v);
      if (!v.mesh.isDisposed()) v.mesh.dispose();
      continue;
    }
    const res = flyPlane(v, dt, GHOST_KEYS, realm);
    if (!res.crash) continue;
    ghosts.splice(i, 1);
    const p = v.mesh.position,
      near = Math.hypot(p.x - pos.x, p.z - pos.z) < 400;
    if (res.water) {
      if (near) sfx.splash(12);
      forgetPlane(v);
      sinkMesh(v.mesh, 0, 0);
      continue;
    }
    explode(new V3(res.x, res.y + 1, res.z), v.spec.boom);
    scare(res.x, res.z, 80);
    if (near) shake = Math.max(shake, 0.3);
    const gr = planeGround(p.x, p.z, realm);
    if (gr.water) {
      forgetPlane(v);
      sinkMesh(v.mesh, 0, 0);
    } else {
      wreckPlane(v, p.x, gr.y, p.z);
      try {
        v.smokePS = missionSmoke(v.mesh);
      } catch {
        /* no smoke */
      }
    }
  }
}
// The parachute: a canopy over your head; you sink at ~5 m/s and drift.
let canopy = null;
function canopyMesh() {
  if (canopy) return canopy;
  const top = MB.CreateSphere(
    "chute",
    {
      diameter: 2,
      segments: 12,
      slice: 0.5,
      sideOrientation: BABYLON.Mesh.DOUBLESIDE,
    },
    scene,
  );
  top.scaling.set(3.2, 1.3, 2.6);
  top.position.y = 5.2;
  const cm = litMat("chuteM", hex("#e8562a"), 0.05);
  cm.backFaceCulling = false;
  top.material = cm;
  const lineM = litMat("chuteLineM", hex("#e6e2d6"), 0.05);
  const parts = [top];
  for (const [x, z] of [
    [-2.8, -1.6],
    [2.8, -1.6],
    [-2.8, 1.6],
    [2.8, 1.6],
  ]) {
    const l = MB.CreateCylinder(
      "chuteLine",
      { height: 1, diameter: 0.03, tessellation: 4 },
      scene,
    );
    const a = new V3(0, 1.7, 0),
      b = new V3(x, 5.2, z);
    l.scaling.y = V3.Distance(a, b);
    l.position.copyFrom(a.add(b).scale(0.5));
    l.lookAt(b);
    l.rotation.x += Math.PI / 2;
    l.material = lineM;
    parts.push(l);
  }
  canopy = new BABYLON.TransformNode("chuteRoot", scene);
  for (const m of parts) {
    m.parent = canopy;
    m.isPickable = false;
  }
  canopy.setEnabled(false);
  return canopy;
}
function updateChute(dt) {
  if (!chute) return;
  if (onGround || swimming || swing || zip || vehicle || home || playerDead) {
    chute = null;
    if (canopy) canopy.setEnabled(false);
    return;
  }
  chute.t += dt;
  if (!chute.open && chute.t > 1.0 && vy < 2) {
    chute.open = true;
    canopyMesh().setEnabled(true);
    sfx.swish(true, 0);
  }
  if (chute.open) {
    // drag: down to a gentle sink, and the forward speed bleeds off to a drift
    if (vy < -5.2) vy += (-5.2 - vy) * Math.min(1, dt * 3);
    const hs = Math.hypot(airVel.x, airVel.z);
    if (hs > 6) {
      const k = Math.exp(-dt * 0.9);
      airVel.x *= k;
      airVel.z *= k;
    }
    if (Math.abs(airVel.x) + Math.abs(airVel.z) < 0.02) airVel.x = 0.02; // (keeps WASD steering the drift)
    canopy.position.copyFrom(pos);
    canopy.rotation.y = facing;
  }
}
// arms up on the risers while it's open
function poseChute() {
  if (!chute || !chute.open) return;
  armL.sh.rotation.x = armR.sh.rotation.x = -2.75;
  armL.sh.rotation.z = -0.3;
  armR.sh.rotation.z = 0.3;
  armL.el.rotation.x = armR.el.rotation.x = -0.2;
  legL.hip.rotation.x = -0.15;
  legR.hip.rotation.x = 0.1;
  legL.knee.rotation.x = legR.knee.rotation.x = 0.25;
}
// Switch the Himalayas on (entering) or off, mid-flight.
async function planeRealm(entering) {
  planeRealmBusy = true;
  const ok = await realmJump(entering ? "him" : false, entering ? "the roof of the world" : "over the sea to the islands");
  if (ok) toast(
    entering
      ? "THE HIMALAYAS<small>Everest is the giant to the north — its summit is over 8,800 m, so climb high</small>"
      : "HOMEWARD<small>Out of the mountains, over the sea to the islands</small>",
    4200,
  );
  planeRealmBusy = false;
}
// The chase camera: behind and a little above the plane, looking past its
// nose. The mouse swings the view round it; left alone it settles back.
let pcInit = false;
const pcOff = new V3();
function planeCamera(dt) {
  const v = vehicle,
    S = v.spec;
  planeAxes(v);
  const F = v.F,
    p = v.mesh.position;
  const hdg = Math.atan2(F.x, F.z),
    fp = Math.asin(clamp(F.y, -1, 1));
  if (performance.now() - Math.max(lastMouseAt, lastMouseYAt) > 1500) {
    const k = Math.min(1, dt * 2.5);
    yaw += angDiff(hdg, yaw) * k;
    pitch += (clamp(0.16 - fp * 0.8, -0.8, 1.1) - pitch) * k;
  }
  pitch = clamp(pitch, -0.9, 1.25);
  const d =
      S.camDist *
      (camDist / 6) *
      (1 + 0.2 * clamp((v.speed - S.stall) / S.vmax, 0, 1)),
    cp = Math.cos(pitch);
  const wx = -Math.sin(yaw) * cp * d,
    wy = Math.sin(pitch) * d,
    wz = -Math.cos(yaw) * cp * d;
  // (the offset is smoothed, not the position: at 200 m/s a trailing camera
  // would fall far behind)
  if (!pcInit) {
    pcOff.set(wx, wy, wz);
    pcInit = true;
  }
  const k = 1 - Math.exp(-dt * 6);
  pcOff.x += (wx - pcOff.x) * k;
  pcOff.y += (wy - pcOff.y) * k;
  pcOff.z += (wz - pcOff.z) * k;
  const tx = p.x,
    ty = p.y + S.camH,
    tz = p.z;
  let cy = ty + pcOff.y;
  const gy = planeGround(tx + pcOff.x, tz + pcOff.z, realm).y + 1.5;
  if (cy < gy) cy = gy;
  camera.position.set(tx + pcOff.x, cy, tz + pcOff.z);
  camBase.copyFrom(camera.position);
  if (shake > 0.001) {
    const s2 = shake * shake * 0.8;
    camera.position.addInPlaceFromFloats(
      (Math.random() - 0.5) * s2,
      (Math.random() - 0.5) * s2,
      (Math.random() - 0.5) * s2,
    );
    shake = Math.max(0, shake - dt * 1.6);
  }
  const ah = S.hd * 0.8;
  camTarget.set(tx + F.x * ah, ty + F.y * ah, tz + F.z * ah);
  camera.setTarget(camTarget);
  keepCameraLevel();
  camera.fov +=
    (1.0 + 0.16 * clamp((v.speed - 30) / 160, 0, 1) - camera.fov) *
    Math.min(1, dt * 2);
}

// ---------------------------------------------------------------- shooting
const pedBox = {
  rot: null,
  lx0: 0,
  lx1: 0,
  lz0: 0,
  lz1: 0,
  minY: 0,
  maxY: 1.8,
};
function raycast(o, d, tmin, tmax) {
  let best = tmax,
    hit = null;
  for (let t = tmin; t < best; t += 6) {
    const t2 = Math.min(t + 6, best);
    const ax = o.x + d.x * t,
      az = o.z + d.z * t,
      bx = o.x + d.x * t2,
      bz = o.z + d.z * t2;
    for (const s of query(
      Math.min(ax, bx),
      Math.max(ax, bx),
      Math.min(az, bz),
      Math.max(az, bz),
    )) {
      const th = rayBox(o, d, s, tmin, best);
      if (th !== null && th < best) {
        best = th;
        hit = { solid: s };
      }
    }
  }
  for (const t of traffic) {
    if (Math.abs(t.vx - o.x) > tmax || Math.abs(t.vz - o.z) > tmax) continue;
    const th = rayBox(o, d, t.box, tmin, best);
    if (th !== null && th < best) {
      best = th;
      hit = { traffic: t };
    }
  }
  for (const m of missionShootables()) {
    const th = rayBox(o, d, m.box, tmin, best);
    if (th !== null && th < best) {
      best = th;
      hit = { mission: m };
    }
  }
  // (Swayambhu's wolves, tigers and bears, and the Gatekeeper)
  for (const m of villainShootables()) {
    const th = rayBox(o, d, m.box, tmin, best);
    if (th !== null && th < best) {
      best = th;
      hit = { mission: m };
    }
  }
  for (const m of wildlifeShootables()) {
    const th = rayBox(o, d, m.box, tmin, best);
    if (th !== null && th < best) {
      best = th;
      hit = { mission: m };
    }
  }
  // (the police helicopters)
  for (const m of heliTargets()) {
    const th = rayBox(o, d, m.box, tmin, best);
    if (th !== null && th < best) {
      best = th;
      hit = { mission: m };
    }
  }
  for (const p of peds) {
    if (Math.abs(p.x - o.x) > 120 || Math.abs(p.z - o.z) > 120) continue;
    const down = p.state === "down";
    pedBox.lx0 = p.x - (down ? 0.9 : 0.3);
    pedBox.lx1 = p.x + (down ? 0.9 : 0.3);
    pedBox.lz0 = p.z - (down ? 0.9 : 0.3);
    pedBox.lz1 = p.z + (down ? 0.9 : 0.3);
    const py = terrainH(p.x, p.z);
    pedBox.minY = py;
    pedBox.maxY = py + (down ? 0.45 : 1.8);
    const th = rayBox(o, d, pedBox, tmin, best);
    if (th !== null && th < best) {
      best = th;
      hit = { ped: p, head: false };
      // the head: high enough, and passing near enough to the middle of them
      if (!down && o.y + d.y * th > py + 1.46) {
        const l = Math.hypot(d.x, d.z);
        hit.head = l > 0.05 && Math.abs((p.x - o.x) * d.z - (p.z - o.z) * d.x) / l < 0.19;
      }
    }
  }
  const tg = groundHit(o, d, tmin, best);
  if (tg !== null) {
    best = tg;
    hit = { ground: true };
  }
  return { t: best, hit };
}
// Where a ray meets the ground (the y = 0 plane, or Kathmandu's hillside).
function groundHit(o, d, tmin, tmax) {
  const T = TERRAIN_BOX;
  const ex = o.x + d.x * tmax,
    ez = o.z + d.z * tmax;
  const overHills =
    Math.max(o.x, ex) > T.x0 &&
    Math.min(o.x, ex) < T.x1 &&
    Math.max(o.z, ez) > T.z0 &&
    Math.min(o.z, ez) < T.z1;
  if (!overHills) {
    if (d.y >= 0) return null;
    const tg = -o.y / d.y;
    return tg > tmin && tg < tmax ? tg : null;
  }
  // march along the ray, then refine the crossing
  const above = (t) => o.y + d.y * t - terrainH(o.x + d.x * t, o.z + d.z * t);
  const end = Math.min(tmax, 600);
  let ta = tmin,
    fa = above(ta);
  if (fa < 0) return null;
  for (let t = tmin + 1.5; ; t += 1.5) {
    const tb = Math.min(t, end),
      fb = above(tb);
    if (fb < 0) {
      let lo = ta,
        hi = tb;
      for (let k = 0; k < 8; k++) {
        const m = (lo + hi) / 2;
        if (above(m) < 0) hi = m;
        else lo = m;
      }
      return hi < tmax ? hi : null;
    }
    if (tb >= end) return null;
    ta = tb;
    fa = fb;
  }
}
// (spare: leaves the police standing — it was their own shell)
function explode(at, scale = 1, spare = false) {
  sfx.explosion(
    Math.hypot(at.x - pos.x, at.z - pos.z),
    scale,
    panOf(at.x, at.z),
  );
  const f = flashT.createInstance("boom");
  f.position.copyFrom(at);
  addEffect(f, 0.45, (k, m) =>
    m.scaling.setAll((1.5 + k * 7) * scale * (1 - k * 0.4)),
  );
  smoke(at, 12);
  scare(at.x, at.z, 70);
  for (const p of peds) {
    const dx = p.x - at.x,
      dz = p.z - at.z,
      d = Math.hypot(dx, dz);
    if (d < 7 && !(spare && p.cop)) knockDown(p, (dx / (d || 1)) * 9, (dz / (d || 1)) * 9);
  }
  if (!vehicle) {
    const dx = pos.x - at.x,
      dz = pos.z - at.z,
      d = Math.hypot(dx, dz);
    if (d < 7) {
      const k = 1 - d / 7;
      pushX += (dx / (d || 1)) * 14 * k;
      pushZ += (dz / (d || 1)) * 14 * k;
      vy = Math.max(vy, 7 * k);
      onGround = false;
    }
  }
}
// A tank's shell bursting (or a helicopter coming down) at `at`: hurts you by
// how close it was, unless there's a wall between.
function blast(at, k = 1) {
  explode(new V3(at.x, at.y, at.z), 0.75 * k, true);
  const dx = pos.x - at.x, dy = pos.y + 0.9 - at.y, dz = pos.z - at.z,
    d = Math.hypot(dx, dy, dz), R = 7.5 * k;
  shake = Math.max(shake, clamp(1.1 - d / 45, 0, 0.8));
  if (d > R || playerDead || home) return;
  if (d > 2 && !shotClear({ x: at.x, y: at.y + 0.6, z: at.z }, { x: pos.x, y: pos.y + 1.1, z: pos.z })) return;
  const f = 1 - d / R, v = vehicle;
  hurtPlayer(8 + 42 * f, dx / (d || 1), dz / (d || 1));
  if (playerDead || !v || v !== vehicle || (v.kind !== "car" && v.kind !== "bike")) return;
  const sp = specOf(v);
  if (sp.unique) return; // (the garage's pair: nothing wrecks them)
  if (v.health === undefined) v.health = fullHealth(sp);
  v.health -= fullHealth(sp) * (0.12 + 0.3 * f);
  if (v.health <= 0) {
    throwPlayer(v, 14, 1);
    v.solid.off = true;
    wreck(v);
    v.solid = vehicleSolid(v);
  } else updateDamageSmoke(v);
}
// How much a vehicle takes before it blows up: its spec's hits, this many times
// over in crashes (and ten points of health each), and SHOT_LIFE times in shots.
// One crash, however fast, never takes more than ONE_CRASH of a full life.
const LIFE = { car: 3, bike: 5 }, SHOT_LIFE = 2, ONE_CRASH = 0.3;
const lifeOf = (sp) => LIFE[sp.kind] ?? 2;
const fullHealth = (sp) => sp.hits * 10 * lifeOf(sp);
const crashDamage = (sp, impact, k) => Math.min(Math.max(0, impact - 4) * k, fullHealth(sp) * ONE_CRASH);
function wreck(v) {
  if (specOf(v).unique) return;
  if (v.kind === "plane") {
    if (v.wrecked) return;
    const p = v.mesh.position;
    explode(p.add(new V3(0, 1.5, 0)), v.spec.boom * 0.8);
    wreckPlane(v, p.x, p.y, p.z);
    try {
      v.smokePS = missionSmoke(v.mesh);
    } catch {
      /* no smoke */
    }
    return;
  }
  if (v.smokePS) {
    v.smokePS.dispose();
    v.smokePS = null;
  }
  swapToBurnt(v);
  explode(v.mesh.position.add(new V3(0, 0.6, 0)), v.kind === "car" ? 1 : 0.6);
}

// ---------------------------------------------------------------- crashes
// Shared particle systems (emit on demand with manualEmitCount).
const crashSparks = new BABYLON.ParticleSystem("crashSparks", 600, scene);
crashSparks.particleTexture = smokeTex;
crashSparks.emitter = new V3(0, -100, 0);
crashSparks.minEmitBox = new V3(-0.4, -0.2, -0.4);
crashSparks.maxEmitBox = new V3(0.4, 0.3, 0.4);
crashSparks.color1 = new BABYLON.Color4(1, 0.9, 0.45, 1);
crashSparks.color2 = new BABYLON.Color4(1, 0.55, 0.1, 1);
crashSparks.colorDead = new BABYLON.Color4(0.4, 0.1, 0, 0);
crashSparks.minSize = 0.06;
crashSparks.maxSize = 0.2;
crashSparks.minLifeTime = 0.25;
crashSparks.maxLifeTime = 0.75;
crashSparks.direction1 = new V3(-5, 2, -5);
crashSparks.direction2 = new V3(5, 8, 5);
crashSparks.minEmitPower = 1;
crashSparks.maxEmitPower = 2.6;
crashSparks.gravity = new V3(0, -16, 0);
crashSparks.blendMode = BABYLON.ParticleSystem.BLENDMODE_ADD;
crashSparks.emitRate = 0;
crashSparks.start();
const crashDust = new BABYLON.ParticleSystem("crashDust", 300, scene);
crashDust.particleTexture = smokeTex;
crashDust.emitter = new V3(0, -100, 0);
crashDust.minEmitBox = new V3(-0.8, 0, -0.8);
crashDust.maxEmitBox = new V3(0.8, 0.8, 0.8);
crashDust.color1 = new BABYLON.Color4(0.55, 0.52, 0.48, 0.55);
crashDust.color2 = new BABYLON.Color4(0.35, 0.33, 0.3, 0.45);
crashDust.colorDead = new BABYLON.Color4(0.3, 0.3, 0.3, 0);
crashDust.minSize = 0.6;
crashDust.maxSize = 1.8;
crashDust.minLifeTime = 0.7;
crashDust.maxLifeTime = 1.6;
crashDust.direction1 = new V3(-1.5, 0.6, -1.5);
crashDust.direction2 = new V3(1.5, 2.2, 1.5);
crashDust.minEmitPower = 0.6;
crashDust.maxEmitPower = 1.4;
crashDust.gravity = new V3(0, 0.4, 0);
crashDust.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
crashDust.emitRate = 0;
crashDust.start();
// Tyre smoke: puffs off the back wheels while a car drifts / skids (one
// emitter per back tyre — a particle system emits from wherever its emitter
// is when the frame is drawn).
function makeTyreSmoke(name) {
  const ps = new BABYLON.ParticleSystem(name, 200, scene);
  ps.particleTexture = smokeTex;
  ps.emitter = new V3(0, -100, 0);
  ps.minEmitBox = new V3(-0.15, 0, -0.15);
  ps.maxEmitBox = new V3(0.15, 0.15, 0.15);
  ps.color1 = new BABYLON.Color4(0.86, 0.86, 0.86, 0.42);
  ps.color2 = new BABYLON.Color4(0.72, 0.72, 0.74, 0.34);
  ps.colorDead = new BABYLON.Color4(0.7, 0.7, 0.7, 0);
  ps.minSize = 0.7;
  ps.maxSize = 1.6;
  ps.addSizeGradient(0, 0.5);
  ps.addSizeGradient(1, 2.4);
  ps.minLifeTime = 0.9;
  ps.maxLifeTime = 1.8;
  ps.direction1 = new V3(-0.6, 0.4, -0.6);
  ps.direction2 = new V3(0.6, 1.1, 0.6);
  ps.minEmitPower = 0.4;
  ps.maxEmitPower = 1.0;
  ps.gravity = new V3(0, 0.35, 0);
  ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
  ps.emitRate = 0;
  ps.start();
  return ps;
}
const tyreSmoke = [makeTyreSmoke("tyreSmokeL"), makeTyreSmoke("tyreSmokeR")];
let skidAmt = 0,
  smokeAcc = 0;
function tyreFx(v, res, dt) {
  skidAmt += ((res.skid || 0) - skidAmt) * Math.min(1, dt * 10);
  if (skidAmt < 0.15) return;
  // a few puffs a second per tyre — more the harder it slides
  smokeAcc += skidAmt * 18 * dt;
  const n = Math.floor(smokeAcc);
  if (!n) return;
  smokeAcc -= n;
  const sp = specOf(v),
    h = v.heading,
    back = -sp.hd * 0.72,
    bike = v.kind === "bike",
    p = v.mesh.position;
  for (let i = 0; i < (bike ? 1 : 2); i++) {
    const lx = bike ? 0 : sp.hw * 0.85 * (i ? 1 : -1),
      ps = tyreSmoke[i];
    if (!ps.emitter || ps.emitter.y < -50) ps.emitter = new V3();
    ps.emitter.set(
      p.x + Math.sin(h) * back + Math.cos(h) * lx,
      p.y + 0.15,
      p.z + Math.cos(h) * back - Math.sin(h) * lx,
    );
    ps.manualEmitCount = Math.max(ps.manualEmitCount, 0) + n;
  }
}
// Debris chunks + glass shards fly off and fall.
const debrisT = MB.CreateBox("debris", { size: 1 }, scene);
debrisT.material = litMat("debrisM", hex("#2a2b2e"), 0.3);
debrisT.setEnabled(false);
const shardT = MB.CreateBox("shard", { size: 1 }, scene);
shardT.material = litMat("shardM", hex("#9fc3d6"), 0.8);
shardT.setEnabled(false);
function debris(at, n, power) {
  for (let i = 0; i < n; i++) {
    const glass = Math.random() < 0.45;
    const m = (glass ? shardT : debrisT).createInstance("d");
    const s = glass ? 0.05 + Math.random() * 0.08 : 0.08 + Math.random() * 0.22;
    m.scaling.set(s, s * (glass ? 0.3 : 0.6), s * (glass ? 1 : 1.3));
    const a = Math.random() * Math.PI * 2,
      sp = power * (0.3 + Math.random() * 0.7);
    const vx = Math.cos(a) * sp,
      vz = Math.sin(a) * sp,
      vy0 = 2 + Math.random() * power * 0.5;
    const spin = new V3(
      Math.random() * 12,
      Math.random() * 12,
      Math.random() * 12,
    );
    const life = 1.6 + Math.random() * 1.2;
    m.position.copyFrom(at);
    addEffect(m, life, (k, mesh) => {
      const t = k * life;
      const y = at.y + vy0 * t - 9.8 * t * t;
      const tt =
        y > 0.05 ? t : (vy0 + Math.sqrt(vy0 * vy0 + 19.6 * at.y)) / 19.6; // stop where it lands
      mesh.position.set(at.x + vx * tt, Math.max(0.05, y), at.z + vz * tt);
      if (y > 0.05) mesh.rotation.set(spin.x * t, spin.y * t, spin.z * t);
    });
  }
}

// Sound lives in sound.js; the browser only lets it start after a click / key.
canvas.addEventListener("pointerdown", () => sfx.unlock());
// Is (x, z) open water — the sea (unless you're up on a bridge deck over it)
// or the London river (not on one of its bridges)? y = your height.
// keep to the map (or, up in the Himalayas, to the walkable part of the range)
function clampToWorld() {
  if (home) return;
  if (realm === "isle") {
    // (on foot — or swimming — out in the isles: take a boat or a plane home)
    pos.x = clamp(pos.x, ISLE.x - ISLE.ext + 10, ISLE.x + ISLE.ext - 10);
    pos.z = clamp(pos.z, ISLE.z - ISLE.ext + 10, ISLE.z + ISLE.ext - 10);
    return;
  }
  if (realm) {
    pos.x = clamp(pos.x, HIM.x - HIM.walk, HIM.x + HIM.walk);
    pos.z = clamp(pos.z, HIM.z - HIM.walk, HIM.z + HIM.walk);
    return;
  }
  // (London's Sea Line pier runs out past the east edge: along it, and in
  // the water round it, you can go on out to its end)
  const pier = seaLinePier();
  if (pier && pos.x > WORLD.x1 - 2 && pos.z > pier.z0 - 3 && pos.z < pier.z1 + 3) {
    pos.x = Math.min(pos.x, pier.x1);
    pos.z = clamp(pos.z, pier.z0, pier.z1);
    return;
  }
  pos.x = clamp(pos.x, WORLD.x0 + 2, WORLD.x1 - 2);
  pos.z = clamp(pos.z, WORLD.z0 + 2, WORLD.z1 - 2);
}
function inWater(x, z, y = pos.y) {
  if (realm === "isle") return !home && seaAt(x, z) && !onSeaLinePier(x, z, y); // (the isles' sea: wherever the land is under it)
  if (home || realm) return false; // (interiors are built far out in what is now open sea)
  if (seaAt(x, z)) return !(onBridge(x, z) && y >= deckAt(x, z) - 1.6) && !onSeaLinePier(x, z, y);
  return riverDist(x, z) < RW - 0.3 && (roadDist(x, z) > 0 || y < -1.1); // (diving, you can go under its bridges)
}
// Left/right placement (-1..1) of a world point relative to the camera.
function panOf(x, z) {
  const dx = x - pos.x,
    dz = z - pos.z,
    d = Math.hypot(dx, dz) || 1;
  return (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d;
}
// People: a cry when someone is knocked down; a casual remark when you walk
// up to someone (at most one every few seconds, so a crowd isn't a chorus).
let nextTalkAt = 0;
// someone riding in the traffic thrown off their bike: down in the street
trafficHooks.riderOff = (x, z, vx, vz, look) => spawnFallenRider(x, z, vx, vz, look);
pedHooks.onDown = (p, force) => {
  if (!p.ko)
    sfx.npcDeath(Math.hypot(p.x - pos.x, p.z - pos.z), panOf(p.x, p.z)); // (a knockout isn't a death)
  missionOnPedDown(p, force);
  // (anyone but a cop or a gunman, knocked down near you: that's on you — but
  // nobody calls the police over a fist fight: they're only out cold)
  if (!p.goon && !(p.ko && weapon !== "sword") && Math.hypot(p.x - pos.x, p.z - pos.z) < 40) crime("down");
};
pedHooks.onNear = (p, d) => {
  const now = performance.now();
  if (now < nextTalkAt || inConversation()) return;
  nextTalkAt = now + 3500;
  sfx.npcTalk(d, panOf(p.x, p.z));
};

let shake = 0; // camera shake amount (0..1)
// A story character shoves the player away (dx, dz = unit push direction).
function shovePlayer(dx, dz) {
  if (vehicle) return;
  pushX = dx * 8;
  pushZ = dz * 8;
  shake = Math.max(shake, 0.35);
}
let downTimer = 0; // player lying on the ground after being thrown
function crashFX(at, impact, what = "wall") {
  crashSparks.emitter = at.clone();
  crashSparks.manualEmitCount = Math.round(20 + impact * 4);
  crashDust.emitter = at.clone();
  crashDust.manualEmitCount = Math.round(4 + impact * 0.6);
  debris(
    at,
    Math.round(clamp(impact / 2.5, 3, 22)),
    clamp(impact * 0.35, 3, 14),
  );
  shake = Math.max(shake, clamp(impact / 28, 0.15, 1));
  sfx.crash(impact, what);
}
// Engine smoke once a vehicle is badly damaged (grey → black as it gets worse).
function updateDamageSmoke(v) {
  const sp = specOf(v),
    frac = v.health / fullHealth(sp);
  if (frac > 0.45 || v.wrecked) return;
  if (!v.smokePS) {
    const ps = new BABYLON.ParticleSystem("engineSmoke", 120, scene);
    ps.particleTexture = smokeTex;
    ps.emitter = v.mesh;
    ps.minEmitBox = new V3(-0.3, sp.ht * 0.65, sp.hd * 0.55);
    ps.maxEmitBox = new V3(0.3, sp.ht * 0.75, sp.hd * 0.75);
    ps.minSize = 0.4;
    ps.maxSize = 1.2;
    ps.minLifeTime = 1;
    ps.maxLifeTime = 2.2;
    ps.direction1 = new V3(-0.4, 1.5, -0.4);
    ps.direction2 = new V3(0.4, 2.5, 0.4);
    ps.colorDead = new BABYLON.Color4(0, 0, 0, 0);
    ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
    ps.start();
    v.smokePS = ps;
  }
  const dark = frac < 0.2;
  v.smokePS.emitRate = dark ? 40 : 16;
  v.smokePS.color1 = dark
    ? new BABYLON.Color4(0.08, 0.08, 0.08, 0.7)
    : new BABYLON.Color4(0.6, 0.6, 0.6, 0.45);
  v.smokePS.color2 = dark
    ? new BABYLON.Color4(0.15, 0.13, 0.12, 0.6)
    : new BABYLON.Color4(0.45, 0.45, 0.45, 0.35);
}
// Black smoke pouring off a mission vehicle that's been shot up / rammed.
function missionSmoke(mesh) {
  const ps = new BABYLON.ParticleSystem("missionSmoke", 120, scene);
  ps.particleTexture = smokeTex;
  ps.emitter = mesh;
  ps.minEmitBox = new V3(-0.4, 1.0, 1.0);
  ps.maxEmitBox = new V3(0.4, 1.3, 1.8);
  ps.minSize = 0.5;
  ps.maxSize = 1.5;
  ps.minLifeTime = 1;
  ps.maxLifeTime = 2.4;
  ps.direction1 = new V3(-0.4, 1.5, -0.4);
  ps.direction2 = new V3(0.4, 2.6, 0.4);
  ps.color1 = new BABYLON.Color4(0.08, 0.08, 0.08, 0.7);
  ps.color2 = new BABYLON.Color4(0.16, 0.14, 0.13, 0.6);
  ps.colorDead = new BABYLON.Color4(0, 0, 0, 0);
  ps.emitRate = 34;
  ps.blendMode = BABYLON.ParticleSystem.BLENDMODE_STANDARD;
  ps.start();
  return ps;
}
// Throw the player off a bike / out of a totalled car.
function throwPlayer(v, impact, dirSign) {
  const h = v.heading;
  exitVehicle();
  if (v.kind === "bike" && !v.wrecked) {
    // the bike falls over where it stopped
    v.mesh.unfreezeWorldMatrix();
    v.mesh.rotation.z = 1.35;
    v.mesh.position.y = terrainH(v.mesh.position.x, v.mesh.position.z) + 0.15;
    v.mesh.freezeWorldMatrix();
  }
  const p = v.mesh.position;
  pos.set(p.x, p.y + 1.0, p.z);
  const fling = clamp(impact * 0.45, 4, 18) * dirSign;
  pushX = Math.sin(h) * fling;
  pushZ = Math.cos(h) * fling;
  vy = clamp(3 + impact * 0.14, 4, 9);
  onGround = false;
  downTimer = clamp(1.2 + impact * 0.04, 1.4, 3);
  facing = h + (dirSign < 0 ? Math.PI : 0);
}
// Called when the player's vehicle hits something hard.
function onCrash(v, res) {
  const sp = specOf(v),
    I = res.impact;
  if (v.health === undefined) v.health = fullHealth(sp);
  const at = new V3(
    res.x,
    v.mesh.position.y + Math.min(sp.ht * 0.5, 1.0),
    res.z,
  );
  crashFX(at, I, res.traffic || res.vehicle ? "vehicle" : "wall");
  scare(at.x, at.z, 35);
  v.wobble = Math.min(0.14, I * 0.006);
  if (!sp.unique) v.health -= crashDamage(sp, I, res.traffic ? 0.9 : 1.1);
  if (res.traffic) {
    const t = res.traffic;
    crime(t.police ? "ramCop" : "ram", t.police ? undefined : 4 + I * 0.3);
    const myMass = sp.hd * sp.hw * (sp.armoured ? 2 : 1);
    knockTraffic(
      t,
      t.vx - v.mesh.position.x,
      t.vz - v.mesh.position.z,
      I,
      myMass / 2.1,
    );
    t.hits += (I / 7) * (sp.armoured ? 2 : 1);
    if (t.hits >= t.spec.hits * lifeOf(t.spec)) {
      crime("wreck");
      const w = stealTraffic(t);
      w.solid.off = true;
      wreck(w);
      w.solid = vehicleSolid(w);
    }
  }
  if (v.health <= 0) {
    // totalled: thrown clear, then it blows
    throwPlayer(v, I, res.dir);
    v.solid.off = true;
    wreck(v);
    v.solid = vehicleSolid(v);
    return;
  }
  if (v.kind === "bike" && I > (sp.unique ? 15 : 9)) {
    throwPlayer(v, I, res.dir);
    return;
  }
  updateDamageSmoke(v);
}
function damageVehicle(v) {
  if (v.wrecked || v === vehicle || specOf(v).unique) return;
  if (++v.hits >= specOf(v).hits * SHOT_LIFE) wreck(v);
}
function damageTraffic(t) {
  t.hits++;
  t.stopUntil = performance.now() + 6000;
  if (t.hits >= t.spec.hits * SHOT_LIFE) {
    const v = stealTraffic(t);
    v.solid.off = true;
    wreck(v);
    v.solid = vehicleSolid(v);
  }
}
// Aiming: the crosshair ray goes from the camera through the screen centre.
// Anything between the camera and the player is skipped (tmin), so the
// crosshair picks what is *in front of* the player.
function aimRay() {
  const o = camera.position.clone();
  const d = camera.getDirection(BABYLON.Axis.Z).normalize();
  const tmin = fpActive()
    ? 0.15
    : Math.max(0.3, V3.Dot(camTarget.subtract(o), d) + 0.5);
  return { o, d, tmin };
}
let aimElev = 0;
// Turn the body toward a world point and raise the gun arm to its height.
function poseToward(x, y, z, dt = 1) {
  const dx = x - pos.x,
    dz = z - pos.z;
  // the gun hangs off the right shoulder (~0.33 m, or wherever the character
  // model's is), so turn a touch further left for its barrel — not the chest —
  // to line up with the target
  const hd = Math.max(0.5, Math.hypot(dx, dz));
  const want =
    Math.atan2(dx, dz) -
    Math.asin(Math.min(0.9, (hero ? hero.shoulderX : 0.33) / hd));
  facing += angDiff(want, facing) * Math.min(1, dt * 20);
  aimElev = Math.atan2(
    y - (pos.y + (hero ? hero.shoulderY : 1.46)),
    Math.max(0.5, Math.hypot(dx, dz)),
  );
}

// A gun held in both hands, raised: its butt in the right shoulder, the right
// hand on the grip a stock's length out along the line you aim down, the left
// one under the barrel at the front (as far as it reaches). Body space; the
// gun itself is then turned onto the crosshair (alignGun).
const _lgS = new V3();
function poseLongGun() {
  if (hero) hero.shoulder(false, _lgS);
  else _lgS.copyFrom(armR.sh.position);
  const ce = Math.cos(aimElev), se = Math.sin(aimElev);
  // the butt: just in from the shoulder joint, a little low and forward
  const bx = _lgS.x - 0.1, by = _lgS.y - 0.05, bz = _lgS.z + 0.06;
  const L = STOCK[gunId] ?? 0.3, [fg, fu] = FOREGRIP[gunId] ?? [0.3, 0.04];
  const gx = bx, gy = by + se * L, gz = bz + ce * L;
  reachArm(armR, 1, gx, gy, gz);
  reachArm(armL, -1, gx - 0.01, gy + se * fg - fu, gz + ce * fg);
}
// A raised gun points where the crosshair does: the hand's own angle (fine for
// a pistol) would send a long barrel off to one side. Lowered, it hangs in the
// hand as it likes.
const _alF = new V3(), _alZ = new V3(), _alX = new V3(), _alY = new V3(),
  _alM = new BABYLON.Matrix(), _alP = new BABYLON.Matrix(), _alQ = new BABYLON.Quaternion();
function alignGun() {
  const up = weapon === "gun" && !vehicle && !fpWas && !swimming && (aiming || aimTimer > 0);
  if (!up) {
    if (gun.rotationQuaternion) gun.rotationQuaternion = null;
    return;
  }
  const hand = gun.parent;
  forceWorld(hand);
  const { o, d } = aimRay();
  // the barrel (−y) toward a point well out along the crosshair; the grip (+z) as near straight down as it can be
  o.addToRef(d.scale(40), _alF).subtractInPlace(hand.getAbsolutePosition()).normalize();
  _alF.scaleToRef(-1, _alY);
  _alZ.set(_alF.x * _alF.y, -1 + _alF.y * _alF.y, _alF.z * _alF.y).normalize();
  V3.CrossToRef(_alY, _alZ, _alX);
  BABYLON.Matrix.FromXYZAxesToRef(_alX, _alY, _alZ, _alM);
  // (in the hand's frame: take its own turn back out)
  hand.getWorldMatrix().getRotationMatrixToRef(_alP);
  _alP.invert();
  _alM.multiplyToRef(_alP, _alM);
  BABYLON.Quaternion.FromRotationMatrixToRef(_alM, _alQ);
  if (!gun.rotationQuaternion) gun.rotationQuaternion = new BABYLON.Quaternion();
  gun.rotationQuaternion.copyFrom(_alQ);
}
let shotCooldown = 0;
// Every frame, before the camera moves: the sights coming up or down, and the
// recoil pushing the view.
function updateGunFeel(dt) {
  const g = GUN();
  const up = sighted() && reloadT <= 0 && drawT <= 0 && downTimer <= 0 && !homeBusy;
  if (up && adsT === 0) sfx.sightsUp();
  adsT = up ? Math.min(1, adsT + dt / g.ads) : Math.max(0, adsT - dt / (g.ads * 0.8));
  if (!sighted() && !firstPerson) adsT = 0; // (back behind you: nothing to lower)
  ads = adsT * adsT * (3 - 2 * adsT);
  if (weapon === "gun" && !vehicle) {
    const r = stepRecoil(dt, g);
    if (r.up || r.right) {
      pitch = clamp(pitch - r.up, -1.45, 1.25);
      yaw += r.right;
    }
  } else resetRecoil();
  updateCases(dt, sfx.brass);
}
// The crosshair, over someone who's an enemy: looked up ten times a second.
let foeT = 0, foeOn = false;
function overFoe(dt) {
  if ((foeT -= dt) > 0) return foeOn;
  foeT = 0.1;
  const { o, d, tmin } = aimRay();
  const h = raycast(o, d, tmin, Math.min(120, GUN().range)).hit;
  // (not the gangs in the alleys: it would give away who's waiting for you)
  return (foeOn = !!(h && h.ped && (h.ped.goon || h.ped.cop) && !h.ped.alley && !isDown(h.ped)));
}
function tryFire() {
  if (!(firing && locked() && shotCooldown <= 0 && downTimer <= 0)) return;
  if (drawT > 0) return;
  if (reloadT > 0) {
    // (loading shells: a fresh pull of the trigger breaks off and fires)
    if (!GUN().shell || ammo[gunId] <= 0 || reloadHeld) return;
    reloadT = 0;
  }
  if (ammo[gunId] <= 0) {
    // (empty: a click, and the reload starts by itself)
    shotCooldown = 0.25;
    sfx.dryFire();
    startReload();
    return;
  }
  // (a fast gun on a slow frame: up to three shots, so it fires at its own
  // rate and not the frame rate's; a fresh pull starts the count again)
  if (shotCooldown < -0.1) shotCooldown = 0;
  for (let n = 0; n < 3 && shotCooldown <= 0 && ammo[gunId] > 0; n++) fire();
}
const _pd = new V3();
// A pellet's way: d turned by up to `spread` (radians), evenly over a disc.
function spreadDir(d, spread) {
  if (spread <= 0) return d;
  const up = Math.abs(d.y) < 0.95 ? BABYLON.Axis.Y : BABYLON.Axis.X;
  const r = V3.Cross(d, up).normalize(),
    u = V3.Cross(r, d).normalize();
  const a = Math.random() * Math.PI * 2,
    k = Math.sqrt(Math.random()) * Math.tan(spread);
  _pd.copyFrom(d)
    .addInPlace(r.scaleInPlace(Math.cos(a) * k))
    .addInPlace(u.scaleInPlace(Math.sin(a) * k));
  return _pd.normalize().clone();
}
function fire() {
  const g = GUN();
  shotCooldown += g.rate;
  ammo[gunId]--;
  const few = Math.max(1, Math.round(g.mag * 0.25));
  sfx.gunshot(gunId, g.mag > 8 ? clamp(1 - ammo[gunId] / few, 0, 1) : 0);
  crime("shot");
  aimTimer = 0.7;
  // 1) what is under the crosshair?
  const { o, d, tmin } = aimRay();
  const aim = raycast(o, d, tmin, g.range);
  const aimPt = o.add(d.scale(aim.t));
  // 2) snap the body + arm onto it, so the muzzle points there
  poseToward(aimPt.x, aimPt.y, aimPt.z);
  player.rotation.y = facing;
  armR.sh.rotation.x = -Math.PI / 2 - aimElev;
  armR.sh.rotation.z = 0.05;
  armR.el.rotation.x = 0;
  if (g.two) poseLongGun();
  syncHero(0, true);
  alignGun();
  const mz = handGuns.muzzle[gunId];
  forceWorld(mz);
  const m = mz.getAbsolutePosition().clone();
  const spread = aimSpread();
  volley.kind = null;
  // the kick: the view climbs (gunfeel.js), the big guns shake it
  kickRecoil(g, ads);
  if (g.shake) shake = Math.max(shake, g.shake);
  scare(pos.x, pos.z, g.loud);
  if (fpWas) {
    // first person: the shot goes straight down the line of sight; the gun in
    // your hand comes up at once if it was still coming up
    gunRaise = 1;
    vmKick = Math.min(1.25, vmKick * 0.5 + 1);
    vmKickRoll = Math.random() - 0.5;
    ejectCase(g, true);
    for (let i = 0; i < g.pellets; i++) {
      const pd = spreadDir(d, spread);
      const hit = i === 0 && spread === 0 ? aim : raycast(o, pd, tmin, g.range);
      // (no muzzle flash, tracer or flash where it lands: the kick, the sound and the hit show it)
      if (hit.hit) shotHit(hit.hit, pd, g);
    }
    showVolley();
    return;
  }
  ejectCase(g, false, m, d);
  // 3) each bullet travels from the muzzle to where it's going; a wall or car
  //    in between (e.g. shooting round a corner) stops it first
  for (let i = 0; i < g.pellets; i++) {
    let pd = d,
      pAim = aim,
      pPt = aimPt;
    if (spread > 0) {
      pd = spreadDir(d, spread);
      pAim = raycast(o, pd, tmin, g.range);
      pPt = o.add(pd.scale(pAim.t));
    }
    const toAim = pPt.subtract(m);
    const dist = toAim.length();
    let hit = pAim.hit,
      dir = pd;
    if (dist > 0.05) {
      dir = toAim.scale(1 / dist);
      const block = raycast(m, dir, 0.02, dist - 0.25);
      if (block.hit) hit = block.hit;
    }
    if (hit) shotHit(hit, dir, g);
  }
  showVolley();
}
// ---- guns on a vehicle (the garage's pair: `guns` in their specs, the right
// hand muzzle [x, y, z]; the other's its mirror). Held down, they fire by turns
// at what's under the crosshair, as far round as they can turn; near enough to
// an enemy (or a police car, a helicopter), they lay themselves on it.
const mounted = () => (vehicle && vehicle.spec && vehicle.spec.guns) || null;
const MOUNTED = { rate: 0.07, dmg: 3, range: 320, spread: 0.004, knock: 1.6, loud: 60 },
  GUN_ARC = 1.05, GUN_HELP = 0.075; // (radians: how far off the nose they turn; how near they help)
let mountT = 0, mountSide = 1, mountScare = 0;
const _mtP = new V3();
const offNose = (d) => angDiff(Math.atan2(d.x, d.z), vehicle.heading);
// The enemy nearest the line of aim: a unit vector to it, or null
function mountedHelp(o, d) {
  let best = GUN_HELP, to = null;
  const look = (x, y, z) => {
    const ax = x - o.x, ay = y - o.y, az = z - o.z, l = Math.hypot(ax, ay, az);
    if (l < 4 || l > 160) return;
    const off = Math.acos(clamp((ax * d.x + ay * d.y + az * d.z) / l, -1, 1));
    if (off < best) {
      best = off;
      to = new V3(ax / l, ay / l, az / l);
    }
  };
  for (const p of peds) if ((p.cop || p.goon || p.alley) && !isDown(p) && !p.eventPed) look(p.x, terrainH(p.x, p.z) + 1.1, p.z);
  for (const t of traffic) if (t.police && t.hits > 0) look(t.vx, (t.box.minY + t.box.maxY) / 2, t.vz);
  for (const h of heliTargets()) look(h.x, h.y, h.z);
  return to;
}
function updateMounted(dt) {
  mountT = Math.max(mountT - dt, -0.1);
  mountScare -= dt;
  if (!mouseLeft || !locked() || playerDead || homeBusy) return;
  for (let n = 0; n < 2 && mountT <= 0; n++) fireMounted();
}
function fireMounted() {
  const v = vehicle, g = MOUNTED, at = v.spec.guns;
  mountT += g.rate;
  mountSide = -mountSide;
  sfx.gunshot("rifle");
  crime("shot");
  if (mountScare <= 0) {
    mountScare = 0.4;
    scare(pos.x, pos.z, g.loud);
  }
  v.mesh.computeWorldMatrix(true);
  V3.TransformCoordinatesFromFloatsToRef(at[0] * mountSide, at[1], at[2], v.mesh.getWorldMatrix(), _mtP);
  const m = _mtP.clone();
  const { o, d, tmin } = aimRay();
  const near = tmin + (rideFp ? 1 : specOf(v).hd);
  // (past where they can turn to: straight out along the edge of it)
  const off = offNose(d);
  let dir, hit;
  if (Math.abs(off) > GUN_ARC) {
    const h = v.heading + Math.sign(off) * GUN_ARC, l = Math.hypot(d.x, d.z);
    dir = spreadDir(new V3(Math.sin(h) * l, d.y, Math.cos(h) * l), g.spread);
    hit = raycast(m, dir, 0.02, g.range).hit;
  } else {
    const pd = spreadDir(mountedHelp(o, d) || d, g.spread);
    const aim = raycast(o, pd, near, g.range);
    dir = o.add(pd.scale(aim.t)).subtractInPlace(m);
    const dist = dir.length();
    if (dist < 0.5) return;
    dir.scaleInPlace(1 / dist);
    // (aimed at something nearer than the muzzles: it goes straight ahead)
    if (offNose(dir) > 1.4 || offNose(dir) < -1.4) return;
    hit = aim.hit;
    const block = raycast(m, dir, 0.02, dist - 0.25);
    if (block.hit) hit = block.hit;
  }
  volley.kind = null;
  shake = Math.max(shake, 0.07);
  if (hit) shotHit(hit, dir, g);
  showVolley();
}
// How wide a shot can go just now (radians): the sights, your feet, the spray.
function aimSpread() {
  const v = playerVel();
  return spreadNow(GUN(), ads, Math.hypot(v.x, v.z) / 4.4, !onGround && !swimming);
}
// The spent case, out to the right (a shotgun's is thrown when it's pumped,
// a sniper rifle's when its bolt is worked).
const _csF = new V3(), _csR = new V3(), _csU = new V3(), _csP = new V3();
function ejectCase(g, fp, muzzle, d) {
  const go = () => {
    if (vehicle || homeBusy) return;
    if (fp) {
      camera.getDirectionToRef(BABYLON.Axis.Z, _csF);
      camera.getDirectionToRef(BABYLON.Axis.X, _csR);
      camera.getDirectionToRef(BABYLON.Axis.Y, _csU);
      _csP.copyFrom(camera.position)
        .addInPlace(_csF.scale(0.58))
        .addInPlace(_csR.scale(0.05 + 0.13 * (1 - ads)))
        .addInPlace(_csU.scale(-0.07 - 0.08 * (1 - ads)));
    } else {
      _csF.copyFrom(d);
      _csU.set(0, 1, 0);
      V3.CrossToRef(_csU, _csF, _csR);
      _csR.normalize();
      _csP.copyFrom(muzzle).addInPlace(_csF.scale(-0.3));
    }
    throwCase(scene, _csP, _csR, _csU, _csF, playerVel(), pos.y, g.shell || g.scope);
  };
  if (g.shell || g.scope) setTimeout(go, g.shell ? 430 : 680);
  else go();
}
// What the shot just fired did to people and cars (all its pellets together):
// the mark on the crosshair, its sound, and who went down.
const volley = { kind: null, head: false, down: null };
const RANK = { hit: 1, head: 2, kill: 3 };
function tally(kind, head, who) {
  if (!volley.kind) volley.head = false;
  if (!volley.kind || RANK[kind] > RANK[volley.kind]) volley.kind = kind;
  volley.head = volley.head || head;
  if (kind === "kill") {
    killNote(who, head);
  }
}
function showVolley() {
  if (!volley.kind) return;
  hitMark(volley.kind);
  sfx.hitTick(volley.kind, volley.head);
}
const isDown = (p) => !!p.dead || p.state === "down";
// g: the gun (guns.js) — how hard it hits and how far it throws people
function shotHit(hit, dir, g = GUNS.pistol) {
  const p = hit.ped;
  const was = !!p && isDown(p);
  damageShot(hit, dir, g);
  if (p) {
    if (was || p.eventPed) return;
    // (a passer-by knocked over isn't an enemy down)
    const who = p.cop ? "Officer down" : p.alley || p.goon ? "Enemy down" : null;
    tally(who && isDown(p) ? "kill" : hit.head ? "head" : "hit", !!hit.head, who);
  } else if (hit.mission || hit.traffic || (hit.solid && hit.solid.vehicle)) tally("hit", false);
}
function damageShot(hit, dir, g) {
  const dmg = g.dmg * (hit.head ? HEADSHOT : 1),
    kx = dir.x * g.knock,
    kz = dir.z * g.knock;
  if (hit.solid && hit.solid.vehicle) for (let i = 0; i < dmg; i++) damageVehicle(hit.solid.vehicle);
  else if (hit.traffic) {
    if (hit.traffic.police) crime("shootCop");
    // (until it's wrecked: then it isn't traffic any more)
    for (let i = 0; i < dmg && hit.traffic.hits < hit.traffic.spec.hits * SHOT_LIFE; i++) damageTraffic(hit.traffic);
  } else if (hit.mission) for (let i = 0; i < dmg; i++) hit.mission.onHit();
  else if (hit.ped && hit.ped.cop) policeHit(hit.ped, dmg, kx, kz, "bullet");
  else if (hit.ped && hit.ped.eventPed) {
    /* someone you're meant to be helping: the shot goes past */
  }
  else if (hit.ped && hit.ped.alley) alleyHit(hit.ped, dmg, kx, kz, "bullet");
  else if (hit.ped && hit.ped.goon) missionHitGoon(hit.ped, dmg, kx, kz);
  else if (hit.ped) knockDown(hit.ped, kx * 3, kz * 3);
}

// ---------------------------------------------------------------- first-person view
// V toggles it (on foot only: vehicles keep the chase camera). The camera sits
// at the eyes and the body is hidden; the arms only show while they're doing
// something: the gun arm comes up to shoot / aim, the web arm reaches up the
// line while swinging or zipping, a fist jabs out for a punch. They're a
// separate "view model" fixed to the camera and drawn on top of the world (own
// rendering group, depth cleared first), so they never poke into a wall.
const FP_STORE = "firstPerson";
let firstPerson = false;
let bikeSeat = true; // seen from the seat of the bike you're on (V changes it for this ride)
try {
  firstPerson = localStorage.getItem(FP_STORE) === "1";
} catch (e) {}
const fpActive = () => (firstPerson || sighted()) && !vehicle && !boxLive();
const VM_GROUP = 2; // reticles use 1; the hands go over everything
const vmRoot = new BABYLON.TransformNode("vmRoot", scene);
vmRoot.parent = camera;
const vmPart = (m, mat, parent, x, y, z) => {
  m.material = mat;
  m.parent = parent;
  m.position.set(x, y, z);
  m.renderingGroupId = VM_GROUP;
  m.layerMask = BOTH_MASK;
  m.isPickable = false;
  return m;
};
// Built pointing along +z (forward, in camera space): shoulder → elbow → fist.
function makeVmArm(side) {
  const sh = pivot(vmRoot, side * 0.2, -0.24, 0);
  const upper = vmPart(
    MB.CreateCapsule(
      "vmSleeve",
      { radius: 0.075, height: 0.36, tessellation: 12, subdivisions: 2 },
      scene,
    ),
    fpSleeveMat,
    sh,
    0,
    0,
    0.14,
  );
  upper.rotation.x = Math.PI / 2;
  const el = pivot(sh, 0, 0, 0.3);
  const fore = vmPart(
    MB.CreateCapsule(
      "vmFore",
      { radius: 0.062, height: 0.32, tessellation: 12, subdivisions: 2 },
      scene,
    ),
    fpSleeveMat,
    el,
    0,
    0,
    0.13,
  );
  fore.rotation.x = Math.PI / 2;
  const cuff = vmPart(
    MB.CreateCylinder(
      "vmCuff",
      { diameter: 0.135, height: 0.05, tessellation: 14 },
      scene,
    ),
    fpCuffMat,
    el,
    0,
    0,
    0.26,
  );
  cuff.rotation.x = Math.PI / 2;
  const fist = vmPart(
    MB.CreateSphere("vmFist", { diameter: 0.115, segments: 12 }, scene),
    fpHandMat,
    el,
    0,
    -0.005,
    0.32,
  );
  fist.scaling.set(0.88, 0.8, 1.15);
  // knuckle ridge so the fist reads as a hand, not a ball
  const kn = vmPart(
    MB.CreateCapsule(
      "vmKnuckle",
      { radius: 0.024, height: 0.1, tessellation: 8 },
      scene,
    ),
    fpHandMat,
    el,
    0,
    0.012,
    0.365,
  );
  kn.rotation.z = Math.PI / 2;
  const hand = pivot(el, 0, 0, 0.36); // where a web leaves the wrist
  sh.setEnabled(false);
  // cur: the pose it's easing through; up: 0 lowered out of view … 1 raised
  return {
    side,
    sh,
    el,
    hand,
    up: 0,
    cur: { yaw: 0, pitch: 0, bend: 0, x: 0, y: 0, z: 0 },
  };
}
const vmL = makeVmArm(-1),
  vmR = makeVmArm(1);
// the guns in the right fist (guns.js: barrel above the hand, grip down into it)
const vmGun = pivot(vmRoot, 0, 0, 0); // (the arms reach for it: holdGun)
vmGun.setEnabled(false);
vmGuns = buildViewGuns(scene, vmGun, (m) => {
  m.renderingGroupId = VM_GROUP;
  m.layerMask = BOTH_MASK;
});
showGun();
let vmKick = 0, // recoil (1 on a shot, decays)
  vmKickRoll = 0, // (which way it twists)
  gunRaise = 0, // the gun: 0 lowered out of view … 1 up
  gunRun = 0, // ... carried across you, running
  gunLoad = 0, // ... tipped over, being reloaded
  fpEye = 1.66,
  fpSwayX = 0,
  fpSwayY = 0,
  fpLastYaw = 0,
  fpLastPitch = 0,
  fpWas = false;
const _vmd = new V3(),
  _vmc = new V3();
// World position of a view-model node this frame (camera + chain forced current).
function vmWorld(node) {
  camera.computeWorldMatrix(true);
  for (const n of [vmRoot, vmR.sh, vmR.el, vmL.sh, vmL.el, vmGun, node])
    n.computeWorldMatrix(true);
  return node.getAbsolutePosition();
}
// Pose that reaches from the shoulder toward a world point (clamped so the arm
// stays roughly in front of you, coming in from its own side of the screen).
function vmReach(arm, x, y, z, out) {
  _vmd.set(x - camera.position.x, y - camera.position.y, z - camera.position.z);
  V3.TransformNormalToRef(_vmd, camera.getViewMatrix(), _vmc);
  const cz = Math.max(_vmc.z, 0.35 * Math.hypot(_vmc.x, _vmc.y, _vmc.z));
  out.yaw = clamp(
    Math.atan2(_vmc.x, cz),
    arm.side > 0 ? -0.25 : -0.95,
    arm.side > 0 ? 0.95 : 0.25,
  );
  out.pitch = clamp(Math.atan2(_vmc.y, Math.hypot(_vmc.x, cz)), -0.35, 1.2);
  out.bend = 0;
  out.x = arm.side * 0.22;
  out.y = -0.25;
  out.z = 0;
  return out;
}
const vmPose = (o, yaw, pitch, bend, x, y, z) => {
  o.yaw = yaw;
  o.pitch = pitch;
  o.bend = bend;
  o.x = x;
  o.y = y;
  o.z = z;
  return o;
};
function poseVmArm(a) {
  const c = a.cur,
    down = 1 - a.up;
  a.sh.position.set(c.x, c.y - down * 0.5, c.z - down * 0.1);
  a.sh.rotation.set(-(c.pitch - down * 0.7), c.yaw, 0);
  a.el.rotation.x = c.bend;
}
const _tL = {},
  _tR = {};
// ---- the gun in front of you
// It's placed first — at the hip, or with its sights on the middle of the view
// — and the hands then go to it, so they stay on it through the kick, the sway
// and a reload. [x, y, z] of the grip, yaw, pitch, roll.
const GUN_HIP = [0.15, -0.2, 0.5, -0.05, 0.02, 0],
  PISTOL_HIP = [0.13, -0.175, 0.56, -0.05, 0.02, 0],
  GUN_RUN = [0.1, -0.25, 0.46, -0.75, -0.3, 0.25],
  GUN_LOAD = [0.1, -0.19, 0.48, -0.28, 0.2, -0.45];
// the left hand through a reload: [how far through, how far off the foregrip
// (0) … on the magazine (1) …, and how far down out of view]
const LOAD_HAND = [[0, 0, 0], [0.12, 1, 0], [0.26, 1, 1], [0.42, 1, 1], [0.55, 1, 0], [0.64, 1, 0], [0.78, 0.35, 0], [0.86, 0.35, 0], [1, 0, 0]];
const ease = (k) => k * k * (3 - 2 * k);
const _gp = [0, 0, 0, 0, 0, 0],
  _gm = new BABYLON.Matrix(),
  _gv = new V3(),
  _gw = new V3();
// a point on the gun (side, u above the grip, f forward of it), in the view's space
function onGun(side, u, f, out) {
  _gw.set(side, u, f);
  V3.TransformNormalToRef(_gw, _gm, out);
  return out.addInPlaceFromFloats(_gp[0], _gp[1], _gp[2]);
}
// an arm whose fist is at p, coming in along (yaw, pitch)
function armTo(a, p, yw, pt) {
  const L = 0.62, c = Math.cos(pt);
  vmPose(a.cur, yw, pt, 0, p.x - Math.sin(yw) * c * L, p.y - Math.sin(pt) * L, p.z - Math.cos(yw) * c * L);
  a.up = 1;
  if (!a.sh.isEnabled()) a.sh.setEnabled(true);
  poseVmArm(a);
}
function holdGun(dt, up) {
  const g = GUN(), M = GUN_MODELS[gunId];
  // (coming up at your shoulder: quick · a gun just taken out: a little slower)
  gunRaise += ((up ? 1 : 0) - gunRaise) * (1 - Math.exp(-dt * (up ? (drawT > 0 ? 11 : 20) : 10)));
  if (!up && gunRaise < 0.03) {
    gunRaise = 0;
    return false;
  }
  const v = playerVel(), sp = Math.hypot(v.x, v.z);
  const busy = aiming || firing || aimTimer > 0 || reloadT > 0;
  gunRun += ((!busy && onGround && sp > 6 ? 1 : 0) - gunRun) * (1 - Math.exp(-dt * (busy ? 24 : 9)));
  gunLoad += ((reloadT > 0 ? 1 : 0) - gunLoad) * (1 - Math.exp(-dt * 12));
  const hip = g.two ? GUN_HIP : PISTOL_HIP;
  for (let i = 0; i < 6; i++) {
    let q = hip[i];
    q += (GUN_RUN[i] - q) * gunRun;
    q += (GUN_LOAD[i] - q) * gunLoad;
    const sight = i === 1 ? -M.sight : i === 2 ? M.at : 0;
    _gp[i] = q + (sight - q) * ads;
  }
  // the kick: back into the shoulder and up, held firmer down the sights
  const k = vmKick, held = 1 - 0.62 * ads;
  _gp[2] -= k * g.back * (1 - 0.35 * ads);
  _gp[1] += k * g.tip * 0.05 * held;
  _gp[4] += k * g.tip * held;
  _gp[5] += k * vmKickRoll * 0.16 * held;
  // breathing, running, dropping down from a jump
  const t = performance.now() / 1000, free = 1 - 0.85 * ads;
  _gp[1] += Math.sin(t * 1.7) * 0.0022 * free - landT * 0.07 * free;
  _gp[0] += Math.cos(t * 0.85) * 0.0016 * free + Math.cos(walkPhase) * 0.02 * gunRun;
  _gp[5] += Math.cos(walkPhase) * 0.05 * gunRun - fpSwayX * 1.6 * free;
  _gp[3] += fpSwayX * 0.9 * free;
  if (!onGround && !swing) _gp[1] += clamp(-vy, -6, 6) * 0.003 * free;
  // lowered: down and pointing at the ground
  const low = 1 - gunRaise;
  _gp[1] -= low * 0.4;
  _gp[4] -= low * 0.7;
  BABYLON.Matrix.RotationYawPitchRollToRef(_gp[3], -_gp[4], _gp[5], _gm);
  onGun(0, 0, -0.31, _gv); // (the models are built with the fist 0.31 out)
  vmGun.position.copyFrom(_gv);
  vmGun.rotation.set(-_gp[4], _gp[3], _gp[5]);
  // the hands
  armTo(vmR, onGun(0, -0.005, -0.005, _gv), -0.42, 0.52);
  const [fg, fu] = FOREGRIP[gunId];
  let f = fg, u = fu - 0.035, side = -0.012, drop = 0;
  if (reloadT > 0) {
    const p = 1 - reloadT / reloadLen;
    if (g.shell) {
      // a shell from the belt up into the tube
      f = 0.12;
      u = -0.02;
      drop = clamp(1 - p * 1.5, 0, 1);
    } else {
      let i = 1;
      while (i < LOAD_HAND.length - 1 && p > LOAD_HAND[i][0]) i++;
      const A = LOAD_HAND[i - 1], B = LOAD_HAND[i], q = ease(clamp((p - A[0]) / (B[0] - A[0]), 0, 1));
      const on = A[1] + (B[1] - A[1]) * q;
      drop = A[2] + (B[2] - A[2]) * q;
      f += (MAG_AT[gunId] - f) * on;
      u += (-0.12 - u) * on;
    }
  }
  if (!g.two && reloadT <= 0) side = -0.03;
  onGun(side, u, f, _gv);
  _gv.x -= drop * 0.1;
  _gv.y -= drop * 0.42;
  armTo(vmL, _gv, 0.62, 0.55);
  return true;
}
// where each gun's magazine goes in (m forward of the grip)
const MAG_AT = { pistol: 0, smg: 0.1, shotgun: 0.12, rifle: 0.13, sniper: 0.08 };
// A body arm pose (shoulder swing / spread, elbow) as a view-model pose.
function vmFromBody(a, sx, sz, el, mv, o) {
  return vmPose(
    o,
    a.side * (sz - 0.15) * 0.6 - a.side * 0.08,
    clamp(-sx - Math.PI / 2, -1.1, 1.2),
    clamp(el, -2.3, 0),
    a.side * 0.2,
    -0.24 + clamp(mv.y, -0.3, 0.3) * 0.3,
    -a.side * mv.twist * 0.22 + mv.lean * 0.12 - 0.04,
  );
}
function updateViewModel(dt) {
  const fp = fpActive() && !homeBusy;
  // down a scope: nothing in front of the eye but the scope itself (see #scope)
  const sc = fp && scoped() && ads > 0.85;
  if (vmRoot.isEnabled() === sc) vmRoot.setEnabled(!sc);
  if (fp !== fpWas) {
    fpWas = fp;
    for (const m of player.getChildMeshes(false)) m.isVisible = !fp;
    if (!fp) {
      vmL.sh.setEnabled(false);
      vmR.sh.setEnabled(false);
      vmL.up = vmR.up = gunRaise = 0;
      vmGun.setEnabled(false);
    }
  }
  if (!fp) return;
  vmKick *= Math.exp(-dt * 14);
  // what each hand is doing this frame (null = lowered out of view)
  let tL = null,
    tR = null;
  const w = swing || zip;
  const gunUp =
    weapon === "gun" &&
    !swimming &&
    !wallClimb &&
    downTimer <= 0;
  if (w) {
    if (w.arm === armL) tL = vmReach(vmL, w.ax, w.ay, w.az, _tL);
    else tR = vmReach(vmR, w.ax, w.ay, w.az, _tR);
  } else if (ropeFx && ropeFx.kind === "miss") {
    // missed web: the right wrist flicks up and forward
    const c = camera.position;
    tR = vmReach(
      vmR,
      c.x + ropeFx.dx * 20,
      c.y + ropeFx.dy * 20,
      c.z + ropeFx.dz * 20,
      _tR,
    );
  }
  const mv = !w && !gunUp ? meleeView() : null;
  if (mv) {
    // fists: the same pose as the body's (guard, punches, blocks), seen from the eyes
    tL = vmFromBody(vmL, mv.aLx, mv.aLz, mv.eL, mv, _tL);
    tR = vmFromBody(vmR, mv.aRx, mv.aRz, mv.eR, mv, _tR);
  }
  // sway: the hands trail the view a touch as you turn; bob as you walk
  const kS = 1 - Math.exp(-dt * 9);
  const dYaw = angDiff(yaw, fpLastYaw),
    dPitch = pitch - fpLastPitch;
  fpLastYaw = yaw;
  fpLastPitch = pitch;
  fpSwayX += (clamp(-dYaw * 0.35, -0.05, 0.05) - fpSwayX) * kS;
  const loose = weapon === "gun" ? 1 - 0.88 * ads : 1; // (steadied down the sights)
  fpSwayY += (clamp(dPitch * 0.35, -0.04, 0.04) - fpSwayY) * kS;
  const walk = onGround && !swing && !zip ? moveAmt : 0;
  vmRoot.position.set(
    (fpSwayX + Math.cos(walkPhase) * 0.012 * walk) * loose,
    (fpSwayY - Math.abs(Math.sin(walkPhase)) * 0.016 * walk) * loose,
    0,
  );
  const holding = holdGun(dt, gunUp && !w && !tR);
  if (vmGun.isEnabled() !== holding) vmGun.setEnabled(holding);
  if (holding) return; // (both hands are on it)
  const kP = 1 - Math.exp(-dt * 18);
  for (const [a, t] of [
    [vmL, tL],
    [vmR, tR],
  ]) {
    const want = t ? 1 : 0;
    // the gun snaps up fast; everything lowers a little slower
    a.up += (want - a.up) * (1 - Math.exp(-dt * (want ? 22 : 9)));
    if (!t && a.up < 0.02) {
      a.up = 0;
      if (a.sh.isEnabled()) a.sh.setEnabled(false);
      continue;
    }
    if (t) {
      const c = a.cur;
      if (!a.sh.isEnabled())
        Object.assign(c, t); // rise straight into the new pose
      else {
        c.yaw += (t.yaw - c.yaw) * kP;
        c.pitch += (t.pitch - c.pitch) * kP;
        c.bend += (t.bend - c.bend) * kP;
        c.x += (t.x - c.x) * kP;
        c.y += (t.y - c.y) * kP;
        c.z += (t.z - c.z) * kP;
      }
    }
    if (!a.sh.isEnabled()) a.sh.setEnabled(true);
    poseVmArm(a);
  }
}
function toggleFirstPerson(quiet = false) {
  if (vehicle && vehicle.kind === "bike") {
    // (just for this ride: the next bike starts from the seat again)
    bikeSeat = !bikeSeat;
    if (!quiet) viewToast(bikeSeat);
    return;
  }
  firstPerson = !firstPerson;
  try {
    localStorage.setItem(FP_STORE, firstPerson ? "1" : "0");
  } catch (e) {}
  fpLastYaw = yaw;
  fpLastPitch = pitch;
  if (!quiet) viewToast(firstPerson);
}
// The pause menu's choice (pause.js): on a bike it's for this ride, as V is.
const viewIsFirst = () => (vehicle && vehicle.kind === "bike" ? bikeSeat : firstPerson);
function setView(fp) {
  if (viewIsFirst() === fp) return;
  toggleFirstPerson(true);
  // (seen behind the menu straight away: the camera moved there, nothing else)
  if (homeBusy || boxLive()) return;
  setRideView(fpRide() ? vehicle : null);
  updateCamera(1);
  updateViewModel(0.016);
  if (cockpitOn && vehicle) cockpitOn.update(vehicle, 0.016);
}
function viewToast(fp) {
  toast(
    fp
      ? "FIRST-PERSON VIEW<small>V for third person</small>"
      : "THIRD-PERSON VIEW<small>V for first person</small>",
  );
}
// ---- first person in a car or on a bike (V, driving / riding)
// A car: the camera at the driver's eyes, and the car's own model (its inside
// is only its outside) swapped for a cockpit — dash, gauges, the wheel turning
// in your hands, pillars, the bonnet out ahead (cockpit.js; one per kind of
// car, built the first time it's needed). A bike: the camera at the rider's
// eyes over the bike's own tank and bars, the body hidden but for the arms,
// whose hands are on the grips (gripBars).
// Every bike starts in first person, whatever the view on foot (bikeSeat).
const fpRide = () =>
  !!vehicle && !homeBusy && (vehicle.kind === "car" ? firstPerson : vehicle.kind === "bike" && bikeSeat);
// How far the view is tipped when you get on a bike (on top of seatCamera's
// own tilt: ~13° down in all — the road ahead, the bars along the bottom). The
// mouse moves it from there.
const BIKE_PITCH = -0.08;
let chasePitch = null; // (the chase camera's own, for when you go back to it)
let rideFp = null, // the vehicle being seen from its seat
  cockpitOn = null;
const cockpits = new Map(); // spec name → its cockpit
const rigArmShapes = rigShapes.filter(
  (m) => m.isDescendantOf(armL.sh) || m.isDescendantOf(armR.sh),
);
// The rig's arms are what show on a bike seen from the seat: dressed then in
// the first-person arms' materials (the character's sleeves and hands, when
// it's on), and back in the rig's own afterwards.
const FP_DRESS = new Map([
  [jacketMat, fpSleeveMat],
  [trimMat, fpCuffMat],
  [gloveMat, fpHandMat],
]);
function dressRigArms(fp) {
  for (const m of rigArmShapes) {
    if (!m.rigMat) m.rigMat = m.material;
    m.material = fp && hero ? FP_DRESS.get(m.rigMat) || m.rigMat : m.rigMat;
  }
}
// the car's paint (for its bonnet, seen from inside)
function paintOf(v) {
  const src = v.mesh.sourceMesh || v.mesh,
    mat = src.material;
  const sub = mat && mat.subMaterials && mat.subMaterials.find((m) => m && /Body$/.test(m.name));
  return sub ? sub.diffuseColor : null;
}
function setRideView(v) {
  if (rideFp === v) return;
  const was = rideFp;
  rideFp = v;
  if (was) {
    if (was.kind === "car") {
      was.mesh.isVisible = true;
      if (cockpitOn) cockpitOn.attach(null);
      cockpitOn = null;
    } else {
      for (const m of player.getChildMeshes(false)) m.isVisible = !fpWas;
      for (const m of rigArmShapes) m.setEnabled(!hero);
      dressRigArms(false);
      shouldersHome();
      if ((vehicle === was ? !bikeSeat : !firstPerson) && chasePitch !== null) pitch = chasePitch;
    }
  }
  if (!v) return;
  yaw = seatHeading = v.heading; // (looking straight ahead from the seat)
  if (v.kind === "car") {
    const sp = specOf(v);
    let c = cockpits.get(sp.name);
    if (!c) {
      c = makeCockpit(sp, { glove: fpHandMat, sleeve: fpSleeveMat }, VM_GROUP, BOTH_MASK);
      cockpits.set(sp.name, c);
    }
    c.attach(v, paintOf(v));
    cockpitOn = c;
    v.mesh.isVisible = false;
  } else {
    chasePitch = pitch;
    pitch = BIKE_PITCH;
    for (const m of player.getChildMeshes(false)) m.isVisible = false;
    dressRigArms(true);
    for (const m of rigArmShapes) {
      m.setEnabled(true);
      m.isVisible = true;
    }
  }
}
const _rideEye = new V3();
let seatHeading = 0; // the heading the view was last kept to
function seatCamera(dt) {
  const v = vehicle,
    bike = v.kind === "bike";
  // The view turns with the vehicle (a lagging chase-camera turn skewed the
  // bars / the bonnet across the screen): the mouse only looks round from the
  // seat (not right round behind you), and drifts back to straight ahead
  // once it's left alone.
  const lim = bike ? 2.0 : 1.75;
  let look = clamp(angDiff(yaw, seatHeading), -lim, lim);
  if (performance.now() - lastMouseAt > 1200) look *= Math.exp(-dt * 2.5);
  yaw = v.heading + look;
  seatHeading = v.heading;
  pitch = clamp(pitch, -0.7, 0.9);
  v.mesh.computeWorldMatrix(true);
  if (bike) {
    // the rider's eyes (in the bike's space: they lean with it)
    const e = bikeEye(specOf(v).grip || [0.33, 1.07, 0.38]);
    V3.TransformCoordinatesFromFloatsToRef(e[0], e[1], e[2], v.mesh.getWorldMatrix(), _rideEye);
    // Leaned over in a turn, the eyes go out over the side of the bike; the
    // view can't roll with them (keepCameraLevel), so that much sideways shift
    // swung the bike diagonally across the screen. Keep most of it over the
    // bike's own line (the bars still tip with the lean).
    const p = v.mesh.position,
      h = v.mesh.rotation.y,
      sh = Math.sin(h),
      ch = Math.cos(h);
    const ux = p.x + sh * e[2] + ch * e[0],
      uy = p.y + e[1],
      uz = p.z + ch * e[2] - sh * e[0];
    _rideEye.x += (ux - _rideEye.x) * 0.65;
    _rideEye.y += (uy - _rideEye.y) * 0.65;
    _rideEye.z += (uz - _rideEye.z) * 0.65;
  } else {
    const e = cockpitOn ? cockpitOn.eye : [-0.37, 1.12, -0.2];
    V3.TransformCoordinatesFromFloatsToRef(e[0], e[1], e[2], v.mesh.getWorldMatrix(), _rideEye);
  }
  camera.position.copyFrom(_rideEye);
  // (the chase camera's state kept in step, so V back out blends smoothly)
  camTarget.copyFrom(_rideEye);
  camBase.copyFrom(_rideEye);
  camOff.set(0, 0, 0);
  camPivotY = camPrevY = pos.y;
  // a little down from level (the dash / the bars in view), tipped with the
  // road's slope; never any roll — a bike's lean shows in the bars, not the horizon
  // (on a bike, down far enough to have the bars and the clocks at the
  // bottom of the view; in a bus / lorry, down to its big flat wheel)
  const big = !bike && specOf(v).ht > 2.2;
  const down = bike ? 0.3 : big ? 0.13 : 0.1;
  camera.rotation.set(clamp(pitch + down + (v.mesh.rotation.x || 0), -1.3, 1.3), yaw, 0);
  if (shake > 0.001) {
    const s = shake * shake * 0.12;
    camera.position.addInPlaceFromFloats(
      (Math.random() - 0.5) * s,
      (Math.random() - 0.5) * s,
      (Math.random() - 0.5) * s,
    );
    shake = Math.max(0, shake - dt * 1.6);
  }
  // wider with speed
  const f = clamp(Math.abs(v.speed) / specOf(v).max, 0, 1.3);
  const fovT = (bike ? 1.2 : 1.15) + f * 0.14;
  camera.fov += (fovT - camera.fov) * (1 - Math.exp(-dt * 4));
}
// Bringing the sights up in third person: the camera goes in to your eyes, and
// the view turns that little bit that keeps the same thing in the middle.
let camIn = 0,
  camEyes = false;
const _camIn = new V3(), _eye = new V3();
function sightsIn() {
  const o = camera.position,
    d = camera.getDirection(BABYLON.Axis.Z).normalize();
  const past = Math.max(0.3, V3.Dot(camTarget.subtract(o), d) + 0.5);
  const { t } = raycast(o, d, past, GUN().range);
  const footY = visY === null || Math.abs(visY - pos.y) > 1 ? pos.y : visY;
  fpEye = 1.66;
  _eye.set(pos.x, footY + fpEye, pos.z);
  o.subtractToRef(_eye, _camIn);
  camIn = 1;
  const x = o.x + d.x * t - _eye.x, y = o.y + d.y * t - _eye.y, z = o.z + d.z * t - _eye.z;
  const h = Math.hypot(x, z);
  if (h < 1.5) return; // (right up against something)
  yaw += angDiff(Math.atan2(x, z), yaw);
  pitch = clamp(-Math.atan2(y, h), -1.45, 1.25);
  fpLastYaw = yaw;
  fpLastPitch = pitch;
}
// Camera at the eyes, looking where the mouse points.
function updateFirstPersonCamera(dt) {
  const v = playerVel(),
    hs = Math.hypot(v.x, v.z),
    sp = Math.hypot(hs, v.y);
  const airborne = !home && (!!swing || !!zip || !onGround);
  let eye = 1.66;
  if (swimming) eye = diving ? 0.3 : 0.55;
  if (downTimer > 0) eye = 0.35;
  eye -= landT * 0.32; // landing crouch
  fpEye += (eye - fpEye) * (1 - Math.exp(-dt * 10));
  const footY =
    airborne || visY === null || Math.abs(visY - pos.y) > 1 ? pos.y : visY;
  const bob =
    airborne || swimming ? 0 : Math.abs(Math.cos(walkPhase)) * 0.04 * moveAmt;
  camera.position.set(pos.x, footY + fpEye + bob + meleeEyeY(), pos.z);
  if (diving) camera.position.y = Math.min(camera.position.y, SURF_Y - 0.45); // (eyes under the water — and under the far sea's plane, nature.js, at −0.3)
  camTarget.copyFrom(camera.position);
  // keep the chase camera's state in step, so V back out blends smoothly
  camBase.copyFrom(camera.position);
  camOff.set(0, 0, 0);
  camPivotY = camPrevY = pos.y;
  // squared up to someone: your eyes stay on them (never with a gun out)
  if (handToHand() && !airborne && !diving && downTimer <= 0) fightCamera(dt, 0);
  else fightTurn = 0;
  // never any roll: the horizon stays level (see keepCameraLevel)
  camera.rotation.set(clamp(pitch - vmKick * 0.004, -1.5, 1.5), yaw, 0);
  // coming in from the third person camera (sightsIn)
  if (camIn > 0.001) {
    camera.position.addInPlace(_camIn.scale(camIn));
    camIn *= Math.exp(-dt * 22);
  } else camIn = 0;
  // (a blow landing, or taken: seen from the eyes, a smaller nudge)
  moveJolt(dt);
  camera.position.x += joltAt.x * 0.5;
  camera.position.z += joltAt.z * 0.5;
  if (shake > 0.001) {
    const s = shake * shake * 0.18;
    camera.position.addInPlaceFromFloats(
      (Math.random() - 0.5) * s,
      (Math.random() - 0.5) * s,
      (Math.random() - 0.5) * s,
    );
    shake = Math.max(0, shake - dt * 1.6);
  }
  const open = 1.05 + clamp((airborne ? sp : 0) / SWING_MAX, 0, 1) * 0.25,
    fovT = open + (GUN().aimFov - open) * ads;
  // (coming up, the zoom keeps to the sights; the rest eases)
  camera.fov += (fovT - camera.fov) * (1 - Math.exp(-dt * (ads > 0 ? 34 : fovRate())));
}

// ---------------------------------------------------------------- camera
const camTarget = new V3();
// bigOnly: only buildings / big walls count (lamp posts, trees, signs, cars and
// low clutter are ignored) — used by the swing camera so props flashing past
// don't yank it into the player
const isBig = (b) =>
  !b.vehicle &&
  b.maxY - b.minY >= 3.5 &&
  (b.lx1 - b.lx0 >= 3 || b.lz1 - b.lz0 >= 3);
function pointBlocked(x, y, z, m = 0.18, bigOnly = false) {
  for (const b of query(
    x - m - 0.02,
    x + m + 0.02,
    z - m - 0.02,
    z + m + 0.02,
  )) {
    if (bigOnly && !isBig(b)) continue;
    if (pointIn(b, x, y, z, m)) return true;
  }
  return false;
}
// Distance from (ox, oy, oz) along (dx, dy, dz) to the first solid (grown by m),
// from s0 up to dist (Infinity: none). Exact: one box test per solid near the
// line. (Checking points every 0.25 m cost dozens of lookups a line, and the
// result hopped back and forth in steps as walls slid past.)
function firstSolid(ox, oy, oz, dx, dy, dz, s0, dist, m, bigOnly) {
  const ex = ox + dx * dist,
    ez = oz + dz * dist;
  let best = Infinity;
  for (const b of query(
    Math.min(ox, ex) - m,
    Math.max(ox, ex) + m,
    Math.min(oz, ez) - m,
    Math.max(oz, ez) + m,
  )) {
    if (bigOnly && !isBig(b)) continue;
    let lx = ox,
      lz = oz,
      ldx = dx,
      ldz = dz;
    const r = b.rot;
    if (r) {
      lx = (ox - r.cx) * r.c - (oz - r.cz) * r.s;
      lz = (ox - r.cx) * r.s + (oz - r.cz) * r.c;
      ldx = dx * r.c - dz * r.s;
      ldz = dx * r.s + dz * r.c;
    }
    let t0 = s0,
      t1 = Math.min(dist, best);
    for (let i = 0; i < 3 && t0 <= t1; i++) {
      const o = i === 0 ? lx : i === 1 ? oy : lz,
        d = i === 0 ? ldx : i === 1 ? dy : ldz,
        lo = (i === 0 ? b.lx0 : i === 1 ? b.minY : b.lz0) - m,
        hi = (i === 0 ? b.lx1 : i === 1 ? b.maxY : b.lz1) + m;
      if (Math.abs(d) < 1e-9) {
        if (o <= lo || o >= hi) t1 = -1;
      } else {
        const p = (lo - o) / d,
          q = (hi - o) / d;
        t0 = Math.max(t0, Math.min(p, q));
        t1 = Math.min(t1, Math.max(p, q));
      }
    }
    if (t0 <= t1) best = t0;
  }
  return best;
}
// Clear distance from (ox, oy, oz) along (dx, dy, dz), up to dist (0.3 m short
// of anything in the way).
function armRoom(ox, oy, oz, dx, dy, dz, dist, m, big) {
  const hit = firstSolid(ox, oy, oz, dx, dy, dz, 0.3, dist + 0.3, m, big);
  return Math.min(dist, Math.max(0.35, hit - 0.3));
}
// ... from the camera pivot
function camProbe(dx, dy, dz, dist, m, big) {
  return armRoom(
    camTarget.x,
    camTarget.y,
    camTarget.z,
    dx,
    dy,
    dz,
    dist,
    m,
    big,
  );
}
// Falling, the camera drops onto the roofs behind you at 30 m/s and more:
// waiting until it's in one meant jumping ~10 m closer in a single frame.
// Instead, look along the fall for when the line to the camera will be cut off,
// and come in early enough to be there in time at FALL_ZOOM m/s. Returns how
// long the line (`full` m when nothing's in the way) may be now.
const CLOSEST = 2.2; // the closest the camera comes while falling (m)
const FALL_ZOOM = 18, // how fast it plans to come in...
  FALL_ZOOM_MAX = 30, // ...and the fastest it ever does (m/s)
  FALL_STEP = 0.05;
// Where the fall takes us in t seconds (an offset, in fallAt); false if we'll
// have landed or hit a wall by then.
const fallAt = { x: 0, y: 0, z: 0 };
let fallClock = 0;
function fallAhead(v, t) {
  fallAt.x = v.x * t;
  fallAt.y = Math.max(-45 * t, v.y * t - 0.5 * GRAV * t * t);
  fallAt.z = v.z * t;
  const x = pos.x + fallAt.x,
    y = pos.y + fallAt.y,
    z = pos.z + fallAt.z;
  return y > landH(x, z) && !pointBlocked(x, y + 0.9, z, 0, true);
}
function fallRoom(v, ux, uy, uz, full, m) {
  let room = full;
  // The moments checked are fixed on the clock, not "so long from now": each
  // one gets nearer smoothly, so the camera glides in. (Checked at fixed times
  // from now, a roof moved from one to the next and the camera came in in steps.)
  // Nothing further ahead than full / FALL_ZOOM can matter yet.
  const first = FALL_STEP - (fallClock % FALL_STEP);
  for (let t = 0; FALL_ZOOM * t < full; t = t === 0 ? first : t + FALL_STEP) {
    if (!fallAhead(v, t)) break;
    const d = armRoom(
      camTarget.x + fallAt.x,
      camTarget.y + fallAt.y,
      camTarget.z + fallAt.z,
      ux,
      uy,
      uz,
      full,
      m,
      true,
    );
    if (d < full - 0.01) room = Math.min(room, d + FALL_ZOOM * t);
  }
  return room;
}
// How fast the field of view changes: quick for the aim zoom (in and out),
// gentle for the speed widening — at the quick rate, landing from a fast swing
// zoomed the whole picture in by ~15% within a frame or two.
const fovRate = () => (aiming || vehicle || camera.fov < 0.95 ? 10 : 3);
let camSide = 0.6,
  camPivotY = pos.y,
  camPrevY = pos.y,
  camVyS = 0, // smoothed vertical speed of the body (camera pivot feed-forward)
  camExtra = 0,
  camOcc = camDist,
  swingCam = 0,
  camRaise = 0,
  camRaiseV = 0, // speed of camRaise (it's a critically damped spring)
  camP0 = 0, // the orbit angle as the swing camera follows it (see lookUp)
  rideT = 0, // keeps the riding camera on through a fast fall and the landing
  occWait = 0, // how long the view has been blocked
  raiseWait = 0, // how long a higher raise has been asked for
  camSlope = 0, // smoothed slope of the road ahead (hills / bridge ramps)
  camLift = 0, // smoothed lift to keep the camera off rising ground behind you
  raiseHold = 0,
  raiseHoldT = 0;
const camOff = new V3(), // camera offset from the pivot (smoothed in the air)
  camBase = new V3(); // camera position before shake
let camInit = false;
const SWING_EXTRA_DIST = 4; // how much further back the camera sits while swinging
// ---- the fight camera (fists and sword). It comes round a little to the side,
// so the person you're fighting isn't hidden behind you, looks between the two
// of you, and goes with each blow: a nudge the way it went, a touch closer on the
// heavy ones, and right in for the last one going down.
const FIGHT_SIDE = 0.95; // (rad) how far round from straight behind you
const joltAt = { x: 0, z: 0, vx: 0, vz: 0, zoom: 0 };
function fightJolt(ux, uz, k) {
  joltAt.vx += ux * k * 2.6;
  joltAt.vz += uz * k * 2.6;
  joltAt.zoom = Math.min(1, joltAt.zoom + k * 0.6);
}
// (a stiff, well damped spring: there and back in about a quarter of a second)
function moveJolt(dt) {
  const n = Math.max(1, Math.ceil(dt / 0.01)), h = dt / n;
  for (let i = 0; i < n; i++) {
    joltAt.vx += (-420 * joltAt.x - 26 * joltAt.vx) * h;
    joltAt.vz += (-420 * joltAt.z - 26 * joltAt.vz) * h;
    joltAt.x += joltAt.vx * h;
    joltAt.z += joltAt.vz * h;
  }
  joltAt.zoom *= Math.exp(-dt * 6);
}
let fightRoom = 4.1,
  fightTurn = 0, // how fast it's coming round (rad/s, eased)
  fightSideOf = 1; // which side of you it's on
// (side: how far round to stand; 0, through your own eyes: straight at them)
function fightCamera(dt, side = FIGHT_SIDE) {
  const f = meleeFocus();
  let want = 0;
  if (f && !aiming && !vehicle && performance.now() - lastMouseAt > 700) {
    const dx = f.x - pos.x,
      dz = f.z - pos.z,
      d = Math.hypot(dx, dz);
    if (d > 0.3 && d < 6) {
      const off = angDiff(Math.atan2(dx, dz), yaw); // (+: they're to the right of where you look)
      if (Math.abs(off) > 0.12 && Math.abs(off) < 1.9) fightSideOf = Math.sign(off);
      const e = off - fightSideOf * side;
      // (near enough is left alone: it only moves when it needs to)
      if (Math.abs(e) > 0.28) want = clamp((e - Math.sign(e) * 0.2) * 2.4, -2.2, 2.2);
    }
  }
  fightTurn += (want - fightTurn) * (1 - Math.exp(-dt * 5));
  if (Math.abs(fightTurn) > 0.001) yaw += fightTurn * dt;
  return f;
}
const camLook = { x: 0, z: 0 },
  camWant = new V3(),
  lookAt = new V3();
const ORBIT_MIN = -0.45; // lowest the camera orbits (looking up past this tilts the view instead)
const SWING_ORBIT = 0.2; // while web-swinging the camera rides a little above, looking along the street
let lookUp = 0;
// The camera never rolls. (Babylon re-aims the camera's up vector whenever its
// roll changes, baking the pitch / yaw of that moment into it — an earlier
// first-person swing lean did that and left the whole world tilted.)
function keepCameraLevel() {
  const u = camera.upVector;
  if (u.x !== 0 || u.y !== 1 || u.z !== 0) u.set(0, 1, 0);
  if (camera.rotation.z !== 0) camera.rotation.z = 0;
}
// how far back the camera arm (from the pivot, at pitch tp) runs before it
// meets the ground (dist = all the way clear)
let terrRaise = 0;
function armClear(tp, dist) {
  const c = Math.cos(tp),
    dx = -Math.sin(yaw) * c,
    dy = Math.sin(tp),
    dz = -Math.cos(yaw) * c;
  for (let s = 0.8; s <= dist + 0.01; s += 0.6) {
    const x = camTarget.x + dx * s,
      z = camTarget.z + dz * s;
    if (camTarget.y + dy * s < terrainH(x, z) + 0.7)
      return Math.max(0, s - 0.6);
  }
  return dist;
}
// a boxing match (boxing.js) has a camera of its own; the mouse swings it a little
let ringYaw = 0, ringFov = 0;
function ringCamera(dt) {
  const c = boxCamera(dt, angDiff(yaw, ringYaw));
  if (!c) {
    ringYaw = yaw;
    if (ringFov) camera.fov = ringFov;
    ringFov = 0;
    return false;
  }
  if (!ringFov) ringFov = camera.fov;
  camera.fov = c.fov;
  const j = shake * 0.16, dx = c.tx - c.x, dy = c.ty - c.y, dz = c.tz - c.z;
  shake = Math.max(0, shake - dt * 1.4);
  camera.position.set(c.x + (Math.random() - 0.5) * j, c.y + (Math.random() - 0.5) * j, c.z + (Math.random() - 0.5) * j);
  yaw = ringYaw = Math.atan2(dx, dz);
  pitch = 0.12;
  camera.rotation.set(-Math.atan2(dy, Math.hypot(dx, dz)), yaw, 0);
  // (leaning: by the up vector, which keepCameraLevel puts straight every frame)
  camera.upVector.set(Math.cos(yaw) * Math.sin(c.roll), Math.cos(c.roll), -Math.sin(yaw) * Math.sin(c.roll));
  camBase.copyFrom(camera.position);
  return true;
}
function updateCamera(dt) {
  keepCameraLevel();
  if (!camInit) {
    camInit = true;
    camBase.copyFrom(camera.position);
  }
  if (vehicle && vehicle.kind === "plane") {
    swingCam = rideT = 0; // (its saved offset is out of date once you're back out)
    planeCamera(dt);
    return;
  }
  if (vehicle && vehicle.kind === "dragon") {
    swingCam = rideT = 0;
    dragonCamera(dt);
    return;
  }
  if (vehicle && vehicle.kind === "horse") {
    swingCam = rideT = 0;
    horseCamera(dt);
    return;
  }
  if (vehicle && vehicle.kind === "broom") {
    swingCam = rideT = 0;
    broomCamera(dt);
    return;
  }
  if (vehicle && vehicle.kind === "train") {
    swingCam = rideT = 0;
    trainCamera(dt);
    return;
  }
  if (fpRide()) {
    swingCam = rideT = 0;
    seatCamera(dt);
    return;
  }
  if (home && home.boxing && ringCamera(dt)) return;
  const eyes = fpActive();
  if (eyes !== camEyes) {
    camEyes = eyes;
    if (eyes && !firstPerson && !homeBusy) sightsIn();
  }
  if (eyes) {
    updateFirstPersonCamera(dt);
    return;
  }
  // On foot the camera sits over the right shoulder so the crosshair (screen
  // centre) is never hidden behind the player; aiming pulls it in tighter.
  let dist = camDist,
    h = 1.7,
    side = 1.0;
  if (vehicle) {
    const c = specOf(vehicle);
    dist = Math.max(camDist, c.camDist);
    h = c.camH;
    side = 0;
  } else if (home) {
    dist = Math.min(dist, 3.4);
    side = Math.min(side, 0.6);
  } else if (aiming) {
    dist = 2.8;
    side = 0.85;
    h = 1.72;
  } else if (diving) {
    // under water: level with the body (it's lying along the way you swim)
    h = 0.35;
    side = 0.55;
  }
  const v = playerVel(),
    hs = Math.hypot(v.x, v.z),
    sp = Math.hypot(hs, v.y);
  const free = !vehicle && !home && !aiming;
  const airborne = !vehicle && !home && (!!swing || !!zip || !onGround);
  // swing camera (blended in / out): centred behind the player, slightly above,
  // rigidly attached (no trailing into walls), slow to zoom back out after a
  // building has passed behind
  // (held for a moment after letting go, so slowing between swings doesn't
  // pump the camera in and out)
  if (swing || zip) lastWebAt = performance.now();
  const webbing =
    airborne &&
    !aiming &&
    (!!swing ||
      !!zip ||
      hs > 8 ||
      performance.now() - lastWebAt < 1200 ||
      swingCam > 0.5); // once it's on, it stays on until you land
  swingCam +=
    ((webbing ? 1 : 0) - swingCam) * (1 - Math.exp(-dt * (webbing ? 4 : 2)));
  // Room the camera needs round it: fatter while swinging, which keeps the near
  // plane out of walls it brushes past — but always less than the body's own
  // radius (0.4), or sliding along a wall would count as blocked all the way.
  // The pivot keeps the same distance, for the same reason.
  const m = 0.18 + 0.2 * swingCam;
  const big = swingCam > 0.5; // swinging: only buildings / big walls get in the camera's way
  // The swing camera rides along with the body. It stays on through a landing
  // until it has blended out (handing over on touchdown was a visible snap),
  // and it's used for any fast fall. The walking camera can't follow one: it
  // chases in world space, or snaps when it's further away than it should be.
  // At 40 m/s it did one, then the other, and the view kicked up and down by
  // metres every few frames. (That's what took over in the middle of a fall
  // once you'd slowed below 8 m/s and 1.2 s had gone by since the last web.)
  if (airborne && Math.abs(v.y) > 8) rideT = 0.6;
  else if (!airborne) rideT = Math.max(0, rideT - dt);
  const riding = !vehicle && !home && (swingCam > 0.1 || rideT > 0);
  const falling = riding && !realm && airborne && !swing && !zip && v.y < -8;
  side += (0.3 - side) * swingCam;
  // in the air with the mouse left alone, ease the view round behind the direction of travel
  if (free && airborne && hs > 10 && performance.now() - lastMouseAt > 1500)
    yaw += angDiff(Math.atan2(v.x, v.z), yaw) * Math.min(1, dt * 0.9);
  // faster → pull back a little, and look a little ahead of where we're heading
  camExtra +=
    ((free ? clamp((sp - 8) / 30, 0, 1) * 2 : 0) - camExtra) *
    (1 - Math.exp(-dt * 2.5));
  dist += camExtra + SWING_EXTRA_DIST * swingCam; // swinging: sit further back to see more of the city
  moveJolt(dt);
  const foe = free && !airborne ? fightCamera(dt) : ((fightTurn = 0), null);
  // a fight: in close (further back for a crowd), and right in for the knockout
  if (free) {
    fightRoom += (meleeRoom() - fightRoom) * (1 - Math.exp(-dt * 2));
    dist += (Math.min(dist, fightRoom) - dist) * meleeCam() - 1.1 * smooth(0, 0.6, meleeKO()) - 0.3 * joltAt.zoom;
  }
  let lookX = 0,
    lookZ = 0;
  if (foe) {
    const fx = foe.x - pos.x,
      fz = foe.z - pos.z,
      fd = Math.hypot(fx, fz) || 1,
      go = Math.min(fd * 0.5, 1.1) * meleeCam();
    lookX = (fx / fd) * go;
    lookZ = (fz / fd) * go;
    side += (0.35 - side) * meleeCam(); // (the two of you in the middle)
    h -= 0.18 * meleeCam();
  }
  const la = free && airborne && hs > 0.5 ? Math.min(hs * 0.08, 2.4) / hs : 0;
  const kl = 1 - Math.exp(-dt * 3);
  camLook.x += (v.x * la + lookX - camLook.x) * kl;
  camLook.z += (v.z * la + lookZ - camLook.z) * kl;
  // the pivot trails the body's height a little in the air, so the arc of a
  // swing doesn't jerk the view up and down
  // (it catches up faster the further it falls behind, instead of hitting a
  // hard limit — that limit was a jerk at the top and bottom of big arcs)
  // (the old catch-up got faster the further behind it was; at laptop frame
  // rates that flipped between a full snap one frame and a lag the next — the
  // camera bounced up and down every frame while falling. Now the pivot moves
  // with the body's smoothed vertical speed and eases out the rest, so a steady
  // fall is followed exactly and only changes of speed are softened.)
  const fdy = dt > 0 ? (pos.y - camPrevY) / dt : 0;
  camPrevY = pos.y;
  if (Math.abs(fdy) > 80)
    camVyS = 0; // teleported / respawned
  else camVyS += (fdy - camVyS) * (1 - Math.exp(-dt * 10));
  if (airborne) {
    // feed forward only the part of the speed the body really has this frame
    // (a sudden stop / reversal must not carry the pivot past the body)
    const ff =
      camVyS * fdy > 0 ? (Math.abs(camVyS) < Math.abs(fdy) ? camVyS : fdy) : 0;
    camPivotY += ff * dt;
    camPivotY += (pos.y - camPivotY) * (1 - Math.exp(-dt * 5));
    camPivotY = clamp(camPivotY, pos.y - 2.5, pos.y + 2.5);
  } else {
    // on foot, follow the step-smoothed height (never a stale one: in a car, or far off)
    const footY =
      !vehicle && visY !== null && Math.abs(visY - pos.y) < 1 ? visY : pos.y;
    // (softer just after a swing, so landing settles instead of jolting)
    const kf = vehicle ? 20 : 20 - 12 * swingCam;
    camPivotY += (footY - camPivotY) * (1 - Math.exp(-dt * kf));
  }
  if (Math.abs(camPivotY - pos.y) > 6) camPivotY = pos.y; // teleported
  // trailing the body past a roof edge can leave the pivot inside the building
  // (the camera then slammed in to the player and out again): bring it only as
  // far toward the body as it takes to be clear
  if (riding)
    for (
      let i = 0;
      i < 30 &&
      camPivotY !== pos.y &&
      pointBlocked(pos.x, camPivotY + h, pos.z, m, big);
      i++
    )
      camPivotY += clamp(pos.y - camPivotY, -0.1, 0.1);
  const py = camPivotY;
  // don't push the pivot into a wall the player is hugging on the right
  const rx = Math.cos(yaw),
    rz = -Math.sin(yaw);
  const sideMax = Math.max(
    0,
    firstSolid(pos.x, py + h, pos.z, rx, 0, rz, 0.15, side + 0.4, 0.18, big) -
      0.22,
  );
  side = Math.min(side, sideMax);
  camSide += (side - camSide) * (1 - Math.exp(-dt * 10));
  if (riding) camSide = Math.min(camSide, sideMax); // closing in on a wall at speed: no time to ease
  camTarget.set(pos.x + rx * camSide, py + h, pos.z + rz * camSide);
  // Look ahead only as far as it's clear. (It used to drop to nothing when it
  // touched anything, even a lamp post, then grow back and hit it again: the
  // view jerked back and forth every few frames.)
  const ll = Math.hypot(camLook.x, camLook.z);
  if (ll > 0.01) {
    const hit = firstSolid(
      camTarget.x,
      camTarget.y,
      camTarget.z,
      camLook.x / ll,
      0,
      camLook.z / ll,
      0,
      ll + 0.2,
      m,
      big,
    );
    if (hit - 0.1 < ll) {
      const f = Math.max(0, hit - 0.1) / ll;
      camLook.x *= f;
      camLook.z *= f;
    }
  }
  camTarget.x += camLook.x;
  camTarget.z += camLook.z;
  // The camera only orbits a little below the shoulder (any lower and it hits the
  // street); looking up further than that tilts the view up from where it sits.
  // (blended linearly between the on-foot and swinging orbits: blending the
  // floor inside the max() did the whole change in the first few % of the
  // blend — a ~1 m camera drop in a single frame on landing)
  const p0 = vehicle
    ? Math.max(pitch, 0.05)
    : Math.max(pitch, ORBIT_MIN) +
      (Math.max(pitch, SWING_ORBIT) - Math.max(pitch, ORBIT_MIN)) * swingCam;
  // swinging low between buildings: if the view behind is blocked, lift the
  // camera up over the obstacle (smoothly) rather than zooming into the body
  let raiseT = 0;
  if (big) {
    const sy0 = Math.sin(yaw),
      cy0 = Math.cos(yaw);
    let bestD = camProbe(
      -sy0 * Math.cos(p0),
      Math.sin(p0),
      -cy0 * Math.cos(p0),
      dist,
      m,
      true,
    );
    // (falling, coming in closer is enough unless there's hardly any room:
    // raising tipped the view steeply down and back up at every roof)
    if (bestD < (falling ? 2.5 : dist * 0.75)) {
      for (const r of [0.35, 0.7, 1.0]) {
        const pr = Math.min(1.25, p0 + r),
          dr = camProbe(
            -sy0 * Math.cos(pr),
            Math.sin(pr),
            -cy0 * Math.cos(pr),
            dist,
            m,
            true,
          );
        if (dr > bestD + 0.5) {
          bestD = dr;
          raiseT = r;
        }
        if (bestD >= dist * 0.9) break;
      }
    }
  }
  // hold a raise for a moment once chosen: the probes flip between raise levels
  // frame to frame as buildings pass, which made the view wobble up and down
  // (and a higher one has to be wanted for a moment first: a corner flicking
  // past behind you isn't worth moving the camera for)
  if (raiseT > raiseHold) {
    if ((raiseWait += dt) > 0.12) {
      raiseHold = raiseT;
      raiseHoldT = 0.6;
      raiseWait = 0;
    }
  } else {
    raiseWait = 0;
    if (raiseT === raiseHold) raiseHoldT = 0.6;
    else if ((raiseHoldT -= dt) <= 0) raiseHold = raiseT;
  }
  // A critically damped spring (solved exactly, so it's steady at any frame
  // rate): it starts and stops gently. Plain easing set off at full speed,
  // which was a kick up of several % of the screen in one frame.
  {
    const w = raiseHold > camRaise ? 6 : 2.4,
      e = camRaise - raiseHold,
      j = (camRaiseV + w * e) * dt,
      ex = Math.exp(-w * dt);
    camRaise = raiseHold + (e + j) * ex;
    camRaiseV = (camRaiseV - w * j) * ex;
  }
  // On hills and bridge ramps the view tips with the road, like a driving
  // game: downhill the camera rises behind you and looks down the slope,
  // uphill it settles lower. The slope is smoothed so bumps don't jolt it.
  let slopeT = 0;
  if (!home && !airborne) {
    const hd = vehicle ? vehicle.heading : yaw;
    slopeT = terrainSlope(pos.x, pos.z, Math.sin(hd) * 3, Math.cos(hd) * 3) / 3;
  }
  camSlope += (slopeT - camSlope) * (1 - Math.exp(-dt * 2.5));
  let p = clamp(
    p0 + camRaise * swingCam - Math.atan(camSlope) * (vehicle ? 0.85 : 0.6),
    -0.35,
    1.25,
  );
  // up in the mountains: if the hillside is in the way of the camera, swing
  // it up over the slope (rather than into the ground, or right into you)
  let terrD = Infinity;
  if (realm && !vehicle) {
    // swing up a little over the slope (not more than ~25°)...
    let want = 0;
    for (let i = 0; i <= 4; i++) {
      const tp = Math.min(1.1, p + i * 0.11);
      want = tp - p;
      if (armClear(tp, dist) >= dist) break;
    }
    terrRaise +=
      (want - terrRaise) * Math.min(1, dt * (want > terrRaise ? 9 : 2));
    p = Math.min(1.1, p + terrRaise);
    // ...and come in closer if the snow's still in the way
    terrD = armClear(p, dist);
  } else terrRaise = 0;
  const cp = Math.cos(p);
  const dx = -Math.sin(yaw) * cp,
    dy = Math.sin(p),
    dz = -Math.cos(yaw) * cp;
  let d = camProbe(dx, dy, dz, dist, m, big);
  if (terrD < d) d = Math.max(1.4, terrD);
  // (the swing camera used to be held at least 3 m back even when a wall was
  // closer than that — which parked it inside the building)
  // zoom in quickly when something gets in the way (instantly if the camera would
  // be inside it), back out slowly — no pumping in and out down a street
  // (swinging: something has to block the view for a moment before the camera
  // comes in, and it glides in; if the camera itself would end up inside a wall,
  // that's caught straight away further down)
  if (camOcc > dist) camOcc = dist;
  if (d < camOcc - 0.01) occWait += dt;
  else occWait = 0;
  if (falling && d < camOcc) {
    /* (handled below, ahead of time) */
  } else if (d < camOcc && riding && !realm) {
    if (occWait > 0.12) camOcc += (d - camOcc) * (1 - Math.exp(-dt * 12));
  } else if (d < camOcc) {
    camOcc += (d - camOcc) * Math.min(1, dt * 20);
    if (
      pointBlocked(
        camTarget.x + dx * camOcc,
        camTarget.y + dy * camOcc,
        camTarget.z + dz * camOcc,
        m,
      )
    )
      camOcc = d;
  } else
    camOcc +=
      (d - camOcc) *
      (1 - Math.exp(-dt * (falling ? 0.5 : 2.5 + 9.5 * (1 - swingCam))));
  const dd = vehicle || home ? d : camOcc;
  const cwx = camTarget.x + dx * dd,
    cwz = camTarget.z + dz * dd;
  // keep clear of the ground under (and around) the camera, but ease the
  // lift in and out — following every bump of a hillside made the view judder
  const want = camTarget.y + dy * dd;
  // (under water: the sea floor; down in a sewer: its floor)
  const tunCam = diving ? null : sewerFloor(camTarget.x, camTarget.z, camTarget.y);
  const gH = diving ? seabedH : tunCam !== null ? (x, z) => sewerFloor(x, z, camTarget.y) ?? tunCam : landH;
  const gnd = Math.max(
    gH(cwx, cwz),
    gH(cwx + 1.5, cwz),
    gH(cwx - 1.5, cwz),
    gH(cwx, cwz + 1.5),
    gH(cwx, cwz - 1.5),
  );
  const liftT = Math.max(0, gnd + (diving ? 0.6 : 0.9) - want);
  camLift +=
    (liftT - camLift) * (1 - Math.exp(-dt * (liftT > camLift ? 9 : 3)));
  camWant.set(cwx, want + camLift, cwz);
  const camP = camera.position;
  if (riding) {
    // Swinging, the camera rides with the body: its offset from the pivot is
    // what's smoothed, so it never trails behind at speed. Distance, height
    // angle and heading are smoothed separately (smoothing the plain offset cut
    // the corner when you turned fast: closer in and tipped up), and nothing
    // skips the smoothing. (It used to be skipped when a wall seemed to cut in,
    // measured from where the camera was last frame. At 30 m/s a frame over
    // 50 ms looked like that with no wall at all, so at 15-20 fps the smoothing
    // went on and off from frame to frame.)
    const wx = camWant.x - camTarget.x,
      wy = camWant.y - camTarget.y,
      wz = camWant.z - camTarget.z,
      wl = Math.hypot(wx, wy, wz),
      ol = camOff.length(),
      k = 1 - Math.exp(-dt * 8);
    let len = wl,
      elev = Math.atan2(wy, Math.hypot(wx, wz)),
      az = Math.atan2(wx, wz);
    if (ol < 0.05)
      camP0 = p0; // (coming out of first person: start in place)
    else {
      const oe = Math.atan2(camOff.y, Math.hypot(camOff.x, camOff.z)),
        oa = Math.atan2(camOff.x, camOff.z);
      // (in quicker in the mountains, where the hillside can be what's in the way)
      len = ol + (wl - ol) * (realm && wl < ol ? 1 - Math.exp(-dt * 20) : k);
      elev = oe + (elev - oe) * k;
      az = oa + angDiff(az, oa) * (1 - Math.exp(-dt * 20)); // follows the mouse closely
      camP0 += (p0 - camP0) * k;
    }
    const ce = Math.cos(elev),
      ux = Math.sin(az) * ce,
      uy = Math.sin(elev),
      uz = Math.cos(az) * ce;
    if (falling) {
      // come in ahead of the roofs, never faster than FALL_ZOOM_MAX
      fallClock += dt;
      const room = Math.max(
        CLOSEST,
        fallRoom(v, ux, uy, uz, Math.max(dist, len), m),
      );
      len = Math.max(Math.min(len, room), ol - FALL_ZOOM_MAX * dt);
      camOcc = Math.min(camOcc, len);
    }
    camP.set(
      camTarget.x + ux * len,
      camTarget.y + uy * len,
      camTarget.z + uz * len,
    );
    // never inside a building: come in along the line the camera is really on,
    // so the view gets closer but doesn't tip
    if (!falling && pointBlocked(camP.x, camP.y, camP.z, 0.25, big)) {
      len = camProbe(ux, uy, uz, len, Math.max(m, 0.25), big);
      camOcc = Math.min(camOcc, len);
      camP.set(
        camTarget.x + ux * len,
        camTarget.y + uy * len,
        camTarget.z + uz * len,
      );
    }
  } else {
    camP0 = p0;
    // distance from where the camera is now to where the pivot is now (the
    // player has already moved this frame): this camera follows in world space
    const cur = V3.Distance(camBase, camTarget);
    // snap in front of a wall; otherwise follow smoothly
    const k = d < cur - 0.05 ? 1 : Math.min(1, dt * (vehicle ? 8 : 12));
    V3.LerpToRef(camBase, camWant, k, camera.position);
  }
  // last line of defence: never leave the camera inside a building — pull it
  // in along the view line to the probed free distance
  // (the swing camera has already done this, along its own line)
  if (
    !home &&
    !riding &&
    pointBlocked(
      camera.position.x,
      camera.position.y,
      camera.position.z,
      0.12,
      big,
    )
  ) {
    camera.position.set(
      camTarget.x + dx * d,
      camTarget.y + dy * d + camLift,
      camTarget.z + dz * d,
    );
    if (
      pointBlocked(
        camera.position.x,
        camera.position.y,
        camera.position.z,
        0.12,
        big,
      )
    )
      camera.position.set(
        camTarget.x + dx * d,
        camTarget.y + dy * d,
        camTarget.z + dz * d,
      );
    camOcc = Math.min(camOcc, d);
  }
  {
    const gy = diving
      ? seabedH(camera.position.x, camera.position.z) + 0.3
      : tunCam !== null
        ? (sewerFloor(camera.position.x, camera.position.z, camTarget.y) ?? tunCam) + 0.3
        : landH(camera.position.x, camera.position.z) + (realm ? 0.6 : 0.15); // last-resort only
    if (camera.position.y < gy) camera.position.y = gy;
    // diving, the camera stays under with you (from above, the surface hides
    // everything below it)
    // (and under the far sea's plane too: nature.js has it at −0.3)
    if (diving && camera.position.y > SURF_Y - 0.45) camera.position.y = SURF_Y - 0.45;
  }
  // remember where the camera sits before the shake is added, so next frame
  // follows on from there (not from a shaken position)
  camBase.copyFrom(camera.position);
  camOff.copyFrom(camera.position).subtractInPlace(camTarget);
  if (free && (Math.abs(joltAt.x) > 1e-4 || Math.abs(joltAt.z) > 1e-4)) {
    camera.position.x += joltAt.x;
    camera.position.z += joltAt.z;
    camTarget.x += joltAt.x * 0.4; // (it turns a little too, not just slides)
    camTarget.z += joltAt.z * 0.4;
  }
  if (shake > 0.001) {
    // crash shake
    const s = shake * shake * 0.45;
    camera.position.addInPlaceFromFloats(
      (Math.random() - 0.5) * s,
      (Math.random() - 0.5) * s,
      (Math.random() - 0.5) * s,
    );
    shake = Math.max(0, shake - dt * 1.6);
  }
  // extra look-up beyond the orbit: rotate the view direction up (smoothly, so
  // there's no seam where the orbit stops and the tilt starts)
  // (swinging, it makes up exactly what the smoothed orbit hasn't reached yet:
  // up / down follows the mouse directly, and the orbit blending in and out of
  // a swing doesn't nod the view)
  if (riding) lookUp = camP0 - pitch;
  else lookUp += (Math.max(0, p0 - pitch) - lookUp) * (1 - Math.exp(-dt * 20));
  if (Math.abs(lookUp) > 0.001) {
    const vx = camTarget.x - camera.position.x,
      vy2 = camTarget.y - camera.position.y,
      vz = camTarget.z - camera.position.z;
    const hl = Math.hypot(vx, vz) || 1e-3,
      len = Math.hypot(hl, vy2);
    const a = clamp(Math.atan2(vy2, hl) + lookUp, -1.5, 1.5),
      ch = (Math.cos(a) * len) / hl;
    lookAt.set(
      camera.position.x + vx * ch,
      camera.position.y + Math.sin(a) * len,
      camera.position.z + vz * ch,
    );
    camera.setTarget(lookAt);
  } else camera.setTarget(camTarget);
  keepCameraLevel();
  const airSpeed = airborne ? sp : 0;
  const fovT =
    aiming && !vehicle
      ? GUN().aimFov
      : vehicle
        ? 1.05 + clamp(Math.abs(vehicle.speed) / 40, 0, 1) * 0.15
        : 1.0 + clamp(airSpeed / SWING_MAX, 0, 1) * 0.25 - (free ? 0.1 * smooth(0, 0.6, meleeKO()) : 0); // widen while web-swinging
  camera.fov += (fovT - camera.fov) * (1 - Math.exp(-dt * fovRate()));
}

// ---------------------------------------------------------------- HUD
const el = (id) => document.getElementById(id);
const weaponEl = el("weapon");
const locEl = el("location"),
  promptEl = el("prompt"),
  speedEl = el("speed"),
  crossEl = el("crosshair"),
  scopeEl = el("scope"),
  distEl = el("district");
const hud = {};
function setHud(key, node, html) {
  if (hud[key] === html) return;
  hud[key] = html;
  node.innerHTML = html;
  node.style.display = html ? "block" : "none";
}
const DISTRICTS = {
  city: ["MIDTOWN", "Babylon City"],
  paris: ["SAINT-CLAIR", "Residential quarter"],
  airport: ["SAINT-CLAIR AIRPORT", "Walk up to a plane and press E to fly"],
  park: ["THE BAY", "Between the islands"],
  beach: ["THE COAST", "Saint-Clair beach"],
  sea: ["THE BAY", "Open water between the islands"],
  bridge: ["THE BRIDGE", "Over the bay"],
  london: ["LONDON", "Mind the maze of streets"],
  kathmandu: ["KATHMANDU", "Alleys, temples and the old Palace Square"],
  swayambhu: [
    "SWAYAMBHU",
    "The great stupa on the forest hill — keep to the stairs",
  ],
  river: ["THE THAMES", "Crossing the river"],
  himalaya: [
    "THE HIMALAYAS",
    "Everest base camp — yetis roam the ice beyond the camp",
  ],
  eastsea: [
    "THE GREY SEA",
    "Keep heading out — the Stormholm Isles lie beyond the mist",
  ],
  isles: [
    "THE STORMHOLM ISLES",
    "Fjords, fells and the village of Ravensvik — O for a storm",
  ],
};
let curDistrict = null,
  districtTimer = null,
  hudTimer = 0;
// Brief message in the district banner (e.g. "SOUND OFF").
function toast(html, ms = 1600) {
  distEl.innerHTML = html;
  distEl.classList.add("show");
  clearTimeout(districtTimer);
  districtTimer = setTimeout(() => distEl.classList.remove("show"), ms);
}
function academyAsk({ title = "THE ACADEMY", prompt = "", placeholder = "Answer", submit = "Submit" } = {}) {
  return new Promise((resolve) => {
    const overlay = document.createElement("div");
    Object.assign(overlay.style, { position: "fixed", inset: "0", zIndex: "10000", display: "grid", placeItems: "center", padding: "20px", background: "rgba(4, 5, 9, .78)" });
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-modal", "true");
    const card = document.createElement("section");
    Object.assign(card.style, { width: "min(440px, 100%)", boxSizing: "border-box", padding: "26px", color: "#eee6d5", background: "linear-gradient(145deg, #26231f, #101116)", border: "1px solid #a9853f", borderRadius: "8px", boxShadow: "0 18px 70px #000b", font: "16px/1.5 Georgia, serif" });
    const heading = document.createElement("h2");
    heading.textContent = title;
    Object.assign(heading.style, { margin: "0 0 10px", color: "#d7b56d", font: "600 14px/1.3 system-ui, sans-serif", letterSpacing: ".12em" });
    const question = document.createElement("p");
    question.textContent = prompt;
    Object.assign(question.style, { margin: "0 0 20px", whiteSpace: "pre-wrap" });
    const form = document.createElement("form");
    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = placeholder;
    input.autocomplete = "off";
    Object.assign(input.style, { width: "100%", boxSizing: "border-box", padding: "12px 13px", color: "#f5eddf", background: "#0c0d10", border: "1px solid #756744", borderRadius: "4px", outlineColor: "#d7b56d", font: "16px Georgia, serif" });
    const actions = document.createElement("div");
    Object.assign(actions.style, { display: "flex", justifyContent: "flex-end", gap: "10px", marginTop: "16px" });
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    const accept = document.createElement("button");
    accept.type = "submit";
    accept.textContent = submit;
    for (const button of [cancel, accept]) Object.assign(button.style, { padding: "9px 15px", color: "#eee6d5", background: button === accept ? "#66512b" : "#292a2e", border: "1px solid #8d7542", borderRadius: "4px", cursor: "pointer", font: "600 13px system-ui, sans-serif" });
    actions.append(cancel, accept);
    form.append(input, actions);
    card.append(heading, question, form);
    overlay.append(card);
    document.body.append(overlay);
    for (const key in keys) keys[key] = false;
    homeBusy = true;
    const close = (value) => { homeBusy = false; overlay.remove(); resolve(value); };
    form.addEventListener("submit", (e) => { e.preventDefault(); e.stopPropagation(); close(input.value); });
    cancel.addEventListener("click", () => close(null));
    overlay.addEventListener("keydown", (e) => { e.stopPropagation(); if (e.code === "Escape") close(null); });
    input.focus();
  });
}

// One-time tip: after walking non-stop for 3 s, tell the player Shift sprints.
// Shown once ever (saved), and skipped if they've already found it themselves.
const SPRINT_TIP_KEY = "sprintTipShown";
let sprintTipDone = false,
  walkStreak = 0;
try {
  sprintTipDone = localStorage.getItem(SPRINT_TIP_KEY) === "1";
} catch {
  /* private mode */
}
function markSprintTip() {
  sprintTipDone = true;
  try {
    localStorage.setItem(SPRINT_TIP_KEY, "1");
  } catch {
    /* ignore */
  }
}
function updateSprintTip(dt, walking, running) {
  if (sprintTipDone) return;
  if (running) return markSprintTip(); // already knows how to sprint
  walkStreak = walking ? walkStreak + dt : 0;
  if (walkStreak >= 3) {
    markSprintTip();
    toast(
      TOUCH
        ? "PUSH FURTHER TO SPRINT<small>Drag the stick well past its edge to run faster</small>"
        : "HOLD SHIFT TO SPRINT<small>Keep Shift held while walking to run faster</small>",
      5000,
    );
  }
}

// ---------------------------------------------------------------- sound state
// Everything sound.js needs to know this frame: the engine (speed, throttle,
// boost), how fast the air is rushing past, the horn, the nearest traffic car
// (for its pass-by engine), day/night and whether we're indoors.
function updateSound(dt) {
  const boost = !!(keys.ShiftLeft || keys.ShiftRight);
  let veh = null,
    windSpeed = 0,
    dragonWind = -1, // (on the dragon: 0..1 rush of air, -1 = not riding)
    rowing = -1; // (a rowing boat: no engine, the oars splashing — sound.js's swimming loop, quieter)
  const onDragonNow = !!vehicle && vehicle.kind === "dragon";
  if (onDragonNow) {
    // no engine: its wing-beats and fire are dragon.js's. The air: a roar in
    // a dive (Shift), a soft hush on a glide (wings held out), nothing while
    // the wings are beating (they drown it)
    const r = vehicle.info;
    dragonWind = 0;
    if (r && !r.onGround) {
      const dive = clamp((-r.vy - 5) / 25, 0, 1),
        fast = clamp((r.speed - 30) / 90, 0, 1);
      if (r.vy < -5) dragonWind = 0.5 + 0.5 * Math.max(dive, fast);
      else if (r.amp < 0.15) dragonWind = 0.28 + 0.12 * clamp(r.speed / 80, 0, 1);
    }
  } else if (vehicle && vehicle.kind === "horse") {
    // no engine: the hoof-beats are horse.js's; the air rushing by at a gallop
    windSpeed = Math.abs(vehicle.speed) * 0.8;
  } else if (vehicle && vehicle.kind === "train") {
    windSpeed = vehicle.speed * 0.4;
  } else if (vehicle && vehicle.kind === "broom") {
    // no engine: the air rushing past (a roar flat out)
    windSpeed = Math.hypot(vehicle.speed, vehicle.info ? vehicle.info.vy : 0);
  } else if (vehicle && specOf(vehicle).rowed) {
    const sp = Math.abs(vehicle.speed);
    if (sp > 0.5 || keys.KeyW || keys.ArrowUp || keys.KeyS || keys.ArrowDown)
      rowing = clamp(sp / specOf(vehicle).max, 0, 1) * 0.35;
    windSpeed = sp;
  } else if (vehicle && vehicle.kind === "plane") {
    const vs = specOf(vehicle);
    veh = {
      name: vs.name,
      speed: vehicle.speed,
      max: vs.vmax,
      throttle: vehicle.throttle,
      boost: vehicle.boosting,
      plane: true,
    };
  } else if (vehicle) {
    const vs = specOf(vehicle);
    const fwd = keys.KeyW || keys.ArrowUp,
      back = keys.KeyS || keys.ArrowDown;
    veh = {
      name: vs.name,
      speed: vehicle.speed,
      max: vs.max * (boost ? vs.boost : 1),
      throttle: fwd ? 1 : back ? 0.6 : 0,
      boost: boost && fwd,
    };
    windSpeed = Math.abs(vehicle.speed);
  } else if (swing || zip || !onGround) {
    const v = playerVel();
    windSpeed = Math.hypot(v.x, v.y, v.z);
  }
  // up in the mountains the wind never stops (gusting); out in the isles a
  // sea breeze, a gale in a storm
  if (realm && !onDragonNow) {
    const t = performance.now() / 1000,
      gust = Math.sin(t * 0.37) * Math.sin(t * 0.13 + 1);
    windSpeed = Math.max(
      windSpeed,
      realm === "isle"
        ? 5 + 4 * gust + isleStorm() * (16 + 6 * gust)
        : 13 + 7 * gust,
    );
  }
  let traf = null;
  if (!home) {
    let bd = 45;
    for (const t of traffic) {
      if (Math.abs(t.vx - pos.x) > bd || Math.abs(t.vz - pos.z) > bd) continue;
      const d = Math.hypot(t.vx - pos.x, t.vz - pos.z);
      if (d < bd) {
        bd = d;
        traf = { dist: d, speed: Math.abs(t.speed), pan: panOf(t.vx, t.vz) };
      }
    }
  }
  const swim = swimming && !diving && !vehicle && !swing && !zip ? swimMove : rowing; // -1 = not in the water (or under it)
  sfx.update(dt, {
    vehicle: veh,
    windSpeed,
    dragonWind,
    horn: !!(veh && keys.KeyH),
    night: state.night,
    inside: !!home || realm,
    sewer: home && home.sewer ? sewerSound(pos.x, pos.z, pos.y) : null,
    traffic: traf,
    swim,
    party: home || realm ? null : partyAudio(),
    crowd: boxingCrowd(),
    club: home && home.boxing ? boxingAudio() : home && home.club ? clubAudio() : home || realm ? null : scarletAudio(),
    busk: home || realm ? null : scarletBusk(),
    heli: (() => {
      const h = !home && !realm && heliSource();
      return h ? { dist: h.dist, pan: panOf(h.x, h.z) } : null;
    })(),
    siren: (() => {
      const sr = !home && !realm && sirenSource();
      return sr
        ? { dist: Math.hypot(sr.x - pos.x, sr.z - pos.z), pan: panOf(sr.x, sr.z) }
        : null;
    })(),
  });
}
function webPrompt(what) {
  const parts = [];
  if (anchorT.ok) parts.push(`<kbd>Left click</kbd> ${what}`);
  if (zipT.ok) parts.push("<kbd>Right click</kbd> Web zip");
  return parts.join(" · ");
}
function updateHud(dt) {
  let loc = home
    ? home.academy
      ? `Hogwarts Academy · ${home.label}`
      : home.sewer
        ? sewerLoc()
        : home.club
        ? `${home.label} · Scarlet Row`
        : home.boxing
        ? ringAt().loc
        : `${home.typeLabel || home.label} · No. ${home.no}`
    : "";
  for (const e of enterables) {
    if (inEnterable(e, pos.x, pos.z)) {
      const fl = Math.floor((pos.y + 0.4) / e.fh);
      loc = `${e.name} · ${fl === 0 ? "Lobby" : fl >= e.F ? "Roof" : "Floor " + fl}`;
      break;
    }
  }
  if (realm) {
    const o = realmObjective(),
      dx = o.x - pos.x,
      dz = o.z - pos.z,
      d = Math.hypot(dx, dz);
    let rel = Math.atan2(dx, dz) - yaw;
    rel = Math.atan2(Math.sin(rel), Math.cos(rel));
    const arrow = ["↑", "↗", "→", "↘", "↓", "↙", "←", "↖"][
      (Math.round(rel / (Math.PI / 4)) + 8) % 8
    ];
    const far = d > 1000 ? (d / 1000).toFixed(1) + " km" : Math.round(d) + " m";
    loc =
      realm === "isle"
        ? `Stormholm Isles · Next sight: ${o.label} ${arrow} ${far}`
        : `Altitude ${altitudeAt(pos.y).toLocaleString()} m · ${o.label} ${arrow} ${far}`;
  }
  if (vehicle && vehicle.kind === "plane") {
    const v = vehicle,
      alt = realm === "him" ? altitudeAt(pos.y) : Math.round(pos.y),
      agl = Math.round(pos.y - planeGround(pos.x, pos.z, realm).y);
    loc =
      `Altitude ${alt.toLocaleString()} m · ${v.onGround ? "on the ground" : agl.toLocaleString() + " m above the ground"} · Throttle ${Math.round(v.throttle * 100)}%` +
      (v.boosting ? " · AFTERBURNER" : "") +
      (v.stall
        ? ' · <b style="color:#ff6a55">STALL — nose down, more throttle</b>'
        : "");
  }
  if (vehicle && vehicle.kind === "dragon" && vehicle.info) {
    const r = vehicle.info;
    loc = `On the dragon · Altitude ${Math.round(r.y).toLocaleString()} m · ${r.onGround ? "on the ground" : Math.round(r.agl).toLocaleString() + " m above the ground"}`;
  }
  if (vehicle && vehicle.kind === "horse" && vehicle.info) loc = `On horseback · ${vehicle.info.gait}`;
  if (vehicle && vehicle.kind === "train" && vehicle.info) loc = `On the Sea Line · ${Math.round(vehicle.info.speed * 3.6)} km/h`;
  if (vehicle && vehicle.kind === "broom" && vehicle.info) {
    const r = vehicle.info;
    loc = `On a broom · ${Math.round(r.speed * 3.6)} km/h · ${r.onGround ? "hovering" : Math.round(r.agl).toLocaleString() + " m above the ground"}`;
  }
  if (!loc && !vehicle && aboveGround() > 8 && onGround) loc = "Rooftop";
  if (!loc && !vehicle && diving)
    loc = `Diving · <kbd>W</kbd> where you look · <kbd>Space</kbd> up · <kbd>C</kbd> down · ${Math.round(-pos.y)} m deep`;
  else if (!loc && !vehicle && swimming)
    loc = diveSpot() ? "Swimming · <kbd>Space</kbd> dive" : "Swimming · <kbd>Space</kbd> climb out";
  setHud("loc", locEl, loc);
  setHud(
    "speed",
    speedEl,
    vehicle
      ? `${Math.round(Math.abs(vehicle.speed) * 3.6)} <small>km/h</small>`
      : "",
  );
  setHud("weapon", weaponEl, vehicle ? "" : weaponLabel());
  const cls = weapon === "web" ? (anchorT.ok && anchorT.aimed ? "hud web lock" : "hud web") : "hud";
  if (crossEl.className !== cls) crossEl.className = cls;
  const play = locked() && !vehicle && !playerDead,
    armed = play && weapon === "gun",
    sc = armed && scoped() && ads > 0.85;
  const onGuns = !!mounted() && locked() && !playerDead;
  crossEl.style.display = onGuns || (play && weapon !== "gun") ? "block" : "none";
  // (faint: further round than the guns can turn)
  crossEl.style.opacity = onGuns && Math.abs(angDiff(yaw, vehicle.heading)) > GUN_ARC ? "0.3" : "1";
  if (scopeEl.classList.contains("on") !== sc) scopeEl.classList.toggle("on", sc);
  // the gun's own: opened out to where its shots can go; down the sights, the
  // sights are what you aim with
  drawCrosshair(
    armed && ads < 0.6 ? aimSpread() : null,
    camera.fov,
    armed && ads < 0.6 && overFoe(dt),
    armed && !!GUN().dot && sighted() && ads > 0.9,
    armed && reloadT <= 0 && ammo[gunId] <= GUN().mag * 0.2 ? (TOUCH ? "RELOAD" : "RELOAD (R)") : "",
  );
  drawHitFrom(dt, yaw);

  hudTimer -= dt;
  if (hudTimer > 0) return;
  hudTimer = 0.12;
  if (controlsEl.classList.contains("show")) markControls();
  // out on the water (or on a bridge over it) the islands' names don't apply
  const dname = home
    ? curDistrict
    : realm
      ? realm === "isle"
        ? "isles"
        : "himalaya"
      : pos.x > WORLD.x1 + 300 || pos.x < WORLD.x0 - 300 || pos.z < WORLD.z0 - 300
        ? "eastsea"
        : seaAt(pos.x, pos.z)
        ? onBridge(pos.x, pos.z) && !vehicleIsBoat()
          ? "bridge"
          : "sea"
        : districtAt(pos.x, pos.z);
  if (dname !== curDistrict) {
    curDistrict = dname;
    const [t, s] = DISTRICTS[dname];
    distEl.innerHTML = `${t}<small>${s}</small>`;
    distEl.classList.add("show");
    clearTimeout(districtTimer);
    districtTimer = setTimeout(() => distEl.classList.remove("show"), 2800);
  }
  let pr = "";
  if (homeBusy) pr = "";
  else if (home)
    pr = home.academy
      ? academy.prompt()
      : home.sewer
        ? ladderNear(pos.x, pos.y, pos.z)
          ? "<kbd>E</kbd> Climb up the ladder"
          : ""
        : home.club
        ? clubPrompt(pos.x, pos.z)
        : home.boxing
        ? boxingPrompt(pos)
        : atExit(pos.x, pos.z)
          ? "<kbd>E</kbd> Leave"
          : "";
  else if (vehicle && vehicle.kind === "plane") {
    const v = vehicle;
    pr =
      v.onGround && Math.abs(v.speed) < 3
        ? "<kbd>E</kbd> Get out · <kbd>W</kbd> throttle up · <kbd>A</kbd><kbd>D</kbd> steer"
        : v.onGround
          ? `<kbd>A</kbd><kbd>D</kbd> steer · <kbd>↑</kbd> lift the nose past ${Math.round(v.spec.vRot * 3.6)} km/h · <kbd>Space</kbd> brakes`
          : "<kbd>W</kbd><kbd>S</kbd> throttle · <kbd>↑</kbd><kbd>↓</kbd> nose up / down · <kbd>A</kbd><kbd>D</kbd> bank" +
            (v.spec.boostK ? " · <kbd>Shift</kbd> afterburner" : "") +
            " · <kbd>E</kbd> eject";
  } else if (vehicle && vehicle.kind === "dragon") {
    const r = vehicle.info;
    // (just what matters now: the rest is in the toast when you climb on, and in the controls list)
    pr = r && r.onGround ? "<kbd>Space</kbd> take off · <kbd>E</kbd> get down" : "<kbd>Click</kbd> fire · <kbd>E</kbd> jump off";
  } else if (vehicle && vehicle.kind === "train") {
    pr = "Sit back and enjoy the ride";
  } else if (vehicle && vehicle.kind === "broom") {
    const r = vehicle.info;
    pr =
      r && r.onGround
        ? "<kbd>Space</kbd> rise · <kbd>W</kbd> fly · <kbd>E</kbd> step off"
        : "<kbd>W</kbd> faster · <kbd>Space</kbd>/<kbd>Shift</kbd> up / down · <kbd>E</kbd> jump off";
  } else if (vehicle && vehicle.kind === "horse") {
    pr =
      Math.abs(vehicle.speed) < 1
        ? "<kbd>W</kbd> trot · <kbd>Shift</kbd>+<kbd>W</kbd> gallop · <kbd>E</kbd> get down"
        : "<kbd>Shift</kbd> gallop · <kbd>Space</kbd> jump · <kbd>S</kbd> pull up · <kbd>E</kbd> get down";
  } else if (vehicle) pr = "<kbd>E</kbd> Get out";
  else if (swing)
    pr =
      "Release <kbd>Left click</kbd> to let go · <kbd>W</kbd> pump · <kbd>A</kbd><kbd>D</kbd> steer";
  else if (zip) pr = "";
  else if (wallClimb)
    pr =
      "<kbd>W</kbd><kbd>S</kbd> climb · <kbd>A</kbd><kbd>D</kbd> sideways · <kbd>Shift</kbd> faster · <kbd>Space</kbd> leap off" +
      (anchorT.ok ? " · <kbd>Left click</kbd> Web swing" : "");
  else if (weapon === "web" && !home && !onGround) pr = webPrompt("Web swing");
  else {
    const u = nearestUsable(),
      hm = onGround ? nearestHome(pos.x, pos.z, pos.y) : null;
    if (alleyPrompt()) pr = alleyPrompt(); // (a gun on you comes first)
    else if (!realm && onGround && !swing && manholeNear(pos.x, pos.y, pos.z)) pr = "<kbd>E</kbd> Climb down into the sewer";
    else if (u)
      pr = `<kbd>E</kbd> ${traffic.includes(u) ? "Take the " + u.spec.name : u.spec.label}`;
    else if (talkPrompt()) pr = talkPrompt();
    else if (nearAcademyDoors()) pr = "Walk through the great doors to enter <b>Hogwarts Academy</b>";
    else if (jobPrompt()) pr = jobPrompt();
    else if (onGround && dealPrompt()) pr = dealPrompt();
    else if (onGround && scarletPrompt(pos)) pr = scarletPrompt(pos);
    else if (onGround && !realm && boxingDoorPrompt(pos)) pr = boxingDoorPrompt(pos);
    else if (hm) pr = `<kbd>E</kbd> Enter ${hm.label.toLowerCase()}`;
    else if (weapon === "web" && !home) pr = webPrompt("Web launch");
  }
  setHud("prompt", promptEl, pr);
}
// Broadway plaza's screens and tickers (timesSquare.js)
function animateBillboards(dt) {
  updateTimesSquare(dt, camera.position);
}

// ---------------------------------------------------------------- minimap
const mm = el("minimap");
const mctx = mm.getContext("2d");
// (drawn by mapdraw.js: the full map draws the city afresh at every zoom, the
// minimap uses this one picture of it, a pixel per metre)
const cityMap = makeCityMap({
  WORLD,
  PARIS,
  KTM,
  SWAY,
  HILL,
  landSdf,
  landH,
  edges,
  buildings: mapBuildings,
  parks: (landmarks.londonSquares || []).map((s) => ({
    x: s.x,
    z: s.z,
    r: s.r - 1,
  })),
  squares: [
    ...(landmarks.ktmSquares || []),
    ...(landmarks.hillSquares || []),
    ...(landmarks.ktmDurbar ? [landmarks.ktmDurbar] : []),
  ].map((q) => ({ x: q.x, z: q.z, r: q.r + 2 })),
  river,
  riverW: RW * 2,
});
// (on a phone, lite: half a pixel a metre — a quarter of the memory)
const BAKE_K = LITE ? 0.5 : 1;
const baked = bakeCityMap(cityMap, BAKE_K);
{
  // doors you can go in: orange for buildings, blue for homes
  const c = baked.getContext("2d");
  for (const b of mapBuildings)
    for (const [door, r, colour] of [
      [b.door, 3.2, "#d9760b"],
      [b.homeDoor, 1.8, "#2b8fd0"],
    ]) {
      if (!door) continue;
      const [x, y] = cityMap.toMap(door[0], door[1]);
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fillStyle = colour;
      c.fill();
      c.lineWidth = r * 0.4;
      c.strokeStyle = "#fff";
      c.stroke();
    }
}
const toMapCity = cityMap.toMap;
// (up in the Himalayas — or out in the isles — the minimap and the full map
// show that world instead; himMap holds its map either way)
let toMap = toMapCity,
  mapImg = baked,
  himMap = null,
  miniZoom = 0.9, // pixels per metre: the faster you go, the more it shows
  miniRails = { realm: undefined, lines: [] }; // (the Sea Line in the world you're in, for the minimap)
// where to head for out there: up the range to Everest, or round the isles' sights
function realmObjective() {
  return realm === "isle" ? isleObjective(pos) : himObjective(pos);
}
const MINI = 230; // its size on the page (px); it's drawn sharper on sharper screens
function drawMinimap() {
  mm.style.display = home ? "none" : ""; // (and none down in the sewers: you find your own way)
  if (home) return;
  {
    const v = playerVel();
    miniZoom +=
      (clamp(1 - Math.hypot(v.x, v.z) / 85, 0.55, 0.9) - miniZoom) * 0.05;
  }
  // (the mountain map is 8 m to a pixel: zoomed in; the isles' is 16 m, so more
  // so on foot and less in a boat or a plane)
  const msc =
    realm === "isle" ? (vehicle ? 1.4 : 2.8) : realm ? 1.5 : miniZoom;
  const W = MINI,
    R = W / 2;
  const sharp = Math.min(2, window.devicePixelRatio || 1),
    size = Math.round(MINI * sharp);
  if (mm.width !== size) mm.width = mm.height = size;
  mctx.setTransform(size / MINI, 0, 0, size / MINI, 0, 0);
  mctx.save();
  mctx.clearRect(0, 0, W, W);
  mctx.beginPath();
  mctx.arc(R, R, R, 0, Math.PI * 2);
  mctx.clip();
  mctx.fillStyle = realm === "isle" ? "#1d3a52" : realm ? "#dfe8ef" : SEA;
  mctx.fillRect(0, 0, W, W);
  mctx.translate(R, R);
  mctx.rotate(-yaw);
  mctx.scale(msc, msc);
  const [px, pz] = toMap(pos.x, pos.z);
  // only the patch of the baked map around the player (not the whole image every frame)
  {
    const r = Math.ceil((R / msc) * 1.42) + 2;
    const sx0 = Math.max(0, Math.floor(px - r)),
      sz0 = Math.max(0, Math.floor(pz - r));
    const k = mapImg === baked ? BAKE_K : 1; // (the city's picture's pixels a metre)
    const sx1 = Math.min(mapImg.width / k, Math.ceil(px + r)),
      sz1 = Math.min(mapImg.height / k, Math.ceil(pz + r));
    if (sx1 > sx0 && sz1 > sz0)
      mctx.drawImage(
        mapImg,
        sx0 * k,
        sz0 * k,
        (sx1 - sx0) * k,
        (sz1 - sz0) * k,
        sx0 - px,
        sz0 - pz,
        sx1 - sx0,
        sz1 - sz0,
      );
    if (state.night) {
      // (not so bright at night)
      mctx.fillStyle = "rgba(14, 24, 62, 0.34)";
      mctx.fillRect(-r, -r, r * 2, r * 2);
    }
  }
  // the way to your destination (or the mission's): along the roads, just the part in view
  if (nav.route) {
    const { pts, cum, len } = nav.route,
      far = cum[nav.i] + (R / msc) * 3;
    const trace = () => {
      mctx.beginPath();
      mctx.moveTo(0, 0);
      for (const [x, z] of [
        [nav.x, nav.z],
        ...pts.slice(nav.i + 1, nav.i + 1 + 400),
      ]) {
        const [tx, tz] = toMap(x, z);
        mctx.lineTo(tx - px, tz - pz);
      }
      // (and from the end of the road to the place itself)
      if (far > len) {
        const [tx, tz] = toMap(nav.dest.x, nav.dest.z);
        mctx.lineTo(tx - px, tz - pz);
      }
      mctx.stroke();
    };
    const style = nav.own ? ROUTE.own : ROUTE.mission;
    mctx.lineCap = mctx.lineJoin = "round";
    mctx.strokeStyle = style.edge;
    mctx.lineWidth = 8 / msc;
    trace();
    mctx.strokeStyle = style.line;
    mctx.lineWidth = 4.6 / msc;
    trace();
  }
  // the Sea Line in this world: its track out to sea, and its station (upright)
  if (!home && realm !== "him") {
    if (miniRails.realm !== realm) miniRails = { realm, lines: trainMapData(realm) };
    mctx.lineCap = mctx.lineJoin = "round";
    for (const l of miniRails.lines) {
      mctx.beginPath();
      l.track.forEach(([x, z], i) => {
        const [tx, tz] = toMap(x, z);
        i ? mctx.lineTo(tx - px, tz - pz) : mctx.moveTo(tx - px, tz - pz);
      });
      mctx.strokeStyle = "#2b2f36";
      mctx.lineWidth = 4 / msc;
      mctx.stroke();
      mctx.setLineDash([5 / msc, 5 / msc]);
      mctx.strokeStyle = "#ffffff";
      mctx.lineWidth = 1.8 / msc;
      mctx.stroke();
      mctx.setLineDash([]);
      const [sx, sz] = toMap(l.x, l.z);
      if (Math.abs(sx - px) < (R / msc) * 1.3 && Math.abs(sz - pz) < (R / msc) * 1.3) {
        mctx.save();
        mctx.translate(sx - px, sz - pz);
        mctx.rotate(yaw);
        mctx.scale(1 / msc, 1 / msc);
        drawMarker(mctx, 0, 0, 9, "#6949d1", "train");
        mctx.restore();
      }
    }
  }
  const dot = (x, z, r, col) => {
    const [tx, tz] = toMap(x, z);
    const dx = tx - px,
      dz = tz - pz;
    if (Math.abs(dx) > 260 || Math.abs(dz) > 260) return;
    mctx.fillStyle = col;
    mctx.beginPath();
    mctx.arc(dx, dz, r, 0, Math.PI * 2);
    mctx.fill();
  };
  // the dragon, waiting for you
  {
    const d = dragonAway();
    if (d) {
      dot(d.x, d.z, 6, "#1a0f08");
      dot(d.x, d.z, 4.6, "#ff8a2a");
    }
  }
  // the police: red / blue, flashing
  if (!realm && wanted.stars) {
    const b = policeBlink();
    for (const m of policeMarkers()) {
      dot(m.x, m.z, m.car ? 4.6 : 3.4, "#ffffff");
      dot(m.x, m.z, m.car ? 3.4 : 2.4, b ? "#ff2d2d" : "#2d6bff");
    }
  }
  // at night: the race meets and parties (and neon tags close by)
  if (!realm)
    for (const m of nightMarkers()) {
      if (m.kind === "tag") dot(m.x, m.z, 2.4, m.col);
      else {
        dot(m.x, m.z, 6, "#140a1e");
        dot(m.x, m.z, 4.4, m.col);
        dot(m.x, m.z, m.kind === "race" ? 1.8 : 2.2, "#ffffff");
      }
    }
  // Scarlet Row's open doors (at night), and Roxy when she has work
  if (!realm) {
    for (const { door: bx, dark } of rings) {
      if (!bx) continue;
      dot(bx.x, bx.z, 4.6, "#140a0a");
      dot(bx.x, bx.z, 3.4, dark ? "#ff8b2a" : "#ff3b2f");
    }
    for (const m of scarletMarkers()) {
      dot(m.x, m.z, 4.2, "#140a1e");
      dot(m.x, m.z, 3, m.col);
    }
    for (const m of jobMarkers()) {
      dot(m.x, m.z, 6.2, "#140a1e");
      dot(m.x, m.z, 4.8, m.col);
      dot(m.x, m.z, 2, "#140a1e");
    }
    // back alleys: whoever's shooting at you, and cash on the ground
    for (const m of alleyMarkers()) {
      dot(m.x, m.z, 3.4, "#140a1e");
      dot(m.x, m.z, m.deal ? 3 : 2.4, m.cash ? "#3ddc6a" : m.deal ? "#b05cff" : m.cop ? "#3a8bff" : "#ff3030");
    }
  }
  // story characters: pink dots with a white ring
  for (const m of realm ? [] : characterMarkers()) {
    dot(m.x, m.z, 5.2, "#ffffff");
    dot(m.x, m.z, 3.8, "#ff4fb8");
  }
  if (!realm) {
    // the Himalaya pass: a little blue mountain (pinned to the rim when it's off the map)
    const [qx, qz] = toMap(WORLD_GATE.x, WORLD_GATE.z);
    let dx = qx - px,
      dz = qz - pz;
    const d = Math.hypot(dx, dz),
      rim = R / msc - 12;
    if (d > rim) {
      dx *= rim / d;
      dz *= rim / d;
    }
    mctx.save();
    mctx.translate(dx, dz);
    mctx.rotate(yaw); // (keep it upright on the rotating map)
    mctx.beginPath();
    mctx.moveTo(0, -9);
    mctx.lineTo(9, 7);
    mctx.lineTo(-9, 7);
    mctx.closePath();
    mctx.lineWidth = 3;
    mctx.strokeStyle = "#1a1a1a";
    mctx.stroke();
    mctx.fillStyle = "#7fc4ff";
    mctx.fill();
    mctx.fillStyle = "#ffffff";
    mctx.beginPath();
    mctx.moveTo(0, -9);
    mctx.lineTo(4, -2);
    mctx.lineTo(-4, -2);
    mctx.closePath();
    mctx.fill();
    mctx.restore();
    // the way to the Stormholm Isles: a green island with a peak, at the
    // nearest point of the sea mist round the city (pinned to the rim when
    // it's further off than the map shows)
    {
      const gates = [
        [MIST.e, clamp(pos.z, MIST.s, MIST.n + 2000)],
        [MIST.w, clamp(pos.z, MIST.s, MIST.n - 1)],
        [clamp(pos.x, MIST.w, MIST.e), MIST.s],
      ].sort((a, b) => Math.hypot(a[0] - pos.x, a[1] - pos.z) - Math.hypot(b[0] - pos.x, b[1] - pos.z));
      const [ix, iz] = toMap(gates[0][0], gates[0][1]);
      let ex = ix - px,
        ez = iz - pz;
      const ed = Math.hypot(ex, ez) || 1,
        er = R / msc - 12;
      if (ed > er) {
        ex *= er / ed;
        ez *= er / ed;
      }
      mctx.save();
      mctx.translate(ex, ez);
      mctx.rotate(yaw);
      mctx.beginPath();
      mctx.ellipse(0, 3, 10, 5, 0, 0, Math.PI * 2);
      mctx.lineWidth = 3;
      mctx.strokeStyle = "#1a1a1a";
      mctx.stroke();
      mctx.fillStyle = "#5f9a4a";
      mctx.fill();
      mctx.beginPath();
      mctx.moveTo(-5, 4);
      mctx.lineTo(0, -8);
      mctx.lineTo(5, 4);
      mctx.closePath();
      mctx.stroke();
      mctx.fillStyle = "#e9eef2";
      mctx.fill();
      mctx.restore();
    }
  }
  if (realm && himMap) {
    // base camp (or Ravensvik), and the climbing teams (orange)
    dot(himMap.camp.x, himMap.camp.z, 4.2, "#1a1a1a");
    dot(himMap.camp.x, himMap.camp.z, 3, "#ffffff");
    if (realm === "him")
      for (const c of climberSpots()) dot(c.x, c.z, 2.6, "#ff8a2a");
  }
  // mission objective: a navigation arrow on the line from you to it, pointing the
  // way to go (its tip on the objective, or pinned to the rim when it's off the map),
  // with a dashed guide line from you; a pulsing ring once you're right there
  // (up in the range: the way to Everest's summit; in the isles: the next sight)
  const obj = realm ? realmObjective() : eventObjective() || jobObjective() || nightObjective() || missionObjective();
  if (obj) {
    const [ox, oz] = toMap(obj.x, obj.z);
    const dx = ox - px,
      dz = oz - pz,
      d = Math.hypot(dx, dz),
      rim = R / msc - 16;
    const pulse = 1 + 0.1 * Math.sin(performance.now() / 170);
    if (d < 16) {
      mctx.lineWidth = 3;
      mctx.strokeStyle = "#1a1a1a";
      mctx.beginPath();
      mctx.arc(dx, dz, 9 * pulse + 1, 0, Math.PI * 2);
      mctx.stroke();
      mctx.strokeStyle = "#ffcf4a";
      mctx.beginPath();
      mctx.arc(dx, dz, 9 * pulse, 0, Math.PI * 2);
      mctx.stroke();
    } else {
      const a = Math.atan2(dz, dx),
        r = Math.min(d, rim) - 11;
      mctx.save();
      // (the guide line only when there's no route to follow)
      if (!nav.route && !nav.own) {
        mctx.setLineDash([5, 6]);
        mctx.lineWidth = 3;
        mctx.strokeStyle = ROUTE.mission.line;
        mctx.beginPath();
        mctx.moveTo(Math.cos(a) * 14, Math.sin(a) * 14);
        mctx.lineTo(Math.cos(a) * (r - 8), Math.sin(a) * (r - 8));
        mctx.stroke();
        mctx.setLineDash([]);
      }
      mctx.translate(Math.cos(a) * r, Math.sin(a) * r);
      mctx.rotate(a);
      mctx.scale(pulse, pulse);
      mctx.beginPath();
      mctx.moveTo(13, 0);
      mctx.lineTo(-9, 10);
      mctx.lineTo(-4, 0);
      mctx.lineTo(-9, -10);
      mctx.closePath();
      mctx.lineJoin = "round";
      mctx.lineWidth = 4;
      mctx.strokeStyle = "#1a1a1a";
      mctx.stroke();
      mctx.fillStyle = "#ffcf4a";
      mctx.fill();
      mctx.restore();
    }
  }
  // your own destination: a red pin (at the rim when it's off the map)
  if (nav.dest && nav.own) {
    const [ox, oz] = toMap(nav.dest.x, nav.dest.z);
    const d = Math.hypot(ox - px, oz - pz),
      k = Math.min(1, (R / msc - 18 / msc) / (d || 1));
    mctx.save();
    mctx.translate((ox - px) * k, (oz - pz) * k);
    mctx.rotate(yaw); // (upright)
    mctx.scale(1 / msc, 1 / msc);
    drawPin(mctx, 0, k < 1 ? 11 : 0, 23, PIN);
    mctx.restore();
  }
  mctx.restore();
  drawYou(mctx, R, R, 9.5, (vehicle ? vehicle.heading : facing) - yaw);
  // north, on the rim
  const nr = R - 14,
    nx = R - nr * Math.sin(yaw),
    ny = R - nr * Math.cos(yaw);
  mctx.fillStyle = "rgba(18, 26, 38, 0.82)";
  mctx.beginPath();
  mctx.arc(nx, ny, 10, 0, Math.PI * 2);
  mctx.fill();
  mctx.fillStyle = "#fff";
  mctx.font = "bold 13px Segoe UI, sans-serif";
  mctx.textAlign = "center";
  mctx.textBaseline = "middle";
  mctx.fillText("N", nx, ny + 0.5);
}

// ---------------------------------------------------------------- finding the way
// (navigate.js works out the route, navhud.js shows the arrow and the marker)
initRoads(edges, (x, z) => !seaAt(x, z));
// where you are on the map (inside a home — built far off the map — its front door)
const mapSpot = () => (home && !home.sewer ? { x: home.tx, z: home.tz } : pos);
const navState = {
  x: 0,
  z: 0,
  get mission() {
    return realm ? realmObjective() : eventObjective() || jobObjective() || nightObjective() || missionObjective();
  },
  // no following roads up in the mountains, or in a plane, a boat or a parachute
  get straight() {
    return (
      realm ||
      !!chute ||
      (!!vehicle && (vehicle.kind === "plane" || vehicle.kind === "boat" || vehicle.kind === "dragon" || vehicle.kind === "broom" || vehicle.kind === "train"))
    );
  },
};
let navRealm = false;
function updateNav(dt) {
  if (navRealm !== realm) {
    // (the city and the mountains are far apart: start again)
    navRealm = realm;
    setDestination(null);
  }
  const going = ownDestination(),
    p = mapSpot();
  navState.x = p.x;
  navState.z = p.z;
  const what = updateNavigation(dt, navState);
  if (what && going) {
    const small = document.createElement("small");
    small.textContent =
      what === "arrived" ? going.label : `${going.label} has gone`;
    toast(
      (what === "arrived" ? "YOU'VE ARRIVED" : "DIRECTIONS STOPPED") +
        small.outerHTML,
      2600,
    );
  }
}
// Where a place in the world is on the screen (null: behind you).
const _navP = new V3();
function navProject(x, z) {
  _navP.set(x, terrainH(x, z) + 6, z);
  const w = engine.getRenderWidth(),
    h = engine.getRenderHeight(),
    s = V3.Project(
      _navP,
      BABYLON.Matrix.IdentityReadOnly,
      scene.getTransformMatrix(),
      camera.viewport.toGlobal(w, h),
    );
  if (s.z < 0 || s.z > 1) return null;
  return [
    clamp((s.x * canvas.clientWidth) / w, 60, canvas.clientWidth - 60),
    clamp((s.y * canvas.clientHeight) / h, 70, canvas.clientHeight - 20),
  ];
}
const navHud = { hidden: false, x: 0, z: 0, yaw: 0, project: navProject };
function showNav() {
  // (no route card out in the Stormholm Isles: it cluttered the screen there)
  navHud.hidden =
    bigMapOpen || !!home || homeBusy || playerDead || inConversation() || realm === "isle";
  navHud.x = pos.x;
  navHud.z = pos.z;
  navHud.yaw = yaw;
  updateNavHud(navHud);
}

// ---------------------------------------------------------------- full map (M)
// (bigmap.js; M or Esc closes it)
let bigMapOpen = false,
  bigTimer = 0;
const MAP_LABELS = [
  { x: 300, z: 60, t: "Midtown" },
  { x: PARIS.x, z: PARIS.z + 160, t: "Saint-Clair" },
  { x: 1000, z: 120, t: "London" },
  { x: KTM_CORE.x, z: KTM.z1 - 70, t: "Kathmandu" },
  { x: SWAY.x, z: SWAY.z - 130, t: "Swayambhu" },
  { x: -1215, z: 340, t: "Airport" },
  { x: -330, z: 500, t: "The bay", water: true },
  { x: -860, z: 1000, t: "Open sea", water: true },
  { x: 1470, z: -260, t: "The Thames", water: true },
];
// What that part of the world is called.
const AREA = {
  city: "Midtown",
  paris: "Saint-Clair",
  london: "London",
  river: "The Thames",
  kathmandu: "Kathmandu",
  swayambhu: "Swayambhu",
  airport: "Airport",
};
function areaName(x, z) {
  if (seaAt(x, z)) return "At sea";
  const name = AREA[districtAt(x, z)];
  if (name) return name;
  // (the shores in between: the nearest district)
  let best = null;
  for (const l of MAP_LABELS)
    if (
      !l.water &&
      (!best ||
        Math.hypot(l.x - x, l.z - z) < Math.hypot(best.x - x, best.z - z))
    )
      best = l;
  return `Near ${best.t}`;
}
// Everywhere worth finding that doesn't move.
const MAP_PLACES = [
  ["palace", "temple", landmarks.ktmDurbar, "Palace Square", "Kathmandu"],
  ["stupa", "temple", SWAY, "Great stupa", "On top of Swayambhu hill"],
  [
    "pass",
    "mountain",
    WORLD_GATE,
    "Himalaya pass",
    "Walk or fly north to Everest",
  ],
  ["clock", "clock", landmarks.clockTower, "Clock tower", "London"],
  ["wheel", "wheel", landmarks.wheel, "Big wheel", "London"],
  ["broadway", "flag", landmarks.times, "Broadway plaza", "Midtown"],
  ["plaza", "flag", landmarks.parisPlaza, "Saint-Clair plaza", "Saint-Clair"],
  ["start", "flag", START, "Midtown roundabout", "Where you start"],
  ["bay", "flag", BAY_VIEW, "Bay viewpoint", "Saint-Clair's north shore, by the garage"],
]
  .filter((p) => p[2])
  .map(([key, icon, at, name, desc]) => ({
    key,
    cat: "place",
    icon,
    x: at.x,
    z: at.z,
    name,
    desc,
  }));
MAP_PLACES.push({
  key: "garage",
  cat: "place",
  icon: "car",
  x: GARAGE.door.x,
  z: GARAGE.door.z,
  name: "The garage",
  desc: "The Nightjar and the Wraith: armed, and always here",
});
MAP_PLACES.push({
  key: "airport",
  cat: "travel",
  icon: "plane",
  x: AIRPORT_RESPAWN.x,
  z: AIRPORT_RESPAWN.z,
  name: "Airport",
  desc: "Walk up to a plane and press E",
});
// London's Sea Line station (the train to the castle)
for (const st of trainMapData(false))
  MAP_PLACES.push({ key: "seaLine", cat: "travel", icon: "train", x: st.x, z: st.z, name: st.name, desc: st.desc });
// (two moorings to a jetty: the marker goes between them)
for (let i = 0; i + 1 < MOORINGS.length; i += 2) {
  const x = (MOORINGS[i].x + MOORINGS[i + 1].x) / 2,
    z = (MOORINGS[i].z + MOORINGS[i + 1].z) / 2;
  const near = [
    [PARIS, "Saint-Clair jetty"],
    [KTM_CORE, "Kathmandu jetty"],
    [{ x: 0, z: 300 }, "Midtown jetty"],
  ].sort(
    (a, b) =>
      Math.hypot(a[0].x - x, a[0].z - z) - Math.hypot(b[0].x - x, b[0].z - z),
  )[0][1];
  MAP_PLACES.push({
    key: "jetty" + i,
    cat: "travel",
    icon: "boat",
    x,
    z,
    name: near,
    desc: "Motorboats",
  });
}
if (rings[1].door)
  MAP_PLACES.push({ key: "pit", cat: "building", icon: "glove", x: rings[1].door.x, z: rings[1].door.z, name: "Cellar Nine", desc: "Illegal fights · no rules · bet on yourself" });
if (rings[0].door)
  MAP_PLACES.push({ key: "boxing", cat: "building", icon: "glove", x: rings[0].door.x, z: rings[0].door.z, name: "Iron Corner Boxing Club", desc: "Fight your way up the ladder · cash purses · always open" });
// Scarlet Row: the street, and each of its doors (they open at night)
{
  const vs = scarletVenues();
  if (vs.length) {
    const ax = vs.reduce((t, v) => t + v.door.x, 0) / vs.length,
      az = vs.reduce((t, v) => t + v.door.z, 0) / vs.length;
    MAP_PLACES.push({ key: "scarlet", cat: "place", icon: "note", x: ax, z: az, name: "Scarlet Row", desc: "Clubs and bars · open at night" });
    vs.forEach((v, i) =>
      MAP_PLACES.push({ key: "scarlet" + i, cat: "building", icon: "note", x: v.door.x, z: v.door.z, name: v.name, desc: `${v.what[0].toUpperCase() + v.what.slice(1)} · Scarlet Row · open at night` }),
    );
  }
}
enterables.forEach((e, i) => {
  const [x, z] = xfp(e.xf, 0, e.minZ);
  MAP_PLACES.push({
    key: "building" + i,
    cat: "building",
    icon: "building",
    x,
    z,
    name: e.name,
    desc: areaName(x, z),
  });
});
initBigMap({
  city: cityMap,
  labels: MAP_LABELS,
  places: MAP_PLACES,
  homes: homes.map((h) => ({ x: h.tx, z: h.tz })),
  people: () =>
    characterMarkers().map((m) => ({
      key: "person " + m.id,
      x: m.x,
      z: m.z,
      name: m.label,
    })),
  mission: () => navState.mission,
  him: () => (realm ? himMap : null),
  climbers: () => (realm === "him" ? climberSpots() : []),
  here: () => {
    const p = mapSpot();
    return { x: p.x, z: p.z, heading: vehicle ? vehicle.heading : facing };
  },
  straight: () => navState.straight,
  area: areaName,
  rails: () => (realm === "him" ? [] : trainMapData(realm).map((l) => l.track)),
  changed: () => updateNav(0),
  close: () => toggleBigMap(false),
});
function toggleBigMap(force) {
  bigMapOpen = force ?? !bigMapOpen;
  setMissionUIHidden(bigMapOpen); // the mission card / waypoint shouldn't sit over the map
  if (!bigMapOpen) {
    closeBigMap();
    return;
  }
  for (const k in keys) keys[k] = false;
  firing = false;
  aiming = false;
  webHeld = false;
  zipHeld = false;
  if (locked()) document.exitPointerLock();
  openBigMap();
}

// ---------------------------------------------------------------- start + debug params
// ?night=1  ?time=<hours>  ?ride=car|bike  ?b=<enterable>&f=<floor>  ?jump=1  ?at=x,z,yaw  ?pitch= ?dist=
window.__city = {
  env: envState,
  boxing: boxTest,
  pit: pitTest,
  plaza: landmarks.times,
  pos,
  enterables,
  roofs,
  vehicles,
  traffic,
  peds,
  setTime,
  fire,
  edges,
  shadowState,
  cycleShadows,
  cyclePost,
  grade: gradeState,
  postState,
  // (for tests: the guns)
  pickGun,
  trigger: (fire, aim) => ((firing = fire), (aiming = aim)),
  hurt: hurtPlayer,
  police: policeTest,
  wanted,
  crime,
  get gunState() {
    return { gunId, ammo: ammo[gunId], reloadT, ads, yaw, pitch, spread: aimSpread(), fp: fpWas, fov: camera.fov, marked: volley.kind };
  },
  get vehicle() {
    return vehicle; // (what you're riding: for tests)
  },
  fireState, // (for tests: what's burning)
  breathOn,
  dragonJump: (to) => setRealm(to),
  // (for tests: wall climbing)
  keys,
  setWeapon,
  look: (y) => (yaw = y),
  ride: (v) => enterVehicle(v),
  get wallClimb() {
    return wallClimb;
  },
  get onGround() {
    return onGround;
  },
  // (for tests: diving)
  get diving() {
    return diving;
  },
  get breath() {
    return breath;
  },
  setPitch: (p) => (pitch = p),
  setBreath: (b) => (breath = b),
  get hp() {
    return playerHP;
  },
  // (for tests: the sewers — down one at a point along a route, s m from its
  // start, u to the right; or by the manhole at a route's start / end)
  sewers: sewerDebug,
  sewerAt: (id, s, u = 0) => {
    const p = sewerPoint(id, s, u);
    if (!p) return null;
    if (!home) sewerSwitch(true);
    pos.set(p.x, p.y + 0.05, p.z);
    yaw = facing = p.h;
    camera.position.set(pos.x, pos.y + 1.8, pos.z);
    updateCamera(1);
    return p;
  },
  manholes: () => sewerShafts.map((sh) => ({ route: sh.route.id, town: sh.name, x: sh.x, z: sh.z, top: sh.top, y: sh.y })),
  sewerChamberAt: (i) => {
    const c = sewerChamber(i);
    if (!c) return null;
    if (!home) sewerSwitch(true);
    pos.set(c.x + 1.5, c.y + 0.05, c.z + 1.5);
    camera.position.set(pos.x, pos.y + 1.8, pos.z);
    updateCamera(1);
    return c;
  },
  get pitch() {
    return pitch;
  },
};
yaw = START.yaw; // (facing the column and Broadway)
{
  const q = new URLSearchParams(location.search);
  const bi = q.get("b");
  if (bi !== null && enterables[+bi]) {
    const e = enterables[+bi];
    const fl = Math.min(e.F, +(q.get("f") || 0));
    const [x, z] = xfp(e.xf, e.minX + 4.5, e.maxZ - 7.2);
    pos.set(x, fl * e.fh, z);
    yaw = e.xf.yaw + Math.PI * 0.25;
  }
  if (q.get("jump")) {
    const r = roofs
      .filter((rf) => !rf.landing && rf.top > 20)
      .sort(
        (a, b) =>
          Math.hypot(a.xf.cx - START.x, a.xf.cz - START.z) -
          Math.hypot(b.xf.cx - START.x, b.xf.cz - START.z),
      )[0];
    const [x, z] = xfp(r.xf, 0, -r.hd - 1.5);
    pos.set(x, terrainH(x, z), z);
    yaw = r.xf.yaw;
  }
  if (q.get("at")) {
    const [x, z, y2] = q.get("at").split(",").map(Number);
    pos.set(x, terrainH(x, z), z);
    if (!isNaN(y2)) yaw = y2;
  }
  // ?m=<mission>.<stage>: start where that part of the story begins
  const js = missionJumpSpot();
  if (js) {
    pos.set(js.x, terrainH(js.x, js.z), js.z);
    if (js.yaw !== undefined) yaw = js.yaw;
  }
  if (q.get("pitch") !== null) pitch = +q.get("pitch");
  if (q.get("dist") !== null) camDist = +q.get("dist");
  facing = yaw;
  if (q.get("night")) tod = 22;
  if (q.get("time") !== null) tod = +q.get("time");
  // back from changing the graphics (F7): where you were, at the same hour
  const back = window.__gfxBack;
  if (back && back.world === "city") {
    tod = back.tod;
    goBack(back);
  }
  applyTimeOfDay();
  const ride = q.get("ride");
  if (ride === "car" || ride === "bike") {
    const v = vehicles.find((x) => x.kind === ride);
    pos.copyFrom(v.mesh.position);
    enterVehicle(v);
    if (q.get("speed")) v.speed = +q.get("speed");
  }
}
camera.position.set(
  pos.x - Math.sin(yaw) * 6,
  pos.y + 2.5,
  pos.z - Math.cos(yaw) * 6,
);

// Changing the graphics (F7, loading.js) loads the page again: what it needs to
// put you back. Indoors, it's the spot outside the door; in a vehicle, the
// nearest street (the car itself is back where it's kept).
const outAt = new V3().copyFrom(pos); // (where you last stood outdoors: kept by the loop)
window.__gfxPlace = () => ({
  world: realm || "city", x: outAt.x, y: outAt.y, z: outAt.z, yaw, tod, ride: !!vehicle,
});
function goBack(b) {
  if (![b.x, b.y, b.z, b.yaw].every(Number.isFinite)) return;
  let { x, y, z } = b;
  if (b.ride && b.world === "city") {
    let best = null, bd = Infinity;
    for (const n of nodes) {
      const d = Math.hypot(n.x - x, n.z - z);
      if (d < bd) [best, bd] = [n, d];
    }
    if (!best) return;
    ({ x, z } = best);
    y = terrainH(x, z);
  } else if (b.ride) {
    y = terrainH(x, z);
    if (y < 0.5) return; // (out at sea: the village, then)
  }
  pos.set(x, Math.max(y, terrainH(x, z)) + 0.05, z);
  yaw = facing = b.yaw;
}

// ---------------------------------------------------------------- homes
// Fade to black, build (or tear down) the interior, swap which layer the
// camera draws, move the player, fade back in.
const fadeEl = document.getElementById("fade");
for (const m of player.getChildMeshes(false)) m.layerMask = BOTH_MASK;
blob.layerMask = BOTH_MASK;
function homeTransition(entering, h) {
  homeBusy = true;
  sfx.door();
  for (const k in keys) keys[k] = false;
  firing = false;
  aiming = false;
  fadeEl.classList.add("on");
  setTimeout(() => {
    const at = entering ? enterHome(h) : leaveHome();
    home = entering ? h : null;
    camera.layerMask = entering ? INSIDE_MASK : WORLD_MASK;
    pos.set(at.x, at.y, at.z);
    vy = 0;
    onGround = true;
    airVel.x = airVel.z = 0;
    yaw = facing = at.yaw;
    camera.position.set(pos.x, pos.y + 1.8, pos.z);
    updateCamera(1); // snap the camera behind the player, inside the walls
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        fadeEl.classList.remove("on");
        homeBusy = false;
      }),
    );
  }, 380);
}

// Scarlet Row's clubs (clubs.js): the same fade as the homes; `home` is the
// club while you're in (so the city sleeps), and its own light comes on
function clubTransition(entering, v) {
  if (homeBusy) return;
  homeBusy = true;
  sfx.door();
  for (const k in keys) keys[k] = false;
  firing = false;
  aiming = false;
  fadeEl.classList.add("on");
  setTimeout(() => {
    let at;
    if (entering) {
      at = enterClub(v);
      home = { club: true, v, label: v.name, tx: v.door.x, tz: v.door.z };
    } else {
      at = scarletExit(home.v);
      leaveClub();
      home = null;
    }
    camera.layerMask = entering ? INSIDE_MASK : WORLD_MASK;
    applyTimeOfDay(); // (the club's light, or the sky's back)
    pos.set(at.x, at.y, at.z);
    vy = 0;
    onGround = true;
    airVel.x = airVel.z = 0;
    yaw = facing = at.yaw;
    camera.position.set(pos.x, pos.y + 1.8, pos.z);
    updateCamera(1);
    if (entering) toast(`${v.name}<small>${v.what}</small>`, 2200);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        fadeEl.classList.remove("on");
        homeBusy = false;
      }),
    );
  }, 380);
}

// The Iron Corner (boxing.js): the same again, open all hours. Fists only.
let boxWeapon = null;
function boxingTransition(entering, ring) {
  if (homeBusy) return;
  homeBusy = true;
  sfx.door();
  for (const k in keys) keys[k] = false;
  firing = false;
  aiming = false;
  fadeEl.classList.add("on");
  setTimeout(() => {
    const at = entering ? enterRing(ring) : leaveRing(), d = entering && ring.door;
    home = entering ? { boxing: true, label: ring.name, tx: d.x, tz: d.z } : null;
    if (entering) {
      boxWeapon = weapon;
      setWeapon("fists");
    } else if (boxWeapon) setWeapon(boxWeapon);
    camera.layerMask = entering ? INSIDE_MASK : WORLD_MASK;
    applyTimeOfDay(); // (the hall's light, or the sky's back)
    boxStep(at.x, at.y, at.z);
    yaw = facing = at.yaw;
    camera.position.set(pos.x, pos.y + 1.8, pos.z);
    updateCamera(1);
    if (entering) toast(ring.hello, 3400);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        fadeEl.classList.remove("on");
        homeBusy = false;
      }),
    );
  }, 380);
}
function boxStep(x, y, z) {
  pos.set(x, y, z);
  vy = 0;
  onGround = true;
  airVel.x = airVel.z = 0;
  player.rotation.x = player.rotation.z = 0;
}
// bright over the ring (the light comes from above), the hall round it dark
// because of its own colours
function boxingLight() {
  hemi.intensity = 1.02;
  hemi.diffuse = new C3(1, 0.96, 0.88);
  hemi.groundColor = new C3(0.3, 0.29, 0.34);
  if (ringAt().dark) {
    // (the cellar: one lamp, and the fires)
    hemi.intensity = 0.95;
    hemi.diffuse = new C3(1, 0.86, 0.66);
    hemi.groundColor = new C3(0.34, 0.2, 0.17);
  }
  sun.intensity = 0.04;
  glow.isEnabled = false; // (it shows through people: the neon's haze is painted on)
}
// In a bout boxing.js says where you are; here you're put there, and the legs
// told which way they're stepping.
function ringPlayer(dt) {
  const p = boxPlayer(dt);
  if (!p) {
    moveAmt = 0;
    return; // (the card's up: you wait where you stand)
  }
  const v = p.still ? 0 : Math.hypot(p.vx, p.vz), go = v > 0.25;
  pos.set(p.x, p.y, p.z);
  facing = p.h;
  vy = 0;
  onGround = true;
  airT = landT = 0;
  visY = p.y;
  visOff = null;
  if (go) {
    const sn = Math.sin(facing), cs = Math.cos(facing);
    stepF = (p.vx * sn + p.vz * cs) / v;
    stepR = (p.vx * cs - p.vz * sn) / v;
  }
  stepSlow = true;
  moveAmt += ((go ? 0.6 : 0) - moveAmt) * Math.min(1, dt * 12);
  walkPhase += dt * 2.6 * v;
  player.position.set(p.x, p.y, p.z);
  player.rotation.set(p.lean, facing, p.roll);
  blob.setEnabled(true);
  blob.position.set(p.x, (p.ground ?? p.y) + 0.02, p.z);
  blob.scaling.set(1, 1, 1);
}

// ---------------------------------------------------------------- the sewers
// Down a manhole (sewers.js), the sewer runs like a home: `home` is SEWER (so
// the city sleeps, the police lose you, the street goes quiet, the camera
// stays close), but it's where it is in the world — nothing is shifted for the
// draw. There's no map down here (the minimap hides, M won't open it): it's a
// maze. Only what's on SEWER_MASK is drawn, in the sewer's own light.
const SEWER = { sewer: true, label: "Sewer", tx: 0, tz: 0 };
function sewerSwitch(on) {
  home = on ? SEWER : null;
  camera.layerMask = on ? SEWER_MASK : WORLD_MASK;
  setSewerShown(on);
  applyTimeOfDay(); // (the sewer's light, or the sky's back)
}
// down the shaft at manhole sh (entering), or up its ladder
function sewerTransition(entering, sh) {
  if (homeBusy) return;
  homeBusy = true;
  sfx.door();
  for (const k in keys) keys[k] = false;
  firing = false;
  aiming = false;
  fadeEl.classList.add("on");
  setTimeout(() => {
    sewerSwitch(entering);
    const at = entering ? sh.bot : sh.out;
    pos.set(at.x, at.y + 0.02, at.z);
    vy = 0;
    onGround = true;
    airVel.x = airVel.z = 0;
    yaw = facing = sh.yaw;
    camera.position.set(pos.x, pos.y + 1.8, pos.z);
    updateCamera(1);
    if (entering)
      toast(`${sh.name.toUpperCase()}<small>No map down here — it's a maze · <kbd>E</kbd> at a ladder to climb out</small>`, 3400);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        fadeEl.classList.remove("on");
        homeBusy = false;
      }),
    );
  }, 420);
}
// the light down here: the lamps' warm glow on you, the dark beyond them
const SEWER_DARK = new C3(0.012, 0.01, 0.008);
function sewerLight() {
  hemi.intensity = 0.46;
  hemi.diffuse = new C3(1, 0.8, 0.56);
  hemi.groundColor = new C3(0.2, 0.15, 0.1);
  sun.intensity = 0.03;
  scene.fogColor = SEWER_DARK.clone();
  scene.fogStart = 5;
  scene.fogEnd = 44;
  scene.clearColor = new BABYLON.Color4(SEWER_DARK.r, SEWER_DARK.g, SEWER_DARK.b, 1);
  glow.isEnabled = true;
  glow.intensity = 0.55;
}
function sewerLoc() {
  const w = sewerHere(pos.x, pos.z, pos.y);
  if (!w) return "The sewers";
  return `${w.name} · ${w.depth} m ${w.sea ? "under the sea" : "down"}`;
}

// ---------------------------------------------------------------- Hogwarts Academy
// The academy's rooms (academy/) run on the homes' indoor path: while you're
// in one, `home` is ACADEMY (so the city sleeps, the camera stays close, the
// minimap hides), and E and the HUD prompt go to academy.interact / prompt.
// In from the address bar (?academy, or ?academy=<room id>; ?academyReset
// clears its saved state) or the console (academy.enter("archive")).
const ACADEMY = { academy: true, label: "Hogwarts Academy", tx: 0, tz: 0 };
const ACADEMY_DOOR = { x: ISLE.x + CASTLE.u + GHF.x, z: ISLE.z + CASTLE.v + GHF.y, c: Math.cos(GHF.ang), s: Math.sin(GHF.ang) };
let academyDoorPrev = null;
// in front of the great doors: on the carpet from the courtyard to them
function nearAcademyDoors() {
  if (realm !== "isle" || home || vehicle || Math.abs(pos.y - CASTLE.H) > 3) return false;
  const dx = pos.x - ACADEMY_DOOR.x,
    dz = pos.z - ACADEMY_DOOR.z;
  const a = dx * ACADEMY_DOOR.c + dz * ACADEMY_DOOR.s,
    b = -dx * ACADEMY_DOOR.s + dz * ACADEMY_DOOR.c;
  return a > 38 && a < 62 && Math.abs(b) < 6;
}
function academyDoorCrossing(x, z) {
  if (realm !== "isle" || x === undefined) { academyDoorPrev = null; return null; }
  const dx = x - ACADEMY_DOOR.x, dz = z - ACADEMY_DOOR.z;
  const a = dx * ACADEMY_DOOR.c + dz * ACADEMY_DOOR.s;
  const b = -dx * ACADEMY_DOOR.s + dz * ACADEMY_DOOR.c;
  const prev = academyDoorPrev;
  academyDoorPrev = { a, b, x: pos.x, y: pos.y, z: pos.z, yaw: facing };
  if (!prev || prev.a <= 38 || a > 38 || a >= prev.a) return null;
  const t = (38 - prev.a) / (a - prev.a);
  const atB = prev.b + (b - prev.b) * t;
  return Math.abs(atB) <= 2.3 && Math.abs(pos.y - CASTLE.H) < 5 ? prev : null;
}
academy.init({
  fade: (on) => fadeEl.classList.toggle("on", on),
  setBusy(on) {
    homeBusy = on;
    if (!on) return;
    sfx.door();
    for (const k in keys) keys[k] = false;
    firing = false;
    aiming = false;
  },
  place(x, y, z, a) {
    pos.set(x, y, z);
    vy = 0;
    onGround = true;
    airVel.x = airVel.z = 0;
    yaw = facing = a;
    camera.position.set(pos.x, pos.y + 1.8, pos.z);
    updateCamera(1);
  },
  setInside(on, room) {
    if (on && home !== ACADEMY) {
      ACADEMY.tx = pos.x; // (the map shows where you went in)
      ACADEMY.tz = pos.z;
    }
    ACADEMY.label = room ? room.name : "Hogwarts Academy";
    home = on ? ACADEMY : null;
    camera.layerMask = on ? INSIDE_MASK : WORLD_MASK;
  },
  toast,
  ask: academyAsk,
  sfx: { ...sfx },
  player: () => ({ x: pos.x, y: pos.y, z: pos.z, yaw: facing }),
  // out through the great doors: in front of the castle's entrance, facing
  // out toward the viaduct courtyard, whichever way you came in (from the
  // city, by ?academy, the isles are loaded first)
  async outside() {
    const a = 40.5, // (along the hall: the doors are at 38, the courtyard's range at 42)
      x = ACADEMY_DOOR.x + a * ACADEMY_DOOR.c,
      z = ACADEMY_DOOR.z + a * ACADEMY_DOOR.s,
      yawOut = Math.atan2(ACADEMY_DOOR.c, ACADEMY_DOOR.s);
    const put = () => {
      pos.set(x, supportHeight(x, z, CASTLE.H + 1), z);
      lastPos.copyFrom(pos);
      vy = 0;
      onGround = true;
      airVel.x = airVel.z = 0;
      pushX = pushZ = 0;
      yaw = facing = yawOut;
      pitch = 0.1;
      camera.minZ = 0.2;
      camera.position.set(pos.x - Math.sin(yaw) * 5, pos.y + 2.5, pos.z - Math.cos(yaw) * 5);
      updateCamera(1);
    };
    if (realm === "isle") return put();
    await realmJump("isle", "out through the great doors", put);
  },
});
window.academy = academy;
{
  const q = new URLSearchParams(location.search);
  if (q.get("academyReset") !== null) academy.reset();
  if (q.get("academy") !== null && !vehicle) academy.enter(q.get("academy") || undefined);
}

// ---------------------------------------------------------------- the Himalayas
// Up the pass (or down the trail home): fade out, a loading screen (the range is built the first
// time — a few seconds), switch it on, move you to base camp, give the
// shaders a moment to compile, fade in. Back: the reverse, and the range is
// switched off again. While you're up there the city's systems sleep.
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// While you're up in the range the city is switched off, not just out of
// sight: otherwise the renderer still frustum-tests every one of its meshes
// (the static scenery, ~600 people of ~7 parts each, the traffic) every frame.
// Only what this switches off is switched back on when you come down.
let citySlept = null;
// (box: the world you're going to — the Himalayas' by default, or the isles')
function sleepCity(on, box = HIM) {
  if (!on) {
    if (citySlept) for (const n of citySlept) n.setEnabled(true);
    citySlept = null;
    return;
  }
  if (citySlept) return;
  citySlept = [];
  const off = (n) => {
    if (n && n.isEnabled(false)) {
      n.setEnabled(false);
      citySlept.push(n);
    }
  };
  for (const p of peds) off(p.root);
  for (const t of traffic) off(t.mesh);
  off(scene.getTransformNodeByName("lonWheel")); // (London's big wheel turns, so it isn't frozen)
  // static scenery (frozen in place) that lies wholly outside the range's box;
  // never a template other meshes are instanced from (yetis etc. share some)
  const x0 = box.x - box.ext,
    x1 = box.x + box.ext,
    z0 = box.z - box.ext,
    z1 = box.z + box.ext;
  const hr = himalayaRoot(),
    ir = islesRoot();
  for (const m of scene.meshes) {
    if (
      !m.isWorldMatrixFrozen ||
      m.infiniteDistance ||
      (m.instances && m.instances.length)
    )
      continue;
    if (hr && m.isDescendantOf(hr)) continue;
    if (ir && m.isDescendantOf(ir)) continue; // (the other worlds switch themselves off)
    const b = m.getBoundingInfo().boundingBox,
      lo = b.minimumWorld,
      hi = b.maximumWorld;
    if (hi.x > x0 && lo.x < x1 && hi.z > z0 && lo.z < z1) continue;
    off(m);
  }
}
// Switch which world is on: false (the city), "him" or "isle". Turns the one
// you're leaving off and the new one on, puts the city to sleep (or wakes
// it), and swaps the map. → where the Himalayas put you (entering or
// leaving them on foot), else null.
function setRealm(to) {
  if (bigMapOpen) toggleBigMap(false);
  let at = null;
  if (realm === "him") at = leaveHimalaya();
  else if (realm === "isle") leaveIsles();
  if (to === "him") at = enterHimalaya();
  else if (to === "isle") enterIsles();
  sleepCity(false);
  if (to) sleepCity(true, to === "isle" ? ISLE : HIM);
  realm = to;
  dragonRealm(to); // (it comes along if you're on it)
  REALM.on = !!to;
  REALM.w = to;
  himMap = to === "him" ? himMapData() : to === "isle" ? isleMapData() : null;
  toMap = to ? himMap.toMap : toMapCity;
  mapImg = to ? himMap.canvas : baked;
  // out there it's huge: see further (and the near plane a touch further
  // out, for depth precision over those distances)
  camera.maxZ = to ? 9000 : RICH ? 6500 : 3200;
  return at;
}
// Every jump between worlds goes through here: fade to black, the loading
// screen ("THE HIMALAYAS · LOADING …"), the world built if this is the first
// time you go there (only the world you start in is built at startup), the
// switch, `place` to move you (or your boat / plane) across, a wait while
// its shaders compile and the first frames settle, then fade back in. The
// screen stays up through all the heavy work, so none of it shows as lag.
// → false if the world couldn't be built (you stay where you were).
const REALM_NAMES = { him: "THE HIMALAYAS", isle: "THE STORMHOLM ISLES", city: "THE CITY" };
// cover: something to show instead of the fade and the loading screen
// ({ show(), hide() } — the train's passage over the sea, seaPassage.js)
async function realmJump(to, sub, place, cover = null) {
  homeBusy = true;
  for (const k in keys) keys[k] = false;
  firing = false;
  aiming = false;
  if (cover) await cover.show();
  else {
    fadeEl.classList.add("on");
    await wait(380);
    showRealmLoading(REALM_NAMES[to || "city"], "LOADING · " + sub, to || "city");
  }
  await wait(60);
  const build = to === "him" ? !himalayaBuilt() : to === "isle" ? !islesBuilt() : false;
  if (build) {
    holdMaterials(); // (see engine.js: material set-up is much faster with this held)
    try {
      if (to === "him") await buildHimalaya((p, label) => setRealmProgress(p * 0.8, label));
      else await buildIsles((p, label) => setRealmProgress(p * 0.8, label));
      releaseMaterials();
    } catch (e) {
      releaseMaterials();
      console.error(`${to}: build failed`, e);
      if (cover) await cover.hide();
      else {
        hideRealmLoading();
        fadeEl.classList.remove("on");
      }
      homeBusy = false;
      toast("THE WAY IS CLOSED<small>That world couldn't be built — see the console</small>", 4000);
      return false;
    }
  } else setRealmProgress(0.3, "");
  await wait(30);
  const at = setRealm(to);
  if (place) place(at);
  applyTimeOfDay();
  updateCamera(1);
  // let everything there compile before showing it
  const t0 = performance.now(),
    k0 = build ? 0.8 : 0.3,
    cap = build ? 9000 : 5000;
  while (!scene.isReady() && performance.now() - t0 < cap) {
    setRealmProgress(k0 + (0.95 - k0) * Math.min(1, (performance.now() - t0) / cap), "Almost there");
    await wait(120);
  }
  setRealmProgress(1, "");
  // a few real frames behind the screen (the first ones after a switch are the slow ones)
  for (let i = 0; i < 4; i++) await new Promise((r) => requestAnimationFrame(r));
  if (cover) await cover.hide();
  else {
    hideRealmLoading();
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    fadeEl.classList.remove("on");
  }
  homeBusy = false;
  return true;
}
// Up the pass / down the trail (himPassMist thickens the cloud as you climb
// to the crossing; then the loading screen).
async function himalayaTransition(entering) {
  if (homeBusy) return;
  // riding something: you step off and it stays where it is (at the top of
  // the pass, or by the trail home) for when you come back
  if (vehicle) exitVehicle();
  if (swing) endSwing(false);
  zip = null;
  const ok = await realmJump(entering ? "him" : false, entering ? "up over the pass" : "down from the mountains", (at) => {
    camera.minZ = entering ? 0.2 : 0.12;
    pos.set(at.x, terrainH(at.x, at.z) + 0.05, at.z);
    lastPos.copyFrom(pos);
    vy = 0;
    onGround = true;
    airVel.x = airVel.z = 0;
    pushX = pushZ = 0;
    yaw = facing = at.yaw;
    camera.position.set(pos.x - Math.sin(yaw) * 5, pos.y + 2.5, pos.z - Math.cos(yaw) * 5);
  });
  if (!ok) return;
  if (entering)
    toast(
      "THE HIMALAYAS<small>Base camp is safe — beyond it, yetis and snow leopards hunt. The trail south of camp takes you home.</small>",
      4200,
    );
  else toast("HOMEWARD<small>Down off the pass — Swayambhu's hill and the city ahead</small>", 3500);
}

// ---------------------------------------------------------------- the Stormholm Isles
// A bank of sea mist rings the city's seas ~650 m off its west, south and
// east coasts (realm.js MIST; north is the pass to the Himalayas). Sail or
// fly into it and you come out of it into the isles (isles.js), off their
// matching coast: east out of the city brings you in off their west coast
// (Ravensvik's), west out of it off their east coast, south out of it down
// onto their north coast. Their banks (isleGen.js GATE) follow the coasts a
// few hundred metres out, so the islands are close ahead; out through any
// of them takes you back. You're carried across under the thickest of the
// white — the first time behind a loading screen while the isles are
// raised — and the town is put to sleep while you're out there. On foot (or
// swimming) you can't cross: it's a boat or a plane.
let isleBusy = false,
  isleMist = 0,
  mistShown = -1;
const MIST_CROSS = 90; // (how far into the bank you go before you're carried through)
setThunderHandler((dist, ang) => {
  if (realm !== "isle") return;
  sfx.explosion(clamp(dist / 14, 70, 245), 0.55, Math.sin(ang - yaw));
  shake = Math.max(shake, dist < 1500 ? 0.12 : 0.05);
});
// how far past each bank of mist you are (negative: short of it) — in the
// city: e / w / s; out in the isles: w / e / n
function mistPast(x, z) {
  if (realm === "isle") return gatePast(x - ISLE.x, z - ISLE.z);
  return { e: x - MIST.e, w: z < MIST.n ? MIST.w - x : -1e9, s: MIST.s - z };
}
// Where you come out: the city's coasts are squeezed onto the stretches of
// the isles' coasts nearest their villages (and the other way back).
const ISLE_V = (z) => clamp(-1750 + (z - 640) * 0.3, -2600, -1200), // city z → isle v (west / east banks)
  CITY_Z = (v) => clamp(640 + (v + 1750) / 0.3, MIST.s + 300, MIST.n - 60),
  ISLE_U = (x) => clamp(250 + x * 0.3, -900, 1200), // city x → isle u (north bank: the Myrkfjord's mouth)
  CITY_X = (u) => clamp((u - 250) / 0.3, MIST.w + 300, MIST.e - 300);
// Carry the boat or plane you're in (and you, and the camera) through the
// mist: from `s` metres past the bank on `side` to as far short of the
// matching bank on the other side, so the white is just as thick there.
function throughMist(entering, side, s) {
  const v = vehicle,
    p = v.mesh.position;
  let x, z;
  if (entering) {
    if (side === "s") {
      const u = ISLE_U(p.x);
      x = ISLE.x + u;
      z = ISLE.z + gateLine("n", u) - s;
    } else {
      const iv = ISLE_V(p.z);
      x = ISLE.x + (side === "e" ? gateLine("w", iv) + s : gateLine("e", iv) - s);
      z = ISLE.z + iv;
    }
  } else if (side === "n") {
    x = CITY_X(p.x - ISLE.x);
    z = MIST.s + s;
  } else {
    x = side === "w" ? MIST.e - s : MIST.w + s;
    z = CITY_Z(p.z - ISLE.z);
  }
  // a plane comes out high enough to clear whatever's ahead
  let dy = 0;
  if ((v.kind === "plane" && !v.onGround) || v.kind === "dragon") {
    const h = v.heading,
      r = entering ? "isle" : false;
    let top = -1e9;
    for (let d = 0; d <= 1500; d += 100)
      for (const sd of [-150, 0, 150])
        top = Math.max(top, planeGround(x + Math.sin(h) * d + Math.cos(h) * sd, z + Math.cos(h) * d - Math.sin(h) * sd, r).y);
    dy = Math.max(0, top + 60 - p.y);
  }
  const dx = x - p.x,
    dz = z - p.z;
  for (const q of [p, pos, lastPos, camera.position, camBase, camTarget]) {
    q.x += dx;
    q.y += dy;
    q.z += dz;
  }
  if (v.kind === "dragon") v.info = shiftDragon(dx, dy, dz);
}
function updateIsleCrossing(cloudK) {
  // the mist: how deep in it you are (and inside a cloud bank, out in the isles)
  // — and the cloud on the pass to the Himalayas, whichever end of it you're at
  const passMist =
    home || realm === "isle" || (vehicle && (vehicle.kind === "plane" || vehicle.kind === "dragon"))
      ? 0
      : himPassMist(pos.x, pos.z, realm === "him");
  const crossing = !!vehicle && (vehicle.kind === "boat" || vehicle.kind === "plane" || vehicle.kind === "dragon");
  const onTrainNow = !!vehicle && vehicle.kind === "train";
  const past = (crossing || onTrainNow) && !home && realm !== "him" ? mistPast(pos.x, pos.z) : null;
  let side = null,
    sMax = -1e9;
  isleMist = 0;
  if (past)
    for (const k in past) {
      isleMist = Math.max(isleMist, 1 - smooth(50, 300, Math.abs(past[k])));
      if (past[k] > sMax) {
        sMax = past[k];
        side = k;
      }
    }
  if (!planeRealmBusy) {
    const k = Math.round(Math.max(isleMist * 0.93, cloudK * 0.88, passMist * 0.97) * 50) / 50;
    if (k !== mistShown) {
      mistShown = k;
      // (the colour of the haze: dark at night, gold at sunset)
      const f = scene.fogColor;
      cloudEl.style.background = `rgb(${Math.round(Math.min(1, f.r * 1.08 + 0.06) * 255)},${Math.round(Math.min(1, f.g * 1.08 + 0.06) * 255)},${Math.round(Math.min(1, f.b * 1.08 + 0.07) * 255)})`;
      cloudEl.style.opacity = String(k);
    }
  }
  if (isleBusy || planeRealmBusy || homeBusy || playerDead || home || !past || onTrainNow) return;
  if (sMax > MIST_CROSS) isleSwitch(!realm, side);
}
async function isleSwitch(entering, side) {
  isleBusy = true;
  // how far into the bank you are (now: once the worlds have switched,
  // mistPast would measure from the other side; you're held still meanwhile)
  const deep = mistPast(pos.x, pos.z)[side];
  const ok = await realmJump(entering ? "isle" : false, entering ? "through the sea mist" : "out of the mist, homeward", () => {
    // (still in the boat or plane, and still in the mist: through it)
    if (vehicle && (vehicle.kind === "boat" || vehicle.kind === "plane" || vehicle.kind === "dragon"))
      throughMist(entering, side, clamp(deep, MIST_CROSS, 250)); // (capped: a long frame mustn't throw you far out of it)
  });
  if (!ok) {
    isleBusy = false;
    return;
  }
  toast(
    entering
      ? `THE STORMHOLM ISLES<small>${
          side === "e"
            ? "Ravensvik's harbour is dead ahead on Eldholm's west coast, past the Giant's Gate"
            : side === "w"
              ? "Eldholm's east coast — Silverby lies up the Silverfjord; Ravensvik is round on the west coast"
              : "Eldholm's north coast — the Myrkfjord opens ahead; Ravensvik is round on the west coast"
        } · <kbd>O</kbd> storm · <kbd>M</kbd> map</small>`
      : "HOMEWARD<small>Out of the mist — the city's coast is just ahead</small>",
    6500,
  );
  isleBusy = false;
}

// ---------------------------------------------------------------- health, getting hurt, going down
// 100 health; it comes back after a few seconds out of the fire. A vehicle
// takes half the sting out of bullets. At zero: down, a fade, and back on
// your feet at the mission's last checkpoint (or where you were).
let playerHP = 100,
  hurtAt = -1e9,
  hurtFlash = 0,
  playerDead = false;
const hpWrap = document.createElement("div");
hpWrap.style.cssText =
  "position:fixed;left:34px;bottom:330px;width:230px;height:9px;background:rgba(0,0,0,.55);border-radius:5px;overflow:hidden;z-index:15;pointer-events:none;box-shadow:0 1px 6px rgba(0,0,0,.4)";
const hpBar = document.createElement("div");
hpBar.style.cssText =
  "height:100%;width:100%;background:#58c25a;transition:width .15s";
hpWrap.appendChild(hpBar);
document.body.appendChild(hpWrap);
const hurtEl = document.createElement("div");
hurtEl.style.cssText =
  "position:fixed;inset:0;pointer-events:none;z-index:14;opacity:0;background:radial-gradient(ellipse at center,rgba(150,0,0,0) 45%,rgba(170,0,0,.85) 100%)";
document.body.appendChild(hurtEl);
let armourRing = 0;
let hpShown = -1,
  hurtShown = -1;
function hurtPlayer(n, fx = 0, fz = 0) {
  if (playerDead || home || homeBusy || (vehicle && vehicle.kind === "train")) return;
  if (vehicle && specOf(vehicle)?.armoured) {
    // (behind the Nightjar's armour: it only rings)
    if (performance.now() > armourRing) {
      armourRing = performance.now() + 140;
      sfx.armourHit();
    }
    return;
  }
  if (vehicle) n *= 0.5;
  playerHP -= n;
  hurtAt = performance.now();
  hitFrom(fx, fz);
  if (!vehicle) flinch(n);
  hurtFlash = Math.min(1, hurtFlash + 0.25 + n / 30);
  shake = Math.max(shake, 0.05 + n * 0.006);
  sfx.hurt();
  if (!vehicle && n > 14 && onGround) {
    pushX += fx * 1.5;
    pushZ += fz * 1.5;
  }
  if (playerHP <= 0) die();
}
function updateHealth(dt) {
  if (!playerDead && performance.now() - hurtAt > 5000 && playerHP < 100)
    playerHP = Math.min(100, playerHP + 14 * dt);
  hurtFlash = Math.max(0, hurtFlash - dt * 1.2);
  // health bar: hidden at full health out of a fight
  const v = Math.round(Math.max(0, playerHP));
  if (v !== hpShown) {
    hpShown = v;
    hpBar.style.width = v + "%";
    hpBar.style.background =
      v > 50 ? "#58c25a" : v > 25 ? "#e0b13a" : "#d8423a";
  }
  hpWrap.style.opacity =
    playerHP >= 99.5 && performance.now() - hurtAt > 8000 ? "0" : "1";
  const f =
    Math.round(
      (hurtFlash * 0.8 +
        (playerHP < 30 ? 0.25 + 0.1 * Math.sin(performance.now() / 180) : 0)) *
        100,
    ) / 100;
  if (f !== hurtShown) {
    hurtShown = f;
    hurtEl.style.opacity = String(Math.max(0, f));
  }
}
function die(msg = "YOU WERE TAKEN DOWN") {
  if (playerDead) return;
  playerDead = true;
  if (vehicle && vehicle.kind === "plane" && !vehicle.onGround) {
    // shot down: the plane goes down where it was
    const v = vehicle,
      p = v.mesh.position,
      g = planeGround(p.x, p.z, realm);
    vehicle = null;
    player.parent = null;
    player.setEnabled(false);
    camera.minZ = realm ? 0.2 : 0.12;
    if (g.water) {
      forgetPlane(v);
      sinkMesh(v.mesh, 0, 0);
    } else wreckPlane(v, p.x, g.y, p.z);
    if (!realm) crashRespawn = AIRPORT_RESPAWN;
  } else if (vehicle) exitVehicle();
  swing = null;
  wallClimb = null;
  zip = null;
  hideRope();
  downTimer = 2.5;
  homeBusy = true; // freeze input while the screen goes dark
  const span = fadeEl.querySelector("span");
  const old = span ? span.textContent : "";
  if (span) span.textContent = msg;
  fadeEl.classList.add("on");
  setTimeout(() => {
    const r = (realm === "isle" && isleRespawn(pos)) ||
      (realm && wildlifeRespawn(pos)) ||
      missionRespawn() ||
      crashRespawn ||
      wildlifeRespawn(pos) || { x: pos.x, z: pos.z, yaw };
    crashRespawn = null;
    player.setEnabled(true); // (hidden in a plane crash)
    blob.setEnabled(true);
    gun.setEnabled(weapon === "gun");
    if (diving) endDive(false);
    breath = 1;
    pos.set(r.x, terrainH(r.x, r.z) + 0.05, r.z);
    if (r.yaw !== undefined) yaw = facing = r.yaw;
    vy = 0;
    onGround = true;
    airVel.x = airVel.z = 0;
    pushX = pushZ = 0;
    downTimer = 0;
    playerHP = 100;
    hurtFlash = 0;
    playerDead = false;
    camera.position.set(pos.x, pos.y + 2, pos.z);
    updateCamera(1);
    missionOnRespawn();
    wildlifeOnRespawn();
    resetPolice();
    abortRace();
    abortJob();
    resetAlleys();
    setTimeout(() => {
      fadeEl.classList.remove("on");
      homeBusy = false;
      if (span) span.textContent = old;
    }, 300);
  }, 2400);
}
// Is the straight line a → b clear of buildings / walls / crates (for enemy fire)?
function shotClear(a, b) {
  const dx = b.x - a.x,
    dy = b.y - a.y,
    dz = b.z - a.z,
    dist = Math.hypot(dx, dy, dz);
  if (dist < 0.5) return true;
  _ro.set(a.x, a.y, a.z);
  _rd.set(dx / dist, dy / dist, dz / dist);
  for (let t = 0; t < dist; t += 6) {
    const t2 = Math.min(t + 6, dist);
    for (const s of query(
      Math.min(a.x + _rd.x * t, a.x + _rd.x * t2) - 0.5,
      Math.max(a.x + _rd.x * t, a.x + _rd.x * t2) + 0.5,
      Math.min(a.z + _rd.z * t, a.z + _rd.z * t2) - 0.5,
      Math.max(a.z + _rd.z * t, a.z + _rd.z * t2) + 0.5,
    )) {
      if (s.off || s.maxY - s.minY < 0.6) continue;
      const th = rayBox(_ro, _rd, s, 0.3, dist - 0.4);
      if (th !== null) return false;
    }
  }
  return true;
}

// ---- hand-to-hand (melee.js): what it needs from the player
initMelee({
  pos,
  rig: { body, stuntPivot, armL, armR, legL, legR },
  yaw: () => yaw,
  facing: () => facing,
  // where WASD is pushing (world space, not normalised)
  input: () => {
    const fx = Math.sin(yaw),
      fz = Math.cos(yaw);
    let x = 0,
      z = 0;
    if (keys.KeyW || keys.ArrowUp) ((x += fx), (z += fz));
    if (keys.KeyS || keys.ArrowDown) ((x -= fx), (z -= fz));
    if (keys.KeyD || keys.ArrowRight) ((x += fz), (z -= fx));
    if (keys.KeyA || keys.ArrowLeft) ((x -= fz), (z += fx));
    return { x, z };
  },
  canFight: () =>
    !vehicle &&
    !home &&
    !homeBusy &&
    !swing &&
    !zip &&
    !swimming &&
    !playerDead &&
    downTimer <= 0 &&
    !inConversation() &&
    aboveGround() < 1.2,
  onGround: () => onGround,
  swimming: () => swimming,
  fists: () => handToHand(),
  // the sword's attacks (hero.js), while it's the weapon in hand
  blade: () =>
    (weapon === "sword" && !vehicle && !swimming && hero && hero.sword) || null,
  // the fist-fight animations (hero.js): null without a character model
  fistClips: () => (hero && hero.fists) || null,
  jolt: (ux, uz, k) => fightJolt(ux, uz, k),
  gunUp: () => weapon === "gun" && (aiming || firing || aimTimer > 0),
  speed: () => {
    const v = playerVel();
    return Math.hypot(v.x, v.z);
  },
  dead: () => playerDead,
  hurtPlayer: (n, fx, fz) => hurtPlayer(n, fx, fz),
  hitGoon: (p, dmg, fx, fz, how) =>
    p.eventPed
      ? true
      : p.cop
        ? policeHit(p, dmg, fx, fz, how)
        : p.alley
          ? alleyHit(p, dmg, fx, fz, how)
          : missionHitGoon(p, dmg, fx, fz, how),
  // (bare hands: no police. A sword is another matter)
  onAssault: () => weapon === "sword" && crime("punch"),
  spark: (x, y, z, size, life) => spark(new V3(x, y, z), size, life),
  shake: (a) => (shake = Math.max(shake, a)),
  pan: (x, z) => panOf(x, z),
});

// ---- the character model: swapped in for the rig's shapes once it has loaded
// (waited for behind the loading screen, up to 10 s; after that it just pops in)
function wearHero(h) {
  if (!h) return;
  hero = h;
  for (const m of rigShapes) m.setEnabled(false);
  for (const m of h.meshes) {
    m.layerMask = BOTH_MASK;
    m.isVisible = !fpWas;
  }
  gun.parent = h.gunMount;
  gun.position.set(0, 0, 0);
  // the first-person arms in this character's sleeves and skin (a hoodie's
  // ribbed cuff a shade lighter than its sleeve)
  h.limbColors.then((c) => {
    if (!c || hero !== h) return;
    fpSleeveMat.diffuseColor.copyFrom(c.sleeve);
    fpCuffMat.diffuseColor.copyFrom(c.sleeve.scale(1.35));
    fpCuffMat.specularColor.set(0.06, 0.06, 0.06);
    fpHandMat.diffuseColor.copyFrom(c.hand);
    fpHandMat.specularColor.set(0.12, 0.12, 0.12);
  });
  syncHero(0);
}

// (how long each part of the first load takes: logged when the screen goes)
const loadT = { page: pickT0, pickWait: t0 - pickT0, city: performance.now() - t0 };
const loadT1 = performance.now();
// Only the world you picked is built now. The city always is — it's the hub
// everything else hangs off (roads, vehicles, the story) — but if you start
// elsewhere it's put to sleep and isn't drawn. The other worlds are built the
// first time you travel to them, behind their loading screen (realmJump).
if (startWorld === "him" || startWorld === "isle") {
  const name = startWorld === "him" ? "The Himalayas" : "The Stormholm Isles";
  await loadStep(CITY_SHARE_REALM * 100, name, true);
  try {
    await (startWorld === "him" ? buildHimalaya : buildIsles)((p, label) =>
      setLoadBar(CITY_SHARE_REALM * 100 + (92 - CITY_SHARE_REALM * 100) * clamp(p, 0, 1), `${name} · ${label}`),
    );
  } catch (e) {
    console.error(`${name} couldn't be built (starting in the city instead):`, e);
  }
}

loadT.world = performance.now() - loadT1;
await loadStep(93, "Your character", true);
const loadT2 = performance.now();
const heroWorn = heroLoading.then(wearHero).catch((e) => {
  // (never let the model stop the game from starting: back to the rig's shapes)
  console.error("Couldn't put the character model on:", e);
  if (hero) hero.holder.setEnabled(false);
  hero = null;
  for (const m of rigShapes) m.setEnabled(true);
  gun.parent = armR.el;
  gun.position.set(0, -0.33, 0.04);
});
await Promise.race([
  Promise.all([heroWorn, crowdLoading, villainLoading]),
  new Promise((r) => setTimeout(r, 10000)),
]);
loadT.models = performance.now() - loadT2;
const loadT3 = performance.now();

// ---- put you in the world you picked
{
  const w = startWorld;
  let at = null;
  if (w === "him" && himalayaBuilt()) {
    at = setRealm("him"); // (at the foot of base camp, where the trail up from the pass comes in)
    startToast =
      "THE HIMALAYAS<small>Base camp is safe — beyond it, yetis and snow leopards hunt. Everest is to the north. The trail south of camp leads down over the pass to the city.</small>";
  } else if (w === "isle" && islesBuilt()) {
    setRealm("isle");
    at = isleRespawn(null); // (Ravensvik, by the great hall)
    startToast =
      "THE STORMHOLM ISLES<small>Ravensvik, on Eldholm's west coast. Row a boat from the harbour out into the sea mist to reach the city · <kbd>O</kbd> storm · <kbd>M</kbd> map</small>";
  }
  if (at) {
    pos.set(at.x, terrainH(at.x, at.z) + 0.05, at.z);
    yaw = facing = at.yaw;
    if (window.__gfxBack?.world === w) {
      tod = window.__gfxBack.tod;
      goBack(window.__gfxBack); // (the graphics were changed: back where you were)
      startToast = null;
    }
    lastPos.copyFrom(pos);
    vy = 0;
    onGround = true;
    pitch = 0.1;
    camera.minZ = 0.2;
    camera.position.set(pos.x - Math.sin(yaw) * 5, pos.y + 2.5, pos.z - Math.cos(yaw) * 5);
    applyTimeOfDay();
    updateCamera(1);
  }
}

// ---------------------------------------------------------------- loop
let mapTimer = 0;
// Frame time from the browser's vsync timestamps (the time each frame is
// actually presented for), not from when our callback happened to start:
// that wobbles by a few ms frame to frame and made fast motion judder.
// A side rAF loop records the timestamp; every rAF callback in one frame gets
// the same value, so this is exact and steady but still follows real frame
// times (hitches, 30 / 60 / 144 Hz).
let rafNow = 0,
  rafPrev = 0;
const rafTick = (t) => {
  rafNow = t;
  requestAnimationFrame(rafTick);
};
requestAnimationFrame(rafTick);
function frameDt() {
  let d;
  if (rafNow && rafPrev && rafNow > rafPrev) d = (rafNow - rafPrev) / 1000;
  else d = engine.getDeltaTime() / 1000; // first frame / same-frame fallback
  rafPrev = rafNow;
  // capped at 0.1 s (not 0.05): on laptop GPUs the city often runs 15-20 fps,
  // and a 0.05 cap then ran the game slower than real time by a different
  // amount every frame — a constant stutter walking, driving and swinging.
  // Every mover sub-steps its collisions, so the bigger step is safe.
  return Math.min(Math.max(d, 0), 0.1);
}
installGrass({ scene, camera, sun, hemi, flatMats, player: pos, landH, landSdf, query, circleHit, isleGrass, isleLight, LITE });
// (material updates were held through the build, engine.js: flag them all now, before the first frame)
releaseMaterials();
installPause({
  canvas,
  ready: () => !document.getElementById("loading") && !homeBusy && !bigMapOpen,
  stop() {
    letGoKeys();
    mouseLeft = fistLeft = false;
    sfx.hold(true);
  },
  go: () => sfx.hold(false),
  firstPerson: viewIsFirst,
  setView,
});
engine.runRenderLoop(() => {
  if (paused()) {
    // (nothing's drawn either: the last frame stays on the screen)
    rafPrev = rafNow;
    if (pausedRedraw()) drawWorld();
    perfEnd(true);
    return;
  }
  perfBegin();
  const rdt = frameDt();
  const dt = rdt * missionTimeScale() * meleeTimeScale(rdt) * boxTimeScale(rdt);
  const now = performance.now();
  if (interactQueued) {
    interactQueued = false;
    if (homeBusy) {
      /* mid-fade */
    } else if (home) {
      if (home.sewer) {
        const sh = ladderNear(pos.x, pos.y, pos.z);
        if (sh) sewerTransition(false, sh);
      } else if (home.academy) academy.interact();
      else if (home.club) {
        if (clubInteract(pos.x, pos.z) === "leave") clubTransition(false);
      } else if (home.boxing) {
        if (boxingInteract(pos) === "leave") boxingTransition(false);
      } else if (atExit(pos.x, pos.z)) homeTransition(false);
    } else if (vehicle) {
      if (vehicle.kind === "plane") leavePlane();
      else if (vehicle.kind === "dragon") leaveDragon();
      else if (vehicle.kind === "broom") leaveBroom();
      else if (vehicle.kind === "train") {
        /* no getting off between stations */
      }
      else exitVehicle(true);
    } else if (alleyInteract()) {
      /* handed it over to the mugger */
    } else if (!realm && downTimer <= 0 && !diving && onGround && !swing && manholeNear(pos.x, pos.y, pos.z)) {
      sewerTransition(true, manholeNear(pos.x, pos.y, pos.z));
    } else if (downTimer <= 0 && !diving) {
      const u = nearestUsable();
      const jack = u && traffic.includes(u);
      if (jack) crime(u.police ? "jackCop" : "jack");
      if (u) enterVehicle(jack ? stealTraffic(u) : u);
      else if (onGround && !swing) {
        const sd = scarletDoor(pos); // (a club's door comes before a flat's)
        if (jobInteract()) {
          /* Roxy */
        } else if (dealInteract()) {
          /* a dealing spot: robbed it, or called it in */
        } else if (sd) {
          if (sd.v && jobActive()) toast("THE BOUNCER<small>“You're working tonight, aren't you? Off you go.”</small>", 2400);
          else if (sd.v) clubTransition(true, sd.v);
          else if (sd.why) toast(sd.why, 2600);
        } else if (boxingDoor(pos)) {
          const bd = boxingDoor(pos);
          if (bd.go) boxingTransition(true, bd.ring);
          else toast(bd.why, 2600);
        } else {
          const h = nearestHome(pos.x, pos.z, pos.y);
          if (h) homeTransition(true, h);
        }
      }
    }
  }
  if (meleeQueued) {
    meleeQueued = false;
    if (!diving) meleeAttack();
  }
  if (reloadQueued) {
    reloadQueued = false;
    startReload();
  }
  if (counterQueued) {
    counterQueued = false;
    // nobody winding up on you: it's a block for as long as it's held
    if (!meleeCounter()) {
      meleeBlock(!!keys.KeyR || (fistRight && handToHand()));
    }
  }
  updateHealth(dt);
  if (swingQueued) {
    swingQueued = false;
    if (!vehicle && !homeBusy && !diving) startSwing();
  }
  if (zipQueued) {
    zipQueued = false;
    if (!vehicle && !homeBusy && !diving) startZip();
  }

  if (!home && !homeBusy) outAt.copyFrom(pos);
  // up the pass north of Swayambhu → the Himalayas; down the trail from base camp → home
  if (
    !homeBusy &&
    !playerDead &&
    realm !== "isle" &&
    !(vehicle && (vehicleIsBoat() || vehicle.kind === "plane" || vehicle.kind === "dragon"))
  ) {
    const t = himTrigger(pos.x, pos.z, realm);
    if (t) himalayaTransition(t === "enter");
  }
  // in a conversation: stand still and listen (number keys pick replies)
  if (inConversation()) {
    for (const k in keys) keys[k] = false;
    firing = false;
    aiming = false;
  }
  if (!home && !realm) updateTraffic(dt, now, { pos, vehicle, peds: awakePeds }); // (the asleep are far off: no car meets them)
  // the wanted level: units steer (inside updateTraffic), search, spawn
  if (!realm)
    updatePolice(dt, now, { pos, vehicle, vel: playerVel(), hidden: !!home });
  else if (wanted.stars) resetPolice(); // (off to another world: they don't follow)
  if (!homeBusy) updateEvents(dt);
  setNightHudHidden(!!home || !!realm || homeBusy);
  updateNight(dt);
  updateScarlet(dt);
  updateAlleys(dt);
  setJobHudHidden(!!home || !!realm || homeBusy);
  updateJobs(dt);
  if (home && home.boxing && !homeBusy) stepBoxing(dt);
  if (!homeBusy && !boxLive()) updateMelee(dt); // fist fights (before the player moves: it drives lunges)
  // the Gatekeeper (her blows land through melee.js, so: also before you move)
  if (!home && !realm && !homeBusy)
    updateVillain(dt, { pos, vehicle, dead: playerDead });
  checkSwordFight(); // (her fight: sword in hand)
  if (!homeBusy && loose.length) updateLoose(dt);
  if (!homeBusy) updatePlanes(dt, { vehicle, pos, realm, camera });
  updateTrains(dt, home ? null : realm);
  if (!homeBusy && ghosts.length) updateGhosts(dt);
  if (homeBusy) {
    /* frozen while the screen is black */
  } else if (vehicle) updateVehicle(dt);
  else if (boxLive()) {
    ringPlayer(dt);
    syncHero(dt);
  } else {
    updatePlayer(dt);
    // (you can't walk through the Gatekeeper)
    const vp = !home && !realm && villainPush(pos);
    if (vp) {
      pos.x += vp.x;
      pos.z += vp.z;
      player.position.x = pos.x;
      player.position.z = pos.z;
    }
    updateStunts(dt);
    poseMelee(dt);
    poseSlope(dt, slopeMoving);
    poseChute();
    syncHero(dt);
    alignGun();
    shotCooldown -= dt;
    updateReload(dt);
    if (!fpActive()) tryFire();
  }
  if (vehicle && !homeBusy) {
    gripBars(!!rideFp); // (seen from the seat: the rig's own arms are what show)
    syncHero(dt); // (riding a bike / boat)
  }
  updateGarage(dt, pos, vehicle, loose); // (the Nightjar and the Wraith back in their bays, once left)
  if (home && home.academy) academy.update(dt); // (its flames, people, puzzles)
  if (home && home.sewer) updateSewers(dt, pos, panOf); // (the water flowing, the dust in the light, the rats)
  if (home && home.club) {
    updateClub(dt); // (its lights, its crowd)
    if (!state.night && !homeBusy) {
      toast("CLOSING TIME<small>The lights come up and everyone heads home</small>", 3200);
      clubTransition(false);
    }
  }
  if (!home && !vehicle && !homeBusy && onGround && realm === "isle") {
    const backAt = academyDoorCrossing(pos.x, pos.z);
    if (backAt) academy.enter(undefined, undefined, backAt);
  } else academyDoorCrossing();
  if (!home && !realm && !homeBusy) updatePoliceFoot(dt); // (officers on foot)
  if (!home && !realm)
    updatePeds(dt, {
      pos,
      vehicle,
      vehicleSpeed: vehicle ? vehicle.speed : 0,
      loose,
      traffic,
      armed: !vehicle && weapon === "gun" && (aiming || firing),
      aimYaw: yaw,
    });
  if (!home && !realm)
    updateCharacters(dt, tod, {
      pos,
      vehicle,
      armed: !vehicle && weapon === "gun" && (aiming || firing),
      shove: shovePlayer,
    });
  else hideCharacterUI();
  if (!home && !realm) updateEventsLate(dt); // (someone you're carrying: on your shoulder)
  updateEventHud(dt, !!home || !!realm || homeBusy);
  updateMission(dt, { pos, vehicle, inside: !!home || realm, away: !!realm });
  if (!home && !realm) updateCrowd(dt, pos, camera); // (once everyone has moved)
  updatePlazaCrowd(dt, { pos, vehicle, camera, off: !!home || !!realm });
  // (animals only know the ground: a plane in the air is out of their world)
  if (!home)
    updateWildlife(dt, {
      pos:
        (vehicle && vehicle.kind === "plane" && !vehicle.onGround) ||
        (vehicle && (vehicle.kind === "dragon" || vehicle.kind === "broom") && vehicle.info && !vehicle.info.onGround)
          ? SKY_POS
          : pos,
      vehicle,
    });
  boxingFrame(dt);
  if (!homeBusy) trackVelocity(dt);
  updateGunFeel(dt);
  updateCamera(dt);
  if (home && home.boxing) updateBoxing(dt, camera.position); // (the crowd)
  // first person: the hands hang off the camera, so they (and the shot / web
  // that leaves them) are placed after it has moved this frame
  updateViewModel(dt);
  setRideView(fpRide() ? vehicle : null);
  if (cockpitOn && vehicle) cockpitOn.update(vehicle, dt);
  if (!homeBusy && !vehicle) {
    if (fpActive()) tryFire();
    updateRope(dt);
  }
  updateWebTargets(dt);
  updateTimeOfDay(dt);
  updateSky(dt);
  updateUnderwaterView(dt);
  updateHimalaya(dt, camera, realm === "him");
  // the isles (their land, sea, sky and weather), and the sea mist on the way there
  updateIsleCrossing(realm === "isle" ? updateIsles(dt, camera) : 0);
  if (realm === "isle") {
    // the villagers (walk up to one and they speak to you)
    const said = updateIsleFolk(dt, camera, {
      x: pos.x,
      z: pos.z,
      onFoot: !vehicle && !homeBusy,
    });
    if (said) {
      const small = document.createElement("small");
      small.textContent = "“" + said.text + "”";
      const b = document.createElement("b");
      b.textContent = said.name.toUpperCase();
      toast(b.outerHTML + small.outerHTML, 3600);
    }
  }
  if (realm !== "isle") updateDragons(dt, camera, true); // (the one that came with you)
  if (!home) {
    updateBurning(dt);
    updateFire(dt, camera.position, state.night ? 0.35 : 1);
  }
  updateEffects(dt);
  updateHud(dt);
  if (!home && !realm) {
    animateBillboards(dt);
    updateLondon(dt, tod, camera.position);
    updateKathmandu(dt, camera);
    pulseHomeMarkers(now / 1000);
  }
  updateSound(dt);
  updateAmbient(dt, camera.position.x, camera.position.z);
  animateSea(dt);
  updateSinking(dt);
  mapTimer += dt;
  if (mapTimer > 1 / 30) {
    mapTimer = 0;
    drawMinimap();
  }
  updateNav(dt);
  showNav();
  if (bigMapOpen && (bigTimer += dt) > 0.25) {
    bigTimer = 0;
    refreshBigMap();
  } // (you and others may be moving)
  // the map covers everything: no need to draw the world behind it (so it's smooth to use)
  const place = gradePlace();
  updateGrade(dt, { place, day: skyLook.day, sunset: skyLook.sunset });
  updateEnv(dt, { x: pos.x, y: pos.y, z: pos.z, place, roofs, look: skyLook }); // (HIGH: what metal, glass and stone reflect)
  if (!bigMapOpen) drawWorld();
  perfEnd(homeBusy);
});
// (whose look the picture has: grade.js)
function gradePlace() {
  if (home) return home.academy ? "academy" : home.sewer ? "sewer" : home.club ? "club" : home.boxing ? (ringAt().dark ? "cellar" : "ring") : "home";
  if (diving) return "deep";
  if (realm) return realm === "isle" && isleStorm() > 0.4 ? "storm" : realm;
  const d = districtAt(pos.x, pos.z);
  return d === "swayambhu" ? "kathmandu" : d === "river" ? "london" : d;
}
function drawWorld() {
  if (home) home.academy ? academy.render(renderIndoors) : home.sewer ? scene.render() : renderIndoors();
  else scene.render();
}

// Interiors are drawn near (0, 0) (see RENDER_SHIFT in interiors.js) to keep
// GPU float precision: shift everything visible indoors into that frame for
// the draw, then put it back so gameplay never sees the offset.
function renderIndoors() {
  const dx = RENDER_SHIFT.x,
    dz = RENDER_SHIFT.z;
  const movers = [camera, blob];
  if (!player.parent) movers.push(player);
  for (const n of movers) {
    n.position.x -= dx;
    n.position.z -= dz;
  }
  scene.render();
  for (const n of movers) {
    n.position.x += dx;
    n.position.z += dz;
  }
}
window.addEventListener("resize", () => engine.resize());
// Keep "Building the city…" up until every shader is compiled and a few real
// frames have been drawn: otherwise the first second shows the world popping
// in piece by piece (bare ground tiles first), and the compile hitches land
// in gameplay instead of here.
{
  const el = document.getElementById("loading");
  let revealed = false;
  const reveal = () => {
    if (revealed || !el) return;
    revealed = true;
    let n = 0;
    const tick = () => {
      if (++n < 4) return requestAnimationFrame(tick);
      el.classList.add("done");
      // (lite, on a phone: the city meshes' JS copies go, now it's all drawn once)
      const freed = releaseStaticData();
      try {
        if (LITE) localStorage.removeItem(LOAD_KEY); // (it got all the way)
      } catch {
        /* ignore */
      }
      if (freed) console.log(`lite: let go of ${freed} meshes' vertex copies`);
      setTimeout(() => el.remove(), 500);
      if (startToast) setTimeout(() => toast(startToast, 7000), 600);
    };
    requestAnimationFrame(tick);
  };
  // poll readiness ourselves (a bounded number of times: Babylon's own
  // whenReady keeps polling forever if anything never becomes ready)
  const t0 = performance.now();
  const bar = el && el.querySelector(".lbar i"),
    lab = el && el.querySelector(".lstep");
  if (lab) lab.textContent = "Warming up the graphics";
  const check = () => {
    if (revealed) return;
    const k = Math.min(1, (performance.now() - t0) / 10000);
    if (bar) bar.style.width = (96 + 3.5 * Math.sqrt(k)).toFixed(1) + "%";
    const ready = scene.isReady();
    if (ready || performance.now() - t0 > 10000) {
      if (bar) bar.style.width = "100%";
      if (lab) lab.textContent = "Ready";
      // where the time went (open the console, F12, to see it)
      const s = (ms) => (ms / 1000).toFixed(1) + " s";
      console.log(
        `Load times — page & scripts: ${s(loadT.page)}` +
          ` · city: ${s(loadT.city)} · waiting for your pick: ${s(loadT.pickWait)} · ${startWorld === "him" ? "Himalayas" : startWorld === "isle" ? "isles" : "start world"}: ${s(loadT.world)}` +
          ` · character & people models: ${s(loadT.models)}${loadT.models > 9900 ? " (timed out)" : ""}` +
          ` · graphics warm-up: ${s(performance.now() - loadT3)}${ready ? "" : " (timed out — something never got ready)"}` +
          ` · total: ${s(performance.now())}`,
      );
      reveal();
    } else setTimeout(check, 250);
  };
  setTimeout(check, 100);
}
