import { describe, expect, it } from 'vitest';

// hud-card.ts listens for keys as it loads: a bare window is enough.
(globalThis as { window?: unknown }).window ??= { addEventListener() {} };
const { lacking, lockWord } = await import('./hud-z');

describe('the Machines’ console, a locked line in a word', () => {
  it('names what is missing by the last word of its name', () => {
    expect(lockWord('Requiert : Intelligence suprême')).toBe('✕ SUPRÊME');
  });
  it('cuts each name short when several are missing', () => {
    expect(lockWord("Requiert : Intelligence suprême, Plate-forme")).toBe('✕ SUPR.+PLAT.');
  });
  it('keeps « Centre » before a centre named by a letter', () => {
    expect(lockWord('Requiert : Centre T')).toBe('✕ CENTRE T');
    expect(lockWord('Requiert : Intelligence suprême, Centre T')).toBe('✕ SUPR.+CENTRE T');
  });
  it('keeps another reason as it is', () => {
    expect(lockWord('Déjà armé')).toBe('✕ DÉJÀ ARMÉ');
  });
  it('says « Manque » in the tooltip', () => {
    expect(lacking('Requiert : Socle T2')).toBe('Manque : Socle T2');
  });
});
