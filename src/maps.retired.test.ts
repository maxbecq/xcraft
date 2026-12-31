import { afterEach, describe, expect, it, vi } from 'vitest';
import { AI } from './ai/ai';
import { parseReplay, type Replay, replayMap, replaySource } from './game/replay';
import { mapCards } from './mappicker';
import { DEFAULT_MAP, MAPS, offeredMaps, playedMap } from './maps';
import { createMatch } from './sim/setup';

const RETIRED = ['origine', 'carrefour', 'l-anneau', 'le-col'];

/** The page as a browser would load it, at this address and with these choices kept. */
function page(search: string, kept: Record<string, string>): { alert: ReturnType<typeof vi.fn> } {
  const alert = vi.fn();
  vi.stubGlobal('localStorage', { getItem: (k: string) => kept[k] ?? null, setItem: (k: string, v: string) => void (kept[k] = v), removeItem: () => {}, length: 0, key: () => null });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  vi.stubGlobal('location', { search, pathname: '/', hash: '' });
  vi.stubGlobal('alert', alert);
  vi.resetModules();
  return { alert };
}

describe('the first four maps, taken out for their remastered twins (backlog 744)', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('are gone, their twins are offered, the default one first', () => {
    const ids = offeredMaps().map((m) => m.id);
    expect(ids[0]).toBe(DEFAULT_MAP);
    expect(DEFAULT_MAP).toBe('origine-remastered');
    const cards = mapCards('origine-remastered');
    for (const id of RETIRED) {
      expect(Object.keys(MAPS)).not.toContain(id);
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

  it('play a match from an old link or an old choice on the twin', async () => {
    const mapAt = async (search: string) => {
      page(search, { 'xcraft.map': 'le-col' });
      return (await import('./game/config')).MAP.id;
    };
    expect(await mapAt('?play&map=l-anneau')).toBe('l-anneau-remastered');
    expect(await mapAt('?net=host&room=ABCDEF&map=carrefour')).toBe('carrefour-remastered');
    expect(await mapAt('?play')).toBe('le-col-remastered');
  });

  it('open a match set up before on the twin', async () => {
    const mapFor = async (map: string) => {
      page('', { 'xcraft.setup': JSON.stringify({ sides: [{ faction: 'z', control: 'you' }, { faction: 'dieux', control: 'normal' }], map, speed: 2 }) });
      const { initMenus, readSetup } = await import('./game/menus');
      initMenus({ myFaction: 'z', foeFaction: 'dieux', MAP: MAPS.thermes } as unknown as Parameters<typeof initMenus>[0]);
      return readSetup().map;
    };
    for (const id of RETIRED) expect(await mapFor(id)).toBe(`${id}-remastered`);
    expect(await mapFor('nulle-part')).toBe('thermes'); // the page's
  });

  for (const map of RETIRED)
    it(`a replay recorded on ${map} plays on its twin without an error, and is saved again as it was`, () => {
      const from = createMatch(['humains', 'z'], undefined, `${map}-remastered`);
      const ais = [new AI(from, 0), new AI(from, 1)];
      const ticks: Replay['ticks'] = [];
      while (from.tick < 600) {
        const cmds = ais.flatMap((ai) => ai.think());
        if (cmds.length) ticks.push([from.tick, structuredClone(cmds)]);
        from.step(cmds);
      }
      // From today's rules and from before the big stones and the parapets (replayMap).
      for (const rules of [undefined, 58, 70]) {
        const text = JSON.stringify({ v: 1, version: '0.9.304', rules, map, factions: ['humains', 'z'], teams: [0, 1], biome: 'desert', handicap: [100, 100], ticks });
        const back = parseReplay(text);
        if (typeof back === 'string') throw new Error(back);
        expect([back.map, back.lostMap, replayMap(back).id]).toEqual([`${map}-remastered`, map, `${map}-remastered`]);
        expect(replaySource(back).map).toBe(map);
        const w = createMatch(back.factions, back.teams, replayMap(back), back.biome);
        const orders = new Map(back.ticks);
        while (w.tick < 600) w.step(orders.get(w.tick) ?? []);
      }
    }, 60_000);

  it('says so before the last game kept on one plays back', async () => {
    const { alert } = page('?replay=last', {});
    const { REPLAY_KEY } = await import('./game/replay');
    page('?replay=last', { [REPLAY_KEY]: JSON.stringify({ v: 1, map: 'le-col', factions: ['humains', 'z'], biome: 'volcan', handicap: [100, 100], ticks: [] }) });
    vi.stubGlobal('alert', alert);
    expect((await import('./game/config')).MAP.id).toBe('le-col-remastered');
    expect(alert).toHaveBeenCalledOnce();
    expect(alert.mock.calls[0][0]).toBe(`Carte « le-col » absente de cette version : le replay se joue sur « ${MAPS['le-col-remastered'].name} » et peut ne pas suivre la partie.`);
  });

  it('a replay from before the map files, or whose map is lost, plays on the default one', () => {
    const old = { v: 1, factions: ['humains', 'z'], handicap: [100, 100], ticks: [] };
    for (const map of [undefined, 'disparue']) {
      const back = parseReplay(JSON.stringify({ ...old, map }));
      if (typeof back === 'string') throw new Error(back);
      expect(replayMap(back).id).toBe(DEFAULT_MAP);
    }
  });
});
