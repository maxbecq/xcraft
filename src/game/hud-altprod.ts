/**
 * The alternative interface's production column (the user's choice of 2026-11-24, backlog 18): by kind of producer
 * rather than one row each. Under each kind, what it can make now (requirements met, a producer free of them) and
 * the queues of all its producers. A click on a unit queues one: an ordinary `train` order to every producer of that
 * kind, which the simulation gives to the least busy (shortest queue, then the one finishing first). A right click
 * takes the last of that unit queued back out; a click on a queued icon takes that one out; on the kind's name,
 * picks its producers.
 */
import { type BuildingDef, type Cost, DEFS, type UnitDef } from '../data';
import { FP } from '../sim/fixed';
import type { Entity } from '../sim/world';
import { img, queuePicture } from './glyphs';
import type { Hud } from './hud';
import { showTip } from './hud-card';
import { secondsLeft } from './hud-panel';
import { toast } from './hud-toasts';
import { leastBusy, queuedText } from './mobile';

const KEY = 'alt:';
const afford = (p: { minerals: number; energy: number }, c: Cost) => p.minerals >= c.minerals && p.energy >= c.energy;

/** Our producers, finished, by kind (in a fixed order). */
function kinds(h: Hud): [string, Entity[]][] {
  const by = new Map<string, Entity[]>();
  const all = [...h.world.entities.values()]
    .filter((e) => e.owner === h.player && e.buildLeft === 0 && !e.inside && (!!(e.def as BuildingDef | UnitDef).trains?.length || e.queue.length > 0))
    .sort((a, b) => a.type.localeCompare(b.type) || a.id - b.id);
  for (const e of all) by.set(e.type, [...(by.get(e.type) ?? []), e]);
  return [...by];
}

/** What producers of a kind can make now: requirements met, by one of them at least (an Isdaris extension is one Portail's). */
function makes(h: Hud, es: Entity[]): string[] {
  return ((es[0].def as BuildingDef | UnitDef).trains ?? []).filter((t) => es.some((e) => !h.world.lacks(h.player, t, undefined, e)));
}

export function updateAltProd(h: Hud): void {
  const p = h.world.players[h.player];
  const list = kinds(h).map(([type, es]) => ({ type, es, can: makes(h, es) }));
  const key = KEY + list.map(({ type, es, can }) => `${type}:${es.map((e) => `${e.id}=${e.queue.join(',')}`).join(';')}:${can.map((t) => t + afford(p, (DEFS[t] as UnitDef).cost)).join(',')}`).join('|');
  if (key !== h.prodKey) {
    h.prodKey = key;
    if (!h.tipPinned) h.tip.hidden = true; // its button may be gone (not a command's help panel, a long press's)
    h.prodList.innerHTML = list.length
      ? list
          .map(({ type, es, can }) => {
            const ids = es.map((e) => e.id).join(',');
            const units = can
              .map((t) => {
                const d = DEFS[t] as UnitDef;
                const off = afford(p, d.cost) ? '' : ' off';
                // The touch interface: how many queued (top right) and the one under way's line (DECISIONS.md 4).
                const n = h.mobile ? es.reduce((m, e) => m + e.queue.filter((q) => q === t).length, 0) : 0;
                const facts = h.mobile ? `${n ? `<b class="q">${n}</b>` : ''}${es.some((e) => e.queue[0] === t) ? '<i class="bar"></i>' : ''}<small>${d.cost.minerals ? `◆${d.cost.minerals}` : ''}${d.cost.energy ? ` ⚡${d.cost.energy}` : ''}</small>` : '';
                return `<button class="make${off}" data-train="${t}" data-ids="${ids}">${img(t, d.name)}${facts}</button>`;
              })
              .join('');
            const queue = es
              .flatMap((e) => e.queue.map((t, i) => `<span class="cancel${i ? '' : ' now'}" data-of="${e.id}" data-slot="${i}" title="${DEFS[t].name}. Clic : annuler">${queuePicture(h.world.players[e.owner].faction, t, DEFS[t].name)}${i ? '' : '<i></i>'}</span>`))
              .join('');
            const busy = es.filter((e) => e.queue.length).length;
            return `<div class="prod-kind"><button class="kind" data-ids="${ids}" title="Sélectionner : ${es[0].def.name}">${img(type, es[0].def.name)}<b>${es[0].def.name}</b>${es.length > 1 ? `<em>×${es.length}</em>` : ''}${busy ? `<small class="left" data-of="${es.find((e) => e.queue.length)!.id}"></small>` : ''}</button>${units ? `<div class="makes">${units}</div>` : ''}${queue ? `<div class="queue">${queue}</div>` : ''}</div>`;
          })
          .join('')
      : '<em>Aucun bâtiment de production</em>';
  }
  // Every frame: the bars of what is under way, and the seconds left on the soonest done.
  for (const s of h.prodList.querySelectorAll<HTMLElement>('.cancel.now')) {
    const e = h.world.entities.get(Number(s.dataset.of));
    const fill = s.querySelector<HTMLElement>('i');
    if (e?.queue.length && fill) fill.style.width = `${Math.round(100 * (1 - e.trainLeft / h.world.trainTime(e, e.queue[0])))}%`;
  }
  for (const m of h.prodList.querySelectorAll<HTMLElement>('.make > i.bar')) {
    const t = m.parentElement!.dataset.train!;
    const now = idsOf(m.parentElement!).map((id) => h.world.entities.get(id)).filter((e): e is Entity => e?.queue[0] === t);
    if (now.length) m.style.width = `${Math.round(100 * Math.max(...now.map((e) => 1 - e.trainLeft / h.world.trainTime(e, t))))}%`;
  }
  for (const k of h.prodList.querySelectorAll<HTMLElement>('.prod-kind')) {
    const left = k.querySelector<HTMLElement>('small.left');
    if (!left) continue;
    const ids = (k.querySelector<HTMLElement>('.kind')!.dataset.ids ?? '').split(',').map(Number);
    const busy = ids.map((id) => h.world.entities.get(id)).filter((e): e is Entity => !!e?.queue.length);
    if (busy.length) left.textContent = `${secondsLeft(Math.min(...busy.map((e) => e.trainLeft)))} s`;
  }
}

/** The pointer over a unit to make: the command card's tooltip for it (name, cost, what it is). */
export function altProdTip(h: Hud, make: HTMLElement): void {
  const t = make.dataset.train!;
  const d = DEFS[t] as UnitDef;
  showTip(h, make, { label: d.name, key: '', type: t, cost: d.cost, action: () => {} });
}

const idsOf = (el: HTMLElement) => (el.dataset.ids ?? '').split(',').map(Number).filter(Boolean);

/** A click in the column: queue a unit, or pick a kind's producers. True when it was one of these. */
export function altProdClick(h: Hud, target: HTMLElement): boolean {
  if (!h.alt || h.spectator) return false;
  const make = target.closest<HTMLElement>('[data-train]');
  if (make) {
    h.audio.play('click');
    const t = make.dataset.train!;
    const es = idsOf(make).map((id) => h.world.entities.get(id)).filter((e): e is Entity => !!e);
    // The touch interface says which one took it (DECISIONS.md 4), as the simulation will pick it.
    const d = DEFS[t] as UnitDef;
    const room = (s: { used: number; max: number }) => s.used + d.supply <= s.max;
    const to = h.mobile && afford(h.world.players[h.player], d.cost) && room(h.world.supply(h.player)) ? leastBusy(es, (e) => !!h.world.lacks(h.player, t, undefined, e)) : undefined;
    h.issue({ player: h.player, kind: 'train', ids: es.map((e) => e.id), type: t });
    if (to) toast(h, { kind: 'done', text: queuedText(DEFS[t].name, to.def.name, es, to) });
    return true;
  }
  const kind = target.closest<HTMLElement>('.kind');
  if (!kind) return false;
  const es = idsOf(kind).map((id) => h.world.entities.get(id)).filter((e): e is Entity => e?.owner === h.player);
  if (!es.length) return true;
  h.input.selected.clear();
  for (const e of es) h.input.selected.add(e.id);
  h.focus(es[0].x / FP, es[0].y / FP);
  return true;
}

/** A right click on a unit: the last of it in the queues of that kind out (the furthest back, the latest producer). */
export function altProdUndo(h: Hud, target: HTMLElement): boolean {
  const make = target.closest<HTMLElement>('[data-train]');
  if (!make || !h.alt || h.spectator) return false;
  const t = make.dataset.train!;
  let best: { e: Entity; slot: number } | null = null;
  for (const id of idsOf(make)) {
    const e = h.world.entities.get(id);
    const slot = e?.queue.lastIndexOf(t) ?? -1;
    if (e && slot >= 0 && (!best || slot > best.slot || (slot === best.slot && e.id > best.e.id))) best = { e, slot };
  }
  if (best) {
    h.audio.play('click');
    h.issue({ player: h.player, kind: 'cancel', ids: [best.e.id], slot: best.slot });
  }
  return true;
}
