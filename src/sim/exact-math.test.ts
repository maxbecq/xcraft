import { parseAst } from 'rolldown/parseAst'; // vite's own parser
import { describe, expect, it } from 'vitest';

// `**`, Math.pow and Math.hypot are not exactly specified: engines may round them differently, so a lockstep game
// between Safari and Chrome could split. The simulation, and the AI whose orders every peer feeds it, square with
// x * x and root with isqrt or Math.sqrt (exactly rounded). Read as syntax, so strings, regexes and comments do not count.
const sources = {
  ...import.meta.glob(['./**/*.ts', '!./**/*.test.ts'], { query: '?raw', import: 'default', eager: true }),
  ...import.meta.glob(['../ai/**/*.ts', '!../ai/**/*.test.ts'], { query: '?raw', import: 'default', eager: true }),
} as Record<string, string>;

const NAMES = new Set(['pow', 'hypot']);

type Node = { type: string; start: number; [key: string]: unknown };
const isNode = (v: unknown): v is Node => !!v && typeof v === 'object' && typeof (v as Node).type === 'string';
// Math through any wrapper that leaves it Math once compiled: Math!, (Math), Math as X, <X>Math, Math satisfies X.
const WRAPS = new Set(['TSNonNullExpression', 'ParenthesizedExpression', 'TSAsExpression', 'TSTypeAssertion', 'TSSatisfiesExpression', 'TSInstantiationExpression']);
const isMath = (v: unknown): boolean => isNode(v) && ((v.type === 'Identifier' && v.name === 'Math') || (WRAPS.has(v.type) && isMath(v.expression)));

function inexact(file: string, text: string): string[] {
  const found: string[] = [];
  const at = (n: Node) => `${file}:${text.slice(0, n.start).split('\n').length}: ${text.slice(n.start, n.end as number)}`;
  const visit = (n: unknown): void => {
    if (Array.isArray(n)) return n.forEach(visit);
    if (!isNode(n)) return;
    if ((n.type === 'BinaryExpression' && n.operator === '**') || (n.type === 'AssignmentExpression' && n.operator === '**=')) found.push(at(n));
    // Math.pow, Math.hypot, and Math[...] which could be either
    if (n.type === 'MemberExpression' && isMath(n.object) && (n.computed || NAMES.has((n.property as { name: string }).name))) found.push(at(n));
    for (const [k, v] of Object.entries(n)) if (k !== 'type') visit(v);
  };
  visit(parseAst(text, { lang: 'ts' }, file));
  return found;
}

describe('the simulation and the AI stay exact across engines', () => {
  it('reads their sources', () => {
    expect(Object.keys(sources).filter((f) => f.startsWith('./')).length).toBeGreaterThan(10);
    expect(Object.keys(sources).filter((f) => f.startsWith('../ai/')).length).toBeGreaterThan(0);
  });

  it('use neither **, Math.pow nor Math.hypot', () => {
    expect(Object.entries(sources).flatMap(([file, text]) => inexact(file, text))).toEqual([]);
  });

  it('would catch each, and nothing in strings, regexes or comments', () => {
    const caught = (code: string) => inexact('x.ts', code).length;
    expect(caught('const url = "https://x"; const n = 2 ** 3;')).toBe(1);
    expect(caught('const a = /[/*]/; const n = 2 ** 3; const b = /[*/]/;')).toBe(1);
    expect(caught('let n = 2; n **= 3;')).toBe(1);
    expect(caught('Math /* c */ . pow(2, 3);')).toBe(1);
    expect(caught('Math.hypot(3, 4);')).toBe(1);
    expect(caught('Math["hypot"](3, 4);')).toBe(1);
    expect(caught('Math!["hypot"](3, 4); (Math as typeof Math).pow(2, 3); (Math satisfies object).pow(2, 3);')).toBe(3);
    expect(caught('const s = "**"; const r = /[**]/; // x ** 2\n/* Math.pow(2, 3) */')).toBe(0);
  });
});
