import { describe, expect, it } from 'vitest';
import { FP, ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Command, Entity, World } from '../sim/world';
import { DEFS, type Faction, type UnitDef } from '../data';
import { AI } from './ai';

/** The AI with Adrien's answers of 21/12 (Q30-Q62). */
const thinkTick = (min: number) => ticks(min * 60) - (ticks(min * 60) % 10);
const of = (w: World, p: number, type: string) => [...w.entities.values()].filter((e) => e.owner === p && e.type === type);
const ability = (cmds: Command[], name: string) => cmds.find((c): c is Extract<Command, { kind: 'ability' }> => c.kind === 'ability' && c.name === name);
/** Ten steps (the sight of what was just set down comes a few ticks later), ending on the AI's tick. */
const look = (w: World) => {
  w.tick -= 10;
  for (let i = 0; i < 10; i++) w.step([]);
};
/** No units, no resources, the rally point in the middle (as in mail-0512-suite). */
function arena(factions: [Faction, Faction]): { w: World; ai: AI; at: (type: string, owner: number, dx: number, dy: number) => Entity } {
  const w = createMatch(factions);
  for (const e of [...w.entities.values()]) if (e.owner >= 0 && e.def.kind === 'unit') w.entities.delete(e.id);
  for (const p of w.players) [p.minerals, p.energy] = [0, 0];
  const [cx, cy] = [(w.map.width * FP) / 2, (w.map.height * FP) / 2];
  const at = (type: string, owner: number, dx: number, dy: number) => Object.assign(w.spawn(type, owner, cx + dx * FP, cy + dy * FP), { mana: 1 << 30 });
  const ai = new AI(w, 0, undefined, 'normal');
  (ai as unknown as { rallyPoint: () => { x: number; y: number } }).rallyPoint = () => ({ x: cx, y: cy });
  return { w, ai, at };
}
/** The AI's orders over a few seconds, the world stepping with them. */
function orders(w: World, ai: AI, seconds: number, each = (_: Command[]) => {}): Command[] {
  const out: Command[] = [];
  const end = w.tick + ticks(seconds);
  while (w.tick < end) {
    const cmds = ai.think();
    out.push(...cmds);
    w.step(cmds);
    each(cmds);
  }
  return out;
}

describe('AI, Adrien 21/12', () => {
  it('summons a god with one place left in the supply once Offrandes are offered, not before (Adrien 26/12)', () => {
    for (const offered of [false, true]) {
      const { w, ai, at } = arena(['dieux', 'humains']);
      w.tick = thinkTick(20);
      if (offered) w.players[0].upgrades.offrandes = 1;
      const { max } = w.supply(0);
      for (let i = 0; w.supply(0).used < max - 1; i++) at('nain', 0, (i % 6) - 3, Math.floor(i / 6) - 3);
      expect(max - w.supply(0).used).toBe(1);
      [w.players[0].minerals, w.players[0].energy] = [5000, 5000];
      const gods = orders(w, ai, 2).filter((c) => c.kind === 'train' && !!(DEFS[c.type] as UnitDef).unique);
      expect(gods.length > 0, `offered ${offered}`).toBe(offered);
    }
  });

  it('Odin raises his Cri de guerre over a fight (Q30/Q54)', () => {
    const { w, ai, at } = arena(['dieux', 'humains']);
    w.tick = thinkTick(20);
    const odin = at('odin', 0, 0, 0);
    for (let i = 0; i < 4; i++) at('nain', 0, i - 1.5, 2);
    for (let i = 0; i < 3; i++) at('legionnaire', 1, 3, i - 1);
    expect(ability(orders(w, ai, 3), 'cridegueurre')).toMatchObject({ ids: [odin.id] });
  });

  it('a god gets the Perception first against a side that hides, the gods no longer detecting (Q59)', () => {
    const w = createMatch(['dieux', 'isdaris']);
    const p = w.players[0];
    [p.minerals, p.energy] = [5000, 5000];
    const [porte] = of(w, 0, 'asgaard');
    w.tick = thinkTick(20);
    const arte = w.spawn('artefacterie', 0, porte.x + 8 * FP, porte.y);
    w.spawn('seth', 0, arte.x + 30 * FP, arte.y); // out of the Artefacterie's 12, ahead in the order (Codex)
    const apollon = w.spawn('apollon', 0, arte.x + 3 * FP, arte.y);
    const [ob] = of(w, 1, 'obelisque');
    w.spawn('portail', 1, ob.x + 6 * FP, ob.y); // it trains the Assassin, who hides
    look(w);
    const give = new AI(w, 0).think().find((c): c is Extract<Command, { kind: 'ability' }> => c.kind === 'ability' && c.ids.includes(arte.id));
    expect(give).toMatchObject({ name: 'artperception' });
    expect([give!.x, give!.y]).toEqual([apollon.x, apollon.y]);
  });

  it('the flying Caserne takes no sheltered Serf along when it goes out (Q39: they would stay aboard)', () => {
    const { w, ai } = arena(['humains', 'humains']);
    (ai as unknown as { rushes: boolean }).rushes = true;
    const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'conseil')!;
    while (w.tick < ticks(6 * 60)) w.tick++;
    w.players[0].minerals = 1000;
    const spot = (ai as unknown as { spot(t: string, h: Entity): [number, number] | null }).spot('casernevolante', home)!;
    const cas = Object.assign(w.spawn('casernevolante', 0, (spot[0] + 1.5) * FP, (spot[1] + 1.5) * FP), { buildLeft: 0 });
    const serf = Object.assign(w.spawn('serf', 0, cas.x, cas.y + 3 * FP), { inside: cas.id });
    let flewWith = false;
    const cmds = orders(w, ai, 20, () => {
      if (cas.type === 'casernevol' && serf.inside === cas.id) flewWith = true;
    });
    expect(cmds.some((c) => c.kind === 'ability' && c.name === 'envol' && c.ids.includes(cas.id))).toBe(true);
    expect(flewWith).toBe(false);
    expect(serf.inside).toBe(0);
  });

  it('a Moissonneur at work repairs a Transporteur hurt near home, out of the fight (Q62)', () => {
    const w = createMatch(['isdaris', 'humains']);
    const p = w.players[0];
    const [ob] = of(w, 0, 'obelisque');
    const ai = new AI(w, 0);
    orders(w, ai, 10); // its Moissonneurs to work
    [p.minerals, p.energy] = [3000, 3000];
    const ts = [6, 9].map((d) => Object.assign(w.spawn('transporteur', 0, ob.x + d * FP, ob.y + 6 * FP), { hp: 116 }));
    for (let i = 0; i < ticks(6); i++) w.step([]);
    const cmds = orders(w, ai, 10);
    const fixers = ts.map((t) => cmds.find((c): c is Extract<Command, { kind: 'repair' }> => c.kind === 'repair' && c.target === t.id)?.ids[0]);
    for (const id of fixers) expect(of(w, 0, 'moissonneur').map((m) => m.id)).toContain(id);
    expect(fixers[0]).not.toBe(fixers[1]); // one Moissonneur each (Codex)
    for (const t of ts) expect(t.hp).toBeGreaterThan(116);
  });
});
