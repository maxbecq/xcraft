import type { WebGLRenderer } from 'three';
import { DA } from './da';

/** A frame this far from the one before is a spike worth its context (ms). */
const SPIKE = 50;
/** Spikes kept with their details: the first ones, then only the worst. */
const MAX_SPIKES = 200;
/** Frame interval buckets (ms) for the histogram. */
const BUCKETS = [17, 25, 34, 50, 100, 250];

/** Between two lines of the memory's course, and two copies of the measures kept in the browser (ms). */
const KEEP_MS = 20_000;
/** Lines of the memory's course kept: full, every other one goes and they come half as often. */
const MAX_COURSE = 240;
/** What befell the page (PerfRecorder.happened): the last ones kept. */
const MAX_EVENTS = 60;
/** Where the measures of the game under way wait, and those of a game that stopped without warning. */
const KEPT_KEY = 'xcraft.mesures.encours';
const RESCUED_KEY = 'xcraft.mesures.recuperees';

/** The measures of the game under way, kept in the browser (false: storage full or blocked). */
export function keepMeasures(text: string, store: Pick<Storage, 'setItem'> = localStorage): boolean {
  try {
    store.setItem(KEPT_KEY, text);
    return true;
  } catch {
    return false;
  }
}

/** The page is left the usual way: its measures are no longer those of a game that stopped by itself. */
export function dropMeasures(store: Pick<Storage, 'removeItem'> = localStorage): void {
  try {
    store.removeItem(KEPT_KEY);
  } catch {
    // storage blocked: nothing was kept either
  }
}

/**
 * At the page's start: the measures of a game that stopped without leaving the page (the browser killed it: on an
 * iPhone, a page that loads again by itself for want of memory), or null. Put aside under their own key, so that the
 * game starting now does not write over them before the player has saved them. Of two games not saved yet, the longer
 * stays (backlog 765: a game stopped after a few seconds took a whole one's place).
 */
export function rescuedMeasures(store: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> = localStorage): string | null {
  try {
    const left = store.getItem(KEPT_KEY);
    const before = store.getItem(RESCUED_KEY);
    if (!left) return before;
    store.removeItem(KEPT_KEY); // first: a storage nearly full has no room for both copies
    if (before && secondsOf(before) > secondsOf(left)) return before;
    try {
      store.setItem(RESCUED_KEY, left);
    } catch {
      // refused all the same: offered this once
    }
    return left;
  } catch {
    return null;
  }
}

/** How long the game of a measures file was recorded (0: cannot be read). */
function secondsOf(text: string): number {
  try {
    return Number(JSON.parse(text).seconds) || 0;
  } catch {
    return 0;
  }
}

/** The rescued measures are saved, or not wanted. */
export function forgetRescued(store: Pick<Storage, 'removeItem'> = localStorage): void {
  try {
    store.removeItem(RESCUED_KEY);
  } catch {
    // storage blocked
  }
}

/** What the game says about the moment of a spike. */
interface SpikeContext {
  tick: number;
  /** Simulation steps run this frame (more than one: it was catching up). */
  ticks: number;
  /** Units drawn on screen. */
  units: number;
  /** The camera moved since the frame before. */
  moving: boolean;
  /** What happened in the simulation steps of this frame (deaths, buildings done…), by kind. */
  events?: Record<string, number>;
  /** Everything alive in the match, and the effect particles flying. */
  entities?: number;
  particles?: number;
}

/** What a frame knows of itself when it ends (the rest is worked out only for a spike). */
type FrameFacts = Pick<SpikeContext, 'tick' | 'ticks' | 'events' | 'entities' | 'particles'>;

/** A frame's work, kept until the next frame shows whether it came late. */
interface FrameDone {
  facts: FrameFacts;
  start: number;
  work: number;
  steps: Record<string, number>;
  freed: number;
  programs: number;
  /** The new programs' materials (shader compiles hold a frame up). */
  compiled: string[];
  textures: number;
  moving: boolean;
  calls: number;
  triangles: number;
  /** Our own work after the timed steps, in the same callback (the debug line, a save): part of `outside` (ms). */
  tail: number;
}

interface Spike {
  /** Seconds since recording began. */
  t: number;
  /** Time from this frame's start to the next one's (ms). */
  gap: number;
  /** Our own work in this frame (ms), and by step. */
  work: number;
  steps: Record<string, number>;
  /** Time between the end of this frame's work and the start of the next: the browser's own (GC, compositing, other tasks) and the wait for the display's next refresh. */
  outside: number;
  /** `outside`, told apart: our own work after the timed steps (`tail`), how late the next frame's callback ran after
   * the display called for it (`late`: other tasks before ours), and the slow input handlers the browser saw in the gap
   * (`input`: kind and ms each, where the browser reports them). The rest is the wait for the display's refresh. */
  tail?: number;
  late?: number;
  input?: string[];
  /** Draw calls and triangles of this frame, every pass counted. */
  calls?: number;
  triangles?: number;
  /** Heap freed during this frame or right after it (MB, Chrome only): a garbage collection ran. */
  gc?: number;
  /** Long tasks the browser saw in this gap (ms each, Chrome only). */
  long?: number[];
  /** Shader programs compiled this frame (their materials), and new textures sent to the GPU. */
  programs?: string;
  textures?: number;
  ctx: SpikeContext;
}

/**
 * Telemetry for real games: off unless asked for (`?perf=rec`, or the Options box, kept for this browser). Times every
 * step of every frame and keeps, for each frame more than 50 ms after the one before, what was going on. At the end
 * of the game its compact JSON can be saved or copied to send. Off, it costs one test a frame.
 */
export class PerfRecorder {
  on = false;
  private t0 = 0;
  private frameStart = 0;
  private lastStart = 0;
  private lastEnd = 0;
  private stepStart = 0;
  private steps: Record<string, number> = {};
  /** Per step: total and worst (ms). */
  private totals: Record<string, { sum: number; max: number }> = {};
  private frames = 0;
  private hist = BUCKETS.map(() => 0).concat(0);
  private gaps: number[] = [];
  private spikes: Spike[] = [];
  private spikeCount = 0;
  private heap = 0;
  private gcCount = 0;
  private gcMb = 0;
  private longTasks: { at: number; ms: number }[] = [];
  private inputs: { at: number; ms: number; name: string }[] = [];
  /** When the display called for the frame being timed (requestAnimationFrame's own time). */
  private dueAt = 0;
  private drawn = { calls: 0, triangles: 0, maxCalls: 0, maxTriangles: 0 };
  private ticks = 0;
  private peak = { heap: 0, textures: 0, geometries: 0, programs: 0 };
  /** Milliseconds from the page's start to each stage of loading (`ready`: models in and shaders warmed; `playable`: first picture up). */
  private load: Record<string, number> = {};
  private programs = 0;
  private textures = 0;
  private camera = '';
  private prev: FrameDone | null = null;
  private unitsOnScreen: (() => number) | null = null;
  /**
   * The memory's course, a line every 20 s: seconds, tick, entities, particles, then what the renderer holds
   * (textures, geometries, programs), the heap (MB, Chrome only), draw calls and thousands of triangles of that frame.
   * What grows through a game shows here, on a phone too (a page killed for want of memory leaves no other trace).
   */
  private course: number[][] = [];
  private courseEvery = KEEP_MS;
  private courseAt = 0;
  private keptAt = 0;
  /** What befell the page, [seconds, what]: `hidden` and `visible`, `contextLost` and `contextRestored`. A page that ends right after one tells why. */
  private events: [number, string][] = [];
  /** The copies kept in the browser: when the last one was written, how many were refused (storage full or blocked) and when first (seconds). */
  private kept: { last?: string; refused: number; refusedAt?: number } = { refused: 0 };
  /** Called every 20 s while recording, and when the page is hidden or loses its picture: the game keeps the measures so far in the browser (they outlive a page killed). */
  onKeep: (() => void) | null = null;

  constructor(
    private readonly renderer: WebGLRenderer,
    private readonly about: Record<string, unknown>,
    /** The debug mode is on (perf.ts): its one box records the measures too. */
    debug = false,
  ) {
    if (new URLSearchParams(location.search).get('perf') === 'rec' || debug) this.start();
  }

  /** With the debug mode's box (kept for this browser by it, perf.ts). Turned on mid-game, it measures from then. */
  toggle(on: boolean): void {
    if (on && !this.on) this.start();
    this.on = on;
  }

  private start(): void {
    this.on = true;
    this.t0 = performance.now();
    document.addEventListener('visibilitychange', () => {
      this.idle();
      this.happened(document.visibilityState);
    });
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) this.longTasks.push({ at: e.startTime, ms: e.duration });
        if (this.longTasks.length > 64) this.longTasks.splice(0, this.longTasks.length - 64);
      }).observe({ type: 'longtask', buffered: false });
    } catch {
      // only Chrome reports long tasks
    }
    try {
      // Slow input handlers (a click, a pointer move that took over 16 ms): Chrome and Firefox.
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) this.inputs.push({ at: e.startTime, ms: e.duration, name: e.name });
        if (this.inputs.length > 64) this.inputs.splice(0, this.inputs.length - 64);
      }).observe({ type: 'event', durationThreshold: 16, buffered: false } as PerformanceObserverInit);
    } catch {
      // not reported here
    }
  }

  /** A stage of loading reached (kept even when not recording yet: the Options box may turn it on later). */
  loaded(stage: string, inPlay = false): void {
    this.load[stage] ??= Math.round(performance.now());
    if (inPlay) return; // a stage reached in play (the warm-up's rest done): its frame keeps what it compiled
    // What loading itself compiled and sent to the graphics chip is not the first frame's doing.
    this.programs = this.renderer.info.programs?.length ?? 0;
    this.textures = this.renderer.info.memory.textures;
  }

  /** The display's own time for the frame about to be timed. */
  due(at: number): void {
    this.dueAt = at;
  }

  /** At the very end of the frame's callback: what ran after the timed steps. */
  tail(): void {
    if (this.on && this.prev) this.prev.tail = performance.now() - this.lastEnd;
  }

  /** A frame not timed (paused, or the tab hidden): the next one is no spike. */
  idle(): void {
    this.lastStart = this.lastEnd = 0;
    this.prev = null;
  }

  /** Something befell the page, written down; the page hidden or its picture lost, the measures are kept at once: it may end there. */
  happened(what: string): void {
    if (!this.on || this.closed) return;
    this.events.push([Math.round((performance.now() - this.t0) / 1000), what]);
    if (this.events.length > MAX_EVENTS) this.events.shift();
    if (this.ticks && (what === 'hidden' || what === 'contextLost')) this.onKeep?.(); // (still loading: nothing to keep)
  }

  /**
   * The measures so far kept in the browser. Refused, they are kept without their details, short enough to take the
   * place of the copy before, and say so. True the first time one is refused: the player is told once.
   */
  keep(extra: Record<string, unknown>, store?: Pick<Storage, 'setItem'>): boolean {
    const keptAt = new Date().toISOString();
    let written = keepMeasures(this.report({ ...extra, keptAt }), store);
    const refused = !written;
    if (refused) {
      this.kept.refused++;
      this.kept.refusedAt ??= Math.round((performance.now() - this.t0) / 1000);
      written = keepMeasures(this.report({ ...extra, keptAt }, true), store);
    }
    if (written) this.kept.last = keptAt;
    return refused && this.kept.refused === 1;
  }

  /** The game is over, its last frame measured: the frames drawn behind the end banner are not the game's (the
   * measures are saved from there by a button, whenever the player clicks it). */
  close(): void {
    this.closedAt ??= performance.now();
    this.idle();
  }
  private closedAt?: number;
  private get closed(): boolean {
    return this.closedAt !== undefined;
  }

  /** At the start of a frame's work: the time since the one before tells whether that one was a spike. */
  begin(): void {
    if (!this.on) return;
    const now = performance.now();
    const gap = this.lastStart && !this.closed ? now - this.lastStart : 0;
    if (gap) {
      this.frames++;
      this.gaps.push(gap);
      if (this.gaps.length > 100000) this.gaps.splice(0, 50000); // about half an hour at 60 a second: keep the recent half
      const b = BUCKETS.findIndex((x) => gap < x);
      this.hist[b < 0 ? BUCKETS.length : b]++;
    }
    if (gap > SPIKE && this.prev && this.unitsOnScreen) {
      // A collection between the two frames shows here, before the next frame's own.
      const heap = heapNow();
      this.spike(gap, now - this.lastEnd, this.prev, this.unitsOnScreen(), this.heap > heap ? (this.heap - heap) / 1048576 : 0, this.dueAt ? now - this.dueAt : 0);
    }
    // Draw calls and triangles add up over every pass of the frame: counted by hand, from here.
    this.renderer.info.autoReset = false;
    this.renderer.info.reset();
    this.frameStart = this.stepStart = now;
    this.steps = {};
  }

  /** The step just done, timed from the last mark (ms; a name may come back, it adds up). */
  lap(name: string): void {
    if (!this.on) return;
    const now = performance.now();
    this.steps[name] = (this.steps[name] ?? 0) + now - this.stepStart;
    this.stepStart = now;
  }

  /** A step timed apart, inside another (the fog inside the simulation). */
  add(name: string, ms: number): void {
    if (this.on) this.steps[name] = (this.steps[name] ?? 0) + ms;
  }

  /**
   * At the end of a frame's work. `facts` are taken now: the game clears its counts for the next frame right after.
   * `unitsOnScreen`, costlier, is only asked for if the next frame comes late.
   */
  end(cameraAt: string, facts: FrameFacts, unitsOnScreen: () => number): void {
    if (!this.on || this.closed) return;
    const now = performance.now();
    this.unitsOnScreen = unitsOnScreen;
    for (const [k, ms] of Object.entries(this.steps)) {
      const t = (this.totals[k] ??= { sum: 0, max: 0 });
      t.sum += ms;
      t.max = Math.max(t.max, ms);
    }
    const heap = heapNow();
    const freed = this.heap > heap ? (this.heap - heap) / 1048576 : 0;
    if (freed > 0.5) {
      this.gcCount++;
      this.gcMb += freed;
    }
    this.heap = heap;
    const info = this.renderer.info;
    const programs = info.programs?.length ?? 0;
    const textures = info.memory.textures;
    const { calls, triangles } = info.render;
    this.drawn.calls += calls;
    this.drawn.triangles += triangles;
    this.drawn.maxCalls = Math.max(this.drawn.maxCalls, calls);
    this.drawn.maxTriangles = Math.max(this.drawn.maxTriangles, triangles);
    this.ticks += facts.ticks;
    this.peak = { heap: Math.max(this.peak.heap, heap), textures: Math.max(this.peak.textures, textures), geometries: Math.max(this.peak.geometries, info.memory.geometries), programs: Math.max(this.peak.programs, programs) };
    this.prev = {
      facts,
      start: this.frameStart,
      work: now - this.frameStart,
      steps: this.steps,
      freed,
      programs: Math.max(0, programs - this.programs),
      compiled: programs > this.programs ? info.programs!.slice(this.programs).map((p) => (p as unknown as { name: string }).name) : [],
      textures: Math.max(0, textures - this.textures),
      moving: cameraAt !== this.camera,
      calls,
      triangles,
      tail: 0,
    };
    this.camera = cameraAt;
    this.programs = programs;
    this.textures = textures;
    this.lastStart = this.frameStart;
    this.lastEnd = now;
    if (now - this.courseAt >= this.courseEvery) {
      this.courseAt = now;
      this.course.push([Math.round((now - this.t0) / 1000), facts.tick, facts.entities ?? 0, facts.particles ?? 0, textures, info.memory.geometries, programs, Math.round(heap / 1048576), calls, Math.round(triangles / 1000)]);
      if (this.course.length > MAX_COURSE) {
        this.course = this.course.filter((_, i) => i % 2 === 0);
        this.courseEvery *= 2;
      }
    }
    if (now - this.keptAt >= KEEP_MS) {
      this.keptAt = now;
      this.onKeep?.();
    }
  }

  /** The frame before came this late: what it did, and what the browser did after it. */
  private spike(gap: number, outside: number, f: FrameDone, units: number, freedAfter: number, late: number): void {
    this.spikeCount++;
    const r = (x: number) => Math.round(x * 10) / 10;
    const long = this.longTasks.filter((l) => l.at + l.ms > f.start && l.at < f.start + gap).map((l) => Math.round(l.ms));
    const spike: Spike = {
      t: r((f.start - this.t0) / 1000),
      gap: r(gap),
      work: r(f.work),
      steps: Object.fromEntries(Object.entries(f.steps).filter(([, ms]) => ms >= 1).map(([k, ms]) => [k, r(ms)])),
      outside: r(outside),
      ctx: { ...f.facts, units, moving: f.moving },
    };
    if (f.freed + freedAfter > 0.5) spike.gc = r(f.freed + freedAfter);
    if (long.length) spike.long = long;
    const input = this.inputs.filter((l) => l.at + l.ms > f.start && l.at < f.start + gap).map((l) => `${l.name} ${Math.round(l.ms)}`);
    if (input.length) spike.input = input;
    if (f.tail >= 1) spike.tail = r(f.tail);
    if (late >= 1) spike.late = r(late);
    spike.calls = f.calls;
    spike.triangles = f.triangles;
    if (f.programs) spike.programs = f.compiled.join(',');
    if (f.textures) spike.textures = f.textures;
    if (this.spikes.length < MAX_SPIKES) this.spikes.push(spike);
    else {
      // Full: the mildest one gives way.
      let i = 0;
      for (let j = 1; j < this.spikes.length; j++) if (this.spikes[j].gap < this.spikes[i].gap) i = j;
      if (this.spikes[i].gap < spike.gap) this.spikes[i] = spike;
    }
  }

  /** Everything recorded, small enough to paste. `short`: without the memory's course and the spikes' details. */
  report(extra: Record<string, unknown> = {}, short = false): string {
    const sorted = [...this.gaps].sort((a, b) => a - b);
    const q = (p: number) => Math.round((sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] ?? 0) * 10) / 10;
    const r = (x: number) => Math.round(x * 100) / 100;
    return JSON.stringify({
      v: 1,
      ...this.about,
      ...extra,
      da: DA, // the other art direction (da.ts) was on
      device: device(this.renderer),
      seconds: Math.max(0, Math.round(((this.closedAt ?? performance.now()) - this.t0) / 1000)), // 0: turned on once the game was over
      frames: this.frames,
      /** Simulation steps timed (the `sim` step's total over them is its cost per tick). */
      simTicks: this.ticks,
      load: this.load,
      draw: { calls: Math.round(this.drawn.calls / Math.max(1, this.frames)), maxCalls: this.drawn.maxCalls, triangles: Math.round(this.drawn.triangles / Math.max(1, this.frames)), maxTriangles: this.drawn.maxTriangles },
      /** Peaks: JavaScript heap (MB, Chrome only, else 0), and what the renderer holds on the graphics chip. */
      memory: { heapMb: Math.round(this.peak.heap / 1048576), textures: this.peak.textures, geometries: this.peak.geometries, programs: this.peak.programs },
      gap: { p50: q(0.5), p90: q(0.9), p99: q(0.99), max: q(1) },
      hist: Object.fromEntries(this.hist.map((n, i) => [i < BUCKETS.length ? `<${BUCKETS[i]}` : `>=${BUCKETS[BUCKETS.length - 1]}`, n])),
      steps: Object.fromEntries(Object.entries(this.totals).map(([k, t]) => [k, { avg: r(t.sum / Math.max(1, this.frames)), max: r(t.max) }])),
      gc: { count: this.gcCount, mb: Math.round(this.gcMb) },
      /** By line: seconds, tick, entities, particles, textures, geometries, programs, heap MB, draw calls, thousands of triangles. */
      course: short ? [] : this.course,
      events: this.events,
      kept: this.kept,
      spikes: this.spikeCount,
      worst: short ? [] : [...this.spikes].sort((a, b) => a.t - b.t),
    });
  }

}

/** JavaScript heap in use (bytes; Chrome only, else 0). */
function heapNow(): number {
  return (performance as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0;
}

function device(renderer: WebGLRenderer): Record<string, unknown> {
  const gl = renderer.getContext();
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const nav = navigator as Navigator & { deviceMemory?: number };
  return {
    ua: navigator.userAgent,
    gpu: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
    cores: navigator.hardwareConcurrency,
    memory: nav.deviceMemory,
    screen: `${window.innerWidth}x${window.innerHeight}@${devicePixelRatio}`,
    canvas: `${renderer.domElement.width}x${renderer.domElement.height}`,
  };
}
