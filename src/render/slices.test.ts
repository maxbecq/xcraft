import { describe, expect, it } from 'vitest';
import { inSlices, type Steps, whole } from './slices';

function* work(done: number[], ms = 0): Steps<string> {
  for (let i = 0; i < 6; i++) {
    for (const end = performance.now() + ms; performance.now() < end;);
    done.push(i);
    yield;
  }
  return 'made';
}

describe('work in slices', () => {
  it('whole: all of it at once, its result', () => {
    const done: number[] = [];
    expect(whole(work(done))).toBe('made');
    expect(done).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('inSlices: the same result in the same order, other tasks run meanwhile', async () => {
    const done: number[] = [];
    let seen = -1;
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      seen = done.length;
      port1.close();
    };
    const made = inSlices(work(done, 12));
    port2.postMessage(0);
    expect(await made).toBe('made');
    expect(done).toEqual([0, 1, 2, 3, 4, 5]);
    expect(seen).toBeGreaterThan(0);
    expect(seen).toBeLessThan(6);
  });

  it('inSlices: a failure is the promise\'s', async () => {
    await expect(inSlices((function* (): Steps<void> { yield; throw new Error('no'); })())).rejects.toThrow('no');
  });
});
