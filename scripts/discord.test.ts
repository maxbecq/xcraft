import { describe, expect, it } from 'vitest';
import { checkFiles, chunks } from './discord.mjs';
import { announcement } from './discord-annonce.mjs';
import { assertPublic, cleanTitle, parseBacklog, render, statusEmoji } from './discord-backlog.mjs';
import { formatMessages, signed } from './discord-equilibrage.mjs';
import { entry as inboxEntry, fileName, marker, toFile } from './discord-remarques.mjs';

const entry = { version: '0.9.300', date: '2026-12-04', sections: [{ title: 'Jeu', lines: ['Un', 'Deux'] }, { title: 'Interface', lines: ['Trois'] }] };

describe('annonce Discord', () => {
  it('met la version en titre, les sections en liste et le lien du jeu', () => {
    const e = announcement(entry).embeds[0];
    expect(e.title).toBe('Xcraft 0.9.300 est en ligne');
    expect(e.url).toBe('https://maxbecq.github.io/xcraft/');
    expect(e.description).toBe('**Jeu**\n• Un\n• Deux\n\n**Interface**\n• Trois\n\n[Jouer à Xcraft](https://maxbecq.github.io/xcraft/)');
    expect(announcement(entry).allowed_mentions).toEqual({ parse: [] });
  });
  it('reste sous la limite des embeds', () => {
    const long = { ...entry, sections: [{ title: 'Jeu', lines: Array(200).fill('x'.repeat(50)) }] };
    expect(announcement(long).embeds[0].description.length).toBeLessThan(4096);
  });
});

describe('découpage en messages', () => {
  it('coupe aux retours à la ligne, 2000 caractères au plus', () => {
    const text = Array(100).fill('y'.repeat(70)).join('\n');
    const parts = chunks(text);
    expect(parts.every((p) => p.length <= 2000)).toBe(true);
    expect(parts.join('\n')).toBe(text);
    expect(chunks('z'.repeat(4500)).map((p) => p.length)).toEqual([2000, 2000, 500]);
  });
});

describe('backlog public', () => {
  const md = `---\nname: x\n---\n\nIntro.\n12. **Duel : défaut (29/11)** : body ~/secret/path.md\n   suite avec claude/branche\n13. **[lot en cours dans reseau-multi] Réseau robuste** : x\n**Why:** fin\n`;
  it('ne garde que les titres des points numérotés', () => {
    expect(parseBacklog(md)).toEqual([
      { n: 12, title: 'Duel : défaut (29/11)', body: 'body ~/secret/path.md\nsuite avec claude/branche' },
      { n: 13, title: '[lot en cours dans reseau-multi] Réseau robuste', body: 'x' },
    ]);
  });
  it('retire dates, notes entre crochets et branches', () => {
    expect(cleanTitle('Duel : défaut (29/11)')).toBe('Duel : défaut');
    expect(cleanTitle('[lot en cours dans reseau-multi] Réseau robuste')).toBe('Réseau robuste');
    expect(statusEmoji('[lot en cours dans reseau-multi] Réseau robuste')).toBe('🔨');
    expect(cleanTitle('Curseur trop petit [À lancer] (Discord 11/12)')).toBe('Curseur trop petit');
    expect(statusEmoji('Curseur trop petit [À lancer]')).toBe('🆕');
    expect(statusEmoji('Ville Druillet [En suspens]')).toBe('⏸️');
    expect(statusEmoji('Redesign des dieux restants [En attente]')).toBe('⏳');
    expect(statusEmoji('Départs lents [Fait, en attente de push : branche x]')).toBe('📦');
    expect(statusEmoji('Duel : défaut (29/11)')).toBe('⚪');
    expect(cleanTitle('Cases pincées : refonte, branche claude/x abandonnée')).toBe('Cases pincées : refonte');
  });
  it('refuse un titre qui laisse passer une note interne', () => {
    for (const t of ['voir ~/x', 'a@b.fr', 'fix 7b59d2ce', 'demander à ia-isdaris', 'coût 3 €', 'capture.png', 'l’utilisateur veut'])
      expect(() => assertPublic(1, t), t).toThrow();
    expect(() => assertPublic(1, 'Raccord bord de carte / prolongement infini')).not.toThrow();
  });
  it('ajoute le détail public, jamais les notes privées', () => {
    const items = parseBacklog('1. **Titre propre** : note privée claude/x\n   Public : Un détail lisible.\n');
    const out = render(items, new Date(2026, 11, 4));
    expect(out).toContain('⚪ n°1 · Titre propre\n  ◦ Un détail lisible.');
    expect(out).not.toContain('claude/');
    expect(() => render(parseBacklog('1. **Titre** : x\n   Public : voir claude/branche\n'))).toThrow();
  });
  it('groupe par thème, sans les nouveautés (le fil des mises à jour les donne)', () => {
    const out = render(parseBacklog(md), new Date(2026, 11, 4));
    expect(out).toContain('**Réseau et multijoueur**\n⚪ n°12 · Duel : défaut\n🔨 n°13 · Réseau robuste');
    expect(out).not.toContain('0.9.300');
    expect(out).not.toMatch(/secret|claude\//);
  });
  it('prend la section « ## » du backlog comme thème', () => {
    const out = render(parseBacklog('## IA\n\n7. **Réseau : question** : x\n'), new Date(2026, 11, 4));
    expect(out).toContain('**IA**\n⚪ n°7 · Réseau : question');
  });
});

describe('équilibrage', () => {
  it('liste les messages humains, du plus ancien au plus récent, avec les pièces jointes', () => {
    const msgs = [
      { id: '3', timestamp: '2026-12-04T09:05:00Z', author: { username: 'Xcraft', bot: true }, content: 'réponse', attachments: [] },
      { id: '2', timestamp: '2026-12-04T08:00:00Z', author: { username: 'equil' }, content: 'Le Nain coûte trop cher.', attachments: [{ filename: 'fiche.pdf', url: 'https://cdn/x' }] },
      { id: '1', timestamp: '2026-12-03T20:00:00Z', author: { username: 'equil' }, content: 'Bonjour', attachments: [] },
    ];
    expect(formatMessages(msgs)).toBe(
      '[1] 2026-12-03 20:00 equil :\nBonjour\n\n[2] 2026-12-04 08:00 equil :\nLe Nain coûte trop cher.\nPièce jointe : fiche.pdf https://cdn/x',
    );
    expect(formatMessages([])).toBe('Aucun nouveau message.');
  });
});

describe('remarques', () => {
  const m = (id: string, content: string, extra = {}) => ({ id, timestamp: '2026-12-06T09:30:12Z', author: { username: 'max', global_name: 'Max' }, content, attachments: [], ...extra });
  it('une entrée par message, texte cité, id marqué, pièces jointes notées', () => {
    expect(inboxEntry(m('42', 'Bug : le Nain glisse.\nSur Origine.'), ['/x/42-capture.png'])).toBe(
      '\n## 2026-12-06 09:30 UTC — Max\n<!-- discord:42 -->\n> Bug : le Nain glisse.\n> Sur Origine.\n- Pièce jointe : /x/42-capture.png\n',
    );
    expect(inboxEntry(m('43', ''))).toContain('> (sans texte)');
    expect(inboxEntry(m('44', 'Q1 A'), [], 'équilibrage')).toContain(' (équilibrage)\n<!-- discord:44 -->');
  });
  it('sans doublon, sans bot, du plus ancien au plus récent', () => {
    const msgs = [m('30', 'c'), m('20', 'b', { author: { username: 'bot', bot: true } }), m('10', 'a'), m('5', 'déjà')];
    expect(toFile(msgs, `x ${marker('5')} y`).map((x) => x.id)).toEqual(['10', '30']);
  });
  it('nom de fichier sûr', () => {
    expect(fileName('42', '../../etc/passwd')).toBe('42-_.._etc_passwd');
    expect(fileName('42', 'Capture écran 1.png')).toBe('42-Capture_cran_1.png');
  });
});

describe('pièces jointes', () => {
  it('refuse un fichier absent ou plus lourd que la limite, avant tout envoi', () => {
    expect(() => checkFiles(['/nulle/part.xlsx'])).toThrow(/introuvable/);
    expect(() => checkFiles(['package.json'], 10)).toThrow(/trop lourdes/);
    expect(() => checkFiles(['package.json'])).not.toThrow();
  });
});

describe('signature des réponses', () => {
  it('signe « Bot Capitaine Blaireau », jamais « Max »', () => {
    expect(signed('Bonjour.')).toBe('Bonjour.\n\nBot Capitaine Blaireau');
    expect(signed('Bonne journée,\nMax\n')).toBe('Bonne journée,\n\nBot Capitaine Blaireau');
    expect(signed('Ok.\n\nBot Capitaine Blaireau')).toBe('Ok.\n\nBot Capitaine Blaireau');
    expect(signed('')).toBe('Bot Capitaine Blaireau');
  });
});
