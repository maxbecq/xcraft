import { Vector3 } from 'three';
import { expect, it } from 'vitest';
import { FP, ticks, toFp } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Command } from '../sim/world';

(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { Hud } = await import('./hud');
const { castUnderCursor } = await import('./hud-orders');

it.each([false, true])('casts Peau de roc on the picked model over a silenced ally (rapid: %s)', (rapid) => {
  const w = createMatch(['humains', 'humains']);
  const healer = w.spawn('soigneur', 0, 48 * FP, 60 * FP);
  healer.mana = toFp(50);
  const picked = w.spawn('auxiliaire', 0, 46 * FP, 60 * FP);
  const under = w.spawn('auxiliaire', 0, picked.x - FP / 2, picked.y);
  w.silences.push({ x: under.x, y: under.y, r: FP / 8, until: w.tick + ticks(10) });
  const commands: Command[] = [];
  const ground = new Vector3(under.x / FP, 0, under.y / FP);
  const hud = Object.assign(Object.create(Hud.prototype), {
    player: 0, input: { own: () => [healer], pointerAt: { x: 10, y: 20 }, groundAt: () => ground, aimTargetAt: () => picked },
    targeting: true, scanning: true, aimed: 'peauderoc', audio: { play() {} },
    issue: (command: Command) => commands.push(command), setTargeting: () => {},
  }) as InstanceType<typeof Hud>;

  expect(rapid ? castUnderCursor(hud, 'peauderoc', false) : hud.click(0, ground, false, picked)).toBe(true);
  w.step(commands);

  expect(picked.skin).toBeGreaterThan(0);
  expect(under.skin).toBe(0);
});

it.each(['moved', 'changed owner', 'silenced'])('keeps the Peau de roc order bound to the named ally (%s)', (state) => {
  const w = createMatch(['humains', 'humains']);
  const healer = Object.assign(w.spawn('soigneur', 0, 40 * FP, 60 * FP), { mana: toFp(50), autoOff: true });
  const picked = w.spawn('auxiliaire', 0, 48 * FP, 60 * FP);
  const [x, y] = [picked.x, picked.y];
  w.step([{ player: 0, kind: 'ability', ids: [healer.id], name: 'peauderoc', x, y, target: picked.id }]);
  expect(healer.order).toMatchObject({ kind: 'cast', target: picked.id });

  w.placeAt(picked, x + 3 * FP, y);
  if (state === 'changed owner') w.turn(picked, 1);
  if (state === 'silenced') w.silences.push({ x: picked.x, y: picked.y, r: FP / 4, until: w.tick + ticks(20) });
  const substitute = w.spawn('auxiliaire', 0, x, y);
  for (const unit of [picked, substitute]) unit.held = ticks(10);
  for (let i = 0; i < ticks(5) && healer.order?.kind === 'cast'; i++) w.step([]);

  expect(healer.order?.kind).not.toBe('cast');
  expect(substitute.skin).toBe(0);
  expect(picked.skin > 0).toBe(state === 'moved');
  expect(healer.mana < toFp(40)).toBe(state === 'moved');
});
