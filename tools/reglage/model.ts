/**
 * What the page adjusts, apart from any drawing: the layers of a model, their fields, the game's values, the settings
 * made over them, the first settings worked out from the model's outline, and the file they are exported to.
 */
import type { BarId, Measures, Rect } from './stage';

export type LayerId = 'clic' | 'coupe' | 'pieces' | 'emprise' | 'cercle' | BarId;
export type Values = Record<string, number>;
/** The settings made: by model, by layer, only what differs from the game. */
export type Edits = Record<string, Partial<Record<LayerId, Values>>>;

export interface Field { key: string; label: string; step: number; min?: number }
const RECT: Field[] = [
  { key: 'x', label: 'Droite', step: 0.05 }, { key: 'y', label: 'Haut', step: 0.05 },
  { key: 'w', label: 'Largeur', step: 0.05, min: 0.1 }, { key: 'h', label: 'Hauteur', step: 0.05, min: 0.02 },
];
export const BARS: BarId[] = ['vie', 'bouclier', 'energie', 'materialisation', 'production'];
export const LAYERS: { id: LayerId; name: string; colour: string }[] = [
  { id: 'clic', name: 'Zone cliquable', colour: '#ff5fa2' },
  { id: 'coupe', name: 'Coupe en hauteur', colour: '#ff9d3f' },
  { id: 'pieces', name: 'Pièces ignorées', colour: '#c58bff' },
  { id: 'emprise', name: 'Emprise au sol', colour: '#ffd23f' },
  { id: 'cercle', name: 'Cercle de sélection', colour: '#43e06b' },
  { id: 'vie', name: 'Barre de vie', colour: '#43e06b' },
  { id: 'bouclier', name: 'Barre de bouclier', colour: '#6ac8ff' },
  { id: 'energie', name: "Barre d'énergie", colour: '#b07cff' },
  { id: 'materialisation', name: 'Barre de matérialisation', colour: '#9ffff0' },
  { id: 'production', name: 'Barre de production', colour: '#ffb43a' },
];

export const isBar = (id: LayerId): id is BarId => (BARS as string[]).includes(id);
const round = (n: number) => Math.round(n * 1000) / 1000 + 0;
export const rounded = (v: Values): Values => Object.fromEntries(Object.entries(v).map(([k, n]) => [k, round(n)]));
const rect = ({ x, y, w, h }: Rect): Values => rounded({ x, y, w, h });

/** The game's own values, layer by layer; a layer the game does not draw for this model is not there. */
export function gameValues(m: Measures): Partial<Record<LayerId, Values>> {
  const building = m.click.shape === 'modele';
  // boite: 1 puts the box in the place of the building's own shape
  const out: Partial<Record<LayerId, Values>> = { clic: { ...rect(m.click), ...(building ? { boite: 0 } : {}) }, ...(building ? { coupe: rounded({ haut: m.cut }) } : {}), ...(m.parts.length ? { pieces: Object.fromEntries(m.parts.map((p) => [p.key, 0])) } : {}), emprise: rounded({ ...m.foot }), cercle: rounded({ ...m.ring }) };
  for (const b of BARS) if (m.bars[b]) out[b] = rect(m.bars[b]!.rect);
  return out;
}

export function fieldsOf(id: LayerId, m: Measures): Field[] {
  if (id === 'pieces') return [];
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
  if (id === 'cercle') return [];
  if (id === 'emprise') return 'radius' in m.foot ? [] : ['x', 'y'];
  if (id === 'coupe') return m.cutInGame ? [] : ['haut'];
  if (id === 'pieces') return m.parts.map((p) => p.key);
  return m.click.shape === 'pieds' && id === 'clic' ? ['x', 'y'] : [...fieldsOf(id, m).map((f) => f.key), 'boite'];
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
    out[f.key] = Math.min(40, Math.max(f.min ?? -40, out[f.key]));
  }
  if (id === 'coupe') out.haut = Math.min(m.top, out.haut);
  if (id === 'clic' && m.click.shape === 'pieds') out.h = out.w * SLOPE;
  return rounded(out);
}

/** The game's pixels a tile spans at the usual zoom on a 1080p screen (stage.ts PPT). */
const PPT = 1080 / 17;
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
  const life = gameValues(m).vie!;
  const building = 'size' in m.foot;
  const w = m.ownBar ? life.w : Math.max((building ? 30 : 26) / PPT, 0.7 * box.w);
  const top = box.y + box.h / 2 + 10 / PPT + life.h / 2; // the life bar's middle, 10 px clear of the model
  // Every bar keeps its place in the stack; what hangs under the life bar clears the model too.
  const under = Math.min(...BARS.map((b) => m.bars[b]).filter((b) => !!b).map((b) => b!.rect.y - b!.rect.h / 2)) - (life.y - life.h / 2);
  return tidy(id, { x: m.drawn.mid, y: top - under + game.y - life.y, w, h: game.h }, m);
}

export const RULES: Record<'clic' | 'cercle' | 'barres' | 'emprise', string> = {
  clic: "Unité : la boîte autour du modèle dessiné, plus 10 pixels de chaque côté, jamais moins de 34 pixels. Dieu : une ellipse à ses pieds, dans la même proportion du cercle que dans le jeu, jamais moins de 48 pixels. Bâtiment : rien ne change, ni la forme exacte du modèle, ni la coupe, ni les pièces ignorées : c'est à vous d'en juger.",
  cercle: "Centre : le milieu du pied du modèle. Rayon : 1,2 fois la moitié de son plus grand côté, la règle déjà écrite dans le code. Le rayon reste entre 0,75 et 1,5 fois celui du jeu, car deux pieds ou de grandes ailes trompent la mesure. La hauteur ne change pas.",
  barres: "Centrées sur la masse du modèle (un bras levé compte peu), 10 pixels au-dessus de son sommet, toute la pile de barres comprise. Largeur : 70 % de celle du modèle ; une petite unité Z ou Humains garde la largeur qu'elle a dans le jeu.",
  emprise: "Le pied du modèle, arrondi à la case entière (bâtiment), ou la moitié de son plus grand côté (unité). Jamais appliquée par le bouton général, car elle touche aux règles.",
};

// ---- the file ----
export const FORMAT = 'xcraft-reglages';
export interface Export {
  format: typeof FORMAT; version: 1; jeu: { version: string; commit: string }; repere: string;
  modeles: Record<string, { nom: string; camp: string; reglages: Partial<Record<LayerId, { jeu?: Values; regle: Values; aSoumettreAAdrien?: true; donneeNouvelle?: true }>> }>;
}
export const FRAME =
  "Cases. clic et barres : milieu du rectangle, à droite et au-dessus du point au sol du modèle, dans le plan de l'écran du jeu (17 cases de haut sur 1080 pixels) ; boite 1 : ce rectangle remplace la forme du bâtiment. coupe : hauteur au-dessus du sol (cases) où le bâtiment cesse d'être cliquable. pieces : 1, pièce traversée par le clic. cercle : x vers l'est, z vers le sud, depuis le milieu du modèle. emprise : cases ou rayon. donneeNouvelle : le jeu n'a pas encore de chiffre pour ce réglage, il faut l'ajouter au code.";

/** Whether a layer read from a file holds all its numbers, sizes above nothing. */
function whole(id: LayerId, v: Values): boolean {
  if (typeof v !== 'object' || !Object.values(v).every((n) => typeof n === 'number' && Number.isFinite(n))) return false;
  if (id === 'pieces') return Object.values(v).every((n) => n === 0 || n === 1);
  const need = id === 'cercle' ? ['x', 'z', 'r', 'lift'] : id === 'coupe' ? ['haut'] : id === 'emprise' ? ('radius' in v ? ['radius'] : ['size', 'depth', 'x', 'y']) : ['x', 'y', 'w', 'h'];
  return need.every((k) => k in v) && ['w', 'h', 'r', 'radius', 'size', 'depth', 'haut'].every((k) => !(k in v) || v[k] > 0);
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
    for (const { id } of LAYERS) {
      const v = m?.reglages?.[id]?.regle;
      if (!v) continue;
      if (whole(id, v)) (edits[type] ??= {})[id] = rounded(v);
      else dropped.push(`${type} (${id})`);
    }
  }
  return { edits, dropped };
}
