// Shared Discord helpers for the team scripts (discord-annonce, discord-backlog, discord-equilibrage).
// Webhook URLs and the bot token only ever come from the environment; nothing here prints them.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';

export const SITE = 'https://maxbecq.github.io/xcraft/';
export const API = 'https://discord.com/api/v10';
// Local state (message ids only, never a secret), outside the repository.
export const STATE_DIR = process.env.XCRAFT_DISCORD_STATE ?? join(homedir(), '.config', 'xcraft-discord');

/** Split text on line breaks into pieces of at most `max` characters (Discord: 2000 per message). */
export function chunks(text, max = 2000) {
  const out = [];
  let cur = '';
  for (let line of text.split('\n')) {
    while (line.length > max) {
      if (cur) out.push(cur), (cur = '');
      out.push(line.slice(0, max));
      line = line.slice(max);
    }
    if (cur && cur.length + 1 + line.length > max) out.push(cur), (cur = line);
    else cur = cur ? `${cur}\n${line}` : line;
  }
  if (cur) out.push(cur);
  return out;
}

/** A webhook URL from the environment, or null when unset. Refuses anything that is not a Discord webhook. */
export function webhookFromEnv(name) {
  const url = process.env[name]?.trim();
  if (!url) return null;
  if (!/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\/\d+\/[\w-]+$/.test(url)) throw new Error(`${name} n'est pas une URL de webhook Discord`);
  return url;
}

/** fetch + JSON; the error carries Discord's status and message, never the URL (it holds the webhook token). */
export async function call(url, method = 'GET', body, headers = {}) {
  const r = await fetch(url, { method, headers: { 'Content-Type': 'application/json', ...headers }, body: body && JSON.stringify(body) });
  if (!r.ok) {
    const err = new Error(`Discord ${method} : ${r.status} ${(await r.text()).slice(0, 300)}`);
    err.status = r.status;
    throw err;
  }
  return r.status === 204 ? null : r.json();
}

export function readState(file) {
  try {
    return JSON.parse(readFileSync(join(STATE_DIR, file), 'utf8'));
  } catch {
    return {};
  }
}

export function writeState(file, data) {
  mkdirSync(STATE_DIR, { recursive: true, mode: 0o700 });
  writeFileSync(join(STATE_DIR, file), JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
}
