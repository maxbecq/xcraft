import { describe, expect, it } from 'vitest';

// `**`, Math.pow and Math.hypot are not exactly specified: engines may round them differently, so a lockstep game
// between Safari and Chrome could split. The simulation squares with x * x and roots with isqrt or Math.sqrt.
const sources = import.meta.glob(['./**/*.ts', '!./**/*.test.ts'], { query: '?raw', import: 'default', eager: true }) as Record<string, string>;

const code = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, '')).replace(/\/\/.*$/gm, '');

describe('the simulation stays exact across engines', () => {
  it('reads the simulation sources', () => expect(Object.keys(sources).length).toBeGreaterThan(10));

  it('uses neither **, Math.pow nor Math.hypot', () => {
    const found: string[] = [];
    for (const [file, text] of Object.entries(sources))
      code(text)
        .split('\n')
        .forEach((line, i) => {
          if (/\*\*|Math\.(pow|hypot)\b/.test(line)) found.push(`${file}:${i + 1}: ${line.trim()}`);
        });
    expect(found).toEqual([]);
  });

  it('would catch one', () => expect(/\*\*|Math\.(pow|hypot)\b/.test(code('const a = b ** 2; // x ** 2'))).toBe(true));
});
