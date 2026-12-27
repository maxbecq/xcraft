import { expect, it } from 'vitest';
import { createMap } from '../map';
import { FP } from '../sim/fixed';
import { World } from '../sim/world';
import type { Hud } from './hud';
import { updatePanel } from './hud-panel';
import { wellsRunDry } from './hud-toasts';

// Adrien 26/12: « il faut que la quantité restante d'énergie apparaisse », and « Puits énergétique vide » at 0.
it('an extractor shows what is left in its well, to its own side only, and says once that it is empty', () => {
  const world = new World(createMap());
  const well = world.spawn('puits', -1, 40 * FP, 60 * FP);
  const mine = world.spawn('mine', 0, 40 * FP, 60 * FP);
  mine.buildLeft = 0;
  const sheet = (player: number) => {
    const details = { innerHTML: '', classList: { remove() {} }, querySelector: () => null };
    updatePanel({
      world, player, mobile: false, selKey: 'mine', writtenSel: 'mine', input: { selected: new Set([mine.id]) }, details,
      portrait: { canvas: { hidden: false }, show() {}, render() {} },
    } as unknown as Hud);
    return details.innerHTML;
  };
  well.amount = 1234;
  expect(sheet(0)).toContain('Énergie restante : 1234');
  expect(sheet(1)).not.toContain('Énergie restante');
  let known = wellsRunDry(world, 0, null).known;
  well.amount = 0;
  expect(sheet(0)).toContain('Puits énergétique vide');
  const said = wellsRunDry(world, 0, known);
  expect(said.events).toEqual([{ player: 0, kind: 'alert', text: 'Puits énergétique vide', at: { x: mine.x, y: mine.y } }]);
  known = said.known;
  expect(wellsRunDry(world, 0, known).events).toEqual([]);
  expect(wellsRunDry(world, 1, new Set()).events).toEqual([]);
  expect(wellsRunDry(world, 0, null).events).toEqual([]); // already empty as the match is taken up again
});
