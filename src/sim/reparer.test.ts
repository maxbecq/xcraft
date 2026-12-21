import { describe, expect, it } from 'vitest';
import { FP } from './fixed';
import { createMatch } from './setup';
import { commandOk } from './validate';

// Adrien 20/12: the harvesters of the four sides repair from a button of their own, a wounded transport too.
describe('Réparer (Adrien 20/12)', () => {
  it('a Serf sent to a wounded carrier repairs it', () => {
    const w = createMatch(['humains', 'humains']);
    w.players[0].minerals = 1000;
    const serf = w.spawn('serf', 0, 30 * FP, 30 * FP);
    const car = w.spawn('scarabee', 0, 32 * FP, 30 * FP);
    car.hp -= 40;
    w.step([{ player: 0, kind: 'repair', ids: [serf.id], target: car.id }]);
    expect(serf.order).toMatchObject({ kind: 'repair', target: car.id });
    const hp = car.hp;
    for (let i = 0; i < 200; i++) w.step([]);
    expect(car.hp).toBeGreaterThan(hp);
  });

  it('nothing to do on what is whole, nor on what the worker may not mend (the Esprit: buildings only)', () => {
    const w = createMatch(['dieux', 'humains']);
    const esprit = w.spawn('esprit', 0, 30 * FP, 30 * FP);
    const nain = w.spawn('nain', 0, 32 * FP, 30 * FP);
    nain.hp -= 20;
    w.step([{ player: 0, kind: 'repair', ids: [esprit.id], target: nain.id }]);
    expect(esprit.order?.kind).not.toBe('repair');
    expect(w.events.some((e) => e.text === 'Ne peut pas réparer cela.')).toBe(true);
  });

  it('its shape: a target, nothing else', () => {
    expect(commandOk({ player: 0, kind: 'repair', ids: [1], target: 2 })).toBe(true);
    expect(commandOk({ player: 0, kind: 'repair', ids: [1] })).toBe(false);
    expect(commandOk({ player: 0, kind: 'repair', ids: [1], target: 2, x: 1, y: 1 })).toBe(false);
  });
});
