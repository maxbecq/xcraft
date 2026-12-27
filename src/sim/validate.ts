/**
 * The orders' shape, one check for every way an order comes in: from the other side of a network game, from a replay
 * file, and in the simulation itself (World.apply), so none accepts what another drops. What an order may do (whose
 * units, what it costs) stays the simulation's to decide.
 */

/** Units in one order: well above anything a player can give. */
export const MAX_IDS = 1024;
const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
/** Every number of an order is a whole one: positions in fixed point, tiles, ids, a place in a queue. */
const int = (v: unknown): v is number => Number.isSafeInteger(v) && Math.abs(v as number) < 0x80000000;
const word = (v: unknown) => typeof v === 'string' && v.length > 0 && v.length <= 40;
/** Each order's fields by kind (mirrors `Command` in sim/world.ts): n a whole number, s a short string, b a flag, ? optional. */
const FIELDS: Record<string, Record<string, string>> = {
  move: { x: 'n', y: 'n', queue: 'b?' },
  smart: { x: 'n', y: 'n', target: 'n?', queue: 'b?' },
  rally: { x: 'n', y: 'n', target: 'n?' },
  stop: {},
  hold: {},
  repair: { target: 'n' },
  patrol: { x: 'n', y: 'n', queue: 'b?' },
  build: { type: 's', tx: 'n', ty: 'n', queue: 'b?' },
  train: { type: 's', weapon: 's?', slot: 'n?' },
  arm: { weapon: 's' },
  evolve: {},
  cancel: { slot: 'n?' },
  unqueue: { slot: 'n?', oid: 'n?' },
  unload: { unit: 'n?' },
  ability: { x: 'n?', y: 'n?', name: 's?', target: 'n?' },
  trade: { sell: 's' },
  attack: { x: 'n', y: 'n', target: 'n?', queue: 'b?' },
  resume: {},
};
/** The Bac à sable's own orders, its switches, its inert enemy units and its change of side: one-player matches (and their replays) only, never online. */
const SANDBOX_FIELDS: Record<string, Record<string, string>> = { sandbox: { tool: 's', on: 'b' }, dummy: { type: 's', x: 'n', y: 'n' }, camp: {} };
const SANDBOX_TOOLS = ['unlimited', 'instant', 'reveal'];

/**
 * Whether an order has the shape the simulation expects; anything else never reaches it. `sandbox`: the Bac à sable's
 * own orders are allowed too. `replay`: an AI giving up too (a replay file, the simulation; never from the network,
 * where nobody gives up a game between friends).
 */
export function commandOk(c: unknown, sandbox = false, replay = false): boolean {
  if (!isRecord(c) || typeof c.kind !== 'string') return false;
  const fields = sandbox && Object.hasOwn(SANDBOX_FIELDS, c.kind) ? SANDBOX_FIELDS[c.kind] : replay && c.kind === 'resign' ? {} : Object.hasOwn(FIELDS, c.kind) ? FIELDS[c.kind] : null;
  if (!fields) return false;
  if (!Array.isArray(c.ids) || c.ids.length > MAX_IDS || !c.ids.every(int)) return false;
  if (c.kind === 'trade' && c.sell !== 'minerals' && c.sell !== 'energy') return false;
  // One of a Pod's 8 places (addonSlots), and only for an add-on: the simulation checks that.
  if (c.kind === 'train' && c.slot !== undefined && !(int(c.slot) && c.slot >= 0 && c.slot < 8)) return false;
  if (c.kind === 'sandbox' && !SANDBOX_TOOLS.includes(c.tool as string)) return false;
  // An order taken out of a list is named one way only: its place or its number (Codex 29/11).
  if (c.kind === 'unqueue' && (c.slot === undefined) === (c.oid === undefined)) return false;
  // An order's number: from 1 up (World.setOrder counts them so).
  if (c.kind === 'unqueue' && c.oid !== undefined && !(int(c.oid) && (c.oid as number) >= 1)) return false;
  // Both coordinates or neither (an aimed power).
  if ((c.x === undefined) !== (c.y === undefined)) return false;
  // Nothing more than the kind declares: a `queue` on an order without one would be read all the same (World.step).
  // A field left undefined is no field: over the wire it is gone, so locally too.
  if (Object.keys(c).some((k) => c[k] !== undefined && k !== 'kind' && k !== 'player' && k !== 'ids' && !Object.hasOwn(fields, k))) return false;
  return Object.entries(fields).every(([k, t]) => {
    const v = c[k];
    if (t.endsWith('?') && v === undefined) return true;
    return t[0] === 'n' ? int(v) : t[0] === 's' ? word(v) : typeof v === 'boolean';
  });
}
