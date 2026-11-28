import { describe, expect, it } from 'vitest';
import { ringLook, type RingState } from './units';

/** Runs the ring frame by frame (16 ms) through (picked, hover) steps, each held `ms`. */
function run(steps: [boolean, boolean, number][]) {
  const u: RingState = {};
  let now = 1000;
  const looks: { at: number; halo: number; dial: number }[] = [];
  for (const [picked, hover, ms] of steps)
    for (let t = 0; t < ms; t += 16, now += 16) looks.push({ at: now, ...ringLook(u, picked, hover, 0, now, true) });
  return { u, looks };
}

describe('the selection ring', () => {
  it('selected while hovered: the opening keeps its halo, even when a press clears the hover a moment', () => {
    // Hovered, clicked (selected on the press), the press's jitter clearing the hover, then the hover back.
    const { looks } = run([[false, true, 200], [true, true, 48], [true, false, 64], [true, true, 400]]);
    const sel = looks.slice(Math.round(200 / 16));
    // Its halo fades along the opening's own clock, never cut to 0 in the first 400 ms.
    expect(sel.slice(0, 25).every((l) => l.halo > 0.1)).toBe(true);
  });
  it('hover out and back in after the opening: the dial replays, faint, the halo untouched', () => {
    const { looks } = run([[true, false, 1400], [true, true, 600], [true, false, 1400]]);
    const before = looks[Math.round(1350 / 16)];
    const inside = looks[Math.round(1900 / 16)];
    const after = looks[looks.length - 1];
    expect(before.dial).toBeCloseTo(0, 5);
    expect(inside.dial).toBeGreaterThan(0.2); // held while the mouse stays
    expect(inside.halo).toBe(before.halo);
    expect(after.dial).toBeCloseTo(0, 5); // faded once it left
  });
  it('no replay on the click that selected it', () => {
    const { looks } = run([[false, true, 100], [true, true, 2000]]);
    expect(looks[looks.length - 1].dial).toBeCloseTo(0, 5);
  });
});
