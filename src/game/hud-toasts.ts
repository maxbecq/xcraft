/** The HUD's messages (toasts) and the end-of-game banner. */
import type { Entity, GameEvent, World } from '../sim/world';
import { type BuildingDef, DEFS, FACTIONS } from '../data';
import { FP } from '../sim/fixed';
import { el } from './glyphs';
import type { Hud } from './hud';

/** The sign before each message: refused (no entry), done (a tick), under attack (a shield with a bang). */
const SIGNS: Record<GameEvent['kind'], string> = {
  error: '<svg class="sign" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" stroke-width="2.4"/><path d="M5.5 14.5l9-9" stroke="currentColor" stroke-width="2.4"/></svg>',
  done: '<svg class="sign" viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 10.5l4.2 4.2L16.5 5.5" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  info: '<svg class="sign" viewBox="0 0 20 20" aria-hidden="true"><path d="M3 4.5h14v9H8l-4 3.5v-3.5H3z" fill="currentColor"/></svg>',
  alert: '<svg class="sign" viewBox="0 0 20 20" aria-hidden="true"><path d="M10 1.5l7 2.6v5.2c0 4.4-3 7.6-7 9.2-4-1.6-7-4.8-7-9.2V4.1z" fill="currentColor"/><path d="M10 5.5v5.5M10 13.5v1.4" stroke="#1a0604" stroke-width="2.4" stroke-linecap="round"/></svg>',
};

/** Isdaris: « Matérialisation prête » the tick one of the player's Obélisques comes off its rest, once for all of
 * them ready that tick (the simulation says nothing then). */
export function materialisationReady(w: World, player: number): GameEvent[] {
  const ready = [...w.entities.values()].some((e) => e.owner === player && e.def.kind === 'building' && (e.def as BuildingDef).builds && w.matSlots(e).some((s) => s.spellCd.materialisation === w.tick));
  return ready ? [{ player, kind: 'done', text: 'Matérialisation prête.' }] : [];
}

/** What an extractor (Mine, Récepteur…) draws from: the well it stands on. */
export const wellUnder = (w: World, b: Entity): Entity | undefined => [...w.entities.values()].find((e) => e.type === 'puits' && e.tx === b.tx && e.ty === b.ty);
export const EMPTY_WELL = 'Puits énergétique vide';

/** « Puits énergétique vide » as a well under one of the player's extractors runs out, once each: `known` holds those
 * already empty (null: the first look, a match taken up again says nothing of what was). The simulation says nothing then. */
export function wellsRunDry(w: World, player: number, known: Set<number> | null): { events: GameEvent[]; known: Set<number> } {
  const events: GameEvent[] = [];
  const dry = new Set(known);
  for (const e of w.entities.values()) {
    if (e.owner !== player || e.def.kind !== 'building' || !(e.def as BuildingDef).energyRate) continue;
    const well = wellUnder(w, e);
    if (!well || well.amount > 0 || dry.has(well.id)) continue;
    dry.add(well.id);
    if (known) events.push({ player, kind: 'alert', text: EMPTY_WELL, at: { x: e.x, y: e.y } });
  }
  return { events, known: dry };
}

export function showEvents(h: Hud, events: GameEvent[]): void {
  // The world's alert says only "attacked": the place is the last of ours that lost health this tick.
  let hit: Entity | undefined;
  if (h.lastHp.size > 2 * h.world.entities.size + 64) {
    h.lastHp.clear(); // forget the dead now and then
    h.hitAt.clear();
  }
  for (const e of h.world.entities.values()) {
    if (e.owner !== h.player) continue;
    const was = h.lastHp.get(e.id);
    if (was !== undefined && e.hp + e.shield < was) {
      hit = e;
      h.hitAt.set(e.id, performance.now());
    }
    h.lastHp.set(e.id, e.hp + e.shield);
  }
  // Every message is addressed to one player (a refusal, a building done, an attack): a spectator sees none but the
  // map's own (its triggers'), once each.
  if (h.spectator) {
    const said = new Set<string>();
    events = events.filter((e) => e.kind === 'info' && !said.has(e.text) && said.add(e.text)).map((e) => ({ ...e, player: h.player }));
    if (!events.length) return;
  }
  // A worker that reached its site but could no longer pay drops its build order with a bare "Pas assez de…":
  // say what was lost, as an alert pointing at the worker (it comes long after the order, often off screen).
  const dropped = [...h.sites].filter(([id]) => h.world.entities.get(id)?.order?.kind !== 'build');
  h.sites.clear();
  for (const e of h.world.entities.values()) if (e.owner === h.player && e.order?.kind === 'build') h.sites.set(e.id, e.order.type);
  for (let ev of events) {
    if (ev.player !== h.player) continue;
    let at: { x: number; y: number } | undefined;
    // The simulation's own place first (the building a batch of blasts chose over the troops hurt with it).
    const place = ev.kind === 'alert' ? (ev.at ?? hit) : undefined;
    if (place) at = { x: place.x / FP, y: place.y / FP };
    const site = ev.kind === 'error' && ev.text.startsWith('Pas assez') ? dropped.shift() : undefined;
    const worker = site && h.world.entities.get(site[0]);
    if (site) {
      ev = { ...ev, kind: 'alert', text: `${DEFS[site[1]].name} : construction annulée, ${ev.text[0].toLowerCase()}${ev.text.slice(1)}` };
      if (worker) at = { x: worker.x / FP, y: worker.y / FP };
    }
    toast(h, ev, at);
  }
}

/** One message shown (or its line counted up when the same is still on), `at` a place a tap on it goes to. */
export function toast(h: Hud, ev: Pick<GameEvent, 'kind' | 'text'>, at?: { x: number; y: number }): void {
  // The same message again: its line counts up (×2, ×3…) and stays on, instead of piling up.
  const same = [...h.toasts.children].find((c): c is HTMLElement => c instanceof HTMLElement && !c.classList.contains('gone') && c.dataset.kind === ev.kind && c.dataset.text === ev.text);
  if (same) {
    // The same words from somewhere else: the place still joins the alerts Space walks through.
    if (at) h.alerts.push(at.x, at.y);
    const n = Number(same.dataset.n) + 1;
    same.dataset.n = String(n);
    same.querySelector('.times')!.textContent = `×${n}`;
    same.classList.remove('bump');
    void same.offsetWidth; // restart the bump
    same.classList.add('bump');
    h.toasts.append(same); // newest at the bottom
    expire(same, ev.kind);
    if (performance.now() - Number(same.dataset.sound) > 400) {
      h.audio.play(ev.kind === 'info' ? 'done' : ev.kind);
      same.dataset.sound = String(performance.now());
    }
    return;
  }
  const t = el('div', `hud-toast ${ev.kind}`);
  t.innerHTML = SIGNS[ev.kind];
  Object.assign(t.dataset, { kind: ev.kind, text: ev.text, n: '1', sound: String(performance.now()) });
  if (at) {
    const to = at;
    h.alerts.push(to.x, to.y);
    h.ping(to.x, to.y);
    t.title = 'Aller voir (Espace ou Entrée)';
    t.addEventListener('click', () => h.focus(to.x, to.y));
  }
  h.audio.play(ev.kind === 'info' ? 'done' : ev.kind);
  const typed = typeof document !== 'undefined' && document.body.matches('.z:not(.mobile)') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  const words = typed ? el('span', '') : ev.text;
  t.append(words, el('b', 'times'));
  if (typeof words !== 'string') type(t, words, ev.text);
  h.toasts.append(t);
  expire(t, ev.kind);
  while (h.toasts.children.length > 4) h.toasts.firstChild!.remove();
}

/** The Z's message types itself in over half a second, its sign first (three letters wide): the letters to come hold
 * their place unseen, so that the line does not move. */
function type(t: HTMLElement, words: HTMLElement, text: string): void {
  const sign = t.querySelector<SVGElement>('.sign')!;
  const rest = el('span', 'untyped');
  const start = performance.now();
  const step = (): void => {
    const shown = Math.floor(((performance.now() - start) / 500) * (text.length + 3)) - 3;
    sign.style.visibility = shown < -1 ? 'hidden' : '';
    if (shown >= text.length) return void (words.textContent = text);
    rest.textContent = text.slice(Math.max(0, shown));
    words.replaceChildren(text.slice(0, Math.max(0, shown)), rest);
    requestAnimationFrame(step);
  };
  step();
}

/** (Re)starts a message's life: it fades after a while, shorter for a refusal, longer for an attack. */
function expire(t: HTMLElement, kind: GameEvent['kind']): void {
  const life = kind === 'info' ? 7000 : kind === 'alert' ? 5000 : kind === 'done' ? 3000 : 2200;
  clearTimeout(Number(t.dataset.fade));
  clearTimeout(Number(t.dataset.drop));
  t.dataset.fade = String(setTimeout(() => t.classList.add('gone'), life));
  t.dataset.drop = String(setTimeout(() => t.remove(), life + 300));
}

/**
 * The player's side out of a match that goes on (three or more, or an ally still standing): said once, with the choice
 * to watch the rest or leave. The host of a group game is told its page holds the match for all.
 */
export function showOut(h: Hud): void {
  const w = h.world;
  if (h.outShown || h.spectator || w.winner !== null || w.players.length < 3 || w.tick % 10 || !h.banner.hidden) return;
  const me = w.players[h.player];
  if (!me) return;
  for (const e of w.entities.values()) if (e.owner === h.player && e.def.kind === 'building' && !w.unplugged(e)) return; // an unplugged module keeps no one in (Q26 B)
  h.outShown = true;
  const ally = w.players.some((p) => p.id !== me.id && p.team === me.team && !p.resigned);
  const host = h.online === 'group' && h.player === 0;
  h.banner.innerHTML = `<h1>Éliminé</h1><p>Vous n'avez plus de bâtiment. ${ally ? 'Votre équipe continue sans vous.' : 'La partie continue pour les autres joueurs.'}</p>${host ? '<p>Vous hébergez la partie : gardez cette page ouverte jusqu’à la fin, sinon elle s’arrête pour tous.</p>' : ''}<div class="row"><button data-p="watch">Continuer à regarder</button><button data-p="quit">Quitter la partie</button></div>`;
  h.banner.classList.remove('won');
  h.banner.hidden = false;
  h.outUp = true;
  h.endShownAt = performance.now();
}

/** The end-of-game banner, once there is a winner. */
export function showEnd(h: Hud): void {
  // Over the « out » banner too, left up: the end is said all the same.
  if (h.world.winner !== null && (h.banner.hidden || h.outUp)) {
    h.outUp = false;
    // The winner is one player of the winning team: an ally's victory is ours too (our own buildings lost or not).
    const won = h.world.players[h.world.winner]?.team === h.world.players[h.player]?.team;
    // Watched (spectating, a replay): nobody's victory or defeat, the winning side named.
    const team = h.world.players.filter((p) => p.team === h.world.players[h.world.winner!]?.team);
    const sides = [...new Set(team.map((p) => FACTIONS[p.faction].name))].join(', ');
    // Nobody left standing (winner -1, e.g. both sides gave up on the same tick): a draw, no winning team.
    const draw = !team.length;
    const title = draw ? 'Match nul' : !h.spectator ? (won ? 'Victoire !' : 'Défaite…') : team.length > 1 ? `Victoire de l'équipe ${team[0].team + 1} (${sides})` : `Victoire des ${sides}`;
    // Won because the other side gave up (an AI that had lost), not by razing its last building.
    const quit = !draw && h.world.players.some((p) => p.resigned && p.team !== team[0].team);
    const note = !quit ? '' : `<p>${h.spectator ? 'Le camp vaincu abandonne.' : won ? "L'adversaire abandonne." : 'Votre équipe abandonne.'}</p>`;
    h.banner.innerHTML = `<h1>${title}</h1>${note}<div class="row"><button data-p="quit">Terminer la partie</button>${h.online === 'group' ? '' : `<button data-p="restart">${h.online ? 'Revanche' : 'Rejouer'}</button>`}<button data-p="replay">Enregistrer le replay</button>${h.endButtons}</div>`;
    h.banner.classList.toggle('won', won || h.spectator);
    h.banner.hidden = false;
    h.endShownAt = performance.now();
  }
}
