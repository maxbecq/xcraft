/** A list of numbers that grows in the very form a geometry's attribute takes: one of plain numbers, a few hundred thousand long, showed at the loading. */
class Grown<T extends Float32Array | Uint16Array> {
  length = 0;
  constructor(private list: T) {}
  push(a: number, b?: number, c?: number, d?: number): void {
    if (this.length + 4 > this.list.length) { const more = new (this.list.constructor as new (n: number) => T)(this.list.length * 2); more.set(this.list); this.list = more; }
    this.list[this.length++] = a;
    if (b !== undefined) this.list[this.length++] = b;
    if (c !== undefined) this.list[this.length++] = c;
    if (d !== undefined) this.list[this.length++] = d;
  }
  /** Room for `n` more numbers, counted in: the list to write them in, from the length before. */
  room(n: number): T {
    while (this.length + n > this.list.length) { const more = new (this.list.constructor as new (n: number) => T)(this.list.length * 2); more.set(this.list); this.list = more; }
    this.length += n;
    return this.list;
  }
  /** The numbers so far, a copy. */
  taken(): T {
    return this.list.slice(0, this.length) as T;
  }
}
export const floats = () => new Grown(new Float32Array(4096));
export const shorts = () => new Grown(new Uint16Array(4096));
