import { Vector3 } from 'three';
import { describe, expect, it, vi } from 'vitest';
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

describe('A then a click on a foe keeps the selection (point 230)', () => {
  const hudWith = (fields: object) => Object.assign(Object.create(Hud.prototype), { aimedLast: { t: -Infinity, x: 0, z: 0 }, ...fields }) as InstanceType<typeof Hud>;

  it('a double click: the second one is the order’s too, a later or a farther one picks as usual', () => {
    const now = vi.spyOn(performance, 'now').mockReturnValue(1000);
    const hud = hudWith({ targeting: true, aim: vi.fn(), setTargeting(this: { targeting: boolean }, on: boolean) { this.targeting = on; }, input: { touching: false }, placing: null });
    const at = new Vector3(10, 0, 10);
    expect(hud.click(0, at, false)).toBe(true);
    now.mockReturnValue(1100);
    expect(hud.click(0, new Vector3(10.2, 0, 10), false)).toBe(true);
    expect(hud.click(0, new Vector3(14, 0, 10), false)).toBe(false);
    expect(hud.click(2, at, false)).toBe(false); // a right click is an order of its own
    now.mockReturnValue(1500);
    expect(hud.click(0, at, false)).toBe(false);
    expect((hud as unknown as { aim: ReturnType<typeof vi.fn> }).aim).toHaveBeenCalledTimes(1);
    now.mockRestore();
  });

  it('a group recalled and A in the same frame: the key finds the commands of what is now picked', () => {
    const w = createMatch(['humains', 'humains']);
    const u = w.spawn('legionnaire', 0, 40 * FP, 60 * FP);
    const hud = hudWith({ player: 0, world: w, input: { selected: new Set([u.id]), own: () => [u] }, selKey: '', picked: false, buttons: [], activeType: null, buildMenu: false, placing: null, targeting: false }) as unknown as { commandsNow(): void; buttons: { cmd?: string; key: string }[]; picked: boolean };
    hud.commandsNow();
    expect(hud.buttons.find((b) => b.key === 'A')?.cmd).toBe('attaquer');
    expect(hud.picked).toBe(true); // the next frame still redraws all that follows the selection
  });
});
