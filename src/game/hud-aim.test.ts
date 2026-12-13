import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { FP, ticks, toFp } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Command } from '../sim/world';

(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { Hud } = await import('./hud');

it('casts Peau de roc on the clicked model when the pointer projects closer to a silenced ally', () => {
  const w = createMatch(['humains', 'humains']);
  const healer = w.spawn('soigneur', 0, 48 * FP, 60 * FP);
  healer.mana = toFp(50);
  const picked = w.spawn('auxiliaire', 0, 46 * FP, 60 * FP);
  const under = w.spawn('auxiliaire', 0, picked.x - FP / 2, picked.y);
  w.silences.push({ x: under.x, y: under.y, r: FP / 8, until: w.tick + ticks(10) });
  const commands: Command[] = [];
  const hud = Object.assign(Object.create(Hud.prototype), {
    player: 0, input: { own: () => [healer] }, targeting: true, scanning: true, aimed: 'peauderoc',
    issue: (command: Command) => commands.push(command), setTargeting: () => {},
  }) as InstanceType<typeof Hud>;

  expect(hud.click(0, new Vector3(under.x / FP, 0, under.y / FP), false, picked)).toBe(true);
  w.step(commands);

  expect(picked.skin).toBeGreaterThan(0);
  expect(under.skin).toBe(0);
});
