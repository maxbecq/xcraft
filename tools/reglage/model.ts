/**
 * What the page adjusts, apart from any drawing: the layers of a model, their fields, the game's values, the settings
 * made over them, the first settings worked out from the model's outline, and the file they are exported to.
 */
import type { BarId, Measures, Rect } from './stage';

/** The bars are one layer: moved and widened together (the user, 01/01). */
export type LayerId = 'clic' | 'coupe' | 'pieces' | 'emprise' | 'cercle' | 'barres';
export type Values = Record<string, number>;
/** The settings made: by model, by layer, only what differs from the game. A bar of its own: a setting from before the block, until `gather`. */
export type Edits = Record<string, Partial<Record<LayerId | BarId, Values>>>;

export interface Field { key: string; label: string; step: number; min?: number; max?: number }
const RECT: Field[] = [
  { key: 'x', label: 'Droite', step: 0.05 }, { key: 'y', label: 'Haut', step: 0.05 },
  { key: 'w', label: 'Largeur', step: 0.05, min: 0.1 }, { key: 'h', label: 'Hauteur', step: 0.05, min: 0.02 },
];
export const BARS: BarId[] = ['vie', 'bouclier', 'energie', 'materialisation', 'production'];
const BAR_NAMES: Record<BarId, string> = { vie: 'vie', bouclier: 'bouclier', energie: 'énergie', materialisation: 'matérialisation', production: 'production' };
/** The most a bar is set apart from its neighbour, over the game's own gap (pixels). */
export const GAP_MAX = 12;
export const LAYERS: { id: LayerId; name: string; colour: string }[] = [
  { id: 'clic', name: 'Zone cliquable', colour: '#ff5fa2' },
  { id: 'coupe', name: 'Coupe en hauteur', colour: '#ff9d3f' },
  { id: 'pieces', name: 'Pièces ignorées', colour: '#c58bff' },
  { id: 'emprise', name: 'Emprise au sol', colour: '#ffd23f' },
  { id: 'cercle', name: 'Cercle de sélection', colour: '#43e06b' },
  { id: 'barres', name: 'Barres', colour: '#43e06b' },
];

/** The game's pixels a tile spans at the usual zoom on a 1080p screen (stage.ts PPT). */
const PPT = 1080 / 17;
const round = (n: number) => Math.round(n * 1000) / 1000 + 0;
export const rounded = (v: Values): Values => Object.fromEntries(Object.entries(v).map(([k, n]) => [k, round(n)]));
const rect = ({ x, y, w, h }: Rect): Values => rounded({ x, y, w, h });

/** The game's own values, layer by layer; a layer the game does not draw for this model is not there. */
export function gameValues(m: Measures): Partial<Record<LayerId, Values>> {
  const building = m.click.shape === 'modele';
  // boite: 1 puts the box in the place of the building's own shape
  const out: Partial<Record<LayerId, Values>> = { clic: { ...rect(m.click), ...(building ? { boite: 0 } : {}) }, ...(building ? { coupe: rounded({ haut: m.cut }) } : {}), ...(m.parts.length ? { pieces: Object.fromEntries(m.parts.map((p) => [p.key, 0])) } : {}), emprise: rounded({ ...m.foot }), cercle: rounded({ ...m.ring }) };
  const life = m.bars.vie?.rect;
  // x, y: the life bar's middle; w: every bar's; by bar: pixels added to its gap with the next one towards the life bar
  if (life) out.barres = { ...rounded({ x: life.x, y: life.y, w: life.w }), ...Object.fromEntries(hung(m).map((b) => [b, 0])) };
  return out;
}
const hung = (m: Measures): BarId[] => BARS.filter((b) => b !== 'vie' && m.bars[b]);

/** Where each bar of the block `v` stands: one middle and one width for all, their heights and order the game's. */
export function barRects(v: Values, m: Measures): Partial<Record<BarId, Rect>> {
  const up = v.y - gameValues(m).barres!.y;
  const out: Partial<Record<BarId, Rect>> = {};
  let below = 0; // BARS lists those under the life bar from the top down: one set apart takes along what hangs under it
  for (const b of BARS) {
    const r = m.bars[b]?.rect;
    if (!r) continue;
    const apart = (v[b] ?? 0) / PPT;
    if (b !== 'bouclier') below += apart;
    out[b] = { x: v.x, y: r.y + up + (b === 'bouclier' ? apart : -below), w: v.w, h: r.h };
  }
  return out;
}
/** The box round some bars. */
export function around(rects: Rect[]): Rect {
  const [y0, y1] = [Math.min(...rects.map((r) => r.y - r.h / 2)), Math.max(...rects.map((r) => r.y + r.h / 2))];
  return { ...rects[0], y: (y0 + y1) / 2, h: y1 - y0 };
}

/**
 * Settings made bar by bar, before the block, brought back to it: middle and width from the life bar (from the first
 * bar set when it was not), the gaps kept as far as they go; `notes` tells the reader what the block could not keep.
 */
export function gather(layers: Edits[string], m: Measures): { layers: Edits[string]; notes: string[] } {
  const old = BARS.filter((b) => layers[b]);
  const kept = { ...layers };
  for (const b of old) delete kept[b];
  if (!old.length || !m.bars.vie) return { layers: kept, notes: [] };
  const was = (b: BarId): Values => layers[b] ?? rect(m.bars[b]!.rect);
  const lead = was(layers.vie ? 'vie' : old.find((b) => m.bars[b]) ?? 'vie');
  const block: Values = { x: lead.x, y: was('vie').y, w: lead.w };
  const [own, high, far]: string[][] = [[], [], []];
  const gap = (b: BarId, next: BarId, of: (b: BarId) => Values) => (Math.abs(of(b).y - of(next).y) - (of(b).h + of(next).h) / 2) * PPT;
  let next: BarId = 'vie';
  for (const b of BARS) {
    const bar = m.bars[b];
    if (!bar) continue;
    const v = was(b);
    if (Math.abs(v.x - block.x) > 0.0015 || Math.abs(v.w - block.w) > 0.0015) own.push(BAR_NAMES[b]);
    if (Math.abs(v.h - bar.rect.h) > 0.0015) high.push(BAR_NAMES[b]);
    if (b === 'vie') continue;
    const to = b === 'bouclier' ? 'vie' : next;
    const side = Math.sign(v.y - was(to).y) === (b === 'bouclier' ? 1 : -1);
    const more = Math.round(gap(b, to, was) - gap(b, to, (o) => rect(m.bars[o]!.rect)));
    block[b] = side ? Math.min(GAP_MAX, Math.max(0, more)) : 0;
    if (!side || block[b] !== more) far.push(BAR_NAMES[b]);
    if (b !== 'bouclier') next = b;
  }
  const notes = [
    ...(own.length ? [`alignées et mises à la largeur commune : ${own.join(', ')}`] : []),
    ...(high.length ? [`hauteur revenue à celle du jeu : ${high.join(', ')}`] : []),
    ...(far.length ? [`écart ramené entre celui du jeu et ${GAP_MAX} pixels de plus : ${far.join(', ')}`] : []),
  ];
  return { layers: { ...kept, barres: kept.barres ?? block }, notes };
}

export function fieldsOf(id: LayerId, m: Measures): Field[] {
  if (id === 'pieces') return [];
  if (id === 'barres') return [...RECT.filter((f) => f.key !== 'h'), ...hung(m).map((b) => ({ key: b, label: `Écart ${BAR_NAMES[b]} (pixels)`, step: 1, min: 0, max: GAP_MAX }))];
  if (id === 'coupe') return [{ key: 'haut', label: 'Cliquable jusqu\'à', step: 0.05, min: 0.05 }];
  if (id === 'cercle') return [{ key: 'x', label: 'Est', step: 0.05 }, { key: 'z', label: 'Sud', step: 0.05 }, { key: 'r', label: 'Rayon', step: 0.05, min: 0.1 }, { key: 'lift', label: 'Hauteur', step: 0.05, min: 0 }];
  if (id === 'emprise') {
    return 'radius' in m.foot
      ? [{ key: 'radius', label: 'Rayon', step: 0.05, min: 0.05 }]
      : [{ key: 'size', label: 'Cases est-ouest', step: 1, min: 1 }, { key: 'depth', label: 'Cases nord-sud', step: 1, min: 1 }, { key: 'x', label: 'Décalage est', step: 1 }, { key: 'y', label: 'Décalage sud', step: 1 }];
  }
  if (id === 'clic' && m.click.shape === 'pieds') return RECT.map((f) => (f.key === 'w' ? { ...f, label: 'Diamètre' } : f)).filter((f) => f.key !== 'h');
  return RECT;
}

/** The fields of a layer the game has no figure for yet: a setting there asks for new data in its code. */
export function newFields(id: LayerId, m: Measures): string[] {
  return id === 'emprise' && !('radius' in m.foot) ? ['x', 'y'] : [];
}

/** Whether two settings of a layer are the same, to the thousandth (a piece not named is not ignored). */
export const same = (a: Values, b: Values): boolean => Object.keys({ ...a, ...b }).every((k) => Math.abs((a[k] ?? 0) - (b[k] ?? 0)) < 0.0015);

/** An ellipse at a god's feet keeps the slope of the ground it lies on. */
const SLOPE = Math.sin((35 * Math.PI) / 180);
export function tidy(id: LayerId, v: Values, m: Measures): Values {
  if (id === 'pieces') return Object.fromEntries(Object.entries(v).filter(([, n]) => n));
  const out = { ...v };
  for (const f of fieldsOf(id, m)) {
    if (f.step === 1) out[f.key] = Math.round(out[f.key]);
    out[f.key] = Math.min(f.max ?? 40, Math.max(f.min ?? -40, out[f.key]));
  }
  if (id === 'coupe') out.haut = Math.min(m.top, out.haut);
  if (id === 'clic' && m.click.shape === 'pieds') out.h = out.w * SLOPE;
  return rounded(out);
}

/** The first settings, from the model's outline (`drawn.box`) and its foot (`base`). The rules are written out in the page: RULES. */
export function auto(id: LayerId, m: Measures): Values {
  const game = gameValues(m)[id]!;
  const box = m.drawn.box;
  const { x0, z0, x1, z1 } = m.base;
  const [cx, cz, foot] = [(x0 + x1) / 2, (z0 + z1) / 2, Math.max(x1 - x0, z1 - z0) / 2];
  // Two feet, wide wings or a turret's thin post say little of the ring: kept near the game's.
  const ring = Math.min(1.5 * m.ring.r, Math.max(0.75 * m.ring.r, 1.2 * foot));
  if (!box.w || !box.h) return game;
  if (id === 'coupe' || id === 'pieces') return game;
  if (id === 'clic') {
    if (m.click.shape === 'modele') return game;
    if (m.click.shape === 'pieds') {
      const w = Math.max(48 / PPT, (m.click.w / m.ring.r) * ring); // as wide against the ring as in the game
      return tidy(id, { x: (cx - cz) * Math.SQRT1_2, y: -(cx + cz) * Math.SQRT1_2 * SLOPE, w, h: w * SLOPE }, m);
    }
    const wide = (n: number) => Math.max(34 / PPT, n + 20 / PPT);
    return tidy(id, { x: box.x, y: box.y, w: wide(box.w), h: wide(box.h) }, m);
  }
  if (id === 'cercle') return tidy(id, { x: cx, z: cz, r: ring, lift: m.ring.lift }, m);
  if (id === 'emprise') return tidy(id, 'radius' in m.foot ? { radius: foot } : { size: x1 - x0, depth: z1 - z0, x: 0, y: 0 }, m);
  const life = m.bars.vie!.rect;
  const building = 'size' in m.foot;
  const w = m.ownBar ? life.w : Math.max((building ? 30 : 26) / PPT, 0.7 * box.w);
  // The whole stack, at the game's gaps, stands 10 px clear of the model.
  const block = around(Object.values(barRects(game, m)));
  return tidy(id, { ...game, x: m.drawn.mid, y: box.y + box.h / 2 + 10 / PPT + game.y - (block.y - block.h / 2), w }, m);
}

export const RULES: Record<'clic' | 'cercle' | 'barres' | 'emprise', string> = {
  clic: "Unité : la boîte autour du modèle dessiné, plus 10 pixels de chaque côté, jamais moins de 34 pixels. Dieu : une ellipse à ses pieds, dans la même proportion du cercle que dans le jeu, jamais moins de 48 pixels. Bâtiment : rien ne change, ni la forme exacte du modèle, ni la coupe, ni les pièces ignorées : c'est à vous d'en juger.",
  cercle: "Centre : le milieu du pied du modèle. Rayon : 1,2 fois la moitié de son plus grand côté, la règle déjà écrite dans le code. Le rayon reste entre 0,75 et 1,5 fois celui du jeu, car deux pieds ou de grandes ailes trompent la mesure. La hauteur ne change pas.",
  barres: "Toutes ensemble, aux écarts du jeu. Centrées sur la masse du modèle (un bras levé compte peu), 10 pixels au-dessus de son sommet, toute la pile de barres comprise. Largeur : 70 % de celle du modèle ; une petite unité Z ou Humains garde la largeur qu'elle a dans le jeu.",
  emprise: "Le pied du modèle, arrondi à la case entière (bâtiment), ou la moitié de son plus grand côté (unité). Jamais appliquée par le bouton général, car elle touche aux règles.",
};

// ---- the file ----
export const FORMAT = 'xcraft-reglages';
export interface Export {
  format: typeof FORMAT; version: 2; jeu: { version: string; commit: string }; repere: string;
  modeles: Record<string, { nom: string; camp: string; reglages: Partial<Record<LayerId | BarId, { jeu?: Values; regle: Values; aSoumettreAAdrien?: true; donneeNouvelle?: true }>> }>;
}
export const FRAME =
  "Cases. clic : milieu du rectangle, à droite et au-dessus du point au sol du modèle, dans le plan de l'écran du jeu (17 cases de haut sur 1080 pixels) ; boite 1 : ce rectangle remplace la forme du bâtiment. coupe : hauteur au-dessus du sol (cases) où le bâtiment cesse d'être cliquable. barres : x et y, milieu de la barre de vie, dans le même plan ; w, largeur commune à toutes les barres ; bouclier, energie, materialisation, production : pixels ajoutés à l'écart du jeu entre cette barre et sa voisine du côté de la vie. pieces : 1, pièce traversée par le clic. cercle : x vers l'est, z vers le sud, depuis le milieu du modèle. emprise : cases ou rayon. donneeNouvelle : le jeu ne sait pas lire ce réglage.";

/** Whether a layer read from a file holds all its numbers, sizes above nothing. */
export function whole(id: LayerId | BarId, v: Values): boolean {
  if (typeof v !== 'object' || !Object.values(v).every((n) => typeof n === 'number' && Number.isFinite(n))) return false;
  if (id === 'pieces') return Object.values(v).every((n) => n === 0 || n === 1);
  const need = id === 'cercle' ? ['x', 'z', 'r', 'lift'] : id === 'coupe' ? ['haut'] : id === 'emprise' ? ('radius' in v ? ['radius'] : ['size', 'depth', 'x', 'y']) : id === 'barres' ? ['x', 'y', 'w'] : ['x', 'y', 'w', 'h'];
  return need.every((k) => k in v) && Object.values(v).every((n) => Math.abs(n) <= 40) && BARS.every((b) => !(b in v) || (v[b] >= 0 && v[b] <= GAP_MAX)) && ['w', 'h', 'r', 'radius', 'size', 'depth', 'haut'].every((k) => !(k in v) || v[k] > 0);
}

/** Reads settings back from an export; throws a sentence for the reader when it is not one. */
export function parse(text: string, known: (type: string) => boolean): { edits: Edits; dropped: string[] } {
  let data: Partial<Export>;
  try {
    data = JSON.parse(text) as Partial<Export>;
  } catch {
    throw new Error("Ce texte n'est pas du JSON.");
  }
  if (!data || data.format !== FORMAT || typeof data.modeles !== 'object' || !data.modeles) throw new Error("Ce fichier n'est pas un export de cette page.");
  const edits: Edits = {};
  const dropped: string[] = [];
  for (const [type, m] of Object.entries(data.modeles)) {
    if (!known(type)) {
      dropped.push(type);
      continue;
    }
    for (const id of [...LAYERS.map((l) => l.id), ...BARS]) { // the bars one by one: a file from before the block
      const v = m?.reglages?.[id]?.regle;
      if (!v) continue;
      if (whole(id, v)) (edits[type] ??= {})[id] = rounded(v);
      else dropped.push(`${type} (${id})`);
    }
  }
  return { edits, dropped };
}

// ---- into the game ----
/**
 * The settings of some models put into the game's own (src/adjusted.json): `docs`, each model and its layers, take the
 * place of what the game had for it; `lines` says what is applied, what is not and why, what is withdrawn.
 */
export function applied<G extends Record<string, object>>(was: G, docs: [string, Edits[string]][], defs: Record<string, { name: string; kind: string } | undefined>): { game: Record<string, object>; lines: string[] } {
  const game: Record<string, object> = { ...was };
  const lines: string[] = [];
  for (const [type, layers] of docs) {
    const def = defs[type];
    if (!def) {
      lines.push(`REFUSÉ ${type} : le jeu n'a pas ce modèle.`);
      continue;
    }
    const mine: Partial<Record<LayerId, Values>> = {};
    for (const [id, v] of Object.entries(layers) as [LayerId | BarId, Values][]) {
      const layer = LAYERS.find((l) => l.id === id);
      const say = (s: string) => lines.push(`${s.startsWith('appliqué') ? '' : 'REFUSÉ '}${def.name} (${type}), ${layer?.name.toLowerCase() ?? id} : ${s}`);
      const building = def.kind === 'building';
      if (id === 'emprise') say(`${JSON.stringify(v)}, à soumettre à Adrien, elle touche aux règles.`);
      else if ((BARS as string[]).includes(id)) say("réglée seule, avant que les barres forment un bloc. Ouvrez le modèle dans la page et modifiez son bloc.");
      else if (!layer) say('calque inconnu.');
      else if (!whole(id, v)) say(`valeurs incomplètes ou hors limites, ${JSON.stringify(v)}.`);
      else if (id === 'coupe' && !building) say('seul un bâtiment a une coupe.');
      else if (id === 'clic' && building !== !!v.boite) say(building ? 'un bâtiment se clique par sa forme, sauf boîte de remplacement.' : 'une boîte de remplacement est pour un bâtiment.');
      else {
        // in one order, whatever the file's: the same settings write the same file
        const kept = rounded(Object.fromEntries(Object.entries(v).filter(([k, n]) => n || (id !== 'pieces' && !(BARS as string[]).includes(k) && k !== 'boite')).sort(([a], [b]) => (a < b ? -1 : 1))));
        if (!Object.keys(kept).length) continue;
        mine[layer.id] = kept;
        say(`appliqué ${JSON.stringify(kept)}`);
      }
    }
    const gone = LAYERS.filter((l) => l.id in (was[type] ?? {}) && !mine[l.id]);
    if (gone.length) lines.push(`${def.name} (${type}) : retiré du jeu, ${gone.map((l) => l.name.toLowerCase()).join(', ')}.`);
    if (Object.keys(mine).length) game[type] = Object.fromEntries(LAYERS.filter((l) => mine[l.id]).map((l) => [l.id, mine[l.id]!]));
    else {
      delete game[type];
      if (!gone.length && !Object.keys(layers).length) lines.push(`${def.name} (${type}) : aucun réglage.`);
    }
  }
  return { game: Object.fromEntries(Object.entries(game).sort(([a], [b]) => (a < b ? -1 : 1))), lines };
}
