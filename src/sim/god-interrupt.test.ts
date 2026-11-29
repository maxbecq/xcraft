import { describe, expect, it } from 'vitest';
import { type UnitDef, DEFS } from '../data';
import { interrupting } from '../game/gods-interrupt';
import { SCROLL, SCROLL_BASE } from '../game/settings';
import { FP, ticks } from './fixed';
import { fingerprint } from './fingerprint';
import { createMatch } from './setup';
import { commandOk } from './validate';
import type { Command, World } from './world';

/** Thor at (30, 30) with a Branche for supply, two Nains and his level queued; the resources before the queue. */
function busyThor() {
  const w = createMatch(['dieux', 'humains']);
  w.players[0].minerals = 5000;
  w.players[0].energy = 5000;
  w.spawn('branche', 0, 30 * FP, 14 * FP);
  const thor = w.spawn('thor', 0, 30 * FP, 30 * FP);
  const before = { minerals: w.players[0].minerals, energy: w.players[0].energy };
  w.step([{ player: 0, kind: 'train', ids: [thor.id], type: 'nain' }]);
  w.step([{ player: 0, kind: 'train', ids: [thor.id], type: 'nain' }]);
  w.step([{ player: 0, kind: 'train', ids: [thor.id], type: 'niveau' }]);
  return { w, thor, before };
}
const run = (w: World, seconds: number) => {
  for (let i = 0; i < ticks(seconds); i++) w.step([]);
};

describe('an order to a busy god (E3)', () => {
  it('is never dropped silently: a message names the god and what it does', () => {
    const { w, thor } = busyThor();
    w.step([{ player: 0, kind: 'move', ids: [thor.id], x: 40 * FP, y: 30 * FP }]);
    expect(w.events.filter((e) => e.player === 0).map((e) => e.text)).toContain(`${DEFS.thor.name} invoque : ordre ignoré. Échap pour annuler.`);
    expect(thor.queue).toEqual(['nain', 'nain', 'niveau']);
    run(w, 1);
    expect(thor.x).toBe(30 * FP);
  });

  it('with `interrupt`, gives up its whole queue, refunded to the point, and obeys', () => {
    const { w, thor, before } = busyThor();
    run(w, 3); // the first Nain under way
    expect(thor.queue.length).toBe(3);
    w.step([{ player: 0, kind: 'move', ids: [thor.id], x: 40 * FP, y: 30 * FP, interrupt: true }]);
    expect(thor.queue).toEqual([]);
    expect(w.busy(thor)).toBe(false);
    expect({ minerals: w.players[0].minerals, energy: w.players[0].energy }).toEqual(before);
    expect(w.events.some((e) => e.player === 0 && e.text.includes('remboursée'))).toBe(true);
    run(w, 2);
    expect(thor.x).toBeGreaterThan(30 * FP);
  });

  it('with `interrupt`, a building it raises still holds it, with the message', () => {
    const w = createMatch(['dieux', 'humains']);
    const thor = w.spawn('thor', 0, 30 * FP, 30 * FP);
    const site = w.site('fontaine', 0, 50, 50);
    thor.raising = site.id;
    w.step([{ player: 0, kind: 'attack', ids: [thor.id], x: 40 * FP, y: 30 * FP, interrupt: true }]);
    expect(thor.order).toBeNull();
    expect(w.events.map((e) => e.text)).toContain(`${DEFS.thor.name} élève un bâtiment : ordre ignoré.`);
  });

  it('is the same game twice and in a replay: the flag passes the network and replay checks', () => {
    const play = () => {
      const { w, thor } = busyThor();
      const cmds: Command[][] = [];
      for (let t = 0; t < ticks(20); t++) {
        const c: Command[] = t === ticks(4) ? [{ player: 0, kind: 'attack', ids: [thor.id], x: 45 * FP, y: 32 * FP, interrupt: true }] : [];
        cmds.push(c);
        w.step(c);
      }
      return { w, cmds };
    };
    const a = play();
    const b = play();
    expect(fingerprint(a.w)).toBe(fingerprint(b.w));
    for (const c of a.cmds.flat()) expect(commandOk(JSON.parse(JSON.stringify(c)))).toBe(true);
    // Without the flag, another game: the god stayed and summoned.
    const { w, thor } = busyThor();
    for (let t = 0; t < ticks(20); t++) w.step(t === ticks(4) ? [{ player: 0, kind: 'attack', ids: [thor.id], x: 45 * FP, y: 32 * FP }] : []);
    expect(fingerprint(w)).not.toBe(fingerprint(a.w));
  });

  it('the option is off unless ticked (the user, 2026-11-29: for the balancer to decide)', () => {
    expect(SCROLL_BASE.interrupt).toBe(false);
    expect(SCROLL.interrupt).toBe(false);
  });

  it('the option flags only an order naming a busy god of the player', () => {
    const { w, thor } = busyThor();
    const free = w.spawn('apollon', 0, 20 * FP, 20 * FP);
    const move = (ids: number[]): Command => ({ player: 0, kind: 'move', ids, x: 0, y: 0 });
    expect(interrupting(move([thor.id, free.id]), w, true)).toMatchObject({ interrupt: true });
    expect(interrupting(move([free.id]), w, true)).not.toHaveProperty('interrupt');
    expect(interrupting(move([thor.id]), w, false)).not.toHaveProperty('interrupt');
    expect(interrupting({ player: 0, kind: 'stop', ids: [thor.id] }, w, true)).not.toHaveProperty('interrupt');
    expect((DEFS.thor as UnitDef).levels).toBeDefined();
  });
});
