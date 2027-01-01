/**
 * The model-adjusting page (the user, 28/12: « consulter le modèle visuel, sa zone cliquable, son emprise en jeu, la
 * position du cercle de sélection et des différentes barres », and adjust them by mouse or keyboard). Nothing is written
 * to the game: the page keeps the settings and exports what differs.
 */
import {
  at, draw, free, load, type Measures, type Mask, measure, noRing, onLate, orbit, pan, pickedAt, pieceMask, playBar, PPT, put, reclick, REF, rig, setOrbit, setRing, showHost, showRing, subject, sync, toScreen, tried, units, whole, world,
} from './stage';
import { PITCH, screenToGround, YAW } from '../../src/camera';
import { type BuildingDef, DEFS, SEE_THROUGH, type UnitDef, leavesTile } from '../../src/data';
import { offerApp } from './app';
import { store } from './store';
import {
  around, auto, barRects, BARS, type Edits, type Export, fieldsOf, FORMAT, FRAME, gameValues, gather, LAYERS, newFields, type LayerId, parse, rounded, RULES, same, tidy, type Values,
} from './model';

const $ = <T extends HTMLElement>(q: string): T => document.querySelector<T>(q)!;
const CAMPS = [['isdaris', 'Isdaris'], ['z', 'Z'], ['dieux', 'Dieux'], ['humains', 'Humains']] as const;
type Def = BuildingDef | UnitDef;
const TYPES = CAMPS.flatMap(([camp]) => (['building', 'unit'] as const).flatMap((kind) => Object.keys(DEFS).filter((t) => DEFS[t].kind === kind && (DEFS[t] as Def).faction === camp)));
const nameOf = (t: string) => DEFS[t].name;
const campOf = (t: string) => CAMPS.find(([c]) => c === (DEFS[t] as Def).faction)![1];
/** Names borne by several models (a building and its flying self…) say which. */
const label = (t: string) => (TYPES.some((o) => o !== t && nameOf(o) === nameOf(t)) ? `${nameOf(t)} (${t})` : nameOf(t));

// ---- state ----
let type = '';
let m: Measures | null = null;
let game: Partial<Record<LayerId, Values>> = {};
let edits: Edits = {};
/** The game's values of the models already seen, for the export. */
const known: Record<string, Partial<Record<LayerId, Values>>> = {};
/** The fields of those models that ask for new data in the game. */
const novel: Record<string, Partial<Record<LayerId, string[]>>> = {};
/** What the block of bars could not keep of settings made bar by bar, by model: said in the panel. */
const brought: Record<string, string[]> = {};
let hostShown = true;
let chosen: LayerId = 'clic';
/** The layer was picked on this very model: only then does a pull on its wide zone move it, else the view moves. */
let armed = false;
const TOUCH = matchMedia('(pointer: coarse)').matches;
/** The click zone as the pieces ignored and the cut leave it, and the settings it was worked out for. */
let clicks: Pick<Measures, 'pick' | 'click'>;
let clicksFor = '';
/** The piece shown apart, while its line in the panel is under the pointer. */
let lit: Mask | null = null;
const hidden = new Set<LayerId>();
type Step = { type: string; before: Edits[string]; after: Edits[string] };
let done: Step[] = [];
let undone: Step[] = [];
const copy = <T,>(v: T): T => structuredClone(v);
const now = (id: LayerId): Values => edits[type]?.[id] ?? (id === 'clic' && clicks && m!.click.shape === 'boite' ? rounded({ x: clicks.click.x, y: clicks.click.y, w: clicks.click.w, h: clicks.click.h }) : game[id]!);
/** None where the game draws none. */
const bars = () => (game.barres ? barRects(now('barres'), m!) : {});
const boxed = () => m!.click.shape !== 'modele' || !!now('clic').boite;
/** Works the click zone out again when a piece or the cut has changed. */
function reclicked(): void {
  const key = JSON.stringify([type, edits[type]?.pieces, edits[type]?.coupe]);
  if (key === clicksFor) return;
  clicksFor = key;
  const off = edits[type]?.pieces;
  clicks = edits[type]?.pieces || edits[type]?.coupe ? reclick((k) => !!off?.[k], edits[type]?.coupe?.haut ?? m!.cut) : (whole(), { pick: m!.pick, click: m!.click });
}

/** Sets layers of the model shown; a value back to the game's is no setting any more. `step`: one entry to undo. */
function apply(change: Partial<Record<LayerId, Values>>, step = true): void {
  const before = copy(edits[type] ?? {});
  const mine = { ...edits[type] };
  for (const [id, v] of Object.entries(change) as [LayerId, Values][]) {
    const t = tidy(id, v, m!);
    if (same(t, game[id]!) || (id === 'clic' && t.boite === 0)) delete mine[id];
    else mine[id] = t;
  }
  if (JSON.stringify(before) === JSON.stringify(mine)) return;
  if (Object.keys(mine).length) edits[type] = mine;
  else delete edits[type];
  if (step) remember(before);
}
function remember(before: Edits[string]): void {
  const after = copy(edits[type] ?? {});
  if (JSON.stringify(before) === JSON.stringify(after)) return;
  done.push({ type, before, after });
  undone = [];
  settled();
}
/** A change is over: saved, the ring drawn by the game, the panels up to date. */
function settled(t = type): void {
  store.save(t, edits[t] ?? {});
  if (t === type) reclicked(), setRing(edits[type]?.cercle as Measures['ring'] | undefined ?? null);
  panel();
  list();
  redraw();
}
async function replay(from: Step[], to: Step[], side: 'before' | 'after'): Promise<void> {
  const s = from.pop();
  if (!s) return;
  to.push(s);
  if (Object.keys(s[side]).length) edits[s.type] = copy(s[side]);
  else delete edits[s.type];
  if (s.type !== type) {
    store.save(s.type, edits[s.type] ?? {});
    await show(s.type);
  } else settled();
}

// ---- drawing ----
const layers = $<HTMLCanvasElement>('#calques');
const g = layers.getContext('2d')!;
let asked = 0;
const redraw = (): void => void (asked ||= requestAnimationFrame(frame));
let moving = false;
let last = 0;
function frame(t: number): void {
  asked = 0;
  if (!subject || !m) return;
  if (moving) sync(Math.min(100, t - last || 16));
  last = t;
  draw();
  paint();
  if (moving) redraw();
}
const scale = () => innerHeight / rig.viewHeight; // CSS pixels a tile
/** A spot of the picture plane in the window. */
const onScreen = (x: number, y: number): [number, number] => {
  const [ox, oy] = toScreen(at.x, at.y, at.z);
  return [ox + x * scale(), oy - y * scale()];
};
const ground = (x: number, z: number, up = 0): [number, number] => toScreen(at.x + x, at.y + up, at.z + z);
const shown = (id: LayerId) => !!game[id] && !hidden.has(id) && (!orbit || id === 'cercle' || id === 'emprise');
const colour = (id: LayerId) => LAYERS.find((l) => l.id === id)!.colour;

function line(points: [number, number][], stroke: string, width: number, fill?: string, dash: number[] = []): void {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
  if (fill) (g.fillStyle = fill), g.fill();
  g.setLineDash(dash);
  g.lineWidth = width + 2.5;
  g.strokeStyle = '#0009';
  g.stroke();
  g.lineWidth = width;
  g.strokeStyle = stroke;
  g.stroke();
  g.setLineDash([]);
}
const corners = (v: Values): [number, number][] => [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([a, b]) => onScreen(v.x + (a * v.w) / 2, v.y + (b * v.h) / 2));
const oval = (v: Values): [number, number][] => Array.from({ length: 48 }, (_, i) => onScreen(v.x + (Math.cos((i * Math.PI) / 24) * v.w) / 2, v.y + (Math.sin((i * Math.PI) / 24) * v.h) / 2));
const circle = (x: number, z: number, r: number, up = 0): [number, number][] => Array.from({ length: 64 }, (_, i) => ground(x + Math.cos((i * Math.PI) / 32) * r, z + Math.sin((i * Math.PI) / 32) * r, up));
/** The footprint's corner nearest north-west, from the model's middle. */
const corner = (v: Values): [number, number] => {
  const f = m!.foot as { size: number; depth: number };
  return [v.x - f.size / 2, v.y - f.depth / 2];
};

const tint = document.createElement('canvas');
function silhouette(c: string, of = clicks.pick): void {
  const { canvas, rect } = of;
  tint.width = canvas.width;
  tint.height = canvas.height;
  const t = tint.getContext('2d')!;
  t.drawImage(canvas, 0, 0);
  t.globalCompositeOperation = 'source-in';
  t.fillStyle = c;
  t.fillRect(0, 0, tint.width, tint.height);
  const [x, y] = onScreen(rect.x - rect.w / 2, rect.y + rect.h / 2);
  g.drawImage(tint, x, y, rect.w * scale(), rect.h * scale());
}

function paint(): void {
  const dpr = Math.min(2, devicePixelRatio);
  if (layers.width !== Math.round(innerWidth * dpr) || layers.height !== Math.round(innerHeight * dpr)) [layers.width, layers.height] = [Math.round(innerWidth * dpr), Math.round(innerHeight * dpr)];
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, innerWidth, innerHeight);
  const wide = (id: LayerId) => (id === chosen ? 2.5 : 1.5);
  if (m!.host && hostShown && shown('emprise')) {
    const { x, z, size, depth } = m!.host;
    const [x0, z0] = [x - size / 2, z - depth / 2];
    for (let i = 0; i < size; i++) for (let j = 0; j < depth; j++) if (!leavesTile(m!.host.type, i, j)) line([ground(x0 + i, z0 + j), ground(x0 + i + 1, z0 + j), ground(x0 + i + 1, z0 + j + 1), ground(x0 + i, z0 + j + 1)], '#ffffffb0', 1, undefined, [4, 4]);
  }
  if (shown('emprise')) {
    const v = now('emprise');
    if ('radius' in v) line(circle(0, 0, v.radius), colour('emprise'), wide('emprise'), '#ffd23f33');
    else {
      const [x0, z0] = corner(v);
      for (let i = 0; i < v.size; i++) for (let j = 0; j < v.depth; j++) if (!leavesTile(type, i, j)) line([ground(x0 + i, z0 + j), ground(x0 + i + 1, z0 + j), ground(x0 + i + 1, z0 + j + 1), ground(x0 + i, z0 + j + 1)], colour('emprise'), wide('emprise') - 0.5, '#ffd23f33');
    }
  }
  if (shown('clic')) {
    const v = now('clic');
    const set = !!edits[type]?.clic;
    if (m!.click.shape === 'modele') {
      silhouette(boxed() ? '#ff5fa266' : colour('clic'));
      if (boxed()) line(corners(v), colour('clic'), wide('clic'), set ? '#ff5fa222' : undefined);
    } else {
      if (clicks.pick.box.w) silhouette('#ff5fa277'); // the model itself is clicked too, past its box or a god's feet (Thor's hammer)
      line(m!.click.shape === 'pieds' ? oval(v) : corners(v), colour('clic'), wide('clic'), '#ff5fa226');
    }
  }
  if (shown('coupe') && (chosen === 'coupe' || edits[type]?.coupe)) {
    // a sheet at the height of the cut, over the whole footprint
    const f = m!.foot as { size: number; depth: number };
    const [w, d] = [f.size / 2, f.depth / 2];
    const up = now('coupe').haut;
    line([ground(-w, -d, up), ground(w, -d, up), ground(w, d, up), ground(-w, d, up)], colour('coupe'), wide('coupe'), '#ff9d3f22', [7, 5]);
  }
  if (lit && !orbit) silhouette(colour('pieces'), lit);
  // The ring itself is the game's, on the model's side; drawn here only while it is dragged, or picked.
  if (shown('cercle') && (chosen === 'cercle' || orbit)) {
    const v = now('cercle');
    line(circle(v.x, v.z, v.r, v.lift), colour('cercle'), chosen === 'cercle' ? 2 : 1, undefined, [5, 5]);
  }
  if (shown('barres')) {
    const all = bars();
    const [ox, oy] = onScreen(0, 0);
    const k = scale() / PPT;
    for (const b of BARS) if (all[b]) {
      g.save();
      g.translate(ox, oy);
      g.scale(k, k);
      g.translate(-REF.w / 2, -REF.h / 2);
      playBar(g, m!.bars[b]!, all[b]!);
      g.restore();
    }
    const box = around(Object.values(all));
    if (chosen === 'barres') line(corners({ ...box, w: box.w + 8 / scale(), h: box.h + 8 / scale() }), colour('barres'), 1.5);
  }
  for (const [x, y] of handles().map((h) => h.at)) {
    g.beginPath();
    g.arc(x, y, 7, 0, 7);
    g.fillStyle = '#fff';
    g.fill();
    g.lineWidth = 2.5;
    g.strokeStyle = '#111';
    g.stroke();
  }
}

// ---- handles ----
/** A grip of the chosen layer: `to` gives the layer's values with the grip taken `dx`, `dy` tiles away on the screen. */
interface Grip { at: [number, number]; to: (from: Values, dx: number, dy: number) => Values }
const onGround = (dx: number, dy: number) => (orbit ? { x: 0, z: 0 } : screenToGround(dx, dy));
/** `v` moved by a movement on the screen, in tiles. */
function shift(id: LayerId, v: Values, dx: number, dy: number): Values {
  if (id === 'pieces' || (id === 'clic' && !boxed())) return v;
  if (id === 'coupe') return { haut: v.haut + dy };
  if (id === 'emprise') {
    if ('radius' in v) return v; // it stays round the unit's own place
    const p = onGround(dx, dy);
    return { ...v, x: Math.round(v.x + p.x), y: Math.round(v.y + p.z) };
  }
  if (id === 'cercle') {
    const p = onGround(dx, dy);
    return { ...v, x: v.x + p.x, z: v.z + p.z };
  }
  return { ...v, x: v.x + dx, y: v.y + dy };
}
function handles(): Grip[] {
  const id = chosen;
  if (!m || orbit || !shown(id) || (TOUCH && !armed) || (id === 'clic' && !boxed())) return [];
  const v = now(id);
  if (id === 'pieces') return [];
  if (id === 'coupe') return [{ at: ground(0, 0, v.haut), to: (f, _dx, dy) => ({ haut: f.haut + dy / Math.cos(PITCH) }) }];
  if (id === 'cercle') {
    const p = screenToGround(1, 0);
    return [
      { at: ground(v.x, v.z, v.lift), to: (f, dx, dy) => shift(id, f, dx, dy) },
      { at: ground(v.x + p.x * v.r, v.z + p.z * v.r, v.lift), to: (f, dx) => ({ ...f, r: f.r + dx }) },
    ];
  }
  if (id === 'emprise') {
    if ('radius' in v) {
      const p = screenToGround(1, 0);
      return [{ at: ground(p.x * v.radius, p.z * v.radius), to: (f, dx) => ({ ...f, radius: f.radius + dx }) }];
    }
    const [x0, z0] = corner(v);
    const side = (kx: number, kz: number): Grip => ({
      at: ground(x0 + (kx ? v.size : v.size / 2), z0 + (kz ? v.depth : v.depth / 2)),
      to: (f, dx, dy) => {
        const p = onGround(dx, dy);
        return { ...f, size: f.size + Math.round(p.x) * kx, depth: f.depth + Math.round(p.z) * kz };
      },
    });
    return [side(1, 1), side(1, 0), side(0, 1)];
  }
  if (id === 'barres') {
    const { y } = around(Object.values(bars()));
    return [-1, 1].map((a) => ({
      at: onScreen(v.x + (a * v.w) / 2, y),
      to: (f, dx) => {
        const w = Math.max(0.1, f.w + a * dx);
        return { ...f, w, x: f.x + (a * (w - f.w)) / 2 };
      },
    }));
  }
  const pull = (a: number, b: number): Grip => ({
    at: onScreen(v.x + (a * v.w) / 2, v.y + (b * v.h) / 2),
    // the opposite side stays where it is
    to: (f, dx, dy) => {
      const w = Math.max(0.1, f.w + a * dx);
      const h = Math.max(0.02, f.h + b * dy);
      return { ...f, w, h, x: f.x + (a * (w - f.w)) / 2, y: f.y + (b * (h - f.h)) / 2 };
    },
  });
  if (m.click.shape === 'pieds') return [{ at: onScreen(v.x + v.w / 2, v.y), to: (f, dx) => ({ ...f, w: f.w + 2 * dx }) }];
  return [[-1, 1], [0, 1], [1, 1], [1, 0], [1, -1], [0, -1], [-1, -1], [-1, 0]].map(([a, b]) => pull(a, b));
}
const inside = (p: [number, number][], x: number, y: number): boolean => {
  let on = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) on = !on;
  return on;
};
/** The layer under the pointer: the thin things first, then the wide zones, the chosen one before the others. */
function under(x: number, y: number): LayerId | null {
  const hit = (id: LayerId): boolean => {
    if (!shown(id)) return false;
    const v = now(id);
    if (id === 'barres') {
      const box = around(Object.values(bars()));
      return inside(corners({ ...box, w: box.w + 16 / scale(), h: box.h + 12 / scale() }), x, y);
    }
    if (id === 'cercle') return inside(circle(v.x, v.z, v.r + 8 / scale(), v.lift), x, y) && !inside(circle(v.x, v.z, Math.max(0, v.r - 8 / scale()), v.lift), x, y);
    if (id === 'emprise') return 'radius' in v ? inside(circle(0, 0, v.radius), x, y) : inside([[0, 0], [1, 0], [1, 1], [0, 1]].map(([a, b]) => ground(corner(v)[0] + a * v.size, corner(v)[1] + b * v.depth)), x, y);
    if (id !== 'clic') return false;
    return inside(m!.click.shape === 'pieds' ? oval(v) : corners(v), x, y);
  };
  return ['barres' as const, 'cercle' as const, chosen, 'clic' as const, 'emprise' as const].find(hit) ?? null;
}

// ---- pointer ----
type Drag = { x: number; y: number; before: Edits[string]; from: Values; grip: Grip | null; id: LayerId };
let drag: Drag | null = null;
let pulled = false;
/** The layer a click picks when it lets go without having pulled. */
let tapped: LayerId | null = null;
const fingers = new Map<number, [number, number]>();
let pinch = 0;
let cam: { x: number; y: number; px: number; py: number; yaw: number; pitch: number } | null = null;
layers.addEventListener('pointerdown', (e) => {
  if (!m) return;
  layers.focus({ preventScroll: true });
  layers.setPointerCapture(e.pointerId);
  fingers.set(e.pointerId, [e.clientX, e.clientY]);
  tapped = null;
  if (fingers.size === 2) {
    if (drag) cancel();
    cam = null;
    const [a, b] = [...fingers.values()];
    pinch = Math.hypot(a[0] - b[0], a[1] - b[1]) * rig.viewHeight;
    return;
  }
  const [x, y] = [e.clientX, e.clientY];
  const reach = e.pointerType === 'mouse' ? 12 : 24;
  // the middle of the bars moves them, however short they are on the screen
  const middle = chosen === 'barres' && shown(chosen) && Math.abs(x - onScreen(now(chosen).x, 0)[0]) < (now(chosen).w * scale()) / 4;
  const grip = (middle ? [] : handles()).map((h) => ({ h, d: Math.hypot(h.at[0] - x, h.at[1] - y) })).filter((o) => o.d < reach).sort((a, b) => a.d - b.d)[0]?.h ?? null;
  const id = grip ? chosen : e.button === 0 ? under(x, y) : null;
  if (id && !orbit) {
    pulled = false;
    // A wide zone, or anything under a finger, moves only once it has been picked: before that, a pull moves the view.
    const thin = id !== 'clic' && id !== 'emprise' && e.pointerType === 'mouse';
    const ready = grip || (armed && chosen === id) || thin;
    if (!ready) (cam = { x, y, px: pan.x, py: pan.y, yaw: 0, pitch: 0 }), (tapped = id);
    else choose(id), (armed = true);
    if (ready) drag = { x, y, before: copy(edits[type] ?? {}), from: now(id), grip, id };
    redraw();
  } else cam = { x, y, px: pan.x, py: pan.y, yaw: orbit?.yaw ?? 0, pitch: orbit?.pitch ?? 0 };
});
layers.addEventListener('pointermove', (e) => {
  if (!m) return;
  if (fingers.has(e.pointerId)) fingers.set(e.pointerId, [e.clientX, e.clientY]);
  if (fingers.size === 2) {
    const [a, b] = [...fingers.values()];
    zoomTo(pinch / Math.max(20, Math.hypot(a[0] - b[0], a[1] - b[1])));
    return;
  }
  if (drag) {
    const [dx, dy] = [(e.clientX - drag.x) / scale(), (drag.y - e.clientY) / scale()];
    if (!pulled && Math.hypot(dx, dy) * scale() < 3) return;
    pulled = true;
    const to = tidy(drag.id, drag.grip ? drag.grip.to(drag.from, dx, dy) : shift(drag.id, drag.from, dx, dy), m);
    apply({ [drag.id]: to }, false);
    numbers();
    redraw();
  } else if (cam) {
    if (orbit) setOrbit({ yaw: cam.yaw - (e.clientX - cam.x) * 0.008, pitch: Math.min(1.5, Math.max(0.05, cam.pitch + (e.clientY - cam.y) * 0.006)) });
    else if (tapped && Math.hypot(e.clientX - cam.x, e.clientY - cam.y) < 5) return;
    else (tapped = null), pan.set(cam.px + e.clientX - cam.x, cam.py + e.clientY - cam.y);
    redraw();
  } else if (e.pointerType === 'mouse') {
    const grip = handles().some((h) => Math.hypot(h.at[0] - e.clientX, h.at[1] - e.clientY) < 12);
    layers.style.cursor = grip ? 'nwse-resize' : !orbit && under(e.clientX, e.clientY) ? 'move' : 'grab';
  }
});
const cancel = () => {
  if (Object.keys(drag!.before).length) edits[type] = drag!.before;
  else delete edits[type];
  drag = null;
  numbers();
  redraw();
};
const up = (e: PointerEvent) => {
  fingers.delete(e.pointerId);
  cam = null;
  if (tapped && e.type === 'pointerup') choose(tapped), (armed = true), redraw();
  tapped = null;
  if (!drag) return;
  const { before } = drag;
  drag = null;
  if (pulled) remember(before);
  redraw();
};
layers.addEventListener('pointerup', up);
layers.addEventListener('pointercancel', up);
const zoomTo = (h: number) => {
  rig.viewHeight = Math.min(40, Math.max(1.5, h));
  redraw();
};
layers.addEventListener('wheel', (e) => {
  e.preventDefault();
  zoomTo(rig.viewHeight * Math.exp(e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
}, { passive: false });

// ---- keyboard ----
let held: Edits[string] | null = null; // the settings before a run of arrow keys: one step to undo
addEventListener('keydown', (e) => {
  const typing = (e.target as HTMLElement).closest?.('input:not([type=checkbox]), textarea, dialog');
  const undo = (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z';
  // from a field of the panel too: what is typed there counts first
  if (undo && typing?.closest('#couches')) (typing as HTMLElement).blur();
  else if (typing) return;
  if (!m) return;
  if (undo) {
    e.preventDefault();
    void (e.shiftKey ? replay(undone, done, 'after') : replay(done, undone, 'before'));
    return;
  }
  if (e.key === 'PageUp' || e.key === 'PageDown') {
    e.preventDefault();
    go(e.key === 'PageDown' ? 1 : -1);
    return;
  }
  const dir = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key];
  if (!dir || e.metaKey || e.ctrlKey || (e.target as HTMLElement).closest?.('#liste') || !shown(chosen) || orbit) return;
  e.preventDefault();
  held ??= copy(edits[type] ?? {});
  const v = now(chosen);
  const k = e.altKey ? 0.01 : 0.05;
  const [dx, dy] = dir;
  const tiles = chosen === 'emprise' && 'size' in v;
  let to: Values;
  if (e.shiftKey) {
    if (chosen === 'coupe' || chosen === 'pieces' || (chosen === 'clic' && !boxed())) return;
    if (tiles) to = { ...v, size: v.size + dx, depth: v.depth + dy };
    else if ('radius' in v) to = { ...v, radius: v.radius + (dx + dy) * k };
    else if ('r' in v) to = { ...v, r: v.r + (dx + dy) * k };
    else if (chosen === 'barres') to = { ...v, w: v.w + dx * k };
    else to = m.click.shape === 'pieds' && chosen === 'clic' ? { ...v, w: v.w + (dx + dy) * k } : { ...v, w: v.w + dx * k, h: v.h + dy * k };
  } else if (tiles) to = { ...v, x: v.x + dx, y: v.y - dy };
  else to = shift(chosen, v, dx * k, dy * k);
  apply({ [chosen]: to }, false);
  numbers();
  redraw();
});
addEventListener('keyup', (e) => {
  if (e.key.startsWith('Arrow')) letGo();
});
/** The run of arrow keys is over: kept, and one step to undo. */
function letGo(): void {
  if (!held) return;
  const before = held;
  held = null;
  remember(before);
}

// ---- the panel ----
const SOURCES: Record<string, (t: string) => string> = {
  modele: () => "Dans le jeu : la forme exacte du modèle, sans aucun chiffre (src/game/input.ts, rayHits). La coupe et les pièces ignorées, plus bas, la retaillent.",
  boite: () => "Dans le jeu : la boîte du modèle dessiné, plus 10 pixels (src/game/input.ts, measureRect et PICK_MARGIN_PX). Le modèle lui-même se clique aussi là où il dépasse. Elle suit l'animation ; une boîte réglée ici reste fixe.",
  pieds: (t) => `Dans le jeu : une ellipse aux pieds, ${(DEFS[t] as UnitDef).pickFeet ?? 0.6} fois le rayon du cercle (src/data.ts pickFeet, src/game/input.ts godZone). Un ordre prend tout le corps ; un objet à part (le marteau de Thor) se clique aussi.`,
  batiment: (t) => `src/data.ts, champs size et depth. Ces cases bloquent le passage (src/sim/world.ts, block). Le jeu ne sait pas lire le décalage.${(DEFS[t] as BuildingDef).moduleOf ? " Un module est dessiné rapproché de son bâtiment, son emprise et ses barres restent sur ses propres cases." : ''}`,
  coupe: (t) => SEE_THROUGH[t] ? "src/data.ts, SEE_THROUGH : un clic qui rencontre d'abord le modèle plus haut que ce niveau le traverse (le socle seul se clique)." : "src/game/input.ts, PICK_TOP : un clic qui rencontre d'abord le modèle plus haut que ce niveau le traverse. Au sommet du modèle, tout est cliquable.",
  pieces: () => "Dans le modèle, userData.noPick : le clic traverse la pièce. Passez sur un nom pour voir la pièce. Les noms sont ceux du fichier 3D ; les parties fondues ensemble ne se séparent pas.",
  unite: () => "src/data.ts, champ radius : la place que l'unité prend parmi les autres.",
  cercle: () => 'src/render/units.ts : RING_RADIUS, sinon ringRadius ; RING_OFFSET ; RING_LIFT, ou AIR_RING_RISE en vol.',
  barres: () => "Un seul bloc : elles se déplacent et s'élargissent ensemble, Haut est celui de la barre de vie. L'écart s'ajoute à celui du jeu, entre une barre et sa voisine. Dans le jeu (src/render/overlay.ts, draw), elles sont calculées depuis le sommet du modèle, la taille au sol ou le rayon.",
};
const sourceOf = (id: LayerId): string => SOURCES[id === 'clic' ? m!.click.shape : id === 'emprise' ? ('radius' in m!.foot ? 'unite' : 'batiment') : id](type);
const fr = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 3 });

function choose(id: LayerId): void {
  if (chosen === id) return;
  chosen = id;
  lit = null;
  panel();
  redraw();
}
function panel(): void {
  const box = $('#couches');
  const focus = (document.activeElement as HTMLElement | null)?.id;
  box.replaceChildren(...LAYERS.filter((l) => game[l.id]).map((l) => {
    const set = !!edits[type]?.[l.id];
    const fresh = novel[type]?.[l.id] ?? [];
    const el = document.createElement('section');
    el.className = `couche${l.id === chosen ? ' choisie' : ''}`;
    el.style.setProperty('--c', l.colour);
    el.innerHTML = `<div><label class="voir" title="Afficher ou masquer"><input type="checkbox" id="voir-${l.id}" aria-label="Afficher : ${l.name}"${hidden.has(l.id) ? '' : ' checked'}></label>
      <button class="choix" id="choix-${l.id}" aria-expanded="${l.id === chosen}"><i></i>${l.name}${fresh.length ? `<small class="neuf">hors du jeu</small>` : ''}${set ? '<em>réglé</em>' : ''}</button></div>
      <div class="detail"><div class="champs"></div>${l.id === 'emprise' && set ? '<p class="adrien">À soumettre à Adrien : l\'emprise touche aux règles.</p>' : ''}
      <div class="deux"><button data-a="auto">Automatique</button><button data-a="jeu"${set ? '' : ' disabled'}>Valeur d'origine</button></div><p class="note source"></p></div>`;
    el.querySelector('input')!.onchange = (e) => {
      if ((e.target as HTMLInputElement).checked) hidden.delete(l.id);
      else hidden.add(l.id);
      showRing(!hidden.has('cercle'));
      sync(1500);
      sync(1500);
      redraw();
    };
    el.querySelector<HTMLElement>('.choix')!.onclick = () => ((armed = true), choose(l.id), redraw());
    if (l.id === 'pieces' || l.id === 'coupe' || (l.id === 'clic' && m!.click.shape === 'modele')) el.querySelector('[data-a=auto]')!.remove();
    if (l.id === chosen && l.id === 'pieces') el.querySelector('.champs')!.replaceWith(pieceList());
    if (l.id === chosen && l.id === 'clic' && !boxed()) {
      const b = Object.assign(document.createElement('button'), { textContent: 'Remplacer par une boîte' });
      b.onclick = () => ((armed = true), apply({ clic: { ...rounded({ x: clicks.pick.box.x, y: clicks.pick.box.y, w: clicks.pick.box.w, h: clicks.pick.box.h }), boite: 1 } }));
      el.querySelector('.deux')!.prepend(b);
      el.querySelector('.champs')!.remove();
      el.querySelector('.source')!.textContent = sourceOf(l.id);
    } else if (l.id === chosen && l.id === 'pieces') el.querySelector('.source')!.textContent = sourceOf(l.id);
    else if (l.id === chosen) {
      el.querySelector('.source')!.textContent = sourceOf(l.id);
      el.querySelector('.champs')!.append(...fieldsOf(l.id, m!).map((f) => {
        const lab = document.createElement('label');
        lab.innerHTML = `<span>${f.label}${fresh.includes(f.key) ? ' <b class="neuf">hors du jeu</b>' : ''}</span><input type="number" id="champ-${f.key}" step="${f.step}"${f.min === undefined ? '' : ` min="${f.min}"`}${f.max === undefined ? '' : ` max="${f.max}"`}><small>origine : ${fr(game[l.id]![f.key])}</small>`;
        const i = lab.querySelector('input')!;
        i.value = String(now(l.id)[f.key]);
        i.onchange = () => {
          const n = i.valueAsNumber;
          if (Number.isFinite(n)) apply({ [l.id]: { ...now(l.id), [f.key]: n } });
          numbers();
        };
        return lab;
      }));
    }
    const autoButton = el.querySelector<HTMLElement>('[data-a=auto]');
    if (autoButton) autoButton.onclick = () => apply({ [l.id]: auto(l.id, m!) });
    el.querySelector<HTMLElement>('[data-a=jeu]')!.onclick = () => apply({ [l.id]: game[l.id]! });
    return el;
  }));
  if (brought[type]) box.prepend(Object.assign(document.createElement('p'), { className: 'note', id: 'reunies', textContent: `Ces barres avaient été réglées une par une ; elles forment maintenant un seul bloc${brought[type].length ? ` (${brought[type].join(' ; ')})` : ''}.` }));
  if (m!.host) {
    const lab = Object.assign(document.createElement('label'), { className: 'porteur' });
    const c = Object.assign(document.createElement('input'), { type: 'checkbox', checked: hostShown, id: 'voir-porteur' });
    c.onchange = () => (showHost((hostShown = c.checked)), frameUp(), redraw());
    lab.append(c, `${nameOf(m!.host.type)}, son bâtiment, en transparence`);
    box.prepend(lab);
  }
  if (focus) document.getElementById(focus)?.focus({ preventScroll: true });
  $<HTMLButtonElement>('#annuler').disabled = !done.length;
  $<HTMLButtonElement>('#retablir').disabled = !undone.length;
  $<HTMLButtonElement>('#jeu').disabled = !edits[type];
  $<HTMLButtonElement>('#exporter').disabled = !Object.keys(edits).length;
}
/** The fields alone, while a layer is pulled. */
function numbers(): void {
  for (const f of fieldsOf(chosen, m!)) {
    const i = document.getElementById(`champ-${f.key}`) as HTMLInputElement | null;
    if (i) i.value = String(now(chosen)[f.key]);
  }
}
/** The model's pieces, each to be ignored or not. */
function pieceList(): HTMLElement {
  const box = Object.assign(document.createElement('div'), { className: 'pieces' });
  const v = now('pieces');
  box.append(...m!.parts.map(({ key, unseen }, i) => {
    const lab = document.createElement('label');
    const c = Object.assign(document.createElement('input'), { type: 'checkbox', checked: !!v[key], id: `piece-${i}` });
    lab.append(c, key);
    if (unseen) lab.append(Object.assign(document.createElement('small'), { textContent: 'invisible, mais cliquable' }));
    c.onchange = () => apply({ pieces: { ...now('pieces'), [key]: c.checked ? 1 : 0 } });
    lab.onpointerenter = c.onfocus = () => ((lit = pieceMask(key)), redraw());
    lab.onpointerleave = c.onblur = () => ((lit = null), redraw());
    return lab;
  }));
  return box;
}
$('#auto').onclick = () => {
  apply(Object.fromEntries((Object.keys(game) as LayerId[]).filter((id) => id !== 'emprise' && id !== 'coupe' && id !== 'pieces' && (id !== 'clic' || m!.click.shape !== 'modele')).map((id) => [id, auto(id, m!)])));
  frameUp();
  redraw();
};
$('#jeu').onclick = () => apply(game);
$('#annuler').onclick = () => void replay(done, undone, 'before');
$('#retablir').onclick = () => void replay(undone, done, 'after');
$('#regles dl').innerHTML = ([['clic', 'Zone cliquable'], ['cercle', 'Cercle de sélection'], ['barres', 'Barres'], ['emprise', 'Emprise au sol']] as const).map(([k, n]) => `<dt>${n}</dt><dd>${RULES[k]}</dd>`).join('');

// ---- the view ----
function frameUp(): void {
  // the model, its ring, its click zone and its bars hold in what the panels leave free
  const { r, lift, x, z } = now('cercle');
  const ring = { x: (x - z) * Math.SQRT1_2, y: lift * Math.cos(PITCH) - (x + z) * Math.SQRT1_2 * Math.sin(PITCH), w: 2.4 * r, h: 2.4 * r * Math.sin(PITCH) };
  const all = [m!.drawn.box, clicks.pick.box, ...(m!.host && hostShown ? [m!.host.box] : []), ring, now('clic'), ...Object.values(bars()), floor()].filter((b) => b.w);
  const [x0, x1] = [Math.min(...all.map((b) => b.x - b.w / 2)), Math.max(...all.map((b) => b.x + b.w / 2))];
  const [y0, y1] = [Math.min(...all.map((b) => b.y - b.h / 2)), Math.max(...all.map((b) => b.y + b.h / 2))];
  rig.viewHeight = Math.min(40, Math.max(((y1 - y0) * innerHeight) / (free.h * 0.88), ((x1 - x0) * innerHeight) / (free.w * 0.88)));
  pan.set((-(x0 + x1) / 2) * scale(), ((y0 + y1) / 2) * scale());
}
/** The box the footprint fills in the picture plane. */
function floor(): { x: number; y: number; w: number; h: number } {
  const v = now('emprise');
  if ('radius' in v) return { x: 0, y: 0, w: 2 * v.radius, h: 2 * v.radius * Math.sin(PITCH) };
  const s = (v.size + v.depth) * Math.SQRT1_2;
  return { x: (v.x - v.y) * Math.SQRT1_2, y: -(v.x + v.y) * Math.SQRT1_2 * Math.sin(PITCH), w: s, h: s * Math.sin(PITCH) };
}
function layout(): void {
  const small = innerWidth <= 800;
  const w = (q: string) => $(q).getBoundingClientRect();
  if (small) {
    const open = document.querySelector('.panneau.ouvert')?.getBoundingClientRect().height ?? 0;
    document.body.style.setProperty('--feuille', `${open}px`);
    Object.assign(free, { x: 0, y: 70, w: innerWidth, h: innerHeight - 70 - 118 - open });
  } else Object.assign(free, { x: w('#liste').right, y: 76, w: w('#reglages').left - w('#liste').right, h: innerHeight - 76 - 74 });
}
addEventListener('resize', () => (layout(), m && frameUp(), redraw()));
$('#cadrer').onclick = () => {
  frameUp();
  if (orbit) setOrbit({ yaw: YAW, pitch: PITCH });
  redraw();
};
const press = (b: HTMLElement, on: boolean) => b.setAttribute('aria-pressed', String(on));
$('#libre').onclick = (e) => {
  setOrbit(orbit ? null : { yaw: YAW, pitch: PITCH });
  press(e.currentTarget as HTMLElement, !!orbit);
  $('#mode').hidden = !orbit;
  redraw();
};
$('#bouge').onclick = (e) => {
  moving = !moving;
  press(e.currentTarget as HTMLElement, moving);
  last = performance.now();
  redraw();
};
for (const b of document.querySelectorAll<HTMLElement>('#onglets button')) b.onclick = () => {
  const p = $(`#${b.dataset.p}`);
  const open = !p.classList.contains('ouvert');
  document.querySelectorAll('.panneau').forEach((o) => o.classList.toggle('ouvert', o === p && open));
  document.querySelectorAll<HTMLElement>('#onglets button').forEach((o) => press(o, o === b && open));
  layout();
  if (m) frameUp();
  redraw();
};

// ---- the list ----
let camp = '';
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const wanted = () => {
  const q = plain($<HTMLInputElement>('#cherche').value.trim());
  return TYPES.filter((t) => (!camp || (camp === 'regles' ? !!edits[t] : (DEFS[t] as Def).faction === camp)) && (!q || plain(`${nameOf(t)} ${t}`).includes(q)));
};
let drawnList = '';
function list(): void {
  const some = wanted();
  const key = some.join();
  if (key !== drawnList) {
    drawnList = key;
    let head = '';
    $('#modeles').replaceChildren(...some.flatMap((t) => {
      const b = document.createElement('button');
      b.dataset.type = t;
      b.textContent = label(t);
      b.append(Object.assign(document.createElement('span'), { textContent: DEFS[t].kind === 'building' ? 'bâtiment' : 'unité' }));
      b.onclick = (e) => {
        // the arrows then move the layer; from the keyboard the list keeps the focus
        if (e.detail) layers.focus({ preventScroll: true });
        if (e.detail && innerWidth <= 800) $('#onglets [data-p=liste]').click();
        void show(t);
      };
      const li = document.createElement('li');
      li.append(b);
      if (campOf(t) === head) return [li];
      head = campOf(t);
      return [Object.assign(document.createElement('li'), { className: 'camp', textContent: head }), li];
    }));
  }
  for (const b of document.querySelectorAll<HTMLElement>('#modeles button')) {
    b.classList.toggle('regle', !!edits[b.dataset.type!]);
    b.setAttribute('aria-current', String(b.dataset.type === type));
  }
  const n = Object.keys(edits).length;
  $('#compte').textContent = `${some.length} sur ${TYPES.length} modèles, ${n} réglé${n > 1 ? 's' : ''}`;
}
$('#cherche').oninput = list;
$('#camps').append(...[['', 'Tous'], ...CAMPS, ['regles', 'Réglés']].map(([id, name]) => {
  const b = document.createElement('button');
  b.textContent = name;
  press(b, id === camp);
  b.onclick = () => {
    camp = id;
    document.querySelectorAll<HTMLElement>('#camps button').forEach((o) => press(o, o === b));
    list();
  };
  return b;
}));
function go(by: number): void {
  const some = wanted().length ? wanted() : TYPES;
  void show(some[(some.indexOf(type) + by + some.length) % some.length]);
}
$('#avant').onclick = () => go(-1);
$('#apres').onclick = () => go(1);

// ---- a model shown ----
/** The settings kept for the model shown, brought to what this page and this version of the game have. */
function adopt(t: string): void {
  if (BARS.some((b) => edits[t]?.[b])) {
    const { layers, notes } = gather(edits[t], m!);
    edits[t] = layers;
    brought[t] = notes;
  }
  // Settings of another version of the model or the game: only what this one has, the rest as the game's.
  for (const [id, v] of Object.entries(edits[t] ?? {}) as [LayerId, Values][]) if (game[id]) edits[t]![id] = tidy(id, Object.fromEntries(Object.entries(game[id]!).map(([k, n]) => [k, v[k] ?? n])), m!);
  // A setting the game has caught up with is one no more.
  for (const [id, v] of Object.entries(edits[t] ?? {}) as [LayerId, Values][]) if (!game[id] || same(v, game[id]!)) delete edits[t]![id];
  if (edits[t] && !Object.keys(edits[t]).length) delete edits[t];
}
let asking = '';
/** How long the last change of model took, from the click to its picture (ms). */
let took = 0;
async function show(t: string): Promise<void> {
  const from = performance.now();
  asking = t;
  $('#nom').textContent = label(t);
  $('#sorte').textContent = `${campOf(t)}, ${DEFS[t].kind === 'building' ? 'bâtiment' : 'unité'}`;
  const wait = setTimeout(() => ($('#attente').textContent = 'Chargement du modèle…'), 150);
  try {
    await load(t);
  } catch (e) {
    console.error(e);
    clearTimeout(wait);
    if (asking === t) $('#attente').textContent = "Le modèle n'a pas pu être chargé.";
    return;
  }
  clearTimeout(wait);
  if (asking !== t) return;
  if (drag) cancel();
  letGo();
  armed = false;
  lit = null;
  $('#attente').textContent = '';
  noRing();
  showRing(true);
  type = t;
  put(t);
  m = measure();
  game = known[t] = gameValues(m);
  const mine = m;
  novel[t] = Object.fromEntries((Object.keys(game) as LayerId[]).map((id) => [id, newFields(id, mine)]));
  if (!game[chosen]) chosen = 'clic';
  adopt(t);
  clicksFor = '';
  reclicked();
  if (edits[t]?.cercle) setRing(edits[t].cercle as unknown as Measures['ring']);
  if (hidden.has('cercle')) showRing(false), sync(1500);
  layout();
  frameUp();
  panel();
  list();
  document.querySelector('#modeles li:has([aria-current=true])')?.scrollIntoView({ block: 'nearest' });
  frame(performance.now());
  took = performance.now() - from;
  store.view(t);
  ahead(t);
}

/** The neighbours in the list, ready before they are asked for. */
function ahead(t: string): void {
  const some = wanted();
  const i = some.indexOf(t);
  setTimeout(() => [some[i + 1], some[i - 1]].forEach((o) => o && o !== t && void load(o).catch(() => {})), 200);
}

// ---- export, import ----
function exported(): Export {
  const modeles: Export['modeles'] = {};
  for (const t of TYPES) {
    const e = edits[t];
    if (!e) continue;
    const reglages: Export['modeles'][string]['reglages'] = {};
    for (const [id, v] of Object.entries(e) as [LayerId, Values][]) reglages[id] = { ...(t === type ? { jeu: game[id] } : known[t]?.[id] ? { jeu: known[t]![id] } : {}), regle: v, ...(id === 'emprise' ? { aSoumettreAAdrien: true as const } : {}), ...(novel[t]?.[id]?.some((k) => !same({ k: v[k] ?? 0 }, { k: known[t]?.[id]?.[k] ?? 0 })) ? { donneeNouvelle: true as const } : {}) };
    modeles[t] = { nom: nameOf(t), camp: campOf(t), reglages };
  }
  return { format: FORMAT, version: 2, jeu: { version: __VERSION__, commit: __COMMIT__ }, repere: FRAME, modeles };
}
const dialog = $<HTMLDialogElement>('#fichier');
function open(title: string, note: string, text: string, buttons: [string, () => void][]): void {
  dialog.querySelector('h2')!.textContent = title;
  dialog.querySelector('.note')!.textContent = note;
  dialog.querySelector('.erreur')!.textContent = '';
  const area = dialog.querySelector('textarea')!;
  area.value = text;
  area.readOnly = !!text;
  area.hidden = !!text; // no code shown unless it has to be copied by hand
  dialog.querySelector('.actions')!.replaceChildren(...[...buttons, ['Fermer', () => dialog.close()] as [string, () => void]].map(([name, f], i) => {
    const b = document.createElement('button');
    b.textContent = name;
    if (!i) b.className = 'plein';
    b.onclick = f;
    return b;
  }));
  dialog.showModal();
}
const say = (s: string) => (dialog.querySelector('.erreur')!.textContent = s);
/** The game's values of the models set in an earlier visit and not seen in this one, for the file. */
async function readGame(): Promise<void> {
  const missing = Object.keys(edits).filter((t) => !known[t] || BARS.some((b) => edits[t][b]));
  if (!missing.length) return;
  const back = type;
  for (const t of missing) await show(t);
  await show(back);
}
$('#exporter').onclick = async () => {
  await readGame();
  const text = JSON.stringify(exported(), null, 2);
  const n = Object.keys(edits).length;
  open('Exporter les réglages', `${n} modèle${n > 1 ? 's' : ''} : une copie de secours de ce qui diffère des valeurs d'origine (jeu ${__VERSION__}). Inutile pour que la vigie les applique.`, text, [
    ['Télécharger', () => void store.download('xcraft-reglages.json', text).then((ok) => say(ok ? 'Fichier proposé.' : 'Téléchargement indisponible ici : utilisez Copier.'))],
    ['Copier', () => navigator.clipboard.writeText(text).then(() => say('Copié.'), () => ((dialog.querySelector('textarea')!.hidden = false), dialog.querySelector('textarea')!.select(), say('Copie refusée par le navigateur : le texte est sélectionné, copiez-le.')))],
  ]);
};
/** Settings read from a file take the place of the same models' own. */
function take(text: string): void {
  const got = parse(text, (t) => TYPES.includes(t));
  const split = Object.keys(got.edits).filter((t) => BARS.some((b) => got.edits[t][b])).length;
  for (const [t, e] of Object.entries(got.edits)) {
    edits[t] = e;
    store.save(t, e);
  }
  done = [];
  undone = [];
  void show(type);
  list();
  if (!Object.keys(got.edits).length && !got.dropped.length) say('Cet export ne contient aucun réglage.');
  else if (got.dropped.length || split) say([got.dropped.length ? `Inconnus ou incomplets, laissés de côté : ${got.dropped.join(', ')}.` : '', split ? `Barres réglées une par une dans ${split} modèle${split > 1 ? 's' : ''} : réunies en un seul bloc, le détail est dit à l'ouverture du modèle.` : ''].join(' ').trim());
  else dialog.close();
}
$('#importer').onclick = () => {
  const file = Object.assign(document.createElement('input'), { type: 'file', accept: '.json,application/json' });
  file.onchange = async () => (dialog.querySelector('textarea')!.value = (await file.files?.[0]?.text()) ?? '');
  open('Importer des réglages', "Collez un export de cette page, ou choisissez son fichier. Les modèles qu'il contient remplacent leurs réglages actuels.", '', [
    ['Importer', () => {
      try {
        take(dialog.querySelector('textarea')!.value);
      } catch (e) {
        say((e as Error).message);
      }
    }],
    ['Choisir un fichier', () => file.click()],
  ]);
};

// ---- start ----
onLate(redraw);
layout();
list();
const START = { type: 'modcuvegenetique' };
void offerApp($<HTMLButtonElement>('#appli')).catch(console.error);
void store.open({
  edits: (t, e) => {
    if (Object.keys(e).length) edits[t] = e;
    else delete edits[t];
    if (t === type && m && !drag) {
      adopt(t);
      reclicked();
      setRing((edits[t]?.cercle as unknown as Measures['ring']) ?? null);
      panel();
      redraw();
    }
    list();
  },
  state: (s, read) => {
    $('#garde').textContent = s;
    $('#suite').hidden = !read;
  },
}).then((view) => show(view && TYPES.includes(view) ? view : START.type));

// For the checks (tools/reglage/check.mjs): the page's own state, nothing of the game.
Object.assign(window, { reglage: { onScreen, grips: () => handles().map((h) => h.at), TYPES, show, units, world, pickedAt, get took() { return took; }, get m() { return m; }, get game() { return game; }, get edits() { return edits; }, exported, readGame, take, get clicks() { return clicks; }, choose: (id: LayerId) => ((armed = true), choose(id), redraw()), apply, auto: (id: LayerId) => auto(id, m!), rounded, get bars() { return bars(); }, tried } });
