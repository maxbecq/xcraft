import { describe, expect, it } from 'vitest';
import { CLASSES, DEFS, type UnitDef } from '../data';
import { FP, ticks } from './fixed';
import { noRegen } from './noregen';
import { createMatch } from './setup';

describe('équilibreur 01/12, general changes', () => {
  it('no heroic class; the Divinité since Adrien 20/12: six classes, six values to every attack', () => {
    expect([...CLASSES]).toEqual(['BL', 'BA', 'M', 'MM', 'S', 'D']);
    for (const d of Object.values(DEFS)) {
      const a = (d as UnitDef).attack;
      if (a?.vs) expect(a.vs).toHaveLength(6);
    }
  });

  it("each armour point blocks 5 % of the blow, at least the armour's value, rounded down, 1 always gets through", () => {
    noRegen();
    const w = createMatch(['humains', 'humains']);
    const t = w.spawn('legionnaire', 1, 40 * FP, 40 * FP);
    const bonus = w.armorBonus(t);
    // The examples of the mail, with armour 2.
    const lost = (blow: number, armor: number) => {
      Object.assign(t, { hp: 1000, maxHp: 1000, shield: 0 });
      (t.def as { armor: number }).armor = armor - bonus;
      w.hurt(t, blow);
      return 1000 - t.hp;
    };
    const base = (t.def as UnitDef).armor;
    try {
      expect(lost(5, 2)).toBe(3);
      expect(lost(40, 2)).toBe(36);
      expect(lost(44, 2)).toBe(40);
      expect(lost(48, 2)).toBe(44);
      expect(lost(1, 2)).toBe(1);
      expect(lost(100, 3)).toBe(85);
      expect(lost(10, 0)).toBe(10);
    } finally {
      (t.def as { armor: number }).armor = base;
    }
  });

  it('an attack upgrade adds 10 % of the value, truncated, at least 1', () => {
    const w = createMatch(['humains', 'humains']);
    const p = w.spawn('phalangiste', 0, 40 * FP, 40 * FP);
    const a = (DEFS.phalangiste as UnitDef).attack!;
    w.players[0].upgrades[w.attackLine(p, a)] = 1;
    expect([15, 38, 30, 45, 66].map((v) => w.researched(p, a, v))).toEqual([1, 3, 3, 4, 6]);
  });

  it('the harvesters of every side hit I M 5, IL MM 3, S D 2, every 2.5 s (Adrien 20/12)', () => {
    for (const k of ['serf', 'moissonneur', 'drone', 'esprit']) {
      const a = (DEFS[k] as UnitDef).attack!;
      expect(a.vs).toEqual([5, 3, 5, 3, 2, 2]);
      expect([a.damage, a.cooldown]).toEqual([5, 2.5]);
    }
  });

  it('a flying transport shot down kills its passengers; a ground one lets them out', () => {
    const w = createMatch(['humains', 'humains']);
    const air = w.spawn('dirigeable', 0, 40 * FP, 40 * FP);
    const flyer = w.spawn('serf', 0, 40 * FP, 40 * FP);
    flyer.inside = air.id;
    const ground = w.spawn('scarabee', 0, 50 * FP, 50 * FP);
    const rider = w.spawn('serf', 0, 50 * FP, 50 * FP);
    rider.inside = ground.id;
    w.step([]);
    air.hp = 0;
    ground.hp = 0;
    w.step([]);
    w.step([]);
    expect(w.entities.has(flyer.id)).toBe(false);
    expect(w.entities.has(rider.id)).toBe(true);
    expect(rider.inside).toBe(0);
  });

  it('a third worker on two fields waits its turn instead of going back and forth', () => {
    const w = createMatch(['humains', 'humains']);
    const fields = [...w.entities.values()].filter((e) => e.type === 'minerai' && e.amount > 0);
    const home = [...w.entities.values()].find((e) => e.owner === 0 && (e.def as { dropoff?: boolean }).dropoff) ?? [...w.entities.values()].find((e) => e.owner === 0 && e.def.kind === 'building')!;
    // Two fields nearest our base, the others taken away.
    fields.sort((a, b) => Math.hypot(a.x - home.x, a.y - home.y) - Math.hypot(b.x - home.x, b.y - home.y));
    for (const f of fields.slice(2)) w.remove(f);
    for (const e of [...w.entities.values()]) if (e.owner === 0 && (e.def as UnitDef).worker) w.remove(e);
    const workers = [0, 1, 2].map(() => w.spawn('serf', 0, home.x, home.y + 3 * FP));
    for (const [i, u] of workers.entries()) w.setOrder(u, { kind: 'gather', target: fields[i % 2].id, phase: 'go', timer: 0 });
    const before = fields[0].amount + fields[1].amount;
    const third = workers[2];
    let switches = 0;
    let mined = 0;
    let last = third.order?.kind === 'gather' ? third.order.target : 0;
    let phase = '';
    for (let i = 0; i < ticks(90); i++) {
      w.step([]);
      const o = third.order?.kind === 'gather' ? third.order : undefined;
      if ((o?.target ?? 0) !== last) switches++;
      if (o?.phase === 'mine' && phase !== 'mine') mined++;
      [last, phase] = [o?.target ?? 0, o?.phase ?? ''];
    }
    expect(switches).toBeLessThanOrEqual(1);
    expect(mined).toBeGreaterThanOrEqual(3);
    expect(before - fields[0].amount - fields[1].amount).toBeGreaterThan(0);
  });
});
