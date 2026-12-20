import { describe, expect, it } from 'vitest';
import { Mesh, type Object3D } from 'three';
import { bendDock, dockArm, podDock } from './sites';

/** Draws and triangles of what is shown under `o`. */
function cost(o: Object3D): { draws: number; triangles: number } {
  let draws = 0;
  let triangles = 0;
  o.traverseVisible((m) => {
    if (!(m instanceof Mesh)) return;
    draws++;
    const g = m.geometry;
    triangles += (g.index ? g.index.count : g.attributes.position.count) / 3;
  });
  return { draws, triangles };
}

describe("the Pod's dock", () => {
  it('costs no more than its first ports (2 draws, 336 triangles) and arm (2 draws, 608 triangles; the vérin arm 368, 3 draws and 472 with its halo): the game is being made lighter (20/12)', () => {
    const dock = podDock(0.74, 1.65);
    const ports = cost(dock.ports);
    const arm = dockArm(dock.y);
    arm.visible = true;
    bendDock(arm, 1.2, 0.1);
    bendDock(arm, 1.2, 0.1); // laid out as on the frame before: baked, one mesh per material
    const folded = cost(arm);
    expect(ports.draws).toBeLessThanOrEqual(2);
    expect(ports.triangles).toBeLessThanOrEqual(336);
    // + the faint halo round its cyan (the user, 20/12): a third draw, 104 triangles
    expect(folded.draws).toBeLessThanOrEqual(3);
    expect(folded.triangles).toBeLessThanOrEqual(472);
  });
});
