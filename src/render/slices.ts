/** Work that says where it may pause: a generator that yields there and returns what it made. */
export type Steps<T> = Generator<void, T, void>;

/** The work done in one go. */
export function whole<T>(steps: Steps<T>): T {
  let r = steps.next();
  while (!r.done) r = steps.next();
  return r.value;
}

/** The page let draw and answer, a task of its own. Not a timer: a tab opened behind has those held to one a second. */
export const breathe = (): Promise<void> =>
  new Promise((ok) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      ok();
    };
    port2.postMessage(0);
  });

/** The longest the work holds the page before it lets it breathe (a step is not cut short). */
const SLICE_MS = 30;

/** The work done a slice at a time, the page let breathe between them. */
export async function inSlices<T>(steps: Steps<T>): Promise<T> {
  for (;;) {
    const end = performance.now() + SLICE_MS;
    let r;
    do r = steps.next();
    while (!r.done && performance.now() < end);
    if (r.done) return r.value;
    await breathe();
  }
}
