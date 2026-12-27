import { expect, it } from 'vitest';
import { BOARD, layBoard } from './pcb';

const board = layBoard();

it("no track of the creep's board touches another, across its wrapping edges too", () => {
  const pts = board.tracks.flatMap((t, id) =>
    t.pts.slice(1).flatMap((b, i) => {
      const a = t.pts[i], n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) * 4);
      return Array.from({ length: n + 1 }, (_, k) => ({ id, r: t.w / 2, x: a[0] + ((b[0] - a[0]) * k) / n, y: a[1] + ((b[1] - a[1]) * k) / n }));
    }),
  );
  const mod = (v: number) => ((v % BOARD) + BOARD) % BOARD;
  const cells = new Map<number, typeof pts>();
  for (const p of pts) {
    const c = Math.floor(mod(p.x)) * BOARD + Math.floor(mod(p.y));
    cells.set(c, [...(cells.get(c) ?? []), p]);
  }
  const apart = (a: number, b: number) => Math.abs(((a - b + BOARD * 100.5) % BOARD) - BOARD / 2);
  let touching = 0;
  for (const p of pts)
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (const q of cells.get(((Math.floor(mod(p.x)) + i + BOARD) % BOARD) * BOARD + ((Math.floor(mod(p.y)) + j + BOARD) % BOARD)) ?? [])
          if (q.id > p.id && Math.hypot(apart(p.x, q.x), apart(p.y, q.y)) < p.r + q.r + 0.1) touching++;
  expect(board.tracks.length).toBeGreaterThan(300);
  expect(touching).toBe(0);
});

it('its tracks run along its two axes and turn at 45°, their diagonals short (long ones would stand up on screen)', () => {
  for (const t of board.tracks)
    for (let i = 1; i < t.pts.length; i++) {
      const [dx, dy] = [Math.abs(t.pts[i][0] - t.pts[i - 1][0]), Math.abs(t.pts[i][1] - t.pts[i - 1][1])];
      if (dx > 1e-6 && dy > 1e-6) {
        expect(dx).toBeCloseTo(dy, 6);
        expect(Math.hypot(dx, dy)).toBeLessThan(9);
      }
    }
});

it('its rows of drilled pads feed its buses, no chip on it (Adrien 26/12: « Enlever les puces informatiques du creep »)', () => {
  expect(board).not.toHaveProperty('chips');
  const fed = board.tracks.filter((t) => board.holes.some(([x, y]) => Math.hypot(((x - t.pts[0][0] + BOARD * 1.5) % BOARD) - BOARD / 2, ((y - t.pts[0][1] + BOARD * 1.5) % BOARD) - BOARD / 2) < 0.01));
  expect(fed.length).toBeGreaterThan(60);
  for (const t of fed) expect(t.vias).toEqual([false, true]);
});
