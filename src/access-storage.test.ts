import { afterEach, describe, expect, it, vi } from 'vitest';

// Codex review d (0.9.193): a stored null or a palette named after an Object property stopped the game before its menu.
describe('access settings read back from storage', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });
  for (const stored of ['null', '42', '[]', '"x"', '{"palette":"constructor"}', '{"palette":"__proto__","scale":"big"}', '{bad']) {
    it(`loads with ${stored}`, async () => {
      vi.stubGlobal('localStorage', { getItem: () => stored, setItem: () => {} });
      vi.resetModules();
      const { ACCESS, palette } = await import('./access');
      expect(ACCESS.palette).toBe('standard');
      expect(palette().team.length).toBe(8);
      expect(Number.isFinite(ACCESS.scale)).toBe(true);
    });
  }
});
