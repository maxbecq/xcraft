import { afterEach, describe, expect, it, vi } from 'vitest';
import type { WebGLRenderer } from 'three';
import { PerfHud } from './perf';

afterEach(() => vi.unstubAllGlobals());

/** A page with a loading screen, and what the browser kept of the debug option. */
function page(stored: string | null, search = '', rec: string | null = null) {
  const line = { className: '', textContent: '' };
  const readout = { remove: () => {}, getBoundingClientRect: vi.fn(), style: {} };
  const querySelectorAll = vi.fn();
  let added = false;
  const box = { querySelector: () => (added ? line : null), appendChild: (el: typeof line) => ((added = true), Object.assign(line, el)) };
  const store = new Map<string, string>(stored === null ? [] : [['xcraft.debug', stored]]);
  if (rec !== null) store.set('xcraft.perfrec', rec);
  vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
  vi.stubGlobal('location', { search });
  vi.stubGlobal('document', { createElement: () => ({ ...readout }), body: { appendChild: <T,>(el: T) => el }, getElementById: (id: string) => (id === 'loading' ? box : null), querySelectorAll });
  const hud = new PerfHud({ info: { autoReset: true, render: { calls: 0, triangles: 0 }, reset: () => {} } } as unknown as WebGLRenderer);
  return { hud, line, store, readout, querySelectorAll, shown: () => added };
}

describe('the debug mode (the user, 06/12: one option, the readout and what is loading)', () => {
  it('off: nothing is said under the loading bar', () => {
    const p = page(null);
    p.hud.loading('Modèle 1/80 : sphinx');
    expect(p.shown()).toBe(false);
    expect(p.hud.field()).not.toContain(' checked');
  });

  it("a player who had the performance readout on keeps it, as the debug mode: the loading's steps are named", () => {
    const p = page('1');
    expect(p.hud.field()).toContain('data-k="debug" checked');
    p.hud.loading('Modèle 1/80 : sphinx');
    expect(p.line).toMatchObject({ className: 'debug', textContent: 'Modèle 1/80 : sphinx' });
    p.hud.loading('Décor (desert) : chargé');
    expect(p.line.textContent).toBe('Décor (desert) : chargé');
  });

  it('turned on from the Options box or by ?debug, and kept under the same key', () => {
    const p = page('0');
    p.hud.toggle(true);
    expect(p.store.get('xcraft.debug')).toBe('1');
    p.hud.loading('Premières images');
    expect(p.line.textContent).toBe('Premières images');
    const q = page(null, '?debug');
    q.hud.loading('Premières images');
    expect(q.shown()).toBe(true);
  });

  it('one box (the user, 06/12): who had the measures\' own box ticked has the debug mode, its old key gone', () => {
    const p = page('0', '', '1');
    expect(p.hud.on).toBe(true);
    expect(p.store.get('xcraft.debug')).toBe('1');
    expect(p.store.has('xcraft.perfrec')).toBe(false);
    expect(p.hud.field()).not.toContain('perfrec');
    const q = page(null, '', '0'); // never ticked: off, as before
    expect(q.hud.on).toBe(false);
    expect(q.store.has('xcraft.perfrec')).toBe(false);
  });
});

describe('performance readout placement', () => {
  const rect = (left: number, top: number, width: number, height: number) => ({
    left, top, width, height, right: left + width, bottom: top + height,
  });

  it.each([
    { layout: 'desktop', viewport: 1440, safe: [0, 0, 0], width: 360,
      controls: [rect(0, 0, 185, 43), rect(620, 8, 200, 80), rect(1080, 0, 360, 43)], left: '189px', top: '4px' },
    { layout: 'portrait with left-handed controls', viewport: 390, safe: [0, 0, 47], width: 285,
      controls: [rect(6, 0, 378, 80), rect(8, 84, 55, 460)], left: '67px', top: '37px' },
    { layout: 'landscape with a cutout', viewport: 780, safe: [44, 44, 0], width: 360,
      controls: [rect(20, 0, 740, 38), rect(675, 48, 46, 210)], left: '8px', top: '42px' },
    { layout: 'portrait with portraits below the resources', viewport: 390, safe: [0, 0, 0], width: 285,
      controls: [rect(0, 0, 390, 40), rect(80, 57, 230, 64), rect(330, 48, 50, 460)], left: '8px', top: '125px' },
  ])('finds the highest clear position on $layout', ({ viewport, safe, width, controls, left, top }) => {
    const { hud, readout, querySelectorAll } = page('1');
    const [safeLeft, safeRight, safeTop] = safe;
    vi.stubGlobal('innerWidth', viewport);
    vi.stubGlobal('getComputedStyle', () => ({ marginLeft: `${safeLeft}px`, marginRight: `${safeRight}px`, marginTop: `${safeTop}px` }));
    let now = 280;
    vi.stubGlobal('performance', { now: () => (now += 16) });
    readout.getBoundingClientRect.mockReturnValue(rect(0, 0, width, 32));
    querySelectorAll.mockReturnValue(controls.map((bounds) => ({ getBoundingClientRect: () => bounds })));
    hud.frame(1);
    hud.frame(2);
    hud.frame(3);
    expect(readout.style).toEqual({ left, top });
  });
});

describe('the file just loaded, said on a second line in debug mode (the user, 07/12)', () => {
  it('names it by its path in the game, without the address nor the query', async () => {
    const { fileName } = await import('./perf');
    expect(fileName('https://ex.org/xcraft/models/sphinx-meshy.glb')).toBe('models/sphinx-meshy.glb');
    expect(fileName('http://localhost:5173/xcraft/hd/marbre-isdaris.ktx2?v=ab12')).toBe('hd/marbre-isdaris.ktx2');
    expect(fileName('http://localhost:5173/xcraft/assets/main-1a2b.js')).toBe('assets/main-1a2b.js');
    expect(fileName('http://localhost:5173/xcraft/sw.json')).toBe('sw.json');
    expect(fileName('blob:http://localhost:5173/58e9')).toBe('blob (décodé en mémoire)');
  });
});
