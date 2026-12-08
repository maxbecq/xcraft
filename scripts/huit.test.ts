import { it } from 'vitest';
import { AI } from '../src/ai/ai';
import type { Faction } from '../src/data';
import { fingerprint } from '../src/sim/fingerprint';
import { TICK_RATE } from '../src/sim/fixed';
import { createMatch } from '../src/sim/setup';

// Eight AIs (4 v 4) on « Quatre contre quatre » against six (3 v 3) on « Trois contre trois », the same minutes: what a
// tick costs (simulation and AIs, no interface, no sound), and the 4 v 4 twice gives the same world minute by minute
// (determinism at eight). Not a balance measure.
// Run: HUIT=1 npx vitest run scripts/huit.test.ts --silent=false (HUIT_MINUTES, default 20).
const say = (s: string) => process.stderr.write(`${s}\n`);
const RACES: Faction[] = ['humains', 'isdaris', 'z', 'dieux'];

function play(map: string, seats: number, minutes: number) {
  const factions = Array.from({ length: seats }, (_, i) => RACES[Math.floor(i / 2) % 4]);
  const w = createMatch(factions, factions.map((_, i) => i % 2), map);
  const ais = factions.map((_, p) => new AI(w, p, undefined, 'normal', { seed: 3 + p }));
  const prints: string[] = [];
  const cost: number[] = [];
  let worst = 0;
  let spent = 0;
  while (w.winner === null && w.tick < minutes * 60 * TICK_RATE) {
    const a = performance.now();
    w.step(ais.flatMap((ai) => ai.think()));
    const d = performance.now() - a;
    worst = Math.max(worst, d);
    spent += d;
    if (w.tick % (60 * TICK_RATE) === 0) {
      prints.push(String(fingerprint(w)));
      cost.push(spent / (60 * TICK_RATE));
      spent = 0;
    }
  }
  return { w, prints, cost, worst };
}

it.skipIf(!process.env.HUIT)('eight AIs cost per tick against six, and play the same twice', () => {
  const minutes = Number(process.env.HUIT_MINUTES ?? 20);
  const six = play('trois-contre-trois', 6, minutes);
  const eight = play('quatre-contre-quatre', 8, minutes);
  const again = play('quatre-contre-quatre', 8, minutes);
  const avg = (c: number[]) => c.reduce((a, b) => a + b, 0) / Math.max(1, c.length);
  say(`six:   ${avg(six.cost).toFixed(2)} ms a tick on average, ${six.worst.toFixed(0)} ms at worst, by minute ${six.cost.map((c) => c.toFixed(1)).join(' ')}`);
  say(`eight: ${avg(eight.cost).toFixed(2)} ms a tick on average, ${eight.worst.toFixed(0)} ms at worst, by minute ${eight.cost.map((c) => c.toFixed(1)).join(' ')}`);
  say(`eight / six: ${(avg(eight.cost) / avg(six.cost)).toFixed(2)}; end of the 4 v 4: minute ${(eight.w.tick / TICK_RATE / 60).toFixed(1)}, winner ${eight.w.winner}`);
  const differ = eight.prints.findIndex((p, i) => p !== again.prints[i]);
  say(`determinism at eight: ${eight.prints.length} minutes compared, ${differ < 0 && eight.prints.length === again.prints.length ? 'the same' : `differ from minute ${differ + 1}`}`);
  if (differ >= 0 || eight.prints.length !== again.prints.length || eight.w.tick !== again.w.tick) throw new Error('two runs of the same 4 v 4 differ');
}, 4 * 3600_000);
