/**
 * The Machines' retro console (maquette v5, the user's choice of 2026-11-30): what a Z building can develop, as a
 * compact tree beside its sheet (one line each: icon, name, then its cost, ✓ or its progress; locked ones grey with
 * one amber word, the whole in the tooltip), and the « Module monté » of a socle on its sheet. The look is in
 * hud-z.css; the rest of the console (keys, tooltips, presses) is the command card's (hud-card.ts).
 */
import { type BuildingDef, DEFS, type UnitDef, type UpgradeDef, WEAPONS } from '../data';
import { ticks } from '../sim/fixed';
import type { Entity } from '../sim/world';
import { img } from './glyphs';
import type { Hud } from './hud';
import { type Button, buttonHtml, picture } from './hud-card';
import { zConsole } from './hud-panel';

export { zConsole };

/**
 * A reason in one amber word or two, for a locked line (« Requiert : Intelligence suprême » → « ✕ SUPRÊME »): each
 * missing thing by the last word of its name, cut short when there are several.
 */
export function lockWord(reason: string): string {
  const req = reason.match(/^Requiert : (.*)$/);
  if (!req) return `✕ ${reason.replace(/\.$/, '').toUpperCase()}`;
  const words = req[1].split(', ').map((n) => (n.split(/[\s']/).pop() ?? n).toUpperCase());
  // Cut after a consonant: « SUPR. », « OPTIM. » (the maquette's).
  const cut = (w: string) => (words.length > 1 && w.length > 6 ? `${w.slice(0, 5).replace(/[AEIOUYÉÈÊÀÂÎÔÛ]$/, '')}.` : w);
  return `✕ ${words.map(cut).join('+')}`;
}

/** A tooltip's « Requiert : … » as the console says it. */
export const lacking = (reason: string) => reason.replace(/^Requiert : /, 'Manque : ');

type State = 'done' | 'run' | 'wait' | 'open' | 'lock';
interface Item {
  id: string;
  b: Button;
  state: State;
  /** Its progress (0 to 1), being made. */
  f?: number;
}

/**
 * What the selected building `b` (and those of its type selected with it) can develop: its units, the next step of
 * each research line (done ones ticked, the one under way with its progress), its weapons, add-ons and evolutions.
 * Real commands come from the card (`h.buttons`, their keys kept); a line the card leaves out (done, under way, behind
 * another research) is a stand-in in `h.treeItems`, pressed for its tooltip only. Empty: no tree.
 */
function items(h: Hud, b: Entity, same: Entity[]): Item[] {
  const def = b.def as BuildingDef;
  const out: Item[] = [];
  const used = new Set<Button>();
  const real = (f: (x: Button) => boolean) => {
    const x = h.buttons.find((y) => !used.has(y) && f(y));
    if (x) used.add(x);
    return x;
  };
  const extra = (b: Omit<Button, 'key' | 'action'>): Button => {
    const x: Button = { ...b, key: '', action: () => {} };
    h.treeItems.push(x);
    return x;
  };
  // Being made in one of them: at the head of its queue (with its progress) or further back.
  const making = (t: string): Pick<Item, 'state' | 'f'> | undefined => {
    const head = same.find((o) => o.queue[0] === t);
    if (head) return { state: 'run', f: 1 - head.trainLeft / ticks((DEFS[t] as UnitDef | UpgradeDef).buildTime) };
    return same.some((o) => o.queue.includes(t)) ? { state: 'wait' } : undefined;
  };
  const state = (x: Button): State => (x.reason ? 'lock' : 'open');
  for (const t of def.trains ?? []) {
    const x = real((y) => y.icon === t);
    if (!x) continue;
    out.push({ id: `u-${t}`, b: x, state: state(x), ...making(t) });
  }
  // Research, a line each: its next level, or its last one ticked.
  const lines = [...new Set((def.researches ?? []).map((t) => (DEFS[t] as UpgradeDef).line))];
  for (const line of lines) {
    const levels = (def.researches ?? []).filter((t) => (DEFS[t] as UpgradeDef).line === line).sort((x, y) => (DEFS[x] as UpgradeDef).level - (DEFS[y] as UpgradeDef).level);
    const has = h.world.level(h.player, line);
    const weapon = Object.keys(WEAPONS).find((k) => WEAPONS[k].research === line || levels.includes(WEAPONS[k].research ?? ''));
    const queued = levels.find((t) => same.some((o) => o.queue.includes(t)));
    if (queued) {
      const d = DEFS[queued] as UpgradeDef;
      out.push({ id: `r-${line}`, b: extra({ label: d.name, type: queued, cost: d.cost, reason: 'En cours', weapon }), ...making(queued)! });
      continue;
    }
    const next = levels.find((t) => (DEFS[t] as UpgradeDef).level > has);
    if (!next) {
      const d = DEFS[levels[levels.length - 1]] as UpgradeDef;
      if (has > 0) out.push({ id: `r-${line}`, b: extra({ label: d.name, type: levels[levels.length - 1], reason: 'Recherche terminée', weapon }), state: 'done' });
      continue;
    }
    const x = real((y) => y.type === next);
    if (x) {
      out.push({ id: `r-${line}`, b: x, state: state(x) });
      continue;
    }
    const d = DEFS[next] as UpgradeDef;
    out.push({ id: `r-${line}`, b: extra({ label: d.name, type: next, cost: d.cost, reason: h.world.lacks(h.player, next) || 'Indisponible', weapon }), state: 'lock' });
  }
  // A Tourelle's or an Assimilateur's weapon (the one it carries ticked), a Pod's add-ons, an evolution.
  for (const k of def.weapons ?? []) {
    const x = real((y) => y.weapon === k && !y.type);
    if (!x) continue;
    out.push({ id: `w-${k}`, b: x, state: same.every((o) => o.kit === k) ? 'done' : state(x) });
  }
  for (const t of [...(def.addons ?? []), ...(def.morphs ?? [])]) {
    const x = real((y) => y.icon === t);
    if (x) out.push({ id: `a-${t}`, b: x, state: state(x) });
  }
  return out;
}

/** The right of a line: its cost, ✓, its progress, or what it lacks. */
function right(it: Item): string {
  const c = it.b.cost;
  switch (it.state) {
    case 'done':
      return '✓';
    case 'run':
      return `${Math.floor(100 * (it.f ?? 0))} %`;
    case 'wait':
      return 'EN FILE';
    case 'lock':
      return `<span class="lk">${lockWord(it.b.reason ?? '')}</span>`;
    default:
      return c ? `${c.minerals ? `${c.minerals}◆` : ''}${c.energy ? ` ${c.energy}ϟ` : ''}` : '';
  }
}

/** One line of the tree, at its place in the grid, linked to `req` (drawn by hud-card.ts drawLinks). */
function line(h: Hud, it: Item, col: number, row: number, req: string): string {
  const real = h.buttons.includes(it.b);
  // A socle's weapon menu drops from its line (hud-card.ts placeMenu).
  const open = h.weaponMenu && it.b.icon === h.weaponMenu ? ' open' : '';
  const off = it.state === 'lock' || (it.state === 'open' && it.b.cost && !afford(h, it.b)) ? ' off' : '';
  const attrs = real ? `data-key="${it.b.key}"` : `data-key="" data-tid="${h.treeItems.indexOf(it.b)}"`;
  const bar = it.state === 'run' ? `<i class="zbar"><i style="width:${Math.round(100 * (it.f ?? 0))}%"></i></i>` : '';
  return `<button class="cmd node z-${it.state}${off}${open}" ${attrs} aria-label="${it.b.label}"${it.b.reason && real ? ' aria-disabled="true"' : ''} style="grid-column:${col};grid-row:${row}" data-t="${it.id}" data-req="${req}">${picture(h, it.b)}<span>${it.b.label}</span><b class="rt">${right(it)}</b>${bar}</button>`;
}

function afford(h: Hud, b: Button): boolean {
  const p = h.world.players[h.player];
  return !b.cost || (p.minerals >= b.cost.minerals && p.energy >= b.cost.energy);
}

/**
 * The tree of a selected Z building of ours, or '' when it develops nothing (its orders then go beside its sheet, as a
 * unit's). The building at the left; what it can develop now, done or under way in the next column; what is locked
 * further right, a column per thing it still lacks, each linked to the line beside it. Its other orders (rally point,
 * cancel, unload, attack) in a row under the tree.
 */
export function zBuildingTree(h: Hud): string {
  h.treeItems = [];
  const own = h.input.own();
  const b = own.find((o) => o.type === h.activeType) ?? own[0];
  if (!b || b.def.kind !== 'building' || b.owner !== h.player || b.buildLeft > 0) return '';
  const same = own.filter((o) => o.type === b.type);
  const list = items(h, b, same);
  if (!list.length) return '';
  const cols = new Map<number, Item[]>();
  for (const it of list) {
    const c = it.state === 'lock' && /^Requiert : /.test(it.b.reason ?? '') ? 2 + it.b.reason!.split(', ').length : 2;
    cols.set(c, [...(cols.get(c) ?? []), it]);
  }
  const order = [...cols.keys()].sort((x, y) => x - y);
  const rows = Math.max(...[...cols.values()].map((v) => v.length));
  const html: string[] = [`<div class="node root" data-t="root" style="grid-column:1;grid-row:1 / span ${rows}">${img(b.type, '')}<span>${b.def.name}</span><b class="rt">✓</b></div>`];
  order.forEach((c, i) => {
    const prev = i ? cols.get(order[i - 1])! : undefined;
    cols.get(c)!.forEach((it, r) => html.push(line(h, it, i + 2, r + 1, prev ? prev[Math.min(r, prev.length - 1)].id : 'root')));
  });
  const used = new Set(list.map((it) => it.b));
  const rest = h.buttons.filter((x) => !used.has(x));
  if (rest.length) html.push(`<div class="zorders" style="grid-column:1 / -1;grid-row:${rows + 1}">${rest.map((x) => buttonHtml(h, x)).join('')}</div>`);
  return html.join('');
}

/** The tree's title: what the selected building mostly develops. */
export function zTitle(h: Hud): string {
  const own = h.input.own();
  const d = (own.find((o) => o.type === h.activeType) ?? own[0])?.def as BuildingDef | undefined;
  return d?.trains?.length ? 'Production' : d?.researches?.length ? 'Recherches' : 'Développer';
}
