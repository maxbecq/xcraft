import { unplayableAt } from '../mapplay';
import type { MapFile } from '../maps';

/**
 * Quiet time after the last change before the check starts. Longer than the gap between two clicks of one series of
 * edits (minerals one by one, a few strokes of relief), so it does not freeze the page between them; short enough to
 * come by itself. The page stops while a player count is checked: up to 1.5 s each on the largest maps.
 */
export const CHECK_QUIET_MS = 1000;

/**
 * The editor's playability check, run from its frame loop: it starts once the file has not changed for
 * CHECK_QUIET_MS, then checks one player count a frame. A change drops a check under way, so a verdict is only ever
 * shown for the file as it is; meanwhile the verdict is null (« Vérification… »).
 * `read` gives the file as the game would import it (MapFile), or why the game refuses it.
 */
export function playChecker(
  read: () => MapFile | string,
  show: (v: null | true | string) => void,
  step: (def: MapFile, players: number) => string | null = unplayableAt,
): (now: number, version: number, idle: boolean, canStart: boolean) => void {
  /** The version the verdict shown is for (-1: none); the last version seen, and when it changed. */
  let checked = -1;
  let seen = -1;
  let editedAt = 0;
  let shown: null | true | string = null;
  let run: { version: number; def: MapFile; players: number } | null = null;
  const verdict = (of: number, v: null | true | string) => {
    checked = of;
    if (v !== shown) show((shown = v));
  };
  return (now, version, idle, canStart) => {
    if (version !== seen) {
      seen = version;
      editedAt = now;
      run = null;
      verdict(-1, null);
    }
    if (!idle) return;
    if (run) {
      const r = run;
      const why = step(r.def, r.players);
      if (why || ++r.players > Math.max(...r.def.players)) {
        run = null;
        verdict(r.version, why ?? true);
      }
    } else if (version !== checked && canStart && now - editedAt > CHECK_QUIET_MS) {
      try {
        const c = read();
        if (typeof c === 'string') verdict(version, c);
        else if (Math.max(...c.players) < 2) verdict(version, true);
        else run = { version, def: c, players: 2 };
      } catch (e) {
        verdict(version, (e as Error).message);
      }
    }
  };
}
