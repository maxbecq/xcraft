import { describe, expect, it } from 'vitest';
import { FACTIONS, type Faction } from '../data';
import { FP, ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Command, Entity, World } from '../sim/world';
import { AI } from './ai';

// The balancer's « Remarque pour l'IA » of 05/12 left after the first batch (mail-0512.test.ts): one scene each.

/** A match with the players' starting units gone (their buildings stay), the AI for player 0, its rally point the middle. */
function arena(factions: [Faction, Faction], opts: { strategy?: string } = {}): { w: World; ai: AI; at: (type: string, owner: number, dx: number, dy: number) => Entity } {
  const w = createMatch(factions);
  for (const e of [...w.entities.values()]) if (e.owner >= 0 && e.def.kind === 'unit') w.entities.delete(e.id);
  for (const p of w.players) [p.minerals, p.energy] = [0, 0];
  const [cx, cy] = [(w.map.width * FP) / 2, (w.map.height * FP) / 2];
  const at = (type: string, owner: number, dx: number, dy: number) => Object.assign(w.spawn(type, owner, cx + dx * FP, cy + dy * FP), { mana: 1 << 30 });
  const ai = new AI(w, 0, undefined, 'normal', opts);
  (ai as unknown as { rallyPoint: () => { x: number; y: number } }).rallyPoint = () => ({ x: cx, y: cy });
  return { w, ai, at };
}

/** The AI's orders over a few seconds, the world stepping with them. */
function orders(w: World, ai: AI, seconds = 3, before = () => {}): Command[] {
  const out: Command[] = [];
  const end = w.tick + ticks(seconds);
  while (w.tick < end) {
    before();
    const cmds = ai.think();
    out.push(...cmds);
    w.step(cmds);
  }
  return out;
}

const near = (a: { x: number; y: number }, b: { x: number; y: number }, tiles: number) => Math.hypot(a.x - b.x, a.y - b.y) <= tiles * FP;

describe('Humains (équilibreur 05/12, suite)', () => {
  it('a Dirigeable carries six Légionnaires to an expansion far off and lets them out by it', () => {
    const { w, ai, at } = arena(['humains', 'humains']);
    w.players[0].upgrades.scieassaut = 1;
    const outpost = at(FACTIONS.humains.hq, 1, 30, 0);
    outpost.buildLeft = 0;
    const ship = at('dirigeable', 0, 0, -1);
    const legion = Array.from({ length: 6 }, (_, i) => at('legionnaire', 0, (i % 3) * 0.8, Math.floor(i / 3) * 0.8));
    const first = orders(w, ai, 2);
    expect(first.some((c) => c.kind === 'smart' && c.target === ship.id && c.ids.length === 6)).toBe(true);
    const later = orders(w, ai, 30);
    expect(later.some((c) => c.kind === 'unload' && c.ids.includes(ship.id))).toBe(true);
    expect(legion.filter((u) => u.hp > 0 && !u.inside && near(u, outpost, 10)).length).toBeGreaterThanOrEqual(4);
  });

  it('three Chars Pégase fly to an enemy base, land by it and hit it', () => {
    const { w, ai, at } = arena(['humains', 'humains']);
    w.players[0].upgrades.decollage = 1;
    const base = at(FACTIONS.humains.hq, 1, 22, 0);
    base.buildLeft = 0;
    const chars = [0, 1, 2].map((i) => at('pegase', 0, 0, i));
    const cmds = orders(w, ai, 30);
    expect(cmds.filter((c) => c.kind === 'ability' && c.name === 'decollage').length).toBeGreaterThanOrEqual(3);
    expect(chars.some((u) => !u.airborne && near(u, base, 7))).toBe(true);
    expect(cmds.some((c) => c.kind === 'attack' && near(c, base, 1))).toBe(true);
  });

  it('the Caserne volante flies forward behind a wave near its target, and home once the wave is gone', () => {
    const { w, ai } = arena(['humains', 'humains']);
    const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'conseil')!;
    const foe = [...w.entities.values()].find((e) => e.owner === 1 && e.type === 'conseil')!;
    const spot = (ai as unknown as { spot(t: string, h: Entity): [number, number] | null }).spot('casernevolante', home)!;
    const cas = w.spawn('casernevolante', 0, (spot[0] + 1.5) * FP, (spot[1] + 1.5) * FP);
    cas.buildLeft = 0;
    const [tx, ty] = [cas.tx, cas.ty];
    const wave = (ai as unknown as { wave: Set<number> }).wave;
    const army = Array.from({ length: 6 }, (_, i) => {
      const u = w.spawn('auxiliaire', 0, foe.x + (i - 3) * FP, foe.y + 12 * FP * Math.sign(home.y - foe.y || 1));
      u.stand = true;
      wave.add(u.id);
      return u;
    });
    // A unit queued there: cancelled, none queued again, then up.
    cas.queue.push('auxiliaire');
    const out = orders(w, ai, 8, () => army.forEach((u) => wave.add(u.id)));
    expect(out.some((c) => c.kind === 'cancel' && c.ids.includes(cas.id))).toBe(true);
    expect(out.some((c) => c.kind === 'train' && c.ids.includes(cas.id))).toBe(false);
    expect(out.some((c) => c.kind === 'ability' && c.name === 'envol' && c.ids.includes(cas.id))).toBe(true);
    const land = out.find((c) => c.kind === 'ability' && c.name === 'atterrissage') as Extract<Command, { kind: 'ability' }> | undefined;
    expect(land).toBeDefined();
    expect(Math.hypot(land!.x! - foe.x, land!.y! - foe.y) / FP).toBeLessThan(26);
    for (const u of army) w.entities.delete(u.id);
    wave.clear();
    const back = orders(w, ai, 4).filter((c) => c.kind === 'ability' && c.name === 'atterrissage') as Extract<Command, { kind: 'ability' }>[];
    expect(back.length).toBeGreaterThan(0);
    expect(Math.floor(back.at(-1)!.x! / FP) - 1).toBe(tx);
    expect(Math.floor(back.at(-1)!.y! / FP) - 1).toBe(ty);
  });

  it('the Fortin goes behind a building of ours by the ramp, as a shield', () => {
    const { w, ai } = arena(['humains', 'humains']);
    const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'conseil')!;
    const priv = ai as unknown as { rampOf(h: Entity): { x: number; y: number } | undefined; spot(t: string, h: Entity, n?: unknown, p?: boolean): [number, number] | null; behind(r: unknown, b: Entity[], h: Entity): { x: number; y: number } | undefined };
    const ramp = priv.rampOf(home);
    if (!ramp) return; // a map with no ramp at this base
    const s = priv.spot('grenier', home, ramp, true)!;
    const shed = w.spawn('grenier', 0, (s[0] + 1) * FP, (s[1] + 1) * FP);
    shed.buildLeft = 0;
    const p = priv.behind(ramp, [shed], home);
    expect(p).toBeDefined();
    // Farther from the ramp than the building, on its far side.
    expect(Math.hypot(p!.x - ramp.x, p!.y - ramp.y)).toBeGreaterThan(Math.hypot(shed.x - ramp.x, shed.y - ramp.y));
  });

  it('Blindés: Auxiliaires to man a Fortin, then Phalangistes', () => {
    const { ai, at } = arena(['humains', 'humains'], { strategy: 'blindes' });
    expect((ai as unknown as { strategy: { id: string } }).strategy.id).toBe('blindes');
    at('forge', 0, -10, -10).buildLeft = 0;
    const caserne = at('caserne', 0, -10, 0);
    caserne.buildLeft = 0;
    const next = (own: Entity[]) => (ai as unknown as { nextUnit(e: number, o: Entity[], m: number, a?: Entity): string }).nextUnit(1000, own, 1000, caserne);
    const aux = [0, 1, 2].map((i) => at('auxiliaire', 0, 0, i));
    expect(next(aux)).toBe('auxiliaire');
    aux.push(at('auxiliaire', 0, 0, 3));
    expect(next(aux)).toBe('phalangiste');
  });
});

describe('Z (équilibreur 05/12, suite)', () => {
  it('a Barge carries three Jet sonique socles to an enemy base far off', () => {
    const { w, ai, at } = arena(['z', 'humains']);
    const base = at(FACTIONS.humains.hq, 1, 30, 0);
    base.buildLeft = 0;
    const barge = at('barge', 0, 0, -1);
    const socles = [0, 1, 2].map((i) => Object.assign(at('quadripode', 0, i * 0.9, 0), { kit: 'jetsonique' }));
    const first = orders(w, ai, 2);
    expect(first.some((c) => c.kind === 'smart' && c.target === barge.id && c.ids.length === 3)).toBe(true);
    // Let out by the base (the Conseil shoots back: the socles may come home after).
    let out = false;
    for (let i = 0; i < 30 && !out; i++) out = orders(w, ai, 1).some((c) => c.kind === 'unload' && c.ids.includes(barge.id));
    expect(out).toBe(true);
    orders(w, ai, 2);
    expect(socles.filter((u) => u.hp > 0 && !u.inside && near(u, base, 10)).length).toBeGreaterThanOrEqual(2);
  });

  it('the Espion scouts the enemy base before it is a Méga-espion', () => {
    const { w, ai, at } = arena(['z', 'humains']);
    w.players[0].minerals = 500;
    const spy = at('zespion', 0, 0, 0);
    while (w.tick < ticks(100)) w.tick++;
    orders(w, ai, 1);
    expect((ai as unknown as { scoutId: number }).scoutId).toBe(spy.id);
    expect(spy.order?.kind).toBe('move');
  });
});

describe('Dieux (équilibreur 05/12, suite)', () => {
  it('a Drake géant in a wave takes its slow ground units on board and lets them out by the target', () => {
    const { w, ai, at } = arena(['dieux', 'humains']);
    const wave = (ai as unknown as { wave: Set<number> }).wave;
    const g = at('drakegeant', 0, 0, 0);
    const nains = [0, 1, 2, 3].map((i) => at('nain', 0, 1 + (i % 2), Math.floor(i / 2)));
    for (const u of [g, ...nains]) wave.add(u.id);
    const cmds = orders(w, ai, 5);
    expect(cmds.some((c) => c.kind === 'smart' && c.target === g.id)).toBe(true);
    expect(nains.filter((u) => u.inside === g.id).length).toBeGreaterThanOrEqual(3);
    // By the target: out.
    const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === FACTIONS.dieux.hq)!;
    const target = (ai as unknown as { enemyTarget(h: Entity): { x: number; y: number } }).enemyTarget(home);
    [g.x, g.y] = [target.x + 6 * FP, target.y];
    expect(orders(w, ai, 1).some((c) => c.kind === 'unload' && c.ids.includes(g.id))).toBe(true);
  });

  it('a Drake géant called out of its wave lets its riders out', () => {
    const { w, ai, at } = arena(['dieux', 'humains']);
    const wave = (ai as unknown as { wave: Set<number> }).wave;
    const g = at('drakegeant', 0, 0, 0);
    const nains = [0, 1, 2].map((i) => at('nain', 0, 1, i));
    for (const u of [g, ...nains]) wave.add(u.id);
    orders(w, ai, 5);
    expect(nains.some((u) => u.inside === g.id)).toBe(true);
    // A side with income (Gaïa, an esprit, minerals): not one whose every unit leaves on a last wave.
    w.players[0].minerals = 1000;
    at('gaia', 0, -8, -8);
    at('esprit', 0, -8, -6);
    wave.clear();
    const cmds = orders(w, ai, 1);
    expect(wave.has(g.id), 'back in the wave').toBe(false);
    expect(cmds.some((c) => c.kind === 'unload' && c.ids.includes(g.id))).toBe(true);
  });
});
