/**
 * On trial (backlog 726, the user 30/12): another art direction, « dessin animé plus réaliste » (render/da.ts).
 * Behind `localStorage['xcraft.essai.da'] = '1'`, or `?da=1` for one page (`?da=0`: off); without it nothing of it runs.
 */
export const DA: boolean = (() => {
  try {
    const asked = new URLSearchParams(location.search).get('da');
    return asked === '1' || (asked !== '0' && localStorage.getItem('xcraft.essai.da') === '1');
  } catch {
    return false; // no page (tests, workers)
  }
})();
/**
 * An address the game writes for itself (a game begun, the way back to the menu, a replay) keeps the page's own `da=1` or
 * `da=0`: the trial was lost as the game began (the user, 30/12: « Cartes présentes mais rendu inchangé »). Without it
 * in the page's address, the search comes back as given; nothing is kept in the browser.
 */
export function keepDa(search: string, from?: string): string {
  let asked: string | null = null;
  try {
    asked = new URLSearchParams(from ?? location.search).get('da');
  } catch {
    // no page (tests, workers)
  }
  return asked === '1' || asked === '0' ? `${search}&da=${asked}` : search;
}
/** The trial's own maps (a desert late in the afternoon, a volcano by night), shown in the menu only with it. */
export const DA_MAPS = ['essai-crepuscule', 'essai-nuit'];
