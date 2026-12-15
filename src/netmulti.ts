/**
 * Network games of 2 to 6 seats, humans and AIs mixed (docs/reseau-multi.md). The host's page is the hub: every guest
 * sends it its orders for each tick; once it holds every human seat's orders for a tick, it seals them into that tick's
 * bundle, runs it and sends it to every guest, which runs the tick only once the bundle is in. AI seats are computed on
 * every page, after the bundle's orders, from the same seed; a seat left (on purpose, or too long silent) is handed to
 * an AI by a mark in the next bundle, so every page makes that AI at the same tick.
 *
 * `Hub` (the host) and `Spoke` (a guest) are the protocol alone, testable over a fake link; `connectGroup` plugs them
 * into PeerJS. The two-player mode (net.ts) is untouched.
 *
 * In parts: wire.ts (limits, message shapes, the order parts and their check), keys.ts (seat keys and proofs), hub.ts,
 * spoke.ts, connect.ts (connectGroup) and lobby.ts (the waiting room).
 */
export { BACK_MS, HOST_STALL_MS, hostStalled, JOIN_MS, LAG_MS, MAX_SEATS, type GroupMessage, type Part } from './netmulti/wire';
export { keepKeys, keyOk, newKey, proof, takeKeys } from './netmulti/keys';
export { Hub } from './netmulti/hub';
export { Spoke } from './netmulti/spoke';
export { connectGroup, type GroupStatus } from './netmulti/connect';
export { groupLobbyOk, type GroupGo, type GroupSetup, openGroupLobby, readPrint } from './netmulti/lobby';
