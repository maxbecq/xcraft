import { describe, expect, it } from 'vitest';
import { SLOW_OFF } from '../slow-tests';
import { FP, dist, ticks } from '../sim/fixed';
import { FACTIONS } from '../data';
import { type Dir, type GameMap } from '../map';
import { createMatch } from '../sim/setup';
import { type Entity, World } from '../sim/world';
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

  /** A base (x < 30) shut by a ridge two tiles thick with a gap of four (y 38 to 41), walled by two of its buildings. */
  function walledIn(faction: 'humains' | 'isdaris') {
    const N = 80;
    const level = new Uint8Array(N * N);
    for (let y = 0; y < N; y++) for (const x of [30, 31]) if (y < 38 || y > 41) level[y * N + x] = 1;
    const map: GameMap = { width: N, height: N, level, ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) };
    const w = new World(map, 2);
    w.players[0].faction = faction;
    w.spawn(FACTIONS[faction].hq, 0, 10 * FP, 38 * FP);
    w.spawn(FACTIONS.humains.hq, 1, 70 * FP, 38 * FP);
    [w.players[0].minerals, w.players[0].energy] = [500, 500];
    for (let i = 0; i < 4; i++) w.spawn(FACTIONS[faction].worker, 0, 16 * FP, (36 + i) * FP);
    const ai = new AI(w, 0, undefined, 'hard');
    // The road out seen once, then the gap walled.
    for (let t = 0; t < ticks(2); t++) w.step(ai.think());
    const walls = [w.spawn(FACTIONS[faction].supply, 0, 30 * FP, 38 * FP), w.spawn(FACTIONS[faction].supply, 0, 30 * FP, 40 * FP)];
    if (faction === 'isdaris') for (const y of [38, 40]) w.spawn('espion', 0, 18 * FP, y * FP);
    const army = Array.from({ length: 6 }, (_, i) => w.spawn(faction === 'isdaris' ? 'creature' : 'legionnaire', 0, 20 * FP, (36 + i) * FP));
    return { w, ai, walls, army };
  }

  it('440 : une IA emmurée dans sa base abat le bâtiment qui ferme le passage', () => {
    const { w, ai, walls } = walledIn('humains');
    for (let t = 0; t < ticks(90) && walls.every((b) => w.entities.get(b.id)); t++) w.step(ai.think());
    // Before: both still standing after two minutes, the army idle behind them.
    expect(walls.some((b) => !w.entities.get(b.id))).toBe(true);
  });

  it('440 : les Isdaris emmurés sortent par deux Portes temporelles, sans rien abattre', () => {
    const { w, ai, walls, army } = walledIn('isdaris');
    for (let t = 0; t < ticks(120) && !army.some((u) => u.x > 33 * FP); t++) w.step(ai.think());
    expect(army.some((u) => w.entities.get(u.id) && u.x > 33 * FP)).toBe(true);
    expect(walls.every((b) => w.entities.get(b.id))).toBe(true);
  });

  it('442 : les Balistes plasma partent avec les renforts quand la vague dehors les escorte', () => {
    // Late (supply 191), the wave out, three soldiers at home: before, the five Balistes stayed home for good.
    const w = createMatch(['isdaris', 'humains'], undefined, 'origine-remastered');
    const ai = new AI(w, 0, undefined, 'hard');
    const wave = (ai as unknown as { wave: Set<number> }).wave;
    const home = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'obelisque')!;
    const [cx, cy] = [(w.map.width / 2) * FP, (w.map.height / 2) * FP];
    for (let i = 0; i < 172; i++) wave.add(w.spawn('creature', 0, cx + (i % 3) * FP, cy + (i >> 2) * FP).id);
    const [hx, hy] = [home.x + Math.sign(cx - home.x) * 6 * FP, home.y + Math.sign(cy - home.y) * 6 * FP];
    const balistes = Array.from({ length: 5 }, (_, i) => w.spawn('baliste', 0, hx + i * FP, hy));
    for (let i = 0; i < 3; i++) w.spawn('creature', 0, hx + i * FP, hy + FP);
    for (let t = 0; t < ticks(5); t++) w.step(ai.think());
    expect(balistes.filter((b) => wave.has(b.id)).length).toBe(5);
  });

  /** An Isdaris base (x 10) against a Conseil (x 60) and, far south, a Conseil with four Tours: the first is the target. */
  function thrownBack() {
    const N = 80;
    const map: GameMap = { width: N, height: N, level: new Uint8Array(N * N), ramp: new Array<Dir | null>(N * N).fill(null), rampStep: new Uint8Array(N * N) };
    const w = new World(map, 2);
    w.players[0].faction = 'isdaris';
    const home = w.spawn('obelisque', 0, 10 * FP, 40 * FP);
    w.players[0].minerals = 300;
    for (let i = 0; i < 4; i++) w.spawn('moissonneur', 0, 14 * FP, (38 + i) * FP);
    const main = w.spawn('conseil', 1, 60 * FP, 40 * FP);
    w.spawn('conseil', 1, 60 * FP, 74 * FP);
    for (const x of [54, 58, 62, 66]) w.spawn('tour', 1, x * FP, 70 * FP);
    const ai = new AI(w, 0, undefined, 'hard');
    const inner = ai as unknown as { wave: Set<number>; outmatched(wave: Entity[]): Entity[]; enemyTarget(home: Entity): Entity | undefined };
    return { w, ai, inner, home, main };
  }

  it('442 : un groupe qui recule ne repart pas dans la vague avant d’être rentré', () => {
    const { w, ai, inner, home } = thrownBack();
    const group = Array.from({ length: 4 }, (_, i) => w.spawn('archer', 0, 46 * FP, (38 + i) * FP));
    for (const u of group) inner.wave.add(u.id);
    // Outmatched once: before, the next think took it back into the wave as reinforcements, into the fight again.
    let once = false;
    inner.outmatched = (wave) => (once ? [] : ((once = true), wave.filter((u) => group.includes(u))));
    for (let t = 0; t < ticks(6); t++) {
      w.step(ai.think());
      if (once) expect(group.filter((u) => inner.wave.has(u.id) && dist(u.x, u.y, home.x, home.y) > 20 * FP)).toEqual([]);
    }
  });

  it('442 : repoussée quatre fois de la même base, l’IA vise ailleurs', () => {
    const { w, ai, inner, home, main } = thrownBack();
    expect(inner.enemyTarget(home)).toBe(main);
    inner.outmatched = (wave) => wave.filter((u) => u.type === 'archer');
    // Before: the same base, whatever.
    let elsewhere = false;
    for (let k = 0; k < 4 && !elsewhere; k++) {
      for (let i = 0; i < 3; i++) inner.wave.add(w.spawn('archer', 0, 46 * FP, (38 + i) * FP).id);
      // Far enough apart to be four retreats (FLIGHT_GAP).
      for (let t = 0; t < ticks(12) && !elsewhere; t++) {
        w.step(ai.think());
        elsewhere = inner.enemyTarget(home) !== main;
      }
    }
    expect(elsewhere).toBe(true);
  });

  it.skipIf(SLOW_OFF)('444 : les Casernes humaines ne restent pas vides plus de 30 s pendant l’épargne pour la base suivante', () => {
    // Carrefour, Humains against Dieux, hard: from 5:40 to 7:30 the Casernes stood idle with up to 1 100 minerals.
    const w = createMatch(['humains', 'dieux'], undefined, 'carrefour-remastered');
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
    const w = createMatch(['isdaris', 'dieux'], undefined, 'origine-remastered');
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
