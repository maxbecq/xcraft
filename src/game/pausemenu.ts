import type { SandboxTool, World } from '../sim/world';
import { factions, PLAYER, SANDBOX, SOLO, TOUCH } from './config';
import { fmt, SANDBOX_TOOLS, SCROLL, SCROLL_RANGE } from './settings';
import { accessFields } from '../access';
import { DEFS, type Faction, FACTIONS, placedInert } from '../data';

/** The tool buttons over the map: menu, whole army, back to the main base. */
export const TOOLS_HTML = '<button class="tool" data-t="menu" title="Menu"><svg class="burger" viewBox="0 0 20 16" aria-hidden="true"><path d="M2 2h16M2 8h16M2 14h16" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg><span> Menu</span></button><button class="tool" data-t="army" title="Toute l\'armée"><svg class="swords" viewBox="0 0 20 20" aria-hidden="true"><g stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"><path d="M3 3l11 11M17 3L6 14"/><path d="M11.5 16.5l5-5M3.5 11.5l5 5" stroke-width="2"/><path d="M15.5 15.5l2 2M4.5 15.5l-2 2"/></g></svg><span> Armée</span></button><button class="tool" data-t="home" title="Retour à la base principale"><svg class="keep" viewBox="0 0 20 20" aria-hidden="true"><path d="M2.5 9.5 10 3l7.5 6.5M4.5 8.2V17.5h11V8.2M8.4 17.5v-4.6h3.2v4.6" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/></svg><span> Base</span></button>';
/** Bac à sable: from one camp to the other (Adrien 26/12), beside the menu's button. */
export const CAMP_TOOL_HTML = '<button class="tool" data-t="camp" title="Changement de camp : jouer l\'autre camp, celui-ci s\'arrête"><svg class="swap" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 7h13M12.5 3.5 16 7l-3.5 3.5M17 13H4M7.5 9.5 4 13l3.5 3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg><span> Changement de camp</span></button>';

const MOUSE_HELP = `Clic gauche / rectangle : sélectionner (<kbd>Maj</kbd> pour ajouter) · double-clic ou <kbd>Ctrl</kbd>+clic : tout ce type à l'écran<br>
<kbd>Alt</kbd> (<kbd>⌥</kbd>)+clic : l'unité sous le curseur, à travers un dieu ou un bâtiment · <kbd>Alt</kbd>+rectangle : sans les dieux · <kbd>F4</kbd> ou <kbd>.</kbd> (<kbd>:</kbd> en AZERTY) : dieu suivant (×2 : centrer)<br>
Clic droit : déplacer, récolter, attaquer, point de ralliement · <kbd>Alt</kbd>+clic droit : viser l'unité derrière un dieu ou un bâtiment<br>
<kbd>A</kbd> puis clic : attaquer / attaque-déplacement<br>
<kbd>S</kbd> stop · <kbd>H</kbd> maintenir la position · <kbd>P</kbd> puis clic : patrouille · <kbd>Y</kbd> puis clic : point de ralliement (bâtiment) · <kbd>B</kbd> construire (serf) · <kbd>R</kbd> puis clic : réparer (ouvriers) · <kbd>Échap</kbd> annuler<br>
<kbd>Ctrl</kbd> ou <kbd>Alt</kbd> (<kbd>⌥</kbd> sur Mac)+<kbd>1</kbd>…<kbd>9</kbd> : créer ou remplacer le groupe, <kbd>Maj</kbd>+<kbd>1</kbd>…<kbd>9</kbd> : ajouter au groupe, <kbd>1</kbd>…<kbd>9</kbd> ou son icône en haut : rappel (×2 : centrer)<br>
Flèches, bords d'écran, minimap, clic molette glissé (ou clic droit glissé sans unité sélectionnée), deux doigts (trackpad) : caméra · molette, pincer : zoom vers le curseur, jusqu'à la carte entière<br>
<kbd>Tab</kbd> : type actif d'une sélection mixte (ses capacités) · <kbd>Maj</kbd> maintenu : voir les ordres en file<br>
<kbd>Espace</kbd>, <kbd>Entrée</kbd> (hors partie en ligne, où elle ouvre le chat) ou clic sur l'alerte : aller à la dernière attaque · <kbd>Espace</kbd> maintenu en bougeant la souris : faire glisser la carte · <kbd>Alt</kbd> maintenu : toutes les barres de vie<br>
<kbd>Ctrl</kbd>+<kbd>F5</kbd>…<kbd>F8</kbd> : mémoriser la vue, <kbd>F5</kbd>…<kbd>F8</kbd> : y revenir · <kbd>²</kbd> : grande carte<br>
<kbd>F3</kbd> : panneau de production (toutes les files) · <kbd>F2</kbd> : toute l'armée · <kbd>F1</kbd>, <kbd>F10</kbd> ou ≡ : menu et pause`;
/** A touch screen's gestures (input.ts, the minimap's onHold), in place of the mouse and keyboard's. */
const TOUCH_HELP = `Toucher une unité ou un bâtiment à vous : le sélectionner · toucher ailleurs : donner l'ordre (déplacer, récolter, attaquer)<br>
Double toucher : toutes les unités de ce type à l'écran<br>
Double toucher sur le sol sans relever le doigt, ou appui long, puis glisser : rectangle de sélection<br>
Bâtiment sélectionné : appui long sur le sol, point de ralliement · toucher ailleurs : le désélectionner<br>
Glisser : déplacer la vue · pincer : zoomer<br>
Minicarte : toucher pour y aller · appui long : l'agrandir
<h3>Boutons du bord</h3>
Épées : toute l'armée · maison : base principale · file : ce qui peut être produit · ouvrier : ouvriers inactifs`;

/** The pause menu, with its controls' help. */
export const PAUSE_HTML = `<div class="pause-box">
<h2>Pause</h2>
<button data-p="resume">Reprendre</button>
<button data-p="help">Contrôles</button>
<button data-p="options">Options</button>
<div class="pause-options" hidden></div>
<button data-p="fullscreen" hidden>Plein écran</button>
<button data-p="restart">Recommencer</button>
<button data-p="replay">Enregistrer le replay</button>
<button data-p="perfrec" hidden>Enregistrer les mesures de performance</button>
<button data-p="quit">Quitter la partie</button>
<div class="help" hidden><h3>Contrôles</h3>
${TOUCH ? TOUCH_HELP : MOUSE_HELP}</div></div>`;

/** The control settings' fields (mouse and keyboard; none on a touch screen), in the title's options and the pause
 * menu; the game's speed only in a match alone against the AI. Sliders show their value. The experimental gameplay
 * only on the title's: switched in a match it broke it (the user's choice of 2026-11-30), a match keeps the one it began with. */
export function controlFields(inMatch: boolean): string {
  const range = (k: keyof typeof SCROLL_RANGE, label: string, step: number, unit = '') =>
    `<label>${label} <input type="range" data-k="${k}" data-unit="${unit}" min="${SCROLL_RANGE[k][0]}" max="${SCROLL_RANGE[k][1]}" step="${step}" value="${SCROLL[k]}"><output>${fmt(Number(SCROLL[k]), unit)}</output></label>`;
  const check = (k: 'lock' | 'grid' | 'mute' | 'rattack' | 'army' | 'rapid', label: string, attr = '') => `<label${attr}><input type="checkbox" data-k="${k}"${SCROLL[k] ? ' checked' : ''}> ${label}</label>`;
  const sound = `<fieldset class="options"><legend>Son</legend>${range('volume', 'Volume', 0.05, '%')}${check('mute', 'Couper le son')}</fieldset>${accessFields()}`;
  // A touch screen: the sound and its interface's own options (the ring of commands and the folding panels gave way to
  // the touch interface, DECISIONS.md).
  if (TOUCH) return `${sound}<fieldset class="options"><legend>Interface</legend>
      <label><input type="checkbox" data-k="armytap"${SCROLL.armytap ? ' checked' : ''}> Tap sur une unité de combat : toute l’armée à l’écran ; double tap : cette unité seule</label>
      <label><input type="checkbox" data-k="gaucher"${SCROLL.gaucher ? ' checked' : ''}> Gaucher : l'interface en miroir (actions rapides à gauche ; production, fiche et minicarte à droite)</label>
    </fieldset>`;
  return `${sound}<fieldset class="options"><legend>Défilement par les bords</legend>
      ${range('speed', 'Vitesse', 0.1, '×')}
      ${range('band', 'Largeur des bords (fenêtré, souris libre ; en plein écran ou souris gardée, le curseur doit buter sur le bord)', 0.1, '×')}
      ${range('ramp', 'Accélération', 0.1, '×')}
      ${range('coast', 'Inertie', 0.05, ' s')}
    </fieldset>
    <fieldset class="options"><legend>Souris</legend>
      ${check('lock', 'Garder la souris dans la fenêtre ou l’écran')}
      ${range('mouse', 'Vitesse du curseur gardé', 0.05, '×')}
    </fieldset>
    <fieldset class="options"><legend>Interface</legend>
      ${inMatch ? '' : `<label><span class="switch"><input type="checkbox" data-k="alt"${SCROLL.alt ? ' checked' : ''}><span></span></span> Gameplay expérimental : sans console, commandes au-dessus du bâtiment, files de production à gauche (pour les parties suivantes)</label>`}
      ${check('grid', `Raccourcis en grille : la place du bouton (${navigator.language?.startsWith('fr') ? 'A Z E R / Q S D F / W X C V' : 'Q W E R / A S D F / Z X C V'}) plutôt que la lettre de son nom`, ` data-classic${SCROLL.alt ? ' hidden' : ''}`)}
      ${check('army', 'Clic sur une unité de combat : toute l’armée à l’écran ; double clic : cette unité seule', ` data-experimental${SCROLL.alt ? '' : ' hidden'}`)}
      ${check('rattack', 'Clic droit = attaque : les unités de combat (pas les ouvriers) attaquent en chemin, ou attaquent l’unité visée')}
      ${check('rapid', 'Lancer rapide : la touche d’une capacité la lance tout de suite sous le curseur, sans second clic ; maintenue, elle enchaîne sur les lanceurs suivants')}
    </fieldset>
    ${inMatch && SOLO ? `<fieldset class="options"><legend>Partie contre l'IA</legend>${range('game', 'Vitesse du jeu', 0.25, '×')}</fieldset>` : ''}`;
}
/** A camp's units or buildings, for the list of inert enemies. */
const dummies = (f: Faction, kind: 'unit' | 'building'): string =>
  Object.entries(DEFS)
    .filter(([t, d]) => d.kind === kind && 'faction' in d && d.faction === f && placedInert(t))
    .map(([t, d]) => `<option value="${t}">${d.name}</option>`)
    .join('');
/** Bac à sable: its options in the pause menu, as they stand now (shown on touch screens too). */
export function sandboxFields(world: World): string {
  if (!SANDBOX) return '';
  const p = world.players[PLAYER];
  const foe = factions[1 - PLAYER]; // none: « Aucun »
  return `<fieldset class="options"><legend>Bac à sable</legend>${Object.entries(SANDBOX_TOOLS)
    .map(([k, label]) => `<label><input type="checkbox" data-sandbox="${k}"${p[k as SandboxTool] ? ' checked' : ''}> ${label}</label>`)
    .join('')}
    ${foe ? `<label>Ennemi inerte (${FACTIONS[foe].name}) <select data-dummy><optgroup label="Unités">${dummies(foe, 'unit')}</optgroup><optgroup label="Bâtiments">${dummies(foe, 'building')}</optgroup></select></label>
    <button data-p="dummy">Placer sur la carte</button>` : ''}</fieldset>`;
}
