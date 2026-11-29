/**
 * At launch, on computers set to the haute level: offers once the HD pack and keeping the game's files on this
 * device. « Activer » ticks the HD option, asks for durable storage and fetches the pack in the background;
 * « Plus tard » (or Échap) asks again a week later at the soonest; « Non merci » never again. Per device.
 */
import { HD_KEY, wantsHd } from '../render/hd';
import type { Quality } from '../quality';
import { askPersist } from '../storage';
import { showHome } from './menus';

const OFFER_KEY = 'xcraft.hdoffer';
const WEEK = 7 * 24 * 3600 * 1000;

/** 'never', or the time of the last « Plus tard ». */
function asked(): string | null {
  try {
    return localStorage.getItem(OFFER_KEY);
  } catch {
    return 'never'; // storage blocked: nothing could be remembered, so no offer at every launch
  }
}
function remember(v: string): void {
  try {
    localStorage.setItem(OFFER_KEY, v);
  } catch {
    // private browsing: asked again next time
  }
}

export async function offerHd(level: Quality, touch: boolean): Promise<void> {
  if (level !== 'haute' || touch || wantsHd()) return;
  const before = asked();
  if (before === 'never' || before === 'done' || (before && Date.now() - Number(before) < WEEK)) return;
  // The home menu as it is now: if the player has moved on (a match being set up) by the time the manifest comes, no offer.
  const home = document.querySelector<HTMLElement>('.menu [data-m="new"]');
  if (!home) return;
  let manifest: { hdBytes?: number; files?: Record<string, string> };
  try {
    manifest = await (await fetch(`${import.meta.env.BASE_URL}asset-manifest.json`, { cache: 'no-store' })).json();
  } catch {
    return; // dev server, or offline: no pack to offer
  }
  const pack = Object.keys(manifest.files ?? {}).filter((f) => f.startsWith('hd/'));
  if (!pack.length) return;
  const menu = home.closest<HTMLElement>('.menu');
  if (!home.isConnected || !menu || document.body.classList.contains('hd-offer')) return;
  const mb = Math.round((manifest.hdBytes ?? 0) / 1e6);
  // Safari (macOS and iOS) clears a site's storage after 7 days without a visit, unless the game is installed.
  const safari = /^((?!chrome|chromium|android|crios|fxios|edg).)*safari/i.test(navigator.userAgent);
  const installed = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches || (navigator as { standalone?: boolean }).standalone === true;
  const note = 'margin:0 0 12px;max-width:440px;font:14px var(--ui);letter-spacing:0;text-transform:none;line-height:1.45';
  menu.className = 'menu';
  menu.setAttribute('role', 'dialog');
  menu.setAttribute('aria-labelledby', 'hd-offer-title');
  menu.innerHTML = `<h2 id="hd-offer-title">Graphismes HD</h2>
    <div style="${note}">Votre ordinateur tourne en qualité haute : le jeu peut afficher des textures quatre fois plus fines (Humains, Isdaris et décor pour l’instant).
      Téléchargement : ${mb ? `environ ${mb} Mo` : 'quelques dizaines de Mo'}, une seule fois.</div>
    <div style="${note};opacity:.75">Les fichiers du jeu seront gardés sur cet appareil : les parties suivantes se chargent sans les retélécharger, et le navigateur ne les efface pas s’il manque de place${safari && !installed ? '. Safari peut tout de même les effacer après 7 jours sans visite, sauf si le jeu est installé (Partager → Sur l’écran d’accueil, ou Fichier → Ajouter au Dock)' : ''}.</div>
    <div class="row">
      <button data-hd="yes">Activer</button>
      <button data-hd="later">Plus tard</button>
      <button data-hd="no">Non merci</button>
    </div>`;
  document.body.classList.add('hd-offer');
  const close = (choice: string) => {
    document.removeEventListener('keydown', key, true);
    document.body.classList.remove('hd-offer');
    menu.removeAttribute('role');
    menu.removeAttribute('aria-labelledby');
    if (choice === 'yes') {
      remember('done');
      try {
        localStorage.setItem(HD_KEY, '1');
      } catch {
        // private browsing: HD for this page's next match only
      }
      void askPersist();
      // The pack fetched now, one file after another, so the first HD match does not wait for it (the service
      // worker keeps it); it takes effect from the next match.
      // Unticked meanwhile (Options): it stops, and what was kept goes.
      void (async () => {
        for (const f of pack) {
          if (!wantsHd()) break;
          await fetch(`${import.meta.env.BASE_URL}${f}`).catch(() => {});
        }
        if (!wantsHd() && 'caches' in window) await caches.delete('xcraft-hd').catch(() => false);
      })();
    } else remember(choice === 'no' ? 'never' : String(Date.now()));
    showHome();
  };
  const key = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    close('later');
  };
  document.addEventListener('keydown', key, true);
  menu.onclick = (e) => {
    const choice = (e.target as HTMLElement).closest<HTMLElement>('[data-hd]')?.dataset.hd;
    if (choice) close(choice);
  };
  menu.querySelector<HTMLElement>('[data-hd="yes"]')?.focus();
}
