/**
 * Nouveautés: on the title screen, a version newer than the one seen last offers what changed since (public/changelog.json,
 * one entry per version, newest first). « Lire » opens the list and marks it seen; « Plus tard » (or Échap) asks again at
 * the next visit. A first visit only remembers the version. The home menu's « Nouveautés » shows the whole log.
 */
const SEEN_KEY = 'xcraft.news';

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

function seenVersion(): string | null {
  try {
    return localStorage.getItem(SEEN_KEY);
  } catch {
    return __VERSION__; // storage blocked: nothing remembered, so no window at every visit
  }
}
function markSeen(): void {
  try {
    localStorage.setItem(SEEN_KEY, __VERSION__);
  } catch {
    // private browsing: offered again next time
  }
}

async function loadLog(): Promise<Release[] | null> {
  try {
    const log = await (await fetch(`${import.meta.env.BASE_URL}changelog.json`, { cache: 'no-cache' })).json();
    return Array.isArray(log) ? (log as Release[]) : null;
  } catch {
    return null; // offline and not kept: no window
  }
}

/** At launch, over the home menu: true when the window opened (the HD offer then waits for another visit). */
export async function offerNews(back: () => void): Promise<boolean> {
  const seen = seenVersion();
  if (seen === null) {
    markSeen();
    return false;
  }
  if (compareVersions(__VERSION__, seen) <= 0) return false;
  const log = await loadLog();
  if (!log) return false;
  const news = releasesSince(log, seen, __VERSION__);
  if (!news.length) {
    markSeen();
    return false;
  }
  // The home menu as it is now: the player gone on (a match being set up) by the time the log comes, no window.
  const menu = document.querySelector<HTMLElement>('.menu [data-m="new"]')?.closest<HTMLElement>('.menu');
  if (!menu) return false;
  show(menu, news, back, seen);
  return true;
}

/** The home menu's « Nouveautés »: the whole log, open. */
export async function openNews(menu: HTMLElement, back: () => void): Promise<void> {
  const log = await loadLog();
  if (!log) return alert('Le journal des nouveautés n’a pas pu être chargé.');
  show(menu, releasesSince(log, null, __VERSION__), back, null);
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const day = (d: string) => new Date(`${d}T12:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });

/** `from` the version seen last, shown first folded; null opens the list at once. */
function show(menu: HTMLElement, news: Release[], back: () => void, from: string | null): void {
  const list = news
    .map((r) => `<section><h3>Version ${esc(r.version)} <small>${esc(day(r.date))}</small></h3>${r.sections
      .map((s) => `${s.title ? `<h4>${esc(s.title)}</h4>` : ''}<ul>${s.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`)
      .join('')}</section>`)
    .join('');
  const render = (open: boolean) => {
    menu.innerHTML = `<h2 id="news-title">Nouveautés</h2>${open
      ? `<div class="news-list" tabindex="0">${list}</div><div class="row"><button data-n="close">Fermer</button></div>`
      : `<div class="news-intro">Le jeu est passé de la version ${esc(from!)} à la version ${esc(__VERSION__)} depuis votre dernière visite : ${news.length} mise${news.length > 1 ? 's' : ''} à jour.</div>
        <div class="row"><button data-n="read">Lire</button><button data-n="later">Plus tard</button></div>`}`;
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
    const n = (e.target as HTMLElement).closest<HTMLElement>('[data-n]')?.dataset.n;
    if (n === 'read') {
      markSeen();
      render(true);
    } else if (n === 'later' || n === 'close') close();
  };
  if (!from) markSeen();
  render(!from);
}
