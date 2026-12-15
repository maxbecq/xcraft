/**
 * The places of a building's modules not yet raised, marked on the ground once it stands (Adrien, Discord 14/12: « une
 * fois le bâtiment principal construit, la zone de déploiement des futurs addons est graphiquement visible au sol même
 * si les addons ne sont pas encore construits »): the outline of the module's slab where it will be drawn (turned and
 * pulled in with it, models.ts moduleSeat), a thin cyan line as round the slabs, over a faint fill. Drawing only.
 */
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, PlaneGeometry, type Scene } from 'three';
import { type BuildingDef, DEFS, MODULES } from '../data';
import { type GameMap, heightAt } from '../map';
import type { Entity, World } from '../sim/world';
import { moduleSeat } from './models';

const line = new MeshBasicMaterial({ color: 0x40d8ff, transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false });
// Pulled towards the camera, as the paving at the same height: no flicker against the ground from afar.
const fill = new MeshBasicMaterial({ color: 0x40d8ff, transparent: true, opacity: 0.07, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
/** The line's width, in tiles. */
const W = 0.06;

/** One place's mark, its slab `side` wide, in its own frame (the module's tiles' middle, on the ground). */
function mark(side: number): Group {
  const g = new Group();
  const h = side / 2;
  for (const [x, z, w, d] of [[0, -h, side + W, W], [0, h, side + W, W], [-h, 0, W, side], [h, 0, W, side]]) {
    const o = new Mesh(new BoxGeometry(w, 0.02, d), line);
    o.position.set(x, 0, z);
    g.add(o);
  }
  const f = new Mesh(new PlaneGeometry(side, side).rotateX(-Math.PI / 2), fill);
  g.add(f);
  g.traverse((o) => {
    o.renderOrder = 2;
    o.userData.noPick = true;
  });
  return g;
}

export class ModulePlaces {
  private readonly marks = new Map<string, Group>();
  private tick = -1;
  private lookedAt = 0;

  constructor(
    private readonly scene: Scene,
    private readonly map: GameMap,
  ) {}

  update(world: World, sees: (e: Entity) => boolean): void {
    // Looked at again on a new tick, and every half second besides (the fog revealed while paused), as power.ts.
    const t = performance.now() / 1000;
    if (world.tick === this.tick && t - this.lookedAt < 0.5) return;
    [this.tick, this.lookedAt] = [world.tick, t];
    const live = new Set<string>();
    for (const b of world.entities.values()) {
      const mods = MODULES[b.type];
      if (!mods || b.def.kind !== 'building' || b.buildLeft > 0 || b.hp <= 0 || !sees(b)) continue;
      for (const [ext, type, [dx, dy]] of mods) {
        // Raised or rising, or its place shut (a rock, an older building: the extension would be refused).
        if (world.moduleOf(b, ext) || !world.moduleRoom(b, ext)) continue;
        const key = `${b.id}|${type}`;
        live.add(key);
        if (this.marks.has(key)) continue;
        const size = (DEFS[type] as BuildingDef).size;
        const [x, z] = [b.tx + dx + size / 2, b.ty + dy + size / 2];
        const g = new Group();
        g.position.set(x, heightAt(this.map, x, z) + 0.03, z);
        const seat = new Group();
        seat.applyMatrix4(moduleSeat(type));
        seat.position.y = 0; // on the ground, whatever the model's own lift
        seat.add(mark(size * 0.9));
        g.add(seat);
        this.scene.add(g);
        this.marks.set(key, g);
      }
    }
    for (const [key, g] of this.marks) {
      if (live.has(key)) continue;
      g.removeFromParent();
      g.traverse((o) => (o as Mesh).geometry?.dispose());
      this.marks.delete(key);
    }
  }
}
