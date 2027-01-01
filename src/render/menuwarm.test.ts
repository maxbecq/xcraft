import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { QUIET_MS, warmInMenu } from './menuwarm';
import { SPELLS } from './prewarm';

let frames: (() => void)[] = [];
let heard: Record<string, () => void> = {};
let clock = 0;
beforeEach(() => {
  [frames, heard, clock] = [[], {}, 1e6];
  vi.stubGlobal('requestAnimationFrame', (f: () => void) => frames.push(f));
  vi.stubGlobal('window', { addEventListener: (k: string, f: () => void) => (heard[k] = f) });
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
/** `n` frames of 16 ms, the promises settled between them. */
async function run(n: number): Promise<void> {
  for (let i = 0; i < n; i++) {
    clock += 16;
    for (const f of frames.splice(0)) f();
    for (let k = 0; k < 20; k++) await Promise.resolve();
  }
}
/** A LateWarm whose every type takes three steps, and a graphics chip done at once unless `held`. */
function set() {
  const seen: string[] = [];
  const chip = { held: false };
  let left = 0;
  const late = { steps: 0, first: ([item]: [string, number][]) => void (seen.push(item === SPELLS ? 'sorts' : item[0]), (left = 3)), step: () => (late.steps++, left-- > 0) };
  const gl = { fenceSync: () => ({}), flush: () => {}, deleteSync: () => {}, isContextLost: () => false, getSyncParameter: () => (chip.held ? 0 : 1), SIGNALED: 1 } as unknown as WebGL2RenderingContext;
  return { seen, chip, late, gl };
}

test('each type in turn, the spells before what stands on the map from the start', async () => {
  const { seen, late, gl } = set();
  const loaded: string[] = [];
  void warmInMenu(late, gl, [['serf', 0], ['caserne', 0], ['metallurgie', 0]], new Set(['serf']), async (t) => loaded.push(t));
  await run(60);
  expect(seen).toEqual(['caserne', 'metallurgie', 'sorts', 'serf']);
  expect(loaded).toEqual(['caserne', 'metallurgie', 'serf']);
});

test('stands still while the player acts, and goes on once the menu is left alone', async () => {
  const { late, gl } = set();
  void warmInMenu(late, gl, [['caserne', 0], ['metallurgie', 0]], new Set(), async () => {});
  await run(3);
  const at = late.steps;
  expect(at).toBeGreaterThan(0);
  heard.pointermove();
  await run(Math.floor(QUIET_MS / 16) - 1);
  expect(late.steps).toBe(at);
  await run(5);
  expect(late.steps).toBeGreaterThan(at);
});

test('never a step while the graphics chip is at the last one', async () => {
  const { chip, late, gl } = set();
  void warmInMenu(late, gl, [['caserne', 0]], new Set(), async () => {});
  chip.held = true;
  await run(30);
  expect(late.steps).toBe(1);
  chip.held = false;
  await run(30);
  expect(late.steps).toBeGreaterThan(1);
});

test('a model that fails to load holds nothing up', async () => {
  const { seen, late, gl } = set();
  void warmInMenu(late, gl, [['caserne', 0], ['metallurgie', 0]], new Set(), (t) => (t === 'caserne' ? Promise.reject(new Error('404')) : Promise.resolve()));
  await run(40);
  expect(seen).toContain('metallurgie');
});
