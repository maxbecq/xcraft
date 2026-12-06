// Loaded by tools/maps/vignettes.html in a headless Chrome: each game map's picture, drawn by the game's own code. The
// files are read here as they are (maps.ts lists only the maps that have their picture already).
import type { MapFile } from '../../src/maps';
import { drawMapThumb, planPrint, thumbPlan } from '../../src/mappicker';

const files = import.meta.glob<MapFile>('/src/maps/*.json', { eager: true, import: 'default' });
const out: Record<string, { print: string; url: string }> = {};
for (const def of Object.values(files)) out[def.id] = { print: planPrint(thumbPlan(def)), url: drawMapThumb(def) };
await fetch('/__vignettes', { method: 'POST', body: JSON.stringify(out) });
document.getElementById('out')!.textContent = 'fait';
