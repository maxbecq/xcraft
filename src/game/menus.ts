/** The title screen's menus: home, options, match setup, joining a friend, the friends' lobby; a match starts by loading its URL. */
import { DA, daAsked, keepDa, setDa } from '../da';
import type { Faction } from '../data';
import { addMap, DEFAULT_MAP, isImported, MAPS, MAX_IMPORTED, type MapFile, mapFile, ownImports, playedMap, receiveMap, removeMap, RETIRED } from '../maps';
import { MAP_MAX_CHARS, mapPrint, parseMap } from '../mapcheck';
import { unplayable } from '../mapplay';
import { mapCards, seatsOf, wireMaps } from '../mappicker';
import { carteParts, Confirm, GUEST_WAITS_MS, HOST_LEAVES_MS, newRoom, openLobby, readRoom, type LobbySetup } from '../net';
import type { PerfHud } from '../perf';
import { type Quality, QUALITY_KEY, QUALITY_NAMES } from '../quality';
import { BIOMES } from '../render/biome';
import { HD_KEY, wantsHd } from '../render/hd';
import { TEAM_COLORS } from '../render/models';
import { SKIPPED } from '../stats';
import { fillStorage, storageField } from '../storage';
import { openReplayFile, playReplay, readReplay, REPLAY_KEY } from './replay';
import { readPrint } from '../netmulti';
import { CHAT_HEAR, ChatRate, readChat } from '../chat';
import { ChatBox, cssColor } from './chatbox';
import { showGroupLobby } from './grouplobby';
import { openNews } from './news';
import { alone, encodeSeats, halves, teamMap } from './seats';
import { asFaction, asPick, type CampPick, drawn, FULLSCREEN_KEY, NO_FOE, PICKS, RANDOM, rememberSandbox, SANDBOX_TOOLS, sandboxRemembered, stored, toggleFullscreen, wantsFullscreen } from './settings';
import { leave } from './leave';

/** What the menus take from the page (main.ts), given once by initMenus. */
let myFaction: Faction, foeFaction: Faction, MAP: MapFile, perf: PerfHud, DETECTED: Quality;
let controlFields: (inMatch: boolean) => string;
let controlChange: (field: HTMLInputElement | HTMLSelectElement) => boolean;
/** Told what is picked, at each change: the match's programs are made ready meanwhile (render/menuwarm.ts). A camp drawn at random is left out. */
let picked: (camps: Faction[], map: string) => void = () => {};
const tell = (camps: CampPick[], map: string) => picked(camps.filter((c) => c !== RANDOM).filter((c, i, all) => all.indexOf(c) === i), map);
/** The measures' setting (« Enregistrer les performances »), kept for this browser like the other options. */
export function initMenus(page: {
  myFaction: Faction;
  foeFaction: Faction;
  MAP: MapFile;
  perf: PerfHud;
  DETECTED: Quality;
  controlFields: typeof controlFields;
  controlChange: typeof controlChange;
  picked: typeof picked;
}): void {
  ({ myFaction, foeFaction, MAP, perf, DETECTED, controlFields, controlChange, picked } = page);
}

/** A match to set up: each side's faction and who plays it, the planet, and the speed when only AIs play. */
interface Setup {
  /** SEATS seats; `control` 'none' leaves a seat empty (the third on by default). */
  sides: { faction: CampPick; control: string; team: number }[];
  /** Map id (src/maps/); it gives the planet. */
  map: string;
  speed: number;
  /** Bac à sable: no enemies at all (« Aucun »); the second side's camp stays as picked for the other matches. */
  noFoe?: boolean;
}
const CONTROLS: Record<string, string> = { none: 'Fermé', you: 'Vous', easy: 'IA facile', normal: 'IA normale', hard: 'IA difficile' };

export function readSetup(): Setup {
  const fallback: Setup = {
    sides: [
      { faction: myFaction, control: 'you', team: 0 },
      { faction: foeFaction, control: 'normal', team: 1 },
      { faction: 'humains', control: 'none', team: 2 },
      { faction: 'isdaris', control: 'none', team: 3 },
      { faction: 'z', control: 'none', team: 4 },
      { faction: 'dieux', control: 'none', team: 5 },
      { faction: 'humains', control: 'none', team: 6 },
      { faction: 'isdaris', control: 'none', team: 7 },
    ],
    map: MAP.id,
    speed: 2,
  };
  try {
    const s = JSON.parse(stored('xcraft.setup') ?? 'null') as Setup | null;
    if (s && Array.isArray(s.sides) && s.sides.length >= 2) {
      // Older saves had two seats and no teams.
      const old = s.sides;
      s.sides = fallback.sides.map((_, i) => ({ ...fallback.sides[i], ...old[i], team: old[i]?.team ?? i }));
      s.map = Object.hasOwn(MAPS, s.map) || Object.hasOwn(RETIRED, s.map) ? playedMap(s.map).id : fallback.map;
      return s;
    }
  } catch {
    // a broken entry: start over
  }
  return fallback;
}

export function showHome(): void {
  const s = readSetup();
  tell(s.sides.filter((x) => x.control !== 'none').map((x) => x.faction), s.map);
  const menu = document.querySelector('.menu') ?? document.body.appendChild(document.createElement('div'));
  menu.className = 'menu';
  menu.innerHTML = `<h1>XCRAFT</h1><p>Humains · Isdaris · Z · Dieux</p>
    <button data-m="new">Nouvelle partie</button>
    <button data-m="network">Partie réseau</button>
    <button data-m="sandbox">Bac à sable</button>
    <button data-m="editor" title="Faire ses cartes : relief, ressources, joueurs, déclencheurs. À la souris et au clavier.">Éditeur de cartes</button>
    <button data-m="options">Options</button>
    <button data-m="quit">Quitter</button>
    <div class="row">
      ${stored(REPLAY_KEY) ? '<button data-m="last-replay">Revoir la dernière partie</button>' : ''}
      <button data-m="open-replay">Ouvrir un replay…</button>
      <button data-m="news">Nouveautés</button>
    </div>
    <div class="build">v${__VERSION__} · ${__COMMIT__} · ${new Date(__BUILT__).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}${SKIPPED ? ' · vos visites ne sont pas comptées' : ''}</div>`;
  (menu as HTMLElement).onclick = (e) => {
    const m = (e.target as HTMLElement).dataset.m;
    if (m === 'new') showSetup(menu as HTMLElement, readSetup());
    else if (m === 'sandbox') showSetup(menu as HTMLElement, readSetup(), 'map', true);
    else if (m === 'network') showNetwork(menu as HTMLElement);
    else if (m === 'options') showOptions(menu as HTMLElement);
    // The map editor: its own page, in this tab as every other entry (it leads back here from its Fichier menu).
    else if (m === 'editor') leave(() => (location.href = `${import.meta.env.BASE_URL}editeur/`));
    else if (m === 'last-replay') {
      const r = readReplay('last');
      if (r) playReplay(r, 'last');
      else {
        // Unreadable (dropped by readReplay): said, and the button goes.
        alert('La dernière partie gardée n’est plus lisible.');
        (e.target as HTMLElement).remove();
      }
    }
    else if (m === 'open-replay') openReplayFile();
    else if (m === 'news') void openNews(menu as HTMLElement, showHome);
    else if (m === 'quit') quit(e.target as HTMLElement);
  };
}

/** Leaves full screen, then tries to close the window; a browser often refuses (only a tab opened by a script can be closed). */
function quit(btn: HTMLElement): void {
  void (document.fullscreenElement ? document.exitFullscreen() : Promise.resolve()).catch(() => {}).then(() => {
    window.close();
    setTimeout(() => { if (!window.closed) btn.textContent = 'Fermez cet onglet ou cette fenêtre vous-même.'; }, 300);
  });
}

/** Partie réseau: every way to play with others over the network, a friend alone or a group with AIs. */
function showNetwork(menu: HTMLElement): void {
  menu.className = 'menu network'; // its title as the other screens' (style.css)
  menu.innerHTML = `<h2>Partie réseau</h2>
    <fieldset><legend>1 contre 1</legend>
      <button data-m="friend">Héberger</button>
      <button data-m="join">Rejoindre</button></fieldset>
    <fieldset><legend>2 joueurs et plus</legend>
      <button data-m="group">Héberger (jusqu'à 4, avec des IA)</button>
      <button data-m="group-join">Rejoindre</button></fieldset>
    <div class="row"><button data-m="back">Retour</button></div>`;
  menu.onclick = (e) => {
    const m = (e.target as HTMLElement).dataset.m;
    if (m === 'friend') showLobby(menu, newRoom(), true);
    else if (m === 'join') showJoin(menu);
    else if (m === 'group') showGroupLobby(menu, newRoom(), true, () => showNetwork(menu));
    else if (m === 'group-join') showJoin(menu, true);
    else if (m === 'back') showHome();
  };
}

/** The graphics level picked in the options, or 'auto'. */
function storedQuality(): string {
  try {
    return localStorage.getItem(QUALITY_KEY) ?? 'auto';
  } catch {
    return 'auto';
  }
}

/** Settings kept for this computer (its browser): graphics for now. A change reloads the page on the way back. */
function showOptions(menu: HTMLElement): void {
  const before = storedQuality();
  const hdBefore = wantsHd();
  const options = { ...QUALITY_NAMES, auto: `Auto (${QUALITY_NAMES[DETECTED].toLowerCase()} pour cet ordinateur)` };
  // The settings scroll; Retour stays in a bar at the foot of the screen, as on the new-game screen.
  menu.className = 'menu setup barred';
  menu.innerHTML = `<div class="setup-body"><h2>Options</h2>
    <fieldset class="options"><legend>Affichage</legend>
      <label>Graphismes <select data-k="quality">${Object.entries(options)
        .map(([v, label]) => `<option value="${v}"${v === before ? ' selected' : ''}>${label}</option>`)
        .join('')}</select></label>
      <label><input type="checkbox" data-k="hd"${wantsHd() ? ' checked' : ''}> Graphismes HD</label>
      <label><input type="checkbox" data-k="da"${daAsked() ? ' checked' : ''}> Style « dessin animé » (à l’essai) : la page se recharge au retour</label>
      ${document.fullscreenEnabled ? `<label><input type="checkbox" data-k="fullscreen"${wantsFullscreen() ? ' checked' : ''}> Jouer en plein écran</label>` : ''}
    </fieldset>
    ${controlFields(false)}
    ${perf.field()}
    ${storageField()}
    <p class="stats-note" style="margin:0;font:12px var(--ui);letter-spacing:0;text-transform:none;opacity:.55">Statistiques anonymes de fréquentation (GoatCounter, sans cookie)</p></div>
    <div class="row setup-bar"><button data-m="back">Retour</button></div>`;
  void fillStorage(menu);
  menu.oninput = (e) => controlChange(e.target as HTMLInputElement);
  menu.onchange = (e) => {
    const field = e.target as HTMLSelectElement | HTMLInputElement;
    if (controlChange(field)) return;
    if (field.dataset.k === 'fullscreen') {
      try {
        localStorage.setItem(FULLSCREEN_KEY, (field as HTMLInputElement).checked ? '1' : '0');
      } catch {
        // private browsing: the pause menu's button still works
      }
      // Ticking it is the click the browser asks for: the menus go fullscreen at once.
      if ((field as HTMLInputElement).checked !== !!document.fullscreenElement) toggleFullscreen();
      return;
    }
    if (field.dataset.k === 'hd') {
      const on = (field as HTMLInputElement).checked;
      try {
        localStorage.setItem(HD_KEY, on ? '1' : '0');
      } catch {
        // private browsing: stays off
      }
      if (!on && 'caches' in window) void caches.delete('xcraft-hd'); // gives the space back
      return;
    }
    if (field.dataset.k === 'da') return setDa((field as HTMLInputElement).checked);
    const v = field.value;
    try {
      if (v === 'auto') localStorage.removeItem(QUALITY_KEY);
      else localStorage.setItem(QUALITY_KEY, v);
    } catch {
      // private browsing: the detected level stays
    }
  };
  menu.onclick = (e) => {
    if ((e.target as HTMLElement).closest('button')?.dataset.m !== 'back') return;
    // The renderer is set up once per page: a new level needs a reload.
    if (storedQuality() !== before || wantsHd() !== hdBefore || daAsked() !== DA) leave(() => location.reload());
    else showHome();
  };
}

/** Small screens (phones, either way up): the setup comes in two steps, the map first, then the players. */
const COMPACT = matchMedia('(max-width: 820px), (max-height: 600px)');

/**
 * The match setup screen: the maps, one row per player (on/off switch, dropdowns), then the planet; the match
 * loads from the URL. On small screens `step` shows the maps alone, then the rest. `sandbox`: Bac à sable, the
 * player's faction and that of the inert enemies.
 */
/** Bac à sable: the options picked before the match (the last ones picked, kept on this browser). */
const sandboxPicked = sandboxRemembered();

/** Why the last map file was refused (or that it was taken), shown once under the maps. Plain text only. */
let importNote = '';

/**
 * A map file the player picked: checked (untrusted data, src/mapcheck.ts), kept in this browser under an imported
 * id and chosen; or the reason it is refused. `done` redraws the screen.
 */
/** Seats the map has no start for close; a map for teams opens them all, in two teams of a half each (seats.ts halves). */
function closeSeats(s: Setup, was: string): void {
  const most = seatsOf(mapFile(s.map));
  const teams = teamMap(mapFile(s.map));
  if (!teams && was !== s.map && teamMap(mapFile(was))) alone(s.sides); // its two teams go with it
  s.sides.forEach((x, i) => {
    if (i >= most) x.control = 'none';
    else if (teams && x.control === 'none') x.control = 'normal';
  });
  if (teams) halves(s.sides);
}

function importMap(file: File | undefined, s: Setup, done: () => void): void {
  if (!file) return;
  const say = (why: string) => {
    importNote = why.replace(/[<>&]/g, '');
    done();
  };
  if (file.size > MAP_MAX_CHARS * 4) return say(`Fichier trop gros pour une carte (${Math.ceil(MAP_MAX_CHARS / 1024)} Ko au plus).`);
  file.text().then(
    (json) => {
      const def = parseMap(json);
      if (typeof def === 'string') return say(`Carte refusée : ${def}`);
      const why = unplayable(def);
      if (why) return say(`Carte refusée, elle ne se joue pas : ${why}`);
      if (!ownImports().includes(def.id) && ownImports().length >= MAX_IMPORTED) return say(`Carte refusée : ${MAX_IMPORTED} cartes importées au plus ; supprimez-en une d'abord.`);
      if (!addMap(def, true)) return say('Carte refusée : le navigateur ne veut pas la garder (stockage plein ou désactivé).');
      const was = s.map;
      s.map = def.id;
      closeSeats(s, was);
      say(`Carte « ${def.name} » importée.`);
    },
    () => say('Ce fichier ne se lit pas.'),
  );
}

export function showSetup(menu: HTMLElement, s: Setup, step: 'map' | 'players' = 'map', sandbox = false): void {
  const select = (key: string, options: Record<string, string>, now: string) =>
    `<select data-k="${key}">${Object.entries(options)
      .map(([v, label]) => `<option value="${v}"${v === now ? ' selected' : ''}>${label}</option>`)
      .join('')}</select>`;
  const teams = Object.fromEntries(s.sides.map((_, i) => [i, `Équipe ${i + 1}`]));
  // The teams as the match will have them (encodeSeats): two sides are always each other's foes, and more all in one
  // team play each for themselves. Two: the team shown as it will be, not to be picked; more, one team: said.
  const seated = s.sides.filter((x) => x.control !== 'none');
  const duel = seated.length <= 2;
  const oneTeam = !duel && seated.every((x) => x.team === seated[0].team);
  const teamOf = (i: number) =>
    duel
      ? select(`t${i}`, teams, String(seated.indexOf(s.sides[i]))).replace('<select', '<select disabled title="À deux joueurs, chacun son équipe"')
      : select(`t${i}`, teams, String(s.sides[i].team));
  const row = (i: number) => {
    const controls: Record<string, string> = { ...CONTROLS };
    delete controls.none; // closing a seat is the switch's job
    if (i > 0) delete controls.you; // the local player is always the first side
    const color = `#${TEAM_COLORS[i].toString(16).padStart(6, '0')}`;
    const open = s.sides[i].control !== 'none';
    // The first two seats are always taken; the others have an on/off switch.
    const toggle = i < 2 ? '<span class="seat-fixed"></span>' : `<label class="switch"><input type="checkbox" data-k="on${i}"${open ? ' checked' : ''}><span></span></label>`;
    return `<div class="seat${open ? '' : ' off'}">
      <span class="chip" style="background:${color}"></span><span class="who">Joueur ${i + 1}</span>${toggle}
      ${open ? `${select(`f${i}`, PICKS, s.sides[i].faction)}${select(`c${i}`, controls, s.sides[i].control)}${teamOf(i)}` : '<span class="closed">Emplacement fermé</span>'}
    </div>`;
  };
  if (sandbox) s.sides[0].control = 'you';
  const chosen = mapFile(s.map);
  tell((sandbox ? s.sides.slice(0, s.noFoe ? 1 : 2) : seated).map((x) => x.faction), chosen.id);
  const watching = s.sides[0].control !== 'you';
  const title = sandbox ? 'Bac à sable' : 'Nouvelle partie';
  const seats = sandbox
    ? `<fieldset class="seats"><legend>Votre camp</legend><div class="seat"><span class="chip" style="background:#${TEAM_COLORS[0].toString(16).padStart(6, '0')}"></span><span class="who">Joueur 1</span><span class="seat-fixed"></span>${select('f0', PICKS, s.sides[0].faction)}</div></fieldset>
      <fieldset class="seats"><legend>Ennemis inertes</legend><div class="seat"><span class="chip" style="background:#${TEAM_COLORS[1].toString(16).padStart(6, '0')}"></span><span class="who">Camp</span><span class="seat-fixed"></span>${select('f1', { ...PICKS, [NO_FOE]: 'Aucun' }, s.noFoe ? NO_FOE : s.sides[1].faction)}</div></fieldset>`
    : `<fieldset class="seats"><legend>Joueurs</legend>${s.sides.slice(0, seatsOf(chosen)).map((_, i) => row(i)).join('')}${oneTeam ? '<p class="seat-note">Tous dans la même équipe : chaque joueur jouera pour lui seul.</p>' : ''}</fieldset>`;
  const compact = COMPACT.matches;
  const maps = `<fieldset class="maps"><legend>Carte</legend>${mapCards(chosen.id)}</fieldset>
    <div class="row map-tools"><button type="button" data-m="import-map">Importer une carte</button>${isImported(chosen) ? '<button type="button" data-m="drop-map">Supprimer cette carte</button>' : ''}<input type="file" class="map-file" accept=".json,application/json" hidden></div>
    <p class="map-import-note"${importNote ? '' : ' hidden'}>${importNote}</p>`;
  importNote = '';
  // The choices scroll; Retour and Jouer stay in a bar at the foot of the screen (the user's request, 2026-11-27).
  menu.className = `menu setup barred${compact ? ' compact' : ''}`;
  if (compact && step === 'map') {
    menu.innerHTML = `<div class="setup-body"><h2>${title}</h2>${maps}</div>
      <div class="row setup-bar"><button data-m="back">Retour</button><button data-m="next" class="go">Suivant</button></div>`;
  } else
    menu.innerHTML = `<div class="setup-body"><h2>${title}</h2>
    ${compact ? '' : maps}
    ${seats}
    ${
      // Only when it holds something (on a computer outside a watched game it was an empty frame, the legend alone).
      compact || watching
        ? `<fieldset class="options"><legend>Partie</legend>
      ${compact ? `<label>Carte <button type="button" data-m="maps" class="map-change">${chosen.name}</button></label>` : ''}
      ${watching ? `<label>Vitesse ${select('speed', { 1: '×1', 2: '×2', 4: '×4' }, String(s.speed))}</label>` : ''}
    </fieldset>`
        : ''
    }
    ${sandbox ? `<fieldset class="options"><legend>Options du bac à sable</legend>${Object.entries(SANDBOX_TOOLS).map(([k, label]) => `<label><input type="checkbox" data-sandbox="${k}"${sandboxPicked.has(k) ? ' checked' : ''}> ${label}</label>`).join('')}</fieldset>` : ''}</div>
    <div class="row setup-bar"><button data-m="back">Retour</button><button data-m="go" class="go">${watching ? 'Regarder' : 'Jouer'}</button></div>`;
  wireMaps(menu.querySelector<HTMLElement>('.maps'));
  menu.onchange = (e) => {
    const el = e.target as HTMLSelectElement | HTMLInputElement;
    const tool = el.dataset.sandbox;
    if (el.classList.contains('map-file')) return void importMap((el as HTMLInputElement).files?.[0], s, () => showSetup(menu, s, step, sandbox));
    if (tool) {
      const on = (el as HTMLInputElement).checked;
      if (on) sandboxPicked.add(tool);
      else sandboxPicked.delete(tool);
      return rememberSandbox(tool, on);
    }
    const k = el.dataset.k;
    if (!k) return;
    const v = el.value;
    if (k === 'speed') s.speed = Number(v);
    else if (k.startsWith('on')) {
      s.sides[Number(k[2])].control = (el as HTMLInputElement).checked ? 'normal' : 'none';
      if (teamMap(mapFile(s.map))) halves(s.sides); // the halves follow the open seats' order
    }
    else if (k[0] === 'f') {
      if (sandbox && k === 'f1') s.noFoe = v === NO_FOE;
      if (v !== NO_FOE) s.sides[Number(k[1])].faction = asPick(v);
    }
    else if (k[0] === 't') s.sides[Number(k[1])].team = Number(v);
    else s.sides[Number(k[1])].control = v;
    showSetup(menu, s, step, sandbox);
  };
  menu.onclick = (e) => {
    const button = (e.target as HTMLElement).closest('button');
    const m = button?.dataset.m;
    if (m === 'import-map') return void menu.querySelector<HTMLInputElement>('.map-file')!.click();
    if (m === 'drop-map') {
      removeMap(s.map);
      s.map = DEFAULT_MAP;
      return void showSetup(menu, s, step, sandbox);
    }
    if (button?.dataset.map) {
      const was = s.map;
      s.map = button.dataset.map;
      // Seats the map has no start for close.
      closeSeats(s, was);
      // The screen is drawn anew: its scroll kept, as the list's is (wireMaps).
      const top = menu.querySelector('.setup-body')?.scrollTop ?? 0;
      showSetup(menu, s, step, sandbox);
      const body = menu.querySelector('.setup-body');
      if (body) body.scrollTop = top;
    } else if (m === 'next') showSetup(menu, s, 'players', sandbox);
    else if (m === 'maps' || (m === 'back' && compact && step === 'players')) showSetup(menu, s, 'map', sandbox);
    else if (m === 'back') showHome();
    else if (m === 'go') launch(s, sandbox);
  };
}

/** Joining a friend's match with the code (or the link) they sent. */
function showJoin(menu: HTMLElement, group = false): void {
  menu.className = 'menu setup';
  menu.innerHTML = `<h2>${group ? 'Rejoindre une partie à plusieurs' : 'Rejoindre un ami'}</h2>
    <fieldset><legend>Code de la partie</legend><input class="net-input" maxlength="80" placeholder="K7QX3M" autocomplete="off" spellcheck="false"></fieldset>
    <p class="net-error" hidden></p>
    <div class="row"><button data-m="back">Retour</button><button data-m="go" class="go">Rejoindre</button></div>`;
  const field = menu.querySelector<HTMLInputElement>('.net-input')!;
  const error = menu.querySelector<HTMLElement>('.net-error')!;
  field.focus();
  const go = () => {
    const room = readRoom(field.value, group ? 'GROUPE' : 'AMI');
    if (room) return group ? showGroupLobby(menu, room, false, () => showNetwork(menu), readPrint(field.value)) : showLobby(menu, room, false);
    error.hidden = false;
    error.textContent = 'Code invalide : six caractères, comme K7QX3M (ou collez le lien).';
  };
  field.onkeydown = (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') go();
  };
  menu.onclick = (e) => {
    const m = (e.target as HTMLElement).closest('button')?.dataset.m;
    if (m === 'back') showNetwork(menu); // back where it was picked
    else if (m === 'go') go();
  };
}

/**
 * The waiting room of a match between two friends: the host gets a link to send; the friend opening it lands here
 * too. Each picks its own faction, the host the map (it gives the planet); the host starts, and both pages load the match.
 */
/** A group game's waiting room, from its link (`?groupe=`). */
export function showGroup(menu: HTMLElement, room: string, host: boolean, print: string | null): void {
  showGroupLobby(menu, room, host, () => showNetwork(menu), print);
}

export function showLobby(menu: HTMLElement, room: string, host: boolean): void {
  history.replaceState(null, '', `${location.pathname}?ami=${room}${host ? '&hote' : ''}`); // a reload comes back to the room, on the same side
  const duel = MAP.players.includes(2) ? MAP : mapFile(DEFAULT_MAP); // the last map picked, if it takes two
  const setup: LobbySetup = { camps: [asFaction(stored('xcraft.camp')), 'humains'], map: duel.id, biome: duel.biome };
  if (!host) setup.camps = [setup.camps[1], setup.camps[0]];
  const me = host ? 0 : 1;
  let status = host ? 'Ouverture du salon…' : 'Connexion au salon…';
  let here = false;
  /** Not getting through: a fresh try is offered (a new room for the host, which may shake off a stale one). */
  let stuck = false;
  const link = `${location.origin}${location.pathname}?ami=${room}`;
  const options = (all: Record<string, string>, now: string) => Object.entries(all).map(([v, n]) => `<option value="${v}"${v === now ? ' selected' : ''}>${n}</option>`).join('');
  const seat = (i: number) =>
    `<div class="lobby-seat"><span class="chip" style="background:#${TEAM_COLORS[i].toString(16).padStart(6, '0')}"></span><span class="who">${i === me ? 'Vous' : 'Votre ami'}</span>${
      i === me ? `<select data-k="camp">${options(PICKS, setup.camps[i])}</select>` : '<span class="lobby-other lobby-camp"></span>'
    }</div>`;
  // Built once; what changes is then set in place (refresh), so a list open or a choice being made is never swept away.
  menu.className = 'menu setup lobby';
  menu.innerHTML = `<h2>Partie entre amis</h2>
    ${host ? `<fieldset class="lobby-invite"><legend>Invitez votre ami</legend>
      <p class="lobby-note">Envoyez-lui ce lien : en l'ouvrant, il arrive ici.</p>
      <input class="net-link" readonly value="${link}">
      <div class="row"><button data-m="copy">Copier le lien</button>${'share' in navigator ? '<button data-m="share">Partager…</button>' : ''}</div>
      <p class="lobby-note">ou le code <b>${room}</b> (Partie réseau, « 1 contre 1 », « Rejoindre »)</p></fieldset>` : ''}
    <p class="lobby-note lobby-status"></p>
    <fieldset class="seats"><legend>Joueurs</legend>${seat(0)}${seat(1)}</fieldset>
    <fieldset class="lobby-chat"><legend>Discussion</legend></fieldset>
    <fieldset class="maps${host ? '' : ' fixed'}"></fieldset>
    <div class="row"><button data-m="back">Retour</button><button data-m="retry" hidden>Réessayer</button>${host ? '<button data-m="go" class="go" disabled>Lancer la partie</button>' : ''}</div>`;
  const $ = <T extends HTMLElement>(q: string) => menu.querySelector<T>(q);
  // Chat (chat.ts): the friend's lines held to CHAT_HEAR, whatever its page sends.
  const chat = new ChatBox({ send: (say) => (lobby.send({ say, to: 'all' }), here), me: { name: 'Vous', color: cssColor(TEAM_COLORS[me]) }, allies: false, inline: true });
  $('.lobby-chat')!.append(chat.root);
  const heard = new ChatRate(CHAT_HEAR);
  /** The guest has answered « Lancer » and waits for the host's go-ahead (this timer: the wait given up). */
  let going = 0;
  /** The launch the guest answered, and its setup: the host's go-ahead names it. */
  let answered: { id: number; setup: LobbySetup } | null = null;
  /** The host's « Lancer », sent again until the guest answers: only then does the host's page go. */
  let launching: (Confirm & { setup: LobbySetup; id: number }) | null = null;
  let launchWatch = 0;
  /** Each « Lancer » has its number: an answer to an older one starts nothing. */
  let launches = 0;
  const unlaunch = () => {
    clearTimeout(going);
    going = 0;
    answered = null;
    clearInterval(launchWatch);
    launching = null;
  };
  let drawnMaps = '';
  const refresh = () => {
    tell(setup.camps.map(asPick), localId(setup.map));
    const invite = $('.lobby-invite');
    if (invite) invite.hidden = here;
    $('.lobby-status')!.textContent = status;
    $('.lobby-camp')!.textContent = here ? PICKS[setup.camps[1 - me]] : 'en attente…';
    // The cards drawn again only when the map changes.
    if (setup.map !== drawnMaps) {
      drawnMaps = setup.map;
      const cards = mapCards(mapFile(setup.map).id, 2); // a network match is a duel: maps that take two
      // The guest's list is the host's choice to look at: browsable, not to be picked (the click handler checks `host`).
      $('.maps')!.innerHTML = `<legend>Carte${host ? '' : ' (choisie par votre ami)'}</legend>${cards}`;
      wireMaps($<HTMLElement>('.maps'));
    }
    $<HTMLButtonElement>('[data-m="retry"]')!.hidden = !stuck;
    const go = $<HTMLButtonElement>('[data-m="go"]');
    if (go) go.disabled = !here || !!launching;
    // The guest has answered « Lancer »: the host may already be in the match, so no way back from here.
    for (const q of ['back', 'retry']) $<HTMLButtonElement>(`[data-m="${q}"]`)!.disabled = !!going;
  };
  /** Into the match, with the setup the host sent: the host's page hosts it, the guest's joins it. */
  const play = (s: LobbySetup) => {
    lobby.close();
    try {
      localStorage.setItem('xcraft.camp', s.camps[me]);
    } catch {
      // the URL carries it all
    }
    leave(() => (location.search = `?net=${host ? 'host' : 'join'}&room=${room}&camp=${s.camps[0]}&adversaire=${s.camps[1]}&map=${localId(s.map)}`));
  };
  /** Why the match cannot be played here, or null: a map or planet not in this build, or an imported map not the same as the host's. */
  const unknown = (s: LobbySetup): string | null => {
    const id = localId(s.map);
    if (!Object.hasOwn(MAPS, id) || !Object.hasOwn(BIOMES, s.biome)) return Object.hasOwn(MAPS, id) || !s.print ? UNKNOWN_TEXT : (mapRefused ?? 'En attente de la carte importée par votre ami…'); // own ids only: not `constructor`
    return isImported(MAPS[id]) && mapPrint(MAPS[id]) !== s.print ? "La carte de votre ami ne correspond pas à celle reçue ici : la partie ne peut pas commencer. Votre ami peut la choisir à nouveau." : null;
  };
  const UNKNOWN_TEXT = "Votre ami a choisi une carte ou une planète que votre version du jeu n'a pas : rechargez la page (tous les deux).";
  /** Why the host's imported map was refused here (until another one comes). */
  let mapRefused: string | null = null;
  /** The host's last map file, and how many different ones came in this room (MAX_CARTES checked at most). */
  /** Each map file the host sent: the id it is kept under here, or null (refused). */
  const seenCartes = new Map<string, string | null>();
  /** The parts of the map file on its way. */
  let pieces: string[] = [];
  const MAX_CARTES = 10;
  /** The guest's id for each map the host imported, when it had to keep it beside one of its own of that id (maps.ts receiveMap). */
  const received: Record<string, string> = {};
  const localId = (id: string) => (Object.hasOwn(received, id) ? received[id] : id);
  /** The host's setup, sent whole; an imported map's file goes just before it, with its print in the setup (the channel keeps the order). */
  const sendSetup = (): void => {
    const def = mapFile(setup.map);
    setup.print = isImported(def) ? mapPrint(def) : undefined;
    if (setup.print) for (const part of carteParts(JSON.stringify(def))) lobby.send(part);
    lobby.send({ setup });
  };
  const lobby = openLobby(room, host, {
    status: (s, detail) => {
      // The guest answered « Lancer » and the room's channel went: the host has left for the match (its go-ahead lost).
      if (!host && s === 'gone' && going && answered) {
        const final = answered.setup;
        unlaunch();
        return play(final);
      }
      here = s === 'here';
      stuck = s === 'trouble' || s === 'error';
      status = s === 'here' ? (host ? 'Votre ami est là. Lancez la partie quand vous êtes prêts.' : 'Vous êtes dans le salon. Votre ami lance la partie.')
        : s === 'waiting' ? 'En attente de votre ami…'
        : s === 'gone' ? 'Votre ami est parti, reconnexion…'
        : (detail ?? 'Connexion impossible.');
      if (here && host) sendSetup();
      if (here && !host) lobby.send({ camp: setup.camps[me] });
      refresh();
    },
    message: (m) => {
      if ('say' in m) {
        const line = readChat(m);
        if (line && heard.take(performance.now())) chat.add({ name: 'Votre ami', color: cssColor(TEAM_COLORS[1 - me]), text: line.text, to: 'all' });
        return;
      }
      if ('carte' in m && !host) {
        // The file comes in parts, in order (the channel keeps it): gathered until the last one.
        if (m.part === 0) pieces = [];
        if (m.part !== pieces.length || pieces.reduce((n, p) => n + p.length, 0) + m.carte.length > MAP_MAX_CHARS) return void (pieces = []);
        pieces.push(m.carte);
        if (pieces.length < m.parts) return;
        const carte = pieces.join('');
        pieces = [];
        // A file already taken (sent before each setup, or picked again) is not checked again; a host sending map
        // after map is cut off past MAX_CARTES different ones.
        const had = seenCartes.get(carte);
        if (had === null || (had && Object.hasOwn(MAPS, had))) return refresh(); // refused, or still here
        if (had === undefined) seenCartes.set(carte, null);
        if (seenCartes.size > MAX_CARTES) {
          status = mapRefused = 'Votre ami envoie trop de cartes différentes : les suivantes sont ignorées.';
          return refresh();
        }
        // A map from outside the game: checked like a file the player imports, kept for the match's page.
        const checked = parseMap(carte);
        const why = typeof checked === 'string' ? checked : unplayable(checked);
        const def = why ?? checked;
        const kept = typeof def === 'string' ? null : receiveMap(def);
        if (kept && typeof def !== 'string') received[def.id] = kept;
        seenCartes.set(carte, kept);
        mapRefused = typeof def === 'string' ? `La carte importée par votre ami est refusée : ${def}`.replace(/[<>&]/g, '')
          : !kept ? 'Votre navigateur ne peut pas garder la carte importée par votre ami (stockage plein ou désactivé, ou carte trop grosse sous un autre nom).'
          : null;
        if (mapRefused) status = mapRefused;
      } else if ('setup' in m && !host) {
        // The host gave up a launch we answered too late (it sends the setup again then): we stay in the room.
        if (going) {
          unlaunch();
          status = "Le lancement n'a pas abouti : votre ami peut relancer.";
        }
        // The guest's own pick stays as it is here: the host's copy may be older, and the start brings the final one.
        Object.assign(setup, { print: undefined, ...m.setup, camps: [m.setup.camps[0], setup.camps[1]] });
        // A map problem said until it is solved; then back to the usual word.
        const why = unknown(setup);
        if (why) status = why;
        else if (/carte (importée par|de) votre ami/.test(status)) status = 'Vous êtes dans le salon. Votre ami lance la partie.';
      } else if ('camp' in m && host) {
        setup.camps[1] = asPick(m.camp);
        if (!launching) sendSetup(); // during a launch, a setup would call off the guest's departure
      } else if ('go' in m && !host) {
        const why = unknown(m.go);
        if (why) status = why;
        else {
          // Said back, again for each one resent (an answer may be lost); the page goes on the host's go-ahead only,
          // never on silence (a cut would leave the host in the room and us in the match).
          lobby.send({ went: m.id });
          if (answered?.id !== m.id) {
            answered = { id: m.id, setup: m.go };
            clearTimeout(going);
            going = window.setTimeout(() => {
              unlaunch();
              status = "Le lancement n'a pas abouti : votre ami peut relancer.";
              refresh();
            }, GUEST_WAITS_MS);
          }
          return refresh();
        }
      } else if ('goOk' in m && !host && answered?.id === m.goOk) {
        const final = answered.setup;
        unlaunch();
        return play(final);
      } else if ('went' in m && host && launching?.id === m.went && launching.ack()) {
        // The go-ahead, then the page goes a moment later, so it is out before the channel closes.
        const final = launching.setup;
        lobby.send({ goOk: m.went });
        clearInterval(launchWatch);
        window.setTimeout(() => play(final), HOST_LEAVES_MS);
        return;
      }
      refresh();
    },
  });
  refresh();
  menu.onchange = (e) => {
    if (launching || going) return; // the setup sent is the match
    const el = e.target as HTMLSelectElement;
    if (el.dataset.k === 'camp') setup.camps[me] = asPick(el.value);
    if (host) sendSetup();
    else lobby.send({ camp: setup.camps[me] });
    refresh();
  };
  menu.onclick = (e) => {
    const button = (e.target as HTMLElement).closest('button');
    const m = button?.dataset.m;
    if (button?.dataset.map && host && !launching && Object.hasOwn(MAPS, button.dataset.map) && MAPS[button.dataset.map].players.includes(2)) {
      setup.map = button.dataset.map;
      setup.biome = mapFile(setup.map).biome; // still sent: older builds check it
      sendSetup();
      refresh();
    } else if (m === 'copy') {
      const field = $<HTMLInputElement>('.net-link')!;
      field.select();
      navigator.clipboard?.writeText(link).catch(() => document.execCommand('copy'));
      button!.textContent = 'Lien copié';
    } else if (m === 'share') navigator.share({ title: 'Xcraft', text: 'Une partie de Xcraft ?', url: link }).catch(() => {});
    else if (m === 'go' && here && !launching) {
      // The setup as it stands now is the match, on both pages, whatever comes in meanwhile; one launch at a time.
      const final: LobbySetup = { ...setup, camps: [drawn(setup.camps[0]), drawn(setup.camps[1])] }; // « Aléatoire » drawn here, for both pages
      const id = ++launches;
      launching = Object.assign(new Confirm(() => lobby.send({ go: final, id })), { setup: final, id });
      launching.start();
      refresh(); // the button greys out
      launchWatch = window.setInterval(() => {
        if (launching?.poll() !== 'expired') return;
        unlaunch();
        sendSetup(); // a guest answering late stays in the room
        status = "Votre ami n'a pas répondu au lancement : vérifiez sa connexion, puis relancez.";
        refresh();
      }, 100);
    } else if (going && (m === 'retry' || m === 'back')) return;
    else if (m === 'retry') {
      unlaunch();
      lobby.close();
      showLobby(menu, host ? newRoom() : room, host);
    } else if (m === 'back') {
      unlaunch();
      lobby.close();
      history.replaceState(null, '', location.pathname);
      showNetwork(menu); // back where it was picked (the Partie réseau submenu)
    }
  };
}

function launch(s: Setup, sandbox = false): void {
  const sides = s.sides.map((x) => ({ ...x, faction: drawn(x.faction) }));
  const [a, b] = sides;
  try {
    localStorage.setItem('xcraft.setup', JSON.stringify(s));
    localStorage.setItem('xcraft.camp', a.faction);
    localStorage.setItem('xcraft.adversaire', b.faction);
    localStorage.setItem('xcraft.map', s.map);
  } catch {
    // the URL carries it all
  }
  const keep = `camp=${a.faction}&adversaire=${sandbox && s.noFoe ? NO_FOE : b.faction}&map=${s.map}`;
  if (sandbox) return leave(() => (location.search = keepDa(`?sandbox&${keep}${sandboxPicked.size ? `&outils=${[...sandboxPicked].join(',')}` : ''}`)));
  const p = encodeSeats(sides.filter((x) => x.control !== 'none'));
  leave(() => (location.search = keepDa(a.control === 'you' ? `?play&p=${p}&${keep}` : `?spectate&speed=${s.speed}&p=${p}&${keep}`)));
}
