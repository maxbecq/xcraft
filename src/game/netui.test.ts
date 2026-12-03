import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { World } from '../sim/world';

// Review of 01/12: two games that differ. The side that saw it second ends (endNet) and says bye; the other had seen it
// too (lock.desync), but only tells after a step it waits for. Its bye came first, and read as a forfeit: « Victoire
// par abandon », the desync hidden.
const banner = () => ({ hidden: true, innerHTML: '', className: '', addEventListener: () => {}, querySelector: () => null });
let NetGame: typeof import('./netui').NetGame;
beforeAll(async () => {
  vi.stubGlobal('location', { search: '', hostname: 'localhost' });
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
  vi.stubGlobal('document', { createElement: banner, body: { append: () => {} }, documentElement: { style: { setProperty: () => {} } }, addEventListener: () => {} });
  vi.stubGlobal('window', { addEventListener: () => {} });
  vi.stubGlobal('matchMedia', () => ({ matches: false }));
  await import('../terrain'); // biome.ts and terrain.ts import each other: terrain first, as the game loads them
  ({ NetGame } = await import('./netui'));
});

const game = (desync: number | null) => {
  const g = new NetGame({ winner: null } as unknown as World, {} as never, { id: 'x' } as never, () => true);
  (g as unknown as { net: unknown }).net = { started: true, desync };
  return g;
};

describe('a network game whose other side leaves', () => {
  it('after both games were seen to differ: a desync, not a win by forfeit', () => {
    const g = game(100);
    g.showNet('left', "L'adversaire a quitté la partie.");
    expect(g.netOver).toBe(true);
    expect(g.banner.innerHTML).toContain('Désynchronisation');
    expect(g.banner.innerHTML).toContain('tick 100');
    expect(g.banner.innerHTML).not.toContain('abandon');
  });

  it('after both games were seen to differ and this side won meanwhile: a desync, not a win', () => {
    const g = game(100);
    (g as unknown as { world: { winner: number } }).world.winner = 0;
    g.showNet('left', "L'adversaire a quitté la partie.");
    expect(g.banner.innerHTML).toContain('Désynchronisation');
  });

  it('a desync known while waiting for the other side: said by the watch, not as a cut or a forfeit', () => {
    const g = game(100);
    g.netStarted = true;
    g.watchNet();
    expect(g.netOver).toBe(true);
    expect(g.banner.innerHTML).toContain('Désynchronisation');
  });

  it('with the games alike: still a win by forfeit', () => {
    const g = game(null);
    g.showNet('left', "L'adversaire a quitté la partie.");
    expect(g.banner.innerHTML).toContain('Victoire par abandon');
  });
});

describe('a forfeit after a freeze (Codex 101-6)', () => {
  it('this page held up a minute while waiting: the first watch back ends nothing, the orders come meanwhile', () => {
    let now = 100_000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const g = game(null);
    g.netStarted = true;
    g.stalledSince = now - 61_000;
    g.watchNet();
    expect(g.netOver).toBe(false);
    g.stalledSince = 0; // the other side's orders were read, the game stepped on
    now += 1500;
    g.watchNet();
    expect(g.netOver).toBe(false);
    vi.restoreAllMocks();
  });

  it('the other side claims a win by forfeit while ours played on: no defeat on its word, ours a win by forfeit', () => {
    const g = game(null);
    (g as unknown as { net: { claimed: boolean } }).net.claimed = true;
    g.showNet('left', "L'adversaire a quitté la partie.");
    expect(g.banner.innerHTML).toContain('Victoire par abandon');
    expect(g.banner.innerHTML).not.toContain('Défaite');
  });

  it('it claims the win while ours had waited on it half a minute or more: a block both ways, no winner', () => {
    vi.spyOn(performance, 'now').mockReturnValue(100_000);
    const g = game(null);
    (g as unknown as { net: { claimed: boolean } }).net.claimed = true;
    g.stalledSince = 100_000 - 40_000;
    g.showNet('left', "L'adversaire a quitté la partie.");
    expect(g.banner.innerHTML).toContain('Partie interrompue');
    vi.restoreAllMocks();
  });

  it('both gave the other up at once: our win by forfeit is told again as no winner', () => {
    const g = game(null);
    g.endNet('Victoire par abandon', "L'adversaire ne répond plus.", true);
    (g as unknown as { net: { claimed: boolean } }).net.claimed = true;
    g.showNet('left', "L'adversaire a quitté la partie.");
    expect(g.banner.innerHTML).toContain('Partie interrompue');
    expect(g.banner.innerHTML).not.toContain('Victoire');
  });
});

describe('the other side ended and left first (Fable 03/12)', () => {
  it('ours, behind, plays up to its end: no win by forfeit, and no rematch', () => {
    const g = game(null);
    (g as unknown as { net: { theirEnded: boolean } }).net.theirEnded = true;
    g.showNet('left', "L'adversaire a quitté la partie.");
    expect(g.netOver).toBe(false);
    expect(g.banner.innerHTML).not.toContain('abandon');
    // Ours ends too: the rematch button says the other side is gone.
    const button = { disabled: false, textContent: '' };
    vi.stubGlobal('document', { ...document, querySelector: () => button });
    (g as unknown as { world: { winner: number } }).world.winner = 1;
    g.netStarted = true;
    g.watchNet();
    expect(button.disabled).toBe(true);
    expect(button.textContent).toBe('Adversaire parti');
  });
});

describe('the end banner not drawn yet (a background tab, Fable 03/12)', () => {
  it('the other side gone is said on the rematch button once the banner is there', () => {
    const g = game(null);
    (g as unknown as { world: { winner: number } }).world.winner = 0;
    g.netStarted = true;
    let button: { disabled: boolean; textContent: string } | null = null;
    vi.stubGlobal('document', { ...document, querySelector: () => button });
    g.showNet('left', "L'adversaire a quitté la partie.");
    button = { disabled: false, textContent: 'Revanche' };
    g.watchNet();
    expect(button.disabled).toBe(true);
  });

});
