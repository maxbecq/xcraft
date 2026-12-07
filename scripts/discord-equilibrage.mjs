// Dialogue with the balance designer in Discord #équilibrage, through the bot's REST API (no gateway, no daemon).
// Ready but not wired: it will replace the mail reading of the morning scheduled task. Rules: docs/discord.md.
//   node scripts/discord-equilibrage.mjs lire [--sans-marquer]   new messages since the last read, oldest first
//   node scripts/discord-equilibrage.mjs repondre "texte" [--a <id du message>] [--fichier <chemin>]…   (or the text on stdin)
// Environment: DISCORD_BOT_TOKEN (secret), DISCORD_SALON_EQUILIBRAGE (channel id, not secret).
// Last read message id: ~/.config/xcraft-discord/equilibrage.json.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { API, botEnv, byId, call, callWithFiles, checkFiles, chunks, maxId, messagesAfter, readState, writeState } from './discord.mjs';

const STATE = 'equilibrage.json';

/** Messages as Discord returns them (newest first) into plain text, oldest first, the bot's own messages left out. */
export function formatMessages(msgs) {
  const human = msgs.filter((m) => !m.author.bot).sort((a, b) => byId(a, b));
  if (!human.length) return 'Aucun nouveau message.';
  return human
    .map((m) => {
      const when = m.timestamp.slice(0, 16).replace('T', ' ');
      const files = m.attachments.map((a) => `\nPièce jointe : ${a.filename} ${a.url}`).join('');
      return `[${m.id}] ${when} ${m.author.username} :\n${m.content}${files}`;
    })
    .join('\n\n');
}

export const SIGNATURE = 'Bot Capitaine Blaireau';

/** Every reply ends with the bot's signature, never « Max » (Max is the user, the user 07/12): a trailing « Max » line is replaced. */
export function signed(text) {
  const t = text.trim().replace(/\n\s*Max\s*$/, '');
  return t.endsWith(SIGNATURE) ? t : t ? `${t}\n\n${SIGNATURE}` : SIGNATURE;
}

const env = () => botEnv('DISCORD_SALON_EQUILIBRAGE');

async function read(mark) {
  const { channel, headers } = env();
  const { lastId } = readState(STATE);
  const msgs = await messagesAfter(channel, headers, lastId);
  console.log(formatMessages(msgs));
  if (mark && msgs.length) writeState(STATE, { lastId: maxId(msgs) });
}

async function reply(text, to, files = []) {
  const { channel, headers } = env();
  if (!text.trim() && !files.length) throw new Error('Réponse vide.');
  checkFiles(files); // before any message part goes out
  const parts = chunks(signed(text));
  for (const [i, content] of parts.entries()) {
    const body = { content, allowed_mentions: { parse: [] } };
    if (i === 0 && to) body.message_reference = { message_id: to, fail_if_not_exists: false };
    const url = `${API}/channels/${channel}/messages`;
    // The files ride with the last part, under the whole text.
    if (i === parts.length - 1 && files.length) await callWithFiles(url, body, files, headers);
    else await call(url, 'POST', body, headers);
  }
  console.log('Réponse envoyée dans #équilibrage.');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, ...rest] = process.argv.slice(2);
  const opt = (name) => (rest.includes(name) ? rest.splice(rest.indexOf(name), 2)[1] : undefined);
  if (cmd === 'lire') await read(!rest.includes('--sans-marquer'));
  else if (cmd === 'repondre') {
    const to = opt('--a');
    const files = [];
    for (let f; (f = opt('--fichier')); ) files.push(f);
    await reply(rest.length ? rest.join(' ') : files.length ? '' : readFileSync(0, 'utf8'), to, files);
  } else {
    console.error('Usage : discord-equilibrage.mjs lire [--sans-marquer] | repondre "texte" [--a <id>] [--fichier <chemin>]');
    process.exit(1);
  }
}
