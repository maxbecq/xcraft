# Network games for 2 to 8 seats (humans and AIs)

## Transport

The same as the 1v1: WebRTC data channels through PeerJS, with the public PeerJS server (free, no account) only
introducing the browsers to each other. Nothing new to host: the game stays a static site on GitHub Pages.

## Topology: the host's page is the hub

Guests connect to the host's page only (a star), never to each other: five channels at most, one introduction per
guest, and a single place that decides the order of everything.

- Every human seat sends its orders for tick `t` (given `delay` ticks earlier, the delay following its round trip
  to the host) to the host. The host's own orders stay local.
- Once the host holds every human seat's orders for `t`, it seals the **bundle** of `t`: all orders, seat by seat, with
  each order's player forced to its sender's seat. It runs `t` and sends the bundle to every guest; a guest runs `t`
  only once its bundle is in. Orders and bundles are numbered, acknowledged and sent again after a loss or a cut.
- AI seats are computed on every page, from the same seed (in the match's address), after the bundle's orders:
  `orders(t) = bundle(t) ++ AIs' orders in seat order`. They never cross the network.
- An order too big for a seat's share of a bundle (1 800 bytes since 2026-12-06, 2 400 before: some 450 units moved; eight shares stay under PeerJS's 16 300) crosses in parts, each marked
  when another follows; every page joins them again into one order, run at the tick of the last part (one formation).
- Every 100 ticks each guest sends a fingerprint of its world; the host compares it with its own. The host's game is
  the match: a guest whose fingerprint differs (a real difference, or a false one sent on purpose) is handed to an AI,
  and the others play on. One guest can never stop the match of all.

## Joining

« Partie réseau » → « Héberger une partie à plusieurs » opens a waiting room with a code and a link
(`?groupe=CODE&h=PRINT`). `PRINT` is the print of the host page's own key (ECDSA P-256, made for the room): the host
signs each guest's challenge, and a guest come by the link takes as its host only the page holding that key, never
another page opening the same code. A code typed by hand has no print: it works, and the guest is told its host is
not checked.
The host has seat 1 and sets each other seat: player online, AI (easy, normal, hard) or closed; the factions of the AIs,
every seat's team, and the map (only maps taking that many players). A guest coming in takes the first free « online »
seat and picks its own faction. « Lancer » is possible once every online seat is taken; each page then loads the match
(`?net=multi&room=…&seat=…&p=…&seed=…&map=…`). Each guest also gets a key of its own for its seat (the host
holds them all), kept for the tab (sessionStorage, else after `#`), never in an address that could be copied or logged.
In the match each side proves it holds the seat's key on the other's challenge (SHA-256), without sending it: a
stranger with the code cannot take a seat, and a page squatting the code learns nothing. A guest stays with the host page it first met: another page opened later under the same code
is not its match. Imported maps are not offered in this mode (yet).

## A player leaving

- A guest leaving on purpose (its page tells the host), or silent for 30 s, or never arrived 60 s after the host's
  start: the host writes into the next bundle that the seat is now played by an AI (normal level). Every page then
  creates that AI at the same tick, so the match goes on identically.
- A page closing says so three ways (its goodbye, its channel closed the gentle way, PeerJS's LEAVE through the
  introduction server): the seat goes to an AI (or, for the host, the match ends); in the duel, a win by forfeit. A
  channel closing alone proves nothing (our own silence watch closes channels too): a plain cut has its full time.
- A page killed says nothing at all. Once a channel is lost, the page is asked for at the introduction server
  every 3 s: a closed page is no longer known there (its link to the server closed with it), a page that only lost
  the network still is. « No such page », again 20 s or more after the first: it left (20 s, so a page only suspended a moment, a
  phone locked, can be back). A page going to the background says so (`away`, on visibilitychange): it may then be
  suspended, so its absence counts only past the whole minute a cut is given. A guest holding the match that said so keeps
  that minute for the wait under way, even back in the foreground (its orders may still be on their way). This is what gives the duel
  its win by forfeit when the other tab is simply closed.
- A guest's page reloaded: its old page said goodbye, so the seat is already an AI's; the new page is told so.
- A host still linked that sends no bundle for 90 s (it waits on another seat 60 s at most): the match ends for
  that guest (« L'hôte ne fait plus avancer la partie »). A side that never confirms the orders sent to it is taken
  as gone (240 ticks' worth unconfirmed), in the duel too.
- The host leaving: the hub is gone, the match ends on the guests' pages with no winner (« Partie interrompue »).
  No host migration (would need every page to keep every channel; left for later).

## Left out

Rematch (the end screen offers the menu only), imported maps, a TURN relay for strict networks (as in the 1v1).

## Chat entre joueurs

Un message à part sur le canal, `{ say, to, from? }` (src/chat.ts), lu avant le lockstep et jamais transmis au Hub, au Spoke ou au Lockstep : il n'entre ni dans les ordres, ni dans l'empreinte, ni dans le replay.

- `to` : `all` (tous) ou `team` (alliés). En duel, il n'y a pas d'alliés : rien ne part pour `team`, et une ligne `team` reçue est ignorée.
- En partie à plusieurs, l'invité envoie à l'hôte. L'hôte ajoute `from` (le siège de l'invité) et transmet aux sièges concernés : tous, ou l'équipe de l'expéditeur. Un `from` venu d'un invité est refusé.
- Texte brut affiché avec `textContent`. Il est nettoyé à chaque bout : caractères de contrôle et marques bidirectionnelles retirés, 120 caractères au plus.
- Contre l'inondation : l'expéditeur s'en tient à 3 lignes d'affilée, puis une toutes les 2 s. Chaque récepteur (et l'hôte qui transmet) accepte 5 lignes d'affilée, puis une toutes les 1,5 s, par expéditeur. Le surplus est jeté sans affichage.
- L'hôte d'une partie à plusieurs voit passer toutes les lignes, y compris celles « Alliés » de l'autre équipe : c'est inhérent à l'étoile (une page d'hôte modifiée peut les lire). Un invité croit l'hôte sur le destinataire.
- Les salons d'avant-partie ont le même message, vers tous seulement. Dans le salon à plusieurs, l'hôte transmet les lignes des invités ; un invité sans siège n'est pas entendu.
