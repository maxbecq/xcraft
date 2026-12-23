/** The selection panel: the live portrait's text beside it, a group's tiles, a queue, the cargo and the fighting stats. */
import BALANCE from '../balance.json';
import { arms, ABILITIES, type BuildingDef, CLASSES, type DamageClass, DEFS, isMelee, KIT, MYTHS, type Mythology, reaches, type UnitDef, type UpgradeDef, WEAPONS } from '../data';
import { FP, GAME_SPEED, TICK_RATE, ticks } from '../sim/fixed';
import { clsOf } from '../sim/combat';
import type { Entity, World } from '../sim/world';
import { img, queuePicture, weaponIcon } from './glyphs';
import type { Hud } from './hud';
import { subTabs } from './hud-ergo';

/** `sheet`: a group's tiles as hit points and « hurt » marks ([hp share, hurt] each), in the tiles' order. */
export const tilesOf = (html: string): [string, boolean][] => [...html.matchAll(/class="tile([^"]*)"[^>]*style="--hp:([\d.e+-]+)"/g)].map((m) => [m[2], m[1].includes(' hurt')]);

function setDetails(h: Hud, html: string): void {
  const bars = /width:[\d.e+-]+%/g;
  // A group's tiles too: their hit points and their « hurt » mark change at every hit, and the sheet (up to 24 tiles,
  // a picture each) was written out whole each time, at every tick of a fight.
  const key = html.replace(bars, '').replace(/--hp:[\d.e+-]+/g, '').replace(/(class="tile[^"]*) hurt"/g, '$1"');
  if (key !== h.detailsKey) {
    h.detailsKey = key;
    h.details.innerHTML = html;
    // Measured again when more than its figures changed: a building going up rewrites its hit points at every tick.
    const shape = key.replace(/\d+/g, '');
    if (shape !== h.detailsShape) {
      h.detailsShape = shape;
      fitSheet(h);
    }
    return;
  }
  const widths = html.match(bars) ?? [];
  h.details.querySelectorAll<HTMLElement>('[style*="width"]').forEach((el, i) => {
    if (widths[i]) el.style.width = widths[i].slice(6);
  });
  const tiles = tilesOf(html);
  if (tiles.length) h.details.querySelectorAll<HTMLElement>('.tile').forEach((el, i) => {
    if (!tiles[i]) return;
    el.style.setProperty('--hp', tiles[i][0]);
    el.classList.toggle('hurt', tiles[i][1]);
  });
}

/** Computers: tells the sheet that does not fit, which its camp's CSS then lays out closer (the others stay as they are):
 * `longname` when the name is cut on its line, then `tall` when the figures pass the panel's bottom. */
export function fitSheet(h: Hud): void {
  if (h.mobile) return;
  const d = h.details;
  d.classList.remove('longname', 'tall');
  const name = d.querySelector('.name');
  const last = d.querySelector('.stats');
  if (!name || !last) return;
  d.classList.toggle('longname', name.scrollWidth > name.clientWidth);
  d.classList.toggle('tall', last.getBoundingClientRect().bottom > d.parentElement!.getBoundingClientRect().bottom);
}

/** Ticks left, in whole seconds of the game's clock (the data's: TICK_RATE / GAME_SPEED ticks each, not ticks(1),
 * rounded to 14, which showed a 42 s rest as 43 s), rounded up; half a tick off, as ticks() may round a rest up by it. */
export const secondsLeft = (t: number) => Math.max(1, Math.ceil(((t - 0.5) * GAME_SPEED) / TICK_RATE));

export function updatePanel(h: Hud): void {
  // Nothing it shows moves between two ticks but the portrait, which paces itself: the sheet was written out whole
  // (24 tiles for a group) and compared every frame.
  const key = `${h.world.tick}|${h.selKey}|${h.activeType}`;
  if (key === h.panelKey) {
    if (!h.portrait.canvas.hidden) h.portrait.render();
    return;
  }
  h.panelKey = key;
  if (h.selKey !== h.writtenSel) {
    h.writtenSel = h.selKey;
    // Isdaris: a new selection's sheet writes itself in (hud-isdaris.css), restarted here and not at each redraw of
    // its text (a hit changes the hit points, which rebuilds it).
    if (document.body.classList.contains('isdaris')) {
      h.details.classList.remove('ecrit');
      void h.details.offsetWidth;
      h.details.classList.add('ecrit');
    }
  }
  const sel = [...h.input.selected].map((id) => h.world.entities.get(id)).filter((e): e is Entity => !!e);
  h.portrait.show(sel.length === 1 ? sel[0].type : null, sel[0]?.owner);
  h.portrait.canvas.hidden = sel.length !== 1;
  if (sel.length === 0) {
    setDetails(h, '');
    return;
  }
  if (sel.length > 1) {
    setDetails(h, `${subTabs(h, sel)}<div class="grid">${sel
      .slice(0, 24)
      .map((e) => `<div class="tile${e.type === h.activeType ? ' active' : ''}${performance.now() - (h.hitAt.get(e.id) ?? -1e9) < 500 ? ' hurt' : ''}" data-id="${e.id}" style="--hp:${e.hp / e.maxHp}">${img(e.type, e.def.name)}</div>`)
      .join('')}</div>`);
    return;
  }
  const e = sel[0];
  let html = `<div class="name" title="${e.def.name}">${e.def.name}${(e.def as UnitDef).levels ? ` <small>niveau ${e.lvl}</small>` : ''}</div>`;
  // The Machines' console: a socle's tier under its name, its health named, its weapon in a box of its own.
  const z = zConsole(h) && (e.def.kind === 'unit' || e.def.kind === 'building');
  const socle = z && !!(e.def as UnitDef).weapons;
  // The Barge too, a socle without a weapon (équilibreur 05/12).
  if ((socle || (z && (e.def as UnitDef).tiers)) && e.def.kind === 'unit') html += `<div class="sub">Socle T${e.tier}${e.evolving ? ' · évolution en cours' : ''}${e.seizedLeft ? ' · capturé' : ''}</div>`;
  if (e.def.kind === 'resource') {
    html += `<div class="info">${Number.isFinite(e.amount) ? `${e.amount} restants` : 'Inépuisable'}</div>`;
  } else {
    if (e.maxShield) html += `<div class="hp shield"><div style="width:${(100 * e.shield) / e.maxShield}%"></div></div>`;
    html += `<div class="hp"><div style="width:${(100 * e.hp) / e.maxHp}%"></div></div>`;
    // A caster's own energy (fiches 2010): its bar and its points, for its owner and the enemy alike (as in SC2); its
    // points on the health's line, so the sheet keeps to the console's height.
    const mana = h.world.manaOf(e);
    if (mana) html += `<div class="hp mana"><div style="width:${(100 * e.mana) / (mana[0] * FP)}%"></div></div>`;
    html += `<div class="info hpnum">${z && !h.mobile ? `<span class="k">${e.def.kind === 'unit' ? 'Intégrité' : 'Structure'}</span> ` : ''}${e.hp} / ${e.maxHp}${e.maxShield ? ` · bouclier ${e.shield} / ${e.maxShield}` : ''}${mana ? ` · énergie ${Math.floor(e.mana / FP)} / ${mana[0]}` : ''}</div>`;
  }
  // The Obélisque's materialisation (the user, 10/12: the bar under its health was not enough): the zone's slots at rest
  // on one line, how many are ready and the time left of the soonest back, for its side and spectators; all ready, it
  // shows nothing (point 532). The same sheet in both interfaces (the console's middle, or the experimental one's on the right).
  let mat = '';
  if (e.def.kind === 'building' && (e.def as BuildingDef).builds && e.buildLeft === 0 && (e.owner === h.player || h.spectator)) {
    const slots = h.world.matSlots(e);
    const resting = slots.filter((s) => (s.spellCd.materialisation ?? 0) > h.world.tick);
    if (resting.length) {
      const next = resting.reduce((a, s) => (s.spellCd.materialisation! < a.spellCd.materialisation! ? s : a));
      const end = next.spellCd.materialisation!;
      const n = slots.length > 1 ? `s · ${slots.length - resting.length}/${slots.length} prêtes` : '';
      mat = progress(`Matérialisation${n} · recharge ${secondsLeft(end - h.world.tick)} s`, 1 - restShare(h.world, next, end));
    }
  }
  // A god's summoning too (balance designer, mail of 2026-11-28: « faire apparaître la file de production »).
  if (e.def.kind === 'building' || e.queue.length) {
    const def = e.def as BuildingDef;
    // Construction or production: a block of its own, set beside the rest on wide screens.
    if (e.def.kind === 'building' && e.buildLeft > 0) {
      html += `<div class="prod">${progress('Construction', 1 - e.buildLeft / ticks(def.buildTime))}</div>`;
    } else if (e.queue.length) {
      const first = DEFS[e.queue[0]] as UnitDef | UpgradeDef;
      // A god's time is its level's (World.trainTime); paused, it says so.
      const total = e.def.kind === 'unit' ? h.world.trainTime(e, e.queue[0]) : ticks(first.buildTime);
      // A module unplugged (backlog 385): its queue paused till its building is raised again in its place.
      const unplugged = h.world.unplugged(e);
      html += `<div class="prod">${progress(`${first.name}${e.stalled ? ' (logistique)' : e.paused || unplugged ? ' (en pause)' : ''}`, 1 - e.trainLeft / total)}`;
      if (unplugged) html += `<div class="info">Non relié : en pause jusqu’à la reconstruction de son bâtiment à sa place. Clic sur une recherche : annulée, remboursée.</div>`;
      // Miniportail: the second line, on the unit second in the queue.
      if (e.trainLeft2) html += progress(DEFS[e.queue[1]].name, 1 - e.trainLeft2 / h.world.trainTime(e, e.queue[1]));
      // Each one in the queue: a click (or a tap) takes it out, refunded.
      const own = e.owner === h.player && !h.spectator;
      html += `<div class="queue">${e.queue
        .map((t, i) => {
          const name = e.kits[i] ? `${DEFS[t].name} : ${WEAPONS[e.kits[i]].name}` : DEFS[t].name;
          return own ? `<span class="cancel" data-of="${e.id}" data-slot="${i}" title="${name}. Clic : annuler">${queuePicture(h.world.players[e.owner].faction, t, name)}</span>` : `<span>${queuePicture(h.world.players[e.owner].faction, t, name)}</span>`;
        })
        .join('')}</div>${h.mobile ? '' : mat}</div>`; // under the queue: two blocks were laid one over the other (point 465)
    } else if (h.world.unplugged(e)) {
      // Its queue empty: its buttons alone would say « Requiert : … » (backlog 385, Fable).
      html += `<div class="info">Non relié : rien ne s’y lance avant la reconstruction de son bâtiment à sa place.</div>`;
    }
  }
  // Nothing in training beside it, or on a phone: a block of its own.
  if (mat && (h.mobile || !e.queue.length)) html += `<div class="prod mat">${mat}</div>`;
  // The Temple primordial: each mythology's ultimate, charging while its three gods stand.
  if (e.type === 'primordial' && e.buildLeft === 0 && e.owner === h.player) {
    // One short line each, by mythology (the spell and gods in its tooltip): spelt out, the third fell below the panel.
    html += `<div class="prod">${(Object.keys(MYTHS) as Mythology[]).map((m) => `<div title="${ABILITIES[MYTHS[m].spell].name} (${MYTHS[m].gods.map((g) => DEFS[g].name).join(', ')})">${progress(`${MYTHS[m].name[0].toUpperCase()}${MYTHS[m].name.slice(1)} · ${ultimatePct(h, m)} %`, ultimatePct(h, m) / 100)}</div>`).join('')}</div>`;
  }
  if (e.def.kind === 'unit' && e.carry) html += `<div class="info">Transporte ${e.carry} minerai</div>`;
  // Druide's Double énergétique: its side alone knows it is a decoy, and for how long (spectators too).
  if (e.illusion && (h.spectator || !h.world.hostile(e.owner, h.player) || h.world.detected[h.player]?.has(e.id))) html += `<div class="info">Double énergétique · disparaît dans ${Math.ceil(e.ttl / TICK_RATE)} s</div>`;
  // The Cadavre réanimé's time left, to every player who looks at it (équilibreur 05/12).
  if (e.type === 'cadavre' && e.ttl > 0) html += `<div class="info">Cadavre réanimé · tombe dans ${secondsLeft(e.ttl)} s</div>`;
  // Carriers and bunkers: who is inside, each with its health; a click on one lets it out (as in SC2).
  const aboard = h.world.garrison(e);
  if (aboard.length) {
    const out = e.owner === h.player && !h.spectator ? ' (clic : débarquer)' : '';
    html += `<div class="prod cargo"><div class="info">${insideLabel(e.def)} : ${aboard.length}</div><div class="grid">${aboardTiles(h, e, aboard, out)}</div></div>`;
  }
  if (socle) {
    const kits = [[KIT.detection, 'Détection'], [KIT.invisibilite, 'Invisibilité'], [KIT.reparateur, 'Auto-réparateur'], [KIT.patte, 'Patte ultramécanique']].filter(([bit]) => e.support & (bit as number)).map(([, n]) => n);
    if (kits.length) html += `<div class="info kits">Kits : ${kits.join(', ')}</div>`;
  } else if (!z && (e.def as UnitDef).tiers && !(e.def as UnitDef).weapons) {
    html += `<div class="info">T${e.tier}${e.evolving ? ' (évolution en cours)' : ''}</div>`;
  } else if ((e.def as UnitDef).weapons) {
    const arm = e.kit ? WEAPONS[e.kit].name : e.def.kind === 'unit' || (e.def as BuildingDef).attack ? 'Mitrailleuse' : 'aucune';
    const kits = [[KIT.detection, 'Détection'], [KIT.invisibilite, 'Invisibilité'], [KIT.reparateur, 'Auto-réparateur'], [KIT.patte, 'Patte ultramécanique']].filter(([bit]) => e.support & (bit as number)).map(([, n]) => n);
    html += `<div class="info">${e.def.kind === 'unit' ? `T${e.tier}${e.evolving ? ' (évolution en cours)' : ''} · ` : ''}Arme : ${arm}${kits.length ? ` · Kits : ${kits.join(', ')}` : ''}${e.seizedLeft ? ' · Capturé (Canon IEM)' : ''}</div>`;
  }
  // Équilibreur 22/11: a Z building off its creep stands idle, and says why.
  if (e.def.kind === 'building' && e.buildLeft === 0 && (e.def as BuildingDef).faction === 'z' && !h.world.onCreep(e)) html += `<div class="info off-creep" title="Hors du creep, ce bâtiment ne tire pas, ne produit pas, ne recherche pas et ne fournit pas d’énergie.">Hors creep : à l'arrêt</div>`;
  if (e.def.kind !== 'resource') html += stats(h, e);
  if (socle) html += moduleHtml(h, e);
  if (e.kit === 'laserlourd') {
    const beam = ABILITIES.attaqueenfaisceau;
    html += `<div class="info beam" title="${beam.effect}">${beam.name}</div>`;
  }
  setDetails(h, html);
  h.portrait.render();
}

/** How far a mythology's ultimate has charged, in percent. */
export function ultimatePct(h: Hud, m: Mythology): number {
  return Math.floor((100 * (h.world.players[h.player].ultimates?.[m] ?? 0)) / ticks(BALANCE.units.primordial.charge));
}

/**
 * Fighting stats of the selected unit or building, for anyone looking (spectators too): attack and armour with
 * their research bonus, range, rate of fire, speed and sight.
 */
/** A figure's label in a cell of its own (the Z LCD sets labels and values in columns); the text reads as before. */
const K = (label: string) => `<span class="k">${label}</span>${label ? ' ' : ''}`;

function stats(h: Hud, e: Entity): string {
  const fmt = (v: number) => (Math.round(v * 10) / 10).toLocaleString('fr-FR');
  const plus = (n: number) => (n > 0 ? ` <em>+${n}</em>` : '');
  const ART = BALANCE.rules.upgrades.artefacts;
  const art = (k: string) => e.arts.filter((x) => x === k).length;
  const parts: string[] = [];
  // A lasting effect on its pace (Gaz euphorisants, Lumière ardente…): its share more or less, shown (équilibreur 05/12).
  const paced = (pct: number) => (e.pace > 0 && pct !== 100 ? ` <em title="Effet temporaire">${pct > 100 ? '+' : ''}${pct - 100} %</em>` : '');
  // What it is, for the attacks' tables (équilibreur 24/11).
  parts.push(`<span title="Type">${CLASS_NAMES[clsOf(e)]}</span>`);
  const w = h.world.weapon(e);
  const a = w?.escort ? undefined : w; // an unarmed unit's reach is not shown (équilibreur 05/12)
  if (a) {
    // Against light infantry, research, Présence des Échevins and Odin's aura on it (équilibreur 23/11: the Échevins' +1
    // shown), the Robot moissonneur's +2 too (24/11); every class's value in its tooltip (24/11).
    const extra = e.owner >= 0 ? auras(h, e) : 0;
    const up = (v: number) => (e.owner >= 0 ? h.world.researched(e, a, v) : 0) + extra;
    const light = h.world.classValue(e, a, 0);
    // The Trébuchet's 88 is for buildings only (équilibreur 01/12): a unit of class S (the Yggdrasill) takes the plain value.
    const trebuchet = e.type === 'ankylosaure' && a.vs && h.world.classValue(e, a, CLASSES.indexOf('S')) !== a.vs[CLASSES.indexOf('S')];
    const row = (c: (typeof CLASSES)[number], i: number) => {
      const v = h.world.classValue(e, a, i);
      if (!trebuchet || c !== 'S') return `${CLASS_NAMES[c]} : ${v + up(v)}`;
      const plain = a.vs![i];
      return `${CLASS_NAMES[c]} : ${plain + up(plain)} (bâtiments : ${v + up(v)})`;
    };
    const table = CLASSES.map(row).join('&#10;');
    // Cri de guerre and the Artefacterie's Force, in percent on top (équilibreur 05/12: shown on who has them).
    const pct = (e.war > 0 ? e.warPct : 0) + art('artforce') * ART.force;
    const why = [e.war > 0 ? `Cri de guerre +${e.warPct} %` : '', art('artforce') ? `Force +${ART.force} %` : ''].filter(Boolean).join(', ');
    // With its research (Canons sciés: the balancer, 2026-11-22, wants it shown on the Auxiliaire).
    const reach = e.owner >= 0 ? h.world.rangeBonus(e) : 0;
    // A melee god's long reach (2.5, équilibreur 05/12) shown with it; a god's reach is that of its level.
    const melee = a.range >= 1 ? `Mêlée (${fmt(a.range)})` : 'Mêlée';
    // The range also after the attack, hidden but in the Z LCD (the maquette's « Attaque | 5 Mêlée »).
    const rng = `<span class="rng">${isMelee(a) ? melee : `portée ${fmt(a.range)}${plus(reach)}`}</span>`;
    parts.push(`<span title="Dégâts par coup, bonus compris :&#10;${table}${why ? `&#10;${why}` : ''}">${K('Attaque')}${light}${plus(up(light))}${pct ? ` <em>+${pct} %</em>` : ''}${rng}</span>`);
    parts.push(`<span title="Portée">${isMelee(a) ? melee : `${K('Portée')}${fmt(a.range)}${plus(reach)}`}</span>`);
    // Boost génétique shows on the Créature's numbers (équilibreur 24/11): 0.9 s, 3.1.
    const boosted = e.type === 'creature' && e.owner >= 0 && h.world.level(e.owner, 'boostgenetique') > 0;
    // A pace's attack share is the time between blows: 80 % is 25 % quicker, shown as such.
    const quicker = e.pace > 0 ? Math.round(10000 / e.paceAtk) : 100;
    const quick = art('artagilite') * ART.agilite;
    const lob = trebuchet ? `&#10;Bâtiments : ${fmt(BALANCE.rules.upgrades.trebuchetCooldown)} s` : ''; // its rock's own pace (Adrien 23/12)
    parts.push(`<span title="Temps entre deux coups${lob}${quick ? ` (Agilité −${quick} %)` : ''}">${K('Cadence')}${fmt((boosted ? BALANCE.rules.upgrades.boost.cooldown : (a.cooldown * (100 - quick)) / 100) * (e.pace > 0 ? e.paceAtk / 100 : 1))} s${quick ? ` <em>−${quick} %</em>` : ''}${paced(quicker)}</span>`);
  }
  if ((e.def as UnitDef).heal) parts.push(`<span>${K('Soin')}${(e.def as UnitDef).heal}</span>`);
  if ('armor' in e.def) {
    // The world's own armour research, read rather than copied (its cases are many).
    const bonus = e.owner >= 0 && (e.def.kind === 'unit' || (e.def.kind === 'building' && h.world.players[e.owner].faction === 'z')) ? h.world.armorBonus(e) : 0;
    parts.push(`<span title="Chaque point bloque 5 % de chaque coup reçu, au moins sa valeur ; 1 point passe toujours">${K('Armure')}${e.def.armor}${plus(bonus)}</span>`);
  }
  const genetic = e.type === 'creature' && e.owner >= 0 && h.world.level(e.owner, 'boostgenetique') > 0 ? BALANCE.rules.upgrades.boost.speed : 0;
  // Archers composites (équilibreur 03/12): its +0.2 shown, as the range's +1.
  const composite = e.type === 'archer' && e.owner >= 0 && h.world.level(e.owner, 'archerscomposites') > 0 ? BALANCE.rules.upgrades.archersComposites.speed : 0;
  // A Z socle's tier (équilibreur 05/12: the Barge T2's +1 sight) and the Mega Espion's speed and sight shown.
  const tier = e.tier > 1 ? (e.def as UnitDef).tiers?.[e.tier - 2] : undefined;
  const mega = e.type === 'zespion' && e.owner >= 0 && h.world.level(e.owner, 'megaespion') > 0 ? BALANCE.rules.z.megaEspion : undefined;
  // Hélicoïdes perfectionnés (Adrien 23/12): what they add to the flying Caserne.
  const rotors = e.type === 'casernevol' && e.owner >= 0 && h.world.level(e.owner, 'helicoides') > 0 ? (e.def as UnitDef).speed * (BALANCE.rules.upgrades.helicoidesSpeed - 1) : 0;
  const added = composite || mega?.speed || rotors;
  const fast = art('artvitesse') * ART.vitesse;
  if (e.def.kind === 'unit') parts.push(`<span>${K('Vitesse')}${fmt((e.def as UnitDef).levels?.speed[e.lvl - 1] ?? tier?.speed ?? (e.def as UnitDef).speed + genetic)}${added ? ` <em>+${fmt(added)}</em>` : ''}${fast ? ` <em>+${fast} %</em>` : ''}${paced(e.paceMove)}</span>`);
  if ('sight' in e.def) {
    const sight = h.world.sightRadius(e);
    const bonus = Math.max(0, sight - h.world.baseSight(e));
    parts.push(`<span>${K('Vue')}${fmt(sight - bonus)}${plus(bonus)}</span>`);
  }
  // Dieux: the Artefacterie's improvements on this god (équilibreur 05/12, as the Centre K's kits).
  if (e.arts.length) parts.push(`<span title="Améliorations de l'Artefacterie">Artefacts : ${e.arts.map((x) => ABILITIES[x].name).join(', ')}</span>`);
  // Isdaris: the extensions built onto this building, its own.
  if (e.exts.length) parts.push(`<span title="Extensions de ce bâtiment">${e.exts.map((x) => DEFS[x].name.replace('Extension : ', '')).join(', ')}</span>`);
  return parts.length ? `<div class="stats">${parts.join('')}</div>` : '';
}

const CLASS_NAMES: Record<DamageClass, string> = { BL: 'Infanterie légère', BA: 'Infanterie lourde', M: 'Véhicule', MM: 'Véhicule blindé', S: 'Bâtiment', D: 'Divinité' };

/** Attack bonuses that are not research: Présence des Échevins, the Robot moissonneur's upgrade. */
function auras(h: Hud, e: Entity): number {
  const w = h.world;
  const U = BALANCE.rules.upgrades;
  let n = e.type === 'moissonneur' ? w.level(e.owner, 'robots') * U.robots : 0;
  if (e.def.kind !== 'unit') return n;
  if (w.nearCouncil(e)) n += U.conseilAura.damage;
  return n;
}

function progress(label: string, f: number): string {
  return `<div class="info">${label}</div><div class="bar"><div style="width:${Math.round(100 * f)}%"></div></div>`;
}

/** What the units inside are called, by what holds them (the user's choice of 2026-11-28): workers drawing energy
 * inside a building (energyRate: the Mine, Récepteur, Assimilateur, Puits) are « Mineurs », any other building's
 * occupants (Fortin, Conseil) its « Garnison », a carrier's (Scarabée, Dirigeable, Barge) « À bord ». */
export function insideLabel(def: { kind: string }): string {
  return def.kind === 'unit' ? 'À bord' : (def as BuildingDef).energyRate ? 'Mineurs' : 'Garnison';
}

/** Who is inside a carrier or a bunker, a tile each with its health; a click lets one out (hud.ts). The selection
 * panel shows them, and the alternative interface's bubble too. */
export function aboardTiles(h: Hud, e: Entity, aboard: Entity[], out = e.owner === h.player && !h.spectator ? ' (clic : débarquer)' : ''): string {
  return aboard
    .map((u) => {
      // In a Fortin, a passenger with powers may be picked to use them from inside (notice); not in a vehicle (06/12).
      const pick = e.def.kind === 'building' && h.world.abilitiesFor(u).length > 0;
      return `<div class="tile" data-unload="${u.id}" data-of="${e.id}"${pick ? ' data-pick="1"' : ''} style="--hp:${u.hp / u.maxHp}" title="${u.def.name}${pick && out ? ' (clic : débarquer ; clic droit : ses pouvoirs)' : out}">${img(u.type, u.def.name)}</div>`;
    })
    .join('');
}

/** The Machines' console is the local player's when they play the Z (any interface). */
export const zConsole = (h: Hud): boolean => h.world.players[h.player]?.faction === 'z';

/** A Z socle's (or defence's) weapon on its sheet: « Module monté », its pictogram, name and numbers. */
function moduleHtml(h: Hud, e: Entity): string {
  const k = e.kit || (e.def.kind === 'unit' || (e.def as BuildingDef).attack ? 'mitrailleuse' : undefined);
  if (!k) return '';
  const own = h.world.weapon(e);
  const a = arms(own) ? own : undefined; // a Réparateur's or an Accumulateur's reach is not shown
  const name = WEAPONS[k]?.name ?? 'Mitrailleuse';
  const reach = a ? (reaches(a, true) ? (reaches(a, false) ? 'AIR/SOL' : 'AIR') : 'SOL') : '';
  const nums = a ? `${a.damage} DÉGÂTS · PORTÉE ${String(Math.round(a.range * 10) / 10).replace('.', ',')} · ${reach}` : '';
  return `<div class="zmod-h">Module monté</div><div class="zmod">${weaponIcon(k)}<div><b>${name}</b><small>${nums}</small></div></div>`;
}

/** Each materialisation rest's end as first seen, when its site is gone: the tick seen at (matDial). */
const restSeen = new Map<string, number>();

/** The share still to run of one of `o`'s materialisation rests, ending at tick `end`, 0..1 (matDial). */
export function restShare(w: World, o: Entity, end: number): number {
  const left = end - w.tick;
  if (left <= 0) return 0;
  for (const s of w.entities.values()) {
    const rest = s.owner === o.owner && s.buildLeft > 0 ? (BALANCE.rules.materialisation.cooldown as Record<string, number>)[s.type] : undefined;
    if (rest === undefined) continue;
    const begun = w.tick - (w.buildTicks(s) - s.buildLeft);
    if (Math.abs(begun + ticks(rest) - end) <= 2) return Math.min(1, left / ticks(rest));
  }
  const key = `${o.id}/${end}`;
  if (!restSeen.has(key)) {
    if (restSeen.size > 32) restSeen.clear();
    restSeen.set(key, w.tick);
  }
  return left / Math.max(1, end - restSeen.get(key)!);
}
