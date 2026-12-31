/**
 * Accessibility settings for this computer (Options, title screen and pause menu): the interface's size and the
 * colour palette for colour-blind players (the ergonomics study of 2026-11-29, §3.10, proposal 10). Both take effect
 * at once, no reload: the size through the CSS variable `--ui-scale` (style.css zooms the HUD's panels by it), the
 * palette by changing the colours below in place and telling the renderers (onPalette).
 */

export type PaletteId = 'standard' | 'deuteranopie' | 'protanopie' | 'tritanopie';
/** Colours by role: our own, an enemy's, an ally's, a neutral's (hover lens, selection rings), and the health bars
 * from full to low. */
export type Palette = { name: string; team: number[]; own: number; enemy: number; ally: number; neutral: number; hp: [number, number, number] };

/** Eight team colours each, one a seat (a 4 v 4); seats 7 and 8 chosen by the user on 2026-12-06 (pairs recommended on
 * xcraft-revues/interface/couleurs-joueurs-7-8: standard B, red-green A, blue-yellow A).
 * Red-green (deuteranopia and protanopia, one palette tested for both): blue, red, yellow, teal, violet, orange; we go blue, an ally
 * white, the health bar blue → yellow → red. Blue-yellow (tritanopia): blue, red, cyan, yellow, pink, violet; we go cyan, an ally
 * violet, the bar cyan → white → red. Each kept at least 20 ΔE (CIELAB) apart once seen through the deficiency
 * (Machado 2009, full severity), and 30 for normal sight: access.test.ts. */
const RED_GREEN: Omit<Palette, 'name'> = { team: [0x2f7fe0, 0xe03a2f, 0xf0e442, 0x1fb5a8, 0x9000f0, 0xffa860, 0xf4c4f4, 0x9464a0], own: 0x3fa9ff, enemy: 0xff4a3a, ally: 0xf2f2f2, neutral: 0xffe27a, hp: [0x3fa9ff, 0xf0e442, 0xe03a2f] };
export const PALETTES: Record<PaletteId, Palette> = {
  standard: { name: 'Standard', team: [0x3a7bd5, 0xc8402f, 0x38b04c, 0x9a52d8, 0xf0b428, 0x2cc8d2, 0xf43488, 0xa06404], own: 0x4dff6a, enemy: 0xff4a3a, ally: 0x5ad8ff, neutral: 0xffe27a, hp: [0x5fd35f, 0xe0c04f, 0xe0503f] },
  deuteranopie: { name: 'Deutéranopie (rouge-vert)', ...RED_GREEN },
  protanopie: { name: 'Protanopie (rouge-vert)', ...RED_GREEN },
  tritanopie: { name: 'Tritanopie (bleu-jaune)', team: [0x3a5ad5, 0xe03a2f, 0x30e0f0, 0xf0e442, 0xf07cbc, 0x9a28f0, 0xacd088, 0x40a04c], own: 0x30e0f0, enemy: 0xff4a3a, ally: 0xb070ff, neutral: 0xffe27a, hp: [0x30e0f0, 0xf2f2f2, 0xff4a3a] },
};

/** The interface's size, as a fraction (Options' slider). Touch screens start larger: some texts there were 9 px. */
export const UI_RANGE = [0.8, 1.5] as const;
const TOUCH = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
const UI_DEFAULT = TOUCH ? 1.25 : 1;

const KEY = 'xcraft.access';
const kept = (() => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    // A stored null, number or array must not stop the game before its menu.
    return (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as { scale?: unknown; palette?: unknown; shapes?: unknown };
  } catch {
    return {};
  }
})();
/** The largest size a window `width` px wide takes on a computer: 100 % up to 1280 px, 112 % at 1440, 150 % from 1920.
 * Touch screens have no such limit. */
export const uiCap = (width: number, touch = TOUCH) => (touch ? UI_RANGE[1] : Math.min(UI_RANGE[1], Math.max(1, Math.floor((width * 100) / 1280) / 100)));
const clampScale = (v: number) => Math.min(UI_RANGE[1], Math.max(UI_RANGE[0], v));
export const ACCESS = {
  scale: typeof kept.scale === 'number' && Number.isFinite(kept.scale) ? clampScale(kept.scale) : UI_DEFAULT,
  palette: (typeof kept.palette === 'string' && Object.hasOwn(PALETTES, kept.palette) ? kept.palette : 'standard') as PaletteId,
  /** Minimap marks shaped by side and kind (minimap.ts shapes), not by colour alone: on unless unticked. */
  shapes: kept.shapes !== false,
};
function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(ACCESS));
  } catch {
    // private browsing: for this page only
  }
}

/** Player colours by seat, changed in place with the palette (render/models.ts re-exports it as TEAM_COLORS). */
export const TEAM_COLORS = [...PALETTES[ACCESS.palette].team];
/** The palette in use. */
export const palette = () => PALETTES[ACCESS.palette];
export const css = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
/** The role colour of an owner seen by `player` (`hostile` as World.hostile): hover lens, rings. */
export function roleOf(owner: number, player: number, hostile: (a: number, b: number) => boolean): 'own' | 'enemy' | 'ally' | 'neutral' {
  return owner === player ? 'own' : owner < 0 ? 'neutral' : hostile(owner, player) ? 'enemy' : 'ally';
}

/** An order's colour (queued legs, ground marks): to go and to fight take our own and the enemy's colour once a
 * colour-blind palette is chosen (green and red merge for most); `usual` otherwise, and for every other kind. */
export function orderColor(kind: string, usual: number): number {
  if (ACCESS.palette === 'standard') return usual;
  return kind === 'move' ? palette().own : kind === 'attack' ? palette().enemy : usual;
}

const listeners: (() => void)[] = [];
/** `f` called after each change of palette (materials made once, at load, recoloured in place). */
export function onPalette(f: () => void): void {
  listeners.push(f);
}
export function setPalette(id: PaletteId): void {
  if (!Object.hasOwn(PALETTES, id)) return;
  ACCESS.palette = id;
  TEAM_COLORS.splice(0, TEAM_COLORS.length, ...PALETTES[id].team);
  save();
  for (const f of listeners) f();
}

/** The interface's size now (1 = as designed): the one chosen, held to what the window takes. Elements placed in screen
 * pixels inside a zoomed panel divide by it. */
export const uiScale = (chosen = ACCESS.scale) => (typeof window === 'undefined' ? chosen : Math.min(chosen, uiCap(window.innerWidth)));
/** The slider's figure: the size chosen (or the one its handle is on), and the one shown when the window holds it lower. */
const scaleText = (at = ACCESS.scale) => {
  const [chosen, shown] = [at, uiScale(at)].map((v) => `${Math.round(v * 100)} %`);
  return shown === chosen ? chosen : `${chosen} (limitée à ${shown} par la largeur de la fenêtre)`;
};
/** The widths a layout changes at, told on the body as `w1800`, `w1700` and `w1400`: the room left at most that wide. Media queries
 * measure the window alone: a panel enlarged in it kept the layout of a wide one, and ran off its glass. */
export const ROOMS = [1800, 1700, 1400] as const;
/** The room the interface has, in its own pixels: the window's width undone by the size shown. */
export const uiRoom = () => window.innerWidth / uiScale();
function applyScale(): void {
  if (typeof document === 'undefined') return;
  document.documentElement.style.setProperty('--ui-scale', String(uiScale()));
  if (typeof window !== 'undefined') for (const w of ROOMS) document.body?.classList.toggle(`w${w}`, uiRoom() <= w);
}
/** The size changed, by the slider or by the window: applied, and told beside the slider. */
function scaleChanged(): void {
  applyScale();
  if (typeof document === 'undefined') return;
  for (const out of document.querySelectorAll('[data-k="uiscale"] + output')) out.textContent = scaleText();
}
export function setScale(v: number): void {
  if (!Number.isFinite(v)) return;
  ACCESS.scale = clampScale(v);
  save();
  scaleChanged();
}
applyScale();
// The choice is kept as it is: a wider window gives it back.
if (typeof window !== 'undefined' && !TOUCH) window.addEventListener('resize', scaleChanged);
/** An arrow key held on the size's slider: each repeat is a `change` of its own (a press of the pointer ends it, a key let go unseen). */
let keyHeld = false;
/** The slider let go (the mouse or the finger lifted, the key up, the focus gone elsewhere): the size taken now, not while it slides. */
export function scaleReleased(e: Event): void {
  const field = e.target as HTMLInputElement | null;
  if (field?.dataset?.k !== 'uiscale') return;
  keyHeld = e.type === 'keydown' || (e.type === 'change' && keyHeld);
  if (!keyHeld && Number(field.value) !== ACCESS.scale) setScale(Number(field.value));
}
if (typeof window !== 'undefined') for (const type of ['pointerdown', 'keydown', 'keyup', 'change', 'focusout']) window.addEventListener(type, scaleReleased, true); // captured: the pause menu keeps its keys to itself

/** Options' fields (title screen and pause menu, touch screens too). */
export function accessFields(): string {
  return `<fieldset class="options"><legend>Accessibilité</legend>
      <label>Taille de l’interface <input type="range" data-k="uiscale" min="${UI_RANGE[0]}" max="${UI_RANGE[1]}" step="0.05" value="${ACCESS.scale}"><output>${scaleText()}</output></label>
      <label>Couleurs <select data-k="palette">${Object.entries(PALETTES)
        .map(([id, p]) => `<option value="${id}"${id === ACCESS.palette ? ' selected' : ''}>${p.name}</option>`)
        .join('')}</select></label>
      <label><input type="checkbox" data-k="shapes"${ACCESS.shapes ? ' checked' : ''}> Formes sur la minicarte : carré à vous, rond allié, losange ennemi ; bâtiments plus gros et cerclés de noir</label>
    </fieldset>`;
}
/** One of accessFields' fields changed: applied and kept (the size once let go: scaleReleased). False for any other field. */
export function accessChange(field: HTMLInputElement | HTMLSelectElement): boolean {
  if (field.dataset.k === 'uiscale') {
    // The figure alone follows the handle: the size changing under the finger moved the slider away from it (739).
    const out = field.nextElementSibling;
    if (out) out.textContent = scaleText(Number(field.value));
    return true;
  }
  if (field.dataset.k === 'shapes') {
    ACCESS.shapes = (field as HTMLInputElement).checked;
    save();
    return true;
  }
  if (field.dataset.k === 'palette') {
    setPalette(field.value as PaletteId);
    return true;
  }
  return false;
}
