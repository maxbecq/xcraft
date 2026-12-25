/**
 * Building sites modelled state by state, their scaffolding in the model (the user 25/12: « ne surtout pas les faire en
 * gonflement. Mais prévoir deux images intermédiaires de la construction avec les échafaudages intégrés »): for each
 * type, the share of the work at which each of its states ends (one or two of them), the finished building after the
 * last. State k is public/models/<type>-etat<k>-meshy.glb, in the finished model's own frame. A type not listed here
 * keeps the common scaffolding (sites.ts buildingSite).
 */
export const SITE_STATES: Record<string, readonly number[]> = { caserne: [0.45, 1] };

/** The models of a type's states, in order; none for a type without. */
export const siteModels = (type: string): string[] => (SITE_STATES[type] ?? []).map((_, i) => `${type}-etat${i + 1}`);

/** The type each state's model belongs to. */
export const SITE_OF: Record<string, string> = Object.fromEntries(Object.keys(SITE_STATES).flatMap((t) => siteModels(t).map((m) => [m, t])));

/** Which state shows at `p` of the work (0 to 1): its place in the list, or their number once the building is finished. */
export function siteState(type: string, p: number): number {
  const ends = SITE_STATES[type] ?? [];
  const i = p < 1 ? ends.findIndex((end) => p < end) : -1;
  return i < 0 ? ends.length : i;
}
