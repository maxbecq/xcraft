#!/usr/bin/env node
/*
 * The marble buttresses and slanted borders of the Isdaris HUD (maquettes « contreforts » v7 computer, v6 phone,
 * validated 09/12), drawn as SVG once here and laid by hud-isdaris.css.
 *   node tools/hud/isdaris-contreforts.mjs   → public/hud/isdaris/{contrefort-droit,contrefort-gauche,biais-menu,biais-ressources}.svg
 */
import { writeFileSync } from 'node:fs';

const defs = `<defs><linearGradient id="m" x1="0" x2="1"><stop offset="0" stop-color="#fbfcfc"/><stop offset=".55" stop-color="#e2e7ea"/><stop offset="1" stop-color="#aeb7bd"/></linearGradient></defs>`;
// Tall buttress for the right edge of a pane: inner side upright, outer side leaning out toward the base, plain rounded top.
const tall = (flip) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 34 200" preserveAspectRatio="none">${defs}<g${flip ? ' transform="matrix(-1 0 0 1 34 0)"' : ''}>
<path d="M2 200V12q0-8 8-8h10q8 0 8 8l4 188z" fill="url(#m)"/><path d="M2 200V12q0-8 8-8h10q8 0 8 8l4 188" fill="none" stroke="#7d878d" stroke-width=".8" opacity=".6"/>
<path d="M6 34q6 40 1 80t8 84M22 10q5 60 1 120t6 66" fill="none" stroke="#8f9aa1" stroke-width=".6" opacity=".55"/>
<rect x="10.6" y="22" width="6" height="170" rx="3" fill="#57b6ff" opacity=".35"/>
<rect x="12.3" y="24" width="2.6" height="166" rx="1.3" fill="#2b8cff"/></g></svg>`;
// Short slanted border of a top corner pane, cut by the screen's top edge, rounded at the bottom.
const slant = (flip) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 26 40" preserveAspectRatio="none">${defs}<g${flip ? ' transform="matrix(-1 0 0 1 26 0)"' : ''}>
<path d="M13 0h12L13.6 36.5a5 5 0 0 1-9.4-3.2z" fill="url(#m)"/>
<path d="M19.4 1.5L9.2 33" stroke="#57b6ff" stroke-width="3.6" opacity=".35" stroke-linecap="round"/>
<path d="M19.4 1.5L9.2 33" stroke="#2b8cff" stroke-width="1.8" stroke-linecap="round"/></g></svg>`;
const out = new URL('../../public/hud/isdaris/', import.meta.url);
const files = { 'contrefort-droit.svg': tall(false), 'contrefort-gauche.svg': tall(true), 'biais-menu.svg': slant(false), 'biais-ressources.svg': slant(true) };
for (const [n, s] of Object.entries(files)) {
  writeFileSync(new URL(n, out), s.replace(/\n/g, '') + '\n');
  console.log('public/hud/isdaris/' + n);
}
