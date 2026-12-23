import { expect, it } from 'vitest';
import type { GameMap } from '../map';
import { FP, TICK_RATE } from '../sim/fixed';
import { type Entity, World } from '../sim/world';
import { EntityRenderer, msToReach } from './units';

const N = 60;
const map: GameMap = { width: N, height: N, level: new Uint8Array(N * N), ramp: new Array(N * N).fill(null), rampStep: new Uint8Array(N * N) };
type Raise = (v: unknown, e: Entity, w: World, dt: number, ready: number, k: number) => { k: number };
const raise = (EntityRenderer.prototype as unknown as { raiseOnWay: Raise }).raiseOnWay;

/** A Minotaure sent at a foe `far` tiles off: how high its arm is, tick by tick (3 frames each), until its first blow. */
function walkUp(each: (w: World, m: Entity, foe: Entity, tick: number) => void = () => {}, { type = 'serf', far = 8, sees = true, ticks = 200 } = {}) {
  const w = new World(map, 2);
  const m = w.spawn('minotaure', 0, 20 * FP, 30 * FP);
  const foe = w.spawn(type, 1, (20 + far) * FP, 30 * FP);
  w.step([{ player: 0, kind: 'attack', ids: [m.id], x: foe.x, y: foe.y, target: foe.id }, { player: 1, kind: 'hold', ids: [foe.id] }]);
  const v = { model: { userData: {} }, nearing: undefined as number | undefined };
  const up: number[] = [];
  let jump = 0;
  let blow = -1;
  for (let t = 0; t < ticks && blow < 0; t++) {
    each(w, m, foe, t);
    w.step([]);
    if (w.shots.some((s) => s.id === m.id)) blow = t;
    else for (let f = 0; f < 3; f++) {
      const o = m.order;
      const on = (o?.kind === 'attack' || o?.kind === 'attackMove') && o.target === foe.id && foe.hp > 0;
      v.nearing = on && sees ? msToReach(w, m, foe, f / 3) : undefined;
      const k = -raise(v, m, w, 1 / TICK_RATE / 3, 500, 0).k;
      jump = Math.max(jump, Math.abs(k - (up.at(-1) ?? 0)));
      up.push(k);
    }
  }
  return { up, blow, jump, top: Math.max(...up), last: up.at(-1)! };
}

it('the Minotaure walks up with its axe down, and has it raised as its first blow lands', () => {
  for (const type of ['serf', 'grenier']) {
    const r = walkUp(undefined, { type });
    expect(r.blow).toBeGreaterThan(20);
    expect(r.last).toBeGreaterThan(0.95);
    const from = r.up.findIndex((k) => k > 0);
    expect((r.up.length - from) / 3 / TICK_RATE).toBeCloseTo(0.5, 0);
    expect(r.up.slice(from).every((k, i, a) => !i || k >= a[i - 1])).toBe(true); // no wavering on the way up
    expect(r.jump).toBeLessThan(0.15);
  }
});

const near = (w: World, m: Entity, foe: Entity) => w['gap'](m, foe) < 1.1 * FP;
it('its foe dead, or another order: the axe comes back down without a jump, no blow struck', () => {
  let cut = false;
  const dead = walkUp((w, m, foe) => void (near(w, m, foe) && (foe.hp = 0)), { ticks: 120 });
  const off = walkUp((w, m, foe) => {
    if (cut || !near(w, m, foe)) return;
    cut = true;
    w.step([{ player: 0, kind: 'move', ids: [m.id], x: 10 * FP, y: 30 * FP }]);
  }, { ticks: 120 });
  for (const r of [dead, off]) {
    expect(r.blow).toBe(-1);
    expect(r.top).toBeGreaterThan(0.3);
    expect(r.last).toBe(0);
    expect(r.jump).toBeLessThan(0.15);
  }
});

it('behind a foe just out of its reach that runs as fast, or held up on the way, the axe is not kept raised', () => {
  // Kept a third of a tile out of reach, a little nearer each tick: closing, never there.
  const chase = walkUp((w, m, foe, t) => {
    if (!near(w, m, foe)) return;
    foe.x = m.x + m.radius + foe.radius + Math.round((1.2 - t * 0.0005) * FP);
  }, { ticks: 160 });
  expect(chase.top).toBeGreaterThan(0.3);
  expect(chase.blow).toBe(-1);
  expect(chase.last).toBe(0);
  let stuck: [number, number] | undefined;
  const held = walkUp((w, m, foe) => {
    if (stuck || near(w, m, foe)) [m.x, m.y] = stuck ??= [m.x, m.y];
  }, { ticks: 160 });
  expect(held.top).toBeGreaterThan(0.3);
  expect(held.last).toBeLessThan(0.05);
});

it('a foe its owner sees but this player does not gives nothing away', () => {
  expect(walkUp(undefined, { sees: false }).top).toBe(0);
});
