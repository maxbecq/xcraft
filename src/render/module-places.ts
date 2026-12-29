/**
 * The places of a building's modules not yet raised, marked on the ground once it stands (Adrien, Discord 14/12: « une
 * fois le bâtiment principal construit, la zone de déploiement des futurs addons est graphiquement visible au sol même
 * si les addons ne sont pas encore construits »): an empty platform where the module will be drawn (turned and pulled
 * in with it, models.ts moduleSeat), the future extension's sign on it in cyan. Drawing only.
 */
import { BoxGeometry, ExtrudeGeometry, Group, type Material, Mesh, MeshBasicMaterial, type Object3D, PlaneGeometry, type Scene, Shape, SRGBColorSpace, Vector2 } from 'three';
import { type BuildingDef, DEFS, depthOf, MODULES } from '../data';
import { type GameMap, heightAt } from '../map';
import { ticks } from '../sim/fixed';
import type { Entity, World } from '../sim/world';
import { canvas2d } from './canvas';
import { KeptTexture } from './kept';
import { type Materialising, materialise, materialiseEnd, materialiseStep } from './materialise';
import { gridLine, gridMarble, moduleLink, moduleSeat, templates } from './models';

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
export function sign(ext: string, cyan = false): MeshBasicMaterial {
  const id = cyan ? `${ext}/cyan` : ext;
  const known = SIGNS.get(id);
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
  // `cyan`: all of the bath's rings' cyan, lit over the bloom's threshold as they are (the user, 22/12: « faire les
  // runes en cyan »).
  if (cyan) {
    pass('#4fe6ff', 0.085, 0.022, 0.55);
    pass('#7ff0ff', 0.05, 0, 1);
    pass('#e6fdff', 0.028, 0, 1);
  } else {
    pass('#0a8cff', 0.085, 0.022, 0.75);
    pass('#0062c4', 0.05, 0, 1);
    pass('#38e4ff', 0.028, 0, 1);
  }
  x.filter = 'none';
  x.globalAlpha = 1;
  const t = new KeptTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  // Laid over the marble, not added to it: added, the cyan faded on the light stone.
  const m = new MeshBasicMaterial({ map: t, color: 0xffffff, transparent: true, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
  if (cyan) m.color.set(0x9ff6ff).multiplyScalar(2.15); // the rings' CYAN × 2.15 (bains.ts groundMark)
  SIGNS.set(id, m);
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
  glyph.name = 'glyph';
  g.traverse((o) => {
    o.userData.noPick = true;
  });
  return g;
}

/**
 * The Portail's places (backlog 459, the user 22/12: its board alone, « OK »): each module's hexagonal platform, empty.
 * Its contour's corners (x, z) from the module's tiles' middle, as sources-3d/isdaris-portail-459/portail_hex.py lays the
 * module's own.
 */
const hex = (cx: number, cz: number, corner: (k: number) => [number, number]) => [0, 1, 2, 3, 4, 5].map((k): [number, number] => [cx + corner(k)[0], cz + corner(k)[1]]);
const regular = (k: number, inner = 0.8): [number, number] => [((2 * inner) / Math.sqrt(3)) * Math.cos((k * Math.PI) / 3), ((2 * inner) / Math.sqrt(3)) * Math.sin((k * Math.PI) / 3)];
const tall = (k: number) => ([[0, 0.8], [0.5, 0.4], [0.5, -0.4], [0, -0.8], [-0.5, -0.4], [-0.5, 0.4]] as [number, number][])[k];
const small = (k: number) => regular(k, 0.55);
export const HEXES: Record<string, [number, number][]> = {
  modminiportail: hex(-0.424, 0.2, regular),
  modcuvegenetique: hex(0.424, 0.2, regular),
  // The Trône's (backlog 698, sources-3d/isdaris-orbe-trone-hex-698/hex.py).
  modconcentrateur: hex(-0.135, 0.05, small),
  modporte: hex(0.135, -0.05, small),
  modrelais: hex(-0.135, -0.05, small),
  modlaboratoire: hex(0, 0.3, tall),
  // The Psycho-assembleur's, the Portail's own (backlog 698, sources-3d/isdaris-psycho-hex-698/psycho_hex.py).
  modbalise: hex(-0.424, 0.2, regular),
  modassembleur: hex(0.424, 0.2, regular),
  modtotem: hex(0, 0.3, tall),
};
/** An empty platform of that contour: a low slab, a cyan line just in from its edge, a raised top and the sign on it;
 * `to`: linked in marble to its building's middle there, as the module will be (hex.py `pont`). */
function hexMark(poly: [number, number][], ext: string, to?: [number, number]): Group {
  const g = new Group();
  const [cx, cz] = [0, 1].map((i) => poly.reduce((s, p) => s + p[i], 0) / 6);
  const reach = Math.hypot(poly[0][0] - cx, poly[0][1] - cz) * (Math.sqrt(3) / 2);
  // Extruded up from y0: a shape's own y is the ground's -z.
  const outline = (inset: number) => new Shape().setFromPoints(poly.map(([x, z]) => new Vector2(cx + (x - cx) * (1 - inset / reach), -(cz + (z - cz) * (1 - inset / reach)))));
  const prism = (inset: number, y0: number, y1: number, m: Material, hole?: number) => {
    const shape = outline(inset);
    if (hole) shape.holes.push(outline(hole));
    raise(shape, y0, y1, m);
  };
  const raise = (shape: Shape, y0: number, y1: number, m: Material) => {
    const o = new Mesh(new ExtrudeGeometry(shape, { depth: y1 - y0, bevelEnabled: false }).rotateX(-Math.PI / 2), m);
    o.position.y = y0;
    o.castShadow = o.receiveShadow = m !== gridLine;
    g.add(o);
  };
  // A hair inside the module's own (0.15 high), which covers it as it rises on it (428).
  prism(0.01, 0, 0.14, gridMarble);
  prism(0.02, 0.14, 0.17, gridLine, 0.07);
  prism(0.12, 0.14, 0.26, gridMarble);
  if (to) {
    const far = Math.hypot(to[0] - cx, to[1] - cz), [ux, uz] = [(to[0] - cx) / far, (to[1] - cz) / far];
    // Where the line `w` across comes to the Trône's own cyan line (its socle's contour, half 1.4 each way): the bridge's stops there.
    const edge = (w: number) => Math.max(0, ...[[0, 1], [1, 0.5], [1, -0.5]].flatMap(([nx, nz]) => [1, -1].map((s) => {
      const [out, toward] = [s * (nx * (cx - uz * w - to[0]) + nz * (cz + ux * w - to[1])) - 1.38, -s * (nx * ux + nz * uz)];
      return out > 0 && toward > 0 ? out / toward : 0;
    })));
    // From the platform's middle to under the building's socle, from `a` to `b` across; a hair under the levels it meets.
    const strip = (a: number, b: number, la = 1, lb = 1) => new Shape().setFromPoints([[0, a], [la, a], [lb, b], [0, b]].map(([l, w]) => new Vector2(cx + ux * l - uz * w, -(cz + uz * l + ux * w))));
    raise(strip(-0.26, 0.26), 0, 0.138, gridMarble);
    for (const s of [-1, 1]) raise(strip(s * 0.2, s * 0.25, edge(s * 0.2), edge(s * 0.25)), 0.138, 0.16, gridLine);
    raise(strip(-0.18, 0.18), 0.138, 0.255, gridMarble);
  }
  const across = to ? 0.68 : 1; // the Trône's platforms, 0.55 from middle to side against the Portail's 0.8
  const glyph = new Mesh(new PlaneGeometry(across, across).rotateX(-Math.PI / 2), sign(ext));
  glyph.position.set(cx, 0.27, cz);
  glyph.userData.glyph = true;
  glyph.name = 'glyph';
  g.add(glyph);
  g.traverse((o) => {
    o.userData.noPick = true;
  });
  return g;
}

/** Hidden, for the loading's warm-up: the platforms' marble. They are drawn apart from their building's view, so a Portail
 * raised before the warm-up in play had readied a module showed without them until its program was linked. */
export function placeSamples(): Object3D[] {
  const o = new Mesh(new BoxGeometry(0.01, 0.01, 0.01), gridMarble);
  o.castShadow = o.receiveShadow = true;
  o.visible = false;
  o.userData.keep = o.userData.noPick = true;
  return [o];
}

/** Each building's marks laid out, by its id: broken up with it when it is destroyed (units.ts ruinBuild). */
export const PLACE_MARKS = new Map<number, Group[]>();

/**
 * Points 425 and 428 (the user, Discord 21/12, way B of each picked 22/12).
 * 425: the places marked while their building rises, their skeleton with its skeleton, their marble just after its foot.
 * 428: a place's slab kept while its module rises on it (the module's own link hidden till then, units.ts), its glyph
 * fading as the module's skeleton grows.
 */
interface Placed {
  g: Group;
  host: number;
  ext: string;
  link: Object3D | null;
  /** Materialising with its building (425). */
  rise?: Materialising;
  /** Its own glyph, once given its own material (428). */
  glyph?: Mesh;
}

const progress = (e: Entity) => (e.buildLeft > 0 ? 1 - e.buildLeft / Math.max(1, ticks((e.def as BuildingDef).buildTime)) : 1);

export class ModulePlaces {
  private readonly marks = new Map<string, Placed>();
  private tick = -1;
  private lookedAt = 0;

  constructor(
    private readonly scene: Scene,
    private readonly map: GameMap,
  ) {}

  update(world: World, sees: (e: Entity) => boolean): void {
    // Looked at again on a new tick, and every half second besides (the fog revealed while paused), as power.ts.
    const t = performance.now() / 1000;
    if (world.tick !== this.tick || t - this.lookedAt >= 0.5) {
      [this.tick, this.lookedAt] = [world.tick, t];
      this.layout(world, sees);
    }
    this.animate(world);
  }

  private layout(world: World, sees: (e: Entity) => boolean): void {
    const live = new Set<string>();
    for (const b of world.entities.values()) {
      const mods = MODULES[b.type];
      // (kept while it dies: broken up with it, units.ts ruinBuild)
      if (!mods || b.def.kind !== 'building' || !sees(b)) continue;
      for (const [ext, type, [dx, dy]] of mods) {
        // Raised or rising (rising kept, 428), or its place shut (a rock, an older building: the extension would be
        // refused; a module that outlived the building there, 425).
        const m = world.moduleOf(b, ext);
        if (m ? m.buildLeft === 0 : !world.moduleRoom(b, ext)) continue;
        // Laid out again once the module's model is in: until then its seat and link are the placeholder's.
        const key = `${b.id}|${type}|${templates.has(type)}`;
        live.add(key);
        if (this.marks.has(key)) continue;
        const size = (DEFS[type] as BuildingDef).size;
        const [x, z] = [b.tx + dx + size / 2, b.ty + dy + depthOf(DEFS[type] as BuildingDef) / 2];
        const g = new Group();
        g.position.set(x, heightAt(this.map, x, z), z);
        const seat = new Group();
        seat.applyMatrix4(moduleSeat(type));
        seat.position.y = 0; // on the ground, whatever the model's own lift
        seat.add(HEXES[type] ? hexMark(HEXES[type], ext, b.type === 'trone' ? [b.tx + (b.def as BuildingDef).size / 2 - x, b.ty + (b.def as BuildingDef).size / 2 - z] : undefined) : mark(size * 0.9, ext));
        g.add(seat);
        // Linked to the building from the start, as the module will be, by the module's own link (the user 15/12:
        // « Les plates-formes doivent déjà être reliées au bâtiment principal », then « reliées en marbre »).
        const link = moduleLink(type);
        if (link) g.add(link);
        this.scene.add(g);
        const placed: Placed = { g, host: b.id, ext, link };
        // Its glyph out of the cut (a basic material, which the cut's shader does not fit): lit once its slab stands.
        if (b.buildLeft > 0) placed.rise = materialise(g, g, 'glyph');
        this.marks.set(key, placed);
        PLACE_MARKS.set(b.id, [...(PLACE_MARKS.get(b.id) ?? []), g]);
      }
    }
    for (const [key, placed] of this.marks) {
      if (live.has(key)) continue;
      const { g } = placed;
      if (placed.rise) materialiseEnd(placed.rise);
      if (placed.glyph) (placed.glyph.material as Material).dispose();
      g.removeFromParent();
      g.traverse((o) => (o as Mesh).geometry?.dispose());
      this.marks.delete(key);
      const id = Number(key.split('|')[0]);
      const left = (PLACE_MARKS.get(id) ?? []).filter((o) => o !== g);
      if (left.length) PLACE_MARKS.set(id, left);
      else PLACE_MARKS.delete(id);
    }
  }

  /** Each frame: the marks rising with their building (425), those a module rises on (428). */
  private animate(world: World): void {
    for (const placed of this.marks.values()) {
      const b = world.entities.get(placed.host);
      if (!b) continue;
      if (placed.rise) {
        const p = progress(b);
        // Their skeleton with the building's (its first 30 %), their marble over the next tenth.
        const k = p < 0.3 ? p : 0.3 + ((p - 0.3) / 0.1) * 0.7;
        placed.g.visible = k > 0;
        materialiseStep(placed.rise, Math.min(1, Math.max(0, k)), placed.g.position.y);
        const glyph = placed.g.getObjectByName('glyph');
        if (glyph) glyph.visible = k >= 1;
        if (p >= 1) {
          materialiseEnd(placed.rise);
          placed.rise = undefined;
          placed.g.visible = true;
        }
      }
      const m = b.buildLeft === 0 ? world.moduleOf(b, placed.ext) : undefined;
      if (!m || m.buildLeft === 0) continue;
      // The module's own link hidden while it rises (units.ts): this one stands for it.
      if (!placed.glyph) {
        let glyph: Mesh | undefined;
        placed.g.traverse((o) => {
          if (o.userData.glyph) glyph = o as Mesh;
        });
        if (glyph) glyph.material = (glyph.material as Material).clone();
        placed.glyph = glyph;
      }
      if (placed.glyph) (placed.glyph.material as MeshBasicMaterial).opacity = Math.max(0, 1 - progress(m) / 0.3);
    }
  }
}
