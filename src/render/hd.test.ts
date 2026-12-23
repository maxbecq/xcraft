import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Quality } from '../quality';
import { HD_KEY, hdOn, initHd, wantsHd } from './hd';

describe('« Graphismes HD » by default (backlog 473)', () => {
  const on = (o: { stored?: string; offer?: string; detected?: Quality; level?: Quality; touch?: boolean; saving?: boolean } = {}) =>
    hdOn(o.stored ?? null, o.offer ?? null, o.detected ?? 'haute', o.level ?? 'haute', o.touch ?? false, o.saving ?? false);

  it('on for a strong computer, off for a weak one, for one set lower by hand, and for a phone or tablet', () => {
    expect(on()).toBe(true);
    expect(on({ detected: 'basse', level: 'basse' })).toBe(false);
    expect(on({ detected: 'basse' })).toBe(false); // haute by hand on a chip found weak: offered, not imposed
    expect(on({ level: 'moyenne' })).toBe(false);
    expect(on({ level: 'basse' })).toBe(false);
    expect(on({ detected: 'moyenne', level: 'moyenne', touch: true })).toBe(false);
    expect(on({ touch: true })).toBe(false);
  });

  it("the player's own choice stands: ticked, unticked, or the offer refused for good; « Plus tard » is no refusal", () => {
    expect(on({ stored: '0' })).toBe(false);
    expect(on({ stored: '1', detected: 'basse', level: 'basse' })).toBe(true);
    expect(on({ stored: '1', offer: 'never' })).toBe(true);
    expect(on({ offer: 'never' })).toBe(false);
    expect(on({ offer: '1785000000000' })).toBe(true);
  });

  afterEach(() => vi.unstubAllGlobals());
  it('nothing before the computer is known, nor with the storage blocked', () => {
    vi.stubGlobal('localStorage', { getItem: () => null });
    expect(wantsHd()).toBe(false);
    initHd({} as never, 'haute', 'haute', false);
    expect(wantsHd()).toBe(true);
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); } });
    expect(wantsHd()).toBe(false);
  });

  it("off when the browser saves data, unless the player ticked it", () => {
    expect(on({ saving: true })).toBe(false);
    expect(on({ saving: true, stored: '1' })).toBe(true);
    vi.stubGlobal('navigator', { connection: { saveData: true } });
    let stored: string | null = null;
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === HD_KEY ? stored : null) });
    initHd({} as never, 'haute', 'haute', false);
    expect(wantsHd()).toBe(false);
    stored = '1';
    expect(wantsHd()).toBe(true);
  });
});
