import { describe, expect, it } from 'vitest';
import { RESUME_MAX_AGE_MS, takeResume, type Resume } from './resume';

const kept: Resume = { at: '?camp=humains', version: '0.9.1', seed: 7, tick: 600, mine: [[3, []]], fp: 1, cam: [0, 0], saved: 1000 };
const raw = JSON.stringify(kept);

describe('takeResume', () => {
  it('takes up the match on a page loaded again at the same address and version', () => {
    expect(takeResume(raw, '?camp=humains', '0.9.1', 'reload', 2000)?.tick).toBe(600);
    expect(takeResume(raw, '?camp=humains', '0.9.1', 'back_forward', 2000)).not.toBeNull();
  });
  it('never on a match launched from the menu, another match, another version, or an old one', () => {
    expect(takeResume(raw, '?camp=humains', '0.9.1', 'navigate', 2000)).toBeNull();
    expect(takeResume(raw, '?camp=z', '0.9.1', 'reload', 2000)).toBeNull();
    expect(takeResume(raw, '?camp=humains', '0.9.2', 'reload', 2000)).toBeNull();
    expect(takeResume(raw, '?camp=humains', '0.9.1', 'reload', 1000 + RESUME_MAX_AGE_MS)).toBeNull();
    expect(takeResume('{', '?camp=humains', '0.9.1', 'reload', 2000)).toBeNull();
    expect(takeResume(null, '?camp=humains', '0.9.1', 'reload', 2000)).toBeNull();
  });
});
