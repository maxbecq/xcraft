import { describe, expect, it } from 'vitest';
import BALANCE from '../balance.json';
import { type BuildingDef, DEFS, type UpgradeDef } from '../data';
import { FP, ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Command, Entity, World } from '../sim/world';
import { AI } from './ai';

// The Humains' AI under Adrien's mail of 29/12 (« XCRAFT MaJ Humains ») and his answers of 30/12.
const thinkTick = (min: number) => ticks(min * 60) - (ticks(min * 60) % 10);
const game = (minute: number, minerals = 4000, energy = 4000) => {
  const w = createMatch(['humains', 'isdaris']);
  w.tick = thinkTick(minute);
  Object.assign(w.players[0], { minerals, energy });
  const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'conseil')!;
  return { w, home };
};
const trains = (cmds: Command[], type: string) => cmds.filter((c) => c.kind === 'train' && c.type === type);
/** A building of ours, finished, `dx` tiles east of `e` (the map's middle side: the test maps' bases sit at the edges). */
const by = (w: World, type: string, e: Entity, dx: number, dy = 0) => w.spawn(type, 0, e.x + dx * FP, e.y + dy * FP);
const side = (home: Entity, w: World) => (home.x < (w.grid.width * FP) / 2 ? 1 : -1);

describe('the Humains’ AI, Adrien 29/12', () => {
  it('no Armes chimiques in its researches', () => {
    expect(BALANCE.ai.research.humains).not.toContain('armeschimiques');
    expect(Object.values(DEFS).some((d) => d.kind === 'building' && (d as BuildingDef).researches?.includes('armeschimiques'))).toBe(false);
  });

  it('grows its Métallurgie into the Hauts Fourneaux once the Grand Conseil stands, once, and builds no other Métallurgie', () => {
    const { w, home } = game(14);
    const s = side(home, w);
    w.retype(home, 'grandconseil');
    const forge = by(w, 'metallurgie', home, 8 * s);
    by(w, 'forge', home, 8 * s, 8);
    const first = new AI(w, 0).think();
    expect(trains(first, 'hautsfourneaux')).toEqual([expect.objectContaining({ ids: [forge.id] })]);
    w.retype(forge, 'hautsfourneaux');
    const then = new AI(w, 0).think();
    expect(trains(then, 'hautsfourneaux')).toHaveLength(0);
    expect(then.filter((c) => c.kind === 'build' && c.type === 'metallurgie')).toHaveLength(0);
  });

  it('several Grands Conseils: the first after minute 12, another after minute 16, one at a time; two for the normal AI, three for the hard one', () => {
    const asked = (minute: number, grown: number, level?: 'easy' | 'hard') => {
      const { w, home } = game(minute);
      const s = side(home, w);
      by(w, 'caserne', home, 8 * s, 8);
      by(w, 'forge', home, 8 * s, -8);
      const all = [home, by(w, 'conseil', home, 30 * s), by(w, 'conseil', home, 30 * s, 30), by(w, 'conseil', home, 0, 30)];
      all.slice(0, grown).forEach((c) => w.retype(c, 'grandconseil'));
      return trains(new AI(w, 0, undefined, level).think(), 'grandconseil').length;
    };
    expect(asked(11, 0)).toBe(0);
    expect(asked(13, 0)).toBe(1);
    expect(asked(15, 1)).toBe(0);
    expect(asked(17, 1)).toBe(1);
    expect(asked(17, 2)).toBe(0);
    expect(asked(17, 2, 'hard')).toBe(1);
    expect(asked(17, 3, 'hard')).toBe(0);
    expect(asked(17, 1, 'easy')).toBe(0);
  });

  it('the Observatoire is each Tour’s own: the scan comes from a Tour that has it, not from the first Tour', () => {
    const { w } = game(1, 500, 200);
    const ai = new AI(w, 0);
    const serf = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'serf')!;
    w.spawn('tour', 0, serf.x + 20 * FP, serf.y + 14 * FP);
    const fitted = w.spawn('tour', 0, serf.x + 20 * FP, serf.y + 20 * FP);
    fitted.exts.push('observation');
    const sin = w.spawn('assassin', 1, serf.x + FP, serf.y);
    while (w.tick % 10 !== 0 || w.tick < 4) w.step([]);
    serf.lastHit = w.tick;
    serf.lastAttacker = sin.id;
    expect(ai.think().filter((c) => c.kind === 'ability')).toEqual([expect.objectContaining({ ids: [fitted.id], x: serf.x, y: serf.y })]);
  });

  it('buys the Lunettes alchimistiques at the Forge', () => {
    const { w, home } = game(20);
    const forge = by(w, 'forge', home, 8 * side(home, w));
    for (const r of (DEFS.forge as BuildingDef).researches!) if (r !== 'lunettes') w.players[0].upgrades[(DEFS[r] as UpgradeDef).line ?? r] = 9;
    expect(trains(new AI(w, 0).think(), 'lunettes')).toEqual([expect.objectContaining({ ids: [forge.id] })]);
  });

  it('the Réservoir: its Acide not cast over itself; off a target its own side stands round, onto one clear of them', () => {
    const { w, home } = game(20, 0, 0);
    const s = side(home, w);
    const ai = new AI(w, 0);
    w.players[0].upgrades.acide = 1;
    const [x, y] = [home.x + 40 * s * FP, home.y];
    const cuve = Object.assign(w.spawn('cuve', 0, x, y), { mana: 200 * FP, cooldown: ticks(900) });
    const crowd = Object.assign(w.spawn('nain', 1, x + 5 * s * FP, y), { hp: 9000, maxHp: 9000, held: ticks(900) });
    const clear = Object.assign(w.spawn('nain', 1, x + 4 * s * FP, y + 5 * FP), { hp: 9000, maxHp: 9000, held: ticks(900) });
    const own = Object.assign(w.spawn('legionnaire', 0, crowd.x - s * FP, y), { held: ticks(900) });
    expect(own.owner).toBe(0);
    w.step([{ player: 0, kind: 'attack', ids: [cuve.id], x: crowd.x, y: crowd.y, target: crowd.id }]);
    while (w.tick % 10 !== 0) w.step([]);
    expect(ai.think()).toContainEqual(expect.objectContaining({ kind: 'attack', ids: [cuve.id], target: clear.id }));
    // Its acid going on: no second cast.
    const trone = Object.assign(w.spawn('trone', 1, x + 4 * s * FP, y - 6 * FP), { hp: 90000, maxHp: 90000 });
    while (w.tick % 10 !== 0 || !ai.think().some((c) => c.kind === 'ability' && c.name === 'acidedissolvant')) w.step([]);
    w.step([{ player: 0, kind: 'ability', ids: [cuve.id], name: 'acidedissolvant', x: trone.x, y: trone.y }]);
    expect(cuve.acid).toBe(trone.id);
    while (w.tick % 10 !== 0) w.step([]);
    expect(ai.think().filter((c) => c.kind === 'ability' && c.name === 'acidedissolvant')).toHaveLength(0);
  });

  it('the Conseil Itinérant: late, from a Grand Conseil away from home, with two of them and a Conseil’s price to spare; never the easy AI', () => {
    const asked = (minute: number, minerals: number, level?: 'easy', far = true) => {
      const { w, home } = game(minute, minerals);
      const s = side(home, w);
      w.retype(home, 'grandconseil');
      const other = by(w, 'grandconseil', home, (far ? 30 : 6) * s);
      expect(Math.hypot(other.x - home.x, other.y - home.y) > 10 * FP).toBe(far);
      by(w, 'grandealchimisterie', home, 8 * s, 8);
      const got = trains(new AI(w, 0, undefined, level).think(), 'conseilitinerant');
      expect(got.every((c) => c.ids[0] === other.id)).toBe(true);
      return got.length;
    };
    expect(asked(20, 4000)).toBe(1);
    expect(asked(17, 4000)).toBe(0);
    expect(asked(20, 1500)).toBe(0);
    expect(asked(20, 4000, 'easy')).toBe(0);
    expect(asked(20, 4000, undefined, false)).toBe(0);
  });

  it('its Conseil Itinérant waits at the rally point, counts among its Grands Conseils, and its home is not taken for lost', () => {
    const { w, home } = game(20);
    const s = side(home, w);
    w.retype(home, 'grandconseil');
    by(w, 'grandealchimisterie', home, 8 * s, 8);
    const g = w.spawn('conseilitinerant', 0, home.x + 45 * s * FP, home.y);
    const cmds = new AI(w, 0).think();
    expect(cmds).toContainEqual(expect.objectContaining({ kind: 'move', ids: [g.id] }));
    expect(trains(cmds, 'conseilitinerant')).toHaveLength(0);
    expect(cmds.filter((c) => c.kind === 'build' && c.type === 'conseil' && Math.hypot(c.tx * FP - home.x, c.ty * FP - home.y) < 10 * FP)).toHaveLength(0);
    by(w, 'conseil', home, 30 * s, 30);
    // Two with it: the normal AI grows no third.
    expect(trains(new AI(w, 0).think(), 'grandconseil')).toHaveLength(0);
  });
});
