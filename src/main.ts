import { ACESFilmicToneMapping, Clock, Color, DirectionalLight, Fog, NeutralToneMapping, HemisphereLight, Mesh, PCFShadowMap, Scene, ShadowMaterial, Vector3 } from 'three';
import { AI, DIFFICULTY } from './ai/ai';
import { Audio, type Sfx } from './audio';
import { holdPointer } from './game/pointerlock';
import { showRecap } from './game/recap';
import { Recorder } from './game/recap-data';
import { CameraRig, isoOffset, MAX_VIEW, PITCH, TOUCH_VIEW } from './camera';
import { fitShadow } from './render/shadowfit';
import { chunkStatic, pickCopy, still } from './render/chunks';
import { creepFx } from './render/creepmat';
import { breathe, inSlices } from './render/slices';
import { stageAttract } from './game/attract';
import { showVideo, VIDEO } from './game/backdrop';
import { Hud } from './game/hud';
import { freeAsSeen } from './game/hud-place';
import { Input } from './game/input';
import { Minimap } from './minimap';
import { Effects } from './render/effects';
import { Owls } from './render/godfx';
import { Marks } from './render/marks';
import { Post } from './render/post';
import { Paving } from './render/paving';
import { ModulePlaces, placeSamples } from './render/module-places';
import { footSamples } from './render/zfoot';
import { PowerNet } from './render/power';
import { Overlay } from './render/overlay';
import { HELD_RADIUS, OrderMarks, destinations, orderKind } from './render/ordermarks';
import { EntityRenderer, rubbleSamples, WEAPON_MODELS } from './render/units';
import { accessChange, TEAM_COLORS } from './access';
import { dropModels, loadModels, MINERAL_VARIANTS } from './render/models';
import { hammerLite } from './render/thorhammer';
import { poseLite } from './game/pose-runes';
import { setLite } from './render/textures';
import { freeSources } from './render/firstuse';
import { setSmallTexture } from './render/gltf';
import { keepDa } from './da';
import { type BuildingDef, DEFS, depthOf, type Faction, FACTIONS, LOOKS } from './data';
import { FP, TICK_RATE } from './sim/fixed';
import { createMatch, sandboxSides } from './sim/setup';
import { PerfHud } from './perf';
import { compileScene, SPELLS, LateWarm, priceOf, techDepth } from './render/prewarm';
import { type Choice, warmInMenu } from './render/menuwarm';
import { FirstDraw } from './render/firstdraw';
import { siteFiles } from './render/site-states';
import { setFxLite } from './render/unitfx';
import { ambientEffects } from './render/ambient';
import { backSheet, Space } from './render/space';
import { Aurora } from './render/aurora';
import { Embers } from './render/embers';
import { walkedTiles } from './gateways';
import { SANCTUARY_HAZE, Sanctuary } from './render/sanctuary';
import { sceneryFog } from './render/scenery-fog';
import { PoolRooms } from './render/bains';
import { basins } from './render/basin';
import { PaintedCity, Rain } from './render/painted';
import { dropMeasures, forgetRescued, PerfRecorder, rescuedMeasures } from './perfrec';
import { AdaptiveRatio, detectQuality, pickQuality, pixelRatioFor, QUALITY, QUALITY_KEY } from './quality';
import { LEVEL_HEIGHT, heightAt } from './map';
import type { Command, Entity, SandboxTool } from './sim/world';
import './style.css';
// After style.css: the Machines' retro console outweighs its older Z look.
import './game/hud-z.css';
import './game/hud-z-lcd.css';
// The same for the Humans' alembic console.
import './game/hud-humains.css';
// And the Isdaris « Cartographe » console (classic desktop interface only).
import './game/hud-isdaris.css';
import './game/hud-mobile.css';
// The Dieux' stone and navy (A v5), over the touch layout's frames too.
import './game/hud-dieux.css';
import { baseMarks } from './render/basemarks';
import { addFog, createFog, fogMaterial, landed, lavaTime, setBiome, terrainSteps, UNDER_DECK, updateBorderFog, updateFogTexture, withBorder } from './terrain';
import { isImported, mapFile } from './maps';
import { cityAbyss, cityRoads, cityScape, cityStreets, cityUnderdeck, pickBiome } from './render/biome';
import { DA, DA_HAZE, DaGlow, daBiome, daGlowOf, daShaders, daTracks, type Glow } from './render/da';
import { borderScenery, Decor } from './render/decor';
import { addDeposits } from './render/deposits';
import { faultsOn, lightsOf } from './render/faults';
import { groundOpen } from './render/volcan-holes';
import { every, Lockstep, readRoom } from './net';
import { readPrint } from './netmulti';
import { fingerprint } from './sim/fingerprint';
import { dropResume, keepResume, navigation, readResume, type Resume, sameAsKept, UNCHECKED } from './game/resume';
import { countMatch, countTitle } from './stats';
import { SANDBOX_TOOLS, type Controls, fmt, rememberSandbox, saveControls, SCROLL, SCROLL_BASE, toggleFullscreen, wantsFullscreen } from './game/settings';
import { initMenus, showGroup, showHome, showLobby } from './game/menus';
import { cameraControls } from './game/scroll';
import { Marking } from './game/radial';
import { NetGame } from './game/netui';
import { GroupGame } from './game/netgroupui';
import { ChatBox, cssColor } from './game/chatbox';
import { CAMP_TOOL_HTML, controlFields, PAUSE_HTML, sandboxFields, TOOLS_HTML } from './game/pausemenu';
import { analysisMore, autoMeasures, downloadReplay, GAME_VERSION, measuresButtons, measuresFile, type Replay, type ReplayEnd, REPLAY_RULES, replaySource, saveFile, saveReplay, withReplayBiome } from './game/replay';
import { GUARDED, guardTaps } from './game/tapguard';
import { ATTRACT, factions, foeFaction, gameSpeed, HANDHELD, setSpeed, MAP, myFaction, MULTI, NET_ROLE, params, PLAYER, REPLAY, SANDBOX, setPlayer, slots, SPECTATE, TOUCH } from './game/config';
import { leave, page } from './game/leave';
import { openRenderer } from './render/context';
import { askPersist, registerWorker } from './storage';
import { doneHd, fetchHd, initHd } from './render/hd';
import { keepPicks } from './render/picks';
import { thinShadowMap } from './render/shadowdepth';
import { castDepth } from './render/unit-shade';
import { offerHd } from './game/hdoffer';

/** The game just played has been kept as the last game. */
let saved = false;

const renderer = await openRenderer({ antialias: true });
freeSources(renderer.getContext());
keepPicks(renderer);
const perf = new PerfHud(renderer);
renderer.localClippingEnabled = true; // Z buildings are fabricated layer by layer (render/units.ts)
/** Graphics quality, from the URL, the menu's choice or the graphics chip (src/quality.ts). */
const DETECTED = detectQuality(renderer, TOUCH);
const QUALITY_LEVEL = pickQuality(params, (() => {
  try {
    return localStorage.getItem(QUALITY_KEY);
  } catch {
    return null;
  }
})(), DETECTED);
initHd(renderer, DETECTED, QUALITY_LEVEL, TOUCH);
const GFX = QUALITY[QUALITY_LEVEL];
// `?pr=1.5`: another pixel density cap, to measure on a given machine (with ?perf=rec) what the level's costs the graphics chip.
const pixelRatio = () => (Number(params.get('pr')) ? Math.min(Number(params.get('pr')), window.devicePixelRatio) : pixelRatioFor(QUALITY_LEVEL, window.innerWidth, window.innerHeight, window.devicePixelRatio));
// Haute level: the density goes down to 1.0 while frames are slow, and back up when they keep up (quality.ts).
// Not with `?pr`, which asks for a fixed one to measure.
const adaptive = QUALITY_LEVEL === 'haute' && !Number(params.get('pr')) ? new AdaptiveRatio(pixelRatio()) : null;
renderer.setPixelRatio(pixelRatio());
setLite(GFX.lite); // before any ground or model material is made
if (QUALITY_LEVEL !== 'haute') setSmallTexture(512); // phones and tablets only (gltf.ts), before any model loads
document.body.classList.toggle('touch', TOUCH);
// A phone on its side: the side its camera island is on (the top of the phone), for the CSS to keep the safe area
// there only (iOS gives one at both sides). Turned left (90°) it is on the left; turned right (270°, or -90), on the right.
const island = () => {
  const a = screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0;
  document.body.classList.toggle('island-left', a === 90);
  document.body.classList.toggle('island-right', a === 270 || a === -90);
};
island();
screen.orientation?.addEventListener('change', island);
window.addEventListener('orientationchange', island);
renderer.toneMapping = ACESFilmicToneMapping;
const biome = daBiome(pickBiome(withReplayBiome(params, REPLAY), MAP));
daShaders(biome.id);
renderer.toneMappingExposure = biome.exposure;
if (biome.neutral) renderer.toneMapping = NeutralToneMapping;
renderer.shadowMap.enabled = GFX.shadows > 0;
renderer.shadowMap.type = PCFShadowMap;
document.body.appendChild(renderer.domElement);

const world = createMatch(factions, slots.map((s) => s.team), MAP, biome.id); // the map itself: a replay's own copy
if (SANDBOX || REPLAY?.sandbox) sandboxSides(world);
/** The end-of-game analysis being gathered (none on the title screen). */
const recap = ATTRACT ? null : new Recorder(world);
/** `?perf=rec` or the debug mode (the Options box): frame-by-frame telemetry of this game, to save at the end. */
const rec = new PerfRecorder(renderer, {
  version: typeof __VERSION__ === 'string' ? __VERSION__ : 'dev',
  mode: ATTRACT ? 'titre' : REPLAY ? 'replay' : NET_ROLE ? 'en-ligne' : SANDBOX ? 'bac-a-sable' : SPECTATE ? 'spectateur' : 'solo',
  map: MAP.id,
  factions,
  quality: QUALITY_LEVEL,
  touch: TOUCH,
}, perf.on);
registerWorker();
// Title screen: a still scene, not a running match (no simulation, no AI, so no fights and no sound).
if (ATTRACT && !VIDEO) stageAttract(world);
const dressPage = () => {
  for (const f of ['isdaris', 'z', 'dieux', 'humains']) document.body.classList.toggle(f, factions[PLAYER] === f); // spectating shows the first side's interface
};
dressPage();
document.body.classList.toggle('spectate', SPECTATE);
document.body.classList.toggle('alt', SCROLL.alt && !TOUCH);
// Touch screens: the touch interface (tools/maquettes-mobile/DECISIONS.md, game/hud-mobile.css), which took the place
// of the trial ring of commands (« tactile ») and of the folding panels (« tuck »).
document.body.classList.toggle('mobile', TOUCH);
document.body.classList.toggle('gaucher', TOUCH && SCROLL.gaucher);
/** What the local player can see (everything when spectating). Rendering only: the simulation never uses it. */
/** No fog: spectating, or the Bac à sable's « Carte révélée ». */
const revealed = () => SPECTATE || !!world.players[PLAYER].reveal;
// Osiris getting up again (inside himself): out of reach for all, yet seen by who looks there.
const sees = (e: Entity) => revealed() || world.sees(PLAYER, e) || (e.inside === e.id && seenAt(e.x, e.y));
const seenAt = (x: number, y: number) => revealed() || world.vision[PLAYER].visible(Math.floor(x / FP), Math.floor(y / FP));
/** The same for a tile, as the fog's texture has it. */
const inSight = (tx: number, ty: number) => revealed() || world.vision[PLAYER].visible(tx, ty);
// Every player not played by someone is an AI, its difficulty a harvesting handicap.
// The AIs' strategies are drawn from a seed of the game's own (kept in the replay), not from the sides and the map alone:
// every game of the same sides on the same map played the same strategies.
// A group game online: the host's seed, the same on every page (its AIs must play alike everywhere).
// A match against the AIs that the browser loaded again by itself (an iPhone ending the tab for want of memory): taken
// up where it was (game/resume.ts), with the AIs' seed it had.
const RESUMABLE = !ATTRACT && !REPLAY && !NET_ROLE && !MULTI;
const RESUME = RESUMABLE ? readResume(location.search, GAME_VERSION, REPLAY_RULES) : null;
if (ATTRACT) dropResume(); // back on the title screen: the match left is not taken up again
const AI_SEED = REPLAY?.seed ?? RESUME?.seed ?? (MULTI ? Number(params.get('seed')) >>> 0 : crypto.getRandomValues(new Uint32Array(1))[0]);
// A group game online: its AI seats are computed on every page, after the network's orders (its humans' seats are 'net').
const ais = REPLAY || (NET_ROLE && !MULTI) || ATTRACT ? [] : slots.flatMap((s, i) => ((s.control === 'you' || s.control === 'net' || s.control === 'inert') && !SPECTATE ? [] : [new AI(world, i, undefined, s.control, { seed: AI_SEED })]));
if (!REPLAY && (!NET_ROLE || MULTI)) slots.forEach((s, i) => (world.players[i].handicap = DIFFICULTY[s.control] ?? 100));
if (REPLAY) REPLAY.handicap.forEach((h, i) => (world.players[i].handicap = h));
/** Every command the simulation took, by tick: the whole game, since it is deterministic. */
const record: Replay = { v: 1, version: GAME_VERSION, rules: REPLAY_RULES, map: MAP.id, factions, teams: slots.map((s) => s.team), biome: biome.id, handicap: world.players.map((p) => p.handicap), ticks: [], seed: AI_SEED };
if (SANDBOX && slots.length > 1) record.sandbox = true;
if (isImported(MAP)) record.carte = { ...MAP, thumb: '' }; // the replay carries the imported map (not its picture): it plays on another browser too
const replayed = new Map(REPLAY?.ticks ?? []);
/** Our own orders by tick, kept for the match to be taken up again (RESUME). */
const mine: [number, Command[]][] = [];
/** `checked`: with the world's print (resume.ts UNCHECKED: not the save every few seconds in play, a frame's worth late on). */
function keepForResume(checked = true): void {
  if (!RESUMABLE || world.winner !== null || !world.tick) return;
  keepResume({ at: location.search, version: GAME_VERSION, rules: REPLAY_RULES, seed: AI_SEED, tick: world.tick, mine, fp: checked ? fingerprint(world) : UNCHECKED, cam: [rig.target.x, rig.target.z], saved: Date.now() });
}
/** The match played again from its start to where it was kept, behind the loading screen: our orders at their ticks,
 * the AIs thinking as they did. */
async function catchUp(r: Resume): Promise<void> {
  const orders = new Map(r.mine);
  pending = []; // the Bac à sable's first orders are among those kept
  let yieldAt = performance.now() + 30;
  while (world.tick < r.tick && world.winner === null) {
    const ours = orders.get(world.tick);
    if (ours) mine.push([world.tick, ours]);
    const cmds = [...(ours ?? []), ...ais.flatMap((ai) => ai.think())];
    if (cmds.length) record.ticks.push([world.tick, cmds]);
    world.step(cmds);
    recap?.observe(cmds);
    if (performance.now() > yieldAt) {
      perf.loading(`Reprise de la partie : ${Math.round((100 * world.tick) / r.tick)} %`);
      await new Promise((ok) => setTimeout(ok));
      yieldAt = performance.now() + 30;
    }
  }
  if (world.players[PLAYER].inert) playAs(1 - PLAYER); // left while the other camp was played
  const same = sameAsKept(r, world.tick, () => fingerprint(world));
  if (!same) console.warn(`Reprise : la partie rejouée s'écarte de celle gardée (tick ${world.tick}/${r.tick}).`);
  rig.lookAt(r.cam[0], r.cam[1]);
  updateFog();
  hud.notify([{ player: PLAYER, kind: 'alert', text: same ? 'Page rechargée par le navigateur : la partie reprend là où elle en était.' : 'Page rechargée par le navigateur : la partie a été reprise, mais elle a pu s’écarter de l’originale.' }]);
}
let replayEnded = false;
/** The warm-up's rest, readied in play (render/prewarm.ts LateWarm): null once done, and on the title screen. */
let lateWarm: LateWarm | null = null;
/** A frame drawn within this (seconds) is calm: the next pass of the warm-up's rest may follow it. */
const LATE_CALM_S = 0.025;
/** A frame within this of the machine's own pace is calm too: under 40 frames a second no frame was ever within
 * LATE_CALM_S and the rest never got ready (Fable's review of 0.9.256, R1). */
const LATE_PACE = 1.25;
/** And a pass at least this often (seconds), calm or not, so all is ready in a bounded time (a long battle). */
const LATE_FORCE_S = 0.5;
/** The frames' usual length (seconds, a slow average), the frames that follow a pass and the overlong left out. */
let latePace = 1 / 60;
/** When the last pass was made (performance.now, ms), and whether it was the frame before this one. */
let lateLast = 0;
let lateJust = false;
/** Keeps the game as the last game, once: a write that fails (storage full or blocked) is not tried again every tick,
 * and the player is told, quietly, unless the page is going. */
let keepTried = false;
/** The record as it stands, with where and why it stops (a game won stays as it was won). */
function sealed(end: ReplayEnd): Replay {
  if (ais.length) record.strategies = world.players.map((_, i) => ais.find((a) => a.player === i)?.strategy?.id ?? null);
  if (record.end !== 'victory') {
    record.endTick = world.tick;
    record.end = world.winner !== null ? 'victory' : end;
  }
  return record;
}
function keepGame(quiet = false, end: ReplayEnd = 'left'): void {
  if (saved || keepTried || REPLAY || ATTRACT || !world.tick) return; // with its end tick, a game with no order is a replay too
  keepTried = true;
  saved = saveReplay(sealed(end));
  if (!saved && !quiet) hud.notify([{ player: PLAYER, kind: 'alert', text: 'Replay non conservé : stockage du navigateur plein ou bloqué. « Enregistrer le replay » le télécharge.' }]);
}
// A match under way, left by the browser (a stray « previous page », the tab closed): asked first.
window.addEventListener('beforeunload', (e) => {
  if (page.leaving || SPECTATE || world.winner !== null || !world.tick) return;
  e.preventDefault();
  e.returnValue = '';
});
// A game left before its end is kept too.
window.addEventListener('pagehide', () => keepGame(true));
// Left by the game itself (Quitter, Recommencer, the menu): not to be taken up again, but for the lost picture's button
// (page.resumes). Hidden (the screenshot's editor, a download's sheet, another app): kept as it stands, in case the
// browser ends the page meanwhile.
window.addEventListener('pagehide', () => page.leaving && !page.resumes && dropResume());
document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && !page.leaving && keepForResume());
/** Saved once by itself, on leaving before the end (a save by hand mid-game does not count). */
let autoSaved = false;
// The tab closed while measuring: the measures handed to the downloads, if the browser still takes them (no dialog).
// Not when the game itself leaves the page (page.leaving): the analysis and the pause menu have the button.
window.addEventListener('pagehide', () => measuresOnce());
// The measures so far wait in the browser while the game runs, and go when the page is left the usual way: those
// still there at the next start are a game's that stopped by itself (an iPhone killing the page for want of memory:
// the user, 08/12, « j'ai même pas pu enregistrer les mesures »).
let gone = false; // (a page being left is said hidden after its pagehide: not to be kept again then)
let untold = false; // a copy was refused, the player not told yet
if (!ATTRACT) rec.onKeep = () => {
  if (gone || world.winner !== null) return;
  if (rec.keep({ ticks: world.tick, winner: world.winner, density: densities, interrupted: true })) untold = true;
  if (!untold || document.hidden) return; // refused as the page was hidden: said at the next copy, once it is seen again
  untold = false;
  hud.notify([{ player: PLAYER, kind: 'info', text: 'Mesures mal conservées : stockage du navigateur plein ou bloqué. Le menu pause permet de les enregistrer.' }]); // (info: a spectator sees it too)
};
window.addEventListener('pagehide', () => {
  gone = true;
  dropMeasures();
});
window.addEventListener('pageshow', () => (gone = false));
const rescued = rescuedMeasures();
if (rescued) {
  const box = document.createElement('div');
  box.className = 'rescued';
  box.innerHTML = '<p>La dernière partie mesurée s’est arrêtée sans prévenir. Ses mesures ont été récupérées.</p><button data-r="save">Enregistrer les mesures</button><button data-r="drop">Ignorer</button>';
  box.onclick = (e) => {
    const act = (e.target as HTMLElement).dataset.r;
    if (!act) return;
    if (act === 'save') saveFile(`xcraft-mesures-recuperees-${new Date().toISOString().slice(0, 16).replace(':', 'h')}.json`, rescued);
    forgetRescued();
    box.remove();
  };
  document.body.append(box);
}
const map = world.map;
const scene = new Scene();
scene.background = new Color(biome.background);
setBiome(biome);
const fog = createFog(map);
let fogDirty = true;
let fogRevealed = false;
// The night city is one painting (render/painted.ts): none of the other city's scenery, and the ground mesh stays only
// to be clicked on.
const painted = biome.id === 'villenuit' ? new PaintedCity(map, fog, QUALITY_LEVEL === 'haute' ? 24 : 16) : null;
const roads = biome.style === 'city' && !painted ? cityRoads(world) : undefined;
/** The side of the squares the terrain's meshes are cut into, in tiles (render/chunks.ts). */
const CHUNK_TILES = 24;
// The page breathes here and there from now on (render/slices.ts): in one go, the ground and all the rest held it over
// two seconds (Les Ponts). Only before the network and the player's input are listened to: they call what comes after.
await breathe();
const terrain = await inSlices(terrainSteps(map, roads?.texture));
scene.add(terrain);
addFog(terrain, fog, map);
if (painted) {
  // What is left of the ground mesh: the shadows the units and buildings cast on it (none at the basse level).
  const shade = new ShadowMaterial({ opacity: 0.45, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  terrain.traverse((o) => {
    if (o instanceof Mesh) Object.assign(o, { material: shade, castShadow: false, receiveShadow: true });
  });
  terrain.visible = GFX.shadows > 0;
  scene.add(painted.root);
}
// The terrain in squares the view and the shadow box can leave out. Not the sanctuary's merged stonework: spread
// over the whole map, a square of it would hold a few hundred triangles, cheaper drawn than one more draw call.
chunkStatic(terrain, CHUNK_TILES, undefined, false, map.border && [map.width, map.height]);
await breathe();
const decor = new Decor(landed(map), world, biome.decorTint, !!biome.greyStones, painted ? [] : roads?.streets, !!biome.space, biome.decorSkip, biome.decorAdd);
const borderDecor = map.border ? borderScenery(map, biome) : null;
// The pool rooms' floor, basins, arches and waterfall (render/bains.ts), over the map's middle.
const pools = biome.id === 'bains' ? new PoolRooms(map, (m) => fogMaterial(m, fog, map)) : null;
if (pools) scene.add(pools.root);
// A map that places the pool rooms' scenery: they draw its whole ground, the usual terrain left unseen (still picked).
if (pools?.mapped) {
  terrain.visible = false;
  scene.add(backSheet(map, fog, biome.background));
}
// The asteroids float over space, seen through the chasms and past the edges.
const space = biome.space ? new Space(map, fog) : null;
if (space) scene.add(space.root);
// Backlog 591: the Astéroïdes' closed pockets of void by each starting island hold a sunken floor of rock, closed all round.
const basin = map.id === 'asteroides' ? basins(map, (m) => fogMaterial(m, fog, map)) : null;
if (basin) scene.add(basin);
// Over the volcano's lava, embers and smoke (fewer at the basse level).
const embers = biome.chasm.lava ? new Embers(map, fog, biome.chasm.depth, QUALITY_LEVEL === 'basse' ? 120 : 320, QUALITY_LEVEL !== 'basse') : null;
if (embers) scene.add(embers.root);
// The ruined sanctuary: its stairs, water, braziers, roots and mist, and a teal haze deepening into the distance.
const sanctuary = biome.sanctuary ? new Sanctuary(map, fog, -biome.chasm.depth * LEVEL_HEIGHT) : null;
/** The same over the map's border. */
const outerSanctuary = sanctuary && map.border ? new Sanctuary(withBorder(map), fog, -biome.chasm.depth * LEVEL_HEIGHT, map.border.width, map) : null;
if (outerSanctuary) {
  chunkStatic(outerSanctuary.root, 48, 3000); // all round the map: whole, it was drawn wherever the view stood
  scene.add(outerSanctuary.root);
}
/** Sight, and the relief no walker sees explored from the ground beside it. */
const sceneryVision = sanctuary?.sceneryVision ?? sceneryFog(map, walkedTiles(map), [], !!pools?.mapped);
if (sanctuary) {
  scene.add(sanctuary.root);
  scene.fog = new Fog(DA ? DA_HAZE : SANCTUARY_HAZE, 90, 150);
}
const city = biome.style === 'city' && !painted ? [cityAbyss(map.width, map.height), cityScape(map.width, map.height, 0), cityUnderdeck(map, UNDER_DECK), cityStreets(map, (x, z) => heightAt(map, x, z))] : [];
if (city.length) scene.add(...city);
const spots = baseMarks(map, biome.id, fog);
if (spots) scene.add(Object.assign(spots, { name: 'base_marks' }));
addDeposits(scene, map, world, (m) => fogMaterial(m, fog, map), pools ? (x, z) => pools.holed(x, z) : faultsOn(biome) ? groundOpen(map) : undefined);
// Over the mineral fields and the energy wells, slow veils of light (none at the basse level).
const aurora = QUALITY_LEVEL !== 'basse' ? new Aurora(map, world, fog, faultsOn(biome)) : null;
if (aurora) scene.add(aurora.root);
// The scenery that never moves, out of each frame's walk (space's asteroids do: they follow the camera).
for (const o of [terrain, decor.root, ...city, spots, embers?.root, sanctuary?.root, outerSanctuary?.root, aurora?.root, basin]) if (o) still(o);

// Warm low sun from the north-west, cool sky fill: long readable shadows like SC2.
scene.add(new HemisphereLight(biome.sky.color, biome.sky.ground, biome.sky.intensity));
const sun = new DirectionalLight(biome.sun.color, biome.sun.intensity);
const SUN_OFFSET = new Vector3(...(biome.sunFrom ?? [-22, 40, -12]));
const TO_CAMERA = isoOffset(1);
/** A hammer blow's shake of the view at its strongest, as a share of the view's height (Thor, render/effects.ts quake). */
const SHAKE = 0.012;
const SHAKE_V = new Vector3();
/** Players who asked their system for less motion: no shaking view. */
const CALM = matchMedia('(prefers-reduced-motion: reduce)');
sun.castShadow = GFX.shadows > 0;
sun.shadow.mapSize.set(GFX.shadows || 1, GFX.shadows || 1);
sun.shadow.bias = -0.0004;
sun.shadow.normalBias = 0.02;
// The shadow box follows the camera, so shadows stay crisp.
Object.assign(sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 140 });
if (GFX.shadows && castDepth(biome) === undefined) thinShadowMap(sun.shadow);
scene.add(sun, sun.target);
// On trial (render/da.ts): by night the lava's and the windows' glow on what stands near.
const daGlow = DA && (biome.id === 'volcan' || biome.sanctuary) ? new DaGlow(map, sanctuary?.fires) : null;
if (daGlow) scene.add(daGlow.light, daGlow.light.target);
const daRuts = daTracks(map, MAP.id, (m) => fogMaterial(m, fog, map));
if (daRuts) scene.add(daRuts);
if (pools) pools.sunShadow = sun.shadow;
await breathe();
const audio = new Audio();
audio.prepare(); // behind the loading screen, not on the first tap (see Audio.prepare)
await breathe();

let pending: Command[] = [];
// Bac à sable: the options picked before the match (`&outils=unlimited,instant,reveal`), turned on at its first tick.
if (SANDBOX) for (const tool of params.get('outils')?.split(',') ?? []) if (tool in SANDBOX_TOOLS) pending.push({ player: PLAYER, kind: 'sandbox', ids: [], tool: tool as SandboxTool, on: true });

// The network banner has the measures' button: nothing saved by itself as an online game breaks off.
const keepNetGame = () => {
  keepGame(false, 'network');
  return saved;
};
const netGame = MULTI
  ? new GroupGame(world, record, keepNetGame, (seat) => {
      // A seat left: an AI plays it from this tick on, on every page, its orders after the others' as for every AI.
      ais.push(new AI(world, seat, undefined, 'normal', { seed: AI_SEED }));
      ais.sort((a, b) => a.player - b.player);
      hud.notify([{ player: PLAYER, kind: 'alert', text: `Joueur ${seat + 1} a quitté la partie : une IA le remplace.` }]);
    })
  : new NetGame(world, record, biome, keepNetGame);
const { link, net } = netGame;
// Chat between the players (chat.ts): beside the match, never in its orders. Online, Entrée opens it (Espace still
// goes to the last attack). Allies: players online on our team (an AI reads nothing).
let chat: ChatBox | null = null;
if (link) {
  const name = (seat: number) => `Joueur ${seat + 1}`;
  chat = new ChatBox({
    send: (text, to) => link.say(text, to),
    me: { name: name(PLAYER), color: cssColor(TEAM_COLORS[PLAYER]) },
    allies: MULTI && slots.some((s, i) => i !== PLAYER && s.control === 'net' && s.team === slots[PLAYER].team),
    touch: TOUCH,
    blocked: () => paused,
    // The real cursor while typing or reading back (a held one replays clicks the box cannot keep its focus through,
    // and wheel turns that scroll nothing), as for the menu.
    opened: (on) => (on ? pointer.release() : !paused && pointer.take()),
  });
  document.body.append(chat.root);
  link.onSay = (from, text, to) => chat?.add({ name: name(from), color: cssColor(TEAM_COLORS[from]), text, to });
}


const rig = new CameraRig(map.width, map.height);
if (TOUCH) [rig.minView, rig.maxView] = [TOUCH_VIEW.min, TOUCH_VIEW.max];
// Upright phones: zoom out so the narrow view still spans a dozen tiles.
if (window.innerHeight > window.innerWidth) rig.viewHeight = 26;
// Phones on their side: closer, the units about 1.4 times larger (12 tiles high, not 17 on
// a screen 390 px high); tablets and computers keep 17.
else if (TOUCH && window.innerHeight <= 560) rig.viewHeight = 12;
const home = [...world.entities.values()].find((e) => e.owner === PLAYER && e.type === FACTIONS[factions[PLAYER]].hq)!;
rig.lookAt(home.x / FP + 2, home.y / FP + 2);

if (import.meta.env.DEV) Object.assign(window, { xcraft: { world, rig, painted, issue: (c: Command) => pending.push(c) } });

// The Z porthole's frame is thin (style.css): its map is drawn larger, as large as the console allows. Every side's map
// drawn alike on a computer, the Humans' (the user 12/12, point 293): no hologram, on phones too (12/12).
// Drawn at the size it shows on a computer, larger since 12/12 (point 294: « elle est petite »), on phones too (point 464).
const MINIMAP_PX: Record<string, number> = { z: 254, humains: 256, isdaris: 256, dieux: 256 };
const minimap = new Minimap(map, rig, TOUCH ? 210 : (MINIMAP_PX[factions[PLAYER]] ?? 164));

const units = new EntityRenderer(scene, map);
if (QUALITY_LEVEL === 'basse') units.holdLight = 0.07;
if (QUALITY_LEVEL === 'basse') creepFx.lively = false;
if (biome.id === 'bains') creepFx.veil = 0.15;
units.onBuilding = (e) => decor.hideUnder(e.tx, e.ty, (e.def as BuildingDef).size, depthOf(e.def as BuildingDef));
// Spectating (or a replay): every side is played by the computer, nobody else gives orders.
const issue = (c: Command) => {
  if (!SPECTATE) pending.push(c);
};
const input = new Input(world, map, PLAYER, {
  camera: () => rig.camera,
  terrain: pickCopy(terrain, 8),
  roots: () => units.roots,
  shift: (id) => units.shift(id),
  issue,
  focus: (x, z) => rig.lookAt(x, z),
  click: (button, ground, shift, target) => hud.click(button, ground, shift, target),
  striking: () => hud.targeting && !hud.scanning && !hud.aimed,
  grab: (x, y) => hud.grab(x, y),
  drag: (ground) => hud.drag(ground),
  ordered: (x, z, target, rally, attack) => {
    const foe = !!target && target.owner >= 0 && world.hostile(PLAYER, target.owner);
    overlay.mark(target);
    // Its mark on the ground, round what was clicked (wider when zoomed out, to stay readable), and that thing lit.
    const d = target?.def as { kind: string; size?: number; radius?: number } | undefined;
    const reach = !d ? 0 : d.kind === 'unit' ? (d.radius ?? 0.4) : (d.size ?? 1) * 0.5;
    const kind = orderKind(!!rally, !!attack || foe, d?.kind === 'resource');
    const [mx, mz] = target ? [target.x / FP, target.y / FP] : [x, z];
    const zoom = Math.max(1, rig.viewHeight / 24);
    orderMarks.show(kind, mx, mz, (reach + 0.6) * zoom, performance.now(), HELD_RADIUS * zoom);
    if (target) units.flashTarget(target.id, performance.now());
    audio.play(attack || foe ? 'target' : 'order');
    answer('go');
  },
  pan: (dx, dy) => rig.panPixels(dx, dy),
  fling: (vx, vy) => rig.fling(vx, vy),
  zoom: (f) => rig.zoomBy(f),
  marking: {
    start: (x, y, target) => marking.start(x, y, target),
    move: (x, y) => marking.move(x, y),
    end: (x, y) => marking.end(x, y),
    cancel: () => marking.close(),
  },
}, renderer.domElement, SPECTATE);
/** The pointer stays in the game (Pointer Lock), windowed or fullscreen, so edge scrolling never loses it off the edge. */
/** When the first click asked for fullscreen: no lock in the same gesture (Safari stalls on both at once). */
let fullscreenAsked = -Infinity;
const pointer = holdPointer(
  renderer.domElement,
  () => SCROLL.lock && !TOUCH && !paused && !ATTRACT && !chat?.busy && performance.now() - fullscreenAsked > 1500,
  () => SCROLL.mouse,
);
/** Our units' wordless answer, at most every 0.3 s so a burst of clicks does not chatter. */
let lastAnswer = 0;
let lastPicked = new Set<number>();
function answer(kind: 'ack' | 'go'): void {
  if (SPECTATE || performance.now() - lastAnswer < 300) return;
  lastAnswer = performance.now();
  audio.play(`${kind}${factions[PLAYER]}` as Sfx, 0.8);
}
/** The telemetry's buttons, in the pause menu and the end-of-game banner, while it records. */
function showRecButtons(): void {
  pause.querySelector<HTMLElement>('[data-p="perfrec"]')!.hidden = !rec.on;
  hud.endButtons = measuresButtons(rec.on, measured);
  netGame.endButtons = hud.endButtons; // the network's own end banner shows them too
}
/** The measures file's name once saved (« Enregistrer les performances »): by the end banner's button, or by itself
 * on leaving the game before its end, once; the banner then says where it went. */
let measured = '';
function saveMeasures(): void {
  if (!rec.on || ATTRACT) return;
  const f = measuresFile(REPLAY ? replaySource(REPLAY) : sealed('ongoing'), JSON.parse(rec.report({ ticks: world.tick, winner: world.winner, density: densities })));
  measured ||= f.name; // saved again under the same name (the banner says it)
  saveFile(measured, f.text);
  showRecButtons();
  // Drawn again with the file's name; not under the analysis, whose buttons click the banner's own (rebuilt, they
  // would be detached and do nothing).
  if (world.winner !== null && !analysed) hud.banner.hidden = true;
}
/** The tab closed: the measures saved by themselves, once, if the game is not over and not leaving by its own
 * buttons (see autoMeasures). */
function measuresOnce(): void {
  if (!world.tick) return; // still loading: nothing measured yet, and `autoSaved` out of reach if the start failed above
  if (!autoMeasures(rec.on, autoSaved, world.winner !== null, page.leaving)) return;
  autoSaved = true;
  saveMeasures();
}
const hud = new Hud(world, map, PLAYER, input, scene, issue, audio, SPECTATE);
hud.portrait.renderer = renderer;
const wellFree = (w: Entity) => freeAsSeen(hud, w);
// The light of the torn ground goes as its resource does, as last seen, at every level of quality.
const groundLight = faultsOn(biome) ? lightsOf(map) : null;
const groundOf = groundLight && (map.fields ?? []).map(([x, y]) => [...world.entities.values()].find((e) => e.def.kind === 'resource' && e.tx === x && e.ty === y)?.id ?? 0);
/** Whether a well gives its light: known and free as last seen; where the ground is torn open, not run dry either. */
const wellLit = (w: Entity): boolean => wellFree(w) && (!groundOf || groundLight!.level(groundOf.indexOf(w.id)) > 0.5);
const gives = (i: number): number => {
  const e = world.entities.get(groundOf![i]);
  const [x, y, size] = map.fields![i];
  if (e && size > 1 && !wellFree(e)) return 0;
  if (!inSight(x, y)) return -1;
  return !e || e.amount <= 0 ? 0 : size > 1 ? 1 : 0.3 + 0.7 * Math.min(1, e.amount / (e.def as { amount: number }).amount);
};
hud.online = MULTI ? 'group' : !!NET_ROLE;
const marking = new Marking(hud);
hud.gridKeys = SCROLL.grid && !TOUCH && !SCROLL.alt;
hud.mapSlot.append(minimap.canvas);
/** Room enough for the minimap's décor: the same condition as in hud-z.css and hud-isdaris.css. */
const roomy = matchMedia('(min-height: 561px) and (min-width: 821px)');
minimap.onOrder = (x, y, queue) => input.orderAt(x, y, undefined, queue);
/** The big minimap (² on AZERTY, ` on QWERTY): a larger target to move the view or send units, over the middle of
 * the screen; a left click (or drag) there moves the view and closes it, as does the key again or Escape. Drawn only while open. */
const bigMap = new Minimap(map, rig, 440);
bigMap.ground = null;
const bigBox = document.createElement('div');
bigBox.className = 'bigmap';
bigBox.hidden = true;
bigBox.append(bigMap.canvas);
document.body.append(bigBox);
bigMap.onOrder = minimap.onOrder;
// Shapes by side on the minimaps (Options): seen from our seat, none when watching.
minimap.player = bigMap.player = SPECTATE ? -1 : PLAYER;
bigMap.intercept = (x, y, queue) => hud.minimapClick(x, y, queue);
// Closes once the left button is let go (it may drag the view about first), but for an armed order Shift keeps for its next spot.
bigMap.canvas.addEventListener('pointerup', (e) => e.button === 0 && !(e.shiftKey && hud.targeting) && (bigBox.hidden = true));
const toggleBigMap = (open = bigBox.hidden) => {
  bigBox.hidden = !open || TOUCH;
  if (!bigBox.hidden) updateFog();
};
// Touch: a finger held on the minimap opens the big one while it stays down, dragging the view frame there.
if (TOUCH) {
  minimap.relay = bigMap;
  bigMap.aimFrame = true; // its aim the view's frame, which the finger does not hide (the user, 11/12 and 12/12)
  minimap.onHold = (open) => {
    bigBox.hidden = !open;
    if (open) updateFog();
  };
}
minimap.canvas.title = 'Carte (² ou ` : agrandir)';
window.addEventListener('keydown', (e) => {
  if ((e.target as HTMLElement).closest?.('input, textarea, select')) return;
  if (e.code === 'Backquote') {
    e.preventDefault();
    toggleBigMap();
  } else if (e.key === 'Escape' && !bigBox.hidden) {
    e.stopImmediatePropagation();
    toggleBigMap(false);
  }
}, true);
hud.ping = (x, y) => {
  minimap.ping(x, y);
  bigMap.ping(x, y);
};
hud.focus = (x, y) => rig.lookAt(x, y);
minimap.intercept = (x, y, queue) => hud.minimapClick(x, y, queue);
const fxScene = new Scene();
const effects = new Effects(fxScene, scene, map, audio);
effects.muzzle = (id, second, toward) => units.muzzle(id, second, toward);
effects.boreAlong = (id, way, hold) => units.boreAlong(id, way, hold);
effects.boreOf = (id) => units.boreOf(id);
effects.arcs = (id) => units.arcs(id);
effects.aimAt = (id) => units.aimAt(id);
effects.shift = (id) => units.shift(id);
effects.top = (id) => units.top(id);
effects.model = (id) => units.model(id);
effects.body = (id) => units.body(id);
effects.centre = (id) => units.centre(id);
effects.glow = (id, color, k) => units.glowAt(id, color, k);
effects.mouthRing = (id, k) => units.ringAt(id, k);
effects.nozzles = (id) => units.nozzlesAt(id);
effects.hand = (id, h, side, fwd, radius) => units.handAt(id, h, side, fwd, radius);
effects.mouthDir = (id) => units.mouthDir(id);
effects.foeAt = (id) => units.foeAt(id);
effects.gunPoint = (id) => units.gunPoint(id);
effects.bone = (id, name) => units.boneAt(id, name);
effects.bowLine = (id) => units.bowLineAt(id);
effects.skin = (id, material, near) => units.skinAt(id, material, near);
effects.player = PLAYER;
effects.allSeeing = units.allSeeing = SPECTATE;
effects.hammer = (id) => units.hammerAt(id);
effects.tip = (id) => units.tipAt(id);
units.onHammer = (at) => effects.thorImpact(at);
units.onGodFall = (chest, h) => effects.godFall(chest, h);
units.onHome = (at) => effects.homeArrive(at);
units.onRaise = (at) => effects.raise(at);
units.onHatch = (at, size) => effects.hatch(at, size);
effects.density = GFX.particles;
hammerLite.value = GFX.lite;
poseLite.value = GFX.lite;
effects.eye = rig.camera;
setFxLite(GFX.particles < 1);
const overlay = new Overlay(map);
const orderMarks = new OrderMarks(scene, map);
orderMarks.runes = factions[PLAYER] === 'dieux'; // its marks in runes, as its selection rings (render/rune-ring.ts)
const marks = new Marks(scene, map);
overlay.top = (id, built) => units.top(id, built);
overlay.shift = (id) => units.barShift(id);
hud.top = overlay.top;
hud.shift = overlay.shift;
// The touch interface shares the experimental one's bubble, production list and build tree (hud-alt.ts).
hud.alt = input.alt = SCROLL.alt || TOUCH;
hud.mobile = input.mobile = TOUCH;
hud.glide = (px) => {
  // The view slides down `px` in 0.2 s, easing out (DECISIONS.md 2: room for the bubble above a building).
  const start = performance.now();
  let done = 0;
  const step = (now: number) => {
    const f = Math.min(1, (now - start) / 200);
    const want = px * (1 - (1 - f) * (1 - f));
    rig.panPixels(0, want - done);
    done = want;
    if (f < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
};
input.rattack = SCROLL.rattack;
input.army = TOUCH ? SCROLL.armytap : SCROLL.alt && SCROLL.army;
overlay.player = SPECTATE ? -1 : PLAYER;
overlay.thick = TOUCH;
const power = new PowerNet(scene, map, fog, factions.includes('z'));
const paving = new Paving(scene, map, fog, QUALITY_LEVEL !== 'basse', biome.paleGround, pools);
const modulePlaces = new ModulePlaces(scene, map);
document.body.insertBefore(overlay.canvas, renderer.domElement.nextSibling);

/** Copies the player's fog of war to the terrain and minimap. */
function updateFog(): void {
  const t0 = performance.now();
  fogRevealed = revealed();
  fogDirty = false;
  const vision = world.vision[PLAYER].tiles;
  const tiles = fogRevealed ? vision.map(() => 2) : vision;
  const scenery = fogRevealed ? tiles : sceneryVision(tiles);
  updateFogTexture(fog, scenery);
  if (pools?.mapped) {
    const mine = world.players[PLAYER].team;
    pools.outerFog(scenery, [...world.entities.values()].filter((e) => e.owner >= 0 && 'sight' in e.def && world.players[e.owner].team === mine).map((e) => [e.x / FP, e.y / FP, world.sightRadius(e)]), fogRevealed);
  }
  if (map.border) {
    const mine = world.players[PLAYER].team;
    updateBorderFog(map, scenery, [...world.entities.values()].filter((e) => e.owner >= 0 && 'sight' in e.def && world.players[e.owner].team === mine).map((e) => [e.x / FP, e.y / FP, world.sightRadius(e)]), fogRevealed);
  }
  minimap.fog(tiles, scenery);
  if (!bigBox.hidden) bigMap.fog(tiles, scenery);
  rec.add('fog', performance.now() - t0);
}

/** Bac à sable: where each camp's view was left. */
const lookedAt: Record<number, [number, number]> = {};
/** Bac à sable: the page turned to the other camp, once the simulation has passed the player to it (a `camp` order):
 * its interface, its fog, its colours of friend and foe; the view goes to its headquarters, then where it was left. */
function playAs(side: number): void {
  lookedAt[PLAYER] = [rig.target.x, rig.target.z];
  setPlayer(side);
  dressPage();
  hud.playAs(side);
  minimap.player = bigMap.player = effects.player = overlay.player = PLAYER;
  orderMarks.runes = factions[PLAYER] === 'dieux';
  units.reset();
  power.reset();
  updateFog();
  const hq = baseOf();
  const at = lookedAt[side] ?? (hq && [hq.x / FP + 2, hq.y / FP + 2]);
  if (at) rig.lookAt(...(at as [number, number]));
}
/** The main base: our headquarters, else our oldest building still standing. */
function baseOf(): Entity | undefined {
  const own = [...world.entities.values()].filter((e) => e.owner === PLAYER && e.def.kind === 'building');
  return own.find((e) => e.type === FACTIONS[factions[PLAYER]].hq) ?? own[0];
}

const camera = cameraControls(renderer.domElement, rig, hud, input, () => paused);
const keys = camera.keys;

// Never 0 by 0: a page opened hidden (a background tab, a closed panel) has no size yet, and render targets of size 0
// make WebGL complain (« dimensions not positive »). The resize on showing gives the real size.
const viewW = () => Math.max(1, window.innerWidth);
const viewH = () => Math.max(1, window.innerHeight);
let renderWidth = viewW();
let renderHeight = viewH();
renderer.setSize(renderWidth, renderHeight);
const rain = painted ? new Rain() : null;
if (rain) fxScene.add(rain.mesh);
const post = new Post(renderer, scene, fxScene, rig.camera, GFX.post !== 'off', GFX.post === 'light', biome.warmShadows, biome.sanctuary && !DA ? 1 : 0); // (on trial, render/da.ts: a pale sanctuary, its own soft frame enough)
/** What shows in play with a material never drawn waits out of the picture while its programs compile (firstdraw.ts). */
const firstDraw = new FirstDraw(renderer);
post.xray = GFX.xray;
post.veiled = () => units.veiled();
if (!GFX.ao && !params.has('ao')) post.noOcclusion(); // `?ao`: kept, to compare
// A phone or a tablet below the haute level: neither the silhouettes behind buildings nor the ink lines, each a draw or
// two of the whole scene (the user's go, 09/12, after his iPhone's recordings). `?ink` and `?xray` keep them, to compare.
if (TOUCH && QUALITY_LEVEL !== 'haute') {
  if (!params.has('xray')) post.xray = false;
  if (!params.has('ink')) post.noInk();
}
// `?nograde`: the pool rooms without their colour grade (to measure the decor against its mockup again).
if (pools) post.bloomAbove(1.6, 0.05, 0.35);
if (pools && !params.has('nograde')) post.grade(pools.grade());
const resize = () => {
  renderWidth = viewW();
  renderHeight = viewH();
  adaptive?.setTop(pixelRatio());
  renderer.setPixelRatio(adaptive?.ratio ?? pixelRatio()); // the basse level's depends on the window's size
  renderer.setSize(renderWidth, renderHeight);
  post.setSize(renderWidth, renderHeight);
  if (TOUCH) rig.update(renderWidth / renderHeight);
};
let mobileResizePending = false;
window.addEventListener('resize', TOUCH ? () => { mobileResizePending = true; } : resize);
/** Each change of the adaptive density, [tick, density], for the measures file. */
const densities: [number, number][] = [];

const TICK = 1 / TICK_RATE;
const clock = new Clock();
// Back on the page, alone: the match goes on from where it stood, the time away not caught up in the first frame drawn
// (a quarter of a second of simulation at once held it 92 to 95 ms on the user's Mac, 27/12). Online it is owed to the others.
document.addEventListener('visibilitychange', () => !net && !document.hidden && clock.getDelta());
let acc = 0;
// Pause menu (with the controls) and tool buttons.
let paused = false;
const tools = document.createElement('div');
tools.className = 'tools';
tools.innerHTML = TOOLS_HTML;
if (SANDBOX && slots.length > 1) tools.insertAdjacentHTML('beforeend', CAMP_TOOL_HTML);
const pause = document.createElement('div');
pause.className = 'pause';
pause.hidden = true;
pause.innerHTML = PAUSE_HTML;
// Online, a match is started over only from its end (the rematch, both agreeing), never from the pause menu.
if (link) pause.querySelector<HTMLElement>('[data-p="restart"]')!.hidden = true;
// Idle workers, idle buildings, every queue at a glance, army and base: on phones only (Adrien 23/12; computers keep F2 and F3).
if (TOUCH) tools.append(hud.idle, hud.idleProd, hud.prodToggle);
else for (const t of tools.querySelectorAll('[data-t="army"], [data-t="home"]')) t.remove();
tools.append(hud.groups);
document.body.append(tools, pause);
const helpText = pause.querySelector<HTMLElement>('.help')!;
const setPaused = (on: boolean) => {
  paused = on;
  if (on) chat?.close(); // the menu takes the keys
  if (on) (hud.tip.hidden = true), (hud.tipPinned = null); // a pinned tooltip must not hide the menu
  if (on) pointer.release(); // the menu wants the real cursor
  else pointer.take();
  // The Z's LCD screen shows the match's time in its title band (game/hud-z-lcd.css).
  if (on) pause.querySelector<HTMLElement>('h2')!.dataset.t = hud.bar.querySelector('.clock')?.textContent ?? '';
  pause.hidden = !on;
  if (!on) helpText.hidden = pauseOptions.hidden = true;
};
// The graphics context lost (an iPhone under memory pressure, a driver reset): nothing is drawn any more while the
// match went on unseen. Alone, the match pauses (its menu is there when the picture is back); online it cannot (the
// other side plays on, and this side's steps must go on for it): a message only. three takes the context back by
// itself; should it not come back, the page is offered again.
const lostBanner = document.createElement('div');
lostBanner.className = 'net-banner ctx-lost';
lostBanner.hidden = true;
lostBanner.innerHTML = `<h2>Affichage perdu</h2><p>${net ? 'La partie continue : l’image revient dès que possible.' : 'La partie est en pause : l’image revient dès que possible.'}</p><button hidden>Recharger la page</button>`;
lostBanner.querySelector('button')!.onclick = () => {
  keepForResume(); // the match goes on from here on the page loaded again
  page.resumes = RESUMABLE;
  leave(() => location.reload()); // the game's own button: no measures saved by themselves on the way out
};
document.body.append(lostBanner);
let lostTimer = 0;
/**
 * The page is left for another of the game (a match launched from the title screen, « Quitter », « Rejouer »): its
 * scene is given back to the graphics chip at once, not when the browser gets round to dropping the page. On an
 * iPhone a match loaded twice in a row (backlog 239, the user 06/12): most likely the tab killed for want of memory
 * while the match loaded with the title screen's scene (a whole match behind the menu) still held, then loaded again
 * by Safari. Never a match under way that the game is not leaving itself: a browser that hides the page without
 * leaving it would lose the game. Left by the game itself, given back sooner still: before the browser is asked
 * (game/leave.ts).
 */
let released = false;
page.release = () => {
  if (released) return;
  released = true;
  renderer.domElement.style.visibility = 'hidden'; // some browsers draw a broken picture in place of a lost one
  renderer.setAnimationLoop(null);
  renderer.forceContextLoss();
  renderer.dispose();
};
window.addEventListener('pagehide', () => (ATTRACT || page.leaving) && page.release());
// Back by the browser's « previous page », kept whole but for its picture: loaded again rather than shown black.
window.addEventListener('pageshow', () => released && location.reload());
renderer.domElement.addEventListener('webglcontextlost', () => {
  if (!released) rec.happened('contextLost');
  if (ATTRACT || released) return; // the title screen: a backdrop only; a page being left: given back on purpose
  if (!net && !paused) setPaused(true);
  lostBanner.hidden = false;
  lostTimer = window.setTimeout(() => (lostBanner.querySelector('button')!.hidden = false), 3000);
});
renderer.domElement.addEventListener('webglcontextrestored', () => {
  rec.happened('contextRestored');
  clearTimeout(lostTimer);
  lostBanner.hidden = true;
  lostBanner.querySelector('button')!.hidden = true;
});
const pauseOptions = pause.querySelector<HTMLElement>('.pause-options')!;
// Sliders follow the hand (input); boxes and lists take their change once (both events fire for them: a Bac à
// sable box sent its order twice).
pauseOptions.addEventListener('input', (e) => (e.target as HTMLInputElement).type === 'range' && controlChange(e.target as HTMLInputElement));
pauseOptions.addEventListener('change', (e) => (e.target as HTMLInputElement).type !== 'range' && controlChange(e.target as HTMLInputElement));
tools.addEventListener('click', (e) => {
  const t = (e.target as HTMLElement).closest<HTMLElement>('[data-t]')?.dataset.t;
  if (t === 'menu') setPaused(!paused);
  if (t === 'camp') issue({ player: PLAYER, kind: 'camp', ids: [] });
  if (t === 'army') input.selectArmy();
  if (t === 'home') {
    const base = baseOf();
    if (base) rig.lookAt(base.x / FP, base.y / FP);
  }
});
// The pause menu and the end-of-game banner share these actions.
let pressedAt = 0;
/** The match's analysis shown, on the way from its end to the menu. */
let analysed = false;
window.addEventListener('pointerdown', () => (pressedAt = performance.now()), true);
guardTaps();
document.addEventListener('click', (e) => {
  const button = (e.target as HTMLElement).closest<HTMLElement>('.pause [data-p], .hud-banner [data-p], .net-banner [data-p]');
  // A finger already down as the match ended, lifted where « Rejouer » came up: not a press (it relaunched the match,
  // over and over when watching the AI on a phone).
  if (button?.closest('.hud-banner') && pressedAt < hud.endShownAt) return;
  const p = button?.dataset.p;
  if (p === 'resume') setPaused(false);
  // Out of a match that goes on: the rest is watched, the end banner still comes at its end.
  else if (p === 'watch') {
    hud.banner.hidden = true;
    hud.outUp = false;
  }
  // One section open at a time: opening one folds the other.
  else if (p === 'help') {
    helpText.hidden = !helpText.hidden;
    if (!helpText.hidden) pauseOptions.hidden = true;
  } else if (p === 'options') {
    // Built on opening, so the fields show the values in force.
    if (pauseOptions.hidden) pauseOptions.innerHTML = sandboxFields(world) + controlFields(true) + perf.field();
    pauseOptions.hidden = !pauseOptions.hidden;
    if (!pauseOptions.hidden) helpText.hidden = true;
  }
  else if (p === 'dummy') {
    const type = pauseOptions.querySelector<HTMLSelectElement>('[data-dummy]')!.value;
    (button as HTMLButtonElement).disabled = true; // its model on the way
    loadDummies([type]).then(() => {
      setPaused(false);
      hud.dummy = type;
      hud.setTargeting(true, false, 'dummy');
    }, () => {
      (button as HTMLButtonElement).disabled = false;
      button!.textContent = 'Chargement impossible : réessayer';
    });
  }
  else if (p === 'fullscreen') toggleFullscreen();
  else if (p === 'restart' && !net) {
    leave(() => location.reload());
  }
  else if (p === 'restart' && link && !button?.closest('.hud-banner')) return;
  else if (p === 'restart' && link && !netGame.rematchAsked) {
    netGame.rematchAsked = true;
    button!.textContent = 'Revanche : en attente de votre adversaire…';
    link.again();
  } else if (p === 'restart' && link) return;
  else if (p === 'replay') {
    keepForResume(); // a download's sheet over the game may make the browser end the page
    downloadReplay(REPLAY ? replaySource(REPLAY) : sealed('ongoing')); // watching one: the file itself, whole
  }
  else if (p === 'perfrec') saveMeasures();
  // From the end of a match, or quitting it from the pause menu, the way to the menu goes through its analysis (the
  // user's choices of 2026-11-24).
  else if (p === 'quit' && recap && button?.closest('.hud-banner, .pause') && !analysed) {
    analysed = true;
    // Online, quitting from the pause menu leaves first, at once: the other side wins by it rather than waiting on us
    // while we read. The match stops here; the analysis shows what was recorded so far.
    if (link && button.closest('.pause') && !netGame.netOver) {
      netGame.netOver = true;
      netGame.stopNetClock?.();
      link.leave();
    }
    // From the end banner, its other buttons come along to the analysis' bar; from the pause menu, its measures button.
    const fromBanner = !!button.closest('.hud-banner');
    const others = fromBanner ? [...button.parentElement!.querySelectorAll<HTMLElement>('button[data-p]')].filter((b) => b !== button) : [];
    const more = analysisMore(fromBanner, others, pause.querySelector<HTMLElement>('[data-p="perfrec"]'), rec.on);
    void askPersist(); // a calm moment, on a click: keep the game's files on this device
    showRecap(recap, world, world.players.slice(0, recap.totals.length).map((q) => FACTIONS[q.faction].name), () => button.click(), more);
  }
  else if (p === 'quit' || p === 'restart') {
    link?.leave();
    leave(() => (location.search = keepDa(`?biome=${biome.id}&camp=${myFaction}&adversaire=${foeFaction}&map=${MAP.id}`)));
  }
});
// Captured first: while paused, game hotkeys do nothing; F1, F10 and Escape close the menu.
window.addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'F1' || e.key === 'F10' || (paused && e.key === 'Escape')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (!ATTRACT) setPaused(!paused);
    } else if (paused) e.stopImmediatePropagation();
  },
  { capture: true },
);
for (const type of ['pointerdown', 'pointerup']) window.addEventListener(type, () => audio.start());
// Menus: a soft blip on every button and choice made, a discreet tick on opening a list or a top-bar button.
document.addEventListener('click', (e) => {
  const t = e.target as HTMLElement;
  if (t.closest('.menu button, .pause-box button, .hud-banner button')) audio.play('menu');
  else if (t.closest('.menu select, .tool')) audio.play('click');
});
document.addEventListener('change', (e) => {
  if ((e.target as HTMLElement).closest('.menu')) audio.play('menu');
});

// The loading screen (index.html) fills as the models arrive and lifts once the first pictures are drawn.
const loading = document.getElementById('loading');
/**
 * The loading bar's share of each stage, as long as it takes (prod build, phone-sized, CPU slowed 4 times, 10/12: 44 %,
 * 26 % and 28 % of the time): the page and its scripts up to the first model in (nothing is drawn meanwhile: the bar
 * shows it in one step), the models and decor, then the match's warm-up (its shaders, portraits, first picture). It
 * reaches the end only as the match is playable: before, it stood full through the whole warm-up, a third of the wait.
 */
const BAR = { start: 0.35, models: 0.6, warm: 0.97 };
let barAt = 0;
/** The bar moved on to `p`, never back. */
const bar = (p: number) => {
  if (p <= barAt) return;
  barAt = p;
  loading?.style.setProperty('--p', String(p));
};
/** Title screen: the longest the loading screen waits for the menu's fonts and the scene behind it. */
const TITLE_WAIT_MS = 6000;
/** Title screen: settled once the fonts the menu asked for are in (or failed). */
let menuFonts: Promise<void> = Promise.resolve();
// Only the models this page can show: the title scene's own, or in a match every type of the factions playing and the neutral ones.
const shown = ATTRACT
  ? [...new Set([...world.entities.values()].flatMap((e) => [e.type, `${e.type}mob`, e.type.replace(/mob$/, '')]).filter((t) => t in DEFS))] // with the form an Yggdrasill turns into (uprooted, planted)
  : Object.keys(DEFS).filter((t) => DEFS[t].kind !== 'upgrade' && (!('faction' in DEFS[t]) || factions.includes(DEFS[t].faction)));
/** With the modules a Z unit carries, a camp of its own or not. */
const withWeapons = (types: string[]) => (types.some((t) => (DEFS[t] as { faction?: string } | undefined)?.faction === 'z') ? [...types, ...WEAPON_MODELS] : types);
/** Bac à sable: the inert units placed in a match watched or taken up again, their models loaded with the rest. */
for (const [, cmds] of REPLAY?.ticks ?? RESUME?.mine ?? []) for (const c of cmds) if (c.kind === 'dummy' && c.type in DEFS && !shown.includes(c.type)) shown.push(c.type);
/** The models of units of other camps, loaded as they are first placed (Bac à sable). */
const loadDummies = (types: string[]): Promise<void> => {
  const more = withWeapons([...new Set(types.flatMap((t) => [t, LOOKS[t] ?? t]))]).filter((t) => !shown.includes(t));
  return more.length ? loadModels(more).then(() => void shown.push(...more)) : Promise.resolve();
};
/** Bumped as files arrive: a loading that stops moving for STALL_MS is given up. */
let stirred = 0;
/** Debug mode: said under the loading bar once `p` is in (perf.ts loading). */
const told = <T,>(what: string, p: T): T => {
  void Promise.resolve(p).then(() => perf.loading(`${what} : chargé`), () => {});
  return p;
};
perf.loading('Modèles, décor');
const loaded = VIDEO ? Promise.resolve([]) : Promise.all([
  loadModels([...withWeapons(shown), ...shown.flatMap((t) => LOOKS[t] ?? []), ...MINERAL_VARIANTS], (done, total, type) => {
    stirred++;
    bar(BAR.start + (BAR.models - BAR.start) * (done / total));
    perf.loading(`Modèle ${done}/${total} : ${type}`);
  }),
  ...(factions.includes('dieux') ? [Owls.load().catch(() => {})] : []), // without it, its first watch loads it
  told(`Décor (${biome.id})`, decor.load(scene, (m) => fogMaterial(m, fog, map))),
  ...(borderDecor ? [borderDecor.load(scene, (m) => fogMaterial(m, fog, map))] : []),
  painted && told('Ville de nuit', painted.load(renderer).catch((e: Error) => Promise.reject(new Error(`Ville de nuit : ${e.message}`)))),
]);
void loaded.finally(doneHd).catch(() => {}); // the HD transcoder is not needed once everything is in
const STALL_MS = 30_000;
/** A match's files, given up on a failure or a stall: said with the file at fault, « Réessayer » and « Menu principal ».
 * (The title screen does not wait: its menus work without the scene behind them.) */
const ready = ATTRACT
  ? loaded
  : Promise.race([
      loaded,
      new Promise<never>((_, fail) => {
        let seen = -1;
        let since = performance.now();
        const timer = setInterval(() => {
          const now = performance.now();
          const moved = stirred + (painted ? -painted.waiting.size : 0);
          if (moved !== seen) [seen, since] = [moved, now];
          else if (now - since > STALL_MS) {
            clearInterval(timer);
            const what = painted?.waiting.size ? `Ville de nuit : ${[...painted.waiting].join(', ')}` : 'les modèles et le décor';
            fail(new Error(`Rien n'arrive depuis ${STALL_MS / 1000} s (${what}).`));
          }
        }, 1000);
        loaded.finally(() => clearInterval(timer)).catch(() => {});
      }),
    ]).catch((e: Error) => {
      loadFailed(e.message);
      return new Promise<never>(() => {}); // the match never starts behind it
    });
function loadFailed(why: string): void {
  // Online, the match is called off: the other side is told at once (it would wait for orders that never come), and
  // only the menu is offered (a page reloaded would find the match over).
  link?.leave();
  document.getElementById('crash')?.remove();
  const d = document.createElement('div');
  d.id = 'crash';
  d.style.cssText = 'position:fixed;inset:0;z-index:99;display:grid;place-content:center;justify-items:center;gap:12px;padding:24px;background:#05070d;color:#dceaff;font:16px system-ui;text-align:center';
  d.innerHTML = `<b style="font-size:22px">Chargement de la partie impossible</b><div style="opacity:.7;max-width:640px;word-break:break-word"></div><div style="display:flex;gap:12px">${link ? '' : '<button data-l="retry">Réessayer</button>'}<button data-l="menu">Menu principal</button></div>`;
  d.children[1].textContent = link ? `${why} La partie en ligne est annulée.` : why;
  for (const b of d.querySelectorAll('button')) b.style.cssText = 'padding:10px 22px;font:600 16px system-ui;cursor:pointer';
  d.addEventListener('click', (e) => {
    const l = (e.target as HTMLElement).closest<HTMLElement>('[data-l]')?.dataset.l;
    page.leaving = true;
    if (l === 'retry') leave(() => location.reload());
    else if (l === 'menu') leave(() => (location.search = keepDa(`?biome=${biome.id}&camp=${myFaction}&adversaire=${foeFaction}&map=${MAP.id}`)));
  });
  document.body.append(d);
}
ready.then(() => {
  bar(BAR.models);
  rec.loaded('models');
});
/** On trial (backlog 764): from the menu, the programs of the match picked there, then of the last camps played (render/menuwarm.ts). */
let picked: Choice | null = null;
function prepareMatch(): Promise<void> {
  const last = factions.filter((f, i) => factions.indexOf(f) === i);
  const haze = new Fog(SANCTUARY_HAZE, 90, 150);
  let late: [string, LateWarm] | null = null; // one at a time: each holds a world
  const typesOf = (f: Faction) => Object.keys(DEFS).filter((t) => !['upgrade', 'resource'].includes(DEFS[t].kind) && (DEFS[t] as { faction?: string }).faction === f);
  const rank = (t: string) => techDepth(t) * 1e6 + priceOf(t);
  renderer.capabilities.getMaxAnisotropy(); // asked once by three, at its first picture: 105 ms with the graphics chip at work, none now
  const state = { made: [] as string[] };
  if (import.meta.env.DEV) Object.assign((window as unknown as { xcraft: object }).xcraft, { renderer, menu: state });
  return warmInMenu({
    gl: renderer.getContext() as WebGL2RenderingContext,
    plans: () => [...(picked?.camps.length ? [picked] : []), { camps: last, haze: picked?.haze ?? !!biome.sanctuary }],
    items: ({ camps }) => {
      const all = camps.flatMap((f, i) => typesOf(f).map((t): [string, number] => [t, i])).sort((a, b) => rank(a[0]) - rank(b[0]));
      // last what stands there from the start, made behind the loading screen anyway
      const atStart = (t: string) => camps.some((f) => t === FACTIONS[f].hq || t === FACTIONS[f].worker);
      return [...all.filter(([t]) => !atStart(t)), SPELLS, ...all.filter(([t]) => atStart(t))];
    },
    late: (c) => {
      scene.fog = c.haze ? haze : null; // the title screen's scene is not drawn: a film stands for it
      const key = c.camps.join();
      if (late?.[0] !== key) {
        const sides = { map, players: c.camps.map((faction) => ({ faction })) } as unknown as typeof world;
        late = [key, new LateWarm({ renderer, scene, world: sides, units, selected: input.selected, player: 0, sees, seenAt, rig, sun, sunOffset: SUN_OFFSET, post, ghosts: true, pictures: false }, [], [])];
      }
      return late[1];
    },
    load: (t) => (state.made.push(t), loadModels([...withWeapons([t]), ...(LOOKS[t] ? [LOOKS[t]] : []), ...siteFiles(t)], undefined, () => new Promise((r) => requestAnimationFrame(r)))),
    drop: dropModels,
    held: () => renderer.info.programs?.length ?? 0,
  });
}
if (!ATTRACT) {
  // Every portrait the match can show is readied behind the loading screen (render/portrait.ts). On a phone or tablet,
  // only our own side's and the neutral ones (below): the page's memory is short there (a long game loaded again by
  // itself, the user 08/12). An opponent's portrait is readied at the first click on one of its units. The scene's own warm-up
  // takes them all.
  const portraits = world.players.flatMap((p, i) => shown.filter((t) => (!('faction' in DEFS[t]) ? i === 0 : DEFS[t].faction === p.faction)).map((t): [string, number] => [t, 'faction' in DEFS[t] ? i : -1]));
  // Never waited for more than 3 s: a page the browser does not draw (a tab opened behind, never shown) may never
  // finish compiling shaders, and its match, so the other player's too, would not start until it is shown.
  // Online that is 3 s, the other player waiting; alone it is 20 s: a slow graphics chip (an Intel HD compiles a
  // program in a tenth of a second or more) was cut off at 3 s and compiled the rest in play, a frame held half a
  // second each time something was first seen. Cut off, the warm-up stops there (`stop`): it never runs over the match.
  let waited = false;
  /** When the loading screen stops waiting: every step of the warm-up is held to it, the ones that cannot be cut short
   * (the paving's texture, a pass of drawing) asked before they begin. */
  const limit = net ? 3000 : 20000;
  let deadline = Infinity;
  const late = () => waited || performance.now() >= deadline;
  /** Settled as the loading screen stops waiting, the warm-up done or not. */
  let started = () => {};
  const stopped = new Promise<void>((r) => (started = r));
  // Then the match's first picture, drawn once behind the loading screen: the power network and the paving as they
  // stand, and the post-processing's own programs and buffers, which the first frame in play built (80 to 130 ms).
  /** The warm-up's share of the bar, `f` from 0 to 1. */
  const warming = (f: number) => bar(BAR.models + (BAR.warm - BAR.models) * f);
  const rehearse = () => {
    if (late()) return;
    power.update(world, sees, inSight, false, (o) => !SPECTATE && world.hostile(o, PLAYER));
    if (late()) return;
    paving.update(world, sees);
    if (!late()) post.render();
  };
  /**
   * The HUD's pieces never shown yet, shown once under the loading screen (point 376): the pause menu with its controls
   * (the side's fonts and pictures fetched and decoded, their first layout) and the selection panel's portraits of our
   * units on the map (its canvas sized, its subject framed: a read back from the graphics chip). Two frames, no more: framing
   * every type of ours here cost the loading a second (CPU slowed 4 times) for 30 ms saved at each first pick.
   */
  const firstShow = async () => {
    pause.hidden = helpText.hidden = false;
    // Each kind of unit of ours on the map at the start (workers, a Dieux side's god): what is picked first.
    for (const type of new Set([...world.entities.values()].filter((e) => e.owner === PLAYER && e.def.kind === 'unit').map((e) => e.type))) {
      hud.portrait.show(type, PLAYER);
      hud.portrait.canvas.hidden = false;
      hud.portrait.render();
    }
    hud.portrait.show(null);
    hud.portrait.canvas.hidden = true;
    const frame = () => new Promise((r) => requestAnimationFrame(r));
    await Promise.race([frame().then(frame), new Promise((r) => setTimeout(r, 500))]);
    pause.hidden = helpText.hidden = true;
  };
  const warmed = (p: Promise<void>) => Promise.race([p.catch(() => {}), new Promise<void>((r) => setTimeout(r, limit))]).then(() => {
    waited = true;
    started();
  });
  const warmLater = (rest: [string, number][], gods: [string, number][] = []) =>
    new LateWarm({ renderer, scene, world, units, selected: input.selected, player: PLAYER, sees, seenAt, rig, sun, sunOffset: SUN_OFFSET, post, ghosts: !SPECTATE, pictures: !TOUCH || QUALITY_LEVEL === 'haute' }, rest, gods);
  /** The building sites' own models (site-states.ts), loaded once the match has begun, never waited for: a site begun
   * before they are in keeps the common scaffolding. Then readied as the warm-up's rest is. */
  const loadSites = async () => {
    const sites = portraits.filter(([t]) => siteFiles(t).length);
    if (!sites.length) return;
    await loadModels([...new Set(sites.flatMap(([t]) => siteFiles(t)))]);
    if (lateWarm) lateWarm.first(sites);
    else lateWarm = warmLater(sites);
  };
  ready.then(async () => {
    if (RESUME) await catchUp(RESUME);
    deadline = performance.now() + limit;
    return warmed((async () => {
      await new Promise((r) => setTimeout(r)); // the timer armed first: what follows runs inside the wait
      perf.loading('Pavage des Humains');
      if (factions.includes('humains') && !late()) paving.warm();
      await breathe();
      warming(0.05);
      perf.loading('Portraits, shaders de la partie');
      // Each begins with work of its own before it first waits: the time is asked again between them.
      const faces = late() ? undefined : hud.portrait.prewarm(TOUCH ? portraits.filter(([, owner]) => owner === PLAYER || owner < 0) : portraits, late, !TOUCH || QUALITY_LEVEL === 'haute');
      // Only the types on the map at the start (the user 09/12, loading path 1); the rest of the catalogue and the gods'
      // light are readied in play, on calm frames (LateWarm, prewarm.ts): every Dieux unit's, not only the gods' (a
      // god's death, but also any Dieux unit coming in, as units.ts godRoots; Fable's review of 0.9.256: the Esprit).
      const here = new Set([...world.entities.values()].map((e) => `${e.type}:${e.owner}`));
      const onMap = (t: string, owner: number) => here.has(`${t}:${owner}`) || (owner < 0 && [...here].some((k) => k.startsWith(`${t}:`)));
      const now = portraits.filter(([t, o]) => onMap(t, o));
      lateWarm = warmLater(portraits.filter(([t, o]) => !onMap(t, o)), [SPELLS, ...now.filter(([t]) => DEFS[t].kind === 'unit')]); // the spells, and the units' looks under them: behind the loading screen, a first game's was 1 to 3 s longer
      await breathe();
      const shapes = late() ? undefined : compileScene({ renderer, scene, world, units, selected: input.selected, player: PLAYER, sees, seenAt, rig, sun, sunOffset: SUN_OFFSET, post, effects, extras: [...power.samples(), ...rubbleSamples(), ...(factions.includes('isdaris') ? placeSamples() : []), ...(factions.includes('z') ? footSamples() : [])], stop: late, stopped, ghosts: !SPECTATE, progress: (f) => warming(0.05 + 0.85 * f) }, now).then(rehearse);
      await Promise.all([faces, shapes]);
      if (!late()) await firstShow();
      warming(1);
      rec.loaded('warm');
    })());
  }).then(start).then(() => {
    const sites = loadSites().catch(() => {});
    if (import.meta.env.DEV) Object.assign((window as unknown as { xcraft: object }).xcraft, { sites });
  });
  if (!net) ready.then(() => countMatch(REPLAY ? 'replay' : SPECTATE ? 'spectateur' : 'ia', MAP.id, factions[PLAYER]));
} else {
  countTitle();
  document.body.classList.add('attract');
  // Shaders compiled in the background (parallel compile where the browser has it) rather than in one long first frame.
  if (VIDEO) {
    // No scene drawn: the film behind the menu (game/backdrop.ts)
    renderer.domElement.style.display = 'none';
    void showVideo().then(() => menuFonts).then(() => {
      loading?.classList.add('done');
      setTimeout(() => loading?.remove(), 500);
      return HANDHELD ? undefined : prepareMatch();
    }).catch(() => {}); // the match readies its own
  } else ready.then(() => (perf.loading('Shaders de la scène du menu'), renderer.compileAsync(scene, rig.camera))).catch(() => {}).then(start);
  initMenus({
    myFaction, foeFaction, MAP, perf, DETECTED, controlFields, controlChange,
    picked: (camps, id) => (picked = { camps, haze: !!pickBiome(new URLSearchParams(), mapFile(id)).sanctuary }),
  });
  const friend = readRoom(params.get('ami') ?? '');
  const group = readRoom(params.get('groupe') ?? '');
  if (group) showGroup(document.body.appendChild(Object.assign(document.createElement('div'), { className: 'menu' })), group, params.has('hote'), readPrint(location.search));
  else if (friend) showLobby(document.body.appendChild(Object.assign(document.createElement('div'), { className: 'menu' })), friend, params.has('hote'));
  else {
    showHome();
    // Over the home menu: the HD pack's missing files, once its own scene is in; its offer (once a week at most).
    ready.finally(fetchHd).catch(() => {});
    void offerHd(QUALITY_LEVEL, TOUCH);
  }
  // The title screen's loading screen stays whole until the menu's fonts are in and the scene behind it has drawn its
  // first pictures (start), so the menu comes up at once, complete. Never longer than TITLE_WAIT_MS: past it the menu
  // is shown anyway, a thin bar along the bottom edge while the rest arrives behind it.
  menuFonts = new Promise<void>((r) => requestAnimationFrame(() => r())) // the menu laid out: its fonts asked for
    .then(() => Promise.race([document.fonts.ready, new Promise((r) => setTimeout(r, TITLE_WAIT_MS))]))
    .then(() => {}, () => {});
  setTimeout(() => {
    if (loading?.classList.contains('done')) return;
    loading?.classList.add('mini');
  }, TITLE_WAIT_MS);
}

if (document.fullscreenEnabled) { // phones too (Android; an iPhone has no fullscreen for pages)
  const button = pause.querySelector<HTMLElement>('[data-p="fullscreen"]')!;
  button.hidden = false;
  document.addEventListener('fullscreenchange', () => {
    const on = !!document.fullscreenElement;
    button.textContent = on ? 'Quitter le plein écran' : 'Plein écran';
    // Chrome and Edge let the game keep Escape (held down, it still leaves fullscreen); elsewhere it leaves at once.
    const keyboard = (navigator as Navigator & { keyboard?: { lock?: (keys: string[]) => Promise<void>; unlock?: () => void } }).keyboard;
    if (on) void keyboard?.lock?.(['Escape']).catch(() => {});
    else keyboard?.unlock?.();
  });
  // Browsers only go fullscreen on a click or key press, and loading a match reloads the page, which leaves it: with
  // the option on, a match's first press does it; the title screen's, when the page was left in fullscreen. Left during
  // the match, it does not come back, nor when the browser loads the same match again.
  const WAS_FULL = 'xcraft.wasFullscreen';
  let kept: string | null = null;
  try {
    kept = sessionStorage.getItem(WAS_FULL);
  } catch {
    // storage blocked: only the option brings it back
  }
  const was = kept === '1';
  // An online game or a replay loaded again has no RESUME, yet is the same match: there, fullscreen left stays left.
  let left = kept === '0' && !ATTRACT && !RESUMABLE && ['reload', 'back_forward'].includes(navigation());
  window.addEventListener('beforeunload', () => {
    try {
      sessionStorage.setItem(WAS_FULL, document.fullscreenElement ? '1' : left ? '0' : '');
    } catch {
      // as above
    }
  });
  document.addEventListener('fullscreenchange', () => {
    left = !document.fullscreenElement;
  });
  if (ATTRACT || RESUME || left ? was : wantsFullscreen() || was) {
    // Captured, so it runs before the map's own press (which may hold the pointer). Every kind of press, until it
    // works: Firefox (Windows) refused it from the pointer's press alone and never asked again, the bug of 2026-11-24.
    const presses = ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click', 'keydown'] as const;
    const stop = () => presses.forEach((p) => window.removeEventListener(p, enter, true));
    let tries = 0;
    const enter = (e: Event) => {
      // Not from the end screens or the pause menu: the page resizing under the finger slid its tap onto the next button.
      if (document.fullscreenElement || (e.target as Element | null)?.closest?.(GUARDED)) return;
      // Refused over and over, by clicks or keys (one held down is one try): given up, each try also keeps the pointer from
      // being held (fullscreenAsked).
      if ((e as KeyboardEvent).repeat) return;
      if ((e.type === 'click' || e.type === 'keydown') && ++tries > 3) return stop();
      fullscreenAsked = performance.now();
      toggleFullscreen();
    };
    for (const p of presses) window.addEventListener(p, enter, true);
    document.addEventListener('fullscreenchange', () => {
      if (document.fullscreenElement) stop();
    });
  }
}

/** A control field changed: kept, and live in the match. False for any other field. */
function controlChange(field: HTMLInputElement | HTMLSelectElement): boolean {
  if (accessChange(field)) return true;
  const tool = field.dataset.sandbox as SandboxTool | undefined;
  if (tool && tool in SANDBOX_TOOLS) {
    if (field.type === 'checkbox') {
      issue({ player: PLAYER, kind: 'sandbox', ids: [], tool, on: (field as HTMLInputElement).checked });
      rememberSandbox(tool, (field as HTMLInputElement).checked);
      // « Recommencer » reloads this URL: it carries this match's options as they stand now (the ones it was
      // launched with, this one switched), not the ones kept on this browser.
      const url = new URL(location.href);
      const on = new Set((url.searchParams.get('outils') ?? '').split(',').filter((t) => t in SANDBOX_TOOLS));
      if ((field as HTMLInputElement).checked) on.add(tool);
      else on.delete(tool);
      const kept = [...on].join(',');
      if (kept) url.searchParams.set('outils', kept);
      else url.searchParams.delete('outils');
      history.replaceState(history.state, '', url);
    }
    return true;
  }
  if (field.dataset.k === 'debug') {
    // One box (the user, 06/12): the readout, and the game's measures with their button in the pause menu and on the end banner.
    perf.toggle((field as HTMLInputElement).checked);
    rec.toggle((field as HTMLInputElement).checked);
    showRecButtons();
    return true;
  }
  const k = field.dataset.k as keyof Controls | undefined;
  if (!k || !(k in SCROLL_BASE)) return false;
  if (k === 'lock' || k === 'grid' || k === 'tactile' || k === 'tuck' || k === 'alt' || k === 'rattack' || k === 'army' || k === 'armytap' || k === 'rapid' || k === 'gaucher' || k === 'mute') {
    SCROLL[k] = (field as HTMLInputElement).checked;
    document.body.classList.toggle('alt', SCROLL.alt && !TOUCH);
    hud.alt = input.alt = SCROLL.alt || TOUCH;
    input.rattack = SCROLL.rattack;
    input.army = TOUCH ? SCROLL.armytap : SCROLL.alt && SCROLL.army;
    // The grid hotkeys belong to the classic gameplay, the army click to the experimental one: each offered with its own.
    for (const g of document.querySelectorAll<HTMLElement>('[data-classic]')) g.hidden = SCROLL.alt;
    for (const g of document.querySelectorAll<HTMLElement>('[data-experimental]')) g.hidden = !SCROLL.alt;
    document.body.classList.toggle('gaucher', TOUCH && SCROLL.gaucher);
    hud.buttonsKey = ''; // the card redrawn in its new form
    hud.gridKeys = SCROLL.grid && !TOUCH && !SCROLL.alt;
    if (!SCROLL.lock) pointer.release();
  } else {
    SCROLL[k] = Number(field.value);
    const out = field.nextElementSibling;
    if (out instanceof HTMLOutputElement) out.value = fmt(SCROLL[k], field.dataset.unit ?? '');
  }
  audio.level();
  saveControls();
  return true;
}

function start(): void {
  perf.loading(ATTRACT ? 'Polices du menu, premières images' : 'Premières images');
  clock.getDelta();
  showRecButtons();
  if (ATTRACT) updateFog(); // the simulation never runs to do it
  const timing: Record<string, number> = {};
  if (import.meta.env.DEV) Object.assign(window, { timing });
  let mark = 0;
  const lap = (name: string) => {
    const now = performance.now();
    timing[name] = (timing[name] ?? 0) * 0.9 + (now - mark) * 0.1;
    mark = now;
    rec.lap(name);
  };
  /** This frame's simulation steps and what they reported, for the telemetry. */
  let stepped = 0;
  const happened: Record<string, number> = {};
  /** Runs the simulation `dt` seconds on. `drawn`: false in a background tab, where nothing is shown. */
  const advance = (dt: number, drawn = true) => {
    if (!ATTRACT && !(paused && !net)) acc += dt * gameSpeed();
    while (acc >= TICK) {
      // The match is won: the world stays as it was at the winning tick (the title screen's AIs play on behind the menu).
      if (world.winner !== null && !ATTRACT) {
        acc = 0;
        break;
      }
      // Network game: wait for the other side's orders for this tick (and do not race ahead after a stall).
      if (net && (netGame.netOver || !netGame.netStarted || !net.ready(world.tick))) {
        if (netGame.netStarted && net.started && !netGame.stalledSince) netGame.stalledSince = performance.now();
        acc = Math.min(acc, TICK);
        break;
      }
      netGame.stalledSince = 0;
      // A replay stops where its game was kept (older ones, without that tick, play on).
      if (REPLAY?.endTick !== undefined && world.tick >= REPLAY.endTick) {
        acc = 0;
        // Won, the victory banner says it; else this one, where the game was left.
        if (!replayEnded && world.winner === null) {
          const why = REPLAY.end === 'network' ? 'La partie a été interrompue : connexion perdue.' : REPLAY.end === 'ongoing' ? 'Le replay a été enregistré pendant la partie.' : 'La partie a été quittée avant sa fin.';
          hud.banner.innerHTML = `<h1>Fin du replay</h1><p>${why}</p><div class="row"><button data-p="quit">Menu principal</button><button data-p="replay">Enregistrer le replay</button></div>`;
          hud.banner.hidden = false;
          hud.endShownAt = performance.now();
        }
        replayEnded = true;
        break;
      }
      // Online, the network's orders first (a group game's may hand a seat to an AI at this very tick), then its AIs'.
      const online = net && !REPLAY ? net.step(world.tick, pending) : null;
      const cmds = REPLAY ? (replayed.get(world.tick) ?? []) : online ? [...online, ...ais.flatMap((ai) => ai.think())] : [...pending, ...ais.flatMap((ai) => ai.think())];
      if (net && world.tick % 100 === 0) net.check(world.tick, fingerprint(world));
      if (cmds.length && !ATTRACT && !REPLAY) record.ticks.push([world.tick, cmds]);
      if (RESUMABLE && pending.length) mine.push([world.tick, pending]);
      world.step(cmds);
      if (RESUMABLE && world.tick % 60 === 0) keepForResume(false); // every 3 s: what a page ended without warning loses
      recap?.observe(cmds);
      if (rec.on) {
        stepped++;
        for (const ev of world.events) happened[ev.kind] = (happened[ev.kind] ?? 0) + 1;
      }
      if (world.winner !== null) {
        // The end checked against the other side's (a duel): its last ticks fall between the fingerprints every 100.
        if (net instanceof Lockstep) net.ended(world.tick, fingerprint(world));
        keepGame();
        if (RESUMABLE) dropResume();
      }
      pending = [];
      if (SANDBOX && world.players[PLAYER].inert) playAs(1 - PLAYER);
      hud.notify(world.events);
      if (drawn) units.aimShots(world);
      if (drawn) effects.collect(world, seenAt, (id) => { const u = world.entities.get(id); return !u || sees(u); });
      if (world.tick % 4 === 1) fogDirty = true;
      acc -= TICK;
      if (net?.desync != null) netGame.endNet('Désynchronisation', `${MULTI ? 'Les parties des joueurs' : 'Les deux parties'} ne sont plus identiques (tick ${net.desync}) : elle ne peut pas continuer.`);
    }
  };
  // Network game: a background tab draws nothing (the browser stops or slows its frames), but its side of the match
  // must go on, or the other player would be stuck. A worker's clock steps it then, and watches for an absent other side.
  let framed = performance.now();
  if (net)
    netGame.stopNetClock = every(50, () => {
      if (performance.now() - framed > 250) advance(Math.min(clock.getDelta(), 1), false);
      netGame.watchNet();
    });
  const frame = (elapsed: number) => {
    mark = performance.now();
    rec.begin();
    const dt = Math.min(elapsed, 0.25);
    // The pause menu stops the match on this machine (alone, or watching a replay); online both sides step together,
    // so it pauses nothing there.
    advance(dt);
    // The background network clock can finish the last vision tick before this frame.
    if (fogDirty || fogRevealed !== revealed()) updateFog();
    lap('sim');
    const [dx, dy] = camera.direction();
    if (ATTRACT) {
      // A slow loop along the diagonal: over the first base, past the armies face to face, over the second.
      const t = performance.now() / 1000 / 24;
      const along = Math.cos(t) * 30;
      const across = Math.sin(t) * 9;
      rig.lookAt(map.width / 2 - (along - across) / Math.SQRT2, map.height / 2 - (along + across) / Math.SQRT2);
    } else {
      camera.glide(dt, dx, dy);
    }
    const aspect = TOUCH ? renderWidth / renderHeight : window.innerWidth / window.innerHeight;
    // A computer can zoom out to the whole map (phones stop at TOUCH_VIEW, lighter to draw).
    if (!TOUCH) rig.maxView = rig.overview(aspect);
    if (TOUCH) rig.pixels = renderer.domElement.height;
    rig.update(aspect);
    space?.update(rig.target);
    sanctuary?.update(dt);
    if (outerSanctuary) {
      // Out of the picture (with room for its tall pieces and their shadows), it costs nothing.
      const reach = ((rig.viewHeight / 2) * (aspect + 1 / Math.sin(PITCH))) / Math.SQRT2 + 8;
      const { x, z } = rig.target;
      if ((outerSanctuary.root.visible = x < reach || z < reach || x > map.width - reach || z > map.height - reach)) outerSanctuary.update(dt);
    }
    embers?.update(dt, renderer.domElement.height / (rig.camera.top - rig.camera.bottom));
    groundLight?.update(dt, gives);
    aurora?.update(dt, wellLit); // a well's light: found, and free as last seen
    rain?.update(renderer.domElement.width, renderer.domElement.height);
    painted?.update(rig, aspect, renderer.domElement.height / rig.viewHeight, renderer);
    lavaTime.value += dt;
    daGlow?.update([...world.entities.values()].flatMap((e): Glow[] => {
      const d = e.def;
      if (d.kind !== 'building' || e.buildLeft || !(world.players[e.owner]?.team === world.players[PLAYER].team || seenAt(e.x, e.y))) return [];
      return daGlowOf(e.type, d.faction, e.x / FP, e.y / FP, d.size);
    }));
    lap('scene');
    input.prune();
    // Our units answer when picked: once per selection that gains one of them (not when one dies out of it).
    const picked = input.own().filter((u) => u.def.kind === 'unit').map((u) => u.id);
    if (picked.some((id) => !lastPicked.has(id))) answer('ack');
    lastPicked = new Set(picked);
    // What the camera sees, with a margin (shadows, tall models, and flyers: 8.2 up, a body shows about 8.3 tiles from
    // the ground point it is placed by): off it, skeletons wait (render/units.ts).
    const seen = rig.footprint();
    const [x0, x1] = [Math.min(...seen.map((p) => p.x)) - 9, Math.max(...seen.map((p) => p.x)) + 9];
    const [z0, z1] = [Math.min(...seen.map((p) => p.z)) - 9, Math.max(...seen.map((p) => p.z)) + 9];
    units.inView = effects.inView = (x, z) => x >= x0 && x <= x1 && z >= z0 && z <= z1;
    // Round the middle of the view, a third of its narrow side across: kept at full rate in a crowd (units.halfAt).
    const r = (rig.viewHeight * Math.min(1, aspect)) / 6;
    const { x: cx, z: cz } = rig.target;
    units.near = (x, z) => (x - cx) ** 2 + (z - cz) ** 2 < r * r;
    lap('select');
    const hovered = input.hovered;
    units.hoverId = !TOUCH && !ATTRACT && hovered && world.entities.has(hovered.id) && sees(hovered) ? hovered.id : null;
    units.sync(world, acc / TICK, input.selected, PLAYER, sees, seenAt);
    lap('units');
    hud.update();
    chat?.stayAbove(hud.mapSlot);
    lap('hud');
    ambientEffects(world, units, effects, sees, dt, (w) => !wellLit(w)); // a well's mist: found, and free as last seen
    pools?.update(dt);
    effects.lasting(world, sees, acc / TICK, dt);
    effects.update(dt);
    marks.update(world, sees, seenAt, acc / TICK, dt);
    const marksNow = performance.now(); // one time for both: the move's mark ends the frame the held one starts
    orderMarks.update(marksNow);
    // Where our picked units are going, marked until they are there (render only).
    const going: [number, number][] = [];
    for (const id of input.selected) {
      const o = world.entities.get(id)?.owner === PLAYER ? world.entities.get(id)!.order : null;
      if (o?.kind === 'move') going.push([o.x / FP, o.y / FP]);
    }
    orderMarks.hold(destinations(going), HELD_RADIUS * Math.max(1, rig.viewHeight / 24), marksNow);
    lap('fx');
    overlay.showAll = keys.has('Alt');
    overlay.showQueue = keys.has('Shift');
    // Setting a rally point (its button, Y): the line follows the cursor before the click.
    overlay.rallyTo = hud.targeting && hud.aimed === 'rally' ? input.aim() : null;
    overlay.draw(world, rig.camera, input.selected, sees, acc / TICK);
    lap('overlay');
    const placed = hud.placingType && (DEFS[hud.placingType] as BuildingDef).warp;
    power.update(world, sees, inSight, placed ? 'placing' : [...input.selected].some((id) => !!(world.entities.get(id)?.def as BuildingDef | undefined)?.power) ? 'selected' : false, (o) => !SPECTATE && world.hostile(o, PLAYER));
    lap('power');
    paving.update(world, sees);
    modulePlaces.update(world, sees);
    lap('paving');
    audio.frame();
    lap('audio');
    const drawn = !ATTRACT && !hud.alt && roomy.matches; // the classic console on a computer, as in the style sheets
    minimap.coords = drawn && factions[PLAYER] === 'z';
    minimap.bare = minimap.coords || (drawn && factions[PLAYER] === 'isdaris');
    minimap.draw(world, sees);
    if (!bigBox.hidden) bigMap.draw(world, sees);
    lap('minimap');
    sun.target.position.copy(rig.target);
    sun.position.copy(rig.target).add(SUN_OFFSET);
    // Zoomed out past the usual range, the shadow box may widen with the view (softer shadows, none cut off); within
    // that, it holds only what the camera sees (render/shadowfit.ts).
    const reach = 34 * Math.max(1, rig.viewHeight / MAX_VIEW);
    const far = 140 * reach / 34;
    const deeper = sun.shadow.camera.far !== far;
    sun.shadow.camera.far = far;
    if (fitShadow(sun.shadow.camera, sun.position, rig.target, seen, TO_CAMERA, 10, 2, reach) || deeper) sun.shadow.camera.updateProjectionMatrix();
    // Thor's hammer blows shake the whole view a moment, as in StarCraft II (the user, 03/12): only a blow on screen,
    // fainter towards its edges, at most one blow's worth however many land, none for players who asked their system
    // for less motion. Moved only for the drawing: picking, aiming and the view's footprint keep the still camera.
    const blow = effects.quake > 0 && !CALM.matches ? effects.quakeAt.clone().project(rig.camera) : null;
    const shook = !!blow && Math.abs(blow.x) < 1 && Math.abs(blow.y) < 1;
    if (shook) {
      const near = 1 - 0.6 * Math.max(Math.abs(blow.x), Math.abs(blow.y));
      const k = Math.min(1, effects.quake) ** 2 * near * rig.viewHeight * SHAKE;
      const t = performance.now() / 1000;
      SHAKE_V.set(Math.sin(t * 53) * k, Math.sin(t * 67 + 1.3) * k * 0.8, 0).applyQuaternion(rig.camera.quaternion);
      rig.camera.position.add(SHAKE_V);
      rig.camera.updateMatrixWorld();
    }
    decor.cull(rig.camera), borderDecor?.cull(rig.camera);
    firstDraw.hide([scene, fxScene], rig.camera, post.sceneTarget);
    post.render();
    firstDraw.show();
    units.batch.settle(renderer, rig.camera, post.sceneTarget);
    if (shook) {
      rig.camera.position.sub(SHAKE_V);
      rig.camera.updateMatrixWorld();
    }
    lap('render');
    if (rec.on) rec.end(`${rig.target.x.toFixed(2)},${rig.target.z.toFixed(2)},${rig.viewHeight.toFixed(1)}`, { tick: world.tick, ticks: stepped, events: { ...happened }, entities: world.entities.size, particles: effects.live }, unitsOnScreen);
    if (world.winner !== null) rec.close(); // the winning frame is in; what is drawn behind the banner is not measured
    stepped = 0;
    for (const k in happened) delete happened[k];
  };
  /** Units in the camera's view (only counted for a telemetry spike). */
  const unitsOnScreen = () => {
    const v = new Vector3();
    let n = 0;
    for (const e of world.entities.values()) {
      if (e.def.kind !== 'unit' || e.inside || !sees(e)) continue;
      v.set(e.x / FP, 0, e.y / FP).project(rig.camera);
      if (Math.abs(v.x) <= 1 && Math.abs(v.y) <= 1) n++;
    }
    return n;
  };
  // Dev: xcraft.frame(dt) advances one frame by hand (handy when the browser throttles animation frames).
  if (import.meta.env.DEV) Object.assign((window as unknown as { xcraft: object }).xcraft, { frame, decor, effects, fxScene, scene, input, renderer, rec, units, hud, lateStep: () => !!lateWarm?.step(), speed: setSpeed });
  // Two frames on (the first compiles the shaders), the picture is ready: the loading screen fades away.
  rec.loaded('ready');
  bar(0.99);
  requestAnimationFrame(() => requestAnimationFrame(() => {
    rec.loaded('playable');
    bar(1);
    void menuFonts.then(() => {
      loading?.classList.add('done');
      setTimeout(() => loading?.remove(), 500);
    });
  }));
  // Title screen: the scene is only a backdrop behind the menu. On phones and the basse level it is drawn at most
  // 30 times a second. It no longer holds still after a touch: that read as the backdrop freezing, and the menu
  // answers as fast without it (about 105 ms either way on a phone profile, CPU slowed 4 times).
  let lastDraw = 0;
  const capped = ATTRACT && (TOUCH || QUALITY_LEVEL === 'basse');
  renderer.setAnimationLoop((due: number) => {
    const now = performance.now();
    if (capped && now - lastDraw < 30) return;
    rec.due(due);
    lastDraw = now;
    framed = now;
    const dt = clock.getDelta();
    // Mobile viewport dimensions can settle after resize, so sync the drawing and camera before the next image.
    if (TOUCH && (mobileResizePending || renderWidth !== viewW() || renderHeight !== viewH())) {
      mobileResizePending = false;
      resize();
    }
    // Paused: the world, units and effects stand still; the picture is still drawn under the menu.
    // A network game never pauses: the other player is still playing.
    if (paused && !net) {
      decor.cull(rig.camera), borderDecor?.cull(rig.camera);
      post.render();
      rec.idle();
    }
    else {
      // Before the frame is drawn: resizing the canvas clears it, so a change made after drawing showed a blank (black)
      // picture for that frame (the user's black flashes, 05/12).
      // The frame after a pass of the warm-up's rest carries its compiling: not the machine's pace (R3).
      if (!lateJust && adaptive?.frame(dt * 1000)) {
        resize();
        densities.push([world.tick, adaptive.ratio]);
      }
      frame(dt);
      // The rest of the warm-up, a pass of one type at a time: after a frame drawn in time (LATE_CALM_S or the
      // machine's own pace), or after LATE_FORCE_S without one.
      if (!lateJust && dt < 0.25) latePace += (dt - latePace) * 0.05;
      lateJust = false;
      if (lateWarm) {
        const at = performance.now();
        if (dt < Math.max(LATE_CALM_S, latePace * LATE_PACE) || at - lateLast > LATE_FORCE_S * 1000) {
          lateLast = at;
          lateJust = true;
          if (!lateWarm.step()) {
            lateWarm = null;
            rec.loaded('warmed', true); // the warm-up's rest all ready (the measures' load.warmed)
          }
        }
      }
    }
    perf.frame(world.tick);
    rec.tail();
  });
}
