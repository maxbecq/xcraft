/** Phones: a tap on bare ground orders at once; when a selection box begins from a second touch, that order is taken back. */
import type { Command, Entity, Order } from '../sim/world';

/**
 * The commands that give these units (one side's) back what they are doing now, worked out before a move replaces it.
 * shortcut: a patrol keeps only the end it was heading for, a mining trip starts its load afresh; a command of the
 * simulation's own would keep them, if that is ever seen in play.
 */
export function backTo(units: readonly Entity[]): Command[] {
  const out: Command[] = [];
  const [idle, still, summoning]: number[][] = [[], [], []];
  for (const e of units) {
    if (e.def.kind !== 'unit') {
      // Picked along with units, a producer took the point as its rally.
      if (e.rally) out.push({ player: e.owner, kind: 'rally', ids: [e.id], x: e.rally.x, y: e.rally.y, target: e.rallyTarget || undefined });
      continue;
    }
    if (e.queue.length && !e.paused) summoning.push(e.id);
    // A fight or a care it took up by itself: it takes it up again from where it stands.
    const own = (o: Order) => (o.kind === 'attack' || o.kind === 'heal') && !!o.auto;
    const orders = [...(e.order && !own(e.order) ? [e.order] : []), ...e.next];
    if (!orders.length) (e.stand ? still : idle).push(e.id);
    orders.forEach((o, i) => out.push(again(e, o, i > 0)));
  }
  const all = (kind: 'stop' | 'hold' | 'resume', ids: number[]) => ids.length && out.push({ player: units[0].owner, kind, ids });
  all('stop', idle);
  all('hold', still);
  all('resume', summoning);
  return out;
}

/** The command that gives this order again. */
function again(e: Entity, o: Order, queue: boolean): Command {
  const to = { player: e.owner, ids: [e.id], queue };
  switch (o.kind) {
    case 'move':
      return { ...to, kind: 'move', x: o.x, y: o.y };
    case 'attackMove':
      return { ...to, kind: o.back ? 'patrol' : 'attack', x: o.x, y: o.y };
    case 'attack':
      return { ...to, kind: 'attack', x: e.x, y: e.y, target: o.target };
    case 'build':
      return { ...to, kind: 'build', type: o.type, tx: o.tx, ty: o.ty };
    case 'cast':
      return { player: e.owner, ids: [e.id], kind: 'ability', name: o.ability, x: o.x, y: o.y, target: o.target };
    default:
      return { ...to, kind: 'smart', x: e.x, y: e.y, target: o.target };
  }
}
