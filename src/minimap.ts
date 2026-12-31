import type { CameraRig } from './camera';
import { TEAM_COLORS } from './render/models';
import { FP } from './sim/fixed';
import type { Entity, World } from './sim/world';
import type { GameMap } from './map';
import { minimapColor, minimapFog } from './terrain';
import { ACCESS, roleOf } from './access';

const PING_MS = 3000;
/** The alert's exclamation mark: time to reach full size, and to fade out at the end of the ping. */
const BANG_GROW_MS = 700;
const BANG_FADE_MS = 800;
/** The entities to mark with shapes this frame (one array for every minimap, emptied each draw). */
const marks: Entity[] = [];

/** « X 014 »: a tile's place along one side of the map, never off it. */
export const tileText = (axis: string, at: number, tiles: number): string => `${axis} ${String(Math.min(tiles - 1, Math.max(0, Math.floor(at)))).padStart(3, '0')}`;

/** Top-down map, turned 45° to match the camera, showing the view and moving it on click. */
export class Minimap {
  readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tiles: HTMLCanvasElement;
  private readonly toCanvas: DOMMatrix;
  private readonly toMap: DOMMatrix;
  private readonly scale: number;
  private readonly image: ImageData;
  private readonly base: Uint8ClampedArray;
  /** The fog last drawn into `image`, tile by tile. */
  private drawn: Uint8Array | null = null;

  /** Called with a right-clicked map point, in tiles; `queue`: Shift held, after what the units are doing (as on the ground). */
  onOrder: (x: number, y: number, queue: boolean) => void = () => {};
  /** Attack alerts: red rings spreading from the spot for a few seconds. */
  private pings: { x: number; y: number; t: number }[] = [];
  /** Left-click hook (e.g. attack-move); return true to keep the camera still. */
  intercept: (x: number, y: number, queue: boolean) => boolean = () => false;

  /** Touch: called when a finger held still on this map opens the big one (true), and when it lifts (false). While
   * open, the view frame goes where the finger is on the big map (`relay`); off it, the frame stays. */
  onHold: ((open: boolean) => void) | null = null;
  relay: Minimap | null = null;
  /** Touch: where the finger aims (map tiles), drawn as a mark; the view goes there only when it lifts. */
  aim: { x: number; y: number } | null = null;
  /** The big map on a touch screen: the aim drawn as the view's frame where it will go, which a finger held on it cannot
   * hide (the user, 11/12: the little ring was lost under the finger; 12/12: a rectangle, not a big target). */
  aimFrame = false;

  /** The opaque ground painted round the map's diamond; null leaves it see-through (the big map, floating). */
  ground: string | null = '#05080c';
  /** The interface draws its own ground behind the canvas (hud-z.css, hud-isdaris.css): none is painted here. */
  bare = false;
  /** The tile at the centre of the view written in the top right corner, in the Z console's letters. */
  coords = false;
  /** Canvas pixels per CSS pixel of the box. */
  private readonly k: number;
  /** The player's fog of war as last drawn (0 never explored, 1 explored, 2 in sight). */
  private known?: Uint8Array;

  /** `holo` (Isdaris, maquette v7): the map as a hologram on the glass, its outline and cliffs in lines of light over a
   * faint dotted ground, the void see-through. */
  constructor(map: GameMap, private readonly rig: CameraRig, size = 200, private readonly holo = false) {
    // Sharp (point 388): as many canvas pixels as the screen shows (a Retina screen, the interface's zoom), the box
    // kept at `size` CSS pixels (--minimap-size, which the HUD's own sizes override). The size chosen, not the one the
    // window holds it to: a window made wider gives it back.
    this.k = Math.min(4, Math.max(1, Math.ceil((window.devicePixelRatio || 1) * ACCESS.scale)));
    this.canvas.width = this.canvas.height = size * this.k;
    this.canvas.style.setProperty('--minimap-size', `${size}px`);
    this.canvas.className = 'minimap';
    this.ctx = this.canvas.getContext('2d')!;

    // One pixel per tile, drawn once.
    this.tiles = document.createElement('canvas');
    this.tiles.width = map.width;
    this.tiles.height = map.height;
    const tctx = this.tiles.getContext('2d')!;
    const img = tctx.createImageData(map.width, map.height);
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const c = minimapColor(map, x, y);
        // Cliff edges drawn dark, like a relief map.
        const l = map.level[y * map.width + x];
        const edge = [[1, 0], [0, 1], [-1, 0], [0, -1]].some(([dx, dy]) => {
          const nx = x + dx;
          const ny = y + dy;
          return nx >= 0 && ny >= 0 && nx < map.width && ny < map.height && map.level[ny * map.width + nx] < l && !map.ramp[ny * map.width + nx];
        });
        if (holo) {
          const i = y * map.width + x;
          // A line on both sides of a change of level (or of the void), so it stays two tiles thick once shrunk.
          const line = [[1, 0], [0, 1], [-1, 0], [0, -1]].some(([dx, dy]) => {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= map.width || ny >= map.height) return false;
            const j = ny * map.width + nx;
            return !!map.chasm?.[i] !== !!map.chasm?.[j] || (map.level[j] !== l && !map.ramp[j] && !map.ramp[i]);
          });
          const twoFromBorder = x <= 1 || y <= 1 || x >= map.width - 2 || y >= map.height - 2;
          img.data.set(
            map.chasm?.[i] && !line ? [0, 0, 0, 0]
              : line || twoFromBorder ? [238, 232, 220, 255]
              : x % 4 === 0 && y % 4 === 0 ? [120, 200, 214, 200]
              : map.ramp[i] ? [30, 80, 92, 110]
              : [8 + l * 6, 34 + l * 10, 40 + l * 10, 90],
            i * 4,
          );
          continue;
        }
        if (edge) c.multiplyScalar(0.45);
        img.data.set([c.r * 255, c.g * 255, c.b * 255, 255], (y * map.width + x) * 4);
      }
    }
    tctx.putImageData(img, 0, 0);
    this.image = img;
    this.base = img.data.slice();

    // Fit the map's diagonal into the canvas; +45° puts the camera's far side at the top.
    this.scale = size / (Math.max(map.width, map.height) * Math.SQRT2);
    this.toCanvas = new DOMMatrix().scale(this.k).translate(size / 2, size / 2).rotate(45).scale(this.scale).translate(-map.width / 2, -map.height / 2);
    this.toMap = this.toCanvas.inverse();

    // The canvas may be drawn smaller than its pixel size (phones): scale the click back.
    // From the client box (as drawn), not offsetX: the HUD's zoom (Options, interface size) scales it.
    const point = (e: PointerEvent) => {
      const r = this.canvas.getBoundingClientRect();
      return this.toMap.transformPoint(new DOMPoint(((e.clientX - r.left) * this.canvas.width) / r.width, ((e.clientY - r.top) * this.canvas.height) / r.height));
    };
    const move = (e: PointerEvent) => {
      const p = point(e);
      this.rig.lookAt(p.x, p.y);
    };
    // Only a press that moved the camera drags it on: one that gave an order (right button, or a command armed) leaves
    // it where it is, however the pointer shakes before the release (a finger always does).
    let dragging = false;
    // A finger held still this long (ms, within a few pixels) opens the big map; it then drags the view frame there.
    const HOLD_MS = 400;
    let hold = 0;
    let held = false;
    let down = { x: 0, y: 0 };
    let slid = false;
    const release = () => {
      clearTimeout(hold);
      hold = 0;
      if (held) this.onHold?.(false);
      held = false;
      this.aim = null;
      if (this.relay) this.relay.aim = null;
    };
    // The point under a finger on the big map (as drawn), null off it.
    const onBig = (e: PointerEvent) => {
      const big = this.relay!;
      const r = big.canvas.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return null;
      return big.toMap.transformPoint(new DOMPoint(((e.clientX - r.left) * big.canvas.width) / r.width, ((e.clientY - r.top) * big.canvas.height) / r.height));
    };
    // Touch (the user's rule, 181): the view moves only once the finger lifts, to where it lifts; meanwhile it only aims.
    const aimAt = (e: PointerEvent) => {
      const p = held && this.relay ? onBig(e) : point(e);
      if (held && !p) return; // off the big map: the last aim on it stands
      this.aim = p && { x: p.x, y: p.y };
      if (this.relay) this.relay.aim = held ? this.aim : null;
    };
    let touch = false;
    this.canvas.addEventListener('pointerdown', (e) => {
      dragging = false;
      release();
      touch = e.pointerType === 'touch';
      const p = point(e);
      if (e.button === 2) return this.onOrder(p.x, p.y, e.shiftKey);
      // A finger may still slide or hold, to move the view: an armed command takes its spot at the lift (717).
      if (e.button !== 0 || (!touch && this.intercept(p.x, p.y, e.shiftKey))) return;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // a held pointer (Pointer Lock) refuses capture: game/pointerlock.ts keeps the press on this canvas
      }
      dragging = true;
      if (touch) aimAt(e);
      else move(e);
      down = { x: e.clientX, y: e.clientY };
      slid = false;
      if (!touch || !this.onHold || !this.relay) return;
      hold = window.setTimeout(() => {
        hold = 0;
        held = true;
        this.aim = null; // aimed anew on the big map: lifted elsewhere, nothing moves
        this.onHold?.(true);
      }, HOLD_MS);
    });
    this.canvas.addEventListener('pointermove', (e) => {
      if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 8) {
        clearTimeout(hold); // it moved: a plain drag on this map
        hold = 0;
        slid = true;
      }
      if (!(dragging && e.buttons & 1)) return;
      if (touch) return aimAt(e);
      if (!held || !this.relay) return move(e);
      // The frame goes under the pointer, only while it is on the big map (as drawn): a hold that began near the
      // screen's edge must not leave whole directions out of reach.
      const p = onBig(e);
      if (p) this.rig.lookAt(p.x, p.y);
    });
    for (const type of ['pointerup', 'pointercancel']) this.canvas.addEventListener(type, (e) => {
      // A finger lifted (not called off by the browser): the view goes where it lifted, measured before the big map closes.
      if (touch && dragging && type === 'pointerup') {
        aimAt(e as PointerEvent);
        const p = point(e as PointerEvent);
        // A short tap is an armed command's spot; a slide or a hold only moves the view, the command still armed (717).
        if (this.aim && (slid || held || !this.intercept(p.x, p.y, false))) this.rig.lookAt(this.aim.x, this.aim.y);
      }
      dragging = false;
      release();
    });
  }

  /** Redraws the ground darkened by the player's fog of war. */
  fog(vision: Uint8Array, tiles = vision): void {
    this.known = vision;
    const d = this.image.data;
    // Only the tiles whose sight changed since the last call: most of the map stays as it was between two calls.
    const was = this.drawn?.length === tiles.length ? this.drawn : null;
    let changed = !was;
    const lift = minimapFog();
    // Grey where explored but out of sight (as on the terrain, FOG_GLSL); where never explored, the map's layout
    // stays readable, very dark (the terrain itself is black there).
    // No little arrays per tile: this runs every few ticks over the whole map (it was 7 MB of garbage a second).
    for (let i = 0; i < tiles.length; i++) {
      if (was && was[i] === tiles[i]) continue;
      changed = true;
      const r = this.base[i * 4];
      const g = this.base[i * 4 + 1];
      const b = this.base[i * 4 + 2];
      if (tiles[i] === 2) {
        d[i * 4] = r;
        d[i * 4 + 1] = g;
        d[i * 4 + 2] = b;
      } else if (this.holo) {
        // The hologram keeps its lines readable under the fog, only dimmer.
        const k = tiles[i] === 1 ? 0.88 : 0.72;
        d[i * 4] = r * k;
        d[i * 4 + 1] = g * k;
        d[i * 4 + 2] = b * k;
      } else if (tiles[i] === 1) {
        const grey = (0.3 * r + 0.59 * g + 0.11 * b) * 0.55 * lift;
        d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = grey;
      } else {
        d[i * 4] = r * 0.35 * lift;
        d[i * 4 + 1] = g * 0.35 * lift;
        d[i * 4 + 2] = b * 0.35 * lift;
      }
    }
    if (changed) {
      if (!was) this.drawn = new Uint8Array(tiles.length);
      this.drawn!.set(tiles);
    }
    // Put again even unchanged: a crash of the graphics process empties the canvas (point 586).
    this.tiles.getContext('2d')!.putImageData(this.image, 0, 0);
  }

  ping(x: number, y: number): void {
    this.pings.push({ x, y, t: performance.now() });
  }

  /**
   * Units and buildings told apart without their colour (Options, « Formes sur la minicarte »; the ergonomics study of
   * 2026-11-29, §3.10): squares ours, circles an ally's, diamonds an enemy's, upright on the screen; a building larger
   * and outlined in black, a unit a plain mark. Watching (no player of our own), squares for all.
   */
  private shapes(world: World): void {
    const ctx = this.ctx;
    const m = this.toCanvas;
    const k = this.k;
    ctx.setTransform(k, 0, 0, k, 0, 0); // sizes in CSS pixels of the box
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#000';
    for (const e of marks) {
      const x = e.x / FP;
      const y = e.y / FP;
      const px = (m.a * x + m.c * y + m.e) / k;
      const py = (m.b * x + m.d * y + m.f) / k;
      const building = e.def.kind === 'building';
      const s = Math.max(building ? 6 : 4, ((e.radius * 2) / FP) * this.scale);
      const role = this.player < 0 ? 'own' : roleOf(e.owner, this.player, (a, b) => world.hostile(a, b));
      ctx.fillStyle = `#${TEAM_COLORS[e.owner].toString(16).padStart(6, '0')}`;
      ctx.beginPath();
      if (role === 'enemy') {
        const h = s * 0.72; // a diamond as heavy as the square
        ctx.moveTo(px, py - h), ctx.lineTo(px + h, py), ctx.lineTo(px, py + h), ctx.lineTo(px - h, py), ctx.closePath();
      } else if (role === 'ally') ctx.arc(px, py, s * 0.58, 0, Math.PI * 2);
      else ctx.rect(px - s / 2, py - s / 2, s, s);
      ctx.fill();
      if (building) ctx.stroke();
    }
    marks.length = 0;
    ctx.setTransform(this.toCanvas);
  }

  /** Whose eyes the shapes take (render: ours, allies, enemies); -1 when watching. */
  player = -1;

  draw(world: World, sees: (e: Entity) => boolean): void {
    const ctx = this.ctx;
    ctx.resetTransform();
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    // An opaque ground under the map (point 388: no more of the game seen through the porthole round the diamond).
    if (this.ground && !this.holo && !this.bare) {
      ctx.fillStyle = this.ground;
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }
    if (this.coords) this.drawCoords();
    ctx.setTransform(this.toCanvas);
    ctx.imageSmoothingEnabled = this.holo; // the hologram's lines smoothed, not stair-stepped
    ctx.drawImage(this.tiles, 0, 0);

    for (const e of world.entities.values()) {
      if (e.type === 'minerai' || e.type === 'puits') {
        // Only once found: dimmed while out of sight, hidden where never explored.
        const state = this.known?.[e.ty * this.tiles.width + e.tx] ?? 2;
        if (!state) continue;
        ctx.globalAlpha = state === 2 ? 1 : 0.45;
        ctx.fillStyle = e.type === 'minerai' ? '#ffb060' : '#c08bff';
        ctx.fillRect(e.tx, e.ty, e.type === 'puits' ? 3 : 1, e.type === 'puits' ? 3 : 1);
        ctx.globalAlpha = 1;
        continue;
      }
      if (e.owner < 0 || !sees(e)) continue;
      ctx.fillStyle = `#${TEAM_COLORS[e.owner].toString(16).padStart(6, '0')}`;
      // At least 3 pixels across, whatever the map's size: small units were lost (the user's request, 2026-11-24).
      const s = Math.max(3 / this.scale, (e.radius * 2) / FP);
      if (ACCESS.shapes) marks.push(e);
      else ctx.fillRect(e.x / FP - s / 2, e.y / FP - s / 2, s, s);
    }
    if (marks.length) this.shapes(world);

    const now = performance.now();
    this.pings = this.pings.filter((p) => now - p.t < PING_MS);
    ctx.lineWidth = 2 / this.scale;
    for (const p of this.pings) {
      for (const lag of [0, 0.5]) {
        const k = ((now - p.t) / 1000 + lag) % 1; // two rings a second, each growing and fading
        ctx.strokeStyle = `rgba(255, 60, 40, ${1 - k})`;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 2 + k * 10, 0, Math.PI * 2);
        ctx.stroke();
      }
      this.drawBang(p.x, p.y, now - p.t);
    }

    ctx.beginPath();
    for (const p of this.rig.footprint()) ctx.lineTo(p.x, p.z);
    ctx.closePath();
    ctx.lineWidth = 1.5 / this.scale;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    if (this.aim && this.aimFrame) this.drawAimFrame(this.aim);
    else if (this.aim) {
      // Where a finger aims: the view goes there when it lifts.
      ctx.beginPath();
      ctx.arc(this.aim.x, this.aim.y, 5 / this.scale, 0, Math.PI * 2);
      ctx.strokeStyle = '#ffd34a';
      ctx.lineWidth = 2 / this.scale;
      ctx.stroke();
    }
  }

  private drawCoords(): void {
    const ctx = this.ctx;
    const right = this.canvas.width / this.k - 12;
    ctx.setTransform(this.k, 0, 0, this.k, 0, 0);
    ctx.font = "800 11px Doto, 'Share Tech Mono', monospace";
    ctx.textAlign = 'right';
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = '#b9f7c9';
    ctx.fillText(tileText('X', this.rig.target.x, this.tiles.width), right, 24);
    ctx.fillText(tileText('Y', this.rig.target.z, this.tiles.height), right, 37);
  }

  /**
   * The red exclamation mark of an attack alert: it appears small on the spot, grows to full size in the first
   * moments, stays, then fades with the rings (the user, 12/12: « un point d'exclamation rouge qui grandit »). Sized in
   * screen pixels, whatever the map's scale, so it reads on every minimap and on the phone's.
   */
  private drawBang(x: number, y: number, age: number): void {
    const ctx = this.ctx;
    const grow = Math.min(1, age / BANG_GROW_MS);
    const r = (4 + 9 * (1 - (1 - grow) ** 2)) / this.scale; // 4 px, then 13 px (eased out)
    const fade = age < PING_MS - BANG_FADE_MS ? 1 : Math.max(0, (PING_MS - age) / BANG_FADE_MS);
    ctx.save();
    ctx.globalAlpha = fade;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = '#e0231a';
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * this.scale * 0.18) / this.scale;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${Math.round(r * 1.5 * this.scale)}px system-ui, sans-serif`;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(-Math.PI / 4); // the map is drawn turned 45°: the mark stands upright
    ctx.scale(1 / this.scale, 1 / this.scale);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', 0, r * this.scale * 0.06);
    ctx.restore();
    ctx.restore();
  }

  /**
   * The view's frame moved to a finger's aim, where the view goes when it lifts (the camera keeps its aim on the map, so
   * the frame does too): gold edged in dark, readable on any ground.
   */
  private drawAimFrame(aim: { x: number; y: number }): void {
    const ctx = this.ctx;
    const t = this.rig.target;
    const dx = Math.min(Math.max(aim.x, 0), this.tiles.width) - t.x;
    const dz = Math.min(Math.max(aim.y, 0), this.tiles.height) - t.z;
    ctx.beginPath();
    for (const p of this.rig.footprint()) ctx.lineTo(p.x + dx, p.z + dz);
    ctx.closePath();
    ctx.lineWidth = 4 / this.scale;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.7)';
    ctx.stroke();
    ctx.lineWidth = 2 / this.scale;
    ctx.strokeStyle = '#ffd34a';
    ctx.stroke();
  }
}
