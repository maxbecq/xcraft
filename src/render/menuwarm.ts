import { type LateWarm, priceOf, SPELLS, techDepth } from './prewarm';

/** The preparation waits until the player has left the menu alone this long (ms). */
export const QUIET_MS = 1000;
const ACTS = ['pointermove', 'pointerdown', 'wheel', 'keydown'] as const;

/**
 * On trial (backlog 764): the match's programs made while the player is in the menu, so that the browser and the
 * graphics driver hold them already when the match, a page of its own, asks for them again. Made in play only, as
 * LateWarm does, the first game after an update stood still 12 s in all over its first 80 (haute, MacBook).
 * One type at a time: its models loaded, then a step of LateWarm a frame, each once the graphics chip has done with the
 * last one (a click never waits for more than one), none while the player acts. What is not reached is left to the match.
 */
export async function warmInMenu(late: Pick<LateWarm, 'first' | 'step'>, gl: WebGL2RenderingContext, types: [string, number][], atStart: Set<string>, load: (type: string) => Promise<unknown>, told?: (done: number) => void): Promise<void> {
  let acted = -Infinity;
  for (const k of ACTS) window.addEventListener(k, () => (acted = performance.now()), { capture: true, passive: true });
  const frame = () => new Promise((r) => requestAnimationFrame(r)); // none while the page is hidden
  /** The last step's work on the graphics chip, under way. */
  let sync: WebGLSync | null = null;
  const busy = () => {
    if (!sync || (!gl.isContextLost() && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED)) return !!sync;
    gl.deleteSync(sync);
    sync = null;
    return false;
  };
  const calm = async () => {
    do await frame();
    while (performance.now() - acted < QUIET_MS || busy());
  };
  const ready = async (items: [string, number][]) => {
    late.first(items);
    for (;;) {
      await calm();
      if (!late.step()) return;
      sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    }
  };
  // What a match can show soonest first, as LateWarm's own order; last what stands there from the start (`atStart`), made behind the loading screen anyway.
  const rank = (t: string) => (atStart.has(t) ? 1e9 : 0) + techDepth(t) * 1e6 + priceOf(t);
  const soonest = [...types].sort((a, b) => rank(a[0]) - rank(b[0]));
  for (const [i, item] of soonest.entries()) {
    if (i === soonest.findIndex(([t]) => atStart.has(t))) await ready([SPELLS]);
    await calm();
    await load(item[0]).catch(() => {}); // a file missing: left to the match
    await ready([item]);
    told?.(i + 1);
  }
}
