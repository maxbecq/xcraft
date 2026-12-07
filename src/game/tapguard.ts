/** The end banner, the analysis, the pause menu and the network banner: screens whose buttons leave or relaunch the game. */
export const GUARDED = '.hud-banner, .recap, .pause, .net-banner';

/**
 * A pointer's click that lands on another button than the one pressed, in a guarded screen: the page moved under the
 * finger between the press and the click (fullscreen coming back or lost, a download's bar, a rotation). On a phone the
 * click then pressed the button that slid under the finger: « Enregistrer le replay » for « Terminer la partie »,
 * « Rejouer » for « Revenir au menu principal » (the user, 2026-12-07). Such a click does nothing.
 */
export function strayTap(pressed: Element | null, clicked: Element | null): boolean {
  const button = clicked?.closest?.('button, [data-p]');
  if (!button?.closest(GUARDED)) return false;
  return pressed?.closest?.('button, [data-p]') !== button;
}

/** Installs the guard: captured on the window, before the page's own click handlers. */
export function guardTaps(): void {
  let pressed: Element | null = null;
  window.addEventListener('pointerdown', (e) => (pressed = e.target as Element), true);
  window.addEventListener('click', (e) => {
    // A pointer's own click only: a key's (detail 0) and the game's own `button.click()` (untrusted) go through.
    if (!e.isTrusted || e.detail === 0 || !strayTap(pressed, e.target as Element)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
  }, true);
}
