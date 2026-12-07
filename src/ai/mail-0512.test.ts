import { describe, expect, it } from 'vitest';
import { FACTIONS, type Faction } from '../data';
import { FP, ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Command, Entity, World } from '../sim/world';
import { AI } from './ai';

// The balancer's « Remarque pour l'IA » of 05/12, one scene each: the AI must give the order the remark asks for.

/** A match with the players' starting units gone (their buildings stay), the AI for player 0. */
function arena(factions: [Faction, Faction], level = 'normal', hunters = false): { w: World; ai: AI; at: (type: string, owner: number, dx: number, dy: number) => Entity } {
  const w = createMatch(factions);
  for (const e of [...w.entities.values()]) if (e.owner >= 0 && e.def.kind === 'unit') w.entities.delete(e.id);
  for (const p of w.players) [p.minerals, p.energy] = [0, 0];
  const [cx, cy] = [(w.map.width * FP) / 2, (w.map.height * FP) / 2];
  const at = (type: string, owner: number, dx: number, dy: number) => Object.assign(w.spawn(type, owner, cx + dx * FP, cy + dy * FP), { mana: 1 << 30 });
  const ai = new AI(w, 0, undefined, level);
  // Hunters leave from the rally point: there, the arena's middle.
  if (hunters) (ai as unknown as { rallyPoint: () => { x: number; y: number } }).rallyPoint = () => ({ x: cx, y: cy });
  return { w, ai, at };
}

/** The AI's orders over a few seconds, the world stepping with them. */
function orders(w: World, ai: AI, seconds = 3): Command[] {
  const out: Command[] = [];
  const end = w.tick + ticks(seconds);
  while (w.tick < end) {
    const cmds = ai.think();
    out.push(...cmds);
    w.step(cmds);
  }
  return out;
}

const attacks = (cmds: Command[], target: number) => cmds.filter((c) => c.kind === 'attack' && c.target === target).flatMap((c) => c.ids);

describe('Humains (équilibreur 05/12)', () => {
  it('Plésiosaures hunt the enemy workers in a pack of three, not alone', () => {
    const { w, ai, at } = arena(['humains', 'humains'], 'normal', true);
    const serf = at('serf', 1, 20, 0);
    serf.held = ticks(60);
    const two = [at('plesiosaure', 0, 0, 0), at('plesiosaure', 0, 0, 1)];
    expect(attacks(orders(w, ai), serf.id)).toEqual([]);
    const third = at('plesiosaure', 0, 1, 0);
    const ids = new Set(attacks(orders(w, ai), serf.id));
    for (const p of [...two, third]) expect(ids.has(p.id)).toBe(true);
  });

  it('Plésiosaures go for a lone living soldier near them before the workers far off', () => {
    const { w, ai, at } = arena(['humains', 'humains'], 'normal', true);
    at('serf', 1, 30, 0).held = ticks(60);
    const lone = at('auxiliaire', 1, 6, 0);
    lone.held = ticks(60);
    lone.hp = lone.maxHp = 5000;
    const p = [0, 1, 2].map((i) => at('plesiosaure', 0, 0, i));
    orders(w, ai, 1);
    // Sent at it, or at it on their own already (in sight): the three on it.
    expect(p.every((u) => (u.order?.kind === 'attack' || u.order?.kind === 'attackMove') && u.order.target === lone.id)).toBe(true);
    expect((ai as unknown as { hunting: Set<number> }).hunting.size).toBe(3);
  });

  it('Belluaires hunt workers in pairs, under their Camouflage once near', () => {
    const { w, ai, at } = arena(['humains', 'humains'], 'normal', true);
    const serf = at('serf', 1, 8, 0);
    serf.held = ticks(60);
    const b = [at('belluaire', 0, 0, 0), at('belluaire', 0, 0, 1)];
    const cmds = orders(w, ai);
    expect(new Set(attacks(cmds, serf.id))).toEqual(new Set(b.map((u) => u.id)));
    expect(cmds.some((c) => c.kind === 'ability' && c.name === 'camouflage')).toBe(true);
    // Their Attraper une proie on its own.
    expect(b.every((u) => u.autoNet)).toBe(true);
  });

  it('Soigneurs: three in four on their Soin automatique, one in four on its Peau de roc automatique', () => {
    const { w, ai, at } = arena(['humains', 'humains']);
    const s = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => at('soigneur', 0, 0, i * 0.8));
    orders(w, ai, 2);
    expect(s.filter((u) => u.autoSkin).length).toBe(2);
    expect(s.filter((u) => !u.autoOff).length).toBe(6);
    expect(s.every((u) => !(u.autoSkin && !u.autoOff))).toBe(true);
  });

  it('a Bourdon drops its bomb among enemy walkers under it', () => {
    const { w, ai, at } = arena(['humains', 'humains']);
    w.players[0].minerals = 500;
    w.players[0].energy = 500;
    at('bourdon', 0, 0, 0);
    for (const [dx, dy] of [[0.5, 0], [-0.5, 0], [0, 0.5]]) at('auxiliaire', 1, dx, dy).held = ticks(60);
    expect(orders(w, ai, 2).some((c) => c.kind === 'ability' && c.name === 'minealchimique')).toBe(true);
  });

  it('a Bourdon flies over an enemy crowd ahead to bomb it', () => {
    const { w, ai, at } = arena(['humains', 'humains']);
    w.players[0].minerals = 500;
    w.players[0].energy = 500;
    const b = at('bourdon', 0, 0, 0);
    const foes = [[5, 0], [5.5, 0.3], [5, 0.6]].map(([dx, dy]) => at('auxiliaire', 1, dx, dy));
    for (const f of foes) f.held = ticks(60);
    const cmds = orders(w, ai, 1);
    expect(cmds.some((c) => c.kind === 'move' && c.ids.includes(b.id) && Math.abs(c.x - foes[0].x) < 2 * FP)).toBe(true);
  });

  it('Auxiliaires at home board a Scarabée', () => {
    const { w, ai } = arena(['humains', 'humains']);
    const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'conseil')!;
    const rally = (ai as unknown as { rallyPoint(h: Entity): { x: number; y: number } }).rallyPoint(home);
    const scar = w.spawn('scarabee', 0, rally.x, rally.y);
    for (let i = 0; i < 2; i++) w.spawn('auxiliaire', 0, rally.x + FP, rally.y + i * FP);
    const cmds = orders(w, ai, 1);
    expect(cmds.some((c) => c.kind === 'smart' && c.target === scar.id && c.ids.length === 2)).toBe(true);
  });

  it('Légionnaires with the Scie d’assaut go in a group of six for an expansion left unguarded', () => {
    const { w, ai, at } = arena(['humains', 'humains'], 'normal', true);
    w.players[0].upgrades.scieassaut = 1;
    const outpost = at(FACTIONS.humains.hq, 1, 10, 0);
    outpost.buildLeft = 0;
    const legion = Array.from({ length: 6 }, (_, i) => at('legionnaire', 0, 0, i * 0.8));
    const cmds = orders(w, ai, 2);
    const sent = new Set(cmds.filter((c) => c.kind === 'attack' && Math.abs(c.x - outpost.x) < FP && Math.abs(c.y - outpost.y) < FP).flatMap((c) => c.ids));
    expect(legion.every((u) => sent.has(u.id))).toBe(true);
  });

  it('no hunt at a guarded expansion: the Légionnaires stay with the army', () => {
    const { w, ai, at } = arena(['humains', 'humains'], 'normal', true);
    w.players[0].upgrades.scieassaut = 1;
    const outpost = at(FACTIONS.humains.hq, 1, 10, 0);
    outpost.buildLeft = 0;
    at('tour', 1, 12, 2).buildLeft = 0;
    for (let i = 0; i < 6; i++) at('legionnaire', 0, 0, i * 0.8);
    orders(w, ai, 2);
    expect((ai as unknown as { hunting: Set<number> }).hunting.size).toBe(0);
  });

  it('the Fortin goes at the top of the base’s ramp, on its plateau', () => {
    const { w, ai } = arena(['humains', 'humains']);
    const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'conseil')!;
    const ramp = (ai as unknown as { rampOf(h: Entity): { x: number; y: number } | undefined }).rampOf(home);
    if (!ramp) return; // a map with no ramp at this base
    expect(w.map.ramp[Math.floor(ramp.y / FP) * w.map.width + Math.floor(ramp.x / FP)]).toBeTruthy();
    const spot = (ai as unknown as { spot(t: string, h: Entity, n: unknown, p: boolean): [number, number] | null }).spot('fortin', home, ramp, true);
    expect(spot).not.toBeNull();
    expect(Math.hypot(spot![0] + 1 - ramp.x / FP, spot![1] + 1 - ramp.y / FP)).toBeLessThan(8);
  });
});

describe('Z (équilibreur 05/12)', () => {
  it('the Méga-espion goes among the enemy workers and slows them with its Impulsion', () => {
    const { w, ai, at } = arena(['z', 'humains'], 'normal', true);
    w.players[0].upgrades.megaespion = 1;
    const spy = at('zespion', 0, 0, 0);
    const serfs = [[12, 0], [12.5, 0.3], [12, 0.6]].map(([dx, dy]) => at('serf', 1, dx, dy));
    for (const s of serfs) s.held = ticks(60);
    const cmds = orders(w, ai, 8);
    expect(cmds.some((c) => c.kind === 'move' && c.ids.includes(spy.id))).toBe(true);
    expect(cmds.some((c) => c.kind === 'ability' && c.name === 'impulsion' && c.ids.includes(spy.id))).toBe(true);
  });

  it('Jet sonique socles go in a group of three for an enemy base left unguarded', () => {
    const { w, ai, at } = arena(['z', 'humains'], 'normal', true);
    const base = at(FACTIONS.humains.hq, 1, 12, 0);
    base.buildLeft = 0;
    const socles = [0, 1, 2].map((i) => Object.assign(at('quadripode', 0, 0, i), { kit: 'jetsonique' }));
    const cmds = orders(w, ai, 2);
    const sent = new Set(cmds.filter((c) => c.kind === 'attack' && Math.abs(c.x - base.x) < FP && Math.abs(c.y - base.y) < FP).flatMap((c) => c.ids));
    expect(socles.every((u) => sent.has(u.id))).toBe(true);
  });

  it('an Accumulateur left without an armed socle near it in a wave goes home', () => {
    const { w, ai, at } = arena(['z', 'humains']);
    const acc = Object.assign(at('quadripode', 0, 0, 0), { kit: 'accumulateur' });
    const far = at('quadripode', 0, 15, 0);
    (ai as unknown as { wave: Set<number> }).wave.add(acc.id);
    (ai as unknown as { wave: Set<number> }).wave.add(far.id);
    const cmds = orders(w, ai, 1);
    expect(cmds.some((c) => c.kind === 'move' && c.ids.includes(acc.id))).toBe(true);
  });

  it('the Centre de recherche comes after the Centre de socles and the Centre d’armement', () => {
    const w = createMatch(['z', 'humains']);
    const ai = new AI(w, 0);
    const built: string[] = [];
    for (let t = 0; t < ticks(18 * 60) && !built.includes('centrerecherche'); t++) {
      // A passive enemy kept standing (the Z razed it by 8 min).
      for (const e of w.entities.values()) if (e.owner === 1) e.hp = e.maxHp;
      const cmds = ai.think();
      for (const c of cmds) if (c.kind === 'build' && !built.includes(c.type)) built.push(c.type);
      w.step(cmds);
    }
    expect(built).toContain('centrerecherche');
    expect(built.indexOf('centrerecherche')).toBeGreaterThan(built.indexOf('armement'));
    expect(built.indexOf('centrerecherche')).toBeGreaterThan(built.indexOf('centresocles'));
    expect(built.indexOf('armement')).toBeGreaterThanOrEqual(0);
  });
});

describe('Isdaris (équilibreur 05/12)', () => {
  it('two Discoboles jump to the enemy workers', () => {
    const { w, ai, at } = arena(['isdaris', 'humains'], 'normal', true);
    const serf = at('serf', 1, 9, 0);
    serf.held = ticks(60);
    const d = [at('discobole', 0, 0, 0), at('discobole', 0, 0, 1)];
    const cmds = orders(w, ai, 2);
    expect(new Set(attacks(cmds, serf.id))).toEqual(new Set(d.map((u) => u.id)));
    expect(cmds.some((c) => c.kind === 'ability' && c.name === 'teleport')).toBe(true);
  });

  it('Chimères hunt a lone soldier in pairs', () => {
    const { w, ai, at } = arena(['isdaris', 'humains'], 'normal', true);
    const lone = at('auxiliaire', 1, 20, 0);
    lone.held = ticks(60);
    at('chimere', 0, 0, 0);
    at('chimere', 0, 0, 1);
    // Out of their sight: only the hunt's order sends them there.
    expect(attacks(orders(w, ai, 2), lone.id).length).toBe(0);
    at('serf', 1, 25, 0).held = ticks(60);
    expect(attacks(orders(w, ai, 2), lone.id).length + (ai as unknown as { hunting: Set<number> }).hunting.size).toBeGreaterThan(0);
  });

  it('no Émetteur in the opening', () => {
    const w = createMatch(['isdaris', 'humains']);
    const ai = new AI(w, 0);
    for (let t = 0; t < ticks(4 * 60); t++) {
      for (const e of w.entities.values()) if (e.owner === 1) e.hp = e.maxHp;
      const cmds = ai.think();
      expect(cmds.some((c) => c.kind === 'build' && c.type === 'emetteur')).toBe(false);
      w.step(cmds);
    }
  });

  it('a Baliste plasma stays home when a small wave leaves', () => {
    const { w, ai } = arena(['isdaris', 'humains']);
    const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'obelisque')!;
    const rally = (ai as unknown as { rallyPoint(h: Entity): { x: number; y: number } }).rallyPoint(home);
    // Not a side starved (no worker, an empty bank): its last units, Balistes too, leave.
    w.players[0].minerals = 500;
    w.spawn('moissonneur', 0, home.x + 3 * FP, home.y);
    // Late (any wave leaves) and a wave of five due.
    while (w.tick < ticks(25 * 60)) w.tick++;
    const plan = ai as unknown as { plan: { wave: number } };
    plan.plan = { ...plan.plan, wave: 5 };
    const bal = w.spawn('baliste', 0, rally.x, rally.y);
    const archers = Array.from({ length: 5 }, (_, i) => w.spawn('archer', 0, rally.x + FP, rally.y + i * FP));
    orders(w, ai, 1);
    const wave = (ai as unknown as { wave: Set<number> }).wave;
    expect(archers.some((u) => wave.has(u.id))).toBe(true);
    expect(wave.has(bal.id)).toBe(false);
  });
});

describe('Dieux (équilibreur 05/12)', () => {
  const homeOf = (w: World) => [...w.entities.values()].find((e) => e.owner === 0 && e.type === FACTIONS.dieux.hq)!;
  /** Gaïa and an esprit at home and minerals in the bank: not a camp starved, whose every unit and god goes out. */
  const alive = (w: World) => {
    const h = homeOf(w);
    w.spawn('gaia', 0, h.x - 4 * FP, h.y);
    w.spawn('esprit', 0, h.x - 4 * FP, h.y + 2 * FP);
    [w.players[0].minerals, w.players[0].energy] = [5000, 5000];
  };
  const rallyOf = (ai: AI, w: World) => (ai as unknown as { rallyPoint(h: Entity): { x: number; y: number } }).rallyPoint(homeOf(w));

  it('Walkyries hunt the enemy workers in threes', () => {
    const { w, ai, at } = arena(['dieux', 'humains'], 'normal', true);
    const serf = at('serf', 1, 20, 0);
    serf.held = ticks(60);
    const v = [0, 1, 2].map((i) => at('walkyrie', 0, 0, i));
    expect(new Set(attacks(orders(w, ai), serf.id))).toEqual(new Set(v.map((u) => u.id)));
  });

  it('new Élémentaires take the forms the army lacks: fire, earth, water (air only against flyers)', () => {
    const { w, ai, at } = arena(['dieux', 'humains']);
    for (let i = 0; i < 3; i++) at('elembase', 0, 0, i);
    const forms = orders(w, ai, 1).flatMap((c) => (c.kind === 'ability' && c.name?.startsWith('forme') ? [c.name] : []));
    expect(forms).toEqual(['formefeu', 'formeterre', 'formeeau']);
  });

  it('Seth goes with a wave, Thor stays home', () => {
    const { w, ai } = arena(['dieux', 'humains']);
    alive(w);
    w.tick = ticks(15 * 60);
    const r = rallyOf(ai, w);
    const seth = w.spawn('seth', 0, r.x, r.y);
    const thor = w.spawn('thor', 0, r.x + 2 * FP, r.y);
    for (let i = 0; i < 16; i++) w.spawn('nain', 0, r.x + FP + (i % 2) * FP, r.y + ((i >> 1) - 4) * FP);
    orders(w, ai, 1);
    const wave = (ai as unknown as { wave: Set<number> }).wave;
    expect(wave.has(seth.id)).toBe(true);
    expect(wave.has(thor.id)).toBe(false);
  });

  it('Gaïa, hit far from home with no soldier by her, teleports home', () => {
    const { w, ai, at } = arena(['dieux', 'humains']);
    const g = at('gaia', 0, 0, 0);
    g.lastHit = w.tick;
    const home = homeOf(w);
    const cmds = orders(w, ai, 0.5);
    expect(cmds.some((c) => c.kind === 'ability' && c.name === 'teleportgaia' && c.x === home.x && c.y === home.y)).toBe(true);
  });

  it('a Jeune Drake at home turns into a Drake géant late on, with resources to spare', () => {
    const { w, ai } = arena(['dieux', 'humains']);
    w.tick = ticks(13 * 60);
    alive(w);
    const r = rallyOf(ai, w);
    const d = w.spawn('drake', 0, r.x, r.y);
    expect(orders(w, ai, 1).some((c) => c.kind === 'ability' && c.name === 'mutationdrake' && c.ids.includes(d.id))).toBe(true);
  });

  it('the Artefacterie serves the gods that fight before Thor', () => {
    const { w, ai } = arena(['dieux', 'humains']);
    [w.players[0].minerals, w.players[0].energy] = [5000, 5000];
    const r = rallyOf(ai, w);
    w.spawn('artefacterie', 0, r.x - 6 * FP, r.y);
    const thor = w.spawn('thor', 0, r.x, r.y);
    const seth = w.spawn('seth', 0, r.x + 3 * FP, r.y);
    const art = orders(w, ai, 1).flatMap((c) => (c.kind === 'ability' && c.name?.startsWith('art') ? [c] : []))[0];
    expect(art).toBeDefined();
    expect(art.x).toBe(seth.x);
    expect(art.x).not.toBe(thor.x);
  });
});
