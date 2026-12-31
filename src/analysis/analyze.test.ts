import { SLOW_OFF } from '../slow-tests';
import { describe, expect, it } from 'vitest';
import { AI } from '../ai/ai';
import { FACTIONS } from '../data';
import { type Replay, REPLAY_RULES } from '../game/replay';
import { FP, TICK_RATE } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Command, World } from '../sim/world';
import { Analyzer, analyzeReplay, type FaultKind, reportMarkdown } from './analyze';

const run = (w: World, seconds: number, a: Analyzer, cmds: (w: World) => Command[] = () => []) => {
  const end = w.tick + seconds * TICK_RATE;
  while (w.tick < end && w.winner === null) {
    w.step(cmds(w));
    a.observe();
  }
};
const kinds = (a: Analyzer, p: number) => new Set(a.finish().faults.filter((f) => f.player === p).map((f) => f.kind));

describe('analyse de partie', () => {
  it('relève des ouvriers sans ordre et des ressources qui dorment', () => {
    const w = createMatch(['humains', 'humains']);
    w.players[0].minerals = 2000;
    const a = new Analyzer(w);
    run(w, 70, a);
    const k = kinds(a, 0);
    expect(k.has('ouvriers-inactifs')).toBe(true);
    expect(k.has('ressources-accumulees')).toBe(true);
    // Player 2 has 200 minerals only: no hoard.
    expect(kinds(a, 1).has('ressources-accumulees')).toBe(false);
  });

  it('relève une base perdue jamais remplacée, pas une base remplacée', () => {
    const w = createMatch(['humains', 'humains']);
    const [hx, hy] = [10, 30];
    const extra = w.spawn('conseil', 0, hx * FP, hy * FP);
    const a = new Analyzer(w);
    run(w, 5, a);
    w.remove(extra);
    run(w, 70, a);
    const lost = a.finish().faults.filter((f) => f.kind === 'base-perdue');
    expect(lost.map((f) => f.player)).toEqual([0]);
  });

  it('relève un dieu isolé, un combat en infériorité et l’absence de repli', () => {
    const w = createMatch(['dieux', 'humains']);
    const [cx, cy] = [(w.map.width / 2) * FP, (w.map.height / 2) * FP];
    const god = w.spawn(FACTIONS.dieux.gods![0], 0, cx, cy);
    const foes = Array.from({ length: 16 }, (_, i) => w.spawn('phalangiste', 1, cx + (2 + (i % 3)) * FP, cy + ((i % 4) - 2) * FP)); // Phalangistes: the Légionnaire hits a structure-class god for 5 only since 01/12
    const a = new Analyzer(w);
    let sent = false;
    run(w, 40, a, () => (sent ? [] : ((sent = true), [{ player: 1, kind: 'attack', ids: foes.map((e) => e.id), x: god.x, y: god.y, target: god.id }])));
    const k: Set<FaultKind> = kinds(a, 0);
    expect(k.has('unite-cle-exposee')).toBe(true);
    expect(k.has('combat-en-inferiorite')).toBe(true);
    expect(k.has('pas-de-repli')).toBe(true);
    expect(kinds(a, 1).has('combat-en-inferiorite')).toBe(false);
  });

  it('relève des renforts envoyés un par un, pas un groupe perdu d’un coup', () => {
    for (const oneByOne of [true, false]) {
      const w = createMatch(['isdaris', 'humains']);
      const [cx, cy] = [(w.map.width / 2) * FP, (w.map.height / 2) * FP];
      for (let i = 0; i < 12; i++) w.spawn('auxiliaire', 1, cx + (i % 4) * FP, cy + Math.floor(i / 4) * FP);
      const a = new Analyzer(w);
      const send = (n: number): Command[] => {
        const ids = Array.from({ length: n }, (_, i) => w.spawn('creature', 0, cx - 8 * FP, cy + (i % 4) * FP).id);
        return [{ player: 0, kind: 'attack', ids, x: cx, y: cy }];
      };
      // One Créature every 6 s, or the eight at once.
      run(w, 60, a, (w) => (oneByOne ? (w.tick % (6 * TICK_RATE) === 0 && w.tick < 48 * TICK_RATE ? send(1) : []) : w.tick === 1 ? send(8) : []));
      expect(kinds(a, 0).has('renforts-goutte-a-goutte')).toBe(oneByOne);
    }
  });

  it('relève un groupe tué entier à la première salve, loin de chez lui', () => {
    const w = createMatch(['isdaris', 'humains']);
    const [cx, cy] = [(w.map.width / 2) * FP, (w.map.height / 2) * FP];
    for (let i = 0; i < 12; i++) w.spawn('auxiliaire', 1, cx + (i % 4) * FP, cy + Math.floor(i / 4) * FP);
    w.spawn('creature', 0, cx - 2 * FP, cy + FP);
    const a = new Analyzer(w);
    run(w, 20, a);
    const k = kinds(a, 0);
    expect(k.has('combat-en-inferiorite')).toBe(true);
    expect(k.has('pas-de-repli')).toBe(true);
  });

  // Codex, 2026-11-26 (final review): one group per player and tick was kept, so a second one wiped the same tick
  // elsewhere went unseen.
  it.each([11, 7.5])('relève deux groupes tués entiers au même moment, à deux endroits (%s cases du milieu)', (half) => {
    const w = createMatch(['isdaris', 'humains']);
    const [cx, cy] = [(w.map.width / 2) * FP, (w.map.height / 2) * FP];
    const doomed = [-half * FP, half * FP].map((ox) => {
      for (let i = 0; i < 12; i++) w.spawn('auxiliaire', 1, cx + ox + (i % 4) * FP, cy + Math.floor(i / 4) * FP);
      return w.spawn('creature', 0, cx + ox - 2 * FP, cy + FP);
    });
    const a = new Analyzer(w);
    // Both killed in the same tick (in a game, two volleys landing together).
    run(w, 20, a, (w) => {
      if (w.tick === 1) for (const c of doomed) w.hurt(c, 100000);
      return [];
    });
    const fights = a.finish().faults.filter((f) => f.player === 0 && f.kind === 'combat-en-inferiorite');
    expect(fights).toHaveLength(2);
  });

  // Codex, 2026-11-26 (final review 3, point 8): the second group wiped took the place of the fight remembered, and a
  // third group fighting 15 tiles from it, 30 from the first, kept that judged engagement alive: never judged itself.
  it('juge un troisième combat voisin de deux groupes tués entiers', () => {
    const w = createMatch(['isdaris', 'humains']);
    const [cx, cy] = [(w.map.width / 2) * FP, (w.map.height / 2) * FP];
    const groups = [-15, 0, 12].map((ox) => {
      for (let i = 0; i < 12; i++) w.spawn('auxiliaire', 1, cx + ox * FP + (i % 4) * FP, cy + Math.floor(i / 4) * FP);
      return [0, 1].map((k) => w.spawn('creature', 0, cx + ox * FP - 2 * FP, cy + k * FP));
    });
    // The third holds out (its fight is judged 5 s in): hit points enough, its worth unchanged.
    for (const c of groups[2]) Object.assign(c, { hp: 1e7, maxHp: 1e7 });
    const a = new Analyzer(w);
    run(w, 20, a, (w) => {
      if (w.tick === 1) for (const c of [...groups[0], ...groups[1]]) w.hurt(c, 100000);
      return [];
    });
    const fights = a.finish().faults.filter((f) => f.player === 0 && f.kind === 'combat-en-inferiorite');
    expect(fights).toHaveLength(3);
    expect(fights.some((f) => (f.x ?? 0) > cx / FP + 6)).toBe(true);
  });

  // Codex, 2026-11-27: a fight judged near one place hid a group wiped out 15 tiles from it (its reach, 20 tiles,
  // stood for its own dead).
  it('relève un groupe tué entier à 15 cases d’un combat déjà jugé', () => {
    const w = createMatch(['isdaris', 'humains']);
    const [cx, cy] = [(w.map.width / 2 - 20) * FP, (w.map.height / 2) * FP];
    const foes = (ox: number) => {
      for (let i = 0; i < 12; i++) w.spawn('auxiliaire', 1, cx + ox * FP + (i % 4) * FP, cy + Math.floor(i / 4) * FP);
    };
    // The fight judged: two Créatures holding out against twelve.
    foes(-6);
    for (const k of [0, 1]) Object.assign(w.spawn('creature', 0, cx, cy + k * FP), { hp: 1e7, maxHp: 1e7 });
    const a = new Analyzer(w);
    const doomed: ReturnType<World['spawn']>[] = [];
    run(w, 20, a, (w) => {
      // Once it is judged (5 s in), two groups wiped in one tick, 30 and 15 tiles off.
      if (w.tick === 7 * TICK_RATE)
        for (const ox of [30, 15]) {
          foes(ox);
          doomed.push(w.spawn('creature', 0, cx + ox * FP - 2 * FP, cy + FP));
        }
      if (w.tick === 7 * TICK_RATE + 1) for (const c of doomed) w.hurt(c, 100000);
      return [];
    });
    const fights = a.finish().faults.filter((f) => f.player === 0 && f.kind === 'combat-en-inferiorite');
    expect(fights.filter((f) => f.detail.includes('tous tués'))).toHaveLength(2);
    expect(fights).toHaveLength(3);
  });

  // Codex final, 2026-11-27: one dead of a fight judged, killed with two fresh reinforcements, hid them all.
  it('relève deux renforts tués entiers avec le dernier d’un combat déjà jugé', () => {
    const w = createMatch(['isdaris', 'humains']);
    const [cx, cy] = [(w.map.width / 2 - 20) * FP, (w.map.height / 2) * FP];
    for (let i = 0; i < 12; i++) w.spawn('auxiliaire', 1, cx - 6 * FP + (i % 4) * FP, cy + Math.floor(i / 4) * FP);
    const held = [0, 1].map((k) => Object.assign(w.spawn('creature', 0, cx, cy + k * FP), { hp: 1e7, maxHp: 1e7 }));
    const a = new Analyzer(w);
    const doomed: ReturnType<World['spawn']>[] = [];
    run(w, 20, a, (w) => {
      // Once the fight is judged (5 s in): one Créature gone off, two reinforcements beside the other, all three killed.
      if (w.tick === 7 * TICK_RATE) {
        w.entities.delete(held[0].id);
        doomed.push(held[1], ...[2, 3].map((k) => w.spawn('creature', 0, cx, cy + k * FP)));
      }
      if (w.tick === 7 * TICK_RATE + 1) for (const c of doomed) w.hurt(c, 1e8);
      return [];
    });
    const fights = a.finish().faults.filter((f) => f.player === 0 && f.kind === 'combat-en-inferiorite');
    expect(fights).toHaveLength(2);
    expect(fights.filter((f) => f.detail.includes('tous tués'))).toHaveLength(1);
  });

  // 129 (Codex final 5, 2026-11-27): two Créatures judged outnumbered at 5 s, killed together at 40 s on the same spot,
  // were reported a second time as « tous tués d'emblée »: their ids were held only `wipeTime` after the judgement.
  it('ne rejuge pas comme tués d’emblée les derniers d’un long combat déjà jugé', () => {
    const w = createMatch(['isdaris', 'humains']);
    const [cx, cy] = [(w.map.width / 2 - 20) * FP, (w.map.height / 2) * FP];
    // Both sides hold out the whole fight (hit points enough, worth unchanged).
    for (let i = 0; i < 12; i++) Object.assign(w.spawn('auxiliaire', 1, cx - 6 * FP + (i % 4) * FP, cy + Math.floor(i / 4) * FP), { hp: 1e7, maxHp: 1e7 });
    const held = [0, 1].map((k) => Object.assign(w.spawn('creature', 0, cx, cy + k * FP), { hp: 1e7, maxHp: 1e7 }));
    const a = new Analyzer(w);
    run(w, 45, a, (w) => {
      if (w.tick === 40 * TICK_RATE) for (const c of held) w.hurt(c, 1e8);
      return [];
    });
    expect(held.some((c) => w.entities.has(c.id))).toBe(false);
    const fights = a.finish().faults.filter((f) => f.player === 0 && f.kind === 'combat-en-inferiorite');
    expect(fights).toHaveLength(1);
    expect(fights[0].detail).not.toContain('tous tués');
  });

  // Codex final 2, 2026-11-27: the dead of the fight judged, left out of the worth, still anchored the group by its
  // place, 8 tiles from the reinforcements killed: a Créature alive 8 tiles the other way counted as a survivor.
  it('relève deux renforts tués entiers, un mort d’un combat déjà jugé tombé à 8 cases d’eux', () => {
    const w = createMatch(['isdaris', 'humains']);
    const [cx, cy] = [(w.map.width / 2 - 20) * FP, (w.map.height / 2) * FP];
    for (let i = 0; i < 12; i++) w.spawn('auxiliaire', 1, cx + 2 * FP + (i % 4) * FP, cy + Math.floor(i / 4) * FP);
    // Rooted, so the dead stays 8 tiles from both.
    const held = [0, -8].map((ox) => Object.assign(w.spawn('creature', 0, cx + ox * FP, cy), { hp: 1e7, maxHp: 1e7, speed: 0 }));
    const a = new Analyzer(w);
    const doomed: ReturnType<World['spawn']>[] = [];
    run(w, 20, a, (w) => {
      // Once the fight is judged (5 s in): its Créature at the middle killed with two reinforcements 8 tiles east.
      if (w.tick === 7 * TICK_RATE) doomed.push(held[0], ...[0, 1].map((k) => w.spawn('creature', 0, cx + 8 * FP, cy + k * FP)));
      if (w.tick === 7 * TICK_RATE + 1) for (const c of doomed) w.hurt(c, 1e8);
      return [];
    });
    expect(w.entities.has(held[1].id)).toBe(true);
    const fights = a.finish().faults.filter((f) => f.player === 0 && f.kind === 'combat-en-inferiorite');
    expect(fights.filter((f) => f.detail.includes('tous tués'))).toHaveLength(1);
  });

  it('ferme les états d’un joueur au moment où il abandonne, la partie continuant avec son allié', () => {
    const w = createMatch(['humains', 'humains', 'humains', 'humains'], [0, 0, 1, 1]);
    w.players[0].minerals = 2000;
    const a = new Analyzer(w);
    run(w, 1, a);
    run(w, 1, a, () => (w.players[0].resigned ? [] : [{ player: 0, kind: 'resign', ids: [] }]));
    run(w, 100, a);
    expect(w.winner).toBeNull();
    const floats = a.finish().faults.filter((f) => f.player === 0 && f.kind === 'ressources-accumulees');
    expect(floats).toEqual([]);
  });

  it('lit un ancien replay sans fin enregistrée jusqu’à la victoire, jouée après le dernier ordre', () => {
    // Orders written out (Codex, 2026-11-27: an AI's last order and its win a tick apart left nothing to play past it):
    // a Serf sent off, then the Humains give up; the win comes at the next judgement, some ticks on.
    const live = createMatch(['z', 'humains'], undefined, 'origine-remastered'); // a replay without a map plays there
    const serf = [...live.entities.values()].find((e) => e.owner === 1 && e.type === 'serf')!;
    const record: [number, Command[]][] = [
      [3, [{ player: 1, kind: 'move', ids: [serf.id], x: serf.x + 4 * FP, y: serf.y }]],
      [25, [{ player: 1, kind: 'resign', ids: [] }]],
    ];
    while (live.tick < 60 * TICK_RATE && live.winner === null) live.step(record.find(([t]) => t === live.tick)?.[1] ?? []);
    expect(live.winner).toBe(0);
    expect(record[record.length - 1][0] + 1).toBeLessThan(live.tick);
    const replay: Replay = JSON.parse(JSON.stringify({ v: 1, factions: ['z', 'humains'], biome: '', handicap: [100, 100], ticks: record }));
    const again = analyzeReplay(replay);
    expect(again.winner).toBe(0);
    expect(again.ticks).toBe(live.tick);
    expect(again.truncated).toBeUndefined();
    // Cut before the win: played on to REPLAY_TAIL past its last order, and told as cut short.
    const cut = analyzeReplay({ ...replay, ticks: record.slice(0, 1) }, Infinity);
    expect(cut.winner).toBeNull();
    expect(cut.truncated).toBe(true);
    expect(reportMarkdown(cut)).toContain('analyse tronquée');
  }, 120_000);

  it.skipIf(SLOW_OFF)('lit un replay de l’IA jouant jusqu’à la victoire', () => {
    // The Z AI against an idle side, ordering to the end: the replay finds the same win on the same tick.
    const live = createMatch(['z', 'humains'], undefined, 'origine-remastered'); // a replay without a map plays there
    const ai = new AI(live, 0);
    const record: [number, Command[]][] = [];
    while (live.tick < 20 * 60 * TICK_RATE && live.winner === null) {
      const cmds = ai.think();
      if (cmds.length) record.push([live.tick, cmds]);
      live.step(cmds);
    }
    expect(live.winner).toBe(0);
    const again = analyzeReplay(JSON.parse(JSON.stringify({ v: 1, factions: ['z', 'humains'], biome: '', handicap: [100, 100], ticks: record })));
    expect(again.winner).toBe(0);
    expect(again.ticks).toBe(live.tick);
    expect(again.truncated).toBeUndefined();
  }, 120_000);

  it.skipIf(SLOW_OFF)('rejoue un replay et trouve la même chose que pendant la partie', () => {
    const factions = ['z', 'isdaris'] as const;
    const live = createMatch([...factions], undefined, 'origine-remastered');
    const ais = [new AI(live, 0), new AI(live, 1)];
    const a = new Analyzer(live);
    const record: [number, Command[]][] = [];
    while (live.tick < 8 * 60 * TICK_RATE && live.winner === null) {
      const cmds = ais.flatMap((ai) => ai.think());
      if (cmds.length) record.push([live.tick, cmds]);
      live.step(cmds);
      a.observe();
    }
    const done = a.finish();
    const replay: Replay = JSON.parse(JSON.stringify({ v: 1, rules: REPLAY_RULES, factions, biome: '', handicap: [100, 100], ticks: record, endTick: live.tick }));
    const again = analyzeReplay(replay);
    expect(again.ticks).toBe(done.ticks);
    expect(again.faults).toEqual(done.faults);
    expect(again.notes).toEqual(done.notes);
    expect(again.timeline.length).toBe(Math.floor(live.tick / (10 * TICK_RATE)));
    for (const f of done.faults) expect(f.tick).toBeLessThanOrEqual(done.ticks);
    const md = reportMarkdown(again);
    expect(md).toContain('## J1 (');
    expect(md).toContain('### Tactique et stratégie');
  }, 120_000);
});

describe('stratégie suivie (plan.ts)', () => {
  // Marteau nordique: Nains, Drakes, Corbeaux, Walkyries, Sphinx.
  const army = (types: string[]) => {
    const w = createMatch(['dieux', 'humains']);
    const a = new Analyzer(w, ['marteau', null]);
    const [cx, cy] = [8 * FP, 8 * FP];
    run(w, 1, a);
    types.forEach((t, i) => w.spawn(t, 0, cx + (i % 4) * FP, cy + Math.floor(i / 4) * FP));
    run(w, 2, a);
    return a.finish();
  };

  it('tient l’armée de sa stratégie, pas une autre', () => {
    const kept = army([...Array(8).fill('nain'), 'drake', 'drake', 'walkyrie', 'sphinx']);
    expect(kept.plans?.map((p) => p.player)).toEqual([0]); // the other seat has no AI strategy
    expect(kept.plans![0].checks.find((c) => c.label === 'Armée')?.ok).toBe(true);
    const off = army([...Array(10).fill('golem'), 'nain', 'nain']);
    expect(off.plans![0].checks.find((c) => c.label === 'Armée')?.ok).toBe(false);
    expect(reportMarkdown(off)).toContain('### Stratégie : Marteau nordique');
  });

  it('ne juge pas une partie sans stratégie connue', () => {
    const w = createMatch(['dieux', 'humains']);
    const a = new Analyzer(w);
    run(w, 2, a);
    expect(a.finish().plans).toBeUndefined();
  });
});
