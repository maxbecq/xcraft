import { it } from 'vitest';
import { AI } from '../src/ai/ai';
import type { Faction } from '../src/data';
import { fingerprint } from '../src/sim/fingerprint';
import { TICK_RATE } from '../src/sim/fixed';
import { createMatch } from '../src/sim/setup';

// A 3 v 3 of AIs on « Trois contre trois », to the end: who wins, when, what a tick costs, and the same game twice
// gives the same world (determinism at six). Not a balance measure.
// Run: TROIS=1 npx vitest run scripts/trois.test.ts --silent=false (TROIS_MINUTES, default 60).
// vitest keeps console.log quiet here (its config): written straight out.
const say = (s: string) => process.stderr.write(`${s}\n`);

it.skipIf(!process.env.TROIS)('a 3 v 3 of AIs plays to its end, the same twice', () => {
  const factions: Faction[] = ['humains', 'isdaris', 'z', 'dieux', 'dieux', 'humains'];
  const teams = [0, 1, 0, 1, 0, 1];
  const minutes = Number(process.env.TROIS_MINUTES ?? 60);
  const play = (until = Infinity) => {
    const w = createMatch(factions, teams, 'trois-contre-trois');
    const ais = factions.map((_, p) => new AI(w, p, undefined, 'normal', { seed: 3 + p }));
    let worst = 0;
    const t0 = performance.now();
    while (w.winner === null && w.tick < Math.min(until, minutes * 60 * TICK_RATE)) {
      const a = performance.now();
      w.step(ais.flatMap((ai) => ai.think()));
      worst = Math.max(worst, performance.now() - a);
      if (w.tick % (5 * 60 * TICK_RATE) === 0) {
        const alive = w.players.map((p) => [...w.entities.values()].filter((e) => e.owner === p.id && e.def.kind === 'unit').length);
        say(`minute ${w.tick / TICK_RATE / 60}: units by seat ${alive.join(' ')}`);
      }
    }
    return { w, ms: performance.now() - t0, worst };
  };
  const { w, ms, worst } = play();
  const winner = w.winner;
  say(`end at minute ${(w.tick / TICK_RATE / 60).toFixed(1)}, winner seat ${winner} (team ${winner !== null && winner >= 0 ? w.players[winner].team : '-'}), ${(ms / w.tick).toFixed(2)} ms a tick on average, ${worst.toFixed(0)} ms at worst`);
  if (winner === null) throw new Error('no winner within the time given');
  // Determinism: the first ten minutes again, the same world.
  const ten = 10 * 60 * TICK_RATE;
  const a = play(ten).w;
  const b = play(ten).w;
  if (fingerprint(a) !== fingerprint(b)) throw new Error('two runs of the same 3 v 3 differ');
}, 3 * 3600_000);
