import { parseAst } from 'rolldown/parseAst'; // vite's own parser
import { describe, expect, it } from 'vitest';

// `**` and most of Math (pow, hypot, sin, exp, atan2…) are not exactly specified: engines may round them differently,
// so a lockstep game between Safari and Chrome could split. The simulation, the AI whose orders every peer feeds it,
// and the map modules both build from, use only Math's exact functions: squares as x * x, roots with isqrt or Math.sqrt
// (exactly rounded). Read as syntax, so strings, regexes and comments do not count.
const sources = {
  ...import.meta.glob(['./**/*.ts', '!./**/*.test.ts'], { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob(['../ai/**/*.ts', '!../ai/**/*.test.ts'], { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob(['../data.ts', '../map.ts', '../maps.ts', '../mapcheck.ts'], { query: '?raw', import: 'default', eager: true }),
} as Record<string, string>;

/** Math's functions exactly specified by IEEE 754 or on integers, the only ones allowed; and SQRT1_2, which the
 * standard defines as "the Number value for" √½, the one correctly rounded double (buildings.ts: tileFits). */
const EXACT = new Set(['floor', 'ceil', 'round', 'trunc', 'abs', 'sign', 'min', 'max', 'sqrt', 'imul', 'fround', 'clz32', 'SQRT1_2']);
/** Type positions: `typeof Math` there is no use of it. */
const TYPES = new Set(['typeAnnotation', 'typeParameters', 'typeArguments', 'returnType', 'superTypeArguments']);

type Node = { type: string; start: number; end: number; [key: string]: unknown };
const isNode = (v: unknown): v is Node => !!v && typeof v === 'object' && typeof (v as Node).type === 'string';
const named = (v: unknown, name: string) => isNode(v) && v.type === 'Identifier' && v.name === name;

/** Every `**` and every Math that is not `Math.<exact function>` read directly (destructured, aliased, passed on, Math[...],
 * globalThis.Math, Reflect.get(Math, ...): all reported). */
function inexact(file: string, text: string): string[] {
  const found: string[] = [];
  const at = (n: Node) => `${file}:${text.slice(0, n.start).split('\n').length}: ${text.slice(n.start, n.end)}`;
  const visit = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(visit);
    if (!isNode(n)) return;
    if ((n.type === 'BinaryExpression' && n.operator === '**') || (n.type === 'AssignmentExpression' && n.operator === '**=')) found.push(at(n));
    if (n.type === 'MemberExpression') {
      const property = n.property as Node;
      // Math.floor and its kind: allowed, Math not visited again.
      if (named(n.object, 'Math') && !n.computed && EXACT.has(property.name as string)) return;
      // globalThis.Math, window.Math, self.Math
      if (!n.computed && named(property, 'Math')) found.push(at(n));
      visit(n.object);
      if (n.computed) visit(property);
      return;
    }
    if (named(n, 'Math')) return void found.push(at(n));
    for (const [k, v] of Object.entries(n)) if (k !== 'type' && !TYPES.has(k)) visit(v);
  };
  visit(parseAst(text, { lang: 'ts' }, file));
  return found;
}

describe('the simulation, the AI and their maps stay exact across engines', () => {
  it('reads their sources', () => {
    expect(Object.keys(sources).filter((f) => f.startsWith('./')).length).toBeGreaterThan(10);
    expect(Object.keys(sources).filter((f) => f.startsWith('../ai/')).length).toBeGreaterThan(0);
    expect(['../data.ts', '../map.ts', '../maps.ts', '../mapcheck.ts'].filter((f) => f in sources)).toHaveLength(4);
  });

  it('use no **, and of Math only its exact functions', () => {
    expect(Object.entries(sources).flatMap(([file, text]) => inexact(file, text))).toEqual([]);
  });

  it('would catch each, and nothing in strings, regexes, comments or types', () => {
    const caught = (code: string) => inexact('x.ts', code).length;
    expect(caught('const url = "https://x"; const n = 2 ** 3;')).toBe(1);
    expect(caught('const a = /[/*]/; const n = 2 ** 3; const b = /[*/]/;')).toBe(1);
    expect(caught('let n = 2; n **= 3;')).toBe(1);
    expect(caught('Math /* c */ . pow(2, 3);')).toBe(1);
    expect(caught('Math.hypot(3, 4); Math.sin(1); Math.exp(1); Math.atan2(1, 2); Math.cbrt(2); Math.log(3); Math.PI;')).toBe(7);
    expect(caught('Math["hypot"](3, 4); Math!["hypot"](3, 4); (Math as typeof Math).pow(2, 3); (Math satisfies object).pow(2, 3);')).toBe(4);
    expect(caught('const { pow } = Math; const { hypot: h } = Math; const M = Math;')).toBe(3);
    expect(caught('globalThis.Math.pow(2, 3); window.Math.hypot(3, 4); Reflect.get(Math, "pow")(2, 3);')).toBe(3);
    expect(caught('Math.floor(1.5) + Math.sqrt(2) + Math.imul(3, 4) + Math.max(1, 2);')).toBe(0);
    expect(caught('const s = "**"; const r = /[**]/; // x ** 2\n/* Math.pow(2, 3) */ let m: typeof Math;')).toBe(0);
  });
});
