import { expect, it } from 'vitest';
import type { GameMap } from '../map';
import { FP, TICK_RATE } from '../sim/fixed';
import { type Entity, World } from '../sim/world';
import { balistePrey, EntityRenderer, msToReach } from './units';

const N = 80;
const map: GameMap = { width: N, height: N, level: new Uint8Array(N * N), ramp: new Array(N * N).fill(null), rampStep: new Uint8Array(N * N) };
type Raise = (v: unknown, e: Entity, w: World, dt: number, ready: number, k: number) => void;
const raise = (EntityRenderer.prototype as unknown as { raiseOnWay: Raise }).raiseOnWay;

/** A Baliste and a foe 22 tiles off, a scout's eye on it or not: its glow frame by frame (3 a tick) until its first shot. */
function first(order: 'attack' | 'attackMove' | 'guard' | 'move', { spotted = true, cut = Infinity } = {}) {
  const w = new World(map, 2);
  const b = w.spawn('baliste', 0, 20 * FP, 40 * FP);
  const foe = w.spawn('serf', 1, 42 * FP, 40 * FP);
  const eye = w.spawn('espion', 0, spotted ? 36 * FP : 70 * FP, spotted ? 36 * FP : 5 * FP);
  w.step([]);
  if (order === 'attack') w.step([{ player: 0, kind: 'attack', ids: [b.id], x: foe.x, y: foe.y, target: foe.id }]);
  if (order === 'attackMove') w.setOrder(b, { kind: 'attackMove', x: 60 * FP, y: 40 * FP, target: 0 });
  if (order === 'move') w.setOrder(b, { kind: 'move', x: 60 * FP, y: 40 * FP, arrive: 0 });
  if (order === 'guard') w.setOrder(foe, { kind: 'move', x: 5 * FP, y: 40 * FP, arrive: 0 });
  const ud: { raised?: number; prey?: { tick: number; id: number } } = {};
  const v = { model: { userData: ud }, nearing: undefined as number | undefined };
  const up: number[] = [];
  let shot = -1;
  for (let t = 0; t < 260 && shot < 0; t++) {
    if (up.at(-1)! > cut) w.setOrder(b, { kind: 'move', x: 5 * FP, y: 40 * FP, arrive: 0 });
    if (spotted) [eye.x, eye.y] = [foe.x - 2 * FP, foe.y - 4 * FP];
    w.step([]);
    if (w.shots.some((s) => s.id === b.id)) shot = t;
    else for (let f = 0; f < 3; f++) {
      const p = balistePrey(w, b, ud);
      if (p) expect(w.sees(0, p.foe)).toBe(true);
      v.nearing = p && msToReach(w, b, p.foe, f / 3, p.at);
      raise(v, b, w, 1 / TICK_RATE / 3, 900, 0);
      up.push(ud.raised!);
    }
  }
  const from = up.findIndex((k) => k > 0);
  return { shot, up, lead: from < 0 ? 0 : (up.length - from) / 3 / TICK_RATE, last: up.at(-1)! };
}

it('the Baliste lights up nearly a second before its first laser, whether told to shoot, on an attack-move or on guard (the user 23/12)', () => {
  for (const order of ['attack', 'attackMove', 'guard'] as const) {
    const r = first(order);
    expect(r.shot, order).toBeGreaterThan(20);
    expect(r.last, order).toBeGreaterThan(0.9);
    expect(r.lead, order).toBeGreaterThan(0.7);
    expect(r.lead, order).toBeLessThan(1.2);
    for (let i = 1; i < r.up.length; i++) expect(Math.abs(r.up[i] - r.up[i - 1]), order).toBeLessThan(0.12);
  }
});

it('a foe its side does not see is not told of; on a move it readies nothing; called off, its light goes out', () => {
  const blind = first('attackMove', { spotted: false });
  expect(blind.shot).toBeGreaterThan(20);
  expect(blind.lead).toBeLessThan(0.25);
  expect(Math.max(...first('move').up)).toBe(0);
  const off = first('attack', { cut: 0.5 });
  expect(off.shot).toBe(-1);
  expect(Math.max(...off.up)).toBeGreaterThan(0.5);
  expect(off.last).toBe(0);
});
