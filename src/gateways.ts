import { type GameMap, STEP, diagonal, tileAt } from './map';

/**
 * The sanctuary's two great gateways (the round arch B and the portico C, about 11 high): where they stand, worked out
 * from the map alone, the same for the scenery (render/sanctuary.ts) and the simulation, which keeps flyers out of them
 * (the user, 12/12: « quand il y a un obstacle comme les portails immenses, alors il faut plutôt les contourner »).
 * Deterministic: tiles, sorts and square roots only (no Math.hypot, whose last bit may differ between engines).
 */
interface Gateway {
  /** The stair's head it stands over: its middle, the way up, its half width, the level it leads to. */
  head: { x: number; z: number; dx: number; dy: number; half: number; top: number };
  round: boolean;
  /** Its middle (tiles), and its piers' middles. */
  x: number;
  z: number;
  piers: (readonly [number, number])[];
  /** From its middle to either pier's middle (tiles). */
  span: number;
  /** The lintel's length along x (0) or z (-π/2). */
  ry: number;
}

/** Half the footprint of each gateway's model as it stands (tiles, along its lintel then across), measured in game. */
const GATEWAY_HALF = { round: [5.4, 1.95], portico: [4.75, 1.85] } as const;

/** How far past its stair's head the round arch stands on a map where nearer, a pier's socle juts out over the cliff
 * below (point 433, the user, 21/12: option A, « OK »): the Grand Sanctuary's, two tiles back on its top ground. */
const ARCH_ALONG = new Map([['sanctuaire-grand', 2.6]]);
/** How many more tiles of the portico's ground must stand in front of it, nobody walking there, on a map where its
 * socles would else stand at the cliff's very edge (point 433, the user, 21/12: « avancer cette falaise un peu plus
 * franchement »): the Grand Sanctuary's plateau pushed a row further out, the portico kept where it stood. */
const PORTICO_FRONT = new Map([['sanctuaire-grand', 1]]);

const hyp = (x: number, z: number) => Math.sqrt(x * x + z * z);

/** Where units can go: from every base, over level ground and up or down the ramps. */
export function walkedTiles(map: GameMap): Uint8Array {
  const [W, H] = [map.width, map.height];
  const chasm = (x: number, y: number) => !!map.chasm?.[y * W + x];
  const level = (x: number, y: number) => tileAt(map, x, y)?.level ?? -1;
  const ramp = (x: number, y: number) => tileAt(map, x, y)?.ramp ?? null;
  const walked = new Uint8Array(W * H);
  const todo: number[] = [];
  for (const st of map.sites ?? []) {
    const i = (st.hq[1] + 2) * W + st.hq[0] + 2;
    if (!walked[i]) (walked[i] = 1), todo.push(i);
  }
  while (todo.length) {
    const i = todo.pop()!;
    const [x, y] = [i % W, Math.floor(i / W)];
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [nx, ny] = [x + dx, y + dy];
      const j = ny * W + nx;
      if (nx < 0 || ny < 0 || nx >= W || ny >= H || walked[j] || chasm(nx, ny)) continue;
      const [lo, hi] = [level(x, y), level(nx, ny)];
      if (lo === hi || (ramp(x, y) && hi === lo + 1) || (ramp(nx, ny) && lo === hi + 1)) (walked[j] = 1), todo.push(j);
    }
  }
  return walked;
}

/** The map's great gateways, two at most; none unless it is a sanctuary (`map.sanctuary`). */
export function gatewaysOf(map: GameMap, walked = walkedTiles(map)): Gateway[] {
  if (!map.sanctuary) return [];
  const [W, H] = [map.width, map.height];
  const chasm = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && !!map.chasm?.[y * W + x];
  const level = (x: number, y: number) => tileAt(map, x, y)?.level ?? -1;
  const ramp = (x: number, y: number) => tileAt(map, x, y)?.ramp ?? null;
  const heads: Gateway['head'][] = [];
  const done = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const d = map.ramp[i];
    if (!d || done[i] || diagonal(d)) continue; // a ramp in biais has no gateway (Les Ponts' are all square)
    const run = [i];
    done[i] = 1;
    let [x0, x1, y0, y1] = [W, 0, H, 0];
    for (let k = 0; k < run.length; k++) {
      const [x, y] = [run[k] % W, Math.floor(run[k] / W)];
      [x0, x1, y0, y1] = [Math.min(x0, x), Math.max(x1, x), Math.min(y0, y), Math.max(y1, y)];
      for (const [ex, ey] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const j = (y + ey) * W + x + ex;
        if (x + ex >= 0 && x + ex < W && y + ey >= 0 && y + ey < H && !done[j] && map.ramp[j] === d) (done[j] = 1), run.push(j);
      }
    }
    const [dx, dy] = STEP[d];
    const x = dy ? (x0 + x1 + 1) / 2 : dx > 0 ? x1 + 1 : x0;
    const z = dx ? (y0 + y1 + 1) / 2 : dy > 0 ? y1 + 1 : y0;
    heads.push({ x, z, dx, dy, half: dy ? (x1 - x0 + 1) / 2 : (y1 - y0 + 1) / 2, top: level(Math.floor(x + dx * 0.5), Math.floor(z + dy * 0.5)) });
  }
  // Two a map (the user, 07/12: « pas systématique »): the portico (C) over a base's way out, over its stair running
  // along x where it has one (the nearest else); the round arch (B) over the passage nearest the map's middle away
  // from every base (08/12: at a base's way out it hid the base's buildings and units), so neither side has it.
  const starts = (map.sites ?? []).filter((st) => st.start);
  const first = Math.floor((starts.length / 2 - 1) / 2);
  const chosen: { head: Gateway['head']; round: boolean }[] = [];
  for (const [n, site] of [starts[first], starts[first + starts.length / 2]].entries()) {
    if (!site) continue;
    const [sx, sz] = [site.hq[0] + 2.5, site.hq[1] + 2.5];
    const lv = level(Math.floor(sx), Math.floor(sz));
    const ways = heads.filter((p) => p.top === lv && hyp(p.x - sx, p.z - sz) < 26).sort((p, q) => hyp(p.x - sx, p.z - sz) - hyp(q.x - sx, q.z - sz));
    const head = ways.find((p) => p.dx !== 0 && hyp(p.x - sx, p.z - sz) < hyp(ways[0].x - sx, ways[0].z - sz) + 1) ?? ways[0];
    if (head) chosen.push({ head, round: n === 0 });
  }
  const sites = map.sites ?? [];
  const away = heads.filter((p) => sites.every((st) => hyp(p.x - st.hq[0] - 2.5, p.z - st.hq[1] - 2.5) > 18)).sort((p, q) => hyp(p.x - W / 2, p.z - H / 2) - hyp(q.x - W / 2, q.z - H / 2));
  const at = chosen.findIndex((c) => c.round);
  if (away[0] && at >= 0) chosen[at].head = away[0];
  // The portico (C) away from the fighting (the user, 08/12: « pile devant une zone où beaucoup de combats se
  // produisent », piste A): on the ground nobody walks nearest its base's way out, else on the side passage farthest
  // from the map's middle (the 1v1 has no such ground).
  const pc = chosen.findIndex((c) => !c.round);
  if (pc >= 0) {
    const from = chosen[pc].head;
    // ground nobody walks, with none walked behind it either (up the screen) nor at its foot: it can hide nobody
    const front = 1 + (PORTICO_FRONT.get(map.id ?? '') ?? 0);
    const blind = (x: number, y: number) => {
      for (let j = y - 5; j <= y + front; j++) for (let i = x - 5; i <= x + 1; i++) if (i < 0 || j < 0 || i >= W || j >= H || walked[j * W + i]) return false;
      return true;
    };
    const spots: Gateway['head'][] = [];
    for (let y = 8; y < H - 8; y++)
      for (let x = 8; x < W - 8; x++) {
        const lv = level(x, y);
        if (lv < 0 || chasm(x, y) || ramp(x, y) || !blind(x, y)) continue;
        if ([-3, -2, 2, 3].some((k) => level(x + k, y) !== lv || chasm(x + k, y) || ramp(x + k, y))) continue;
        spots.push({ x: x + 0.5, z: y - 0.1, dx: 0, dy: 1, half: 1, top: lv });
      }
    const pick = spots.sort((p, q) => hyp(p.x - from.x, p.z - from.z) - hyp(q.x - from.x, q.z - from.z))[0] ?? away[away.length - 1];
    if (pick) chosen[pc].head = pick;
  }
  const out: Gateway[] = [];
  for (const { head, round } of chosen) {
    const { dx, dy, half } = head;
    // across the stair (u) and onto the top ground (along)
    const [ux, uz] = [Math.abs(dy), Math.abs(dx)];
    let span = half + 1.7;
    const fits = ([px, pz]: readonly [number, number]) => level(Math.floor(px), Math.floor(pz)) === head.top && !chasm(Math.floor(px), Math.floor(pz)) && !ramp(Math.floor(px), Math.floor(pz));
    // just past the stair's head, or further on where a round top ground is too narrow there
    const pairAt = (along: number) => [-1, 1].map((s) => [head.x + dx * along + ux * span * s, head.z + dy * along + uz * span * s] as const);
    const own = round ? ARCH_ALONG.get(map.id ?? '') : undefined;
    const tries = own !== undefined ? [own] : [0.6, 1.6, 2.6];
    let along = tries.find((a) => pairAt(a).every(fits));
    // a passage hemmed in by a higher cliff (the six-player map's middle): the piers drawn in closer
    if (along === undefined && round) (span = half + 1), (along = tries.find((a) => pairAt(a).every(fits)));
    if (along === undefined) continue;
    out.push({ head, round, x: head.x + dx * along, z: head.z + dy * along, piers: pairAt(along), span, ry: ux ? 0 : -Math.PI / 2 });
  }
  return out;
}

/** A gateway's footprint (tiles): x0, z0, x1, z1. */
export function footprint(g: Gateway): [number, number, number, number] {
  const [a, b] = GATEWAY_HALF[g.round ? 'round' : 'portico'];
  const [hx, hz] = g.ry === 0 ? [a, b] : [b, a];
  return [g.x - hx, g.z - hz, g.x + hx, g.z + hz];
}
