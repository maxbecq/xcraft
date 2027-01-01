/**
 * What the user sets by eye on the model page (tools/reglage), by type, in the place of what the game works out: the
 * click zone, the cut and the pieces a click goes through, the selection ring, the bars. Written to adjusted.json by
 * tools/reglage/appliquer.mjs, never by hand. A type or a layer not there is drawn and picked as ever. Nothing here
 * reaches the sim: the footprint is not of it.
 */
import type { Camera, Material, Mesh, Object3D, Sprite } from 'three';
import { Vector3 } from 'three';
import kept from './adjusted.json';
import { airLift, FLY_HEIGHT, type GameMap, heightAt } from './map';
import type { UnitDef } from './data';
import { type Entity, soars } from './sim/world';

/** Tiles in the picture plane (right of and above the model's ground point, as the game's camera sees them), but for what says otherwise. */
export interface Adjusted {
  /** The zone's middle and size, its margin in it. A building's has `boite`: that box in the place of its model. */
  clic?: { x: number; y: number; w: number; h: number; boite?: number };
  /** How high over its ground a building takes a click (tiles). */
  coupe?: { haut: number };
  /** The pieces (pieceOf) a click goes through: 1. */
  pieces?: Record<string, number>;
  /** The ring's middle (tiles east and south of the model's), radius and height. */
  cercle?: { x: number; z: number; r: number; lift: number };
  /** The life bar's middle, every bar's width; the rest in pixels, added between a bar and its neighbour. */
  barres?: { x: number; y: number; w: number; bouclier?: number; energie?: number; materialisation?: number; production?: number };
}
export const ADJUSTED: Record<string, Adjusted> = JSON.parse(JSON.stringify(kept)); // no structuredClone: an iPhone before iOS 15.4 has none, and the game would not start

/** The pixels a tile spans at the usual zoom on a 1080p screen, where the settings are made. */
export const TILE_PX = 1080 / 17;

const v = new Vector3();
/** The model's ground point on a `w` by `h` view, and the pixels a tile spans there. A flyer's goes up with it over the scenery. */
export function planeAt(camera: Camera, map: GameMap, e: Entity, x: number, z: number, w: number, h: number): { x: number; y: number; k: number } {
  const d = e.def as UnitDef;
  const rise = (soars(e) ? airLift(map, x, z) : 0) - (d.flying || d.hover ? FLY_HEIGHT : 0);
  v.set(x, heightAt(map, x, z) + rise, z).project(camera);
  return { x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h, k: (camera.projectionMatrix.elements[5] * h) / 2 };
}

const PLAIN = /^(Scene|Armature|Sketchfab_model|Object_\d+|a37a.*|grid_seat|RootNode)$/;
/** The name of the piece a mesh is of, as the page lists them: its highest named node in the model's file. */
export function pieceOf(o: Object3D, root: Object3D, type: string): string {
  if ((o as unknown as Sprite).isSprite) return 'halo lumineux';
  // the box the game puts round a walker or a machine on wheels (units.ts PICK_PROXY)
  if (([] as Material[]).concat((o as Mesh).material).every((x) => !x.visible)) return 'boîte invisible';
  let name = '';
  for (let q: Object3D | null = o; q && q !== root; q = q.parent) if (q.name && q.name !== type && !PLAIN.test(q.name) && !(q as { isBone?: boolean }).isBone) name = q.name;
  return name || 'corps';
}
