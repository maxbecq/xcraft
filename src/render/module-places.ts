/**
 * The places of a building's modules not yet raised, marked on the ground once it stands (Adrien, Discord 14/12: « une
 * fois le bâtiment principal construit, la zone de déploiement des futurs addons est graphiquement visible au sol même
 * si les addons ne sont pas encore construits »): an empty platform where the module will be drawn (turned and pulled
 * in with it, models.ts moduleSeat), the future extension's sign on it in cyan. Drawing only.
 */
import { BoxGeometry, CanvasTexture, Group, type Material, Mesh, MeshBasicMaterial, PlaneGeometry, type Scene, SRGBColorSpace } from 'three';
import { type BuildingDef, DEFS, MODULES } from '../data';
import { type GameMap, heightAt } from '../map';
import type { Entity, World } from '../sim/world';
import { canvas2d } from './canvas';
import { gridLine, gridMarble, moduleLink, moduleSeat, PLATE_TOP, templates } from './models';

/**
 * Each future extension's glyph in the Isdaris' script (the user 15/12: « un symbole en cyan de langue alien », then
 * « Faut que ça ressemble à des glyphes et pas à des symboles »): strokes hanging from a head stroke, as a script and
 * not a pictogram.
 */
const SIGNS = new Map<string, MeshBasicMaterial>();
/** One letter's strokes, in a cell from (0, 0) at the head line's left to (1, 1) below: a stem, a branch, a mark. */
function letter(code: number): (x: CanvasRenderingContext2D, ox: number, oy: number, w: number, h: number) => void {
  let seed = (code * 2654435761) >>> 0;
  const r = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32);
  const stem = [0.2, 0.5, 0.8][Math.floor(r() * 3)];
  const down = r() < 0.5 ? 1 : 0.65;
  const branch = Math.floor(r() * 4);
  const [bx, by] = [stem < 0.5 ? 0.95 : 0.05, 0.35 + r() * 0.5];
  const mark = Math.floor(r() * 3);
  const [mx, my] = [0.15 + r() * 0.7, r() < 0.5 ? -0.28 : 1.22];
  return (x, ox, oy, w, h) => {
    const P = (u: number, v: number): [number, number] => [ox + u * w, oy + v * h];
    x.beginPath();
    x.moveTo(...P(stem, 0));
    x.lineTo(...P(stem, down));
    if (branch === 0) {
      x.moveTo(...P(stem, by * 0.6));
      x.lineTo(...P(bx, by));
    } else if (branch === 1) {
      x.moveTo(...P(stem, by));
      x.quadraticCurveTo(...P(bx, by), ...P(bx, by + 0.35));
    } else if (branch === 2) {
      x.moveTo(...P(stem, down));
      x.quadraticCurveTo(...P(bx, down + 0.1), ...P(bx, by * 0.5));
    } else {
      x.moveTo(...P(stem, 0.3));
      x.lineTo(...P(bx, 0.55));
      x.lineTo(...P(stem, 0.8));
    }
    x.stroke();
    x.beginPath();
    if (mark === 0) x.arc(...P(mx, my), w * 0.07, 0, Math.PI * 2);
    else if (mark === 1) {
      x.arc(...P(mx, my), w * 0.05, 0, Math.PI * 2);
      x.arc(...P(mx + 0.22, my), w * 0.05, 0, Math.PI * 2);
    }
    x.fill();
  };
}
/** An extension's glyph, one sign of that script (the user 15/12: « un seul glyphe par emplacement, pas d'une
 * phrase. il doit être cyan avec halo »): two letters of the extension's own bound under one head stroke, drawn
 * in layers, halo first, as a texture. */
function sign(ext: string): MeshBasicMaterial {
  const known = SIGNS.get(ext);
  if (known) return known;
  const N = 512;
  const [c, x] = canvas2d(N);
  let h = 7;
  for (const ch of ext) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  const parts = [letter(h), letter(h ^ 0x9e3779b9)];
  const [left, top, w, hh] = [N * 0.22, N * 0.22, N * 0.56, N * 0.6];
  const draw = () => {
    x.beginPath();
    x.moveTo(left - N * 0.06, top);
    x.lineTo(left + w + N * 0.06, top);
    x.stroke();
    for (const part of parts) part(x, left, top, w, hh);
  };
  x.lineCap = x.lineJoin = 'round';
  // On the light marble, without a dark stone under it (the user 15/12: « Je n'aime pas le fond gris »): a tight halo of
  // deep blue, a fine darker edge round the strokes, and the strokes a saturated cyan over them.
  const pass = (colour: string, width: number, blur: number, alpha: number) => {
    x.strokeStyle = x.fillStyle = colour;
    x.globalAlpha = alpha;
    x.lineWidth = N * width;
    x.filter = blur ? `blur(${N * blur}px)` : 'none';
    draw();
  };
  pass('#0a8cff', 0.085, 0.022, 0.75);
  pass('#0062c4', 0.05, 0, 1);
  pass('#38e4ff', 0.028, 0, 1);
  x.filter = 'none';
  x.globalAlpha = 1;
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  // Laid over the marble, not added to it: added, the cyan faded on the light stone.
  const m = new MeshBasicMaterial({ map: t, color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
  SIGNS.set(ext, m);
  return m;
}

/** One place's mark, its slab `side` wide, in its own frame (the module's tiles' middle, on the ground): an empty
 * platform of low marble as the modules' own slab, a cyan line round its top, the extension's sign on it. */
function mark(side: number, ext: string): Group {
  const g = new Group();
  const add = (geo: BoxGeometry | PlaneGeometry, m: Material, y: number) => {
    const o = new Mesh(geo, m);
    o.position.y = y;
    o.castShadow = o.receiveShadow = m !== gridLine;
    g.add(o);
    return o;
  };
  add(new BoxGeometry(side, 0.12, side), gridMarble, 0.06);
  add(new BoxGeometry(side * 0.92, 0.025, side * 0.92), gridLine, 0.115);
  add(new BoxGeometry(side * 0.86, 0.03, side * 0.86), gridMarble, 0.13);
  const glyph = add(new PlaneGeometry(side * 0.64, side * 0.64).rotateX(-Math.PI / 2), sign(ext), 0.15);
  glyph.castShadow = glyph.receiveShadow = false;
  glyph.userData.glyph = true;
  g.traverse((o) => {
    o.userData.noPick = true;
  });
  return g;
}

/** Each building's marks laid out, by its id: broken up with it when it is destroyed (units.ts ruinBuild). */
export const PLACE_MARKS = new Map<number, Group[]>();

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
      // (kept while it dies: broken up with it, units.ts ruinBuild)
      if (!mods || b.def.kind !== 'building' || b.buildLeft > 0 || !sees(b)) continue;
      for (const [ext, type, [dx, dy]] of mods) {
        // Raised or rising, or its place shut (a rock, an older building: the extension would be refused).
        if (world.moduleOf(b, ext) || !world.moduleRoom(b, ext)) continue;
        // Laid out again once the module's model is in: until then its seat and link are the placeholder's.
        const key = `${b.id}|${type}|${templates.has(type)}`;
        live.add(key);
        if (this.marks.has(key)) continue;
        const size = (DEFS[type] as BuildingDef).size;
        const [x, z] = [b.tx + dx + size / 2, b.ty + dy + size / 2];
        const g = new Group();
        g.position.set(x, heightAt(this.map, x, z), z);
        const seat = new Group();
        seat.applyMatrix4(moduleSeat(type));
        seat.position.y = b.type === 'portail' ? PLATE_TOP : 0; // on the ground (on the Portail's plinth), whatever the model's own lift
        seat.add(mark(size * 0.9, ext));
        g.add(seat);
        // Linked to the building from the start, as the module will be, by the module's own link (the user 15/12:
        // « Les plates-formes doivent déjà être reliées au bâtiment principal », then « reliées en marbre »).
        const link = moduleLink(type);
        if (link) g.add(link);
        this.scene.add(g);
        this.marks.set(key, g);
        PLACE_MARKS.set(b.id, [...(PLACE_MARKS.get(b.id) ?? []), g]);
      }
    }
    for (const [key, g] of this.marks) {
      if (live.has(key)) continue;
      g.removeFromParent();
      g.traverse((o) => (o as Mesh).geometry?.dispose());
      this.marks.delete(key);
      const id = Number(key.split('|')[0]);
      const left = (PLACE_MARKS.get(id) ?? []).filter((o) => o !== g);
      if (left.length) PLACE_MARKS.set(id, left);
      else PLACE_MARKS.delete(id);
    }
  }
}
