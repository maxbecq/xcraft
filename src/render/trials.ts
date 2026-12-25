/**
 * Trials for the user's boards (backlog 619, 620, 623), off without their address parameter; each goes once he has chosen:
 * `clarte` 1-2 the Human units' light, `dallage` 1-3 how their paving sets the buildings off, `extracteur` 1-3 their Mine
 * on the Thermes' broken floor.
 */
const q = new URLSearchParams(globalThis.location?.search ?? '');
const trial = (key: string): number => Number(q.get(key) ?? 0);
export const TRIAL = { clarte: trial('clarte'), dallage: trial('dallage'), extracteur: trial('extracteur') };
