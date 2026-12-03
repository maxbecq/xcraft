import { describe, expect, it } from 'vitest';
import { bubbleSpot, leastBusy, queuedText } from './mobile';

const screen = { width: 390, top: 50, edge: 8 };

describe('command bubble', () => {
  it('stands 16 px over the model, centred on it', () => {
    expect(bubbleSpot(200, 400, 120, 80, screen, [])).toEqual({ x: 200, y: 384, glide: 0 });
  });
  it('is kept clear of the quick actions at its height, not of what is below it', () => {
    const tools = { left: 336, top: 50, right: 382, bottom: 600 };
    const panel = { left: 8, top: 700, right: 300, bottom: 812 };
    expect(bubbleSpot(370, 400, 120, 80, screen, [tools, panel]).x).toBe(332 - 60);
    expect(bubbleSpot(20, 400, 120, 80, screen, [tools, panel]).x).toBe(8 + 60);
  });
  it('ignores a bar across the screen and never leaves the screen', () => {
    const panel = { left: 128, top: 380, right: 382, bottom: 492 };
    expect(bubbleSpot(200, 400, 120, 80, screen, [panel]).x).toBe(200);
    const wide = [{ left: 8, top: 0, right: 150, bottom: 800 }, { left: 200, top: 0, right: 382, bottom: 800 }];
    expect(bubbleSpot(370, 400, 120, 80, screen, wide).x).toBe(382 - 60);
  });
  it('asks the view to glide down when there is no room above, just enough', () => {
    const s = bubbleSpot(200, 100, 120, 80, screen, []);
    expect(s.glide).toBe(46); // 50 + 80 - (100 - 16)
    expect(s.y - 80).toBe(50);
  });
  it('mirrors for a left-handed player (the quick actions at the left)', () => {
    const tools = { left: 8, top: 50, right: 54, bottom: 600 };
    expect(bubbleSpot(10, 400, 120, 80, screen, [tools]).x).toBe(58 + 60);
  });
});

describe('least busy producer', () => {
  const p = (id: number, queue: string[], trainLeft = 0) => ({ id, queue, trainLeft });
  it('shortest queue, then the one finishing first, then the lowest id', () => {
    expect(leastBusy([p(1, ['a', 'a']), p(2, ['a']), p(3, ['a'])])!.id).toBe(2);
    expect(leastBusy([p(1, ['a'], 50), p(2, ['a'], 10)])!.id).toBe(2);
    expect(leastBusy([p(4, []), p(3, [])])!.id).toBe(3);
  });
  it('skips the full and those that cannot', () => {
    expect(leastBusy([p(1, Array(5).fill('a')), p(2, Array(4).fill('a'))])!.id).toBe(2);
    expect(leastBusy([p(1, []), p(2, ['a'])], (e) => e.id === 1)!.id).toBe(2);
    expect(leastBusy([p(1, Array(5).fill('a'))])).toBeUndefined();
  });
  it('says which one took it', () => {
    const es = [p(9, []), p(3, ['a'])];
    expect(queuedText('Légionnaire', 'Caserne', es, es[0])).toBe('Légionnaire mis en file : Caserne 2 (le moins occupé)');
    expect(queuedText('Légionnaire', 'Caserne', [es[0]], es[0])).toBe('Légionnaire mis en file : Caserne');
  });
});
