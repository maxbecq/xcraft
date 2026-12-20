// Triangle caps of the Dieux models the game loads, after SC2's (units 2 476 on average, Thor 7 987; buildings 3 998,
// the big ones up to 9 600): a god or a big unit 8 000, a medium unit 3 000, a building 9 000 (more models as they are brought down). Brought down with tools/meshy/decimate.mjs.
import { describe, expect, it } from 'vitest';
// @ts-expect-error plain JS tool
import { tris } from './tris.mjs';

const GOD = 8000;
const BUILDING = 9000;
const MEDIUM = 3000;
const CAPS: Record<string, number> = {
  'gaia-meshy': GOD,
  'thor-meshy': GOD,
  'apollon-meshy': GOD,
  'seth-meshy': GOD,
  'odin-meshy': GOD,
  'minotaureroi-meshy': GOD,
  'isis-meshy': GOD,
  'frigg-meshy': GOD,
  'athena-meshy': GOD,
  'hades-meshy': GOD,
  'osiris-meshy': GOD,
  'titan-meshy': GOD,
  'sphinx-meshy': GOD,
  'temple-meshy': BUILDING,
  'primordial-meshy': BUILDING,
  jormungandr: GOD,
  branche: BUILDING,
  protecteur: BUILDING,
  nain: MEDIUM,
  // Its 30 stones each a closed solid: under 12 000 the cut cracks them and blackens their joints, even with their
  // relief baked back (tools/meshy/bakenormal.py), so the cap is the lowest that holds.
  'golem-meshy': 12000,
};

describe('Dieux models within their triangle caps', () => {
  for (const [file, cap] of Object.entries(CAPS))
    it(file, async () => {
      const { tris: n } = await tris(`public/models/${file}.glb`);
      expect(n).toBeLessThanOrEqual(cap);
    });
});
