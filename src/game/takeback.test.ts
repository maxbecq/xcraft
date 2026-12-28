import { describe, expect, it } from 'vitest';
import { createMap } from '../map';
import { FP } from '../sim/fixed';
import { type Command, type Entity, World } from '../sim/world';
import { backTo } from './takeback';

const at = (tx: number, ty: number) => ({ x: tx * FP + FP / 2, y: ty * FP + FP / 2 });

/** What a unit is doing, without what changes as it does it. */
const doing = (e: Entity) => [e.stand, ...[e.order, ...e.next].map((o) => o && { kind: o.kind, ...('x' in o ? { x: o.x, y: o.y } : { target: 'target' in o ? o.target : 0 }) })];

describe('a tap\'s move taken back as a selection box begins (point 706)', () => {
  const setup = (type: string) => {
    const w = new World(createMap());
    const e = w.spawn(type, 0, at(40, 60).x, at(40, 60).y);
    return { w, e };
  };
  const cases: [string, string, (w: World, ids: number[]) => Command[]][] = [
    ['idle', 'legionnaire', () => []],
    ['holding its ground', 'legionnaire', (_, ids) => [{ player: 0, kind: 'hold', ids }]],
    ['walking, two more moves queued', 'legionnaire', (_, ids) => [[48, 60], [48, 66], [44, 66]].map(([x, y], i) => ({ player: 0, kind: 'move', ids, ...at(x, y), queue: i > 0 }))],
    ['attack-moving', 'legionnaire', (_, ids) => [{ player: 0, kind: 'attack', ids, ...at(48, 60) }]],
    ['off to a field', 'serf', (w, ids) => [{ player: 0, kind: 'smart', ids, ...at(40, 60), target: [...w.entities.values()].find((f) => f.type === 'minerai')?.id ?? w.spawn('minerai', -1, 46 * FP, 60 * FP).id }]],
    ['off to raise a building', 'serf', (_, ids) => [{ player: 0, kind: 'build', ids, type: 'grenier', tx: 50, ty: 60 }]],
  ];
  for (const [what, type, cmds] of cases)
    it(`${what}: back to it`, () => {
      const { w, e } = setup(type);
      w.players[0].minerals = 1000;
      w.step(cmds(w, [e.id]));
      const before = doing(e);
      const back = backTo([e]);
      w.step([{ player: 0, kind: 'smart', ids: [e.id], ...at(30, 50) }]);
      expect(doing(e)).toEqual([false, { kind: 'move', ...at(30, 50) }]);
      for (let i = 0; i < 4; i++) w.step([]);
      w.step(back);
      expect(doing(e)).toEqual(before);
    });

  it('an army at rest is told once', () => {
    const { w, e } = setup('legionnaire');
    const f = w.spawn('legionnaire', 0, at(42, 60).x, at(42, 60).y);
    expect(backTo([e, f])).toEqual([{ player: 0, kind: 'stop', ids: [e.id, f.id] }]);
  });
});
