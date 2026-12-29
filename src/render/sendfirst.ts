import type { BufferAttribute } from 'three';

/**
 * The first `n` items of buffers laid out afresh each frame, sent to the graphics card: they went whole, room for 900
 * shards when none flies, 23 MB a second in all, which Safari pays in memory (backlog 680). None drawn, none sent.
 */
export function sendFirst(n: number, ...buffers: (BufferAttribute | null)[]): void {
  if (!n) return;
  for (const b of buffers) {
    if (!b) continue;
    b.clearUpdateRanges(); // of a frame not drawn: these replace it
    b.addUpdateRange(0, n * b.itemSize);
    b.needsUpdate = true;
  }
}
