// Dialogue with the balance designer in Discord #équilibrage, through the bot's REST API (no gateway, no daemon).
// Ready but not wired: it will replace the mail reading of the morning scheduled task. Rules: docs/discord.md.
//   node scripts/discord-equilibrage.mjs lire [--sans-marquer]   new messages since the last read, oldest first
//   node scripts/discord-equilibrage.mjs repondre "texte" [--a <id du message>]   (or the text on stdin)
// Environment: DISCORD_BOT_TOKEN (secret), DISCORD_SALON_EQUILIBRAGE (channel id, not secret).
// Last read message id: ~/.config/xcraft-discord/equilibrage.json.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { API, call, chunks, readState, writeState } from './discord.mjs';

const STATE = 'equilibrage.json';

/** Messages as Discord returns them (newest first) into plain text, oldest first, the bot's own messages left out. */
export function formatMessages(msgs) {
  const human = msgs.filter((m) => !m.author.bot).sort((a, b) => (BigInt(a.id) < BigInt(b.id) ? -1 : 1));
  if (!human.length) return 'Aucun nouveau message.';
  return human
    .map((m) => {
      const when = m.timestamp.slice(0, 16).replace('T', ' ');
      const files = m.attachments.map((a) => `\nPièce jointe : ${a.filename} ${a.url}`).join('');
      return `[${m.id}] ${when} ${m.author.username} :\n${m.content}${files}`;
    })
    .join('\n\n');
}

function env() {
  const token = process.env.DISCORD_BOT_TOKEN?.trim();
  const channel = process.env.DISCORD_SALON_EQUILIBRAGE?.trim();
  if (!token || !/^\d+$/.test(channel ?? '')) {
    console.error('DISCORD_BOT_TOKEN et DISCORD_SALON_EQUILIBRAGE (identifiant numérique du salon) sont nécessaires.');
    process.exit(1);
  }
  return { channel, headers: { Authorization: `Bot ${token}` } };
}

async function read(mark) {
  const { channel, headers } = env();
  const { lastId } = readState(STATE);
  const msgs = [];
  // Without a last id: the 50 latest. With one: every message after it, 100 per page.
  for (let after = lastId; ; ) {
    const page = await call(`${API}/channels/${channel}/messages?limit=${after ? 100 : 50}${after ? `&after=${after}` : ''}`, 'GET', undefined, headers);
    msgs.push(...page);
    if (!after || page.length < 100) break;
    after = page.reduce((max, m) => (BigInt(m.id) > BigInt(max) ? m.id : max), after);
  }
  console.log(formatMessages(msgs));
  if (mark && msgs.length) writeState(STATE, { lastId: msgs.reduce((max, m) => (BigInt(m.id) > BigInt(max) ? m.id : max), msgs[0].id) });
}

async function reply(text, to) {
  const { channel, headers } = env();
  if (!text.trim()) throw new Error('Réponse vide.');
  for (const [i, content] of chunks(text).entries()) {
    const body = { content, allowed_mentions: { parse: [] } };
    if (i === 0 && to) body.message_reference = { message_id: to, fail_if_not_exists: false };
    await call(`${API}/channels/${channel}/messages`, 'POST', body, headers);
  }
  console.log('Réponse envoyée dans #équilibrage.');
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [cmd, ...rest] = process.argv.slice(2);
  const opt = (name) => (rest.includes(name) ? rest.splice(rest.indexOf(name), 2)[1] : undefined);
  if (cmd === 'lire') await read(!rest.includes('--sans-marquer'));
  else if (cmd === 'repondre') {
    const to = opt('--a');
    await reply(rest.length ? rest.join(' ') : readFileSync(0, 'utf8'), to);
  } else {
    console.error('Usage : discord-equilibrage.mjs lire [--sans-marquer] | repondre "texte" [--a <id>]');
    process.exit(1);
  }
}
