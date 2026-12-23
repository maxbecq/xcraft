import { describe, expect, it } from 'vitest';
import { FP, toFp } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import { godViews } from './hud-gods';

describe('the gods bar (E1)', () => {
  it('greys out Thor’s Courroux under Silence des ions even with enough energy', () => {
    const w = createMatch(['dieux', 'humains']);
    const thor = w.spawn('thor', 0, 30 * FP, 30 * FP);
    thor.mana = toFp(55);
    const ready = () => godViews(w, 0, new Set(), () => 0).find((v) => v.id === thor.id)!
      .spells.find((s) => s.name.startsWith('Courroux'))!.ready;
    expect(ready()).toBe(true);
    w.silences.push({ x: thor.x, y: thor.y, r: 6 * FP, until: w.tick + 1 });
    expect(ready()).toBe(false);
  });

  it('shows each god: busy, idle, then dead or coming back', () => {
    const w = createMatch(['dieux', 'humains']);
    w.players[0].minerals = 5000;
    w.players[0].energy = 5000;
    w.spawn('branche', 0, 30 * FP, 14 * FP);
    const thor = w.spawn('thor', 0, 30 * FP, 30 * FP);
    const apollon = w.spawn('apollon', 0, 34 * FP, 30 * FP);
    w.step([{ player: 0, kind: 'train', ids: [thor.id], type: 'nain' }]);
    const seen = new Set<string>();
    const views = godViews(w, 0, seen, () => 40);
    expect(views.map((v) => v.type)).toEqual(['gaia', 'thor', 'apollon']);
    const [gaia, t, a] = views;
    expect(t).toMatchObject({ state: 'busy', label: 'invoque', ult: 40 });
    expect(t.mana).toBeCloseTo(25 / 75);
    expect(a.state).toBe('idle');
    expect(a.mana).toBeGreaterThan(0);
    expect(a.spells.length).toBeGreaterThan(0);
    expect(gaia.ult).toBeUndefined();
    expect(t.queue).toEqual(['nain']);
    // Sent off: its queue paused (balance designer, 2026-11-28), still shown.
    w.step([{ player: 0, kind: 'move', ids: [thor.id], x: 50 * FP, y: 30 * FP }]);
    const moving = godViews(w, 0, seen, () => 40).find((v) => v.type === 'thor')!;
    expect(moving).toMatchObject({ label: 'en pause', queue: ['nain'] });
    // Apollon falls: he stays in the bar, dead; Gaïa falls: she is coming back.
    w.remove(apollon);
    const g = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'gaia')!;
    g.hp = 0;
    w.step([]);
    const after = godViews(w, 0, seen, () => 0);
    expect(after.find((v) => v.type === 'apollon')).toMatchObject({ state: 'dead', id: 0 });
    expect(after.find((v) => v.type === 'gaia')?.state).toBe('back');
  });

  it('counts Osiris down to his return, then shows him getting up, not to be picked yet', () => {
    const w = createMatch(['dieux', 'humains']);
    const osiris = w.spawn('osiris', 0, 30 * FP, 30 * FP);
    osiris.hp = 0;
    w.step([]);
    const view = () => godViews(w, 0, new Set(['osiris']), () => 0).find((v) => v.type === 'osiris')!;
    expect(view()).toMatchObject({ state: 'back', label: 'retour 6 s', id: 0 });
    while (!w.entities.has(osiris.id)) w.step([]);
    expect(view()).toMatchObject({ state: 'back', label: 'se relève', id: 0 });
    while (osiris.inside) w.step([]);
    expect(view()).toMatchObject({ id: osiris.id, state: 'idle' });
  });
});
