/** The players of a match as the menus put them in the URL (`p=control.faction.team,…`), and back. */
import type { Faction } from '../data';
import { type MapFile, turnsOf } from '../maps';
import { asFaction } from './settings';

export interface Seat {
  control: string;
  faction: Faction;
  team: number;
}

/** The `p` parameter for the seated sides: with two, each its own team whatever was picked; with more, as chosen. */
export function encodeSeats(seated: Seat[]): string {
  const teams = seated.length > 2 && !seated.every((x) => x.team === seated[0].team);
  return seated.map((x, i) => `${x.control}.${x.faction}.${teams ? x.team : i}`).join(',');
}

/** The seats in `p` (eight at most: a 4 v 4, netmulti.ts MAX_SEATS). Team 0 is a team like any other: only a missing or unreadable one falls back to
 * the seat's own number. */
export function decodeSeats(p: string): Seat[] {
  return p
    .split(',')
    .slice(0, 8)
    .map((s, i) => {
      const [control, faction, team] = s.split('.');
      const n = team === undefined || team === '' ? NaN : Number(team);
      return { control: control || 'normal', faction: asFaction(faction), team: Number.isInteger(n) && n >= 0 ? n : i };
    });
}

/** The local player's seat: a guest online is player 1, else the seat played by `you` among those kept, else 0 (watching). */
export function seatOf(seats: Seat[], guest: boolean): number {
  return guest ? 1 : Math.max(0, seats.findIndex((s) => s.control === 'you'));
}

/**
 * Two teams of the open seats (`control` other than 'none') by their order, as the match numbers them: the 1st, 3rd,
 * 5th, 7th in team 0, the others in team 1. On a map for teams (teamMap), maps.ts placeOf puts the even players in one half and the
 * odd ones in the other: a seat closed before shifts those after it, so the teams follow the order, not the seat.
 */
export function halves(seats: { control: string; team: number }[]): void {
  let n = 0;
  for (const s of seats) if (s.control !== 'none') s.team = n++ % 2;
}

/**
 * A map for teams: more seats than parts, so several starts in each (a 3 v 3, a 4 v 4, a 2 v 2 on two halves). Its
 * seats all open, in two teams of a half each (halves); leaving it, each seat alone again (alone).
 */
export function teamMap(def: MapFile): boolean {
  const most = Math.max(...def.players);
  return most > turnsOf(def, most).length;
}

/** Each open seat its own team, by their order (the menus' usual start), when leaving a map for teams. */
export function alone(seats: { control: string; team: number }[]): void {
  let n = 0;
  for (const s of seats) if (s.control !== 'none') s.team = n++;
}

/** The seats a match on `map` plays: those given, past its starts dropped, none ever added. */
export function seatsForMap<T>(seats: T[], map: MapFile): T[] {
  return seats.slice(0, Math.max(...map.players));
}
