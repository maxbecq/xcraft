import { describe, expect, it } from 'vitest';
import { DEFS, type UnitDef } from '../data';
import { FP, ticks } from './fixed';
import { fingerprint } from './fingerprint';
import { createMatch } from './setup';
import { commandOk } from './validate';
import type { Command, Entity, World } from './world';

/**
 * A god's summoning paused by an explicit move or attack (balance designer, mail of 2026-11-28): progress and price
 * kept, taken up again by « Reprise de la production » or once its move is done with no enemy in sight.
 */

/** Thor at (30, 30), with a Branche for supply, two Nains queued; the first under way. */
function busyThor() {
  const w = createMatch(['dieux', 'humains']);
  w.players[0].minerals = 5000;
  w.players[0].energy = 5000;
  w.spawn('branche', 0, 30 * FP, 14 * FP);
  const thor = w.spawn('thor', 0, 30 * FP, 30 * FP);
  w.step([{ player: 0, kind: 'train', ids: [thor.id], type: 'nain' }]);
  w.step([{ player: 0, kind: 'train', ids: [thor.id], type: 'nain' }]);
  run(w, 3);
  return { w, thor };
}
const run = (w: World, seconds: number) => {
  for (let i = 0; i < ticks(seconds); i++) w.step([]);
};
const purse = (w: World) => ({ minerals: w.players[0].minerals, energy: w.players[0].energy });
const nains = (w: World) => [...w.entities.values()].filter((e) => e.owner === 0 && e.type === 'nain').length;

describe('a god summoning given an explicit order (E3, balance designer 2026-11-28)', () => {
  it('pauses its queue, progress and price kept, and obeys', () => {
    const { w, thor } = busyThor();
    const [left, money] = [thor.trainLeft, purse(w)];
    w.step([{ player: 0, kind: 'move', ids: [thor.id], x: 50 * FP, y: 30 * FP }]);
    expect(thor.paused).toBe(true);
    expect(w.busy(thor)).toBe(false);
    run(w, 1);
    expect(thor.x).toBeGreaterThan(30 * FP);
    expect(thor.queue).toEqual(['nain', 'nain']);
    expect(thor.trainLeft).toBe(left);
    expect(purse(w)).toEqual(money);
  });

  it('takes it up again once its move is done and no enemy is in sight', () => {
    const { w, thor } = busyThor();
    const left = thor.trainLeft;
    w.step([{ player: 0, kind: 'move', ids: [thor.id], x: 36 * FP, y: 30 * FP }]);
    for (let t = 0; t < ticks(20) && thor.order; t++) w.step([]);
    expect(thor.order).toBeNull();
    w.step([]);
    expect(thor.paused).toBe(false);
    run(w, 1);
    expect(thor.trainLeft).toBeLessThan(left);
    // Both Nains come, the price paid once.
    run(w, 2 * (DEFS.nain as UnitDef).buildTime);
    expect(nains(w)).toBe(2);
    expect(purse(w)).toEqual({ minerals: 5000 - 2 * (DEFS.nain as UnitDef).cost.minerals, energy: 5000 - 2 * (DEFS.nain as UnitDef).cost.energy });
  });

  it('stays paused, free to fight, while an enemy is in sight; resumes when the last one is gone', () => {
    const { w, thor } = busyThor();
    const foe = w.spawn('legionnaire', 1, 38 * FP, 30 * FP);
    w.step([{ player: 0, kind: 'attack', ids: [thor.id], x: foe.x, y: foe.y, target: foe.id }]);
    expect(thor.paused).toBe(true);
    for (let t = 0; t < ticks(30) && foe.hp > 0; t++) {
      w.step([]);
      if (foe.hp > 0) expect(thor.paused).toBe(true);
    }
    expect(foe.hp).toBeLessThanOrEqual(0);
    run(w, 2);
    expect(thor.paused).toBe(false);
  });

  it('takes it up again among enemies it cannot hit: a melee god under Dragons summons, not stuck for ever (the user, 04/12)', () => {
    for (const [god, troop] of [['thor', 'nain'], ['odin', 'nain'], ['seth', 'sphinx'], ['athena', 'elembase'], ['osiris', 'immortel']] as const) {
      const w = createMatch(['dieux', 'humains']);
      w.players[0].minerals = 9000;
      w.players[0].energy = 9000;
      w.spawn('branche', 0, 30 * FP, 14 * FP);
      const g = w.spawn(god, 0, 30 * FP, 30 * FP);
      w.enqueue(g, troop);
      for (let i = 0; i < 6; i++) w.spawn('dragon', 1, 34 * FP + Math.round(Math.cos(i) * 2 * FP), 30 * FP + Math.round(Math.sin(i) * 2 * FP));
      w.step([{ player: 0, kind: 'move', ids: [g.id], x: 34 * FP, y: 30 * FP }]);
      expect(g.paused, god).toBe(true);
      const left = g.trainLeft;
      for (let t = 0; t < ticks(20) && g.order; t++) w.step([]);
      run(w, 2);
      expect(g.paused, god).toBe(false);
      expect(g.trainLeft, god).toBeLessThan(left);
    }
  });

  it('takes it up again beside enemies walled off out of its reach, two or more of them (Fable review of a052bd32)', () => {
    const { w, thor } = busyThor();
    // A pen round (42, 30), its wall two tiles thick, beyond Thor's reach: the tiles inside stay open, but nothing gets to them.
    const g = w.grid as unknown as { blocked: Uint8Array; width: number };
    for (let y = 25; y <= 35; y++) for (let x = 37; x <= 47; x++) if (Math.max(Math.abs(x - 42), Math.abs(y - 30)) >= 4) g.blocked[y * g.width + x] = 1;
    for (const y of [30, 31]) w.spawn('serf', 1, 42 * FP + FP / 2, y * FP + FP / 2);
    w.step([{ player: 0, kind: 'move', ids: [thor.id], x: 35 * FP, y: 30 * FP }]);
    expect(thor.paused).toBe(true);
    const left = thor.trainLeft;
    for (let t = 0; t < ticks(30) && thor.paused; t++) w.step([]);
    expect(thor.paused).toBe(false);
    run(w, 1);
    expect(thor.trainLeft).toBeLessThan(left);
  });

  it('a chase given up before a new explicit order leaves no calm behind: by a foe it can reach, it stays free to fight (Fable review of c3585433)', () => {
    const { w, thor } = busyThor();
    // Just given up a chase out of reach (combat.ts chase), its summoning taken up again; a foe within its reach comes.
    thor.calmUntil = w.tick + ticks(5);
    const foe = w.spawn('legionnaire', 1, 38 * FP, 30 * FP);
    w.step([{ player: 0, kind: 'move', ids: [thor.id], x: 31 * FP, y: 30 * FP }]);
    expect(thor.paused).toBe(true);
    for (let t = 0; t < ticks(3) && thor.order?.kind === 'move'; t++) w.step([]);
    expect(thor.order?.kind).not.toBe('move');
    run(w, 1);
    expect(foe.hp).toBeGreaterThan(0);
    expect(thor.paused).toBe(true);
  });

  it('the same when it was paused already: a new explicit order ends the calm of a chase given up (Fable review of thor-coince)', () => {
    const { w, thor } = busyThor();
    w.step([{ player: 0, kind: 'move', ids: [thor.id], x: 29 * FP, y: 30 * FP }]);
    expect(thor.paused).toBe(true);
    // Paused, it gave up a chase out of reach (combat.ts chase); sent at once by a foe within its reach.
    thor.calmUntil = w.tick + ticks(5);
    const foe = w.spawn('legionnaire', 1, 38 * FP, 30 * FP);
    w.step([{ player: 0, kind: 'move', ids: [thor.id], x: 31 * FP, y: 30 * FP }]);
    expect(thor.calmUntil).toBe(0);
    for (let t = 0; t < ticks(3) && thor.order?.kind === 'move'; t++) w.step([]);
    expect(thor.order?.kind).not.toBe('move');
    run(w, 1);
    expect(foe.hp).toBeGreaterThan(0);
    expect(thor.paused).toBe(true);
  });

  it('« Reprise de la production » stops it where it stands and summons again', () => {
    const { w, thor } = busyThor();
    const left = thor.trainLeft;
    w.step([{ player: 0, kind: 'move', ids: [thor.id], x: 60 * FP, y: 30 * FP }]);
    run(w, 1);
    w.step([{ player: 0, kind: 'resume', ids: [thor.id] }]);
    expect(thor.paused).toBe(false);
    expect(thor.order).toBeNull();
    const x = thor.x;
    run(w, 1);
    expect(thor.x).toBe(x);
    expect(thor.trainLeft).toBeLessThan(left);
  });

  it('a spell aimed by a god summoning is said, not dropped silently', () => {
    const w = createMatch(['dieux', 'humains']);
    w.players[0].minerals = 5000;
    w.players[0].energy = 5000;
    w.spawn('branche', 0, 30 * FP, 14 * FP);
    const apollon = w.spawn('apollon', 0, 30 * FP, 30 * FP);
    apollon.mana = 1000 * FP;
    w.step([{ player: 0, kind: 'train', ids: [apollon.id], type: 'minotaure' }]);
    w.step([{ player: 0, kind: 'ability', ids: [apollon.id], name: 'pluiedefeu', x: 33 * FP, y: 30 * FP }]);
    expect(w.events.map((e) => e.text)).toContain(`${DEFS.apollon.name} invoque : déplacez-le d'abord pour lancer un sort.`);
    expect(apollon.order).toBeNull();
  });

  it('a new queue is not paused; Gaïa is never held', () => {
    const { w, thor } = busyThor();
    w.step([{ player: 0, kind: 'move', ids: [thor.id], x: 60 * FP, y: 30 * FP }]);
    w.step([{ player: 0, kind: 'cancel', ids: [thor.id] }]);
    w.step([{ player: 0, kind: 'cancel', ids: [thor.id] }]);
    expect(thor.queue).toEqual([]);
    w.step([{ player: 0, kind: 'train', ids: [thor.id], type: 'nain' }]);
    expect(thor.paused).toBe(false);
    expect(w.busy(thor)).toBe(true);
    const gaia = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'gaia')!;
    w.step([{ player: 0, kind: 'train', ids: [gaia.id], type: 'esprit' }]);
    w.step([{ player: 0, kind: 'move', ids: [gaia.id], x: 10 * FP, y: 10 * FP }]);
    expect(gaia.paused).toBe(false);
  });

  it('is the same game twice and in a replay, its orders passing the network and replay checks', () => {
    const script = (thor: Entity, t: number): Command[] =>
      t === ticks(4) ? [{ player: 0, kind: 'move', ids: [thor.id], x: 45 * FP, y: 32 * FP }] : t === ticks(6) ? [{ player: 0, kind: 'resume', ids: [thor.id] }] : t === ticks(9) ? [{ player: 0, kind: 'attack', ids: [thor.id], x: 40 * FP, y: 40 * FP }] : [];
    const play = () => {
      const { w, thor } = busyThor();
      const log: Command[][] = [];
      const hashes: number[] = [];
      for (let t = 0; t < ticks(40); t++) {
        const c = script(thor, t);
        log.push(c);
        w.step(c);
        hashes.push(w.hash());
      }
      return { w, log, hashes };
    };
    const a = play();
    const b = play();
    expect(fingerprint(a.w)).toBe(fingerprint(b.w));
    expect(b.hashes).toEqual(a.hashes);
    for (const c of a.log.flat()) expect(commandOk(JSON.parse(JSON.stringify(c)))).toBe(true);
    // The pause is in the replay's hash: a game without the move parts from it.
    const { w } = busyThor();
    const other: number[] = [];
    for (let t = 0; t < ticks(40); t++) {
      w.step([]);
      other.push(w.hash());
    }
    expect(other).not.toEqual(a.hashes);
  });
});

/** The same from each corner of a map for four, turned a quarter round each time: pause, move and resumption alike. */
describe('a paused god turned with the map', () => {
  it('pauses, walks and takes its summoning up again the same from the four corners of origine-remastered', () => {
    const turn = (W: number, x: number, y: number, q: number): [number, number] => {
      for (let k = 0; k < q; k++) [x, y] = [W - y, x];
      return [x, y];
    };
    const runs = [0, 1, 2, 3].map((q) => {
      const w = createMatch(['dieux', 'dieux', 'dieux', 'dieux'], undefined, 'origine-remastered');
      const S = w.map.width * FP;
      const hq = [...w.entities.values()].find((e) => e.type === 'asgaard' && e.owner === 0)!;
      const [hx, hy] = turn(S, hq.x, hq.y, q);
      const owner = [...w.entities.values()].find((e) => e.type === 'asgaard' && e.x === hx && e.y === hy)!.owner;
      for (const e of [...w.entities.values()]) if (e.def.kind === 'unit') w.entities.delete(e.id);
      w.players[owner].minerals = 5000;
      const [sx, sy] = turn(S, hq.x + 6 * FP + FP / 2, hq.y + 6 * FP + FP / 2, q);
      const thor = w.spawn('thor', owner, sx, sy);
      w.step([{ player: owner, kind: 'train', ids: [thor.id], type: 'nain' }]);
      w.step([{ player: owner, kind: 'train', ids: [thor.id], type: 'nain' }]);
      run(w, 3);
      const [tx, ty] = turn(S, hq.x + 12 * FP + FP / 2, hq.y + 12 * FP + FP / 2, q);
      w.step([{ player: owner, kind: 'move', ids: [thor.id], x: tx, y: ty }]);
      const track: string[] = [];
      for (let t = 0; t < ticks(40); t++) {
        w.step([]);
        if (t % 10 === 0) {
          const [x, y] = turn(S, thor.x, thor.y, (4 - q) % 4);
          track.push(`${x},${y},${thor.paused},${thor.trainLeft},${thor.queue.length}`);
        }
      }
      return track;
    });
    // It did pause, then resume and summon.
    expect(runs[0].some((s) => s.includes(',true,'))).toBe(true);
    expect(runs[0].at(-1)).toContain(',false,');
    const left = (s: string) => Number(s.split(',')[3]);
    expect(left(runs[0].at(-1)!)).toBeLessThan(left(runs[0][0]));
    for (const r of runs.slice(1)) expect(r).toEqual(runs[0]);
  });
});
