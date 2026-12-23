import { expect, it } from 'vitest';
import { FP, ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import { obusCharge } from './effects';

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
