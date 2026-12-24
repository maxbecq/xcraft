import { Vector3 } from 'three';
import { expect, it, vi } from 'vitest';
import { FP, ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';

import { Effects, spindleCaster } from './effects';
import { SPINDLE_CASTS } from './views';

it("draws an Accumulateur's spell from the one that cast it, not from a nearer one that rests", () => {
  const w = createMatch(['z', 'humains']);
  const socle = (x: number) => Object.assign(w.spawn('octopode', 0, x * FP, 40 * FP), { kit: 'accumulateur', mana: 200 * FP });
  const [near, far] = [socle(38), socle(35)];
  const target = w.site('caserne', 1, 41, 39);
  Object.assign(target, { buildLeft: 0, hp: target.maxHp });
  near.mana = 0;
  const cast = { x: target.x, y: target.y };
  expect(spindleCaster(w.entities.values(), cast)).toBeUndefined();
  let seen = false;
  w.step([{ player: 0, kind: 'ability', ids: [near.id, far.id], name: 'gel', ...cast }]);
  for (let i = 0; i < 200 && !seen; i++) {
    if (w.casts.some((c) => c.kind === 'gel')) (seen = true), expect(spindleCaster(w.entities.values(), cast)).toBe(far);
    else w.step([]);
  }
  expect(seen).toBe(true);
  // Both have energy, the near one resting since its own Gel: the far one's is still its own.
  near.mana = far.mana = 200 * FP;
  near.abilityCd = 10;
  far.abilityCd = 0;
  seen = false;
  w.step([{ player: 0, kind: 'ability', ids: [near.id, far.id], name: 'gel', ...cast }]);
  for (let i = 0; i < 200 && !seen; i++) {
    if (w.casts.some((c) => c.kind === 'gel')) (seen = true), expect(spindleCaster(w.entities.values(), cast)).toBe(far);
    else w.step([]);
  }
  expect(seen).toBe(true);
});

it('an Accumulateur out of sight casts with nothing drawn at it nor from it, only what lands', () => {
  const w = createMatch(['z', 'humains']);
  const socle = Object.assign(w.spawn('octopode', 0, 35 * FP, 40 * FP), { kit: 'accumulateur', abilityCd: ticks(1) });
  const target = Object.assign(w.site('caserne', 1, 41, 39), { buildLeft: 0, frozen: 100 });
  const cast = (kind: string, seen: boolean) => {
    SPINDLE_CASTS.clear();
    const later: { fn: () => void }[] = [], from = vi.fn(), lands = vi.fn();
    const fx = Object.assign(Object.create(Effects.prototype), {
      later, seesUnit: () => seen, awaiting: new Set(), map: w.map, muzzle: () => new Vector3(35, 1, 40), top: () => 1,
      at: (x: number, y: number, h: number) => new Vector3(x / FP, h, y / FP),
      bolt: from, halo: from, flash: from, streaks: { spawn: from }, pulses: { send: from },
      pod: (_a: Vector3, _b: Vector3, then: () => void) => (from(), then()),
      grains: lands, vapour: lands, weld: lands,
    }) as { zCast(world: typeof w, c: { kind: string; x: number; y: number }): boolean };
    expect(fx.zCast(w, { kind, x: target.x, y: target.y })).toBe(true);
    for (const l of later) l.fn(); // what they add comes too
    return { from: from.mock.calls.length > 0 || SPINDLE_CASTS.has(socle.id), lands: lands.mock.calls.length > 0 };
  };
  for (const kind of ['gel', 'vacarme', 'gravite']) {
    const lands = kind !== 'gravite'; // its field is drawn on the unit itself, not at the cast
    expect(cast(kind, true)).toEqual({ from: true, lands });
    expect(cast(kind, false)).toEqual({ from: false, lands });
  }
});

it('a Balise de vacarme cries only once it has landed', () => {
  const w = createMatch(['z', 'humains']);
  Object.assign(w.spawn('octopode', 0, 35 * FP, 40 * FP), { kit: 'accumulateur', abilityCd: ticks(1) });
  const beacon = w.spawn('vacarme', 0, 41 * FP, 40 * FP);
  const later: { fn: () => void }[] = [], awaiting = new Set<number>();
  let land = () => {};
  const none = () => {};
  const fx = Object.assign(Object.create(Effects.prototype), {
    later, seesUnit: () => true, awaiting, muzzle: () => new Vector3(35, 1, 40), at: (x: number, y: number, h: number) => new Vector3(x / FP, h, y / FP),
    bolt: none, halo: none, flash: none, grains: none, vapour: none, weld: none, pod: (_a: Vector3, _b: Vector3, then: () => void) => void (land = then),
  }) as { zCast(world: typeof w, c: { kind: string; x: number; y: number }): boolean };
  fx.zCast(w, { kind: 'vacarme', x: beacon.x + FP / 2, y: beacon.y + FP / 2 });
  for (const l of [...later]) l.fn();
  expect(awaiting.has(beacon.id)).toBe(true); // still in the air
  land();
  expect(awaiting.size).toBe(0);
});
