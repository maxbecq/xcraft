import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { reading } from './kept';
import { type Choice, MAX_PROGRAMS, QUIET_MS, warmInMenu } from './menuwarm';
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
/** A LateWarm whose every type takes three steps, a graphics chip done at once unless `held`, a camp of three types. */
function set(plans: Choice[], fails = '', held = 0) {
  const seen: string[] = [];
  const chip = { held: false };
  let left = 0;
  const late = { steps: 0, step: () => (late.steps++, left-- > 0) };
  const gl = { fenceSync: () => ({}), flush: () => {}, deleteSync: () => {}, isContextLost: () => false, getExtension: () => null, getProgramParameter: () => true, getSyncParameter: () => (chip.held ? 0 : 1), SIGNALED: 1 } as unknown as WebGL2RenderingContext;
  const loaded: string[] = [];
  const drop = vi.fn();
  void warmInMenu({
    gl,
    plans: () => plans,
    items: (c) => [...c.camps.flatMap((f, i) => [1, 2].map((n): [string, number] => [f + n, i])), SPELLS, ...c.camps.map((f, i): [string, number] => [`${f}0`, i])],
    late: (c) => ({ step: late.step, first: ([item]) => void (seen.push((item === SPELLS ? `sorts ${c.camps}` : item[0]) + (c.haze ? '~' : '')), (left = 3)) }),
    load: async (t) => {
      loaded.push(t);
      if (t === fails) throw new Error('404');
    },
    drop,
    held: () => held + seen.length,
  });
  return { seen, chip, late, loaded, drop };
}

test('each type of the choice in turn, the last camps played after, nothing twice', async () => {
  const { seen, loaded, drop } = set([{ camps: ['z'], haze: false }, { camps: ['z', 'dieux'], haze: false }]);
  await run(200);
  expect(seen).toEqual(['z1', 'z2', 'sorts z', 'z0', 'dieux1', 'dieux2', 'sorts z,dieux', 'dieux0']);
  expect(loaded).toEqual(['z1', 'z2', 'z0', 'dieux1', 'dieux2', 'dieux0']);
  expect(drop).toHaveBeenCalledTimes(8);
});

test('a new choice goes first from the next type on, and coming back to the first one takes up where it stood', async () => {
  const plans: Choice[] = [{ camps: ['z'], haze: false }];
  const { seen } = set(plans);
  await run(3); // z1 under way
  plans.unshift({ camps: ['humains'], haze: false });
  await run(100);
  expect(seen).toEqual(['z1', 'humains1', 'humains2', 'sorts humains', 'humains0', 'z2', 'sorts z', 'z0']);
});

test('a map with a haze of its own has its programs made, not the others’', async () => {
  const plans: Choice[] = [{ camps: ['z'], haze: true }];
  const { seen } = set(plans);
  await run(100);
  expect(seen).toEqual(['z1~', 'z2~', 'sorts z~', 'z0~']);
  plans[0] = { camps: ['z'], haze: false };
  await new Promise((r) => setTimeout(r, 600)); // it looks at the choice again twice a second once all is made
  await run(100);
  expect(seen.slice(4)).toEqual(['z1', 'z2', 'sorts z', 'z0']);
});

test('stands still while the player acts, and goes on once the menu is left alone', async () => {
  const { late } = set([{ camps: ['z'], haze: false }]);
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
  const { chip, late } = set([{ camps: ['z'], haze: false }]);
  chip.held = true;
  await run(30);
  expect(late.steps).toBe(1);
  chip.held = false;
  await run(30);
  expect(late.steps).toBeGreaterThan(1);
});

test('a model that fails to load holds nothing up', async () => {
  const { seen } = set([{ camps: ['z'], haze: false }], 'z1');
  await run(40);
  expect(seen).toContain('z2');
});

test('it stops for good once it holds as many programs as it may', async () => {
  const { seen } = set([{ camps: ['z', 'dieux'], haze: false }], '', MAX_PROGRAMS - 2);
  await run(200);
  expect(seen).toEqual(['z1', 'z2']);
});

test('a canvas is read once the graphics chip is done, and before the next step', async () => {
  const { chip, late } = set([{ camps: ['z'], haze: false }]);
  await run(3);
  let read = 0;
  chip.held = true;
  void reading.turn().then(() => (read = late.steps));
  const before = late.steps;
  await run(10);
  expect([read, late.steps]).toEqual([0, before]);
  chip.held = false;
  await run(10);
  expect(read).toBe(before);
  expect(late.steps).toBeGreaterThan(before);
});
