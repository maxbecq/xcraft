import { type BuildingDef, depthOf, type Faction, FACTIONS } from './data';
import { type GameMap, turnTile } from './map';
import { buildMap, type MapFile, mirrored, seatAt, turnsOf } from './maps';
import { FP } from './sim/fixed';
import { createMatch } from './sim/setup';
import type { Entity, World } from './sim/world';

/**
 * Whether a map from outside the game can be played, as src/maps.test.ts checks the game's own, quickly (no AI, no
 * ticks): for every player count, each player has its headquarters, every start reaches the others and every base
 * spot on foot, every free spot has room for a headquarters, every resource stands on flat ground near a base and
 * can be walked up to. Null if it can, else why not (in French). Its format is checked first (mapcheck.ts checkMap).
 */
export function unplayable(def: MapFile, shared = true): string | null {
  // Every count up to its most, not only those it lists: a closed seat is never filled (config.ts seatsForMap).
  for (let players = 2; players <= Math.max(...def.players); players++) {
    const why = unplayableAt(def, players, shared);
    if (why) return why;
  }
  return null;
}

/** unplayable at one player count only (the editor checks them one at a time, between two frames). */
export function unplayableAt(def: MapFile, players: number, shared = true): string | null {
  try {
    // The terrain is the same for every camp: built once (buildMap, the most of createMatch's time), every match on it,
    // one match of Humains for both checks (none of them changes what it reads). `shared` false: the old way, a match
    // and a terrain of its own for each (mapplay.same.test compares).
    const built = shared ? terrain(def, players) : undefined;
    const match = (f: Faction) => createMatch(Array(players).fill(f), undefined, def, def.biome, built);
    const w = match('humains');
    const why = check(def, players, w) ?? unfair(def, players, w) ?? starts(players, shared ? w : match('humains'), match);
    return why ? `À ${players} joueurs : ${why}` : null;
  } catch {
    return 'la carte ne se construit pas.';
  }
}

/** The last file's terrains, per set of parts: its text (picture aside), not the object, the key (a file changed in
 * place is another file; unplayable's counts, and the editor's one a frame, read the same one). */
let terrains: { file: string; byParts: Map<string, GameMap> } | null = null;
/** buildMap(def, players): the player count changes it through its parts only (maps.ts turnsOf: an « auto » map is
 * two halves for two, quarters beyond), so a file builds once per set of parts, not once per count. */
function terrain(def: MapFile, players: number): GameMap {
  const file = JSON.stringify({ ...def, thumb: '' });
  if (terrains?.file !== file) terrains = { file, byParts: new Map() };
  const key = turnsOf(def, players).join();
  const built = terrains.byParts.get(key) ?? buildMap(def, players, def.biome);
  terrains.byParts.set(key, built);
  return built;
}

/** Every camp's first units where createMatch puts them: within the map, walkers on open ground (Codex, 2026-11-26:
 * the Humains' alone were built, and Gaïa came out past the map's edge). */
function starts(players: number, humains: World, match: (f: Faction) => World): string | null {
  for (const f of Object.keys(FACTIONS) as Faction[]) {
    const m = f === 'humains' ? humains : match(f);
    const [W, H] = [m.map.width * FP, m.map.height * FP];
    for (const e of m.entities.values()) {
      if (e.owner < 0 || e.def.kind !== 'unit') continue;
      const off = e.x < 0 || e.y < 0 || e.x >= W || e.y >= H;
      if (off || (!('flying' in e.def && e.def.flying) && !m.grid.open(Math.floor(e.x / FP), Math.floor(e.y / FP)))) return `les premières unités des ${FACTIONS[f].name} sont hors de la carte ou sur un sol fermé (${Math.floor(e.x / FP)}, ${Math.floor(e.y / FP)}).`;
    }
    // ...and every walker reaches its headquarters on foot (Codex, 2026-11-26: Gaïa on a one-tile rise, no ramp).
    for (let p = 0; p < players; p++) {
      // Its first headquarters, of its race (a map may impose one and place other buildings: MapFile.seats).
      const hq = [...m.entities.values()].find((b) => b.owner === p && b.type === FACTIONS[m.players[p].faction].hq);
      if (!hq) continue;
      const size = (hq.def as BuildingDef).size;
      const W = m.map.width;
      const ring: [number, number][] = [];
      // Only tiles a step leads from into the footprint, as doorstep (Codex, 2026-11-26: a rise touching it is no way in).
      const inFoot = (v: number, t: number) => Math.max(t, Math.min(v, t + size - 1));
      for (let y = hq.ty - 1; y <= hq.ty + size; y++) for (let x = hq.tx - 1; x <= hq.tx + size; x++) if (m.grid.inside(x, y) && m.grid.open(x, y) && m.grid.canStep(x, y, inFoot(x, hq.tx), inFoot(y, hq.ty), true)) ring.push([x, y]);
      const from = new Uint8Array(W * m.map.height);
      for (const [x, y] of ring) if (!from[y * W + x]) reach(m, x, y).forEach((v, i) => (from[i] |= v));
      for (const e of m.entities.values()) {
        if (e.owner !== p || e.def.kind !== 'unit' || ('flying' in e.def && e.def.flying)) continue;
        const [x, y] = [Math.floor(e.x / FP), Math.floor(e.y / FP)];
        if (!from[y * W + x]) return `${e.def.name} des ${FACTIONS[f].name} en (${x}, ${y}) ne rejoint pas son QG à pied.`;
      }
    }
  }
  return null;
}

function check(def: MapFile, players: number, w: World): string | null {
  // Each player's first headquarters, of its race (a map may impose one), the others placed by the map aside.
  const first = w.players.map((p) => [...w.entities.values()].find((e) => e.owner === p.id && e.type === FACTIONS[p.faction].hq));
  if (first.some((h) => !h)) return "un départ n'a pas la place pour un QG.";
  const hqs = first as Entity[];
  const W = w.map.width;
  // Walking starts from a free tile round the first headquarters.
  const ring: [number, number][] = [];
  for (let y = hqs[0].ty - 1; y <= hqs[0].ty + 4; y++) for (let x = hqs[0].tx - 1; x <= hqs[0].tx + 4; x++) ring.push([x, y]);
  const out = ring.find(([x, y]) => w.grid.inside(x, y) && w.grid.open(x, y));
  if (!out) return `le départ en (${hqs[0].tx}, ${hqs[0].ty}) est enfermé.`;
  const from = reach(w, ...out);
  // No two things on one tile: createMatch puts them where the file says, overlapping or not.
  const taken = new Map<number, string>();
  // Buildings and resources first, then the units against them.
  for (const e of [...w.entities.values()].sort((a, b) => Number(a.def.kind === 'unit') - Number(b.def.kind === 'unit'))) {
    const size = e.def.kind === 'resource' ? (e.type === 'puits' ? 3 : 1) : e.def.kind === 'building' ? (e.def as BuildingDef).size : 1;
    const depth = e.def.kind === 'building' ? depthOf(e.def as BuildingDef) : size;
    const what = e.type === 'puits' ? 'le puits' : e.type === 'minerai' ? 'le minerai' : hqs.includes(e) ? 'le QG' : e.def.name;
    // Units may stand together (they step apart), not on a building or a resource, nor over a chasm.
    if (e.def.kind === 'unit') {
      const [ux, uy] = [Math.floor(e.x / FP), Math.floor(e.y / FP)]; // a unit's tx, ty are a building's only
      if (!(e.def as { flying?: boolean }).flying && (w.map.chasm?.[uy * W + ux] || w.map.rocks?.[uy * W + ux] || taken.has(uy * W + ux))) return `${what} en (${ux}, ${uy}) est mal placé (gouffre, rocher, bâtiment ou ressource).`;
      continue;
    }
    for (let y = e.ty; y < e.ty + depth; y++) {
      for (let x = e.tx; x < e.tx + size; x++) {
        if (w.map.chasm?.[y * W + x]) return `${what} en (${e.tx}, ${e.ty}) est au-dessus d'un gouffre.`;
        if (w.map.rocks?.[y * W + x]) return `${what} en (${e.tx}, ${e.ty}) est sur un gros rocher.`;
        const other = taken.get(y * W + x);
        if (other) return `${what} en (${e.tx}, ${e.ty}) chevauche ${other}.`;
        taken.set(y * W + x, `${what} en (${e.tx}, ${e.ty})`);
      }
    }
  }
  // A building's footprint is not walked on: what counts is a tile next to it.
  const beside = (tx: number, ty: number, size: number) => {
    for (let y = ty - 1; y <= ty + size; y++) for (let x = tx - 1; x <= tx + size; x++) if (x >= 0 && y >= 0 && x < W && y < w.map.height && from[y * W + x]) return true;
    return false;
  };
  for (const h of hqs) if (!beside(h.tx, h.ty, 4)) return `le départ en (${h.tx}, ${h.ty}) ne rejoint pas les autres à pied.`;
  for (const s of w.map.sites!) {
    // A start holds its headquarters (walked round, not through); a free spot is walked onto.
    const held = hqs.some((h) => h.tx === s.hq[0] && h.ty === s.hq[1]);
    if (held ? !beside(s.hq[0], s.hq[1], 4) : !from[(s.hq[1] + 2) * W + s.hq[0] + 2]) return `la base en (${s.hq[0]}, ${s.hq[1]}) n'est pas reliée aux départs.`;
    // `moved`: whatever creep a Z start spreads there, the map's ground alone is judged (backlog 513).
    if (!(s.start && seatAt(def, players, s.turn, s.k) >= 0) && !w.canPlace('conseil', s.hq[0], s.hq[1], 0, undefined, true)) return `pas la place pour un QG à la base en (${s.hq[0]}, ${s.hq[1]}).`;
  }
  for (const e of w.entities.values()) {
    if (e.def.kind !== 'resource') continue;
    const size = e.type === 'puits' ? 3 : 1;
    const what = e.type === 'puits' ? 'le puits' : 'le minerai';
    if (w.grid.flatLevel(e.tx + (size >> 1), e.ty + (size >> 1)) < 0) return `${what} en (${e.tx}, ${e.ty}) n'est pas sur un sol plat.`;
    if (!w.map.sites!.some((s) => Math.hypot(s.hq[0] + 2 - (e.tx + size / 2), s.hq[1] + 2 - (e.ty + size / 2)) < 12)) return `${what} en (${e.tx}, ${e.ty}) est trop loin de toute base.`;
    if (!beside(e.tx, e.ty, size)) return `${what} en (${e.tx}, ${e.ty}) ne s'atteint pas à pied.`;
  }
  // The units the match starts with (workers, a faction's own): on the map, and able to walk to the others.
  for (const e of w.entities.values()) {
    if (e.def.kind !== 'unit') continue;
    const [x, y] = [Math.floor(e.x / FP), Math.floor(e.y / FP)];
    const where = `${e.def.name} du joueur ${e.owner + 1} en (${x}, ${y})`;
    if (!w.grid.inside(x, y)) return `${where} est hors de la carte.`;
    if (!(e.def as { flying?: boolean }).flying && !from[y * W + x]) return `${where} ne rejoint pas les autres à pied.`;
  }
  return null;
}

/** Tiles a ground unit reaches from (x, y), walking round what stands on the map (headquarters, resources). */
/**
 * A map whose parts differ (a shape kept to one part, MapFile `part`): each part's start must stand as far on foot from
 * each of its own base spots, and from the next part's start, as player 1's does. The break is the look's, not the game's.
 */
function unfair(def: MapFile, players: number, w: World): string | null {
  if (!def.terrain.some((s) => s.part !== undefined)) return null;
  const g = w.grid;
  const W = w.map.width;
  const turns = turnsOf(def, players);
  const own = w.map.sites!.filter((s) => s.turn === 0);
  const start = own.find((s) => s.start && s.k === 0);
  if (!start) return null;
  // A spot's doorstep: the first open tile round its headquarters' place, in player 1's part.
  const door = (hq: [number, number]): [number, number] | null => {
    for (let y = hq[1] - 1; y <= hq[1] + 4; y++) for (let x = hq[0] - 1; x <= hq[0] + 4; x++) if (g.inside(x, y) && g.open(x, y)) return [x, y];
    return null;
  };
  const from0 = door(start.hq);
  const doors = own.map((s) => door(s.hq));
  if (!from0 || doors.some((d) => !d)) return null; // check() has said why
  // A walk's length on the eight directions units take, a diagonal 3 to a straight step's 2 (near √2): a square pool in
  // the way lengthens a walk, which on four directions it often does not.
  const steps = (from: [number, number]) => {
    const d = new Int32Array(W * w.map.height).fill(-1);
    const buckets: number[][] = [[from[1] * W + from[0]]];
    d[from[1] * W + from[0]] = 0;
    for (let c = 0; c < buckets.length; c++) {
      for (const i of buckets[c] ?? []) {
        if (d[i] !== c) continue;
        const [ax, ay] = [i % W, Math.floor(i / W)];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
          const j = (ay + dy) * W + ax + dx;
          const n = c + (dx && dy ? 3 : 2);
          if (g.inside(ax + dx, ay + dy) && (d[j] < 0 || d[j] > n) && g.canStep(ax, ay, ax + dx, ay + dy)) {
            d[j] = n;
            (buckets[n] ??= []).push(j);
          }
        }
      }
    }
    return d;
  };
  const turned = ([x, y]: [number, number], q: number) => turnTile(W, x, y, q, mirrored(def));
  const walks = (n: number) => {
    const q = turns[n];
    const d = steps(turned(from0, q));
    const at = ([x, y]: [number, number]) => d[y * W + x];
    return [...doors.map((p) => at(turned(p!, q))), at(turned(from0, turns[(n + 1) % turns.length]))];
  };
  const first = walks(0);
  for (let n = 1; n < turns.length; n++) {
    const these = walks(n);
    const k = these.findIndex((v, i) => v !== first[i]);
    if (k < 0) continue;
    const to = k < own.length ? `de sa base n° ${k + 1}` : 'du départ suivant';
    return `les parts ne sont plus à égalité : la part ${turns[n] + 1} est à ${these[k] / 2} cases ${to}, la part 1 à ${first[k] / 2}.`;
  }
  return null;
}

function reach(w: World, x: number, y: number): Uint8Array {
  const g = w.grid;
  const seen = new Uint8Array(g.width * g.height);
  const todo = [y * g.width + x];
  seen[todo[0]] = 1;
  while (todo.length) {
    const i = todo.pop()!;
    const [ax, ay] = [i % g.width, Math.floor(i / g.width)];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const j = (ay + dy) * g.width + ax + dx;
      if (g.inside(ax + dx, ay + dy) && !seen[j] && g.canStep(ax, ay, ax + dx, ay + dy)) { // round buildings and resources, as a unit
        seen[j] = 1;
        todo.push(j);
      }
    }
  }
  return seen;
}
