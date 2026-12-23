import { describe, expect, it } from 'vitest';
import { knownDouble } from '../render/effects';
import { dist, FP, ticks, toFp } from './fixed';
import { createMatch } from './setup';
import type { World } from './world';

// The balance designer's mail of 12/12 (point 323): the Déflecteur, the Double énergétique, the Silence des ions.
const at = (tx: number, ty: number) => [tx * FP + FP / 2, ty * FP + FP / 2] as const;
const run = (w: World, s: number) => {
  for (let i = 0; i < ticks(s); i++) w.step([]);
};
const isd = () => {
  const w = createMatch(['isdaris', 'isdaris']);
  for (const p of w.players) p.minerals = p.energy = 99999;
  return w;
};

describe('équilibreur 12/12, Isdaris', () => {
  it('the Déflecteur hides the allied flyers round it too', () => {
    const w = isd();
    const def = w.spawn('deflecteur', 0, ...at(40, 60));
    const flyer = w.spawn('chimere', 0, def.x + 2 * FP, def.y);
    const walker = w.spawn('archer', 0, def.x - 2 * FP, def.y);
    const far = w.spawn('chimere', 0, def.x + 12 * FP, def.y);
    w.spawn('archer', 1, def.x + 4 * FP, def.y + 2 * FP);
    w.spawn('archer', 1, far.x + 2 * FP, far.y);
    run(w, 0.2);
    expect(w.sees(1, flyer)).toBe(false);
    expect(w.sees(1, walker)).toBe(false);
    expect(w.sees(1, far)).toBe(true);
  });

  it('the Double énergétique comes whole, hit points and shields, at its original maximum', () => {
    const w = isd();
    const d = Object.assign(w.spawn('druide', 0, ...at(40, 60)), { mana: 1 << 30 });
    const ally = w.spawn('archer', 0, ...at(41, 60));
    [ally.hp, ally.shield] = [ally.maxHp - 20, 0];
    w.step([{ player: 0, kind: 'ability', ids: [d.id], name: 'double', x: ally.x, y: ally.y }]);
    const copy = [...w.entities.values()].find((e) => e.illusion)!;
    expect(ally.maxShield).toBeGreaterThan(0);
    expect([copy.hp, copy.maxHp, copy.shield, copy.maxShield]).toEqual([ally.maxHp, ally.maxHp, ally.maxShield, ally.maxShield]);
  });

  it('an enemy detector tells the Double from a real unit while it has it in range, no longer once it is out', () => {
    const w = isd();
    const d = Object.assign(w.spawn('druide', 0, ...at(40, 60)), { mana: 1 << 30 });
    const ally = w.spawn('archer', 0, ...at(41, 60));
    w.step([{ player: 0, kind: 'ability', ids: [d.id], name: 'double', x: ally.x, y: ally.y }]);
    const copy = [...w.entities.values()].find((e) => e.illusion)!;
    run(w, 0.25); // detection is looked at every 4 ticks
    expect(knownDouble(w, copy, 1, false)).toBe(false);
    const orbe = w.spawn('orbe', 1, copy.x + 5 * FP, copy.y);
    run(w, 0.25);
    expect(w.detected[1].has(copy.id)).toBe(true);
    expect(knownDouble(w, copy, 1, false)).toBe(true);
    expect(knownDouble(w, ally, 1, false)).toBe(false);
    w.remove(orbe);
    run(w, 0.25);
    expect(knownDouble(w, copy, 1, false)).toBe(false);
  });

  it('Silence des ions blocks own-energy casts at either end for allies and enemies', () => {
    const w = isd();
    const zone = at(40, 60);
    w.silences.push({ x: zone[0], y: zone[1], r: toFp(6), until: w.tick + ticks(10) });
    // A Druide's Concentration (75 energy): not from within, from outside yes.
    const inside = Object.assign(w.spawn('druide', 0, ...at(41, 60)), { mana: 1 << 30 });
    const outside = Object.assign(w.spawn('druide', 1, ...at(52, 60)), { mana: 1 << 30 });
    expect(w.castAt(inside, 'concentration', inside.x + 3 * FP, inside.y)).toBe(false);
    w.step([{ player: 1, kind: 'ability', ids: [outside.id], name: 'concentration', x: zone[0], y: zone[1] }]);
    expect(w.events).toContainEqual({ player: 1, kind: 'error', text: 'Silence des ions : impossible ici.' });
    expect(outside.order?.kind).not.toBe('cast');
    expect(outside.mana).toBe(1 << 30);
    expect(w.castAt(outside, 'concentration', zone[0], zone[1])).toBe(false);
    expect(w.castAt(outside, 'concentration', outside.x + 3 * FP, outside.y)).toBe(true);
    // A Porte-disques' Téléportation (a cooldown only): it goes.
    w.spawn('nanoassembleur', 0, 20 * FP, 20 * FP).exts.push('assembleur');
    const disc = w.spawn('discobole', 1, ...at(42, 61));
    w.step([{ player: 1, kind: 'ability', ids: [disc.id], name: 'teleport', x: disc.x + 4 * FP, y: disc.y }]);
    run(w, 0.2);
    expect(disc.x).toBeGreaterThan(at(44, 61)[0]);
    // A Réserve psy gives no shield back from within; its energy kept.
    const reserve = w.spawn('reservepsy', 0, ...at(38, 60));
    const archer = w.spawn('archer', 0, ...at(37, 61));
    archer.shield = 0;
    const mana = reserve.mana;
    w.rechargeShields(reserve);
    expect([archer.shield, reserve.mana]).toEqual([0, mana]);
    // A healer heals nothing from within (its energy paid heal).
    const hm = createMatch(['humains', 'humains']);
    hm.silences.push({ x: zone[0], y: zone[1], r: toFp(6), until: hm.tick + ticks(10) });
    const healer = hm.spawn('soigneur', 0, ...at(41, 60));
    healer.mana = toFp(50);
    expect(hm.mends(healer)).toBe(false);
    expect(healer.mana).toBe(toFp(50));
    const away = hm.spawn('soigneur', 0, ...at(52, 60));
    away.mana = toFp(50);
    expect(hm.mends(away)).toBe(true);
    // A Trône's Mur d'énergie (free): raised from within.
    const trone = w.spawn('trone', 0, ...at(43, 63));
    trone.exts.push('concentrateur');
    w.step([{ player: 0, kind: 'ability', ids: [trone.id], name: 'murenergie', x: trone.x + 6 * FP, y: trone.y }]);
    expect(w.walls.some((m) => !m.field)).toBe(true);
  });
  it("Silence des ions allows reserve-paid powers and selects an eligible caster", () => {
    const w = createMatch(['humains', 'dieux']);
    for (const p of w.players) p.minerals = p.energy = 99999;
    const zone = at(40, 60);
    w.silences.push({ x: zone[0], y: zone[1], r: toFp(6), until: w.tick + ticks(10) });
    const bourdon = w.spawn('bourdon', 0, ...at(41, 60));
    const energy = w.players[0].energy;
    w.cast(bourdon, 'minealchimique');
    expect(w.players[0].energy).toBeLessThan(energy);
    expect([...w.entities.values()].some((e) => e.type === 'minealchimique')).toBe(true);
    w.spawn('asgaard', 1, ...at(80, 80));
    const odin = Object.assign(w.spawn('odin', 1, ...at(42, 60)), { mana: toFp(50) });
    w.cast(odin, 'retourasgaard');
    expect(w.homings).toEqual([]);
    // Nor Gaïa's Transfusion, all her energy.
    const gaia = Object.assign(w.spawn('gaia', 1, ...at(43, 61)), { mana: toFp(50) });
    odin.hp = odin.maxHp - 30;
    w.castAt(gaia, 'transfusion', odin.x, odin.y);
    expect([odin.hp, gaia.mana]).toEqual([odin.maxHp - 30, toFp(50)]);
    // Two Druides, the nearest under the Silence: the other casts.
    const i = isd();
    i.silences.push({ x: zone[0], y: zone[1], r: toFp(6), until: i.tick + ticks(10) });
    const near = Object.assign(i.spawn('druide', 0, ...at(41, 60)), { mana: 1 << 30 });
    const far = Object.assign(i.spawn('druide', 0, ...at(50, 60)), { mana: 1 << 30 });
    i.step([{ player: 0, kind: 'ability', ids: [near.id, far.id], name: 'concentration', x: at(47, 60)[0], y: at(47, 60)[1] }]);
    expect(near.order).toBeNull();
    expect(far.order?.kind ?? (far.mana < 1 << 30 ? 'cast' : '')).toBe('cast');
  });
});

describe('Silence des ions at the recipient', () => {
  it('blocks paid Soin and skips the silenced patient when choosing another', () => {
    const w = createMatch(['humains', 'humains']);
    const healer = w.spawn('soigneur', 0, ...at(47, 60));
    const blocked = w.spawn('auxiliaire', 0, ...at(46, 60));
    const clear = w.spawn('auxiliaire', 0, ...at(48, 60));
    healer.mana = toFp(50);
    blocked.hp = 1;
    clear.hp = clear.maxHp - 25;
    w.silences.push({ x: at(40, 60)[0], y: blocked.y, r: 6 * FP, until: w.tick + ticks(10) });

    w.fight(healer, { kind: 'heal', target: blocked.id });
    expect([blocked.hp, healer.mana]).toEqual([1, toFp(50)]);
    expect(w.patient(healer)).toBe(clear);
    w.fight(healer, { kind: 'heal', target: clear.id });
    expect([clear.hp, healer.mana]).toEqual([clear.maxHp, toFp(45)]);
  });

  it.each([['voyageur', 6, 2], ['reservepsy', 20, 10]])('blocks paid shield recharge from a %s to a silenced ally', (type, shield, cost) => {
    const w = isd();
    const giver = w.spawn(type, 0, ...at(47, 60));
    const ally = w.spawn('archer', 0, ...at(46, 60));
    ally.shield = 0;
    w.silences.push({ x: at(40, 60)[0], y: ally.y, r: 6 * FP, until: w.tick + ticks(10) });
    const mana = giver.mana;

    w.rechargeShields(giver);
    expect([ally.shield, giver.mana]).toEqual([0, mana]);
    w.silences.length = 0;
    w.rechargeShields(giver);
    expect([ally.shield, giver.mana]).toEqual([shield, mana - toFp(cost)]);
  });

  it('checks where Peau de roc actually lands when the click is just outside Silence', () => {
    const w = createMatch(['humains', 'humains']);
    const healer = w.spawn('soigneur', 0, ...at(48, 60));
    const ally = w.spawn('auxiliaire', 0, ...at(46, 60));
    healer.mana = toFp(50);
    w.silences.push({ x: at(40, 60)[0], y: ally.y, r: 6 * FP, until: w.tick + ticks(10) });
    const click = ally.x + FP / 4;

    expect(w.silenced(click, ally.y)).toBe(false);
    expect(w.castAt(healer, 'peauderoc', click, ally.y)).toBe(false);
    expect([ally.skin, healer.mana]).toEqual([0, toFp(50)]);
    w.silences.length = 0;
    expect(w.castAt(healer, 'peauderoc', click, ally.y)).toBe(true);
    expect(ally.skin).toBeGreaterThan(0);
  });
});

describe('Silence des ions at resolved targets', () => {
  const silenceAt = (w: World, x: number, y: number, r = FP / 4) => w.silences.push({ x, y, r, until: w.tick + ticks(10) });

  it('Isis raises only eligible corpses and keeps her energy when only silenced ones remain', () => {
    const w = createMatch(['dieux', 'humains']);
    const isis = Object.assign(w.spawn('isis', 0, ...at(40, 60)), { mana: toFp(85) });
    const blocked = { owner: 0, type: 'nain', x: isis.x + FP, y: isis.y, tick: w.tick };
    w.corpses.push(blocked);
    silenceAt(w, blocked.x, blocked.y);
    w.cast(isis, 'resurrection');
    expect(w.corpses).toContain(blocked);
    expect(isis.mana).toBe(toFp(85));

    const clear = { ...blocked, x: isis.x + 2 * FP };
    w.corpses.push(clear);
    w.cast(isis, 'resurrection');
    expect(w.corpses).toContain(blocked);
    expect(w.corpses).not.toContain(clear);
    expect(isis.mana).toBe(0);
  });

  it('Hadès skips silenced victims in his chain and pays only when it has a target', () => {
    const w = createMatch(['dieux', 'humains']);
    const hades = Object.assign(w.spawn('hades', 0, ...at(40, 60)), { mana: toFp(140) });
    const blocked = w.spawn('auxiliaire', 1, ...at(41, 60));
    silenceAt(w, blocked.x, blocked.y);
    w.vision[0].revealAt(hades.x, hades.y, FP, 5, true);
    w.castAt(hades, 'rayonmort', blocked.x, blocked.y); // aimed since Adrien 20/12
    expect(blocked.hp).toBe(blocked.maxHp);
    expect(hades.mana).toBe(toFp(140));

    const clear = w.spawn('auxiliaire', 1, ...at(42, 60));
    w.vision[0].revealAt(hades.x, hades.y, FP, 5, true);
    w.castAt(hades, 'rayonmort', clear.x, clear.y);
    expect(blocked.hp).toBe(blocked.maxHp);
    expect(clear.hp).toBeLessThan(clear.maxHp);
    expect(hades.mana).toBe(0);
  });

  it.each([
    ['gaia', 'dieux', 'branche', 'teleportgaia'],
    ['voyageur', 'isdaris', 'portail', 'teleportgroupe'],
    ['odin', 'dieux', 'asgaard', 'retourasgaard'],
  ] as const)('checks the actual arrival tile of %s before moving or spending energy', (type, faction, building, ability) => {
    const w = createMatch([faction, 'humains']);
    const caster = w.spawn(type, 0, ...at(40, 40));
    const ally = w.spawn(faction === 'isdaris' ? 'archer' : 'nain', 0, ...at(41, 40));
    const b = ability === 'retourasgaard' ? w.porte(0)! : w.spawn(building, 0, 40 * FP, 20 * FP);
    const mana = toFp(150);
    const start = [caster.x, caster.y];
    const allyStart = [ally.x, ally.y];
    const cast = () => {
      if (ability === 'retourasgaard') {
        w.cast(caster, ability);
        w.tick += ticks(2);
        w.homeward();
      } else {
        w.castAt(caster, ability, b.x, b.y);
      }
    };
    caster.mana = mana;
    cast();
    expect([caster.x, caster.y]).not.toEqual(start);
    const passenger = ability === 'teleportgroupe' ? ally : caster;
    const arrival = [passenger.x, passenger.y] as const;
    expect(arrival).not.toEqual([b.x, b.y]);

    w.place(caster, start[0], start[1]);
    w.place(ally, allyStart[0], allyStart[1]);
    const resetPositions = [caster.x, caster.y, ally.x, ally.y];
    caster.mana = mana;
    caster.held = caster.abilityCd = 0;
    caster.spellCd = {};
    silenceAt(w, ...arrival);
    cast();
    expect([caster.x, caster.y, ally.x, ally.y]).toEqual(resetPositions);
    expect(caster.mana).toBe(mana);
  });

  it('teleports the surviving group when an orbital strike kills a passenger that would land in Silence', () => {
    const w = createMatch(['isdaris', 'isdaris']);
    const voyageur = w.spawn('voyageur', 0, ...at(40, 40));
    const observer = w.spawn('espion', 0, ...at(40, 41));
    const archer = w.spawn('archer', 0, ...at(44, 40));
    const destination = w.spawn('reservepsy', 0, 40 * FP, 20 * FP);
    const landing = [destination.x, destination.y + 2 * FP] as const;
    const ground = w.placement(archer, ...landing);
    expect(ground).not.toEqual(landing);
    silenceAt(w, ...ground, FP / 8);
    w.strikes.push({ owner: 1, x: archer.x, y: archer.y, left: 1 });
    voyageur.mana = toFp(150);

    w.step([{ player: 0, kind: 'ability', ids: [voyageur.id], name: 'teleportgroupe', x: destination.x, y: destination.y }]);

    expect(w.entities.has(archer.id)).toBe(false);
    expect(w.casts.some((c) => c.kind === 'teleportgroupe')).toBe(true);
    for (const flyer of [voyageur, observer]) expect(dist(flyer.x, flyer.y, ...landing)).toBeLessThan(FP);
  });

  it('casts Peau de roc on a clear ally whose edge is clicked inside Silence', () => {
    const w = createMatch(['humains', 'humains']);
    const healer = Object.assign(w.spawn('soigneur', 0, ...at(48, 60)), { mana: toFp(50) });
    const ally = w.spawn('auxiliaire', 0, ...at(46, 60));
    const click = ally.x - FP / 4;
    silenceAt(w, click, ally.y, FP / 8);
    w.step([{ player: 0, kind: 'ability', ids: [healer.id], name: 'peauderoc', x: click, y: ally.y, target: ally.id }]);
    expect(ally.skin).toBeGreaterThan(0);
    expect(healer.mana).toBe(toFp(25));
  });

  it('replaces an automatic Soin order when its patient enters Silence', () => {
    const w = createMatch(['humains', 'humains']);
    const healer = Object.assign(w.spawn('soigneur', 0, ...at(47, 60)), { mana: toFp(50) });
    const blocked = Object.assign(w.spawn('auxiliaire', 0, ...at(46, 60)), { hp: 1 });
    const clear = w.spawn('auxiliaire', 0, ...at(48, 60));
    clear.hp -= 25;
    w.acquire(healer);
    expect(healer.order).toMatchObject({ kind: 'heal', target: blocked.id });
    silenceAt(w, blocked.x, blocked.y);
    run(w, 0.6);
    expect(clear.hp).toBe(clear.maxHp);
    expect(blocked.hp).toBeLessThan(10);
  });

  it('automatic Peau de roc skips a nearer silenced ally', () => {
    const w = createMatch(['humains', 'humains']);
    const healer = Object.assign(w.spawn('soigneur', 0, ...at(47, 60)), { mana: toFp(50), autoSkin: true });
    const blocked = w.spawn('auxiliaire', 0, ...at(46, 60));
    const clear = w.spawn('auxiliaire', 0, ...at(49, 60));
    for (const ally of [blocked, clear]) w.hurt(ally, 20, 1);
    silenceAt(w, blocked.x, blocked.y);
    w.pulse(healer);
    expect(blocked.skin).toBe(0);
    expect(clear.skin).toBeGreaterThan(0);
    expect(healer.mana).toBe(toFp(25));
  });
});
