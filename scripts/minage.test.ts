import { writeFileSync } from 'node:fs';
import { it } from 'vitest';
import { AI } from '../src/ai/ai';
import type { Faction, UnitDef } from '../src/data';
import { ticks } from '../src/sim/fixed';
import { createMatch } from '../src/sim/setup';
// Long four-AI games (backlog 136): idle workers once the bases run dry, minerals banked after minute 20, outcome.
// MINAGE_MAPS=origine-remastered,carrefour-remastered, MINAGE_MINUTES=45, MINAGE_N=2 (rotations of the seats), MINAGE_TEAMS=0,1,0,1 (teams).
// Run: MINAGE=1 MINAGE_OUT=report.json npx vitest run scripts/minage.test.ts --silent=false
it.skipIf(!process.env.MINAGE)('minage', async () => {
  // MINAGE_AI: another copy of the AI (a path from this file, e.g. ../src/ai/ai_base.ts copied from git), the one before a change.
  const Ai: typeof AI = process.env.MINAGE_AI ? ((await import(/* @vite-ignore */ process.env.MINAGE_AI)).AI as typeof AI) : AI;
  const maps = (process.env.MINAGE_MAPS ?? 'origine-remastered,carrefour-remastered').split(',');
  const minutes = Number(process.env.MINAGE_MINUTES ?? 45);
  const n = Number(process.env.MINAGE_N ?? 2);
  const all: Faction[] = ['z', 'dieux', 'isdaris', 'humains'];
  const rows: unknown[] = [];
  for (const map of maps) for (let k = 0; k < n; k++) {
    const order = all.map((_, i) => all[(i + k) % 4]);
    const w = createMatch(order, process.env.MINAGE_TEAMS ? process.env.MINAGE_TEAMS.split(',').map(Number) : undefined, map);
    const ais = order.map((_, p) => new Ai(w, p));
    const banked = order.map(() => 0);
    const carry = new Map<number, number>();
    // Per player: worst idle count after minute 20, idle worker-minutes after minute 20.
    const idlePeak = order.map(() => 0);
    const idleMin = order.map(() => 0);
    const alive = order.map(() => 0);
    while (w.winner === null && w.tick < ticks(minutes * 60)) {
      const up = order.map((_, p) => [...w.entities.values()].some((e) => e.owner === p && e.def.kind === 'building'));
      w.step(ais.flatMap((ai, p) => (up[p] ? ai.think() : [])));
      const late = w.tick >= ticks(20 * 60);
      for (const e of w.entities.values()) {
        if (e.def.kind !== 'unit' || !(e.def as UnitDef).worker) continue;
        const was = carry.get(e.id) ?? 0;
        if (late && was > 0 && e.carry === 0 && e.owner >= 0) banked[e.owner] += was;
        carry.set(e.id, e.carry);
      }
      if (late && w.tick % ticks(60) === 0) {
        const idle = order.map(() => 0);
        for (const e of w.entities.values()) if (e.def.kind === 'unit' && (e.def as UnitDef).worker && e.owner >= 0 && !e.order && !e.inside) idle[e.owner]++;
        for (let p = 0; p < order.length; p++) {
          idlePeak[p] = Math.max(idlePeak[p], idle[p]);
          idleMin[p] += idle[p];
          if ([...w.entities.values()].some((e) => e.owner === p && e.def.kind === 'building')) alive[p] = Math.round(w.tick / ticks(60));
        }
      }
    }
    const fieldsLeft = [...w.entities.values()].filter((e) => e.type === 'minerai' && e.amount > 0);
    const row = {
      map, k, order, minute: Math.round(w.tick / ticks(60)), winner: w.winner === null ? null : order[w.winner] ?? w.winner,
      fieldsLeft: fieldsLeft.length, mineralsLeft: fieldsLeft.reduce((s, e) => s + e.amount, 0),
      players: order.map((f, p) => ({ f, banked: banked[p], idlePeak: idlePeak[p], idleMinutes: idleMin[p], lastMinute: alive[p] })),
    };
    console.log('MINAGE', JSON.stringify(row));
    rows.push(row);
  }
  if (process.env.MINAGE_OUT) writeFileSync(process.env.MINAGE_OUT, JSON.stringify(rows, null, 1));
}, 3_600_000);
