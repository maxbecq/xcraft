import { describe, expect, it } from 'vitest';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Entity, World } from '../sim/world';

// hud-card.ts listens for keys as it loads: a bare window is enough to read the cards without a page.
(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { Hud } = await import('./hud');
const { buttonsFor } = await import('./hud-card');

const card = (w: World, selected: Entity[]) =>
  buttonsFor(Object.assign(Object.create(Hud.prototype), { world: w, player: 0, input: { own: () => selected }, activeType: null, buildMenu: false, placing: null, targeting: false, weaponMenu: null, issue: () => {} })) as { label: string; ability?: string; reason?: string }[];

describe('revue Codex du 26/11, 9', () => {
  it('a power short of energy says so, not « recharge 1 s »', () => {
    const w = createMatch(['isdaris', 'humains']);
    const d = Object.assign(w.spawn('druide', 0, 40 * FP, 40 * FP), { mana: 0 });
    const label = card(w, [d]).find((b) => b.ability === 'concentration')!.label;
    expect(label).toContain('énergie insuffisante');
    expect(label).not.toContain('recharge');
  });
});

it('greys out a Druide’s own-energy ability while it is under Silence des ions', () => {
  const w = createMatch(['isdaris', 'humains']);
  const inside = w.spawn('druide', 0, 40 * FP, 60 * FP);
  const outside = w.spawn('druide', 0, 50 * FP, 60 * FP);
  w.silences.push({ x: inside.x, y: inside.y, r: 6 * FP, until: w.tick + 1 });
  const reason = (...selected: Entity[]) => card(w, selected).find((b) => b.ability === 'concentration')!.reason;
  expect(reason(inside)).toBe('Silence des ions');
  expect(reason(outside)).toBeUndefined();
  expect(reason(inside, outside)).toBeUndefined();
  const carrier = w.spawn('dirigeable', 0, outside.x, outside.y);
  outside.inside = carrier.id;
  expect(reason(inside, outside)).toBe('Silence des ions');
  expect(reason(outside)).toBeDefined();
  w.step([]);
  expect(reason(inside)).toBeUndefined();
});
