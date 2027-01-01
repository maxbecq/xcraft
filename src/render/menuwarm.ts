import type { Faction } from '../data';
import { reading } from './kept';
import { type LateWarm, SPELLS } from './prewarm';

/** The preparation waits until the player has left the menu alone this long (ms). */
export const QUIET_MS = 1000;
/** Past this many programs held it stops for good, a match's two camps done twice over: each holds memory until the page is left (1.9 GB in all there, the match itself 4.5). */
export const MAX_PROGRAMS = 1400;
const ACTS = ['pointermove', 'pointerdown', 'wheel', 'keydown'] as const;

/** What the menu's choices change in a match's programs: its camps, and whether its map has a fog (the Sanctuaire's alone). */
export interface Choice {
  camps: Faction[];
  haze: boolean;
}
/** A thing to make ready: a type with its owner's seat, or the spells of the camps (SPELLS). */
type Item = [string, number];

export interface MenuWarm {
  gl: WebGL2RenderingContext;
  /** What may be played, the likeliest first: the menu's present choice, then the last camps played. */
  plans: () => Choice[];
  /** A choice's types, in the order a match needs them. */
  items: (c: Choice) => Item[];
  late: (c: Choice) => Pick<LateWarm, 'first' | 'step'>;
  load: (type: string) => Promise<unknown>;
  /** A type made ready: what it held that only a match needs is let go. */
  drop: () => void;
  /** How many programs are held. */
  held: () => number;
}

/** A thing already made is not made again when the choice comes back to it. The spells are the camps' together. */
const keyOf = (c: Choice, item: Item) => `${item === SPELLS ? [...new Set(c.camps)].sort().join('+') : item[0]}${c.haze ? '~' : ''}`;

/**
 * Backlog 764: the match's programs made while the player is in the menu, so that the browser and the
 * graphics driver hold them already when the match, a page of its own, asks for them again. Made in play only, as
 * LateWarm does, the first game after an update stood still 12 s in all over its first 80 (haute, MacBook).
 * One type at a time: its models loaded, then a step of LateWarm a frame, each once the graphics chip has done with the
 * last one (a click never waits for more than one), none while the player acts. Before each type the choice is asked
 * again: a new one turns the preparation round at once, what is made already kept. What is not reached is left to the match.
 */
export async function warmInMenu(o: MenuWarm): Promise<void> {
  const { gl } = o;
  let acted = -Infinity;
  for (const k of ACTS) window.addEventListener(k, () => (acted = performance.now()), { capture: true, passive: true });
  const frame = () => new Promise((r) => requestAnimationFrame(r)); // none while the page is hidden
  /** The last step's work on the graphics chip, under way. */
  let sync: WebGLSync | null = null;
  /** Canvases waiting to be read (kept.ts). */
  let unread = 0;
  const busy = () => {
    if (unread) return true;
    if (!sync || (!gl.isContextLost() && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED)) return !!sync;
    gl.deleteSync(sync);
    sync = null;
    return false;
  };
  // three asks every 10 ms whether its programs are linked: the page then waits for all the graphics chip has under way.
  // Answered no here until that is done.
  const ask = gl.getProgramParameter.bind(gl);
  const COMPLETION_STATUS = gl.getExtension('KHR_parallel_shader_compile')?.COMPLETION_STATUS_KHR;
  gl.getProgramParameter = (p: WebGLProgram, what: number) => (what === COMPLETION_STATUS && busy() ? false : ask(p, what));
  // A canvas is read once all asked of the graphics chip so far is done, and before the next step.
  reading.turn = async () => {
    unread++;
    await frame();
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    while (done && !gl.isContextLost() && gl.getSyncParameter(done, gl.SYNC_STATUS) !== gl.SIGNALED) await frame();
    gl.deleteSync(done);
    unread--;
  };
  const calm = async () => {
    do await frame();
    while (performance.now() - acted < QUIET_MS || busy());
  };
  const made = new Set<string>();
  const next = (): [Choice, Item] | null => {
    for (const c of o.plans()) for (const item of o.items(c)) if (!made.has(keyOf(c, item))) return [c, item];
    return null;
  };
  while (o.held() < MAX_PROGRAMS) {
    await calm();
    const todo = next();
    if (!todo) {
      await new Promise((r) => setTimeout(r, 500)); // all made: until the choice changes
      continue;
    }
    const [choice, item] = todo;
    made.add(keyOf(choice, item));
    if (item !== SPELLS) await o.load(item[0]).catch(() => {}); // a file missing: left to the match
    const late = o.late(choice);
    late.first([item]);
    for (;;) {
      await calm();
      if (!late.step()) break;
      sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    }
    o.drop();
  }
}
