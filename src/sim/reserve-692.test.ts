import { expect, it } from 'vitest';
import { type BuildingDef, DEFS, depthOf } from '../data';

// Backlog 692: the Réserve psy keeps its 2 by 2 tiles, whatever its drawn base covers (the user 28/12).
it("the Réserve psy's footprint is 2 by 2 tiles", () => {
  const def = DEFS.reservepsy as BuildingDef;
  expect([def.size, depthOf(def)]).toEqual([2, 2]);
});
