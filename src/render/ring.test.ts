import { describe, expect, it } from 'vitest';
import { ringLook, type RingState } from './units';

/** Runs the ring frame by frame (16 ms) through (picked, hover) steps, each held `ms`. */
function run(steps: [boolean, boolean, number][]) {
  const u: RingState = {};
  let now = 1000;
  const looks: { at: number; halo: number; dial: number; crown: number }[] = [];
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
  it('the dial stays once the opening is over, fainter', () => {
    const { looks } = run([[true, false, 3000]]);
    expect(looks[2].dial).toBeGreaterThan(looks[looks.length - 1].dial);
    expect(looks[looks.length - 1].dial).toBeGreaterThan(0.1);
  });
  it('hover out and back in after the opening: the crowns light, held while it stays, the rest untouched', () => {
    const { looks } = run([[true, false, 1400], [true, true, 600], [true, false, 1400]]);
    const before = looks[Math.round(1350 / 16)];
    const inside = looks[Math.round(1900 / 16)];
    const after = looks[looks.length - 1];
    expect(before.crown).toBeCloseTo(0, 5);
    expect(inside.crown).toBeCloseTo(1, 5); // held while the mouse stays
    // It came in over about 200 ms, not at once.
    const entering = looks.filter((l) => l.at - looks[0].at >= 1400 && l.at - looks[0].at < 1600).map((l) => l.crown);
    expect(entering[0]).toBeLessThan(0.15);
    expect(entering.every((c, i) => i === 0 || c >= entering[i - 1])).toBe(true);
    expect(entering[Math.round(100 / 16)]).toBeGreaterThan(0.3);
    expect(entering[Math.round(100 / 16)]).toBeLessThan(0.7);
    expect(inside.halo).toBe(before.halo);
    expect(inside.dial).toBe(before.dial);
    expect(after.crown).toBeCloseTo(0, 5); // gone once it left
  });
  it('the mouse kept on the one just clicked: no crowns during the opening, fading in once it is over', () => {
    const { looks } = run([[false, true, 100], [true, true, 2000]]);
    const sel = looks.slice(Math.round(100 / 16));
    const at = (ms: number) => sel[Math.round(ms / 16)].crown;
    expect(sel.filter((l) => l.at - sel[0].at < 1200).every((l) => l.crown === 0)).toBe(true);
    expect(at(1216)).toBeGreaterThan(0);
    expect(at(1216)).toBeLessThan(0.2); // no pop at the opening's end
    expect(at(1312)).toBeGreaterThan(0.3);
    expect(at(1312)).toBeLessThan(0.7);
    expect(sel.filter((l) => l.at - sel[0].at >= 1424).every((l) => l.crown === 1)).toBe(true);
  });
  it('a press jittering during the click: the opening runs on, the crowns light once it is over', () => {
    const { looks } = run([[false, true, 200], [true, true, 48], [true, false, 32], [true, true, 16], [true, false, 16], [true, true, 2000]]);
    const sel = looks.slice(Math.round(200 / 16));
    // The halo follows the opening's own clock: the jitter neither restarts nor cuts it.
    const still = run([[false, true, 200], [true, true, 2112]]).looks.slice(Math.round(200 / 16));
    expect(sel.map((l) => [l.halo, l.dial])).toEqual(still.map((l) => [l.halo, l.dial]));
    expect(sel.filter((l) => l.at - sel[0].at < 1200).every((l) => l.crown === 0)).toBe(true);
    expect(looks[looks.length - 1].crown).toBe(1);
  });
});
