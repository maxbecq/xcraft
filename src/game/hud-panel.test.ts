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
  const details = { innerHTML: '' };
  const hud = {
    world, player: 0, selKey: 'barge', writtenSel: 'barge',
    input: { selected: new Set([copy.id]) }, details,
    portrait: { canvas: { hidden: false }, show() {}, render() {} },
  } as unknown as Hud;

  updatePanel(hud);

  expect(details.innerHTML).toContain('<span><span class="k">Vue</span> 10</span>');
});
