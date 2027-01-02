import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const broken = vi.hoisted(() => ({ made: 0 }));
// three's own constructor on a lost context: getShaderPrecisionFormat gives null (the iPhone's trace of 02/01).
vi.mock('three', () => ({
  WebGLRenderer: class {
    constructor({ canvas }: { canvas: { getContext: (k: string) => { isContextLost: () => boolean } } }) {
      broken.made++;
      if (canvas.getContext('webgl2').isContextLost()) throw new TypeError('null precision');
    }
  },
}));

import { openRenderer } from './context';
import { leave, page } from '../game/leave';

type Born = 'lost' | 'null' | 'alive';
let canvases: number, reloads: number, said: string[], kept: Map<string, string>;
/** A page whose canvases' contexts are born as `born` says, the last one for every canvas after. */
function pageOf(born: Born[]): void {
  canvases = 0;
  said = [];
  vi.stubGlobal('document', {
    createElement: (tag: string) => {
      if (tag !== 'canvas') return { style: {} };
      const b = born[Math.min(canvases++, born.length - 1)];
      const gl = b === 'null' ? null : { isContextLost: () => b === 'lost' };
      return { style: {}, getContext: () => gl };
    },
    body: { appendChild: (d: { innerHTML: string }) => said.push(d.innerHTML) },
  });
}
async function open(): Promise<boolean> {
  let got = false;
  void openRenderer({ antialias: true }).then(() => (got = true));
  await vi.advanceTimersByTimeAsync(10_000);
  return got;
}
beforeEach(() => {
  vi.useFakeTimers();
  broken.made = reloads = 0;
  kept = new Map();
  vi.stubGlobal('location', { reload: () => reloads++ });
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => kept.set(k, v), removeItem: (k: string) => kept.delete(k) });
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('a context alive at once: one canvas, nothing else', async () => {
  pageOf(['alive']);
  expect(await open()).toBe(true);
  expect([canvases, reloads, said.length]).toEqual([1, 0, 0]);
});

it('born lost, then null, then alive: a new canvas each time, the game starts, and the page may reload another day', async () => {
  kept.set('xcraft.contexte', '1');
  pageOf(['lost', 'null', 'alive']);
  expect(await open()).toBe(true);
  expect([canvases, broken.made, reloads, said.length, kept.size]).toEqual([3, 1, 0, 0, 0]);
});

it('never alive: the page is loaded again once, then the player is told, without a trace', async () => {
  pageOf(['lost']);
  expect(await open()).toBe(false);
  expect([reloads, said.length]).toEqual([1, 0]);
  pageOf(['lost']); // the page loaded again
  expect(await open()).toBe(false);
  expect([reloads, said.length]).toEqual([1, 1]);
  expect(said[0]).toMatch('Recharger');
});

it('storage blocked: no reload of its own, which could go on for ever', async () => {
  vi.stubGlobal('sessionStorage', { getItem: () => { throw new Error('blocked'); } });
  pageOf(['lost']);
  await open();
  expect([reloads, said.length]).toEqual([0, 1]);
});

it('the game leaving: the scene is given back before the browser is asked', () => {
  const order: string[] = [];
  page.release = () => void order.push('released');
  leave(() => order.push('gone'));
  expect([page.leaving, ...order]).toEqual([true, 'released', 'gone']);
});
