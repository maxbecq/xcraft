/** The touch interface's sums (DECISIONS.md), apart from the page so they can be tested: where the command bubble goes,
 * and which producer a unit tapped in the production list goes to. */

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * The command bubble (`w` × `h`) over a building whose model's top is at (`x`, `y`) on the screen: always above it,
 * `gap` px over the top, its point towards it (never under: the thumb that touched it would hide it). Centred on the
 * building, then kept between what stands at its left and at its right at that height (the info panel or the edge,
 * the quick actions). `glide`: how far the view must slide down for it to fit under `top` (0 when it fits).
 */
export function bubbleSpot(x: number, y: number, w: number, h: number, screen: { width: number; top: number; edge: number }, keepOut: Rect[], gap = 16): { x: number; y: number; glide: number } {
  const bottom = y - gap;
  const glide = Math.max(0, Math.ceil(screen.top + h - bottom));
  const band = { top: bottom + glide - h, bottom: bottom + glide };
  let lo = screen.edge;
  let hi = screen.width - screen.edge;
  for (const r of keepOut) {
    if (r.bottom <= band.top || r.top >= band.bottom) continue; // above or below the bubble: in nobody's way
    if (r.right - r.left > screen.width / 2) continue; // a bar across the bottom (the sheet upright) is no side
    if ((r.left + r.right) / 2 < screen.width / 2) lo = Math.max(lo, r.right + 4);
    else hi = Math.min(hi, r.left - 4);
  }
  // Too narrow between them: the whole screen's width rather than off it.
  if (hi - lo < w) (lo = screen.edge), (hi = screen.width - screen.edge);
  const cx = Math.max(lo + w / 2, Math.min(hi - w / 2, x));
  return { x: Math.round(cx), y: Math.round(bottom + glide), glide };
}

export interface Producer {
  id: number;
  queue: string[];
  trainLeft: number;
}

/** Queue length at which a producer takes no more (the simulation's, World 'train'). */
export const QUEUE_MAX = 5;

/**
 * The producer a `train` order sent to all of `es` goes to, as the simulation picks it (commands.ts 'train'): the
 * shortest queue, then the one whose current item ends first, then the lowest id; full ones and those that `cannot`
 * are skipped. Undefined when none takes it.
 */
export function leastBusy<P extends Producer>(es: P[], cannot: (e: P) => boolean = () => false): P | undefined {
  return [...es].sort((a, b) => a.queue.length - b.queue.length || a.trainLeft - b.trainLeft || a.id - b.id).find((e) => e.queue.length < QUEUE_MAX && !cannot(e));
}

/** What the toast says once a unit is queued from the list: which of the producers took it (numbered by id). */
export function queuedText(unit: string, building: string, es: Producer[], to: Producer): string {
  if (es.length < 2) return `${unit} mis en file : ${building}`;
  const n = [...es].sort((a, b) => a.id - b.id).findIndex((e) => e.id === to.id) + 1;
  return `${unit} mis en file : ${building} ${n} (le moins occupé)`;
}
