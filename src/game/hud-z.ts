/**
 * The Machines' retro console (maquette v5, the user's choice of 2026-11-30): a locked build line says what it lacks in
 * one amber word, its tooltip « Manque : … ». The look is in hud-z.css. Since 2026-11-30 (after testing 0.9.204) the
 * classic gameplay keeps the usual command card for them; the tech tree is the experimental gameplay's only.
 */
import { zConsole } from './hud-panel';

export { zConsole };

/**
 * A reason in one amber word or two, for a locked line (« Requiert : Intelligence suprême » → « ✕ SUPRÊME »): each
 * missing thing by the last word of its name, cut short when there are several, its letter with « Centre » before (« CENTRE T »).
 */
export function lockWord(reason: string): string {
  const req = reason.match(/^Requiert : (.*)$/);
  if (!req) return `✕ ${reason.replace(/\.$/, '').toUpperCase()}`;
  const words = req[1].split(', ').map((n) => (n.match(/\S+ \S$/)?.[0] ?? n.split(/[\s']/).pop() ?? n).toUpperCase());
  // Cut after a consonant: « SUPR. », « OPTIM. » (the maquette's).
  const cut = (w: string) => (words.length > 1 && w.length > 6 && !w.includes(' ') ? `${w.slice(0, 5).replace(/[AEIOUYÉÈÊÀÂÎÔÛ]$/, '')}.` : w);
  return `✕ ${words.map(cut).join('+')}`;
}

/** A tooltip's « Requiert : … » as the console says it. */
export const lacking = (reason: string) => reason.replace(/^Requiert : /, 'Manque : ');
