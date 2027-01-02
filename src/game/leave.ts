/** The page being left. `leaving`: by the game itself (Quitter, Rejouer, a network banner): no « leave the match? »
 * question then. `resumes`: left only to be loaded again on the same match, kept to be taken up (resume.ts). `release`:
 * gives the scene back to the graphics chip (main.ts sets it once it has one). */
export const page = { leaving: false, resumes: false, release: (): void => {} };

/**
 * Every way the game itself goes to another page or loads this one again: the scene is given back before the browser is
 * asked, not only as it drops the page (main.ts, pagehide). On an iPhone the next page could be handed a graphics
 * context already lost (Max, 02/01: the error screen on turning the other art direction off).
 */
export function leave(go: () => void): void {
  page.leaving = true;
  page.release();
  go();
}
