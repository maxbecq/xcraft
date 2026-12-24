// Triangle caps of the Dieux models the game loads, after SC2's (units 2 476 on average, Thor 7 987; buildings 3 998,
// the big ones up to 9 600): a god or a big unit 8 000, a building 9 000 (more models as they are brought down). Brought down with tools/meshy/decimate.mjs.
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS tool
import { tris } from './tris.mjs';

const GOD = 8000;
const BUILDING = 9000;
const CAPS: Record<string, number> = {
  'gaia-meshy': GOD,
  'thor-meshy': GOD,
  // Cut with its own UVs, as sharp as the full model (belt, cape's edge, bow); under 10 000 its thighs show the cape
  // through the paint the cut leaves them (tools/meshy/seamfix.mjs).
  'apollon-meshy': 10000,
  'seth-meshy': GOD,
  'odin-meshy': GOD,
  'minotaureroi-meshy': GOD,
  // Her hand and face kept whole (the hand alone 5 772), the rest retextured (tools/meshy/retexture.mjs).
  'isis-meshy': 15000,
  'frigg-meshy': GOD,
  'athena-meshy': GOD,
  'hades-meshy': GOD,
  'osiris-meshy': GOD,
  'titan-meshy': GOD,
  'sphinx-meshy': GOD,
  'temple-meshy': BUILDING,
  'primordial-meshy': BUILDING,
  // Its forty columns, cracks and drop hammer; under 15 000 the cut crosses its texture's seams, a facet striped (539).
  'artefacterie-meshy': 15000,
  jormungandr: GOD,
  branche: BUILDING,
  protecteur: BUILDING,
  // Its shield kept whole, round and symmetric, its motifs sharp (3 076 alone); the helmet retextured.
  nain: 5600,
  // Its stones cut as one welded surface and retextured (tools/meshy/retexture.mjs): facets show, no stains.
  'golem-meshy': GOD,
};

describe('Dieux models within their triangle caps', () => {
  for (const [file, cap] of Object.entries(CAPS))
    it(file, async () => {
      const { tris: n } = await tris(`public/models/${file}.glb`);
      expect(n).toBeLessThanOrEqual(cap);
    });
});
