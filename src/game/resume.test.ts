import { describe, expect, it } from 'vitest';
import { RESUME_MAX_AGE_MS, sameAsKept, takeResume, UNCHECKED, type Resume } from './resume';

const kept: Resume = { at: '?camp=humains', version: '0.9.1', rules: 25, seed: 7, tick: 600, mine: [[3, []]], fp: 1, cam: [0, 0], saved: 1000 };
const raw = JSON.stringify(kept);

describe('takeResume', () => {
  it('takes up a match reloaded at the same address, version and simulation rules', () => {
    expect(takeResume(raw, '?camp=humains', '0.9.1', kept.rules, 'reload', 2000)).toEqual(kept);
    expect(takeResume(raw, '?camp=humains', '0.9.1', kept.rules, 'back_forward', 2000)).not.toBeNull();
  });
  it('never on a match launched from the menu, another match, another version, or an old one', () => {
    expect(takeResume(raw, '?camp=humains', '0.9.1', kept.rules, 'navigate', 2000)).toBeNull();
    expect(takeResume(raw, '?camp=z', '0.9.1', kept.rules, 'reload', 2000)).toBeNull();
    expect(takeResume(raw, '?camp=humains', '0.9.2', kept.rules, 'reload', 2000)).toBeNull();
    expect(takeResume(raw, '?camp=humains', '0.9.1', kept.rules, 'reload', 1000 + RESUME_MAX_AGE_MS)).toBeNull();
    expect(takeResume('{', '?camp=humains', '0.9.1', kept.rules, 'reload', 2000)).toBeNull();
    expect(takeResume(null, '?camp=humains', '0.9.1', kept.rules, 'reload', 2000)).toBeNull();
  });
  it.each([22, undefined])('rejects saves with rules %s even at the same version', (rules) => {
    expect(takeResume(JSON.stringify({ ...kept, rules }), kept.at, kept.version, kept.rules, 'reload', 2000)).toBeNull();
  });
});

describe('sameAsKept', () => {
  it('checks the print when the save took it, and does not take one for a save without it', () => {
    let taken = 0;
    const print = (v: number) => () => (taken++, v);
    expect(sameAsKept(kept, 600, print(1))).toBe(true);
    expect(sameAsKept(kept, 600, print(2))).toBe(false);
    expect(sameAsKept(kept, 599, print(1))).toBe(false);
    taken = 0;
    expect(sameAsKept({ ...kept, fp: UNCHECKED }, 600, print(2))).toBe(true);
    expect(sameAsKept({ ...kept, fp: UNCHECKED }, 599, print(2))).toBe(false);
    expect(taken).toBe(0);
    // a kept save without the print goes through JSON as it is
    expect(takeResume(JSON.stringify({ ...kept, fp: UNCHECKED }), kept.at, kept.version, kept.rules, 'reload', 2000)?.fp).toBe(UNCHECKED);
  });
});
