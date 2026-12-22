// Team backlog for Discord #backlog: open items from the private memory backlog (titles only, internal notes removed),
// grouped by theme. Shipped changes are left to #mises-à-jour.
// node scripts/discord-backlog.mjs [--dry-run] [--fichier <backlog.md>]
// Publishes by editing the same message(s) through DISCORD_WEBHOOK_BACKLOG; their ids live in ~/.config/xcraft-discord/.
import { readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { SITE, call, chunks, readState, webhookFromEnv, writeState } from './discord.mjs';

const DEFAULT_FILE = join(homedir(), '.claude/projects/-Users-keub-Documents-INFORMATIQUE-Xcraft-depot/memory/backlog-remarques.md');
const STATE = 'backlog-messages.json';

// First match wins, on the title first, then on the body; only the title is published.
const THEMES = [
  ['Réseau et multijoueur', /réseau|duel|multi|hors ligne|worker|désynchronisation/i],
  ['Interface et ergonomie', /interface|ergonomie|mobile|console|menu|spectateur|sélection|\bui\b/i],
  ['Déplacements et simulation', /pincée|arête|bloqué|départs?|falaise.*lent|replanifi|\bsim\b/i],
  ['Performances', /\bperf/i],
  ['Décor, biomes et cartes', /sanctuaire|biome|décor|bassin|\barches?\b|\bcartes?\b|variété des sols/i],
  ['Graphismes', /sol|falaise|texture|3d|modèle|liseré|rendu|extension/i],
];

/** Numbered items of the memory backlog: { n, title, body, section } (section: the « ## » heading above, if any). */
export function parseBacklog(md) {
  const items = [];
  let section;
  for (const line of md.replace(/^---[\s\S]*?\n---\n/, '').split('\n')) {
    const h = /^##\s+(.+)$/.exec(line);
    if (h) section = h[1].trim();
    const m = /^(\d+)\.\s+\*\*(.+?)\*\*\s*:?\s*(.*)$/.exec(line);
    if (m) items.push({ n: +m[1], title: m[2], body: m[3], ...(section ? { section } : {}) });
    else if (/^\s+\S/.test(line) && items.length) items[items.length - 1].body += '\n' + line.trim();
    else if (line.trim() && items.length) items.push(null); // a non-indented line ends the item
  }
  return items.filter(Boolean);
}

/** Status emoji from the bracketed note: done awaiting push, in progress, waiting, on hold, to launch; else not started. */
export const STATUS = [
  [/\[[^\]]*fait[^\]]*en attente de push[^\]]*\]/i, '📦', 'fait, en attente de mise en ligne'], // before « en attente »
  [/\[[^\]]*en cours[^\]]*\]/i, '🔨', 'en cours'],
  [/\[[^\]]*en attente[^\]]*\]/i, '⏳', 'en attente d’une réponse'],
  [/\[[^\]]*en suspens[^\]]*\]/i, '⏸️', 'en suspens'],
  [/\[[^\]]*à lancer[^\]]*\]/i, '🆕', 'nouveau, à lancer'],
];
export const NOT_STARTED = ['⚪', 'pas commencé'];
export const statusEmoji = (raw) => STATUS.find(([re]) => re.test(raw))?.[1] ?? NOT_STARTED[0];

/** Public title: no bracketed status notes, dates, branches, paths, hashes or remarks about people. */
export function cleanTitle(raw) {
  return raw
    .replace(/\[[^\]]*\]/g, '')
    .replace(/\([^)]*\)/g, '')
    .replace(/,?\s*branche\s+\S*[\/-]\S*[^,;]*/gi, '') // a git branch, not the Branche d'Yggdrasill
    .replace(/\bRevue \w+ [\w-]+/g, 'Restes d’une revue de code')
    .replace(/\s+([,.])/g, '$1')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,:;]+|[\s,:;]+$/g, '');
}

const LEAKS = [
  [/@/, 'adresse'],
  [/~\/|\/Users|[A-Za-z_.-]\/[A-Za-z]/, 'chemin'],
  [/\.(md|png|jpe?g|webp|mov|json|ts)\b/i, 'fichier'],
  [/\b[0-9a-f]{7,40}\b/, 'empreinte git'],
  [/claude\/|xcraft-revues|session|\bowner\b/i, 'note interne'],
  [/€|\$|crédit|dollar|payant/i, 'coût'],
  [/\b[a-z]{2,}-[a-z]{2,}\b/, 'nom de session'],
  [/utilisateur|\bil\b|\blui\b|billard/i, 'remarque sur une personne'],
];

/** Throws if a published line still looks internal (the item number only, never the text). */
export function assertPublic(n, title) {
  for (const [re, what] of LEAKS) if (re.test(title)) throw new Error(`Point ${n} : ${what} dans le titre publié, à reformuler dans le backlog.`);
}

export function render(items, today = new Date()) {
  const groups = new Map();
  for (const it of items) {
    const title = cleanTitle(it.title);
    assertPublic(it.n, title);
    // The public detail: only an indented « Public : … » line under the item, never the private notes.
    const detail = /(?:^|\n)Public\s*:\s*(.+)/.exec(it.body)?.[1].trim();
    if (detail) assertPublic(it.n, detail);
    // The backlog's own « ## » section is the theme; the guess by keywords only for an item above any section.
    const theme = it.section ?? (THEMES.find(([, re]) => re.test(it.title)) ?? THEMES.find(([, re]) => re.test(it.body)))?.[0] ?? 'Divers';
    if (!groups.has(theme)) groups.set(theme, []);
    groups.get(theme).push(`${statusEmoji(it.title)} n°${it.n} · ${title}`, ...(detail ? [`  ◦ ${detail}`] : []));
  }
  const legend = [...STATUS.map(([, e, w]) => `${e} ${w}`), NOT_STARTED.join(' ')].join(' · ');
  const out = [`# Backlog Xcraft`, `-# Mis à jour le ${today.toLocaleDateString('fr-FR')}`, `-# ${legend}`, '', '## À faire'];
  for (const [name, lines] of groups) if (lines.length) out.push('', `**${name}**`, ...lines);
  out.push('', `Jouer : <${SITE}>`);
  return out.join('\n');
}

/** Edits the stored messages in place, posts more if needed, deletes the extra ones; the first one (pinned) stays. */
async function publish(url, pieces) {
  const ids = readState(STATE).ids ?? [];
  const body = (content) => ({ content, allowed_mentions: { parse: [] }, flags: 4 /* no link previews */ });
  for (let i = 0; i < pieces.length; i++) {
    if (ids[i]) {
      try {
        await call(`${url}/messages/${ids[i]}`, 'PATCH', body(pieces[i]));
        continue;
      } catch (e) {
        if (e.status !== 404) throw e; // deleted by hand: post a new one in its place
      }
    }
    ids[i] = (await call(`${url}?wait=true`, 'POST', { username: 'Backlog Xcraft', ...body(pieces[i]) })).id;
    writeState(STATE, { ids });
  }
  for (const id of ids.splice(pieces.length)) await call(`${url}/messages/${id}`, 'DELETE').catch((e) => { if (e.status !== 404) throw e; });
  writeState(STATE, { ids });
  return ids;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2);
  const file = args.includes('--fichier') ? args[args.indexOf('--fichier') + 1] : DEFAULT_FILE;
  const pieces = chunks(render(parseBacklog(readFileSync(file, 'utf8'))));
  if (args.includes('--dry-run')) {
    pieces.forEach((p, i) => console.log(`----- message ${i + 1}/${pieces.length} (${p.length} caractères) -----\n${p}`));
  } else {
    const url = webhookFromEnv('DISCORD_WEBHOOK_BACKLOG');
    if (!url) console.log('DISCORD_WEBHOOK_BACKLOG absent : rien publié.');
    else console.log(`Backlog publié en ${(await publish(url, pieces)).length} message(s).`);
  }
}
