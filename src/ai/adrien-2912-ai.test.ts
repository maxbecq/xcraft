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

  it('the Réservoir in a wave whose Acide goes on is left to it: no order that would end it (Adrien 31/12, Q156)', () => {
    const { w, home } = game(8, 0, 0);
    const s = side(home, w);
    const ai = new AI(w, 0);
    w.players[0].upgrades.acide = 1;
    const [x, y] = [home.x + 40 * s * FP, home.y];
    const cuve = Object.assign(w.spawn('cuve', 0, x, y), { mana: 200 * FP });
    const trone = Object.assign(w.spawn('trone', 1, x + 4 * s * FP, y - 6 * FP), { hp: 90000, maxHp: 90000, shield: 0, maxShield: 0 });
    Object.assign(w.spawn('nain', 1, x + 8 * s * FP, y), { frozen: ticks(900), held: ticks(900) });
    // Its escort, strong enough that the wave does not fall back.
    const escort = [-3, -1, 1, 3].map((dy) => Object.assign(w.spawn('legionnaire', 0, x + 3 * s * FP, y + dy * FP), { hp: 900, maxHp: 900, held: ticks(900) }));
    for (const u of [cuve, ...escort]) (ai as unknown as { wave: Set<number> }).wave.add(u.id);
    w.step([{ player: 0, kind: 'ability', ids: [cuve.id], name: 'acidedissolvant', x: trone.x, y: trone.y }]);
    cuve.abilityCd = ticks(60); // its other spells at rest
    for (let t = 0; t < ticks(5); t++) {
      const cmds = ai.think();
      expect(cmds.filter((c) => c.ids.includes(cuve.id))).toEqual([]);
      w.step(cmds);
    }
    expect([cuve.acid, trone.hp]).toEqual([trone.id, 90000 - 3 * 150]);
  });

  /** A Réservoir of a wave with its Acide on a Trône, its escort `lead` tiles ahead of it (behind: below 0), one Nain in sight. */
  const acidWave = (lead: number, mana = 200) => {
    const { w, home } = game(8, 0, 0);
    const s = side(home, w);
    const ai = new AI(w, 0);
    w.players[0].upgrades.acide = 1;
    const [x, y] = [home.x + 40 * s * FP, home.y];
    const cuve = Object.assign(w.spawn('cuve', 0, x, y), { mana: mana * FP });
    const trone = Object.assign(w.spawn('trone', 1, x + 4 * s * FP, y - 6 * FP), { hp: 900, shield: 0, maxShield: 0 });
    const nain = Object.assign(w.spawn('nain', 1, x + (lead + 5) * s * FP, y), { frozen: ticks(900), held: ticks(900) });
    const escort = [-3, -1, 1, 3].map((dy) => Object.assign(w.spawn('legionnaire', 0, x + lead * s * FP, y + dy * FP), { hp: 5000, maxHp: 5000, frozen: ticks(900) }));
    for (const u of [cuve, ...escort]) (ai as unknown as { wave: Set<number> }).wave.add(u.id);
    w.step([{ player: 0, kind: 'ability', ids: [cuve.id], name: 'acidedissolvant', x: trone.x, y: trone.y }]);
    expect(cuve.acid).toBe(trone.id);
    while (w.tick % 10 !== 0) w.step([]);
    /** The orders the AI gives the Réservoir now. */
    const given = () => ai.think().filter((c) => c.ids.includes(cuve.id));
    return { w, s, ai, cuve, trone, nain, escort, given };
  };

  it('the Réservoir casts no Gaz euphorisants while its Acide goes on (756)', () => {
    const { cuve, nain, escort, given } = acidWave(1);
    for (const u of escort) u.order = { kind: 'attack', target: nain.id, auto: false, lx: nain.x, ly: nain.y };
    cuve.abilityCd = 0;
    expect(given()).toEqual([]);
    // Its acid over: the Gaz goes to the four in the fight.
    cuve.acid = 0;
    expect(given()).toContainEqual(expect.objectContaining({ kind: 'ability', name: 'gazeuphorisants' }));
  });

  it('the Réservoir ahead of its wave is not called back while its Acide goes on, but when it may die (756)', () => {
    const { w, cuve, given } = acidWave(-4);
    cuve.abilityCd = ticks(60);
    expect(given()).toEqual([]);
    // Badly hurt a while ago: it stays on. Under fire: back behind the front.
    cuve.hp = Math.floor(cuve.maxHp / 3);
    cuve.lastHit = w.tick - ticks(5);
    expect(given()).toEqual([]);
    cuve.lastHit = w.tick;
    expect(given()).toContainEqual(expect.objectContaining({ kind: 'attack' }));
    cuve.hp = cuve.maxHp;
    cuve.acid = 0;
    expect(given()).toContainEqual(expect.objectContaining({ kind: 'attack' }));
  });

  it('the Réservoir falls back with a wave outmatched, its Acide on or not (756)', () => {
    const { cuve, nain, escort, given } = acidWave(1);
    cuve.abilityCd = ticks(60);
    for (const u of escort) u.hp = 100;
    Object.assign(nain, { hp: 90000, maxHp: 90000 });
    expect(given()).toEqual([expect.objectContaining({ kind: 'smart' })]);
  });

  it('the Réservoir leaves its Acide for a zone that would kill it, not for a puddle nor a Tempête de sable (756)', () => {
    const { w, cuve, given } = acidWave(1);
    cuve.abilityCd = ticks(60);
    const at = { owner: 1, x: cuve.x, y: cuve.y };
    w.clouds.push({ ...at, r: 2 * FP, damage: 3, hits: 3, next: w.tick + 1, ground: true });
    expect(given()).toEqual([]);
    w.clouds.length = 0;
    w.storms.push({ ...at, r: 4 * FP, until: w.tick + ticks(15) });
    expect(given()).toEqual([]);
    w.storms.length = 0;
    w.strikes.push({ ...at, left: ticks(5) });
    expect(given()).toEqual([expect.objectContaining({ kind: 'move' })]);
    w.strikes.length = 0;
    // The Tempête de Zeus takes half of its full hit points: 185.
    w.zeus.push({ ...at, r: 5 * FP, damage: 50, building: 50, at: w.tick + ticks(7) });
    expect(given()).toEqual([]);
    cuve.hp = 185;
    expect(given()).toEqual([expect.objectContaining({ kind: 'move' })]);
  });

  it('the Réservoir about to cast its Acide gets no other order in the same turn, and casts it (756)', () => {
    const { w, ai, cuve, trone } = acidWave(1);
    Object.assign(cuve, { acid: 0, abilityCd: 0, order: null, mana: 100 * FP, spellCd: {} });
    const cmds = ai.think();
    expect(cmds.filter((c) => c.ids.includes(cuve.id))).toEqual([expect.objectContaining({ kind: 'ability', name: 'acidedissolvant' })]);
    w.step(cmds);
    expect(cuve.acid).toBe(trone.id);
  });

  it('the Réservoir about to die blows up in the thick of the enemy, its Acide on, rather than wish for its Gaz (756)', () => {
    const { w, cuve, nain, escort, given } = acidWave(1);
    for (const u of escort) u.order = { kind: 'attack', target: nain.id, auto: false, lx: nain.x, ly: nain.y };
    for (let i = 0; i < 8; i++) Object.assign(w.spawn('nain', 1, cuve.x - 3 * FP, cuve.y + (i - 4) * FP), { frozen: ticks(900) });
    while (w.tick % 10 !== 0 || !w.sees(0, nain)) w.step([]);
    w.step([]);
    while (w.tick % 10 !== 0) w.step([]);
    Object.assign(cuve, { hp: 60, lastHit: w.tick, abilityCd: 0, mana: 180 * FP });
    expect(cuve.acid).toBeGreaterThan(0);
    expect(given()).toContainEqual(expect.objectContaining({ kind: 'ability', name: 'explosioncuve' }));
  });

  it('a raid at home calls the wave back, its Réservoir only once its Acide is over (756)', () => {
    const { w, ai, cuve, escort, given } = acidWave(1);
    cuve.abilityCd = ticks(60);
    const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'conseil')!;
    for (let i = 0; i < 12; i++) Object.assign(w.spawn('nain', 1, home.x + 5 * FP, home.y + (i - 6) * FP), { frozen: ticks(900) });
    w.step([]);
    while (w.tick % 10 !== 0) w.step([]);
    const wave = (ai as unknown as { wave: Set<number> }).wave;
    expect(given()).toEqual([]);
    expect([wave.has(cuve.id), escort.some((u) => wave.has(u.id))]).toEqual([false, false]);
    // The raid over before its acid: it still goes home.
    for (const e of w.entities.values()) if (e.type === 'nain' && e.x < home.x + 10 * FP) w.entities.delete(e.id);
    expect(given()).toEqual([]);
    cuve.acid = 0;
    expect(given()).toContainEqual(expect.objectContaining({ kind: 'move' }));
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

  it('its Conseil Itinérant waits at the rally point and counts among its Grands Conseils', () => {
    const scene = (level?: 'hard') => {
      const { w, home } = game(20);
      const s = side(home, w);
      w.retype(home, 'grandconseil');
      by(w, 'caserne', home, 8 * s, 8);
      by(w, 'forge', home, 8 * s, -8);
      by(w, 'conseil', home, 30 * s, 30);
      const g = w.spawn('conseilitinerant', 0, home.x + 45 * s * FP, home.y);
      return { g, cmds: new AI(w, 0, undefined, level).think() };
    };
    const { g, cmds } = scene();
    expect(cmds).toContainEqual(expect.objectContaining({ kind: 'move', ids: [g.id] }));
    // Two with it: the normal AI grows no third, the hard one does.
    expect(trains(cmds, 'grandconseil')).toHaveLength(0);
    expect(trains(scene('hard').cmds, 'grandconseil')).toHaveLength(1);
  });

  it('with its Conseil Itinérant and no Conseil left, it raises one again: its Serfs need where to bring their load', () => {
    const { w, home } = game(20);
    const g = w.spawn('conseilitinerant', 0, home.x, home.y - 12 * FP);
    by(w, 'caserne', home, 8 * side(home, w), 8);
    w.remove(home);
    const cmds = new AI(w, 0).think();
    expect(cmds).toContainEqual(expect.objectContaining({ kind: 'build', type: 'conseil' }));
    expect(trains(cmds, 'serf').some((c) => c.ids.includes(g.id))).toBe(false);
  });

  it('left with its Conseil Itinérant alone and a Serf’s price, it trains a Serf from it', () => {
    const { w } = game(20, 150, 0);
    for (const e of [...w.entities.values()]) if (e.owner === 0) w.remove(e);
    const g = w.spawn('conseilitinerant', 0, 40 * FP, 40 * FP);
    expect(new AI(w, 0).think()).toContainEqual(expect.objectContaining({ kind: 'train', ids: [g.id], type: 'serf' }));
    w.players[0].minerals = 50;
    expect(trains(new AI(w, 0).think(), 'serf')).toHaveLength(0);
  });

  it('an enemy left with its Conseil Itinérant alone is still a goal for the waves and the last stand', () => {
    const w = createMatch(['isdaris', 'humains']);
    for (const e of [...w.entities.values()]) if (e.owner === 1) w.remove(e);
    const g = w.spawn('conseilitinerant', 1, 80 * FP, 80 * FP);
    w.tick = thinkTick(20);
    const ai = new AI(w, 0);
    expect((ai as unknown as { enemyTarget(home: Entity): Entity | undefined }).enemyTarget([...w.entities.values()].find((e) => e.owner === 0 && e.type === 'obelisque')!)).toBe(g);
    for (const e of [...w.entities.values()]) if (e.owner === 0 && e.def.kind === 'building') w.remove(e);
    for (const e of [...w.entities.values()]) if (e.owner === 0 && e.type === 'moissonneur') w.remove(e);
    w.players[0].minerals = 0;
    const archer = w.spawn('archer', 0, 20 * FP, 20 * FP);
    expect(new AI(w, 0).think()).toEqual([expect.objectContaining({ kind: 'attack', ids: [archer.id], x: g.x, y: g.y })]);
  });

  it('the Observatoire on two Tours at most', () => {
    const asked = (fitted: number) => {
      const { w, home } = game(20);
      const s = side(home, w);
      by(w, 'forge', home, 8 * s, -8);
      const tours = [0, 1, 2].map((i) => by(w, 'tour', home, 10 * s, 6 * i));
      tours.slice(0, fitted).forEach((t) => t.exts.push('observation'));
      return trains(new AI(w, 0).think(), 'observation').length;
    };
    expect(asked(1)).toBe(1);
    expect(asked(2)).toBe(0);
  });
});
