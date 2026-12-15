import { describe, expect, it } from 'vitest';
import { DEFS, type UnitDef } from '../data';
import { FP, ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Entity, World } from '../sim/world';
import { godViews } from './hud-gods';

(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { Hud } = await import('./hud');
const { buttonsFor } = await import('./hud-card');

const labels = (w: World, selected: Entity[]) =>
  buttonsFor(Object.assign(Object.create(Hud.prototype), {
    world: w, player: 0, input: { own: () => selected }, activeType: null, buildMenu: false, placing: null, targeting: false, weaponMenu: null, issue: () => {},
  })).map((b) => b.label);

describe('a god waiting for room in the supply (point 365)', () => {
  it('shows « logistique » and offers no Reprise till there is room', () => {
    const w = createMatch(['dieux', 'dieux']);
    w.players[0].minerals = w.players[0].energy = 9000;
    w.spawn('branche', 0, 30 * FP, 14 * FP);
    const thor = w.spawn('thor', 0, 30 * FP, 30 * FP);
    const need = w.supplyOf(0, 'nain');
    while (w.supply(0).used + 2 * need < w.supply(0).max) w.spawn('nain', 0, 60 * FP, 60 * FP);
    for (let i = 0; i < 3; i++) w.step([{ player: 0, kind: 'train', ids: [thor.id], type: 'nain' }]);
    w.spawn('nain', 0, 60 * FP, 60 * FP);
    for (let t = 0; t < ticks(2 * (DEFS.nain as UnitDef).buildTime) && thor.queue.length > 2; t++) w.step([]);
    w.step([]);
    expect([thor.stalled, thor.paused]).toEqual([true, true]);
    expect(godViews(w, 0, new Set(), () => 0).find((v) => v.id === thor.id)!.label).toBe('logistique');
    expect(labels(w, [thor])).not.toContain('Reprise de la production');
    // Paused by a move instead, with room: « en pause », Reprise offered.
    const t2 = w.spawn('apollon', 0, 40 * FP, 30 * FP);
    t2.queue.push('nain');
    t2.paused = true;
    t2.stalled = false;
    expect(godViews(w, 0, new Set(), () => 0).find((v) => v.id === t2.id)!.label).toBe('en pause');
    expect(labels(w, [t2])).toContain('Reprise de la production');
  });
});
