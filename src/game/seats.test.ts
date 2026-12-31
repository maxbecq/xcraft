import { describe, expect, it } from 'vitest';
import { MAPS } from '../maps';
import { createMatch } from '../sim/setup';
import type { World } from '../sim/world';
import { alone, decodeSeats, encodeSeats, halves, type Seat, seatOf, seatsForMap, teamMap } from './seats';

describe('seats from the menus to the match', () => {
  it('teams chosen in a four-player game reach the match, Équipe 1 (team 0) included on any seat', () => {
    const p = encodeSeats([
      { control: 'you', faction: 'humains', team: 0 },
      { control: 'normal', faction: 'z', team: 1 },
      { control: 'normal', faction: 'isdaris', team: 0 },
      { control: 'hard', faction: 'dieux', team: 1 },
    ]);
    expect(decodeSeats(p).map((s) => s.team)).toEqual([0, 1, 0, 1]);
    expect(decodeSeats(p).map((s) => s.faction)).toEqual(['humains', 'z', 'isdaris', 'dieux']);
  });

  it('two players are each their own team, whatever was picked', () => {
    const p = encodeSeats([{ control: 'you', faction: 'humains', team: 0 }, { control: 'normal', faction: 'z', team: 0 }]);
    expect(decodeSeats(p).map((s) => s.team)).toEqual([0, 1]);
  });

  it('a missing or unreadable team falls back to the seat number', () => {
    expect(decodeSeats('you.humains,normal.z.x,normal.isdaris.').map((s) => s.team)).toEqual([0, 1, 2]);
  });
});

describe('from the menu to the end of the match', () => {
  /** What the menu does (game/menus.ts launch), then the match page (main.ts): the open seats into `p`, back into players and teams. */
  const toMatch = (menu: Seat[]) => {
    const seats = decodeSeats(encodeSeats(menu.filter((s) => s.control !== 'none')));
    return createMatch(
      seats.map((s) => s.faction),
      seats.map((s) => s.team),
      'carrefour-remastered',
    );
  };
  /** Takes every building of these players off the map, as if destroyed, and lets the match judge (it does every 20 ticks). */
  const ruin = (w: World, players: number[]) => {
    for (const e of [...w.entities.values()]) if (players.includes(e.owner) && e.def.kind === 'building') w.entities.delete(e.id);
    w.unlist(); // the lists kept of the entities (power fields among them) follow
    for (let i = 0; i < 20; i++) w.step([]);
  };
  /** The banner's rule (hud.ts, end of the match): a victory when the winner is on the local player's team. */
  const won = (w: World, local: number) => w.winner !== null && w.players[w.winner]?.team === w.players[local].team;

  it('an ally seated after the first seat, in Équipe 1, wins for the local player whose own buildings are gone', () => {
    const w = toMatch([
      { control: 'you', faction: 'humains', team: 0 },
      { control: 'normal', faction: 'z', team: 1 },
      { control: 'normal', faction: 'dieux', team: 0 },
      { control: 'hard', faction: 'isdaris', team: 1 },
    ]);
    expect(w.players.map((p) => p.team)).toEqual([0, 1, 0, 1]);
    ruin(w, [0]);
    expect(w.winner).toBeNull(); // the ally still stands
    ruin(w, [1, 3]);
    expect(w.winner).toBe(2);
    expect(won(w, 0)).toBe(true);
    expect(won(w, 1)).toBe(false);
  });

  it('a closed seat is left out, and the players after it keep their teams', () => {
    const w = toMatch([
      { control: 'you', faction: 'z', team: 1 },
      { control: 'none', faction: 'humains', team: 0 },
      { control: 'normal', faction: 'isdaris', team: 0 },
      { control: 'normal', faction: 'dieux', team: 1 },
    ]);
    expect(w.players.map((p) => [p.faction, p.team])).toEqual([['z', 1], ['isdaris', 0], ['dieux', 1]]);
    ruin(w, [1]);
    expect(w.winner).not.toBeNull();
    expect(won(w, 0)).toBe(true); // the local player and its ally (seat 3) are the last team standing
  });

  it('two players are always opposed, even when the menu put them in the same team', () => {
    const w = toMatch([
      { control: 'you', faction: 'humains', team: 2 },
      { control: 'normal', faction: 'z', team: 2 },
    ]);
    expect(w.players[0].team).not.toBe(w.players[1].team);
    ruin(w, [1]);
    expect(w.winner).toBe(0);
    expect(won(w, 0)).toBe(true);
  });

  it('everyone left without buildings at once: no winner, and no victory for anyone', () => {
    const w = toMatch([
      { control: 'you', faction: 'humains', team: 0 },
      { control: 'normal', faction: 'z', team: 1 },
    ]);
    ruin(w, [0, 1]);
    expect(w.winner).toBe(-1);
    expect(won(w, 0)).toBe(false);
    expect(won(w, 1)).toBe(false);
  });
});

describe("the local player's seat", () => {
  it("is the one played by you among the seats kept, a guest's online, else the first", () => {
    const seats = decodeSeats('hard.z.0,you.humains.1,normal.dieux.2');
    expect(seatOf(seats, false)).toBe(1);
    expect(seatOf(seats, true)).toBe(1);
    // A seat past the eighth, or past the map's starts, is not kept: never a player the match does not have.
    const far = decodeSeats('hard.z.0,normal.z.1,normal.z.2,normal.z.3,normal.z.4,normal.z.5,normal.z.6,normal.z.7,you.humains.8');
    expect(seatOf(far, false)).toBe(0);
    expect(seatOf(decodeSeats('hard.z.0,normal.z.1,normal.z.2,normal.z.3,normal.z.4,normal.z.5,normal.z.6,you.humains.7'), false)).toBe(7);
    expect(seatOf(decodeSeats('hard.z.0,normal.z.1,normal.z.2,normal.z.3,normal.z.4,you.humains.5'), false)).toBe(5);
    expect(seatOf(decodeSeats('hard.z.0,normal.z.1,you.humains.2').slice(0, 2), false)).toBe(0);
    expect(seatOf(decodeSeats('hard.z.0,normal.z.1'), false)).toBe(0); // watching
  });
});

describe('the halves of a map for six', () => {
  it('put the open seats in two teams by their order, a closed seat shifting the next', () => {
    const seats = ['you', 'normal', 'none', 'normal', 'hard', 'normal'].map((control) => ({ control, team: 9 }));
    halves(seats);
    expect(seats.map((s) => s.team)).toEqual([0, 1, 9, 0, 1, 0]);
  });
});

describe('the maps for teams (two halves, several starts in each)', () => {
  it('are those with more seats than parts: 2 v 2, 3 v 3 and 4 v 4, not the maps of one start a part', () => {
    expect(Object.values(MAPS).filter(teamMap).map((m) => m.id).sort()).toEqual(['ile-des-jumeaux', 'quatre-contre-quatre', 'sanctuaire-six', 'trois-contre-trois']);
  });
  it('put eight open seats in two teams of four, a half each', () => {
    const seats = Array.from({ length: 8 }, () => ({ control: 'normal', team: 9 }));
    halves(seats);
    expect(seats.map((s) => s.team)).toEqual([0, 1, 0, 1, 0, 1, 0, 1]);
  });
  it('play a 2 v 2 on L\'Île des Jumeaux: the allies at the two starts of one edge, the enemies at the other', () => {
    const seats = Array.from({ length: 4 }, () => ({ control: 'normal', team: 9 }));
    halves(seats); // as the menus do on opening the map
    const map = MAPS['ile-des-jumeaux'];
    const w = createMatch(['humains', 'z', 'isdaris', 'dieux'], seats.map((s) => s.team), map.id);
    const hq = w.players.map((_, p) => [...w.entities.values()].find((e) => e.owner === p && (e.def as { kind?: string }).kind === 'building')!);
    expect(hq.map((e) => (e.ty < map.size / 2 ? 'top' : 'bottom'))).toEqual(['top', 'bottom', 'top', 'bottom']);
    expect(w.players.map((p) => p.team)).toEqual([0, 1, 0, 1]);
  });
  it('play a 4 v 4 on the test map: eight players, each on its own start, two teams', () => {
    const map = MAPS['quatre-contre-quatre'];
    const seats = decodeSeats('you.humains.0,normal.z.1,normal.dieux.0,normal.isdaris.1,normal.humains.0,normal.z.1,normal.dieux.0,normal.isdaris.1');
    expect(seats).toHaveLength(8);
    const kept = seatsForMap(seats, map);
    const w = createMatch(kept.map((s) => s.faction), kept.map((s) => s.team), map.id);
    expect(w.players).toHaveLength(8);
    expect(new Set([...w.entities.values()].filter((e) => e.owner >= 0).map((e) => e.owner))).toEqual(new Set([0, 1, 2, 3, 4, 5, 6, 7]));
    const hqs = [...w.entities.values()].filter((e) => e.owner >= 0 && (e.def as { kind?: string }).kind === 'building').map((e) => `${e.tx},${e.ty}`);
    expect(new Set(hqs).size).toBe(hqs.length);
  }, 60_000);
});

describe('leaving a map for six', () => {
  it('puts each open seat alone again, by their order', () => {
    const seats = ['you', 'normal', 'none', 'normal'].map((control) => ({ control, team: 0 }));
    alone(seats);
    expect(seats.map((s) => s.team)).toEqual([0, 1, 0, 2]);
  });
});

describe('the seats a match plays', () => {
  it('are those opened: on a map for four with two seats closed, two players (the user, 0.9.239)', () => {
    const map = MAPS['sanctuaire-grand'];
    expect(map.players).toEqual([4]);
    const seats = decodeSeats('you.humains.0,normal.z.1');
    const kept = seatsForMap(seats, map);
    expect(kept).toHaveLength(2);
    const w = createMatch(kept.map((s) => s.faction), kept.map((s) => s.team), map.id);
    expect(w.players).toHaveLength(2);
    expect(new Set([...w.entities.values()].filter((e) => e.owner >= 0).map((e) => e.owner))).toEqual(new Set([0, 1]));
    // On a map for six, the same: four opened, four players; past its starts, the extra seats go.
    expect(seatsForMap(decodeSeats('you.humains.0,normal.z.1,normal.z.0,normal.z.1'), MAPS['sanctuaire-six'])).toHaveLength(4);
    expect(seatsForMap(decodeSeats('you.humains.0,normal.z.1,normal.z.0'), MAPS['le-col-remastered'])).toHaveLength(2);
  });
});
