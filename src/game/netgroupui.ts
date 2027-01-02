import { FACTIONS } from '../data';
import { MAPS } from '../maps';
import { FORFEIT_MS, readRoom, Twice } from '../net';
import { connectGroup, hostStalled, Hub, keyOk, Spoke, type GroupStatus } from '../netmulti';
import type { World } from '../sim/world';
import { countMatch } from '../stats';
import { factions, GROUP_KEYS, MAP, params, PLAYER, slots } from './config';
import { downloadReplay, type Replay } from './replay';
import { leave, page } from './leave';

/**
 * A group game's link (netmulti.ts), and what it says on screen: who the match waits for, a cut with the host, the
 * end when the host leaves. The same face as NetGame, for main.ts.
 */
export class GroupGame {
  readonly banner = document.createElement('div');
  endButtons = '';
  readonly link: ReturnType<typeof connectGroup> | null;
  readonly net: Hub | Spoke | null;
  netStarted = false;
  netOver = false;
  cutSince = 0;
  stalledSince = 0;
  /** No rematch in a group game (kept for main.ts, which reads it for the duel). */
  rematchAsked = true;
  stopNetClock: (() => void) | undefined;
  private warned = '';
  private readonly over = new Twice();
  /** A guest: since when it is linked to a host whose match has not started (0: not counting). */
  private linkedAt = 0;

  /** `onAi`: a seat is now played by an AI, from this very tick, on every page. */
  constructor(private readonly world: World, private readonly record: Replay, private readonly keepGame: () => boolean, onAi: (seat: number) => void) {
    this.banner.className = 'net-banner';
    this.banner.hidden = true;
    document.body.append(this.banner);
    const room = readRoom(params.get('room') ?? '');
    const humans = slots.flatMap((s, i) => (s.control === 'net' ? [i] : []));
    // The seats' keys from the waiting room: the host has every guest's, a guest its own.
    const keys = GROUP_KEYS;
    const keysOk = humans.every((s) => s === 0 || (PLAYER !== 0 && s !== PLAYER) || keyOk(keys[s]));
    // The page's own seat played from here, the host's seat 0 too, the map one this build has and takes so many on.
    const why = !room ? "Ce lien ne contient pas de code de partie valide."
      : !Object.hasOwn(MAPS, params.get('map') ?? '') || !MAP.players.includes(slots.length) ? 'Carte inconnue de cette version du jeu, ou pas pour autant de joueurs : rechargez la page (tous).'
      : !humans.includes(PLAYER) || !humans.includes(0) || String(PLAYER) !== params.get('seat') || !params.has('seed') || !keysOk ? 'Lien de partie incomplet : repassez par le salon.'
      : null;
    this.link = why ? null : connectGroup(PLAYER, room!, humans, slots.length, keys, (s, detail) => this.show(s, detail), slots.map((s) => s.team));
    this.net = this.link?.lock ?? null;
    if (this.net) this.net.onAi = onAi;
    this.banner.addEventListener('click', (e) => {
      const n = (e.target as HTMLElement).closest<HTMLElement>('[data-n]')?.dataset.n;
      if (n === 'replay') downloadReplay(this.record);
      if (n === 'quit') {
        page.leaving = true;
        this.link?.leave();
        leave(() => (location.search = `?map=${MAP.id}`));
      }
    });
    if (why) this.show('error', why);
    else this.show('connecting');
    window.addEventListener('pagehide', () => this.link?.leave());
  }

  private show(status: GroupStatus, detail?: string): void {
    if (this.netOver) return;
    if (status === 'connected') {
      if (!this.netStarted) countMatch('en-ligne', MAP.id, factions[PLAYER]);
      this.netStarted = true;
      this.cutSince = this.stalledSince = 0; // the wait for the host's bundles counts from the new link
      this.banner.hidden = true;
      this.warned = '';
      return;
    }
    // Calling the host again after a cut: watchNet counts it down.
    if (status === 'connecting' && this.netStarted) return;
    if (status === 'reconnecting') {
      this.cutSince ||= performance.now();
      this.linkedAt = 0;
      return; // watchNet says it once the cut lasts
    }
    if (status === 'ended')
      return detail === 'host-left' ? this.endNet('Partie interrompue', "L'hôte a quitté la partie.")
        : detail === 'left' ? this.endNet('Partie terminée pour vous', 'Vous avez quitté la partie : une IA joue votre place.')
        : detail === 'desync' ? this.endNet('Partie terminée pour vous', "Votre partie ne correspondait plus à celle de l'hôte : une IA a pris votre place.")
        : this.endNet('Partie terminée pour vous', 'Votre connexion était trop lente ou coupée : une IA a pris votre place.');
    // Turned away once the match ran (a page reloaded, a seat already handed over): over for this page, said plainly.
    if (status === 'error' && this.netStarted) return this.endNet('Partie terminée pour vous', detail ?? 'Connexion impossible.');
    this.banner.hidden = false;
    this.banner.innerHTML = status === 'connecting'
      ? `<h2>Connexion à la partie…</h2>${detail ? `<p>${detail}</p>` : ''}<button data-n="quit">Annuler</button>`
      : `<h2>Connexion impossible</h2>${detail ? `<p>${detail}</p>` : ''}<button data-n="quit">Menu principal</button>`;
  }

  endNet(title: string, detail: string): void {
    if (this.netOver) return;
    this.netOver = true;
    this.stopNetClock?.();
    this.link?.leave();
    const kept = this.keepGame() ? ' Le replay est enregistré.' : ' Replay non conservé par le navigateur : « Enregistrer le replay » le télécharge.';
    this.banner.hidden = false;
    this.banner.innerHTML = `<h2>${title}</h2><p>${detail}${kept}</p><button data-n="quit">Menu principal</button><button data-n="replay">Enregistrer le replay</button>${this.endButtons}`;
  }

  /** Long waits said, a few times a second (even in a background tab): who the host waits for, or a cut with the host. */
  watchNet(): void {
    if (!this.netStarted || this.netOver || !this.net || this.world.winner !== null) return;
    const say = (text: string) => {
      if (text === this.warned) return;
      this.warned = text;
      this.banner.hidden = !text;
      this.banner.innerHTML = text;
    };
    const now = performance.now();
    const name = (seat: number) => `Joueur ${seat + 1} (${FACTIONS[factions[seat]].name})`;
    if (this.net instanceof Hub) {
      const late = this.net.waiting();
      return say(late.length ? `<h2>En attente…</h2>${late.map((w) => `<p>${name(w.seat)} ${w.started ? 'ne répond plus' : 'charge sa partie'} : une IA le remplace dans ${w.left} s.</p>`).join('')}<button data-n="quit">Quitter la partie</button>` : '');
    }
    if (this.cutSince) {
      const left = Math.ceil((FORFEIT_MS - (now - this.cutSince)) / 1000);
      // Decided twice (net.ts Twice), as the host's own deadlines: a page held up reads what came meanwhile first.
      if (this.over.sure(left <= 0, now)) return this.endNet('Partie interrompue', "La connexion avec l'hôte n'a pas pu être rétablie.");
      return say(`<h2>Connexion à l'hôte coupée</h2><p>Reconnexion… Sans retour de l'hôte, la partie se termine au plus tard dans ${Math.max(0, left)} s.</p><button data-n="quit">Quitter la partie</button>`);
    }
    // Linked to the host, yet no bundle comes: it waits on another seat a while at most, so past that it runs the match no more.
    const since = this.stalledSince || (this.net.started ? 0 : (this.linkedAt ||= now));
    if (this.over.sure(!!since && hostStalled(now, since, this.net.started), now)) return this.endNet('Partie interrompue', "L'hôte ne fait plus avancer la partie.");
    if (!this.net.started) return say(`<h2>En attente de l'hôte…</h2><p>Sa partie se charge.</p><button data-n="quit">Annuler</button>`);
    say(this.stalledSince && now - this.stalledSince > 2000 ? '<h2>En attente des autres joueurs…</h2><button data-n="quit">Quitter la partie</button>' : '');
  }
}
