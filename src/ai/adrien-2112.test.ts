import { describe, expect, it } from 'vitest';
import { SLOW_OFF } from '../slow-tests';
import { FP, ticks } from '../sim/fixed';
import { FACTIONS } from '../data';
import { type Dir, type GameMap } from '../map';
import { createMatch } from '../sim/setup';
import { World } from '../sim/world';
import { AI } from './ai';

/** Adrien's notes on the AI of 21/12 (backlog 439 to 445). */
describe('IA : remarques d’Adrien du 21/12', () => {
  it('439 : un dieu presque mort, seul face à une armée loin de sa base, rentre par Retour à Asgaard', () => {
    const w = createMatch(['dieux', 'humains']);
    const ai = new AI(w, 0);
    const [cx, cy] = [(w.map.width / 2) * FP, (w.map.height / 2) * FP];
    const thor = w.spawn('thor', 0, cx, cy);
    thor.hp = Math.floor(thor.maxHp / 5);
    for (let i = 0; i < 8; i++) w.spawn('legionnaire', 1, cx + (3 + (i % 2)) * FP, cy + ((i % 4) - 2) * FP);
    let cast = false;
    for (let t = 0; t < ticks(3) && !cast; t++) {
      const out = ai.think();
      cast = out.some((c) => c.kind === 'ability' && c.name === 'retourasgaard' && c.ids.includes(thor.id));
      w.step(out);
    }
    expect(cast).toBe(true);
  });

  it('441 : une vague au pied d’une falaise, sous le feu d’en haut qu’elle ne voit pas, recule au lieu d’y mourir', () => {
    // A plateau (x ≥ 50) with no way up: the Phalangistes on its edge shoot the wave below, which sees none of them.
    const N = 80;
    const level = new Uint8Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 50; x < N; x++) level[y * N + x] = 1;
    const map: GameMap = { width: N, height: N, level, ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) };
    const w = new World(map, 2);
    w.spawn(FACTIONS.humains.hq, 0, 10 * FP, 40 * FP);
    w.spawn(FACTIONS.humains.hq, 1, 70 * FP, 40 * FP);
    w.players[0].minerals = 2000;
    for (let i = 0; i < 4; i++) w.spawn('serf', 0, 12 * FP, (36 + i) * FP);
    const ai = new AI(w, 0, undefined, 'hard');
    const wave = [
      ...Array.from({ length: 8 }, (_, i) => w.spawn('legionnaire', 0, (44 + (i % 2)) * FP, (37 + (i >> 1)) * FP)),
      ...Array.from({ length: 4 }, (_, i) => w.spawn('auxiliaire', 0, 43 * FP, (38 + i) * FP)),
    ];
    for (let i = 0; i < 6; i++) w.spawn('phalangiste', 1, 52 * FP, (37 + i) * FP);
    for (const u of wave) (ai as unknown as { wave: Set<number> }).wave.add(u.id);
    for (let t = 0; t < ticks(40); t++) w.step(ai.think());
    // Before: all twelve dead at the cliff's foot within 33 s.
    const alive = wave.filter((u) => w.entities.get(u.id));
    expect(alive.length).toBeGreaterThanOrEqual(8);
    expect(alive.every((u) => u.x < 40 * FP)).toBe(true);
  });

  it.skipIf(SLOW_OFF)('444 : les Casernes humaines ne restent pas vides plus de 30 s pendant l’épargne pour la base suivante', () => {
    // Carrefour, Humains against Dieux, hard: from 5:40 to 7:30 the Casernes stood idle with up to 1 100 minerals.
    const w = createMatch(['humains', 'dieux'], undefined, 'carrefour');
    const ais = [new AI(w, 0, undefined, 'hard'), new AI(w, 1, undefined, 'hard')];
    let since = -1;
    let worst = 0;
    while (w.winner === null && w.tick < ticks(8 * 60)) {
      w.step(ais.flatMap((a) => a.think()));
      const casernes = [...w.entities.values()].filter((b) => b.owner === 0 && b.type === 'caserne' && b.buildLeft === 0);
      if (casernes.length && casernes.every((b) => b.queue.length === 0) && w.players[0].minerals >= 100) since = since < 0 ? w.tick : since;
      else since = -1;
      if (since >= 0) worst = Math.max(worst, w.tick - since);
    }
    expect(worst).toBeLessThan(ticks(30));
  }, 180_000);

  it.skipIf(SLOW_OFF)('445 : l’IA Isdaris ne monte pas plus de cinq Portails', () => {
    // Origine, Isdaris against Dieux, hard: seven Portails by the 20th minute before.
    const w = createMatch(['isdaris', 'dieux'], undefined, 'origine');
    const ais = [new AI(w, 0, undefined, 'hard'), new AI(w, 1, undefined, 'hard')];
    let most = 0;
    while (w.winner === null && w.tick < ticks(18 * 60)) {
      w.step(ais.flatMap((a) => a.think()));
      if (w.tick % 200 === 0) most = Math.max(most, [...w.entities.values()].filter((b) => b.owner === 0 && b.type === 'portail').length);
    }
    expect(most).toBeGreaterThanOrEqual(3);
    expect(most).toBeLessThanOrEqual(5);
  }, 300_000);
});
