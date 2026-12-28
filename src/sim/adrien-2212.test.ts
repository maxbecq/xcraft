import { describe, expect, it } from 'vitest';
import { ABILITIES, DEFS, spell, type UnitDef } from '../data';
import { FP, ticks } from './fixed';
import { noRegen } from './noregen';
import { createMatch } from './setup';
import { type Entity } from './world';

/** Adrien's answers of 21/12 to Q30-Q62 (on his mail of 20/12). */
describe('Adrien 21/12, Dieux', () => {
  it('Q30/Q54: the second « Thor » of the mail is Odin, his tables by level; the Cri de guerre his, the war aura gone', () => {
    const w = createMatch(['dieux', 'humains']);
    const odin = w.spawn('odin', 0, 30 * FP, 30 * FP);
    const at = (e: Entity, l: number) => ((e.lvl = l), w.weapon(e)!);
    expect([1, 2, 3].map((l) => [at(odin, l).damage, at(odin, l).vs, at(odin, l).cooldown])).toEqual([
      [50, [50, 36, 50, 36, 25, 25], 2.9],
      [60, [60, 45, 60, 45, 30, 30], 2.8],
      [80, [80, 60, 80, 60, 40, 40], 2.7],
    ]);
    const def = DEFS.odin as UnitDef;
    expect(def.abilities).toContain('cridegueurre');
    expect(def.passives ?? []).not.toContain('auraguerre');
    expect((DEFS.athena as UnitDef).abilities).not.toContain('cridegueurre');
  });

  it("Q58: the Rayon de mort's first shot as far as Hadès's attack at his level, 7 / 8 / 9", () => {
    expect([1, 2, 3].map((l) => spell('rayonmort', l).range)).toEqual((DEFS.hades as UnitDef).levels!.range);
    expect([1, 2, 3].map((l) => spell('rayonmort', l).range)).toEqual([7, 8, 9]);
    // Edge to edge, as his attack: `gap` tiles between Hadès's body and the Légionnaire's.
    const shot = (lvl: number, gap: number) => {
      const w = createMatch(['dieux', 'humains']);
      const hades = Object.assign(w.spawn('hades', 0, 30 * FP, 30 * FP), { mana: 1 << 30, lvl, held: ticks(5) });
      const foe = Object.assign(w.spawn('legionnaire', 1, 30 * FP, 30 * FP), { held: ticks(5) });
      foe.x = foe.px = hades.x + hades.radius + foe.radius + Math.round(gap * FP);
      for (let i = 0; i < 10; i++) w.step([]);
      hades.held = 0;
      const mana = hades.mana;
      w.step([{ player: 0, kind: 'ability', ids: [hades.id], name: 'rayonmort', x: foe.x, y: foe.y }]);
      return hades.mana < mana;
    };
    expect([shot(1, 6.8), shot(1, 7.3), shot(2, 7.3), shot(2, 8.3), shot(3, 8.8)]).toEqual([true, false, true, false, true]);
  });

  it('Q59: no god detects any more, but one with the Perception does, over what he sees', () => {
    for (const g of ['thor', 'apollon', 'seth', 'odin', 'athena', 'isis', 'frigg', 'hades', 'osiris', 'gaia']) expect((DEFS[g] as UnitDef).detector, g).toBeUndefined();
    const w = createMatch(['dieux', 'dieux']);
    const p = w.players[0];
    p.minerals = p.energy = 5000;
    const arte = w.spawn('artefacterie', 0, 30 * FP, 30 * FP);
    const thor = w.spawn('thor', 0, 36 * FP, 30 * FP);
    const sneak = w.spawn('walkyrie', 1, 44 * FP, 30 * FP); // 8 from Thor
    sneak.camo = ticks(60);
    const look = () => {
      for (let i = 0; i < 4; i++) w.step([]);
      return w.sees(0, sneak);
    };
    expect(look()).toBe(false);
    arte.abilityCd = 0;
    w.step([{ player: 0, kind: 'ability', ids: [arte.id], name: 'artperception', x: thor.x, y: thor.y }]);
    expect(thor.arts).toContain('artperception');
    expect(look()).toBe(true);
  });

  it('Q60: the Titan, heavy infantry, mended by the healers too', () => {
    noRegen();
    const w = createMatch(['dieux', 'humains']);
    const titan = Object.assign(w.spawn('titan', 0, 30 * FP, 30 * FP), { hp: 100 });
    Object.assign(w.spawn('pretresse', 0, 32 * FP, 30 * FP), { mana: 1 << 30 });
    for (let i = 0; i < ticks(4); i++) w.step([]);
    expect(titan.hp).toBeGreaterThan(100);
  });

  it("Q61: Frigg's Soumission never takes a god, nor a unit beside the god aimed at", () => {
    const w = createMatch(['dieux', 'dieux']);
    const frigg = Object.assign(w.spawn('frigg', 0, 30 * FP, 30 * FP), { mana: 1 << 30 });
    const osiris = Object.assign(w.spawn('osiris', 1, 34 * FP, 30 * FP), { held: ticks(10) });
    const nain = Object.assign(w.spawn('nain', 1, 34 * FP, 31.75 * FP), { held: ticks(10) });
    for (let i = 0; i < 4; i++) w.step([]);
    // A click on the god's edge, the Nain within the spell's 1 of it too.
    const [x, y] = [osiris.x + Math.trunc(((nain.x - osiris.x) * 5) / 11), osiris.y + Math.trunc(((nain.y - osiris.y) * 5) / 11)];
    expect(Math.hypot(nain.x - x, nain.y - y)).toBeLessThanOrEqual(FP);
    w.step([{ player: 0, kind: 'ability', ids: [frigg.id], name: 'soumission', x, y }]);
    expect([osiris.owner, nain.owner, osiris.charm, nain.charm]).toEqual([1, 1, 0, 0]);
    // A click on the god's body, more than a tile from his middle, the Nain nearer the point: still a miss.
    const k = Math.trunc((osiris.radius * 15) / 16) / Math.hypot(nain.x - osiris.x, nain.y - osiris.y);
    const [ex, ey] = [osiris.x + Math.trunc((nain.x - osiris.x) * k), osiris.y + Math.trunc((nain.y - osiris.y) * k)];
    expect(Math.hypot(ex - osiris.x, ey - osiris.y)).toBeGreaterThan(FP);
    w.step([{ player: 0, kind: 'ability', ids: [frigg.id], name: 'soumission', x: ex, y: ey }]);
    expect([osiris.owner, nain.owner]).toEqual([1, 1]);
    w.step([{ player: 0, kind: 'ability', ids: [frigg.id], name: 'soumission', x: nain.x, y: nain.y }]);
    expect([osiris.owner, nain.owner]).toEqual([1, 0]);
  });
});

describe('Adrien 21/12, Humains', () => {
  it('Q34: the Cadavre réanimé strikes every 2.7 s', () => {
    expect((DEFS.cadavre as UnitDef).attack!.cooldown).toBe(2.7);
  });

  it('Q35: Munitions alchimiques change the shells only; the Pégase has the +50 hit points and +1 armour of its own', () => {
    const w = createMatch(['humains', 'dieux']);
    const pg = w.spawn('pegase', 0, 30 * FP, 30 * FP);
    expect([pg.maxHp, (DEFS.pegase as UnitDef).armor]).toEqual([710, 3]);
    const armor = w.armorBonus(pg);
    w.players[0].upgrades.charlourd = 1;
    const after = w.spawn('pegase', 0, 34 * FP, 30 * FP);
    expect([after.maxHp, w.armorBonus(after), w.armorBonus(pg)]).toEqual([710, armor, armor]);
  });

  it('Q39: the Serfs in the Caserne volante stay aboard as it flies, carried along, and step out where it lands', () => {
    const w = createMatch(['humains', 'humains']);
    const k = w.spawn('casernevolante', 0, 30 * FP, 30 * FP);
    const serfs = [0, 1].map((i) => Object.assign(w.spawn('serf', 0, (26 + i) * FP, 26 * FP), { inside: k.id }));
    w.step([{ player: 0, kind: 'ability', ids: [k.id], name: 'envol' }]);
    expect(k.type).toBe('casernevol');
    expect(serfs.map((s) => s.inside)).toEqual([k.id, k.id]);
    w.step([{ player: 0, kind: 'ability', ids: [k.id], name: 'atterrissage', x: 34 * FP + FP / 2, y: 20 * FP + FP / 2 }]);
    for (let i = 0; i < 40; i++) w.step([]);
    expect(serfs.every((s) => s.inside === k.id && s.x === k.x && s.y === k.y)).toBe(true);
    for (let i = 0; i < ticks(15) && k.type === 'casernevol'; i++) w.step([]);
    expect(k.type).toBe('casernevolante');
    expect(serfs.map((s) => s.inside)).toEqual([k.id, k.id]);
    w.step([{ player: 0, kind: 'unload', ids: [k.id] }]);
    expect(serfs.map((s) => s.inside)).toEqual([0, 0]);
  });

  it('Q40: the Refuge holds four Serfs everywhere, the Conseil and Grand Conseil too', () => {
    const w = createMatch(['humains', 'humains']);
    const c = w.spawn('conseil', 0, 30 * FP, 30 * FP);
    const serfs = Array.from({ length: 6 }, (_, i) => w.spawn('serf', 0, (27 + i) * FP, 34 * FP));
    w.step([{ player: 0, kind: 'ability', ids: [c.id], name: 'refuge' }]);
    for (let i = 0; i < ticks(8); i++) w.step([]);
    expect(serfs.filter((s) => s.inside === c.id)).toHaveLength(4);
    expect((DEFS.grandconseil as { bunker?: number }).bunker).toBe(4);
  });
});

describe('Adrien 21/12, Isdaris', () => {
  it('Q41: the Transporteur at 550 / 200, 2 of supply, 0.5 energy a second, none of its spells with a cooldown', () => {
    const d = DEFS.transporteur as UnitDef;
    expect([d.cost, d.supply, d.mana![2], d.buildTime]).toEqual([{ minerals: 550, energy: 200 }, 2, 0.5, 45]);
    for (const a of ['boosttransport', 'zoneprotection', 'posedrone']) expect(ABILITIES[a].cooldown, a).toBe(0);
  });

  it('Q62: the Moissonneur repairs the Transporteur, from the button (27/12); a right click just walks there, hurt or whole: no vehicle boards since 22/12 (518)', () => {
    const w = createMatch(['isdaris', 'humains']);
    const robot = w.spawn('moissonneur', 0, 30 * FP, 30 * FP);
    const t = w.spawn('transporteur', 0, 33 * FP, 30 * FP);
    w.step([{ player: 0, kind: 'smart', ids: [robot.id], x: t.x, y: t.y, target: t.id }]);
    expect(robot.order?.kind).toBe('move');
    w.step([{ player: 0, kind: 'stop', ids: [robot.id] }]);
    t.hp -= 100;
    w.step([{ player: 0, kind: 'smart', ids: [robot.id], x: t.x, y: t.y, target: t.id }]);
    expect(robot.order?.kind).toBe('move');
    w.step([{ player: 0, kind: 'repair', ids: [robot.id], target: t.id }]);
    expect(robot.order?.kind).toBe('repair');
    for (let i = 0; i < 200; i++) w.step([]);
    expect(t.hp).toBeGreaterThan(t.maxHp - 100);
    expect(robot.inside).toBe(0);
  });
});

describe('Adrien 21/12, Z', () => {
  it('Q52: the Drone and the Drone de combat by the ground armour, the Espion and the Barge by the air armour', () => {
    const w = createMatch(['z', 'humains']);
    const p = w.players[0];
    const units = ['drone', 'dronecombat', 'zespion', 'barge'].map((t, i) => w.spawn(t, 0, (20 + 2 * i) * FP, 20 * FP));
    expect(units.map((e) => w.armorBonus(e))).toEqual([0, 0, 0, 0]);
    p.upgrades.zblindage = 2;
    expect(units.map((e) => w.armorBonus(e))).toEqual([2, 2, 0, 0]);
    p.upgrades.zblindageair = 3;
    expect(units.map((e) => w.armorBonus(e))).toEqual([2, 2, 3, 3]);
  });
});
