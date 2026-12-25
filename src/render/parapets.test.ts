import { expect, it } from 'vitest';
import { MAPS } from '../maps';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import { DEFS } from '../data';
import { whyNot } from '../game/ergo';
import { unbuiltOf } from '../../tools/maps/sous-parapets';

// Backlog 618: « Un bâtiment peut être visiblement construit à cheval sur un parapet dans Thermes. »
it('lists the tiles under the Thermes’ parapets (else: node tools/maps/parapets.mjs)', () => {
  expect(MAPS.thermes.unbuilt?.length).toBeGreaterThan(0);
  expect(MAPS.thermes.unbuilt).toEqual(unbuiltOf(MAPS.thermes));
}, 120_000);

it('refuses a building there and says why, on both sides alike, and still lets units walk by', () => {
  const w = createMatch(['humains', 'isdaris'], undefined, 'thermes');
  const bare = createMatch(['humains', 'isdaris'], undefined, { ...MAPS.thermes, unbuilt: undefined }, 'bains');
  const W = w.map.width;
  const shut = [...w.map.unbuilt!.keys()].filter((i) => w.map.unbuilt![i]);
  const said = new Set<string>();
  for (const i of shut) {
    const [x, y] = [i % W, Math.floor(i / W)];
    expect(w.map.unbuilt![(W - 1 - x) * W + (W - 1 - y)], `${x},${y} mirrored`).toBe(1);
    expect(w.canPlace('caserne', x, y, 0), `${x},${y}`).toBe(false);
    said.add(whyNot(w, 'caserne', x, y, 0));
    expect(w.grid.open(x, y), `${x},${y} walked as before`).toBe(bare.grid.open(x, y));
  }
  expect(said).toContain('Un parapet gêne');
});

it('keeps buildings off the low wall in the basin under building A, both sides, still walked on', () => {
  const { grid, map } = createMatch(['humains', 'isdaris'], undefined, 'thermes');
  for (let y = 8; y <= 17; y++) for (const x of [40, 41]) for (const [a, b] of [[x, y], [map.width - 1 - y, map.width - 1 - x]]) {
    expect([grid.parapet(a, b), grid.open(a, b)], `${a},${b}`).toEqual([true, true]);
  }
});

it('leaves every base of the Thermes its headquarters, of any faction', () => {
  for (const faction of ['humains', 'isdaris', 'z', 'dieux'] as const) {
    const w = createMatch([faction, faction], undefined, 'thermes');
    for (const s of w.map.sites!) for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      expect(w.map.unbuilt![(s.hq[1] + y) * w.map.width + s.hq[0] + x], `${s.hq}`).toBe(0);
    }
    for (const e of w.entities.values()) if (e.def.kind === 'building') {
      const { size } = DEFS[e.type] as { size: number };
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) expect(w.grid.parapet(e.tx + x, e.ty + y), `${e.type} ${e.x / FP},${e.y / FP}`).toBe(false);
    }
  }
});
