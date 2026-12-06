/**
 * A Dieux unit coming in from another world (backlog 196, 05/12): its god's death run backwards (render/units.ts
 * toLight), its body only: it forms from its chest out to its edges, white-gold, the front ragged and glowing; the
 * gold fades last. No light thrown round it (the user, 06/12: no balls of light flying about, render/effects.ts godFall
 * is the death's alone). Render only: the unit is in the game, and can be hit, from its first tick.
 */

/** Before anything of the body: none now (it was the spark's time, gone with it, the user 06/12). */
export const WARP_SPARK_S = 0;
/** The body forming from its chest out (the death's dissolve, GOD_GONE_S - GOD_GOLD_S). */
export const WARP_FORM_S = 0.78;
/** Then its gold fading back to its own colours (the death's GOD_GOLD_S). */
export const WARP_GOLD_S = 0.22;
/** The whole arrival. */
export const WARP_S = WARP_SPARK_S + WARP_FORM_S + WARP_GOLD_S;
/** Past its reach, as the cut's front is ragged (up to 0.3 further): nothing is left out when it is whole. */
const RAGGED = 0.35;

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));

/** How far from its chest (world) its body is drawn at `age` (s), reaching `reach`: nothing at first, then quick and slower as it reaches its edges (the death's dissolve backwards). */
export function warpEdge(age: number, reach: number): number {
  const back = 1 - clamp01((age - WARP_SPARK_S) / WARP_FORM_S);
  return (reach + RAGGED) * (1 - back * back) - 0.3 * back;
}

/** How golden it is at `age` (s): all gold while it forms, then back to its colours. */
export function warpGold(age: number): number {
  return 1 - clamp01((age - WARP_SPARK_S - WARP_FORM_S) / WARP_GOLD_S);
}
