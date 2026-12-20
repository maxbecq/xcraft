import { expect, it } from 'vitest';
// Node, reached at run time (the project carries no Node types).
const fs = 'node:fs';
const { readFileSync } = (await import(/* @vite-ignore */ fs)) as { readFileSync(path: string, enc: string): string };

// Point 389: a `border:` shorthand resets border-image, and a rule over the production bar's fill that outranks the
// one drawing it (barre-prod.png) wiped it out: the bar stayed empty while the unit was made.
it('no rule over the Humans production bar fill resets its border image with the border shorthand', () => {
  const css = readFileSync('src/game/hud-humains.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].map(([, sel, body]) => [sel.trim(), body] as const);
  const overFill = rules.filter(([sel]) => /\.bar\)?\s*>\s*div/.test(sel));
  expect(overFill.some(([, body]) => body.includes('barre-prod.png'))).toBe(true);
  const wiping = overFill.filter(([, body]) => /(^|[;\s])border\s*:/.test(body) && !body.includes('border-image'));
  expect(wiping.map(([sel]) => sel)).toEqual([]);
});
