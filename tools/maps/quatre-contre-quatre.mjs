// Test map for eight players (4 v 4), made from the six-player test map (trois-contre-trois): its central natural
// becomes a fourth start in each half. Not polished: a map to launch a game at eight. Then: node tools/maps/vignettes.mjs
import { readFileSync, writeFileSync } from 'node:fs';

const src = JSON.parse(readFileSync('src/maps/trois-contre-trois.json', 'utf8'));
/** The new start's first units: south of its headquarters (the default spot is closed ground there). */
const WORKERS = [55, 42];
/** The test map's naturals' fields, from their headquarters' tile: an arc above it, as on Astéroïdes. */
const ARC = [[-4, -2], [-4, -3], [-2, -4], [-1, -5], [1, -6], [3, -6], [5, -5], [6, -4], [8, -3], [8, -2]];
/** A natural like the test map's own: its headquarters at (x, y), ten minerals on an arc above, a well each side. */
const natural = (name, x, y = 40) => ({ name, hq: [x, y], minerals: ARC.map(([dx, dy]) => [x + dx, y + dy]), wells: [[x + 7, y + 1], [x - 6, y + 1]] });
const map = {
  ...src,
  id: 'quatre-contre-quatre',
  name: 'Essai à huit (4 contre 4)',
  description: "Carte d'essai à huit : quatre départs par moitié, chaque joueur face à son miroir.",
  players: [8],
  // The central natural becomes a start; three more naturals (two along the edges, one by the central start), so each
  // of the four players of a half has one to take.
  bases: [
    ...src.bases.map((b) => (b.name === 'naturelle centre' ? { ...b, name: 'départ avancé', start: true, workers: WORKERS } : b)),
    natural('naturelle du bord ouest', 12),
    natural('naturelle du bord est', 102),
    natural('naturelle du centre', 45, 24),
  ],
  thumb: '',
};
if (map.bases.filter((b) => b.start).length !== 4) throw new Error('four starts expected');
writeFileSync('src/maps/quatre-contre-quatre.json', JSON.stringify(map));
