import { describe, expect, it } from 'vitest';
import { type BuildingDef, FACTIONS } from '../data';
import { FP, ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import { AI } from './ai';

// The balancer, 2026-11-28: two gas wells a base; the extra ones are taken early, with no headquarters by them, not
// with the expansion as in StarCraft.
describe('AI, the second gas well', () => {
  for (const faction of ['humains', 'isdaris', 'z', 'dieux'] as const) {
    it(`${faction}: its main's second well taken before its expansion's headquarters stands`, () => {
      const w = createMatch([faction, faction], undefined, 'le-col-remastered');
      const ais = [new AI(w, 0), new AI(w, 1)];
      const f = FACTIONS[faction];
      const hq0 = [...w.entities.values()].find((e) => e.owner === 0 && e.type === f.hq)!;
      let second = Infinity;
      let expanded = Infinity;
      while (w.tick < ticks(12 * 60) && second === Infinity) {
        w.step(ais.flatMap((ai) => ai.think()));
        const own = [...w.entities.values()].filter((e) => e.owner === 0 && e.buildLeft === 0);
        if (expanded === Infinity && own.some((e) => e.type === f.hq && e !== hq0)) expanded = w.tick;
        if (own.filter((e) => e.type === f.extractor).length >= 2) second = w.tick;
      }
      expect(second, `second extractor at ${(second / ticks(60)).toFixed(1)} min, expansion at ${(expanded / ticks(60)).toFixed(1)} min`).toBeLessThan(Math.min(expanded, ticks(12 * 60)));
    }, 60_000);
  }
});

// Carrefour's centre: taken by the Humans, it kept its four wells free for the four minutes a raid stood by another of
// their three bases.
describe('AI, a raid and the wells still free', () => {
  /** Whether a Mine is asked for, the centre's wells the only free ones by them (and the one at `free`), `bases` taken, foes standing by `raid`. */
  const mines = (bases: [number, number][], raid: [number, number], free?: [number, number]) => {
    const w = createMatch(['humains', 'z'], undefined, 'carrefour-remastered');
    const ai = new AI(w, 0);
    const put = (type: string, tx: number, ty: number) => w.spawn(type, 0, tx * FP, ty * FP);
    for (const [x, y] of bases) put('conseil', x, y);
    for (const e of [...w.entities.values()]) if (e.type === 'puits' && e.tx < 40 && e.ty < 40 && !(e.tx === free?.[0] && e.ty === free[1])) put('mine', e.tx, e.ty);
    for (const y of [18, 24]) put('caserne', 18, y);
    const foes = [0, 1, 2].map((k) => w.spawn('auxiliaire', 1, (raid[0] + k) * FP, raid[1] * FP));
    let asked = false;
    while (w.tick < ticks(15)) {
      w.players[0].minerals = w.tick < ticks(2) ? 0 : 2000; // the raid seen first
      for (const e of [...w.entities.values()]) if (e.owner >= 0) e.hp = (e.def as BuildingDef).hp;
      for (const [k, e] of foes.entries()) [e.x, e.y, e.order] = [(raid[0] + k) * FP, raid[1] * FP, null];
      const out = ai.think();
      asked ||= out.some((o) => o.kind === 'build' && o.type === 'mine');
      w.step(out);
    }
    return asked;
  };
  const [natural, centre]: [number, number][] = [[25, 25], [53, 53]];
  it('three bases: taken while another base is raided', () => expect(mines([natural, centre], [18, 8])).toBe(true));
  it('three bases: not with the raid by the well', () => expect(mines([natural, centre], [58, 58])).toBe(false));
  it('three bases: the main\'s quiet one taken though the nearest free ones stand by the raid', () => expect(mines([natural, centre], [58, 58], [18, 11])).toBe(true));
  it('two bases: none while raided', () => expect(mines([centre], [18, 8])).toBe(false));
  it('two bases, no raid: taken', () => expect(mines([centre], [100, 100])).toBe(true));
});
