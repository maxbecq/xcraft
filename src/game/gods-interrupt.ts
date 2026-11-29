/** Options « Un ordre interrompt un dieu occupé »: the order carries `interrupt` when it names a busy god (sim/commands.ts busyGods). */
import type { Command, World } from '../sim/world';

const ORDERS = new Set(['move', 'smart', 'attack', 'patrol']);

/** The command as sent: flagged only when on and a god it names is busy now, so other orders (and replays) stay as they were. */
export function interrupting(c: Command, world: World, on: boolean): Command {
  if (!on || !ORDERS.has(c.kind)) return c;
  const busy = c.ids.some((id) => {
    const e = world.entities.get(id);
    return !!e && e.owner === c.player && world.busy(e);
  });
  return busy ? ({ ...c, interrupt: true } as Command) : c;
}
