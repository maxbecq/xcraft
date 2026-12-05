import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS, HQ_TYPES } from '../data';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Entity } from '../sim/world';
import { ALERTS_KEPT, AlertLog, Cycler, cycleList, godList, idleWorker, reachOf, subgroups, whyNot } from './ergo';

const fake = (id: number) => ({ id }) as Entity;

describe('Backspace: bases and production buildings in turn', () => {
  it('each press the next; a second press close behind stays on it and shows it; a third moves on', () => {
    const c = new Cycler();
    const list = [fake(1), fake(2), fake(3)];
    expect(c.press(list, 0)).toEqual({ id: 1, focus: false });
    expect(c.press(list, 1000)).toEqual({ id: 2, focus: false });
    expect(c.press(list, 1100)).toEqual({ id: 2, focus: true });
    expect(c.press(list, 1200)).toEqual({ id: 3, focus: false });
    expect(c.press(list, 2000)).toEqual({ id: 1, focus: false }); // round again
    expect(c.press([], 3000)).toBeNull();
  });

  it('the list: our finished bases first, then the buildings that train', () => {
    const w = createMatch(['humains', 'z']);
    const hq = [...w.entities.values()].find((e) => e.owner === 0 && HQ_TYPES.includes(e.type))!;
    const caserne = w.spawn('caserne', 0, hq.x + 12 * FP, hq.y);
    const list = cycleList(w, 0);
    expect(list[0].id).toBe(hq.id);
    expect(list.map((e) => e.id)).toContain(caserne.id);
    expect(list.every((e) => e.owner === 0)).toBe(true);
  });
});

describe('F4: our gods in turn (selection study R7, 05/12)', () => {
  it("ours alive, in the bar's order: Gaïa, then the pantheon", () => {
    const w = createMatch(['dieux', 'dieux']);
    const at = [...w.entities.values()].find((e) => e.owner === 0)!;
    const thor = w.spawn('thor', 0, at.x + 6 * FP, at.y);
    const odin = w.spawn('odin', 0, at.x + 8 * FP, at.y);
    w.spawn('thor', 1, at.x + 10 * FP, at.y);
    const list = godList(w, 0);
    const types = list.map((e) => e.type);
    expect(types.indexOf('thor')).toBeLessThan(types.indexOf('odin'));
    if (types.includes('gaia')) expect(types[0]).toBe('gaia');
    expect(list.every((e) => e.owner === 0)).toBe(true);
    expect(list.map((e) => e.id)).toEqual(expect.arrayContaining([thor.id, odin.id]));
    expect(list.some((e) => e.type === 'nain' || e.type === 'esprit')).toBe(false);
    thor.hp = 0;
    expect(godList(w, 0).map((e) => e.id)).not.toContain(thor.id);
  });
});

describe('Space: the alerts, newest first, up to 8', () => {
  it('walks back one alert a press, starts again after a pause or a new alert', () => {
    const log = new AlertLog();
    expect(log.next(0)).toBeNull();
    for (let i = 0; i < 10; i++) log.push(i * 20, 0);
    expect(log.list).toHaveLength(ALERTS_KEPT);
    expect(log.next(0)).toMatchObject({ x: 180, rank: 1, count: 8 });
    expect(log.next(100)).toMatchObject({ x: 160, rank: 2 });
    expect(log.next(10000)).toMatchObject({ x: 180, rank: 1 }); // long after: the newest again
    log.next(10100);
    log.push(500, 500);
    expect(log.next(10200)).toMatchObject({ x: 500, rank: 1 });
  });

  it('an alert near the last ones moves it rather than taking another place', () => {
    const log = new AlertLog();
    log.push(10, 10);
    log.push(50, 50);
    log.push(12, 11);
    expect(log.list).toEqual([{ x: 12, y: 11 }, { x: 50, y: 50 }]);
  });
});

describe('placement: reach and reason', () => {
  it('says why, in canPlace’s words', () => {
    const w = createMatch(['humains', 'z']);
    const hq = [...w.entities.values()].find((e) => e.owner === 0 && HQ_TYPES.includes(e.type))!;
    expect(whyNot(w, 'caserne', hq.tx, hq.ty, 0)).toBe('Emplacement occupé');
    const m = [...w.entities.values()].find((e) => e.type === 'minerai')!;
    expect(whyNot(w, 'conseil', m.tx + 2, m.ty, 0)).toContain('Minerai trop proche');
    // Z: a building on its creep only.
    const pod = [...w.entities.values()].find((e) => e.owner === 1 && HQ_TYPES.includes(e.type))!;
    const far = [w.map.width - 1 - pod.tx, w.map.height - 1 - pod.ty];
    expect(whyNot(w, 'centresocles', far[0], far[1], 1)).toBe('Hors du creep');
    // Somewhere it fits: nothing to say.
    const spot = [...Array(40).keys()].map((d) => [hq.tx + 8 + d, hq.ty] as const).find(([x, y]) => w.canPlace('caserne', x, y, 0));
    if (spot) expect(whyNot(w, 'caserne', spot[0], spot[1], 0)).toBe('');
  });

  it('Isdaris: out of the power field', () => {
    const w = createMatch(['isdaris', 'z']);
    const hq = [...w.entities.values()].find((e) => e.owner === 0 && HQ_TYPES.includes(e.type))!;
    expect(whyNot(w, 'portail', w.map.width - 1 - hq.tx, w.map.height - 1 - hq.ty, 0)).toContain('Pas de courant');
  });

  it('the reach drawn round the ghost: a field’s radius, a weapon’s range from the centre', () => {
    expect(reachOf('emetteur')).toBe((DEFS.emetteur as BuildingDef).power);
    const armed = Object.keys(DEFS).find((t) => DEFS[t].kind === 'building' && (DEFS[t] as BuildingDef).attack)!;
    const d = DEFS[armed] as BuildingDef;
    expect(reachOf(armed)).toBe(d.size / 2 + d.attack!.range);
    expect(reachOf('caserne')).toBeUndefined();
  });
});

describe('Tab: the selection’s kinds', () => {
  it('each kind once with its count, in the selection’s order', () => {
    const w = createMatch(['humains', 'z']);
    const a = w.spawn('legionnaire', 0, 30 * FP, 30 * FP);
    const b = w.spawn('serf', 0, 31 * FP, 30 * FP);
    expect(subgroups([a, b, w.spawn('serf', 0, 32 * FP, 30 * FP)])).toEqual([['legionnaire', 1], ['serf', 2]]);
  });
});

describe('idle workers', () => {
  it('no order and not sheltering; one with any order (half idle) does not count', () => {
    const w = createMatch(['humains', 'z']);
    const s = w.spawn('serf', 0, 30 * FP, 30 * FP);
    expect(idleWorker(s, 0)).toBe(true);
    expect(idleWorker(s, 1)).toBe(false);
    s.order = { kind: 'move', x: 0, y: 0 } as never;
    expect(idleWorker(s, 0)).toBe(false);
    expect(idleWorker(w.spawn('legionnaire', 0, 31 * FP, 30 * FP), 0)).toBe(false);
  });
});
