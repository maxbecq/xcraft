import { Group, Scene } from 'three';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GameMap } from '../map';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { World } from '../sim/world';
import { Effects, FACE_TO } from './effects';
import { AIM_UNDER, EntityRenderer, type Aim } from './units';

const map: GameMap = { width: 8, height: 8, level: new Uint8Array(64), ramp: new Array(64).fill(null), rampStep: new Uint8Array(64) };
beforeEach(() => void vi.spyOn(performance, 'now').mockReturnValue(1000));
afterEach(() => (vi.restoreAllMocks(), vi.unstubAllGlobals(), FACE_TO.clear()));

/** How long the shot of a unit facing +z waits, its foe `dx`, `dy` tiles off. */
function wait(dx: number, dy: number, aimed?: Aim, moving = false): number {
  const ctx = new Proxy({}, { get: (o: Record<string, unknown>, k: string) => (o[k] ??= () => ctx) });
  vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => ctx }) });
  const e = { id: 7, x: 4 * FP, y: 4 * FP, px: moving ? 3 * FP : 4 * FP, py: 4 * FP, order: null, def: { kind: 'unit' } };
  const [model, body, o] = [new Group(), new Group(), new Group()];
  model.position.set(4, 0, 4);
  model.add(body.add(o));
  o.position.set(0, 3, 0.4);
  o.userData = { aimed, yawMost: aimed?.yaw };
  const units = new EntityRenderer(new Scene(), map) as unknown as { views: Map<number, unknown>; aimShots(w: World): void; gunYaw(): number };
  units.gunYaw = () => 0;
  units.views.set(7, { type: 'quadripode', model, weapon: { name: 'zw_laser', o } });
  FACE_TO.clear();
  units.aimShots({ tick: 1, entities: new Map([[7, e]]), shots: [{ x1: e.x, y1: e.y, x2: e.x + dx * FP, y2: e.y + dy * FP, kind: 'ranged', id: 7 }] } as unknown as World);
  return (FACE_TO.get(7)?.fires ?? 1) - 1;
}

const NOSE: Aim = { yaw: 0.9, down: 0.7, up: 0.7 };
it('a nose gun waits for its body to come round to what is behind it, no longer than that (486)', () => {
  expect(wait(0, 3, NOSE)).toBe(0);
  expect(wait(1, 3, NOSE)).toBe(0);
  expect(wait(0, -3, NOSE)).toBeCloseTo((Math.PI - 0.9) / 9, 3);
  expect(wait(0, -4, AIM_UNDER)).toBeGreaterThan(0);
});

it('nothing waits on a turret, right over its foe, nor for one that mends as it walks', () => {
  expect(wait(0, -3)).toBe(0);
  expect(wait(0, -0.1, NOSE)).toBe(0);
  expect(wait(0, -0.5, AIM_UNDER)).toBe(0); // under and behind: past straight down
  expect(wait(0, -3, NOSE, true)).toBe(0);
});

it('its shot is drawn once its body is round, not before', () => {
  const later: { t: number; fn: () => void }[] = [];
  const fire = vi.fn();
  const w = createMatch(['z', 'z']);
  const e = [...w.entities.values()].find((u) => u.def.kind === 'unit')!;
  w.shots = [{ x1: e.x, y1: e.y, x2: e.x, y2: e.y - 3 * FP, kind: 'ranged', id: e.id }];
  const fx = Object.assign(Object.create(Effects.prototype), { later, fire, ticksSince: 0, zeusWas: [], launchAhead() {}, trackRains() {}, zeusStrikes() {}, godJumps() { throw new Error('enough'); } }) as Effects;
  const collect = () => expect(() => fx.collect(w, () => true)).toThrow('enough');
  FACE_TO.set(e.id, { x: 0, y: 0, until: 2, fires: 1.25 });
  collect();
  expect(fire).not.toHaveBeenCalled();
  expect(later.map((l) => l.t)).toEqual([0.25]);
  later[0].fn();
  expect(fire).toHaveBeenCalledTimes(1);
  FACE_TO.clear();
  collect();
  expect(fire).toHaveBeenCalledTimes(2);
});

it("a Phalange's grenade waits for its barrel to be up and its body round, not once it stands so", () => {
  const e = { id: 7, x: 4 * FP, y: 4 * FP };
  const units = new EntityRenderer(new Scene(), map) as unknown as { views: Map<number, unknown>; aimShots(w: World): void };
  const waits = (fire: number, heading: number) => {
    FACE_TO.clear();
    units.views.set(7, { type: 'phalangiste', model: new Group(), heading, fists: { fire } });
    units.aimShots({ tick: 1, entities: new Map([[7, e]]), shots: [{ x1: e.x, y1: e.y, x2: e.x, y2: e.y + 3 * FP, kind: 'ranged', id: 7 }] } as unknown as World);
    return (FACE_TO.get(7)?.fires ?? performance.now() / 1000) - performance.now() / 1000;
  };
  expect(waits(1, 0)).toBeCloseTo(0, 3);
  expect(waits(0, 0)).toBeCloseTo(0.18, 3);
  expect(waits(1, Math.PI)).toBeCloseTo(Math.PI / 9, 3);
});
