import { describe, expect, it } from 'vitest';
import { dist, FP, ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Command, Entity, World } from '../sim/world';
import { DEFS, type UnitDef } from '../data';
import { AI } from './ai';
import { reaches } from './strategy';

/** The AI with Adrien's rules of 20/12: what each side's new powers are used for. */
const thinkTick = (min: number) => ticks(min * 60) - (ticks(min * 60) % 10);
const of = (w: World, p: number, type: string) => [...w.entities.values()].filter((e) => e.owner === p && e.type === type);
const ability = (cmds: Command[], name: string) => cmds.find((c): c is Extract<Command, { kind: 'ability' }> => c.kind === 'ability' && c.name === name);
/** Ten steps (the sight of what was just set down comes a few ticks later), ending on the AI's tick. */
const look = (w: World) => {
  w.tick -= 10;
  for (let i = 0; i < 10; i++) w.step([]);
};

describe('AI, Adrien 20/12: Isdaris', () => {
  const base = () => {
    const w = createMatch(['isdaris', 'humains']);
    const [ob] = of(w, 0, 'obelisque');
    const foe = of(w, 1, 'conseil')[0];
    w.tick = thinkTick(20);
    return { w, ob, foe };
  };

  it('the Baliste fires its shell at a crowd of three, never where its own stand', () => {
    const { w, foe } = base();
    w.players[0].upgrades.obusenergetique = 1;
    const b = w.spawn('baliste', 0, foe.x - 10 * FP, foe.y);
    const crowd = [0, 1, 2, 3].map((i) => w.spawn('legionnaire', 1, foe.x - 3 * FP, foe.y + (i - 1) * FP));
    look(w);
    const cast = ability(new AI(w, 0).think(), 'tirobus');
    expect(cast).toMatchObject({ ids: [b.id] });
    expect(dist(cast!.x!, cast!.y!, crowd[1].x, crowd[1].y)).toBeLessThan(3 * FP);
    // One of ours in their midst: no shell.
    w.spawn('creature', 0, foe.x - 3 * FP, foe.y);
    w.tick += 10;
    look(w);
    expect(ability(new AI(w, 0).think(), 'tirobus')).toBeUndefined();
  });

  it('the Transporteur raises its dome over a fight, sets a Drone de protection down, and boosts away hurt', () => {
    const { w, ob } = base();
    w.players[0].minerals = 1000;
    const t = w.spawn('transporteur', 0, ob.x + 12 * FP, ob.y + 12 * FP);
    t.mana = 150 * FP;
    for (let i = 0; i < 3; i++) w.spawn('creature', 0, t.x + (i - 1) * FP, t.y + FP);
    for (let i = 0; i < 3; i++) w.spawn('legionnaire', 1, t.x + 5 * FP, t.y + (i - 1) * FP);
    look(w);
    const first = new AI(w, 0).think();
    expect(ability(first, 'zoneprotection') ?? ability(first, 'posedrone')).toMatchObject({ ids: [t.id] });
    // The dome up: the drone next, toward the enemy.
    t.dome = ticks(30);
    w.tick += 10;
    look(w);
    const drone = ability(new AI(w, 0).think(), 'posedrone');
    expect(drone).toMatchObject({ ids: [t.id] });
    expect(drone!.x!).toBeGreaterThan(t.x);
    // Badly hurt under fire: away at 3.8.
    t.hp = 50;
    t.shield = 0;
    w.tick += 10;
    look(w);
    t.lastHit = w.tick;
    expect(ability(new AI(w, 0).think(), 'boosttransport')).toMatchObject({ ids: [t.id] });
  });

  it('the Porte temporelle: one gate at home, one with the wave, the soldiers at home through to the front', () => {
    const { w, ob, foe } = base();
    w.players[0].upgrades.couloir = 1;
    w.players[0].minerals = w.players[0].energy = 2000;
    for (const e of of(w, 0, 'moissonneur')) w.remove(e);
    const ai = new AI(w, 0);
    const rally = (ai as unknown as { rallyPoint(h: Entity): { x: number; y: number } }).rallyPoint(ob);
    const keeper = Object.assign(w.spawn('espion', 0, rally.x, rally.y), { mana: 150 * FP });
    const front = Object.assign(w.spawn('espion', 0, foe.x - 12 * FP, foe.y - 12 * FP), { mana: 150 * FP });
    const state = ai as unknown as { wave: Set<number>; waves: number };
    state.wave.add(front.id);
    for (let i = 0; i < 3; i++) state.wave.add(w.spawn('creature', 0, front.x + (i - 1) * FP, front.y + FP).id);
    state.waves = 1;
    let watch: Entity[] = [];
    const boarded = new Set<number>();
    const run = (n: number) => {
      const seen: Command[] = [];
      for (let i = 0; i < n; i++) {
        const out = w.tick % 10 === 0 ? ai.think() : [];
        seen.push(...out);
        w.step(out);
        for (const u of watch) if (u.inside) boarded.add(u.id);
      }
      return seen;
    };
    // The home gate first, then (10 s on) the front one; neither Observateur given an order once its gate stands.
    let seen = run(ticks(25));
    expect(seen.filter((c) => c.kind === 'ability' && c.name === 'couloir').map((c) => c.ids[0])).toEqual([keeper.id, front.id]);
    expect(keeper.gate && front.gate).toBeTruthy();
    // Soldiers come out at home once both gates stand.
    const home = [0, 1, 2, 3].map((i) => w.spawn('creature', 0, rally.x + (i - 2) * FP, rally.y + 2 * FP));
    watch = home;
    seen = run(ticks(40));
    expect(seen.some((c) => c.ids.includes(keeper.id) || c.ids.includes(front.id))).toBe(false);
    // Both gates up: the soldiers at home in by one, out by the other, by the wave.
    const gate = w.entities.get(front.gate)!;
    expect(seen.some((c) => c.kind === 'smart' && c.target === keeper.gate && home.some((u) => c.ids.includes(u.id)))).toBe(true);
    expect(seen.some((c) => c.kind === 'unload' && c.ids[0] === gate.id)).toBe(true);
    // Through the hold, out by the wave: on with the attack from the front gate.
    expect(boarded.size).toBeGreaterThanOrEqual(3);
    expect(home.filter((u) => boarded.has(u.id) && u.hp > 0 && !u.inside && dist(u.x, u.y, gate.x, gate.y) < 25 * FP).length).toBeGreaterThanOrEqual(3);
  });

  it('the hold asked out once in 5 s, not at every turn, with no front gate', () => {
    const { w, ob } = base();
    w.players[0].upgrades.couloir = 1;
    const gate = w.spawn('portetemporelle', 0, ob.x + 6 * FP, ob.y);
    gate.buildLeft = 0;
    // Held by its one Observateur (none left with the wave): no front gate.
    const spy = w.spawn('espion', 0, gate.x, gate.y);
    spy.gate = gate.id;
    gate.gate = spy.id;
    const inside = w.spawn('creature', 0, gate.x, gate.y);
    inside.inside = gate.id;
    look(w);
    const ai = new AI(w, 0);
    let unloads = 0;
    for (let i = 0; i < 6; i++) {
      unloads += ai.think().filter((c) => c.kind === 'unload' && c.ids[0] === gate.id).length;
      w.tick += 10;
    }
    expect(unloads).toBe(1);
    w.tick += 10 * Math.ceil(ticks(5) / 10);
    expect(ai.think().some((c) => c.kind === 'unload' && c.ids[0] === gate.id)).toBe(true);
  });

  it('the main dry: the Obélisque\'s price kept from the units only with a soldier to see its site, 45 s at most', () => {
    const { w, ob } = base();
    for (const f of [...w.entities.values()].filter((e) => e.type === 'minerai' && dist(e.x, e.y, ob.x, ob.y) < 16 * FP)) f.amount = 0;
    w.spawn('portail', 0, ob.x + 8 * FP, ob.y); // to train them
    w.players[0].minerals = 2000;
    w.players[0].energy = 2000;
    look(w);
    const ai = new AI(w, 0);
    // Soldiers, no research (the robots are trained whatever is saved for).
    const trains = (cmds: Command[]) => cmds.some((c) => c.kind === 'train' && DEFS[c.type].kind === 'unit' && c.type !== 'moissonneur');
    // No soldier out of the waves: nobody to see the site, the units trained (one of them goes).
    expect(trains(ai.think())).toBe(true);
    // A soldier at home: kept for the Obélisque, then, 45 s on, the units again.
    w.spawn('creature', 0, ob.x + 5 * FP, ob.y);
    w.players[0].minerals = 2000;
    w.tick += 10;
    look(w);
    const ai2 = new AI(w, 0);
    expect(trains(ai2.think())).toBe(false);
    w.tick += 10 * Math.ceil(ticks(46) / 10);
    w.players[0].minerals = 2000;
    expect(trains(ai2.think())).toBe(true);
  });

  it('the natural is saved for until its price is there beside the robot kept: no longer let go at 1 000, refused at 900', () => {
    for (const bank of [1050, 1100]) {
      const { w, ob } = base();
      for (const dy of [6, 10]) w.spawn('reservepsy', 0, ob.x, ob.y + dy * FP); // room for one
      for (let i = 0; i < 9; i++) w.spawn('creature', 0, ob.x + 5 * FP, ob.y + (i - 4) * FP);
      look(w);
      const inner = new AI(w, 0) as unknown as { staffed: boolean; place(ctx: { minerals: number; saving: boolean }): void; think(): Command[] };
      inner.staffed = true; // from minute 10, a robot's price is kept once the robots have been enough
      let seen: [number, boolean] | undefined;
      inner.place = (ctx) => (seen = [ctx.minerals, ctx.saving]);
      w.players[0].minerals = bank;
      inner.think();
      // What is left to build with, and whether the units still wait: never both short of the price and spent.
      expect(seen).toEqual([bank - 100, bank < 1100]);
    }
  });

  it('two Observateurs only once the Couloir temporel is researched', () => {
    const { w, ob } = base();
    w.players[0].minerals = w.players[0].energy = 3000;
    const pa = w.spawn('nanoassembleur', 0, ob.x + 8 * FP, ob.y);
    pa.exts.push('balise');
    w.spawn('espion', 0, ob.x - 4 * FP, ob.y);
    const trains = (cmds: Command[]) => cmds.some((c) => c.kind === 'train' && c.type === 'espion');
    look(w);
    expect(trains(new AI(w, 0).think())).toBe(false);
    w.players[0].upgrades.couloir = 1;
    w.tick += 10;
    look(w);
    expect(trains(new AI(w, 0).think())).toBe(true);
  });
});

describe('AI, Adrien 20/12: the Golem', () => {
  it('is no anti-air for the AI: its blocks strike buildings only, its fists are melee', () => {
    const a = (DEFS.golem as UnitDef).attack!;
    expect(reaches(a, true)).toBe(false);
    expect(reaches(a, false)).toBe(true);
    // Others as before: the Archer shoots flyers, the Créature does not.
    expect(reaches((DEFS.archer as UnitDef).attack!, true)).toBe(true);
    expect(reaches((DEFS.creature as UnitDef).attack!, true)).toBe(false);
  });
});
