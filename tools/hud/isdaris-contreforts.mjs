#!/usr/bin/env node
/*
 * The marble buttresses, slanted borders and resource icons of the Isdaris HUD (maquettes « contreforts » v7 computer,
 * v6 phone, validated 09/12), drawn as SVG once here and laid by hud-isdaris.css.
 *   node tools/hud/isdaris-contreforts.mjs   → public/hud/isdaris/*.svg
 */
import { writeFileSync } from 'node:fs';

const defs = `<defs><linearGradient id="m" x1="0" x2="1"><stop offset="0" stop-color="#fbfcfc"/><stop offset=".55" stop-color="#e2e7ea"/><stop offset="1" stop-color="#aeb7bd"/></linearGradient></defs>`;
// Tall buttress on a pane's right edge (v7): its inner side upright against the glass, its outer side leaning out toward
// the base (23 → 38 of 40 wide), only the outer top corner rounded; the blue strip close to the inner side.
const tall = (flip) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 200" preserveAspectRatio="none">${defs}<g${flip ? ' transform="matrix(-1 0 0 1 40 0)"' : ''}>
<path d="M0 0H16Q23 0 23 7L38 200H0z" fill="url(#m)"/><path d="M16 0Q23 0 23 7L38 200" fill="none" stroke="#7d878d" stroke-width=".9" opacity=".7"/>
<path d="M0 .5H16" stroke="#fff" stroke-width="1"/>
<path d="M4 30q7 40 2 80t10 88M19 16q6 60 3 110t12 70M12 60q-3 20 4 44" fill="none" stroke="#8f9aa1" stroke-width=".6" opacity=".55"/>
<rect x="6.5" y="12" width="7" height="178" rx="3.5" fill="#57b6ff" opacity=".35"/>
<rect x="8.6" y="14" width="2.8" height="174" rx="1.4" fill="#2b8cff"/></g></svg>`;
// Short slanted border of a top corner pane, cut by the screen's top edge, rounded at the bottom.
const slant = (flip) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 26 40" preserveAspectRatio="none">${defs}<g${flip ? ' transform="matrix(-1 0 0 1 26 0)"' : ''}>
<path d="M13 0h12L13.6 36.5a5 5 0 0 1-9.4-3.2z" fill="url(#m)"/>
<path d="M19.4 1.5L9.2 33" stroke="#57b6ff" stroke-width="3.6" opacity=".35" stroke-linecap="round"/>
<path d="M19.4 1.5L9.2 33" stroke="#2b8cff" stroke-width="1.8" stroke-linecap="round"/></g></svg>`;
// Resource icons in hairlines, used as masks (v7): a crystal shard, a spiral of energy, a cube for the population.
const icon = (d) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round" stroke-linecap="round">${d}</svg>`;
// Three turns of an Archimedean spiral from the centre out, its last end trailing off like v7's.
const spiral = () => {
  const pts = [];
  for (let t = 0.6; t <= 6 * Math.PI; t += 0.25) pts.push([12 + Math.cos(t) * t * 0.5, 12 - Math.sin(t) * t * 0.5].map((v) => v.toFixed(2)).join(' '));
  return 'M' + pts.join('L');
};
const icons = {
  'icone-cristal.svg': icon('<path d="M9 21V8l3-5 3 5v13zM6 21h12M12 3v18M9 8h6"/>'),
  'icone-energie.svg': icon(`<path d="${spiral()}"/>`),
  'icone-population.svg': icon('<path d="M12 2.8l8 4.4v9.6l-8 4.4-8-4.4V7.2zM4 7.2l8 4.4 8-4.4M12 11.6v9.6"/>'),
};
const out = new URL('../../public/hud/isdaris/', import.meta.url);
const files = { 'contrefort-droit.svg': tall(false), 'contrefort-gauche.svg': tall(true), 'biais-menu.svg': slant(false), 'biais-ressources.svg': slant(true), ...icons };
for (const [n, s] of Object.entries(files)) {
  writeFileSync(new URL(n, out), s.replace(/\n/g, '') + '\n');
  console.log('public/hud/isdaris/' + n);
}
