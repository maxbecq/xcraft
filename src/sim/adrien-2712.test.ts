import { describe, expect, it } from 'vitest';
import { createMap } from '../map';
import { FP } from './fixed';
import { type Entity, World } from './world';

/** Adrien's rules of 27/12 (backlog 679). */
const world = () => {
  const w = new World(createMap());
  for (const p of w.players) p.minerals = p.energy = 5000;
  return w;
};
const kinds = (us: Entity[]) => us.map((u) => u.order?.kind);

describe('a worker right-clicked on a hurt energy building or transport', () => {
  for (const [worker, type] of [['serf', 'mine'], ['drone', 'assimilateur'], ['esprit', 'puitsdivin'], ['serf', 'dirigeable'], ['drone', 'barge']] as const) {
    it(`${worker} on ${type}: in while a seat is left, the others mend it; Réparer always mends`, () => {
      const w = world();
      const b = w.spawn(type, 0, 40 * FP, 40 * FP);
      b.hp = Math.floor(b.maxHp / 2);
      const room = w.room(b);
      const crew = Array.from({ length: room + 2 }, (_, i) => w.spawn(worker, 0, (30 + i) * FP, 48 * FP));
      const smart = { player: 0, kind: 'smart', ids: crew.map((u) => u.id), x: b.x, y: b.y, target: b.id } as const;
      w.step([smart]);
      expect(room).toBeGreaterThan(0);
      expect(kinds(crew)).toEqual([...Array(room).fill('enter'), 'repair', 'repair']);
      w.step([{ player: 0, kind: 'repair', ids: [crew[0].id], target: b.id }]);
      expect(crew[0].order?.kind).toBe('repair');
    });
  }

  it('any other hurt building is mended at once, as before', () => {
    const w = world();
    const g = w.spawn('grenier', 0, 40 * FP, 40 * FP);
    g.hp = 100;
    const serf = w.spawn('serf', 0, 30 * FP, 40 * FP);
    w.step([{ player: 0, kind: 'smart', ids: [serf.id], x: g.x, y: g.y, target: g.id }]);
    expect(serf.order?.kind).toBe('repair');
  });
});
