import { afterEach, expect, it, vi } from 'vitest';
import type { WebGLRenderer } from 'three';
import { PerfRecorder } from './perfrec';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("keeps a late frame's own simulation steps and events, taken when it ended", () => {
  vi.stubGlobal('location', { search: '?perf=rec' });
  vi.stubGlobal('document', { addEventListener: () => {} });
  vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 });
  vi.stubGlobal('devicePixelRatio', 1);
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const gl = { getExtension: () => null, getParameter: () => 'test', RENDERER: 0 };
  const renderer = { info: { programs: [], memory: { textures: 0, geometries: 0 }, render: { calls: 12, triangles: 3400 }, reset: () => {} }, getContext: () => gl, domElement: { width: 1, height: 1 } } as unknown as WebGLRenderer;
  const rec = new PerfRecorder(renderer, {});
  expect(rec.on).toBe(true);
  // Frame 1 ran two simulation steps with a building done, then the game cleared its counts.
  const happened: Record<string, number> = { done: 1 };
  rec.begin();
  now = 1010;
  rec.end('0,0,17', { tick: 40, ticks: 2, events: { ...happened } }, () => 7);
  delete happened.done;
  // Frame 2 starts 120 ms after frame 1: frame 1 was a spike.
  now = 1120;
  rec.begin();
  const [spike] = JSON.parse(rec.report()).worst;
  expect(spike.ctx).toEqual({ tick: 40, ticks: 2, events: { done: 1 }, units: 7, moving: true });
  // With its draw calls and triangles; and the report counts the steps timed.
  expect([spike.calls, spike.triangles]).toEqual([12, 3400]);
  expect(JSON.parse(rec.report()).simTicks).toBe(2);
});

it('measures nothing more once the game is over: the frames behind the end banner are not in the file', () => {
  vi.stubGlobal('location', { search: '?perf=rec' });
  vi.stubGlobal('document', { addEventListener: () => {} });
  vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 });
  vi.stubGlobal('devicePixelRatio', 1);
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const gl = { getExtension: () => null, getParameter: () => 'test', RENDERER: 0 };
  const renderer = { info: { programs: [], memory: { textures: 0, geometries: 0 }, render: { calls: 12, triangles: 3400 }, reset: () => {} }, getContext: () => gl, domElement: { width: 1, height: 1 } } as unknown as WebGLRenderer;
  const rec = new PerfRecorder(renderer, {});
  const frame = (ticks: number) => {
    rec.begin();
    now += 10;
    rec.end('0,0,17', { tick: 40, ticks, events: {} }, () => 0);
    now += 6;
  };
  frame(1);
  frame(1); // the winning frame
  rec.close();
  const atEnd = rec.report();
  now += 5000; // the player reads the banner
  frame(1);
  frame(1);
  expect(JSON.parse(rec.report())).toEqual(JSON.parse(atEnd));
});

it('records with the debug mode on, its one box (the user, 06/12), and from the tick of the box mid-game', () => {
  vi.stubGlobal('location', { search: '' });
  vi.stubGlobal('document', { addEventListener: () => {} });
  let now = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  const renderer = { info: { programs: [], memory: { textures: 0, geometries: 0 }, render: { calls: 0, triangles: 0 }, reset: () => {} } } as unknown as WebGLRenderer;
  expect(new PerfRecorder(renderer, {}).on).toBe(false);
  expect(new PerfRecorder(renderer, {}, true).on).toBe(true);
  const late = new PerfRecorder(renderer, {});
  now = 61_000; // a minute in, the box is ticked
  late.toggle(true);
  expect(late.on).toBe(true);
  now = 71_000;
  vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 });
  vi.stubGlobal('devicePixelRatio', 1);
  Object.assign(renderer, { getContext: () => ({ getExtension: () => null, getParameter: () => 'test', RENDERER: 0 }), domElement: { width: 1, height: 1 } });
  expect(JSON.parse(late.report()).seconds).toBe(10);
});

it('measures kept by a game the browser killed are found at the next start, and not those of a page left the usual way', async () => {
  const { keepMeasures, dropMeasures, rescuedMeasures, forgetRescued } = await import('./perfrec');
  const data = new Map<string, string>();
  const store = { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), removeItem: (k: string) => void data.delete(k) };
  expect(rescuedMeasures(store)).toBeNull();
  // Left the usual way: nothing to rescue.
  keepMeasures('{"a":1}', store);
  dropMeasures(store);
  expect(rescuedMeasures(store)).toBeNull();
  // Killed: found, and still there after the next game has kept its own (put aside), until saved or refused.
  keepMeasures('{"a":2}', store);
  expect(rescuedMeasures(store)).toBe('{"a":2}');
  keepMeasures('{"a":3}', store);
  dropMeasures(store);
  expect(rescuedMeasures(store)).toBe('{"a":2}');
  forgetRescued(store);
  expect(rescuedMeasures(store)).toBeNull();
  // Storage full or blocked: no throw.
  expect(keepMeasures('x', { setItem: () => { throw new Error('full'); } })).toBe(false);
});

it('tells whether the trial art direction was on (backlog 765)', async () => {
  const renderer = { info: { programs: [], memory: { textures: 0, geometries: 0 }, render: { calls: 0, triangles: 0 } }, getContext: () => ({ getExtension: () => null, getParameter: () => 'test', RENDERER: 0 }), domElement: { width: 1, height: 1 } } as unknown as WebGLRenderer;
  vi.stubGlobal('window', { innerWidth: 800, innerHeight: 600 });
  vi.stubGlobal('devicePixelRatio', 1);
  for (const on of [true, false]) {
    vi.resetModules();
    vi.stubGlobal('location', { search: on ? '?da=1' : '?da=0' });
    const { PerfRecorder: Recorder } = await import('./perfrec');
    expect(JSON.parse(new Recorder(renderer, {}).report()).da).toBe(on);
  }
});
