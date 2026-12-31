import { describe, expect, it } from 'vitest';
import { createMap } from '../map';
import { MAX_QUEUED, QUEUE_FULL } from './commands';
import { FP } from './fixed';
import { createMatch } from './setup';
import { type Command, type Entity, World } from './world';

const at = (tx: number, ty: number) => [tx * FP + FP / 2, ty * FP + FP / 2] as const;
/** Where each order of a unit's list leads, the one under way first. */
const stops = (e: Entity) => (e.order ? [e.order, ...e.next] : e.next).map((o) => ('x' in o ? `${o.x / FP - 0.5},${o.y / FP - 0.5}` : o.kind));

/** A serf of player 0 walking to (48, 60) with three more moves queued with Shift; a serf of player 1 alike. */
function setup() {
  const w = new World(createMap());
  const units = [w.spawn('serf', 0, ...at(40, 60)), w.spawn('serf', 1, ...at(40, 70))];
  for (const [i, u] of units.entries()) {
    const y = 60 + i * 10;
    w.step([{ player: i, kind: 'move', ids: [u.id], x: at(48, y)[0], y: at(48, y)[1] }]);
    for (const x of [50, 52, 54]) w.step([{ player: i, kind: 'move', ids: [u.id], x: at(x, y)[0], y: at(x, y)[1], queue: true }]);
  }
  return { w, mine: units[0], theirs: units[1] };
}

describe('one order taken out of a unit’s list (unqueue)', () => {
  it('takes out the one named, the rest staying in order', () => {
    const { w, mine } = setup();
    expect(stops(mine)).toEqual(['48,60', '50,60', '52,60', '54,60']);
    w.step([{ player: 0, kind: 'unqueue', ids: [mine.id], slot: 2 }]);
    expect(stops(mine)).toEqual(['48,60', '50,60', '54,60']);
  });

  it('takes the last with a slot below 0, and the one under way with 0 (the next starts)', () => {
    const { w, mine } = setup();
    w.step([{ player: 0, kind: 'unqueue', ids: [mine.id], slot: -1 }]);
    expect(stops(mine)).toEqual(['48,60', '50,60', '52,60']);
    w.step([{ player: 0, kind: 'unqueue', ids: [mine.id], slot: 0 }]);
    expect(stops(mine)).toEqual(['50,60', '52,60']);
    w.step([{ player: 0, kind: 'unqueue', ids: [mine.id], slot: 0 }]);
    w.step([{ player: 0, kind: 'unqueue', ids: [mine.id], slot: 0 }]);
    expect(mine.order).toBeNull();
    expect(mine.next).toEqual([]);
  });

  it('does nothing past the end of the list, nor to another player’s units', () => {
    const { w, mine, theirs } = setup();
    const before = [stops(mine), stops(theirs)];
    w.step([{ player: 0, kind: 'unqueue', ids: [mine.id], slot: 4 }]);
    w.step([{ player: 0, kind: 'unqueue', ids: [theirs.id], slot: 1 }]);
    expect([stops(mine), stops(theirs)]).toEqual(before);
  });

  it('is refused in a malformed shape by the simulation as by the network', () => {
    const { w, mine } = setup();
    const before = stops(mine);
    w.step([{ player: 0, kind: 'unqueue', ids: [mine.id] } as unknown as Command]);
    w.step([{ player: 0, kind: 'unqueue', ids: [mine.id], slot: 1.5 } as unknown as Command]);
    expect(stops(mine)).toEqual(before);
  });
});

describe('the queue limit', () => {
  it('keeps the first orders, drops the rest and says so once a tick', () => {
    const { w, mine } = setup();
    const said: string[] = [];
    for (let k = 0; k < MAX_QUEUED; k++) {
      w.step([{ player: 0, kind: 'move', ids: [mine.id], x: at(30 + k, 50)[0], y: at(30 + k, 50)[1], queue: true }, { player: 0, kind: 'move', ids: [mine.id], x: at(30 + k, 52)[0], y: at(30 + k, 52)[1], queue: true }]);
      said.push(...w.events.filter((e) => e.text === QUEUE_FULL && e.player === 0).map((e) => e.text));
    }
    expect(mine.next).toHaveLength(MAX_QUEUED);
    // Full after the first few ticks: one message a tick from then, never two.
    expect(said.length).toBeGreaterThan(0);
    expect(said.length).toBeLessThan(MAX_QUEUED);
    expect(stops(mine).slice(0, 4)).toEqual(['48,60', '50,60', '52,60', '54,60']);
  });
});

describe('unqueue turned with the map', () => {
  it('leaves the same game from the four corners of carrefour-remastered', () => {
    const turn = (W: number, x: number, y: number, q: number): [number, number] => {
      for (let k = 0; k < q; k++) [x, y] = [W - y, x];
      return [x, y];
    };
    const runs = [0, 1, 2, 3].map((q) => {
      const w = createMatch(['humains', 'humains', 'humains', 'humains'], undefined, 'carrefour-remastered');
      const S = w.map.width * FP;
      const hq0 = [...w.entities.values()].find((e) => e.type === 'conseil' && e.owner === 0)!;
      const [hx, hy] = turn(S, hq0.x, hq0.y, q);
      const owner = [...w.entities.values()].find((e) => e.type === 'conseil' && e.x === hx && e.y === hy)!.owner;
      for (const e of [...w.entities.values()]) if (e.def.kind === 'unit') w.entities.delete(e.id);
      const ids: number[] = [];
      for (let k = 0; k < 6; k++) {
        const [x, y] = turn(S, hq0.x + 4 * FP + FP / 2 + (k % 3) * 700, hq0.y + 4 * FP + FP / 2 + Math.floor(k / 3) * 700, q);
        ids.push(w.spawn(k % 2 ? 'minotaure' : 'auxiliaire', owner, x, y).id);
      }
      // A path of five waypoints towards the middle, queued with Shift; then the third and the last taken out.
      const way = [1, 2, 3, 4, 5].map((k) => turn(S, hq0.x + k * 3 * FP, hq0.y + k * 2 * FP, q));
      const cmds: Command[][] = way.map(([x, y], k) => [{ player: owner, kind: 'move', ids, x, y, queue: k > 0 }]);
      cmds.push([{ player: owner, kind: 'unqueue', ids, slot: 2 }], [{ player: owner, kind: 'unqueue', ids: ids.slice(0, 3), slot: -1 }]);
      for (const c of cmds) w.step(c);
      const back = (x: number, y: number) => turn(S, x, y, (4 - q) % 4).join(',');
      const lists = ids.map((i) => {
        const e = w.entities.get(i)!;
        return (e.order ? [e.order, ...e.next] : e.next).map((o) => ('x' in o ? back(o.x, o.y) : o.kind)).join(' ');
      });
      const track: string[] = [];
      for (let t = 0; t < 600; t++) {
        w.step([]);
        if (t % 50 === 0) track.push(ids.map((i) => back(w.entities.get(i)!.x, w.entities.get(i)!.y)).join(' '));
      }
      return { lists, track };
    });
    // Four waypoints left for the last three, three for the first three (their last taken out too).
    expect(runs[0].lists.map((l) => l.split(' ').length)).toEqual([3, 3, 3, 4, 4, 4]);
    for (const r of runs.slice(1)) {
      expect(r.lists).toEqual(runs[0].lists);
      expect(r.track).toEqual(runs[0].track);
    }
  });
});
