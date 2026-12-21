/** The top bar (resources, idle workers and production, control groups) and the production panel it opens. */
import { shortCount } from './settings';
import { type BuildingDef, DEFS, FACTIONS, type UnitDef } from '../data';
import { ticks } from '../sim/fixed';
import { img, queuePicture } from './glyphs';
import { updateAltProd } from './hud-altprod';
import { TEAM_COLORS } from '../render/models';
import type { Hud } from './hud';
import { followed } from './hud-side';
import { secondsLeft } from './hud-panel';

/** The resource bar: the clock, both resources and the supply; a spectator's says whose. */
export function updateBar(h: Hud): void {
  const o = followed(h);
  if (o !== h.shown) {
    h.shown = o;
    // The chips' icons are the side's own: drawn again.
    for (const chip of [h.idle, h.idleProd, h.prodToggle]) chip.innerHTML = '';
    h.idleCount = h.idleProdCount = Infinity; // redrawn, without a flash
    h.bar.innerHTML = '';
  }
  const p = h.world.players[o];
  const s = h.world.supply(o);
  const secs = Math.floor((h.world.tick / ticks(60)) * 60);
  if (!h.bar.children.length) {
    h.bar.innerHTML = '<span class="res clock">-</span><span class="res min"><i></i>-</span><span class="res nrg"><i></i>-</span><span class="res sup"><i></i>-</span>';
    const color = h.spectator ? `#${(TEAM_COLORS[o] ?? 0xffffff).toString(16).padStart(6, '0')}` : '';
    h.bar.classList.toggle('watched', !!color);
    h.bar.style.setProperty('--side', color);
    if (color) h.bar.insertAdjacentHTML('beforeend', `<span class="res side"><i></i>${FACTIONS[p.faction].name} · ${o + 1}</span>`);
  }
  const [clock, min, nrg, sup] = h.bar.children as HTMLCollectionOf<HTMLElement>;
  // Written only when it changes: the clock once a second, not at every call.
  write(clock.lastChild!, `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`);
  count(min, p.minerals);
  count(nrg, p.energy);
  if (write(sup.lastChild!, `${s.used}/${s.max}`)) sup.classList.toggle('full', s.used >= s.max);
}

/** A click on a queued icon (selection panel or production panel): that one out of the queue. */
export function cancelSlot(h: Hud, q: HTMLElement): void {
  const id = Number(q.dataset.of);
  const slot = Number(q.dataset.slot);
  if (h.world.entities.get(id)?.owner !== h.player) return;
  h.audio.play('click');
  h.issue({ player: h.player, kind: 'cancel', ids: [id], slot });
}

export function toggleProd(h: Hud): void {
  h.prod.hidden = !h.prod.hidden;
  h.prodToggle.classList.toggle('on', !h.prod.hidden);
  h.prodKey = '';
  try {
    localStorage.setItem('xcraft.prod', h.prod.hidden ? '0' : '1');
  } catch {
    // private browsing: open for this game only
  }
}

/** Production symbol: two units on a conveyor heading for the exit. */
const PROD_ICON = '<svg class="queue" viewBox="0 0 20 20" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="1.8" y="5.4" width="4.4" height="5" rx="0.8"/><rect x="8" y="5.4" width="4.4" height="5" rx="0.8"/><path d="M14.2 7.9h3.6M16 5.9l2 2-2 2"/><path d="M2 14.4h16"/></g></svg>';

/** The production panel: rows rebuilt when a queue changes, progress bars moved every frame. */
export function updateProd(h: Hud): void {
  if (!h.prodToggle.firstChild) h.prodToggle.innerHTML = PROD_ICON + '<b>≡</b>';
  h.prodToggle.classList.toggle('tool', h.mobile);
  if (h.alt) return updateAltProd(h);
  if (h.prod.hidden) return;
  const producers = [...h.world.entities.values()]
    .filter((e) => e.owner === h.player && e.buildLeft === 0 && !e.inside && (!!(e.def as BuildingDef | UnitDef).trains?.length || e.queue.length > 0)) // a summoning god too (05/12)
    .sort((a, b) => Number(!a.queue.length) - Number(!b.queue.length) || a.type.localeCompare(b.type) || a.id - b.id);
  const key = producers.map((e) => `${e.id}:${e.queue.join(',')}`).join('|');
  if (key !== h.prodKey) {
    h.prodKey = key;
    h.prodList.innerHTML = producers.length
      ? producers
          .map((e) => {
            const queue = e.queue.map((t, i) => `<span class="cancel${i ? '' : ' now'}" data-of="${e.id}" data-slot="${i}" title="${DEFS[t].name}. Clic : annuler">${queuePicture(h.world.players[e.owner].faction, t, DEFS[t].name)}${i > 1 ? '' : '<i></i>'}</span>`).join('');
            return `<button class="prod-row${e.queue.length ? '' : ' idle'}" data-id="${e.id}" title="${e.def.name}${e.queue.length ? '' : ' : à l’arrêt'}"><span class="who">${img(e.type, e.def.name)}</span>${queue || '<em>à l’arrêt</em>'}${e.queue.length ? '<b class="left"></b>' : ''}</button>`;
          })
          .join('')
      : '<em>Aucun bâtiment de production</em>';
  }
  for (const bar of h.prod.querySelectorAll<HTMLElement>('.prod-row')) {
    const e = h.world.entities.get(Number(bar.dataset.id));
    const [fill, second] = bar.querySelectorAll<HTMLElement>('.cancel i');
    if (!e || !fill || !e.queue.length) continue;
    // The world's time for it: a god's level shortens it.
    fill.style.width = `${Math.round(100 * (1 - e.trainLeft / h.world.trainTime(e, e.queue[0])))}%`;
    // Seconds left on the one under way (shown by the alternative interface's column).
    const left = bar.querySelector<HTMLElement>('.left');
    if (left) left.textContent = `${secondsLeft(e.trainLeft)} s`;
    // Miniportail: the second line's progress, on the second slot.
    if (second) second.style.width = e.trainLeft2 ? `${Math.round(100 * (1 - e.trainLeft2 / h.world.trainTime(e, e.queue[1])))}%` : '0';
  }
}

export function updateGroups(h: Hud): void {
  const list = h.input.groupList().map(([k, es]) => {
    const count = new Map<string, number>();
    for (const e of es) count.set(e.type, (count.get(e.type) ?? 0) + 1);
    const type = [...count].sort((a, b) => b[1] - a[1])[0][0];
    return { k, type, n: es.length };
  });
  const set = h.input.groupSet;
  const key = list.map((g) => `${g.k}${g.type}${g.n}`).join('|') + set.time;
  if (key === h.groupsKey) return;
  h.groupsKey = key;
  const fresh = performance.now() - set.time < 500 ? set.key : '';
  h.groups.innerHTML = list
    .map((g) => `<button class="chip${g.k === fresh ? ' flash' : ''}" data-g="${g.k}" title="Groupe ${g.k.slice(5)} : ${DEFS[g.type].name}"><kbd>${g.k.slice(5)}</kbd>${img(g.type, '')}<b>${g.n}</b></button>`)
    .join('');
}

export function updateIdle(h: Hud): void {
  const n = h.input.idleWorkers(h.shown).length;
  if (n === h.idleCount) return;
  if (!h.idle.firstChild) h.idle.innerHTML = `${img(FACTIONS[h.world.players[h.shown].faction].worker, '')}<b></b>`;
  h.idle.lastChild!.textContent = String(n);
  h.idle.hidden = n === 0;
  if (n > h.idleCount) {
    replay(h.idle, 'flash');
  }
  h.idleCount = n;
}

/** The idle-production chip: how many production buildings stand with an empty queue. */
export function updateIdleProd(h: Hud): void {
  const p = h.input.idleProducers(h.shown).length;
  if (p !== h.idleProdCount) {
    if (!h.idleProd.firstChild) h.idleProd.innerHTML = `${img(FACTIONS[h.world.players[h.shown].faction].barracks, '')}<b></b>`;
    h.idleProd.lastChild!.textContent = String(p);
    h.idleProd.hidden = p === 0;
    if (p > h.idleProdCount) {
      replay(h.idleProd, 'flash');
    }
    h.idleProdCount = p;
  }
}

/** Sets a resource's count; it flashes as it goes up (income) or down (spending). */
function count(span: HTMLElement, value: number): void {
  const text = span.lastChild!;
  const before = span.dataset.v === undefined ? Number.NaN : Number(span.dataset.v);
  if (before === value) return;
  span.dataset.v = String(value);
  text.textContent = shortCount(value);
  if (Number.isNaN(before)) return;
  const dir = value > before ? 'gain' : 'spend';
  replay(span, dir, value > before ? 'spend' : 'gain');
}

/**
 * Plays a class's CSS animation again without reading the layout (`void el.offsetWidth` made the browser lay out the
 * whole page on every count change: 2 % of a phone's frame in a match). The class goes once its animation ends, so
 * adding it again restarts it; one still running is rewound.
 */
export function replay(el: HTMLElement, cls: string, other?: string): void {
  if (other) el.classList.remove(other);
  if (el.classList.contains(cls)) {
    for (const a of el.getAnimations()) {
      a.currentTime = 0;
      a.play();
    }
    return;
  }
  el.classList.add(cls);
  el.addEventListener('animationend', () => el.classList.remove(cls), { once: true });
}

/** Sets a text node's text if it differs; true when it did. */
function write(node: ChildNode, text: string): boolean {
  if (node.textContent === text) return false;
  node.textContent = text;
  return true;
}
