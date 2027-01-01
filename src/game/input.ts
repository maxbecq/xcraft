import { Box3, Plane, Raycaster, Vector2, Vector3, type Bone, type Camera, type Mesh, type Object3D, type SkinnedMesh } from 'three';
import { type GameMap, airLift, heightAt, LEVEL_HEIGHT, MAX_LEVEL } from '../map';
import { FP } from '../sim/fixed';
import { type Command, type Entity, type World, flies, soars } from '../sim/world';
import { type BuildingDef, depthOf, leavesTile, SEE_THROUGH, type UnitDef } from '../data';
import { type Catch, atLeast, godOrNearer, inEllipse, pickAt, ringRect } from './pick';
import { ringRadius } from '../render/units';
import { silhouetted } from '../render/xray';
import { idleWorker } from './ergo';
import { backTo } from './takeback';
import { FIREFOX } from './pointerlock';
import { css, palette, roleOf } from '../access';
import { ADJUSTED, pieceOf, planeAt, TILE_PX } from '../adjusted';

const DRAG_PX = 5;
/** The lowest ground's level, that of a chasm's lips. */
const GROUND = new Plane(new Vector3(0, 1, 0), 0);
/** A unit is caught this far outside the box its model fills on screen, so a click need not land on a thin limb. */
export const PICK_MARGIN_PX = 10;
/** A tap this far off our building's footprint (tiles) still picks it. */
const TAP_BUILDING_MARGIN = 0.3;
/** Its catch is never smaller than this, however far the camera: a small unit stays easy to click. */
export const PICK_MIN_PX = 34;
/** Flesh round a rigged character's bones, in world units: its posed skeleton is what is measured. */
const BONE_PAD = 0.14;
/** Shape-keyed meshes are measured on one vertex in this many (the Drake: some 3 300, a dozen picks a tap). */
const MORPH_STRIDE = 3;
/** The same for a walking Branche (44 000 vertices), read through its bones. */
const BAKED_STRIDE = 32;
const DOUBLE_TAP_MS = 350;
/** A god's catch zone on the ground, as a share of its selection circle's radius: its feet, its trunk (UnitDef.pickFeet
 * for one god apart). */
export const GOD_FEET = 0.6;
/** That zone is never narrower on screen than this, however far the camera (selection study R8, 05/12). */
export const GOD_MIN_PX = 48;
const scratch = new Box3();
/** Whether anything a click may take shows in `o`: not its hidden pieces, its effects, nor a box of hidden material. */
const drawn = (o: Object3D): boolean =>
  o.visible && !o.userData.noPick && (((o as Mesh).isMesh && [(o as Mesh).material].flat().every((m) => m.visible)) || o.children.some(drawn));

interface InputHooks {
  camera: () => Camera;
  terrain: Object3D;
  /** 3D roots of entities, each with userData.id. */
  roots: () => Object3D[];
  /** How far a body is drawn off its place (render/units.ts shift): a box selection takes it where it is drawn. */
  shift?: (id: number) => [number, number];
  issue: (c: Command) => void;
  focus: (x: number, z: number) => void;
  /** Lets the HUD take a click first (e.g. to place a building); true if consumed. */
  click?: (button: number, ground: Vector3 | null, shift: boolean, target?: Entity) => boolean;
  /** Whether the click to come gives an attack (A, then a click), not a spell nor another order. */
  striking?: () => boolean;
  /** An order was given at a ground point (tiles), maybe on an entity: show it. `rally`: it set buildings' rally point. */
  ordered?: (x: number, z: number, target?: Entity, rally?: boolean, attack?: boolean) => void;
  /** Touch: move the camera by a finger drag (pixels) and zoom by a pinch factor. */
  pan: (dx: number, dy: number) => void;
  /** A finger let go of a drag at this speed (pixels per second); 0, 0 when a finger touches down. */
  fling?: (vx: number, vy: number) => void;
  zoom: (factor: number) => void;
  /** Touch: a finger down here takes hold of something the HUD shows on the map (a building's footprint); true if so. */
  grab?: (x: number, y: number) => boolean;
  /** Touch: that finger moved, to this ground point (tiles). */
  drag?: (ground: Vector3 | null) => void;
  /** Touch, trial controls: a long press on one's own thing opens its commands round the finger (true if so); then
   * the finger moves over them, lets go, or the press is taken back. */
  marking?: { start: (x: number, y: number, target: Entity) => boolean; move: (x: number, y: number) => void; end: (x: number, y: number) => void; cancel: () => void };
}

const LONG_PRESS_MS = 400;
const TAP_SLOP_PX = 12;
/** Phones: a finger down again this soon after a tap on bare ground, this near it, draws a selection box as it drags. */
const BOX_TAP_MS = 250;
const BOX_TAP_PX = 40;

/** One drawing of a cursor: SVG strokes on a 32 px box, in a colour, at an opacity (for cross-fades). */
interface Layer {
  color: string;
  shape: string;
  opacity?: number;
  /** Stroke widths of its halo, dark outline and colour (default 5, 3, 1.5). */
  widths?: [number, number, number];
}

/** Cursor image from layers: each a soft halo of its colour, a dark outline, then the colour; hotspot in the middle. */
function cursorOf(...layers: Layer[]): string {
  return cursorSized(32, ...layers);
}

/**
 * A cursor with more room round the same 32-unit grid, at the same scale (one unit, one pixel), `view` pixels
 * wide and centred on the hotspot: the arrow drawn in it lines up with the page's own, so they can cross-fade.
 */
function cursorWide(view: number, ...layers: Layer[]): string {
  const o = 16 - view / 2;
  return cursorSvg(view, `${o} ${o} ${view} ${view}`, layers);
}

/** A cursor drawn on the 32-unit grid and shown `px` pixels wide (browsers take up to 128; 48 shows everywhere we target). */
function cursorSized(px: number, ...layers: Layer[]): string {
  return cursorSvg(px, '0 0 32 32', layers);
}

function cursorSvg(px: number, viewBox: string, layers: Layer[]): string {
  const draw = ({ color, shape, opacity = 1, widths: [halo, dark, line] = [5, 3, 1.5] }: Layer) =>
    `<g opacity='${opacity.toFixed(2)}'><g stroke='${color}' stroke-width='${halo}' opacity='.45' filter='url(#h)'>${shape}</g><g stroke='#000' stroke-width='${dark}' opacity='.7'>${shape}</g><g stroke='${color}' stroke-width='${line}'>${shape}</g></g>`;
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${px}' height='${px}' viewBox='${viewBox}'><defs><filter id='h' x='-20%' y='-20%' width='140%' height='140%'><feGaussianBlur stdDeviation='1.4'/></filter></defs><g fill='none' stroke-linecap='round' stroke-linejoin='round'>${layers.map(draw).join('')}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${px / 2} ${px / 2}, default`;
}

/**
 * The game's arrow: a hollow gold command triangle pointing up-left (the user's choice of 05/12, « B · Appuyé »):
 * a 2.2 stroke, a 45° point, 11.5 long. Its vertex sits half a stroke down its axis, so the gold line's very point
 * falls on the hotspot (16, 16).
 */
const ARROW_TRIANGLE: [number, number][] = [[16.42, 17.02], [25.22, 25.82], [16.42, 29.46]];
const ARROW: Layer = { color: '#e8b64a', widths: [5.6, 3.8, 2.2], shape: `<path d='M${ARROW_TRIANGLE.map(([x, y]) => `${x} ${y}`).join('L')}Z'/>` };
// The arrow everywhere outside the map's own cursors (menus, console); buttons keep their hand.
document.documentElement.style.setProperty('--arrow', cursorOf(ARROW));
/** Over the minimap: a gold viewfinder, the corners of the camera's view framing a dot (where it will look). */
const VIEWFINDER: Layer = { color: '#e8b64a', shape: "<path d='M6 13V9H10M22 9H26V13M26 19V23H22M10 23H6V19'/><circle cx='16' cy='16' r='1.6' fill='#e8b64a'/>" };
document.documentElement.style.setProperty('--minimap', cursorOf(VIEWFINDER));

/**
 * Corner brackets of a ground square seen in isometric view: a 2:1 diamond, `w` from centre to side corner,
 * turned by `turn` radians on the ground.
 */
function isoCorners(w: number, turn = 0): string {
  const arm = 0.26; // bracket arm, as a share of the square's side
  const p = Array.from({ length: 4 }, (_, k) => {
    const a = turn - Math.PI / 2 + (k * Math.PI) / 2;
    return [16 + w * Math.cos(a), 16 + (w / 2) * Math.sin(a)];
  });
  const f = (v: number) => v.toFixed(2);
  return `<path d='${p
    .map(([cx, cy], k) => {
      const [[ax, ay], [bx, by]] = [p[(k + 3) % 4], p[(k + 1) % 4]];
      return `M${f(cx + (ax - cx) * arm)} ${f(cy + (ay - cy) * arm)}L${f(cx)} ${f(cy)}L${f(cx + (bx - cx) * arm)} ${f(cy + (by - cy) * arm)}`;
    })
    .join('')}'/>`;
}

const cursorCache = new Map<string, string[]>();
const steady = new Map<string, string>();
const cached = (key: string, make: () => string[]) => cursorCache.get(key) ?? cursorCache.set(key, make()).get(key)!;

/**
 * Over something selectable (SC1 lens), "orbit": corner brackets turning slowly on the ground (a quarter turn a loop)
 * round a faint flat orbit, two satellites going round it with comet tails, a dot in the middle.
 */
const HOVER_FRAMES = 32;
const ORBIT_R = 12;
/** Point on the ground ellipse of radius `r` at angle `a`, on the 32-unit grid. */
const onGround = (r: number, a: number) => `${(16 + r * Math.cos(a)).toFixed(2)} ${(16 + (r / 2) * Math.sin(a)).toFixed(2)}`;
function orbitShape(f: number): string {
  const th = (f / HOVER_FRAMES) * 2 * Math.PI;
  let s = `${isoCorners(HOVER_W, (f / HOVER_FRAMES) * (Math.PI / 2))}<ellipse cx='16' cy='16' rx='${ORBIT_R}' ry='${ORBIT_R / 2}' opacity='.35'/><circle cx='16' cy='16' r='.5'/>`;
  for (const [off, r] of [[0, 0.7], [Math.PI, 0.4]]) {
    const a = th + off;
    for (let i = 0; i < 10; i++) s += `<path opacity='${((1 - i / 10) ** 1.5).toFixed(2)}' d='M${onGround(ORBIT_R, a - 0.11 * (i + 1))}L${onGround(ORBIT_R, a - 0.11 * i)}'/>`;
    const [x, y] = onGround(ORBIT_R, a).split(' ');
    s += `<circle cx='${x}' cy='${y}' r='${r}'/>`;
  }
  return s;
}
const hoverLayers = (color: string): Layer[] => Array.from({ length: HOVER_FRAMES }, (_, f) => ({ color, shape: orbitShape(f) }));
/** Hover brackets: their half-width, and the cursor box that holds them (wider than the usual 32 px). */
const HOVER_W = 20;
const HOVER_BOX = 48;

/** Aiming an attack or an ability: a reticle lying on the ground, its four ticks turning round it. */
const aimFrames = (color: string) =>
  cached(`aim${color}`, () =>
    Array.from({ length: 8 }, (_, f) => {
      let ticks = '';
      for (let k = 0; k < 4; k++) {
        const a = ((f / 8 + k) * Math.PI) / 2;
        const [c, s] = [Math.cos(a), Math.sin(a)];
        ticks += `M${(16 + 13 * c).toFixed(2)} ${(16 + 6.5 * s).toFixed(2)}L${(16 + 7.5 * c).toFixed(2)} ${(16 + 3.75 * s).toFixed(2)}`;
      }
      return cursorOf({ color, shape: `<ellipse cx='16' cy='16' rx='10' ry='5'/><path d='${ticks}'/><ellipse cx='16' cy='16' rx='1.2' ry='0.6'/>` });
    }),
  );

/** Right-click order given: green brackets snapping shut on the spot. */
const orderFrames = () => cached('order', () => [14, 10.5, 7, 4].map((w) => cursorOf({ color: '#4dff6a', shape: isoCorners(w) })));
/** Edge scrolling: twin gold chevrons pointing the way the map scrolls, pushing outwards again and again. */
const EDGE_ANGLE: Record<string, number> = { e: 0, se: 45, s: 90, sw: 135, w: 180, nw: 225, n: 270, ne: 315 };
const edgeFrames = (edge: string) =>
  cached(`edge${edge}`, () =>
    Array.from({ length: 6 }, (_, f) =>
      cursorSized(48, { color: '#e8b64a', shape: `<g transform='rotate(${EDGE_ANGLE[edge]} 16 16) translate(${(f * 0.9).toFixed(1)} 0)'><path d='M10 9L17 16L10 23'/><path d='M3 11.5L7.5 16L3 20.5' opacity='.55'/></g>` }),
    ),
  );
/**
 * Dragging the map (right or middle button held): four arrows lying on the ground round a ring, in the 2:1
 * isometric squash of the hover brackets and the attack reticle (half as long front to back as side to side).
 */
const GRAB = cursorSized(44, {
  color: '#e8b64a',
  shape:
    "<path d='M21 16H30M27 14.2L30 16L27 17.8M11 16H2M5 14.2L2 16L5 17.8M16 13.6V8.5M12.4 10L16 8.5L19.6 10M16 18.4V23.5M12.4 22L16 23.5L19.6 22'/><ellipse cx='16' cy='16' rx='4.6' ry='2.3'/>",
});
/** Cross-fade between the arrow and the hover brackets (and between hover colours), in ms. */
const FADE_MS = 180;
const ORDER_FRAME_MS = 70;
type TouchMode = 'pending' | 'pan' | 'box' | 'pinch' | 'held' | 'marking';
type ViewRect = Pick<DOMRectReadOnly, 'left' | 'top' | 'width' | 'height'>;

/** Mouse and keyboard: selection, control groups and right-click orders for the local player. */
export class Input {
  readonly selected = new Set<number>();
  /** Ground point under the cursor, in world units (as at the cursor's last move: the view may have moved since). */
  hover: Vector3 | null = null;
  /** The cursor's last place on the map (screen pixels), to find the ground under it again once the view moved. */
  pointerAt: { x: number; y: number } | null = null;
  /** A finger was the last to touch the map, and where (screen pixels): it has no hover to aim with. */
  private touchy = false;
  get touching(): boolean {
    return this.touchy;
  }
  /** Screen pixels of a ground point (tiles). */
  toScreen(p: Vector3): { x: number; y: number } {
    return this.projectToClient(p.clone());
  }

  private projectToClient(v: Vector3): { x: number; y: number } {
    v.project(this.hooks.camera());
    const { left, top, width, height } = this.viewRect();
    return { x: left + ((v.x + 1) / 2) * width, y: top + ((1 - v.y) / 2) * height };
  }
  private touchAt: { x: number; y: number } | null = null;
  /** When a tap last picked one of ours (the same again included): the HUD shows its folded panels again. */
  pickedAt = 0;
  /** When the map was last tapped (an order, a pick): a panel still shown stays its full time from then. */
  tappedAt = 0;
  private aimed = { key: '', at: null as Vector3 | null };

  /**
   * Where a building being placed is aimed: the ground under the mouse; on a touch screen, under the last touch on the
   * map, else under the screen's centre (so the grid shows as soon as the order is armed, and follows the finger and
   * the camera). The ground there is found again only when the view or that point moves.
   */
  aim(): Vector3 | null {
    if (!this.touchy && this.hover) return this.hover;
    const cam = this.hooks.camera();
    const { left, top, width, height } = this.viewRect();
    const center = { x: left + width / 2, y: top + height / 2 };
    const at = this.touchAt ?? center;
    const key = `${at.x},${at.y},${left},${top},${width},${height},${cam.matrixWorld.elements.join()},${cam.projectionMatrix.elements[0]},${cam.projectionMatrix.elements[5]}`;
    if (key !== this.aimed.key) this.aimed = { key, at: this.groundAt(at.x, at.y) ?? (this.touchAt ? this.groundAt(center.x, center.y) : null) };
    return this.aimed.at;
  }
  private groups = new Map<string, number[]>();
  private readonly box = document.createElement('div');
  private dragStart: { x: number; y: number } | null = null;
  private lastGroupTap = { key: '', time: 0 };
  private readonly raycaster = new Raycaster();

  constructor(
    private readonly world: World,
    private readonly map: GameMap,
    private player: number,
    private readonly hooks: InputHooks,
    private readonly canvas: HTMLCanvasElement,
    /** Watching (spectator, replay): any side's things are picked to look at, nothing takes an order. */
    private readonly spectator = false,
  ) {
    window.setInterval(() => this.animateCursor(), 60);
    this.box.className = 'selection-box';
    this.box.hidden = true;
    document.body.appendChild(this.box);

    window.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('pointerdown', (e) => {
      if (e.pointerType === 'touch') return this.touchDown(e, canvas);
      if (e.button === 1) {
        // Middle button: grab and drag the map.
        e.preventDefault();
        this.grab = { x: e.clientX, y: e.clientY };
        hold(canvas, e.pointerId);
        return;
      }
      const ground = this.groundAt(e.clientX, e.clientY);
      if (this.hooks.click?.(e.button, ground, e.shiftKey, this.aimTargetAt(e.clientX, e.clientY, e.altKey))) return;
      if (e.button === 2 && !this.own().length) {
        // Right button with none of ours selected (no order to give): it grabs and drags the map instead.
        this.grab = { x: e.clientX, y: e.clientY };
        hold(canvas, e.pointerId);
        return;
      }
      if (e.button === 0) {
        this.dragStart = { x: e.clientX, y: e.clientY };
        hold(canvas, e.pointerId);
        // A click on something selects it at once, on the press (ring, portrait and card in this very frame); a drag
        // that follows turns into a box, which replaces it on release. Shift (add or take out) waits for the release.
        // Alt (Option): through the gods and the buildings, the plain unit nearest the cursor (selection study R4).
        const hit = e.shiftKey ? undefined : this.entityAt(e.clientX, e.clientY, false, false, e.altKey);
        this.pressPicked = !!hit;
        if (hit) this.pick(hit, e.ctrlKey || e.metaKey, false);
      } else if (e.button === 2 && ground) {
        this.orderAt(ground.x, ground.z, this.orderTarget(e.clientX, e.clientY, e.altKey, ground), e.shiftKey);
        this.orderedAt = performance.now();
      }
    });
    // iOS opens its magnifier on a double tap held down: not on the press that draws a box.
    canvas.addEventListener('touchstart', (e) => this.boxNext && e.preventDefault(), { passive: false });
    canvas.addEventListener('pointermove', (e) => {
      this.pointerAt = { x: e.clientX, y: e.clientY };
      this.hover = this.groundAt(e.clientX, e.clientY);
      this.touchy = e.pointerType === 'touch';
      if (this.touchy) this.touchAt = { x: e.clientX, y: e.clientY };
      if (e.pointerType === 'touch') return this.touchMove(e);
      this.altHeld = e.altKey;
      this.hoverCursor(e.clientX, e.clientY);
      // Firefox's own menu (Shift + right click) keeps the release to itself: no button down any more, nothing is dragged.
      if (FIREFOX && !e.buttons) {
        this.grab = this.dragStart = null;
        this.box.hidden = true;
      }
      if (this.grab) {
        this.hooks.pan(e.clientX - this.grab.x, e.clientY - this.grab.y);
        this.grab = { x: e.clientX, y: e.clientY };
        return;
      }
      if (!this.dragStart) return;
      const r = this.rect(this.dragStart, e);
      this.box.hidden = r.w < DRAG_PX && r.h < DRAG_PX;
      Object.assign(this.box.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    });
    canvas.addEventListener('pointercancel', (e) => {
      if (e.pointerType !== 'touch') return;
      this.touches.delete(e.pointerId);
      if (this.touches.size) return;
      // A touch the browser took back ends any box it was drawing: the next press starts afresh.
      clearTimeout(this.longPress);
      if (this.touchMode === 'marking') this.hooks.marking?.cancel();
      this.touchMode = null;
      this.dragStart = null;
      this.box.hidden = true;
    });
    canvas.addEventListener('pointerup', (e) => {
      if (e.pointerType === 'touch') return this.touchUp(e);
      if (e.button === 1 || e.button === 2) this.grab = null;
      if (e.button !== 0 || !this.dragStart) return;
      const r = this.rect(this.dragStart, e);
      this.dragStart = null;
      this.box.hidden = true;
      const click = r.w < DRAG_PX && r.h < DRAG_PX;
      if (click && this.pressPicked) return; // already picked on the press
      const hit = click ? this.entityAt(e.clientX, e.clientY, false, false, e.altKey) : undefined;
      if (hit) return this.pick(hit, e.ctrlKey || e.metaKey, e.shiftKey);
      if (!e.shiftKey) this.selected.clear();
      // Alt (Option): a box without the gods (selection study R6).
      if (!click) for (const id of this.inBox(r, !e.altKey)) this.selected.add(id);
    });
    window.addEventListener('keydown', (e) => this.groupKey(e));
    // Alt pressed or let go with the mouse still: the hover follows at once (a click with it goes through the gods).
    const alt = (e: KeyboardEvent) => {
      if (e.key !== 'Alt' || this.altHeld === (e.type === 'keydown')) return;
      this.altHeld = e.type === 'keydown';
      this.hoverCursor(this.hoverAt.x, this.hoverAt.y);
    };
    window.addEventListener('keydown', alt);
    window.addEventListener('keyup', alt);
  }

  /** Alt (Option) is held: a click goes through the gods and buildings (see entityAt `through`). */
  private altHeld = false;

  // ---------------------------------------------------------------- touch

  /** Last pointer position while the middle button drags the map. */
  private grab: { x: number; y: number } | null = null;
  private readonly touches = new Map<number, { x: number; y: number; sx: number; sy: number }>();
  private touchMode: TouchMode | null = null;
  private longPress = 0;
  private lastTap = { time: 0, type: '' };
  /** Phones: the last tap on bare ground, and whether the finger now down came right after it (its drag is a box). */
  private emptyTap = { time: -Infinity, x: 0, y: 0 };
  private boxNext = false;
  /** Phones: what gives the units the last tap on bare ground sent off back what they were doing, if a box begins there. */
  private undo: Command[] = [];
  private lastClick = { time: 0, type: '' };
  /** Counted for the alternative interface: clicks on things, and our workers sent to a resource (hud-alt.ts). */
  picks = 0;
  harvests = 0;
  /** The last left press picked something (so its release, if it stays a click, has nothing more to do). */
  private pressPicked = false;

  /** The alternative interface (game/hud-alt.ts), set by the game. */
  alt = false;
  /** The touch interface (DECISIONS.md): a long press on a thing does what a tap does (no ring of commands any more). */
  mobile = false;
  /** Set by the game from the options: a click (tap) on a fighter picks the whole army on screen, a second that one. */
  army = false;
  /** Option « Clic droit = attaque »: our fighters (not the workers) attack-move to the point, or attack what is hit. */
  rattack = false;

  /** Ours that fight or cast: not workers or builders, nor what can do neither (transports, unarmed scouts). */
  private fighter(e: Entity): boolean {
    const d = e.def as UnitDef;
    // A Double énergétique goes with the army as the unit it copies (point 363: unarmed and powerless, it was left out).
    const real = e.illusion ? { ...e, illusion: false } : e;
    return e.owner === this.player && d.kind === 'unit' && !d.worker && !d.builder && !e.inside && (!!this.world.fightsWith(real) || this.world.abilitiesFor(real).length > 0);
  }

  /**
   * What a click with the option `army` gathers: our fighters, not the gods (the user, 05/12): a click on a god picks
   * it alone, always, and a click on a soldier never brings a god into the army. Only for the side one plays: never
   * watching (spectator, replay), never on a foe's unit (the user, 13/12).
   */
  private soldier(e: Entity): boolean {
    return !this.spectator && this.fighter(e) && !god(e);
  }

  /** A click on `hit`: it alone, or all of its kind on screen (Ctrl/Cmd, or a second click); Shift adds or takes out.
   * Option `army` (the user's choice of 2026-11-24): a click on one of our fighters picks the whole army on screen (as
   * Ctrl does for a kind); a second click on it, that one alone. */
  private pick(hit: Entity, ctrl: boolean, shift: boolean): void {
    const now = performance.now();
    this.picks++;
    if (this.army && !ctrl && !shift && this.soldier(hit)) {
      this.lastClick = this.armyPick(hit, this.lastClick, now);
      return;
    }
    const kind = hit.owner === this.player ? hit.type : '';
    const all = !!kind && (ctrl || (kind === this.lastClick.type && now - this.lastClick.time < DOUBLE_TAP_MS));
    this.lastClick = { time: all ? 0 : now, type: kind };
    if (!shift) this.selected.clear();
    for (const id of all ? this.sameOnScreen(kind, ctrl ? undefined : hit) : [hit.id]) {
      if (shift && !all && this.selected.has(id)) this.selected.delete(id);
      else this.selected.add(id);
    }
  }
  /** A dragging finger's speed (pixels per second) and the time of its last move. */
  private panVel = { x: 0, y: 0, t: 0 };

  /** A selection box from this point (screen pixels), under the finger down. */
  private startBox(x: number, y: number): void {
    clearTimeout(this.longPress);
    this.undo.forEach((c) => this.hooks.issue(c));
    this.undo = [];
    this.touchMode = 'box';
    this.dragStart = { x, y };
    // From nothing at the new start: the last box's size would show until the finger moves.
    Object.assign(this.box.style, { left: `${x}px`, top: `${y}px`, width: '0px', height: '0px' });
    this.box.hidden = false;
    navigator.vibrate?.(15);
  }

  private touchDown(e: PointerEvent, canvas: HTMLCanvasElement): void {
    this.touchy = true;
    this.touchAt = { x: e.clientX, y: e.clientY };
    try {
      canvas.setPointerCapture(e.pointerId);
    } catch {
      // capture is a convenience: the touch still works without it
    }
    this.touches.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY });
    const last = this.emptyTap;
    this.boxNext = this.touches.size === 1 && performance.now() - last.time < BOX_TAP_MS && Math.hypot(e.clientX - last.x, e.clientY - last.y) < BOX_TAP_PX;
    last.time = -Infinity;
    if (!this.boxNext) this.undo = [];
    this.hooks.fling?.(0, 0); // a finger down catches a sliding view
    this.panVel = { x: 0, y: 0, t: performance.now() };
    clearTimeout(this.longPress);
    if (this.touches.size === 1 && this.hooks.grab?.(e.clientX, e.clientY)) {
      this.touchMode = 'held'; // dragging what the HUD showed there, not the map
      return;
    }
    if (this.touches.size === 1) {
      this.touchMode = 'pending';
      this.dragStart = null;
      this.box.hidden = true;
      // Hold still a moment, then drag: selection box, from where this finger came down.
      const id = e.pointerId;
      this.longPress = window.setTimeout(() => {
        const t = this.touches.get(id);
        if (this.touchMode !== 'pending' || !t) return;
        const hit = this.entityAt(t.sx, t.sy);
        // The touch interface: held on one of ours, or with only buildings picked, it is a tap (DECISIONS.md, 03/12);
        // held on the ground otherwise, it still draws a selection box.
        const own = this.own();
        // Producers alone, held on the ground (not on one of ours): the rally point, before the tap below lets go of them.
        const ground = this.groundAt(t.sx, t.sy);
        if (this.mobile && !(hit && hit.owner === this.player) && ground && own.length && own.every((b) => b.def.kind === 'building') && own.some((b) => (b.def as BuildingDef).trains?.length)) {
          this.rallyAt(ground.x, ground.z, hit);
          this.touchMode = null;
          navigator.vibrate?.(15);
          return;
        }
        if (this.mobile && ((hit && hit.owner === this.player) || (own.length && own.every((b) => b.def.kind === 'building')))) {
          this.touchMode = null;
          this.tap(t.sx, t.sy);
          navigator.vibrate?.(15);
          return;
        }
        if (hit && hit.owner === this.player && this.hooks.marking?.start(t.sx, t.sy, hit)) {
          this.touchMode = 'marking';
          navigator.vibrate?.(15);
          return;
        }
        // Producers alone: a long press moves their rally point there (a mere tap lets go of them).
        if (ground && own.length && own.every((b) => b.def.kind === 'building') && own.some((b) => (b.def as BuildingDef).trains?.length)) {
          this.rallyAt(ground.x, ground.z, hit);
          this.touchMode = null;
          navigator.vibrate?.(15);
          return;
        }
        this.startBox(t.sx, t.sy);
      }, LONG_PRESS_MS);
    } else {
      if (this.touchMode === 'marking') this.hooks.marking?.cancel();
      this.touchMode = 'pinch';
      this.box.hidden = true;
      this.dragStart = null;
    }
  }

  private touchMove(e: PointerEvent): void {
    const t = this.touches.get(e.pointerId);
    if (!t) return;
    const pts = [...this.touches.values()];
    if (this.touchMode === 'pinch' && pts.length >= 2) {
      // Pinch: zoom by the change in finger spread, pan with the midpoint.
      const [a, b] = pts;
      const before = Math.hypot(a.x - b.x, a.y - b.y);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      t.x = e.clientX;
      t.y = e.clientY;
      const after = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (before > 0 && after > 0) this.hooks.zoom(before / after);
      this.hooks.pan((pts[0].x + pts[1].x) / 2 - mx, (pts[0].y + pts[1].y) / 2 - my);
      return;
    }
    const dx = e.clientX - t.x;
    const dy = e.clientY - t.y;
    t.x = e.clientX;
    t.y = e.clientY;
    if (this.touchMode === 'pending' && Math.hypot(e.clientX - t.sx, e.clientY - t.sy) > TAP_SLOP_PX) {
      if (this.boxNext) this.startBox(t.sx, t.sy);
      else this.touchMode = 'pan';
      clearTimeout(this.longPress);
    }
    if (this.touchMode === 'held') return this.hooks.drag?.(this.groundAt(e.clientX, e.clientY));
    if (this.touchMode === 'marking') return this.hooks.marking?.move(e.clientX, e.clientY);
    if (this.touchMode === 'pan') {
      this.hooks.pan(dx, dy);
      // The finger's speed, smoothed over the last few moves, for the slide after it lets go.
      const now = performance.now();
      const ms = Math.max(1, now - this.panVel.t);
      this.panVel = { x: 0.5 * this.panVel.x + 0.5 * ((dx / ms) * 1000), y: 0.5 * this.panVel.y + 0.5 * ((dy / ms) * 1000), t: now };
    }
    if (this.touchMode === 'box' && this.dragStart) {
      const r = this.rect(this.dragStart, e);
      Object.assign(this.box.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    }
  }

  private touchUp(e: PointerEvent): void {
    clearTimeout(this.longPress);
    const mode = this.touchMode;
    this.touches.delete(e.pointerId);
    // A pinch with one finger lifted: the other drags the map on, from where it is (never a tap).
    if (this.touches.size === 1 && mode === 'pinch') {
      this.touchMode = 'pan';
      this.panVel = { x: 0, y: 0, t: performance.now() };
      return;
    }
    if (this.touches.size > 0) return;
    this.touchMode = null;
    const start = this.dragStart;
    this.dragStart = null;
    this.box.hidden = true;
    if (mode === 'marking') return this.hooks.marking?.end(e.clientX, e.clientY);
    // Let go while still moving (not after a pause): the view slides on.
    if (mode === 'pan' && performance.now() - this.panVel.t < 60) this.hooks.fling?.(this.panVel.x, this.panVel.y);
    if (mode === 'box' && start) {
      const r = this.rect(start, e);
      const ids = this.inBox(r);
      if (ids.length) {
        this.selected.clear();
        ids.forEach((id) => this.selected.add(id));
      }
      return;
    }
    if (mode === 'pending') this.tap(e.clientX, e.clientY);
  }

  /** A tap: select own things; with a selection, order on anything else; double tap selects all of a kind. */
  private tap(x: number, y: number): void {
    this.undo = [];
    const ground = this.groundAt(x, y);
    // Picked as a click picks: the order a tap may become takes the resource first (see below), never the selection.
    // One of ours is taken as an order would take it, a god by its whole figure: a tap on Gaïa's body picks her, never
    // sends the Esprits selected onto her (the user, 05/12).
    const aimed = this.aimTargetAt(x, y);
    // Nothing met (a gap in our building's model): the building whose footprint holds the point.
    const target = aimed?.owner === this.player ? aimed : (this.entityAt(x, y) ?? this.ownBuildingAt(ground));
    const now = performance.now();
    this.tappedAt = now;
    if (this.hooks.click?.(0, ground, false, aimed)) return;
    // Ours that the selected can get into (the Puits and its Esprits, a Barge): a tap sends them in, never selects it.
    const into = ground && this.containerAt(x, y, ground);
    if (into) return this.orderAt(ground.x, ground.z, into);
    // Our site left half built, tapped with a worker selected: it goes back to finish it (as a right click does).
    if (target && target.owner === this.player && target.buildLeft > 0 && ground && this.own().some((e) => (e.def as UnitDef).worker)) {
      // Back on the site, still selected (équilibreur 05/12: the builder stays selected after its order).
      this.orderAt(ground.x, ground.z, target);
      return;
    }
    // A tap on one of ours counts as a click for the interface that follows them (hud-alt.ts: its panel back).
    if (target && target.owner === this.player) this.picks++;
    if (target && this.army && this.soldier(target)) {
      this.pickedAt = now;
      this.lastTap = this.armyPick(target, this.lastTap, now);
      return;
    }
    if (target && target.owner === this.player) {
      this.pickedAt = now;
      if (this.lastTap.type === target.type && now - this.lastTap.time < DOUBLE_TAP_MS) {
        this.sameOnScreen(target.type, target).forEach((id) => this.selected.add(id));
      } else {
        this.selected.clear();
        this.selected.add(target.id);
      }
      this.lastTap = { time: now, type: target.type };
      return;
    }
    // Buildings alone: a tap elsewhere lets go of them (their rally point takes a long press).
    if (this.own().length && ground && !this.own().every((e) => e.def.kind === 'building')) {
      const on = this.entityAt(x, y, this.harvesting(), true);
      // The order goes at once (point 706); a box begun by a second touch there takes it back (startBox).
      if (this.mobile && !on && !this.boxNext) {
        this.emptyTap = { time: now, x, y };
        this.undo = backTo(this.own());
      }
      return this.orderAt(ground.x, ground.z, on);
    }
    if (this.mobile && !target) this.emptyTap = { time: now, x, y };
    this.selected.clear();
    if (target) this.selected.add(target.id); // inspect an enemy or a resource
  }

  /**
   * Our finished or unfinished building whose footprint on the ground, a little widened, holds the point tapped: a tap
   * in a gap of its model (the Dieux' floating parts) picks it, never sends the selection there (the user, 05/12).
   */
  private ownBuildingAt(ground: Vector3 | null): Entity | undefined {
    if (!ground) return undefined;
    let host: Entity | undefined;
    for (const e of this.world.entities.values()) {
      if (e.owner !== this.player || e.def.kind !== 'building') continue;
      const size = (e.def as BuildingDef).size;
      const m = TAP_BUILDING_MARGIN;
      if (ground.x >= e.tx - m && ground.x <= e.tx + size + m && ground.z >= e.ty - m && ground.z <= e.ty + depthOf(e.def as BuildingDef) + m) {
        // A corner it leaves to a module (the Trône): the module, if one stands there.
        if (!leavesTile(e.type, Math.floor(ground.x) - e.tx, Math.floor(ground.z) - e.ty)) return e;
        host ??= e;
      }
    }
    return host;
  }

  /** A click or tap on a fighter (option `army`): the army on screen, or that one alone when it is the second on it. */
  private armyPick(hit: Entity, last: { time: number; type: string }, now: number): { time: number; type: string } {
    const again = last.type === `#${hit.id}` && now - last.time < DOUBLE_TAP_MS;
    this.selected.clear();
    if (again) this.selected.add(hit.id);
    else for (const e of this.world.entities.values()) if (this.soldier(e) && this.onScreen(e)) this.selected.add(e.id);
    return { time: again ? 0 : now, type: `#${hit.id}` };
  }

  /** Our things of a kind in view; picked from an idle worker (`of`, a double click), the idle ones only. From a Z socle
   * (a double click), the socles of its kind with its weapon only, whatever their tier (Adrien 20/12). */
  private sameOnScreen(type: string, of?: Entity): number[] {
    const idle = !!of && idleWorker(of, this.player);
    const armed = !!of && of.def.kind === 'unit' && !!(of.def as UnitDef).weaponLevel;
    return [...this.world.entities.values()].filter((e) => e.owner === this.player && e.type === type && (!idle || idleWorker(e, this.player)) && (!armed || e.kit === of.kit) && this.onScreen(e)).map((e) => e.id);
  }

  private onScreen(e: Entity): boolean {
    const s = this.screenOf(e);
    const { left, top, width, height } = this.viewRect();
    return s.x >= left && s.y >= top && s.x <= left + width && s.y <= top + height;
  }

  /** Selects every own combat unit (F2, or the Army button). */
  selectArmy(): void {
    this.selected.clear();
    for (const e of this.world.entities.values()) {
      if (e.owner === this.player && e.def.kind === 'unit' && !(e.def as { worker?: boolean }).worker) this.selected.add(e.id);
    }
  }

  /** Workers with nothing to do, ours (or the watched side's) (those sheltering in a bunker are busy). */
  idleWorkers(owner = this.player): Entity[] {
    return [...this.world.entities.values()].filter((e) => idleWorker(e, owner));
  }

  /** Own finished buildings that train units and have nothing in their queue. */
  idleProducers(owner = this.player): Entity[] {
    // A god that summons units (Thor, Gaïa…) as a building that trains (05/12).
    return [...this.world.entities.values()].filter((e) => e.owner === owner && e.def.kind !== 'resource' && e.buildLeft === 0 && !e.inside && !!(e.def as BuildingDef | UnitDef).trains?.length && !e.queue.length);
  }

  private idleProdTurn = 0;

  /** Selects the next idle production building in turn and centres the view on it. */
  selectIdleProducer(owner = this.player): void {
    const idle = this.idleProducers(owner);
    if (!idle.length) return;
    const e = idle[this.idleProdTurn++ % idle.length];
    this.selected.clear();
    this.selected.add(e.id);
    this.hooks.focus(e.x / FP, e.y / FP);
  }

  /** Own selected entities. */
  own(): Entity[] {
    if (this.spectator) return [];
    return [...this.selected].map((id) => this.world.entities.get(id)).filter((e): e is Entity => !!e && e.owner === this.player);
  }

  /** Right-click at a ground point (in tiles), optionally on an entity. */
  /** Right-click order; with shift, it comes after what the units are doing. */
  orderAt(x: number, z: number, target?: Entity, queue = false): void {
    const own = this.own();
    if (!own.length) return;
    const fx = Math.round(x * FP);
    const fy = Math.round(z * FP);
    // Option: the fighters attack instead of a plain move (on the ground, a resource or a foe; not on our own things).
    const armed = (e: Entity) => e.def.kind === 'unit' && !(e.def as UnitDef).worker && !!this.world.fightsWith(e);
    const foe = !!target && this.world.hostile(this.player, target.owner);
    const attack = this.rattack && (!target || target.def.kind === 'resource' || foe) ? own.filter(armed) : [];
    if (attack.length) this.hooks.issue({ player: this.player, kind: 'attack', ids: attack.map((e) => e.id), x: fx, y: fy, target: foe ? target!.id : undefined, queue });
    const rest = own.filter((e) => !attack.includes(e));
    if (rest.length) this.hooks.issue({ player: this.player, kind: 'smart', ids: rest.map((e) => e.id), x: fx, y: fy, target: target?.id, queue });
    // To a resource: a field, a well, a building where workers make energy, or cargo taken home (as sim smart() does).
    const b = target?.def as BuildingDef | undefined;
    if (target && own.some((e) => (e.def as UnitDef).worker) && (target.def.kind === 'resource' || (target.owner === this.player && (b?.energyRate || (b?.dropoff && own.some((e) => e.carry > 0)))))) this.harvests++;
    // Buildings alone: only those that train something take a rally point; the others take no order at all.
    if (!own.every((e) => e.def.kind === 'building')) return this.hooks.ordered?.(x, z, target, false, attack.length > 0);
    if (own.some((e) => (e.def as BuildingDef).trains?.length)) this.hooks.ordered?.(x, z, target, true);
  }

  /** An attack ordered from the card (Attaquer, then a click): shown as one. */
  showAttack(x: number, z: number, target?: Entity): void {
    this.hooks.ordered?.(x, z, target, false, true);
  }

  /** A move ordered from the card (Bouger, then a click): shown as a right click on the ground. */
  showMove(x: number, z: number): void {
    this.hooks.ordered?.(x, z, undefined, false);
  }

  /** The rally point of the selected producers (buildings, Dieux gods), from the card's button: shown with its arrows. */
  rallyAt(x: number, z: number, target?: Entity): void {
    const ids = this.own().filter((e) => (e.def as UnitDef).trains?.length).map((e) => e.id);
    if (!ids.length) return;
    this.hooks.issue({ player: this.player, kind: 'rally', ids, x: Math.round(x * FP), y: Math.round(z * FP), target: target?.id });
    this.hooks.ordered?.(x, z, target, true);
  }

  /** Selected ids last seen in the open: one that then goes inside a building leaves the selection (a passenger picked while already inside stays). */
  private readonly outside = new Set<number>();

  /** Drops dead entities, and units that went inside a building, from the selection. */
  prune(): void {
    for (const id of this.selected) {
      const e = this.world.entities.get(id);
      // (Osiris getting up, inside himself, cannot be picked yet)
      if (e && e.inside && (this.outside.has(id) || e.inside === id)) this.selected.delete(id);
      else if (e && !e.inside) this.outside.add(id);
      else if (!e) this.selected.delete(id);
    }
    for (const id of this.outside) if (!this.selected.has(id)) this.outside.delete(id);
  }

  private groupKey(e: KeyboardEvent): void {
    if (e.key === 'F2') {
      e.preventDefault();
      return this.selectArmy();
    }
    if (!/^Digit[0-9]$/.test(e.code)) return;
    const k = e.code;
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) {
      e.preventDefault();
      const ids = this.own().map((u) => u.id);
      // Ctrl, Cmd or Alt/Option: the group becomes the selection; Shift alone: the selection joins it. On a Mac,
      // Cmd+digit switches browser tabs and Ctrl+digit desktops before the page sees them: Option is the one that
      // reaches the game there.
      if (e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) this.groups.set(k, [...new Set([...(this.groups.get(k) ?? []), ...ids])]);
      else this.groups.set(k, ids);
      if (ids.length) this.groupSet = { key: k, time: performance.now() };
      return;
    }
    this.recallGroup(k);
  }

  /** Last group assigned (Ctrl or Shift + digit), so its icon can flash. */
  groupSet = { key: '', time: -Infinity };

  /** The control groups of the side not played, kept for its turn. */
  private otherGroups = new Map<string, number[]>();
  /** Bac à sable: the other camp is played from now on; each keeps its control groups. */
  playAs(player: number): void {
    this.player = player;
    [this.groups, this.otherGroups] = [this.otherGroups, this.groups];
    this.selected.clear();
  }

  /** Control groups with someone left in them, by key (`Digit1`…`Digit0`), in keyboard order. */
  groupList(): [string, Entity[]][] {
    return [...this.groups.keys()]
      .sort((a, b) => ((Number(a.slice(5)) + 9) % 10) - ((Number(b.slice(5)) + 9) % 10))
      .map((k): [string, Entity[]] => [k, this.groups.get(k)!.map((id) => this.world.entities.get(id)).filter((e): e is Entity => !!e)])
      .filter(([, es]) => es.length > 0);
  }

  /** Selects a control group (its digit key, or its icon); twice in a row centres the view on it. */
  recallGroup(k: string): void {
    const ids = (this.groups.get(k) ?? []).filter((id) => this.world.entities.has(id));
    if (!ids.length) return;
    this.selected.clear();
    ids.forEach((id) => this.selected.add(id));
    const now = performance.now();
    if (this.lastGroupTap.key === k && now - this.lastGroupTap.time < DOUBLE_TAP_MS) {
      const es = ids.map((id) => this.world.entities.get(id)!);
      this.hooks.focus(es.reduce((s, u) => s + u.x, 0) / es.length / FP, es.reduce((s, u) => s + u.y, 0) / es.length / FP);
    }
    this.lastGroupTap = { key: k, time: now };
  }

  private rect(a: { x: number; y: number }, b: { clientX: number; clientY: number }) {
    return { x: Math.min(a.x, b.clientX), y: Math.min(a.y, b.clientY), w: Math.abs(b.clientX - a.x), h: Math.abs(b.clientY - a.y) };
  }

  private screenOf(e: Entity, lift = 0.4): { x: number; y: number } {
    const [ox, oz] = this.hooks.shift?.(e.id) ?? [0, 0];
    const x = e.x / FP + ox;
    const z = e.y / FP + oz;
    return this.projectToClient(new Vector3(x, heightAt(this.map, x, z) + lift + (soars(e) ? airLift(this.map, x, z) : 0), z));
  }

  private canvasRect?: ViewRect;

  private viewRect(): ViewRect {
    if (this.mobile) {
      // Share one layout read across a pick without keeping pre-rotation bounds for the next event.
      if (!this.canvasRect) {
        this.canvasRect = this.canvas.getBoundingClientRect();
        queueMicrotask(() => (this.canvasRect = undefined));
      }
      if (this.canvasRect.width > 0 && this.canvasRect.height > 0) return this.canvasRect;
    }
    return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight };
  }

  private ndc(x: number, y: number): Vector2 {
    const { left, top, width, height } = this.viewRect();
    return new Vector2(((x - left) / width) * 2 - 1, 1 - ((y - top) / height) * 2);
  }

  /** Direction the map is scrolling at the screen's edge ('n', 'se'…), or '' (set each frame by the game loop). */
  scrollEdge = '';
  private lastHoverPick = 0;
  /** What a left click there would pick (its ring shows), as last picked (at most once a frame). */
  hovered: Entity | undefined;
  private hoverColor = '';
  private orderedAt = -Infinity;
  private cursorFrame = 0;
  /** What the cursor last showed (undefined after an aim or an order), and the cross-fade under way. */
  private shown: Layer | undefined;
  private cursorKey = '';
  private fadeFrom: Layer | undefined;
  private fadeStart = 0;

  /**
   * Owner colour of what is under the cursor (SC1 lens). Picked at most once a frame (16 ms), the last move of a
   * burst picked on the next frame, and a change shown at once rather than at the cursor's next animation tick.
   */
  private hoverCursor(x: number, y: number): void {
    this.hoverAt = { x, y };
    if (this.hoverQueued) return;
    const pick = () => {
      this.hoverQueued = false;
      this.lastHoverPick = performance.now();
      // The ring shows what a left click takes (a god by its feet, with Alt the unit through it); with ours selected, the
      // cursor's colour shows what an order would take, a god by its whole figure (selection study R1, 05/12).
      const { x, y } = this.hoverAt;
      const busy = !!(this.dragStart || this.grab);
      // One ray and one look round the cursor for both picks (catchesAt): the two only rank what they find differently.
      const plain = !busy && !this.altHeld;
      const hits = plain ? this.rayHits(x, y) : [];
      const at = plain ? this.catchesAt(x, y) : undefined;
      this.hovered = busy ? undefined : this.altHeld ? this.entityAt(x, y, false, false, true) : this.pickFrom(x, y, hits, false, false, at);
      const e = !plain || !this.own().length ? this.hovered : this.pickFrom(x, y, hits, false, true, at);
      // Ours green, an enemy's red, a neutral's yellow, an ally's cyan, or the colour-blind palette's (access.ts).
      const color = !e ? '' : css(palette()[roleOf(e.owner, this.player, (a, b) => this.world.hostile(a, b))]);
      if (color === this.hoverColor) return;
      this.hoverColor = color;
      this.animateCursor();
    };
    if (performance.now() - this.lastHoverPick >= 16) return pick();
    this.hoverQueued = true;
    requestAnimationFrame(pick);
  }
  private hoverAt = { x: 0, y: 0 };
  private hoverQueued = false;

  /**
   * Animated cursors, by priority: aiming (red, gold for an ability), a right-click order just given, hovering,
   * else the arrow. Aiming and orders show at once; hover and the arrow cross-fade into each other.
   */
  private animateCursor(): void {
    const f = this.cursorFrame++;
    const body = document.body.classList;
    const since = performance.now() - this.orderedAt;
    let cursor: string;
    if (this.grab) {
      cursor = GRAB;
      this.shown = undefined;
    } else if (this.scrollEdge && !body.contains('targeting')) {
      cursor = edgeFrames(this.scrollEdge)[f % 6];
      this.shown = undefined;
    } else if (body.contains('targeting')) {
      cursor = aimFrames(body.contains('scanning') ? '#ffd860' : '#ff4a3a')[f % 8];
      this.shown = undefined;
    } else if (since < 4 * ORDER_FRAME_MS) {
      cursor = orderFrames()[Math.floor(since / ORDER_FRAME_MS)];
      this.shown = undefined;
    } else {
      const layer = this.hoverColor ? hoverLayers(this.hoverColor)[f % HOVER_FRAMES] : ARROW;
      const key = this.hoverColor || 'arrow';
      if (key !== this.cursorKey) {
        // Onto something: its brackets at once. Back to the arrow: a short fade. Straight in after an aim or an order.
        this.fadeFrom = this.hoverColor ? undefined : this.shown;
        this.fadeStart = performance.now();
        this.cursorKey = key;
      }
      const k = Math.min(1, (performance.now() - this.fadeStart) / FADE_MS);
      const id = `${key}${layer.shape}`;
      cursor =
        this.fadeFrom && k < 1
          ? cursorWide(HOVER_BOX, { ...this.fadeFrom, opacity: 1 - k }, { ...layer, opacity: k })
          : // The plain arrow is the page's own (CSS): the edge-scroll arrows can replace it there.
            !this.hoverColor
            ? ''
            : (steady.get(id) ?? steady.set(id, cursorWide(HOVER_BOX, layer)).get(id)!);
      this.shown = layer;
    }
    if (this.canvas.style.cursor !== cursor) this.canvas.style.cursor = cursor;
  }

  /** Seen by the local player (everything, for a spectator). */
  private sees(e: Entity): boolean {
    return this.spectator || this.world.sees(this.player, e);
  }

  /**
   * The model under a spell or attack cursor (`through`, Alt held: the plain unit under it, as an order with Alt; point 189 b).
   * An attack by one alone, itself drawn before its target (a Béhémoth over a Dragon): what the ray meets behind it. It
   * took itself for its target, and got no order (Adrien 25/12).
   */
  aimTargetAt(x: number, y: number, through = false): Entity | undefined {
    const t = this.entityAt(x, y, false, true, through);
    const own = t && this.hooks.striking?.() ? this.own() : [];
    if (own.length !== 1 || own[0] !== t) return t;
    // Only what the ray meets: no neighbour caught round the cursor, a click on itself is no order against it.
    const none = { occupant: () => undefined, zone: () => () => undefined };
    return this.pickFrom(x, y, this.rayHits(x, y).filter((h) => h.e !== t), false, true, none) ?? t;
  }

  /**
   * Entity under the cursor (`harvest`: an order from workers, a resource the ray meets keeps it from a unit crowding
   * it; see pickAt). A unit or a resource the ray meets (its very model) wins. Else units and resources are
   * ranked together by how near their drawn outline is to the cursor, each caught a little outside it (resources more
   * generously): see nearestCatch. Only then the building the ray hits, else the closest resource's middle.
   * `aim`: for an order on a target, a god is taken by its whole figure, not by its feet only (see pickAt).
   */
  private entityAt(x: number, y: number, harvest = false, aim = false, through = false): Entity | undefined {
    // `through` (Alt): no ray, no god, no building: the plain unit whose catch zone holds the cursor (selection study R4).
    if (through) return this.caughtAt(x, y, undefined, 'unit', false);
    return this.pickFrom(x, y, this.rayHits(x, y), harvest, aim);
  }

  /** What the ray under the cursor meets, nearest first (`feet`: a god's box met with the cursor on its feet). */
  private rayHits(x: number, y: number): Hit[] {
    this.raycaster.setFromCamera(this.ndc(x, y), this.hooks.camera());
    const ray = this.raycaster.ray.clone();
    const hits: Hit[] = [];
    const far: number[] = [];
    for (const hit of this.raycaster.intersectObjects(this.hooks.roots(), true)) {
      // Scaffolding, selection rings and light pools are see-through for clicks, and so is all within a group marked so
      // (a well's sparks, inside its effects group).
      let o: Object3D | null = hit.object;
      let model: Object3D | undefined; // the root's own child the hit is in
      let unseen = false; // under a hidden piece of it (three's ray meets those too: a shield not researched, a module's link)
      while (o && o.userData.id === undefined && !o.userData.noPick) {
        unseen ||= !!model && !model.visible;
        model = o;
        o = o.parent;
      }
      if (!o || o.userData.noPick) continue;
      // A model hidden whole still answers: a site before its walls, the rock under its mound, a walker in its shut egg.
      if (unseen && drawn(model!)) continue;
      const e = this.world.entities.get(o.userData.id);
      // Not what the fog hides (its root is hidden: a mineral never found, a building never seen).
      if (!e || !hit.object.visible || !o.visible || e.inside) continue;
      const set = ADJUSTED[e.type];
      if (set?.clic?.boite || set?.pieces?.[pieceOf(hit.object, o, e.type)]) continue;
      // Above it, see-through for clicks: the Réserve psy's vat (692), the Grand Conseil's spire (763).
      if (hit.point.y - o.position.y > (set?.coupe?.haut ?? SEE_THROUGH[e.type] ?? Infinity)) continue;
      const proxy = !!hit.object.userData.proxy;
      const figure = hit.object.userData.figure as Object3D[] | undefined;
      far.push(hit.distance);
      hits.push({
        e, seen: e.def.kind !== 'unit' || this.sees(e), xray: silhouetted(hit.object), proxy, feet: !proxy || inEllipse(x, y, this.godZone(e)),
        // A god's box met: whether the ray meets its figure itself, asked only by an order (see pickFrom), on this very ray.
        figure: proxy && figure?.length ? once(() => new Raycaster(ray.origin, ray.direction).intersectObjects(figure.filter((o) => o.visible), false).length > 0) : undefined,
      });
    }
    // The buildings set to a box: met where they stand, in front of what is behind their middle.
    if (Object.values(ADJUSTED).some((a) => a.clic?.boite)) for (const o of this.hooks.roots()) {
      const e = this.world.entities.get(o.userData.id);
      const set = ADJUSTED[e?.type ?? '']?.clic;
      if (!e || !set?.boite || !o.visible || e.inside) continue;
      const r = this.clickBox(e, set);
      if (x < r.x0 || x > r.x1 || y < r.y0 || y > r.y1) continue;
      const d = o.position.clone().sub(ray.origin).dot(ray.direction);
      const i = far.findIndex((f) => f > d);
      const at = i < 0 ? hits.length : i;
      far.splice(at, 0, d);
      hits.splice(at, 0, { e, seen: true, xray: false, proxy: false, feet: true });
    }
    return hits;
  }

  /**
   * The target of a right-click order (`through`, Alt held: as a left click with Alt, the plain unit under the cursor,
   * through a god or a building; selection study R4, 05/12). Else a god by its whole figure, a resource kept for workers.
   * Before all that, ours that the selected can get into (containerAt): a right click on it sends them in (the user, 05/12).
   */
  private orderTarget(x: number, y: number, through: boolean, ground: Vector3 | null = this.groundAt(x, y)): Entity | undefined {
    const hits = this.rayHits(x, y);
    return this.containerAt(x, y, ground, hits) ?? (through ? this.entityAt(x, y, false, true, true) : this.onBoard(this.pickFrom(x, y, hits, this.harvesting(), true), hits));
  }

  /**
   * Ours under (x, y) that one of the selected would get into on an order (enters): the nearest the ray meets, a unit
   * or a building behind another model as well, else our building whose footprint holds the point (a gap in its model).
   * Neither a unit in front nor one seen through it, nor a selected one caught round the cursor, takes the order from it:
   * the Esprits round their Puits went there instead of in (the user, 05/12).
   */
  private containerAt(x: number, y: number, ground: Vector3 | null, hits?: { e: Entity }[]): Entity | undefined {
    const own = this.own().filter((u) => u.def.kind === 'unit');
    if (!own.length) return undefined;
    const takes = (t: Entity | undefined) => !!t && own.some((u) => this.enters(u, t));
    return (hits ?? this.rayHits(x, y)).find((h) => takes(h.e))?.e ?? [this.ownBuildingAt(ground)].find(takes);
  }

  /**
   * The thing an order goes to, but for a Transporteur the ray misses, only caught round the cursor: a click beside it
   * is a move there, no order to get in (Adrien 25/12). Hurt, it stays a target for those that mend it.
   */
  private onBoard(t: Entity | undefined, hits: { e: Entity }[]): Entity | undefined {
    if (t?.type !== 'transporteur' || hits.some((h) => h.e === t)) return t;
    return this.own().some((u) => u.def.kind === 'unit' && this.enters(u, t)) ? undefined : t;
  }

  /**
   * Whether `u`, given a right-click order on `t`, would get into it: the two « enter » branches of the sim's smart(), into
   * a transport or a bunker (Fortin, Scarabée, Barge, Dirigeable, a giant Drake), or a worker into the building it works
   * from inside (Mine, Récepteur, Assimilateur, Puits). Kept in step with sim/commands.ts smart().
   */
  private enters(u: Entity, t: Entity): boolean {
    if (u === t || t.owner !== u.owner || t.buildLeft > 0 || !this.world.room(t) || !this.world.boards(u, t)) return false;
    const worker = !!(u.def as UnitDef).worker;
    return ((!worker || !!(t.def as UnitDef).transport || t.type === 'drakegeant' || t.type === 'fortin') && !flies(u)) || (worker && !!(t.def as BuildingDef).energyRate);
  }

  /** What a click picks among the ray's `hits` (see entityAt); `at`: the cursor's surroundings, shared between picks. */
  private pickFrom(x: number, y: number, all: Hit[], harvest: boolean, aim: boolean, at = this.catchesAt(x, y)): Entity | undefined {
    // A god's box is see-through but round its feet: a click on its upper body takes what stands behind it. An order
    // takes it by its figure as well, but only there: a click in its box off its figure and its feet (Gaïa's skirt
    // over the Porte's steps) takes what is really under the cursor (the user, 05/12).
    const hits = all.filter((h) => h.feet || (aim && (h.figure?.() ?? true)));
    const { occupant, zone } = at;
    return pickAt(hits, zone(), () => undefined, occupant, harvest ? () => undefined : zone('unit'), harvest ? zone('resource') : undefined, aim);
  }

  /** The wells taken and the catch zones round (x, y), each looked for once however many picks ask (see caughtAt). */
  private catchesAt(x: number, y: number) {
    const occupant = this.wellOccupants();
    const found = new Map<string, Entity | undefined>();
    // No resource caught off its stones (a well's veins and glow, the ground round a field): see caughtAt.
    const zone = (only?: 'unit' | 'resource') => () => {
      const k = only ?? '';
      if (!found.has(k)) found.set(k, this.caughtAt(x, y, occupant, only));
      return found.get(k);
    };
    return { occupant, zone };
  }

  /** Workers among ours: an order on a resource the ray meets is theirs to harvest, never a worker crowding it. */
  private harvesting(): boolean {
    return this.own().some((e) => (e.def as UnitDef).worker);
  }

  /** The extractor standing on a well, if any and in sight (a well taken is picked as its extractor, never itself). */
  private wellOccupants(): (well: Entity) => Entity | undefined {
    const shown = new Set(this.hooks.roots().filter((r) => r.visible).map((r) => r.userData.id as number));
    const on = new Map<number, Entity>();
    for (const b of this.world.entities.values()) if (b.def.kind === 'building' && (b.def as BuildingDef).energyRate && shown.has(b.id)) on.set(b.ty * this.map.width + b.tx, b);
    return (well) => (well.type === 'puits' ? on.get(well.ty * this.map.width + well.tx) : undefined);
  }

  /** The unit or resource (`only`: of that kind only; `gods` false: no god) whose catch zone holds the point (see
   * nearestCatch, godOrNearer). */
  private caughtAt(x: number, y: number, occupant: (well: Entity) => Entity | undefined = () => undefined, only?: 'unit' | 'resource', gods = true): Entity | undefined {
    const roots = new Map<number, Object3D>();
    for (const r of this.hooks.roots()) roots.set(r.userData.id, r);
    const catches: Catch[] = [];
    let ground: Vector3 | false | undefined;
    for (const e of this.world.entities.values()) {
      const resource = e.def.kind === 'resource';
      if (only && only !== (resource ? 'resource' : 'unit')) continue;
      if (!resource && (e.def.kind !== 'unit' || e.inside || !this.sees(e))) continue;
      const feet = this.screenOf(e);
      if (Math.abs(feet.x - x) > 400 || Math.abs(feet.y - y) > 400) continue;
      const root = roots.get(e.id);
      if (resource && root && !root.visible) continue; // a field the fog still hides
      if (resource && occupant(e)) continue; // a well taken: its extractor is picked by the ray
      const box = resource && root ? this.modelBox(root) : null;
      if (resource) {
        // A resource only within the ring its stones make on the ground (a well's boulders, a field's geodes), never
        // its screen box's corners nor a margin round it: the veins and glow spread past it (remark, 0.9.174).
        ground ??= this.groundAt(x, y) ?? false;
        const cx = e.x / FP;
        const cz = e.y / FP;
        const reach = box ? Math.max(cx - box.min.x, box.max.x - cx, cz - box.min.z, box.max.z - cz) : 0;
        if (!box || !ground || Math.hypot(ground.x - cx, ground.z - cz) > reach) continue;
        catches.push({ e, r: this.rectOf(box), margin: 0, min: 0 });
        continue;
      }
      if (god(e)) {
        if (!gods) continue;
        const r = this.godZone(e);
        if (inEllipse(x, y, r)) catches.push({ e, r, margin: 0, min: 0 });
        continue;
      }
      const set = ADJUSTED[e.type]?.clic;
      if (set) {
        catches.push({ e, r: this.clickBox(e, set), margin: 0, min: Math.min(PICK_MIN_PX, set.w * TILE_PX, set.h * TILE_PX) });
        continue;
      }
      const drawn = root && this.modelRect(root);
      const r = drawn ?? { x0: feet.x, y0: feet.y, x1: feet.x, y1: feet.y };
      // A walking Branche, all crown and roots round a thin trunk: not by its box's empty corners.
      if (e.type === 'branchemob' && drawn && !this.nearParts(root!, x, y, r)) continue;
      catches.push({ e, r, margin: PICK_MARGIN_PX, min: PICK_MIN_PX });
    }
    return godOrNearer(x, y, catches, god);
  }

  /**
   * The screen box of a god's catch zone: a ring on the ground at 60 % of its selection circle, its feet or trunk, none
   * of its body above (the user, 04/12: the Esprits in Gaïa's circle could not be clicked); see inEllipse.
   */
  private godZone(e: Entity): Catch['r'] {
    const set = ADJUSTED[e.type]?.clic;
    if (set) return atLeast(this.clickBox(e, set), Math.min(GOD_MIN_PX, set.w * TILE_PX));
    // Where its body is drawn (shift: Gaïa trailing it, Thor standing back to strike), as screenOf (QA 0.9.225, M1).
    const [ox, oz] = this.hooks.shift?.(e.id) ?? [0, 0];
    const x = e.x / FP + ox;
    const z = e.y / FP + oz;
    const camera = this.hooks.camera();
    const v = new Vector3();
    const { left, top, width, height } = this.viewRect();
    const project = (px: number, py: number, pz: number) => {
      v.set(px, py, pz).project(camera);
      return { x: left + ((v.x + 1) / 2) * width, y: top + ((1 - v.y) / 2) * height };
    };
    const feet = (e.def as UnitDef).pickFeet ?? GOD_FEET;
    return atLeast(ringRect(project, x, heightAt(this.map, x, z) + (soars(e) ? airLift(this.map, x, z) : 0), z, feet * ringRadius(e)), GOD_MIN_PX);
  }

  /** The screen box of a click zone set on the model page, where the body is drawn (shift). */
  private clickBox(e: Entity, set: { x: number; y: number; w: number; h: number }): Catch['r'] {
    const [ox, oz] = this.hooks.shift?.(e.id) ?? [0, 0];
    const { left, top, width, height } = this.viewRect();
    const at = planeAt(this.hooks.camera(), this.map, e, e.x / FP + ox, e.y / FP + oz, width, height);
    const [x, y] = [left + at.x + set.x * at.k, top + at.y - set.y * at.k];
    return { x0: x - (set.w * at.k) / 2, y0: y - (set.h * at.k) / 2, x1: x + (set.w * at.k) / 2, y1: y + (set.h * at.k) / 2 };
  }

  /**
   * The parts of an entity's drawn model (rings, halos and other see-through parts left out): each bone of a skinned
   * mesh (`bone`, a shared vector), the world box of each other mesh or a walking Branche's points (`solid`, a shared box).
   */
  private eachPart(root: Object3D, bone: (p: Vector3) => void, solid: (b: Box3) => void): void {
    const v = new Vector3();
    const type = this.world?.entities?.get(root.userData.id)?.type ?? '';
    const off = ADJUSTED[type]?.pieces;
    const walk = (o: Object3D): void => {
      if (!o.visible || o.userData.noPick || (off && (o as Mesh).isMesh && off[pieceOf(o, root, type)])) return;
      const skin = o as SkinnedMesh;
      if (skin.isSkinnedMesh && skin.userData.baked) {
        // A walking Branche's bones are bare matrices, not places (bakedbones.ts), and its geometry's box, turned with
        // it, stood nearly twice as wide as drawn: its vertices as its bones hold them now, nothing round them.
        const count = skin.geometry.getAttribute('position').count;
        for (let i = 0; i < count; i += BAKED_STRIDE) {
          skin.getVertexPosition(i, v).applyMatrix4(skin.matrixWorld);
          solid(scratch.set(v, v));
        }
      } else if (skin.isSkinnedMesh && skin.skeleton.bones[0]?.isObject3D) {
        // Its geometry's box is the rest pose; the bones are where the animation has put it.
        // A detached skeleton (the Dieux's godrig) has its bones out of the scene, in the mesh's own frame: brought
        // into the world by the mesh's matrix, or its box sat at the map's corner (QA 0.9.225, G1).
        const detached = skin.bindMode === 'detached';
        // Each bone's chain brought up to date once from its root bone, not once a bone (getWorldPosition redid every
        // ancestor for each: most of a tap's time in a fight, tools/perf/input.mjs).
        for (const b of skin.skeleton.bones) if (!(b.parent as Bone | null)?.isBone) b.updateWorldMatrix(true, true);
        for (const b of skin.skeleton.bones) {
          v.setFromMatrixPosition(b.matrixWorld);
          bone(detached ? v.applyMatrix4(skin.matrixWorld) : v);
        }
      } else if ((o as Mesh).isMesh && ([] as { visible: boolean }[]).concat((o as Mesh).material).every((m) => m.visible)) {
        // A mesh whose material is hidden (a Z machine's hull box) is not drawn: it does not widen the catch.
        const g = (o as Mesh).geometry;
        if (g.morphAttributes.position?.length && (o as Mesh).morphTargetInfluences) {
          // Shape keys (the Drakes' flight): its box holds every pose at once, its wings spread twice as wide as drawn
          // (the user, 11/12: « la zone de sélection du drake… largement plus grande »). Its vertices as posed now.
          const count = g.getAttribute('position').count;
          for (let i = 0; i < count; i += MORPH_STRIDE) bone((o as Mesh).getVertexPosition(i, v).applyMatrix4(o.matrixWorld));
          for (const c of o.children) walk(c);
          return;
        }
        if (!g.boundingBox) g.computeBoundingBox();
        solid(scratch.copy(g.boundingBox!).applyMatrix4(o.matrixWorld));
      }
      for (const c of o.children) walk(c);
    };
    walk(root);
  }

  /** The world box an entity's drawn model fills, or null (see eachPart). */
  private modelBox(root: Object3D): Box3 | null {
    const box = new Box3();
    const pad = BONE_PAD * root.scale.x;
    this.eachPart(root, (p) => box.expandByPoint(p.addScalar(pad)).expandByPoint(p.addScalar(-2 * pad)), (b) => box.union(b));
    return box.isEmpty() ? null : box;
  }

  /**
   * The screen box a unit's drawn model fills, or null: its bones each where the screen shows them, BONE_PAD round them,
   * not the screen box of their world box. A long body seen along the diagonal (the Sphinx, 2.4 tiles from nose to
   * tail) had a world box far deeper than itself, whose far top corner stood some 0.7 tile over its head: it was
   * caught by the empty air above it (the user, 06/12: « la zone de sélection du sphinx est trop haute… la zone clicable »).
   */
  private modelRect(root: Object3D): Catch['r'] | null {
    // Asked again and again by one tap (the pick, the order's target, the hover: each looks at every unit on screen):
    // worked out once per unit until the handler returns (a microtask), the models still where they were.
    if (!this.rects) {
      this.rects = new Map();
      queueMicrotask(() => (this.rects = null));
    }
    if (this.rects.has(root)) return this.rects.get(root)!;
    const rect = this.measureRect(root);
    this.rects.set(root, rect);
    return rect;
  }

  private rects: Map<Object3D, Catch['r'] | null> | null = null;

  private measureRect(root: Object3D): Catch['r'] | null {
    const camera = this.hooks.camera();
    const { left, top, width, height } = this.viewRect();
    const r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    const grow = (x0: number, y0: number, x1: number, y1: number) => ([r.x0, r.y0, r.x1, r.y1] = [Math.min(r.x0, x0), Math.min(r.y0, y0), Math.max(r.x1, x1), Math.max(r.y1, y1)]);
    // Pixels a world unit spans across the view (the camera is orthographic: its projection's scale).
    const pad = BONE_PAD * root.scale.x * camera.projectionMatrix.elements[5] * (height / 2);
    this.eachPart(root, (p) => {
      p.project(camera);
      const sx = left + ((p.x + 1) / 2) * width;
      const sy = top + ((1 - p.y) / 2) * height;
      grow(sx - pad, sy - pad, sx + pad, sy + pad);
    }, (b) => {
      const s = this.rectOf(b);
      grow(s.x0, s.y0, s.x1, s.y1);
    });
    return r.x0 > r.x1 ? null : r;
  }

  /** Is the point within a margin and a half of a part of the drawn model (`r`: its screen box)? A half more, as a walking
   * Branche's points are some way apart (BAKED_STRIDE). */
  private nearParts(root: Object3D, x: number, y: number, r: Catch['r']): boolean {
    const off = (s: Catch['r']) => Math.hypot(Math.max(s.x0 - x, 0, x - s.x1), Math.max(s.y0 - y, 0, y - s.y1));
    if (off(r) > PICK_MARGIN_PX * 1.5) return false;
    let near = false;
    this.eachPart(root, () => {}, (b) => (near ||= off(this.rectOf(b)) <= PICK_MARGIN_PX * 1.5));
    return near;
  }

  /** The screen box of a world box. */
  private rectOf(box: Box3): { x0: number; y0: number; x1: number; y1: number } {
    const v = new Vector3();
    const camera = this.hooks.camera();
    const { left, top, width, height } = this.viewRect();
    const r = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).project(camera);
      const sx = left + ((v.x + 1) / 2) * width;
      const sy = top + ((1 - v.y) / 2) * height;
      r.x0 = Math.min(r.x0, sx);
      r.x1 = Math.max(r.x1, sx);
      r.y0 = Math.min(r.y0, sy);
      r.y1 = Math.max(r.y1, sy);
    }
    return r;
  }

  /** Own units inside a screen rectangle. */
  /**
   * Ours inside a dragged box: every unit, workers with soldiers (équilibreur 24/11: a mixed box picked only one kind).
   * A box with no unit at all picks our buildings. A spectator's box takes any side's, as their click does (not neutrals).
   * `gods` false (Alt): the gods left out (selection study R6, 05/12).
   */
  private inBox(r: { x: number; y: number; w: number; h: number }, gods = true): number[] {
    const inside = [...this.world.entities.values()].filter((e) => {
      if ((this.spectator ? e.owner < 0 : e.owner !== this.player) || e.inside || (e.def.kind !== 'unit' && e.def.kind !== 'building')) return false;
      if (!gods && god(e)) return false;
      // A god (Dieux) is taken by a box over the middle of its selection circle, as any unit by its feet, never by one
      // over its upper body only (the user, 04/12): a box round a building behind it must not take it.
      const lifts = e.def.kind === 'unit' && !god(e) && (e.def as UnitDef).radius >= 1 ? [0.4, 1.5, 3] : [0.4];
      return lifts.some((lift) => {
        const s = this.screenOf(e, lift);
        return s.x >= r.x && s.x <= r.x + r.w && s.y >= r.y && s.y <= r.y + r.h;
      });
    });
    const units = inside.filter((e) => e.def.kind === 'unit');
    const picked = units.length ? units : inside;
    return picked.map((e) => e.id);
  }

  groundAt(x: number, y: number): Vector3 | null {
    this.raycaster.setFromCamera(this.ndc(x, y), this.hooks.camera());
    const hit = this.raycaster.intersectObject(this.hooks.terrain)[0]?.point ?? null;
    // A chasm: no floor is drawn in a bottomless one, a deep one's lies tiles off what is pointed at. The point at the
    // tile's own level then (heightAt: where its marks are drawn), the highest first, as the ray meets them; so a flyer is
    // sent over the void where it is clicked (Adrien 22/12, backlog 522).
    for (let level = MAX_LEVEL; level >= 0; level--) {
      GROUND.constant = -level * LEVEL_HEIGHT;
      if (hit && hit.y >= level * LEVEL_HEIGHT) return hit;
      const over = this.raycaster.ray.intersectPlane(GROUND, new Vector3());
      const [tx, ty] = over ? [Math.floor(over.x), Math.floor(over.z)] : [-1, -1];
      if (over && tx >= 0 && ty >= 0 && tx < this.map.width && this.map.chasm?.[ty * this.map.width + tx] && this.map.level[ty * this.map.width + tx] === level) return over;
    }
    return hit;
  }
}

/** A god: a Dieux unit of its own (render/models.ts gives it the unseen pick box, godPick). */
/** What the ray under the cursor meets (see rayHits); `figure`: for a god's box, whether the ray meets its figure. */
type Hit = { e: Entity; seen: boolean; xray: boolean; proxy: boolean; feet: boolean; figure?: () => boolean };

/** `f`, worked out on its first call only. */
function once<T>(f: () => T): () => T {
  let v: { t: T } | undefined;
  return () => (v ??= { t: f() }).t;
}

export const god = (e: Entity) => e.def.kind === 'unit' && !!(e.def as UnitDef).unique && (e.def as UnitDef).faction === 'dieux';

/** Pointer capture, when there is one: a held pointer (Pointer Lock) refuses it, and game/pointerlock.ts then keeps the
 * events of a press on the element pressed. */
function hold(el: Element, pointerId: number): void {
  try {
    el.setPointerCapture(pointerId);
  } catch {
    // locked pointer
  }
}
