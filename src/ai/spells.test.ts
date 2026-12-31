import { describe, expect, it } from 'vitest';
import type { BuildingDef, Faction } from '../data';
import { MAPS } from '../maps';
import { FP, ticks, toFp } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Command, Entity, World } from '../sim/world';
import { AI } from './ai';

// One scenario per spell the AI-against-AI games never showed: research done, caster ready, target there. Each
// test fails if the AI would never give the order (a condition that can never hold).

/** A match with the players' starting units gone (their buildings stay), the AI for player 0. */
function arena(factions: [Faction, Faction]): { w: World; ai: AI; at: (type: string, owner: number, dx: number, dy: number) => Entity } {
  const w = createMatch(factions, undefined, { ...MAPS['origine-remastered'], rocks: undefined }); // no big stone in the scenes
  for (const e of [...w.entities.values()]) if (e.owner >= 0 && e.def.kind === 'unit') w.entities.delete(e.id);
  for (const p of w.players) [p.minerals, p.energy] = [0, 0];
  const [cx, cy] = [(w.map.width * FP) / 2, (w.map.height * FP) / 2];
  // Casters full of their own energy (fiches 2010): the scenes test the AI's choices, not the energy.
  const at = (type: string, owner: number, dx: number, dy: number) => Object.assign(w.spawn(type, owner, cx + dx * FP, cy + dy * FP), { mana: 1 << 30 });
  return { w, ai: new AI(w, 0), at };
}

/** The AI's orders over a few seconds, the world stepping with them. */
function orders(w: World, ai: AI, seconds = 3, also: () => Command[] = () => []): Command[] {
  const out: Command[] = [];
  const end = w.tick + ticks(seconds);
  while (w.tick < end) {
    const cmds = ai.think();
    out.push(...cmds);
    w.step([...cmds, ...also()]);
  }
  return out;
}

const cast = (cmds: Command[], name: string) => cmds.some((c) => c.kind === 'ability' && c.name === name);

/** Enemy units standing still, not fighting back (held), so the scene holds. */
const crowd = (at: (type: string, owner: number, dx: number, dy: number) => Entity, type: string, n: number, dx: number, dy: number) =>
  Array.from({ length: n }, (_, i) => {
    const e = at(type, 1, dx + (i % 3) * 0.8, dy + Math.floor(i / 3) * 0.8);
    e.held = ticks(60);
    return e;
  });

describe('AI spells, each in a scene made for it', () => {
  it('casts Silence des ions on three enemies with energy pools or one with at least 50 energy', () => {
    const scene = (amounts: number[]) => {
      const { w, ai, at } = arena(['isdaris', 'humains']);
      w.players[0].upgrades.silence = 1;
      const druide = at('druide', 0, 0, 0);
      const casters = crowd(at, 'soigneur', amounts.length, 4, 0);
      crowd(at, 'auxiliaire', 3, 5, 1);
      for (let tick = 0; tick < 4; tick++) w.step([]);
      casters.forEach((unit, i) => { unit.mana = toFp(amounts[i]); });
      return ai['tactics']([druide]);
    };
    expect(cast(scene([49, 49]), 'silence')).toBe(false);
    expect(cast(scene([49, 49, 49]), 'silence')).toBe(true);
    expect(cast(scene([50]), 'silence')).toBe(true);
  });

  it('counts enemy Doubles for the Silence des ions until a detector shows them (point 363)', () => {
    const scene = (detect: boolean) => {
      const { w, ai, at } = arena(['isdaris', 'humains']);
      w.players[0].upgrades.silence = 1;
      const druide = at('druide', 0, 0, 0);
      const casters = crowd(at, 'soigneur', 3, 4, 0);
      for (let tick = 0; tick < 4; tick++) w.step([]);
      for (const e of casters) Object.assign(e, { mana: toFp(49), illusion: true });
      if (detect) for (const e of casters) w.detected[0].add(e.id);
      return ai['tactics']([druide]);
    };
    expect(cast(scene(false), 'silence')).toBe(true);
    expect(cast(scene(true), 'silence')).toBe(false);
  });

  it('counts only newly silenced casters for a partially overlapping Silence des ions', () => {
    const { w, ai, at } = arena(['isdaris', 'humains']);
    w.players[0].upgrades.silence = 1;
    const druide = at('druide', 0, 0, 0);
    const casters = crowd(at, 'soigneur', 3, 4, 0);
    const edge = crowd(at, 'auxiliaire', 1, 6, 0)[0];
    for (let tick = 0; tick < 4; tick++) w.step([]);
    for (const e of casters) e.mana = toFp(49);
    w.silences.push({ x: edge.x - toFp(1.2), y: edge.y + toFp(5.9), r: 6 * FP, until: w.tick + ticks(10) });
    expect(casters.every((e) => w.silenced(e.x, e.y))).toBe(true);
    expect(w.silenced(edge.x, edge.y)).toBe(false);
    expect(cast(ai['tactics']([druide]), 'silence')).toBe(false);

    const fresh = at('soigneur', 1, 6, -1);
    fresh.mana = toFp(50);
    fresh.held = ticks(60);
    for (let tick = 0; tick < 4; tick++) w.step([]);
    expect(w.silenced(fresh.x, fresh.y)).toBe(false);
    expect(cast(ai['tactics']([druide]), 'silence')).toBe(true);
  });

  it.each(['clear', 'wall', 'expiring wall'])('checks group teleport arrivals for Silence (%s)', (terrain) => {
    const { w, ai, at } = arena(['isdaris', 'humains']);
    const home = ai['homeOf']()!;
    const caster = at('voyageur', 0, 0, 0);
    caster.autoOff = true;
    const wounded = [-1, 0, 1].map((dy) => Object.assign(at('archer', 0, -1, dy), { hp: 1, shield: 0 }));
    const scouts = crowd(at, 'auxiliaire', 1, 2, 0);
    for (const unit of [...wounded, ...scouts]) unit.held = ticks(10);
    caster.mana = toFp(150);
    w.step([]);

    // The landing tile walled, and the Silence where the wall sends the group: free only once the wall is gone.
    const landingY = home.y + ((home.def as BuildingDef).size / 2 + 1) * FP;
    const wall = terrain !== 'clear';
    if (wall) {
      const tile = Math.floor(landingY / FP) * w.grid.width + Math.floor(home.x / FP);
      w.grid.blocked[tile]++;
      w.grid.changes++;
      w.walls.push({ owner: 1, tiles: [tile], left: terrain === 'wall' ? ticks(10) : 1 });
    }
    const [x, y] = wall ? w.placement(wounded[0], home.x, landingY) : [home.x, home.y];
    w.silences.push({ x, y, r: FP / 8, until: w.tick + ticks(10) });
    const allowed = terrain !== 'wall';

    // The AI plans before the step, as in a game: a wall that step ends first must not make it give up.
    const blocked = [...w.grid.blocked];
    const cmds = ai['tactics']([caster, ...wounded]);
    expect([...w.grid.blocked]).toEqual(blocked);
    expect(cast(cmds, 'teleportgroupe')).toBe(allowed);
    w.step(cmds);
    expect(w.casts.some((c) => c.kind === 'teleportgroupe')).toBe(allowed);
  });

  it('Odin\'s Foudre goes where it holds the most: soldiers, not a bigger group of gods', () => {
    const { w, ai, at } = arena(['dieux', 'dieux']);
    const odin = at('odin', 0, 0, 0);
    // Three gods one side, two soldiers the other, both in reach.
    for (const [type, dy] of [['athena', -0.5], ['isis', 0], ['osiris', 0.5]] as const) at(type, 1, 3, -3 + dy).held = ticks(60);
    const soldiers = [0, 0.5].map((dy) => Object.assign(at('minotaure', 1, 3, 3 + dy), { held: ticks(60) }));
    w.step([]);
    const cmd = ai['tactics']([odin]).find((c) => c.kind === 'ability' && c.name === 'foudre') as { x: number; y: number } | undefined;
    expect(soldiers.map((s) => [s.x, s.y])).toContainEqual([cmd?.x, cmd?.y]);
  });

  it('no Cocktail from a Scarabée at a crowd just out of its reach (no order refused over and over)', () => {
    const { w, ai, at } = arena(['humains', 'humains']);
    w.players[0].upgrades.cocktail = 1;
    const scar = at('scarabee', 0, 0, 0);
    const a = at('alchimiste', 0, 0, 2);
    a.inside = scar.id;
    // From a Scarabée the Cocktail reaches 8 tiles plus its radius (0.8): three foes 8.9 off, within the old tile of
    // margin but out of the command's reach.
    for (const dy of [-0.5, 0, 0.5]) at('auxiliaire', 1, 8.9, dy).held = ticks(60);
    expect(orders(w, ai).some((c) => c.kind === 'ability' && c.name === 'explosiftoxique')).toBe(false);
  });

  it('Cocktail from an Alchimiste inside a Fortin (notice)', () => {
    const { w, ai, at } = arena(['humains', 'humains']);
    w.players[0].upgrades.cocktail = 1;
    const fort = at('fortin', 0, 0, 0);
    const a = at('alchimiste', 0, 0, 2);
    a.inside = fort.id;
    crowd(at, 'auxiliaire', 4, 5, 0);
    const cmds = orders(w, ai);
    expect(cmds.some((c) => c.kind === 'ability' && c.name === 'explosiftoxique' && c.ids.includes(a.id))).toBe(true);
  });

  it('Charge de napalm on an enemy vehicle', () => {
    const { w, ai, at } = arena(['humains', 'humains']);
    w.players[0].upgrades.chargenapalm = 1;
    at('phalangiste', 0, 0, 0);
    crowd(at, 'pegase', 1, 4, 0);
    expect(cast(orders(w, ai), 'napalm')).toBe(true);
  });

  it('Acide dissolvant on an enemy building', () => {
    const { w, ai, at } = arena(['humains', 'humains']);
    w.players[0].upgrades.acide = 1;
    at('cuve', 0, 0, 0);
    at('grenier', 1, 4, 0);
    crowd(at, 'auxiliaire', 1, 8, 6);
    expect(cast(orders(w, ai), 'acidedissolvant')).toBe(true);
  });

  it('Explosion suicidaire in the thick of the enemy', () => {
    const { w, ai, at } = arena(['humains', 'humains']);
    // Its gun kept quiet: its shot over a radius of 2 (Adrien 29/12) would thin the crowd before the AI's turn.
    at('cuve', 0, 0, 0).cooldown = ticks(60);
    crowd(at, 'auxiliaire', 6, 0.8, -0.8);
    expect(cast(orders(w, ai), 'explosioncuve')).toBe(true);
  });

  it('Gaz euphorisants on our soldiers in a fight', () => {
    const { w, ai, at } = arena(['humains', 'humains']);
    at('cuve', 0, -2, 0);
    const ours = [0, 1, 2, 3, 4].map((i) => at('legionnaire', 0, 0, i * 0.6 - 1.2));
    const foes = crowd(at, 'auxiliaire', 5, 3, -1);
    // Our légionnaires go for them: they are then engaged.
    const go = (): Command[] => ours.filter((u) => u.hp > 0 && !u.order).map((u) => ({ player: 0, kind: 'attack', ids: [u.id], x: foes[0].x, y: foes[0].y, target: foes[0].id }));
    expect(cast(orders(w, ai, 4, go), 'gazeuphorisants')).toBe(true);
  });

  it('Festin on a corpse when hurt', () => {
    const { w, ai, at } = arena(['humains', 'humains']);
    w.players[0].upgrades.festin = 1;
    const allo = at('allosaure', 0, 0, 0);
    allo.hp = Math.floor(allo.maxHp / 2);
    crowd(at, 'auxiliaire', 1, 5, 0);
    w.corpses.push({ x: allo.x + FP, y: allo.y, tick: w.tick, owner: 1, type: 'auxiliaire' });
    expect(cast(orders(w, ai, 2), 'festin')).toBe(true);
  });

  it('Canon orbital on a crowd an Espion of ours watches', () => {
    const { w, ai, at } = arena(['isdaris', 'humains']);
    w.players[0].energy = 1000;
    at('trone', 0, -20, -20).exts.push('relais');
    at('espion', 0, 0, 0);
    crowd(at, 'auxiliaire', 6, 3, 0);
    expect(cast(orders(w, ai), 'canonorbital')).toBe(true);
  });

  it('Porte de déphasage on a group losing far from home, then the group home', () => {
    const { w, ai, at } = arena(['isdaris', 'humains']);
    w.players[0].energy = 1000;
    at('trone', 0, -20, -20).exts.push('porte');
    const group = [0, 1, 2, 3].map((i) => at('archer', 0, i * 0.7, 0));
    group.forEach((u) => ([u.hp, u.shield] = [20, 0]));
    crowd(at, 'legionnaire', 9, 2, 2);
    (ai as unknown as { wave: Set<number> }).wave = new Set(group.map((u) => u.id));
    // The Obélisque's Rappel, which comes first, recharging.
    for (const b of w.entities.values()) if (b.owner === 0 && b.type === 'obelisque') b.abilityCd = ticks(60);
    const cmds = orders(w, ai, 4);
    expect(cast(cmds, 'portedephasage')).toBe(true);
    expect(cast(cmds, 'transfertgroupe')).toBe(true);
  });

  /** A Z socle with the Accumulateur. */
  const accumulateur = (at: (type: string, owner: number, dx: number, dy: number) => Entity) => {
    // An Octopode T2: level 5, energy enough to show every spell (Adrien 27/12).
    const s = at('octopode', 0, 0, 0);
    s.kit = 'accumulateur';
    s.tier = 2;
    return s;
  };

  it('Gel électronique on an enemy building that shoots', () => {
    const { w, ai, at } = arena(['z', 'humains']);
    accumulateur(at);
    at('tour', 1, 4, 0);
    crowd(at, 'auxiliaire', 1, 8, 6);
    expect(cast(orders(w, ai), 'gel')).toBe(true);
  });

  it('Cône de protection with five of ours under fire', () => {
    const { w, ai, at } = arena(['z', 'humains']);
    accumulateur(at);
    const ours = [1, 2, 3, 4, 5].map((i) => at('dronecombat', 0, (i % 3) * 0.7 - 0.7, Math.floor(i / 3) * 0.7 + 0.7));
    crowd(at, 'auxiliaire', 3, 5, 0);
    const hit = () => {
      for (const u of ours) u.lastHit = w.tick;
      return [];
    };
    expect(cast(orders(w, ai, 3, hit), 'cone')).toBe(true);
  });

  it('Gravité alourdie on six enemies or more close by', () => {
    const { w, ai, at } = arena(['z', 'humains']);
    accumulateur(at);
    crowd(at, 'auxiliaire', 6, 3, 0);
    expect(cast(orders(w, ai), 'gravite')).toBe(true);
  });

  it('Hadès keeps the mana of his Voyage: no Rayon de la mort that would leave him without it', () => {
    const scene = (mana: number) => {
      const { w, ai, at } = arena(['dieux', 'humains']);
      const hades = at('hades', 0, 0, 0);
      hades.lvl = 3; // 200 mana at most: room for the Rayon (140) and the Voyage (40)
      hades.mana = toFp(mana);
      crowd(at, 'auxiliaire', 6, 3, 0);
      // Two seconds: 2 mana more at most.
      return cast(orders(w, ai, 2), 'rayonmort');
    };
    expect(scene(150)).toBe(false);
    expect(scene(190)).toBe(true);
  });

  it('Fusion of two Élémentaires waiting at home, late on', () => {
    const { w, ai, at } = arena(['dieux', 'humains']);
    while (w.tick < ticks(15 * 60)) w.tick++;
    // A side with income ahead (no worker and an empty bank: its last units leave on a last wave).
    w.players[0].minerals = 1000;
    at('esprit', 0, 8, 8);
    at('elementaire', 0, 0, 0);
    at('elementaire', 0, 1, 0);
    expect(cast(orders(w, ai), 'fusion')).toBe(true);
  });

  it('Concentration énergétique across the way of three enemy fighters on foot coming in melee', () => {
    const { w, ai, at } = arena(['isdaris', 'humains']);
    w.players[0].upgrades.laboratoire = 1;
    const druide = at('druide', 0, 0, 0);
    crowd(at, 'legionnaire', 3, 7, 0);
    const wall = orders(w, ai).find((c) => c.kind === 'ability' && c.name === 'concentration') as Extract<Command, { kind: 'ability' }> | undefined;
    expect(wall).toBeDefined();
    // Between them: east of the Druide, short of the légionnaires.
    expect(wall!.x!).toBeGreaterThan(druide.x);
    expect(wall!.x!).toBeLessThan(druide.x + 7 * FP);
  });
});

describe('AI, Z Centre K off its creep (QA 0.9.202 B1)', () => {
  it('asks it for no kit: the simulation would refuse each one', () => {
    const w = createMatch(['z', 'humains']);
    const p = w.players[0];
    p.minerals = p.energy = 5000;
    const k = w.spawn('centrek', 0, 60 * FP, 60 * FP);
    w.spawn('quadripode', 0, 62 * FP, 62 * FP);
    expect(w.onCreep(k)).toBe(false);
    const ai = new AI(w, 0);
    let asked = 0;
    while (w.tick < ticks(20)) {
      const c = ai.think();
      asked += c.filter((x) => x.kind === 'ability' && x.ids.includes(k.id)).length;
      w.step(c);
    }
    expect(asked).toBe(0);
  });
});
