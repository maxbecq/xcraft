import { appendFileSync } from 'node:fs';
import { it } from 'vitest';
import type { AI } from '../src/ai/ai';
import type { Doctrine, Strategy } from '../src/ai/strategy';
import { Analyzer } from '../src/analysis/analyze';
import type { Faction, UnitDef } from '../src/data';
import { TICK_RATE } from '../src/sim/fixed';
import { createMatch } from '../src/sim/setup';

/** A path the run must be given: the frozen AI copies are not in git, so there is no default to fall back on. */
const need = (name: string) => process.env[name] ?? (() => { throw new Error(`${name}: the path of a frozen copy of the AI's ai module`); })();
// AI strength, by faction, in free-for-all, 2v2 and duels: every game is played once with the frozen AI in every
// seat (« base »), then once per faction with the candidate AI in that faction's seats only, the others frozen. A
// faction's AI is stronger when its seats win more often as candidate than as base, in the same games. Not a
// balance measure: the factions' own gaps cancel out. Per game and seat, a JSON line: win, idle workers
// (worker-minutes, all game and after minute 20; the minute of the first one), commands per minute, faults (analysis).
// Needs a frozen copy of the AI at the same depth as src/ai, not in git: ARENA_BASE, its ai module (e.g. ../src/ai-base/ai).
// Shards: ARENA_SHARD=2/8 plays every 8th game from the 3rd. ARENA_MODES=ffa,2v2,1v1, ARENA_K variations per setting.
// Run: ARENA=1 ARENA_OUT=out.jsonl npx vitest run scripts/arena.test.ts
const ALL: Faction[] = ['z', 'dieux', 'isdaris', 'humains'];

type Spec = { mode: string; map: string; factions: Faction[]; teams?: number[]; k: number; cand: Faction | null };

export function specs(modes: string[], k: number): Spec[] {
  const out: Omit<Spec, 'cand'>[] = [];
  for (const mode of modes) {
    if (mode === 'ffa')
      for (const map of ['origine', 'carrefour'])
        for (let r = 0; r < 4; r++) for (let i = 0; i < k; i++) out.push({ mode, map, factions: ALL.map((_, s) => ALL[(s + r) % 4]), k: i });
    if (mode === '2v2')
      // The three ways to pair four factions, each team on adjacent then opposite corners, both sides.
      for (const map of ['origine', 'carrefour'])
        for (const [a, b] of [[['z', 'dieux'], ['isdaris', 'humains']], [['z', 'isdaris'], ['dieux', 'humains']], [['z', 'humains'], ['dieux', 'isdaris']]] as Faction[][][])
          for (const [t, u] of [[a, b], [b, a]])
            for (const teams of [[0, 0, 1, 1], [0, 1, 0, 1]]) {
              const left = [...t];
              const right = [...u];
              const factions = teams.map((x) => (x === 0 ? left.shift()! : right.shift()!));
              for (let i = 0; i < k; i++) out.push({ mode, map, factions, teams, k: i });
            }
    if (mode === '1v1')
      for (const map of ['origine', 'carrefour', 'le-col'])
        for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) if (a !== b) for (let i = 0; i < k; i++) out.push({ mode, map, factions: [ALL[a], ALL[b]], k: i });
  }
  // ARENA_WHICH=base plays only the frozen games, =cand only the candidate's (the base ones known: the game is deterministic).
  const which = process.env.ARENA_WHICH ?? 'all';
  return out.flatMap((s) => [...(which === 'cand' ? [] : [null]), ...(which === 'base' ? [] : new Set(s.factions))].map((cand) => ({ ...s, cand })));
}

it.skipIf(!process.env.ARENA)('arena', async () => {
  const cmod = await import(/* @vite-ignore */ process.env.ARENA_CAND ?? '../src/ai/ai');
  const Cand = cmod.AI as typeof AI;
  // ARENA_SET='{"z":{"engage":1.25,"attackShift":-1,"waveScale":1.2}}': the candidate's doctrine and strategies changed
  // for a camp (the local search, scripts/tune.test.ts's settings); ARENA_CAMPS=z plays only that camp's candidate games.
  const set = JSON.parse(process.env.ARENA_SET ?? '{}') as Record<string, Record<string, number>>;
  const smod = await import(/* @vite-ignore */ (process.env.ARENA_CAND ?? '../src/ai/ai').replace(/ai$/, 'strategy'));
  const doctrines: Record<string, Doctrine> = {};
  for (const [camp, v] of Object.entries(set)) {
    const { attackShift = 0, waveScale = 1, waveGrowthShift = 0, extensionShift, ...rest } = v;
    // The AI's own knobs (ai.ts, KNOBS) by their names, the rest is the doctrine's.
    const knobs = (cmod.KNOBS?.[camp] ?? {}) as Record<string, number>;
    const doc: Record<string, number> = {};
    for (const [k, x] of Object.entries(rest)) (k in knobs ? knobs : doc)[k] = x;
    for (const st of smod.STRATEGIES[camp] as Strategy[]) {
      if (st.attackMinute !== undefined || attackShift) st.attackMinute = Math.max(0, (st.attackMinute ?? 0) + attackShift);
      if (st.wave !== undefined) st.wave = Math.max(2, Math.round(st.wave * waveScale));
      if (st.waveGrowth !== undefined) st.waveGrowth = Math.max(0, st.waveGrowth + waveGrowthShift);
      if (extensionShift !== undefined) st.extensionMinute = Math.max(1, (st.extensionMinute ?? 6) + extensionShift);
    }
    if (Object.keys(doc).length) doctrines[camp] = { ...(camp === 'humains' ? smod.LEGACY : smod.DOCTRINE), ...doc };
  }
  const camps = process.env.ARENA_CAMPS?.split(',');
  // ARENA_KS=1: only those variations (a second half of the games, to confirm a setting found on the first).
  const ks = process.env.ARENA_KS?.split(',').map(Number);
  const Base = (await import(/* @vite-ignore */ need('ARENA_BASE'))).AI as typeof AI;
  const minutes = Number(process.env.ARENA_MINUTES ?? 45);
  const [shard, shards] = (process.env.ARENA_SHARD ?? '0/1').split('/').map(Number);
  const list = specs((process.env.ARENA_MODES ?? 'ffa,2v2').split(','), Number(process.env.ARENA_K ?? 2));
  const tag = process.env.ARENA_TAG ?? 'run';
  for (let g = shard; g < list.length; g += shards) {
    const s = list[g];
    if (camps && s.cand && !camps.includes(s.cand)) continue;
    if (ks && !ks.includes(s.k)) continue;
    const w = createMatch(s.factions, s.teams, s.map);
    const hs = [100, 95, 105];
    w.players.forEach((p, i) => (p.handicap = hs[(i + s.k) % 3]));
    const ais = s.factions.map((f, p) => (f === s.cand ? new Cand(w, p, undefined, 'normal', doctrines[f] ? { doctrine: doctrines[f] } : {}) : new Base(w, p)));
    const delay = s.factions.map((_, p) => ((p * 3 + s.k * 7) % 5) * 10);
    const cmds = s.factions.map(() => 0);
    const idle = s.factions.map(() => [0, 0]);
    // The minute a worker was first seen idle (sampled every 10 s), null if none ever was.
    const firstIdle: (number | null)[] = s.factions.map(() => null);
    const a = new Analyzer(w);
    while (w.winner === null && w.tick < minutes * 60 * TICK_RATE) {
      const all = ais.flatMap((ai, p) => {
        if (w.tick < delay[p]) return [];
        const c = ai.think();
        cmds[p] += c.length;
        return c;
      });
      w.step(all);
      a.observe();
      // Idle while fields are left on the map (none left, idle workers are no fault).
      if (w.tick % (10 * TICK_RATE) === 0 && w.listed().fields.some((e) => e.amount > 0))
        for (const e of w.entities.values())
          if (e.owner >= 0 && e.def.kind === 'unit' && (e.def as UnitDef).worker && !e.inside && !e.order) {
            idle[e.owner][0] += 10 / 60;
            firstIdle[e.owner] ??= +(w.tick / TICK_RATE / 60).toFixed(1);
            if (w.tick > 20 * 60 * TICK_RATE) idle[e.owner][1] += 10 / 60;
          }
    }
    const r = a.finish();
    const team = (p: number) => w.players[p].team;
    const lines = s.factions.map((f, p) => ({
      tag, mode: s.mode, map: s.map, k: s.k, cand: s.cand, seat: p, faction: f, factions: s.factions.join(','), teams: s.teams?.join(','),
      ai: f === s.cand ? 'cand' : 'base',
      win: w.winner !== null && w.winner >= 0 && team(w.winner) === team(p) ? 1 : 0,
      draw: w.winner === null || w.winner < 0 ? 1 : 0,
      minutes: +(w.tick / TICK_RATE / 60).toFixed(1),
      idle: +idle[p][0].toFixed(1), idleLate: +idle[p][1].toFixed(1), firstIdle: firstIdle[p],
      cpm: +(cmds[p] / Math.max(1, w.tick / TICK_RATE / 60)).toFixed(1),
      faults: Object.fromEntries(Object.entries(r.faults.filter((x) => x.player === p).reduce<Record<string, number>>((m, x) => ((m[x.kind] = (m[x.kind] ?? 0) + 1), m), {}))),
    }));
    if (process.env.ARENA_OUT) appendFileSync(process.env.ARENA_OUT, lines.map((l) => JSON.stringify(l)).join('\n') + '\n');
    console.log('ARENA', g, s.mode, s.map, s.factions.join(','), s.cand ?? 'base', (w.tick / TICK_RATE / 60).toFixed(1), w.winner);
  }
}, 24 * 3600_000);
