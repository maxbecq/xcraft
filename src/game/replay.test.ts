import { describe, expect, it, vi } from 'vitest';
import MAIN from '../main.ts?raw';
import { DEFAULT_MAP, MAPS, mapFile } from '../maps';
import { commandOk } from '../net';
import { analysisMore, autoMeasures, GAME_VERSION, measuresButtons, measuresFile, parseReplay, type Replay, REPLAY_KEY, REPLAY_MAX_BYTES, REPLAY_RULES, readReplay, replaySource, versionNote, withReplayBiome } from './replay';

const good = { v: 1, map: 'origine-remastered', factions: ['humains', 'z'], teams: [0, 1], biome: 'glace', handicap: [100, 100], ticks: [[3, [{ player: 0, kind: 'stop', ids: [1] }]], [9, [{ player: 1, kind: 'stop', ids: [2] }]]] };
const text = (r: object) => JSON.stringify(r);
const refused = (r: object | string) => typeof parseReplay(typeof r === 'string' ? r : text(r)) === 'string';

describe('replays read from storage or a file', () => {
  it('a well-formed replay is read as it is', () => {
    expect(parseReplay(text(good))).toEqual(good);
  });

  it('keeps a stop tick and reason after the last order, and reads older replays without them', () => {
    expect(parseReplay(text({ ...good, endTick: 40, end: 'left' }))).toEqual({ ...good, endTick: 40, end: 'left' });
    expect(parseReplay(text({ ...good, endTick: 9, end: 'nope' }))).toEqual(good);
    // The AIs' seed: kept when it is one, dropped otherwise (older replays have none and stay readable).
    expect(parseReplay(text({ ...good, seed: 123456 }))).toEqual({ ...good, seed: 123456 });
    expect(parseReplay(text({ ...good, seed: -1 }))).toEqual(good);
    expect(parseReplay(text({ ...good, seed: 'x' }))).toEqual(good);
    // The AIs' strategies, one per seat (null for a human's): dropped when they do not match the seats.
    expect(parseReplay(text({ ...good, strategies: [null, 'blindes'] }))).toEqual({ ...good, strategies: [null, 'blindes'] });
    expect(parseReplay(text({ ...good, strategies: ['blindes'] }))).toEqual(good);
    expect(parseReplay(text({ ...good, strategies: [null, 3] }))).toEqual(good);
    expect(parseReplay(text({ ...good, endTick: 2.5 }))).toEqual(good);
  });

  it('refuses what is not a replay of this version', () => {
    expect(refused('not json')).toBe(true);
    expect(refused({ ...good, v: 2 })).toBe(true);
    expect(refused('null')).toBe(true);
  });

  it('refuses ticks that are not pairs of a tick ≥ 0 and commands, in order', () => {
    expect(refused({ ...good, ticks: [[3, {}]] })).toBe(true);
    expect(refused({ ...good, ticks: [[-1, []]] })).toBe(true);
    expect(refused({ ...good, ticks: [[1.5, []]] })).toBe(true);
    expect(refused({ ...good, ticks: [[9, []], [3, []]] })).toBe(true);
    expect(refused({ ...good, ticks: [[3, [], 1]] })).toBe(true);
  });

  it('refuses a command from a player the replay does not have', () => {
    expect(refused({ ...good, ticks: [[3, [{ player: 2, kind: 'stop', ids: [] }]]] })).toBe(true);
    expect(refused({ ...good, ticks: [[3, [{ player: -1, kind: 'stop', ids: [] }]]] })).toBe(true);
  });

  it('refuses unknown sides, and teams or handicaps not one per side', () => {
    expect(refused({ ...good, factions: ['humains', 'orcs'] })).toBe(true);
    expect(refused({ ...good, factions: [] })).toBe(true);
    expect(refused({ ...good, teams: [0] })).toBe(true);
    expect(refused({ ...good, teams: [0, 'a'] })).toBe(true);
    expect(refused({ ...good, handicap: [100] })).toBe(true);
  });

  it('an unknown map falls back to the original one, a missing biome to the desert', () => {
    const r = parseReplay(text({ ...good, map: 'nulle-part', biome: 3 }));
    expect(typeof r).toBe('object');
    expect((r as { map?: string }).map).toBeUndefined();
    expect((r as { lostMap?: string }).lostMap).toBe('nulle-part');
    expect((r as { biome: string }).biome).toBe('desert');
  });

  it('refuses more sides than the map it plays on has starts', () => {
    const four = { factions: ['humains', 'z', 'dieux', 'isdaris'], teams: [0, 1, 2, 3], handicap: [100, 100, 100, 100] };
    expect(refused({ ...good, ...four, map: 'le-col-remastered' })).toBe(true);
    expect(refused({ ...good, ...four, map: 'origine-remastered' })).toBe(false);
    expect(refused({ ...good, factions: ['humains', 'z', 'z'], teams: [0, 1, 1], handicap: [100, 100, 100], map: 'l-anneau-remastered' })).toBe(true);
    expect(refused({ ...good, ...four, map: 'nulle-part' })).toBe(false); // played on the original map, which has four
  });

  it('reads eight sides on a map for eight (a 4 v 4), never nine', () => {
    const n = (k: number) => ({ factions: Array.from({ length: k }, (_, i) => ['humains', 'z', 'dieux', 'isdaris'][i % 4]), teams: Array.from({ length: k }, (_, i) => i % 2), handicap: Array(k).fill(100) });
    expect(refused({ ...good, ...n(8), map: 'quatre-contre-quatre' })).toBe(false);
    expect(refused({ ...good, ...n(8), map: 'sanctuaire-six' })).toBe(true);
    expect(refused({ ...good, ...n(9), map: 'quatre-contre-quatre' })).toBe(true);
  });

  it('refuses an order of the wrong shape, and handicaps out of range', () => {
    const one = (c: object) => ({ ...good, ticks: [[3, [{ player: 0, ...c }]]] });
    expect(refused(one({ kind: 'move', ids: [1], x: 1, y: 2 }))).toBe(false);
    expect(refused(one({ kind: 'move', ids: [1], x: 'a', y: 2 }))).toBe(true);
    expect(refused(one({ kind: 'move', ids: Array(2000).fill(1), x: 1, y: 2 }))).toBe(true);
    expect(refused(one({ kind: 'nope', ids: [] }))).toBe(true);
    expect(refused(one({ kind: 'constructor', ids: [] }))).toBe(true);
    // The Bac à sable's switches: in its own replays (one player) only.
    const sandbox = { kind: 'sandbox', ids: [], tool: 'reveal', on: true };
    expect(refused(one(sandbox))).toBe(true);
    expect(refused({ ...one(sandbox), factions: ['humains'], teams: [0], handicap: [100] })).toBe(false);
    // A switch the simulation does not know: refused there too (it would have been dropped without a word).
    expect(refused({ ...one({ ...sandbox, tool: 'fog' }), factions: ['humains'], teams: [0], handicap: [100] })).toBe(true);
    // Positions and places in a queue are whole numbers, as the simulation takes them.
    expect(refused(one({ kind: 'move', ids: [1], x: 1.5, y: 2 }))).toBe(true);
    expect(refused(one({ kind: 'cancel', ids: [1], slot: 0.5 }))).toBe(true);
    // An AI giving up: in a replay, never from the network.
    expect(refused(one({ kind: 'resign', ids: [] }))).toBe(false);
    expect(commandOk({ player: 0, kind: 'resign', ids: [] })).toBe(false);
    // Nor alone, in a Bac à sable's replay: the simulation would ignore it.
    expect(refused({ ...one({ kind: 'resign', ids: [] }), factions: ['humains'], teams: [0], handicap: [100] })).toBe(true);
    for (const h of [-1, 1e9, 50.5, NaN]) expect(refused({ ...good, handicap: [100, h] })).toBe(true);
  });

  it('refuses a file too big to be a replay', () => {
    expect(refused('x'.repeat(REPLAY_MAX_BYTES + 1))).toBe(true);
  });

  it('says when a replay comes from another version of the game, whose rules may differ', () => {
    const r = (version?: unknown) => parseReplay(text({ ...good, version })) as Replay;
    expect(versionNote(r(GAME_VERSION))).toContain('version différente'); // same number, older rules (0.9.192 and before)
    expect(versionNote(parseReplay(text({ ...good, version: GAME_VERSION, rules: REPLAY_RULES })) as Replay)).toBe(null);
    expect(versionNote(r('0.9.10'))).toContain('0.9.10');
    expect(versionNote(r())).toContain('antérieure');
    expect(r('<b>x</b>').version).toBeUndefined(); // shown on screen: never markup
  });

  it('never wipes the last game kept for one it cannot read (Codex 29/11)', () => {
    const store = new Map<string, string>([[REPLAY_KEY, '{"v":1,"ticks":"cassé"}']]);
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) });
    try {
      expect(readReplay('last')).toBeNull();
      expect(store.get(REPLAY_KEY)).toBe('{"v":1,"ticks":"cassé"}');
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("plays on the replay's own planet, whatever the address or the settings say", () => {
    const params = new URLSearchParams('replay&speed=2&biome=volcan');
    const p = withReplayBiome(params, parseReplay(text(good)) as Replay);
    expect(p.get('biome')).toBe('glace');
    expect(p.get('speed')).toBe('2');
    expect(withReplayBiome(params, null).get('biome')).toBe('volcan');
  });

  it('takes no inherited name for a side, a map or a planet', () => {
    expect(refused({ ...good, factions: ['humains', 'constructor'] })).toBe(true);
    expect(refused({ ...good, factions: ['humains', '__proto__'] })).toBe(true);
    const r = parseReplay(text({ ...good, map: 'constructor' })) as Replay;
    expect(r.map).toBeUndefined();
    expect(r.lostMap).toBe('constructor');
    expect(mapFile('constructor')).toBe(MAPS[DEFAULT_MAP]);
    expect(mapFile('toString')).toBe(MAPS[DEFAULT_MAP]);
  });

  it('saves a replay being watched as its file was: whole, with its own map', () => {
    expect(replaySource(parseReplay(text(good)) as Replay)).toEqual(good);
    const lost = replaySource(parseReplay(text({ ...good, map: 'nulle-part' })) as Replay);
    expect(lost).toEqual({ ...good, map: 'nulle-part' });
    expect((parseReplay(text(lost)) as Replay).lostMap).toBe('nulle-part'); // opened again: the same
  });
});

describe('measures file (telemetry and replay in one)', () => {
  it('is named by the sides and the local time, holds both, and opens as the replay alone', () => {
    const perf = { v: 1, frames: 1200, gap: { p50: 16.7 } };
    const f = measuresFile(good as Replay, perf, new Date(2026, 10, 20, 9, 5));
    expect(f.name).toBe('xcraft-mesures-humains-z-2026-11-20T09h05.json');
    const both = JSON.parse(f.text);
    expect(both.perf).toEqual(perf);
    const { perf: _, ...replay } = both;
    expect(replay).toEqual(good);
    expect(parseReplay(f.text)).toEqual(good); // « Ouvrir un replay » takes it, the telemetry left out
  });
});

describe('measures at the end of a game (the user, 06/12: a button, no download by itself)', () => {
  it('shows a save button only when the game is measured, then where the file went', () => {
    expect(measuresButtons(false, '')).toBe('');
    expect(measuresButtons(false, 'x.json')).toBe('');
    expect(measuresButtons(true, '')).toBe('<button data-p="perfrec">Enregistrer les mesures</button>');
    const saved = measuresButtons(true, 'x.json');
    expect(saved).toContain('<b>x.json</b>');
    expect(saved).toContain('Enregistrer à nouveau');
  });
  it('saves by itself only when the tab closes on a measured game before its end, once', () => {
    expect(autoMeasures(true, false, false, false)).toBe(true);
    expect(autoMeasures(true, true, false, false)).toBe(false);
    expect(autoMeasures(false, false, false, false)).toBe(false);
  });
  it('saves nothing when the tab closes on the loading screen, nor breaks if the page stopped before its end (23/12)', () => {
    // The page's own function, run apart: `autoSaved` is out of reach as in a start that failed before its line.
    const body = /^function measuresOnce\(\): void (\{.*?^\})/ms.exec(MAIN)![1];
    let files = 0;
    const close = (tick: number, started = true) =>
      new Function('world', 'rec', 'page', 'autoMeasures', 'saveMeasures', `${started ? 'let autoSaved = false;' : ''} (() => ${body})(); ${started ? '' : 'let autoSaved = false;'}`)({ tick, winner: null }, { on: true }, { leaving: false }, autoMeasures, () => files++);
    close(0);
    expect(() => close(0, false)).not.toThrow();
    expect(files).toBe(0);
    close(1);
    expect(files).toBe(1);
  });
  it('never saves by itself at the end of a game won or lost, nor when the game leaves by its own buttons (the user, 08/12)', () => {
    for (const autoSaved of [false, true]) {
      expect(autoMeasures(true, autoSaved, true, false)).toBe(false); // won or lost: the button
      expect(autoMeasures(true, autoSaved, true, true)).toBe(false);
      expect(autoMeasures(true, autoSaved, false, true)).toBe(false); // Quitter, Recommencer, the analysis' way to the menu
    }
  });
  it('the analysis keeps a measures button, from the end banner or from the pause menu', () => {
    const banner = ['restart', 'replay', 'perfrec'];
    expect(analysisMore(true, banner, 'pause-perfrec', true)).toEqual(banner);
    expect(analysisMore(false, [], 'pause-perfrec', true)).toEqual(['pause-perfrec']);
    expect(analysisMore(false, [], 'pause-perfrec', false)).toEqual([]);
    expect(analysisMore(false, [], null, true)).toEqual([]);
  });
});
