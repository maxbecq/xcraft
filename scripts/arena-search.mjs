// Local search of one camp's AI settings on the arena (scripts/arena.test.ts): coordinate descent, one setting a step
// up then down, kept when the camp's seats win MARGIN games more than the best so far on the first half of the games
// (ARENA_KS=0) and do not lose on the second half (ARENA_KS=1). Only settings of src/ai (doctrine, strategies' minute
// and wave, KNOBS): no balance number. A journal line per try (JSON lines).
// Run: node scripts/arena-search.mjs <camp> <journal.jsonl> [shards]
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
const [camp, journal, shards = '9'] = process.argv.slice(2);
const MARGIN = 2;
const STRATEGIC = [['engage', 1, 0.25, 0, 2.5], ['retreat', 1.25, 0.25, 0.75, 3], ['attackShift', 0, 1, -4, 4], ['waveScale', 1, 0.2, 0.4, 2], ['waveScared', 0.75, 0.1, 0.4, 0.95], ['waveToTheEnd', 15, 5, 5, 60]];
// The Humans play the AI as it was: no doctrine, no strategies, no watch.
const params = [...(camp === 'humains' ? [] : STRATEGIC), ['stray', 12, 6, 6, 1e6], ['rejoin', 4, 2, 2, 8], ['gangUp', 1, 0.5, 0, 2]].map(([name, v, step, min, max]) => ({ name, v, start: v, step, min, max }));
const play = async (set, ks) => {
  const out = `${journal}.games`;
  if (existsSync(out)) rmSync(out);
  const env = { ...process.env, ARENA: '1', ARENA_WHICH: 'cand', ARENA_CAMPS: camp, ARENA_KS: ks, ARENA_K: '2', ARENA_SET: JSON.stringify({ [camp]: set }), ARENA_OUT: out };
  await Promise.all(Array.from({ length: +shards }, (_, i) => new Promise((done) => spawn('npx', ['vitest', 'run', 'scripts/arena.test.ts'], { env: { ...env, ARENA_SHARD: `${i}/${shards}` }, stdio: 'ignore' }).on('exit', done))));
  const rows = readFileSync(out, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((r) => r.ai === 'cand');
  return { wins: rows.reduce((s, r) => s + r.win, 0), games: rows.length, faults: +(rows.reduce((s, r) => s + Object.values(r.faults).reduce((a, b) => a + b, 0), 0) / rows.length).toFixed(1) };
};
// Only what differs from the start is sent (a doctrine sent turns the Humans' old AI into the new one).
const setting = () => Object.fromEntries(params.filter((p) => p.v !== p.start).map((p) => [p.name, p.v]));
const log = (o) => appendFileSync(journal, JSON.stringify({ camp, ...o }) + '\n');
let best = await play(setting(), '0');
let check = await play(setting(), '1');
log({ setting: setting(), ...best, check, kept: true, note: 'start' });
for (const p of params) {
  for (const dir of [1, -1]) {
    const old = p.v;
    p.v = p.name === 'stray' && dir === 1 ? 1e6 : Math.round((old + dir * p.step) * 100) / 100;
    if (p.v < p.min || p.v > p.max) { p.v = old; continue; }
    const r = await play(setting(), '0');
    let kept = false;
    let second;
    if (r.wins >= best.wins + MARGIN) {
      second = await play(setting(), '1');
      kept = second.wins >= check.wins;
    }
    log({ try: p.name, value: p.v, setting: setting(), ...r, check: second, kept });
    if (kept) { best = r; check = second; break; }
    p.v = old;
  }
}
log({ setting: setting(), ...best, check, kept: true, note: 'end' });
