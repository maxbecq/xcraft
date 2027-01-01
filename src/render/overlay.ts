import { Vector3, type Camera } from 'three';
import { type BuildingDef, type UnitDef } from '../data';
import { type GameMap, airLift, heightAt } from '../map';
import { FP } from '../sim/fixed';
import { type Entity, type Order, type World, soars } from '../sim/world';
import { stoppedOffCreep } from '../sim/buildings';
import { marksOf } from './marks';
import { RING_OFFSET, ringRadius } from './units';
import { ADJUSTED, planeAt, TILE_PX } from '../adjusted';
import { GLYPHS, Z_GLYPHS } from '../game/glyphs';
import { css, orderColor, palette } from '../access';
import { DIEUX_GLYPHS, HUMAINS_GLYPHS, ISDARIS_GLYPHS } from '../game/glyphs-camps';

/** Bars held lower than a model's top (height above the ground): the Fable Obélisque's tip, 6.9 up, left its bar
 * off the screen at the usual zoom (QA B2, 2026-11-27): it sits on the shaft, above the terrace, instead. */
const BAR_CAP: Record<string, number> = { obelisque: 3.4 };
/** The bars of the small units of the Z and the Humains, in tiles: height above the ground (or above the height they fly at)
 * and width. The height a little over the model at rest facing the camera, the width about nine tenths of its drawn one, between
 * its front and its side (the user, 28/12: across the Légionnaire, then « trop hautes » and « pas à la taille de l'unité en
 * largeur »). A weapon or a tail may cross it as the unit turns. */
export const SMALL_BAR: Record<string, [number, number]> = {
  drone: [1.15, 0.77], dronecombat: [1.4, 1.1], quadripode: [1.7, 1.5], coleoptere: [2.42, 2.1], zespion: [0.93, 0.87],
  serf: [1.6, 0.77], auxiliaire: [1.34, 0.75], legionnaire: [1.72, 0.65], soigneur: [1.7, 0.6], phalangiste: [1.67, 0.7], bourdon: [2.45, 1.5],
  alchimiste: [1.6, 0.6], minechimique: [0.68, 0.88], minealchimique: [1.13, 0.88], cadavre: [1.43, 0.58], belluaire: [2.84, 1.6],
};
/** From this radius (tiles) a unit of the Z or the Humains has a bar as wide as itself: the Hexapode, the Dirigeable and up. */
const BIG_UNIT = 0.6;
/** How far back from its middle the Plate-forme's bar clears (tiles): its deck's far corner and the arm there. */
const PLATFORM_FAR = 0.95;
/** How much thicker the bars over things are on a touch screen. */
const THICK = 1.4;

/**
 * The Dieux's frame round their stacked bars (x, y, w, h: its outer edge, CSS px): 2 px of gold where the dark outline
 * was, light at the top and deep at the bottom, a bright glint along its top edge (reference of 05/12).
 */
export function goldFrame(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number): void {
  const g = ctx.createLinearGradient(0, y, 0, y + h);
  g.addColorStop(0, '#fff1b0');
  g.addColorStop(0.3, '#e2b347');
  g.addColorStop(1, '#8c5f1c');
  ctx.strokeStyle = g;
  ctx.lineWidth = 2;
  ctx.strokeRect(x + 1, y + 1, w - 2, h - 2);
  ctx.fillStyle = 'rgba(255, 252, 230, 0.9)';
  ctx.fillRect(x + 2, y, Math.max(0, w * 0.55 - 2), 1);
}

/** Pictograms of the lasting effects (style c), by their mark's key. */
const MARK_GLYPHS: Record<string, string> = { ...GLYPHS, ...Z_GLYPHS, ...HUMAINS_GLYPHS, ...ISDARIS_GLYPHS, ...DIEUX_GLYPHS, invuln: 'M12 3l7 3v6c0 5-3 8-7 9-4-1-7-4-7-9V6z' };
const paths = new Map<string, Path2D>();

/** Where a producer's rally line ends (tiles): on the thing its rally follows while we see it; under the fog, on the
 * point it was set on, as its flag (Codex, 2026-11-29: the line gave away a hidden foe). None without a rally point. */
export function rallyEnd(e: Entity, world: World, sees: (e: Entity) => boolean): [number, number] | undefined {
  if (!e.rally) return undefined;
  const on = e.rallyTarget ? world.entities.get(e.rallyTarget) : undefined;
  return on && sees(on) ? [on.x / FP, on.y / FP] : [e.rally.x / FP, e.rally.y / FP];
}

/** A queued order's kind, for its colour and the shape of its waypoint. */
type StopKind = 'move' | 'attack' | 'patrol' | 'build' | 'cast' | 'gather';
/** Each kind its colour and shape, so neither alone tells them apart: green to go, red to fight, blue to patrol,
 * orange to build or repair, violet for an ability, gold to gather. */
const STOP_STYLE: Record<StopKind, { color: string; shape: 'dot' | 'diamond' | 'ring' | 'square' | 'star' }> = {
  move: { color: '#4dff6a', shape: 'dot' },
  attack: { color: '#ff6a4a', shape: 'diamond' },
  patrol: { color: '#5ab4ff', shape: 'ring' },
  build: { color: '#ffa040', shape: 'square' },
  cast: { color: '#c890ff', shape: 'star' },
  gather: { color: '#ffd860', shape: 'dot' },
};

/** Where an order leads (tiles) and its kind; null when its target is gone. */
/** Small outlined text, centred on (x, y). */
function crewText(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, colour: string): void {
  ctx.font = '700 12px system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'rgba(0,0,0,0.85)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = colour;
  ctx.fillText(text, x, y);
}

function orderStop(world: World, o: Order): { x: number; z: number; kind: StopKind } | null {
  const at = (id: number, kind: StopKind) => {
    const t = world.entities.get(id);
    return t ? { x: t.x / FP, z: t.y / FP, kind } : null;
  };
  switch (o.kind) {
    case 'move': return { x: o.x / FP, z: o.y / FP, kind: 'move' };
    case 'attackMove': return { x: o.x / FP, z: o.y / FP, kind: o.back ? 'patrol' : 'attack' };
    case 'cast': return { x: o.x / FP, z: o.y / FP, kind: 'cast' };
    case 'build': return { x: o.tx + 0.5, z: o.ty + 0.5, kind: 'build' };
    case 'attack': return at(o.target, 'attack');
    case 'construct': case 'repair': return at(o.target, 'build');
    case 'gather': return at(o.target, 'gather');
    case 'enter': case 'heal': case 'follow': return at(o.target, 'move');
  }
}

/** A unit's orders in turn, the one under way first: index = the `slot` an `unqueue` command takes. */
export const orderStops = (world: World, e: Entity) => (e.order ? [e.order, ...e.next] : e.next).map((o) => orderStop(world, o));

/** A rally point's colour: the line to it. */
const RALLY_COLOR = '#7fe8ff';
/** How fast the rally line's dashes march towards the point (tiles a second). */
const RALLY_MARCH = 1;

/** 2D layer over the 3D view: health bars of selected and wounded entities, order paths, a resource's amount. */
export class Overlay {
  readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly v = new Vector3();
  private readonly right = new Vector3();
  /** Away from the camera, level with the ground. */
  private readonly back = new Vector3();
  private readonly a = new Vector3();
  private readonly b = new Vector3();
  /** Order feedback: where the last right-clicks / taps landed, fading out. */
  private marks: { x: number; z: number; label: string; t0: number }[] = [];

  constructor(private readonly map: GameMap) {
    this.canvas.className = 'overlay';
    this.ctx = this.canvas.getContext('2d')!;
  }

  /** Alt held: every bar shows, unhurt too. */
  showAll = false;
  /** The touch interface: bars a little thicker (the user, 06/12), heights × THICK. */
  thick = false;
  /** Shift held: the selected units' orders show as a path of waypoints. */
  showQueue = false;
  /** Setting a rally point: where the cursor is (tiles), which the selected producers' lines go to instead. */
  rallyTo: { x: number; z: number } | null = null;

  /** Model top in world coordinates, so the bars clear the silhouette. */
  top: (id: number, built: boolean) => number | undefined = () => undefined;
  /** How far a body is drawn off its place (units.ts barShift): its bars go with it. */
  shift: (id: number) => [number, number] = () => [0, 0];

  /** How high over the ground a small unit's bar sits (a touch screen keeps the fixed height). */
  private unitBar(e: Entity): number {
    return (this.thick ? undefined : SMALL_BAR[e.type]?.[0]) ?? 1.05;
  }

  /** Where the middle of a life bar set on the model page stands (its module's own seat is in the setting), and the pixels a tile spans. */
  private barSpot(camera: Camera, e: Entity, x: number, z: number, w: number, h: number): { x: number; y: number; k: number } {
    const [kx, kz] = RING_OFFSET[e.type] ?? [0, 0];
    const { x: px, y: py, k } = planeAt(camera, this.map, e, x - kx, z - kz, w, h);
    const set = ADJUSTED[e.type].barres!;
    return { x: px + set.x * k, y: py - set.y * k, k };
  }

  /** Style c: a row of round badges above each unit under a lasting effect, its pictogram on its colour. */
  private badges(world: World, camera: Camera, sees: (e: Entity) => boolean, alpha: number, w: number, h: number): void {
    const ctx = this.ctx;
    const R = 9;
    for (const e of world.entities.values()) {
      if (e.def.kind === 'resource' || e.inside || e.hp <= 0) continue;
      const marks = marksOf(e);
      if (!marks.length || !sees(e)) continue;
      const [ox, oz] = this.shift(e.id);
      const x = (e.px + (e.x - e.px) * alpha) / FP + ox;
      const z = (e.py + (e.y - e.py) * alpha) / FP + oz;
      const size = e.def.kind === 'building' ? (e.def as BuildingDef).size : 0;
      // Above the model as drawn, not inside a tall one (the Kit Détection's radar over a socle, the user 07/12).
      const top = this.top(e.id, e.buildLeft === 0);
      const base = heightAt(this.map, x, z) + (size ? 1.2 + size * 0.45 : 1.05) + (soars(e) ? airLift(this.map, x, z) : 0);
      // Over a small unit's raised bar too.
      const bar = this.unitBar(e) > 1.05 ? base - 1.05 + this.unitBar(e) + 0.2 : base;
      this.v.set(x, Math.max(base, bar, top !== undefined ? top + 0.45 : base), z).project(camera);
      const sx = ((this.v.x + 1) / 2) * w;
      const sy = ((1 - this.v.y) / 2) * h - 12;
      if (sx < -50 || sy < -20 || sx > w + 50 || sy > h + 20) continue;
      const shown = marks.slice(0, 3);
      for (const [i, mk] of shown.entries()) {
        const cx = sx + (i - (shown.length - 1) / 2) * (R * 2 + 3);
        ctx.beginPath();
        ctx.arc(cx, sy, R, 0, Math.PI * 2);
        ctx.fillStyle = `#${mk.color.toString(16).padStart(6, '0')}`;
        ctx.fill();
        ctx.lineWidth = 2;
        ctx.strokeStyle = mk.good ? 'rgba(20,24,30,0.9)' : '#5a0c0c';
        ctx.stroke();
        const d = MARK_GLYPHS[mk.key];
        if (!d) continue;
        let p = paths.get(d);
        if (!p) paths.set(d, (p = new Path2D(d)));
        ctx.save();
        ctx.translate(cx - R * 0.62, sy - R * 0.62);
        ctx.scale((R * 1.24) / 24, (R * 1.24) / 24);
        ctx.lineWidth = 2.6;
        ctx.lineJoin = ctx.lineCap = 'round';
        ctx.strokeStyle = '#141820';
        ctx.stroke(p);
        ctx.restore();
      }
    }
  }

  draw(world: World, camera: Camera, selected: ReadonlySet<number>, sees: (e: Entity) => boolean, alpha: number): void {
    // Never over 2: a phone at 3 had six times the 3D view's pixels to clear and compose for thin bars.
    const dpr = Math.min(2, window.devicePixelRatio);
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (this.canvas.width !== w * dpr || this.canvas.height !== h * dpr) {
      this.canvas.width = w * dpr;
      this.canvas.height = h * dpr;
      // Sized like the 3D view, in pixels: on phones 100vh is taller than the visible window.
      this.canvas.style.width = `${w}px`;
      this.canvas.style.height = `${h}px`;
    }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    this.right.setFromMatrixColumn(camera.matrixWorld, 0); // the screen's horizontal, in the world
    this.back.setFromMatrixColumn(camera.matrixWorld, 2).negate().setY(0).normalize();
    this.badges(world, camera, sees, alpha, w, h);
    let slots: Set<number> | undefined; // the buildings holding a materialisation slot, looked for once a frame at most
    for (const e of world.entities.values()) {
      if (e.def.kind === 'resource' || !e.maxHp || e.inside) continue;
      // A Z building stopped off its creep (équilibreur 22/11) says so above its bar, always.
      const off = stoppedOffCreep(world, e);
      if (!off && !this.showAll && !selected.has(e.id) && e.hp >= e.maxHp && e.shield >= e.maxShield) continue;
      if (!sees(e)) continue;
      const size = e.def.kind === 'building' ? (e.def as BuildingDef).size : 0;
      const [ox, oz] = this.shift(e.id);
      const x = (e.px + (e.x - e.px) * alpha) / FP + ox;
      const z = (e.py + (e.y - e.py) * alpha) / FP + oz;
      // A building's bar sits just above its model's real top (a tower is far taller than its footprint says); so does
      // a unit of the Dieux, whose models stand two to four tiles tall (its bar was in the middle of its body).
      const tall = !size && (e.def as UnitDef).faction === 'dieux';
      // The large units of the Z and the Humains as the Isdaris's (the user, 22/12, point 477: a tiny bar on a Mastodonte):
      // as wide as the unit, so above it, not across it. The small ones have theirs from SMALL_BAR.
      const big = !size && !this.thick && ((e.def as UnitDef).faction === 'z' || (e.def as UnitDef).faction === 'humains') && (e.def as UnitDef).radius >= BIG_UNIT;
      const wide = big || (e.def.kind === 'unit' && e.def.faction === 'isdaris');
      const top = size ? this.top(e.id, e.buildLeft === 0) : tall || wide ? this.top(e.id, true) : undefined;
      const capped = top !== undefined && BAR_CAP[e.type] !== undefined ? Math.min(top, heightAt(this.map, x, z) + BAR_CAP[e.type]) : top;
      const y = capped !== undefined ? capped + 0.25 : heightAt(this.map, x, z) + (size ? 1.2 + size * 0.45 : this.unitBar(e)) + (soars(e) ? airLift(this.map, x, z) : 0);
      this.v.set(x, y, z).project(camera);
      if (this.v.z > 1) continue;
      let sx = ((this.v.x + 1) / 2) * w;
      let sy = ((1 - this.v.y) / 2) * h;
      // A flying Isdaris (or large flyer) is wide and seen from above: its far rim shows higher on screen than its top's middle, and hid
      // the bar (the user, 19/12, point 383). The bar clears that rim, as far back as its selection ring.
      if (wide && soars(e)) {
        const far = this.a.set(x, y, z).addScaledVector(this.back, ringRadius(e)).project(camera);
        sy = Math.min(sy, ((1 - far.y) / 2) * h);
      }
      // The Z Plate-forme is wide and flat: its bar crossed its deck's far corner and the arm there (the user, 22/12, point
      // 476). It clears them.
      if (e.type === 'plateforme' && !this.thick) {
        const far = this.a.set(x, y, z).addScaledVector(this.back, PLATFORM_FAR).project(camera);
        sy = Math.min(sy, ((1 - far.y) / 2) * h);
      }
      if (sx < -50 || sy < -20 || sx > w + 50 || sy > h + 20) continue;
      // A building's bar spans most of its footprint as drawn on screen (a size × size diamond, √2·size wide),
      // so it scales with the building and the zoom; so do the small units' (SMALL_BAR), but on a touch screen: a fixed small bar.
      // A unit of the Dieux's spans most of its width (twice its radius), never less than the usual small bar.
      // A unit of the Isdaris's spans most of its selection ring (the user, 19/12, point 383: as wide as the unit and its ring).
      let bw = 26;
      const small = this.thick ? undefined : SMALL_BAR[e.type]?.[1];
      if (size || tall || wide || small) {
        const a = this.a.set(x, 0, z).project(camera);
        const b = this.b.set(x, 0, z).add(this.right).project(camera);
        const perTile = Math.hypot(((b.x - a.x) / 2) * w, ((b.y - a.y) / 2) * h); // pixels per world unit, across
        bw = size ? Math.max(30, 0.7 * Math.SQRT2 * size * perTile) : Math.max(26, (small ?? 0.7 * 2 * (tall ? (e.def as UnitDef).radius : ringRadius(e))) * perTile);
      }
      const k = this.thick ? THICK : 1;
      const bh = Math.round(k * (size || tall || wide || small ? Math.max(3, Math.min(6, bw / 30)) : 3)); // thicker on the big ones
      // (a touch screen keeps its small bars)
      const set = this.thick && !(size || tall || wide) ? undefined : ADJUSTED[e.type]?.barres;
      if (set) {
        const at = this.barSpot(camera, e, x, z, w, h);
        bw = Math.max(Math.min(size ? 30 : 26, set.w * TILE_PX), set.w * at.k);
        if (!e.buildLeft) (sx = at.x), (sy = at.y - bh / 2); // a site's rise with its walls
      }
      const f = Math.max(0, e.hp / e.maxHp);
      // The dark outline round each bar (CSS px, so scaled by the canvas's devicePixelRatio): 2, was 1 (the user's
      // choice of 2026-11-28). Stacked bars share their outline's edge.
      const O = 2;
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(sx - bw / 2 - O, sy - O, bw + 2 * O, bh + 2 * O);
      const hp = palette().hp; // green, yellow, red, or the colour-blind palette's (access.ts)
      ctx.fillStyle = css(f > 0.6 ? hp[0] : f > 0.3 ? hp[1] : hp[2]);
      ctx.fillRect(sx - bw / 2, sy, bw * f, bh);
      if ((e.def as UnitDef).levels) {
        // A god's level: as many gold notches after the bar.
        ctx.fillStyle = '#f2c14e';
        for (let i = 0; i < e.lvl; i++) ctx.fillRect(sx + bw / 2 + 2 + O + i * 4, sy - O, 2, bh + 2 * O);
      }
      const mana = selected.has(e.id) ? world.manaOf(e) : undefined;
      // The Dieux (the user, 05/12): their bars stacked with no gap, in one gold frame lit along its top.
      const gold = (e.def as UnitDef | BuildingDef).faction === 'dieux';
      /** Where the next bar under the hp bar starts (its fill's top). */
      let under = gold ? sy + bh : sy + bh + 2 * O;
      /** A bar's dark ground: round it, or, in a gold frame, under the bar above with no gap. */
      const ground = (y: number, hh: number) => {
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        if (gold) ctx.fillRect(sx - bw / 2 - O, y, bw + 2 * O, hh + O);
        else ctx.fillRect(sx - bw / 2 - O, y - O, bw + 2 * O, hh + 2 * O);
      };
      if (mana) {
        // A selected caster's own energy (fiches 2010): a violet bar under the hp bar, as in SC2.
        const mh = Math.max(2, bh - 1);
        if (gold && set?.energie) ground(under, set.energie); // the frame holds them both
        under += set?.energie ?? 0;
        ground(under, mh);
        ctx.fillStyle = '#b07cff';
        ctx.fillRect(sx - bw / 2, under, (bw * e.mana) / (mana[0] * FP), mh);
        under += gold ? mh : mh + O;
      }
      // The production bars (materialisation, training) stand apart from the hp and energy bars, a gap below, each in its
      // own dark plate (the user, 12/12, point 290): the frame of the Dieux closes on the life bars alone.
      const lifeEnd = under;
      const MAKING_GAP = 4;
      let apart = false;
      // The count of workers stands under the bar (drawCrews): the production bars start below it.
      const bDef = e.def as BuildingDef;
      const crewLine = e.owner === this.player && e.def.kind === 'building' && e.buildLeft === 0 && (bDef.dropoff || (bDef.energyRate && bDef.bunker)) ? 14 : 0;
      const detach = () => {
        if (!apart) (apart = true), (under = (gold ? lifeEnd + 2 * O : lifeEnd) + MAKING_GAP + crewLine);
      };
      const plate = (y: number, hh: number) => {
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.fillRect(sx - bw / 2 - O, y - O, bw + 2 * O, hh + 2 * O);
      };
      if (e.owner === this.player && bDef.power && bDef.faction === 'isdaris' && (slots ??= new Set(world.buildZones(this.player).flatMap((z) => z.map((b) => b.id)))).has(e.id)) {
        // The materialisation (the user, 09/12): each slot under its own building, Obélisque or Émetteur (backlog 515),
        // filling in teal while it rests, full and bright once it may materialise again.
        const ph = Math.round(2 * k);
        detach();
        under += set?.materialisation ?? 0;
        plate(under, ph);
        const f = this.rested(`${e.id}`, e.spellCd.materialisation ?? 0, world.tick);
        ctx.fillStyle = f >= 1 ? '#9ffff0' : '#2fb3a3';
        ctx.fillRect(sx - bw / 2, under, bw * f, ph);
        under += ph + 2 * O;
      }
      const making = e.owner === this.player && e.buildLeft === 0 && e.queue.length > 0;
      if (making) {
        // Our building at work (a unit or a research), or a god summoning: how far the first in its queue has come, in
        // amber, and how many wait behind it (the user's choice of 2026-11-28); read as the panel reads it.
        const ph = Math.round(2 * k);
        const done = Math.min(1, Math.max(0, 1 - e.trainLeft / Math.max(1, world.trainTime(e, e.queue[0]))));
        detach();
        under += set?.production ?? 0;
        plate(under, ph);
        ctx.fillStyle = '#ffb43a';
        ctx.fillRect(sx - bw / 2, under, bw * done, ph);
        if (e.queue.length > 1) {
          ctx.font = '700 10px system-ui, sans-serif';
          ctx.textAlign = 'left';
          ctx.lineWidth = 3;
          ctx.strokeStyle = 'rgba(0,0,0,0.85)';
          ctx.strokeText(`+${e.queue.length - 1}`, sx + bw / 2 + O + 3, under + 4);
          ctx.fillStyle = '#ffe7b0';
          ctx.fillText(`+${e.queue.length - 1}`, sx + bw / 2 + O + 3, under + 4);
        }
      }
      if (gold) goldFrame(ctx, sx - bw / 2 - O, sy - O, bw + 2 * O, lifeEnd - sy + 2 * O);
      if (off) {
        ctx.font = `600 ${Math.round(Math.max(11, Math.min(15, bw / 7)))}px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = 'rgba(0,0,0,0.85)';
        ctx.strokeText('HORS CREEP', sx, sy - 6);
        ctx.fillStyle = '#ff8a5a';
        ctx.fillText('HORS CREEP', sx, sy - 6);
      }
      if (e.maxShield) {
        // Psychic shield: a blue bar above the hp bar.
        const sh = Math.max(2, bh - 1);
        sy -= set?.bouclier ?? 0;
        ctx.fillStyle = 'rgba(0,0,0,0.7)';
        ctx.fillRect(sx - bw / 2 - O, sy - sh - 3 * O, bw + 2 * O, sh + 2 * O);
        ctx.fillStyle = '#6ac8ff';
        ctx.fillRect(sx - bw / 2, sy - sh - 2 * O, (bw * e.shield) / e.maxShield, sh);
      }
    }
    this.drawCrews(world, camera, selected, sees, alpha, w, h);
    this.drawRallies(world, camera, selected, sees, w, h);
    if (this.showQueue) this.drawQueue(world, camera, selected, w, h);
    this.drawMarks(camera, w, h);
  }

  /**
   * The crew at work (point 291, as in SC2): under the life bar of each of our drop-off buildings, the workers mining its fields on the
   * best number for them (two to a field: one mines while the other walks); under the bar of a building that works an
   * energy well with workers inside, those inside on its places. Drawn whether or not its bars are.
   */
  private drawCrews(world: World, camera: Camera, selected: ReadonlySet<number>, sees: (e: Entity) => boolean, alpha: number, w: number, h: number): void {
    if (this.player < 0) return;
    const bases: Entity[] = [];
    const wells: Entity[] = [];
    for (const e of world.entities.values()) {
      if (e.owner !== this.player || e.def.kind !== 'building' || e.buildLeft > 0 || e.hp <= 0 || e.inside) continue;
      if ((e.def as BuildingDef).dropoff) bases.push(e);
      else if ((e.def as BuildingDef).energyRate && (e.def as BuildingDef).bunker) wells.push(e);
    }
    if (!bases.length && !wells.length) return;
    const crew = new Map<number, number>();
    const fields = world.listed().fields;
    for (const u of world.entities.values()) {
      if (u.owner !== this.player || u.order?.kind !== 'gather' || u.hp <= 0) continue;
      const f = world.entities.get(u.order.target);
      if (!f) continue;
      let best: Entity | undefined;
      let bestD = Infinity;
      for (const b of bases) {
        const d = (b.x - f.x) ** 2 + (b.y - f.y) ** 2;
        if (d < bestD) [best, bestD] = [b, d];
      }
      if (best) crew.set(best.id, (crew.get(best.id) ?? 0) + 1);
    }
    const label = (e: Entity, text: string, colour: string): void => {
      // Point 300: the count shows only while its building is selected.
      if (!selected.has(e.id) || !sees(e) || !e.maxHp) return;
      const size = (e.def as BuildingDef).size;
      const [ox, oz] = this.shift(e.id);
      const x = (e.px + (e.x - e.px) * alpha) / FP + ox;
      const z = (e.py + (e.y - e.py) * alpha) / FP + oz;
      const top = this.top(e.id, true);
      const capped = top !== undefined && BAR_CAP[e.type] !== undefined ? Math.min(top, heightAt(this.map, x, z) + BAR_CAP[e.type]) : top;
      const y = capped !== undefined ? capped + 0.25 : heightAt(this.map, x, z) + 1.2 + size * 0.45;
      this.v.set(x, y, z).project(camera);
      if (this.v.z > 1) return;
      let sx = ((this.v.x + 1) / 2) * w;
      let sy = ((1 - this.v.y) / 2) * h;
      if (sx < -50 || sy < -20 || sx > w + 50 || sy > h + 20) return;
      // The bar's own height (as in draw): the count stands just under it, whatever the building's size.
      const p0 = this.a.set(x, 0, z).project(camera);
      const p1 = this.b.set(x, 0, z).add(this.right).project(camera);
      const bw = Math.max(30, 0.7 * Math.SQRT2 * size * Math.hypot(((p1.x - p0.x) / 2) * w, ((p1.y - p0.y) / 2) * h));
      const bh = Math.round((this.thick ? THICK : 1) * Math.max(3, Math.min(6, bw / 30)));
      if (ADJUSTED[e.type]?.barres) {
        const at = this.barSpot(camera, e, x, z, w, h);
        [sx, sy] = [at.x, at.y - bh / 2];
      }
      crewText(this.ctx, text, sx, sy + bh + 14, colour);
    };
    // A field belongs to the base nearest it, and counts within a worker's reach of 12 tiles.
    const fieldsOf = new Map<number, number>();
    for (const f of fields) {
      if (f.amount <= 0) continue;
      let best: Entity | undefined;
      let bestD = (12 * FP) ** 2;
      for (const b of bases) {
        const d = (b.x - f.x) ** 2 + (b.y - f.y) ** 2;
        if (d < bestD) [best, bestD] = [b, d];
      }
      if (best) fieldsOf.set(best.id, (fieldsOf.get(best.id) ?? 0) + 1);
    }
    for (const b of bases) {
      const near = fieldsOf.get(b.id) ?? 0;
      if (!near) continue;
      const n = crew.get(b.id) ?? 0;
      const best = 2 * near;
      label(b, `Cristaux : ${n}/${best}`, n > best ? '#ffb060' : n === best ? '#9fff9f' : '#e8f6ff');
    }
    for (const b of wells) {
      const n = world.load(b);
      const max = (b.def as BuildingDef).bunker!;
      label(b, `${n}/${max}`, n >= max ? '#9fff9f' : '#e8f6ff');
    }
  }

  /** Each materialisation slot's rest as first seen: its start (tick) and end. The sim keeps only the end. */
  private readonly rests = new Map<string, [number, number]>();

  /**
   * How far a slot's rest has come, 0..1 (1: ready). Its start is the tick its end was first seen at: the frame after it
   * began. shortcut: a rest already running when first seen (a game joined late) starts its bar there, short of right.
   */
  private rested(key: string, end: number, tick: number): number {
    if (end <= tick) return 1;
    let r = this.rests.get(key);
    if (!r || r[1] !== end) this.rests.set(key, (r = [tick, end]));
    return r[1] > r[0] ? (tick - r[0]) / (r[1] - r[0]) : 1;
  }

  /** Whose buildings show their rally line; set by the game (none when watching). */
  player = -1;

  /** An order onto a resource: how much is left in it, rising over it a moment (its mark on the ground: ordermarks.ts). */
  mark(target?: Entity): void {
    if (target?.def.kind !== 'resource') return;
    const label = Number.isFinite(target.amount) ? `${target.def.name} : ${target.amount}` : `${target.def.name} : inépuisable`;
    this.marks.push({ x: target.x / FP, z: target.y / FP, label, t0: performance.now() });
    if (this.marks.length > 6) this.marks.shift();
  }

  /** A ground point (tiles) on screen. */
  private screen(camera: Camera, w: number, h: number, x: number, z: number): [number, number] {
    this.v.set(x, heightAt(this.map, x, z) + 0.05, z).project(camera);
    return [((this.v.x + 1) / 2) * w, ((1 - this.v.y) / 2) * h];
  }

  /** One leg of a dotted path, with a dot where it ends unless told not (or the waypoint's own shape). */
  private leg(px: number, py: number, sx: number, sy: number, color: string, dot: boolean | StopKind = true): void {
    const ctx = this.ctx;
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.75;
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.lineTo(sx, sy);
    ctx.stroke();
    ctx.globalAlpha = 1;
    if (!dot) return;
    const shape = dot === true ? 'dot' : STOP_STYLE[dot].shape;
    ctx.fillStyle = color;
    ctx.beginPath();
    if (shape === 'diamond') [[0, -6], [6, 0], [0, 6], [-6, 0]].forEach(([x, y], i) => (i ? ctx.lineTo(sx + x, sy + y) : ctx.moveTo(sx + x, sy + y)));
    else if (shape === 'square') ctx.rect(sx - 4.5, sy - 4.5, 9, 9);
    else if (shape === 'star') for (let i = 0; i < 8; i++) ctx[i ? 'lineTo' : 'moveTo'](sx + Math.sin((i * Math.PI) / 4) * (i % 2 ? 2.5 : 7), sy - Math.cos((i * Math.PI) / 4) * (i % 2 ? 2.5 : 7));
    else ctx.arc(sx, sy, shape === 'ring' ? 5 : 4, 0, Math.PI * 2);
    if (shape === 'ring') {
      ctx.setLineDash([]);
      ctx.stroke();
      ctx.setLineDash([6, 5]);
    } else {
      ctx.closePath();
      ctx.fill();
    }
  }

  /** The selected units' current and queued orders: a dotted path from each unit through its waypoints. */
  private drawQueue(world: World, camera: Camera, selected: ReadonlySet<number>, w: number, h: number): void {
    const ctx = this.ctx;
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    for (const id of selected) {
      const e = world.entities.get(id);
      if (!e || e.def.kind !== 'unit' || !e.order) continue;
      let [px, py] = this.screen(camera, w, h, e.x / FP, e.y / FP);
      for (const p of orderStops(world, e)) {
        if (!p) continue;
        const [sx, sy] = this.screen(camera, w, h, p.x, p.z);
        this.leg(px, py, sx, sy, css(orderColor(p.kind, parseInt(STOP_STYLE[p.kind].color.slice(1), 16))), p.kind);
        [px, py] = [sx, sy];
      }
    }
    ctx.setLineDash([]);
  }

  /** Each selected producer of ours with a rally point: a dotted cyan line to it, onto the unit or resource it is on
   * if any (the user's choice of 2026-11-28), for as long as it stays selected. */
  private drawRallies(world: World, camera: Camera, selected: ReadonlySet<number>, sees: (e: Entity) => boolean, w: number, h: number): void {
    const ctx = this.ctx;
    const now = performance.now();
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 5]);
    for (const id of selected) {
      const e = world.entities.get(id);
      const preview = this.rallyTo && e?.owner === this.player && !!(e.def as UnitDef).trains?.length;
      if (!preview && (!e?.rally || e.owner !== this.player)) continue;
      const [fx, fz] = [e!.x / FP, e!.y / FP];
      const [tx, tz] = preview ? [this.rallyTo!.x, this.rallyTo!.z] : rallyEnd(e!, world, sees)!;
      const [px, py] = this.screen(camera, w, h, fx, fz);
      const [sx, sy] = this.screen(camera, w, h, tx, tz);
      // The dashes march towards the point, a tile a second; no dot at its end (its flag stands there).
      const perTile = Math.hypot(sx - px, sy - py) / Math.max(0.01, Math.hypot(tx - fx, tz - fz));
      ctx.lineDashOffset = -((now / 1000) * RALLY_MARCH * perTile) % 11;
      this.leg(px, py, sx, sy, RALLY_COLOR, false);
    }
    ctx.lineDashOffset = 0;
    ctx.setLineDash([]);
  }

  private drawMarks(camera: Camera, w: number, h: number): void {
    const ctx = this.ctx;
    const now = performance.now();
    this.marks = this.marks.filter((m) => now - m.t0 < 1200);
    for (const m of this.marks) {
      const k = (now - m.t0) / 1200; // 0 → 1
      const y = heightAt(this.map, m.x, m.z) + 0.05;
      ctx.globalAlpha = 1 - k;
      this.v.set(m.x, y + 1.4 + k * 0.4, m.z).project(camera);
      ctx.font = '700 17px Rajdhani, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      const sx = ((this.v.x + 1) / 2) * w;
      const sy = ((1 - this.v.y) / 2) * h;
      ctx.strokeText(m.label, sx, sy);
      ctx.fillStyle = '#ffd860';
      ctx.fillText(m.label, sx, sy);
      ctx.globalAlpha = 1;
    }
  }
}
