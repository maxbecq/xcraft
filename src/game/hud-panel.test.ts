import { expect, it } from 'vitest';
import { tilesOf } from './hud-panel';

it('a group\'s tiles are read back from the sheet: hit points and the hurt mark, in order', () => {
  const html = '<div class="grid"><div class="tile active hurt" data-id="3" style="--hp:0.5"><img></div><div class="tile" data-id="4" style="--hp:1"><img></div></div>';
  expect(tilesOf(html)).toEqual([['0.5', true], ['1', false]]);
  expect(tilesOf('<div class="name">Serf</div>')).toEqual([]);
});
