// Game stats as an .xlsx workbook: one sheet per camp (units, buildings, upgrades, abilities; Z weapons and tiers, god
// levels), a sheet of general rules and a legend. Reads the game's data only, changes nothing.
//   node tools/stats/export-stats.mjs [--sortie <fichier.xlsx>]
// Default output, outside the repository: ~/Documents/INFORMATIQUE/xcraft-revues/stats/xcraft-stats-<version>.xlsx
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { crc32, deflateRawSync } from 'node:zlib';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const CLS = ['BL', 'BA', 'M', 'MM', 'S'];
const CAMPS = [['humains', 'Humains'], ['z', 'Z'], ['isdaris', 'Isdaris'], ['dieux', 'Dieux']];

const yes = (b) => (b ? 'oui' : '');
const list = (xs) => (xs ?? []).join(', ');

/** Damage against each class (BL, BA, M, MM, S) as the sim deals it: `vs`, else `damage` plus the machine and building bonuses. */
export function perClass(a) {
  if (!a) return ['', '', '', '', ''];
  if (a.vs) return a.vs;
  const m = a.vsMechanical ?? 0;
  return [a.damage, a.damage, a.damage + m, a.damage + m, a.damage + m + (a.vsStructure ?? 0)];
}

function attackCells(a) {
  if (!a || a.escort) return ['', '', '', '', '', '', '', '', '', ''];
  const air = a.air ?? !(a.melee ?? a.range < 1);
  const extra = [a.splash && `zone ${a.splash}`, a.allies && 'touche les alliés', a.line && `jet ${a.line} de large`, a.flame && 'flammes en ligne', a.targets && `${a.targets} cibles`, a.selfHit && 'se blesse au contact', a.only && `seulement ${a.only.join('/')}`, (a.melee ?? a.range < 1) && 'corps à corps'];
  return [...perClass(a), a.range, a.cooldown, yes(air), yes(a.ground !== false), extra.filter(Boolean).join(', ')];
}
const ATTACK_HEAD = ['Dégâts BL', 'Dégâts BA', 'Dégâts M', 'Dégâts MM', 'Dégâts S', 'Portée (cases)', 'Cadence (s entre deux coups)', 'Vise les volants', 'Vise le sol', "Particularités de l'attaque"];

/** The workbook's sheets, `{ name, rows }`; a row is an array of cells, `{ title }` or `{ head }` rows are styled. */
export function sheets(data, balance, version) {
  const { DEFS, ABILITIES, WEAPONS, WEAPON_ABILITIES } = data;
  const nameOf = (k) => DEFS[k]?.name ?? ABILITIES[k]?.name ?? WEAPONS[k]?.name ?? k;
  const reqs = (r) => Object.entries(r ?? {}).map(([k, n]) => (n > 1 ? `${n} × ${nameOf(k)}` : nameOf(k))).join(', ');
  const anyOf = (d) => (d.requiresAny ? `${d.requiresAny.count} parmi ${d.requiresAny.of.map(nameOf).join(', ')}` : '') + (d.orRequires ? ` ou ${d.orRequires.map(nameOf).join(' + ')}` : '');
  const prereq = (d) => [reqs(d.requires), anyOf(d)].filter(Boolean).join(' ; ');
  const where = {};
  for (const [k, d] of Object.entries(DEFS)) for (const r of d.researches ?? []) (where[r] ??= []).push(d.name);
  const abilitiesOf = (d) => [d.ability, ...(d.abilities ?? [])].filter(Boolean);

  const out = [];
  for (const [faction, camp] of CAMPS) {
    const defs = Object.entries(DEFS).filter(([, d]) => d.faction === faction);
    const of = (kind) => defs.filter(([, d]) => d.kind === kind);
    const rows = [{ title: `${camp} : statistiques du jeu, version ${version}` }, []];

    rows.push({ title: 'Unités' }, { head: ['Nom', 'Code', 'Classe', 'PV', 'Bouclier', 'Armure', 'Vitesse (cases/s)', 'Vision (cases)', 'Ravitaillement', 'Minerai', 'Énergie', 'Temps (s)', ...ATTACK_HEAD, 'Énergie propre (max, départ, par s)', 'Régénération (PV/s)', 'Soin (PV/s, portée)', 'Prérequis', 'Capacités', 'Passifs', 'Particularités'] });
    for (const [k, d] of of('unit')) {
      const flags = [d.unique && 'unique', d.flying && 'volant', d.hover && 'plane', d.mechanical && 'machine', d.beast && 'saurien', d.cloaked && 'invisible', d.detector && `détecteur ${d.detector}`, d.worker && 'ouvrier', d.builder && 'construit', d.bunker && `transporte ${d.bunker}`, d.transport && `transporte ${d.transport.join('/')} selon le rang`, d.lifetime && `vit ${d.lifetime} s`, d.respawn && `revient après ${d.respawn} s`, d.trains && `invoque ${d.trains.map(nameOf).join(', ')}`, d.weapons && `armes : ${d.weapons.map(nameOf).join(', ')}`, d.weaponLevel && `niveau d'arme ${d.weaponLevel}`, d.accel && `inertie ${d.accel}`].filter(Boolean);
      const heal = d.heal ? `${d.heal}${d.healRange ? `, ${d.healRange} cases` : ''}${d.healMana ? `, ${d.healMana} d'énergie par soin de ${d.healPulse}` : ''}` : '';
      rows.push([d.name, k, d.cls ?? 'BL', d.hp, d.shield ?? '', d.armor, d.speed, d.sight, d.supply, d.cost.minerals, d.cost.energy, d.buildTime, ...attackCells(d.attack), d.mana ? d.mana.join(', ') : '', d.regen ?? '', heal, prereq(d), list(abilitiesOf(d).map(nameOf)), list(d.passives?.map(nameOf)), flags.join(', ')]);
    }

    rows.push([], { title: 'Bâtiments' }, { head: ['Nom', 'Code', 'Classe', 'PV', 'Bouclier', 'Armure', 'Taille (cases)', 'Vision (cases)', 'Ravitaillement fourni', 'Minerai', 'Énergie', 'Temps (s)', ...ATTACK_HEAD, 'Énergie produite (par s)', 'Abri (places)', 'Champ (cases)', 'Prérequis', 'Produit', 'Recherches', 'Transformations', 'Capacités', 'Particularités'] });
    for (const [k, d] of of('building')) {
      const flags = [d.unique && 'unique', d.warp && 'matérialisé', d.needsPower && 'dans un champ', d.absorbs && 'absorbe le drone', d.addon && 'extension de Pod', d.addons && `extensions : ${d.addons.map(nameOf).join(', ')}`, d.morphOnly && 'seulement par transformation', d.detector && `détecteur ${d.detector}`, d.dropoff && 'dépôt', d.cloakAura && `camoufle à ${d.cloakAura} cases`, d.weapons && `armes : ${d.weapons.map(nameOf).join(', ')}`, d.builds && `matérialise : ${d.builds.map(nameOf).join(', ')}`].filter(Boolean);
      rows.push([d.name, k, d.cls ?? 'S', d.hp, d.shield ?? '', d.armor, d.size, d.sight, d.supply, d.cost.minerals, d.cost.energy, d.buildTime, ...attackCells(d.attack), d.energyRate ?? '', d.bunker ?? '', d.power ?? '', prereq(d), list(d.trains?.map(nameOf)), list(d.researches?.map(nameOf)), list(d.morphs?.map(nameOf)), list([...abilitiesOf(d), ...(d.passives ?? [])].map(nameOf)), flags.join(', ')]);
    }

    rows.push([], { title: 'Améliorations et recherches' }, { head: ['Nom', 'Code', 'Lignée', 'Niveau', 'Minerai', 'Énergie', 'Temps (s)', 'Recherchée à', 'Extension de', 'Prérequis', 'Effet'] });
    for (const [k, d] of of('upgrade')) rows.push([d.name, k, d.line, d.level, d.cost.minerals, d.cost.energy, d.buildTime, list(where[k]), d.host ? nameOf(d.host) : '', prereq(d), d.effect ?? '']);

    const used = new Map();
    for (const [, d] of defs) for (const a of [...abilitiesOf(d), ...(d.passives ?? [])]) used.set(a, [...(used.get(a) ?? []), d.name]);
    if (faction === 'z') for (const [w, abs] of Object.entries(WEAPON_ABILITIES)) for (const a of abs) used.set(a, [...(used.get(a) ?? []), WEAPONS[w].name]);
    rows.push([], { title: 'Capacités et sorts' }, { head: ['Nom', 'Code', 'Utilisée par', 'Recharge (s)', 'Durée (s)', 'Énergie du joueur', 'Énergie propre', 'Minerai', 'Recherche', 'Visée', 'Portée (cases)', 'Rayon (cases)', 'Dégâts', 'Dégâts par classe', 'Valeurs par niveau du dieu', 'Effet'] });
    for (const [k, by] of used) {
      const a = ABILITIES[k];
      if (!a) continue;
      const lv = Object.entries(a.levels ?? {}).map(([p, v]) => `${p} ${v.join('/')}`).join(' ; ');
      rows.push([a.name, k, by.join(', '), a.cooldown, a.duration, a.energy ?? '', a.mana ?? '', a.minerals ?? '', a.research ? nameOf(a.research) : '', a.target === 'point' ? 'un point' : a.target === 'self' ? 'soi' : 'sur place', a.range ?? '', a.radius ?? '', a.damage ?? '', a.vs ? a.vs.join(' / ') : '', lv, a.effect ?? '']);
    }

    if (faction === 'z') {
      rows.push([], { title: 'Armes des socles, par niveau du socle' }, { head: ['Arme', 'Code', 'Niveau', ...ATTACK_HEAD, 'Minerai', 'Énergie', 'Recherche', 'Réparation (PV/s, portée, cibles)', 'Énergie donnée (max, par s)'] });
      for (const [k, w] of Object.entries(WEAPONS)) {
        const S = balance.weapons[k];
        const top = S.vs ? (S.maxLevel ?? 5) : (S.heal?.length ?? S.mana?.max.length ?? 1);
        for (let l = 1; l <= top; l++) {
          const rep = S.heal ? `${S.heal[l - 1]}, ${S.healRange[l - 1]}, ${S.healTargets[l - 1]}` : '';
          const mana = S.mana ? `${S.mana.max[l - 1]}, ${S.mana.regen}` : '';
          rows.push([w.name, k, l, ...attackCells(data.weaponAt(k, l)), w.cost.minerals, w.cost.energy, w.research ? nameOf(w.research) : '', rep, mana]);
        }
      }
      rows.push([], { title: 'Évolutions des socles (T2, T3)' }, { head: ['Unité', 'Rang', 'Minerai', 'Énergie', 'Temps (s)', 'PV', 'Armure', 'Vitesse (cases/s)', 'Vision (cases)'] });
      for (const [, d] of of('unit')) (d.tiers ?? []).forEach((t, i) => rows.push([d.name, `T${i + 2}`, t.cost.minerals, t.cost.energy, t.buildTime, t.hp, t.armor, t.speed, t.sight ?? '']));
    }
    if (faction === 'dieux') {
      rows.push([], { title: 'Niveaux des dieux' }, { head: ['Dieu', 'Niveau', 'PV', 'Armure', 'Vitesse (cases/s)', 'Dégâts BL', 'Portée (cases)', 'Soin (PV/s)', 'Minerai pour ce niveau', 'Énergie pour ce niveau', 'Temps (s)'] });
      for (const [, d] of of('unit')) {
        const L = d.levels;
        if (!L) continue;
        L.hp.forEach((hp, i) => rows.push([d.name, i + 1, hp, L.armor[i], L.speed[i], L.damage?.[i] ?? '', L.range?.[i] ?? '', L.heal?.[i] ?? '', i ? L.cost[i - 1].minerals : '', i ? L.cost[i - 1].energy : '', i ? L.time[i - 1] : '']));
      }
    }
    out.push({ name: camp, rows });
  }

  const rules = [{ title: `Règles générales, version ${version}` }, [], { head: ['Règle', 'Valeur'] }];
  const walk = (o, path) => {
    for (const [k, v] of Object.entries(o)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) walk(v, `${path}${k}.`);
      else rules.push([`${path}${k}`, Array.isArray(v) ? v.map((x) => (typeof x === 'object' ? JSON.stringify(x) : x)).join(' / ') : v]);
    }
  };
  walk(balance.rules, '');
  out.push({ name: 'Règles', rows: rules });
  out.push({
    name: 'Légende',
    rows: [
      { title: 'Légende' }, [],
      ['BL', 'Biologique léger (classe de cible)'], ['BA', 'Biologique blindé'], ['M', 'Mécanique'], ['MM', 'Mécanique massif'], ['S', 'Structure'], [],
      ['Dégâts BL … S', 'Dégâts d\'un coup contre chaque classe de cible, avant armure (chaque point d\'armure retire 5 % du coup, au moins 1 dégât passe).'],
      ['Portée', 'En cases au-delà du contact ; corps à corps : environ 0,1.'],
      ['Cadence', 'Secondes entre deux coups.'], ['Vitesse', 'Cases par seconde.'], ['Temps', 'Secondes de production, en vitesse « Normal ».'],
      ['Énergie propre', 'Réserve de l\'unité elle-même : maximum, au départ, regagnée par seconde.'],
      ['Code', 'Identifiant interne, utile pour citer une ligne sans ambiguïté.'],
      [], ['Source', `Données du jeu (src/data.ts, src/balance.json), version ${version}, lues sans modification.`],
    ],
  });
  return out;
}

// ---- Minimal .xlsx writer: inline strings, two bold styles, a stored-or-deflated zip. ----
const esc = (s) => String(s).replace(/[<>&"]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[c]).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const colName = (i) => (i >= 26 ? colName(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26));

function sheetXml(rows) {
  const width = Math.max(1, ...rows.map((r) => (Array.isArray(r) ? r : (r.head ?? [r.title])).length));
  const cols = Array.from({ length: width }, (_, i) => `<col min="${i + 1}" max="${i + 1}" width="${i === 0 ? 30 : 14}" customWidth="1"/>`).join('');
  const body = rows
    .map((r, y) => {
      const [cells, s] = Array.isArray(r) ? [r, 0] : r.head ? [r.head, 1] : [[r.title], 2];
      const xml = cells
        .map((v, x) => {
          if (v === '' || v === undefined || v === null || v === false) return '';
          const ref = `${colName(x)}${y + 1}`;
          const st = s ? ` s="${s}"` : '';
          return typeof v === 'number' ? `<c r="${ref}"${st}><v>${v}</v></c>` : `<c r="${ref}"${st} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`;
        })
        .join('');
      return `<row r="${y + 1}">${xml}</row>`;
    })
    .join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${cols}</cols><sheetData>${body}</sheetData></worksheet>`;
}

function zip(files) {
  const local = [];
  const central = [];
  let offset = 0;
  for (const [name, text] of files) {
    const raw = Buffer.from(text, 'utf8');
    const data = deflateRawSync(raw);
    const n = Buffer.from(name, 'utf8');
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(20, 4); head.writeUInt16LE(0x0800, 6); head.writeUInt16LE(8, 8);
    head.writeUInt32LE(crc32(raw), 14); head.writeUInt32LE(data.length, 18); head.writeUInt32LE(raw.length, 22); head.writeUInt16LE(n.length, 26);
    const dir = Buffer.alloc(46);
    dir.writeUInt32LE(0x02014b50, 0); dir.writeUInt16LE(20, 4); dir.writeUInt16LE(20, 6); dir.writeUInt16LE(0x0800, 8); dir.writeUInt16LE(8, 10);
    dir.writeUInt32LE(crc32(raw), 16); dir.writeUInt32LE(data.length, 20); dir.writeUInt32LE(raw.length, 24); dir.writeUInt16LE(n.length, 28); dir.writeUInt32LE(offset, 42);
    local.push(head, n, data);
    central.push(dir, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...local, cd, end]);
}

/** The .xlsx file of these sheets. */
export function xlsx(list) {
  const ns = 'http://schemas.openxmlformats.org/';
  return zip([
    ['[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="${ns}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}package/2006/relationships"><Relationship Id="rId1" Type="${ns}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${ns}spreadsheetml/2006/main" xmlns:r="${ns}officeDocument/2006/relationships"><sheets>${list.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${ns}package/2006/relationships">${list.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${ns}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${list.length + 1}" Type="${ns}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="${ns}spreadsheetml/2006/main"><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFDCE6F0"/></patternFill></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" fillId="2" applyFont="1" applyFill="1"><alignment wrapText="1" vertical="top"/></xf><xf fontId="2" applyFont="1"/></cellXfs></styleSheet>`],
    ...list.map((s, i) => [`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s.rows)]),
  ]);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { runnerImport } = await import('vite');
  const { module: data } = await runnerImport(join(ROOT, 'src/data.ts'));
  const balance = JSON.parse(readFileSync(join(ROOT, 'src/balance.json'), 'utf8'));
  const { version } = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
  const args = process.argv.slice(2);
  const file = args.includes('--sortie') ? args[args.indexOf('--sortie') + 1] : join(homedir(), 'Documents/INFORMATIQUE/xcraft-revues/stats', `xcraft-stats-${version}.xlsx`);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, xlsx(sheets(data, balance, version)));
  console.log(file);
  process.exit(0); // runnerImport keeps Vite's server alive
}
