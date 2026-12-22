/** The touch interface's sums (DECISIONS.md), apart from the page so they can be tested: which producer a unit tapped
 * in the production list goes to. */

interface Producer {
  id: number;
  queue: string[];
  trainLeft: number;
}

/** Queue length at which a producer takes no more (the simulation's, World 'train'). */
const QUEUE_MAX = 5;

/**
 * The producer a `train` order sent to all of `es` goes to, as the simulation picks it (commands.ts 'train'): the
 * shortest queue, then the one whose current item ends first, then the lowest id; full ones and those that `cannot`
 * are skipped. Undefined when none takes it.
 */
export function leastBusy<P extends Producer>(es: P[], cannot: (e: P) => boolean = () => false): P | undefined {
  return [...es].sort((a, b) => a.queue.length - b.queue.length || a.trainLeft - b.trainLeft || a.id - b.id).find((e) => e.queue.length < QUEUE_MAX && !cannot(e));
}

/** What the toast says once a unit is queued from the list: which of the producers took it (numbered by id). */
export function queuedText(unit: string, building: string, es: Producer[], to: Producer): string {
  if (es.length < 2) return `${unit} mis en file : ${building}`;
  const n = [...es].sort((a, b) => a.id - b.id).findIndex((e) => e.id === to.id) + 1;
  return `${unit} mis en file : ${building} ${n} (le moins occupé)`;
}
