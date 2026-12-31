import { afterEach, describe, expect, it, vi } from 'vitest';
import { minimapColor, setBiome } from './terrain'; // terrain first: it and render/biome import each other (as in main.ts)
import { type MapFile, buildMap } from './maps';
import { BIOMES } from './render/biome';
import { ACCESS, accessChange, accessFields, onPalette, PALETTES, type PaletteId, scaleReleased, setPalette, setScale, TEAM_COLORS, UI_RANGE, uiCap, uiRoom, uiScale } from './access';

/** Colour-vision deficiencies at full severity, in linear RGB (Machado, Oliveira and Fernandes 2009). */
const CVD = {
  deuteranopie: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.01182, 0.04294, 0.968881]],
  protanopie: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
  tritanopie: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.3039]],
  normal: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
};
const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
/** CIELAB (D65) of a colour as seen through matrix `m`. */
function lab(hex: number, m: number[][]): number[] {
  const c = [lin((hex >> 16) & 255), lin((hex >> 8) & 255), lin(hex & 255)];
  const [r, g, b] = m.map((row) => Math.min(1, Math.max(0, row[0] * c[0] + row[1] * c[1] + row[2] * c[2])));
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const [x, y, z] = [(0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, 0.2126 * r + 0.7152 * g + 0.0722 * b, (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883].map(f);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
/** The closest two colours of a set, in ΔE (CIE76), as seen through `m`. */
function closest(colors: number[], m: number[][]): number {
  let min = Infinity;
  for (let i = 0; i < colors.length; i++)
    for (let j = i + 1; j < colors.length; j++) {
      const [a, b] = [lab(colors[i], m), lab(colors[j], m)];
      min = Math.min(min, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]));
    }
  return min;
}
const sets = (id: PaletteId) => {
  const p = PALETTES[id];
  return { team: p.team, roles: [p.own, p.enemy, p.ally, p.neutral], hp: p.hp };
};

describe('colour-blind palettes', () => {
  for (const id of ['deuteranopie', 'protanopie', 'tritanopie'] as const)
    for (const [what, colors] of Object.entries(sets(id)))
      it(`${id}: ${what} told apart through the deficiency, and with normal sight`, () => {
        expect(closest(colors, CVD[id])).toBeGreaterThan(20);
        expect(closest(colors, CVD.normal)).toBeGreaterThan(30);
      });

  it('gives eight team colours, one a seat, the standard ones told apart with normal sight', () => {
    for (const id of Object.keys(PALETTES) as PaletteId[]) expect(PALETTES[id].team).toHaveLength(8);
    expect(closest(PALETTES.standard.team, CVD.normal)).toBeGreaterThan(30);
  });

  it('the standard palette is the one they replace: red and green merge for a deuteranope', () => {
    expect(closest(PALETTES.standard.team, CVD.deuteranopie)).toBeLessThan(5);
  });

  it('tells every player, mineral, well and alert from the dark ground of the Volcan’s, the asteroids’ and the night city’s minimap', () => {
    const files = import.meta.glob<MapFile>('/src/maps/{le-col-remastered,asteroides,ville-nuit}.json', { eager: true, import: 'default' });
    const weak: string[] = [];
    for (const [id, biome] of [['le-col-remastered', 'volcan'], ['asteroides', 'asteroides'], ['ville-nuit', 'villenuit']]) {
      const map = buildMap(files[`/src/maps/${id}.json`], 2, biome);
      setBiome(BIOMES[biome]);
      const grounds: number[] = [];
      for (let y = 0; y < map.height; y += 4) for (let x = 0; x < map.width; x += 4) {
        const c = minimapColor(map, x, y);
        if (!map.chasm?.[y * map.width + x]) grounds.push((Math.round(c.r * 255) << 16) | (Math.round(c.g * 255) << 8) | Math.round(c.b * 255));
      }
      for (const palette of Object.keys(PALETTES) as PaletteId[]) for (const mark of [...PALETTES[palette].team, 0xffb060, 0xc08bff, 0xff3c28]) for (const eye of palette === 'standard' ? (['normal'] as const) : ([palette, 'normal'] as const)) {
        // Nearly all of the ground: a mark may stand on one ember.
        const far = grounds.map((g) => closest([mark, g], CVD[eye])).sort((a, b) => a - b)[Math.floor(grounds.length * 0.05)];
        if (far <= (eye === 'normal' ? 30 : 20)) weak.push(`${biome} ${palette} ${mark.toString(16)} ${eye} ${far.toFixed(0)}`);
      }
    }
    setBiome(BIOMES.desert);
    expect(weak).toEqual([]);
  });

  // The user, 30/12: « ne pas utiliser les couleurs joueurs pour représenter le décor de la carte sur la minimap ».
  it('no ground of any map on its planet, nor of a map with pits on every planet, is near a player’s colour on the minimap', () => {
    const near: string[] = [];
    // The closest left: the violet gardens' purple ramps to the blue player (ΔE 26), their upper ground to the red-green palettes' mauve one (19).
    const known = (biome: string, id: PaletteId, mark: number) => (biome === 'violet' && ((id !== 'standard' && id !== 'tritanopie' && mark === 0x9464a0) || (id === 'tritanopie' && mark === 0x3a5ad5)) ? 18 : 25);
    const files = import.meta.glob<MapFile>('/src/maps/*.json', { eager: true, import: 'default' });
    // Lab worked out once a colour: the maps hold thousands.
    const grounds = new Map<string, Map<number, number[]>>();
    for (const b of Object.values(BIOMES)) {
      setBiome(b);
      const seen = new Map<number, number[]>();
      grounds.set(b.id, seen);
      for (const [path, file] of Object.entries(files)) {
        if (file.biome !== b.id && !path.endsWith('/les-ponts.json')) continue;
        const map = buildMap(file, Math.max(...file.players), b.id);
        for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) {
          // One tile in four, but every pit: their shores are thin.
          if ((x | y) & 1 && !map.chasm?.[y * map.width + x]) continue;
          const c = minimapColor(map, x, y);
          const hex = (Math.round(c.r * 255) << 16) | (Math.round(c.g * 255) << 8) | Math.round(c.b * 255);
          if (!seen.has(hex)) seen.set(hex, lab(hex, CVD.normal));
        }
      }
    }
    setBiome(BIOMES.desert);
    for (const [biome, seen] of grounds) for (const id of Object.keys(PALETTES) as PaletteId[]) for (const mark of PALETTES[id].team) {
      const m = lab(mark, CVD.normal);
      let [far, at] = [Infinity, 0];
      for (const [hex, g] of seen) {
        const d = Math.hypot(m[0] - g[0], m[1] - g[1], m[2] - g[2]);
        if (d < far) [far, at] = [d, hex];
      }
      if (far < known(biome, id, mark)) near.push(`${biome} ${id} ${mark.toString(16)} ~ ${at.toString(16)} ${far.toFixed(0)}`);
    }
    expect(near).toEqual([]);
  });

  it('a new palette changes the team colours in place and tells the renderers', () => {
    const seen = TEAM_COLORS;
    let told = 0;
    onPalette(() => told++);
    setPalette('tritanopie');
    expect(TEAM_COLORS).toBe(seen);
    expect(TEAM_COLORS).toEqual(PALETTES.tritanopie.team);
    expect(told).toBe(1);
    setPalette('standard');
    expect(TEAM_COLORS).toEqual(PALETTES.standard.team);
  });
});

describe('interface size', () => {
  it('stays within its slider', () => {
    setScale(9);
    expect(ACCESS.scale).toBe(UI_RANGE[1]);
    setScale(0.1);
    expect(ACCESS.scale).toBe(UI_RANGE[0]);
    setScale(Number.NaN);
    expect(ACCESS.scale).toBe(UI_RANGE[0]);
    setScale(1);
  });

  afterEach(() => vi.unstubAllGlobals());

  // Backlog 739 (the user, 30/12): « La taille ne doit pas changer en temps réel tant que le contrôleur n’est pas relâché. »
  it('changes once the slider is let go, by the pointer or by the keys, its figure alone following', () => {
    const out = { textContent: '' };
    const field = { dataset: { k: 'uiscale' }, value: '1', nextElementSibling: out } as unknown as HTMLInputElement;
    const on = (type: string, target: object = field) => scaleReleased({ type, target } as unknown as Event);
    const slide = (value: string) => ((field.value = value), accessChange(field));
    setScale(1);
    slide('1.2'), slide('1.3');
    expect([ACCESS.scale, out.textContent]).toEqual([1, '130 %']);
    on('change'), accessChange(field);
    expect([ACCESS.scale, out.textContent]).toEqual([1.3, '130 %']);
    // An arrow held: the browser tells a change at each repeat.
    for (const value of ['1.25', '1.2']) on('keydown'), slide(value), on('change');
    expect(ACCESS.scale).toBe(1.3);
    on('keyup');
    expect(ACCESS.scale).toBe(1.2);
    // The key let go out of the page.
    on('keydown'), slide('1.1'), on('change'), on('focusout');
    expect(ACCESS.scale).toBe(1.1);
    // Another field, or the page itself.
    on('change', { dataset: { k: 'volume' }, value: '0.8' }), on('keyup', {});
    expect(ACCESS.scale).toBe(1.1);
    setScale(1);
  });

  it('is held by the window on a computer: 100 % up to 1280 px, 112 % at 1440, 150 % from 1920', () => {
    expect([800, 1280, 1440, 1600, 1919, 1920, 3840].map((w) => uiCap(w, false))).toEqual([1, 1, 1.12, 1.25, 1.49, 1.5, 1.5]);
  });

  it('has no such limit on a touch screen', () => {
    expect(uiCap(375, true)).toBe(UI_RANGE[1]);
  });

  it('follows the window and keeps the size chosen, which the menu tells', () => {
    const at = (innerWidth: number) => vi.stubGlobal('window', { innerWidth });
    setScale(1.5);
    at(1440);
    expect(uiScale()).toBe(1.12);
    expect(ACCESS.scale).toBe(1.5);
    expect(accessFields()).toContain('<output>150 % (limitée à 112 % par la largeur de la fenêtre)</output>');
    at(1920);
    expect(uiScale()).toBe(1.5);
    expect(accessFields()).toContain('<output>150 %</output>');
    // The room the layouts follow (w1700, w1400): 1920 px at 150 % is laid out as 1280 px at 100 %.
    expect(uiRoom()).toBe(1280);
    setScale(0.8);
    at(1280);
    expect(uiScale()).toBe(0.8);
    expect(uiRoom()).toBe(1600);
    setScale(1);
  });
});
