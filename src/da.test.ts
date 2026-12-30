import { describe, expect, it } from 'vitest';
import { keepDa } from './da';

describe('the trial art direction’s key in the addresses the game writes', () => {
  const play = '?play&p=0&camp=humains&adversaire=z&map=essai-nuit';
  it('follows when the page was opened with it, on or off', () => {
    expect(keepDa(play, '?da=1')).toBe(`${play}&da=1`);
    expect(keepDa(play, '?biome=desert&da=0&map=x')).toBe(`${play}&da=0`);
  });
  it('without it in the page’s address, the address is the same to the letter', () => {
    expect(keepDa(play, '')).toBe(play);
    expect(keepDa(play, '?biome=desert&map=x')).toBe(play);
    expect(keepDa(play, '?da=2')).toBe(play);
    // No page at all (tests, workers).
    expect(keepDa(play)).toBe(play);
  });
});
