import { describe, expect, it } from 'vitest';
import { showEnd, showOut } from './hud-toasts';
import type { Hud } from './hud';

/** A Hud reduced to what showEnd reads. */
function hud(winner: number, resigned: boolean[], spectator = false): Hud & { banner: { innerHTML: string; hidden: boolean } } {
  const players = resigned.map((r, id) => ({ id, team: id, faction: 'humains', resigned: r }));
  return {
    world: { winner, players },
    player: 0,
    spectator,
    online: false,
    endButtons: '',
    banner: { innerHTML: '', hidden: true, classList: { toggle: () => {} } },
  } as unknown as Hud & { banner: { innerHTML: string; hidden: boolean } };
}

describe('end banner', () => {
  it('a draw after both sides gave up says so, without throwing', () => {
    for (const spectator of [false, true]) {
      const h = hud(-1, [true, true], spectator);
      showEnd(h);
      expect(h.banner.hidden).toBe(false);
      expect(h.banner.innerHTML).toContain('Match nul');
      expect(h.banner.innerHTML).not.toContain('abandonne');
    }
  });
  it('a win by resignation still names it', () => {
    const h = hud(0, [false, true]);
    showEnd(h);
    expect(h.banner.innerHTML).toContain('Victoire !');
    expect(h.banner.innerHTML).toContain("L'adversaire abandonne.");
  });
});

describe('end banner timing', () => {
  it('stamps when it comes up, so a press begun before it is told apart', () => {
    const h = hud(0, [false, true]) as Hud & { endShownAt: number };
    h.endShownAt = 0;
    const before = performance.now();
    showEnd(h);
    expect(h.endShownAt).toBeGreaterThanOrEqual(before);
    const shown = h.endShownAt;
    showEnd(h); // already up: not stamped again
    expect(h.endShownAt).toBe(shown);
  });
});

describe('a side out of a match that goes on (multi 19/12)', () => {
  /** Three players (or more), each owning the buildings listed. */
  function match(buildings: number[][], teams: number[], player = 0, online: boolean | 'group' = 'group') {
    const players = teams.map((team, id) => ({ id, team, faction: 'humains', resigned: false }));
    const entities = new Map<number, unknown>();
    let n = 0;
    buildings.forEach((list, owner) => list.forEach(() => entities.set(n++, { owner, def: { kind: 'building' } })));
    const removed: string[] = [];
    return {
      world: { winner: null as number | null, players, entities, tick: 100, unplugged: () => false },
      player,
      spectator: false,
      online,
      endButtons: '',
      outShown: false,
      outUp: false,
      banner: { innerHTML: '', hidden: true, classList: { toggle: () => {}, remove: (c: string) => removed.push(c) } },
    } as unknown as Hud & { banner: { innerHTML: string; hidden: boolean }; world: { winner: number | null; tick: number } };
  }

  it('says it once, with the choice to watch; the host is told to keep its page open', () => {
    const host = match([[], [1], [1]], [0, 1, 2], 0);
    showOut(host);
    expect(host.banner.hidden).toBe(false);
    expect(host.banner.innerHTML).toContain('Éliminé');
    expect(host.banner.innerHTML).toContain('data-p="watch"');
    expect(host.banner.innerHTML).toContain('gardez cette page ouverte');
    host.banner.hidden = true; // watched
    host.outUp = false;
    showOut(host);
    expect(host.banner.hidden).toBe(true);
    const guest = match([[1], [], [1]], [0, 1, 2], 1);
    showOut(guest);
    expect(guest.banner.innerHTML).not.toContain('gardez cette page');
  });

  it('an ally still standing: its team goes on without it', () => {
    const h = match([[], [1], [1], [1]], [0, 0, 1, 1], 0, false);
    showOut(h);
    expect(h.banner.innerHTML).toContain('Votre équipe continue');
  });

  it('never in a duel, nor while it still has a building; the end banner still comes over it', () => {
    const duel = match([[], [1]], [0, 1]);
    showOut(duel);
    expect(duel.banner.hidden).toBe(true);
    const standing = match([[1], [1], [1]], [0, 1, 2]);
    showOut(standing);
    expect(standing.banner.hidden).toBe(true);
    const out = match([[], [1], []], [0, 1, 2]);
    showOut(out);
    out.world.winner = 1;
    showEnd(out);
    expect(out.banner.innerHTML).toContain('Défaite');
  });
});
