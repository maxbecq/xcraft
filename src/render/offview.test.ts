import { describe, expect, it, vi } from 'vitest';
import { Mesh, Object3D, Scene, Vector3 } from 'three';
import { parkOffView } from './units';
import { createMatch } from '../sim/setup';
import { FP } from '../sim/fixed';

// Backlog 276 (replay Humains contre Z, 11/12): a Z headquarters raised out of the Humains' view stood at the map's
// north corner, half in the void, a tree on it. Out of view a model's matrices are frozen (perf, 0cadcbd4); one made
// there had none yet and was drawn at the origin. Whatever is drawn must be drawn where it is.
describe('a model out of view', () => {
  /** What the renderer would draw away from its place: a shown part whose world place is not its root's, plus its offset. */
  const drawnElsewhere = (scene: Scene): string[] => {
    scene.updateMatrixWorld(); // as the renderer does before drawing, the frozen ones left as they are
    const wrong: string[] = [];
    for (const root of scene.children) {
      if (!root.visible) continue;
      const part = root.children[0];
      const at = new Vector3().setFromMatrixPosition(part.matrixWorld);
      const want = root.position.clone().add(part.position);
      if (at.distanceTo(want) > 0.01) wrong.push(`${root.name} drawn at ${at.x.toFixed(1)},${at.z.toFixed(1)}, not ${want.x.toFixed(1)},${want.z.toFixed(1)}`);
    }
    return wrong;
  };
  const view = (scene: Scene, name: string, x: number, z: number) => {
    const root = new Object3D();
    root.name = name;
    root.add(new Mesh());
    root.children[0].position.set(0.3, 1, -0.2);
    root.position.set(x, 0, z);
    scene.add(root);
    return { root };
  };

  // The Grand Sanctuaire turns by quarters: the Z expansion of the replay, raised at (95, 131), in each of the four, the
  // Humains' camera on their own corner.
  for (const turn of [0, 1, 2, 3]) {
    it(`is not drawn at the corner, the Z expansion turned ${turn} quarters`, () => {
      const w = createMatch(['humains', 'z'], [0, 1], 'sanctuaire-grand', 'sanctuaire');
      const n = w.map.width - 4; // a 4-tile footprint's far edge
      let [tx, ty] = [95, 131];
      for (let k = 0; k < turn; k++) [tx, ty] = [n - ty, tx];
      const hq = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'conseil')!;
      const [cx, cz] = [hq.x / FP, hq.y / FP];
      const inView = (x: number, z: number) => Math.abs(x - cx) < 14 && Math.abs(z - cz) < 14;
      const scene = new Scene();
      const own = view(scene, 'conseil', cx, cz);
      const views = [own];
      parkOffView(views, inView); // a frame before the Z site exists
      // Made this frame out of view: never drawn yet, its matrices never worked out (the origin's, the map's corner).
      const site = view(scene, 'intelligence', tx + 2, ty + 2);
      views.push(site);
      expect(inView(site.root.position.x, site.root.position.z)).toBe(false);
      const parked = parkOffView(views, inView);
      expect(parked).toEqual([site]);
      expect(drawnElsewhere(scene)).toEqual([]);
      // Shown again as the next frame begins (the sync then sets its visibility), and back in view it is drawn where it stands.
      for (const v of parked) v.root.visible = true;
      expect(parkOffView(views, () => true)).toEqual([]);
      expect(site.root.visible).toBe(true);
      expect(drawnElsewhere(scene)).toEqual([]);
    });
  }

  it('is not drawn where it was last seen once it has walked off', () => {
    const scene = new Scene();
    const unit = view(scene, 'drone', 10, 10);
    parkOffView([unit], () => true);
    scene.updateMatrixWorld();
    unit.root.position.set(60, 0, 60); // off the view, its matrices frozen at (10, 10), within it
    expect(parkOffView([unit], (x, z) => x < 30 && z < 30)).toEqual([unit]);
    expect(drawnElsewhere(scene)).toEqual([]);
  });

  it('leaves alone a model hidden for its own reasons', () => {
    const scene = new Scene();
    const inside = view(scene, 'serf', 80, 80);
    inside.root.visible = false; // in a bunker
    expect(parkOffView([inside], () => false)).toEqual([]);
  });

  // Backlog 390 (replay Humains contre Isdaris, 20/12): the Isdaris' Créatures fell from the Humains' corner of the map
  // to the Portail that made them. Off the view, the Portail's slit was read through its root's frozen world matrix (the
  // origin's, the Portail never seen), and they stepped out from there.
  it('gives the place it stands at to who asks while it waits, never seen or moved since', () => {
    const scene = new Scene();
    const portail = view(scene, 'portail', 84.5, 77.5);
    portail.root.rotation.y = Math.PI / 2;
    const slit = new Vector3(0, 2.5, 1.2);
    const want = (local: Vector3) => new Vector3(84.5, 0, 77.5).add(local.clone().applyAxisAngle(new Vector3(0, 1, 0), portail.root.rotation.y));
    for (let frame = 0; frame < 3; frame++) {
      const parked = parkOffView([portail], (x, z) => x < 30 && z < 30); // made out of the Humains' view, never drawn
      scene.updateMatrixWorld();
      for (const v of parked) v.root.visible = true; // the next sync begins: its unit made, its slit asked for
      expect(portail.root.localToWorld(slit.clone()).distanceTo(want(slit))).toBeLessThan(0.01);
      const part = portail.root.children[0];
      expect(part.getWorldPosition(new Vector3()).distanceTo(want(part.position))).toBeLessThan(0.01);
      portail.root.rotation.y += Math.PI / 2; // turned meanwhile: still asked where it stands now
    }
  });

  it('parts are not worked out again while it waits, and are once it is back in view', () => {
    const scene = new Scene();
    const unit = view(scene, 'drone', 10, 10);
    const part = new Object3D();
    unit.root.add(part);
    scene.updateMatrixWorld();
    const spy = vi.spyOn(part, 'updateMatrix');
    parkOffView([unit], () => false);
    scene.updateMatrixWorld();
    expect(spy).not.toHaveBeenCalled();
    unit.root.visible = true; // shown again as the next sync begins: what its animation asks for is worked out
    unit.root.updateMatrixWorld(true);
    expect(spy).toHaveBeenCalledTimes(1);
    parkOffView([unit], () => true);
    part.position.x = 1;
    scene.updateMatrixWorld();
    expect(part.matrixWorld.elements[12]).toBeCloseTo(unit.root.matrixWorld.elements[12] + 1);
  });
});
