import { describe, expect, it } from 'vitest';
import { GUARDED, strayTap } from './tapguard';

/** A stand-in element: a button or not, inside an end screen or not (no DOM in these tests). */
const el = (button: boolean, guarded: boolean): Element => {
  const self = {
    closest: (s: string) => (s === GUARDED ? (guarded ? self : null) : s === 'button, [data-p]' ? (button ? self : null) : null),
  };
  return self as unknown as Element;
};

describe('strayTap', () => {
  const quit = el(true, true);
  const replay = el(true, true);
  const map = el(false, false);
  const hudButton = el(true, false);
  it('lets a click on the button pressed through', () => {
    expect(strayTap(quit, quit)).toBe(false);
  });
  it('stops a click that slid onto another button of the end screens', () => {
    expect(strayTap(quit, replay)).toBe(true);
    expect(strayTap(map, replay)).toBe(true);
    expect(strayTap(null, replay)).toBe(true);
  });
  it('leaves the rest of the page alone', () => {
    expect(strayTap(quit, hudButton)).toBe(false);
    expect(strayTap(quit, map)).toBe(false);
    expect(strayTap(quit, null)).toBe(false);
  });
});
