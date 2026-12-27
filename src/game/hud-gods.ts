/**
 * The gods' bar (Dieux, audit E1 of 2026-11-29): a row of portraits at the top of the screen, one per god of ours,
 * with its health, mana and level, what holds it (busy, paused, fighting, idle, dead, coming back), its summoning queue
 * (balance designer, mail of 2026-11-28), a dot per spell (gold when ready) and its mythology's ultimate charge. Pressed: the god is picked; pressed twice: the view goes to it. The same
 * in the console, the experimental interface and on phones (smaller there, style.css .god-bar).
 */
import { ABILITIES, DEFS, MYTHS, spell, type Mythology, type UnitDef } from '../data';
import { FP } from '../sim/fixed';
import type { Entity, World } from '../sim/world';
import { el, img } from './glyphs';
import type { Hud } from './hud';
import { secondsLeft, ultimatePct } from './hud-panel';
import './hud-gods.css';

/** Two presses this close (ms) on one portrait: the view goes there. */
const DOUBLE_MS = 350;

interface GodView {
  type: string;
  id: number;
  /** 0 to 1. */
  hp: number;
  /** 0 to 1, none for a god without mana (Thor). */
  mana?: number;
  lvl: number;
  /** Shown under the portrait. */
  state: 'busy' | 'paused' | 'fight' | 'idle' | 'move' | 'dead' | 'back';
  label: string;
  /** Each spell: its name and whether it can go now. */
  spells: { name: string; ready: boolean }[];
  /** What it summons, in order, and how far along the first is (0 to 1). */
  queue: string[];
  done: number;
  /** The mythology's ultimate charge in %, none for Gaïa. */
  ult?: number;
}

/** Gods are one of a kind (unique, levels): Gaïa and the nine of the pantheon. */
export const isGod = (d: UnitDef) => !!d.unique && d.faction === 'dieux' && !!d.levels;
const mythOf = (type: string) => (Object.keys(MYTHS) as Mythology[]).find((m) => MYTHS[m].gods.includes(type));

/** What the bar shows for each god the player has, or had (`seen`, kept by the caller: a dead god stays, greyed). */
export function godViews(w: World, player: number, seen: Set<string>, pct: (m: Mythology) => number): GodView[] {
  const alive = new Map<string, Entity>();
  for (const e of w.entities.values()) if (e.owner === player && e.def.kind === 'unit' && e.hp > 0 && isGod(e.def as UnitDef)) alive.set(e.type, e);
  for (const t of alive.keys()) seen.add(t);
  // Gaïa first, then the pantheon in its order (rank by rank), as the gods were first seen otherwise.
  const order = ['gaia', ...Object.values(MYTHS).flatMap((m) => m.gods)];
  const types = [...seen].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  return types.map((type): GodView => {
    const e = alive.get(type);
    const m = mythOf(type);
    const ult = m ? pct(m) : undefined;
    if (!e) {
      const back = w.respawns.find((r) => r.owner === player && r.type === type);
      const s = back ? secondsLeft(back.at - w.tick) : 0;
      return { type, id: 0, hp: 0, lvl: 1, state: back ? 'back' : 'dead', label: back ? `retour ${s} s` : 'mort', spells: [], ult, queue: [], done: 0 };
    }
    const mana = w.manaOf(e);
    // Osiris getting up again (Retour à la vie): not yet to be picked.
    if (e.inside === e.id) return { type, id: 0, hp: e.hp / e.maxHp, lvl: e.lvl, state: 'back', label: 'se relève', spells: [], ult, queue: [], done: 0 };
    const busy = w.busy(e);
    const k = e.order?.kind;
    const paused = e.paused && e.queue.length > 0;
    const state = busy ? 'busy' : paused && !k ? 'paused' : k === 'attack' || k === 'attackMove' || k === 'cast' || e.cooldown > 0 ? 'fight' : !k && !e.queue.length ? 'idle' : 'move';
    // Its next waits for room in the supply (commands.ts mayResume): « logistique », not « en pause ».
    const supply = paused && e.stalled && !w.roomFor(player, e.queue[0]);
    const label = busy ? w.busyWith(e) : state === 'fight' ? 'combat' : state === 'idle' ? 'inactif' : supply ? 'logistique' : paused ? 'en pause' : '';
    const spells = w.abilitiesFor(e).filter((ab) => ab !== 'autosoin').map((ab) => {
      const a = ABILITIES[ab];
      const ready = w.canUseAbilities(e, ab) && !w.hushed(e, spell(ab, e.lvl), ab) && w.ready(e, ab) && !w.needs(player, a.research) && (!a.ultimate || w.ultimateReady(player, a.ultimate));
      return { name: a.name, ready };
    });
    const done = e.queue.length ? 1 - e.trainLeft / w.trainTime(e, e.queue[0]) : 0;
    return { type, id: e.id, hp: e.hp / e.maxHp, mana: mana ? e.mana / (mana[0] * FP) : undefined, lvl: e.lvl, state, label, spells, ult, queue: [...e.queue], done };
  });
}

/** The bar, made on first use; for our side only (not when watching). */
let bar: HTMLElement | null = null;
const seen = new Set<string>();
let lastKey = '';
/** The bar's markup last written, its widths left out. */
let lastShape = '';
let press = { id: 0, at: 0 };
/** The match the gods were seen in: another one starts the list again. */
let match: World | null = null;
let side = -1;

export function updateGods(h: Hud): void {
  if (h.spectator) return;
  if (match !== h.world || side !== h.player) {
    match = h.world;
    side = h.player;
    seen.clear();
    lastKey = '';
    lastShape = '';
  }
  if (!bar) {
    bar = el('div', 'god-bar');
    document.body.append(bar);
    // Pressed (pointer), or Entrée / Espace on the focused portrait (a click with no pointer: detail 0; Codex 29/11).
    const act = (ev: Event) => {
      const id = Number((ev.target as HTMLElement).closest<HTMLElement>('[data-god]')?.dataset.god);
      const g = id ? h.world.entities.get(id) : undefined;
      if (!g || g.owner !== h.player) return;
      if (ev.type === 'pointerdown') ev.preventDefault();
      const now = performance.now();
      if (press.id === id && now - press.at < DOUBLE_MS) h.focus(g.x / FP, g.y / FP);
      press = { id, at: now };
      h.audio.play('click');
      h.input.selected.clear();
      h.input.selected.add(id);
    };
    bar.addEventListener('pointerdown', act);
    bar.addEventListener('click', (ev) => {
      if ((ev as MouseEvent).detail === 0) act(ev);
    });
  }
  const views = godViews(h.world, h.player, seen, (m) => ultimatePct(h, m));
  bar.hidden = !views.length;
  const pct = (v: number) => Math.round(v * 100);
  const key = views.map((v) => `${v.type}${v.id}${pct(v.hp)}/${v.mana === undefined ? '' : pct(v.mana)}/${v.lvl}${v.state}${v.label}${v.spells.map((s) => +s.ready).join('')}/${v.ult ?? ''}${v.queue.join()}${pct(v.done)}${h.input.selected.has(v.id)}`).join('|');
  if (key === lastKey) return;
  lastKey = key;
  // The bar is drawn again each tick: the portrait under the keyboard's focus keeps it.
  const focused = (document.activeElement as HTMLElement | null)?.closest?.('.god-bar [data-god]') as HTMLElement | null;
  const focusId = focused?.dataset.god;
  const html = views
    .map((v) => {
      const name = DEFS[v.type].name;
      const dots = v.spells.map((s) => `<i class="${s.ready ? 'ready' : ''}" title="${s.name}${s.ready ? ' : prêt' : ''}"></i>`).join('');
      const ready = v.spells.filter((s) => s.ready).map((s) => s.name);
      const tip = [`${name}${v.id ? `, niveau ${v.lvl}` : ''}`, v.label, ready.length ? `Prêt : ${ready.join(', ')}` : '', v.ult !== undefined ? `Ultime : ${Math.min(100, v.ult)} %` : '', v.id ? 'Clic : sélectionner ; double clic : centrer' : ''].filter(Boolean).join('\n');
      const cls = ['god', v.state, ready.length ? 'has-ready' : '', h.input.selected.has(v.id) ? 'picked' : ''].filter(Boolean).join(' ');
      return `<button class="${cls}" ${v.id ? `data-god="${v.id}"` : 'disabled'} title="${tip}">
        <span class="pic">${img(v.type, name)}<b class="lvl">${v.id ? v.lvl : ''}</b></span>
        <span class="bars"><span class="hp"><i style="width:${pct(v.hp)}%"></i></span>${v.mana === undefined ? '' : `<span class="mana"><i style="width:${pct(v.mana)}%"></i></span>`}${v.ult === undefined ? '' : `<span class="ult${v.ult >= 100 ? ' full' : ''}"><i style="width:${Math.min(100, v.ult)}%"></i></span>`}</span>
        <span class="spells">${dots}</span>
        ${v.queue.length ? `<span class="queue${v.state === 'paused' || v.label === 'en pause' ? ' paused' : ''}">${v.queue.map((t, i) => `<span title="${DEFS[t].name}">${img(t, DEFS[t].name)}${i ? '' : `<i style="width:${pct(v.done)}%"></i>`}</span>`).join('')}</span>` : ''}
        <em>${v.label}</em>
      </button>`;
    })
    .join('');
  // Health, mana, charge and summoning move every tick: only their widths change in place. Writing the bar out whole
  // each tick replaced the button under the pointer (pointerover storms, its tooltip reset) and restyled the page.
  const bars = /width:[\d.e+-]+%/g;
  const shape = html.replace(bars, '');
  if (shape === lastShape) {
    const widths = html.match(bars) ?? [];
    bar.querySelectorAll<HTMLElement>('[style*="width"]').forEach((el, i) => {
      if (widths[i]) el.style.width = widths[i].slice(6);
    });
    return;
  }
  lastShape = shape;
  bar.innerHTML = html;
  if (focusId) bar.querySelector<HTMLElement>(`[data-god="${focusId}"]`)?.focus();
}
