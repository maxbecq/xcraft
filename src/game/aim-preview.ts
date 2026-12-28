/**
 * Aiming a spell at a point (audit E4 of 2026-11-29): a ring round the caster for its reach, and a disc under the
 * cursor for its area, at the caster's level (spell()). The disc turns red when the spell hurts allies too (its
 * notice says « alliés compris »: Pluie de feu, Tempête de Zeus…) and some of ours or our allies' stand in it.
 */
import { CircleGeometry, Mesh, MeshBasicMaterial, RingGeometry, type Scene } from 'three';
import { ABILITIES, type BuildingDef, halfOf, spell, weaponAt } from '../data';
import { heightAt, type GameMap } from '../map';
import { kitLevel } from '../sim/combat';
import { dist, FP, toFp } from '../sim/fixed';
import type { Entity, World } from '../sim/world';
import { dashedRing, sizeRing } from '../render/placegrid';
import type { Hud } from './hud';

/** Reaches past this (tiles) are the whole map (Chouette): no ring. */
const NO_RING = 40;
const GOLD = 0xffd860;
const RED = 0xff4a3a;

interface AimInfo {
  /** The caster the order would go to (the ready one nearest the point, as World.apply picks it). */
  caster: Entity;
  /** Tiles; none when the whole map is in reach. */
  range?: number;
  /** Tiles; none for a spell without an area. */
  radius?: number;
  /** Ours or our allies' units in the area, for a spell that hurts them. */
  allies: number;
}

export function aimInfo(w: World, player: number, ids: Iterable<number>, name: string, x: number, y: number): AimInfo | undefined {
  const able = [...ids].map((id) => w.entities.get(id)).filter((e): e is Entity => !!e && e.owner === player && e.hp > 0 && w.abilitiesFor(e).includes(name));
  if (!able.length) return undefined;
  const pool = able.filter((e) => w.ready(e, name));
  const near = (a: Entity, b: Entity) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y) || a.id - b.id;
  const caster = (pool.length ? pool : able).sort(near)[0];
  const ab = spell(name, caster.lvl);
  // The Accumulateur's Décharge reaches further by its socle's level.
  const reach = name === 'decharge' ? weaponAt(name, kitLevel(caster))!.range : ab.range;
  const range = reach !== undefined && reach <= NO_RING ? reach : undefined;
  const radius = ab.radius;
  let allies = 0;
  if (radius !== undefined && ABILITIES[name]?.effect?.includes('alliés compris'))
    for (const t of w.entities.values()) {
      if (t.hp <= 0 || t.inside || t.owner < 0 || w.hostile(t.owner, player)) continue;
      // A spell that burns buildings too (Pluie de feu: `building`, its share) counts ours by their footprint, as World.rains (Codex 29/11).
      if (t.def.kind === 'unit' ? dist(t.x, t.y, x, y) <= toFp(radius) : t.def.kind === 'building' && ab.building !== undefined && dist(t.x, t.y, x, y) <= toFp(radius) + halfOf(t.def as BuildingDef) * FP) allies++;
    }
  return { caster, range, radius, allies };
}

/** The two shapes on the ground, hidden but while a spell is aimed. */
export class AimPreview {
  private readonly discMat = new MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.22, depthTest: false, depthWrite: false });
  private readonly edgeMat = new MeshBasicMaterial({ color: GOLD, transparent: true, opacity: 0.8, depthTest: false, depthWrite: false });
  /** The reach: thin and dashed, as a building's reach while placed (PlaceGrid.zone). */
  private readonly ring = dashedRing(GOLD, 0.5);
  /** Unit radius, scaled to the tiles. */
  private readonly disc = new Mesh(new CircleGeometry(1, 64), this.discMat);
  private readonly edge = new Mesh(new RingGeometry(0.94, 1, 64), this.edgeMat);

  constructor(
    scene: Scene,
    private readonly map: GameMap,
  ) {
    for (const m of [this.ring, this.disc, this.edge]) {
      if (m !== this.ring) m.rotation.x = -Math.PI / 2; // the ring is laid flat already
      m.renderOrder = 5;
      m.visible = false;
      scene.add(m);
    }
  }

  update(h: Hud): void {
    const at = h.targeting && h.scanning && h.aimed ? h.input.aim() : null;
    const info = at && h.aimed ? aimInfo(h.world, h.player, h.input.selected, h.aimed, at.x * FP, at.z * FP) : undefined;
    this.ring.visible = !!info?.range;
    this.disc.visible = this.edge.visible = !!info?.radius && !!at;
    if (!info || !at) return;
    if (info.range) {
      const [cx, cz] = [info.caster.x / FP, info.caster.y / FP];
      // The reach is to the point aimed, from the caster's middle (World, cast order).
      this.ring.position.set(cx, heightAt(this.map, cx, cz) + 0.06, cz);
      sizeRing(this.ring, info.range);
    }
    if (info.radius) {
      const color = info.allies ? RED : GOLD;
      this.discMat.color.setHex(color);
      this.edgeMat.color.setHex(color);
      for (const m of [this.disc, this.edge]) {
        m.position.set(at.x, heightAt(this.map, at.x, at.z) + 0.07, at.z);
        m.scale.setScalar(info.radius);
      }
    }
  }
}
