/** The waiting room of a group game online (2 to 8 seats, humans and AIs): docs/reseau-multi.md. */
import { type Faction, FACTIONS } from '../data';
import { DEFAULT_MAP, isImported, MAPS, mapFile } from '../maps';
import { mapCards, wireMaps } from '../mappicker';
import { Confirm, HOST_LEAVES_MS, newRoom } from '../net';
import { type GroupGo, type GroupSetup, keepKeys, MAX_SEATS, newKey, openGroupLobby } from '../netmulti';
import { TEAM_COLORS } from '../render/models';
import { CHAT_HEAR, ChatRate, readChat } from '../chat';
import { ChatBox, cssColor } from './chatbox';
import { alone, encodeSeats, halves, teamMap } from './seats';
import { asFaction, stored } from './settings';

const CONTROLS: Record<string, string> = { net: 'Joueur en ligne', easy: 'IA facile', normal: 'IA normale', hard: 'IA difficile', none: 'Fermé' };
const esc = (s: string) => s.replace(/[<>&"]/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The host sets every seat (a player online, an AI, closed), the AIs' factions, the teams and the map; each guest comes
 * in on the first free « online » seat and picks its own faction. « Lancer » sends each guest its seat, then every page
 * loads the match. `back`: the way out (the Partie réseau menu).
 */
export function showGroupLobby(menu: HTMLElement, room: string, host: boolean, back: () => void, print: string | null = null): void {
  // A reload comes back here (a guest's with its host's print, from the link it came by).
  history.replaceState(null, '', `${location.pathname}?groupe=${room}${host ? '&hote' : print ? `&h=${print}` : ''}`);
  const last = mapFile(stored('xcraft.map') ?? DEFAULT_MAP);
  const start = last.players.includes(3) && !isImported(last) ? last : mapFile(DEFAULT_MAP);
  const setup: GroupSetup = {
    seats: [
      { control: 'host', faction: asFaction(stored('xcraft.camp')), team: 0 },
      { control: 'net', faction: 'isdaris', team: 1 },
      { control: 'net', faction: 'z', team: 2 },
      { control: 'none', faction: 'dieux', team: 3 },
      { control: 'none', faction: 'humains', team: 4 },
      { control: 'none', faction: 'isdaris', team: 5 },
      { control: 'none', faction: 'z', team: 6 },
      { control: 'none', faction: 'dieux', team: 7 },
    ],
    map: start.id,
  };
  /** The host's guests, by page: the seat each sits on (-1: none free). */
  const rows = new Map<string, number>();
  /** A guest's own seat (-1: none). */
  let you = -1;
  let status = host ? 'Ouverture du salon…' : 'Connexion au salon…';
  let stuck = false;
  let launching = false;
  /** The invitation: the room's code and, once made, the print of this host's key (netmulti.ts): only this page is the host to who comes by it. */
  let link = `${location.origin}${location.pathname}?groupe=${room}`;
  const names: Record<string, string> = Object.fromEntries(Object.entries(FACTIONS).map(([f, d]) => [f, d.name]));
  const options = (all: Record<string, string>, now: string) => Object.entries(all).map(([v, n]) => `<option value="${v}"${v === now ? ' selected' : ''}>${esc(n)}</option>`).join('');
  const count = () => setup.seats.filter((s) => s.control !== 'none').length;
  const taken = (r: number) => [...rows.values()].includes(r);
  const playable = () => Object.hasOwn(MAPS, setup.map) && !isImported(MAPS[setup.map]) && MAPS[setup.map].players.includes(count());

  menu.className = 'menu setup lobby';
  menu.innerHTML = `<h2>Partie à plusieurs</h2>
    ${host ? `<fieldset class="lobby-invite"><legend>Invitez vos amis</legend>
      <p class="lobby-note">Envoyez-leur ce lien : en l'ouvrant, ils arrivent ici.</p>
      <input class="net-link" readonly value="" placeholder="Préparation du lien…">
      <div class="row"><button data-m="copy" disabled>Copier le lien</button>${'share' in navigator ? '<button data-m="share" disabled>Partager…</button>' : ''}</div>
      <p class="lobby-note">ou le code <b>${room}</b> (Partie réseau, « 2 joueurs et plus », « Rejoindre »)</p></fieldset>` : ''}
    <p class="lobby-note lobby-status"></p>
    <fieldset class="seats"><legend>Joueurs</legend><div class="group-seats"></div></fieldset>
    <fieldset class="lobby-chat"><legend>Discussion</legend></fieldset>
    <fieldset class="maps${host ? '' : ' fixed'}"></fieldset>
    <div class="row"><button data-m="back">Retour</button><button data-m="retry" hidden>Réessayer</button>${host ? '<button data-m="go" class="go" disabled>Lancer la partie</button>' : ''}</div>`;
  const $ = <T extends HTMLElement>(q: string) => menu.querySelector<T>(q)!;
  // Chat (chat.ts): a guest's lines go to the host, which passes them on to the others with the guest's seat. Each
  // sender's seat held to CHAT_HEAR, whatever its page sends (a page coming back on it gets no fresh run); a guest
  // without a seat is not heard.
  const seatName = (r: number) => (r === 0 ? 'Hôte' : `Joueur ${r + 1}`);
  const chatLine = (r: number, text: string) => chat.add({ name: seatName(r), color: cssColor(TEAM_COLORS[r]), text, to: 'all' });
  const chat = new ChatBox({
    send: (say) => {
      // A guest without a seat is not heard by the host; a host with nobody in has nobody to tell.
      if (!host) return linked && you >= 0 && (lobby.send('host', { say, to: 'all' }), true);
      for (const page of rows.keys()) lobby.send(page, { say, to: 'all', from: 0 });
      return rows.size > 0;
    },
    me: {
      name: 'Vous',
      get color() {
        return cssColor(TEAM_COLORS[host ? 0 : Math.max(0, you)]); // a guest's seat comes later
      },
    },
    allies: false,
    inline: true,
  });
  $('.lobby-chat').append(chat.root);
  const heard = new Map<number, ChatRate>();
  /** A guest: in the host's room (its build checked). */
  let linked = false;
  const hears = (who: number) => {
    if (!heard.has(who)) heard.set(who, new ChatRate(CHAT_HEAR));
    return heard.get(who)!.take(performance.now());
  };

  const seatRow = (r: number) => {
    const s = setup.seats[r];
    const chip = `<span class="chip" style="background:#${TEAM_COLORS[r].toString(16).padStart(6, '0')}"></span>`;
    const who = r === 0 ? (host ? 'Vous (hôte)' : 'Hôte') : s.control === 'net' ? (!host && r === you ? 'Vous' : host ? (taken(r) ? 'Joueur en ligne' : 'Place libre…') : 'Joueur en ligne') : CONTROLS[s.control];
    const control = host && r > 0 ? `<select data-k="control" data-r="${r}">${options(CONTROLS, s.control)}</select>` : `<span class="who">${who}</span>`;
    if (s.control === 'none') return `<div class="lobby-seat">${chip}${control}</div>`;
    const mine = host ? r === 0 || s.control !== 'net' : r === you;
    const faction = mine ? `<select data-k="faction" data-r="${r}">${options(names, s.faction)}</select>` : `<span class="lobby-other">${esc(names[s.faction] ?? s.faction)}</span>`;
    const teams = Object.fromEntries(Array.from({ length: MAX_SEATS }, (_, i) => [String(i), `Équipe ${i + 1}`]));
    const team = host ? `<select data-k="team" data-r="${r}">${options(teams, String(s.team))}</select>` : `<span class="lobby-other">Équipe ${s.team + 1}</span>`;
    return `<div class="lobby-seat">${chip}${host && r > 0 ? `${control}<span class="who">${who}</span>` : control}${faction}${team}</div>`;
  };
  let drawnSeats = '';
  let drawnMaps = '';
  const refresh = () => {
    if (host) $('.lobby-invite').hidden = launching;
    $('.lobby-status').textContent = status;
    const seats = setup.seats.map((_, r) => seatRow(r)).join('');
    // Drawn again only when something changed, so a list open is not swept away for nothing.
    if (seats !== drawnSeats) $('.group-seats').innerHTML = drawnSeats = seats;
    const maps = `${setup.map}/${count()}`;
    if (maps !== drawnMaps) {
      drawnMaps = maps;
      $('.maps').innerHTML = `<legend>Carte${host ? '' : " (choisie par l'hôte)"}</legend>${mapCards(setup.map, count())}`;
      wireMaps($<HTMLElement>('.maps'));
    }
    $<HTMLButtonElement>('[data-m="retry"]').hidden = !stuck;
    const go = menu.querySelector<HTMLButtonElement>('[data-m="go"]');
    if (go) go.disabled = launching || count() < 2 || !playable() || setup.seats.some((s, r) => s.control === 'net' && !taken(r));
    for (const q of ['back', 'retry']) $<HTMLButtonElement>(`[data-m="${q}"]`).disabled = launching; // the match is on its way
  };

  /** The host: every guest on a seat (the first free « online » one), told the setup and its seat. */
  const share = () => {
    for (const [page, r] of rows) if (r >= 0 && setup.seats[r].control !== 'net') rows.set(page, -1);
    for (const [page, r] of rows)
      if (r < 0) {
        const free = setup.seats.findIndex((s, i) => s.control === 'net' && !taken(i));
        rows.set(page, free);
      }
    for (const [page, r] of rows) lobby.send(page, { setup, you: r });
    const waiting = setup.seats.filter((s, r) => s.control === 'net' && !taken(r)).length;
    status = !playable() ? `Cette carte ne se joue pas à ${count()} : choisissez-en une autre.` : waiting ? `En attente de ${waiting} joueur${waiting > 1 ? 's' : ''}…` : 'Tout le monde est là : lancez la partie.';
    refresh();
  };
  /**
   * Into the match: the seats' keys (a guest's own, the host's every guest's, by seat) go with the page but never in
   * its address, which may be copied or logged: kept for this tab (sessionStorage), else in the part after `#`, which
   * never leaves the browser (and the match takes off the address at once).
   */
  const go = (g: Omit<GroupGo, 'key'>, keys: string[]) => {
    const search = `?net=multi&room=${room}&seat=${g.seat}&p=${g.p}&seed=${g.seed}&map=${g.map}`;
    if (keepKeys(room, keys)) location.search = search;
    else location.href = `${location.pathname}${search}#k=${keys.join(',')}`;
  };
  let leaving = false;
  /** Said to a guest come by the code alone: nothing tells its host's page from another opening the same code. */
  const UNCHECKED = " (Code saisi sans le lien : l'identité de l'hôte n'est pas vérifiée. Avec son lien complet, elle l'est.)";
  const lobby = openGroupLobby(room, host, {
    status: (s, detail) => {
      linked = s === 'here';
      stuck = s === 'trouble' || s === 'error';
      if (host) {
        if (s === 'waiting') return share();
        status = detail ?? 'Connexion impossible.';
      } else
        status = s === 'here' ? `Vous êtes dans le salon. L'hôte lance la partie.${detail === 'unchecked' ? UNCHECKED : ''}` : s === 'gone' ? "L'hôte est parti, reconnexion…" : (detail ?? 'Connexion impossible.');
      refresh();
    },
    join: (page) => {
      rows.set(page, -1);
      share();
    },
    leave: (page) => {
      rows.delete(page);
      share();
    },
    message: (page, m) => {
      if ('say' in m) {
        const line = readChat(m, MAX_SEATS);
        if (!line) return;
        if (host) {
          const r = rows.get(page) ?? -1;
          if (r < 0 || line.from !== undefined || !hears(r)) return;
          chatLine(r, line.text);
          for (const other of rows.keys()) if (other !== page) lobby.send(other, { say: line.text, to: 'all', from: r });
        } else if (line.from !== undefined && line.from !== you && hears(line.from)) chatLine(line.from, line.text);
        return;
      }
      if (host) {
        const r = rows.get(page) ?? -1;
        if ('camp' in m && r >= 0 && !launching) {
          setup.seats[r].faction = asFaction(m.camp);
          share();
        } else if ('went' in m) went(page, m.went);
        return;
      }
      if ('full' in m) status = 'Le salon est complet.';
      else if ('setup' in m && !launching) {
        // Our own pick stays as it is here: the host's copy may be older.
        const mine = you >= 0 && you === m.you ? setup.seats[you].faction : null;
        Object.assign(setup, m.setup);
        you = m.you;
        if (mine && you >= 0) setup.seats[you].faction = mine;
        status = you < 0 ? 'Plus de place libre pour vous : attendez que l’hôte en ouvre une.' : `Vous êtes dans le salon. L'hôte lance la partie.${print ? '' : UNCHECKED}`;
      } else if ('go' in m && !leaving) {
        // Said back (each resend too, an answer may be lost), then the page goes: the match is the host's from here.
        if (!Object.hasOwn(MAPS, m.go.map)) return void (status = "L'hôte a choisi une carte que votre version du jeu n'a pas : rechargez la page (tous).");
        lobby.send('host', { went: m.id });
        leaving = launching = true;
        try {
          if (you >= 0) localStorage.setItem('xcraft.camp', setup.seats[you].faction);
        } catch {
          // the address carries it all
        }
        setTimeout(() => {
          lobby.close();
          go(m.go, Array.from({ length: m.go.seat + 1 }, (_, i) => (i === m.go.seat ? m.go.key : '')));
        }, HOST_LEAVES_MS);
      } else if ('go' in m) lobby.send('host', { went: m.id });
      refresh();
    },
  }, print);

  if (host)
    // The link is given out only whole, with the print: one copied before would bring guests in unchecked.
    void lobby.print.then((p) => {
      if (!p) return;
      link += `&h=${p}`;
      const field = menu.querySelector<HTMLInputElement>('.net-link');
      if (field) field.value = link;
      for (const b of menu.querySelectorAll<HTMLButtonElement>('[data-m="copy"], [data-m="share"]')) b.disabled = false;
    });

  /** The host's launch: each guest told its seat until it answers; the host goes once all did (or after a while). */
  const asked = new Map<string, Confirm>();
  let launchId = 0;
  const went = (page: string, id: number) => {
    if (id === launchId) asked.get(page)?.ack();
  };
  const launch = () => {
    launching = true;
    const kept = setup.seats.flatMap((s, r) => (s.control === 'none' ? [] : [r]));
    const p = encodeSeats(kept.map((r) => ({ control: r === 0 || setup.seats[r].control === 'net' ? 'net' : setup.seats[r].control, faction: setup.seats[r].faction as Faction, team: setup.seats[r].team })));
    const seed = crypto.getRandomValues(new Uint32Array(1))[0];
    const id = ++launchId;
    const keys = kept.map(() => '');
    for (const [page, r] of rows) {
      if (r < 0) continue;
      const g: GroupGo = { p, map: setup.map, seed, seat: kept.indexOf(r), key: newKey() };
      keys[g.seat] = g.key;
      const c = new Confirm(() => lobby.send(page, { go: g, id }));
      asked.set(page, c);
      c.start();
    }
    try {
      localStorage.setItem('xcraft.camp', setup.seats[0].faction);
      localStorage.setItem('xcraft.map', setup.map);
    } catch {
      // the address carries it all
    }
    status = 'Lancement…';
    refresh();
    // A guest that never answered is waited for in the match a while, then played by an AI (netmulti.ts JOIN_MS).
    const watch = setInterval(() => {
      // Every guest's polled (each one sends again when due), not only up to the first still waiting.
      if ([...asked.values()].map((c) => c.poll()).includes('waiting')) return;
      clearInterval(watch);
      setTimeout(() => {
        lobby.close();
        go({ p, map: setup.map, seed, seat: 0 }, keys);
      }, HOST_LEAVES_MS);
    }, 100);
  };

  refresh();
  menu.onchange = (e) => {
    if (launching) return;
    const el = e.target as HTMLSelectElement;
    const r = Number(el.dataset.r);
    if (!(r >= 0 && r < MAX_SEATS)) return;
    if (el.dataset.k === 'faction') setup.seats[r].faction = asFaction(el.value);
    if (!host) {
      if (r === you) lobby.send('host', { camp: setup.seats[r].faction });
      return refresh();
    }
    if (el.dataset.k === 'control' && r > 0 && Object.hasOwn(CONTROLS, el.value)) {
      // Opened or closed only (a level changed keeps the teams picked).
      const flips = (setup.seats[r].control === 'none') !== (el.value === 'none');
      setup.seats[r].control = el.value;
      if (flips && Object.hasOwn(MAPS, setup.map) && teamMap(MAPS[setup.map])) halves(setup.seats);
    }
    if (el.dataset.k === 'team') setup.seats[r].team = Math.min(MAX_SEATS - 1, Math.max(0, Number(el.value) || 0));
    share();
  };
  menu.onclick = (e) => {
    const button = (e.target as HTMLElement).closest('button');
    const m = button?.dataset.m;
    const map = button?.dataset.map;
    if (map && host && !launching && Object.hasOwn(MAPS, map) && !isImported(MAPS[map]) && MAPS[map].players.includes(count())) {
      const teams = (id: string) => Object.hasOwn(MAPS, id) && teamMap(MAPS[id]);
      // A map for teams: two teams, one a half of the map (seats.ts halves); leaving it, each alone again.
      if (teams(map)) halves(setup.seats);
      else if (teams(setup.map)) alone(setup.seats);
      setup.map = map;
      share();
    } else if (m === 'copy') {
      $<HTMLInputElement>('.net-link').select();
      navigator.clipboard?.writeText(link).catch(() => document.execCommand('copy'));
      button!.textContent = 'Lien copié';
    } else if (m === 'share') navigator.share({ title: 'Xcraft', text: 'Une partie de Xcraft à plusieurs ?', url: link }).catch(() => {});
    else if (m === 'go' && host && !launching) launch();
    else if (launching) return;
    else if (m === 'retry') {
      lobby.close();
      showGroupLobby(menu, host ? newRoom() : room, host, back, print);
    } else if (m === 'back') {
      lobby.close();
      history.replaceState(null, '', location.pathname);
      back();
    }
  };
}
