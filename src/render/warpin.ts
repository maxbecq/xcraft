/**
 * A Dieux unit coming in from another world (backlog 196, 05/12): its god's death run backwards (render/units.ts
 * toLight, render/effects.ts godFall). A flick of light, a spark that swells, then the light bursts out of its chest
 * while its body forms from there out to its edges, white-gold, the front ragged and glowing; the gold fades last.
 * Render only: the unit is in the game, and can be hit, from its first tick.
 */

/** The spark hanging, swelling, before anything of the body (the death's GOD_SPARK_S). */
export const WARP_SPARK_S = 0.28;
/** The body forming from its chest out (the death's dissolve, GOD_GONE_S - GOD_GOLD_S). */
export const WARP_FORM_S = 0.78;
/** Then its gold fading back to its own colours (the death's GOD_GOLD_S). */
export const WARP_GOLD_S = 0.22;
/** The whole arrival. */
export const WARP_S = WARP_SPARK_S + WARP_FORM_S + WARP_GOLD_S;
/** The light bursting out of its chest (the death's GOD_GATHER_S): from the spark's end, past the body's. */
export const WARP_BURST_S = 1.0;
/** Past its reach, as the cut's front is ragged (up to 0.3 further): nothing is left out when it is whole. */
const RAGGED = 0.35;

const clamp01 = (x: number): number => Math.max(0, Math.min(1, x));

/** How far from its chest (world) its body is drawn at `age` (s), reaching `reach`: nothing until the spark is out, then
 * quick at first and slower as it reaches its edges (the death's dissolve backwards). */
export function warpEdge(age: number, reach: number): number {
  const back = 1 - clamp01((age - WARP_SPARK_S) / WARP_FORM_S);
  return (reach + RAGGED) * (1 - back * back) - 0.3 * back;
}

/** How golden it is at `age` (s): all gold while it forms, then back to its colours. */
export function warpGold(age: number): number {
  return 1 - clamp01((age - WARP_SPARK_S - WARP_FORM_S) / WARP_GOLD_S);
}
