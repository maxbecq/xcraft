import { expect, it } from 'vitest';
import { MODULES } from '../data';
import { FP, ticks } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import type { Entity } from '../sim/world';
import { AI } from './ai';

// The Cuve génétique is among the AI's late researches (from minute 10): it goes on a Portail that trains nothing at the
// time, which a long game hardly ever leaves it. Held idle here, the AI must order it and have it stand at its place.
it('the AI raises a Cuve génétique at its place on an idle Portail (backlog 459)', () => {
  const w = createMatch(['isdaris', 'humains']);
  const ai = new AI(w, 0);
  const hq = [...w.entities.values()].find((e) => e.owner === 0 && e.type === 'emetteur') ?? [...w.entities.values()].find((e) => e.owner === 0 && e.def.kind === 'building')!;
  const [tx, ty] = (ai as unknown as { spot: (t: string, h: Entity) => [number, number] | null }).spot('portail', hq)!;
  const b = w.spawn('portail', 0, tx * FP, ty * FP);
  w.tick = ticks(60 * 11);
  const cuve = () => [...w.entities.values()].find((e) => e.type === 'modcuvegenetique' && e.buildLeft === 0);
  for (let t = 0; t < ticks(60 * 5) && !cuve(); t++) {
    w.players[0].minerals = w.players[0].energy = 5000;
    // No unit asked of a Portail.
    w.step(ai.think().filter((c) => !(c.kind === 'train' && c.ids.some((id) => w.entities.get(id)?.type === 'portail') && !MODULES.portail.some(([x]) => x === c.type))));
  }
  const m = cuve()!;
  expect(m).toBeDefined();
  const host = w.entities.get(m.host)!;
  expect([m.tx - host.tx, m.ty - host.ty]).toEqual(MODULES.portail.find(([x]) => x === 'cuvegenetique')![2]);
  expect(host.exts).toContain('cuvegenetique');
  expect(b.hp).toBeGreaterThan(0);
}, 60000);
