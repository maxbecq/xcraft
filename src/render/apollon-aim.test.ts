import { BoxGeometry, Group, Mesh, MeshStandardMaterial, Scene, Vector3 } from 'three';
import { afterEach, expect, it, vi } from 'vitest';
import type { GameMap } from '../map';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Entity, Shot, World } from '../sim/world';
import { Effects } from './effects';
import { EntityRenderer } from './units';

const map: GameMap = { width: 8, height: 8, level: new Uint8Array(64), ramp: new Array(64).fill(null), rampStep: new Uint8Array(64) };
afterEach(() => vi.unstubAllGlobals());

/** A match with Apollon and foes round him, each drawn as a box 2 high standing where the sim has it. */
function field() {
  const ctx = new Proxy({}, { get: (o: Record<string, unknown>, k: string) => (o[k] ??= () => ctx) });
  vi.stubGlobal('document', { createElement: () => ({ style: {}, getContext: () => ctx }) });
  const w = createMatch(['dieux', 'humains']);
  const home = [...w.entities.values()].find((e) => e.owner === 0 && e.def.kind === 'building')!;
  for (const e of [...w.entities.values()]) if (e.def.kind === 'unit') w.entities.delete(e.id);
  const units = new EntityRenderer(new Scene(), map) as unknown as { views: Map<number, unknown>; aimShots(w: World): void; aimAt(id: number): Vector3 | undefined };
  const add = (type: string, owner: number, dx: number, dy: number) => {
    const e = w.spawn(type, owner, home.x + dx * FP, home.y + dy * FP);
    const root = new Group();
    const model = new Group();
    model.add(new Mesh(new BoxGeometry(1, 2, 1).translate(0, 1, 0), new MeshStandardMaterial()));
    root.add(model);
    root.position.set(e.x / FP, 0, e.y / FP);
    units.views.set(e.id, { type, root, model });
    return e;
  };
  return { w, units, add, god: add('apollon', 0, 6, 0) };
}

/** Steps until his next arrow; the one it was shot at. */
function shoot(w: World, god: Entity): Shot {
  for (let i = 0; i < 200; i++) {
    w.step([]);
    const s = w.shots.find((x) => x.id === god.id);
    if (s) return s;
  }
  throw new Error('no arrow');
}

it('on an attack-move, his arrow goes to the foe he strikes, not to the one before (backlog 558)', () => {
  const { w, units, add, god } = field();
  const [near, next] = [add('auxiliaire', 1, 9, 0), add('auxiliaire', 1, 6, 4)];
  for (const f of [near, next]) Object.assign(f, { hp: 5000, maxHp: 5000, speed: 0, muted: 1e6 });
  // One named, then gone: its place must not be kept.
  w.step([{ player: 0, kind: 'attack', ids: [god.id], x: near.x, y: near.y, target: near.id }]);
  shoot(w, god);
  units.aimShots(w);
  expect(units.aimAt(god.id)!.toArray()).toEqual([near.x / FP, 1.2, near.y / FP]);
  w.entities.delete(near.id);
  w.step([{ player: 0, kind: 'attack', ids: [god.id], x: next.x, y: next.y + 2 * FP }]);
  expect(god.order?.kind).toBe('attackMove');
  const hp = next.hp;
  const s = shoot(w, god);
  units.aimShots(w);
  // The damage and the arrow on the same one.
  expect(s.to).toBe(next.id);
  expect(next.hp).toBeLessThan(hp);
  expect(units.aimAt(god.id)!.toArray()).toEqual([next.x / FP, 1.2, next.y / FP]);
});

it('his arrow is led to where a foe on the move is as it lands', () => {
  const foe = { x: 10 * FP, px: 10 * FP - 102, y: 0, py: 0 };
  const arrows: { from: Vector3; dir: Vector3; dist: number; flight: number }[] = [];
  const nothing = () => undefined;
  const fx = { hand: () => new Vector3(), aimAt: () => new Vector3(10, 1.2, 0), flash: nothing, streaks: { spawn: nothing }, hits: [], arrows, tickLen: 0.05 };
  const shot = Effects.prototype as unknown as { godShot(this: unknown, e: unknown, s: unknown, from: Vector3, to: Vector3, w: unknown): boolean };
  shot.godShot.call(fx, { id: 1, type: 'apollon', radius: FP }, { kind: 'ranged', id: 1, to: 2 }, new Vector3(), new Vector3(10, 0.6, 0), { entities: new Map([[2, foe]]) });
  const [a] = arrows;
  const end = a.from.clone().addScaledVector(a.dir, a.dist);
  expect(end.x).toBeCloseTo(10 + (a.flight / 0.05) * (102 / FP), 5);
  expect(end.y).toBeCloseTo(1.2, 5);
});
