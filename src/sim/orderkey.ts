/** What an order aims at, for `unqueue`: the same on both sides of a network game, however far the list has moved since. */
import { FP } from './fixed';
import type { Order } from './world';

/** Its point (fixed point) for an order to a place, its target's id for an order to a thing. */
export function orderAim(o: Order): { x: number; y: number } | { target: number } {
  switch (o.kind) {
    case 'move':
    case 'attackMove':
    case 'cast':
      return { x: o.x, y: o.y };
    case 'build':
      return { x: o.tx * FP + FP / 2, y: o.ty * FP + FP / 2 };
    default:
      return { target: o.target };
  }
}
