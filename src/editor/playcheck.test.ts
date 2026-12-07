import { describe, expect, it } from 'vitest';
import type { MapFile } from '../maps';
import { CHECK_QUIET_MS, playChecker } from './playcheck';

/** A checker on a file of `most` players whose count `bad` fails; what it shows, and the counts it checked. */
const setup = (most = 4, bad = 0) => {
  const shown: (null | true | string)[] = [];
  const steps: number[] = [];
  const def = { players: [most] } as MapFile;
  const tick = playChecker(() => def, (v) => shown.push(v), (_, n) => (steps.push(n), n === bad ? `À ${n} joueurs : non.` : null));
  return { tick, shown, steps };
};

describe("the editor's playability check", () => {
  it('waits for the edits to stop, then checks one count a frame and shows the verdict', () => {
    const { tick, shown, steps } = setup();
    tick(0, 1, true, true);
    tick(CHECK_QUIET_MS - 1, 1, true, true);
    expect(steps).toEqual([]);
    for (let t = CHECK_QUIET_MS + 1; t < CHECK_QUIET_MS + 10; t++) tick(t, 1, true, true);
    expect(steps).toEqual([2, 3, 4]);
    expect(shown).toEqual([true]); // null (« Vérification… ») until then, as the editor starts
  });

  it('says « vérification… » at each change, and a change during the check drops it: no verdict of an older file', () => {
    const { tick, shown, steps } = setup(4, 4);
    tick(0, 1, true, true);
    tick(1100, 1, true, true); // starts
    tick(1101, 1, true, true); // count 2
    tick(1102, 2, true, true); // a change: dropped, and nothing for 1 s
    tick(1103, 2, true, true);
    expect(steps).toEqual([2]);
    expect(shown).toEqual([]);
    for (let t = 2200; t < 2210; t++) tick(t, 2, true, true);
    expect(steps).toEqual([2, 2, 3, 4]);
    expect(shown).toEqual(['À 4 joueurs : non.']);
    tick(2300, 3, true, true);
    expect(shown.at(-1)).toBeNull();
  });

  it('neither starts nor goes on during a stroke, nor starts right after a rebuild', () => {
    const { tick, steps } = setup();
    tick(0, 1, true, true);
    tick(1100, 1, true, false);
    tick(1101, 1, false, true);
    expect(steps).toEqual([]);
    tick(1102, 1, true, true); // starts
    tick(1103, 1, false, true);
    expect(steps).toEqual([]);
    tick(1104, 1, true, false); // goes on: only a start waits for the rebuild
    expect(steps).toEqual([2]);
  });

  it("shows the format's refusal at once", () => {
    const shown: (null | true | string)[] = [];
    const tick = playChecker(() => 'trop grande', (v) => shown.push(v), () => null);
    tick(0, 1, true, true);
    tick(1100, 1, true, true);
    expect(shown).toEqual(['trop grande']);
  });
});
