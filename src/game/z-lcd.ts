/**
 * « Interface Z : écran LCD » (the maquette v2 the user validated on 22/12, an option: « les deux interfaces nouvelles
 * Isdaris et Z doivent rester des options que je peux enclencher dans le menu »): the Machines' interface as one green
 * LCD screen (hud-z-lcd.css, under `:root.zlcd`, computers only). Off by default, the interface then exactly as before.
 * Kept on this computer; switched at once, in a match too, from the Options' « Interfaces nouvelles » (title screen and pause menu).
 */

const KEY = 'xcraft.zlcd';

function kept(): boolean {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false; // no storage (private browsing, tests): the option off
  }
}

let on = kept();
const apply = () => {
  if (typeof document !== 'undefined') document.documentElement.classList.toggle('zlcd', on);
};
apply();

/** The option's box in its fieldset, « Interfaces nouvelles » (computers: the touch interface keeps its own look). */
export const zLcdFields = () =>
  `<fieldset class="options"><legend>Interfaces nouvelles</legend><label><input type="checkbox" data-k="zlcd"${on ? ' checked' : ''}> Interface Z : écran LCD (vert phosphore, bandeaux inversés, halo)</label></fieldset>`;

/** The box changed: applied and kept. False for any other field. */
export function zLcdChange(field: HTMLInputElement | HTMLSelectElement): boolean {
  if (field.dataset.k !== 'zlcd') return false;
  on = (field as HTMLInputElement).checked;
  try {
    localStorage.setItem(KEY, on ? '1' : '0');
  } catch {
    // not kept, still applied
  }
  apply();
  return true;
}
