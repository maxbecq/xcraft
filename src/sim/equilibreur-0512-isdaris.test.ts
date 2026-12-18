import { describe, expect, it } from 'vitest';
import BALANCE from '../balance.json';
import { ABILITIES, type BuildingDef, DEFS, type UnitDef, type UpgradeDef } from '../data';
import { FP, dist, ticks } from './fixed';
import { createMatch } from './setup';
import { cdOf, type Entity, type World } from './world';

// The balance designer's mail of 05/12 (« modif générales v2 »), the Isdaris part.
const unit = (t: string) => DEFS[t] as UnitDef;
const of = (w: World, owner: number, type: string) => [...w.entities.values()].filter((e) => e.owner === owner && e.type === type);
const isd = () => {
  const w = createMatch(['isdaris', 'humains']);
  w.players[0].minerals = w.players[0].energy = 50000;
  return w;
};
const run = (w: World, n: number) => {
  for (let i = 0; i < n; i++) w.step([]);
};

describe('équilibreur 05/12, Isdaris: the numbers', () => {
  it('as he set them', () => {
    expect([unit('moissonneur').hp, unit('moissonneur').shield]).toEqual([75, 0]);
    expect(unit('discobole').shield).toBe(300);
    expect([unit('baliste').hp, unit('baliste').cost]).toEqual([250, { minerals: 600, energy: 200 }]);
    expect([unit('dragon').sight, unit('dragon').cost]).toEqual([11, { minerals: 630, energy: 300 }]);
    expect(unit('chimere').cost).toEqual({ minerals: 450, energy: 350 });
    expect((DEFS.assembleur as UpgradeDef).cost).toEqual({ minerals: 250, energy: 100 });
    expect(ABILITIES.rappel.cooldown).toBe(100);
    expect(ABILITIES.disquetournoyant.damage).toBe(30);
    expect(BALANCE.rules.upgrades.cercleShield).toBe(750);
    expect(unit('espion').name).toBe('Observateur');
    expect(ABILITIES.lierportail).toMatchObject({ minerals: 200, energy: 200 });
  });
});

describe('équilibreur 05/12, Isdaris: repairs', () => {
  it('a Robot moissonneur mends another one, paying, but no building nor other machine', () => {
    const w = isd();
    const r = w.spawn('moissonneur', 0, 40 * FP, 40 * FP);
    const hurt = w.spawn('moissonneur', 0, 41 * FP, 40 * FP);
    hurt.hp = 30;
    const disc = Object.assign(w.spawn('discobole', 0, 40 * FP, 42 * FP), { hp: 50 });
    const [gate] = of(w, 0, 'obelisque');
    gate.hp -= 500;
    w.step([{ player: 0, kind: 'smart', ids: [r.id], target: disc.id, x: disc.x, y: disc.y }]);
    expect(r.order?.kind).not.toBe('repair');
    w.step([{ player: 0, kind: 'smart', ids: [r.id], target: gate.id, x: gate.x, y: gate.y }]);
    expect(r.order?.kind).not.toBe('repair');
    const m = w.players[0].minerals;
    w.step([{ player: 0, kind: 'smart', ids: [r.id], target: hurt.id, x: hurt.x, y: hurt.y }]);
    expect(r.order).toMatchObject({ kind: 'repair', target: hurt.id });
    run(w, ticks(5));
    expect(hurt.hp).toBeGreaterThan(30);
    expect(w.players[0].minerals).toBeLessThan(m);
  });
});

describe('équilibreur 05/12, Isdaris: Obélisque', () => {
  it('Rappel: aimed at a zone, 100 s of rest, 25 s less a level of Cercle d’énergie', () => {
    expect(ABILITIES.rappel.radius).toBe(BALANCE.rules.rappel.radius); // the cursor's zone
    for (const [level, rest] of [[0, 100], [1, 75], [2, 50]]) {
      const w = isd();
      const [ob] = of(w, 0, 'obelisque');
      if (level) w.players[0].upgrades.cercle = level;
      w.spawn('archer', 0, 40 * FP, 40 * FP);
      w.step([{ player: 0, kind: 'ability', ids: [ob.id], name: 'rappel', x: 40 * FP, y: 40 * FP }]);
      // Counted from the end of its 4 s of channel (general rule of the Humains lot, équilibreur 05/12).
      expect(cdOf(ob, 'rappel', w.tick), `cercle ${level}`).toBeGreaterThan(ticks(rest + 4 - 1));
      expect(cdOf(ob, 'rappel', w.tick)).toBeLessThanOrEqual(ticks(rest + 4));
    }
  });
});

describe('équilibreur 05/12, Isdaris: Disque tournoyant', () => {
  it('30 % to all round the target: allies and buildings too, not the Discobole itself', () => {
    const w = isd();
    const disc = w.spawn('discobole', 0, 40 * FP, 40 * FP);
    const t = w.spawn('legionnaire', 1, 45 * FP, 40 * FP);
    const foe = w.spawn('legionnaire', 1, 46 * FP, 40 * FP);
    const ally = w.spawn('archer', 0, 45 * FP, 41 * FP);
    const gate = w.spawn('portail', 0, 45 * FP, 38 * FP - FP / 2);
    const life = (e: Entity) => e.hp + e.shield;
    const [f0, a0, g0, d0] = [life(foe), life(ally), life(gate), life(disc)];
    w.hit(disc, t, w.weapon(disc)!);
    expect(life(foe)).toBeLessThan(f0);
    expect(life(ally)).toBeLessThan(a0);
    expect(life(gate)).toBeLessThan(g0);
    expect(life(disc)).toBe(d0);
  });
});

describe('équilibreur 05/12, Isdaris: research moved off the Orbe de commandement', () => {
  it('the Orbe keeps the Bouclier psychique and the Robots améliorés; the Canon plasma lourd is gone', () => {
    const orbe = (DEFS.orbecommandement as BuildingDef).researches!;
    expect(orbe.filter((t) => !(DEFS[t] as UpgradeDef).host)).toEqual(['bouclier1', 'bouclier2', 'bouclier3', 'robots']);
    expect(DEFS.canonlourd).toBeUndefined();
    for (const t of ['chocmental', 'boostgenetique']) {
      expect((DEFS.modlaboratoire as BuildingDef).researches).toContain(t);
      expect((DEFS[t] as UpgradeDef).requires).toEqual({ autel: 1, laboratoire: 1 });
    }
    for (const t of ['teleportrapide', 'dephasage', 'renvoi', 'omniscience']) {
      expect((DEFS.modtotem as BuildingDef).researches).toContain(t); // its Totem, point 321
      expect((DEFS[t] as UpgradeDef).requires).toEqual({ pyramide: 1, totem: 1 });
    }
    expect(DEFS.omniscience.name).toBe('Omniscience');
    expect((DEFS.omniscience as UpgradeDef).effect).toContain('Observateurs');
  });

  // In the Laboratoire itself since point 321.
  it('Choc mental in a Portail\'s Laboratoire, once the Autel stands; not before, nor at another Portail', () => {
    const w = isd();
    const portail = w.spawn('portail', 0, 40 * FP, 40 * FP);
    const bare = w.spawn('portail', 0, 50 * FP, 40 * FP);
    portail.exts.push('laboratoire');
    const lab = Object.assign(w.spawn('modlaboratoire', 0, 43 * FP, 38 * FP), { host: portail.id });
    expect(w.lacks(0, 'chocmental', undefined, lab)).toContain('Autel');
    const orbe = w.spawn('orbecommandement', 0, 60 * FP, 40 * FP);
    w.finish(orbe, 'autel');
    expect(w.lacks(0, 'chocmental', undefined, lab)).toBe('');
    expect(w.lacks(0, 'chocmental', undefined, bare)).toContain('Laboratoire');
    const m = w.players[0].minerals;
    w.step([{ player: 0, kind: 'train', ids: [lab.id], type: 'chocmental' }]);
    expect(lab.queue).toEqual(['chocmental']);
    expect(w.players[0].minerals).toBe(m - (DEFS.chocmental as UpgradeDef).cost.minerals);
  });
});

describe('équilibreur 05/12, Isdaris: Couloirs temporels to one Observateur', () => {
  const setup = () => {
    const w = isd();
    w.players[0].upgrades.couloir = 1;
    const a = Object.assign(w.spawn('espion', 0, 30 * FP, 30 * FP), { mana: 1 << 30 });
    const b = Object.assign(w.spawn('espion', 0, 30 * FP, 50 * FP), { mana: 1 << 30 });
    const c = w.spawn('espion', 0, 60 * FP, 60 * FP);
    return { w, a, b, c };
  };
  /** Sends `u` into the corridor at `by`; what its side was told meanwhile. */
  const cross = (w: World, u: Entity, by: Entity) => {
    const heard: string[] = [];
    for (let i = 0; i < ticks(5) && dist(u.x, u.y, by.x, by.y) < 10 * FP; i++) {
      w.step(i ? [] : [{ player: 0, kind: 'smart', ids: [u.id], target: by.id, x: by.x, y: by.y }]);
      heard.push(...w.events.filter((e) => e.player === 0).map((e) => e.text));
    }
    return heard;
  };

  it('two Observateurs open one each to a third: neither closes the other, both lead there', () => {
    const { w, a, b, c } = setup();
    w.castAt(a, 'couloir', c.x, c.y, c.id);
    w.castAt(b, 'couloir', c.x, c.y, c.id);
    expect(w.tunnels.length).toBe(2);
    const u = w.spawn('creature', 0, 31 * FP, 30 * FP);
    const v = w.spawn('creature', 0, 31 * FP, 50 * FP);
    cross(w, u, a);
    cross(w, v, b);
    expect(dist(u.x, u.y, c.x, c.y)).toBeLessThan(3 * FP);
    expect(dist(v.x, v.y, c.x, c.y)).toBeLessThan(3 * FP);
    // A caster's new corridor replaces only its own.
    w.castAt(a, 'couloir', b.x, b.y, b.id);
    expect(w.tunnels.filter((t) => t.a === a.id).map((t) => t.b)).toEqual([b.id]);
    expect(w.tunnels.some((t) => t.a === b.id && t.b === c.id)).toBe(true);
  });

  it('over ground no one can stand on: within 3 tiles of some, the walker lands there; further, refused and said', () => {
    for (const [hole, ok] of [[2, true], [3, false]] as const) {
      const { w, a, c } = setup();
      const [cx, cy] = [Math.floor(c.x / FP), Math.floor(c.y / FP)];
      for (let y = cy - hole; y <= cy + hole; y++) for (let x = cx - hole; x <= cx + hole; x++) w.grid.blocked[y * w.grid.width + x]++;
      w.castAt(a, 'couloir', c.x, c.y, c.id);
      const u = w.spawn('creature', 0, 31 * FP, 30 * FP);
      const heard = cross(w, u, a);
      if (ok) {
        expect(dist(u.x, u.y, c.x, c.y), `hole ${hole}`).toBeLessThan(6 * FP);
        expect(w.grid.stands(Math.floor(u.x / FP), Math.floor(u.y / FP))).toBe(true);
      } else {
        expect(dist(u.x, u.y, a.x, a.y), `hole ${hole}`).toBeLessThan(3 * FP);
        expect(heard).toContain("Couloir temporel : l'Observateur survole un terrain impraticable.");
      }
    }
  });
});

describe('équilibreur 05/12, Isdaris: Couloirs, another way out (Fable review)', () => {
  it('the latest corridor out over a chasm: a walker takes another that lands, and only then is refused', () => {
    const w = isd();
    w.players[0].upgrades.couloir = 1;
    const target = Object.assign(w.spawn('espion', 0, 40 * FP, 40 * FP), { mana: 1 << 30 });
    const good = Object.assign(w.spawn('espion', 0, 30 * FP, 60 * FP), { mana: 1 << 30 });
    const bad = Object.assign(w.spawn('espion', 0, 70 * FP, 70 * FP), { mana: 1 << 30 });
    const [bx, by] = [Math.floor(bad.x / FP), Math.floor(bad.y / FP)];
    for (let y = by - 4; y <= by + 4; y++) for (let x = bx - 4; x <= bx + 4; x++) w.grid.blocked[y * w.grid.width + x]++;
    w.castAt(good, 'couloir', target.x, target.y, target.id);
    w.castAt(bad, 'couloir', target.x, target.y, target.id);
    const u = w.spawn('creature', 0, 41 * FP, 40 * FP);
    w.step([{ player: 0, kind: 'smart', ids: [u.id], target: target.id, x: target.x, y: target.y }]);
    for (let i = 0; i < ticks(3) && dist(u.x, u.y, target.x, target.y) < 10 * FP; i++) w.step([]);
    expect(dist(u.x, u.y, good.x, good.y)).toBeLessThan(3 * FP);
  });
});

describe('équilibreur 05/12, Isdaris: linked Portails', () => {
  const link = (w: World, a: Entity, b: Entity) => w.step([{ player: 0, kind: 'ability', ids: [a.id], name: 'lierportail', x: b.x, y: b.y }]);
  const said = (w: World, text: string) => w.events.some((e) => e.text === text);

  it('« Lier à un autre portail »: 200/200, once per Portail, only to another Portail of ours, not back', () => {
    const w = isd();
    const a = w.spawn('portail', 0, 30 * FP + FP / 2, 30 * FP + FP / 2);
    const b = w.spawn('portail', 0, 70 * FP + FP / 2, 30 * FP + FP / 2);
    const c = w.spawn('portail', 0, 70 * FP + FP / 2, 70 * FP + FP / 2);
    const [orbe] = of(w, 0, 'obelisque');
    link(w, a, a);
    expect(said(w, 'Visez un autre de vos Portails.')).toBe(true);
    link(w, a, orbe);
    expect(a.portalLink).toBe(0);
    const [m, en] = [w.players[0].minerals, w.players[0].energy];
    link(w, a, b);
    expect(a.portalLink).toBe(b.id);
    expect([w.players[0].minerals, w.players[0].energy]).toEqual([m - 200, en - 200]);
    expect(cdOf(a, 'lierportail', w.tick)).toBeGreaterThan(0); // not again
    link(w, b, a);
    expect(said(w, 'Ces deux portails sont déjà liés.')).toBe(true);
    expect(b.portalLink).toBe(0);
    link(w, b, c);
    expect(b.portalLink).toBe(c.id);
    expect(w.portalNet(a).map((p) => p.id)).toEqual([a.id, b.id, c.id]);
  });

  it('a unit sent far takes the shortcut: in by the near Portail, out by the far one, on to the point', () => {
    const w = isd();
    const a = w.spawn('portail', 0, 30 * FP + FP / 2, 30 * FP + FP / 2);
    const b = w.spawn('portail', 0, 80 * FP + FP / 2, 30 * FP + FP / 2);
    link(w, a, b);
    const u = w.spawn('archer', 0, 26 * FP, 30 * FP);
    const goal = { x: 86 * FP, y: 30 * FP };
    w.step([{ player: 0, kind: 'move', ids: [u.id], ...goal }]);
    expect(u.order).toMatchObject({ kind: 'move', via: a.id, out: b.id });
    let jumped = false;
    for (let i = 0; i < ticks(20) && u.order; i++) {
      const x = u.x;
      w.step([]);
      if (u.x - x > 20 * FP) jumped = true;
    }
    expect(jumped).toBe(true);
    expect(dist(u.x, u.y, goal.x, goal.y)).toBeLessThan(2 * FP);
    // A Humains unit takes no Portail.
    const foe = w.spawn('legionnaire', 1, 26 * FP, 34 * FP);
    w.step([{ player: 1, kind: 'move', ids: [foe.id], ...goal }]);
    expect(foe.order).not.toHaveProperty('via');
  });

  it('a short walk stays a walk; sent onto a linked Portail, out by the other, and there it stops', () => {
    const w = isd();
    const a = w.spawn('portail', 0, 30 * FP + FP / 2, 30 * FP + FP / 2);
    const b = w.spawn('portail', 0, 80 * FP + FP / 2, 30 * FP + FP / 2);
    link(w, a, b);
    const u = w.spawn('archer', 0, 26 * FP, 30 * FP);
    w.step([{ player: 0, kind: 'move', ids: [u.id], x: 26 * FP, y: 36 * FP }]);
    expect(u.order).not.toHaveProperty('via');
    w.step([{ player: 0, kind: 'move', ids: [u.id], x: a.x, y: a.y }]);
    expect(u.order).toMatchObject({ via: a.id, out: b.id });
    for (let i = 0; i < ticks(10) && u.order; i++) w.step([]);
    expect(u.order).toBeNull();
    expect(dist(u.x, u.y, b.x, b.y)).toBeLessThan(4 * FP);
  });

  it('A linked to B, B to C: a unit trained at A comes out by C when the rally point is nearer C', () => {
    const w = isd();
    const a = w.spawn('portail', 0, 30 * FP + FP / 2, 30 * FP + FP / 2);
    const b = w.spawn('portail', 0, 70 * FP + FP / 2, 30 * FP + FP / 2);
    const c = w.spawn('portail', 0, 70 * FP + FP / 2, 70 * FP + FP / 2);
    link(w, a, b);
    link(w, b, c);
    a.rally = { x: 74 * FP, y: 74 * FP };
    const u = w.spawnBeside('creature', a);
    expect(dist(u.x, u.y, c.x, c.y)).toBeLessThan(3 * FP);
    a.rally = { x: 26 * FP, y: 26 * FP };
    const v = w.spawnBeside('creature', a);
    expect(dist(v.x, v.y, a.x, a.y)).toBeLessThan(3 * FP);
  });

  it('a Portail fallen: the walk goes on on foot', () => {
    const w = isd();
    const a = w.spawn('portail', 0, 30 * FP + FP / 2, 30 * FP + FP / 2);
    const b = w.spawn('portail', 0, 80 * FP + FP / 2, 30 * FP + FP / 2);
    link(w, a, b);
    const u = w.spawn('archer', 0, 26 * FP, 30 * FP);
    w.step([{ player: 0, kind: 'move', ids: [u.id], x: 86 * FP, y: 30 * FP }]);
    expect(u.order).toMatchObject({ via: a.id });
    w.remove(b);
    w.step([]);
    expect(u.order).toMatchObject({ kind: 'move', via: undefined });
  });
  it('a group of 24 sent onto a linked Portail all go through (Fable review: 16 of 24 did)', () => {
    const w = isd();
    const a = w.spawn('portail', 0, 40 * FP + FP / 2, 40 * FP + FP / 2);
    const b = w.spawn('portail', 0, 80 * FP + FP / 2, 40 * FP + FP / 2);
    link(w, a, b);
    const group: Entity[] = [];
    for (let i = 0; i < 24; i++) group.push(w.spawn('archer', 0, (30 + (i % 6)) * FP, (36 + Math.floor(i / 6) * 2) * FP));
    w.step([{ player: 0, kind: 'smart', ids: group.map((e) => e.id), target: a.id, x: a.x, y: a.y }]);
    for (let i = 0; i < ticks(40) && group.some((e) => e.order); i++) w.step([]);
    expect(group.filter((e) => dist(e.x, e.y, b.x, b.y) < 8 * FP).length).toBe(24);
  });

  it('the first Portail out of reach (walled in): the unit gives up the shortcut and walks', () => {
    const w = isd();
    const a = w.spawn('portail', 0, 40 * FP + FP / 2, 40 * FP + FP / 2);
    const b = w.spawn('portail', 0, 80 * FP + FP / 2, 40 * FP + FP / 2);
    link(w, a, b);
    for (let y = 37; y <= 43; y++) for (let x = 37; x <= 43; x++) if (Math.max(Math.abs(x - 40), Math.abs(y - 40)) >= 2) w.grid.blocked[y * w.grid.width + x]++;
    const u = w.spawn('archer', 0, 30 * FP, 40 * FP);
    w.step([{ player: 0, kind: 'move', ids: [u.id], x: 86 * FP, y: 40 * FP }]);
    expect(u.order).toMatchObject({ via: a.id });
    for (let i = 0; i < ticks(30) && u.order && 'via' in u.order && u.order.via; i++) w.step([]);
    expect(u.order).toMatchObject({ kind: 'move', via: undefined });
  });

  it('out by the linked Portail on the side of the producer’s rally point', () => {
    const w = isd();
    const a = w.spawn('portail', 0, 30 * FP + FP / 2, 30 * FP + FP / 2);
    const b = w.spawn('portail', 0, 70 * FP + FP / 2, 30 * FP + FP / 2);
    link(w, a, b);
    b.rally = { x: 50 * FP, y: 30 * FP }; // the exit's own rally point, toward the west
    a.rally = { x: 90 * FP, y: 30 * FP };
    const u = w.spawnBeside('creature', a);
    expect(u.x).toBeGreaterThan(b.x);
  });
});


describe('réponses de l’équilibreur du 06/12, Portails liés', () => {
  const link = (w: World, a: Entity, b: Entity) => w.step([{ player: 0, kind: 'ability', ids: [a.id], name: 'lierportail', x: b.x, y: b.y }]);

  it('question 26: an attack-move takes the shortcut too, a patrol does not', () => {
    const w = isd();
    const a = w.spawn('portail', 0, 30 * FP + FP / 2, 30 * FP + FP / 2);
    const b = w.spawn('portail', 0, 80 * FP + FP / 2, 30 * FP + FP / 2);
    link(w, a, b);
    const u = w.spawn('archer', 0, 26 * FP, 30 * FP);
    const goal = { x: 86 * FP, y: 30 * FP };
    w.step([{ player: 0, kind: 'attack', ids: [u.id], ...goal }]);
    expect(u.order).toMatchObject({ kind: 'attackMove', via: a.id, out: b.id });
    let jumped = false;
    for (let i = 0; i < ticks(20) && u.order; i++) {
      const x = u.x;
      w.step([]);
      if (u.x - x > 20 * FP) jumped = true;
    }
    expect(jumped).toBe(true);
    expect(dist(u.x, u.y, goal.x, goal.y)).toBeLessThan(2 * FP);
    const v = w.spawn('archer', 0, 26 * FP, 34 * FP);
    w.step([{ player: 0, kind: 'patrol', ids: [v.id], ...goal }]);
    expect(v.order).not.toHaveProperty('via');
  });

  it('question 27: its partner destroyed, a Portail may bind itself again, at the same price', () => {
    const w = isd();
    const a = w.spawn('portail', 0, 30 * FP + FP / 2, 30 * FP + FP / 2);
    const b = w.spawn('portail', 0, 70 * FP + FP / 2, 30 * FP + FP / 2);
    const c = w.spawn('portail', 0, 70 * FP + FP / 2, 70 * FP + FP / 2);
    link(w, a, b);
    expect(cdOf(a, 'lierportail', w.tick)).toBeGreaterThan(0);
    b.hp = 0;
    run(w, 2);
    expect(w.entities.has(b.id)).toBe(false);
    expect(a.portalLink).toBe(0);
    expect(cdOf(a, 'lierportail', w.tick)).toBe(0);
    const m = w.players[0].minerals;
    link(w, a, c);
    expect(a.portalLink).toBe(c.id);
    expect(w.players[0].minerals).toBe(m - 200);
  });

  const pair = () => {
    const w = isd();
    const a = w.spawn('portail', 0, 30 * FP + FP / 2, 30 * FP + FP / 2);
    const b = w.spawn('portail', 0, 80 * FP + FP / 2, 30 * FP + FP / 2);
    link(w, a, b);
    return { w, a, b };
  };
  const jumpTick = (w: World, u: Entity, limit: number) => {
    for (let i = 0; i < limit && u.order; i++) {
      const x = u.x;
      w.step([]);
      if (u.x - x > 20 * FP) return i;
    }
    return -1;
  };

  it('an attack-move given during a walk elsewhere goes straight for the Portail (Fable review)', () => {
    const { w, a } = pair();
    const u = w.spawn('archer', 0, 26 * FP, 30 * FP);
    w.step([{ player: 0, kind: 'move', ids: [u.id], x: 26 * FP, y: 60 * FP }]);
    run(w, 10);
    w.step([{ player: 0, kind: 'attack', ids: [u.id], x: 86 * FP, y: 30 * FP }]);
    expect(u.order).toMatchObject({ via: a.id });
    const at = jumpTick(w, u, ticks(30));
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(ticks(10));
  });

  it('the Portail out fallen during an attack-move: on foot to the point', () => {
    const { w, a, b } = pair();
    const u = w.spawn('archer', 0, 26 * FP, 30 * FP);
    w.step([{ player: 0, kind: 'attack', ids: [u.id], x: 86 * FP, y: 30 * FP }]);
    expect(u.order).toMatchObject({ via: a.id });
    w.remove(b);
    w.step([]);
    expect(u.order).toMatchObject({ kind: 'attackMove', via: undefined });
  });

  it('a foe met and lost on the way: the shortcut is taken up again, without the chase\'s old way', () => {
    const { w, a } = pair();
    const u = w.spawn('archer', 0, 26 * FP, 30 * FP);
    w.step([{ player: 0, kind: 'attack', ids: [u.id], x: 86 * FP, y: 30 * FP }]);
    const foe = w.spawn('serf', 1, 26 * FP, 37 * FP);
    run(w, 20);
    expect(u.order).toMatchObject({ kind: 'attackMove', target: foe.id, via: a.id });
    w.remove(foe);
    const at = jumpTick(w, u, ticks(30));
    expect(at).toBeGreaterThan(0);
    expect(at).toBeLessThan(ticks(3));
  });
});
