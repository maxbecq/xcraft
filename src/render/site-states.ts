/**
 * Building sites modelled state by state (the user 25/12: « ne surtout pas les faire en gonflement. Mais prévoir deux
 * images intermédiaires de la construction avec les échafaudages intégrés »): for each type, the share of the work at
 * which each of its states ends, the finished building after the last. As many states as it needs: one for a small
 * building, three for the Caserne, the Forge and the Métallurgie (the user 26/12: « une étape intermédiaire de plus »).
 * State k is public/models/<type>-etat<k>-meshy.glb, in the finished model's own frame. A type not listed here keeps the
 * common scaffolding (sites.ts buildingSite).
 */
export const SITE_STATES: Record<string, readonly number[]> = {
  caserne: [0.33, 0.66, 1], forge: [0.33, 0.66, 1], metallurgie: [0.33, 0.66, 1],
  grenier: [1], fortin: [1], tour: [1], marche: [1], alchimisterie: [1], conseil: [1], mine: [1], creaturium: [1],
};

/** Types whose scaffolding is a model of its own, going up piece by piece (scaffold.ts): their states are bare walls. */
export const SCAFFOLDED = new Set(Object.keys(SITE_STATES));
/** Those whose hoist is gone as the building is finished: it stands where the roof is, or, the
 * Métallurgie's, would double the finished building's own crane. */
export const HOIST_FIRST = new Set(['forge', 'metallurgie', 'fortin', 'tour', 'alchimisterie', 'conseil', 'grandconseil', 'silo', 'grandealchimisterie']);
/** How many pieces of its scaffolding stand on the ground: the rest, on the former building's roof, is gone with that roof. */
export const GROUNDED: Record<string, number> = { silo: 68 };
/** Evolutions whose building starts and ends on the same walls: the scaffolding of the one it starts from serves again.
 * (Not the Grand Conseil's nor the Silo's: the first building's, and more storeys round the great dome or the tower, the user 27/12: « la construction de
 * son dôme se fait sans échafaudages ».) */
const SAME_WALLS: Record<string, string> = { casernevolante: 'caserne' };
/** The type whose scaffolding goes up for `type`. */
export const scaffoldOf = (type: string): string => SAME_WALLS[type] ?? type;
export const scaffoldModel = (type: string): string => `${scaffoldOf(type)}-echafaudage`;

/** The models of a type's states, in order; none for a type without. */
export const siteModels = (type: string): string[] => (SITE_STATES[type] ?? []).map((_, i) => `${type}-etat${i + 1}`);

/** Evolutions with a scaffolding model of their own, going up round the building they start from, which stands until the
 * evolved one takes its place (the user 26/12: « Pour une évolution de bâtiment, il ne faut pas que le bâtiment soit
 * repris de zéro. On peut garder la logique des échafaudages. »): no walls of theirs. */
export const EVOLVED = new Set(['grandealchimisterie', 'casernevolante', 'grandconseil', 'silo']);
/** What such an evolution adds round the standing building from the middle of the work on: the evolved one's own parts,
 * half built (the user 26/12: « On peut ajouter une image intermédiaire entre les deux états du bâtiment avec les cuves
 * en construction par exemple »). */
export const EVOLVED_PARTS: Record<string, string> = { grandealchimisterie: 'grandealchimisterie-cuves', silo: 'silo-tour' };
/** The same out of the evolved building's own model, these of its nodes alone: the propellers' masts and rings, not their
 * blades yet; the great dome's gold ribs, not its glass yet, and its tower's foot. */
export const OWN_PARTS: Record<string, RegExp> = { casernevolante: /^z(mast|duct)_\d+$/, grandconseil: /^(nervures|tour_bas)$/ };
/** Its hoist moved [x, z, up] (tiles) from where it stands on that building's own site: the Caserne's wheel cut through the
 * orb on its finished roof, there from the start of an evolution (its load still leaves from the ground). */
export const HOIST_AT: Record<string, [number, number, number]> = { casernevolante: [0.6, 0.08, 0] };
export const HOIST_NODES = ['roue', 'treuil', 'charge', 'corde', 'charge_haut'];
/** From there on its scaffolding is whole too, and stands till the evolved building is there (the user 27/12: « Je suis gêné
 * par le fait que les échafaudages disparaissent avant la fin de la construction »). */
export const PARTS_FROM = 0.5;

/** All a type's site is drawn with. */
export const siteFiles = (type: string): string[] => [...siteModels(type), ...(SCAFFOLDED.has(type) || EVOLVED.has(type) ? [scaffoldModel(type)] : []), ...(EVOLVED_PARTS[type] ? [EVOLVED_PARTS[type]] : [])];
/** The type each of those models belongs to. */
export const SITE_OF: Record<string, string> = Object.fromEntries([...Object.keys(SITE_STATES), ...EVOLVED].flatMap((t) => siteFiles(t).map((m) => [m, t])));

/** Which state shows at `p` of the work (0 to 1): its place in the list, or their number once the building is finished. */
export function siteState(type: string, p: number): number {
  const ends = SITE_STATES[type] ?? [];
  const i = p < 1 ? ends.findIndex((end) => p < end) : -1;
  return i < 0 ? ends.length : i;
}
