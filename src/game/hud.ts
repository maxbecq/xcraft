import { type Scene, Vector3 } from 'three';
import { type BuildingDef, DEFS, type UnitDef } from '../data';
import { el, img, noIcon, recentreGlyphs } from './glyphs';
import type { GameMap } from '../map';
import { OTHER_ZONE } from '../sim/buildings';
import { FP, TICK_RATE } from '../sim/fixed';
import { PlaceGrid } from '../render/placegrid';
import { PlaceGhost } from '../render/place-ghost';
import { type Command, type Entity, type GameEvent, REPAIR, type World } from '../sim/world';
import type { Audio } from '../audio';
import type { Input } from './input';
import { Portrait } from '../render/portrait';
import { materialisationReady, showEnd, showEvents, showOut, wellsRunDry } from './hud-toasts';
import { fitSheet, updatePanel, zConsole } from './hud-panel';
import { zGlitch } from './hud-z-glitch';
import { cancelSlot, toggleProd, updateBar, updateGroups, updateIdle, updateIdleProd, updateProd } from './hud-bar';
import { freeAsKnown, ghostAt, inertSpot, makePinUi, obelisksOf, place, spotAt, updateGhost } from './hud-place';
import { leaveAlt, slideAlt, updateAlt } from './hud-alt';
import { altProdClick, altProdTip, altProdUndo } from './hud-altprod';
import { PoseConfirm } from './hud-pose';
import { NOT_RAPID, castUnderCursor, issueAimedAbility, rapid, unqueueAt, unqueueLast } from './hud-orders';
import { AlertLog } from './ergo';
import { idleChip, showAlertRank, wireErgo } from './hud-ergo';
import { updateGods } from './hud-gods';
import { AimPreview } from './aim-preview';
import { uiScale } from '../access';
import { type Button, buttonOf, buttonsFor, GRID_CODES, pressButton, pressMenu, sameCommand, samePlace, showTip, updateCard } from './hud-card';

/** The sheet and the commands stay this long after the last touch, press or new selection (the user's choice, 2026-11-24). */
const TUCK_MS = 2800;
/** Two taps this close in time are one double tap (as for units). */
const DOUBLE_TAP_MS = 350;

/** Resource bar, selection panel, command card, messages and building placement. */
/**
 * A HUD control has the keyboard's focus (a god's portrait, a button reached by Tab): Tab then moves it on instead of
 * cycling a mixed selection (Codex 29/11: the selection cycled and the focus stayed put). A control just clicked with
 * the mouse has no visible focus, and Tab still cycles.
 */
export const keyboardFocus = (t: EventTarget | null): boolean => t instanceof HTMLElement && t !== document.body && t.matches(':focus-visible');

export class Hud {
  readonly bar = el('div', 'hud-bar');
  /** Bottom console: minimap slot, selection panel, command card. */
  private readonly console = el('div', 'console');
  readonly mapSlot = el('div', 'slot map-slot');
  private readonly panel = el('div', 'hud-panel');
  /** Selection text, beside the live portrait. */
  readonly details = el('div', 'details');
  readonly portrait = new Portrait();
  readonly card = el('div', 'hud-card');
  readonly toasts = el('div', 'hud-toasts');
  /** Where the last attack alerts happened (tiles), up to 8: Space goes to the newest, pressed again to the one before;
   * a click on its message goes to that one. */
  readonly alerts = new AlertLog();
  /** Set by the game: marks an alert on the minimap, and moves the view. */
  ping: (x: number, y: number) => void = () => {};
  focus: (x: number, y: number) => void = () => {};
  /** Hit points (and shield) of our things at the last tick, to find where an attack lands. */
  readonly lastHp = new Map<number, number>();
  /** When each of ours was last hurt (ms), for the red edge on its picture in the selection. */
  readonly hitAt = new Map<number, number>();
  /** Our workers on their way to build, by id, with what: to name a building cancelled for want of resources. */
  readonly sites = new Map<number, string>();
  /** Idle workers: their count on a button in the top bar (hidden at none); it flashes as one more stops. */
  readonly idle = el('button', 'chip idle-workers');
  idleCount = 0;
  /** The side the top bar shows: ours; a spectator's follows the selection (hud-bar.ts, followed). */
  shown = 0;
  /** Production buildings with an empty queue: a click goes through them one by one. */
  readonly idleProd = el('button', 'chip idle-prod');
  idleProdCount = 0;
  /** Isdaris: Projection spatiale d'Obélisque, under the supply (Adrien 20/12), no hotkey yet. */
  readonly projection = el('button', 'projection');
  /** The production panel (F3 or its button): every producer of ours, what it makes and how far along, idle ones dimmed;
   * a click on a row selects that producer and shows it. */
  readonly prodToggle = el('button', 'chip prod-toggle');
  readonly prod = el('div', 'prod-panel');
  readonly prodList = el('div', 'prod-list');
  prodKey = '';
  /** Control groups: one icon each (the group's most numerous type), with its key and head count. */
  readonly groups = el('div', 'groups');
  groupsKey = '';
  /** When a group was last set, as the chips last showed. */
  groupsAt = -1;
  buttons: Button[] = [];
  /** Hotkeys by place in the card rather than by name (Options). */
  gridKeys = false;
  cardKey = '';
  /** Last button pressed and how it reacted, so the card rebuilt by that press keeps the animation. */
  pressed = { key: '', anim: '', at: -Infinity };
  /** Open build menu: basic buildings, or the advanced (tech) ones. */
  buildMenu: false | 'basic' | 'advanced' = false;
  /** Z Plate-forme: the socle whose weapon is being picked before it is queued. */
  weaponMenu: string | null = null;
  /** The Psycho-assembleur's sub-menu open (équilibreur 24/11: its units, its research), for the selection it was opened on. */
  subMenu: { sel: string; kind: 'units' | 'research' } | null = null;
  /** Its weapons, in a menu dropped under the socle's button (`menu`). */
  menuItems: Button[] = [];
  readonly menu = el('div', 'cmd-menu');
  placing: string | null = null;
  /** Z: the Pod whose add-on (`placing`) is being put in one of its 8 places (équilibreur 22/11). */
  addonPod: number | null = null;
  /** The building type being placed, if any. */
  get placingType(): string | null {
    return this.placing;
  }
  /** Waiting for a click to attack or attack-move. */
  targeting = false;
  /** The click aims a Forge's Observation céleste instead of an attack. */
  scanning = false;
  /** Unit ability being aimed (none: a building's). */
  aimed?: string;
  readonly banner = el('div', 'hud-banner');
  /** When the end banner last came up (ms): a press begun before it (a finger already down) does not press its buttons. */
  endShownAt = 0;
  /** The player's own side is out while the match goes on (said once). */
  outShown = false;
  /** That « out » banner is the one up now (the end banner takes its place). */
  outUp = false;
  /** More buttons for the end-of-game banner (the telemetry's). */
  endButtons = '';
  /** A match against a friend online: the end offers a rematch instead of a new game; a group game online offers neither. */
  online: boolean | 'group' = false;
  readonly tip = el('div', 'cmd-tip');
  /** The button whose tooltip a long press left open (touch screens): kept until a touch elsewhere, over the card's rebuilds. */
  tipPinned: HTMLElement | null = null;
  /** The command the cursor rests on (desktop): its tooltip is put back when a click rebuilds the card. */
  tipHover: HTMLElement | null = null;
  /** Option « Replier les panneaux » (touch screens): the sheet and the commands slide down this long after the last
   * touch on them, a new selection or a command; the tab left at the bottom brings them back. */
  readonly tab = el('button', 'console-tab');
  touchedAt = 0;
  /** The marking menu (game/radial.ts) is open: a finger still choosing. */
  ringOpen = false;
  /** When the ring was last open, or gave its order: the panels stay folded until touched or a new pick after it. */
  ringAt = -1;
  private tuckSel = '';
  readonly ghost: PlaceGhost;
  /** A building just ordered, shown where it will rise. */
  readonly pose: PoseConfirm;
  /** The alternative desktop interface (game/hud-alt.ts), and the selection it last opened the build tree for. Also on
   * for the touch interface (`mobile`), whose bubble, production list and build tree it shares. */
  alt = false;
  /** The touch interface (tools/maquettes-mobile/DECISIONS.md): no console, the commands in a bubble above the building
   * or a sheet at the bottom, the build tree full screen. Touch screens only; computers keep theirs. */
  mobile = false;
  /** Set by the game: the view slides down `px` screen pixels, briefly (the bubble's room above a building). */
  glide: (px: number) => void = () => {};
  altSel = '';
  /** The alternative interface: a choice was made in the bottom panel, which stays down till the selection is clicked again. */
  altGone = false;
  /** Set by the game: a building model's top (world units), for the bubble above it. */
  top: (id: number, built: boolean) => number | undefined = () => undefined;
  /** How far off its place its bars stand (render/overlay.ts shift): the bubble above them goes with them. */
  shift: (id: number) => [number, number] = () => [0, 0];
  readonly grid: PlaceGrid;
  /** A spell's reach and area while it is aimed (game/aim-preview.ts). */
  readonly aimView: AimPreview;
  /** What the grid's tiles were last drawn for: they are redrawn only when the cursor changes tile (or each second). */
  gridKey = '';

  constructor(
    readonly world: World,
    readonly map: GameMap,
    public player: number,
    readonly input: Input,
    scene: Scene,
    readonly issue: (c: Command) => void,
    readonly audio: Audio,
    /** Watching (AI against AI, a replay): the players' own messages are not shown. */
    readonly spectator = false,
  ) {
    this.panel.classList.add('slot');
    recentreGlyphs(this.console);
    // The touch interface: a way to let go of what is picked, a tap on the map being an order (the user, 05/12).
    const drop = el('button', 'deselect');
    drop.textContent = '×';
    drop.title = 'Désélectionner';
    drop.addEventListener('click', () => this.input.selected.clear());
    this.panel.append(this.portrait.canvas, this.details, drop);
    this.card.classList.add('slot');
    this.console.append(this.mapSlot, this.panel, this.card);
    // Phones: the production column stops above the drawer of commands instead of covering it (hud-mobile.css).
    const drawer = () => {
      const r = this.card.getBoundingClientRect();
      const on = document.body.classList.contains('mobile') && r.height > 0 && !this.card.matches('.bubble, .tree, .gone');
      document.body.style.setProperty('--drawer-top', on ? `${r.top / uiScale()}px` : '');
    };
    new ResizeObserver(drawer).observe(this.card);
    new ResizeObserver(() => fitSheet(this)).observe(this.details);
    new MutationObserver(drawer).observe(this.card, { attributes: true, attributeFilter: ['class'] });
    document.body.append(this.bar, this.console, this.toasts, this.banner, this.tab, this.projection);
    // Projection spatiale d'Obélisque (Adrien 20/12): an Obélisque for its price, placed anywhere the player sees.
    this.projection.hidden = spectator || world.players[player]?.faction !== 'isdaris';
    // Its picture, its price and its time on the button itself (Adrien 26/12), not only in the tooltip.
    const { cost, buildTime } = DEFS.obelisque as BuildingDef;
    this.projection.innerHTML = `${img('obelisque', '')}<span>Projection d’Obélisque</span><small>◆ ${cost.minerals} · ⏱ ${buildTime} s</small>`;
    this.projection.title = `Projection spatiale d’Obélisque : ${cost.minerals} minerai, ${buildTime} s, partout où l’on voit`;
    this.projection.addEventListener('click', () => {
      this.audio.play('click');
      this.placing = 'obelisque';
      this.buildMenu = false;
    });
    this.tab.hidden = true;
    this.tab.title = 'Afficher les panneaux';
    this.tab.addEventListener('click', () => (this.touchedAt = performance.now()));
    const touched = () => (this.touchedAt = performance.now());
    this.console.addEventListener('pointerdown', touched, true);
    this.console.addEventListener('scroll', touched, true);
    this.banner.hidden = true;
    this.idle.hidden = true;
    this.idle.title = 'Ouvriers inactifs : clic, le suivant ; double clic, tous';
    this.idle.addEventListener('click', () => idleChip(this));
    this.idleProd.title = 'Production à l’arrêt : passer les bâtiments en revue';
    this.idleProd.hidden = true;
    this.idleProd.addEventListener('click', () => this.input.selectIdleProducer(this.shown));
    this.prodToggle.title = 'Production (F3) : toutes les files d’un coup d’œil';
    this.prodToggle.hidden = spectator;
    this.prodToggle.addEventListener('click', () => toggleProd(this));
    this.prod.hidden = true;
    const close = el('button', 'prod-close');
    close.textContent = '×';
    close.title = 'Fermer';
    close.addEventListener('click', () => toggleProd(this));
    this.prod.append(close, this.prodList);
    document.body.append(this.prod);
    // On a touch screen, a tap anywhere else closes it (and does nothing more on the map).
    window.addEventListener('pointerdown', (e) => {
      const t = e.target as Node;
      if (e.pointerType !== 'touch' || this.mobile || this.prod.hidden || this.prod.contains(t) || this.prodToggle.contains(t)) return;
      toggleProd(this);
      if (t instanceof HTMLCanvasElement) e.stopPropagation();
    }, { capture: true });
    this.prod.addEventListener('click', (e) => {
      if (altProdClick(this, e.target as HTMLElement)) return;
      const q = (e.target as HTMLElement).closest<HTMLElement>('[data-slot]');
      if (q) return cancelSlot(this, q);
      const id = Number((e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id);
      const b = this.world.entities.get(id);
      if (!b || b.owner !== this.player) return;
      this.input.selected.clear();
      this.input.selected.add(b.id);
      this.focus(b.x / FP, b.y / FP);
    });
    this.prod.addEventListener('contextmenu', (e) => {
      if (altProdUndo(this, e.target as HTMLElement)) e.preventDefault();
    });
    window.addEventListener('keydown', (e) => {
      if (e.key !== 'F3' || spectator) return;
      e.preventDefault();
      toggleProd(this);
    });
    this.groups.addEventListener('click', (e) => {
      const k = (e.target as HTMLElement).closest<HTMLElement>('[data-g]')?.dataset.g;
      if (k) this.input.recallGroup(k);
    });
    this.ghost = new PlaceGhost(scene);
    this.pose = new PoseConfirm(scene, map);
    this.grid = new PlaceGrid(scene, map);
    this.aimView = new AimPreview(scene, map);
    makePinUi(this);
    wireErgo(this, this.panel);

    // Tooltip: shown at once over a command, with its cost, what it is and what it still needs.
    this.tip.hidden = true;
    document.body.append(this.tip);
    // The same over a unit to make in the alternative interface's production column (the user's choice of 2026-11-24).
    for (const [root, sel] of [[this.card, '.cmd'], [this.menu, '[data-wkey]'], [this.prodList, '.make']] as const) {
      root.addEventListener('pointerover', (e) => {
        const el = (e.target as HTMLElement).closest<HTMLElement>(sel);
        if (!el || e.pointerType === 'touch') return;
        if (root === this.prodList) altProdTip(this, el);
        else showTip(this, el), (this.tipHover = this.tip.hidden ? null : el);
      });
      root.addEventListener('pointerout', (e) => {
        // A finger leaves the page when it lifts: that is no hover ending, the help panel of a long press stays.
        if (e.pointerType === 'touch') return;
        if ((e.relatedTarget as HTMLElement | null)?.closest(sel) === (e.target as HTMLElement).closest(sel)) return;
        this.tip.hidden = true;
        this.tipHover = null;
      });
    }
    this.menu.hidden = true;
    document.body.append(this.menu);
    // A finger has no hover: a long press shows the tooltip (and presses nothing); a short one presses on release.
    let held: { press: () => void; long: boolean; timer: number } | null = null;
    const hold = (el: HTMLElement, press: () => void) => {
      if (held) clearTimeout(held.timer);
      const h: { press: () => void; long: boolean; timer: number } = (held = { press, long: false, timer: 0 });
      h.timer = window.setTimeout(() => {
        h.long = true;
        // The card may have been rebuilt under the finger (a recharge's countdown): the button as it is now, not the one gone (716).
        const now = el.isConnected ? el : (samePlace(this, el) ?? sameCommand(this, el));
        if (!now) return;
        this.tipPinned = now;
        showTip(this, now);
        if (this.tip.hidden) this.tipPinned = null;
      }, 300); // short: Safari's own long press on a picture (save / share) comes later
    };
    this.menu.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-wkey]');
      const item = this.menuItems.find((x) => x.key === el?.dataset.wkey);
      if (!item || !el) return;
      if (e.pointerType !== 'touch') return pressMenu(this, item);
      hold(el, () => pressMenu(this, item));
    });
    // A touch anywhere but on the help panel a long press opened closes it; on the map, it does nothing more.
    window.addEventListener(
      'pointerdown',
      (e) => {
        const t = e.target as HTMLElement;
        if (!this.tipPinned || this.tip.contains(t)) return;
        this.tipPinned = null;
        this.tip.hidden = true;
        if (t instanceof HTMLCanvasElement) e.stopPropagation();
      },
      true,
    );
    // A click or tap anywhere but the menu or its socle's button closes it.
    window.addEventListener(
      'pointerdown',
      (e) => {
        const t = e.target as HTMLElement;
        if (this.weaponMenu && !this.menu.contains(t) && !t.closest?.('.cmd.open')) this.weaponMenu = null;
      },
      true,
    );
    this.card.addEventListener('pointerdown', (e) => {
      const el = (e.target as HTMLElement).closest<HTMLElement>('[data-key]');
      const b = buttonOf(this, el);
      if (!b || !el) return;
      // Right click on a spell that can go on its own: on or off (équilibreur 03/12), not cast.
      if (e.button === 2 && b.toggle) {
        if (!this.spectator) {
          this.audio.play('click');
          b.toggle();
        }
        return;
      }
      if (e.pointerType !== 'touch') return pressButton(this, b);
      hold(el, () => pressButton(this, b));
    });
    const release = (press: boolean) => {
      if (!held) return;
      clearTimeout(held.timer);
      // A long press leaves its tooltip open, as a help panel: a touch elsewhere closes it (backlog 247).
      if (!held.long && press) held.press();
      held = null;
    };
    // On the window: the card may be rebuilt between the press and the release, its button gone from the page.
    window.addEventListener('pointerup', () => release(true));
    window.addEventListener('pointercancel', () => release(false));
    // A passenger's picture (the panel's, or the alternative interface's bubble): out, or picked for its powers.
    const unload = (out: HTMLElement, ev: PointerEvent) => {
      const of = Number(out.dataset.of);
      if (this.world.entities.get(of)?.owner !== this.player || this.spectator) return;
      this.audio.play('click');
      // Équilibreur 05/12: a click on a portrait lets that one out, whoever it is. A passenger with powers (notice: they
      // use them from a Fortin, équilibreur 06/12: not from a vehicle) is picked by a right click or Shift + click: its card shows them, and Sortir.
      const u = this.world.entities.get(Number(out.dataset.unload));
      if (u && this.world.abilitiesFor(u).length && out.dataset.pick && (ev.button === 2 || ev.shiftKey)) {
        this.input.selected.clear();
        this.input.selected.add(u.id);
        return;
      }
      return this.issue({ player: this.player, kind: 'unload', ids: [of], unit: Number(out.dataset.unload) });
    };
    this.card.addEventListener('pointerdown', (e) => {
      const out = (e.target as HTMLElement).closest<HTMLElement>('[data-unload]');
      if (out) unload(out, e);
    });
    this.panel.addEventListener('pointerdown', (e) => {
      const q = (e.target as HTMLElement).closest<HTMLElement>('[data-slot]');
      if (q) return cancelSlot(this, q);
      const out = (e.target as HTMLElement).closest<HTMLElement>('[data-unload]');
      if (out) return unload(out, e);
      const id = Number((e.target as HTMLElement).closest<HTMLElement>('[data-id]')?.dataset.id);
      if (!id) return;
      this.input.selected.clear();
      this.input.selected.add(id);
    });
    // Types without an icon yet (placeholder models): drop the broken image and stop asking for it.
    document.addEventListener(
      'error',
      (e) => {
        const img = e.target;
        if (img instanceof HTMLImageElement && img.dataset.icon) {
          noIcon.add(img.dataset.icon);
          img.remove();
        }
      },
      true,
    );
    window.addEventListener('keydown', (e) => {
      // Alt and a spell's key: its going on its own switched, as its button's right click (équilibreur 03/12).
      const auto = e.altKey && !e.ctrlKey && !e.metaKey && !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) ? (this.gridKeys && GRID_CODES.includes(e.code) ? [this.buttons[GRID_CODES.indexOf(e.code)]].filter((x) => x?.toggle) : this.buttons.filter((x) => x.toggle && `Key${x.key}` === e.code))[0] : undefined;
      if (auto) {
        e.preventDefault();
        if (!e.repeat && !this.spectator) {
          this.audio.play('click');
          auto.toggle!();
        }
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      // Delete (Shift+Backspace on keyboards without it): the selected units' last queued order taken out.
      const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;
      if (!typing && !this.spectator && (e.key === 'Delete' || (e.key === 'Backspace' && e.shiftKey)) && unqueueLast(this)) return e.preventDefault();
      const types = e.key === 'Tab' && !keyboardFocus(e.target) ? [...new Set(this.input.own().map((o) => o.type))] : [];
      if (types.length > 1) {
        // Tab: the next kind in a mixed selection becomes the active one (its abilities, its production; orders still go to
        // everyone, as in SC2);
        // Shift + Tab, the one before.
        e.preventDefault();
        // After the last kind, back to everyone's commands together.
        const cycle: (string | null)[] = [null, ...types];
        this.activeType = cycle[(cycle.indexOf(this.activeType) + (e.shiftKey ? cycle.length - 1 : 1)) % cycle.length];
        return;
      }
      this.commandsNow();
      const key = e.key === 'Escape' ? 'Escape' : e.key.toUpperCase();
      if (this.menuItems.length) {
        // The open weapon menu takes its keys and Escape first; any other key closes it and goes on.
        const item = this.menuItems.find((x) => x.key === key);
        if (item || key === 'Escape') {
          e.preventDefault();
          if (item && !e.repeat) pressMenu(this, item);
          else this.weaponMenu = null;
          return;
        }
        this.weaponMenu = null;
      }
      const slot = this.gridKeys ? GRID_CODES.indexOf(e.code) : -1;
      // In grid mode a letter only presses the buttons past the grid (and Escape still cancels).
      const b = slot >= 0 ? this.buttons[slot] : this.buttons.find((x, i) => x.key === key && (!this.gridKeys || key === 'Escape' || i >= GRID_CODES.length));
      if (b) {
        e.preventDefault();
        // Lancer rapide (option): a key casts at once, and held, again on the next caster as the cursor moves.
        this.keyed = e.repeat ? 'repeat' : 'press';
        if (!e.repeat) {
          this.rapidCast = false;
          pressButton(this, b);
          this.rapidKey = this.rapidCast ? b.key : null;
        } else if (this.rapidKey === b.key && !b.reason) b.action();
        this.keyed = null;
      }
    });
  }

  /** The selection's details, rebuilt only when more than its bars changed (so a hover or a tooltip on them holds). */
  detailsKey = '';
  /** The same without its figures: what the sheet's fit was last measured on (hud-panel.ts fitSheet). */
  detailsShape = '';
  /** The selection the sheet last wrote itself in for (Isdaris, hud-isdaris.css): its text redrawn keeps still. */
  writtenSel = '';

  /** When and where (tiles) an order was last aimed by a click on the map. */
  private aimedLast = { t: -Infinity, x: 0, z: 0 };

  /** Mouse clicks on the map while placing a building or choosing an attack target. */
  click(button: number, ground: Vector3 | null, shift: boolean, target?: Entity): boolean {
    if (this.targeting) {
      if (button === 0 && ground) {
        this.aim(ground.x, ground.z, target, shift);
        this.aimedLast = { t: performance.now(), x: ground.x, z: ground.z };
      }
      // Inert units are placed one after the other, till cancelled (a finger has no Shift).
      if ((!shift && this.aimed !== 'dummy') || button === 2) this.setTargeting(false);
      if (button === 2) this.altGone = false; // cancelled: no choice made, the panel back
      return true;
    }
    // The second click of a double click on what was just aimed at: it goes with the order, it picks nothing (point 230).
    const last = this.aimedLast;
    if (button === 0 && !this.placing && ground && !this.input.touching && performance.now() - last.t < DOUBLE_TAP_MS && Math.hypot(ground.x - last.x, ground.z - last.z) < 1) return true;
    // Shift-click on a waypoint of the queues shown: that order taken out.
    // On a waypoint, even one drawn over its target's model (an attack): the waypoint first (Codex 29/11).
    if (!this.placing && !this.spectator && shift && button === 0 && ground && unqueueAt(this, ground)) return true;
    if (!this.placing) return false;
    if (button === 2) {
      this.placing = null;
      this.altGone = false; // cancelled: no choice made, the panel back
      return true;
    }
    // A finger does not place at the first tap: it moves the footprint there; ✓ or a second tap there places it.
    if (this.input.touching) {
      if (ground && !this.pinTapped(ground, false)) this.pin = ground.clone();
      return true;
    }
    place(this, ground, shift);
    return true;
  }

  /**
   * Touch screens: the footprint stays where it was put (`pin`, on the ground) rather than under a finger that has no
   * hover. A finger on it drags it; a tap elsewhere on the map moves it there; ✓ places the building, a long press on
   * ✓ places it and keeps the order armed for another; ✕ drops the order.
   */
  pin: Vector3 | null = null;
  readonly pinUi = el('div', 'pin-ui');

  /** A finger down at (x, y) on the footprint (or a tile round it) takes hold of it. */
  grab(x: number, y: number): boolean {
    if (!this.placing || !this.pin) return false;
    const g = this.input.groundAt(x, y);
    const spot = spotAt(this, this.placing, this.pin);
    if (!g || !spot) return false;
    if (this.pinTapped(g, true)) return true;
    const size = (DEFS[this.placing] as BuildingDef).size;
    return g.x >= spot[0] - 1 && g.x <= spot[0] + size + 1 && g.z >= spot[1] - 1 && g.z <= spot[1] + size + 1;
  }

  private pinTap = { t: 0, x: 0, y: 0, down: false };
  /**
   * Touch: the second of two quick taps at the same spot places the building there (as ✓); refused there, it stays
   * armed. Seen at the finger's touch-down (`grab`) and at its release (`click`): a release after its own touch-down is
   * the same tap, not a second one.
   */
  private pinTapped(ground: Vector3, down: boolean): boolean {
    const now = performance.now();
    const s = this.input.toScreen(ground);
    const last = this.pinTap;
    this.pinTap = { t: now, ...s, down };
    if (!this.placing || (last.down && !down) || now - last.t > DOUBLE_TAP_MS || Math.hypot(s.x - last.x, s.y - last.y) > 40) return false;
    this.pinTap.t = 0;
    this.pin = ground.clone();
    const def = DEFS[this.placing] as BuildingDef;
    const spot = spotAt(this, this.placing, ground);
    const known = freeAsKnown(this);
    if (spot && !def.energyRate && !this.world.canPlace(this.placing, spot[0], spot[1], this.player, known)) {
      this.notify([{ player: this.player, kind: 'error', text: this.world.misplaced(def, spot[0], spot[1], this.player, known) }]);
      return true;
    }
    if (spot && ghostAt(this, spot[0], spot[1], def.size)) {
      this.notify([{ player: this.player, kind: 'error', text: 'Emplacement occupé.' }]);
      return true;
    }
    const by = obelisksOf(this, this.placing);
    if (spot && by && !this.world.materialisable(this.player, this.placing, spot[0], spot[1], by)) {
      this.notify([{ player: this.player, kind: 'error', text: OTHER_ZONE }]);
      return true;
    }
    this.audio.play('click');
    place(this, ground, false);
    return true;
  }

  /** The held footprint follows the finger. */
  drag(ground: Vector3 | null): void {
    if (ground && this.placing) this.pin = ground.clone();
  }

  /**
   * Left-click or tap on the minimap: the armed order's spot (attack, move, patrol, rally…), queued and still armed
   * with Shift, as on the ground (click). False: it moves the view.
   */
  minimapClick(x: number, y: number, shift = false): boolean {
    if (!this.targeting || this.aimed === 'dummy') return false; // there it moves the view, to place further on
    // An armed spell too, still armed: it is aimed on the ground alone (717, the user 29/12).
    if (this.scanning && !NOT_RAPID.has(this.aimed!)) return false;
    this.aim(x, y, undefined, shift);
    if (!shift) this.setTargeting(false);
    return true;
  }

  private attack(x: number, z: number, target?: Entity, queue = false): void {
    const ids = this.input.own().map((e) => e.id);
    // Any unit or building clicked, our own and our allies' too (Attaquer, then a click on it); not a resource.
    const enemy = target && target.owner >= 0 ? target.id : undefined;
    this.issue({ player: this.player, kind: 'attack', ids, x: Math.round(x * FP), y: Math.round(z * FP), target: enemy, queue });
    // Its mark on the ground, its sound and the units' answer, as for a right click.
    if (ids.length) this.input.showAttack(x, z, target);
    else this.audio.play('target');
  }

  private aim(x: number, z: number, target?: Entity, queue = false): void {
    // Rally point: of the selected producers, on the ground, a unit or a resource (as a building's right click).
    if (this.aimed === 'rally') return this.input.rallyAt(x, z, target);
    if (this.aimed === 'dummy') {
      const spot = inertSpot(this, new Vector3(x, 0, z));
      this.audio.play('order');
      return this.issue({ player: this.player, kind: 'dummy', ids: [], type: this.dummy, x: spot ? spot[0] * FP : Math.round(x * FP), y: spot ? spot[1] * FP : Math.round(z * FP) });
    }
    if (this.aimed === 'move') {
      // Bouger (the alternative interface's card): a plain move to the point, as a right click on the ground.
      this.issue({ player: this.player, kind: 'move', ids: this.input.own().map((e) => e.id), x: Math.round(x * FP), y: Math.round(z * FP), queue });
      return this.input.showMove(x, z);
    }
    if (this.aimed === 'repair') {
      // Réparer: the thing clicked, by the selected workers that may mend it (the simulation says if none can).
      this.audio.play('order');
      const ids = this.input.own().filter((e) => REPAIR[e.type]).map((e) => e.id);
      return void (target ? this.issue({ player: this.player, kind: 'repair', ids, target: target.id }) : undefined);
    }
    if (this.aimed === 'patrol') {
      // Patrol: between where each unit stands and the point clicked.
      this.audio.play('order');
      return this.issue({ player: this.player, kind: 'patrol', ids: this.input.own().map((e) => e.id), x: Math.round(x * FP), y: Math.round(z * FP), queue });
    }
    if (!this.scanning) return this.attack(x, z, target, queue);
    issueAimedAbility(this, this.aimed, x, z, target);
  }

  /** A command key being handled ('repeat': held down), the last press cast at once, and its key. */
  private keyed: 'press' | 'repeat' | null = null;
  private rapidCast = false;
  private rapidKey: string | null = null;

  /** Bac à sable: the inert enemy unit or building each click places while `aimed` is 'dummy'. */
  dummy = '';

  setTargeting(on: boolean, scan = false, ability?: string): void {
    if (on && scan && this.keyed && rapid(ability) && castUnderCursor(this, ability!, this.keyed === 'repeat')) {
      this.rapidCast = true;
      on = false;
    }
    this.targeting = on;
    this.scanning = on && scan;
    this.aimed = on ? ability : undefined;
    document.body.classList.toggle('targeting', on);
    document.body.classList.toggle('scanning', on && scan);
    // Setting a rally point: a flag for a cursor (style.css), the line following it (main.ts, overlay).
    document.body.classList.toggle('rallying', on && ability === 'rally');
  }

  /** Bac à sable: the other camp is played from now on (main.ts playAs): its panels, nothing left of the first one's. */
  playAs(player: number): void {
    this.player = player;
    this.input.playAs(player);
    this.placing = this.weaponMenu = this.subMenu = this.pin = null;
    this.buildMenu = false;
    this.setTargeting(false);
    this.tip.hidden = true;
    this.tipPinned = this.tipHover = null;
    this.lastHp.clear();
    this.hitAt.clear();
    this.sites.clear();
    this.dryWells = null;
    this.cardKey = this.panelKey = this.prodKey = this.groupsKey = '';
    this.shownTick = -1;
    this.projection.hidden = this.world.players[player].faction !== 'isdaris';
  }

  notify(events: GameEvent[]): void {
    // Once a tick: notify is called again off the tick (a replay not kept), which must not say it twice.
    let own: GameEvent[] = [];
    if (this.world.tick !== this.readyTick) {
      own = materialisationReady(this.world, this.player);
      // Once a second is enough: every entity is gone through.
      if (this.world.tick % TICK_RATE === 0) {
        const dry = wellsRunDry(this.world, this.player, this.dryWells);
        this.dryWells = dry.known;
        own.push(...dry.events);
      }
    }
    this.readyTick = this.world.tick;
    showEvents(this, own.length ? [...events, ...own] : events);
  }

  /** Our extractors' wells known to be empty (null: not looked at yet). */
  private dryWells: Set<number> | null = null;
  /** The tick notify last looked for an Obélisque come off its rest. */
  private readyTick = -1;

  /** Space: the view goes to the last attack; pressed again, to the one before (up to 8). */
  toAlert(): void {
    const a = this.alerts.next(performance.now());
    if (!a) return;
    this.focus(a.x, a.y);
    if (a.count > 1) showAlertRank(a.rank, a.count);
  }

  /** The tick the interface last showed: what only the simulation changes (resources, supply, idle workers, queues,
   * health) is read again once a tick, not once a frame (each read went through every entity of the match). */
  private shownTick = -1;
  /** The selection's ids, joined once a frame for all that depends on it. */
  selKey = '';
  /** The selection last picked had a building of ours in it. */
  private pickedBuilding = false;

  /**
   * A new selection opens on its base commands, never on a sub-menu left open by a building (Unités, Recherches, a socle's
   * weapons, Matérialiser's or Construire's list), even when the same building is picked again (point 366, Discord 14/12).
   * A worker's open tree is not a building's: it stays as it was.
   */
  toBase(): void {
    this.subMenu = null;
    this.weaponMenu = null;
    const building = this.input.own().some((e) => e.def.kind === 'building');
    if ((building || this.pickedBuilding) && !this.placing) this.buildMenu = false;
    this.pickedBuilding = building;
  }

  /** The selection changed since the last frame shown. */
  private picked = false;

  private followSelection(): void {
    const sel = [...this.input.selected].join();
    if (sel === this.selKey) return;
    this.selKey = sel;
    this.picked = true;
    this.toBase();
  }

  /** For a key: picked since the last frame (a group recalled, then A at once), this selection's commands, not the last one's (point 230). */
  private commandsNow(): void {
    this.followSelection();
    if (this.picked) this.buttons = buttonsFor(this);
  }

  /** What the selection panel last showed (tick, selection, active kind). */
  panelKey = '';

  update(): void {
    const fresh = this.world.tick !== this.shownTick;
    this.shownTick = this.world.tick;
    this.followSelection();
    const picked = this.picked;
    this.picked = false;
    // A spectator's bar follows the side picked, at once (a paused replay has no tick to wait for).
    if (fresh || (picked && this.spectator)) {
      updateBar(this);
      // Computers have no such chips (main.ts).
      if (this.mobile) {
        updateIdle(this);
        updateIdleProd(this);
      }
    }
    updatePanel(this);
    if (fresh || picked) updateGods(this);
    if (fresh || !this.prodKey) updateProd(this);
    if (fresh || this.input.groupSet.time !== this.groupsAt) {
      this.groupsAt = this.input.groupSet.time;
      updateGroups(this);
    }
    zGlitch(zConsole(this) && !this.spectator);
    if (this.alt) slideAlt(this);
    updateCard(this);
    if (this.alt) updateAlt(this);
    else leaveAlt(this);
    updateGhost(this);
    this.aimView.update(this);
    showOut(this);
    showEnd(this);
    this.tuck();
    this.positionToasts();
  }

  private toastLift = 0;

  private positionToasts(): void {
    if (!this.toasts.childElementCount || !this.banner.hidden) return;
    const scale = uiScale();
    const stack = this.toasts.getBoundingClientRect();
    // Floating drawers and raised minimaps can extend above the console's own edge.
    let top = this.alt || this.console.classList.contains('tucked') ? Infinity : this.console.getBoundingClientRect().top;
    for (const pane of this.console.children) {
      const rect = pane.getBoundingClientRect();
      if (!rect.height || rect.bottom <= 0) continue;
      if (pane === this.panel && (rect.right <= stack.left || rect.left >= stack.right)) continue;
      top = Math.min(top, rect.top);
    }
    const lift = Math.max(0, Math.round((stack.bottom - top) / scale + this.toastLift + 16));
    if (lift === this.toastLift) return;
    this.toastLift = lift;
    this.toasts.style.translate = lift ? `0 ${-lift}px` : '';
  }

  /** Slides the sheet and the commands away once idle (never while a list, a placement, an aim or a tooltip is open). */
  private tuck(): void {
    const now = performance.now();
    const sel = this.selKey;
    // Shown, they stay while something is open or the map is tapped; folded, only a new pick or a touch brings them back.
    const shown = !this.console.classList.contains('tucked');
    const busy = this.buildMenu || this.weaponMenu || this.placing || this.targeting || !this.tip.hidden || this.input.tappedAt > this.touchedAt;
    // The commands round the finger (long press) stand for the panels: these fold, and stay folded once it closes.
    if (this.ringOpen) this.ringAt = now;
    else if (sel !== this.tuckSel || this.input.pickedAt > this.touchedAt || (shown && busy)) this.touchedAt = now;
    this.tuckSel = sel;
    // The commands round the finger (long press): not the sheet and the card at the bottom as well.
    this.console.classList.toggle('ringed', this.ringOpen);
    const tucked = document.body.classList.contains('tuck') && (now - this.touchedAt > TUCK_MS || this.ringAt >= this.touchedAt);
    if (tucked === this.console.classList.contains('tucked')) return;
    // The minimap drops to the bottom too, where the commands were (upright phones: they sit below it).
    if (tucked) this.console.style.setProperty('--drop', `${Math.max(0, this.card.getBoundingClientRect().bottom - this.mapSlot.getBoundingClientRect().bottom) / uiScale()}px`);
    this.console.classList.toggle('tucked', tucked);
    this.tab.hidden = !tucked;
  }

  // ---------------------------------------------------------------- command card

  workers(): Entity[] {
    // Those that place buildings: workers, or Gaïa for the Dieux (their Esprits only harvest).
    // The Isdaris Obélisque too: it materialises its side's buildings. Not their Robot moissonneur, whose list is empty
    // (points 469 and 596).
    const raiser = (d: UnitDef) => (d.builds ? d.builds.length > 0 : (d.builder ?? d.worker));
    return this.input.own().filter((e) => (e.def.kind === 'unit' && raiser(e.def as UnitDef)) || (e.def.kind === 'building' && e.buildLeft === 0 && !!(e.def as BuildingDef).builds));
  }

  /** The active kind in a mixed selection (Tab): its abilities and production are the ones on the card. */
  activeType: string | null = null;

  /** What the card's buttons depend on, cheap to read: they are worked out again only when it changes (at most once a
   * tick: resources, queues, sites, research and cooldowns move with the tick; the rest is the selection and this card's
   * own state). */
  buttonsKey = '';
}
