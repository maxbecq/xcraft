/** A canvas `w` by `h` pixels (square by default) and its 2D context. */
export function canvas2d(w: number, h = w): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}
