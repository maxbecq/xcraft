import { type Faction } from '../data';
import { playedMap } from '../maps';
import { readReplay, replayMap, versionNote } from './replay';
import { takeKeys } from '../netmulti';
import { decodeSeats, seatOf, seatsForMap } from './seats';
import { asFaction, NO_FOE, SCROLL, stored } from './settings';

/** What this page plays, read once from its address (and the last menu choices): who, where, and how. */
export const params = new URLSearchParams(location.search);
/** The game itself is leaving the page (Quitter, Rejouer, a network banner): no « leave the match? » question then. */
export const page = { leaving: false };
/** `?spectate`: watch the AI play itself, without fog. */
/** Title screen: an AI-versus-AI match plays behind the menu, under a drifting camera. */
/** `?net=host|join&room=ABCD`: a two-player game over the network (the host is player 0). */
export const NET_ROLE = params.get('net');
/** `?net=multi&room=…&seat=…&p=…&seed=…`: a game of 2 to 4 seats over the network (netmulti.ts), the host on seat 0. */
export const MULTI = NET_ROLE === 'multi';
/** A group game's seat keys (netmulti.ts), taken first thing: an address holding them (`#k=`) is cleaned before anything loads. */
export const GROUP_KEYS = MULTI ? takeKeys(params.get('room') ?? '') : [];
/** `?sandbox&camp=…&adversaire=…&map=…&biome=…`: Bac à sable, one player with test switches; the other camp's base is inert
 * till the player passes to it (`adversaire=aucun`: none). */
export const SANDBOX = params.has('sandbox') && !params.has('replay') && !NET_ROLE;
export const ATTRACT = !params.has('spectate') && !params.has('play') && !params.has('replay') && !NET_ROLE && !SANDBOX;
/** `?replay`: plays back the last saved game (or one opened from a file), watched like a spectator. */
export const REPLAY = params.has('replay') ? readReplay(params.get('replay') === 'file' ? 'file' : 'last') : null;
// Asked for a replay but none checks out (dropped, damaged): back to the menus rather than a game nobody asked for.
if (params.has('replay') && !REPLAY) {
  alert('Aucun replay lisible à rejouer.');
  location.replace(location.pathname);
}
// A map this version does not have: played on another one, which may not follow the game (said before it starts).
if (REPLAY?.lostMap) alert(`Carte « ${REPLAY.lostMap} » absente de cette version : le replay se joue sur « ${replayMap(REPLAY).name} » et peut ne pas suivre la partie.`);
else if (REPLAY && versionNote(REPLAY)) alert(versionNote(REPLAY));
export const SPECTATE = params.has('spectate') || ATTRACT || !!REPLAY;
/** `?speed=4`: simulation speed multiplier. */
let SPEED = Math.min(16, Math.max(0.25, Number(params.get('speed')) || 1));
/** Dev only (main.ts, xcraft.speed): a bench runs a watched game fast to its late stage, then times it at 1. */
export const setSpeed = (s: number): void => void (SPEED = s);
/** Alone against the AI, the game's speed is a setting (never online: both machines must step alike). */
export const SOLO = (params.has('play') || SANDBOX) && !NET_ROLE;
/** Phones and tablets: touch controls, lighter rendering. */
export const TOUCH = matchMedia('(pointer: coarse)').matches;
/** A phone or a tablet, even with a mouse or a trackpad (TOUCH is then false): its page is killed if it takes too much memory. An iPad says it is a Mac. */
export const HANDHELD = TOUCH || /Android|iPhone|iPad/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
export const gameSpeed = () => (SOLO ? SCROLL.game : SPEED);

/** Factions: the player's and the AI's, from the URL or the last menu choice. */
/** The map: a replay's, else from the URL, else the last one picked. */
// A replay carrying its map plays on that copy, whatever this browser holds under its id.
export const MAP = REPLAY ? replayMap(REPLAY) : playedMap(params.get('map') ?? stored('xcraft.map'));
/** One player of the match: who plays it (you, an AI difficulty, the network, a replay), its faction and team. */
export interface Slot {
  control: string;
  faction: Faction;
  team: number;
}
/**
 * The players: `?p=you.humains.0,hard.isdaris.1,…` (controller, faction, team for each), else the two-player
 * parameters (`camp` and `adversaire` are player 0's and player 1's factions, also over the network).
 */
export const slots: Slot[] = REPLAY
  ? REPLAY.factions.map((faction, i) => ({ control: 'replay', faction, team: REPLAY.teams?.[i] ?? i }))
  : SANDBOX
    ? [
        { control: 'you', faction: asFaction(params.get('camp') ?? stored('xcraft.camp')), team: 0 },
        ...(params.get('adversaire') === NO_FOE ? [] : [{ control: 'inert', faction: asFaction(params.get('adversaire') ?? stored('xcraft.adversaire')), team: 1 }]),
      ]
  : params.has('p')
    ? decodeSeats(params.get('p')!)
    : [
        { control: NET_ROLE ? 'net' : SPECTATE ? (params.get('ai0') ?? 'normal') : 'you', faction: asFaction(params.get('camp') ?? stored('xcraft.camp')), team: 0 },
        { control: NET_ROLE ? 'net' : (params.get(SPECTATE ? 'ai1' : 'ai') ?? 'normal'), faction: asFaction(params.get('adversaire') ?? stored('xcraft.adversaire')), team: 1 },
      ];
// A Bac à sable without enemies (or its replay) has one player.
if (slots.length < 2 && !SANDBOX && !REPLAY) slots.push({ control: 'normal', faction: 'humains', team: 1 });
// The seats opened, never more than the map has starts, and never one added: a closed seat is no player (the user,
// 0.9.239: a map for four with two seats closed played four). Every map plays at every count up to its most (mapplay.ts).
slots.splice(0, slots.length, ...seatsForMap(slots, MAP));
// A seat whose race or team the map imposes plays it, whatever was picked (createMatch does the same for the race).
for (const [i, s] of slots.entries()) {
  s.faction = MAP.seats?.[i]?.race ?? s.faction;
  s.team = MAP.seats?.[i]?.team ?? s.team;
}
/** The local player's seat, among the seats kept (a guest online is player 1). */
export let PLAYER = MULTI ? Math.min(slots.length - 1, Math.max(0, Math.trunc(Number(params.get('seat'))) || 0)) : seatOf(slots, NET_ROLE === 'join');
/** Bac à sable: the player passes to the other camp (main.ts playAs). */
export const setPlayer = (side: number): void => void (PLAYER = side);
export const factions = slots.map((s) => s.faction);
export const [myFaction, foeFaction = asFaction(params.get('adversaire') ?? stored('xcraft.adversaire'))] = factions; // a Bac à sable may have no opponent
