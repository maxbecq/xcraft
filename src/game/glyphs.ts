/** The HUD's pictures: things' icons and the Z commands' pictograms; and its element maker. */
import { DEFS, ICON_LOOKS, LOOKS, type UpgradeDef, WEAPONS } from '../data';
import FIT from './icon-fit.json';
import { DIEUX_GLYPHS, HUMAINS_GLYPHS, ISDARIS_GLYPHS } from './glyphs-camps';

/** Types drawn with another's model in some places (LOOKS) but with an icon of their own. */
const OWN_ICON = new Set(['furieux', 'grandconseil', 'grandealchimisterie', 'casernevolante', 'minealchimique', 'grandetaniere', 'armementplus', 'supreme']);
const file = (type: string) => (OWN_ICON.has(type) ? type : (LOOKS[type] ?? ICON_LOOKS[type] ?? type));
const icon = (type: string) => `${import.meta.env.BASE_URL}icons/${file(type)}.png`;
/** How to bring each icon's drawing to the same box (tools/hud/icon_fit.py); used by the build tree's rows. The last three,
 * when there: its frame in the Z command card on a computer, clear of the key's letter (backlog 769, hud-z.css). */
const frame = (name: string) => {
  const f = (FIT as Record<string, number[]>)[name];
  return f ? ` style="--fit:${f[0]};--fx:${f[1]}%;--fy:${f[2]}%${f.length > 3 ? `;--card-fit:${f[3]};--card-x:${f[4]}%;--card-y:${f[5]}%` : ''}"` : '';
};
const fit = (type: string) => frame(file(type));
export const noIcon = new Set<string>();
export const img = (type: string, alt: string) => (noIcon.has(type) ? '' : `<img src="${icon(type)}" alt="${alt}" data-icon="${type}"${fit(type)}>`);

/** Centres each command pictogram's viewBox on its drawing: many are drawn off-centre in their box (icon audit, 13/12). */
export function recentreGlyphs(root: Element): void {
  const fix = (s: SVGSVGElement) => {
    const vb = s.viewBox.baseVal;
    if (s.dataset.centred || !vb.width || !vb.height) return;
    let b: DOMRect;
    try { b = s.getBBox(); } catch { return; }
    if (!b.width || !b.height) return; // not laid out yet: tried again at the next change
    s.dataset.centred = '1';
    const dx = b.x + b.width / 2 - (vb.x + vb.width / 2), dy = b.y + b.height / 2 - (vb.y + vb.height / 2);
    if (Math.abs(dx) / vb.width > 0.03 || Math.abs(dy) / vb.height > 0.03) s.setAttribute('viewBox', `${vb.x + dx} ${vb.y + dy} ${vb.width} ${vb.height}`);
  };
  const scan = (n: Element) => n.querySelectorAll<SVGSVGElement>('.cmd.has-icon > svg').forEach(fix);
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n instanceof SVGSVGElement && n.parentElement?.matches('.cmd.has-icon')) fix(n); else if (n instanceof Element) scan(n); }))).observe(root, { childList: true, subtree: true });
}

export function el(tag: string, cls: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  return e;
}

/** Z socle weapons' pictograms on the weapon panel: strokes on a 24 px box, drawn in the LCD's phosphor. */
const WEAPON_GLYPHS: Record<string, string> = {
  mitrailleuse: 'M3 10h13M3 14h13M16 8v8h3M19 11h2M6 14v3',
  laser: 'M3 12h12M15 12l2-2 2 2-2 2zM19 12h2M9 9v-2M9 15v2',
  flammes: 'M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-3 2-4 3-7 1 2 2 3 3 3c0-2-1-4 0-7z',
  roquettes: 'M5 19l3-3M8 16l9-9 3-1-1 3-9 9zM8 12l-3 1M12 16l-1 3',
  dechiqueteur: 'M12 3l2 3 3-1v3l3 2-3 2v3l-3-1-2 3-2-3-3 1v-3l-3-2 3-2V5l3 1zM12 10a2 2 0 1 0 0 4 2 2 0 1 0 0-4',
  jetsonique: 'M3 12h3M9 7a7 7 0 0 1 0 10M13 5a10 10 0 0 1 0 14M17 3a13 13 0 0 1 0 18',
  laserlourd: 'M3 10h11M3 14h11M14 9l3 3-3 3zM17 12h4M8 7v-2M8 17v2',
  arc: 'M13 2L6 13h5l-2 9 8-12h-5z',
  canonx04: 'M3 10h12l3 2h3M3 14h12l3-2M6 14v4M11 14v4M3 10v4',
  reparateur: 'M15 4a4 4 0 0 0-1 6l-8 8 2 2 8-8a4 4 0 0 0 6-1l-3-1-1-3z',
  accumulateur: 'M4 8h14v8H4zM18 11h2v2h-2M7 10v4M10 10v4M13 10v4',
};

/**
 * The other Z commands' pictograms, in the same phosphor strokes: abilities, support kits and research lines (by line:
 * a level's trailing number is dropped, so every level of Blindage des socles shares one). A command that is about a
 * weapon takes that weapon's own drawing.
 */
const EYE = 'M2 12c3-5 6-7 10-7s7 2 10 7c-3 5-6 7-10 7s-7-2-10-7zM12 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6';
export const Z_GLYPHS: Record<string, string> = {
  generebalise: 'M12 15V6M10 6h4M12 6a1.5 1.5 0 1 0 0-3 1.5 1.5 0 1 0 0 3M4 19c0-2.5 3.5-4 8-4s8 1.5 8 4M7 21l2-3M17 21l-2-3M12 21v-3',
  balisez: 'M12 21V10M9 21h6M12 10a2 2 0 1 0 0-4 2 2 0 1 0 0 4M7 3a6 6 0 0 0 0 10M17 3a6 6 0 0 1 0 10',
  impulsion: 'M6 4v8a6 6 0 0 0 12 0V4M10 4v8a2 2 0 0 0 4 0V4M6 4h4M14 4h4M4 21l3-3M20 21l-3-3',
  invistemp: `${EYE}M4 20L20 4`,
  kitinvisibilite: `${EYE}M4 20L20 4`,
  detecteurespion: EYE,
  // Mega Espion (équilibreur 01/12, the Impulsion merged into it): the eye over the magnet.
  megaespion: 'M3 8c2.5-3.5 5.5-4.5 9-4.5s6.5 1 9 4.5c-2.5 3.5-5.5 4.5-9 4.5S5.5 11.5 3 8zM12 6a2 2 0 1 0 0 4 2 2 0 1 0 0-4M7 15.5v1.5a5 5 0 0 0 10 0v-1.5M7 15.5h3M14 15.5h3',
  kitdetection: 'M12 4a8 8 0 1 0 0 16 8 8 0 1 0 0-16M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8M12 12l6-6',
  kitreparateur: WEAPON_GLYPHS.reparateur,
  kitpatte: 'M4 20l4-6 3 2 4-8 3 2 2-4M4 20h4M14 10l-2 6',
  decharge: 'M13 2L6 13h5l-2 9 8-12h-5zM3 5l2 2M21 5l-2 2M3 19l2-2M21 19l-2-2',
  gel: 'M12 2v20M3.3 7l17.4 10M3.3 17L20.7 7M9 4l3 2 3-2M9 20l3-2 3 2',
  vacarme: 'M2 8.5v3M2 10h12M14 9.5c3 0 5-2 8-4.5v10c-3-2.5-5-4.5-8-4.5M7 10V6M10 10V6M13 10V6M6 6h2M9 6h2M12 6h2M5 10v4a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-3.5',
  cone: 'M12 3L4 17M12 3l8 14M4 17a8 3 0 0 0 16 0M12 3v17',
  zproxi: 'M3 17l3 3 10-10 2-6-6 2zM17 15v6M14 18h6',
  zdist: 'M2 9h9M7 5l4 4-4 4M14 2v12M18 15v6M15 18h6',
  zrayon: 'M2 9h3M7 9h3M12 9h3M7 5l4 4-4 4M17 4l1 3 3 1-3 1-1 3-1-3-3-1 3-1zM18 15v6M15 18h6',
  zblindage: 'M12 3l7 3v6c0 5-3 8-7 9-4-1-7-4-7-9V6zM8 10h8M8 14h8',
  // The flying socles' armour (Adrien 20/12): the shield with wings.
  zblindageair: 'M12 5l5 2v5c0 4-2 6-5 7-3-1-5-3-5-7V7zM7 9L2 7l2 5M17 9l5-2-2 5M9.5 11h5',
  titane: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 8l4 2.3v4.6L12 17l-4-2.1v-4.6z',
  deploiement: 'M3 6l6 6-6 6M11 6l6 6-6 6M19 6v12',
  podsuperieur: 'M3 19h18M5 19v-4a7 7 0 0 1 14 0v4M12 2v6M9 5l3-3 3 3',
  attaqueenfaisceau: 'M3 12h14M14 4a12 12 0 0 1 0 16M14 4l4 1M14 20l4-1',
  optimisationp: 'M12 8a4 4 0 1 0 0 8 4 4 0 1 0 0-8M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M5 19l2-2M17 7l2-2',
  rquadripode: 'M7 8h10v5H7zM7 13l-3 6M17 13l3 6M10 13l-1 6M14 13l1 6',
  rhexapode: 'M7 8h10v5H7zM7 13l-3 6M17 13l3 6M10 13l-1 6M14 13l1 6M7 10H2M17 10h5',
  rcoleoptere: 'M4 15a8 7 0 0 1 16 0zM12 8v7M7 15l-2 5M17 15l2 5M12 8l-3-4M12 8l3-4',
  roctopode: 'M12 7.5c1.8 0 2.8 2 2.8 4.5S13.8 16.5 12 16.5 9.2 14.5 9.2 12 10.2 7.5 12 7.5zM13.3 9.1L15.7 7.1L13.2 1.6M14.2 10.8L18.1 9.9L20.2 6.8M14.2 13.2L18.1 14.1L20.2 17.2M13.3 14.9L15.7 16.9L13.2 22.4M10.7 9.1L8.3 7.1L10.8 1.6M9.8 10.8L5.9 9.9L3.8 6.8M9.8 13.2L5.9 14.1L3.8 17.2M10.7 14.9L8.3 16.9L10.8 22.4',
  rmastodonte: 'M2 8h20v7H2zM6 8V4h12v4M4 15v5M9 15v5M15 15v5M20 15v5',
  rbarge: 'M2 13h20l-4 6H6zM6 13V9h12v4M12 9V4M9 4h6',
  // Refuge: the drones go down into the Intelligence's dome.
  refuge: 'M3 21h18M5 21v-6a7 7 0 0 1 4-6.3M19 21v-6a7 7 0 0 0-4-6.3M12 2v13M8.5 11.5L12 15l3.5-3.5M9 21v-3h6v3',
};

/** The same strokes for every camp's commands that have no picture of their own: the Isdaris extensions (an icon only,
 * the name in the tooltip) and the abilities added with the mechanics audit. Drawn in the button's colour. */
export const GLYPHS: Record<string, string> = {
  ...Z_GLYPHS,
  ...HUMAINS_GLYPHS,
  ...ISDARIS_GLYPHS,
  ...DIEUX_GLYPHS,
  // Isdaris extensions
  miniportail: 'M8.5 19V10a5 5 0 0 1 10 0v9M6.5 19h14M3.5 8h3M3.5 12h3M3.5 16h3',
  cuvegenetique: 'M7 4h10M8 4v13a4 3 0 0 0 8 0V4M10 10.5a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 1 0 0-2.6M14 13.5a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 1 0 0-2.6',
  laboratoire: 'M9 3h6M10 3v6l-5 10a1.5 1.5 0 0 0 1.3 2h11.4a1.5 1.5 0 0 0 1.3-2l-5-10V3M7.5 15h9',
  assembleur: 'M3 14h18l-3-5H7zM7 16a2 2 0 1 0 0 4 2 2 0 1 0 0-4M17 16a2 2 0 1 0 0 4 2 2 0 1 0 0-4',
  balise: 'M12 8v12M12 11C9 7 5 7 2 9c3 1 6 2 10 5 4-3 7-4 10-5-3-2-7-2-10 2',
  totem: 'M8 3h8v6H8zM7 9h10v6H7zM8 15h8v6H8zM10.5 6h.01M13.5 6h.01M10.5 12h.01M13.5 12h.01',
  autel: 'M4 13h16M6 13v7M18 13v7M3 20h18M12 10c-2.5-2-1-4.5 0-7 1.5 2.5 2.5 5 0 7z',
  pyramide: 'M12 3L2 20h20zM12 3v17M7 12h10',
  observatoire: 'M3 19h18M5 19v-6a7 7 0 0 1 14 0v6M14.5 8.5l3.8-3.8M16.3 10.5l3.2-3.2',
  porte: 'M5 21V9a7 7 0 0 1 14 0v12M3 21h18M9 21v-8a3 3 0 0 1 6 0v8M12 2v2',
  concentrateur: 'M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18M12 7a5 5 0 1 0 0 10 5 5 0 1 0 0-10M13 9l-3 4h4l-3 4',
  relais: 'M5 20l3-3M4 10a10 10 0 0 0 10 10zM9 15l6-6M15 7a2 2 0 1 0 0 4 2 2 0 1 0 0-4M18 2a6 6 0 0 1 4 4',
  // Abilities from the mechanics audit
  gravite: 'M4 21h16M8 3v11M5 11l3 3 3-3M16 3v11M13 11l3 3 3-3',
  posermine: 'M6 17a6 4 0 0 1 12 0zM12 13V9M8.5 10.5L7 8M15.5 10.5L17 8M3 20h18',
  bouclierplasma: 'M3 6a9 2.5 0 1 0 18 0a9 2.5 0 1 0-18 0M3 6v12M21 6v12M3 18a9 2.5 0 0 0 18 0M9 17v-4l3-2.5 3 2.5v4z',
  festin: 'M7.7 14.2 L14.2 7.7 A2.3 2.3 0 1 1 17.7 6.3 A2.3 2.3 0 1 1 16.3 9.8 L9.8 16.3 A2.3 2.3 0 1 1 6.3 17.7 A2.3 2.3 0 1 1 7.7 14.2Z',
  gazeuphorisants: 'M6 15a4 4 0 0 1 1-8 5 5 0 0 1 9 1 3.5 3.5 0 0 1 1 7zM12 22v-6M9 19l3-3 3 3',
  acidedissolvant: 'M12 3c3 5 5 7 5 10a5 5 0 0 1-10 0c0-3 2-5 5-10zM9.5 13a2.5 2.5 0 0 0 2.5 2.5M5 22h14',
  explosioncuve: 'M12 2l2 6 6-2-4 5 5 4h-6l1 6-4-4-4 4 1-6H3l5-4-4-5 6 2z',
  regenerant: 'M12 21s-8-5-8-11a4 4 0 0 1 8-2 4 4 0 0 1 8 2c0 6-8 11-8 11zM12 9v6M9 12h6',
  transfertgroupe: 'M4 7h.01M4 12h.01M4 17h.01M8 9.5h.01M8 14.5h.01M11 12h10M17 8l4 4-4 4',
  lumiereardente: 'M12 2a4 4 0 1 0 0 8 4 4 0 1 0 0-8M8 12l-4 9M12 12v9M16 12l4 9',
  jetdesable: 'M2 12h6M3 8l5 2.5M3 16l5-2.5M15 9a3 3 0 1 0 0 6 3 3 0 1 0 0-6M15 5v2M15 17v2M19 12h2M11 12h1',
  // The Orbe plasma lifts off its energy field (an orb rising off the ground), and is set down again (the orb lowered onto it).
  redeploiement: 'M12 10a4 4 0 1 0 0 8 4 4 0 1 0 0-8M12 2v5M9 4l3-3 3 3M3 21h18',
  ancrer: 'M12 2a4 4 0 1 0 0 8 4 4 0 1 0 0-8M12 12v6M9 15l3 3 3-3M3 21h18',
};

/** A pictogram drawn in phosphor strokes on a 24 px box: the command's colour, so it inverts with the button. */
export function pictogram(d: string, style = ''): string {
  return `<svg class="ico-weapon"${style} viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
}

/** A Z weapon's pictogram (WEAPON_GLYPHS), the one drawing used on the weapon panel, the command card and tooltips. */
export function weaponIcon(k?: string): string {
  return pictogram(WEAPON_GLYPHS[k ?? ''] ?? '', frame(`z-${k}`));
}

/** Spells shown by a painted picture of their effect (public/icons/sort-<spell>.png, 13/12). */
/** The Humains' painted spells (the others still wear their ivory silhouette). */
const HUMAINS_SPELL_PICTURE = new Set(['peauderoc', 'napalm', 'explosiftoxique', 'regenerant', 'reanimation', 'gazeuphorisants', 'acidedissolvant', 'explosioncuve', 'festin', 'filet', 'minealchimique']);
/** The Z's LED-drawn pictures (13/12): the Laser lourd's fan of rays (point 345). */
const Z_SPELL_PICTURE = new Set(['attaqueenfaisceau']);
const SPELL_PICTURE = new Set(['foudre', 'pluiedefeu', 'tempetezeus', 'tempete', 'nuee', 'courroux', 'lumiereardente', 'jetdesable', 'amonra', 'cridegueurre', 'resurrection', 'rayonmort', 'voyage', 'soumission', 'voile', 'transfusion', 'teleportgaia', 'retourasgaard', 'chouette', 'dissipation', 'autosoin', 'camouflagewalkyrie',
  // The Élémentaire's four forms: a bust of the elemental it turns into, after its game model (point 338, the user 14/12: « C, sans brassard »).
  'formefeu', 'formeeau', 'formeterre', 'formeair']);
/** Abilities whose button shows the unit they call or turn into (the Avatar of Jörmungand, the Giant Drake) instead of a pictogram. */
const UNIT_OF_ABILITY: Record<string, string> = { jormungand: 'jormungandr', mutationdrake: 'drakegeant', posedrone: 'droneprotecteur' };

/** Humains abilities drawn as files (icons/cmd/humains) though their pictogram is not in HUMAINS_GLYPHS. */
const DRAWN_MORE = new Set(['refuge']);

/** What a command's picture is drawn from (the command card's Button, or a type alone). */
export interface Pictured { icon?: string; weapon?: string; cmd?: string; ability?: string; type?: string }

/** A command's picture: what it makes, its weapon, its order's pictogram (the side's) or its research's. */
export function commandPicture(faction: string, b: Pictured): string {
  const key = (b.ability ?? b.type ?? '').replace(/\d+$/, '');
  const glyph = GLYPHS[key];
  if (!b.icon && !b.weapon && !b.cmd && HUMAINS_SPELL_PICTURE.has(key) && faction === 'humains') return img(`sort-${key}`, '');
  // The Humains' abstract pictures are drawn files (ivory silhouettes, 12/12), one per ability, upgrade or order.
  if (!b.icon && !b.weapon && !b.cmd && (key in HUMAINS_GLYPHS || DRAWN_MORE.has(key)) && faction === 'humains') return `<img class="ico-cmd" src="${import.meta.env.BASE_URL}icons/cmd/humains/${key}.svg" alt="">`;
  if (!b.icon && !b.weapon && !b.cmd && SPELL_PICTURE.has(key) && faction === 'dieux') return img(`sort-${key}`, '');
  if (!b.icon && !b.weapon && !b.cmd && Z_SPELL_PICTURE.has(key) && faction === 'z') return img(`sort-${key}`, '');
  if (!b.icon && !b.weapon && !b.cmd && UNIT_OF_ABILITY[key]) return img(UNIT_OF_ABILITY[key], '');
  return b.icon ? img(b.icon, '') : b.weapon ? weaponIcon(b.weapon) : b.cmd ? `<img class="ico-cmd" src="${import.meta.env.BASE_URL}icons/cmd/${faction}/${b.cmd}.svg" alt="">` : glyph ? pictogram(glyph, faction === 'z' ? frame(`z-${key}`) : '') : '';
}

/** A thing in a production queue: a unit's or building's icon, a research's or extension's command picture (the same as
 * its button; backlog 431: the Portail's extensions had no file and were left blank in the queue). */
export function queuePicture(faction: string, t: string, alt: string): string {
  if (DEFS[t]?.kind !== 'upgrade') return img(t, alt);
  // A Z weapon's research shows that weapon's pictogram, as its button (hud-card's research list).
  const line = (DEFS[t] as UpgradeDef).line;
  const weapon = Object.keys(WEAPONS).find((k) => WEAPONS[k].research === line || WEAPONS[k].research === t);
  return commandPicture(faction, { type: t, weapon }) || img(t, alt);
}
