import { expect, it } from 'vitest';
import { createMap } from '../map';
import { FP } from '../sim/fixed';
import { World } from '../sim/world';
import type { Hud } from './hud';
import { tilesOf, updatePanel } from './hud-panel';

it('a group\'s tiles are read back from the sheet: hit points and the hurt mark, in order', () => {
  const html = '<div class="grid"><div class="tile active hurt" data-id="3" style="--hp:0.5"><img></div><div class="tile" data-id="4" style="--hp:1"><img></div></div>';
  expect(tilesOf(html)).toEqual([['0.5', true], ['1', false]]);
  expect(tilesOf('<div class="name">Serf</div>')).toEqual([]);
});

it('shows the sight inherited by a Double of a T2 Barge', () => {
  const world = new World(createMap());
  const caster = world.spawn('druide', 0, 40 * FP, 60 * FP);
  const original = world.spawn('barge', 0, 41 * FP, 60 * FP);
  original.tier = 2;
  world.step([{ player: 0, kind: 'ability', ids: [caster.id], name: 'double', x: original.x, y: original.y }]);
  const copy = [...world.entities.values()].find((e) => e.illusion)!;
  const details = { innerHTML: '', classList: { remove() {} }, querySelector: () => null };
  const hud = {
    world, player: 0, selKey: 'barge', writtenSel: 'barge',
    input: { selected: new Set([copy.id]) }, details,
    portrait: { canvas: { hidden: false }, show() {}, render() {} },
  } as unknown as Hud;

  updatePanel(hud);

  expect(details.innerHTML).toContain('<span><span class="k">Vue</span> 10</span>');
});

// Point 532 (balance designer, 22/12): the materialisations at rest only; on computers, none (23/12: the hammer's rest is enough).
it('shows an Obélisque\'s materialisations at rest on phones only, and no block when all are ready', () => {
  const world = new World(createMap());
  const o = world.spawn('obelisque', 0, 40 * FP, 60 * FP);
  const second = world.spawn('obelisque', 0, 44 * FP, 60 * FP);
  for (const mobile of [false, true]) {
    const sheet = () => {
      const details = { innerHTML: '', classList: { remove() {} }, querySelector: () => null };
      updatePanel({
        world, player: 0, mobile, selKey: 'obelisque', writtenSel: 'obelisque',
        input: { selected: new Set([o.id]) }, details,
        portrait: { canvas: { hidden: false }, show() {}, render() {} },
      } as unknown as Hud);
      return details.innerHTML;
    };
    o.spellCd = {};
    expect(sheet()).not.toMatch(/Matérialisation|class="prod/);
    // One slot for each Obélisque of the zone (point 515), on one line.
    second.spellCd.materialisation = world.tick + 200;
    if (!mobile) expect(sheet()).not.toMatch(/Matérialisation|class="prod/);
    else expect(sheet().match(/Matérialisation[^<]*/g)).toEqual([expect.stringMatching(/^Matérialisations · 1\/2 prêtes · recharge \d+ s$/)]);
    second.spellCd = {};
  }
});

// Adrien, 23/12: those in a Porte temporelle are in garrison in every gate of the side.
it('shows the shared garrison on each Porte temporelle, let out by the one shown', () => {
  const world = new World(createMap());
  const gates = [40, 60].map((x) => Object.assign(world.spawn('portetemporelle', 0, x * FP, 60 * FP), { buildLeft: 0 }));
  const inside = world.spawn('creature', 0, 41 * FP, 60 * FP);
  inside.inside = gates[0].id;
  for (const g of gates) {
    const details = { innerHTML: '', classList: { remove() {} }, querySelector: () => null };
    updatePanel({
      world, player: 0, selKey: 'gate', writtenSel: 'gate',
      input: { selected: new Set([g.id]) }, details,
      portrait: { canvas: { hidden: false }, show() {}, render() {} },
    } as unknown as Hud);
    expect(details.innerHTML).toContain('Garnison : 1');
    expect(details.innerHTML).toContain(`data-unload="${inside.id}" data-of="${g.id}"`);
  }
});
