import { Group } from 'three';
import { expect, it } from 'vitest';
import { createMap } from '../map';
import { FP, ticks } from '../sim/fixed';
import { showResearched } from '../render/models';
import { World } from '../sim/world';
import type { Hud } from './hud';
import { tilesOf, updatePanel } from './hud-panel';

it('a group\'s tiles are read back from the sheet: hit points and the hurt mark, in order', () => {
  const html = '<div class="grid"><div class="tile active hurt" data-id="3" style="--hp:0.5"><img></div><div class="tile" data-id="4" style="--hp:1"><img></div></div>';
  expect(tilesOf(html)).toEqual([['0.5', true], ['1', false]]);
  expect(tilesOf('<div class="name">Serf</div>')).toEqual([]);
});

// Adrien 23/12: name, type, shield, health, energy, armour and attack on every screen; no range, rate of fire, speed nor sight.
it('shows the same figures on computers and phones, a socle by its tier, and neither range, pace, speed nor sight', () => {
  const world = new World(createMap());
  const sheet = (type: string, mobile: boolean, tier = 1) => {
    const e = world.spawn(type, 0, 40 * FP, 60 * FP);
    e.tier = tier;
    const details = { innerHTML: '', classList: { remove() {} }, querySelector: () => null };
    updatePanel({
      world, player: 0, mobile, selKey: type, writtenSel: type, input: { selected: new Set([e.id]) }, details,
      portrait: { canvas: { hidden: false }, show() {}, render() {} },
    } as unknown as Hud);
    return details.innerHTML;
  };
  for (const mobile of [false, true]) {
    const z = sheet('hexapode', mobile, 2);
    for (const part of [/class="name"/, /Socle 2 – Véhicule/, /class="info hpnum"/, />Attaque</, />Armure</]) expect(z).toMatch(part);
    const druide = sheet('druide', mobile);
    expect(druide).toMatch(mobile ? /\d+ \/ \d+ PV<.*\d+ (bouclier|énergie)</ : /bouclier \d+|énergie \d+/);
    // Phones: the type once, under the name, for every camp (point 621).
    if (mobile) for (const html of [z, druide]) expect([html.match(/class="sub"/g)?.length, html.includes('title="Type"')]).toEqual([1, false]);
    for (const html of [z, druide]) {
      expect(html).not.toMatch(/Portée|Cadence|Vitesse|Vue|class="rng"/);
      expect(html.includes('class="face"')).toBe(mobile);
    }
  }
});

// Point 532 (balance designer, 22/12): the materialisations at rest only; on computers, none (23/12: the hammer's rest is enough).
it('shows an Obélisque\'s materialisations at rest on phones only, and no block when all are ready', () => {
  const world = new World(createMap());
  const o = world.spawn('obelisque', 0, 40 * FP, 60 * FP);
  const second = world.spawn('obelisque', 0, 44 * FP, 60 * FP);
  for (const mobile of [false, true]) {
    const sheet = () => {
      const details = { innerHTML: '', classList: { remove() {} }, querySelector: () => null };
      updatePanel({
        world, player: 0, mobile, selKey: 'obelisque', writtenSel: 'obelisque',
        input: { selected: new Set([o.id]) }, details,
        portrait: { canvas: { hidden: false }, show() {}, render() {} },
      } as unknown as Hud);
      return details.innerHTML;
    };
    o.spellCd = {};
    expect(sheet()).not.toMatch(/Matérialisation|class="prod/);
    // One slot for each Obélisque of the zone (point 515), on one line.
    second.spellCd.materialisation = world.tick + 200;
    if (!mobile) expect(sheet()).not.toMatch(/Matérialisation|class="prod/);
    else expect(sheet().match(/Matérialisation[^<]*/g)).toEqual([expect.stringMatching(/^Matérialisations · 1\/2 prêtes · recharge \d+ s$/)]);
    second.spellCd = {};
  }
});

// Adrien, 23/12: those in a Porte temporelle are in garrison in every gate of the side.
it('shows the shared garrison on each Porte temporelle, let out by the one shown', () => {
  const world = new World(createMap());
  const gates = [40, 60].map((x) => Object.assign(world.spawn('portetemporelle', 0, x * FP, 60 * FP), { buildLeft: 0 }));
  const inside = world.spawn('creature', 0, 41 * FP, 60 * FP);
  inside.inside = gates[0].id;
  for (const g of gates) {
    const details = { innerHTML: '', classList: { remove() {} }, querySelector: () => null };
    updatePanel({
      world, player: 0, selKey: 'gate', writtenSel: 'gate',
      input: { selected: new Set([g.id]) }, details,
      portrait: { canvas: { hidden: false }, show() {}, render() {} },
    } as unknown as Hud);
    expect(details.innerHTML).toContain('Garnison : 1');
    expect(details.innerHTML).toContain(`data-unload="${inside.id}" data-of="${g.id}"`);
  }
});

it('the Légionnaire\'s portrait bears its shield and scie-masse once its owner has Scie d\'assaut', () => {
  const world = new World(createMap());
  const e = world.spawn('legionnaire', 0, 40 * FP, 60 * FP);
  const shown: unknown[][] = [];
  const sheet = () => updatePanel({
    world, player: 0, selKey: 'l', writtenSel: 'l', input: { selected: new Set([e.id]) },
    details: { innerHTML: '', classList: { remove() {} }, querySelector: () => null },
    portrait: { canvas: { hidden: false }, show: (...a: unknown[]) => shown.push(a), render() {} },
  } as unknown as Hud);
  sheet();
  world.players[0].upgrades.scieassaut = 1;
  sheet();
  expect(shown).toEqual([['legionnaire', 0, false], ['legionnaire', 0, true]]);
  const model = new Group();
  for (const name of ['weapon', 'researched', 'shield']) model.add(Object.assign(new Group(), { name }));
  const worn = (on: boolean) => (showResearched(model, on), model.children.filter((o) => o.visible).map((o) => o.name));
  expect([worn(true), worn(false)]).toEqual([['researched', 'shield'], ['weapon']]);
});

// Backlog 720 (the user, 29/12): nothing said how long the Canon orbital rests.
it('says the Canon orbital\'s rest on the Trône\'s sheet, computers and phones, to its side only', () => {
  const world = new World(createMap());
  const trone = Object.assign(world.spawn('trone', 0, 40 * FP, 60 * FP), { exts: ['relais'] });
  const sheet = (mobile: boolean, player = 0) => {
    const details = { innerHTML: '', classList: { remove() {} }, querySelector: () => null };
    updatePanel({
      world, player, mobile, selKey: 'trone', writtenSel: 'trone', input: { selected: new Set([trone.id]) }, details,
      portrait: { canvas: { hidden: false }, show() {}, render() {} },
    } as unknown as Hud);
    return details.innerHTML;
  };
  for (const mobile of [false, true]) {
    trone.spellCd = {};
    expect(sheet(mobile)).not.toContain('Canon');
    trone.spellCd.canonorbital = world.tick + ticks(47);
    expect(sheet(mobile)).toContain(mobile ? '<span>Canon : 47 s</span>' : '<div class="info">Canon orbital · recharge\u00a047\u00a0s</div>');
    expect(sheet(mobile, 1)).not.toContain('Canon');
  }
});

// Backlog 721 (the user, 30/12): the phone's sheet was cut with its modules and a production.
it('puts the Trône\'s modules away while it produces, on a phone only; another building keeps its own', () => {
  const world = new World(createMap());
  const sheet = (mobile: boolean, type: string, queue: string[]) => {
    const e = Object.assign(world.spawn(type, 0, 40 * FP, 60 * FP), { exts: ['relais'], queue, trainLeft: 20 });
    const details = { innerHTML: '', classList: { remove() {} }, querySelector: () => null };
    updatePanel({
      world, player: 0, mobile, selKey: type, writtenSel: type, input: { selected: new Set([e.id]) }, details,
      portrait: { canvas: { hidden: false }, show() {}, render() {} },
    } as unknown as Hud);
    return details.innerHTML.includes('Extensions de ce bâtiment');
  };
  expect([sheet(true, 'trone', ['porte']), sheet(true, 'trone', []), sheet(false, 'trone', ['porte']), sheet(true, 'portail', ['porte'])]).toEqual([false, true, true, true]);
});
