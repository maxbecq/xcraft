import { describe, expect, it } from 'vitest';
import { type BuildingDef, DEFS, FACTIONS, type Faction, type UnitDef } from '../data';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Command, Entity, World } from '../sim/world';

// hud-card.ts listens for keys as it loads: a bare window is enough to read the cards without a page.
(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { Hud } = await import('./hud');
const { buttonsFor, updateCard } = await import('./hud-card');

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
