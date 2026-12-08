// Posts the head entry of public/changelog.json to the #mises-à-jour webhook.
// node scripts/discord-annonce.mjs [--dry-run]
// Does nothing (exit 0) when DISCORD_WEBHOOK_PUSHS is unset.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { SITE, call, webhookFromEnv } from './discord.mjs';

/** Webhook payload for one changelog entry: an embed with the version, the sections and a link to the game. */
export function announcement(entry) {
  let description = entry.sections.map((s) => `**${s.title}**\n${s.lines.map((l) => `• ${l}`).join('\n')}`).join('\n\n');
  if (description.length > 4000) description = description.slice(0, 3999) + '…'; // embed limit: 4096
  return {
    username: 'Xcraft',
    allowed_mentions: { parse: [] },
    embeds: [
      {
        title: `Xcraft ${entry.version} est en ligne`,
        url: SITE,
        description: `${description}\n\n[Jouer à Xcraft](${SITE})`,
        footer: { text: entry.date },
        color: 0x3fa7d6,
      },
    ],
  };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [entry] = JSON.parse(readFileSync(new URL('../public/changelog.json', import.meta.url), 'utf8'));
  const payload = announcement(entry);
  if (process.argv.includes('--dry-run')) console.log(JSON.stringify(payload, null, 2));
  else {
    const url = webhookFromEnv('DISCORD_WEBHOOK_PUSHS');
    if (!url) console.log('DISCORD_WEBHOOK_PUSHS absent : pas d’annonce.');
    else {
      await call(url, 'POST', payload);
      console.log(`Annonce de la version ${entry.version} envoyée.`);
    }
  }
}
