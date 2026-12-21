import { describe, expect, it } from 'vitest';
import { queuePicture } from './glyphs';

// Backlog 431: the Portail's extensions (no icon file) were left blank in its production queue.
describe('queuePicture', () => {
  it('draws a research or extension with its command pictogram', () => {
    for (const t of ['miniportail', 'cuvegenetique', 'laboratoire']) expect(queuePicture('isdaris', t, t)).toContain('<svg class="ico-weapon"');
  });
  it('keeps a unit its icon file', () => {
    expect(queuePicture('isdaris', 'archer', 'Archer')).toContain('<img');
  });
});
