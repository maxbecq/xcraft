import { Object3D, Scene, Vector3 } from 'three';
import { expect, it } from 'vitest';
import { FP, TICK_RATE, ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import { castSeen, Effects, obusCharge, obusFacing, obusUnderWay } from './effects';
import { obusTurn } from './units';

it('the Baliste gathers its energy for the 3 s of a Tir d’obus énergétique alone, never for its plain shots (Adrien 22/12, backlog 550)', () => {
  const w = createMatch(['isdaris', 'humains']);
  const b = Object.assign(w.spawn('baliste', 0, 40 * FP, 40 * FP), { stand: true });
  const foe = w.spawn('scarabee', 1, 47 * FP, 40 * FP);
  foe.held = 1e6;
  foe.hp = foe.maxHp = 1e6;
  w.step([{ player: 0, kind: 'attack', ids: [b.id], x: foe.x, y: foe.y, target: foe.id }]);
  let shots = 0;
  for (let i = 0; i < ticks(25); i++) {
    const before = b.cooldown;
    w.step([]);
    if (b.cooldown > before) shots++;
    expect(obusCharge(b, w)).toBe(-1);
  }
  expect(shots).toBeGreaterThan(1);
  w.players[0].upgrades.obusenergetique = 1;
  expect(w.castAt(b, 'tirobus', 50 * FP, 40 * FP)).toBe(true);
  const seen = [obusCharge(b, w)];
  for (let i = 0; i < ticks(12); i++) (w.step([]), seen.push(obusCharge(b, w)));
  const gathering = seen.filter((k) => k >= 0);
  expect(Math.abs(gathering.length - ticks(3))).toBeLessThanOrEqual(1);
  expect(seen.slice(0, gathering.length)).toEqual([...gathering].sort((x, y) => x - y));
  expect(gathering.at(-1)).toBeGreaterThan(0.95);
});

it('the shell drawn leaves as the gathering ends and lands with the rule’s first wave (backlog 550)', () => {
  const w = createMatch(['isdaris', 'humains']);
  const b = Object.assign(w.spawn('baliste', 0, 40 * FP, 40 * FP), { stand: true });
  w.players[0].upgrades.obusenergetique = 1;
  expect(w.castAt(b, 'tirobus', 50 * FP, 40 * FP)).toBe(true);
  const { shell, flight } = obusUnderWay(b, w)!;
  expect(flight).toBe(ticks(1)); // 10 tiles at 10 a second
  while (obusUnderWay(b, w)) w.step([]);
  expect(shell.next - w.tick).toBe(flight);
  for (let i = 0; i <= flight; i++) w.step([]);
  expect(shell.hits).toBe(1);
});

/** The shell's flight, 20 tiles from x = 40 to 60, seen by a viewer who sees `seen`: where each thing of it was drawn. */
function flown(seen: (x: number) => boolean) {
  const w = createMatch(['isdaris', 'humains']);
  const shell = { owner: 0, x: 60 * FP, y: 40 * FP, next: w.tick + ticks(2), hits: 2 };
  w.shells.push(shell);
  const drawn: { what: string; x: number }[] = [];
  const at = (what: string, i: number) => (...a: unknown[]) => void drawn.push({ what: what === 'wake' ? `wake ${a[0]}` : what, x: (a[i] as Vector3).x });
  const fx = Object.assign(Object.create(Effects.prototype), {
    map: w.map, scene: new Scene(), density: 1, spotSeen: (x: number) => seen(x / FP),
    obus: new Map([[shell, { id: 7, mouth: new Vector3(40, 1, 40), flight: ticks(2) }]]),
    wakes: { blow: at('wake', 1) }, coils: { draw: at('sheath', 1) }, groundFx: { put: at('light', 2) },
    streaks: { spawn: at('spark', 1) }, flash: at('flash', 0), bolt: at('spark', 0),
  }) as { obusFlight(world: typeof w, alpha: number, dt: number): void; scene: Scene };
  for (; w.tick < shell.next; w.tick++) {
    fx.obusFlight(w, 0, 1 / 20);
    fx.scene.children.filter((o: Object3D) => o.visible).forEach((o) => drawn.push({ what: 'shell', x: o.position.x }));
  }
  return drawn;
}

it('the shell shows nothing out of the fog: not itself, its wake, its light nor its flash at a hidden Baliste (backlog 550)', () => {
  const kinds = (d: ReturnType<typeof flown>) => new Set(d.map((o) => o.what.split(' ')[0]));
  expect(kinds(flown(() => true))).toEqual(new Set(['flash', 'spark', 'wake', 'sheath', 'light', 'shell']));
  expect(flown(() => false)).toEqual([]);
  // the enemy sees where it lands, from x = 50 on: it comes out of the fog there, nothing before
  const late = flown((x) => x >= 50);
  expect(kinds(late)).toEqual(new Set(['spark', 'wake', 'sheath', 'light', 'shell']));
  expect(Math.min(...late.map((o) => o.x))).toBeGreaterThanOrEqual(50);
  // a band of fog on its way: a wake on each side, none laid across
  const wakes = flown((x) => x < 48 || x > 51).filter((o) => o.what.startsWith('wake'));
  expect(new Set(wakes.map((o) => o.what)).size).toBe(2);
  expect(wakes.some((o) => o.x >= 48 && o.x <= 51)).toBe(false);
});

it('two Balistes firing together each have their own shell drawn (the user 23/12: a shot « sans animation »)', () => {
  const w = createMatch(['isdaris', 'humains']);
  w.players[0].upgrades.obusenergetique = 1;
  const pair = [40, 46].map((y) => Object.assign(w.spawn('baliste', 0, 40 * FP, y * FP), { stand: true }));
  for (const b of pair) expect(w.castAt(b, 'tirobus', b.x + 10 * FP, b.y)).toBe(true);
  expect(pair.map((b) => obusUnderWay(b, w)!.shell)).toEqual(w.shells);
  expect(obusUnderWay(pair[0], w)!.shell).not.toBe(obusUnderWay(pair[1], w)!.shell);
});

/** Two Balistes side by side, their zones side by side too: each one's shell flies as long to either zone. */
function sideBySide(late = 0) {
  const w = createMatch(['isdaris', 'humains']);
  w.players[0].upgrades.obusenergetique = 1;
  const pair = [40, 42].map((y) => Object.assign(w.spawn('baliste', 0, 40 * FP, y * FP), { stand: true }));
  const aim = (b: (typeof pair)[number], x: number) => ({ player: 0, kind: 'ability' as const, ids: [b.id], name: 'tirobus', x: x * FP, y: b.y });
  if (late) {
    // the second one first, a tick farther: both shells land on the same tick
    w.step([aim(pair[1], 50.5)]);
    w.step([aim(pair[0], 50)]);
  } else w.step([aim(pair[1], 50), aim(pair[0], 50)]);
  expect(w.shells.length).toBe(2);
  expect(Math.abs(w.shells[0].next - w.shells[1].next)).toBe(0);
  return { w, pair };
}

it('two Balistes firing at the same tick each keep their own zone, whichever is looked at first', () => {
  for (const late of [0, 1]) for (const order of [[0, 1], [1, 0]]) {
    const { w, pair } = sideBySide(late);
    while (w.shells.some((s) => s.hits === 2)) {
      for (const i of order) {
        const way = obusUnderWay(pair[i], w);
        if (way) expect(way.shell.y, `${late} ${order}`).toBe(pair[i].y);
      }
      w.step([]);
    }
  }
});

it('a Baliste lost as it charges leaves its shell to no other', () => {
  const { w, pair } = sideBySide();
  expect(obusUnderWay(pair[1], w)!.shell.y).toBe(pair[1].y);
  w.entities.delete(pair[0].id);
  for (let i = 0; i < ticks(2); i++) (w.step([]), expect(obusUnderWay(pair[1], w)!.shell.y).toBe(pair[1].y));
});

it('a Tir d’obus’s order is told to whoever sees its middle, its two waves to whoever sees any of its zone (Adrien 23/12)', () => {
  const w = createMatch(['isdaris', 'humains']);
  const b = Object.assign(w.spawn('baliste', 0, 40 * FP, 40 * FP), { stand: true });
  w.players[0].upgrades.obusenergetique = 1;
  const edge = (x: number) => x > 52 * FP; // the far rim of a zone 3 tiles round (50, 40)
  const nowhere = () => false, middle = (x: number, y: number) => x === 50 * FP && y === 40 * FP;
  w.casts = [];
  expect(w.castAt(b, 'tirobus', 50 * FP, 40 * FP)).toBe(true);
  const told: [boolean, boolean, boolean][] = [];
  const look = () => w.casts.filter((c) => c.kind === 'tirobus').forEach((c) => told.push([castSeen(c, w.shells, edge), castSeen(c, w.shells, middle), castSeen(c, w.shells, nowhere)]));
  look();
  for (let i = 0; i < ticks(8); i++) (w.step([]), look());
  expect(told).toEqual([[false, true, false], [true, true, false], [true, true, false]]);
});

it('the Baliste turns to its zone: a half-turn done well before the shot, held to the second wave (Adrien 23/12)', () => {
  const w = createMatch(['isdaris', 'humains']);
  const b = Object.assign(w.spawn('baliste', 0, 40 * FP, 40 * FP), { stand: true });
  w.players[0].upgrades.obusenergetique = 1;
  expect(w.castAt(b, 'tirobus', 50 * FP, 40 * FP)).toBe(true);
  let had: (typeof w.shells)[number] | undefined;
  let off = Math.PI, there = -1, held = 0, step = 0;
  const shot = ticks(3);
  for (let t = 0; t < ticks(10); t++) {
    w.step([]);
    const f = obusFacing(b, w, had, () => true, false);
    had = f?.shell;
    if (!f) break;
    expect(f.turn).toBe(true);
    const d = Math.min(off, obusTurn(off, f.k) / TICK_RATE);
    step = Math.max(step, d);
    off -= d;
    if (off < 0.02 && there < 0) there = t;
    held = t;
  }
  expect(there).toBeGreaterThan(ticks(1)); // seen turning, no jump
  expect(step).toBeLessThan(0.16);
  expect(there).toBeLessThan(shot - ticks(0.8)); // before the ring runs up its barrel
  expect(Math.abs(held + 1 - (shot + ticks(1) + ticks(1.5)))).toBeLessThanOrEqual(1);
});

it('an enemy who does not see the zone’s middle is not told of it by the Baliste turning, till the shell leaves; a move after the shot turns it away', () => {
  const w = createMatch(['isdaris', 'humains']);
  const b = Object.assign(w.spawn('baliste', 0, 40 * FP, 40 * FP), { stand: true });
  w.players[0].upgrades.obusenergetique = 1;
  expect(w.castAt(b, 'tirobus', 50 * FP, 40 * FP)).toBe(true);
  const { shell } = obusUnderWay(b, w)!;
  while (obusUnderWay(b, w)) {
    expect(obusFacing(b, w, shell, () => false, false)!.turn).toBe(false);
    expect(obusFacing(b, w, shell, () => true, true)!.turn).toBe(true); // charging, a foe near does not turn it
    w.step([]);
  }
  expect(obusFacing(b, w, shell, () => false, false)!.turn).toBe(true);
  expect(obusFacing(b, w, shell, () => true, true)!.turn).toBe(false);
});
