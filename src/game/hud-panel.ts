/** The selection panel: the live portrait's text beside it, a group's tiles, a queue, the cargo and the fighting stats. */
import BALANCE from '../balance.json';
import { arms, ABILITIES, type BuildingDef, CLASSES, type DamageClass, DEFS, KIT, MYTHS, type Mythology, reaches, type UnitDef, type UpgradeDef, WEAPONS } from '../data';
import { FP, GAME_SPEED, TICK_RATE, ticks } from '../sim/fixed';
import { clsOf } from '../sim/combat';
import { stoppedOffCreep } from '../sim/buildings';
import { cdOf, type Entity, type World } from '../sim/world';
import { hasResearched } from '../render/models';
import { img, queuePicture, weaponIcon } from './glyphs';
import type { Hud } from './hud';
import { subTabs } from './hud-ergo';
import { EMPTY_WELL, wellUnder } from './hud-toasts';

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

/** Tells the sheet that does not fit, which its camp's CSS then lays out closer (the others stay as they are): `longname`
 * when the name is cut on its line, then `tall` when the figures pass the panel's bottom. On a phone the panel shrinks to
 * what it says (point 621): `longname` when a word of the name is wider than its column, `tall` when it would scroll; one
 * pixel is left to the rounding of its width. */
export function fitSheet(h: Hud): void {
  const d = h.details;
  d.classList.remove('longname', 'tall');
  const name = d.querySelector('.name');
  if (!name) return;
  if (h.mobile) {
    d.classList.toggle('longname', name.scrollWidth > name.clientWidth + 1);
    const panel = d.parentElement!;
    d.classList.toggle('tall', panel.scrollHeight > panel.clientHeight + 1);
    return;
  }
  const last = d.querySelector('.stats');
  if (!last) return;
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
  h.portrait.show(sel.length === 1 ? sel[0].type : null, sel[0]?.owner, sel.length === 1 && hasResearched(h.world, sel[0].type, sel[0].owner));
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
  // Phones hide the live portrait (a second picture to draw): the type's picture stands in for it (Adrien 23/12).
  if (h.mobile && e.def.kind !== 'resource') html = `<div class="face">${img(e.type, e.def.name)}</div>${html}`;
  // The Machines' console: the type under its name, its health named, its weapon in a box of its own.
  const z = zConsole(h) && (e.def.kind === 'unit' || e.def.kind === 'building');
  const socle = z && !!(e.def as UnitDef).weapons;
  if (z) html += `<div class="sub">${typeOf(e)}${e.def.kind === 'unit' && e.evolving ? ' · évolution en cours' : ''}${e.def.kind === 'unit' && e.seizedLeft ? ' · capturé' : ''}</div>`;
  else if (h.mobile && e.def.kind !== 'resource') html += `<div class="sub">${typeOf(e)}</div>`; // phones: under the name for every camp (621)
  if (e.def.kind === 'resource') {
    html += `<div class="info">${e.type === 'puits' && e.amount <= 0 ? EMPTY_WELL : Number.isFinite(e.amount) ? `${e.amount} restants` : 'Inépuisable'}</div>`;
  } else {
    if (e.maxShield) html += `<div class="hp shield"><div style="width:${(100 * e.shield) / e.maxShield}%"></div></div>`;
    html += `<div class="hp"><div style="width:${(100 * e.hp) / e.maxHp}%"></div></div>`;
    // A caster's own energy (fiches 2010): its bar and its points, for its owner and the enemy alike (as in SC2); its
    // points on the health's line, so the sheet keeps to the console's height.
    const mana = h.world.manaOf(e);
    if (mana) html += `<div class="hp mana"><div style="width:${(100 * e.mana) / (mana[0] * FP)}%"></div></div>`;
    const figures: [string, number, number][] = [['', e.hp, e.maxHp]];
    if (e.maxShield) figures.push(['bouclier ', e.shield, e.maxShield]);
    if (mana) figures.push(['énergie ', Math.floor(e.mana / FP), mana[0]]);
    // The Trône's Canon orbital at rest: the time left (720), for its side and spectators. Phones: among the figures and
    // short, the sheet cuts what is lower or wider.
    const canon = e.type === 'trone' && (e.owner === h.player || h.spectator) ? cdOf(e, 'canonorbital', h.world.tick) : 0;
    // On computers its time never breaks (no-break spaces): the narrow alternative sheet left the « s » alone on a line.
    const rest = canon ? (h.mobile ? `Canon : ${secondsLeft(canon)} s` : `${ABILITIES.canonorbital.name} · recharge\u00a0${secondsLeft(canon)}\u00a0s`) : '';
    html += `<div class="info hpnum">${z && !h.mobile ? `<span class="k">${e.def.kind === 'unit' ? 'Intégrité' : 'Structure'}</span> ` : ''}${figures.map(([k, v, max]) => (h.mobile ? `<span>${v} / ${max} ${k.trim() || 'PV'}</span>` : `${k}${v} / ${max}`)).join(h.mobile ? '' : ' · ')}${rest && h.mobile ? `<span>${rest}</span>` : ''}</div>`;
    if (rest && !h.mobile) html += `<div class="info">${rest}</div>`;
  }
  // What is left in the well under an extractor, for its side and spectators (Adrien 26/12).
  if ((e.def as BuildingDef).energyRate && e.buildLeft === 0 && (h.spectator || !h.world.hostile(e.owner, h.player))) {
    const well = wellUnder(h.world, e);
    if (well) html += `<div class="info well">${well.amount > 0 ? `Énergie restante : ${well.amount}` : EMPTY_WELL}</div>`;
  }
  // The Obélisque's materialisation (the user, 10/12: the bar under its health was not enough): the zone's slots at rest
  // on one line, how many are ready and the time left of the soonest back, for its side and spectators; all ready, it
  // shows nothing (point 532). Phones only: on computers the hammer's own rest is enough (Adrien 23/12).
  let mat = '';
  if (h.mobile && e.def.kind === 'building' && (e.def as BuildingDef).builds && e.buildLeft === 0 && (e.owner === h.player || h.spectator)) {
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
        .join('')}</div></div>`;
    } else if (h.world.unplugged(e)) {
      // Its queue empty: its buttons alone would say « Requiert : … » (backlog 385, Fable).
      html += `<div class="info">Non relié : rien ne s’y lance avant la reconstruction de son bâtiment à sa place.</div>`;
    }
  }
  if (mat) html += `<div class="prod mat">${mat}</div>`;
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
  if (z && (e.def as UnitDef).tiers) {
    const kits = [[KIT.detection, 'Détection'], [KIT.invisibilite, 'Invisibilité'], [KIT.reparateur, 'Auto-réparateur'], [KIT.patte, 'Patte ultramécanique']].filter(([bit]) => e.support & (bit as number)).map(([, n]) => n);
    if (kits.length) html += `<div class="info kits">Kits : ${kits.join(', ')}</div>`;
  } else if (!z && (e.def as UnitDef).tiers && !(e.def as UnitDef).weapons) {
    if (e.evolving) html += `<div class="info">Évolution en cours</div>`;
  } else if ((e.def as UnitDef).weapons) {
    const arm = e.kit ? WEAPONS[e.kit].name : e.def.kind === 'unit' || (e.def as BuildingDef).attack ? 'Mitrailleuse' : 'aucune';
    const kits = [[KIT.detection, 'Détection'], [KIT.invisibilite, 'Invisibilité'], [KIT.reparateur, 'Auto-réparateur'], [KIT.patte, 'Patte ultramécanique']].filter(([bit]) => e.support & (bit as number)).map(([, n]) => n);
    html += `<div class="info">${e.def.kind === 'unit' && e.evolving ? 'Évolution en cours · ' : ''}Arme : ${arm}${kits.length ? ` · Kits : ${kits.join(', ')}` : ''}${e.seizedLeft ? ' · Capturé (Canon IEM)' : ''}</div>`;
  }
  // Équilibreur 22/11: a Z building off its creep stands idle, and says why.
  if (stoppedOffCreep(h.world, e)) html += `<div class="info off-creep" title="Hors du creep, ce bâtiment ne tire pas, ne produit pas, ne recherche pas et ne fournit pas d’énergie.">Hors creep : à l'arrêt</div>`;
  if (e.def.kind !== 'resource') html += stats(h, e, z || h.mobile);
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
 * Fighting stats of the selected unit or building, for anyone looking (spectators too): its type, attack and armour with
 * their research bonus. Neither range, rate of fire, speed nor sight (Adrien 23/12), the same on every screen.
 */
/** A figure's label in a cell of its own (the Z LCD sets labels and values in columns); the text reads as before. */
const K = (label: string) => `<span class="k">${label}</span>${label ? ' ' : ''}`;

function stats(h: Hud, e: Entity, typed: boolean): string {
  const plus = (n: number) => (n > 0 ? ` <em>+${n}</em>` : '');
  const ART = BALANCE.rules.upgrades.artefacts;
  const art = (k: string) => e.arts.filter((x) => x === k).length;
  const parts: string[] = [];
  // What it is, for the attacks' tables (équilibreur 24/11).
  if (!typed) parts.push(`<span title="Type">${typeOf(e)}</span>`); // the Machines' and the phones': under the name
  const w = h.world.weapon(e);
  const a = w?.escort ? undefined : w; // an unarmed unit's escort (the Scarabée's) is no attack
  if (a) {
    // Against light infantry, research, Présence des Échevins and Odin's aura on it (équilibreur 23/11: the Échevins' +1
    // shown), the Robot moissonneur's +2 too (24/11); every class's value in its tooltip (24/11).
    const extra = e.owner >= 0 ? auras(h, e) : 0;
    const up = (v: number) => (e.owner >= 0 ? h.world.researched(e, a, v) : 0) + extra;
    const light = h.world.classValue(e, a, 0);
    const row = (c: (typeof CLASSES)[number], i: number) => {
      const v = h.world.classValue(e, a, i);
      return `${CLASS_NAMES[c]} : ${v + up(v)}`;
    };
    const table = CLASSES.map(row).join('&#10;');
    // Cri de guerre and the Artefacterie's Force, in percent on top (équilibreur 05/12: shown on who has them).
    const pct = (e.war > 0 ? e.warPct : 0) + art('artforce') * ART.force;
    const why = [e.war > 0 ? `Cri de guerre +${e.warPct} %` : '', art('artforce') ? `Force +${ART.force} %` : ''].filter(Boolean).join(', ');
    parts.push(`<span title="Dégâts par coup, bonus compris :&#10;${table}${why ? `&#10;${why}` : ''}">${K('Attaque')}${light}${plus(up(light))}${pct ? ` <em>+${pct} %</em>` : ''}</span>`);
  }
  if ((e.def as UnitDef).heal) parts.push(`<span>${K('Soin')}${(e.def as UnitDef).heal}</span>`);
  if ('armor' in e.def) {
    // The world's own armour research, read rather than copied (its cases are many).
    const bonus = e.owner >= 0 && (e.def.kind === 'unit' || (e.def.kind === 'building' && h.world.players[e.owner].faction === 'z')) ? h.world.armorBonus(e) : 0;
    parts.push(`<span title="Chaque point bloque 5 % de chaque coup reçu, au moins sa valeur ; 1 point passe toujours">${K('Armure')}${e.def.armor}${plus(bonus)}</span>`);
  }
  // Dieux: the Artefacterie's improvements on this god (équilibreur 05/12, as the Centre K's kits).
  if (e.arts.length) parts.push(`<span title="Améliorations de l'Artefacterie">Artefacts : ${e.arts.map((x) => ABILITIES[x].name).join(', ')}</span>`);
  // Isdaris: the extensions built onto this building, its own.
  // The Trône's put away on a phone while it produces: its sheet was cut (721, the user 30/12: « OK »).
  if (e.exts.length && !(h.mobile && e.type === 'trone' && e.queue.length)) parts.push(`<span title="Extensions de ce bâtiment">${e.exts.map((x) => DEFS[x].name.replace('Extension : ', '')).join(', ')}</span>`);
  return parts.length ? `<div class="stats">${parts.join('')}</div>` : '';
}

/** What it is: its class, after its tier for a Z socle (« Socle 1 – Véhicule », Adrien 23/12). */
const typeOf = (e: Entity) => `${e.def.kind === 'unit' && ((e.def as UnitDef).tiers || (e.def as UnitDef).weapons) ? `Socle ${e.tier} – ` : ''}${CLASS_NAMES[clsOf(e)]}`;

export const CLASS_NAMES: Record<DamageClass, string> = { BL: 'Infanterie légère', BA: 'Infanterie lourde', M: 'Véhicule', MM: 'Véhicule blindé', S: 'Bâtiment', D: 'Divinité' };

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
