import { describe, expect, it } from 'vitest';
import type { BuildingDef } from '../data';
import { FP } from '../sim/fixed';
import { createMatch } from '../sim/setup';
import { creepOnView, networkKey, offAxis } from './power';

describe('creep trace angles', () => {
  it('measures how far a texture direction runs from the screen axes', () => {
    expect(offAxis(Math.PI / 4)).toBeCloseTo(0); // canvas (1, 1): straight up the screen
    expect(offAxis(-Math.PI / 4)).toBeCloseTo(0); // canvas (1, -1): straight across
    expect(offAxis(0)).toBeCloseTo(29.9, 0); // the texture's own axes land on screen diagonals
    expect(offAxis(Math.PI / 2)).toBeCloseTo(29.9, 0);
    expect(offAxis((27 * Math.PI) / 180)).toBeGreaterThan(22); // the jog direction of the routing
  });
});

describe('the network drawn anew', () => {
  it('when a Pod, fed, turns into a Pod supérieur, a node, under the same id (Adrien 21/12, Q48)', () => {
    const [intelligence, pod, tower] = [{ id: 1 }, { id: 7 }, { id: 9 }];
    expect(networkKey([intelligence, pod], [tower])).not.toBe(networkKey([intelligence], [pod, tower]));
    expect(networkKey([intelligence], [pod, tower])).toBe(networkKey([intelligence], [pod, tower]));
  });

  it('when a real Pod, a node by its own small creep, becomes a Pod supérieur (Adrien 22/12, backlog 526)', () => {
    const w = createMatch(['z', 'humains']);
    const pod = w.spawn('pod', 0, 40 * FP, 40 * FP);
    const key = () => networkKey(w.powerNetwork(0), []);
    expect(w.powerNetwork(0)).toContain(pod);
    const before = key();
    w.morph(pod, 'podsup');
    expect(key()).not.toBe(before);
  });
});

describe("an enemy's creep on ground in sight (backlog 554)", () => {
  it('is drawn once a tile of it is in sight, its source seen or not; never for ground out of sight', () => {
    const w = createMatch(['humains', 'z']);
    const pod = w.spawn('podsup', 1, 60 * FP, 60 * FP);
    const r = (pod.def as BuildingDef).power!;
    const visible = (x: number, y: number) => w.vision[0].visible(x, y);
    const look = () => { for (let i = 0; i < 4; i++) w.step([]); }; // vision: every 4 ticks
    look();
    expect([w.sees(0, pod), creepOnView(pod, visible)]).toEqual([false, false]);
    expect(creepOnView(pod, (x, y) => x === Math.floor(60 + r) + 1 && y === 60)).toBe(false); // the tile past its edge
    // A scout beside it: the edge comes in sight, the Pod does not.
    let met = false;
    for (let d = 14; d > 0 && !met; d -= 0.5) {
      const s = w.spawn('serf', 0, Math.round((60 + r + d) * FP), 60 * FP);
      look();
      met = creepOnView(pod, visible);
      if (met) expect(w.sees(0, pod)).toBe(false);
      w.remove(s);
    }
    expect(met).toBe(true);
  });
});
