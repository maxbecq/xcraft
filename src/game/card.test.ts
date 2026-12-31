import { describe, expect, it, vi } from 'vitest';
import { type BuildingDef, DEFS, FACTIONS, type Faction, type UnitDef } from '../data';
import { FP, ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Command, Entity, World } from '../sim/world';
import type { Button } from './hud-card';

// hud-card.ts listens for keys as it loads: a bare window is enough to read the cards without a page.
(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { Hud } = await import('./hud');
const { buttonHtml, buttonsFor, dieuxDial, humainsDial, showTip, turnDials, updateCard, zDial } = await import('./hud-card');

type Card = { key: string; label: string }[];

/** The command card the HUD shows for this selection (its buttons as buttonsFor lists them), with these menus open. */
function card(w: World, selected: Entity[], menus: Record<string, unknown> = {}) {
  const hud = Object.assign(Object.create(Hud.prototype), {
    world: w, player: 0, input: { own: () => selected }, activeType: null, buildMenu: false, placing: null, targeting: false,
    weaponMenu: null, issue: () => {}, ...menus,
  });
  return buttonsFor(hud);
}

const twice = (c: Card) => {
  const seen = new Map<string, string>();
  const out: string[] = [];
  for (const b of c) {
    if (!b.key) continue; // a passive effect's icon: no key to share
    if (seen.has(b.key)) out.push(`${b.key}: ${seen.get(b.key)} / ${b.label}`);
    else seen.set(b.key, b.label);
  }
  return out;
};

describe('command cards', () => {
  it('dispatches production across selected base and upgraded buildings', () => {
    const cases = [
      ['humains', 'caserne', 'casernevolante', 'auxiliaire'],
      ['z', 'intelligence', 'supreme', 'drone'],
    ] as const;
    for (const [faction, base, upgraded, unit] of cases) {
      for (const activeType of [base, upgraded]) {
        const w = createMatch([faction, 'humains']);
        w.players[0].minerals = 9999;
        const a = w.spawn(base, 0, 40 * FP, 60 * FP);
        const b = w.spawn(upgraded, 0, 48 * FP, 60 * FP);
        const issue = (command: Command) => w.step([command]);
        const button = card(w, [a, b], { activeType, issue }).find((item) => item.icon === unit)!;
        expect(button.reason).toBeUndefined();
        button.action();
        expect(a.queue.length + b.queue.length).toBe(1);
        button.action();
        expect([a.queue, b.queue]).toEqual([[unit], [unit]]);
      }
    }
  });

  it('shows Caserne production with an unfinished Caserne first and uses the queue with room', () => {
    const w = createMatch(['humains', 'humains']);
    w.players[0].minerals = 9999;
    w.spawn('grenier', 0, 24 * FP, 60 * FP);
    const site = w.spawn('caserne', 0, 32 * FP, 60 * FP);
    site.buildLeft = 100;
    const flyingBarracks = w.spawn('casernevolante', 0, 40 * FP, 60 * FP);
    const issue = (command: Command) => w.step([command]);
    const train = (selected: Entity[]) => card(w, selected, { issue }).find((b) => b.icon === 'auxiliaire');
    const first = train([site, flyingBarracks]);
    expect(first).toBeDefined();
    expect(first!.reason).toBeUndefined();
    first!.action();
    expect([site.queue, flyingBarracks.queue]).toEqual([[], ['auxiliaire']]);

    site.buildLeft = 0;
    for (let i = 0; i < 5; i++) w.enqueue(site, 'auxiliaire');
    const second = train([site, flyingBarracks])!;
    expect(second.reason).toBeUndefined();
    second.action();
    expect([site.queue.length, flyingBarracks.queue.length]).toEqual([5, 2]);
  });

  it('cancels the active construction while showing production from another building', () => {
    const w = createMatch(['humains', 'humains']);
    const site = w.spawn('caserne', 0, 32 * FP, 60 * FP);
    site.buildLeft = 100;
    const producer = w.spawn('casernevolante', 0, 40 * FP, 60 * FP);
    w.enqueue(producer, 'auxiliaire');
    const buttons = card(w, [site, producer], { activeType: site.type, issue: (command: Command) => w.step([command]) });
    expect(buttons.some((b) => b.icon === 'auxiliaire')).toBe(true);
    const escape = buttons.filter((b) => b.key === 'Escape');
    expect(escape).toHaveLength(1);
    escape[0].action();
    expect(w.entities.has(site.id)).toBe(false);
    expect(producer.queue).toEqual(['auxiliaire']);
  });

  it('no card shows two buttons on the same key, in any faction', () => {
    const clashes: string[] = [];
    for (const f of Object.keys(FACTIONS) as Faction[]) {
      const w = createMatch([f, f]);
      const at = (i: number) => [(20 + (i % 10) * 6) * FP, (20 + Math.floor(i / 10) * 6) * FP] as const;
      // An Artefacterie stands, so the gods' cards show its improvements.
      if (f === 'dieux') w.spawn('artefacterie', 0, ...at(99));
      const types = Object.keys(DEFS).filter((t) => (DEFS[t] as { faction?: string }).faction === f && (DEFS[t].kind === 'unit' || DEFS[t].kind === 'building'));
      types.forEach((t, i) => {
        const e = w.spawn(t, 0, ...at(i));
        const check = (what: string, c: Card) => twice(c).forEach((x) => clashes.push(`${f} ${t}${what} — ${x}`));
        check('', card(w, [e]));
        if ((e.def as UnitDef).worker || (e.def as UnitDef).builder) {
          check(' (Construire)', card(w, [e], { buildMenu: 'basic' }));
          check(' (Avancé)', card(w, [e], { buildMenu: 'advanced' }));
        }
        for (const u of (e.def as BuildingDef).trains ?? []) if ((DEFS[u] as UnitDef).weapons) check(` (armes : ${u})`, card(w, [e], { weaponMenu: u }));
      });
    }
    expect(clashes).toEqual([]);
  });
});

describe("the Z cards of Adrien's mail of 30/12", () => {
  const rows = (type: string, menus: Record<string, unknown> = {}, per = 4) => {
    const w = createMatch(['z', 'humains']);
    w.spawn('supreme', 0, 60 * FP, 60 * FP);
    const labels = card(w, [w.spawn(type, 0, 40 * FP, 60 * FP)], menus).map((b) => b.label);
    return Array.from({ length: Math.ceil(labels.length / per) }, (_, i) => labels.slice(i * per, i * per + per));
  };

  it('the Centre A: the Réparateur, the Jet sonique and the Accumulateur on the second row, the Centre A+ behind; its own three on the third', () => {
    expect(rows('armement')).toEqual([['Laser', 'Lance-flammes', 'Lance-roquettes', 'Déchiqueteur'], ['Réparateur', 'Jet sonique', 'Accumulateur', '→ Centre A+']]);
    expect(rows('armementplus').slice(1)).toEqual([['Réparateur', 'Jet sonique', 'Accumulateur', ''], ['Laser lourd', 'Arc électrique', 'Canon X-04']]);
    expect(rows('armement', { mobile: true }, 5)[1]).toEqual(['Réparateur', 'Jet sonique', 'Accumulateur', '→ Centre A+']);
  });

  it('the second row keeps its place once the first is researched', () => {
    const w = createMatch(['z', 'humains']);
    for (const r of ['laser', 'lanceflammes', 'lanceroquettes', 'rdechiqueteur', 'rreparateur']) w.players[0].upgrades[r] = 1;
    expect(card(w, [w.spawn('armement', 0, 40 * FP, 60 * FP)]).map((b) => b.label)).toEqual(['', '', '', '', 'Jet sonique', 'Accumulateur', '→ Centre A+']);
  });

  it('the Centre K: its passive under the kits', () => {
    expect(rows('centrek').slice(1)).toEqual([['Optimisation perfectionnée (passif)']]);
    expect(rows('centrek', { mobile: true }, 5)[1]).toEqual(['Optimisation perfectionnée (passif)']);
  });

  it('no blank in the alternative interface, which groups its commands', () => {
    for (const t of ['armement', 'armementplus', 'centrek']) expect(rows(t, { alt: true }).flat()).not.toContain('');
  });

  it("a weapon's choice: its name, and what the unit costs with it under it", () => {
    const w = createMatch(['z', 'humains']);
    const deck = w.spawn('plateforme', 0, 40 * FP, 60 * FP);
    const net = () => ({ innerHTML: '', hidden: true, dataset: {}, classList: { toggle() {}, remove() {}, contains: () => false }, querySelector: () => null, querySelectorAll: () => [] });
    const hud = Object.assign(Object.create(Hud.prototype), {
      world: w, player: 0, input: { own: () => [deck] }, activeType: null, buildMenu: false, placing: null, targeting: false, weaponMenu: 'quadripode',
      selKey: `${deck.id}`, menuItems: [], buttons: [], card: net(), menu: net(), tip: net(), tipPinned: null, tipHover: null, pressed: { key: '', at: 0, anim: '' }, issue: () => {},
    });
    updateCard(hud);
    // Quadripode 160, the Lance-roquettes 75 and 40 more.
    expect(hud.menu.innerHTML).toContain('<span>Mitrailleuse</span><small>◆160</small>');
    expect(hud.menu.innerHTML).toContain('<span>Lance-roquettes</span><small class="two">◆235 ⚡40</small>');
  });

  it("the socle's tooltip gives way to its weapons' menu, the other commands' and a long press's stay", () => {
    vi.stubGlobal('document', { body: { classList: { contains: () => false } } });
    Object.assign(globalThis.window, { innerWidth: 1600, innerHeight: 900 });
    const w = createMatch(['z', 'humains']);
    const box = { left: 0, top: 0, bottom: 0, width: 0, height: 0 };
    const button = (label: string) => ({ dataset: { key: label[0] }, getAttribute: () => label, closest: () => null, getBoundingClientRect: () => box }) as unknown as HTMLElement;
    const [socle, other] = [button('Quadripode'), button('Octopode')];
    const h = {
      world: w, player: 0, weaponMenu: null as string | null, tipPinned: null as HTMLElement | null, tip: { hidden: true, innerHTML: '', style: {}, getBoundingClientRect: () => box }, menuItems: [],
      buttons: [['Quadripode', 'quadripode'], ['Octopode', 'octopode']].map(([label, icon]) => ({ label, icon, key: label[0], action: () => {} })),
    } as unknown as Parameters<typeof showTip>[0];
    const shown = (el: HTMLElement) => (showTip(h, el), !h.tip.hidden);
    expect(shown(socle)).toBe(true);
    h.weaponMenu = 'quadripode';
    expect([shown(socle), shown(other), shown(socle)]).toEqual([false, true, false]);
    h.tipPinned = socle;
    expect(shown(socle)).toBe(true);
    vi.unstubAllGlobals();
  });
});

describe('a passenger picked in its shelter', () => {
  it('has a Sortir button, greyed while its shelter is held', () => {
    const w = createMatch(['humains', 'humains']);
    const s = w.spawn('scarabee', 0, 40 * FP, 40 * FP);
    const a = w.spawn('alchimiste', 0, 40 * FP, 40 * FP);
    a.inside = s.id;
    const out = () => (card(w, [a]) as unknown as { label: string; reason?: string }[]).find((b) => b.label === 'Sortir')!;
    expect(out().reason).toBeUndefined();
    s.held = 100;
    expect(out().reason).toBe('Abri immobilisé');
  });
});

describe("a god's spell button", () => {
  it('shows the mana it costs at the god\'s level', () => {
    const w = createMatch(['dieux', 'humains']);
    const apollon = w.spawn('apollon', 0, 40 * FP, 40 * FP);
    const label = () => card(w, [apollon]).find((b) => b.label.startsWith('Pluie'))!.label;
    expect(label()).toContain('125 énergie');
    apollon.lvl = 3;
    // -1 a level (équilibreur 05/12).
    expect(label()).toContain('123 énergie');
  });
  it('shows the Humains\' passive effects on the buildings they come from, pressing nothing', () => {
    const w = createMatch(['humains', 'z']);
    const at = (type: string) => w.spawn(type, 0, 40 * FP, 40 * FP);
    const passives = (type: string) => card(w, [at(type)]).filter((b) => b.label.endsWith('(passif)')).map((b) => b.label);
    expect(passives('conseil')).toEqual(['Présence des Échevins (passif)']);
    expect(passives('grandconseil')).toEqual(['Présence des Échevins (passif)', 'Planification industrielle (passif)']);
    expect(passives('tour')).toEqual(['Détecteur (passif)']);
    expect(passives('antre')).toEqual(["Bienfaits de l'expansion (passif)"]); // Adrien 26/12
  });
});

describe('the build trees', () => {
  // The alternative interface's tree shows a side's whole build list at once: no two buildings on one key (the user's
  // choice of 2026-11-28: Métallurgie L, Créaturium E, Artefacterie T).
  it('give every building its own key', () => {
    for (const [f, side] of Object.entries(FACTIONS)) {
      const keys = side.buildable.map((t) => (DEFS[t] as BuildingDef).hotkey);
      expect(keys.filter((k, i) => keys.indexOf(k) !== i), f).toEqual([]);
    }
  });
});

it('the light round a spell that goes on its own comes and goes at the next tick, the unit still selected (backlog 523)', () => {
  const w = createMatch(['humains', 'humains']);
  const net = () => ({ innerHTML: '', hidden: true, dataset: {}, classList: { toggle() {}, remove() {}, contains: () => false }, querySelector: () => null, querySelectorAll: () => [] });
  for (const [type, spell] of [['belluaire', 'filet'], ['soigneur', 'peauderoc'], ['alchimiste', 'reanimation']]) {
    const u = w.spawn(type, 0, 40 * FP, 60 * FP);
    const hud = Object.assign(Object.create(Hud.prototype), {
      world: w, player: 0, input: { own: () => [u] }, activeType: null, buildMenu: false, placing: null, targeting: false, weaponMenu: null,
      selKey: `${u.id}`, menuItems: [], buttons: [], card: net(), menu: net(), tip: net(), tipPinned: null, tipHover: null, pressed: { key: '', at: 0, anim: '' }, issue: (c: Command) => w.step([c]),
    });
    const lit = () => {
      updateCard(hud);
      return hud.card.innerHTML.includes('autocast" data-key="' + hud.buttons.find((b: { ability?: string }) => b.ability === spell).key);
    };
    expect(lit(), spell).toBe(false);
    for (const on of [true, false, true]) {
      hud.buttons.find((b: { ability?: string }) => b.ability === spell).toggle();
      expect(lit(), spell).toBe(on);
    }
  }
});

it('the forms that walk and the Fusion are greyed for an Élémentaire in the air over the void (backlog 503)', () => {
  const w = createMatch(['dieux', 'humains'], undefined, 'les-ponts');
  const i = w.map.chasm!.findIndex((v, k) => !!v && !!w.map.chasm![k + 1] && !!w.map.chasm![k + 2]);
  const [x, y] = [(i % w.map.width) * FP + FP / 2, Math.floor(i / w.map.width) * FP + FP / 2];
  const air = w.spawn('elemair', 0, x, y);
  const mate = w.spawn('elemair', 0, x + FP, y);
  const why = (spell: string) => (card(w, [air, mate]) as { ability?: string; reason?: string }[]).find((b) => b.ability === spell)!.reason;
  expect(['formefeu', 'formeterre', 'fusion', 'formeeau'].map(why)).toEqual([...Array(3).fill('Terrain impraticable'), undefined]);
});

// Backlog 716 (the user, 29/12): the countdown in the label rebuilt the card each second and the tooltip lost its button.
// The same on computers, the mouse over it (the user, 29/12).
const RESTING_POWERS = [['obelisque', 'rappel'], ['trone', 'canonorbital'], ['artefacterie', 'artendurance'], ['centrek', 'kitdetection']];
it.each(RESTING_POWERS.flatMap(([type, power]) => [[type, power, 'tipPinned'], [type, power, 'tipHover']]))('the tooltip of a resting power stays open and in place through the countdown (%s, %s, %s)', (type, power, tip) => {
  vi.stubGlobal('document', { body: { classList: { contains: () => false } } });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('innerWidth', 844);
  vi.stubGlobal('innerHeight', 390);
  Object.assign(globalThis.window, { innerWidth: 844, innerHeight: 390 });
  const w = createMatch([(DEFS[type] as BuildingDef).faction as Faction, 'humains']);
  const b = Object.assign(w.spawn(type, 0, 40 * FP, 60 * FP), { exts: ['relais'], abilityCd: ticks(20) });
  b.spellCd.canonorbital = w.tick + ticks(20);
  for (const d of Object.values(DEFS)) if (d.kind === 'upgrade') w.players[0].upgrades[Object.keys(DEFS).find((k) => DEFS[k] === d)!] = 1;
  for (const need of ['orbecommandement', 'frigg']) w.spawn(need, 0, 80 * FP, 60 * FP);
  // The card's buttons as the browser makes them of its HTML: new ones at each rebuild, the old ones off the page.
  const list = { html: '', els: [] as object[] };
  const net = () => ({ hidden: true, innerHTML: '', style: {} as Record<string, string>, dataset: {}, classList: { toggle() {}, remove() {}, contains: () => false }, querySelector: () => null, querySelectorAll: (): object[] => [], getBoundingClientRect: () => ({ width: 200, height: 60 }) });
  const cardEl = Object.assign(net(), {
    querySelectorAll: (sel: string) => {
      if (list.html !== cardEl.innerHTML) {
        list.html = cardEl.innerHTML;
        list.els.forEach((e) => Object.assign(e, { box: { left: 0, top: 0, bottom: 0, width: 0 } }));
        list.els = [...list.html.matchAll(/<button [^>]*>/g)].map(([tag], i) => {
          const at = (n: string) => tag.match(new RegExp(` ${n}="([^"]*)"`))?.[1] ?? null;
          const el = { box: { left: 100 + 50 * i, top: 300, bottom: 340, width: 40 }, dataset: { key: at('data-key') ?? undefined, what: at('data-what') ?? undefined }, getAttribute: at, closest: () => null, getBoundingClientRect: () => el.box };
          return el;
        });
      }
      return sel === '[data-what]' ? list.els.filter((e) => (e as { dataset: { what?: string } }).dataset.what) : list.els;
    },
  });
  const hud = Object.assign(Object.create(Hud.prototype), {
    world: w, player: 0, input: { own: () => [b] }, activeType: null, buildMenu: false, placing: null, targeting: false, weaponMenu: null, mobile: tip === 'tipPinned', alt: false,
    selKey: `${b.id}`, menuItems: [], buttons: [], card: cardEl, menu: net(), tip: net(), tipPinned: null, tipHover: null, pressed: { key: '', at: 0, anim: '' }, issue: () => {},
  });
  updateCard(hud);
  const label = () => hud.buttons.find((x: { ability?: string }) => x.ability === power).label as string;
  const first = label();
  expect(first).toMatch(/recharge \d+ s/);
  hud[tip] = cardEl.querySelectorAll('[data-key]').find((e) => (e as HTMLElement).getAttribute('aria-label') === first);
  showTip(hud, hud[tip]);
  const place = { ...hud.tip.style };
  for (let i = 0; i < ticks(5); i++) {
    w.tick++;
    b.abilityCd--;
    updateCard(hud);
    expect([hud.tip.hidden, hud.tip.style]).toEqual([false, place]);
  }
  expect(label()).not.toBe(first);
  expect(hud.tip.innerHTML).toContain(label());
  vi.unstubAllGlobals();
});

// Backlog 720 (the user, 29/12: « Il faut le même code visuel pour tous les camps »): the building's powers at rest carry
// their dial, drawn round the button as the time runs.
const DRAWN_DIALS = [['centrek', zDial, ['kitdetection', 'kitinvisibilite', 'kitreparateur', 'kitpatte']], ['artefacterie', dieuxDial, ['artforce', 'artresistance', 'artagilite', 'artvitesse', 'artintelligence', 'artendurance', 'artperception', 'artpuissance']], ['tour', humainsDial, ['observation']]] as const;
it.each(DRAWN_DIALS)('the dial of a resting power is on each of its buttons, lit in proportion, and gone once ready (%s)', (type, draw, powers) => {
  const w = createMatch([(DEFS[type] as BuildingDef).faction as Faction, 'humains']);
  const b = Object.assign(w.spawn(type, 0, 40 * FP, 60 * FP), { exts: ['observation'] }); // the Tour's telescope (its Observatoire)
  for (const [k, d] of Object.entries(DEFS)) if (d.kind === 'upgrade') w.players[0].upgrades[k] = 1;
  const hud = Object.assign(Object.create(Hud.prototype), { world: w, player: 0, input: { own: () => [b] }, activeType: null, buildMenu: false, placing: null, targeting: false, weaponMenu: null, pressed: { key: '', at: 0, anim: '' }, issue: () => {}, alt: false });
  const dialled = () => ((hud.buttons = buttonsFor(hud)) as Button[]).filter((x) => buttonHtml(hud, x).includes('cd-dial')).map((x) => x.ability);
  expect(dialled()).toEqual([]);
  const full = type === 'tour' ? 35 : 10;
  for (const left of [0.9, 0.5, 0.1].map((f) => f * full)) {
    b.abilityCd = ticks(left);
    expect(dialled().sort()).toEqual([...powers].sort());
    const el = { dataset: {} as Record<string, string>, clientWidth: 60, clientHeight: 50, html: '', style: { setProperty() {} }, querySelector: () => null, insertAdjacentHTML: (_: string, html: string) => (el.html = html) };
    turnDials(hud, { querySelector: () => el } as unknown as HTMLElement);
    const all = el.html.match(el.html.includes('<g') ? /<g/g : /<(rect|circle)/g)!.length;
    expect(el.html.match(/class="on"/g)!.length).toBe(Math.round(all * (1 - left / full)));
  }
  b.abilityCd = 0;
  expect(dialled()).toEqual([]);
  // Lit from noon, clockwise: the first one is on the top edge, at or past the middle.
  expect(draw(0.04, 60, 50)).toMatch(/^<\w+ class="on"(?:><circle)? c?x="(2[4-9]|3\d)/);
});

// Its rest is set by the rooting, longer than its own (720): a dial on the wrong length stayed dark half the time.
it.each(['branche', 'protecteur', 'furieux'])('the dial of a tree just rooted again starts empty and fills to the end (%s)', (type) => {
  const w = createMatch(['dieux', 'humains']);
  w.players[0].upgrades.deracinement = 1;
  const b = w.spawn(`${type}mob`, 0, 40 * FP, 60 * FP);
  const { tx, ty } = [...Array(900).keys()].map((i) => ({ tx: 5 + 2 * (i % 30), ty: 5 + 2 * Math.floor(i / 30) })).find((t) => w.canPlace(type, t.tx, t.ty, 0, undefined, true))!;
  Object.assign(b, { x: (tx + 1) * FP, y: (ty + 1) * FP });
  for (let i = 0; i < 100 && b.def.kind !== 'building'; i++) w.step(i ? [] : [{ player: 0, kind: 'ability', ids: [b.id], name: 'enraciner', x: (tx + 1) * FP, y: (ty + 1) * FP }]);
  const dial = () => (card(w, [b]) as { ability?: string; dial?: number }[]).find((x) => x.ability === 'deraciner')!.dial;
  expect(b.type).toBe(type);
  const full = b.abilityCd;
  expect(dial()).toBeGreaterThan(0.95);
  b.abilityCd = full / 2;
  expect(dial()).toBeCloseTo(0.5, 1);
  b.abilityCd = 0;
  expect(dial()).toBeUndefined();
});

// The rest runs longer than the figure written when the power lasts (Rappel 104 s for 100): the dial must count what the
// sim counts, cast for real, or it sticks at the start (720).
const REAL_RESTS: [string, string, number, string[]?][] = [
  ['obelisque', 'rappel', 104], ['obelisque', 'rappel', 84, ['cercle']], ['obelisque', 'bouclierplasma', 110], ['orbecommandement', 'observatoire', 59],
  ['tour', 'observation', 35, ['observation']],
  ['trone', 'canonorbital', 300], ['trone', 'portedephasage', 310], ['trone', 'murenergie', 165],
  ...['kitdetection', 'kitinvisibilite', 'kitreparateur', 'kitpatte'].map((k): [string, string, number] => ['centrek', k, 10]),
  ...['artforce', 'artresistance', 'artagilite', 'artvitesse', 'artintelligence', 'artendurance', 'artperception', 'artpuissance'].map((k): [string, string, number] => ['artefacterie', k, 10]),
];
it.each(REAL_RESTS)('the dial and its seconds follow the sim’s own rest from the cast to the end (%s, %s, %i s)', (type, power, seconds, done = []) => {
  const camp = (DEFS[type] as BuildingDef).faction as Faction;
  const w = createMatch([camp, 'humains']);
  Object.assign(w.players[0], { minerals: 9999, energy: 9999 });
  for (const u of done) w.players[0].upgrades[u] = 1;
  const hq = [...w.entities.values()].find((e) => e.owner === 0 && e.def.kind === 'building')!;
  const [x, y] = [hq.x + 5 * FP, hq.y + 5 * FP];
  if (type === 'obelisque') w.spawn('orbecommandement', 0, hq.x - 8 * FP, hq.y);
  const b = Object.assign(w.spawn(type, 0, x, y), { exts: ['relais', 'porte', 'concentrateur', 'observatoire', 'observation'] });
  const target = { isdaris: 'archer', z: 'quadripode', dieux: 'thor', humains: 'serf' }[camp];
  w.spawn(target, 0, x + 3 * FP, y);
  w.step([]);
  const read = () => (card(w, [b]) as { ability?: string; dial?: number; dialSec?: number }[]).find((c) => c.ability === power)!;
  expect(read().dial).toBeUndefined();
  w.step([{ player: 0, kind: 'ability', ids: [b.id], name: power, x: power === 'bouclierplasma' ? b.x : x + 3 * FP, y }]);
  const at = w.tick;
  expect(read().dial, 'cast').toBeGreaterThan(0.99);
  expect(read().dial, 'over 1, drawn empty until it comes under').toBeLessThanOrEqual(1);
  expect(read().dialSec).toBe(seconds);
  let last = 1.001;
  for (let c = read(); c.dial !== undefined; w.step([]), c = read()) {
    expect(c.dial).toBeLessThan(last); // moves at every tick, from the first
    last = c.dial;
  }
  expect(last).toBeLessThan(0.01);
  expect(Math.abs(w.tick - at - ticks(seconds))).toBeLessThanOrEqual(2);
});

// Adrien 29/12, Q133: 1 s before it may take off again, on that button alone; in the air it is a unit, with no dial.
it('a Caserne volante just landed shows the dial on its take-off for a second, its Refuge ready', () => {
  const w = createMatch(['humains', 'z']);
  const [x, y] = [40 * FP + FP / 2, 60 * FP + FP / 2];
  const b = w.spawn('casernevol', 0, x, y);
  const dials = () => (card(w, [b]) as { ability?: string; dialSec?: number }[]).filter((c) => c.dialSec !== undefined).map((c) => [c.ability, c.dialSec]);
  b.abilityCd = ticks(1);
  expect(dials()).toEqual([]);
  b.abilityCd = 0;
  for (let i = 0; i < ticks(3) && b.def.kind === 'unit'; i++) w.step(i ? [] : [{ player: 0, kind: 'ability', ids: [b.id], name: 'atterrissage', x, y }]);
  expect(dials()).toEqual([['envol', 1]]);
  for (let i = 0; i < ticks(1); i++) w.step([]);
  expect(dials()).toEqual([]);
});

// The Cercle d'énergie shortens the Rappels to come, not the one under way: its dial went back to nothing (720).
it.each([['seen from the cast', true], ['first seen after the Cercle', false]])('a Cercle finished during a Rappel’s rest does not set its dial back (%s)', (_, seen) => {
  const w = createMatch(['isdaris', 'humains']);
  const hq = [...w.entities.values()].find((e) => e.owner === 0 && e.def.kind === 'building')!;
  const [x, y] = [hq.x + 5 * FP, hq.y + 5 * FP];
  w.spawn('orbecommandement', 0, hq.x - 8 * FP, hq.y);
  const b = w.spawn('obelisque', 0, x, y);
  const dial = () => (card(w, [b]) as { ability?: string; dial?: number }[]).find((c) => c.ability === 'rappel')!.dial;
  const cast = () => (w.spawn('archer', 0, x + 3 * FP, y), w.step([{ player: 0, kind: 'ability', ids: [b.id], name: 'rappel', x: x + 3 * FP, y }]));
  w.step([]);
  cast();
  const at = w.tick;
  let last = 1.001;
  for (let d: number | undefined = 1; d !== undefined; w.step([])) {
    if (w.tick - at === ticks(10)) w.players[0].upgrades.cercle = 1;
    if (!seen && w.tick - at < ticks(11)) continue;
    d = dial();
    if (d === undefined) break;
    expect(d).toBeLessThan(last);
    last = d;
  }
  expect(last).toBeLessThan(0.01);
  expect(Math.abs(w.tick - at - ticks(104))).toBeLessThanOrEqual(2);
  // The next one, with the Cercle from its start: its own length.
  cast();
  expect(b.abilityCd).toBeLessThanOrEqual(ticks(84));
  expect(dial()).toBeGreaterThan(0.99);
  expect(dial()).toBeLessThanOrEqual(1);
});

// Adrien's mail of 29/12: the Humains' advanced list and the Créaturium's Festin, row by row (four a row on the classic console).
describe('Adrien 29/12: rows of the classic console', () => {
  const icons = (c: Button[]) => c.map((b) => (b.blank ? '' : (b.icon ?? b.type ?? b.label)));

  it('Avancé: Forge, Alchimisterie, Marché on the first row, Créaturium and Métallurgie on the second', () => {
    const w = createMatch(['humains', 'z']);
    const serf = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'serf')!;
    expect(icons(card(w, [serf], { buildMenu: 'advanced' })).slice(0, 6)).toEqual(['forge', 'alchimisterie', 'marche', '', 'creaturium', 'metallurgie']);
  });

  it('the Créaturium: Festin opens the second row', () => {
    const w = createMatch(['humains', 'z']);
    w.spawn('grandconseil', 0, 30 * FP, 30 * FP);
    const list = icons(card(w, [w.spawn('creaturium', 0, 40 * FP, 40 * FP)]));
    expect(list.indexOf('festin') % 4).toBe(0);
    expect(list.indexOf('festin')).toBeGreaterThan(0);
  });
});
