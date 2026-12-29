import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS } from '../data';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';

// hud-card.ts listens for keys as it loads: a bare window is enough without a page.
(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { place } = await import('./hud-place');

describe('placing an extractor', () => {
  it('a Récepteur clicked on bare ground, far from any well: no order, and the player is told why', () => {
    const w = createMatch(['isdaris', 'z']);
    // Robots build nothing since Adrien 20/12: the Obélisque materialises.
    const robot = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'obelisque')!;
    const said: string[] = [];
    const issued: unknown[] = [];
    const hud = { world: w, player: 0, placing: 'recepteur', input: { selected: new Set() }, workers: () => [robot], issue: (c: unknown) => issued.push(c), notify: (e: { text: string }[]) => said.push(...e.map((x) => x.text)) };
    place(hud as never, { x: 60, y: 0, z: 60 } as never, false);
    expect(issued).toEqual([]);
    expect(said[0]).toContain('puits');
    for (let i = 0; i < 4; i++) w.step([]); // the first look round
    // A well never found: no ghost snaps to it (the minimap and the models do not show it either).
    const unknown = [...w.entities.values()].find((e) => e.type === 'puits' && w.vision[0].tiles[e.ty * w.map.width + e.tx] === 0)!;
    place(hud as never, { x: unknown.x / FP, y: 0, z: unknown.y / FP } as never, false);
    expect(issued).toEqual([]);
    // On a free well in sight, the order goes.
    const well = [...w.entities.values()].find((e) => e.type === 'puits' && w.sees(0, e))!;
    place(hud as never, { x: well.x / FP, y: 0, z: well.y / FP } as never, false);
    expect(issued).toHaveLength(1);
  });
});

describe('free wells as the player knows them', () => {
  it('an enemy extractor under the fog does not take its well off the grid; once seen, it does, and stays so', async () => {
    const { takenAsSeen } = await import('./hud-place');
    const w = createMatch(['isdaris', 'z']);
    const hud = { world: w, player: 0, spectator: false };
    const look = () => { for (let i = 0; i < 4; i++) w.step([]); }; // vision: every 4 ticks
    look();
    const wells = [...w.entities.values()].filter((e) => e.type === 'puits');
    const far = wells.find((e) => !w.sees(0, e))!;
    const enemy = Object.assign(w.spawn('recepteur', 1, far.x, far.y), { tx: far.tx, ty: far.ty }); // right on the well
    look();
    expect(w.canPlace('recepteur', far.tx, far.ty, 0)).toBe(false); // the simulation knows
    expect(takenAsSeen(hud as never).get(far.id)).toBeFalsy(); // the player does not
    const scout = w.spawn('moissonneur', 0, far.x, far.y);
    look();
    expect(takenAsSeen(hud as never).get(far.id)).toBe(true);
    w.remove(scout);
    look();
    expect(w.sees(0, enemy)).toBe(false);
    expect(takenAsSeen(hud as never).get(far.id)).toBe(true); // as last seen
  });
});

describe('a ghost module place taken, as the player knows it (point 370)', () => {
  it('an enemy building never seen leaves the place open; once seen, it shuts it, and still does under the fog', async () => {
    const { unseenTiles } = await import('./hud-place');
    const { MODULES } = await import('../data');
    const w = createMatch(['isdaris', 'humains']);
    const hud = { world: w, player: 0, spectator: false };
    const look = () => { for (let i = 0; i < 4; i++) w.step([]); }; // vision: every 4 ticks
    look();
    const type = 'orbecommandement';
    const [ext, , [dx, dy]] = MODULES[type][0];
    // A spot out of the player's sight whose first module place is open, with room for the enemy's building on it.
    let at: [number, number] | undefined;
    for (let ty = w.map.height - 30; !at && ty > 20; ty--) for (let tx = w.map.width - 30; !at && tx > 20; tx--) {
      if (w.vision[0].tiles[(ty + dy) * w.map.width + tx + dx] !== 0 || !w.moduleRoomAt(tx, ty, ext) || !w.canPlace('emetteur', tx + dx, ty + dy)) continue;
      at = [tx, ty];
    }
    expect(at).toBeDefined();
    const [tx, ty] = at!;
    const enemy = w.spawn('emetteur', 1, (tx + dx) * FP, (ty + dy) * FP);
    look();
    const known = () => w.moduleRoomAt(tx, ty, ext, (x, y) => unseenTiles(hud as never).has(y * w.map.width + x));
    expect(w.sees(0, enemy)).toBe(false);
    expect(w.moduleRoomAt(tx, ty, ext)).toBe(false); // the simulation knows
    expect(known()).toBe(true); // the player does not: no orange
    const scout = w.spawn('moissonneur', 0, enemy.x, enemy.y);
    look();
    expect(known()).toBe(false);
    w.remove(scout);
    look();
    expect(w.sees(0, enemy)).toBe(false);
    expect(known()).toBe(false); // seen once: still counts
  });
});

describe('the ghost itself, as the player knows the ground (points 370-371)', () => {
  it('a building never seen does not turn the footprint red; a mineral field never found does not shut a module place', async () => {
    const { unseenTiles } = await import('./hud-place');
    const { whyNot } = await import('./ergo');
    const { MODULES } = await import('../data');
    const w = createMatch(['isdaris', 'humains']);
    const hud = { world: w, player: 0, spectator: false };
    const look = () => { for (let i = 0; i < 4; i++) w.step([]); };
    look();
    const open = (x: number, y: number) => unseenTiles(hud as never).has(y * w.map.width + x);
    const unseen = (tx: number, ty: number, n: number) => {
      for (let y = ty - 2; y < ty + n + 2; y++) for (let x = tx - 2; x < tx + n + 2; x++) if (w.vision[0].tiles[y * w.map.width + x] !== 0) return false;
      return true;
    };
    // An emitter's footprint (Pylône-like, no power needed for the test: checked without a player) out of sight.
    let at: [number, number] | undefined;
    for (let ty = w.map.height - 30; !at && ty > 20; ty--) for (let tx = w.map.width - 30; !at && tx > 20; tx--) if (unseen(tx, ty, 3) && w.canPlace('emetteur', tx, ty)) at = [tx, ty];
    expect(at).toBeDefined();
    const [tx, ty] = at!;
    const enemy = w.spawn('emetteur', 1, (tx + 1) * FP, (ty + 1) * FP);
    look();
    expect(w.sees(0, enemy)).toBe(false);
    expect(w.canPlace('emetteur', enemy.tx, enemy.ty)).toBe(false); // the simulation knows
    expect(w.canPlace('emetteur', enemy.tx, enemy.ty, -1, open)).toBe(true); // the ghost does not tell
    expect(whyNot(w, 'emetteur', enemy.tx, enemy.ty, -1, open)).toBe('');
    // A mineral field never found on a module place: not orange.
    const type = 'orbecommandement';
    const [ext, , [dx, dy]] = MODULES[type][0];
    let spot: [number, number] | undefined;
    for (let y = w.map.height - 30; !spot && y > 20; y--) for (let x = 20; !spot && x < w.map.width - 30; x++) if (unseen(x + dx, y + dy, 2) && w.moduleRoomAt(x, y, ext)) spot = [x, y];
    expect(spot).toBeDefined();
    const field = w.spawn('minerai', -1, (spot![0] + dx) * FP, (spot![1] + dy) * FP);
    look();
    expect(w.moduleRoomAt(spot![0], spot![1], ext)).toBe(false);
    expect(w.moduleRoomAt(spot![0], spot![1], ext, open)).toBe(true);
    w.spawn('moissonneur', 0, field.x, field.y); // found: shut
    look();
    expect(w.moduleRoomAt(spot![0], spot![1], ext, open)).toBe(false);
  });

  it('nor does its grid show the module places of an unseen host, nor a field never found near a main building', async () => {
    const { freeAsKnown } = await import('./hud-place');
    const { MODULES } = await import('../data');
    const w = createMatch(['isdaris', 'humains']);
    const hud = { world: w, player: 0, spectator: false, map: w.map };
    const look = () => { for (let i = 0; i < 4; i++) w.step([]); };
    look();
    const unseen = (tx: number, ty: number, n: number) => {
      for (let y = ty - 4; y < ty + n + 4; y++) for (let x = tx - 4; x < tx + n + 4; x++) if (w.vision[0].tiles[y * w.map.width + x] !== 0) return false;
      return true;
    };
    const find = (n: number, ok: (tx: number, ty: number) => boolean) => {
      for (let ty = w.map.height - 30; ty > 20; ty--) for (let tx = w.map.width - 30; tx > 20; tx--) if (unseen(tx, ty, n) && ok(tx, ty)) return [tx, ty] as const;
      throw new Error('no spot');
    };
    // An enemy Orbe never seen: the grid's tile on its module place stays as the bare ground.
    const [, , [dx, dy]] = MODULES.orbecommandement[0];
    const [ox, oy] = find(8, (tx, ty) => w.canPlace('orbecommandement', tx, ty) && w.tileFits('obelisque', tx + dx, ty + dy, 0, []));
    const orbe = w.spawn('orbecommandement', 1, ox * FP, oy * FP);
    look();
    expect(w.sees(0, orbe)).toBe(false);
    expect(w.tileFits('obelisque', orbe.tx + dx, orbe.ty + dy, 0, [])).toBe(false); // kept by its module
    expect(w.tileFits('obelisque', orbe.tx + dx, orbe.ty + dy, 0, [], freeAsKnown(hud as never))).toBe(true);
    // A main building beside a mineral field never found: not too close as far as the player knows.
    const [hx, hy] = find(6, (tx, ty) => w.canPlace('obelisque', tx, ty));
    w.spawn('minerai', -1, (hx - 1) * FP, hy * FP);
    look();
    expect(w.canPlace('obelisque', hx, hy)).toBe(false);
    expect(w.canPlace('obelisque', hx, hy, -1, freeAsKnown(hud as never))).toBe(true);
  });
});

describe('the ghost on ground out of sight (backlog 553)', () => {
  it('a Pod has room for its add-on as far as the player knows; a building seen, then razed in the fog, still shuts its ground', async () => {
    const { freeAsKnown, ghostAt } = await import('./hud-place');
    const w = createMatch(['z', 'humains']);
    const hud = { world: w, player: 0, spectator: false, map: w.map };
    const look = () => { for (let i = 0; i < 4; i++) w.step([]); freeAsKnown(hud as never); };
    look();
    // Bare ground, 12 by 12, out of sight: an enemy walled all round the Pod's spot.
    let at: [number, number] | undefined;
    const bare = (tx: number, ty: number) => {
      for (let y = ty; y < ty + 12; y++) for (let x = tx; x < tx + 12; x++) if (w.vision[0].tiles[y * w.map.width + x] !== 0 || !w.grid.open(x, y) || w.grid.flatLevel(x, y) !== w.grid.flatLevel(tx, ty) || w.grid.flatLevel(x, y) < 0) return false;
      return true;
    };
    for (let y = 10; !at && y < w.map.height - 22; y++) for (let x = 10; !at && x < w.map.width - 22; x++) if (bare(x, y)) at = [x, y];
    const [tx, ty] = [at![0] + 5, at![1] + 5];
    const room = (known: boolean) => w.addonSpotAt('plateforme', tx, ty, 2, 0, known ? freeAsKnown(hud as never) : undefined);
    const open = room(false);
    expect(open).toBeDefined();
    const ring: ReturnType<typeof w.spawn>[] = [];
    for (const [dx, dy] of [[-3, -3], [0, -3], [3, -3], [-3, 0], [3, 0], [-3, 3], [0, 3], [3, 3]]) ring.push(w.spawn('grenier', 1, (tx + dx) * FP, (ty + dy) * FP));
    look();
    expect(room(false)).toBeUndefined(); // the simulation knows
    expect(room(true)).toEqual(open); // the ghost does not tell
    // Found, lost in the fog, razed there: red still, until its ground is seen again.
    const b = ring[0];
    const shut = () => ghostAt(hud as never, b.tx, b.ty, 1);
    const scout = w.spawn('drone', 0, (b.tx - 2) * FP, b.ty * FP);
    look();
    expect([w.sees(0, b), shut()]).toEqual([true, false]);
    w.remove(scout);
    look();
    w.remove(b);
    look();
    expect(shut()).toBe(true);
    w.spawn('drone', 0, (b.tx - 2) * FP, b.ty * FP);
    look();
    expect(shut()).toBe(false);
  });

  it('a building seen, then moved in the fog: red where it was seen, its new place not told', async () => {
    const { freeAsKnown, ghostAt } = await import('./hud-place');
    const w = createMatch(['humains', 'isdaris']);
    const hud = { world: w, player: 0, spectator: false, map: w.map };
    const look = () => { for (let i = 0; i < 4; i++) w.step([]); freeAsKnown(hud as never); };
    look();
    const size = (DEFS.orbe as BuildingDef).size;
    const spots: [number, number][] = [];
    for (let y = 10; y < w.map.height - 10; y += 6) for (let x = 10; x < w.map.width - 10; x += 6) if (w.vision[0].tiles[y * w.map.width + x] === 0 && w.canPlace('orbe', x, y)) spots.push([x, y]);
    const [ax, ay] = spots[0];
    const [bx, by] = spots.find(([x, y]) => Math.hypot(x - ax, y - ay) > 25)!;
    const b = w.spawn('orbe', 1, ax * FP, ay * FP);
    expect([b.tx, b.ty]).toEqual([ax, ay]);
    const scout = w.spawn('serf', 0, (ax - 2) * FP, ay * FP);
    look();
    expect(w.sees(0, b)).toBe(true);
    w.remove(scout);
    look();
    expect(w.sees(0, b)).toBe(false);
    const red = (x: number, y: number) => ghostAt(hud as never, x, y, size);
    const told = (x: number, y: number) => !w.grid.open(x, y) && !freeAsKnown(hud as never)(x, y);
    expect([red(ax, ay), told(ax, ay)]).toEqual([false, true]); // as last seen
    w.transmute(b, 'orbe', bx, by);
    look();
    expect([red(ax, ay), red(bx, by), told(bx, by)]).toEqual([true, false, false]);
    // Its old place seen again: open; the new one still not told.
    const again = w.spawn('serf', 0, (ax - 2) * FP, ay * FP);
    look();
    expect([red(ax, ay), told(bx, by)]).toEqual([false, false]);
    w.remove(again);
    look();
    expect([red(ax, ay), told(bx, by)]).toEqual([false, false]);
    // Seen at its new place: known there from then on.
    const there = w.spawn('serf', 0, (bx - 2) * FP, by * FP);
    look();
    w.remove(there);
    look();
    expect([w.sees(0, b), told(bx, by)]).toEqual([false, true]);
  });
});

describe("another side's creep in sight, its source hidden (backlog 554)", () => {
  it('shuts the place on the ghost and on the click; out of sight, nothing is told', async () => {
    const { creepInSight, whyNot } = await import('./ergo');
    const w = createMatch(['humains', 'z']);
    const pod = w.spawn('podsup', 1, 60 * FP, 60 * FP);
    const look = () => { for (let i = 0; i < 4; i++) w.step([]); }; // vision: every 4 ticks
    look();
    w.spawn('caserne', 0, 100 * FP, 100 * FP);
    const serf = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'serf')!;
    const said: string[] = [];
    const issued: unknown[] = [];
    const hud = { world: w, player: 0, placing: 'fortin' as string | null, input: { selected: new Set() }, workers: () => [serf], issue: (c: unknown) => issued.push(c), notify: (e: { text: string }[]) => said.push(...e.map((x) => x.text)) };
    const open = () => false;
    // A footprint over the creep's edge, open but for the creep, as far from the Pod as it goes.
    const size = 2;
    const spot = [...Array(120 * 120).keys()].map((i) => [i % 120, Math.floor(i / 120)]).filter(([x, y]) => w.canPlace('fortin', x, y, 0, undefined, true) && w.foreignCreep(0, x, y, size) && !w.foreignCreep(0, x, y) !== !w.foreignCreep(0, x + 1, y + 1)).sort((a, b) => Math.hypot(b[0] - 60, b[1] - 60) - Math.hypot(a[0] - 60, a[1] - 60))[0];
    const [x, y] = spot;
    const ask = () => place(hud as never, { x: x + 1, y: 0, z: y + 1 } as never, true);
    expect(w.vision[0].visible(x, y)).toBe(false);
    expect([creepInSight(w, 0, x, y, size), whyNot(w, 'fortin', x, y, 0, open)]).toEqual([false, '']);
    ask();
    expect([issued.length, said.length]).toEqual([1, 0]);
    // In sight by a scout on the far side of it: the Pod itself stays hidden.
    let scout: ReturnType<typeof w.spawn> | undefined;
    for (let a = 0; a < 16 && !creepInSight(w, 0, x, y, size); a++) {
      if (scout) w.remove(scout);
      const far = Math.hypot(x - 60, y - 60);
      const [ux, uy] = [(x - 60) / far, (y - 60) / far];
      const side = ((a % 2 ? 1 : -1) * a) / 4;
      scout = w.spawn('serf', 0, Math.round((x + 1 + 2.5 * ux - side * uy) * FP), Math.round((y + 1 + 2.5 * uy + side * ux) * FP));
      look();
    }
    expect([w.sees(0, pod), creepInSight(w, 0, x, y, size)]).toEqual([false, true]);
    expect(w.canPlace('fortin', x, y, 0, undefined, false, true)).toBe(true); // the simulation's answer is unchanged
    expect(whyNot(w, 'fortin', x, y, 0, open)).toContain('Creep');
    ask();
    expect([issued.length, said[0]]).toEqual([1, 'Impossible de construire sur le creep d’un autre camp.']);
    // The scout gone, the ground out of sight again: no word of what it has become.
    w.remove(scout!);
    look();
    expect(whyNot(w, 'fortin', x, y, 0, open)).toBe('');
  });
});
