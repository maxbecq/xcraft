import type { WebGLRenderer } from 'three';

const KEY = 'xcraft.debug';
/** The key of the measures' own box, merged into the debug mode's. */
const REC_KEY = 'xcraft.perfrec';
/** A frame this long is a freeze (ms). */
const FREEZE = 100;
/** Frame times kept for the averages and the worst (ms). */
const WINDOW = 3000;

/**
 * Debug mode. A readout, a thin monospace line at the top of the screen: frame rate, frame time (average and worst
 * over the last seconds), freezes, skipped frames, simulation ticks per second, draw calls and triangles. And, under
 * the loading bar, what is loading (`loading`; the user, 06/12: one debug option, merged with the readout's). And the
 * game's measures recorded, to save at its end (perfrec.ts): the one box for all three.
 * On with `?debug` or the Options box (kept for this browser, under the readout's key of always: those who had it
 * keep it); a click on the line resets its counters. Off, it costs one test a frame.
 */
/** A file's name as said under the loading bar: its path in the game, without the address nor the query. */
export function fileName(url: string): string {
  const u = new URL(url, 'http://x/');
  const path = decodeURIComponent(u.pathname);
  return u.protocol === 'blob:' ? 'blob (décodé en mémoire)' : path.replace(/^.*?\/(models|hd|icons|textures|sounds|sfx|assets|fonts)\//, '$1/').replace(/^\/(xcraft\/)?/, '');
}

export class PerfHud {
  private el: HTMLElement | null = null;
  /** Recent frames: when each ended and how long it took (ms). */
  private frames: { at: number; ms: number; tick: number }[] = [];
  private last = 0;
  private painted = 0;
  private freezes = 0;
  private skipped = 0;
  private worst = 0;

  constructor(private readonly renderer: WebGLRenderer) {
    let stored = false;
    try {
      // The former second box, « Enregistrer les performances de chaque partie » (xcraft.perfrec), is this one now
      // (the user, 06/12: the debug box alone gave no measures to save): who had it ticked has the debug mode.
      if (localStorage.getItem(REC_KEY) === '1') localStorage.setItem(KEY, '1');
      localStorage.removeItem(REC_KEY);
      stored = localStorage.getItem(KEY) === '1';
    } catch {
      // private browsing: only ?debug turns it on
    }
    if (new URLSearchParams(location.search).has('debug') || stored) this.show(true);
  }

  /** Whether the debug mode is on: the game's measures are recorded with it (perfrec.ts). */
  get on(): boolean {
    return !!this.el;
  }

  /** The Options box. */
  field(): string {
    return `<fieldset class="options"><legend>Débogage</legend><label><input type="checkbox" data-k="debug"${this.el ? ' checked' : ''}> Mode debug : mesures de performance en haut de l'écran, détail des chargements, et un fichier de mesures de la partie à enregistrer depuis le menu pause ou l'écran de fin (réglage gardé pour les parties suivantes)</label></fieldset>`;
  }

  /** Turned on or off from the Options box, and kept for this browser. */
  toggle(on: boolean): void {
    try {
      localStorage.setItem(KEY, on ? '1' : '0');
    } catch {
      // private browsing: on for this page only
    }
    this.show(on);
  }

  /** What is loading now, said under the loading bar (index.html, #loading) at the game's launch and a match's;
   * nothing unless the debug mode is on. */
  loading(what: string, kind: 'debug' | 'debug-file' = 'debug'): boolean {
    if (!this.el) return false;
    const box = document.getElementById('loading');
    if (!box) return false;
    // The step's line first, the file's under it, whichever comes first.
    if (!box.querySelector('.debug')) box.appendChild(Object.assign(document.createElement('div'), { className: 'debug' }));
    const line = box.querySelector(`.${kind}`) ?? box.appendChild(Object.assign(document.createElement('div'), { className: kind }));
    line.textContent = what;
    return true;
  }

  /** The file that has just come in (a model, a texture, a sound, a script), on a second line under the step's (the
   * user, 07/12: « indiquer sur une seconde ligne quel est le fichier chargé en ce moment »); until the loading screen
   * is gone. The browser's own list of files fetched: every kind, whoever asked for it. */
  private watchFiles(): void {
    if (this.files || typeof PerformanceObserver === 'undefined') return;
    try {
      this.files = new PerformanceObserver((list) => {
        const last = list.getEntries().at(-1);
        if (last && !this.loading(fileName(last.name), 'debug-file')) this.stopFiles();
      });
      this.files.observe({ type: 'resource', buffered: true });
    } catch {
      this.files = undefined; // no resource timing here: the step's line only
    }
  }
  private files?: PerformanceObserver;
  private stopFiles(): void {
    this.files?.disconnect();
    this.files = undefined;
  }

  private show(on: boolean): void {
    if (on === !!this.el) return;
    // Draw calls and triangles add up over every pass of a frame, so the counts are reset by hand (frame()).
    this.renderer.info.autoReset = !on;
    if (!on) {
      this.stopFiles();
      this.el?.remove();
      this.el = null;
      return;
    }
    this.el = document.body.appendChild(document.createElement('div'));
    this.el.className = 'perf';
    this.el.title = 'Clic : remettre les compteurs à zéro';
    this.el.onclick = () => this.reset();
    this.reset();
    this.watchFiles();
  }

  private reset(): void {
    this.frames = [];
    this.freezes = this.skipped = this.worst = 0;
    this.last = 0;
  }

  private place(el: HTMLElement): void {
    const { width, height } = el.getBoundingClientRect();
    if (!width || !height) return;
    const { marginLeft, marginRight, marginTop } = getComputedStyle(el);
    const safeLeft = parseFloat(marginLeft);
    const safeTop = parseFloat(marginTop);
    const left = safeLeft + 8;
    const right = innerWidth - parseFloat(marginRight) - 8;
    const top = safeTop + 4;
    const gap = 4;
    const controls = Array.from(document.querySelectorAll('.hud-bar, .tools, .tools [data-t="menu"], .god-bar'),
      (control) => control.getBoundingClientRect())
      .filter((rect) => rect.width && rect.height && rect.right > left && rect.left < right && rect.bottom + gap > top)
      .sort((a, b) => a.left - b.left);

    // Try the top edge and the row below each control because the available gaps depend on the layout and UI scale.
    const rows = [top, ...controls.map((rect) => rect.bottom + gap)].sort((a, b) => a - b);
    for (const y of rows) {
      let x = left;
      for (const rect of controls) {
        if (y >= rect.bottom + gap || y + height + gap <= rect.top) continue;
        if (x + width + gap <= rect.left) break;
        x = Math.max(x, rect.right + gap);
      }
      if (x + width > right) continue;
      el.style.left = `${x - safeLeft}px`;
      el.style.top = `${y - safeTop}px`;
      return;
    }
  }

  /** Once a frame, after drawing; `tick` is the simulation's. */
  frame(tick: number): void {
    if (!this.el) return;
    const now = performance.now();
    const info = this.renderer.info.render;
    const calls = info.calls;
    const triangles = info.triangles;
    this.renderer.info.reset();
    if (this.last) {
      const ms = now - this.last;
      this.frames.push({ at: now, ms, tick });
      // The display's own pace: the shortest frames seen lately (60 Hz, 120 Hz…).
      const sorted = this.frames.map((f) => f.ms).sort((a, b) => a - b);
      const target = sorted[Math.floor(sorted.length * 0.05)];
      if (ms > FREEZE) this.freezes++;
      else if (this.frames.length > 30 && ms > target * 1.5) this.skipped++;
    }
    this.last = now;
    while (this.frames.length && this.frames[0].at < now - WINDOW) this.frames.shift();
    if (now - this.painted < 250 || this.frames.length < 2) return;
    this.painted = now;
    const second = this.frames.filter((f) => f.at >= now - 1000);
    const fps = second.length / ((now - second[0].at + second[0].ms) / 1000);
    const avg = this.frames.reduce((s, f) => s + f.ms, 0) / this.frames.length;
    const worst = Math.max(...this.frames.map((f) => f.ms));
    this.worst = Math.max(this.worst, worst);
    const tps = ((tick - second[0].tick) * 1000) / (now - second[0].at + second[0].ms);
    this.el.textContent =
      `${fps.toFixed(0)} i/s · ${avg.toFixed(1)} ms (pire ${worst.toFixed(0)}, max ${this.worst.toFixed(0)})\n` +
      `gels ${this.freezes} · sautées ${this.skipped} · ${tps.toFixed(0)} ticks/s · ${calls} appels · ${(triangles / 1000).toFixed(0)} k tri`;
    this.place(this.el);
  }
}
