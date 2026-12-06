import { describe, expect, it } from 'vitest';
import { chunks } from './discord.mjs';
import { announcement } from './discord-annonce.mjs';
import { assertPublic, cleanTitle, parseBacklog, render } from './discord-backlog.mjs';
import { formatMessages } from './discord-equilibrage.mjs';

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
    expect(cleanTitle('[lot en cours dans reseau-multi] Réseau robuste')).toBe('Réseau robuste — en cours');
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
    expect(out).toContain('• Titre propre\n  ◦ Un détail lisible.');
    expect(out).not.toContain('claude/');
    expect(() => render(parseBacklog('1. **Titre** : x\n   Public : voir claude/branche\n'))).toThrow();
  });
  it('groupe par thème, sans les nouveautés (le fil des mises à jour les donne)', () => {
    const out = render(parseBacklog(md), new Date(2026, 11, 4));
    expect(out).toContain('**Réseau et multijoueur**\n• Duel : défaut\n• Réseau robuste — en cours');
    expect(out).not.toContain('0.9.300');
    expect(out).not.toMatch(/secret|claude\//);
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
