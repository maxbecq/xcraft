/**
 * Nouveautés: the home menu's « Nouveautés » shows what changed, version by version (public/changelog.json, one entry
 * per version, newest first). No window at launch any more (the user's request, 2026-12-06).
 */
export interface Release {
  version: string;
  /** YYYY-MM-DD */
  date: string;
  /** Grouped by side or theme; an empty title for none. */
  sections: { title: string; lines: string[] }[];
}

/** Negative, zero or positive as version a is older, the same or newer than b, part by part as numbers (0.9.99 < 0.9.100). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.'), pb = b.split('.');
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (Number(pa[i]) || 0) - (Number(pb[i]) || 0);
    if (d) return Math.sign(d);
  }
  return 0;
}

/** The releases after `seen` (all of them for null) up to `current`, newest first. */
export function releasesSince(log: Release[], seen: string | null, current: string): Release[] {
  return log
    .filter((r) => (seen === null || compareVersions(r.version, seen) > 0) && compareVersions(r.version, current) <= 0)
    .sort((a, b) => compareVersions(b.version, a.version));
}

async function loadLog(): Promise<Release[] | null> {
  try {
    const log = await (await fetch(`${import.meta.env.BASE_URL}changelog.json`, { cache: 'no-cache' })).json();
    return Array.isArray(log) ? (log as Release[]) : null;
  } catch {
    return null; // offline and not kept: no window
  }
}

/** The home menu's « Nouveautés »: the whole log, open. */
export async function openNews(menu: HTMLElement, back: () => void): Promise<void> {
  const log = await loadLog();
  if (!log) return alert('Le journal des nouveautés n’a pas pu être chargé.');
  show(menu, releasesSince(log, null, __VERSION__), back);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const day = (d: string) => new Date(`${d}T12:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

function show(menu: HTMLElement, news: Release[], back: () => void): void {
  const list = news
    .map((r) => `<section><h3>Version ${esc(r.version)} <small>${esc(day(r.date))}</small></h3>${r.sections
      .map((s) => `${s.title ? `<h4>${esc(s.title)}</h4>` : ''}<ul>${s.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`)
      .join('')}</section>`)
    .join('');
  const render = () => {
    menu.innerHTML = `<h2 id="news-title">Nouveautés</h2><div class="news-list" tabindex="0">${list}</div><div class="row"><button data-n="close">Fermer</button></div>`;
    menu.querySelector<HTMLElement>('button')?.focus();
  };
  const close = () => {
    document.removeEventListener('keydown', key, true);
    menu.removeAttribute('role');
    menu.removeAttribute('aria-labelledby');
    back();
  };
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    close();
  };
  document.addEventListener('keydown', key, true);
  menu.className = 'menu news';
  menu.setAttribute('role', 'dialog');
  menu.setAttribute('aria-labelledby', 'news-title');
  menu.onclick = (e) => {
    if ((e.target as HTMLElement).closest<HTMLElement>('[data-n]')?.dataset.n === 'close') close();
  };
  render();
}
