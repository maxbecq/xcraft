/** The command card: its buttons for the selection, their keys, presses and tooltips, and a Z socle's weapon panel. */
import BALANCE from '../balance.json';
import { ABILITIES, abilitiesOf, arms, RAPPEL, type Attack, type BuildingDef, type Cost, DEFS, FACTIONS, isMelee, raises, spell, type UnitDef, type UpgradeDef, WEAPONS, withKit } from '../data';
import { baseBuildingType, type Command, cdOf, type Entity, REPAIR, type World } from '../sim/world';
import { recharge as rechargeTicks } from '../sim/abilities';
import { NEED_PREVIOUS, PAUSED_LINE } from '../sim/commands';
import { commandPicture, img, weaponIcon } from './glyphs';
import { ART_PLUS } from './glyphs-camps';
import type { Hud } from './hud';
import { aboardTiles, CLASS_NAMES, insideLabel, restShare, secondsLeft, ultimatePct } from './hud-panel';
import { uiScale } from '../access';
import { lacking, lockWord, zConsole } from './hud-z';
import { techTree, type TreeNode } from './techtree';

export interface Button {
  label: string;
  /** Entity type whose icon to show. */
  icon?: string;
  key: string;
  /** Command pictogram (public/icons/cmd/<faction>/<cmd>.svg), drawn in the player's side's style; the label goes to the tooltip. */
  cmd?: string;
  cost?: Cost;
  /** Why the button is disabled (unmet prerequisites), shown in its tooltip. */
  reason?: string;
  /** What it makes or researches, for the tooltip's details (defaults to the icon). */
  type?: string;
  /** Its time in seconds, when not the type's own (a god's level). */
  seconds?: number;
  /** The ability it uses, whose effect the tooltip explains. */
  ability?: string;
  /** One more line of its tooltip. */
  note?: string;
  /** The Z weapon it is about (fitted, bought or researched): its pictogram stands for its icon (WEAPON_GLYPHS). */
  weapon?: string;
  /** Isdaris: the Obélisque's rest (seconds) once it has materialised this building, for the tooltip. */
  recharge?: number;
  /** Isdaris Obélisque (the user, 09/12): the share of its rest still to run, 0..1, a dark clock sector over the button. */
  dial?: number;
  /** The seconds that rest has left, written over the dial (the user, 10/12). */
  dialSec?: number;
  /** A switch for an ability going on its own (autosoin, autoreanimation): whether it is on, a gold light round it. */
  auto?: boolean;
  /** Right click: the spell on its own or not, on its one button (équilibreur 03/12: Peau de roc, Réanimation). */
  toggle?: () => void;
  /** A passive effect: shown plain, not greyed as if locked, a thicker frame (équilibreur 03/12). */
  passive?: boolean;
  /** The Obélisque's own commands, beside its build tree (backlog 146). */
  side?: boolean;
  /** An empty cell, to start the next button on a new row (the Orbe de commandement's research). */
  blank?: boolean;
  action: () => void;
}


/** The spells that go on their own from their one button, right click (équilibreur 03/12), and the command for it. */
const AUTO_SPELLS: Record<string, string> = { peauderoc: 'autopeauderoc', reanimation: 'autoreanimation', filet: 'autofilet', resurrection: 'autoresurrection', decharge: 'autodecharge' };
/** A command without its player field. */
type Order<C = Command> = C extends unknown ? Omit<C, 'player'> : never;

const KEY_LABEL: Record<string, string> = { Escape: 'Échap' };

/** Grid hotkeys (Options): the keys under the left hand, row by row, in the command card's order (4 to a row). Physical
 * keys, so the same places on any layout: A Z E R / Q S D F / W X C V in AZERTY, Q W E R / A S D F / Z X C V in QWERTY. */
export const GRID_CODES = ['KeyQ', 'KeyW', 'KeyE', 'KeyR', 'KeyA', 'KeyS', 'KeyD', 'KeyF', 'KeyZ', 'KeyX', 'KeyC', 'KeyV'];
/** What each grid key prints on this keyboard: a guess from the language, then what the keys really typed. */
const gridLabel: Record<string, string> = Object.fromEntries(
  GRID_CODES.map((c, i) => [c, (navigator.language?.startsWith('fr') ? 'AZERQSDFWXCV' : 'QWERASDFZXCV')[i]]),
);
void (navigator as Navigator & { keyboard?: { getLayoutMap(): Promise<Map<string, string>> } }).keyboard
  ?.getLayoutMap()
  .then((m) => GRID_CODES.forEach((c) => m.get(c) && (gridLabel[c] = m.get(c)!.toUpperCase())))
  .catch(() => {});
window.addEventListener('keydown', (e) => {
  if (GRID_CODES.includes(e.code) && /^\p{L}$/u.test(e.key)) gridLabel[e.code] = e.key.toUpperCase();
}, true);

/** The key printed on a button (and the grid key that presses it, in grid mode). */
function keyLabel(h: Hud, b: Button): string {
  const i = h.buttons.indexOf(b);
  return h.gridKeys && b.key !== 'Escape' && i >= 0 && i < GRID_CODES.length ? gridLabel[GRID_CODES[i]] : (KEY_LABEL[b.key] ?? b.key);
}

/** The command an element of the card stands for: by its key and label, as two may share a key (Peau de roc and
 * Réanimation, R; in a build tree, the Humains' Mine and Métallurgie, M), else by its key alone. */
export function buttonOf(h: Hud, el: HTMLElement | null | undefined): Button | undefined {
  const key = el?.dataset.key;
  if (key === undefined) return undefined;
  return h.buttons.find((x) => x.key === key && x.label === el!.getAttribute('aria-label')) ?? h.buttons.find((x) => x.key === key);
}

/** A command button pressed, by click or hotkey: it sinks with a tick, or shakes and says why it is locked. */
export function pressButton(h: Hud, b: Button): void {
  h.touchedAt = performance.now();
  const el =
    h.card.querySelector<HTMLElement>(`[data-key="${CSS.escape(b.key)}"][aria-label="${CSS.escape(b.label)}"]`) ??
    h.card.querySelector<HTMLElement>(`[data-key="${CSS.escape(b.key)}"]`);
  const anim = (name: string) => {
    h.pressed = { key: b.key, anim: name, at: performance.now() };
    if (!el) return;
    el.classList.remove('pressed', 'denied');
    void el.offsetWidth; // restarts the animation on a repeated press
    el.classList.add(name);
    el.addEventListener('animationend', () => el.classList.remove(name), { once: true });
  };
  // A passive does nothing: its tooltip only, no « denied ».
  if (b.passive) return void (el && showTip(h, el));
  if (b.reason) {
    h.audio.play('error', 0.4);
    anim('denied');
    if (el) showTip(h, el);
    // A finger's tap on a command at rest: its tooltip stays as a long press's does, not gone at the countdown's next second (716).
    if (el && h.mobile && (b.reason === RESTING || b.reason === MAT_RESTING) && !h.tip.hidden) h.tipPinned = el;
    return;
  }
  h.audio.play('click');
  anim(el?.classList.contains('off') ? 'denied' : 'pressed');
  const bar = h.alt && !bubbleOf(h);
  const menus = `${h.buildMenu}|${h.weaponMenu}|${h.subMenu?.kind}`;
  b.action();
  // The alternative interface's bottom panel sinks once a choice is made in it; a list opened, Retour or Annuler is none,
  // nor a unit queued: several in a row, the panel kept (the user's remark of 05/12).
  if (bar && !h.mobile) h.altGone = b.cmd !== 'annuler' && !makesUnit(b) && menus === `${h.buildMenu}|${h.weaponMenu}|${h.subMenu?.kind}`;
}

/** A button that queues a unit (a building's, a god's troops, Gaïa's Esprit): pressed again and again, as one does. */
export function makesUnit(b: Button): boolean {
  return !!b.icon && DEFS[b.icon]?.kind === 'unit';
}

export function buttonsFor(h: Hud): Button[] {
  h.menuItems = [];
  const own = h.input.own();
  if (!own.some((o) => o.type === h.activeType)) h.activeType = null;
  const ids = own.map((e) => e.id);
  const cmd = (c: Order) => h.issue({ ...c, player: h.player } as Command);
  if (h.placing) return [{ label: 'Annuler', cmd: 'annuler', key: 'Escape', action: () => (h.placing = null) }];
  if (h.targeting) return [{ label: 'Annuler', cmd: 'annuler', key: 'Escape', action: () => h.setTargeting(false) }];
  // Obélisques picked alone, in the experimental interface: their build tree at once, their own commands beside it
  // (backlog 146). The classic one keeps its grid, Matérialiser opening the list (the user's remark on 0.9.214).
  const obelisks = obeliskOnly(h);
  if (obelisks) h.buildMenu = 'basic';
  let units = own.filter((e) => e.def.kind === 'unit');
  // The build list: a worker's, Gaïa's or a god's, or the Isdaris Obélisque's (it materialises them).
  if (h.buildMenu && h.workers().length) {
    const f = FACTIONS[h.world.players[h.player].faction];
    // Built only by Obélisques, none of them with a slot ready (the user, 10/12): every building greyed, the rest's
    // dial on it, as on a spell's button.
    const obs = h.workers().filter((w) => w.def.kind === 'building' && (w.def as BuildingDef).builds);
    const resting = obs.length > 0 && obs.length === h.workers().length && !obs.some((o) => h.world.matSlot(o));
    const restDial = resting ? matDial(h.world, obs) : undefined;
    const tree: Button[] = f.buildable.filter((t) => h.workers().some((w) => raises(w.def as UnitDef, t)) && (h.alt || onlyOwn(h) || f.advanced.includes(t) === (h.buildMenu === 'advanced'))).map((t) => {
        const d = DEFS[t] as BuildingDef;
        // An Isdaris robot beams it down on itself for a third more (fiche 2010); the Obélisque at its price.
        const beacon = d.faction === 'isdaris' && !h.workers().some((w) => w.def.kind === 'building');
        const recharge = h.workers().some((w) => w.def.kind === 'building' && raises(w.def as BuildingDef, t)) ? materialiseRest(t) : undefined;
        return { label: d.name, icon: t, key: d.hotkey, cost: beacon ? h.world.beaconCost(d) : d.cost, reason: h.world.lacks(h.player, t, built(h)) || (resting ? MAT_RESTING : undefined), recharge, dial: restDial, action: () => (h.placing = t) };
      });
    // The advanced list in its own order, its first row closed where the faction says (Adrien, mail of 29/12); the
    // trees (alternative, touch) draw every building by its requirements and keep theirs.
    if (h.buildMenu === 'advanced' && !h.alt && !h.mobile && !onlyOwn(h)) {
      tree.sort((a, b) => f.advanced.indexOf(a.icon!) - f.advanced.indexOf(b.icon!));
      const first = tree.filter((b) => f.advanced.indexOf(b.icon!) < (f.advancedRow ?? 4)).length;
      if (first && first < tree.length) for (let i = first; i % 4; i++) tree.splice(i, 0, { label: '', key: '', blank: true, action: () => {} });
    }
    // « Autres commandes » (the user's remark on 0.9.212: « Retour » said nothing of where it went): the worker's orders.
    // The touch interface's full screen tree closes on « Fermer », back to the worker's sheet.
    if (!obelisks) return [...tree, { label: h.mobile ? 'Fermer' : 'Autres commandes', cmd: 'retour', key: 'Escape', action: () => (h.buildMenu = false) }];
    // A key the tree already uses stays the tree's (none today: Rappel R, Récepteur G, Cercle K); the command keeps its button.
    const keys = new Set(tree.map((b) => b.key));
    return [...tree, ...buildingButtons(h, own, cmd).map((b) => ({ ...b, key: keys.has(b.key) ? '' : b.key, side: true }))];
  }
  if (units.length) {
    const list: Button[] = [{ label: 'Stop', cmd: 'stop', key: 'S', action: () => cmd({ kind: 'stop', ids }) }];
    // Stop and Attack go to everyone; abilities to the active kind only, once Tab picked one.
    // A passenger picked in its shelter's panel (notice: it uses its powers from inside): out on X.
    const aboard = units.filter((u) => u.inside);
    // Greyed while the shelter is held (stunned, recalled): it lets nobody out then.
    const stuck = aboard.every((u) => (h.world.entities.get(u.inside)?.held ?? 0) > 0);
    if (aboard.length) list.push({ label: 'Sortir', cmd: 'debarquer', key: 'X', reason: stuck ? 'Abri immobilisé' : undefined, action: () => aboard.forEach((u) => cmd({ kind: 'unload', ids: [u.inside], unit: u.id })) });
    const all = units;
    const sub = units.filter((u) => u.type === h.activeType);
    if (sub.length) units = sub;
    if (all.some((u) => h.world.weapon(u))) {
      list.unshift({ label: 'Attaquer', cmd: 'attaquer', key: 'A', action: () => h.setTargeting(true) });
      list.push({ label: 'Maintenir', cmd: 'maintenir', key: 'H', action: () => cmd({ kind: 'hold', ids }) });
      list.push({ label: 'Patrouille', cmd: 'patrouiller', key: 'P', action: () => h.setTargeting(true, false, 'patrol') });
    }
    // Dieux: the gods summon their troops (in the least busy of the selected ones that can).
    const summons: Button[] = [];
    for (const t of new Set(units.flatMap((u) => (u.def as UnitDef).trains ?? []))) {
      const d = DEFS[t] as UnitDef;
      const order = units.filter((u) => (u.def as UnitDef).trains?.includes(t)).sort((x, y) => x.queue.length - y.queue.length).map((x) => x.id);
      const lvl = h.world.entities.get(order[0])?.lvl ?? 1;
      // The Conseil Itinérant has Stop on the Serf's S: its Serf on F.
      summons.push({ label: d.name, icon: t, key: d.hotkey === 'S' ? 'F' : d.hotkey, cost: d.cost, seconds: Math.round(d.buildTime / lvl), reason: h.world.lacks(h.player, t, built(h)) || undefined, action: () => cmd({ kind: 'train', ids: order, type: t }) });
    }
    // Gaïa: her Esprit, one of the most used keys of a start, comes right after the basic commands, before Construire (the user, 13/12).
    if (h.workers().length) list.push(...summons);
    // The alternative interface: a plain move too, aimed as Attaquer (the user's remark on 0.9.212: no way to move from
    // the card). M as in SC2, unless an ability of the selection has it (Choc mental, Manteau…): then no key.
    if (h.alt && all.some((u) => (u.def as UnitDef).speed > 0)) list.unshift({ label: 'Bouger', cmd: 'bouger', key: 'M', action: () => h.setTargeting(true, false, 'move') });
    // Carriers (Scarabée, Bourdon with Chargement): let everyone out.
    const carriers = units.filter((u) => h.world.room(u));
    if (carriers.length) {
      const ids = carriers.map((u) => u.id);
      const inside = [...h.world.entities.values()].filter((u) => ids.includes(u.inside)).length;
      list.push({ label: `Débarquer (${inside})`, cmd: 'debarquer', key: 'D', reason: inside ? undefined : "Personne à l'intérieur", action: () => cmd({ kind: 'unload', ids }) });
    }
    // Adrien 20/12: the harvesters of the four sides repair from a button too (« notamment pour pouvoir réparer les
    // véhicules de transport »); what each may repair stays theirs (REPAIR).
    if (all.some((u) => REPAIR[u.type])) list.push({ label: 'Réparer', cmd: 'reparer', key: 'R', action: () => h.setTargeting(true, false, 'repair') });
    if (h.workers().length) {
      list.push({ label: 'Construire', cmd: 'construire', key: 'B', action: () => (h.buildMenu = 'basic') });
      // The alternative interface shows every building at once, as a tree: no second, « advanced » list.
      if (!h.alt && !onlyOwn(h) && FACTIONS[h.world.players[h.player].faction].advanced.length) list.push({ label: 'Avancé', cmd: 'avance', key: 'V', action: () => (h.buildMenu = 'advanced') });
    }
    // One button per active ability among the selected units; each ready unit uses it.
    for (const ab of new Set(units.flatMap((u) => h.world.abilitiesFor(u)))) {
      const casters = units.filter((u) => h.world.abilitiesFor(u).includes(ab));
      const eligible = casters.filter((u) => h.world.canUseAbilities(u, ab));
      const available = eligible.filter((u) => !h.world.hushed(u, spell(ab, u.lvl), ab));
      const blocked = available.length === 0 ? (eligible.length ? 'Silence des ions' : 'Aucun lanceur disponible') : undefined;
      const isSwitch = ab === 'autosoin' || ab === 'autorecharge';
      const ready = isSwitch || available.some((u) => h.world.ready(u, ab));
      const a = ABILITIES[ab];
      const reason = h.world.needs(h.player, a.research) ?? (a.ultimate && !h.world.ultimateReady(h.player, a.ultimate) ? `Se charge au Temple primordial : ${ultimatePct(h, a.ultimate)} %` : undefined);
      // Aimed ones wait for a click on the map (gold reticle); the others go at once.
      const action = a.target === 'point' ? () => h.setTargeting(true, true, ab) : () => cmd({ kind: 'ability', ids: casters.map((u) => u.id), name: ab });
      // A spell paid from the caster's own energy (fiches 2010): its price in the label.
      // At the caster's level (a god's spells cost less as it rises, XC.doc 2008).
      const payer = casters.find((u) => h.world.manaOf(u));
      const price = payer ? spell(ab, payer.lvl).mana : undefined;
      const mana = price !== undefined ? ` · ${price} énergie` : '';
      // On its own or not (the balancer, 2026-11-22): the Soin and the Réanimation switch from a button of their own, a
      // gold light running round it while on (any of the selected casters).
      // Équilibreur 03/12: a spell that can go on its own has that one button, its light on while it does (right click).
      const self = AUTO_SPELLS[ab];
      const auto = isSwitch ? eligible.some((u) => !u.autoOff) : ab === 'reanimation' || ab === 'resurrection' ? casters.some((u) => u.autoRaise) : ab === 'peauderoc' ? casters.some((u) => u.autoSkin) : ab === 'filet' ? casters.some((u) => u.autoNet) : ab === 'decharge' ? casters.some((u) => u.autoShot) : undefined;
      const toggle = self ? () => cmd({ kind: 'ability', ids: casters.map((u) => u.id), name: self }) : undefined;
      const on = auto === undefined || self ? '' : auto ? ' : oui' : ' : non';
      // How long before the first caster has it back (équilibreur 24/11).
      // A countdown only while a cooldown runs; else what is missing is energy (Codex 26/11).
      const cd = Math.min(...available.map((u) => Math.max(ab === 'filet' ? 0 : u.abilityCd, (u.spellCd[ab] ?? 0) - h.world.tick)));
      const wait = ready || blocked ? '' : cd > 0 ? ` (recharge ${secondsLeft(cd)} s)` : ' (énergie insuffisante)';
      // At rest, greyed and dead to clicks and keys till it is back (the user, 09/12); a switch (Soin automatique)
      // still switches: it casts nothing.
      const resting = !ready && cd > 0 && (auto === undefined || !!self) ? RESTING : undefined;
      // Every one of them in the air over ground nobody walks on: no form that walks, no Golem (Adrien 22/12).
      const adrift = available.length && available.every((u) => h.world.groundless(u, ab)) ? 'Terrain impraticable' : undefined;
      list.push({ label: `${a.name}${on}${mana}${wait}`, key: a.hotkey, reason: blocked ?? reason ?? adrift ?? resting, action, ability: ab, auto, toggle });
    }
    // Passive effects (Odin's war aura, Athéna's protection): an icon that does nothing, its effect in the tooltip.
    // The Attaque en faisceau comes with the Laser lourd; the Feu circulaire with its research.
    const fire = (u: Entity) => u.type === 'discobole' && u.owner >= 0 && h.world.level(u.owner, 'feucirculaire') > 0;
    // The Lunettes alchimistiques (équilibreur 05/12) with their research.
    const glasses = (u: Entity) => (u.type === 'dirigeable' || u.type === 'alchimiste') && u.owner >= 0 && h.world.level(u.owner, 'lunettes') > 0;
    for (const p of new Set(units.filter((u) => !u.illusion).flatMap((u) => [...((u.def as UnitDef).passives ?? []), ...(u.kit === 'laserlourd' ? ['attaqueenfaisceau'] : []), ...(fire(u) ? ['feucirculaire'] : []), ...(glasses(u) ? ['lunettes'] : [])]))) list.push({ label: `${ABILITIES[p].name} (passif)`, key: '', reason: 'Effet permanent', passive: true, ability: p, action: () => {} });
    // Z socles: evolve into the next tier, in the field.
    const evolvers = units.filter((u) => h.world.nextTier(u) && !u.evolving);
    if (evolvers.length) {
      const u = evolvers[0];
      const next = h.world.nextTier(u)!;
      const research = DEFS[`r${u.type}${u.tier + 1}`] as UpgradeDef;
      const reason = h.world.level(h.player, `r${u.type}`) <= u.tier ? `Requiert : ${research.name}` : undefined;
      list.push({ label: `Évoluer en T${u.tier + 1}`, cmd: 'evoluer', key: 'E', cost: next.cost, note: targetLine(u.def as UnitDef, u.tier + 1), reason, action: () => cmd({ kind: 'evolve', ids: evolvers.filter((o) => o.tier === u.tier).map((o) => o.id) }) });
    }
    if (!h.workers().length) list.push(...summons);
    // Dieux: the next level of a selected god, bought at the god (the lowest-levelled first).
    const gods = units.filter((u) => (u.def as UnitDef).levels && !u.queue.includes('niveau')).sort((x, y) => x.lvl - y.lvl);
    const g = gods.find((u) => u.lvl < (u.def as UnitDef).levels!.hp.length);
    if (g) list.push({ label: `Niveau ${g.lvl + 1}`, cmd: 'niveau', type: 'niveau', key: (DEFS.niveau as UpgradeDef).hotkey, ...h.world.levelOffer(g), action: () => cmd({ kind: 'train', ids: [g.id], type: 'niveau' }) });
    // A god that summons troops has a rally point too; its right click moves it, so only this button sets one.
    if (units.some((u) => (u.def as UnitDef).trains?.length)) list.push({ label: 'Point de ralliement', cmd: 'rally', key: 'Y', action: () => h.setTargeting(true, true, 'rally') });
    const summoning = units.find((u) => u.queue.length);
    if (summoning) list.push({ label: 'Annuler', cmd: 'annuler', key: 'Escape', action: () => cmd({ kind: 'cancel', ids: [summoning.id] }) });
    // A god's summoning paused by a move or an attack: taken up again at once, where it stands (balance designer, 2026-11-28).
    // Not one waiting for room in the supply: Reprise would only repeat the message (point 365).
    const paused = units.filter((u) => u.paused && u.queue.length && !(u.stalled && !h.world.roomFor(u.owner, u.queue[0])));
    if (paused.length) list.push({ label: 'Reprise de la production', key: 'Z', action: () => cmd({ kind: 'resume', ids: paused.map((u) => u.id) }) });
    const move = list.find((b) => b.cmd === 'bouger');
    if (move && list.some((b) => b !== move && b.key === 'M')) move.key = '';
    return list;
  }
  h.buildMenu = false;
  return buildingButtons(h, own, cmd);
}

/** The build list drawn as a tech tree: the experimental interface's only; the classic one keeps its grid. */
export function showsTree(h: Hud): boolean {
  // Full screen on a touch screen: gone while the building chosen is placed (its Annuler at the bottom then).
  return h.alt && !!h.buildMenu && h.workers().length > 0 && !(h.mobile && (h.placing || h.targeting));
}

/** Only finished buildings of ours that raise others (the Isdaris Obélisques) picked, in the experimental interface. */
function obeliskOnly(h: Hud): boolean {
  const own = h.input.own();
  // On a touch screen an Obélisque opens its bubble like any building, Matérialiser bringing its tree.
  return !!h.alt && !h.mobile && own.length > 0 && own.every((e) => e.def.kind === 'building') && h.workers().length === own.length;
}

/** The commands of the picked building (the active kind's, else the first's). */
function buildingButtons(h: Hud, own: Entity[], cmd: (c: Order) => unknown): Button[] {
  const selected = own.find((o) => o.type === h.activeType) ?? own[0];
  if (!selected || selected.def.kind !== 'building') return [];
  // Unit production goes to the least busy of the selected buildings of this base form.
  const base = baseBuildingType(selected.type);
  const producers = own.filter((o) => o.def.kind === 'building' && o.buildLeft === 0 && baseBuildingType(o.type) === base);
  const finished = selected.buildLeft > 0 ? producers.find((o) => (o.def as BuildingDef).trains?.length) : undefined;
  const b = finished ?? selected;
  if (b.def.kind !== 'building') return [];
  const cancel = (site: Entity): Button => ({ label: 'Annuler', cmd: 'annuler', key: 'Escape', action: () => cmd({ kind: 'cancel', ids: [site.id] }) });
  if (b.buildLeft > 0) return [cancel(b)];
  const same = own.filter((o) => o.type === b.type);
  const order = producers.map((o) => o.id);
  // Z: a socle's weapon is picked before it is queued, for good; the machine gun comes free.
  // It drops down under the socle's button (the card stays), so the second step shows as one.
  if (h.weaponMenu && !b.def.trains?.includes(h.weaponMenu)) h.weaponMenu = null;
  if (h.weaponMenu) {
    const t = h.weaponMenu;
    const d = DEFS[t] as UnitDef;
    const lack = h.world.lacks(h.player, t, built(h)) || undefined;
    const queue = (weapon?: string) => () => {
      cmd({ kind: 'train', ids: order, type: t, weapon });
      h.weaponMenu = null;
    };
    h.menuItems = [
      { label: 'Mitrailleuse', key: 'M', weapon: 'mitrailleuse', cost: d.cost, reason: lack, action: queue() },
      ...d.weapons!.map((k) => {
        const kit = WEAPONS[k];
        const reason = lack ?? h.world.needs(h.player, kit.research);
        return { label: kit.name, key: kit.hotkey, weapon: k, cost: withKit(d, k), reason, action: queue(k) };
      }),
    ];
  }
  // What one of the selected buildings may make: its own Isdaris extensions count (a Druide needs a Laboratoire on that Portail).
  const lackAt = (t: string, candidates = same) => {
    // Once for the side; building by building only when it needs an extension of this building type's own.
    const all = h.world.lacks(h.player, t, built(h));
    const local = Object.keys((DEFS[t] as UnitDef | UpgradeDef).requires ?? {}).some((r) => candidates.some((o) => (DEFS[r] as UpgradeDef).host === o.type || !!(o.def as BuildingDef).moduleOf));
    if (all || !local) return all;
    const why = candidates.map((o) => h.world.lacks(h.player, t, built(h), o));
    return why.includes('') ? '' : why[0];
  };
  const list: Button[] = (b.def.trains ?? []).map((t) => {
    const d = DEFS[t] as UnitDef;
    const action = d.weapons ? () => (h.weaponMenu = t) : () => cmd({ kind: 'train', ids: order, type: t });
    return { label: d.name, icon: t, key: d.hotkey, cost: d.cost, reason: lackAt(t, producers.filter((o) => (o.def as BuildingDef).trains?.includes(t))) || undefined, action };
  });
  // Isdaris Obélisque (fiche 2010, mod): its buildings, materialised from it.
  if ((b.def as BuildingDef).builds && b.owner === h.player) {
    // Its zone's slots (one an Obélisque or an Émetteur, Adrien 22/12, backlog 515): how many are ready; when none, the
    // time left is the soonest's (as for abilities).
    const slots = [...new Set(same.flatMap((o) => h.world.matSlots(o)))].map((s) => s.spellCd.materialisation ?? 0);
    const ready = slots.filter((t) => t <= h.world.tick).length;
    const rest = ready ? '' : ` (recharge ${secondsLeft(Math.min(...slots) - h.world.tick)} s)`;
    const count = slots.length > same.length ? ` : ${ready}/${slots.length} prêtes` : '';
    const dial = ready ? undefined : matDial(h.world, same);
    const dialSec = ready ? undefined : secondsLeft(Math.min(...slots) - h.world.tick);
    // Beside its tree (backlog 146) only what is left to say: the rest while it lasts, the slots ready when the zone has several.
    // At rest, every slot: greyed till one is back (the user, 09/12).
    if (!obeliskOnly(h)) list.push({ label: `Matérialiser${count}${rest}`, cmd: 'construire', key: 'B', reason: ready ? undefined : RESTING, dial, dialSec, action: () => (h.buildMenu = 'basic') });
    else if (rest || count) list.push({ label: `Matérialiser${count}${rest}`, cmd: 'construire', key: '', reason: ready ? 'Constructions simultanées : une par Obélisque et par Émetteur de la zone' : 'Obélisque en recharge', dial, dialSec, action: () => {} });
  }
  if (b.def.bunker) {
    const ids = same.map((o) => o.id);
    const inside = [...h.world.entities.values()].filter((u) => ids.includes(u.inside)).length;
    // The Intelligence trains its drones on D, the Assimilateur buys its Déchiqueteur on D (and its Canon X-04 on X).
    list.push({ label: `Débarquer (${inside}/${b.def.bunker * same.length})`, cmd: 'debarquer', key: b.def.trains ? 'X' : b.def.weapons ? 'U' : 'D', reason: inside ? undefined : 'Personne à l\'intérieur', action: () => cmd({ kind: 'unload', ids }) });
  }
  // Porte temporelle (Adrien 20/12): the hold of all the side's gates, let out by this one.
  if (b.type === 'portetemporelle' && b.buildLeft === 0) {
    const inside = h.world.load(b);
    list.push({ label: `Débarquer (${inside}/${h.world.room(b)})`, cmd: 'debarquer', key: 'D', reason: inside ? undefined : 'Personne à l\'intérieur', action: () => cmd({ kind: 'unload', ids: [b.id] }) });
  }
  // A building's abilities, once researched if they must be.
  for (const name of abilitiesOf(b.def as BuildingDef)) {
    const a = ABILITIES[name];
    // Behind an extension, the buildings that carry it (the Orbe's Observatoire, the Trône's).
    // Lier à un autre portail (équilibreur 05/12): gone from a Portail once bought.
    const able = same.filter((o) => !h.world.needs(h.player, a.research, o) && !(name === 'lierportail' && o.portalLink));
    // Behind a building still to raise (the Rappel's Orbe de commandement, Adrien 20/12): greyed, and why.
    if (!able.length && a.research && DEFS[a.research]?.kind === 'building') {
      list.push({ label: a.name, key: a.hotkey, reason: h.world.needs(h.player, a.research), cost: { minerals: a.minerals ?? 0, energy: a.energy ?? 0 }, action: () => {}, ability: name });
      continue;
    }
    if (!able.length) continue;
    // The Trône's group transfer only once a group is phased (équilibreur 24/11).
    if (name === 'transfertgroupe' && !h.world.phaseGroups.some((g) => g.owner === h.player)) continue;
    const ready = able.some((o) => cdOf(o, name, h.world.tick) === 0);
    const go = a.target === 'self' ? () => cmd({ kind: 'ability', ids: able.map((o) => o.id), name }) : () => h.setTargeting(true, true, name);
    // How long before it is back (équilibreur 24/11).
    const wait = ready ? '' : ` (recharge ${secondsLeft(Math.min(...able.map((o) => cdOf(o, name, h.world.tick))))} s)`;
    // Its own switch, as the Soin's (équilibreur 24/11: Recharge de bouclier on by default).
    const auto = name === 'autorecharge' ? able.some((o) => !o.autoOff) : undefined;
    // Its rest as a clock (the user, 09/12, for the Obélisque's Rappel; 29/12, the Canon orbital: every Isdaris building's
    // power that rests, then the Z's and the Dieux's, 720), its length as the sim sets it (commands.ts).
    const next = able.reduce((m, o) => (cdOf(o, name, h.world.tick) < cdOf(m, name, h.world.tick) ? o : m));
    const left = cdOf(next, name, h.world.tick);
    // A tree rests from its rooting, not from its uprooting (abilities.ts, enraciner).
    const rest = name === 'rappel' ? rappelRest(h.world, next, left) : name === 'deraciner' ? rechargeTicks('enraciner', ABILITIES.enraciner) : rechargeTicks(name, a);
    const dial = !ready && auto === undefined && a.cooldown && DIALS.has((b.def as BuildingDef).faction) ? left / rest : undefined;
    const dialSec = dial === undefined ? undefined : secondsLeft(left);
    list.push({ label: `${a.name}${auto === undefined ? '' : auto ? ' : oui' : ' : non'}${wait}`, key: a.hotkey, auto, reason: ready || auto !== undefined ? undefined : RESTING, cost: { minerals: a.minerals ?? 0, energy: a.energy ?? 0 }, action: go, ability: name, dial, dialSec });
  }
  // Passive effects (the Humains' Échevins, Planification, Tour's detector): an icon that does nothing, its effect in the tooltip.
  const passives = new Set(same.flatMap((o) => [...((o.def as BuildingDef).passives ?? []), ...(o.kit === 'laserlourd' ? ['attaqueenfaisceau'] : [])]));
  // The Centre K's under its kits, on a row of its own (Adrien 30/12).
  if (b.type === 'centrek' && !h.alt) while (list.length % (h.mobile ? 5 : 4)) list.push({ label: '', key: '', blank: true, action: () => {} });
  for (const p of passives) list.push({ label: `${ABILITIES[p].name} (passif)`, key: '', reason: 'Effet permanent', passive: true, ability: p, action: () => {} });
  // Z Tourelle and Assimilateur: a weapon bought once, for those that have none yet.
  if ((b.def as BuildingDef).weapons) {
    const bare = same.filter((o) => !o.kit && o.buildLeft === 0);
    for (const k of (b.def as BuildingDef).weapons!) {
      const kit = WEAPONS[k];
      const reason = h.world.needs(h.player, kit.research) ?? (bare.length ? undefined : 'Déjà armé');
      list.push({ label: kit.name, key: kit.hotkey, weapon: k, cost: kit.cost, reason, action: () => cmd({ kind: 'arm', ids: bare.map((o) => o.id), weapon: k }) });
    }
  }
  // Z Pods: up to three add-ons each, raised beside it (Plate-forme, Tourelle).
  for (const t of (b.def as BuildingDef).addons ?? []) {
    const d = DEFS[t] as BuildingDef;
    const room = same.filter((o) => h.world.addonsOf(o) < BALANCE.rules.z.podAddons);
    const free = room.find((o) => !h.world.raisingAddon(o));
    const reason = h.world.lacks(h.player, t, built(h)) || (free ? undefined : room.length ? 'Construction en cours' : 'Add-ons au complet');
    // Équilibreur 22/11: the player picks one of the 8 places round the Pod, as a building is placed.
    const pick = () => {
      if (!free) return;
      h.placing = t;
      h.addonPod = free.id;
    };
    list.push({ label: d.name, icon: t, key: d.hotkey, cost: d.cost, reason, action: pick });
  }
  // Turning into a stronger building, in place: after its research on a Z building (Adrien 30/12, its rows kept whole).
  const morphs = () => {
    for (const t of (b.def as BuildingDef).morphs ?? []) {
      const d = DEFS[t] as BuildingDef;
      // The Alchimisterie: its Grande Alchimisterie queued behind what it makes (the balancer, 2026-11-22).
      const idle = same.find((o) => o.queue.length === 0 || ((b.def as BuildingDef).queuesMorph && !o.queue.includes(t) && o.queue.length < 5));
      if (!idle) continue;
      list.push({ label: `→ ${d.name}`, icon: t, key: d.hotkey, cost: d.cost, reason: h.world.lacks(h.player, t, built(h)) || undefined, action: () => cmd({ kind: 'train', ids: [idle.id], type: t }) });
    }
  };
  const morphsLast = (b.def as BuildingDef).faction === 'z' && !!b.def.researches;
  if (!morphsLast) morphs();
  // Marché: trade one resource for the other.
  if (b.type === 'marche') {
    const { give, get } = BALANCE.rules.trade;
    list.push({ label: `Minerai → ${get} énergie`, cmd: 'echange', key: 'M', cost: { minerals: give, energy: 0 }, action: () => cmd({ kind: 'trade', ids: [b.id], sell: 'minerals' }) });
    list.push({ label: `Énergie → ${get} minerai`, cmd: 'echange', key: 'N', cost: { minerals: 0, energy: give }, action: () => cmd({ kind: 'trade', ids: [b.id], sell: 'energy' }) });
  }
  // Research: the next level of each upgrade line not yet researched nor queued.
  for (const t of b.def.researches ?? []) {
    const d = DEFS[t] as UpgradeDef;
    // An extension: on the selected buildings that do not carry it yet (it is theirs alone).
    const free = d.host ? same.filter((o) => o.buildLeft === 0 && h.world.researchable(h.player, t, o)) : same;
    // Its module's place taken round every one of them (point 321), or two modules there already (backlog 708): shown
    // greyed, the order still told why (commands.ts).
    const shut = d.module && !free.length ? same.filter((o) => o.buildLeft === 0 && !o.exts.includes(t) && !o.queue.includes(t) && h.world.moduleShut(o, t)) : [];
    // The Orbe de commandement (point 321, équilibreur 12/12): its extensions on the row under its research. The
    // Psycho-assembleur's under its units, on the classic console (point 533, équilibreur 22/12).
    const nextRow = () => {
      // The Créaturium's Festin opens its second row (Adrien, mail of 29/12).
      const festin = b.type === 'creaturium' && t === 'festin' && !h.alt;
      // The Centre A's second row, and the third of the Centre A+ (Adrien 30/12); the alternative console groups its own.
      const own = h.alt ? undefined : CENTRE_A_ROWS.find((r) => r.includes(t));
      if (own ? list.some((x) => own.includes(x.type ?? '')) : !festin && ((b.type !== 'orbecommandement' && (b.type !== 'nanoassembleur' || h.alt)) || !d.host || list.some((x) => x.type && (DEFS[x.type] as UpgradeDef).host))) return;
      const row = h.mobile || b.type === 'nanoassembleur' ? 5 : 4; // as the grid is drawn: five a row on the phone, and for the Psycho-assembleur's 12 to 14 commands
      // Its research all done: the first row left blank, the extensions keep their places and keys (Fable review 19/12).
      while (list.length % row || !list.length) list.push({ label: '', key: '', blank: true, action: () => {} });
    };
    if (shut.length) {
      nextRow();
      list.push({ label: d.name, type: t, key: d.hotkey, cost: d.cost, reason: h.world.moduleShut(shut[0], t), action: () => cmd({ kind: 'train', ids: shut.map((x) => x.id), type: t }) });
      continue;
    }
    // Its line held by a level paused in an unplugged module (Adrien 20/12, Q27 B): the next level shown greyed, and why.
    if (!d.host && d.level === h.world.level(h.player, d.line) + 1 && h.world.pausedLine(h.player, d.line) && ![...h.world.entities.values()].some((o) => o.owner === h.player && !h.world.unplugged(o) && o.queue.includes(t))) {
      nextRow();
      list.push({ label: d.name, type: t, key: d.hotkey, cost: d.cost, reason: PAUSED_LINE, action: () => cmd({ kind: 'train', ids: same.map((x) => x.id), type: t }) });
      continue;
    }
    // The level below being researched (the user 20/12, as in SC2): this one shown greyed, and why.
    if (!d.host && d.level === h.world.level(h.player, d.line) + 2 && !h.world.pausedLine(h.player, d.line) && [...h.world.entities.values()].some((o) => o.owner === h.player && o.queue.some((q) => (DEFS[q] as UpgradeDef).line === d.line && (DEFS[q] as UpgradeDef).level === d.level - 1))) {
      nextRow();
      list.push({ label: d.name, type: t, key: d.hotkey, cost: d.cost, reason: NEED_PREVIOUS, action: () => cmd({ kind: 'train', ids: same.map((x) => x.id), type: t }) });
      continue;
    }
    if (!free.length || !h.world.researchable(h.player, t, d.host ? free[0] : undefined)) continue;
    // Research behind an extension (on one of these buildings) or another research not done yet stays out of the card;
    // behind another building's extension (the Autel, the Pyramide: équilibreur 05/12), it shows greyed.
    const host = (r: string) => (DEFS[r] as UpgradeDef).host;
    const done = (r: string) => (host(r) === b.type ? same.some((o) => h.world.hasExt(h.player, r, o)) : host(r) ? h.world.hasExt(h.player, r) : h.world.level(h.player, (DEFS[r] as UpgradeDef).line) > 0);
    if (Object.keys(d.requires ?? {}).some((r) => DEFS[r].kind === 'upgrade' && !done(r) && !(host(r) && host(r) !== b.type))) continue;
    nextRow();
    const order = [...free].sort((x, y) => x.queue.length - y.queue.length).map((x) => x.id);
    // A Z weapon's research (and its tiers) shows that weapon's pictogram.
    const weapon = Object.keys(WEAPONS).find((k) => WEAPONS[k].research === d.line || WEAPONS[k].research === t);
    list.push({ label: d.name, type: t, key: d.hotkey, cost: d.cost, reason: lackAt(t) || undefined, action: () => cmd({ kind: 'train', ids: order, type: t }), weapon });
  }
  if (morphsLast) morphs();
  // A defence of ours fires at what we point out, an ally too, until told to stop (équilibreur 24/11); on A and S unless
  // the card has them already (a Tourelle's Arc électrique).
  if (b.owner === h.player && h.world.weapon(b)) {
    const key = (k: string, other: string) => (list.some((x) => x.key === k) ? other : k);
    list.push({ label: 'Attaquer', cmd: 'attaquer', key: key('A', 'Q'), action: () => h.setTargeting(true) });
    list.push({ label: 'Cesser le feu ciblé', cmd: 'stop', key: key('S', 'W'), action: () => cmd({ kind: 'stop', ids: same.map((o) => o.id) }) });
  }
  // Last, so the other buttons keep their places (and grid keys).
  if (b.def.trains?.length) list.push({ label: 'Point de ralliement', cmd: 'rally', key: 'Y', action: () => h.setTargeting(true, true, 'rally') });
  const cancellable = finished ? selected : same.find((o) => o.queue.length);
  if (cancellable) list.push(cancel(cancellable));
  return FOLDED.has(b.type) ? folded(h, b, list) : list;
}

/** The weapons' researches that open a row of the Centre A's card. */
const CENTRE_A_ROWS = [['rreparateur', 'rjetsonique', 'raccumulateur'], ['rlaserlourd', 'rarc', 'rcanonx04']];

/** Why a command at rest is greyed (its tooltip; its label says how long). */
const RESTING = 'En recharge';
/** A building's, in the Obélisque's list, while no slot is ready. */
const MAT_RESTING = 'Matérialisation en recharge';


/**
 * The share of the Obélisques' soonest materialisation rest still to run, 0..1. The sim keeps only its end: its length
 * is the rest of the site it materialised (begun that tick, still rising: the rest is half its time); that site gone,
 * from when the end was first seen (shortcut: short of right if first seen late, as when it was razed).
 */
export function matDial(w: World, obelisks: Entity[]): number {
  let o = obelisks[0];
  let end = Infinity;
  for (const s of obelisks.flatMap((x) => w.matSlots(x))) if ((s.spellCd.materialisation ?? 0) < end) (end = s.spellCd.materialisation ?? 0), (o = s);
  return restShare(w, o, end);
}

/** The Obélisque's rest after materialising `type`, in seconds: as World.materialise sets it. */
function materialiseRest(type: string): number | undefined {
  return (BALANCE.rules.materialisation.cooldown as Record<string, number>)[type];
}

/** The buildings whose card folds its units and research into sub-menus. Not the Portail any more (point 321: « on peut
 * donc enlever l'onglet =unités= et l'onglet =recherches= », its research in its Laboratoire). */
const FOLDED = new Set(['nanoassembleur']);


/**
 * The Psycho-assembleur's card (équilibreur 24/11: too many buttons): its research (not its extensions) under
 * « Recherches », a sub-menu with a way back; its units on the card itself (Adrien 20/12: the « Unités » tab gone).
 */
function folded(h: Hud, _b: Entity, list: Button[]): Button[] {
  const research = (x: Button) => !!x.type && DEFS[x.type]?.kind === 'upgrade' && !(DEFS[x.type] as UpgradeDef).host;
  const open = h.subMenu && h.subMenu.sel === h.selKey ? h.subMenu.kind : null;
  const back: Button = { label: 'Retour', cmd: 'retour', key: 'Escape', action: () => (h.subMenu = null) };
  if (open === 'research') return [...list.filter(research), back];
  const rest = list.filter((x) => !research(x));
  // A generic flask, not one of the research's own pictures (point 340, 13/12).
  const lead: Button[] = list.some(research) ? [{ label: 'Recherches', cmd: 'recherches', key: 'R', action: () => (h.subMenu = { sel: h.selKey, kind: 'research' }) }] : [];
  return [...lead, ...rest];
}

export function updateCard(h: Hud): void {
  const bk = `${h.world.tick}|${h.selKey}|${h.activeType}|${h.placing}|${h.targeting}|${h.scanning}|${h.aimed}|${h.buildMenu}|${h.weaponMenu}|${h.subMenu?.kind}|${h.gridKeys}`;
  if (bk === h.buttonsKey) return placeMenu(h);
  h.buttonsKey = bk;
  h.buttons = buttonsFor(h);
  const p = h.world.players[h.player];
  // The tech tree ticks what is built: a building finished while it is open must redraw it, though no button changed.
  const ticks = h.alt && h.buildMenu ? [...built(h)].map(([t, n]) => t + n).sort().join() : '';
  const bubble = !!bubbleOf(h);
  // The touch interface: the tree turns with the phone; the bubble's tiles show their queues and progress.
  const touch = h.mobile ? `${upright()}${bubble ? h.buttons.map((b) => queueFacts(h, b)).join('') : ''}` : '';
  const key = [...h.buttons, ...h.menuItems].map((b) => `${b.key}${b.label}${b.cost && afford(p, b.cost)}${b.reason}${!!b.dial}${!!b.auto}`).join('|') + h.gridKeys + h.weaponMenu + ticks + h.alt + bubble + (bubble ? aboardKey(h) : '') + touch;
  if (key === h.cardKey) return turnDials(h), placeMenu(h);
  h.cardKey = key;
  h.menu.innerHTML = h.menuItems
    .map((b) => {
      const off = b.reason || (b.cost && !afford(p, b.cost)) ? ' off' : '';
      return `<button class="cmd-menu-item${off}" data-wkey="${b.key}" aria-label="${b.label}"${b.reason ? ' aria-disabled="true"' : ''}><kbd>${b.key}</kbd>${weaponIcon(b.weapon)}<span>${b.label}</span>${costHtml(b)}</button>`;
    })
    .join('');
  const hover = !h.tip.hidden ? h.tipHover : null;
  const pinned = h.tipPinned && !h.tip.hidden ? h.tipPinned : null;
  h.tipPinned = null;
  h.tip.hidden = true; // its button may be gone
  const tree = showsTree(h);
  h.card.classList.toggle('tree', tree);
  if (h.mobile) h.card.classList.toggle('down', tree), h.card.classList.toggle('lvl', tree && !upright()); // upright or on its side, the tree runs downwards
  if (!tree) h.card.classList.remove('more');
  h.card.innerHTML = tree ? treeHtml(h) : bubble ? groupedHtml(h) : h.buttons.map((b) => buttonHtml(h, b)).join('');
  if (tree) drawLinks(h.card), relinkOnResize(h.card);
  turnDials(h);
  placeMenu(h);
  // A help panel opened by a long press stays over the rebuilt card, on the same command if it is still there.
  const again = pinned && (samePlace(h, pinned) ?? sameCommand(h, pinned));
  if (again) {
    h.tipPinned = again;
    showTip(h, again);
    if (h.tip.hidden) h.tipPinned = null;
  }
  // A click that rebuilds the card must not take the tooltip of the command under the cursor (point 282).
  else if (hover && !pinned) {
    const same = samePlace(h, hover) ?? sameCommand(h, hover);
    if (same) showTip(h, same), (h.tipHover = h.tip.hidden ? null : same);
    else h.tipHover = null;
  }
}

/** The button standing, after a rebuild, where `old` stood: same key (or weapon key) and label. */
export function samePlace(h: Pick<Hud, 'card' | 'menu'>, old: HTMLElement): HTMLElement | undefined {
  const same = (e: HTMLElement) => e.dataset.key === old.dataset.key && e.dataset.wkey === old.dataset.wkey && e.getAttribute('aria-label') === old.getAttribute('aria-label');
  return [...h.card.querySelectorAll<HTMLElement>('[data-key]'), ...h.menu.querySelectorAll<HTMLElement>('[data-wkey]')].find(same);
}

/** The button of the same command though its label changed: a recharge's seconds, or its end (716). */
export function sameCommand(h: Pick<Hud, 'card'>, old: HTMLElement): HTMLElement | undefined {
  const what = old.dataset.what;
  return what ? [...h.card.querySelectorAll<HTMLElement>('[data-what]')].find((e) => e.dataset.what === what && e.dataset.key === old.dataset.key) : undefined;
}

/** The alternative interface: the building whose commands float in a bubble above it (only buildings of ours picked). */
export function bubbleOf(h: Hud): Entity | undefined {
  // A builder building's list (the Isdaris Obélisque, Matérialiser) is a tree, at the bottom like the workers'.
  if (!h.alt || h.buildMenu) return undefined;
  const own = h.input.own();
  const b = own.length && own.every((e) => e.def.kind === 'building') ? (own.find((e) => e.type === h.activeType) ?? own[0]) : undefined;
  // On a touch screen a massive panel (the Porte d'Asgaard's nine gods) sits at the bottom like a unit's, not over the
  // building (the user's remark of 05/12).
  return b && h.mobile && bulky(b.def as BuildingDef) ? undefined : b;
}

/** A building whose list is too long for a bubble over it: more than eight to produce (today the Porte d'Asgaard). */
export function bulky(d: BuildingDef): boolean {
  return (d.trains?.length ?? 0) > 8;
}

/** Who is inside the bubble's building, and how hurt: its pictures redrawn when that changes. */
function aboardKey(h: Hud): string {
  const b = bubbleOf(h)!;
  return h.world.garrison(b).map((u) => `${u.id}:${u.hp}`).join(',');
}

/** What a bubble button belongs to, for its group's title (none: the building's plain orders). */
function groupOf(b: Button): string {
  const kind = DEFS[b.type ?? b.icon ?? '']?.kind;
  if (b.label.startsWith('→')) return 'Évoluer';
  if (kind === 'upgrade') return 'Recherches';
  if (kind === 'unit' || b.weapon) return 'Produire';
  if (kind === 'building') return 'Construire';
  if (b.ability) return 'Pouvoirs';
  return '';
}

/** The bubble's buttons by group, each under its title, in the order the groups first come. */
function groupedHtml(h: Hud): string {
  const groups = new Map<string, Button[]>();
  for (const b of h.buttons) groups.set(groupOf(b), [...(groups.get(groupOf(b)) ?? []), b]);
  const html = [...groups].map(([name, bs]) => `<div class="cmd-group"><em>${name}</em><div>${bs.map((b) => buttonHtml(h, b, h.mobile ? queueFacts(h, b) : '')).join('')}</div></div>`);
  // Who is inside (a Mine's serfs, a Fortin's soldiers…): their pictures, a click lets one out, as in the panel.
  const b = bubbleOf(h);
  const aboard = b ? h.world.garrison(b) : [];
  if (b && aboard.length) html.push(`<div class="cmd-group aboard"><em>${insideLabel(b.def)}</em><div>${aboardTiles(h, b, aboard)}</div></div>`);
  return html.join('');
}

/** A touch bubble tile's queue (DECISIONS.md: how many queued, top right; the one under way's progress, a blue line at
 * the bottom), over the selected buildings. */
function queueFacts(h: Hud, b: Button): string {
  const t = b.icon ?? b.type;
  if (!t || (DEFS[t]?.kind !== 'unit' && DEFS[t]?.kind !== 'upgrade')) return '';
  const own = h.input.own();
  const n = own.reduce((m, e) => m + e.queue.filter((q) => q === t).length, 0);
  if (!n) return '';
  const now = own.filter((e) => e.queue[0] === t).map((e) => 1 - e.trainLeft / h.world.trainTime(e, t));
  const pct = now.length ? Math.round(20 * Math.max(...now)) * 5 : 0;
  return `<b class="q">${n}</b>${now.length ? `<i class="bar" style="width:${pct}%"></i>` : ''}`;
}

/** Builders of one building or so (Thor, Osiris, Frigg): theirs in a single list, no « advanced » one. */
function onlyOwn(h: Hud): boolean {
  return h.workers().every((w) => (w.def as UnitDef).builds && !(w.def as UnitDef).builder);
}

/** A command's picture: what it makes, its weapon, its order's pictogram (the player's side's) or its research's. */
export function picture(h: Hud, b: Button): string {
  return commandPicture(h.world.players[h.player].faction, b);
}

/** One command button; `extra` goes inside it, after the cost, and `style` on it (a tree node's place). */
const PADLOCK = '<svg viewBox="0 0 12 14" width="12" height="14" aria-hidden="true"><path d="M3 6.2V4a3 3 0 0 1 6 0v2.2" fill="none" stroke="currentColor" stroke-width="1.5"/><path fill-rule="evenodd" fill="currentColor" d="M1 6h10v7.6H1zM6 8.1a1.3 1.3 0 0 0-.6 2.4V12h1.2v-1.5A1.3 1.3 0 0 0 6 8.1z"/></svg>';

/** The shortcut's letter, or a small padlock in its place on a unit or building whose tech-tree prerequisites are not met (point 289). */
function kbdHtml(h: Hud, b: Button): string {
  const label = keyLabel(h, b);
  return (b.icon || b.type) && b.reason?.startsWith('Requiert') ? `<kbd class="lock">${PADLOCK}</kbd>` : `<kbd${label.length > 2 ? ' class="wide"' : ''}>${label}</kbd>`;
}

/** The command behind a button, whatever its label says at the moment. */
const whatOf = (b: Button): string => b.ability ?? b.cmd ?? b.type ?? b.icon ?? '';

const costHtml = (b: Button) => (b.cost ? `<small${b.cost.minerals && b.cost.energy ? ' class="two"' : ''}>${b.cost.minerals ? `◆${b.cost.minerals}` : ''}${b.cost.energy ? ` ⚡${b.cost.energy}` : ''}</small>` : '');

export function buttonHtml(h: Hud, b: Button, extra = '', cls = '', style = ''): string {
  if (b.blank) return '<div class="cmd-blank" aria-hidden="true"></div>';
  const p = h.world.players[h.player];
  const cost = costHtml(b);
  const off = b.passive ? ' passive' : b.reason || (b.cost && !afford(p, b.cost)) ? ' off' : '';
  // At rest the seconds take the « + »'s place (720); hidden, not dropped: recentreGlyphs would move the drawing.
  const pic = b.dial ? picture(h, b).replace(`${ART_PLUS}"/>`, `"/><path d="${ART_PLUS}" visibility="hidden"/>`) : picture(h, b);
  const anim = b.key === h.pressed.key && performance.now() - h.pressed.at < 150 ? ` ${h.pressed.anim}` : '';
  const open = h.weaponMenu && b.icon === h.weaponMenu ? ' open' : '';
  return `<button class="cmd${off}${anim}${open}${pic ? ' has-icon' : ''}${b.auto ? ' autocast' : ''}${cls}" data-key="${b.key}"${whatOf(b) ? ` data-what="${whatOf(b)}"` : ''} aria-label="${b.label}"${b.reason ? ' aria-disabled="true"' : ''}${style}>${kbdHtml(h, b)}${pic}<span>${b.label}</span>${cost}${extra}${b.dial ? `<i class="cd-dial" data-dial="${b.ability ?? b.cmd ?? b.icon}" style="--dial:${dialPct(b.dial)}">${b.dialSec ? `<b${b.dialSec > 99 ? ' class="n3"' : ''}>${b.dialSec}</b>` : ''}</i>` : ''}</button>`;
}

const dialPct = (f: number) => `${(Math.min(1, Math.max(0, f)) * 100).toFixed(1)}%`;

/** Each Obélisque's Rappel under way: the tick its rest ends, and its whole length. */
const rappels = new WeakMap<Entity, { end: number; rest: number }>();

/**
 * How long the Rappel at rest on `o` lasts in all, in ticks: shorter with the Cercle d'énergie, but as it was when cast,
 * the sim keeping only what is left. Remembered from when it is first seen, so a Cercle finished meanwhile does not set
 * the dial back (720); first seen after that, the longer length when more is left than the shorter one.
 */
function rappelRest(w: World, o: Entity, left: number): number {
  const seen = rappels.get(o);
  if (seen && Math.abs(seen.end - w.tick - left) <= 1) return seen.rest;
  const a = ABILITIES.rappel;
  const withCercle = rechargeTicks('rappel', { ...a, cooldown: a.cooldown - RAPPEL.cercleCooldown * w.level(o.owner, 'cercle') });
  const rest = left > withCercle ? rechargeTicks('rappel', a) : withCercle;
  if (left > 0) rappels.set(o, { end: w.tick + left, rest });
  return rest;
}

/** The sides whose buildings' powers show their rest (720). */
const DIALS = new Set<string | undefined>(['isdaris', 'z', 'dieux', 'humains']);

/** A Z dial's 28 LCD blocks along the edge of a `w` × `h` button, clockwise from noon, the first `done` of them lit (720). */
export function zDial(done: number, w: number, h: number): string {
  const n = 7;
  const t = Math.max(3, w * 0.065);
  const gap = 1.5;
  const lx = (w - 2 - t) / n;
  const ly = (h - 2 - t) / n;
  const side = (f: (i: number) => number[]) => Array.from({ length: n }, (_, i) => f(i));
  const top = side((i) => [1 + i * lx, 1, lx - gap, t]);
  const round = [
    ...top.slice(3),
    ...side((i) => [w - 1 - t, 1 + i * ly, t, ly - gap]),
    ...side((i) => [w - 1 - (i + 1) * lx + gap, h - 1 - t, lx - gap, t]),
    ...side((i) => [1, h - 1 - (i + 1) * ly + gap, t, ly - gap]),
    ...top.slice(0, 3),
  ];
  const on = Math.round(done * round.length);
  return round.map(([x, y, rw, rh], i) => `<rect${i < on ? ' class="on"' : ''} x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${rw.toFixed(2)}" height="${rh.toFixed(2)}"/>`).join('');
}

/** A Dieux dial's beads along the edge, one at noon and one in each corner, gilded clockwise from noon (720). */
export function dieuxDial(done: number, w: number, h: number): string {
  const m = 4.4;
  const small = w < 50; // the phone's keys
  const [iw, ih] = [w - 2 * m, h - 2 * m];
  const gap = small ? 5.6 : 6.6;
  const a = 2 * Math.round(iw / gap / 2);
  const b = Math.round(ih / gap);
  const n = 2 * (a + b);
  const on = Math.round(done * n);
  const at = (i: number) =>
    i < a ? [m + (i * iw) / a, m]
    : i < a + b ? [m + iw, m + ((i - a) * ih) / b]
    : i < 2 * a + b ? [m + iw - ((i - a - b) * iw) / a, m + ih]
    : [m, m + ih - ((i - 2 * a - b) * ih) / b];
  return Array.from({ length: n }, (_, i) => {
    const [x, y] = at((i + a / 2) % n);
    return `<circle${i < on ? ' class="on"' : ''} cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${small ? 1.8 : 2.15}"/>`;
  }).join('');
}

/** A Humains dial's copper rivets along the frame's cut corners, heated one by one clockwise from noon (720). */
export function humainsDial(done: number, w: number, h: number): string {
  const m = 4.6;
  const k = Math.min(w, h) * 0.13;
  const [x1, y1] = [w - m, h - m];
  const p = [[w / 2, m], [x1 - k, m], [x1, m + k], [x1, y1 - k], [x1 - k, y1], [m + k, y1], [m, y1 - k], [m, m + k], [m + k, m], [w / 2, m]];
  const len = p.slice(1).map(([x, y], i) => Math.hypot(x - p[i][0], y - p[i][1]));
  const round = len.reduce((a, b) => a + b);
  const n = 4 * Math.round(round / 6.8 / 4);
  const on = Math.round(done * n);
  return Array.from({ length: n }, (_, i) => {
    let [d, s] = [(i * round) / n, 0];
    while (s < len.length - 1 && d > len[s]) d -= len[s++];
    const [x, y] = [0, 1].map((c) => p[s][c] + ((p[s + 1][c] - p[s][c]) * d) / len[s]);
    const dot = (cx: number, cy: number, r: number) => `<circle cx="${cx.toFixed(2)}" cy="${cy.toFixed(2)}" r="${r}"/>`;
    return `<g${i < on ? ' class="on"' : ''}>${dot(x, y, 2.1)}${dot(x - 0.6, y - 0.7, 0.6)}</g>`; // the rivet, its glint
  }).join('');
}

/** What is drawn round the button, by side; the Isdaris' ring is all CSS (hud-isdaris.css). */
const DRAWN: Record<string, typeof zDial | undefined> = { z: zDial, dieux: dieuxDial, humains: humainsDial };

/** The dials turn in place, the card not rebuilt for them (a rebuild under the pointer loses a click). */
export function turnDials(h: Hud, root: HTMLElement = h.card): void {
  const draw = DRAWN[h.world.players[h.player].faction];
  for (const b of h.buttons) {
    if (!b.dial) continue;
    const d = root.querySelector<HTMLElement>(`.cd-dial[data-dial="${b.ability ?? b.cmd ?? b.icon}"]`);
    d?.style.setProperty('--dial', dialPct(b.dial));
    const sec = d?.querySelector('b');
    if (sec && b.dialSec && sec.textContent !== String(b.dialSec)) sec.textContent = String(b.dialSec);
    if (!d || !draw) continue;
    const { clientWidth: w, clientHeight: ht } = d;
    const marks = draw(1 - Math.min(1, b.dial), w, ht);
    if (d.dataset.marks === marks) continue;
    d.dataset.marks = marks;
    d.querySelector('svg')?.remove();
    d.insertAdjacentHTML('afterbegin', `<svg width="${w}" height="${ht}" aria-hidden="true">${marks}</svg>`);
  }
}

/**
 * The build list as a tech tree (techtree.ts, from DEFS): a column per step of requirements, each building in the row
 * of the first thing it needs, so the links run straight. A requirement that is not built but evolved into (the
 * Intelligence suprême) stands in the tree too, as a node that cannot be clicked, linked to what it evolves from. Locked
 * buildings are greyed with what they lack (World.lacks); built ones are ticked. Links are drawn once laid out
 * (drawLinks). On a touch screen (DECISIONS.md 5b) it fills the screen, prerequisites on top when upright, with a
 * Pod's add-ons, the « one of » links and the gods a building needs; each card says its time and how many are built.
 */
function treeHtml(h: Hud): string {
  const btn = new Map(h.buttons.filter((b) => b.icon && !b.side).map((b) => [b.icon!, b]));
  const lvl = h.mobile && !upright(); // on its side: a level a row across the width (13/12)
  let ns = techTree([...btn.keys()], h.mobile);
  // Only buildings, and the gods the temples need: no unit nobody's building waits for (the Esprit, 13/12).
  if (lvl) ns = ns.filter((x) => DEFS[x.t].kind !== 'unit' || ns.some((y) => y.needs.includes(x.t) || y.any.includes(x.t)));
  const down = h.mobile;
  const n = (t: string) => built(h).get(t) ?? 0;
  // On a touch screen the first row holds the heading (Construire, Fermer).
  const top = h.mobile ? 2 : 1;
  const per = h.mobile ? 0 : gridWidth(ns);
  // An upright phone: a band per step of requirements, four cards a row, no links (05/12: the tree ran off the right).
  // On a phone (≤ 520 px wide) three cards a row (hud-mobile.css, hud-humains.css): at four their names broke and their costs were cut.
  const fl = down ? floors(ns, lvl ? 6 : matchMedia('(max-width: 520px)').matches ? 3 : 4) : undefined;
  const cell = (i: number, x: TreeNode) => (per ? [i % per, Math.floor(i / per)] : fl ? fl.at.get(x)! : [x.depth, x.row]);
  const at = (x: TreeNode, i: number) => ` style="grid-column:${cell(i, x)[0] + 1};grid-row:${cell(i, x)[1] + top}" data-t="${x.t}" data-req="${x.needs.join(' ')}"${x.any.length ? ` data-any="${x.any.join(' ')}"` : ''}`;
  const html = ns.map((x, i) => {
    const t = x.t;
    const tick = n(t) > 0 ? ' have' : '';
    const b = btn.get(t);
    if (b) {
      // The Machines' console: one amber word for what it lacks (the whole in the tooltip).
      const lock = !b.reason ? '' : zConsole(h) && !h.mobile ? `<b class="rt"><span class="lk">${lockWord(b.reason)}</span></b>` : `<em>${b.reason}</em>`;
      return buttonHtml(h, b, lock + (h.mobile ? cardFacts(t, n(t)) : ''), ` node${tick}`, at(x, i));
    }
    const why = h.world.lacks(h.player, t, built(h));
    const src = x.from && DEFS[x.from].name;
    const note = !h.mobile ? (src ? `évolution : ${src}` : 'à obtenir') : x.kind === 'addon' ? `ajout du ${src}` : x.kind === 'unit' ? `produit : ${src}` : src ? `évolution : ${src}` : 'à obtenir';
    return `<div class="node ghost${h.mobile ? ` ${x.kind}` : ''}${tick}${why && !tick ? ' off' : ''}"${at(x, i)}>${img(t, '')}<span>${DEFS[t].name}</span><em>${note}</em>${h.mobile && n(t) ? `<b class="n">×${n(t)}</b>` : ''}</div>`;
  });
  for (const b of fl?.bands ?? []) html.push(`<div class="floor" style="grid-row:${b.row + top}">${b.depth + 1} · ${b.after.length ? `après ${b.after.map((t) => DEFS[t].name).join(', ')}` : b.depth ? `après l'étape ${b.depth}` : 'sans prérequis'}</div>`);
  const rows = per ? Math.ceil(ns.length / per) : ns.reduce((m, x) => Math.max(m, x.row + 1), 0);
  const cols = per || ns.reduce((m, x) => Math.max(m, x.depth + 1), 0);
  const back = h.buttons.find((b) => !b.icon && !b.side);
  if (back && h.mobile) html.push(`<div class="tree-head"><b>Construire</b><span>Touchez un bâtiment pour le poser. Grisé : il attend ses prérequis.</span>${buttonHtml(h, back, '', ' close')}</div>`);
  // In the grid, the last cell when there is one free; under the first column otherwise.
  else if (back) html.push(buttonHtml(h, back, '', ' node back', per && ns.length % per ? ` style="grid-column:${(ns.length % per) + 1};grid-row:${rows}"` : ` style="grid-column:1;grid-row:${rows + 1}"`));
  // The Obélisque's own commands in a column of their own, right of the tree (backlog 146).
  const side = h.buttons.filter((b) => b.side);
  if (side.length) html.push(`<div class="side" style="grid-column:${cols + 1};grid-row:1 / span ${Math.max(rows, 1)}">${side.map((b) => buttonHtml(h, b)).join('')}</div>`);
  return html.join('');
}

/**
 * A desktop tree with no link at all (the Dieux': their temples need gods, not buildings) as a grid of 5 a row at most,
 * rows as even as can be, not one tall column over the middle of the screen (the user's remark of 05/12): its width,
 * or 0 to keep the tree.
 */
export function gridWidth(ns: TreeNode[]): number {
  return ns.length > 5 && ns.every((x) => x.depth === 0) ? Math.ceil(ns.length / Math.ceil(ns.length / 5)) : 0;
}

/**
 * The upright touch tree's bands: one per step of requirements, its cards `per` a row in their tree order, after a
 * heading row naming what the step's cards need from the step before. Cells and rows from 0, below the tree's head.
 */
export function floors(ns: TreeNode[], per = 4): { at: Map<TreeNode, [number, number]>; bands: { row: number; depth: number; after: string[] }[] } {
  const at = new Map<TreeNode, [number, number]>();
  const bands: { row: number; depth: number; after: string[] }[] = [];
  let row = 0;
  for (let d = 0; d <= Math.max(-1, ...ns.map((x) => x.depth)); d++) {
    const xs = ns.filter((x) => x.depth === d).sort((a, b) => a.row - b.row);
    if (!xs.length) continue;
    const before = new Set(ns.filter((x) => x.depth === d - 1).map((x) => x.t));
    bands.push({ row: row++, depth: d, after: [...new Set(xs.flatMap((x) => [...x.needs, ...x.any]))].filter((t) => before.has(t)) });
    xs.forEach((x, i) => at.set(x, [i % per, row + Math.floor(i / per)]));
    row += Math.ceil(xs.length / per);
  }
  return { at, bands };
}

/** A touch screen held upright: the tree runs downwards there. */
function upright(): boolean {
  return matchMedia('(orientation: portrait)').matches;
}

/** A touch tree card's time and count built (« ×2 »). */
function cardFacts(t: string, n: number): string {
  const d = DEFS[t] as BuildingDef;
  return `${d.buildTime ? `<i class="s">⏱ ${d.buildTime} s</i>` : ''}${n ? `<b class="n">×${n}</b>` : ''}`;
}

/** The local player's finished buildings by type, counted once a tick for every requirement check and tick of the card. */
const builtCache = new WeakMap<object, { tick: number; player: number; n: Map<string, number> }>();
function built(h: Hud): Map<string, number> {
  const c = builtCache.get(h.world);
  if (c && c.tick === h.world.tick && c.player === h.player) return c.n;
  const n = h.world.builtCounts(h.player);
  builtCache.set(h.world, { tick: h.world.tick, player: h.player, n });
  return n;
}

/** Draws the tree's links again (the touch tree pinched to another size). */
function relink(card: HTMLElement): void {
  if (!card.classList.contains('tree')) return;
  card.querySelector('svg.links')?.remove();
  drawLinks(card);
}

/** Redraws the tree's links when the card changes size (a window resized, a phone turned); made on first use (browser only). */
let linker: ResizeObserver | undefined;
function relinkOnResize(card: HTMLElement): void {
  linker ??= new ResizeObserver((entries) => {
    for (const { target } of entries) {
      const c = target as HTMLElement;
      if (!c.classList.contains('tree') || c.dataset.size === `${c.clientWidth}x${c.clientHeight}`) continue;
      c.querySelector('svg.links')?.remove();
      drawLinks(c);
    }
  });
  linker.observe(card);
  if (!card.dataset.scrolls) {
    card.dataset.scrolls = '1';
    card.addEventListener('scroll', () => moreRight(card), { passive: true });
    if (document.body.classList.contains('mobile')) pinchable(card);
  }
}

/** The touch tree on its side: two fingers pinch it bigger or smaller (its cards' scale, --tk, 0.6 to 1.4), the links drawn anew. */
function pinchable(card: HTMLElement): void {
  let from = 0;
  let scale = 1;
  const spread = (e: TouchEvent) => Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);
  card.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 2 || !card.classList.contains('tree')) return;
    from = spread(e);
    scale = Number(card.style.getPropertyValue('--tk')) || 1;
  }, { passive: true });
  card.addEventListener('touchmove', (e) => {
    if (e.touches.length !== 2 || !from || !card.classList.contains('tree')) return;
    e.preventDefault(); // the fingers zoom the tree, not the page
    if (card.classList.contains('down')) return; // upright, four cards fill the width: a pinch would only stretch them in height
    card.style.setProperty('--tk', Math.max(0.6, Math.min(1.4, (scale * spread(e)) / from)).toFixed(2));
    relink(card);
  }, { passive: false });
  card.addEventListener('touchend', (e) => e.touches.length < 2 && (from = 0), { passive: true });
}

/** Marks a tree that has more to the right than it shows (its right edge fades), until scrolled to its end. */
function moreRight(card: HTMLElement): void {
  card.classList.toggle('more', card.classList.contains('tree') && card.scrollLeft + card.clientWidth < card.scrollWidth - 2);
}

/** The tree's links, drawn under its nodes once they are laid out: amber, dashed towards a locked building. */
function drawLinks(card: HTMLElement): void {
  card.dataset.size = `${card.clientWidth}x${card.clientHeight}`;
  moreRight(card);
  if (card.classList.contains('down') && !card.classList.contains('lvl')) return; // the upright phone's bands say what each step needs, in words
  const box = card.getBoundingClientRect();
  const k = uiScale();
  const rect = new Map([...card.querySelectorAll<HTMLElement>('[data-t]')].map((n) => [n.dataset.t!, n]));
  const paths = { open: '', lock: '', any: '' };
  for (const n of rect.values()) {
    const b = n.getBoundingClientRect();
    const any = (n.dataset.any ?? '').split(' ').filter(Boolean);
    for (const r of [...(n.dataset.req ?? '').split(' ').filter(Boolean), ...any]) {
      const a = rect.get(r)?.getBoundingClientRect();
      if (!a) continue;
      const kind = any.includes(r) ? 'any' : n.classList.contains('off') ? 'lock' : 'open';
      if (card.classList.contains('lvl')) {
        // Downwards: from the foot of what is needed to the head of the building, bending in the gap above it.
        const vx1 = (a.left + a.width / 2 - box.left) / k + card.scrollLeft;
        const vy1 = (a.bottom - box.top) / k + card.scrollTop;
        const vx2 = (b.left + b.width / 2 - box.left) / k + card.scrollLeft;
        const vy2 = (b.top - box.top) / k + card.scrollTop;
        const my = Math.round(Math.max(vy1 + 4, vy2 - 6));
        paths[kind] += `M${Math.round(vx1)} ${Math.round(vy1)}V${my}H${Math.round(vx2)}V${Math.round(vy2)}`;
        continue;
      }
      // Screen distances back to the card's own pixels: the console is zoomed by the interface's size (Options).
      const x1 = (a.right - box.left) / k + card.scrollLeft;
      const y1 = (a.top + a.height / 2 - box.top) / k + card.scrollTop;
      const x2 = (b.left - box.left) / k + card.scrollLeft;
      const y2 = (b.top + b.height / 2 - box.top) / k + card.scrollTop;
      // The bend just before the node's own column: a link that skips a column runs along its row, not down through its nodes.
      const mx = Math.round(Math.max(x1 + 6, x2 - 11));
      paths[kind] += `M${Math.round(x1)} ${Math.round(y1)}H${mx}V${Math.round(y2)}H${Math.round(x2)}`;
    }
  }
  card.insertAdjacentHTML('afterbegin', `<svg class="links" width="${card.scrollWidth}" height="${card.scrollHeight}" aria-hidden="true"><path d="${paths.open}"/><path class="lock" d="${paths.lock}"/>${paths.any ? `<path class="any" d="${paths.any}"/>` : ''}</svg>`);
}

/**
 * The weapon panel: an extra LCD screen as wide as the command card, standing on top of it, a grid like it; it
 * unfolds upwards from the socle's button (the first frame it shows), with a flicker. Hidden when no socle is open.
 */
function placeMenu(h: Hud): void {
  const at = h.menuItems.length ? h.card.querySelector<HTMLElement>('.cmd.open') : null;
  const opening = !!at && h.menu.hidden;
  if (h.menu.hidden !== !at) h.menu.hidden = !at;
  if (!at) {
    h.weaponMenu = null; // its socle no longer on the card (another selection)
    return;
  }
  const card = h.card.getBoundingClientRect();
  const r = at.getBoundingClientRect();
  // In screen pixels, set in the menu's own: it is zoomed by the interface's size (Options).
  const k = uiScale();
  h.menu.style.left = `${card.left / k}px`;
  h.menu.style.width = `${card.width / k}px`;
  h.menu.style.top = `${Math.max(4, card.top - h.menu.getBoundingClientRect().height - 4) / k}px`;
  if (!opening) return;
  h.menu.style.transformOrigin = `${(r.left + r.width / 2 - card.left) / k}px 100%`;
  h.menu.classList.remove('unfold');
  void h.menu.offsetWidth; // restarts the animation
  h.menu.classList.add('unfold');
}

/** A weapon picked in the menu (a click, a tap or its key). */
export function pressMenu(h: Hud, b: Button): void {
  if (b.reason || (b.cost && !afford(h.world.players[h.player], b.cost))) return h.audio.play('error', 0.4);
  h.audio.play('click');
  b.action();
}

/** A build's rest for the Obélisque, in the tooltip's cost line: « recharge 17,5 s ». */
export const rechargeText = (s: number) => `↻ recharge ${String(s).replace('.', ',')} s`;

/** Fills and places the tooltip above a command button (or another button, `given` saying what it does); `fan`: above
 * (else under) that whole box instead, the touch ring's. */
/** A tooltip's attack line; none for an unarmed unit's unseen reach (Prêtresse, équilibreur 05/12). */
export const attackStat = (a: Attack | undefined): string => (arms(a) ? `${a.damage} dégâts${isMelee(a) ? ', mêlée' : `, portée ${a.range}`}` : '');

/** A Z machine's target type, named as on its sheet: at each tier from `tier` on where it changes (Adrien 25/12). */
export function targetLine(d: UnitDef, tier = 1): string {
  const at = (t: number) => CLASS_NAMES[(t > 1 && d.tiers?.[t - 2]?.cls) || (d.cls ?? 'BL')];
  let line = `Type : ${at(tier)}`;
  for (let t = tier + 1; t <= 1 + (d.tiers?.length ?? 0); t++) if (at(t) !== at(t - 1)) line += `, ${at(t)} au niveau ${t}`;
  return line;
}

export function showTip(h: Hud, button: HTMLElement, given?: Button, fan?: Box): void {
  // A command, or a weapon in the socle's menu.
  const b = given ?? (button.dataset.wkey ? h.menuItems.find((x) => x.key === button.dataset.wkey) : buttonOf(h, button));
  if (!b) return;
  // A socle whose weapons are open: its tooltip would lie over their names and costs (a long press still asks for it).
  if (h.weaponMenu && b.icon === h.weaponMenu && h.tipPinned !== button) return void (h.tip.hidden = true);
  const d = DEFS[b.type ?? b.icon ?? ''] as UnitDef | BuildingDef | UpgradeDef | undefined;
  const p = h.world.players[h.player];
  const lines: string[] = [`${b.weapon ? weaponIcon(b.weapon) : ''}<b>${b.label}</b>${b.key ? ` <kbd>${keyLabel(h, b)}</kbd>` : ''}`];
  if (b.cost && (!button.dataset.wkey || h.tipPinned === button)) {
    const parts = [b.cost.minerals ? `◆ ${b.cost.minerals} minerai` : '', b.cost.energy ? `⚡ ${b.cost.energy} énergie` : ''];
    if (d?.kind === 'unit') parts.push(`⌂ ${d.supply} logistique`);
    if (d && 'buildTime' in d) parts.push(`⏱ ${b.seconds ?? d.buildTime} s`);
    if (b.recharge !== undefined) parts.push(rechargeText(b.recharge));
    lines.push(parts.filter(Boolean).join(' · '));
  }
  if (d?.kind === 'unit' || d?.kind === 'building') {
    const stats = [`${d.hp} PV`];
    if (d.shield) stats.push(`${d.shield} bouclier`);
    if (attackStat(d.attack)) stats.push(attackStat(d.attack));
    if ((d as UnitDef).heal) stats.push('soigne');
    if ((d as BuildingDef).bunker) stats.push((d as BuildingDef).energyRate ? `${(d as BuildingDef).bunker} ouvriers à l’intérieur, 25 % chacun` : `abrite ${(d as BuildingDef).bunker} soldats`);
    if ((d as BuildingDef).trains?.length) stats.push(`produit : ${(d as BuildingDef).trains!.map((t) => DEFS[t].name).join(', ')}`);
    lines.push(stats.join(' · '));
    // Z socles: a second step follows the click (the weapon), easy to miss.
    if (d.kind === 'unit' && (d as UnitDef).weapons) lines.push('Socle : reçoit une arme, choisie ensuite (mitrailleuse gratuite).');
    if (d.kind === 'unit' && d.faction === 'z') lines.push(targetLine(d as UnitDef));
  }
  if (d?.kind === 'upgrade' && d.effect) lines.push(d.effect);
  if (b.note) lines.push(b.note);
  if (b.ability && ABILITIES[b.ability].effect) lines.push(ABILITIES[b.ability].effect!);
  if (b.weapon === 'laserlourd') lines.push(`<b>${ABILITIES.attaqueenfaisceau.name}</b> ${ABILITIES.attaqueenfaisceau.effect}`);
  if (b.cmd === 'rally') lines.push('Les unités produites vont à ce point. Sur téléphone : appui long sur le terrain, bâtiment sélectionné.');
  if (b.cmd === 'debarquer') lines.push('Fait sortir les unités abritées.');
  if (b.reason) lines.push(`<span class="need">${zConsole(h) ? lacking(b.reason) : b.reason}</span>`);
  else if (b.cost && !afford(p, b.cost)) lines.push('<span class="need">Ressources insuffisantes</span>');
  h.tip.innerHTML = lines.map((l) => `<div>${l}</div>`).join('');
  h.tip.hidden = false;
  const r = button.getBoundingClientRect();
  // A node of a build tree: above the whole tree, so the tooltip hides neither the node nor its neighbours.
  const tree = button.closest('.hud-card.tree')?.getBoundingClientRect();
  // Placed as drawn, set in its own pixels: the tooltip is zoomed by the interface's size (Options).
  const k = uiScale();
  const drawn = h.tip.getBoundingClientRect();
  // Computers: always at the same place, just above the command panel, whatever button the pointer is on (as in StarCraft II).
  const panel = button.closest('.hud-card, .cmd-menu')?.getBoundingClientRect();
  const still = panel && !fan && !h.mobile && !document.body.classList.contains('tactile');
  const pos = fan ? tipPlace(fan, undefined, drawn.width, drawn.height, innerWidth, innerHeight) : still ? tipAbove(panel, drawn.width, drawn.height, innerWidth, innerHeight) : tipPlace(r, tree, drawn.width, drawn.height, window.innerWidth, window.innerHeight);
  h.tip.style.left = `${pos.left / k}px`;
  h.tip.style.top = `${pos.top / k}px`;
}

type Box = { left: number; top: number; bottom: number; width: number };
/** A tooltip `w` × `ht` just above the command panel `p`, its right edge on the panel's, inside the screen. */
export function tipAbove(p: Box, w: number, ht: number, sw: number, sh: number): { left: number; top: number } {
  return { left: Math.max(6, Math.min(sw - w - 6, p.left + p.width - w)), top: Math.max(6, Math.min(sh - ht - 6, p.top - ht - 8)) };
}
/** Where a tooltip `w` × `ht` goes for a button at `r`: centred over it, inside the screen; over a build tree, above
 * the tree itself; under the button when there is no room above (the queues' column at the top). */
export function tipPlace(r: Box, tree: Box | undefined, w: number, ht: number, sw: number, sh: number): { left: number; top: number } {
  const left = Math.max(6, Math.min(sw - w - 6, r.left + r.width / 2 - w / 2));
  const over = tree ?? r;
  const top = over.top - ht - 8;
  return { left, top: Math.max(6, Math.min(sh - ht - 6, top < 6 ? r.bottom + 8 : top)) };
}

function afford(p: { minerals: number; energy: number }, c: Cost): boolean {
  return p.minerals >= c.minerals && p.energy >= c.energy;
}
