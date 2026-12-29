import { describe, expect, it } from 'vitest';
import BALANCE from '../balance.json';
import { ABILITIES, FACTIONS } from '../data';
import { recharge } from '../sim/abilities';
import { FP, ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Entity, World } from '../sim/world';

// hud-card.ts listens for keys as it loads: a bare window is enough to read the cards without a page.
(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { Hud } = await import('./hud');
const { buttonsFor, rechargeText, showsTree } = await import('./hud-card');
const { updateGrid } = await import('./hud-place');
const { secondsLeft } = await import('./hud-panel');
const { materialisationReady } = await import('./hud-toasts');

const hud = (w: World, selected: Entity[], buildMenu: false | 'basic' | 'advanced' = false, alt = true) =>
  Object.assign(Object.create(Hud.prototype), { world: w, player: 0, input: { own: () => selected }, activeType: null, buildMenu, placing: null, targeting: false, weaponMenu: null, issue: () => {}, alt }) as InstanceType<typeof Hud>;
// The Obélisque's tree (backlog 146) is the experimental interface's: these cards are read there unless told otherwise.
const card = (w: World, selected: Entity[], buildMenu: false | 'basic' | 'advanced' = false, alt = true) =>
  buttonsFor(hud(w, selected, buildMenu, alt)) as { label: string; icon?: string; type?: string; key: string; recharge?: number; reason?: string; side?: boolean; dial?: number }[];
const REST = BALANCE.rules.materialisation.cooldown as Record<string, number>;

// Backlog 139: the Obélisque's rest after a materialisation was invisible.
describe('Matérialisation : sa recharge à l’écran', () => {
  const world = () => {
    const w = createMatch(['isdaris', 'humains']);
    for (const e of [...w.entities.values()]) if (e.type === 'obelisque') w.remove(e);
    // Two zones apart: each Obélisque its own slot (backlog 515).
    const obs = [0, 1].map((k) => w.spawn('obelisque', 0, (30 + 50 * k) * FP, 30 * FP));
    return { w, obs };
  };
  // Beside the tree (backlog 146): the rest alone, greyed, while it lasts.
  const label = (w: World, sel: Entity[]) => card(w, sel).find((b) => b.label.startsWith('Matérialiser'))?.label;

  it('le bouton dit les secondes restantes de l’Obélisque prêt le plus tôt', () => {
    const { w, obs } = world();
    expect(label(w, obs)).toBeUndefined();
    obs[0].spellCd.materialisation = w.tick + ticks(42);
    expect(label(w, [obs[0]])).toBe('Matérialiser (recharge 42 s)');
    // One of the selection ready: no rest to show.
    expect(label(w, obs)).toBeUndefined();
    obs[1].spellCd.materialisation = w.tick + ticks(10) - 3;
    expect(label(w, obs)).toBe('Matérialiser (recharge 10 s)');
  });

  // Backlog 146: an Obélisque picked shows its build tree at once, its own commands beside it.
  it('l’Obélisque sélectionné : son arbre tout de suite, ses commandes à côté', () => {
    const { w, obs } = world();
    const bs = card(w, [obs[0]]);
    const tree = bs.filter((b) => !b.side);
    const side = bs.filter((b) => b.side);
    expect(tree.map((b) => b.icon)).toContain('portail');
    expect(tree.some((b) => b.label === 'Autres commandes')).toBe(false);
    expect(side.map((b) => b.icon)).toContain('moissonneur');
    expect(side.some((b) => b.label.startsWith('Rappel'))).toBe(true);
    // Rappel on R, the Récepteur moved to G (the user's choice, backlog 146); no key pressed twice.
    expect(side.find((b) => b.label.startsWith('Rappel'))!.key).toBe('R');
    expect(tree.find((b) => b.icon === 'recepteur')!.key).toBe('G');
    expect(side.some((b) => b.type === 'cercle')).toBe(false); // at the Orbe de commandement (521)
    // Every command keeps its own key: none taken away by the tree.
    expect(bs.filter((b) => !b.key).map((b) => b.label)).toEqual([]);
    const keys = bs.map((b) => b.key).filter(Boolean);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it('la liste à matérialiser donne la recharge de chaque bâtiment, la même avec le Cercle', () => {
    const { w, obs } = world();
    const listed = [...card(w, obs, 'basic'), ...card(w, obs, 'advanced')].filter((b) => b.icon && !b.side);
    expect(listed.length).toBeGreaterThan(0);
    for (const b of listed) expect(b.recharge, b.icon).toBe(REST[b.icon!]);
    w.players[0].upgrades.cercle = 1;
    for (const b of card(w, obs, 'basic').filter((b) => b.icon && !b.side)) expect(b.recharge, b.icon).toBe(REST[b.icon!]);
    expect(rechargeText(17.5)).toBe('↻ recharge 17,5 s');
    expect(rechargeText(30)).toBe('↻ recharge 30 s');
  });

  // The user, 10/12: at rest, the buildings in its list greyed with the rest's dial, as a spell's button.
  it('Obélisque en recharge : chaque bâtiment de sa liste grisé, avec le cadran', () => {
    const { w, obs } = world();
    const tree = (sel: Entity[]) => card(w, sel, 'basic').filter((b) => b.icon && !b.side) as { reason?: string; dial?: number }[];
    expect(tree([obs[0]]).some((b) => b.dial)).toBe(false);
    obs[0].spellCd.materialisation = w.tick + ticks(20);
    const resting = tree([obs[0]]);
    expect(resting.length).toBeGreaterThan(0);
    for (const b of resting) {
      expect(b.reason).toBeTruthy();
      expect(b.dial).toBeGreaterThan(0);
    }
    // Another Obélisque ready: the list stays open, no dial.
    expect(tree(obs).some((b) => b.dial || b.reason === 'Matérialisation en recharge')).toBe(false);
  });

  it('un Émetteur dans la zone (515) : combien de matérialisations sont prêtes, la recharge quand aucune', () => {
    const { w, obs } = world();
    const emetteur = w.spawn('emetteur', 0, 38 * FP, 30 * FP);
    expect(w.matSlots(obs[0])).toEqual([obs[0], emetteur]);
    obs[0].spellCd.materialisation = w.tick + ticks(20);
    expect(label(w, [obs[0]])).toBe('Matérialiser : 1/2 prêtes');
    emetteur.spellCd.materialisation = w.tick + ticks(8);
    expect(label(w, [obs[0]])).toBe('Matérialiser : 0/2 prêtes (recharge 8 s)');
  });

  // Point 321 (le mail du 12/12) : plus d'onglets « Unités » ni « Recherches » au Portail, ses recherches au Laboratoire.
  it('le Portail : ses unités à plat, ses extensions, ni « Unités » ni « Recherches »', () => {
    const w = createMatch(['isdaris', 'humains']);
    const portail = w.spawn('portail', 0, 30 * FP, 30 * FP);
    portail.exts.push('laboratoire');
    const bs = card(w, [portail]);
    expect(bs.some((b) => b.label === 'Unités' || b.label === 'Recherches')).toBe(false);
    expect(bs.some((b) => b.icon === 'archer')).toBe(true);
    expect(bs.some((b) => b.type?.startsWith('portailatk'))).toBe(false);
    const keys = bs.map((b) => b.key).filter(Boolean);
    expect(new Set(keys).size).toBe(keys.length);
  });

  // Point 469 (the user, 22/12): the Robot moissonneur raises nothing.
  it('le Robot moissonneur n’a plus de bouton Construire ; le Serf garde le sien', () => {
    const w = createMatch(['isdaris', 'humains']);
    const robot = w.spawn('moissonneur', 0, 30 * FP, 30 * FP);
    expect(card(w, [robot], false, false).map((b) => b.label)).toContain('Réparer');
    for (const alt of [false, true]) for (const menu of [false, 'basic'] as const) expect(card(w, [robot], menu, alt).some((b) => ['Construire', 'Avancé'].includes(b.label) || b.icon)).toBe(false);
    // On a phone too (596).
    const touch = (e: Entity, player: number) => buttonsFor(Object.assign(hud(w, [e], false, true), { player, mobile: true })).map((b) => (b as { label: string }).label);
    expect(touch(robot, 0)).toContain('Réparer');
    expect(touch(robot, 0)).not.toContain('Construire');
    const serf = w.spawn('serf', 1, 40 * FP, 40 * FP);
    expect(touch(serf, 1)).toContain('Construire');
    const h = hud(w, [serf], false, false);
    Object.assign(h, { player: 1 });
    expect(buttonsFor(h).some((b) => b.label === 'Construire')).toBe(true);
  });

  // The user's remark on 0.9.214: the tree is the experimental interface's; the classic one keeps its grid, every side.
  it('en gameplay classique, aucun camp n’affiche l’arbre : la grille, Matérialiser ouvre la liste', () => {
    const w = createMatch(['isdaris', 'humains', 'z', 'dieux']);
    const builders = [['obelisque', 0], ['moissonneur', 0], ['serf', 1], ['drone', 2], ['gaia', 3]] as const;
    for (const [type, owner] of builders) {
      const e = w.spawn(type, owner, 30 * FP, 30 * FP);
      for (const menu of [false, 'basic', 'advanced'] as const) {
        const h = hud(w, [e], menu, false);
        Object.assign(h, { player: owner });
        const bs = buttonsFor(h) as { side?: boolean }[];
        expect(showsTree(h), `${type} ${menu}`).toBe(false);
        expect(bs.some((b) => b.side), `${type} ${menu}`).toBe(false);
      }
    }
    const obs = w.spawn('obelisque', 0, 50 * FP, 30 * FP);
    const h = hud(w, [obs], false, false);
    const mat = (buttonsFor(h) as { label: string; key: string; action: () => void }[]).find((b) => b.label.startsWith('Matérialiser'))!;
    expect(mat.key).toBe('B');
    mat.action();
    expect(h.buildMenu).toBe('basic');
    expect(showsTree(h)).toBe(false);
    // The experimental interface keeps its tree.
    expect(showsTree(hud(w, [obs], 'basic', true))).toBe(true);
  });

  it('une seule alerte « Matérialisation prête » par passage à prêt, pour ses Obélisques seulement', () => {
    const { w, obs } = world();
    const foe = w.spawn('obelisque', 1, 60 * FP, 60 * FP);
    // Two ready on the same tick, one later, the enemy's in between.
    obs[0].spellCd.materialisation = obs[1].spellCd.materialisation = w.tick + 5;
    foe.spellCd.materialisation = w.tick + 8;
    const late = w.tick + 12;
    const said: number[] = [];
    for (let i = 0; i < 20; i++) {
      if (w.tick === 6) obs[0].spellCd.materialisation = late;
      w.step([]);
      for (const ev of materialisationReady(w, 0)) {
        expect(ev).toEqual({ player: 0, kind: 'done', text: 'Matérialisation prête.' });
        said.push(w.tick);
      }
    }
    expect(said).toEqual([5, 12]);
  });

  // The game's seconds are TICK_RATE / GAME_SPEED ticks, not ticks(1) (14): a 42 s rest showed 43 s.
  it('compte les secondes du jeu : une recharge de 42 s affiche 42 s', () => {
    for (const s of [1, 10, 12.5, 30, 42, 60]) expect(secondsLeft(ticks(s)), String(s)).toBe(Math.ceil(s));
    expect(secondsLeft(1)).toBe(1);
  });
});

describe('La grille de pose', () => {
  /** The tiles the grid shows green, for this selection. */
  const green = (w: World, selected: Entity[], type: string) => {
    let fits = (_x: number, _y: number) => false;
    const h = Object.assign(hud(w, selected), { placing: type, map: w.map, input: { own: () => selected, groundAt: () => null }, grid: { wells() {}, cellsAt: (_cx: number, _cy: number, _r: number, f: typeof fits) => (fits = f) } });
    Object.assign(globalThis, { innerWidth: 0, innerHeight: 0 });
    updateGrid(h as never, type, { x: 40, z: 40 } as never);
    return fits;
  };

  it('515 : verte dans la zone des Obélisques sélectionnés seulement', () => {
    const w = createMatch(['isdaris', 'humains']);
    for (const e of [...w.entities.values()]) if (e.owner === 0) w.remove(e);
    const [near, far] = [40, 90].map((y) => w.spawn('obelisque', 0, 40 * FP, y * FP));
    for (const type of ['emetteur', 'portail']) {
      expect([green(w, [near], type)(44, 40), green(w, [near], type)(44, 90)], type).toEqual([true, false]);
      expect([green(w, [near, far], type)(44, 40), green(w, [near, far], type)(44, 90)], type).toEqual([true, true]);
    }
  });

  it('un drone Z : verte sur son creep seulement', () => {
    const w = createMatch(['z', 'humains']);
    const drone = [...w.entities.values()].find((e) => e.type === FACTIONS.z.worker && e.owner === 0)!;
    w.spawn('podsup', 0, 60 * FP, 60 * FP);
    const fits = green(w, [drone], 'centresocles');
    expect([fits(63, 60), fits(75, 60)]).toEqual([true, false]);
    expect(w.grid.open(75, 60)).toBe(true);
  });
});

// Backlog 720 (the user, 29/12): the Rappel's dial on every Isdaris building's power that rests, as long as the sim sets it.
describe('Le cadran de recharge sur les pouvoirs de bâtiment isdaris', () => {
  const w = createMatch(['isdaris', 'humains']);
  w.players[0].upgrades.observatoire = 1;
  for (const [type, exts, power] of [['trone', ['relais'], 'canonorbital'], ['trone', ['porte'], 'portedephasage'], ['trone', ['concentrateur'], 'murenergie'], ['orbecommandement', ['observatoire'], 'observatoire'], ['obelisque', [], 'bouclierplasma']] as const)
    it.each([true, false])(`${power} (alternative : %s)`, (alt) => {
      const b = Object.assign(w.spawn(type, 0, 40 * FP, 60 * FP), { exts: [...exts] });
      w.spawn('orbecommandement', 0, 80 * FP, 60 * FP);
      const button = () => buttonsFor(hud(w, [b], false, alt)).find((x) => x.ability === power)!;
      expect(button().dial).toBeUndefined();
      const ab = ABILITIES[power], full = recharge(power, ab);
      const left = Math.round(full / 2);
      b.spellCd[power] = w.tick + left;
      b.plasmaCd = b.abilityCd = left;
      expect(button().dial).toBeCloseTo(0.5, 2);
      expect(button().dialSec).toBe(secondsLeft(left));
    });
});
