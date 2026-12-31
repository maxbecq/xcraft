// Each test file's time on the CI runner, for vitest.config.ts's shards: node scripts/test-durations.mjs <log>...
// <log>: `gh run view <id> --log` of a CI run (all three shards); several runs: each file's median, as the runners'
// speeds differ. Writes test-durations.json, seconds by file.
import { readFileSync, writeFileSync } from 'node:fs';

const times = {};
for (const log of process.argv.slice(2))
  for (const line of readFileSync(log, 'utf8').split('\n')) {
    // A file's line, colours stripped: « ✓ src/x.test.ts (12 tests) 345ms »; vitest leaves out the time of a quick one.
    const m = line.replace(/(\x1b|\^\[)\[[0-9;]*m/g, '').match(/[✓❯↓×] ((?:src|scripts|tools)\/\S+\.test\.ts) \(\d+ tests?[^)]*\)(?: (\d+)ms)?/);
    if (m) (times[m[1]] ??= []).push(Number(m[2] ?? 0));
  }
const seconds = Object.fromEntries(
  Object.entries(times).map(([f, t]) => [f, Math.max(0.1, Math.round(t.sort((a, b) => a - b)[t.length >> 1] / 100) / 10)]),
);
if (!Object.keys(seconds).length) throw new Error('no test file found in the logs');
writeFileSync('test-durations.json', JSON.stringify(Object.fromEntries(Object.entries(seconds).sort()), null, 1) + '\n');
console.log(Object.keys(seconds).length, 'files');
