import { afterEach, describe, expect, it, vi } from 'vitest';
import { AI } from './ai/ai';
import type { Faction } from './data';
import { parseReplay, type Replay, REPLAY_RULES, replayMap } from './game/replay';
import { mapCards } from './mappicker';
import { DEFAULT_MAP, MAPS, offeredMaps, playedMap } from './maps';
import { fingerprint } from './sim/fingerprint';
import { createMatch } from './sim/setup';

const RETIRED = ['origine', 'carrefour', 'l-anneau', 'le-col'];

/** A minute of play between two AIs, saved as the game saves it, with the state it ended in. */
function recorded(map: string): { r: Replay; end: number } {
  const factions: Faction[] = ['humains', 'z'];
  const w = createMatch(factions, undefined, map, MAPS[map].biome);
  const ais = [new AI(w, 0), new AI(w, 1)];
  const r: Replay = { v: 1, version: '0.9.304', rules: REPLAY_RULES, map, factions, teams: [0, 1], biome: MAPS[map].biome, handicap: [100, 100], ticks: [] };
  for (let t = 0; t < 1200; t++) {
    const cmds = ais.flatMap((ai) => ai.think());
    if (cmds.length) r.ticks.push([w.tick, structuredClone(cmds)]);
    w.step(cmds);
  }
  return { r, end: fingerprint(w) };
}

describe('the first four maps, retired for their remastered twins (backlog 647)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('are offered nowhere, their twins are, the default one first', () => {
    const ids = offeredMaps().map((m) => m.id);
    expect(ids[0]).toBe(DEFAULT_MAP);
    expect(DEFAULT_MAP).toBe('origine-remastered');
    const cards = mapCards('origine-remastered');
    for (const id of RETIRED) {
      expect(ids).not.toContain(id);
      expect(ids).toContain(`${id}-remastered`);
      expect(cards).not.toContain(`data-map="${id}"`);
      expect(cards).toContain(`data-map="${id}-remastered"`);
    }
  });

  it('give their twin when a link or this browser names them, and the default map for none', () => {
    for (const id of RETIRED) expect(playedMap(id).id).toBe(`${id}-remastered`);
    for (const none of [null, undefined, '', 'nulle-part', 'constructor']) expect(playedMap(none).id).toBe(DEFAULT_MAP);
    expect(playedMap('thermes').id).toBe('thermes');
  });

  it('play a match from an old link or an old choice on the twin, a replay on the map it was recorded on', async () => {
    const kept: Record<string, string> = { 'xcraft.map': 'le-col' };
    vi.stubGlobal('localStorage', { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => void (kept[k] = v), removeItem: () => {}, length: 0, key: () => null });
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    const mapAt = async (search: string) => {
      vi.stubGlobal('location', { search, pathname: '/', hash: '' });
      vi.resetModules();
      return (await import('./game/config')).MAP.id;
    };
    expect(await mapAt('?play&map=l-anneau')).toBe('l-anneau-remastered');
    expect(await mapAt('?play')).toBe('le-col-remastered');
  });

  for (const map of RETIRED)
    it(`a game recorded on ${map} plays back the same`, () => {
      const { r, end } = recorded(map);
      expect(r.ticks.length).toBeGreaterThan(5);
      const back = parseReplay(JSON.stringify(r));
      if (typeof back === 'string') throw new Error(back);
      expect([back.map, back.lostMap, replayMap(back).id]).toEqual([map, undefined, map]);
      const w = createMatch(back.factions, back.teams, replayMap(back), back.biome);
      const orders = new Map(back.ticks);
      while (w.tick < 1200) w.step(orders.get(w.tick) ?? []);
      expect(fingerprint(w)).toBe(end);
    }, 60_000);

  it('a replay from before the map files, or whose map is lost, still plays on the original one', () => {
    const old = { v: 1, factions: ['humains', 'z'], handicap: [100, 100], ticks: [] };
    for (const map of [undefined, 'disparue']) {
      const back = parseReplay(JSON.stringify({ ...old, map }));
      if (typeof back === 'string') throw new Error(back);
      expect(replayMap(back).id).toBe('origine');
    }
  });
});
