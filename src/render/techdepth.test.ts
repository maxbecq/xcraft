import { describe, expect, it } from 'vitest';
import { DEFS } from '../data';
import { priceOf, techDepth } from './prewarm';

describe('the warm-up in play readies first what can come first', () => {
  it('a type that needs nothing is at depth 0, one that needs it deeper', () => {
    const free = Object.keys(DEFS).filter((t) => DEFS[t].kind !== 'upgrade' && !(DEFS[t] as { requires?: object }).requires);
    expect(free.length).toBeGreaterThan(0);
    for (const t of free) expect(techDepth(t)).toBe(0);
    const needs = Object.keys(DEFS).find((t) => Object.keys((DEFS[t] as { requires?: object }).requires ?? {}).length);
    expect(techDepth(needs!)).toBeGreaterThan(0);
  });
  it('ends on every type of the game', () => {
    for (const t of Object.keys(DEFS)) expect(Number.isFinite(techDepth(t))).toBe(true);
  });
});

describe('the price that orders it after', () => {
  it('a god costs more than an Esprit; every type has one', () => {
    expect(priceOf('thor')).toBeGreaterThan(priceOf('esprit'));
    for (const t of Object.keys(DEFS)) expect(Number.isFinite(priceOf(t))).toBe(true);
  });
});
