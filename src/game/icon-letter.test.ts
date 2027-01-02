// @ts-expect-error node types are not in the app's tsconfig
import { readFileSync } from 'node:fs';
// @ts-expect-error node types are not in the app's tsconfig
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { DEFS, FACTIONS, LOOKS } from '../data';
import FIT from './icon-fit.json';

/** The drawn pixels of an 8-bit RGBA PNG, from its middle, in shares of its side. */
function drawn(path: string): [number, number][] {
  const b: Uint8Array = readFileSync(path);
  const u32 = (i: number) => new DataView(b.buffer, b.byteOffset).getUint32(i);
  const n = u32(16);
  expect([u32(20), b[24], b[25], b[28]], path).toEqual([n, 8, 6, 0]);
  const data: number[] = [];
  for (let i = 8; i < b.length; i += 12 + u32(i)) if (String.fromCharCode(...b.subarray(i + 4, i + 8)) === 'IDAT') data.push(...b.subarray(i + 8, i + 8 + u32(i)));
  const raw: Uint8Array = inflateSync(new Uint8Array(data));
  const row = n * 4;
  const px = new Uint8Array(row * n);
  const out: [number, number][] = [];
  for (let y = 0; y < n; y++)
    for (let x = 0; x < row; x++) {
      const at = y * row + x;
      const a = x < 4 ? 0 : px[at - 4], u = y ? px[at - row] : 0, c = x < 4 || !y ? 0 : px[at - row - 4];
      const [pa, pu, pc] = [Math.abs(u - c), Math.abs(a - c), Math.abs(a + u - 2 * c)];
      px[at] = raw[y * (row + 1) + 1 + x] + [0, a, u, (a + u) >> 1, pa <= pu && pa <= pc ? a : pu <= pc ? u : c][raw[y * (row + 1)]];
      if (x % 4 === 3 && px[at] > 40) out.push([((x >> 2) + 0.5) / n - 0.5, (y + 0.5) / n - 0.5]);
    }
  return out;
}

/** A Z picture's pixels in the corner kept for the key's letter, or the padlock in its place (hud-z.css). */
function covered(type: string, width: number): number {
  const file = type === 'podsup' ? LOOKS[type] : type;
  const f = (FIT as Record<string, number[]>)[file] ?? [1, 0, 0];
  const [s, tx, ty] = f.length > 3 ? f.slice(3) : f;
  const locks = Object.keys((DEFS[type] as { requires?: object }).requires ?? {}).length > 0;
  const [right, top] = locks ? [16, 17] : [11, 13.5]; // measured in the game, from the cell's bottom left
  return drawn(`public/icons/${file}.png`).filter(([x, y]) => {
    const px = width / 2 + (x * 50 * s + (tx * (width - 2)) / 100) * 1.09;
    const py = 26 - (y * 50 * s + (ty * 50) / 100) * 1.09;
    return px > 5 && px < right && py > 3.5 && py < top;
  }).length;
}

describe('the Z command card on a computer (backlog 769)', () => {
  const made = new Set(Object.values(DEFS).flatMap((d) => ('faction' in d && d.faction === 'z' && d.kind === 'building' ? [...(d.trains ?? []), ...(d.addons ?? []), ...(d.morphs ?? [])] : [])));
  // 62 px wide in the classic card, 56 in the experimental one (the Drone's buildings in a tree there), 52 high in both.
  it.each([...made].flatMap((t) => [[t, 62], [t, 56]] as const))('%s leaves its key clear, %i px wide', (t, w) => expect(covered(t, w)).toBe(0));
  it.each(FACTIONS.z.buildable)('%s leaves its key clear in the Drone’s lists', (t) => expect(covered(t, 62)).toBe(0));
});
