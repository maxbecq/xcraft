import { describe, expect, it, vi } from 'vitest';
import { rotateFootprint, rotateTile } from '../map';
import { checkMap, MAP_MAX_CHARS, parseMap as parseMap1, parseMap as parseMapText } from '../mapcheck';
import { addMap, buildMap, CORNERS, type MapFile, MAPS, placeOf, removeMap, turnsOf } from '../maps';
import { createMatch } from '../sim/setup';
import type { Faction } from '../data';
import { unplayable } from '../mapplay';
import { SLOW_OFF } from '../slow-tests';
import { blankMap, DECOR, footOf, fromGameFile, gameCounts, gameText, inMap, type MapFile2, mineralSites, parseMap, rampTiles, seatPlace, symmetricStart, toGameFile, toGameMap, turnedFoot, turnRamp, turnsOfSymmetry } from './format2';
import { TEST_THUMB } from '../testthumb';
import { TEAM_COLORS } from '../access';

/** The export as the editor makes it: the game file, its picture drawn in (a stand-in here: no canvas in the tests). */
const exported = (f: MapFile2) => {
  const r = toGameFile(f);
  return { ...r, map: { ...r.map, thumb: TEST_THUMB } as MapFile };
};
import { previewWorld } from './world';

/** The maps the editor opens: not yet the mirrored ones, nor Ville de nuit, with its slanted ramps (fromGameFile refuses them). */
const opened = Object.values(MAPS).filter((m) => m.symmetry !== 'mirror' && m.id !== 'ville-nuit');

describe('format 2', () => {
  // Every map file read through format 2 gives the game's own map, tile for tile.
  // shortcut: the editor takes four players at most; maps for six are left out until it takes them.
  for (const def of opened.filter((m) => Math.max(...m.players) <= 4)) {
    it(`${def.id} : format 1 → format 2 → carte du jeu identique`, () => {
      const biome = def.biome;
      const players = Math.max(...def.players);
      const f = fromGameFile(def, biome, players);
      const a = buildMap(def, players, biome);
      const b = toGameMap(parseMap(JSON.parse(JSON.stringify(f))));
      expect([...b.level]).toEqual([...a.level]);
      expect(b.ramp).toEqual(a.ramp);
      expect([...b.rampStep]).toEqual([...a.rampStep]);
      expect([...(b.chasm ?? new Uint8Array(a.level.length))]).toEqual([...(a.chasm ?? new Uint8Array(a.level.length))]);
      expect([...(b.arch ?? new Uint8Array(a.level.length))]).toEqual([...(a.arch ?? new Uint8Array(a.level.length))]);
      expect(b.sites!.filter((s) => s.start).length).toBe(players);
      expect(f.players.length + f.bases.length).toBe(a.sites!.length);
      expect(f.symmetry).toBe(turnsOf(def, players).length === 4 ? 'rot90' : 'rot180');
    });
  }

  // Codex 22/12: the editor dropped Les Ponts' arches on import, and its export lost their vaults and rock tops.
  it('les-ponts : import puis export sans retouche, les arches gardées', () => {
    const def = MAPS['les-ponts'];
    const players = Math.max(...def.players);
    const back = exported(parseMap(JSON.parse(JSON.stringify(fromGameFile(def))))).map;
    expect(typeof checkMap(back)).toBe('object'); // the game takes it (a string: why it refuses)
    const [a, b] = [buildMap(def, players, def.biome), buildMap(back, players, def.biome)];
    expect(a.arch!.filter(Boolean).length).toBeGreaterThan(100);
    expect([...b.arch!]).toEqual([...a.arch!]);
    expect([...b.chasm!]).toEqual([...a.chasm!]);
    expect([...b.level]).toEqual([...a.level]);
  });

  it('un gouffre sans fond : peint, exporté, repris, le gouffre du jeu inchangé', () => {
    for (const [id, lopsided] of [['ile-des-jumeaux', false], ['les-ponts', false], ['les-ponts', true]] as const) {
      const def = MAPS[id];
      const players = Math.max(...def.players);
      const f = fromGameFile(def, def.biome, players);
      const n = f.size;
      const was = toGameMap(f);
      const paint = (x: number, y: number) => { if (f.tiles[y][x] === 'x') f.tiles[y] = `${f.tiles[y].slice(0, x)}v${f.tiles[y].slice(x + 1)}`; };
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if ((x + y) % 40 < 20 && y < n / 2) { paint(x, y); if (!lopsided) paint(n - 1 - x, n - 1 - y); }
      const shown = toGameMap(parseMap(JSON.parse(JSON.stringify(f))));
      expect(shown.bottomless!.filter(Boolean).length).toBeGreaterThan(100);
      expect([...shown.chasm!]).toEqual([...was.chasm!]);
      const back = exported(f).map;
      expect(typeof checkMap(back)).toBe('object');
      const out = buildMap(back, players, def.biome);
      expect([...out.bottomless!]).toEqual([...shown.bottomless!]);
      expect([...out.chasm!]).toEqual([...shown.chasm!]);
      expect([...(out.arch ?? [])]).toEqual([...(shown.arch ?? [])]);
      expect(fromGameFile(back, def.biome, players).tiles).toEqual(f.tiles);
    }
  });

  // Fable 25/12: opened and saved again, a map lost its big stones, and its notches stood empty.
  for (const [id, players] of [['carrefour-remastered', 4], ['origine-remastered', 2], ['origine-remastered', 4]] as const) {
    it(`${id} à ${players} : les gros rochers et leurs encoches gardés, retirés si le terrain change`, () => {
      const def = MAPS[id];
      const a = buildMap(def, players, def.biome);
      const f = parseMap(JSON.parse(JSON.stringify(fromGameFile(def, def.biome, players))));
      const out = checkMap(exported(f).map) as MapFile;
      expect(typeof out).toBe('object');
      expect(a.rocks!.some(Boolean)).toBe(true);
      for (const b of [toGameMap(f), buildMap(out, players, def.biome)]) {
        expect([...b.rocks!]).toEqual([...a.rocks!]);
        expect(b.stones).toEqual(a.stones);
        expect([...b.level]).toEqual([...a.level]);
      }
      f.minerals[0] = [f.minerals[0][0] + 1, f.minerals[0][1]];
      const r = exported(f);
      expect(toGameMap(f).rocks).toBeUndefined();
      expect([r.map.rocks, r.map.stones]).toEqual([undefined, undefined]);
      expect(r.notes.some((n) => n.startsWith('Gros rochers retirés'))).toBe(true);
      expect([...buildMap(r.map, players, def.biome).level]).toEqual([...toGameMap(f).level]); // as shown
    });
  }

  // Codex 22/12: an arch tile painted chasm showed void in the editor, and the export filled it again.
  it('les-ponts : une arche repeinte en gouffre, le même vide à l\'aperçu et à l\'export', () => {
    const def = MAPS['les-ponts'];
    const players = Math.max(...def.players);
    const f = fromGameFile(def);
    for (const [x, y] of [[74, 10], [21, 85]]) {
      expect(f.arch!.some(([ax, ay]) => ax === x && ay === y)).toBe(true);
      f.tiles[y] = f.tiles[y].slice(0, x) + 'x' + f.tiles[y].slice(x + 1);
    }
    const shown = toGameMap(f);
    const out = buildMap(exported(f).map, players, def.biome);
    expect(shown.chasm![10 * 96 + 74]).toBe(1);
    expect([...out.chasm!]).toEqual([...shown.chasm!]);
    expect([...out.arch!]).toEqual([...shown.arch!]);
    expect(parseMap(JSON.parse(JSON.stringify(f))).arch!.some(([x, y]) => x === 74 && y === 10)).toBe(false);
  });

  // Codex 22/12: a valid file of 301 chasm rectangles and one arch came out of the editor in 602 shapes, refused.
  it('un fichier valide réexporté sans retouche tient dans la limite des formes', () => {
    const def = structuredClone(MAPS['les-ponts']);
    const pits = Array.from({ length: 31 * 10 }, (_, k) => [3 + 3 * (k % 31), 2 + 3 * Math.floor(k / 31)] as [number, number]).slice(0, 301);
    def.terrain = [...pits.map((p) => ({ shape: 'rect' as const, from: p, to: p, chasm: true as const })), { shape: 'rect', from: [0, 0], to: [95, 47], fill: true, arch: true }];
    const players = Math.max(...def.players);
    const a = buildMap(def, players, def.biome);
    const back = exported(fromGameFile(def)).map;
    expect(back.terrain.length).toBeLessThanOrEqual(def.terrain.length);
    const b = buildMap(back, players, def.biome);
    expect([...b.arch!]).toEqual([...a.arch!]);
    expect([...b.chasm!]).toEqual([...a.chasm!]);
    expect([...b.level]).toEqual([...a.level]);
  });

  // Codex 22/12: 600 valid shapes (a two-tile chasm under one arch, a chasm beside it, 597 more apart) came out in 601.
  it('un fichier de 600 formes réexporté sans retouche reste à 600', () => {
    const def = structuredClone(MAPS['les-ponts']);
    const apart = Array.from({ length: 47 * 13 }, (_, k) => [2 + 2 * (k % 47), 8 + 2 * Math.floor(k / 47)] as [number, number]).slice(0, 597);
    def.terrain = [
      { shape: 'rect', from: [10, 4], to: [10, 5], chasm: true },
      { shape: 'rect', from: [10, 4], to: [10, 5], fill: true, arch: true },
      { shape: 'rect', from: [12, 5], to: [12, 5], chasm: true },
      ...apart.map((p) => ({ shape: 'rect' as const, from: p, to: p, chasm: true as const })),
    ];
    expect(def.terrain.length).toBe(600);
    const players = Math.max(...def.players);
    const a = buildMap(def, players, def.biome);
    const back = exported(parseMap(JSON.parse(JSON.stringify(fromGameFile(def))))).map;
    expect(back.terrain.length).toBe(600);
    const b = buildMap(back, players, def.biome);
    expect([...b.arch!]).toEqual([...a.arch!]);
    expect([...b.chasm!]).toEqual([...a.chasm!]);
    // Retouched, the relief is rebuilt from the tiles: the source shapes no longer drawn.
    const f = fromGameFile(MAPS['les-ponts']);
    const x = [...f.tiles[21]].findIndex((c, i) => i >= 30 && c !== 'x' && !f.arch?.some(([ax, ay]) => ax === i && ay === 21));
    f.tiles[21] = f.tiles[21].slice(0, x) + 'x' + f.tiles[21].slice(x + 1);
    const out = exported(f).map;
    expect(out.terrain).not.toEqual(MAPS['les-ponts'].terrain);
    expect(buildMap(out, players, def.biome).chasm![21 * 96 + x]).toBe(1);
  });

  it('un fichier de l\'éditeur garde ses formes d\'origine si le jeu les accepte, sinon les laisse de côté', () => {
    const f = fromGameFile(MAPS['les-ponts']);
    expect(parseMap(JSON.parse(JSON.stringify(f))).shapes).toEqual(MAPS['les-ponts'].terrain);
    // A polygon of too many points (the game refuses it: it would be built at every export), a shape that is none.
    const heavy = { shape: 'polygon', points: Array.from({ length: 5000 }, (_, i) => [i % 96, (i * 7) % 96]), chasm: true };
    for (const shapes of [[heavy], [{ shape: 'rect', from: [0, 0], to: [1e9, 1e9], level: 1 }], [null], 'x']) {
      const read = parseMap({ ...JSON.parse(JSON.stringify(f)), shapes });
      expect(read.shapes).toBeUndefined();
      expect(read.tiles).toEqual(f.tiles);
    }
  });

  it('un monde d\'aperçu : QG, ouvriers, ressources et unités posées', () => {
    const f = blankMap(64);
    f.minerals.push([20, 20]);
    f.wells.push([30, 30]);
    f.units.push({ type: 'caserne', owner: 0, at: [20, 10] }, { type: 'auxiliaire', owner: -1, at: [40, 40] }, { type: 'inconnu', owner: 0, at: [1, 1] });
    f.players[1].race = 'z';
    const { world, skipped } = previewWorld(f, toGameMap(f));
    const types = [...world.entities.values()].map((e) => e.type);
    expect(types).toContain('conseil');
    expect(types).toContain('intelligence');
    expect(types).toContain('caserne');
    expect(types).toContain('puits');
    expect(skipped).toEqual(['inconnu']);
  });

  it('une rampe tournée garde ses tuiles tournées', () => {
    const r = { at: [10, 20] as [number, number], up: 'N' as const, width: 3, level: 0 };
    for (const q of [1, 2, 3]) {
      const t = turnRamp(64, r, q);
      const turned = new Set(rampTiles(r).map(([x, y]) => {
        for (let k = 0; k < q; k++) [x, y] = [63 - y, x];
        return `${x},${y}`;
      }));
      expect(new Set(rampTiles(t).map(([x, y]) => `${x},${y}`))).toEqual(turned);
    }
  });

  it('refuse un fichier mal formé', () => {
    expect(() => parseMap({ format: 3 })).toThrow();
    expect(() => parseMap({ ...blankMap(32), tiles: ['0'] })).toThrow();
    expect(() => parseMap({ ...blankMap(32), size: 100000 })).toThrow();
    expect(() => parseMap({ ...blankMap(32), players: [] })).toThrow();
    expect(parseMap(JSON.parse(JSON.stringify(blankMap(32)))).size).toBe(32);
  });

  it('ouvre une carte dont un objet dépasse du bord : il est écarté (un départ, ramené au bord), et c’est dit', () => {
    const open = (patch: (f: MapFile2) => void) => {
      const f = blankMap(96);
      f.wells.push([20, 20]);
      patch(f);
      const told: string[] = [];
      const read = parseMap(JSON.parse(JSON.stringify(f)), undefined, (t) => told.push(t));
      expect(read.wells).toEqual([[20, 20]]); // the rest of the map is kept
      expect(() => toGameMap(read)).not.toThrow();
      return { read, told: told.join(' ') };
    };
    // Where a click on the first columns used to put them.
    const hall = open((f) => f.units.push({ type: 'caserne', owner: 0, at: [-1, 19] }, { type: 'caserne', owner: 0, at: [30, 30] }));
    expect(hall.read.units.map((u) => u.at)).toEqual([[30, 30]]);
    expect(hall.told).toBe('Hors de la carte, non repris : bâtiment ou unité (1).');
    expect(open((f) => f.wells.push([-1, 19])).told).toMatch(/non repris : puits \(1\)/);
    const base = open((f) => f.bases.push([-1, 18]));
    expect([base.read.bases, base.told]).toEqual([[], 'Hors de la carte, non repris : base libre (1).']);
    const ramp = open((f) => f.ramps.push({ at: [-1, 20], up: 'N', width: 3, level: 0 }));
    expect([ramp.read.ramps, ramp.told]).toEqual([[], 'Hors de la carte, non repris : rampe (1).']);
    for (const [at, back] of [[[-1, 18], [0, 18]], [[93, 18], [92, 18]]] as [number, number][][]) {
      const start = open((f) => (f.players[0].start = at));
      expect(start.read.players[0].start).toEqual(back);
      expect(start.told).toBe('Hors de la carte, ramené au bord : départ du joueur 1.');
    }
    expect(open(() => {}).told).toBe('');
    // Still refused: what is no place at all.
    expect(() => open((f) => f.wells.push(['a', 1] as unknown as [number, number]))).toThrow(/wells/);
    expect(() => open((f) => (f.players[0].start = [1.5, 2]))).toThrow(/players/);
  });

  it('sait si une emprise tient sur la carte', () => {
    expect([inMap(96, 0, 0, 4), inMap(96, 92, 92, 4), inMap(96, 94, 20, 2, 3)]).toEqual([true, true, true]);
    expect([inMap(96, -1, 19, 3), inMap(96, 93, 18, 4), inMap(96, 20, 94, 2, 3)]).toEqual([false, false, false]);
  });

  it('refuse un type, un décor, un angle, un interdit ou des déclencheurs inconnus', () => {
    const with_ = (patch: (f: MapFile2) => void) => {
      const f = JSON.parse(JSON.stringify(blankMap(32))) as MapFile2;
      patch(f);
      return () => parseMap(f);
    };
    expect(with_((f) => f.units.push({ type: 'dragonrouge', owner: 0, at: [5, 5] }))).toThrow(/units/);
    expect(with_((f) => f.units.push({ type: 'constructor', owner: 0, at: [5, 5] }))).toThrow(/units/);
    expect(with_((f) => f.units.push({ type: 'minerai', owner: 0, at: [5, 5] }))).toThrow(/units/);
    // An unknown piece (one the game no longer has, as a car hulk) is left out, the rest of the map loads.
    expect(with_((f) => f.decor.push({ type: 'wreck', at: [5, 5] }, { type: 'rocks_a', at: [6, 6] }))().decor.map((d) => d.type)).toEqual(['rocks_a']);
    expect(with_((f) => f.decor.push({ type: 7 as unknown as string, at: [5, 5] }))).toThrow(/decor/);
    expect(with_((f) => f.decor.push({ type: 'rocks_a', at: [5, 5], yaw: 1e9 }))).toThrow(/decor/);
    expect(with_((f) => f.decor.push({ type: 'rocks_a', at: [5, 5], yaw: '1' as unknown as number }))).toThrow(/decor/);
    expect(with_((f) => (f.players[0].forbid = ['nimporte']))).toThrow(/players/);
    expect(with_((f) => (f.players[0].minerals = 1e12))).toThrow(/players/);
    expect(with_((f) => Object.assign(f, { triggers: [] }))).toThrow(/Déclencheurs/);
    expect(with_((f) => Object.assign(f, { triggers: { triggers: [{ id: 'a', when: { boom: 1 }, do: [] }] } }))).toThrow(/événement inconnu/);
    expect(with_((f) => {
      f.units.push({ type: 'caserne', owner: -1, at: [5, 5] });
      f.decor.push({ type: 'rocks_a', at: [8, 8], yaw: 1.5 });
      f.players[0].forbid = ['tour', 'boostgenetique'];
    })()).toMatchObject({ units: [{ type: 'caserne' }], decor: [{ type: 'rocks_a', yaw: 1.5 }] });
    // The Cercle d'énergie's two old names (backlog 521): today's, once.
    const old = with_((f) => Object.assign(f, { triggers: { triggers: [{ id: 'a', when: { time: 0 }, do: [{ forbid: 'cercle2', player: 0 }] }] } }, (f.players[0].forbid = ['cercle1', 'tour', 'cercle2'], {})))();
    expect([old.players[0].forbid, old.triggers!.triggers[0].do]).toEqual([['cercle', 'tour'], [{ forbid: 'cercle', player: 0 }]]);
    // The Pod supérieur, a building now; the other Z researches gone (Adrien's mail of 30/12) still read.
    const z = with_((f) => Object.assign(f, { triggers: { triggers: [{ id: 'a', when: { time: 0 }, do: [{ forbid: 'podsuperieur', player: 0 }, { allow: 'optimisationp', player: 0 }] }] } }, (f.players[0].forbid = ['podsuperieur', 'zproxi1'], {})))();
    expect([z.players[0].forbid, z.triggers!.triggers[0].do]).toEqual([['podsup', 'zproxi1'], [{ forbid: 'podsup', player: 0 }, { allow: 'optimisationp', player: 0 }]]);
  });

  it('ouvre une vieille carte qui contient un yardang, sans lui et avec le reste', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const old = blankMap(32);
    old.decor.push({ type: 'yardang', at: [6, 6], yaw: 0 }, { type: 'rocks_a', at: [8, 8], yaw: 1.5 });
    const map = parseMap(JSON.parse(JSON.stringify(old)));
    expect(map.decor.map((d) => d.type)).toEqual(['rocks_a']);
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });

  it('le catalogue de décor est celui du fichier de modèles', async () => {
    const { NodeIO } = await import('@gltf-transform/core');
    const doc = await new NodeIO().read('public/models/doodads.glb');
    expect([...DECOR, 'yardang'].sort()).toEqual(doc.getRoot().getDefaultScene()!.listChildren().map((n) => n.getName()).sort());
  });
});

describe('export pour le jeu (format 3)', () => {
  /** Paints a tile and its turned copies, as the editor's brush does. */
  const paint = (f: MapFile2, x0: number, y0: number, x1: number, y1: number, c: string) => {
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        for (const q of turnsOfSymmetry(f.symmetry)) {
          const [tx, ty] = rotateTile(f.size, x, y, q);
          f.tiles[ty] = f.tiles[ty].slice(0, tx) + c + f.tiles[ty].slice(tx + 1);
        }
      }
    }
  };
  const editorMap = (symmetry: 'rot180' | 'rot90', players: number) => {
    const f = blankMap(72, 'glace');
    f.symmetry = symmetry;
    f.name = 'Essai <éditeur>';
    const qs = turnsOfSymmetry(symmetry);
    f.players = Array.from({ length: players }, (_, i) => ({ race: '' as const, start: rotateFootprint(72, 10, 10, 4, CORNERS[i]), minerals: 200, energy: 0, forbid: [] as string[] }));
    paint(f, 2, 2, 22, 22, '1');
    paint(f, 3, 3, 8, 8, '2');
    paint(f, 30, 20, 33, 30, 'x');
    for (const q of qs) f.ramps.push(turnRamp(72, { at: [12, 23], up: 'N', width: 4, level: 0 }, q));
    for (const q of qs) {
      for (const m of [[6, 12], [6, 13], [6, 14], [7, 15]] as [number, number][]) f.minerals.push(rotateTile(72, ...m, q));
      f.wells.push(rotateFootprint(72, 16, 5, 3, q));
      f.bases.push(rotateFootprint(72, 40, 8, 4, q));
      f.minerals.push(rotateTile(72, 44, 5, q), rotateTile(72, 45, 5, q));
    }
    f.units.push({ type: 'caserne', owner: 0, at: [14, 14] });
    Object.assign(f.players[0], { race: 'z', minerals: 500, forbid: ['tour'] });
    return f;
  };

  for (const [symmetry, players] of [['rot180', 2], ['rot90', 4], ['rot90', 2]] as const) {
    it(`une carte de l'éditeur (${symmetry}, ${players} joueurs) passe par l'export, mapcheck et buildMap`, () => {
      const f = editorMap(symmetry, players);
      const { map, notes } = exported(f);
      const checked = parseMap1(JSON.stringify(map));
      expect(typeof checked, String(checked)).toBe('object');
      const def = checked as MapFile;
      const built = buildMap(def, players, def.biome);
      const want = toGameMap(f);
      expect([...built.level]).toEqual([...want.level]);
      expect(built.ramp).toEqual(want.ramp);
      expect([...built.rampStep]).toEqual([...want.rampStep]);
      expect([...(built.chasm ?? [])]).toEqual([...(want.chasm ?? [])]);
      // Each seat starts where the editor put it; the free bases are there too.
      for (let i = 0; i < players; i++) expect(built.sites!.find((s) => s.start && s.turn === CORNERS[i])!.hq).toEqual(f.players[i].start);
      for (const b of f.bases) expect(built.sites!.some((s) => s.hq[0] === b[0] && s.hq[1] === b[1])).toBe(true);
      const minerals = new Set(turnsOf(def, players).flatMap((q) => def.bases.flatMap((b) => b.minerals.map(([x, y]) => rotateTile(72, x, y, q).join(',')))));
      expect(minerals).toEqual(new Set(f.minerals.map((m) => m.join(','))));
      expect(def.biome).toBe('glace');
      expect(notes.join(' ')).not.toContain('Pas encore lu');
      // The players' settings and the placed units go along, and come back into the editor.
      expect(def.units).toEqual([{ type: 'caserne', owner: 0, at: [14, 14] }]);
      expect(def.seats?.[0]).toEqual({ race: 'z', minerals: 500, forbid: ['tour'] });
      const back = fromGameFile(def, def.biome, players);
      expect(back.players[0]).toMatchObject({ race: 'z', minerals: 500, energy: 0, forbid: ['tour'] });
      expect(back.players[1].race).toBe('');
      expect(back.units).toEqual(f.units);
      // Imported as the game does, a match starts on it: each seat's headquarters on its start, and a minute runs.
      addMap(def);
      const world = createMatch(Array.from({ length: players }, () => 'humains' as const), undefined, def.id, def.biome);
      for (let i = 0; i < players; i++) {
        const hq = [...world.entities.values()].find((e) => e.owner === i && e.type === (i === 0 ? 'intelligence' : 'conseil'))!;
        expect([hq.tx, hq.ty]).toEqual(f.players[i].start);
      }
      for (let t = 0; t < 20 * 60; t++) world.step([]);
      removeMap(def.id);
    });
  }

  it('une carte sans symétrie sort symétrique, et le dit', () => {
    const f = editorMap('rot180', 2);
    f.symmetry = 'none';
    f.tiles[60] = '2'.repeat(72);
    const { map, notes } = exported(f);
    expect(typeof parseMap1(JSON.stringify(map))).toBe('object');
    expect(notes.join(' ')).toContain('symétrique');
  });

  // The game's own maps, opened in the editor and exported again, give the same terrain, at every players count they
  // take (3 v 3, 4 v 4 and the Grand Sanctuaire, its relief in 557 rectangles, too).
  for (const def of opened) {
    // The Grand Sanctuaire's (~35 s): each night only (src/slow-tests.ts).
    it.skipIf(SLOW_OFF && def.id === 'sanctuaire-six')(`${def.id} : format 3 → éditeur → format 3 → mapcheck → même terrain`, () => {
      const players = Math.max(...def.players);
      const f = fromGameFile(def, def.biome, players);
      const out = parseMap1(JSON.stringify(exported(f).map));
      expect(typeof out, String(out)).toBe('object');
      const a = buildMap(def, players, def.biome);
      const b = buildMap(out as MapFile, players, def.biome);
      expect([...b.level]).toEqual([...a.level]);
      expect(b.ramp).toEqual(a.ramp);
      expect([...(b.chasm ?? new Uint8Array(a.level.length))]).toEqual([...(a.chasm ?? new Uint8Array(a.level.length))]);
      // ...and the same match at every count: headquarters, first units (the bases' `workers`: QA, 2026-12-07, lost by
      // the export, the Grand Sanctuaire refused at 5), minerals and wells where they were; the same verdict.
      const things = (m: MapFile, n: number, f: Faction) =>
        [...createMatch(Array(n).fill(f), undefined, m, def.biome).entities.values()].map((e) => `${e.type} ${e.owner} ${e.x} ${e.y}`).sort();
      // (Not a count an « auto » map plays on two halves: the editor has no such symmetry, its export takes four parts.)
      for (let n = 2; n <= players; n++) {
        if (turnsOf(def, n).length !== turnsOf(out as MapFile, n).length) continue;
        for (const r of ['humains', 'dieux'] as Faction[]) expect(things(out as MapFile, n, r), `${n} ${r}`).toEqual(things(def, n, r));
      }
      expect(unplayable(out as MapFile)).toBe(unplayable(def));
    }, 120_000);
  }
  it('les seize cartes du jeu (les deux de l’essai 726 comprises) passent toutes, sauf Thermes, en miroir, et Ville de nuit, à rampes en biais', () => expect([Object.keys(MAPS).length, opened.length]).toEqual([16, 14]));
  it('Ville de nuit : refusée avec son message, pas ouverte à moitié', () => expect(() => fromGameFile(MAPS['ville-nuit'])).toThrow(/rampes en biais/));
  it('garde la sortie des premières unités (« workers ») : sur les sièges de la première part, à l\'enregistrement', () => {
    const f = fromGameFile(MAPS['quatre-contre-quatre']);
    expect(f.players.map((p, i) => !!p.workers === (i % 2 === 0))).toEqual(Array(8).fill(true));
    expect(parseMap(JSON.parse(JSON.stringify(f))).players.map((p) => p.workers)).toEqual(f.players.map((p) => p.workers));
    expect(() => parseMap({ ...JSON.parse(JSON.stringify(f)), players: [{ ...f.players[0], workers: [1.5, 0] }] })).toThrow(/players/);
    // Origine in quarters, made two halves: player 3 now of the first part, at the game's own place (Fable: it took
    // player 1's, the wrong way round for its turn).
    const o = { ...fromGameFile(MAPS['origine-remastered']), symmetry: 'rot180' as const };
    expect(o.players[2].workers).toBeUndefined();
    expect(exported(o).map.bases.filter((b) => b.start)[1].workers).toBeUndefined();
  });

  it('remet à l\'est du QG des premières unités que le départ déplacé met hors de la carte (ouest, sud, est), le dit, et l\'aperçu aussi', () => {
    const def = MAPS['quatre-contre-quatre'];
    const n = def.size;
    const s = fromGameFile(def).players.findIndex((p) => p.workers);
    // Where the anchor goes (the first worker): one tile past what the game's 6 workers (3 rows) and Gaïa (3 tiles on) allow.
    for (const [ax, ay, side] of [[-1, 40, 'ouest'], [40, n - 2, 'sud'], [n - 3, 40, 'est']] as const) {
      const f = fromGameFile(def);
      const w = f.players[s].workers!;
      f.players[s] = { ...f.players[s], start: [ax - w[0], ay - w[1]] };
      const { map, notes } = exported(f);
      expect(map.bases.filter((b) => b.start)[s / 2].workers, side).toBeUndefined();
      expect(notes.join(' '), side).toContain(`Premières unités du joueur ${s + 1} hors de la carte`);
      expect(typeof checkMap(map), side).toBe('object');
      // The preview as the game: its own place, not the file's.
      const game = createMatch(Array(8).fill('dieux'), undefined, map, map.biome);
      const g = { ...f, players: f.players.map((p) => ({ ...p, race: 'dieux' as const })) };
      const mine = (es: Iterable<{ def: { kind: string }; owner: number; x: number; y: number; type: string }>) => [...es].filter((e) => e.def.kind === 'unit' && e.owner === s).map((e) => `${e.type} ${e.x} ${e.y}`).sort();
      expect(mine(previewWorld(g, toGameMap(g)).world.entities.values()), side).toEqual(mine(game.entities.values()));
    }
    // One tile in from each: kept.
    for (const [ax, ay] of [[0, 40], [40, n - 3], [n - 4, 40]]) {
      const f = fromGameFile(def);
      const w = f.players[s].workers!;
      f.players[s] = { ...f.players[s], start: [ax - w[0], ay - w[1]] };
      expect(exported(f).map.bases.filter((b) => b.start)[s / 2].workers).toEqual([ax, ay]);
    }
  });

  // The preview's first units where the game puts them, every seat, every map (Fable: 9 of 12 were not).
  for (const def of opened) {
    it(`${def.id} : l'aperçu met les premières unités où le jeu les met`, () => {
      const n = Math.max(...def.players);
      const f = fromGameFile(def, def.biome, n);
      const at = (es: Iterable<{ def: { kind: string }; owner: number; x: number; y: number; type: string }>) => [...es].filter((e) => e.def.kind === 'unit' && e.owner >= 0 && !(def.units ?? []).some((u) => u.owner === e.owner && u.type === e.type)).map((e) => `${e.type} ${e.owner} ${e.x} ${e.y}`).sort();
      const races = f.players.map((p) => p.race || 'humains');
      for (const r of [undefined, 'dieux'] as const) {
        const g = r ? { ...f, players: f.players.map((p) => ({ ...p, race: def.seats?.length ? p.race : r })) } : f;
        const game = createMatch(r && !def.seats?.length ? Array(n).fill(r) : races, undefined, def, def.biome);
        expect(at(previewWorld(g, toGameMap(g)).world.entities.values()), r ?? 'races').toEqual(at(game.entities.values()));
      }
    }, 60_000);
  }
  it('exporte un relief de 600 formes, pas de 601 (la borne du jeu, mapcheck)', () => {
    // n raised tiles alone, each a rectangle of its own, in player 1's half, and their turned twins.
    const relief = (n: number) => {
      const f = blankMap(96);
      const rows = f.tiles.map((r) => [...r]);
      for (let i = 0; i < n; i++) {
        const [x, y] = [2 * (i % 48), 2 * Math.floor(i / 48)];
        rows[y][x] = rows[95 - y][95 - x] = '1';
      }
      return { ...f, tiles: rows.map((r) => r.join('')) };
    };
    const ok = exported(relief(600)).map;
    expect(ok.terrain).toHaveLength(600);
    expect(typeof checkMap(ok)).toBe('object');
    expect(() => toGameFile(relief(601))).toThrow(/Relief trop morcelé pour le jeu : 601 formes \(600 au plus\)/);
  });
});

describe('format 2 : équipes', () => {
  it('passe les équipes au format 3 du jeu et les relit', () => {
    const f = fromGameFile(MAPS['origine-remastered'], MAPS['origine-remastered'].biome, 2);
    f.players[0].team = 1;
    f.players[1].team = 0;
    const { map } = exported(f);
    const def = checkMap(JSON.parse(JSON.stringify(map))) as MapFile;
    expect(def.seats?.map((s) => s.team)).toEqual([1, 0]);
    expect(fromGameFile(def).players.map((p) => p.team)).toEqual([1, 0]);
    // No team: the menu's, nothing written.
    const free = fromGameFile(MAPS['origine-remastered'], MAPS['origine-remastered'].biome, 2);
    expect(exported(free).map.seats).toBeUndefined();
  });

  it('refuse une équipe hors de 0 à 7 dans un fichier de l\'éditeur', () => {
    const f = JSON.parse(JSON.stringify(fromGameFile(MAPS['origine-remastered'], MAPS['origine-remastered'].biome, 2)));
    f.players[0].team = 8;
    expect(() => parseMap(f)).toThrow(/players/);
    f.players[0].team = 2;
    expect(parseMap(f).players[0].team).toBe(2);
  });
});

describe('format 2 : 3 contre 3 et 4 contre 4', () => {
  /** A blank map with `n` players: the first part's starts given, the others turned as the editor turns them. */
  const team = (n: number, symmetry: MapFile2['symmetry'], own: [number, number][]): MapFile2 => {
    const f = { ...blankMap(128), symmetry };
    f.players = [];
    for (let i = 0; i < n; i++) {
      const k = Math.floor(i / (symmetry === 'rot90' ? 4 : 2));
      f.players.push({ ...blankMap(128).players[0], start: seatPlace(symmetry, i).turn === 0 ? own[k] : symmetricStart(f, i) });
    }
    return f;
  };

  it('place les joueurs comme le jeu (placeOf), jusqu\'à 8', () => {
    for (const symmetry of ['rot180', 'rot90'] as const) {
      for (let i = 0; i < 8; i++) expect(seatPlace(symmetry, i)).toEqual(placeOf({ ...MAPS['origine-remastered'], symmetry }, 8, i));
    }
  });

  it('propose 2 à 4 joueurs jusqu\'à 4 places, sinon son nombre de places, ou ce que la carte garde', () => {
    expect(gameCounts({ symmetry: 'rot180', players: [1, 2] })).toEqual([2]);
    expect(gameCounts({ symmetry: 'rot90', players: [1, 2] })).toEqual([2, 3, 4]);
    expect(gameCounts({ symmetry: 'rot180', players: [1, 2, 3, 4] })).toEqual([2, 3, 4]);
    expect(gameCounts({ symmetry: 'rot180', players: Array(6) })).toEqual([6]);
    expect(gameCounts({ symmetry: 'rot180', players: Array(5) })).toEqual([6]);
    expect(gameCounts({ symmetry: 'rot90', players: Array(8) })).toEqual([8]);
    expect(gameCounts({ symmetry: 'rot180', players: Array(6), counts: [4, 6] })).toEqual([4, 6]);
  });

  it('rouvre le Grand Sanctuaire (3 contre 3) avec ses six départs à leur place', () => {
    const def = MAPS['sanctuaire-six'];
    const f = fromGameFile(def);
    expect(f.players).toHaveLength(6);
    expect(f.symmetry).toBe('rot180');
    expect(f.counts).toBeUndefined();
    expect(parseMap(JSON.parse(JSON.stringify(f))).players).toHaveLength(6);
    // Each seat starts where it starts in the game.
    const game = buildMap(def, 6).sites!;
    const seat = (i: number) => game.find((s) => s.start && s.turn === placeOf(def, 6, i).turn && s.k === placeOf(def, 6, i).k)!.hq.join();
    expect(f.players.map((p) => p.start.join())).toEqual(Array.from({ length: 6 }, (_, i) => seat(i)));
    expect(f.players.every((p, i) => i % 2 === 0 || p.start.join() === symmetricStart(f, i).join())).toBe(true);
  }, 60_000);

  it('exporte un 4 contre 4 sur deux parts et un 8 joueurs sur quatre parts', () => {
    const halves = team(8, 'rot180', [[8, 8], [8, 24], [24, 8], [24, 24]]);
    const two = exported(halves).map;
    expect(two.players).toEqual([8]);
    expect(two.bases.filter((b) => b.start)).toHaveLength(4);
    expect(typeof checkMap(two)).toBe('object');
    const corners = team(8, 'rot90', [[8, 8], [8, 30]]);
    const four = exported(corners).map;
    expect(four.players).toEqual([8]);
    expect(four.bases.filter((b) => b.start)).toHaveLength(2);
    expect(typeof checkMap(four)).toBe('object');
    // Round trip: the same starts, seat by seat.
    expect(fromGameFile(four).players.map((p) => p.start.join())).toEqual(corners.players.map((p) => p.start.join()));
    expect(toGameMap(corners).sites!.filter((s) => s.start).map((s) => [s.turn, s.k])).toEqual(corners.players.map((_, i) => [seatPlace('rot90', i).turn, seatPlace('rot90', i).k]));
  });

  it('montre huit joueurs dans l\'aperçu, chacun sur son départ, chacun d\'une couleur', () => {
    const f = team(8, 'rot180', [[8, 8], [8, 24], [24, 8], [24, 24]]);
    const { world: w } = previewWorld(f, toGameMap(f));
    expect(w.players).toHaveLength(8);
    const hq = (p: number) => [...w.entities.values()].find((e) => e.owner === p && e.def.kind === 'building');
    for (let p = 0; p < 8; p++) expect(hq(p), `joueur ${p + 1}`).toBeDefined();
    expect(new Set(TEAM_COLORS).size).toBeGreaterThanOrEqual(8);
  });

  it('prend 8 joueurs et des équipes de 0 à 7 dans un fichier de l\'éditeur, pas 9', () => {
    const f = JSON.parse(JSON.stringify(team(8, 'rot180', [[8, 8], [8, 24], [24, 8], [24, 24]])));
    f.players.forEach((p: { team?: number }, i: number) => (p.team = i % 2 ? 7 : 0));
    expect(parseMap(f).players).toHaveLength(8);
    f.players.push(f.players[0]);
    expect(() => parseMap(f)).toThrow(/De 1 à 8 joueurs/);
  });
});

describe('format 2 : déclencheurs', () => {
  it("garde les déclencheurs dans le fichier de l'éditeur et les passe au jeu par l'export", () => {
    const f = JSON.parse(JSON.stringify(fromGameFile(MAPS['origine-remastered'], MAPS['origine-remastered'].biome, 2)));
    f.triggers = { regions: [{ id: 'nid', rect: [10, 10, 4, 4] }], vars: [{ id: 'vague', value: 0 }], triggers: [{ id: 'Vague', folder: '', enabled: true, once: false, when: { every: 45 }, do: [{ spawn: 'auxiliaire', count: '2 + vague', owner: 1, in: 'nid' }] }] };
    const back = parseMap(JSON.parse(JSON.stringify(f)));
    expect(back.triggers).toEqual(f.triggers);
    const { map, notes } = exported(back);
    expect(map.triggers).toEqual(f.triggers);
    expect(notes.join(' ')).not.toMatch(/déclencheurs/);
    expect((checkMap(JSON.parse(JSON.stringify(map))) as MapFile).triggers).toEqual(f.triggers);
  });
});

describe('format 2 : revue Codex', () => {
  const four = () => {
    const def = Object.values(MAPS).find((m) => m.players.includes(4))!;
    return fromGameFile(def, def.biome, 4);
  };

  it('relit les déclencheurs et les effectifs d\'une carte exportée : format 2 → 3 → 2', () => {
    const f = four();
    f.triggers = { regions: [{ id: 'nid', rect: [10, 10, 4, 4] }], vars: [{ id: 'vague', value: 0 }], triggers: [{ id: 'Vague', folder: '', enabled: true, once: false, when: { every: 45 }, do: [{ spawn: 'auxiliaire', count: '2 + vague', owner: 3, in: 'nid' }] }] };
    f.counts = [4];
    const def = checkMap(JSON.parse(JSON.stringify(exported(f).map))) as MapFile;
    const back = fromGameFile(def);
    expect(back.triggers).toEqual(f.triggers);
    expect(back.counts).toEqual([4]);
  });

  it('exporte un 2 contre 2 qui ne se joue qu\'à 4', () => {
    const f = four();
    f.players.forEach((p, i) => (p.team = i < 2 ? 0 : 1));
    expect(checkMap(JSON.parse(JSON.stringify(exported(f).map)))).toMatch(/À 2 joueurs, tous dans la même équipe/);
    f.counts = [4];
    const def = checkMap(JSON.parse(JSON.stringify(exported(f).map))) as MapFile;
    expect(def.players).toEqual([4]);
    expect(gameCounts(f)).toEqual([4]);
    const w = createMatch(['humains', 'z', 'isdaris', 'dieux'], undefined, def);
    expect(w.players.map((p) => p.team)).toEqual([0, 0, 1, 1]);
  });

  it('refuse à l\'export ce que le jeu refuserait à la relecture : un texte trop gros', () => {
    const f = four();
    f.triggers = { regions: [], vars: [], triggers: Array.from({ length: 200 }, (_, i) => ({ id: `t${i}`, folder: '', enabled: true, once: false, when: { time: i }, do: Array.from({ length: 4 }, () => ({ message: 'x'.repeat(200), to: 'all' as const })) })) };
    const text = JSON.stringify(exported(f).map);
    expect(typeof checkMap(JSON.parse(text))).toBe('object'); // the object alone passes
    expect(parseMapText(text)).toMatch(/trop gros/); // the text the game reads does not
  });
});

// Codex, 2026-11-26 (third final review): the compact text was checked and an indented one saved, so a map just under
// the bound was said exported, then refused at the import.
describe('le texte exporté pour le jeu', () => {
  it('est celui qui a été contrôlé : refusé s\'il dépasse la limite une fois écrit', () => {
    const big = { ...MAPS['le-col-remastered'], id: 'gros-col', description: '', terrain: [...MAPS['le-col-remastered'].terrain] } as MapFile;
    const poly = MAPS.asteroides.terrain.find((t) => t.shape === 'polygon' && !('arch' in t && t.arch))!;
    while (JSON.stringify({ ...big, terrain: [...big.terrain, poly] }).length <= MAP_MAX_CHARS - 2000) big.terrain.push(poly);
    expect(typeof parseMapText(JSON.stringify(big))).toBe('object'); // compact, it passes
    expect(JSON.stringify(big, null, 1).length).toBeGreaterThan(MAP_MAX_CHARS); // indented, it would not: saved compact
    expect(typeof parseMapText(gameText(big))).toBe('object');
    for (let n = 0; n < 40; n++) big.terrain.push(poly);
    expect(() => gameText(big)).toThrow('trop gros');
    const text = gameText(MAPS['le-col-remastered']);
    expect(typeof parseMapText(text)).toBe('object');
  });
});

describe('mineral sites', () => {
  it('counts each mineral once, for its nearest base, and flags those too near a headquarters', () => {
    const f = blankMap(64);
    f.players[0].start = [10, 10];
    f.players[1].start = [50, 50];
    f.bases = [[10, 50]];
    // Player 1: 10 fields 4 tiles east of its headquarters (x 13 is its last column; 4 since 03/12); one 2 tiles south (y 15).
    for (let y = 8; y < 18; y++) f.minerals.push([17, y]);
    f.minerals.push([11, 15]);
    // The free base: 2 fields.
    f.minerals.push([5, 52], [5, 53]);
    const [p1, p2, b1] = mineralSites(f);
    expect([p1.count, p2.count, b1.count]).toEqual([11, 0, 2]);
    expect(p1.tooClose).toEqual([10]);
    expect(b1.tooClose).toEqual([]);
    expect([p1.name, b1.name]).toEqual(['Joueur 1', 'Base 1']);
  });
});

describe('un module 1 × 2 posé à la main (backlog 459)', () => {
  const n = 72;
  const [w, h] = footOf('modminiportail');
  const middle = ([x, y]: [number, number]): [number, number] => [x + w / 2, y + h / 2];

  it('ses vraies dimensions, un carré et une unité inchangés', () => {
    expect([footOf('modcuvegenetique'), footOf('modlaboratoire'), footOf('portail'), footOf('archer')]).toEqual([[1, 2], [1, 1], [3, 3], [1, 1]]);
    for (const q of [0, 1, 2, 3]) expect(turnedFoot(n, 5, 9, 3, 3, q)).toEqual(rotateFootprint(n, 5, 9, 3, q));
  });

  it('symétrie 180° : exactement les mêmes cases retournées', () => {
    const tiles = ([x, y]: [number, number]) => [[x, y], [x, y + 1]] as [number, number][];
    for (const at of [[5, 9], [0, 0], [n - 1, n - 2]] as [number, number][]) {
      const turned = tiles(at).map(([x, y]) => rotateTile(n, x, y, 2).join()).sort();
      expect(tiles(turnedFoot(n, ...at, w, h, 2)).map((t) => t.join()).sort()).toEqual(turned);
    }
  });

  it('symétrie 90° : dans la carte, à une demi-case près, les copies opposées à 180° exact', () => {
    for (const at of [[5, 9], [0, 0], [n - 1, 0], [0, n - 2], [n - 1, n - 2]] as [number, number][]) {
      const c = [0, 1, 2, 3].map((q) => turnedFoot(n, ...at, w, h, q));
      for (const [x, y] of c) expect(x >= 0 && y >= 0 && x + w <= n && y + h <= n).toBe(true);
      expect([turnedFoot(n, ...c[0], w, h, 2), turnedFoot(n, ...c[1], w, h, 2)]).toEqual([c[2], c[3]]);
      let [x, y] = middle(at);
      for (const q of [1, 2, 3]) {
        [x, y] = [n - y, x];
        const [cx, cy] = middle(c[q]);
        expect([q, Math.max(Math.abs(cx - x), Math.abs(cy - y)) <= 0.5]).toEqual([q, true]);
      }
    }
  });

  it('au bord est ou sud, accepté par la vérification du jeu ; une case plus bas, refusé', () => {
    const at = (x: number, y: number) => {
      const f = blankMap(n);
      f.units.push({ type: 'modminiportail', owner: -1, at: [x, y] });
      return checkMap(exported(f).map);
    };
    expect(typeof at(n - 1, n - 2)).toBe('object');
    expect(at(n - 1, n - 1)).toMatch(/at \(y\)/);
  });
});
