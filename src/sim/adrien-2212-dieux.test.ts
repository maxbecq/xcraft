import { describe, expect, it } from 'vitest';
import { spell } from '../data';
import { FP, ticks } from './fixed';
import { marksOf } from '../render/marks';
import { createMatch } from './setup';
import type { Entity, World } from './world';

/** Adrien's mail of 22/12: the bugs of every side, then the Dieux. */
const run = (w: World, seconds: number) => {
  for (let i = 0; i < ticks(seconds); i++) w.step([]);
};
const of = (w: World, type: string) => [...w.entities.values()].filter((e) => e.type === type);
const use = (w: World, e: Entity, name: string, x?: number, y?: number) => w.step([{ player: e.owner, kind: 'ability', ids: [e.id], name, ...(x === undefined ? {} : { x, y }) }]);

/** A match over a map with chasms, and a tile of one with void all round it, 3 tiles off. */
function voids(): { w: World; vx: number; vy: number; ground: [number, number] } {
  const w = createMatch(['dieux', 'humains'], undefined, 'les-ponts');
  const { width, height, chasm } = w.map;
  const deep = (x: number, y: number, r: number) => {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (!chasm![(y + dy) * width + x + dx]) return false;
    return true;
  };
  for (let y = 4; y < height - 4; y++)
    for (let x = 4; x < width - 4; x++)
      if (deep(x, y, 1)) {
        // The open tile nearest to it.
        const [gx, gy] = w.grid.nearestOpen(x, y);
        return { w, vx: x * FP + FP / 2, vy: y * FP + FP / 2, ground: [gx * FP + FP / 2, gy * FP + FP / 2] };
      }
  throw new Error('no chasm');
}

describe('522: a flyer sent over the void', () => {
  it('goes there, and stays', () => {
    const { w, vx, vy, ground } = voids();
    const drake = w.spawn('drake', 0, ground[0], ground[1]);
    for (const kind of ['move', 'smart', 'attack'] as const) {
      w.placeAt(drake, ground[0], ground[1]);
      w.step([{ player: 0, kind, ids: [drake.id], x: vx, y: vy }]);
      run(w, 6);
      expect(drake.order, kind).toBeNull();
      expect(Math.hypot(drake.x - vx, drake.y - vy), kind).toBeLessThan(FP / 2);
      run(w, 5);
      expect(Math.hypot(drake.x - vx, drake.y - vy), kind).toBeLessThan(FP / 2);
    }
  });
});

describe('503: an Élémentaire in the air over the void', () => {
  it('takes no form that walks, but one that flies', () => {
    const { w, vx, vy } = voids();
    const air = w.spawn('elemair', 0, vx, vy);
    for (const [form, no] of [['formefeu', true], ['formeterre', true], ['formeeau', false]] as const) expect(w.groundless(air, form), form).toBe(no);
    use(w, air, 'formeterre');
    expect(air.type).toBe('elemair');
    use(w, air, 'formeeau');
    expect(air.type).toBe('elemeau');
  });

  it('two of them do not merge', () => {
    const { w, vx, vy } = voids();
    const a = w.spawn('elemair', 0, vx, vy);
    w.spawn('elemair', 0, vx + FP, vy);
    expect(w.groundless(a, 'fusion')).toBe(true);
    use(w, a, 'fusion');
    expect(of(w, 'golem')).toHaveLength(0);
    expect(of(w, 'elemair')).toHaveLength(2);
  });

  it.each([true, false])('merges with one above the ground where that one stands (cast from the void: %s)', (fromVoid) => {
    const { w } = voids();
    // A chasm tile, the ground just west of it.
    const { width, chasm } = w.map;
    const i = chasm!.findIndex((v, k) => !!v && w.grid.stands((k - 1) % width, Math.floor(k / width)));
    const [x, y] = [(i % width) * FP + FP / 2, Math.floor(i / width) * FP + FP / 2];
    const out = w.spawn('elemair', 0, x, y);
    const on = w.spawn('elementaire', 0, x - FP, y);
    use(w, fromVoid ? out : on, 'fusion');
    const [golem] = of(w, 'golem');
    expect(golem).toBeDefined();
    expect(Math.hypot(golem.x - (x - FP), golem.y - y)).toBeLessThan(FP);
    expect(w.caught(golem)).toBe(false);
  });
});

describe('500: Célérité naine', () => {
  /** What a Nain sent at a target 3 tiles off takes from it by its first contact, and the time its next blow comes at. */
  const charge = (type: string, celerite: boolean) => {
    const w = createMatch(['dieux', 'humains']);
    if (celerite) w.players[0].upgrades.celerite = 1;
    const [x, y] = [(w.map.width * FP) / 2, (w.map.height * FP) / 2];
    const foe = w.spawn(type, 1, x + 4 * FP, y);
    foe.stand = true;
    foe.held = ticks(60);
    const nain = w.spawn('nain', 0, x, y);
    w.step([{ player: 0, kind: 'attack', ids: [nain.id], x: foe.x, y: foe.y, target: foe.id }]);
    const leapt = nain.boost > 0;
    const marks = marksOf(nain).length;
    const full = foe.hp + foe.shield;
    for (let i = 0; i < ticks(5) && foe.hp + foe.shield === full; i++) w.step([]);
    return { w, nain, foe, leapt, marks, lost: full - foe.hp - foe.shield };
  };

  it.each(['legionnaire', 'ankylosaure'])('the leap ends with a blow of its own against a %s, worth its attack', (type) => {
    const plain = charge(type, false);
    const leap = charge(type, true);
    expect([plain.leapt, leap.leapt, leap.marks]).toEqual([false, true, 0]);
    expect(plain.lost).toBeGreaterThan(0);
    // The blow of the impact, and the ordinary one.
    expect(leap.lost).toBe(2 * plain.lost);
    // Only one an impact, and the leap is over.
    expect(leap.nain.boost).toBe(0);
    const hp = leap.foe.hp;
    run(leap.w, 1);
    expect(leap.foe.hp).toBe(hp);
  });
});

describe("504: Isis's Soins divins", () => {
  it('30 energy (1 less a level, as every god spell), 5 s, 150 / 175 / 200 hp at 6 / 7 / 8', () => {
    expect([1, 2, 3].map((l) => [spell('soinsdivins', l).damage, spell('soinsdivins', l).range])).toEqual([[150, 6], [175, 7], [200, 8]]);
    expect([spell('soinsdivins', 1).mana, spell('soinsdivins', 3).mana, spell('soinsdivins', 1).cooldown]).toEqual([30, 28, 5]);
  });

  it('heals one other god, never a common unit nor herself, and costs nothing over a god already whole', () => {
    const w = createMatch(['dieux', 'humains']);
    const [x, y] = [(w.map.width * FP) / 2, (w.map.height * FP) / 2];
    const isis = Object.assign(w.spawn('isis', 0, x, y), { mana: 100 * FP, hp: 50 });
    const nain = Object.assign(w.spawn('nain', 0, x + 3 * FP, y), { hp: 10 });
    const thor = Object.assign(w.spawn('thor', 0, x, y + 4 * FP), { hp: 100 });
    for (const t of [nain, isis]) expect(w.castAt(isis, 'soinsdivins', t.x, t.y)).toBe(false);
    expect(isis.mana).toBe(100 * FP);
    use(w, isis, 'soinsdivins', thor.x, thor.y);
    expect(thor.hp).toBeGreaterThanOrEqual(250);
    expect(thor.hp).toBeLessThan(255);
    expect(isis.mana).toBeLessThan(71 * FP);
    // Not again before 5 s.
    run(w, 4);
    expect(w.ready(isis, 'soinsdivins')).toBe(false);
    run(w, 1.2);
    expect(w.ready(isis, 'soinsdivins')).toBe(true);
    thor.hp = thor.maxHp;
    isis.mana = 100 * FP;
    expect(w.castAt(isis, 'soinsdivins', thor.x, thor.y)).toBe(true);
    expect(isis.mana).toBe(100 * FP);
  });
});

describe('501: the Sphinx in stone', () => {
  /** A Sphinx that walked east (`dx`, `dy`: the way), turned to stone, and a foe `deg` degrees off that way, 4 tiles from it. */
  const scene = (dx: number, dy: number, deg: number) => {
    const w = createMatch(['dieux', 'humains']);
    w.players[0].upgrades.peauroc = 1;
    const [x, y] = [(w.map.width * FP) / 2, (w.map.height * FP) / 2];
    const sphinx = w.spawn('sphinx', 0, x, y);
    w.step([{ player: 0, kind: 'move', ids: [sphinx.id], x: x + 2 * dx * FP, y: y + 2 * dy * FP }]);
    run(w, 4);
    expect(sphinx.order).toBeNull();
    use(w, sphinx, 'statue');
    expect(sphinx.statue).toBeGreaterThan(0);
    const a = Math.atan2(dy, dx) + (deg * Math.PI) / 180;
    const foe = w.spawn('auxiliaire', 1, sphinx.x + Math.round(4 * FP * Math.cos(a)), sphinx.y + Math.round(4 * FP * Math.sin(a)));
    foe.held = ticks(60);
    foe.maxHp = foe.hp = 5000;
    return { w, sphinx, foe };
  };

  it.each([[1, 0], [0, -1], [-1, 0]])('strikes only within 110° before it (walked %i, %i)', (dx, dy) => {
    for (const [deg, struck] of [[0, true], [50, true], [-50, true], [70, false], [-70, false], [180, false]] as const) {
      const { w, sphinx, foe } = scene(dx, dy, deg);
      run(w, 4);
      expect(foe.hp < 5000, `${deg}° by itself`).toBe(struck);
      // Nor told to, nor hit from there; its own way never changes.
      const [lx, ly, hp] = [sphinx.lookX, sphinx.lookY, foe.hp];
      w.step([{ player: 0, kind: 'attack', ids: [sphinx.id], x: foe.x, y: foe.y, target: foe.id }]);
      w.hit(foe, sphinx, w.weapon(foe)!);
      run(w, 4);
      expect(foe.hp < hp, `${deg}° on order`).toBe(struck);
      expect([sphinx.lookX, sphinx.lookY]).toEqual([lx, ly]);
    }
  });

  it('faces the foe it fights as it turns to stone, and strikes all round once back to flesh', () => {
    const { w, sphinx, foe } = scene(1, 0, 180);
    sphinx.statue = 0;
    sphinx.abilityCd = 0;
    run(w, 3);
    expect(foe.hp).toBeLessThan(5000);
    expect(sphinx.lookX).toBeLessThan(0);
    use(w, sphinx, 'statue');
    const hp = foe.hp;
    run(w, 4);
    expect(foe.hp).toBeLessThan(hp);
  });
});
