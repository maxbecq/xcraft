/**
 * The build list laid out as a tech tree, from the requirements in data.ts (DEFS), with no list written by hand for any
 * side. A column (a row, upright on a phone) per step of requirements, each building in the line of the first thing it
 * needs, so the links run straight.
 *
 * - `buttons`: the buildings the selection can raise, in the card's order.
 * - A requirement that is not raised but evolved into (the Grand Conseil, the Intelligence suprême) stands in the tree
 *   too, linked to what it evolves from.
 * - `full` (the touch interface, DECISIONS.md 5b) adds what the experimental desktop tree leaves out: a Pod's add-ons
 *   (the Z Plate-forme and Tourelle) beside it, the « one of » requirements (requiresAny: the Humains' Tour, the Dieux'
 *   Temple) as links of their own, and the units a building needs (the Dieux' gods), linked to what makes them.
 */
import { DEFS } from '../data';

export type TreeKind = 'button' | 'morph' | 'addon' | 'unit';

export interface TreeNode {
  t: string;
  kind: TreeKind;
  /** Steps of requirements before it (its column; its row on an upright phone). */
  depth: number;
  /** Its line in that step. */
  row: number;
  /** What it needs, all of it. */
  needs: string[];
  /** What it needs `count` of (requiresAny), drawn apart. */
  any: string[];
  count: number;
  /** A morph's source, an add-on's host, a unit's maker. */
  from?: string;
}

/** What the tree reads of a definition (buildings and units alike). */
type Def = { kind: string; faction?: string; requires?: Record<string, number>; requiresAny?: { of: string[]; count: number }; morphs?: string[]; addons?: string[]; addon?: boolean; trains?: string[] };
const def = (t: string) => DEFS[t] as unknown as Def | undefined;
/** The requirements that are things one has (buildings, units), not research. */
const things = (ts: string[]) => ts.filter((x) => def(x)?.kind === 'building' || def(x)?.kind === 'unit');

export function techTree(buttons: string[], full = false): TreeNode[] {
  const btn = new Set(buttons);
  // The experimental desktop tree looks for a morph's source among the list only (its tree as it was).
  const known = () => (full ? [...btn, ...nodes] : [...btn]);
  const morphFrom = (t: string) => known().find((s) => def(s)?.morphs?.includes(t));
  const host = (t: string) => (full && def(t)?.addon ? known().find((s) => def(s)?.addons?.includes(t)) : undefined);
  // What makes a unit: a building of its side that trains it (one of those in the tree first).
  const maker = (t: string) => {
    const makes = (s: string) => def(s)?.kind === 'building' && !!def(s)?.trains?.includes(t);
    return known().find(makes) ?? Object.keys(DEFS).find((s) => makes(s) && def(s)!.faction === def(t)?.faction);
  };
  const kindOf = (t: string): TreeKind => (btn.has(t) ? 'button' : def(t)?.kind === 'unit' ? 'unit' : host(t) ? 'addon' : 'morph');
  const fromOf = (t: string) => (btn.has(t) ? undefined : def(t)?.kind === 'unit' ? maker(t) : (host(t) ?? morphFrom(t)));
  const reqs = (t: string) => {
    const r = Object.keys(def(t)?.requires ?? {});
    return full ? things(r) : r.filter((x) => def(x)?.kind === 'building');
  };
  const anyOf = (t: string) => (full ? things(def(t)?.requiresAny?.of ?? []) : []);
  const needs = (t: string): string[] => {
    const src = fromOf(t);
    return [...new Set([...(src ? [src] : []), ...reqs(t), ...anyOf(t)])];
  };
  // Every building of the list (and, in full, a Pod's add-ons) and everything they need, recursively.
  const nodes: string[] = [];
  const seen = new Set<string>();
  const add = (t: string) => {
    if (seen.has(t)) return;
    seen.add(t);
    needs(t).forEach(add);
    nodes.push(t);
  };
  buttons.forEach(add);
  if (full) for (const b of buttons) for (const a of def(b)?.addons ?? []) add(a);
  const depth = new Map<string, number>();
  for (const t of nodes) depth.set(t, Math.max(-1, ...needs(t).map((r) => depth.get(r) ?? 0)) + 1);
  const row = new Map<string, number>();
  const free: number[] = [];
  for (const t of [...nodes].sort((a, b) => depth.get(a)! - depth.get(b)!)) {
    const c = depth.get(t)!;
    const r = Math.max(free[c] ?? 0, ...needs(t).map((x) => row.get(x) ?? 0));
    row.set(t, r);
    free[c] = r + 1;
  }
  return nodes.map((t) => {
    const any = anyOf(t);
    return { t, kind: kindOf(t), depth: depth.get(t)!, row: row.get(t)!, needs: needs(t).filter((x) => !any.includes(x)), any, count: any.length ? (def(t)?.requiresAny?.count ?? 1) : 0, from: fromOf(t) };
  });
}
