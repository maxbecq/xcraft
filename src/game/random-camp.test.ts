import { describe, expect, it } from 'vitest';
import { FACTIONS } from '../data';
import { lobbyOk } from '../net';
import { groupLobbyOk } from '../netmulti';
import { asFaction, asPick, drawn, PICKS, RANDOM } from './settings';

describe('« Aléatoire » as a camp (Adrien 26/12)', () => {
  it('draws each of the four camps at even odds, and leaves a camp picked as it is', () => {
    const got = [0, 0.249, 0.25, 0.5, 0.75, 0.999].map((r) => drawn(RANDOM, () => r));
    expect(got).toEqual([0, 0, 1, 2, 3, 3].map((i) => Object.keys(FACTIONS)[i]));
    for (const f of Object.keys(FACTIONS)) expect(drawn(f)).toBe(f);
    expect(Object.keys(PICKS)).toEqual([...Object.keys(FACTIONS), RANDOM]);
  });

  it('is kept by the menus and passes the waiting rooms, never the match itself', () => {
    expect(asPick(RANDOM)).toBe(RANDOM);
    expect(asPick('constructor')).toBe('humains');
    expect(lobbyOk({ camp: RANDOM })).toBe(true);
    expect(groupLobbyOk({ camp: RANDOM })).toBe(true);
    expect(asFaction(RANDOM)).toBe('humains');
  });
});
