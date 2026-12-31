import { Session } from 'node:inspector';
import { it } from 'vitest';
import { AI, KNOBS } from '../src/ai/ai';
import type { Faction } from '../src/data';
import { FP, ticks } from '../src/sim/fixed';
import { createMatch } from '../src/sim/setup';
import { World } from '../src/sim/world';
import { Grid } from '../src/sim/grid';
// CPU cost of the simulation and the AI, and a fingerprint of the end state (it must not change when optimising).
// Each game is played RUNS times (3) and every tick keeps its shortest time: the games are the same tick for tick, and
// one run alone says little (a busy machine gave 41 ticks over 50 ms on a game that had none the next time).
// Run: PERF=1 npx vitest run scripts/perf.test.ts
//   GAME=carrefour-remastered:humains,isdaris,z,dieux:1070   that game alone (map, sides, seconds) instead of the usual ones
//   ROADS=1000  no cap on the roads to fields searched in one thought (the AI before backlog 152's piste 4)
//   TIME=tend   the time of that one method of the AI, by tick
//   PROFILE=1   where the time goes, sampled by V8's own profiler during the last run (AT=16940: that tick alone)
// Not a timer round every method: two clock readings a call, on thousands of calls of small methods, made a tick of
// 7 ms read 45 (backlog 152).
const fingerprint = (w: World) => {
  let h = w.tick;
  for (const e of w.entities.values()) h = (Math.imul(h, 31) + e.id * 7 + e.x * 3 + e.y * 5 + e.hp) | 0;
  for (const p of w.players) h = (Math.imul(h, 31) + p.minerals + p.energy * 3) | 0;
  return h;
};
type Node = { id: number; callFrame: { functionName: string; url: string; lineNumber: number }; children?: number[] };
type Profile = { nodes: Node[]; samples: number[]; timeDeltas: number[] };
it.skipIf(!process.env.PERF)('perf', () => {
  const RUNS = Number(process.env.RUNS ?? 3);
  // ROADS=1000: the roads to fields searched in one thought (KNOBS.fieldRoads), to weigh that cap.
  if (process.env.ROADS) for (const k of Object.values(KNOBS)) k.fieldRoads = Number(process.env.ROADS);
  const AT = process.env.AT ? Number(process.env.AT) : -1;
  // Path searches are counted, not timed (the profile times them).
  let paths = 0;
  const gp = Grid.prototype as unknown as { findPath: (...a: number[]) => number[] };
  const find = gp.findPath;
  gp.findPath = function (this: Grid, ...a: number[]) {
    paths++;
    return find.apply(this, a);
  };
  // TIME=tend: that one method of the AI timed by tick (a few calls a tick, unlike a timer round every method).
  const timed = process.env.TIME;
  let spent = 0;
  if (timed) {
    const ap = AI.prototype as unknown as Record<string, (...a: unknown[]) => unknown>;
    const inner = ap[timed];
    ap[timed] = function (this: AI, ...a: unknown[]) {
      const t = performance.now();
      const r = inner.apply(this, a);
      spent += performance.now() - t;
      return r;
    };
  }
  // The sampled profile: microseconds by function, its own and with what it calls.
  const session = process.env.PROFILE ? new Session() : null;
  session?.connect();
  session?.post('Profiler.enable');
  session?.post('Profiler.setSamplingInterval', { interval: 100 });
  const own = new Map<string, number>();
  const whole = new Map<string, number>();
  const add = (p: Profile) => {
    const self = new Map<number, number>();
    p.samples.forEach((id, i) => self.set(id, (self.get(id) ?? 0) + p.timeDeltas[i]));
    const kids = new Map(p.nodes.map((n) => [n.id, n.children ?? []]));
    const incl = (id: number): number => (self.get(id) ?? 0) + (kids.get(id) ?? []).reduce((a, c) => a + incl(c), 0);
    for (const n of p.nodes) {
      const file = n.callFrame.url.split('/').slice(-1)[0].split('?')[0];
      if (!n.callFrame.url.includes('/src/')) continue; // the game's own code
      const k = `${n.callFrame.functionName || '(anonymous)'} ${file}:${n.callFrame.lineNumber + 1}`;
      own.set(k, (own.get(k) ?? 0) + (self.get(n.id) ?? 0));
      whole.set(k, (whole.get(k) ?? 0) + incl(n.id)); // a function that calls itself counts twice
    }
  };
  const sampled = (on: boolean, f: () => void) => {
    if (!session || !on) return f();
    session.post('Profiler.start');
    f();
    session.post('Profiler.stop', (_e: unknown, r: unknown) => add((r as unknown as { profile: Profile }).profile));
  };
  const run = (label: string, make: () => World, seconds: number) => {
    const n = ticks(seconds);
    let [aiMin, simMin]: [number[], number[]] = [[], []];
    let partMin: number[] = [];
    let w = make();
    let print = 0;
    for (let r = 0; r < RUNS; r++) {
      w = make();
      const ais = w.players.map((p) => new AI(w, p.id));
      const last = r === RUNS - 1;
      for (let t = 0; t < n && w.winner === null; t++) {
        const on = last && (AT < 0 || w.tick === AT);
        spent = 0;
        const a = performance.now();
        let cmds: ReturnType<AI['think']> = [];
        sampled(on, () => (cmds = ais.flatMap((x) => x.think())));
        const b = performance.now();
        sampled(on, () => w.step(cmds));
        const c = performance.now();
        aiMin[t] = Math.min(aiMin[t] ?? Infinity, b - a);
        partMin[t] = Math.min(partMin[t] ?? Infinity, spent);
        simMin[t] = Math.min(simMin[t] ?? Infinity, c - b);
      }
      // The same game each time, or the shortest times mean nothing.
      if (r && fingerprint(w) !== print) throw new Error(`${label}: run ${r + 1} ended differently`);
      print = fingerprint(w);
      [aiMin, simMin] = [aiMin.slice(0, w.tick), simMin.slice(0, w.tick)];
    }
    partMin = partMin.slice(0, w.tick);
    const total = aiMin.map((x, t) => x + simMin[t]);
    const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
    const sorted = [...total].sort((a, b) => a - b);
    const q = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))].toFixed(1);
    const peakAt = total.indexOf(sorted[sorted.length - 1]);
    const units = [...w.entities.values()].filter((e) => e.def.kind === 'unit').length;
    process.stdout.write(`\nPERF ${label} (shortest of ${RUNS}): sim ${((sum(simMin) * 1000) / w.tick).toFixed(0)} µs/tick, ai ${((sum(aiMin) * 1000) / w.tick).toFixed(0)} µs/tick, p99 ${q(0.99)} ms, peak ${sorted[sorted.length - 1].toFixed(1)} ms (tick ${peakAt}, ai ${aiMin[peakAt].toFixed(1)} ms), worst ai ${Math.max(...aiMin).toFixed(1)} ms (tick ${aiMin.indexOf(Math.max(...aiMin))}), over 16 ms ${total.filter((x) => x > 16).length}, units ${units}, ticks ${w.tick}, fp ${print}${timed ? `, ${timed} ${((sum(partMin) * 1000) / w.tick).toFixed(0)} µs/tick, worst ${Math.max(...partMin).toFixed(1)} ms (tick ${partMin.indexOf(Math.max(...partMin))}), over 4 ms ${partMin.filter((x) => x > 4).length}` : ''}\n`);
  };
  const game = process.env.GAME?.split(':');
  if (game) run(`game ${game[1]} on ${game[0]}`, () => createMatch(game[1].split(',') as Faction[], undefined, game[0]), Number(game[2] ?? 12 * 60));
  else {
    if (!process.env.BATTLE) for (const pair of [['humains', 'isdaris'], ['z', 'humains']] as [Faction, Faction][]) run(`game ${pair.join('-')} 12 min`, () => createMatch(pair), 12 * 60);
    // A big fight in the middle of the map: 100 soldiers a side.
    run('battle 200 units 40 s', () => {
      const w = createMatch(['humains', 'isdaris']);
      for (let i = 0; i < 100; i++) {
        w.spawn('auxiliaire', 0, (44 + (i % 10)) * FP, (52 + Math.floor(i / 10)) * FP);
        w.spawn(i % 2 ? 'creature' : 'archer', 1, (56 + (i % 10)) * FP, (52 + Math.floor(i / 10)) * FP);
      }
      return w;
    }, 40);
  }
  process.stdout.write(`\nPATHS ${paths} searches (all runs)\n`);
  const top = (m: Map<string, number>) => [...m].sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, us]) => `${k} ${(us / 1000).toFixed(1)}ms`).join(' | ');
  if (own.size) process.stdout.write(`\nPROFILE own time: ${top(own)}\nPROFILE with callees: ${top(whole)}\n`);
}, 1_800_000);
