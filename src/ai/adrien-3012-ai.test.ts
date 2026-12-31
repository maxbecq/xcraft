import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS, FACTIONS, type UnitDef, type UpgradeDef } from '../data';
import { dist, FP, ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Command, Entity } from '../sim/world';
import { AI } from './ai';

// The Z's AI under Adrien's mail of 30/12 (« XCRAFT MaJ Z »): the new tree.
const STEPS = ['centresocles', 'armement', 'centrerecherche', 'supreme', 'podsup', 'grandetaniere', 'nid', 'grandnid', 'armementplus', 'optimisation', 'centrek'];
const RESEARCHES = [...new Set(STEPS.flatMap((t) => (DEFS[t] as BuildingDef).researches ?? []))];
const GONE = ['zproxi1', 'zproxi2', 'zproxi3', 'deploiement', 'optimisationp', 'podsuperieur'];

/** A Z base at `minute` with these buildings of its own standing round it, a Pod and an Assimilateur too, and this bank. */
const game = (minute: number, types: string[], minerals = 4000, energy = 4000, level?: 'easy', strategy = 'blindes') => {
  const w = createMatch(['z', 'humains']);
  w.tick = ticks(minute * 60) - (ticks(minute * 60) % 10);
  Object.assign(w.players[0], { minerals, energy });
  const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'intelligence')!;
  const s = home.x < (w.grid.width * FP) / 2 ? 1 : -1;
  const at: Record<string, Entity> = {};
  ['pod', 'assimilateur', ...types].forEach((t, i) => (t === 'supreme' ? w.retype(home, t) : (at[t] = w.spawn(t, 0, home.x + s * (8 + 5 * (i % 4)) * FP, home.y + 5 * Math.floor(i / 4) * FP))));
  const ai = new AI(w, 0, undefined, level, { strategy });
  (ai as unknown as { lastIncome: number }).lastIncome = w.tick; // (its minerals still coming in)
  return { w, home, at, s, ai };
};
const trains = (cmds: Command[], type: string) => cmds.filter((c) => c.kind === 'train' && c.type === type);

describe('the Z’s AI, Adrien 30/12', () => {
  it('reaches every step of the tree and every research, asks for none that is gone, and gets the buildings it loses back', () => {
    const w = createMatch(['z', 'humains']);
    const ai = new AI(w, 0, undefined, 'normal', { strategy: 'blindes' });
    const [seen, asked, evolved] = [new Set<string>(), new Set<string>(), new Set<number>()];
    /** On with a full bank and hastened queues, the enemy never dying, till `done` or `minutes` from here. */
    const play = (minutes: number, done: () => boolean) => {
      const end = w.tick + ticks(minutes * 60);
      while (w.tick < end && !(w.tick % 20 === 0 && done())) {
        w.players[0].minerals = w.players[0].energy = 3000;
        for (const e of w.entities.values()) {
          if (e.owner === 1) e.hp = e.maxHp;
          else if (e.owner === 0 && e.def.kind === 'building') {
            e.trainLeft = Math.min(e.trainLeft, 40);
            if (e.buildLeft === 0) seen.add(e.type);
          }
        }
        const cmds = ai.think();
        for (const c of cmds) {
          if (c.kind === 'train') asked.add(c.type);
          if (c.kind === 'evolve') c.ids.forEach((id) => evolved.add(id));
        }
        w.step(cmds);
      }
    };
    const missing = () => [...STEPS.filter((t) => !seen.has(t)), ...RESEARCHES.filter((t) => w.level(0, (DEFS[t] as UpgradeDef).line) < (DEFS[t] as UpgradeDef).level)];
    play(22, () => missing().length === 0);
    expect(missing()).toEqual([]);
    expect(GONE.filter((t) => asked.has(t))).toEqual([]);
    expect(evolved.size).toBeGreaterThan(0);
    // Each of the tree's buildings lost at once: all come back, those they grew from first.
    const grown = ['centrerecherche', 'supreme', 'grandetaniere', 'grandnid', 'armementplus', 'centrek'];
    for (const e of [...w.entities.values()]) if (e.owner === 0 && grown.includes(e.type)) w.entities.delete(e.id);
    seen.clear();
    play(15, () => grown.every((t) => seen.has(t)));
    expect(grown.filter((t) => !seen.has(t))).toEqual([]);
  }, 180_000);

  it('the Tanière grows into the Grande Tanière before any research there, once; its energy near, it is kept idle for it', () => {
    const base = ['supreme', 'centresocles', 'armement', 'centrerecherche'];
    const { at, ai } = game(9, base);
    expect(trains(ai.think(), 'grandetaniere')).toEqual([expect.objectContaining({ ids: [at.centresocles.id] })]);
    const near = game(9, base, 4000, 250);
    const cmds = near.ai.think();
    const there = (DEFS.centresocles as BuildingDef).researches!;
    expect(cmds.filter((c) => c.kind === 'train' && there.includes(c.type))).toEqual([]);
    const grown = game(9, ['supreme', 'grandetaniere', 'armement', 'centrerecherche']);
    const then = grown.ai.think();
    expect(trains(then, 'grandetaniere')).toHaveLength(0);
    expect(then.filter((c) => c.kind === 'build' && c.type === 'centresocles')).toHaveLength(0);
  });

  it('the Tanière lost, the Grand Nid still comes, and a Tanière again', () => {
    const { w, at, ai } = game(14, ['supreme', 'nid', 'armement', 'centrerecherche']);
    const cmds: Command[] = [];
    for (let i = 0; i < ticks(20); i++) {
      const now = ai.think();
      cmds.push(...now);
      w.step(now);
    }
    expect(trains(cmds, 'grandnid')).toEqual([expect.objectContaining({ ids: [at.nid.id] })]);
    expect(cmds.some((c) => c.kind === 'build' && c.type === 'centresocles')).toBe(true);
  });

  it('the easy AI, which researches nothing, grows none of the buildings that only bring researches', () => {
    const cmds = game(20, ['supreme', 'centresocles', 'nid', 'armement', 'centrerecherche'], 4000, 4000, 'easy').ai.think();
    for (const t of ['grandetaniere', 'grandnid', 'armementplus']) expect(trains(cmds, t), t).toHaveLength(0);
  });

  it('Attaques rayonnantes or physiques first, by the weapons its socles carry; the Pods fortifiés ahead with two Tourelles', () => {
    const first = (kit: string, towers = 0) => {
      const { w, home, s, ai } = game(9, ['centresocles', 'armement', 'centrerecherche']);
      for (let i = 0; i < 4; i++) w.spawn('hexapode', 0, home.x + s * 6 * FP, home.y - (6 + 2 * i) * FP).kit = kit;
      for (let i = 0; i < towers; i++) w.spawn('tourelle', 0, home.x + s * (12 + 4 * i) * FP, home.y - 8 * FP);
      // The armour before them in the list had already.
      w.players[0].upgrades.zblindage = w.players[0].upgrades.zblindageair = 3;
      const hosted = (DEFS.centrerecherche as BuildingDef).researches!;
      return ai.think().flatMap((c) => (c.kind === 'train' && hosted.includes(c.type) ? [c.type] : []));
    };
    expect(first('laserlourd')).toEqual(['zrayon1']);
    expect(first('roquettes')).toEqual(['zdist1']);
    expect(first('roquettes', 2)).toEqual(['titane']);
  });

  it('a flying socle may take the Lance-flammes, not against flyers', () => {
    const { w, ai } = game(12, []);
    w.players[0].upgrades.lanceflammes = 1;
    const a = ai as unknown as { weaponFor: (d: UnitDef, energy: number) => string | undefined; enemyAir: number };
    expect(a.weaponFor(DEFS.mastodonte as UnitDef, 200)).toBe('flammes');
    a.enemyAir = 3;
    expect(a.weaponFor(DEFS.mastodonte as UnitDef, 200)).toBeUndefined();
  });

  it('with room in the supply, the Octopode and the Mastodonte come once researched', () => {
    for (const t of ['octopode', 'mastodonte']) {
      const { w, ai } = game(20, ['supreme', 'plateforme', 'podsup']);
      Object.assign(w.players[0].upgrades, { rquadripode: 1, rhexapode: 1, [`r${t}`]: 1 });
      const cmds: Command[] = [];
      for (let i = 0; i < ticks(5); i++) {
        const now = ai.think();
        cmds.push(...now);
        w.step(now);
      }
      expect(trains(cmds, t).length, t).toBeGreaterThan(0);
    }
  });

  it('an empty Barge at home evolves', () => {
    const { w, home, s, ai } = game(20, ['supreme']);
    w.players[0].upgrades.rbarge = 2;
    const barge = w.spawn('barge', 0, home.x + s * 8 * FP, home.y);
    expect(ai.think()).toContainEqual(expect.objectContaining({ kind: 'evolve', ids: [barge.id] }));
  });

  it('under a raid, no step of the tree is paid for but the Intelligence suprême', () => {
    const asked = (raided: boolean, types: string[]) => {
      const { ai } = game(20, types);
      (ai as unknown as { homeThreat: boolean }).homeThreat = raided;
      return new Set(ai.think().flatMap((c) => ((c.kind === 'train' || c.kind === 'build') && STEPS.slice(3).includes(c.type) && c.type !== 'podsup' ? [c.type] : [])));
    };
    const all = ['supreme', 'centresocles', 'armement', 'centrerecherche'];
    expect([...asked(false, all)]).toContain('grandetaniere');
    expect([...asked(true, all)]).toEqual([]);
    expect([...asked(true, all.slice(1))]).toEqual(['supreme']);
  });

  it('the main base full (thermes), a centre goes round another base, on its creep; the other camps’ buildings do not', () => {
    const built = (faction: 'z' | 'humains', types: string[], type: string) => {
      const w = createMatch([faction, 'humains'], undefined, 'thermes');
      w.tick = ticks(12 * 60);
      w.players[0].minerals = w.players[0].energy = 4000;
      const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === FACTIONS[faction].hq)!;
      const s = home.x < (w.grid.width * FP) / 2 ? 1 : -1;
      types.forEach((t, i) => w.spawn(t, 0, home.x + s * (5 + 4 * i) * FP, home.y + 6 * FP));
      const gap = (q: number[]) => dist((q[0] + 2) * FP, (q[1] + 2) * FP, home.x, home.y);
      const [tx, ty] = w.map.sites!.map((q) => q.hq).filter((q) => gap(q) > 8 * FP).sort((m, n) => gap(m) - gap(n))[0];
      const other = w.spawn(FACTIONS[faction].hq, 0, (tx + 2) * FP, (ty + 2) * FP);
      const ai = new AI(w, 0);
      const a = ai as unknown as { spot: (t: string, h: Entity, ...r: unknown[]) => [number, number] | null };
      const usual = a.spot.bind(ai);
      a.spot = (t, h, ...r) => (h.id === home.id ? null : usual(t, h, ...r));
      const cmds: Command[] = [];
      for (let i = 0; i < ticks(20); i++) {
        const now = ai.think();
        cmds.push(...now);
        w.step(now);
      }
      return cmds.flatMap((c) => (c.kind === 'build' && c.type === type ? [dist(c.tx * FP, c.ty * FP, other.x, other.y) < 20 * FP] : []));
    };
    expect(built('z', ['pod', 'plateforme', 'plateforme', 'assimilateur', 'centresocles', 'armement'], 'centrerecherche')).toContain(true);
    expect(built('humains', ['grenier', 'caserne', 'caserne', 'mine'], 'forge')).toEqual([]);
  });

  it('no site for the Nid: its price is kept no more, the next step goes on', () => {
    const { ai } = game(14, ['supreme', 'grandetaniere', 'armement', 'centrerecherche'], 1000, 400);
    const a = ai as unknown as { spot: (t: string, ...r: unknown[]) => unknown; budget: (ctx: unknown) => { zTech?: string; reserve: number } };
    const [spot, budget] = [a.spot.bind(ai), a.budget.bind(ai)];
    const kept: (string | undefined)[] = [];
    a.budget = (ctx) => {
      const b = budget(ctx);
      kept.push(b.zTech);
      return b;
    };
    ai.think();
    a.spot = (t, ...r) => (t === 'nid' ? null : spot(t, ...r));
    ai.think();
    expect(kept).toEqual(['nid', undefined]);
  });

  it('the Barge evolves only at rest by the rally point, not as it lights a cliff', () => {
    const evolves = (dx: number, order = false, spotter = false) => {
      const { w, ai } = game(20, ['supreme']);
      w.players[0].upgrades.rbarge = 2;
      const a = ai as unknown as { rallyPoint: (h: Entity) => { x: number; y: number }; spotter?: number };
      const rally = a.rallyPoint([...w.entities.values()].find((e) => e.owner === 0 && e.type === 'supreme')!);
      const barge = w.spawn('barge', 0, rally.x + dx * FP * (rally.x < (w.grid.width * FP) / 2 ? 1 : -1), rally.y);
      if (order) barge.order = { kind: 'move', x: rally.x, y: rally.y } as Entity['order'];
      if (spotter) a.spotter = barge.id;
      return ai.think().some((c) => c.kind === 'evolve' && c.ids.includes(barge.id));
    };
    expect([evolves(0), evolves(25), evolves(0, true), evolves(0, false, true)]).toEqual([true, false, false, false]);
  });

  it('the Centre A grows into the Centre A+ rather than take one more research; no building asked for both at once', () => {
    const { at, ai } = game(20, ['supreme', 'grandetaniere', 'grandnid', 'armement', 'centrerecherche']);
    const cmds = ai.think();
    expect(cmds.filter((c) => c.kind === 'train' && c.ids.includes(at.armement.id)).map((c) => (c as { type: string }).type)).toEqual(['armementplus']);
    // Its price not there: a research, and only that.
    const poor = game(20, ['supreme', 'grandetaniere', 'grandnid', 'armement', 'centrerecherche'], 500, 4000);
    const then = poor.ai.think().filter((c) => c.kind === 'train' && c.ids.includes(poor.at.armement.id));
    expect(then).toHaveLength(1);
    expect(trains(then, 'armementplus')).toHaveLength(0);
  });

  it('a socle the map forbids, or its research, is not aimed at: nothing is kept for its buildings', () => {
    for (const forbid of [[], ['octopode'], ['roctopode']]) {
      const { w, ai } = game(9, ['supreme', 'centresocles', 'armement', 'centrerecherche']);
      w.players[0].forbid = forbid;
      expect((ai as unknown as { aims: (t: string) => boolean }).aims('octopode'), forbid.join()).toBe(!forbid.length);
    }
  });
});
