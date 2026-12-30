import { afterEach, describe, expect, it, vi } from 'vitest';
import { daAsked, keepDa, setDa } from './da';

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

describe('the Options box of the trial art direction (backlog 743)', () => {
  afterEach(() => vi.unstubAllGlobals());
  const page = (href: string, kept: Record<string, string> = {}) => {
    const at = { href, get search() { return new URL(this.href).search; } };
    vi.stubGlobal('location', at);
    vi.stubGlobal('history', { state: null, replaceState: (_s: unknown, _t: string, url: URL) => void (at.href = url.href) });
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => void (kept[k] = v), removeItem: (k: string) => void delete kept[k] });
    return { at, kept };
  };
  it('off unless ticked, then kept, then off again with nothing left', () => {
    const { at, kept } = page('https://x.test/xcraft/?map=thermes');
    expect(daAsked()).toBe(false);
    setDa(true);
    expect(daAsked()).toBe(true);
    setDa(false);
    expect(daAsked()).toBe(false);
    expect(kept).toEqual({});
    expect(at.href).toBe('https://x.test/xcraft/?map=thermes');
  });
  it('wins over the address the page was opened with, whose other parts stay', () => {
    const on = page('https://x.test/xcraft/?map=thermes&da=1');
    expect(daAsked()).toBe(true);
    setDa(false);
    expect(daAsked()).toBe(false);
    expect(on.at.search).toBe('?map=thermes');
    page('https://x.test/xcraft/?da=0', { 'xcraft.essai.da': '1' });
    expect(daAsked()).toBe(false);
    setDa(true);
    expect(daAsked()).toBe(true);
  });
});
