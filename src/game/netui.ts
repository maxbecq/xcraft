import { BIOMES, type Biome } from '../render/biome';
import { MAPS } from '../maps';
import { connect, FORFEIT_MS, NO_DIRECT, readRoom, Twice, waitVerdict, type NetStatus } from '../net';
import type { World } from '../sim/world';
import { countMatch } from '../stats';
import { factions, MAP, NET_ROLE, params, PLAYER } from './config';
import { downloadReplay, type Replay } from './replay';
import { leave, page } from './leave';

/** After the end, a link cut this long: the other side is taken as gone, and no rematch can be agreed. */
const GONE_AFTER_END_MS = 10_000;
const BLOCKED = "Les deux parties s'attendaient l'une l'autre. Aucun vainqueur.";

/** A network game's link to the other side, and what it says on screen: waiting, cuts, forfeits, the rematch. */
export class NetGame {
  // Network game: a banner while waiting for the other player, or once the link is lost.
  readonly banner = document.createElement('div');
  /** The measures' buttons for the end banner (« Enregistrer à nouveau »), kept up to date by main. */
  endButtons = '';
  readonly link: ReturnType<typeof connect> | null;
  readonly net: ReturnType<typeof connect>['lock'] | null;
  /** The other side has been here: the match runs (before, nobody's clock starts). */
  netStarted = false;
  /** The match ended for the network: a forfeit, or the two games no longer alike. Nothing more is simulated. */
  netOver = false;
  /** Since when the link has been cut, and since when the game has been waiting for the other side's orders (0: not). */
  cutSince = 0;
  stalledSince = 0;
  rematchAsked = false;
  /** The other side gone after the end: no rematch. */
  private gone = false;
  /** It left once its match ended, ours still behind: no rematch once ours ends too. */
  private goneFirst = false;
  /** Its leaving is shown on the end banner. */
  private told = false;
  /** This side ended the match as a win by forfeit. */
  private forfeitWon = false;

  /** The other side claims a win by forfeit, ours having waited on it half that long or more: a block both ways. */
  private blockedBoth(): boolean {
    return !!this.net?.claimed && this.world.winner === null && !!this.stalledSince && performance.now() - this.stalledSince > FORFEIT_MS / 2;
  }
  /** The network game's own clock (it steps the match in a background tab and watches the other side), stopped at the end. */
  stopNetClock: (() => void) | undefined;
  private warned = '';
  private readonly over = new Twice();

  constructor(private readonly world: World, private readonly record: Replay, private readonly biome: Biome, private readonly keepGame: () => boolean) {
    this.banner.className = 'net-banner';
    this.banner.hidden = true;
    document.body.append(this.banner);
    /** The room, as a code reads (an address typed or cut short may hold anything); none if it is not one. */
    const ROOM = readRoom(params.get('room') ?? '');
    /** A map or planet this build does not have would be swapped for the default one, on this side only: the two games would differ. */
    const UNKNOWN = !!NET_ROLE && (!Object.hasOwn(MAPS, params.get('map') ?? '') || (params.has('biome') && !Object.hasOwn(BIOMES, params.get('biome')!))); // the map gives the planet; an older link names one
    const NO_ROOM = !!NET_ROLE && !ROOM;
    this.link = NET_ROLE && ROOM && !UNKNOWN ? connect(PLAYER, ROOM, (status, detail) => this.showNet(status, detail)) : null;
    this.net = this.link?.lock ?? null;
    this.banner.addEventListener('click', (e) => {
      const n = (e.target as HTMLElement).closest<HTMLElement>('[data-n]')?.dataset.n;
      if (n === 'replay') downloadReplay(this.record);
      if (n === 'retry') {
        page.leaving = true;
        this.link?.leave();
        leave(() => location.reload());
      }
      else if (n === 'quit') {
        page.leaving = true;
        this.link?.leave();
        leave(() => (location.search = `?biome=${this.biome.id}&map=${MAP.id}`));
      }
    });
    if (NO_ROOM) this.showNet('error', "Ce lien ne contient pas de code de partie valide (six caractères, comme K7QX3M) : demandez à votre ami de vous le renvoyer.");
    else if (UNKNOWN) this.showNet('error', 'Carte ou planète inconnue de cette version du jeu : rechargez la page (tous les deux).');
    else if (this.net) this.showNet(PLAYER === 0 ? 'waiting' : 'connecting');
    // Leaving the page tells the other side at once, rather than after the silence timeout.
    window.addEventListener('pagehide', () => this.link?.leave(false, true));
  }

  showNet(status: NetStatus, detail?: string): void {
    if (this.netOver) {
      // Both sides gave the other up at once, each a win by forfeit: no winner, said on ours too.
      if (status === 'left' && this.forfeitWon && this.net?.claimed) {
        this.forfeitWon = false;
        this.showEnd('Partie interrompue', BLOCKED);
      }
      return;
    }
    if (status === 'connected') {
      if (!this.netStarted) countMatch('en-ligne', MAP.id, factions[PLAYER]);
      this.netStarted = true;
      this.cutSince = this.stalledSince = 0;
      this.banner.hidden = true;
      return;
    }
    if (status === 'reconnecting') {
      this.cutSince = performance.now();
      return; // watchNet tells, once the cut lasts
    }
    // Gone after seeing the two games differ (its endNet said bye): this side knew too (its fingerprint came before the
    // bye), but says it only after a step it is still waiting for. Not a forfeit, nor a win (review of 01/12).
    if (status === 'left' && this.net?.desync != null) return this.endDesync();
    // Its game ended and it left; ours, behind (a background tab), has yet to reach that tick: played up to it, the
    // outcome is ours to see (or the games differ), never a win by forfeit.
    if (status === 'left' && this.net?.theirEnded && this.world.winner === null) {
      this.goneFirst = true;
      return void this.link?.lost();
    }
    // It took ours as gone and claims the win, while ours was held up waiting on it as long: each held the other up, no
    // winner (never two). Its word alone gives no defeat: a page about to lose could claim it at will.
    // Answered as a forfeit of ours, so that the side that claimed it shows no winner either.
    if (status === 'left' && this.blockedBoth()) return this.endNet('Partie interrompue', BLOCKED, true);
    if (status === 'again' || status === 'go' || (status === 'left' && this.world.winner !== null)) {
      const shown = this.rematch(status, detail);
      if (status === 'left') this.told = shown;
      return;
    }
    // Gone before any of its orders came (its match did not load, or its page closed): no match was played, so no win.
    if (status === 'left' && !this.net?.started) return this.endNet('Partie annulée', "Votre ami est parti avant le début de la partie (sa partie n'a pas pu se charger, ou sa page s'est fermée).");
    if (status === 'left') return this.endNet('Victoire par abandon', detail ?? "L'adversaire a quitté la partie.");
    this.banner.hidden = false;
    // The network in the way: a fresh try may go through (another network, the friend's page reloaded).
    const retry = detail === NO_DIRECT ? '<button data-n="retry">Réessayer</button>' : '';
    if (status === 'waiting') this.banner.innerHTML = `<h2>En attente de votre adversaire…</h2>${detail ? `<p>${detail}</p>` : ''}${retry}<button data-n="quit">Annuler</button>`;
    else if (status === 'connecting') this.banner.innerHTML = `<h2>Connexion à la partie…</h2>${detail ? `<p>${detail}</p>` : ''}${retry}<button data-n="quit">Annuler</button>`;
    else this.banner.innerHTML = `<h2>Connexion impossible</h2>${detail ? `<p>${detail}</p>` : ''}<button data-n="quit">Menu principal</button>`;
  }

  /**
   * After the end: the other side wants a rematch, both do (`room`: where), or it left and there will be none. False
   * when there is no button to tell yet (the end banner is drawn on the next frame, none in a background tab).
   */
  private rematch(status: NetStatus, room?: string): boolean {
    if (status === 'left') this.gone = true;
    const button = document.querySelector<HTMLButtonElement>('.hud-banner [data-p="restart"]');
    if (status === 'go') {
      // The host goes once the guest said it was on its way; the guest once the host stopped sending the room.
      leave(() => (location.search = `?net=${NET_ROLE}&room=${room}&camp=${factions[0]}&adversaire=${factions[1]}&biome=${this.biome.id}&map=${MAP.id}`));
    } else if (button && status === 'again') button.textContent = this.rematchAsked ? 'Revanche…' : 'Revanche (votre adversaire est prêt)';
    else if (button) {
      button.disabled = true;
      button.textContent = 'Adversaire parti';
    }
    return !!button || status === 'go';
  }

  /** The two games seen to differ (by the fingerprints), whatever came after: a bye, a silence, a win on one side. */
  private endDesync(): void {
    this.endNet('Désynchronisation', `Les deux parties ne sont plus identiques (tick ${this.net?.desync}) : elle ne peut pas continuer.`);
  }

  /** The match is over for the network: said, kept as a replay, and the other side told. */
  /** `forfeit`: this side wins by forfeit, and says so to the other. */
  endNet(title: string, detail: string, forfeit = false): void {
    if (this.netOver) return;
    this.forfeitWon = forfeit;
    this.netOver = true;
    this.stopNetClock?.();
    this.link?.leave(forfeit);
    // Said only as it is: kept, or not (storage full or blocked, nothing to keep), the download still offered.
    this.kept = this.keepGame() ? ' Le replay est enregistré.' : ' Replay non conservé par le navigateur : « Enregistrer le replay » le télécharge.';
    this.showEnd(title, detail);
  }

  private kept = '';
  private showEnd(title: string, detail: string): void {
    this.banner.hidden = false;
    this.banner.innerHTML = `<h2>${title}</h2><p>${detail}${this.kept}</p><button data-n="quit">Menu principal</button><button data-n="replay">Enregistrer le replay</button>${this.endButtons}`;
  }

  /**
   * Long waits for the other side, said with the time left. While its match is still loading (none of its orders
   * yet), it is only waited for. A link cut for good ends the match with no winner (each side would otherwise claim
   * it); a side still linked but sending no orders loses by forfeit. A few times a second, even in a background tab.
   */
  watchNet(): void {
    if (!this.netStarted || this.netOver || !this.net) return;
    // Known while waiting for the other side's orders (main says it after a step): said now, not as a cut or a forfeit.
    if (this.net.desync != null) return this.endDesync();
    if (this.world.winner !== null) {
      // A side that closed its page without a word (a crash, a lost network) is only seen as a cut that lasts.
      if (this.cutSince && !this.gone && performance.now() - this.cutSince > GONE_AFTER_END_MS) {
        this.gone = true;
        this.link?.lost();
      }
      // Its leaving said on the end banner once it is drawn.
      if ((this.gone || this.goneFirst) && !this.told) this.told = this.rematch('left');
      return;
    }
    const say = (text: string) => {
      if (text === this.warned) return;
      this.warned = text;
      this.banner.hidden = false;
      this.banner.innerHTML = text;
    };
    const v = waitVerdict(this.net.started, this.cutSince, this.stalledSince, performance.now());
    // The end decided twice (net.ts Twice): a page held up itself reads what came meanwhile before giving up.
    const ending = v.say === 'cut-over' || v.say === 'forfeit';
    const sure = this.over.sure(ending, performance.now());
    if (v.say === 'loading') return say('<h2>En attente de votre ami…</h2><p>Sa partie se charge.</p><button data-n="quit">Annuler</button>');
    if (v.say === 'nothing') {
      if (this.warned) this.banner.hidden = true;
      this.warned = '';
      return;
    }
    const left = v.left;
    if (ending && !sure) return;
    if (v.say === 'cut-over') return this.endNet('Partie interrompue', 'La connexion avec votre adversaire n\'a pas pu être rétablie. Aucun vainqueur.');
    if (v.say === 'forfeit') return this.endNet('Victoire par abandon', "L'adversaire ne répond plus.", true);
    say(`<h2>L'adversaire ne répond plus</h2><p>${this.cutSince ? 'Connexion coupée, reconnexion…' : 'En attente de ses ordres…'}</p><p>${this.cutSince ? `Sans retour de sa part, la partie se termine au plus tard dans ${left} s.` : `Victoire par abandon dans ${left} s.`}</p><button data-n="quit">Quitter la partie</button>`);
  }
}
