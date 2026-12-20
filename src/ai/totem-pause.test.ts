import { describe, expect, it } from 'vitest';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import { AI } from './ai';

// Backlog 385: a module whose building fell keeps its research paused; the AI takes it back (paid back in full) rather
// than wait on it for good.
describe('AI and an unplugged module', () => {
  it('cancels the research paused in a Totem whose Psycho-assembleur fell', () => {
    const w = createMatch(['isdaris', 'humains']);
    w.players[0].minerals = w.players[0].energy = 99999;
    const b = w.spawn('nanoassembleur', 0, 18 * FP, 24 * FP);
    w.step([{ player: 0, kind: 'train', ids: [b.id], type: 'totem' }]);
    for (let i = 0; i < w.trainTime(b, 'totem') + 2; i++) w.step([]);
    const totem = [...w.entities.values()].find((e) => e.type === 'modtotem')!;
    w.step([{ player: 0, kind: 'train', ids: [totem.id], type: 'assembleuratk1' }]);
    expect(totem.queue).toEqual(['assembleuratk1']);
    b.hp = 0;
    w.step([]);
    expect(w.unplugged(totem)).toBe(true);
    const ai = new AI(w, 0, undefined, 'hard');
    for (let i = 0; i < 400 && totem.queue.length; i++) w.step(ai.think());
    expect(totem.queue).toEqual([]);
  });
});
