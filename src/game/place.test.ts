import { describe, expect, it } from 'vitest';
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
    // A spot out of the player's sight whose first module place is open.
    let at: [number, number] | undefined;
    for (let ty = w.map.height - 30; !at && ty > 20; ty--) for (let tx = w.map.width - 30; !at && tx > 20; tx--) {
      if (w.vision[0].tiles[(ty + dy) * w.map.width + tx + dx] !== 0 || !w.moduleRoomAt(tx, ty, ext)) continue;
      at = [tx, ty];
    }
    expect(at).toBeDefined();
    const [tx, ty] = at!;
    const enemy = w.spawn('emetteur', 1, (tx + dx + 1) * FP, (ty + dy + 1) * FP);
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
