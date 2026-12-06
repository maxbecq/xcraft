import { MAPS, seatAt, type MapFile, buildMap, isImported, turnsOf } from './maps';
import { mapPrint } from './mapcheck';
import { rotateFootprint } from './map';
import { TEAM_COLORS } from './render/models';
import { tileColor } from './terrain';
import { biomeOf } from './render/biome';
import './mappicker.css';

/** Most players a map takes. */
export const seatsOf = (def: MapFile) => Math.max(...def.players);

/** Pictures by map file (not by id: a map imported again under its id gets its new picture). */
const thumbs = new WeakMap<MapFile, string>();
/** The game's own maps' pictures, made ahead by tools/maps/vignettes.mjs (a test checks they still match the maps). */
const SHIPPED = import.meta.glob<string>('/src/maps/vignettes/*.png', { eager: true, import: 'default', query: '?url' });
/** Imported maps' pictures, kept in this browser once drawn: id → the map's print (mapPrint) and the picture. */
const STORED = 'xcraft.vignettes';
/** Shown while a map's picture is drawn. */
const BLANK = 'data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==';

/**
 * What a map's picture is drawn from, in tiles: each tile's colour (in its planet's colours, a cliff's top edge
 * darker), the minerals and wells, the players' starts (with their seat) and the other base spots. Building the map
 * is the slow part (1.7 s for Sanctuaire à six): the game's own maps carry their picture ready-made.
 */
export function thumbPlan(def: MapFile): { size: number; tiles: string[]; minerals: [number, number][]; wells: [number, number][]; sites: [number, number, number][] } {
  const players = seatsOf(def);
  const planet = biomeOf(def);
  const map = buildMap(def, players, planet.id);
  const tiles: string[] = [];
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      const col = tileColor(map, x, y, planet);
      const l = map.level[y * map.width + x];
      const edge = [[1, 0], [0, 1], [-1, 0], [0, -1]].some(([dx, dy]) => map.level[(y + dy) * map.width + x + dx] < l && !map.ramp[(y + dy) * map.width + x + dx]);
      if (edge) col.multiplyScalar(0.45);
      tiles.push(col.getHexString());
    }
  }
  const minerals: [number, number][] = [];
  const wells: [number, number][] = [];
  for (const q of turnsOf(def, players)) {
    for (const b of def.bases) {
      for (const [x, y] of b.minerals) minerals.push(rotateFootprint(map.width, x, y, 1, q));
      for (const [x, y] of b.wells) wells.push(rotateFootprint(map.width, x, y, 3, q));
    }
  }
  const sites = (map.sites ?? []).map((site): [number, number, number] => [...site.hq, site.start ? seatAt(def, players, site.turn, site.k) : -1]);
  return { size: map.width, tiles, minerals, wells, sites };
}

/** Eight hex digits for a plan (FNV-1a): what tools/maps/vignettes.mjs drew a shipped picture from, which a test compares. */
export function planPrint(p: ReturnType<typeof thumbPlan>): string {
  const s = JSON.stringify(p);
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** The picture of a plan, as an image URL. */
function drawThumb(p: ReturnType<typeof thumbPlan>, px = 192): string {
  const s = px / p.size;
  const c = document.createElement('canvas');
  c.width = c.height = px;
  const g = c.getContext('2d')!;
  p.tiles.forEach((col, i) => {
    g.fillStyle = `#${col}`;
    g.fillRect(Math.floor((i % p.size) * s), Math.floor(Math.floor(i / p.size) * s), Math.ceil(s), Math.ceil(s));
  });
  const dot = (tx: number, ty: number, size: number, color: string, r: number) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc((tx + size / 2) * s, (ty + size / 2) * s, r, 0, Math.PI * 2);
    g.fill();
  };
  for (const [x, y] of p.minerals) dot(x, y, 1, '#6fd3ff', Math.max(1, s * 0.6));
  for (const [x, y] of p.wells) dot(x, y, 3, '#5be07c', Math.max(2, s * 1.4));
  for (const [x, y, seat] of p.sites) {
    g.lineWidth = Math.max(1.5, s);
    if (seat >= 0) {
      g.fillStyle = `#${TEAM_COLORS[seat].toString(16).padStart(6, '0')}`;
      g.strokeStyle = '#000';
      g.fillRect(x * s, y * s, 5 * s, 5 * s);
      g.strokeRect(x * s, y * s, 5 * s, 5 * s);
    } else {
      g.strokeStyle = '#ffffff';
      g.beginPath();
      g.arc((x + 2.5) * s, (y + 2.5) * s, 2.6 * s, 0, Math.PI * 2);
      g.stroke();
    }
  }
  return c.toDataURL();
}

/** Drawn now, whatever the cost (the tool that makes the game's maps' pictures). */
export const drawMapThumb = (def: MapFile) => drawThumb(thumbPlan(def));

function stored(): Record<string, { print: string; url: string }> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(STORED) ?? '{}');
    return typeof v === 'object' && v !== null && !Array.isArray(v) ? (v as Record<string, { print: string; url: string }>) : {};
  } catch {
    return {};
  }
}

/**
 * A map's picture, ready-made: the game's own from the build, an imported one from this browser once drawn. Null when
 * it is still to draw: it is then drawn a moment later, after the screen shows (never a freeze on opening it), and put
 * in every `img[data-thumb]` of that map.
 */
export function mapThumb(def: MapFile): string | null {
  const done = thumbs.get(def) ?? (isImported(def) ? undefined : SHIPPED[`/src/maps/vignettes/${def.id}.png`]);
  if (done) return done;
  const kept = isImported(def) ? stored()[def.id] : undefined;
  if (kept && typeof kept.url === 'string' && kept.url.startsWith('data:image/png;base64,') && kept.print === mapPrint(def)) {
    thumbs.set(def, kept.url);
    return kept.url;
  }
  if (!queue.includes(def) && queue.push(def) === 1) setTimeout(drawNext, 30);
  return null;
}
const queue: MapFile[] = [];
function drawNext(): void {
  const def = queue[0];
  let url = BLANK;
  try {
    url = drawMapThumb(def);
  } catch (e) {
    console.warn(`Vignette de ${def.id} : ${e}`);
  }
  thumbs.set(def, url);
  queue.shift();
  if (isImported(def) && url !== BLANK) {
    // Only the maps still listed are kept (a removed one's picture goes at the next write).
    const all = Object.fromEntries(Object.entries(stored()).filter(([id]) => Object.hasOwn(MAPS, id)));
    all[def.id] = { print: mapPrint(def), url };
    try {
      localStorage.setItem(STORED, JSON.stringify(all));
    } catch {
      // storage full or refused: drawn again next time
    }
  }
  for (const img of document.querySelectorAll<HTMLImageElement>('img[data-thumb]')) if (img.dataset.thumb === def.id) img.src = url;
  if (queue.length) setTimeout(drawNext, 0);
}
/** A map's picture as an image tag (blank until it is drawn). */
const thumbImg = (def: MapFile) => `<img src="${mapThumb(def) ?? BLANK}" data-thumb="${def.id}" alt="">`;

const playersOf = (m: MapFile) => (m.players.length > 1 ? `${Math.min(...m.players)}–${seatsOf(m)}` : `${m.players[0]}`);

/** The fixed panel: the map in large, with what it is played with (its planet, players, size, bases, description). */
function mapView(m: MapFile): string {
  // A part's bases are shared by its starts (several on a map for six).
  const bases = Math.round(m.bases.length / m.bases.filter((b) => b.start).length);
  return `${thumbImg(m)}
    <div class="map-view-text">
      <span class="map-name">${m.name}${isImported(m) ? ' <span class="map-imported">importée</span>' : ''}</span>
      <dl>
        <dt>Planète</dt><dd>${biomeOf(m).name}</dd>
        <dt>Joueurs</dt><dd>${playersOf(m)}</dd>
        <dt>Taille</dt><dd>${m.size}×${m.size}</dd>
        <dt>Bases</dt><dd>${bases} chacun</dd>
      </dl>
      ${m.description ? `<p class="map-desc">${m.description}</p>` : ''}
    </div>`;
}

/**
 * The maps as a list that scrolls (picture, name, players, size; the chosen one lit) beside a fixed panel showing the map
 * hovered, focused or chosen in large (the user's request, 2026-11-27: the row of cards grew too long). With `count`,
 * those that do not play at that count are listed but cannot be picked. wireMaps makes the panel follow.
 */
export function mapCards(chosen: string, count?: number): string {
  const rows = Object.values(MAPS)
    .map((m) => {
      const off = count !== undefined && !m.players.includes(count);
      return `<button type="button" class="map-card${m.id === chosen ? ' chosen' : ''}" data-map="${m.id}"${off ? ` disabled title="Ne se joue pas à ${count}"` : ''}>
        ${thumbImg(m)}
        <span class="map-name">${m.name}${isImported(m) ? ' <span class="map-imported">importée</span>' : ''}</span>
        <span class="map-meta">${playersOf(m)} j. · ${m.size}×${m.size}</span>
      </button>`;
    })
    .join('');
  const shown = MAPS[chosen] ?? Object.values(MAPS)[0];
  return `<div class="map-list" role="listbox">${rows}</div><div class="map-view" aria-live="polite">${shown ? mapView(shown) : ''}</div>`;
}

/** A map was picked from the keyboard: the list redrawn, the focus goes back to it. */
let refocus = false;
/** Where the list was scrolled: each redraw makes a new list (scrolled to the top), put back where it was. */
let listTop = 0;

/**
 * The panel shows the map clicked (once let go) or reached with the keyboard and comes back to the chosen one when the
 * focus leaves; the arrows move through the list (Entrée picks, as a click does). The chosen map is scrolled into view and, when the
 * list had the focus before a redraw, focused again. Again after each redraw.
 */
export function wireMaps(box: HTMLElement | null): void {
  const list = box?.querySelector<HTMLElement>('.map-list');
  const view = box?.querySelector<HTMLElement>('.map-view');
  if (!box || !list || !view) return;
  const chosen = list.querySelector<HTMLElement>('.map-card.chosen');
  let shown = chosen?.dataset.map;
  const show = (id: string | undefined) => {
    if (!id || id === shown || !Object.hasOwn(MAPS, id)) return;
    shown = id;
    view.innerHTML = mapView(MAPS[id]);
  };
  const back = () => show(chosen?.dataset.map);
  const cardOf = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>('.map-card');
  // Not under the pointer: a finger sliding over the next rows, or a press not yet let go, would swap the panel (its
  // height with it) and shake the menu (the user's report, 2026-12-06). The keyboard's focus only, and the click.
  // The list is new at each redraw: its listeners go with it.
  list.addEventListener('focusin', (e) => {
    if ((e.target as HTMLElement).matches(':focus-visible')) show(cardOf(e)?.dataset.map);
  });
  list.addEventListener('focusout', (e) => {
    if (!list.contains(e.relatedTarget as Node)) back();
  });
  // Runs before the menu's own click (it redraws): a click without a pointer (detail 0) is Entrée or Espace.
  // A click comes once the press is let go on the row it began on (a drag or a scroll makes none). For a list that cannot
  // be picked from (the lobby's guest), it is how to look at a map.
  list.onclick = (e) => {
    refocus = (e as MouseEvent).detail === 0;
    show(cardOf(e)?.dataset.map);
  };
  list.onscroll = () => (listTop = list.scrollTop);
  list.scrollTop = listTop;
  list.onkeydown = (e) => {
    const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    e.preventDefault();
    const cards = [...list.querySelectorAll<HTMLButtonElement>('.map-card')];
    const at = cards.indexOf(document.activeElement as HTMLButtonElement);
    const next = cards[Math.max(0, Math.min(cards.length - 1, (at < 0 ? cards.indexOf(chosen as HTMLButtonElement) : at) + step))];
    next?.focus({ preventScroll: true });
    next?.scrollIntoView({ block: 'nearest' });
  };
  if (!chosen) return;
  // Into view inside the list only (it is the cards' offsetParent), never scrolling the page.
  const top = chosen.offsetTop;
  if (top < list.scrollTop || top + chosen.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = top - (list.clientHeight - chosen.offsetHeight) / 2;
  if (refocus) chosen.focus({ preventScroll: true });
  refocus = false;
}
