/** Replays: a game kept as the commands the simulation took, saved, opened from a file and played back. */
import { keepDa } from '../da';
import { type Faction, FACTIONS } from '../data';
import { DEFAULT_MAP, mapFile, MAPS, type MapFile, RETIRED } from '../maps';
import { checkMap } from '../mapcheck';
import { unplayable } from '../mapplay';
import { commandOk } from '../net';
import type { Command } from '../sim/world';
import { leave } from './leave';

export const REPLAY_KEY = 'xcraft.replay';

/** A game as the commands the simulation took, tick by tick; replaying them rebuilds it exactly. */
export interface Replay {
  v: 1;
  /** The game's version that played it (the simulation's rules change with it); missing in older replays. */
  version?: string;
  /** The simulation's rules it was played under (REPLAY_RULES); missing before 0.9.193 (1). */
  rules?: number;
  /** Map id; missing in replays from before map files (the original map). */
  map?: string;
  /** An imported map, carried whole so the replay plays anywhere (checked again on reading, as any outside map), but
   * for its picture: a replay never shows it, and it weighs more than the rest of the map. */
  carte?: MapFile;
  /** A map this version does not have, replaced by another one (said to the viewer: the game may differ). */
  lostMap?: string;
  factions: Faction[];
  /** Each player's team; missing in replays from before teams (everyone alone). */
  teams?: number[];
  /** A Bac à sable with an enemy base (setup.ts sandboxSides); a Bac à sable without has one side. */
  sandbox?: true;
  biome: string;
  handicap: number[];
  ticks: [number, Command[]][];
  /** The tick the game was kept at (its playback stops there) and why it stopped; missing in older replays (played to
   * their last order, then on). */
  endTick?: number;
  end?: ReplayEnd;
  /** The game's seed the AIs drew their strategies with (they are not replayed: for the analysis); missing in older
   * replays, whose AIs drew from the sides and the map. */
  seed?: number;
  /** Each seat's AI strategy id when the game was kept (an AI may switch once, early: the last one), null for a seat
   * no AI played; for the analysis only (src/analysis/plan.ts). Missing in older replays. */
  strategies?: (string | null)[];
}

/** Why a kept game stopped: won, left (page closed, Quitter), cut on the network, or saved while it went on. */
export type ReplayEnd = 'victory' | 'left' | 'network' | 'ongoing';
const ENDS: readonly string[] = ['victory', 'left', 'network', 'ongoing'] satisfies ReplayEnd[];

/** Largest replay accepted (a long game is a few megabytes). */
export const REPLAY_MAX_BYTES = 32 * 1024 * 1024;

/**
 * A replay read from text (storage or a file), checked before anything plays it: its version, its ticks (pairs of a
 * tick ≥ 0 and its commands, in order), each command's player among the replay's, its sides (known factions, teams and
 * handicaps one each). An unknown map falls back to the original one, a missing biome to the desert. The reason in
 * French when it is not a replay that can be played.
 */
export function parseReplay(text: string): Replay | string {
  const bad = 'Ce fichier n’est pas un replay Xcraft lisible';
  if (text.length > REPLAY_MAX_BYTES) return `${bad} (trop gros).`;
  let r: Replay;
  try {
    r = JSON.parse(text);
  } catch {
    return `${bad}.`;
  }
  if (!r || typeof r !== 'object' || r.v !== 1) return `${bad} (version inconnue).`;
  const n = Array.isArray(r.factions) ? r.factions.length : 0;
  if (n < 1 || n > 8 || !r.factions.every((f) => typeof f === 'string' && Object.hasOwn(FACTIONS, f))) return `${bad} (camps inconnus).`;
  const counted = (a: unknown, ok: (v: unknown) => boolean) => Array.isArray(a) && a.length === n && a.every(ok);
  if (r.teams !== undefined && !counted(r.teams, (t) => Number.isInteger(t) && (t as number) >= 0)) return `${bad} (équipes).`;
  // A harvest handicap is a whole percent (AI levels: 60 to 130).
  if (!counted(r.handicap, (h) => Number.isInteger(h) && (h as number) >= 0 && (h as number) <= 1000)) return `${bad} (handicaps).`;
  if (r.sandbox !== undefined && (r.sandbox !== true || n !== 2)) return `${bad} (bac à sable).`;
  if (!Array.isArray(r.ticks)) return `${bad} (commandes).`;
  let last = -1;
  for (const entry of r.ticks) {
    if (!Array.isArray(entry) || entry.length !== 2) return `${bad} (commandes).`;
    const [tick, cmds] = entry;
    if (!Number.isInteger(tick) || tick < 0 || tick <= last || !Array.isArray(cmds)) return `${bad} (commandes).`;
    last = tick;
    for (const c of cmds) {
      if (!c || typeof c !== 'object' || !Number.isInteger(c.player) || c.player < 0 || c.player >= n) return `${bad} (joueur inconnu).`;
      // The same check as an order from the network; a Bac à sable has its switches too, an AI its resignation (never alone: the simulation ignores it there).
      if (!commandOk(c, n === 1 || r.sandbox, n > 1)) return `${bad} (commande invalide).`;
    }
  }
  // An end before the last order (or no number) is not one: played as an older replay.
  if (r.endTick !== undefined && (!Number.isInteger(r.endTick) || r.endTick <= last)) delete r.endTick;
  if (r.end !== undefined && !ENDS.includes(r.end)) delete r.end;
  if (r.seed !== undefined && (!Number.isInteger(r.seed) || r.seed < 0 || r.seed > 0xffffffff)) delete r.seed;
  if (r.strategies !== undefined && (!Array.isArray(r.strategies) || r.strategies.length !== n || !r.strategies.every((x) => x === null || (typeof x === 'string' && x.length <= 32)))) delete r.strategies;
  if (r.carte !== undefined) {
    const def = checkMap(r.carte, true, false);
    const why = typeof def === 'string' ? def : def.id !== r.map ? 'elle ne porte pas le nom de la partie' : unplayable(def);
    if (why || typeof def === 'string') return `${bad} (carte jointe : ${why}).`;
    r.carte = def;
  }
  if (!r.carte && r.map !== undefined && (typeof r.map !== 'string' || !Object.hasOwn(MAPS, r.map))) {
    r.lostMap = String(r.map).replace(/[^\w.-]/g, '').slice(0, 60); // shown on screen: letters only, never markup
    if (Object.hasOwn(RETIRED, r.lostMap)) r.map = RETIRED[r.lostMap];
    else delete r.map;
  }
  // Every side needs a start on the map it plays on (another one for a map this version lacks); a map from
  // outside, at a players count it offers (the counts it was checked at).
  if (n > Math.max(...(r.carte ?? MAPS[r.map ?? DEFAULT_MAP]).players)) return `${bad} (plus de camps que la carte n’a de places).`;
  // A Bac à sable game is one side alone, or two, on any map (Codex, 2026-11-26: refused for an imported one).
  if (r.carte && n > 1 && !r.sandbox && !r.carte.players.includes(n)) return `${bad} (la carte jointe ne se joue pas à ${n}).`;
  if (r.version !== undefined && (typeof r.version !== 'string' || !/^[\w.-]{1,24}$/.test(r.version))) delete r.version;
  if (r.rules !== undefined && !Number.isSafeInteger(r.rules)) delete r.rules;
  if (typeof r.biome !== 'string' || !/^[a-z-]{1,24}$/.test(r.biome)) r.biome = 'desert';
  delete (r as { perf?: unknown }).perf; // a measures file (measuresFile) carries its telemetry beside the replay
  // The page's maps stay as they are: the replay plays on its own copy (config.ts MAP), never one of the player's.
  return r;
}

/**
 * The simulation's rules a replay is played under, raised when they change for every game (0.9.193: wells, orders'
 * numbers, the Couloir aimed at an Espion; 3: chases and walks to a building planned in the tick's turn; 4: the balance designer's 03/12 rules, zone spells that do not add up, the Peau de roc on its own, every hurt credited to its maker; 5: a walker turned along a body that is not pushed; 6: the gods' radius at 80 %; 7: a god's troops out on its own level, a walker held going round a fixed body takes the other side; 8: the magic box, a group spread out or sent inside itself gathers; 9: a flyer kept out of a god on the ground; 10: the Titan, the Immortel and the Minotaure narrower, 0.83, 0.64, 0.45; 11: the balance designer's 05/12 rules, all four camps at once: energy at 1 a 2 s, cooldowns after the effect, repairs at 1 mineral a second, the Humains' mechanics; the Dieux' Retour à Asgaard, the tree in « or », melee gods at 2.5, the Drake géant, the Tempête de Zeus 7 s late, the ultimates charged again once over, and the Minotaure, Immortel and Titan smaller still; the Z's socle ranges, Jet sonique band, Réparateur, Pod on the creep, Impulsion; the Isdaris' Moissonneur repairs, Obélisque shield and Rappel, linked Portails, several Couloirs to one Observateur, the Disque on all round; 12: up to six players, several starts in a part of the map; 13: the balance designer's answers of 06/12, linked Portails in an attack-move, a Portail rebinding once its partner falls; the Z's range tables kept, a fifth level's step, the Jet sonique on buildings; the Dieux' Jeune Drake 2 of supply, Isis without healing, the Tempête de Zeus at half for all, the Sphinx's 15 s still statue, Gaïa's artefacts kept, Transfusion and Communion; the general rules: every unarmed unit along an attack-move, anyone on foot into a Fortin, no powers from a vehicle, the Festin on the hit points left, no net on a flyer; 14: the Jet sonique of a Tourelle or an Assimilateur sparing its side's buildings; 15: Gaïa's Téléportation out on the building's side toward the map's middle; 16: a Z site cancelled gives its drone back beside it; 17: a walker held a while planned again by lines its body may stand all along, not along a ramp's cliff side; 18: a walker held round a god summoning planned again round him, a waypoint within his body passed by; 19: the balance designer's answers of 11/12, a site cancelled at 75 % of what it cost in every camp, a Z drone given back with its hit points, the Double énergétique as hurt as its original and striking for show; 20: flyers going round the sanctuary's great gateways): a replay of other rules is announced, even from the same version number,; 21: the Psycho-assembleur's extensions raise a module, a building of its own beside it; 22: the Double énergétique without any of its original's passives (Q2 B of 11/12): no Danse du soldat, protection, aura, detection, cloak, regeneration, shield recharge, mine making, nor Couloir's end; 23: the Double énergétique keeps its original's sight, and Psycho-assembleur modules rise to 800 HP and 800 shield; 24: the Laser lourd splits into two sweeps that hit allied and enemy units): a replay of other rules is announced, even from the same version number,
 * rather than drifting silently (Codex 29/11).
 */
// 25: the Mur d'énergie blocks the Laser lourd's sweeps, and the Double inherits sight separately from flight.
// 26: the Mur d'énergie's exact shot line (a corner or an edge stops it, the same turned or mirrored); a module lost takes
// the units that need it out of its building's queue, paid back; two Psycho-assembleurs never keep the same module place.
// The balance designer's 12/12: the Déflecteur hides flyers too, the Double comes whole and an enemy detector tells it,
// the Silence des ions stops only what costs energy, allies and enemies.
// 27: no unit ability from a caster fallen, or sheltered in a Fortin fallen, as the tick's commands begin (point 349).
// 28: fallen units and passengers of fallen shelters cannot complete a recall, trigger a mine or fuse, join a Fusion,
// give or receive Odin's war aura, or take part in separation where those actions require them to be active (point 353).
// 29: Thor gains energy and Courroux du marteau spends it (point 357); a Double keeps its flight,
// and Silence des ions stops casts paid from the caster’s own energy at either end (point 352).
// 31: a god or an uprooted building is never pushed back by a foe (point 355); along an attack-move, a unit going after
// a foe out of its reach turns to a nearer one as urgent (point 354).
//     Of a queue only what is being made counts in the supply, the next waiting for room to start (point 361).
//     Units on a ramp are seen from the ground below it, all but those on its top tile (point 359).
// 32: blasts mirrored across the victim's home axis tie, whichever side they come from (point 363).
//     a walker round a fixed body by the side the ground leaves room on, squeezing by where neither does, its count of
// ticks held there started afresh out of the pushes; a god's troops out on its own plateau (point 189 a). Along an
// attack-move, a foe lost from view with no straight way to it is left be a while, and a second given up so walks it on
// calm (point 364). A goal in the other half of a tile two plateaux pinch is sought there, by the way round (point 148).
//     each AI thinks on its own tick, spread by seat over ten (backlog 152).
//     the Orbe de commandement's and the Trône's extensions are modules at 3, 7 and 9 round them, outliving them idle
//     and hooked again by the same type rebuilt in place; a Bouclier de plasma covers the group; the Béhémoth needs the
//     Pyramide (point 321).
// 33: no unit is pushed by a foe, a god included: a walker is sent back from one standing, and goes round it; an ally
// standing is gone round, and pushed only once it bars the walk outright (no room past it, a second with no headway, or
// standing on the spot a fight leads to) (point 367, Q16).
//     a goal out of reach whose nearest tile lies out of sight, a long way round, ends at one in sight as near within a
// tile (backlog 144).
// 34: no step between two tiles whose cliff feet face each other across their shared edge (plateaux a knight's move
//     apart), and the ties of a way from a tile to its own other half taken from the very points (point 148).
//     A long way round given up for one in sight is searched no further than it is worth, and no longer lent to the
//     units by it (backlog 144).
// 35: the Portail's extensions as modules on its grid (point 321): its research in the Laboratoire, a module whose
//     building fell does nothing.
// 36: the Portail's Miniportail at 4 of its grid and its Cuve génétique at 6 (the user 15/12), no longer at 7 and 9.
//     A level ending in a Laboratoire orphaned by its Portail, once had elsewhere, gives nothing twice; no level skipped.
// 37: the Psycho-assembleur's research in its Totem (point 321): none in the building, no unit and research at once in
//     one queue; its Assembleur inférieur makes two units at once; the Chasseur discobole needs no extension.
// 38: the Psycho-assembleur's finished modules outlive it, unplugged, and hook onto one rebuilt in its place (backlog
//     385, Adrien 19/12, Q21): the Totem's research paused, nothing added, a cancel paid back in full; the AI takes it back.
// 39: a level ending in a module once had elsewhere pays its cost back (backlog 385, Fable): nothing lost while paused.
// 40: a unit out of a building beside it, on a tie of distance, on the tile furthest left of the line to its point
//     (besideTile): the scan's order no longer picks it, the same with the map turned.
// 41: a player left with only unplugged modules is defeated (backlog 395, Adrien 20/12, Q26 B).
//     A level paused in an unplugged module holds its line: none of it researched elsewhere till taken out (Q27 B).
// 42: a research level only once the one below is had, none of its line already queued (the user 20/12, as in SC2).
// 43: modules pause as soon as their host dies; units rally to an unseen enemy's last known position
//     (Codex review of the Totem, 20/12).
// 44: Adrien 20/12 for every side: the Divinité class (D), the harvesters' attack (I M 5, IL MM 3, S D 2, every 2.5 s),
//     a repair order of its own (Réparer).
// 45: Adrien 20/12 for the Humains: new attacks and cadences, Refuge (4 serfs) in both Casernes, Mort aux faibles,
//     Lames empoisonnées on I, IL and D only, Munitions alchimiques (60 to all) splashing with Armes chimiques;
//     for the Isdaris: their numbers; robots build nothing, the Obélisque projected; the Rappel after the
//     Orbe de commandement; the Baliste rooted after its shots and its Tir d'obus; the Béhémoth's three rays; the
//     Transporteur and the Drone de protection in place of the Drone protecteur; the Porte temporelle in place of the
//     Couloir; the Voyageur recharges units only; the Trône phases 15 of supply at most;
//     for the Z: the weapons' new values and the Canon X-04's minimum range, the Arc électrique's leaping
//     bolt, the Optimisation perfectionnée a research, the ground and flying socles' armour apart, the Hexapode N3;
//     for the Dieux: the units' and gods' numbers (each god level its own table, time between blows, splash),
//     the Golem's two attacks, Fontaine du Nil on the Titan and the Yggdrasill, four more Artefacterie improvements
//     within 12 tiles, Levée de bouclier, Nuée on machines, Retour à la vie, an aimed Rayon de mort.
// 46: a worker finding its field busy goes to one fewer are bound for, else waits there (backlog 141, Q29 B);
//     a Canon X-04 under an attack-move lets a target too near be and keeps on its way.
// 47: a tick's planning stops at so many search nodes (planIn, backlog 152): units sent far set out over the next
//     ticks; a rooted Baliste is not pushed either.
// 48: Adrien's answers of 21/12 (Q30-Q62): Odin's tables by level and his Cri de guerre, his war aura gone; the
//     Rayon de mort's first shot at Hadès's attack range; the gods detect only with the Perception; the Titan mended
//     by every healer; no Soumission aimed at a god; the Cadavre réanimé at 2.7 s; the Pégase's +50 hp and +1 armour
//     its own; Serfs aboard the flying Caserne; four in every Refuge; the Transporteur at 550 / 200 and 2 of supply,
//     repaired by the Moissonneur; the Z drones, Espion and Barge under the Blindages.
// 49: Le Grand Sanctuaire (point 433): its round arch two tiles further on its top ground, which flyers go round there
//     now, and the corner of its four high plateaus under the portico's pier raised to them (no longer walked).
//     Les Ponts: its chasm and bridges drawn as polygons, its minerals moved.
// 50: the Portail's modules on tiles of their own (backlog 459): the Laboratoire 1 tile to the north, the Miniportail and
//     the Cuve génétique 1 by 2 at the south of its east and west sides, no longer 2 by 2 at 3, 4 and 6.
// 51: Adrien's mail of 22/12, for the Dieux: an Élémentaire in the air over ground nobody walks on takes no form that
//     walks, and merges where the other one stands; a Nain's leap (Célérité) ends with a blow of its own; Isis has her
//     Soins divins back, for one other god; a Sphinx in stone strikes only within 110° before it; a Tempête de sable stops the
//     shots of all caught in it, and those at them from outside.
//     And for the Z and the Isdaris: backlog 506 to 521.
// 52: Les Ponts: its bridges, its causeways and the ramps of its mains and naturals widened (backlog 472).
// 53: what stands in the fog no longer answers an order (backlog 553): the build order, the Projection, the
//     materialisation and the Redéploiement judge the ground as the player sees it, and a worker finds out on the spot.
//     And the minerals and wells of the outer bases in an arc, on Les Ponts, Ville de nuit, Astéroïdes and the remastered
//     Origine, Carrefour, L'Anneau and Le Col; the edge bases of Origine and Carrefour on more ground (backlog 557).
// 54: the balancer's rules of 23/12: Osiris rises 6 s after his death, the Tempête de sable stops the buildings' shots, the
//     Balise is set down where told, the gates share one garrison, the Humans' numbers and researches; ten minerals and
//     two wells at every base of Thermes.
// 55: a tree told to take root on ground its player does not see goes up to see it first (backlog 569); the shared centre
//     of Carrefour and its remastered twin gets a well before each of its four ramps, its minerals in four arcs.
// 56: Adrien's rules of 23/12: the Trébuchet's 3.2 s pace at the units of class S too, never at the gods, and its rock at
//     every class S, uprooted trees and floating Orbes too; the Redéploiement gives its 50 minerals back when its spot is
//     taken. And the AI's wells: from three bases on, only a raid by the well itself holds it.
// 57: every flyer keeps a least distance of 1 from what it shoots at on the ground, and steps back when nearer (Adrien
//     24/12, provisional).
// 58: a flyer nearer than that least distance never shoots its ground target; unable to get away, it turns to a foe far
//     enough (Q90 B).
// 59: the scenery's big stones stop ground units and buildings (backlog 598). A replay from before plays without them
//     (replayMap).
// 60: Adrien's rules of 25/12: the Caserne's units 10 hp more with Croissance économique; the Branche's blow by class,
//     every 2.5 s; Odin's Foudre holds a zone; the Barge takes the Centre K's kits; the Scarabée's shooters fire at the
//     target it is given, an ally too; the Hexapode N3 and the Barge N2 are MM; on the ground a foe never moves a unit
//     standing, nor sends a walker backwards, and nobody moves a Sphinx in stone. A passenger that only shelters in the
//     Scarabée no longer shortens its reach, and none aboard fires at a building under a Bouclier de plasma.
//     And the ground: no building on the Thermes' parapets (replayMap); the big stones' tiles moved on Origine, Carrefour,
//     their remastered twins, trois-contre-trois and quatre-contre-quatre.
// 61: Adrien's rules of 26/12: a god takes one supply once Offrandes are offered; the Artefacterie reaches 20 tiles;
//     Isis's Résurrection aimed, 2 s of rest; the Voile de nuage hides infantry alone; Jörmungand's avatar 30 s; the
//     Antre at 700 and its Bienfaits de l'expansion; Gaïa's levels at 700 and 900, 50 and 60 s; the Intelligence
//     centrale at 900. An ally told to hold its position never steps aside; a worker rallied on an energy building goes in.
//     His answer of 27/12: an Assimilateur's weapon fires off the creep too.
// 62: Adrien's rules of 27/12: a worker right-clicked on a hurt energy building or transport goes in, and mends it only
//     when it is full. An order with no way left past allies told to hold is dropped (Q104 B).
// 63: his rules of 27/12 on the Z: Intelligence centrale 3500 hp, Balise de vacarme 15 a second, the Réparateur's beams,
//     the Lance-flammes' zone, the Jet sonique and the Laser lourd in the air from a flying socle alone, the latter sparing
//     its side's units, the Accumulateur's energy and its Décharge. The Antre at 3000 hp, its Bienfaits de l'expansion shrinking.
// 64: his answers of 28/12: a unit struck by its own allies gives no more ground than to foes; a melee fighter seeks a way
//     round its allies in the fight before it pushes them; an order barred by allies told to hold is dropped after 2 s, a
//     patrol turned round.
// 65: his answers of 28/12: the Lance-flammes' zone 0.25 at level 1 and 0.25 more a level (Q108 B), the Laser lourd's
//     sweep spares its side's buildings too (Q112 B); the Laboratoire at 350 minerals, no energy, the Cuve génétique at
//     200 and 200, 40 s.
// 66: his rules of 28/12: the Canon orbital at 1200, armour ignored (Q124 A); two modules at most on an Isdaris building
//     (Q125 A); each of the Trône's modules blocks the corner it is drawn on (Q123 A, Q126 A); Attaque de mêlée and
//     Attaque à distance for the Portail's units, the Créature at 80 minerals; the Dieux' ranged upgrades at the melee
//     cost; nobody goes between two allies told to hold (Q121 A).
// 67: a crowd on a move no longer forces its way between two foes standing with no room between them: it rounds them on
//     their outer sides (backlog 714, a trial of the rule, Q128 and Q129 put to Adrien).
// 68: the Psycho-assembleur's and the Orbe de commandement's modules on the tiles they are drawn on, the Portail's (backlog 698).
// 69: the Caserne volante rests 1 s after « Décoller » and after « Atterrir »; an order given meanwhile is ignored (Q133 C).
// 70: Adrien's mail of 29/12, first batch: the Alchimisterie at 2200 HP, the Grande Alchimisterie at 2400 and 60 s, the
//     Métallurgie at 2800; Festin needs the Grand Conseil; the Tour alchimistique at 27 against the air, every class;
//     the Explosion suicidaire hurts allied buildings too; an Observateur's energy comes back while it holds a Porte
//     temporelle; the Orbe plasma no longer drifts (its Redéploiement kept, Q138).
//     Second batch: the Hauts Fourneaux (the Métallurgie grown: the Char Pégase, Décollage and the Munitions alchimiques
//     only there); no Armes chimiques; the Observatoire each Tour's own (75 and 75, 25 s, radius 6), off the Forge; the
//     Lunettes alchimistiques at the Forge, the Alchimiste a detector with them only.
//     The Réservoir de substances at 370 HP and 1 of armour, its shot whole over a radius of 2, allies too, a puddle of
//     acid left 3 s (Q136); its Acide anti-structure at 25 of energy for 150, armour ignored, again
//     every 2 s till an order or the energy's end.
//     Several Grands Conseils, their Planification adding up to 50 % (10 % each, Q139). The Flamboiement
//     d'Amon-Râ falls 3 s after its cast, radius 6, on I, IL, M and MM only: no attack, but they move and cast.
//     The Conseil Itinérant (a Grand Conseil grown once a Grande Alchimisterie or the Hauts Fourneaux stand, 750 and
//     375, 80 s, one per player): a flying unit of 4500 HP at 2.1, four projectiles of 24 a volley, Serfs trained in
//     flight (1 s still as each steps out), Refuge, the Planification, the Présence galvanisante (+10 % of damage at
//     16) and a detector (his answers of 30/12, Q134 and Q135: range 8, a volley every 1.5 s, detection at 14). The Char
//     Pégase on the ground: no zone of its own, one of 1 with the Munitions alchimiques, whole and on allies too (Q137, Q145).
//     His answers of 30/12, Q140 to Q149: the puddle of acid bites whatever the armour; the Réservoir as wide as the Char
//     Pégase, 4 of supply, and silent while its Acide goes on; the Char Pégase at 650 and 300; the Conseil Itinérant let
//     off the flyers' least distance, shooting as it flies on, and a building for the defeat.
//     Q151: zone spells do not add up by kind only (two Pluies de feu, two Explosifs toxiques, two puddles, two Balises
//     de vacarme); two of different kinds each bite.
// 71: Adrien's mail of 30/12 (« XCRAFT MaJ Z »). The numbers: the Drones, the Pods, the Intelligence suprême, the socles
//     and their evolutions, the researches, the weapons' surcharges, the Arc électrique at 19, the Canon X-04 at 9 of range.
//     The tree: the Nid, the Grande Tanière, the Grand Nid, the Centre A+, the Centre K evolved from the Centre O, the Pod
//     supérieur with a Centre T. The researches: Attaques physiques and rayonnantes, Pods fortifiés, the Optimisation
//     perfectionnée a passive. A socle evolving, 5 of armour more, pushed by nobody; the Lance-flammes on the flying ones.
//     Retour à Asgaard, a group teleported and a Mine alchimique over a cliff land on the side of the map's middle.
// 72: point 759. A passage one tile wide between a drop and a plateau lets the units in; of two allies that meet in one,
//     the younger gives way; a worker held on its errand pushes the idle ally in its way aside, as on a move; one held a second by an
//     ally that never moves (told to hold, summoning) goes round it.
// 73: Adrien, Q163 B (31/12). The Optimisation perfectionnée only from a Centre O or a Centre K on its creep.
export const REPLAY_RULES = 73;
const ROCKS_SINCE = 59;
const PARAPETS_SINCE = 60;

/** The map a replay plays on, its ground as it was then: no big stones before they stopped anyone, nor the notches cut for
 * them, and no parapets shut to buildings before the rules 60. (One of the rules 59 plays on the big stones of today, moved
 * since on the six maps named there: versionNote warns.) */
export function replayMap(r: Replay): MapFile {
  const def = r.carte ?? mapFile(r.map);
  if ((r.rules ?? 1) >= PARAPETS_SINCE) return def;
  if ((r.rules ?? 1) >= ROCKS_SINCE) return { ...def, unbuilt: undefined };
  return { ...def, rocks: undefined, rocks4: undefined, unbuilt: undefined };
}

/** This build's version, written into the replays it saves. */
export const GAME_VERSION = typeof __VERSION__ === 'string' ? __VERSION__ : 'dev';

/** What to say before playing a replay from another version (its rules may differ: it may not follow the game), or null. */
export function versionNote(r: Replay): string | null {
  if (r.version === GAME_VERSION && (r.rules ?? 1) === REPLAY_RULES) return null;
  if (r.version === GAME_VERSION) return `Replay enregistré avec d’autres règles de jeu (version différente) : la partie rejouée peut s’écarter de l’originale.`;
  const which = r.version ? `de la version ${r.version}` : 'd’une version antérieure';
  return `Replay ${which} (jeu en ${GAME_VERSION}) : les règles ont pu changer depuis, la partie rejouée peut s’écarter de l’originale.`;
}

/** The page's address with the replay's own planet: the map's shape may depend on it, so it wins over the URL and the settings. */
export function withReplayBiome(params: URLSearchParams, r: Replay | null): URLSearchParams {
  if (!r) return params;
  const p = new URLSearchParams(params);
  p.set('biome', r.biome);
  return p;
}

/** Where a replay to play comes from: the last game kept on this browser, or a file just opened. */
type ReplaySource = 'last' | 'file';

/** A file opened, as read back from IndexedDB before the game's modules ran (see boot.ts). */
let opened: string | null = null;

/** The replay to play from `source` (an address from before the two were told apart, `?replay`, means the last game).
 * One that does not check out is not played, but the last game kept is never wiped for it: a newer build may read it
 * (Codex 29/11). */
export function readReplay(source: ReplaySource): Replay | null {
  try {
    const text = source === 'file' ? opened : localStorage.getItem(REPLAY_KEY);
    if (!text) return null;
    const r = parseReplay(text);
    if (typeof r !== 'string') return r;
  } catch {
    // storage unavailable
  }
  return null;
}

/** IndexedDB, where a file opened waits for the page that plays it: no quota as small as the session's storage. */
function fileStore<T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((done, fail) => {
    const open = indexedDB.open('xcraft', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('replay');
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const tx = db.transaction('replay', mode);
      const req = act(tx.objectStore('replay'));
      // Settled with the transaction, not the request: a write is only there for the next page once committed.
      tx.oncomplete = () => (db.close(), done(req.result));
      tx.onerror = tx.onabort = () => (db.close(), fail(tx.error ?? req.error));
    };
  });
}

/** Run first (boot.ts) on a page playing a file: reads back the one its address names (`&file=`) for `readReplay('file')`. */
export async function loadOpenedReplay(): Promise<void> {
  const id = new URLSearchParams(location.search).get('file');
  if (id) opened = (await fileStore<string | undefined>('readonly', (s) => s.get(id)).catch(() => undefined)) ?? null;
}

/** Keeps the game as the "last game"; false when it could not be written (storage full or blocked). */
export function saveReplay(r: Replay): boolean {
  try {
    localStorage.setItem(REPLAY_KEY, JSON.stringify(r));
    return true;
  } catch {
    return false;
  }
}

/** `file`: the opened file's key in IndexedDB, kept in the address so a reload plays that file, whatever other tabs opened since. */
export function playReplay(r: Replay | null, source: ReplaySource, file?: string): void {
  if (r) leave(() => (location.search = keepDa(`?replay=${source}${file ? `&file=${file}` : ''}&speed=2&biome=${r.biome}`)));
}

/** A replay as its file was, to save again: whole, with its own map's id (even one this version lacks). */
export function replaySource(r: Replay): Replay {
  const { lostMap, ...source } = r;
  return lostMap ? { ...source, map: lostMap } : source;
}

export function downloadReplay(r: Replay): void {
  saveFile(`xcraft-${r.factions.join('-')}-${new Date().toISOString().slice(0, 16).replace(':', 'h')}.json`, JSON.stringify(r));
}

/** A file handed to the browser's downloads (no dialog, no server). */
export function saveFile(name: string, text: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

/**
 * The measures of a game, one file to send: the replay itself (it opens as a replay, `Ouvrir un replay`) with the
 * telemetry beside it under `perf`. Named by the sides and the local date and time: xcraft-mesures-humains-z-2026-11-20T14h05.json.
 */
export function measuresFile(r: Replay, perf: unknown, at = new Date()): { name: string; text: string } {
  const two = (n: number) => String(n).padStart(2, '0');
  const when = `${at.getFullYear()}-${two(at.getMonth() + 1)}-${two(at.getDate())}T${two(at.getHours())}h${two(at.getMinutes())}`;
  return { name: `xcraft-mesures-${r.factions.join('-')}-${when}.json`, text: JSON.stringify({ ...r, perf }) };
}

/**
 * The measures' buttons on the end-of-game banner, none unless the game is measured (`on`): a button to save them
 * (the user, 06/12: « avec bouton dédié au lieu du téléchargement automatique »), then where the file `saved` went.
 */
export function measuresButtons(on: boolean, saved: string): string {
  if (!on) return '';
  if (!saved) return '<button data-p="perfrec">Enregistrer les mesures</button>';
  return `<p class="measures">Les mesures de la partie sont dans le dossier Téléchargements : <b>${saved}</b>.<br>Envoyez ce fichier à l'équipe du jeu. Rien ne s'est téléchargé ? « Enregistrer à nouveau ».</p><button data-p="perfrec">Enregistrer à nouveau</button>`;
}

/**
 * Whether the measures are saved by themselves as the game is left: only when the tab is closed before the game's end,
 * once, or they would be lost. Left by the game's own buttons (`leaving`: Quitter, Recommencer, the analysis' way to the
 * menu), never: the analysis and the pause menu have the button (the user, 08/12: the file saved by itself again, and on
 * an iPhone its download dialog, cancelled, relaunched the match over and over).
 */
export const autoMeasures = (on: boolean, autoSaved: boolean, over: boolean, leaving: boolean): boolean => on && !autoSaved && !over && !leaving;

/**
 * The buttons the analysis' bar takes along on the way to the menu: from the end banner, its others (« Enregistrer les
 * mesures » among them); from the pause menu's « Quitter la partie », its measures button if the game is measured.
 */
export function analysisMore<T>(fromBanner: boolean, bannerOthers: T[], pauseMeasures: T | null, on: boolean): T[] {
  if (fromBanner) return bannerOthers;
  return on && pauseMeasures ? [pauseMeasures] : [];
}

/** Lets the player pick a replay file, then plays it. */
export function openReplayFile(): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'application/json,.json';
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;
    if (file.size > REPLAY_MAX_BYTES) return alert('Ce fichier n’est pas un replay Xcraft lisible (trop gros).');
    let text: string;
    try {
      text = await file.text();
    } catch {
      return alert('Ce fichier n’a pas pu être lu.');
    }
    const r = parseReplay(text);
    if (typeof r === 'string') return alert(r);
    // Keys by time, so the oldest files go first: the last few stay for the tabs still playing them.
    const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    try {
      await fileStore('readwrite', (s) => {
        const keys = s.getAllKeys();
        keys.onsuccess = () => keys.result.slice(0, -3).forEach((k) => s.delete(k));
        return s.put(JSON.stringify(r), id);
      });
    } catch {
      return alert('Ce replay n’a pas pu être gardé par le navigateur (stockage bloqué ?).');
    }
    playReplay(r, 'file', id);
  };
  input.click();
}
