import { PlaneGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { fireBeat, ofFire } from './ownfire';

describe("the Sanctuaire's fires, each on its own beat (the user, 06/12)", () => {
  it('a fire keeps its beat from one game to the next, and its neighbours have another', () => {
    expect(fireBeat(12.5, 40.5)).toEqual(fireBeat(12.5, 40.5));
    const beats = [[12.5, 40.5], [14.9, 40.5], [12.5, 41.7], [60.4, 8.4], [61.6, 8.4]].map(([x, z]) => fireBeat(x, z));
    expect(new Set(beats.map(([phase]) => phase.toFixed(2))).size).toBe(beats.length);
    expect(new Set(beats.map(([, rate]) => rate.toFixed(3))).size).toBe(beats.length);
    for (const [phase, rate] of beats) {
      expect(phase).toBeGreaterThanOrEqual(0);
      expect(phase).toBeLessThan(40);
      expect(rate).toBeGreaterThanOrEqual(0.8);
      expect(rate).toBeLessThanOrEqual(1.25);
    }
  });

  it('every vertex of its parts carries it, so the fires can stay merged in one mesh', () => {
    const fire = ofFire(new PlaneGeometry(1, 1), 12.5, 40.5).getAttribute('fire');
    const [phase, rate] = fireBeat(12.5, 40.5);
    expect(fire.count).toBe(4);
    for (let i = 0; i < 4; i++) {
      expect(fire.getX(i)).toBeCloseTo(phase, 4);
      expect(fire.getY(i)).toBeCloseTo(rate, 4);
    }
  });
});
