import { describe, expect, it } from 'vitest';
import { AdaptiveRatio, pickQuality, pixelRatioFor } from './quality';

describe('graphics quality', () => {
  it('takes the URL first, then the menu choice, then the detected level', () => {
    expect(pickQuality(new URLSearchParams('quality=moyenne'), 'haute', 'basse')).toBe('moyenne');
    expect(pickQuality(new URLSearchParams('lowfx'), 'haute', 'haute')).toBe('basse');
    expect(pickQuality(new URLSearchParams(''), 'haute', 'basse')).toBe('haute');
    expect(pickQuality(new URLSearchParams(''), null, 'basse')).toBe('basse');
    expect(pickQuality(new URLSearchParams('quality=ultra'), 'nimporte', 'moyenne')).toBe('moyenne');
  });

  it('caps the 3D picture of the basse level in a large window, and only there', () => {
    // 1920 x 1200 on an Intel HD: 2.3 million pixels brought down to 1.3.
    const r = pixelRatioFor('basse', 1920, 1200, 1);
    expect(r).toBeCloseTo(0.751, 2);
    expect(1920 * 1200 * r * r).toBeLessThanOrEqual(1_300_001);
    expect(pixelRatioFor('basse', 1366, 768, 1)).toBe(1); // a small laptop screen is left alone
    expect(pixelRatioFor('basse', 3840, 2160, 1)).toBe(0.6); // never under 0.6
    expect(pixelRatioFor('moyenne', 402, 812, 3)).toBe(1.25);
    expect(pixelRatioFor('haute', 1728, 1117, 2)).toBe(1.5);
    expect(pixelRatioFor('haute', 1920, 1080, 1)).toBe(1); // never over the screen's own
  });
});

describe('adaptive pixel density', () => {
  const run = (a: AdaptiveRatio, ms: number, seconds: number) => {
    const seen: number[] = [];
    for (let t = 0; t < seconds * 1000; t += ms) {
      const r = a.frame(ms);
      if (r !== null) seen.push(r);
    }
    return seen;
  };

  it('goes down a step at a time under slow frames, never under the floor', () => {
    const a = new AdaptiveRatio(1.5);
    expect(run(a, 30, 20)).toEqual([1.25, 1]);
    expect(a.ratio).toBe(1);
  });

  it('holds between the two thresholds, and comes back up only after a calm run', () => {
    const a = new AdaptiveRatio(1.5);
    run(a, 30, 2);
    expect(a.ratio).toBe(1.25);
    expect(run(a, 20, 30)).toEqual([]); // 50 a second: neither
    expect(run(a, 3, 0.9)).toEqual([]); // a short calm spell is not enough
    expect(run(a, 16.7, 10)).toEqual([1.5]);
  });

  it('waits longer before the next step up when one was undone at once', () => {
    const a = new AdaptiveRatio(1.5);
    run(a, 30, 2);
    run(a, 16.7, 5); // back to 1.5
    expect(a.ratio).toBe(1.5);
    run(a, 30, 2); // too slow there: down again within 10 s
    expect(a.ratio).toBe(1.25);
    expect(run(a, 16.7, 6)).toEqual([]); // 4 s were enough before, now 8
    expect(run(a, 16.7, 4)).toEqual([1.5]);
  });

  it('ignores the long gaps of a hidden tab, and does nothing on a screen of density 1', () => {
    const a = new AdaptiveRatio(1.5);
    for (let i = 0; i < 20; i++) expect(a.frame(1000)).toBeNull();
    expect(a.ratio).toBe(1.5);
    const flat = new AdaptiveRatio(1);
    expect(run(flat, 40, 10)).toEqual([]);
  });

  it('keeps under a lowered top', () => {
    const a = new AdaptiveRatio(1.5);
    a.setTop(1);
    expect(a.ratio).toBe(1);
  });
});
