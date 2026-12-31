/** Players' commands into orders: what World.step applies first each tick. */
import BALANCE from '../balance.json';
import { ABILITIES, abilitiesOf, ARTEFACTS, type BuildingDef, DEFS, depthOf, type Faction, FACTIONS, placedInert, RAPPEL, raises, reaches, spell, type UnitDef, type UpgradeDef, WEAPONS, withKit } from '../data';
import { onMap, recharge } from './abilities';
import { OTHER_ZONE } from './buildings';
import { healable, hits } from './combat';
import { commandOk } from './validate';
import { FP, dist, idiv, isqrt, ticks, tileOf, toFp } from './fixed';
import { type Order, cdOf, flies, jolted, repairs, type Entity, type Command, type World } from './world';

/** A research whose line is held by a level paused in an unplugged module (Adrien 20/12, Q27 B, backlog 395). */
export const PAUSED_LINE = 'Une recherche de cette ligne est en pause dans un module non relié : annulez-la pour la relancer ailleurs.';
/** A level ordered before the one below is had (the user 20/12, as in SC2). */
export const NEED_PREVIOUS = 'Niveau précédent requis : attendez la fin de sa recherche.';

/** The supply building of each faction, for the "not enough supply" message. */
export const SUPPLY_NAMES: Record<Faction, string> = { humains: 'greniers', isdaris: 'réserves psy', z: 'pods', dieux: "branches d'Yggdrasill" };

/** The player's own entities named by a command, each once. */
export function owned(this: World, c: Command): Entity[] {
  return [...new Set(c.ids)].map((id) => this.entities.get(id)).filter((e): e is Entity => !!e && e.owner === c.player);
}

/** « Requiert : … » while the research is not done, for a message or a greyed button; nothing once it is. An extension: on `at` (hasExt). */
export function needs(this: World, player: number, research?: string, at?: Entity): string | undefined {
  if (!research) return undefined;
  // A building to stand, finished (the Rappel's Orbe de commandement, Adrien 20/12).
  const built = DEFS[research].kind === 'building' && [...this.entities.values()].some((b) => b.owner === player && b.type === research && b.buildLeft === 0 && b.hp > 0);
  const done = DEFS[research].kind === 'building' ? built : (DEFS[research] as UpgradeDef).host ? this.hasExt(player, research, at) : this.level(player, research) > 0;
  return done ? undefined : `Requiert : ${DEFS[research].name}`;
}

/** A god's improvements from the Artefacterie, those bought and those queued. */
export function artefacts(this: World, g: Entity): number {
  return g.arts.length + g.queue.filter((q) => ARTEFACTS.includes(q)).length;
}

/** Into a producer's queue, already paid for, with the weapon chosen for a Z socle; it starts at once when first. */
export function enqueue(this: World, b: Entity, type: string, kit = ''): void {
  b.queue.push(type);
  b.kits.push(kit);
  if (b.queue.length === 1) {
    b.trainLeft = this.trainTime(b, type);
    b.stalled = false; // let in only with room in the supply (command 'train')
    b.paused = false; // a new queue: not the one paused before
  }
  // A god summoning or going up a level stops where it stands.
  if (this.busy(b) && b.order && STILL.has(b.order.kind)) this.setOrder(b, null);
}

/** What a god that is busy may not do: walk or fight. */
/** Orders a unit keeps queued behind the one under way (Shift). */
export const MAX_QUEUED = 20;
export const QUEUE_FULL = `File d'ordres pleine (${MAX_QUEUED + 1} ordres).`;
const STILL = new Set(['move', 'attack', 'attackMove', 'follow', 'enter', 'build', 'cast']);
/** What a Sphinx in stone cannot do: walk (Adrien 06/12); it still fires at what is in reach. */
export const WALKS = new Set(['move', 'attackMove', 'follow', 'enter']);

/**
 * A god other than Gaïa summoning, going up a level, or raising a building: it neither moves nor fights till that is
 * done (balance designer, 2026-11-22). Gaïa's buildings rise alone and her Esprits come out as she walks.
 */
export function busy(this: World, e: Entity): boolean {
  const d = e.def as UnitDef;
  if (!d.unique || d.faction !== 'dieux' || !d.levels || e.type === 'gaia') return false;
  if (e.queue.length) return !e.paused;
  const b = e.raising ? this.entities.get(e.raising) : undefined;
  if (b && b.hp > 0 && b.buildLeft > 0) return true;
  e.raising = 0;
  return false;
}

/**
 * A paused god takes its summoning up again by itself (balance designer, mail of 2026-11-28: « dès que la divinité a
 * terminé son déplacement ET/OU que plus aucun ennemi n'est visible »): once it has no order left (its move done, its
 * fight over) and no enemy it sees stands within its sight: a unit, or a building that can shoot now (a Tourelle, not
 * one frozen or off its creep), or whose garrison shoots out of it (a Fortin; Codex 29/11). With enemies in sight it stays free, to fight them.
 * Only those it can fight: not a flyer out of its weapon's reach (Thor under Dragons), nor one it gave up as out of
 * reach (below a cliff): kept paused by them, it neither fought nor summoned, for ever (the user, 04/12).
 */
export function mayResume(this: World, e: Entity): void {
  if (!e.queue.length) return void (e.paused = false);
  // Its next waits for room in the supply (buildings.ts next): paused till there is.
  if (e.stalled && !this.roomFor(e.owner, e.queue[0])) return;
  if (e.order || e.next.length) return;
  // A chase just given up as out of reach (combat.ts chase): the others in sight likely are too, and with one target
  // ignored at a time it went from one to the next for ever, two serfs walled off (Fable review of a052bd32).
  if (this.tick < e.calmUntil) return void (e.paused = false);
  const sight = (e.def as UnitDef).sight * FP;
  const a = this.weapon(e);
  for (const t of this.around(e.x, e.y, sight)) {
    const threat = t.def.kind === 'unit' ? !t.inside : t.def.kind === 'building' && (!!this.firing(t) || this.garrisonShoots(t));
    if (a && (!hits(a, t) || (t.id === e.ignore && this.tick < e.ignoreUntil))) continue;
    if (threat && t.hp > 0 && this.hostile(t.owner, e.owner) && this.gap(e, t) + e.radius <= sight && this.sees(e.owner, t)) return;
  }
  e.paused = false;
}

/** What a busy god is doing, for the message. */
export function busyWith(this: World, e: Entity): string {
  return e.queue[0] === 'niveau' ? 'monte de niveau' : ARTEFACTS.includes(e.queue[0]) ? 'reçoit un artefact' : e.queue.length ? 'invoque' : 'élève un bâtiment';
}

export function apply(this: World, c: Command): void {
  // The same check as for the other side's orders and a replay's (sim/validate.ts): none accepts what another drops.
  if (!commandOk(c, true, true)) return;
  if (this.players[c.player]?.inert) return; // the Bac à sable's side not played gives no order
  const mine = this.owned(c);
  // Held by an Impulsion magnétique alone, it takes an order to go or fight for later (équilibreur 05/12); nothing that
  // acts at once (unload, evolve, cast).
  const later = c.kind === 'move' || c.kind === 'smart' || c.kind === 'attack' || c.kind === 'patrol' || c.kind === 'stop' || c.kind === 'hold' || c.kind === 'build';
  const units = mine.filter((e) => e.def.kind === 'unit' && (e.held === 0 || (later && jolted(e, this.tick))) && !e.inside);
  const buildings = mine.filter((e) => e.def.kind === 'building' && e.buildLeft === 0);
  if (c.kind === 'move' || c.kind === 'smart' || c.kind === 'attack' || c.kind === 'patrol' || c.kind === 'stop' || c.kind === 'build' || c.kind === 'hold') {
    for (const e of units) e.stand = c.kind === 'hold';
  }
  // An explicit move or attack (balance designer, mail of 2026-11-28): a god summoning stops, its queue paused, progress
  // and price kept; it walks or fights, then takes the summoning up again (mayResume) or at « Reprise de la production ».
  // The calm of a chase given up before is over: left, it resumed by enemies within reach (Fable review of c3585433).
  if (c.kind === 'move' || c.kind === 'smart' || c.kind === 'attack' || c.kind === 'patrol') for (const e of units) {
      if (e.queue.length && this.busy(e)) [e.paused, e.calmUntil] = [true, 0];
      else if (e.paused) e.calmUntil = 0; // paused already (busy() is false then): its calm is over all the same (Fable review)
    }
  switch (c.kind) {
    case 'sandbox': {
      // Never in a real match: only a match with one player has these tools.
      const p = this.players[c.player];
      if (!this.solo || !p || (c.tool !== 'unlimited' && c.tool !== 'instant' && c.tool !== 'reveal')) return;
      p[c.tool] = !!c.on;
      return;
    }
    case 'camp': {
      const [from, to] = [this.players[c.player], this.players.find((p) => p.inert)];
      if (!this.camps || !from || !to) return; // never with enemies placed alone: no base to play
      to.inert = undefined;
      from.inert = true;
      // The options picked stay with whoever plays.
      for (const t of ['unlimited', 'instant', 'reveal'] as const) [to[t], from[t]] = [from[t], undefined];
      return;
    }
    case 'dummy': {
      if (!this.solo || !placedInert(c.type)) return;
      if (DEFS[c.type].kind === 'building') {
        // Its first tile, as spawn takes it; bound to no power, creep nor requirement (canPlace without a player).
        if (!this.canPlace(c.type, tileOf(c.x), tileOf(c.y))) return void this.say(c.player, 'Emplacement impossible.');
        this.spawn(c.type, this.inertSide(), c.x, c.y);
        return;
      }
      const [x, y] = [Math.min(this.map.width * FP - 1, Math.max(0, c.x)), Math.min(this.map.height * FP - 1, Math.max(0, c.y))];
      this.place(this.spawn(c.type, this.inertSide(), x, y), x, y);
      return;
    }
    case 'resign': {
      const p = this.players[c.player];
      if (!p || p.resigned || this.winner !== null || this.solo) return;
      p.resigned = true;
      for (const o of this.players) if (o !== p) this.say(o.id, o.team === p.team ? 'Votre allié abandonne.' : "L'adversaire abandonne.", 'alert');
      return;
    }
    case 'stop':
    case 'hold':
      for (const b of buildings) b.focus = 0;
      units.forEach((e) => {
        e.next = [];
        this.setOrder(e, null);
      });
      return;
    case 'repair': {
      // The repair a right click gives (smart), from its button (Adrien 20/12).
      const t = this.entities.get(c.target);
      const menders = units.filter((e) => (e.def as UnitDef).worker && t && t !== e && t.owner === e.owner && t.hp < t.maxHp && t.buildLeft === 0 && repairs(e.type, t));
      if (!menders.length) return void this.say(c.player, t && t.hp >= t.maxHp ? 'Rien à réparer.' : 'Ne peut pas réparer cela.');
      for (const e of menders) this.setOrder(e, { kind: 'repair', target: t!.id, owedM: 0, owedE: 0 });
      return;
    }
    case 'patrol': {
      const fighters = units.filter((e) => this.weapon(e) || this.healRate(e));
      const [ox, oy] = this.formation(fighters, undefined, [c.x, c.y]);
      for (const [i, e] of fighters.entries()) this.setOrder(e, { kind: 'attackMove', x: c.x + ox[i], y: c.y + oy[i], target: 0, back: [e.x, e.y] });
      return;
    }
    case 'unqueue':
      // Not a new order: the lists stay but for the one taken out (setOrder drops them for the command being applied).
      this.commanding = null;
      for (const e of units) {
        const now = e.order ? 1 : 0;
        const list = e.order ? [e.order, ...e.next] : e.next;
        const i = c.oid !== undefined ? list.findIndex((o) => o.oid === c.oid) : c.slot === undefined ? -1 : c.slot < 0 ? list.length - 1 : c.slot;
        if (i < 0 || i >= list.length) continue;
        if (i < now) this.setOrder(e, null);
        else e.next.splice(i - now, 1);
      }
      return;
    case 'unload':
      // Not out of a flying transport shot down before the commands: its passengers go down with it (bury), unloaded or not.
      for (const b of [...buildings, ...units].filter((b) => !(this.fallen.has(b.id) && b.def.kind === 'unit' && flies(b))))
        for (const u of [...this.entities.values()]) {
          // Porte temporelle (Adrien 20/12): one hold for all the side's gates, let out by the one standing (not rising).
          if (b.type === 'portetemporelle' && b.buildLeft === 0 && u.inside !== b.id && this.entities.get(u.inside)?.type === 'portetemporelle' && this.entities.get(u.inside)!.owner === b.owner) u.inside = b.id;
          if (u.inside !== b.id || (c.unit !== undefined && u.id !== c.unit)) continue;
          this.leave(u);
          // Équilibreur 01/12: serfs let out of the Conseil des Échevins go by its rally point, as those it trains.
          if (b.type === 'conseil' || b.type === 'grandconseil') this.rallyOn(u, b);
        }
      return;
    case 'move':
      this.moveGroup(units, c.x, c.y);
      return;
    case 'smart':
      this.smart(c, units, buildings);
      return;
    case 'rally': {
      const t = this.target(c);
      for (const e of mine) if ((e.def as UnitDef).trains?.length && e.buildLeft === 0 && !e.inside) this.setRally(e, c, t);
      return;
    }
    case 'attack': {
      const t = this.target(c);
      // A defence fires at what is pointed out, an ally too, as long as it is in reach (équilibreur 24/11).
      for (const b of buildings) if (this.weapon(b) && t && t !== b && t.def.kind !== 'resource') b.focus = t.id;
      const fighters = units.filter((e) => this.weapon(e));
      // An explicit attack may also aim at one's own side (or an ally's): to finish off a wounded unit, deny a kill,
      // clear a building. Never at a resource or a neutral thing.
      if (t && t.owner >= 0 && (this.hostile(t.owner, c.player) || t.def.kind !== 'resource')) {
        // Those that cannot hit it (a flyer, for melee) attack-move to where it is.
        for (const e of fighters) {
          if (e === t) continue; // no unit strikes itself
          // An unarmed unit's reach (every unit with no attack, équilibreur 05/12 and 06/12): with the army to where it is, healing on the way.
          const a = this.aimsWith(e);
          if (a && reaches(a, t.def.kind === 'unit' && flies(t))) this.setOrder(e, { kind: 'attack', target: t.id, auto: false, lx: e.x, ly: e.y });
          else this.setOrder(e, { kind: 'attackMove', x: t.x, y: t.y, target: 0 });
        }
      } else {
        // A compact group keeps its formation, as with a plain move.
        const [ox, oy] = this.formation(fighters, undefined, [c.x, c.y]);
        for (const [i, e] of fighters.entries()) this.setOrder(e, { kind: 'attackMove', x: c.x + ox[i], y: c.y + oy[i], target: 0 });
      }
      return;
    }
    case 'build': {
      // A Double énergétique raises nothing (a Gaïa's double, a builder: Fable 12/12).
      const worker = units.find((e) => !e.illusion && raises(e.def as UnitDef, c.type));
      const bdef = DEFS[c.type];
      // Isdaris (fiche 2010, mod): the Obélisque materialises it at once, wherever its side sees in the transfer zone,
      // then that slot waits half the building's time (the mod's figure) before the next.
      const obelisks = worker ? [] : buildings.filter((b) => raises(b.def as BuildingDef, c.type) && b.buildLeft === 0);
      if (obelisks.length && bdef?.kind === 'building') return this.materialise(c.player, c.type, c.tx, c.ty, obelisks);
      // Projection spatiale d'Obélisque (Adrien 20/12): raised by no one, from the button under the supply.
      if (!worker && c.type === 'obelisque' && this.players[c.player].faction === 'isdaris') return this.project(c.player, c.tx, c.ty);
      // Morphs come out of a building's queue, Z add-ons out of a Pod: no worker raises them.
      if (!worker || bdef?.kind !== 'building' || bdef.faction !== this.players[c.player].faction || bdef.morphOnly || bdef.addon) return;
      const lack = this.lacks(c.player, c.type);
      if (lack) return void this.say(c.player, lack);
      // What the player does not see, a building or another side's creep: found out by the worker, on the spot (backlog
      // 513 and 553).
      const known = this.asSeen(c.player);
      if (!this.canPlace(c.type, c.tx, c.ty, c.player, known)) return void this.say(c.player, this.misplaced(bdef, c.tx, c.ty, c.player, known));
      this.setOrder(worker, { kind: 'build', type: c.type, tx: c.tx, ty: c.ty });
      return;
    }
    case 'train': {
      // A place (`slot`) is for a Pod's add-on only: on anything else the order is no order.
      if (c.slot !== undefined && !(DEFS[c.type] as BuildingDef | undefined)?.addon) return;
      if (c.type === 'niveau') {
        // A god's next level, paid and queued at the god itself; one at a time, up to the last.
        const gods = units.filter((u) => (u.def as UnitDef).levels && !u.illusion && !u.queue.includes('niveau') && !this.fallen.has(u.id));
        const g = gods.find((u) => u.lvl < (u.def as UnitDef).levels!.hp.length);
        if (!g) return void (gods.length && this.say(c.player, `${gods[0].def.name} est déjà au niveau maximal.`));
        if (g.queue.length >= 5) return void this.say(c.player, "File d'attente pleine.");
        const offer = this.levelOffer(g);
        if (!this.pay(c.player, offer)) return;
        g.levelPaid = offer;
        this.enqueue(g, 'niveau');
        return;
      }
      // Gods summon too (Dieux). The least busy producer takes it: shortest queue, then the one whose current item
      // ends first, then the lowest id (deterministic); full ones are skipped.
      // Nor does a Double énergétique summon (Fable 12/12).
      // Not one fallen as this tick's commands begin, not yet buried (Codex 13/12).
      const producers = [...buildings, ...units.filter((u) => (u.def as UnitDef).trains && !u.illusion)].filter((p) => !this.fallen.has(p.id)).sort((a, b) => a.queue.length - b.queue.length || a.trainLeft - b.trainLeft || a.id - b.id);
      let full = false;
      // What the producers lacked (an extension on another building of the same type may still have it).
      let lacking = '';
      for (const b of producers) {
        const def = b.def as BuildingDef;
        if (def.researches?.includes(c.type)) {
          // An extension goes onto this very building (notice): skip those that carry it or have it queued.
          if ((DEFS[c.type] as UpgradeDef).host) {
            if (!this.researchable(c.player, c.type, b)) {
              if (b.buildLeft === 0 && !b.exts.includes(c.type) && !b.queue.includes(c.type)) lacking = this.moduleShut(b, c.type) || lacking;
              continue;
            }
          } else if (!this.researchable(c.player, c.type)) {
            // Its line held by a level paused in an unplugged module (Adrien 20/12, Q27 B), or the level below not had yet
            // (the user 20/12): said why.
            const up = DEFS[c.type] as UpgradeDef;
            if (this.pausedLine(c.player, up.line)) this.say(c.player, PAUSED_LINE);
            else if (up.level > this.level(c.player, up.line) + 1) this.say(c.player, NEED_PREVIOUS);
            return;
          }
          // A module unplugged (backlog 385): nothing added to its paused queue till it is hooked again.
          if (this.unplugged(b)) {
            lacking = `${b.def.name} non relié : reconstruisez son bâtiment à sa place.`;
            continue;
          }
          const lack = this.lacks(c.player, c.type, undefined, b);
          if (lack) {
            lacking = lack;
            continue;
          }
          if (b.queue.length >= 5) {
            full = true;
            continue;
          }
          const up = DEFS[c.type] as UpgradeDef;
          if (!this.pay(c.player, up)) return;
          this.enqueue(b, c.type);
          this.raiseModule(b, c.type);
          return;
        }
        if (def.morphs?.includes(c.type)) {
          // Turning into another building: one at a time, nothing else queued; the Alchimisterie's behind what it makes.
          if (b.queue.length && !(def.queuesMorph && !b.queue.includes(c.type) && b.queue.length < 5)) continue;
          const lack = this.lacks(c.player, c.type);
          if (lack) return void this.say(c.player, lack);
          const into = DEFS[c.type] as BuildingDef;
          if (!this.pay(c.player, into)) return;
          this.enqueue(b, c.type);
          return;
        }
        if (def.addons?.includes(c.type)) {
          // Z: a Pod raises add-ons beside it (notice: up to 3), which assemble themselves; no drone is spent.
          if (b.buildLeft > 0 || this.addonsOf(b) >= BALANCE.rules.z.podAddons) continue;
          // One at a time; another Pod may take it (Fable 02/12).
          if (this.raisingAddon(b)) {
            lacking = 'Le Pod construit déjà.';
            continue;
          }
          const lack = this.lacks(c.player, c.type);
          if (lack) return void this.say(c.player, lack);
          const spot = this.addonSpot(b, c.type, c.slot);
          if (!spot) return void this.say(c.player, c.slot === undefined ? 'Pas de place à côté du Pod.' : 'Emplacement occupé.');
          const add = DEFS[c.type] as BuildingDef;
          if (!this.pay(c.player, add)) return;
          const a = this.spawn(c.type, c.player, spot[0] * FP, spot[1] * FP);
          a.host = b.id;
          a.buildLeft = this.buildTicks(a);
          a.hp = Math.max(1, idiv(a.maxHp, 10));
          return;
        }
        if (!def.trains?.includes(c.type)) continue;
        const missing = this.lacks(c.player, c.type, undefined, b);
        if (missing) {
          lacking = missing;
          continue;
        }
        if (b.queue.length >= 5) {
          full = true;
          continue;
        }
        const unit = DEFS[c.type] as UnitDef;
        // Z: the socle's weapon is chosen here, for good, and paid on top of it (Z.doc: « Arme adaptable »).
        const kit = c.weapon ? WEAPONS[c.weapon] : undefined;
        if (c.weapon && (!kit || !unit.weapons?.includes(c.weapon))) return;
        const need = this.needs(c.player, kit?.research);
        if (need) return void this.say(c.player, need);
        if (!this.roomFor(c.player, c.type)) return void this.say(c.player, `Logistique insuffisante : construisez des ${SUPPLY_NAMES[this.players[c.player].faction]}.`);
        if (!this.pay(c.player, { cost: withKit(unit, c.weapon) })) return;
        this.enqueue(b, c.type, c.weapon);
        return; // one building per command, like SC
      }
      if (full) this.say(c.player, "File d'attente pleine.");
      else if (lacking) this.say(c.player, lacking);
      return;
    }
    case 'resume':
      // « Reprise de la production »: it stops where it stands and summons again.
      // A queue emptied meanwhile (cancelled in the same tick): nothing to take up, its moves left alone (Codex 29/11).
      for (const e of units)
        if (e.paused && !e.queue.length) e.paused = false;
        else if (e.paused && e.stalled && !this.roomFor(e.owner, e.queue[0])) this.say(c.player, `Logistique insuffisante : construisez des ${SUPPLY_NAMES[this.players[c.player].faction]}.`);
        else if (e.paused) {
          e.paused = false;
          e.next = [];
          if (e.order && STILL.has(e.order.kind)) this.setOrder(e, null);
        }
      return;
    case 'cancel':
      for (const b of mine) {
        // Fallen as this tick's commands begin (a strike), not yet buried: nothing paid back (Codex 13/12).
        if (this.fallen.has(b.id) || (b.def.kind !== 'building' && !(b.def as UnitDef).trains)) continue;
        // An extension's module rising: cancelled from its building's queue, with the research.
        if ((b.def as BuildingDef).moduleOf && b.buildLeft > 0) continue;
        if (b.def.kind === 'building' && b.buildLeft > 0) {
          // Équilibreur 11/12, as in SC2: a site cancelled, in every camp, gives back 75 % of what was paid for it (a
          // robot's beacon with its surcharge), rounded down.
          const { minerals, energy } = b.byRobot ? this.beaconCost(b.def) : b.def.cost;
          const back = BALANCE.rules.cancelRefund;
          this.refund(c.player, { cost: { minerals: idiv(minerals * back, 100), energy: idiv(energy * back, 100) } });
          // Équilibreur 10/12: the Z drone absorbed into a site cancelled comes back out beside it, on its level (the
          // site's ground still shut, so not on it; walled in, the nearest open tile, as a unit trained there). Back even
          // over the supply cap, as an absorbed drone no longer counts (provisional: question to the balance designer).
          if (b.absorbed !== undefined) {
            const [x, y] = this.besideTile(b, { x: idiv(this.map.width * FP, 2), y: idiv(this.map.height * FP, 2) }, this.grid.level(b.tx, b.ty));
            const d = this.spawn(FACTIONS.z.worker, b.owner, x * FP + FP / 2, y * FP + FP / 2);
            // Équilibreur 11/12: with the hit points it went in with, not whole.
            if (b.absorbedHp) d.hp = Math.min(d.maxHp, b.absorbedHp);
          }
          this.cancelled.add(b.id);
          this.remove(b);
        } else if (b.queue.length) {
          const i = c.slot ?? b.queue.length - 1;
          if (!Number.isSafeInteger(i) || i < 0 || i >= b.queue.length) continue;
          // An extension whose module fell this tick, not yet buried: nothing to pay back, its death takes it (Codex 13/12).
          if (this.fallen.has(this.moduleOf(b, b.queue[i])?.id ?? 0)) continue;
          const [t] = b.queue.splice(i, 1);
          const [kit] = b.kits.splice(i, 1);
          this.refund(c.player, t === 'niveau' ? b.levelPaid ?? this.levelOffer(b) : { cost: withKit(DEFS[t] as UnitDef | UpgradeDef, kit) });
          // An extension taken out: its module's site with it.
          const rising = this.moduleOf(b, t);
          if (rising) {
            this.cancelled.add(rising.id);
            this.remove(rising);
          }
          // The one in progress taken out: the next starts afresh, as when it is queued first.
          if (i === 0 && c.slot !== undefined) this.next(b);
          else if (b.queue.length) b.trainLeft = Math.max(b.trainLeft, 1);
          // The Miniportail's second line loses what it was making.
          if (i === 1) b.trainLeft2 = 0;
          if (!b.queue.length) b.stalled = false;
        }
      }
      return;
    case 'trade': {
      const market = buildings.find((b) => b.type === 'marche' && b.buildLeft === 0);
      const p = this.players[c.player];
      const { give, get } = BALANCE.rules.trade;
      if (!market || (c.sell !== 'minerals' && c.sell !== 'energy')) return;
      if (p[c.sell] < give) return void this.say(c.player, c.sell === 'minerals' ? 'Pas assez de minerai.' : "Pas assez d'énergie.");
      p[c.sell] -= give;
      p[c.sell === 'minerals' ? 'energy' : 'minerals'] += get;
      return;
    }
    case 'arm': {
      const kit = WEAPONS[c.weapon];
      if (!kit) return;
      const need = this.needs(c.player, kit.research);
      if (need) return void this.say(c.player, need);
      for (const b of buildings) {
        if (!(b.def as BuildingDef).weapons?.includes(c.weapon) || b.kit || b.buildLeft > 0) continue;
        if (!this.pay(c.player, kit)) return;
        b.kit = c.weapon;
        b.cooldown = 0;
      }
      return;
    }
    case 'evolve': {
      // Z.doc: in the field, for a reduced price, standing still a few seconds; the Optimisation perfectionnée speeds it
      // up, a passive of the Centre O and of the Centre K it grows into (Adrien 30/12), one of them on its creep as the
      // order is given, as for the kits (Adrien 31/12, Q163 B); an evolution begun keeps its time.
      const faster = [...this.entities.values()].some((b) => b.owner === c.player && (b.type === 'optimisation' || b.type === 'centrek') && b.buildLeft === 0 && (BALANCE.rules.z.offCreep.produces || this.onCreep(b)));
      for (const e of units) {
        const next = this.nextTier(e);
        if (!next || e.evolving) continue;
        if (this.level(c.player, `r${e.type}`) <= e.tier) {
          this.say(c.player, `Requiert : ${(DEFS[`r${e.type}${e.tier + 1}`] as UpgradeDef).name}`);
          continue;
        }
        if (!this.pay(c.player, next)) return;
        const t = ticks(next.buildTime);
        e.evolving = faster ? idiv(t * 100, 100 + BALANCE.rules.z.optimisationSpeedup) : t;
        e.held = e.evolving;
        this.setOrder(e, null);
      }
      return;
    }
    case 'ability': {
      // Recharge de bouclier on or off (équilibreur 24/11), for every Réserve psy and Voyageur picked.
      if (c.name === 'autorecharge') {
        for (const e of mine) if (this.canUseAbilities(e, c.name)) e.autoOff = !e.autoOff;
        return;
      }
      // One button, right click, for the spells that go on their own (équilibreur 03/12): Peau de roc, Réanimation.
      // The Belluaire's Attraper une proie too (équilibreur 05/12); Isis's Résurrection on the same switch as the Réanimation.
      if (c.name === 'autopeauderoc' || c.name === 'autoreanimation' || c.name === 'autofilet' || c.name === 'autoresurrection' || c.name === 'autodecharge') {
        const spell = c.name === 'autopeauderoc' ? 'peauderoc' : c.name === 'autofilet' ? 'filet' : c.name === 'autodecharge' ? 'decharge' : c.name === 'autoresurrection' ? 'resurrection' : 'reanimation';
        const flag = c.name === 'autopeauderoc' ? 'autoSkin' : c.name === 'autofilet' ? 'autoNet' : c.name === 'autodecharge' ? 'autoShot' : 'autoRaise';
        // Not one fallen as this tick's commands begin (point 349): it no longer sways the group's switch.
        const able = mine.filter((e) => e.def.kind === 'unit' && !this.fallen.has(e.id) && this.abilitiesFor(e).includes(spell));
        // All on if any is off, else all off (the button shows one state for the group).
        const on = able.some((e) => !e[flag]);
        for (const e of able) e[flag] = on;
        // The Soigneur (équilibreur 05/12): one of its two spells on its own at most; Peau de roc on, its Soin off.
        if (on && c.name === 'autopeauderoc') for (const e of able) if (abilitiesOf(e.def as UnitDef).includes('autosoin')) this.cast(e, 'autosoin', false);
        return;
      }
      // The Soin on its own, on or off for the whole group as one button (each switched by itself, a mixed group was
      // left mixed); on, the Peau de roc goes back to being cast by hand (équilibreur 05/12: not both on their own).
      if (c.name === 'autosoin') {
        const able = mine.filter((e) => this.canUseAbilities(e, 'autosoin'));
        const on = able.some((e) => e.autoOff);
        for (const e of able) this.cast(e, 'autosoin', on);
        return;
      }
      // Replays recorded before the Walkyrie had her own Camouflage: hers under the old name.
      if (c.name === 'camouflage' && mine.some((e) => e.type === 'walkyrie')) {
        const ids = mine.filter((e) => e.type === 'walkyrie').map((e) => e.id);
        this.apply({ ...c, name: 'camouflagewalkyrie', ids });
        const rest = c.ids.filter((id) => !ids.includes(id));
        if (rest.length) this.apply({ ...c, ids: rest });
        return;
      }
      // A building's power behind an extension (notice: the Orbe's Observatoire, the Trône's): one that carries it first.
      const unlocked = (b: Entity, name: string) => !this.needs(c.player, ABILITIES[name]?.research, b);
      const ready = (b: Entity, name: string) => abilitiesOf(b.def as BuildingDef).includes(name) && cdOf(b, name, this.tick) === 0;
      // Not one under a Silence des ions if another can (Codex 13/12).
      const free = (b: Entity) => !ABILITIES[c.name!] || !this.hushed(b, ABILITIES[c.name!], c.name);
      // The Refuge of a flying building too (the Conseil Itinérant: Adrien, mail of 29/12).
      const holders = c.name === 'refuge' ? [...buildings, ...units.filter((u) => u.type === 'conseilitinerant')] : buildings;
      const named = c.name && (holders.find((b) => ready(b, c.name!) && unlocked(b, c.name!) && free(b)) ?? holders.find((b) => ready(b, c.name!) && unlocked(b, c.name!)) ?? holders.find((b) => ready(b, c.name!)));
      if (c.name && !named) {
        // A named unit ability: aimed ones by the ready caster nearest the point, the others by every ready caster.
        const ab = ABILITIES[c.name];
        if (!ab) return;
        const need = this.needs(c.player, ab.research);
        if (need) return void this.say(c.player, need);
        // An ability without cooldown (Explosion suicidaire) is ready whatever the caster used before.
        const able = mine.filter((e) => this.canUseAbilities(e, c.name!) && this.abilitiesFor(e).includes(c.name!));
        const casters = able.filter((e) => this.ready(e, c.name!));
        const hush = (e: Entity) => this.hushed(e, spell(c.name!, e.lvl), c.name);
        // Casters with energy of their own (fiches 2010): none with enough of it.
        if (!casters.length && able.some((e) => this.manaOf(e) && e.abilityCd === 0 && (e.spellCd[c.name!] ?? 0) <= this.tick)) return void this.say(c.player, "Pas assez d'énergie.");
        // Résurrection asked without a point (the AI, a replay): on the nearest, as on its own.
        if (ab.target !== 'point' || (c.name === 'resurrection' && c.x === undefined)) {
          const permitted = casters.filter((e) => !hush(e));
          if (!permitted.length && casters.length) return void this.say(c.player, 'Silence des ions : impossible ici.');
          // A spell cast at once is an order taken too (the Réservoir's Acide ends).
          return void permitted.forEach((e) => {
            e.acid = 0;
            this.cast(e, c.name);
          });
        }
        const namedAlly = c.name === 'peauderoc' && c.target !== undefined;
        const aimed = namedAlly ? this.rockSkinTarget(c.player, c.target!) : undefined;
        if (namedAlly && !aimed) return void this.say(c.player, `${ab.name} : rien à viser ici.`);
        const point = aimed ? [aimed.x, aimed.y] : c.x !== undefined && c.y !== undefined ? [c.x, c.y] : undefined;
        if (!point || !casters.length) return;
        const [x, y] = onMap(this.map, point[0], point[1]);
        const permitted = casters.filter((e) => !(aimed ? this.hushed(e, spell(c.name!, e.lvl), c.name, x, y) : this.hushedAim(e, c.name!, x, y)));
        if (!permitted.length) return void this.say(c.player, 'Silence des ions : impossible ici.');
        permitted.sort((a, b) => dist(a.x, a.y, x, y) - dist(b.x, b.y, x, y) || a.id - b.id);
        const e = permitted[0];
        const target = aimed?.id;
        if (e.inside) {
          // From inside it cannot walk up: within reach of the shelter's edge, or not at all.
          const shelter = this.entities.get(e.inside)!;
          const edge = shelter.def.kind === 'building' ? ((shelter.def as BuildingDef).size * FP) / 2 : shelter.radius;
          if (dist(e.x, e.y, x, y) > toFp(spell(c.name, e.lvl).range ?? 0) + edge) return void this.say(c.player, `${ab.name} : hors de portée de l'abri.`);
          if (!this.castAt(e, c.name, x, y, target)) this.say(c.player, this.castHushed ? 'Silence des ions : impossible ici.' : `${ab.name} : rien à viser ici.`);
          return;
        }
        // A god summoning casts nothing (balance designer 2026-11-22): said, not dropped silently.
        if (this.busy(e)) return void this.say(c.player, `${e.def.name} ${this.busyWith(e)} : déplacez-le d'abord pour lancer un sort.`);
        return void this.setOrder(e, { kind: 'cast', ability: c.name, x, y, target });
      }
      // Not one fallen as this tick's commands begin (point 349), as for a named ability.
      for (const e of units) if (!this.fallen.has(e.id)) this.cast(e);
      const own = (b: Entity) => (b.def as BuildingDef).ability && b.abilityCd === 0;
      const b = named || buildings.find((b) => own(b) && unlocked(b, (b.def as BuildingDef).ability!)) || buildings.find(own);
      // A power paid from the caster's own energy cannot start inside Silence des ions.
      const power = b && ABILITIES[c.name ?? (b.def as BuildingDef).ability ?? ''];
      if (b && power && this.hushed(b, power, c.name)) return void this.say(c.player, 'Silence des ions : impossible ici.');
      if (b && c.name === 'envol') return void this.takeOff(b);
      if (b && c.name === 'deraciner') return void this.uproot(b, c.name);
      if (b && c.name === 'redeploiement') return void (c.x !== undefined && c.y !== undefined && this.redeploy(b, c.x, c.y));
      if (b && c.name === 'refuge') {
        // Z Refuge: the workers round the shelter go in, the nearest first, only as many as there are seats free (those
        // already on their way hold theirs); the others keep to their work.
        const r = toFp(ABILITIES.refuge.radius!);
        let free = this.room(b) - this.load(b);
        for (const u of this.entities.values()) if (u.order?.kind === 'enter' && u.order.target === b.id && !u.inside) free--;
        const near = [...this.entities.values()]
          .filter((u) => u.owner === b.owner && !u.inside && u.hp > 0 && !(u.order?.kind === 'enter' && u.order.target === b.id) && this.boards(u, b) && this.gap(u, b) <= r)
          .sort((u, v) => this.gap(u, b) - this.gap(v, b) || u.id - v.id);
        for (const u of near.slice(0, Math.max(0, free))) this.setOrder(u, { kind: 'enter', target: b.id });
        if (near.length > free) this.say(c.player, `${b.def.name} : plein.`);
        return;
      }
      if (b && c.name === 'lierportail') return void (c.x !== undefined && c.y !== undefined && this.linkPortal(b, c.x, c.y));
      if (b && c.name === 'bouclierplasma') {
        // Équilibreur 24/11: on the building clicked (the Obélisque itself if none), Isdaris, finished, in the zone.
        const ab = ABILITIES.bouclierplasma;
        const at = c.x === undefined || c.y === undefined ? b : [...this.entities.values()].find((t) => t.owner === b.owner && t.def.kind === 'building' && t.hp > 0 && Math.abs(t.x - c.x!) <= ((t.def as BuildingDef).size * FP) / 2 && Math.abs(t.y - c.y!) <= (depthOf(t.def as BuildingDef) * FP) / 2);
        if (!at || at.buildLeft > 0 || (at.def as BuildingDef).faction !== 'isdaris') return void this.say(c.player, 'Visez un bâtiment isdaris achevé.');
        if (!this.powered(c.player, at.x, at.y)) return void this.say(c.player, 'Hors de la zone de construction.');
        // On an Orbe or a Trône, or one of their modules: the whole group (point 321).
        for (const g of this.moduleGroup(at)) g.phased = ticks(ab.duration);
        b.plasmaCd = recharge('bouclierplasma', ab);
        this.casts.push({ kind: c.name, x: at.x, y: at.y });
        return;
      }
      if (!b || c.x === undefined || c.y === undefined) return;
      const [ax, ay] = onMap(this.map, c.x, c.y);
      const kind = c.name ?? (b.def as BuildingDef).ability!;
      const ab = ABILITIES[kind];
      if (!ab) return;
      if (b.type === 'centrek') {
        // Off its creep the Centre K fits no kit, as it produces nothing (proposition 6, provisional).
        if (!BALANCE.rules.z.offCreep.produces && !this.onCreep(b)) return void this.say(c.player, "Hors creep : à l'arrêt.");
        const need = this.needs(c.player, ab.research);
        if (need) return void this.say(c.player, need);
        return void this.centreK(b, kind, ax, ay);
      }
      if (b.type === 'artefacterie') return void this.artefact(b, kind, ax, ay);
      if (kind === 'transfertgroupe') {
        // Second step of the Porte de déphasage: the latest group still phased goes to the point, out of phase.
        const need = this.needs(c.player, ab.research, b);
        if (need) return void this.say(c.player, need);
        const g = this.phaseGroups.filter((g) => g.owner === c.player).pop();
        const units = g ? g.ids.map((id) => this.entities.get(id)).filter((u): u is Entity => !!u && u.owner === g.owner && u.hp > 0 && u.phased > 0 && !u.inside) : [];
        if (!g || !units.length) return void this.say(c.player, 'Aucun groupe déphasé.');
        this.phaseGroups.splice(this.phaseGroups.indexOf(g), 1);
        const [x, y] = [ax, ay];
        this.teleports.push({ phase: 'start', owner: c.player, x1: units[0].x, y1: units[0].y, x2: x, y2: y, ids: units.map((u) => u.id) });
        for (const u of units) {
          u.phased = 0;
          this.place(u, x, y);
        }
        this.teleports.push({ phase: 'end', owner: c.player, x1: units[0].x, y1: units[0].y, x2: x, y2: y, ids: units.map((u) => u.id) });
        return;
      }
      // A power with no energy cost (Envol, Redéploiement…) goes by its own path above, by name; unnamed, it is no
      // aimed power: nothing to pay (an energy of undefined would leave the player's at NaN, every price then paid).
      if (ab.energy === undefined) return;
      const need = this.needs(c.player, ab.research, b);
      if (need) return void this.say(c.player, need);
      if (this.players[c.player].energy < ab.energy!) return void this.say(c.player, "Pas assez d'énergie.");
      if (kind === 'rappel' && !this.recall(b, ax, ay)) return void this.say(c.player, 'Aucune unité à rappeler.');
      if (kind === 'observation') this.scans.push({ owner: c.player, x: ax, y: ay, left: ticks(ab.duration) });
      if (kind === 'observatoire') this.scans.push({ owner: c.player, x: ax, y: ay, left: ticks(ab.duration), radius: ab.radius });
      if (kind === 'canonorbital') {
        // Any spot its side sees, the ground, its own buildings too (équilibreur 24/11); it spares nothing under it.
        const [cx, cy] = [ax, ay];
        if (!this.vision[c.player].visible(tileOf(cx), tileOf(cy))) return void this.say(c.player, 'Il faut voir la cible.');
        // It strikes 5 s later, seen or not by then; every player hears the alert, its own too, time to get away.
        this.strikes.push({ owner: c.player, x: cx, y: cy, left: ticks(BALANCE.rules.canonDelay) });
        for (const p of this.players) this.say(p.id, 'Frappe orbitale imminente !', 'alert');
      }
      if (kind === 'murenergie') this.wall(c.player, b, ax, ay, ab.radius!, ticks(ab.duration));
      if (kind === 'portedephasage') {
        const ids: number[] = [];
        // Up to 15 of supply (Adrien 20/12), the nearest to the point first (then the oldest).
        const near = [...this.entities.values()].filter((u) => u.owner === c.player && u.def.kind === 'unit' && dist(u.x, u.y, ax, ay) <= toFp(ab.radius!));
        near.sort((a, b) => dist(a.x, a.y, ax, ay) - dist(b.x, b.y, ax, ay) || a.id - b.id);
        let room = ab.supply!;
        for (const u of near) {
          const s = (u.def as UnitDef).supply;
          if (s > room) continue;
          room -= s;
          u.phased = ticks(ab.duration);
          ids.push(u.id);
        }
        if (ids.length) this.phaseGroups.push({ owner: c.player, ids, left: ticks(ab.duration) });
      }
      this.casts.push({ kind: kind === 'canonorbital' ? 'canonorbitalvise' : kind, x: ax, y: ay });
      this.players[c.player].energy -= ab.energy!;
      if (b.type === 'trone') b.spellCd[kind] = this.tick + recharge(kind, ab);
      // Rappel (équilibreur 05/12): 25 s less of rest with the Cercle d'énergie, counted from the end of its channel.
      else b.abilityCd = recharge(kind, kind === 'rappel' ? { ...ab, cooldown: ab.cooldown - RAPPEL.cercleCooldown * this.level(c.player, 'cercle') } : ab);
      return;
    }
  }
}

export function smart(this: World, c: Extract<Command, { kind: 'smart' }>, units: Entity[], buildings: Entity[]): void {
  const t = this.target(c);
  for (const b of buildings) if ((b.def as BuildingDef).trains) this.setRally(b, c, t);
  const movers: Entity[] = [];
  for (const e of units) {
    const worker = (e.def as UnitDef).worker;
    const a = this.aimsWith(e);
    if (t && this.hostile(t.owner, e.owner) && a && reaches(a, t.def.kind === 'unit' && flies(t))) {
      this.setOrder(e, { kind: 'attack', target: t.id, auto: false, lx: e.x, ly: e.y });
    } else if (!worker && t && t.owner === e.owner && (e.def as UnitDef).heal && healable(t) && t.hp < t.maxHp) {
      this.setOrder(e, { kind: 'heal', target: t.id });
    } else if (worker && t?.def.kind === 'resource' && t.type === 'minerai') {
      this.setOrder(e, { kind: 'gather', target: t.id, phase: 'go', timer: 0 });
    } else if (worker && t && t !== e && t.owner === e.owner && t.hp < t.maxHp && t.buildLeft === 0 && repairs(e.type, t) && !(((t.def as BuildingDef).energyRate || (t.def as UnitDef).transport) && this.boards(e, t) && this.seatFor(e, t))) {
      // An energy building or a transport with a seat left is gone into, never mended (Adrien 27/12): the Réparer button
      // does that. Full, or not one it may board (a Moissonneur and the Transporteur, Q62), it is mended.
      // Z.doc: a drone repairs Z buildings and machines; the notice: the Serf too, the Esprit buildings only.
      this.setOrder(e, { kind: 'repair', target: t.id, owedM: 0, owedE: 0 });
    } else if (worker && t && t.owner === e.owner && t.def.kind === 'building' && t.buildLeft > 0 && !(t.def as BuildingDef).warp && !(t.def as BuildingDef).absorbs) {
      this.setOrder(e, { kind: 'construct', target: t.id });
    } else if ((!worker || !!(t?.def as UnitDef | undefined)?.transport || t?.type === 'drakegeant' || t?.type === 'fortin' || t?.type === 'portetemporelle') && t && t !== e && t.owner === e.owner && this.room(t) && t.buildLeft === 0 && !flies(e) && this.boards(e, t)) {
      // Into a transport, a worker too (équilibreur 23-24/11), and a Fortin (06/12).
      this.setOrder(e, { kind: 'enter', target: t.id });
    } else if (worker && t && t.owner === e.owner && (t.def as BuildingDef).energyRate && this.room(t) && t.buildLeft === 0 && this.boards(e, t)) {
      // Z Assimilateur: a drone goes in to work it.
      this.setOrder(e, { kind: 'enter', target: t.id });
    } else if (worker && t && t.owner === e.owner && (t.def as BuildingDef).dropoff && e.carry > 0) {
      this.setOrder(e, { kind: 'gather', target: this.nearestField(e)?.id ?? 0, phase: 'return', timer: 0 });
    } else {
      movers.push(e);
    }
  }
  this.moveGroup(movers, c.x, c.y);
}

/** A command's target, only if the player can see it (no clicking enemies through the fog). */
/** On a thing (unit, building, field), the rally point is that thing, at its middle; else the spot clicked. */
export function setRally(this: World, b: Entity, c: { x: number; y: number }, t: Entity | undefined): void {
  const on = t && t.id !== b.id ? t : undefined;
  b.rally = on ? { x: on.x, y: on.y } : { x: c.x, y: c.y };
  b.rallyTarget = on?.id ?? 0;
}

export function target(this: World, c: { player: number; target?: number }): Entity | undefined {
  const t = c.target !== undefined ? this.entities.get(c.target) : undefined;
  return t && (t.owner < 0 || this.sees(c.player, t)) ? t : undefined;
}

export function moveGroup(this: World, units: Entity[], x: number, y: number): void {
  if (units.length === 0) return;
  // A compact group sent outside itself keeps its formation; else it gathers into a block round the point.
  // Sent onto a linked Portail (équilibreur 05/12): all onto it, every one through, no formation round the point.
  const onto = this.players[units[0].owner]?.faction === 'isdaris' && this.linkedPortalAt(units[0].owner, x, y);
  const [ox, oy] = onto ? [units.map(() => 0), units.map(() => 0)] : this.formation(units, [x, y]);
  for (const [i, e] of units.entries()) this.setOrder(e, { kind: 'move', x: x + ox[i], y: y + oy[i], arrive: FP / 4 });
}

/**
 * Each unit's offset from the destination, as the magic box of the RTS of reference (SC2): a compact group sent to a
 * point outside the box round it keeps its formation. Any other (spread out, or sent inside itself to gather) converges
 * on the point, or, given the point (`to`, a plain move), gets a slot each in a block facing the way it goes: rows
 * across the march, the units nearest the point in the front row, each row filled left to right as the units stand. All
 * of it is reckoned along the march, not the map's axes, so two mirrored groups get mirrored blocks (no side favoured).
 * Compact: every unit within the half-diagonal of that block, and a tile more (a body pushed aside), of the group's
 * centre: as tight as the block it would make, give or take a body. For Légionnaires (a step of a tile): 1.5 tiles for
 * two, 2.1 for six, 2.8 for twelve, 5.6 for fifty, 20.4 for 800 (the QA's rings, up to 21 tiles out, gather). A fixed
 * 4 tiles kept a handful spread over 8 in their spread for good, whatever the point, and a click among them moved them
 * all alike (05/12, 0.9.232: « ça ne permet pas de les regrouper »).
 */
/**
 * A sum of positions over n, to the nearest, halves to the even: as the map's width in fixed point is even, the mean
 * of mirrored positions is the mirror of the mean (rounding toward zero put it one unit off on one side).
 */
function mean(sum: number, n: number): number {
  const q = Math.floor(sum / n);
  const twice = 2 * (sum - q * n);
  return twice > n || (twice === n && q % 2 !== 0) ? q + 1 : q;
}

export function formation(this: World, units: Entity[], to?: [number, number], click: [number, number] | undefined = to): [number[], number[], boolean] {
  if (units.length === 0) return [[], [], false];
  const n = units.length;
  const cx = mean(units.reduce((s, e) => s + e.x, 0), n);
  const cy = mean(units.reduce((s, e) => s + e.y, 0), n);
  const cols = isqrt(units.length - 1) + 1;
  const rows = idiv(units.length + cols - 1, cols);
  const step = 2 * units.reduce((m, e) => Math.max(m, e.radius), 0) + FP / 4; // even, so the block is centred exactly
  const [hw, hh] = [idiv((cols - 1) * step, 2), idiv((rows - 1) * step, 2)];
  const reach = isqrt(hw * hw + hh * hh) + FP;
  // Sent inside the box round the bodies and half a step more (the map's axes: unchanged by a turn), it gathers: two in
  // a line had a box 0.75 tiles thick, and a click half a tile beside it moved them alike (Fable review of f668de5d).
  // Not an order queued: its point is judged from where they stand now, not where the orders before leave them.
  const pad = idiv(step, 2);
  const inside =
    !!click &&
    !this.queueing &&
    click[0] >= Math.min(...units.map((e) => e.x - e.radius)) - pad && click[0] <= Math.max(...units.map((e) => e.x + e.radius)) + pad &&
    click[1] >= Math.min(...units.map((e) => e.y - e.radius)) - pad && click[1] <= Math.max(...units.map((e) => e.y + e.radius)) + pad;
  const compact = units.length > 1 && !inside && units.every((e) => dist(e.x, e.y, cx, cy) <= reach);
  if (compact || !to || units.length === 1) return [units.map((e) => (compact ? e.x - cx : 0)), units.map((e) => (compact ? e.y - cy : 0)), compact];
  // The march: from the group's centre to the point (straight "down" if it is already there).
  let [dx, dy] = [to[0] - cx, to[1] - cy];
  if (dx === 0 && dy === 0) dy = FP;
  const len = isqrt(dx * dx + dy * dy);
  const along = (e: Entity) => (e.x - cx) * dx + (e.y - cy) * dy; // larger: nearer the point
  const across = (e: Entity) => (e.y - cy) * dx - (e.x - cx) * dy; // larger: further left of the march
  const order = units.map((_, i) => i).sort((a, b) => along(units[b]) - along(units[a]) || units[a].id - units[b].id);
  const ox: number[] = new Array(units.length);
  const oy: number[] = new Array(units.length);
  for (let r = 0; r < rows; r++) {
    // Front row first; in each row, the units from right to left of the march take the slots right to left.
    const row = order.slice(r * cols, r * cols + cols).sort((a, b) => across(units[a]) - across(units[b]) || units[a].id - units[b].id);
    const fwd = idiv((rows - 1) * step, 2) - r * step;
    row.forEach((u, c) => {
      const side = c * step - idiv((row.length - 1) * step, 2);
      ox[u] = idiv(dx * fwd - dy * side, len);
      oy[u] = idiv(dy * fwd + dx * side, len);
    });
  }
  return [ox, oy, false];
}

export function setOrder(this: World, e: Entity, order: Order | null): void {
  if (order && this.inert(e)) return;
  if (order && STILL.has(order.kind) && this.busy(e)) return;
  // A Réservoir stays where it is while its Acide goes on: no fight picked up nor blow answered on its own (Adrien 31/12,
  // Q156: « Il ne peut pas attaquer ET utiliser sa compétence en même temps »). The player's order ends the acid, as below.
  if (e.acid && order?.kind === 'attack' && order.auto) return;
  // Its number for good, kept as it waits in the list, turns round (a patrol) or moves up (unqueue names it).
  if (order && order.oid === undefined) order.oid = ++e.orderSeq;
  const c = this.commanding;
  if (c && e.owner === c.player && Array.isArray(c.ids) && c.ids.includes(e.id)) {
    e.next.splice(0);
    // An order the Réservoir itself takes ends its Acide anti-structure (Adrien, mail of 29/12): not one refused, nor
    // one for others of its group. One put behind the others ends it as it begins (below).
    e.acid = 0;
  }
  if (order && this.queueing && (e.order || e.next.length)) {
    // A full list keeps what it has and says so, once a tick, rather than letting the order go unseen.
    if (e.next.length >= MAX_QUEUED) {
      if (!this.events.some((v) => v.player === e.owner && v.text === QUEUE_FULL)) this.say(e.owner, QUEUE_FULL);
      return;
    }
    e.next.push(order);
    return;
  }
  // A Sphinx in stone walks nowhere: the order given is refused, one waiting in its list skipped (Fable 06/12).
  if (order && e.statue > 0 && WALKS.has(order.kind)) return;
  // Given with Shift to a unit with nothing else to do, it is taken at once: the Réservoir's Acide ends there too.
  if (order && this.queueing) e.acid = 0;
  // An order done (or dropped): the next one in the list, if any.
  // An order waiting in its list is an order too: the Réservoir's Acide ends as it begins (Adrien, mail of 29/12).
  if (!order && e.next.length) {
    order = e.next.shift()!;
    e.acid = 0;
  }
  while (order && ((STILL.has(order.kind) && this.busy(e)) || (e.statue > 0 && WALKS.has(order.kind)))) order = e.next.shift() ?? null;
  const old = e.order;
  if (old?.kind === 'gather') this.release(e, old.target);
  // Linked Portails (équilibreur 05/12): an Isdaris unit takes the shortcut by itself when it is shorter.
  // In an attack-move too (réponse de l'équilibreur, 06/12, question 26), not a patrol.
  if ((order?.kind === 'move' || (order?.kind === 'attackMove' && !order.back)) && order.via === undefined) this.routeByPortal(e, order);
  e.order = order;
  // From one walk to the next, the way it had is kept until goTo plans the new one (it may have to wait its turn, and
  // stood still meanwhile: a group ordered again and again never got going).
  // Not an attack-move's chase (a foe, a patient), which a retreat kept waiting walked on toward (night review 01/12,
  // point 7; Codex review 1: its target given up, or a healer's, the way still led there).
  const walk = (o: Order | null) => o?.kind === 'move' || o?.kind === 'attackMove';
  // A walk by linked Portails starts on a way of its own: the old one led elsewhere (Fable review of 7984caf0).
  const portal = (order?.kind === 'move' || order?.kind === 'attackMove') && order.via !== undefined;
  if (!(walk(old) && walk(order) && !e.chases) || portal) {
    e.goal = null;
    e.path = [];
    e.chases = false;
  }
  e.blockedTicks = 0;
  e.stuck = 0;
  e.dropAt = 0;
  // Its move dropped before two foes standing, it still goes not between them in the fight it picks itself (movement.ts stopped, Q127).
  const b = !order || (order.kind === 'attack' && order.auto) ? this.entities.get(e.barrier) : undefined;
  if (!b || !this.hostile(e.owner, b.owner)) e.barrier = 0;
}

/** The Obélisque beams a building down (fiche 2010, mod): seen by its side, placed as usual, paid, then the
 * slot it took of its zone's rests. */
/** `by`: the Obélisques given the order; each raises in its own zone only (Adrien 22/12, backlog 515). */
export function materialise(this: World, player: number, type: string, tx: number, ty: number, by: readonly Entity[]): void {
  const def = DEFS[type] as BuildingDef;
  const lack = this.lacks(player, type);
  if (lack) return void this.say(player, lack);
  const known = this.asSeen(player);
  if (!this.canPlace(type, tx, ty, player, known)) return void this.say(player, this.misplaced(def, tx, ty, player, known));
  // An Obélisque raises an Obélisque or a Récepteur inside the zone only; a robot may go beyond (équilibreur 24/11).
  if (!this.materialisable(player, type, tx, ty, by)) return void this.say(player, this.materialisable(player, type, tx, ty) ? OTHER_ZONE : 'Hors de la zone de construction.');
  // Its middle seen: any of its middle tiles (one, or four for an even size). The tile below and right of the middle
  // alone was another tile from the other corners: the same site was seen from one corner, not from the other.
  const [lo, hi] = [(def.size - 1) >> 1, def.size >> 1];
  if (![lo, hi].some((dx) => [lo, hi].some((dy) => this.vision[player].visible(tx + dx, ty + dy)))) return void this.say(player, 'Il faut voir l’emplacement.');
  // The ground seen, nobody walks there: the creep whose source is out of sight is told now, never before (backlog 513).
  if (this.foreignCreep(player, tx, ty, def.size)) return void this.say(player, this.misplaced(def, tx, ty, player));
  // Its middle seen, something hidden under its edge: refused as ground to be seen first (backlog 553).
  if (!this.canPlace(type, tx, ty, player)) return void this.say(player, 'Il faut voir l’emplacement.');
  const slot = this.siteSlots(player, type, tx, ty, by)[0];
  if (!slot) return void this.say(player, 'Matérialisation en recharge.');
  if (!this.pay(player, def)) return;
  this.site(type, player, tx, ty);
  // The rest is half the building's time (the mod's figure), for this slot alone.
  const rest = (BALANCE.rules.materialisation.cooldown as Record<string, number>)[type];
  slot.spellCd.materialisation = this.tick + ticks(rest);
}

/** Projection spatiale d'Obélisque (Adrien 20/12): an Obélisque for its price (1 000 minerals), anywhere its side sees. */
export function project(this: World, player: number, tx: number, ty: number): void {
  const def = DEFS.obelisque as BuildingDef;
  const known = this.asSeen(player);
  if (!this.canPlace('obelisque', tx, ty, player, known)) return void this.say(player, this.misplaced(def, tx, ty, player, known));
  // Its middle seen, as for a materialisation (one of its four middle tiles).
  const [lo, hi] = [(def.size - 1) >> 1, def.size >> 1];
  if (![lo, hi].some((dx) => [lo, hi].some((dy) => this.vision[player].visible(tx + dx, ty + dy)))) return void this.say(player, 'Il faut voir l’emplacement.');
  if (this.foreignCreep(player, tx, ty, def.size)) return void this.say(player, this.misplaced(def, tx, ty, player));
  if (!this.canPlace('obelisque', tx, ty, player)) return void this.say(player, 'Il faut voir l’emplacement.');
  if (!this.pay(player, def)) return;
  this.site('obelisque', player, tx, ty);
}

/**
 * The materialisation slots an Obélisque draws on (Adrien 22/12, backlog 515): one a power building of its construction
 * zone, Obélisques and Émetteurs alike, those evolved too (Déflecteur, Pylône sanglant). Each is that building, its rest in
 * its own spellCd. Two zones apart count apart; linked, they add up. The Cercle d'énergie adds none any more.
 */
export function matSlots(this: World, o: Entity): Entity[] {
  return this.buildZones(o.owner).find((z) => z.includes(o)) ?? [];
}

/** A slot of the Obélisque's zone at rest, if any: a building may be materialised there now. */
export function matSlot(this: World, o: Entity): Entity | undefined {
  return this.matSlots(o).find((s) => (s.spellCd.materialisation ?? 0) <= this.tick);
}

/** The slots ready for a building at this spot: those of the zone it stands in, if one of the Obélisques `by` is of it. */
export function siteSlots(this: World, player: number, type: string, tx: number, ty: number, by: readonly Entity[]): Entity[] {
  return this.zonesAt(player, type, tx, ty, by).flat().filter((s) => (s.spellCd.materialisation ?? 0) <= this.tick);
}
