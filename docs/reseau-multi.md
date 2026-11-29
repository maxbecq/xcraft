# Network games for 2 to 4 seats (humans and AIs)

## Transport

The same as the 1v1: WebRTC data channels through PeerJS, with the public PeerJS server (free, no account) only
introducing the browsers to each other. Nothing new to host: the game stays a static site on GitHub Pages.

## Topology: the host's page is the hub

Guests connect to the host's page only (a star), never to each other: three channels at most, one introduction per
guest, and a single place that decides the order of everything.

- Every human seat sends its orders for tick `t` (given `delay` ticks earlier, the delay following its round trip
  to the host) to the host. The host's own orders stay local.
- Once the host holds every human seat's orders for `t`, it seals the **bundle** of `t`: all orders, seat by seat, with
  each order's player forced to its sender's seat. It runs `t` and sends the bundle to every guest; a guest runs `t`
  only once its bundle is in. Orders and bundles are numbered, acknowledged and sent again after a loss or a cut.
- AI seats are computed on every page, from the same seed (in the match's address), after the bundle's orders:
  `orders(t) = bundle(t) ++ AIs' orders in seat order`. They never cross the network.
- Every 100 ticks each guest sends a fingerprint of its world; the host compares it with its own. A difference ends the
  match on every page (« Désynchronisation »).

## Joining

« Partie réseau » → « Héberger une partie à plusieurs » opens a waiting room with a code and a link (`?groupe=CODE`).
The host has seat 1 and sets each other seat: player online, AI (easy, normal, hard) or closed; the factions of the AIs,
every seat's team, and the map (only maps taking that many players). A guest coming in takes the first free « online »
seat and picks its own faction. « Lancer » is possible once every online seat is taken; each page then loads the match
(`?net=multi&room=…&seat=…&p=…&seed=…&map=…`). Imported maps are not offered in this mode (yet).

## A player leaving

- A guest leaving on purpose (its page tells the host), or silent for 30 s, or never arrived 60 s after the host's
  start: the host writes into the next bundle that the seat is now played by an AI (normal level). Every page then
  creates that AI at the same tick, so the match goes on identically.
- The host leaving: the hub is gone, the match ends on the guests' pages with no winner (« Partie interrompue »).
  No host migration (would need every page to keep every channel; left for later).

## Left out

Rematch (the end screen offers the menu only), imported maps, a TURN relay for strict networks (as in the 1v1).
