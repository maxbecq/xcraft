import type { Command } from '../sim/world';

/**
 * A match against the AIs taken up again where it was, after the browser loaded its page again by itself. On an iPhone,
 * the screenshot's editor or a download's sheet coming over the game can make iOS end the tab for want of memory; Safari
 * then loads the same address again, and the match started over (the user 11/12: « Partie qui redémarre sur iPhone
 * lorsque je fais une impression d'écran ou après avoir exporté le replay »).
 *
 * The simulation and the AIs are deterministic: the page keeps, every few seconds, our own orders by tick and the AIs'
 * seed; loaded again, the match is played on from its start to that tick, our orders given back at their ticks, the AIs
 * thinking as they did. Nothing of the simulation changes.
 */
export interface Resume {
  /** The page's address (its query): the match's options. */
  at: string;
  version: string;
  rules: number;
  seed: number;
  tick: number;
  /** Our orders, by tick (the AIs' are thought again). */
  mine: [number, Command[]][];
  /** The world's fingerprint at `tick`: told apart if the match played again does not come out the same. UNCHECKED
   * for the save every few seconds in play (see UNCHECKED); a hidden page's is checked. */
  fp: number;
  cam: [number, number];
  saved: number;
}

/**
 * A save's `fp` when the print was not taken: the one every 3 s in play. Taking it walks the whole world, 13 to 15 ms of a
 * frame with 1,000 things on the map (the simulation at 8, 20/12): a hitch every 3 s late in a game. A print is never
 * negative (fingerprint's last step), so this is never one. The save of a page being hidden (the screenshot's editor, a
 * download's sheet: what iOS ends the tab behind) takes it, at no cost to a frame.
 */
export const UNCHECKED = -1;

/** Whether the match played again came out as kept: at its tick, and with its print where it was taken. */
export function sameAsKept(r: Resume, tick: number, print: () => number): boolean {
  return tick === r.tick && (r.fp === UNCHECKED || print() === r.fp);
}

const KEY = 'xcraft.reprise';
/** Older than this, a match kept is not taken up again. */
export const RESUME_MAX_AGE_MS = 2 * 3600_000;

export function keepResume(r: Resume): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(r));
  } catch {
    // storage full or blocked: the match just cannot be taken up again
  }
}

export function dropResume(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // storage blocked
  }
}

/**
 * The match to take up again on this page, or null: only a page loaded again (`navigation` 'reload', which is how
 * Safari brings a tab back after ending it, or 'back_forward'), at the same address, version and rules, kept recently. A
 * match launched from the menu is a new navigation, never taken for an old one with the same options.
 */
export function takeResume(raw: string | null, at: string, version: string, rules: number, navigation: string, now = Date.now()): Resume | null {
  if (!raw || (navigation !== 'reload' && navigation !== 'back_forward')) return null;
  try {
    const r = JSON.parse(raw) as Resume;
    if (r.at !== at || r.version !== version || r.rules !== rules || !(now - r.saved < RESUME_MAX_AGE_MS) || !Number.isSafeInteger(r.tick) || r.tick <= 0 || !Array.isArray(r.mine)) return null;
    return r;
  } catch {
    return null;
  }
}

/** What `takeResume` reads: the kept match and how this page was loaded. */
export function readResume(at: string, version: string, rules: number): Resume | null {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {
    return null;
  }
  return takeResume(raw, at, version, rules, navigation());
}

/** How this page was loaded: 'navigate', 'reload', 'back_forward'… */
export const navigation = (): string => (performance.getEntriesByType?.('navigation')[0] as PerformanceNavigationTiming | undefined)?.type ?? '';
