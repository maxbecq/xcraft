import { FACTIONS } from '../data';
import { FP } from '../sim/fixed';
import type { World } from '../sim/world';
import { ATTRACT, params } from './config';

/**
 * Trial of a lighter title screen backdrop (the user's point 286, 12/12), chosen with `?fond=` and nowhere else yet:
 * - `video`: a looped film of the title scene (public/menu/fond.webm, .mp4), no 3D scene, no models;
 * - `leger`: the two armies only, parading on a fixed loop (no simulation), the camera on a fixed path, 30 frames a
 *   second at density 1 at most.
 * Without it, the backdrop is the game's scene as before (stageAttract).
 */
export const BACKDROP: 'scene' | 'video' | 'leger' = ATTRACT && (params.get('fond') === 'video' || params.get('fond') === 'leger') ? (params.get('fond') as 'video' | 'leger') : 'scene';
/** The parade's and the camera's period (seconds): the loop the film of the title scene is cut to as well. */
export const LOOP_S = 16;

/** The film behind the menu: settled once it can play (or after 3 s, or on a failure: the menu does not wait for it). */
export function showVideo(): Promise<void> {
  const base = import.meta.env.BASE_URL;
  const v = document.createElement('video');
  v.id = 'fond-video';
  Object.assign(v, { muted: true, autoplay: true, loop: true, playsInline: true, poster: `${base}menu/fond.jpg` });
  v.setAttribute('muted', '');
  v.setAttribute('playsinline', '');
  v.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;object-fit:cover;z-index:0;pointer-events:none;background:#05070d';
  // VP9 where it plays (Chrome, Firefox, Safari 14.1+ on a computer), else H.264 (every iPhone)
  for (const [src, type] of [[`${base}menu/fond.webm`, 'video/webm; codecs="vp9"'], [`${base}menu/fond.mp4`, 'video/mp4']]) v.append(Object.assign(document.createElement('source'), { src, type }));
  document.body.prepend(v);
  return Promise.race([new Promise<void>((r) => v.addEventListener('canplay', () => r(), { once: true })), new Promise<void>((r) => setTimeout(r, 3000))]).then(() => void v.play().catch(() => {}));
}

/** One paraded unit: where on the loop it walks. */
type Marcher = { id: number; phase: number; lane: number };
let marchers: Marcher[] = [];
let centre: [number, number] = [0, 0];

/** `leger`: each side's army only, on one oval round the map's centre, the two columns opposite each other. */
export function stageParade(world: World): void {
  centre = [world.map.width / 2, world.map.height / 2];
  marchers = [];
  world.players.forEach((p, side) => {
    const troops = FACTIONS[p.faction].army.flatMap(([t, n]) => Array.from({ length: n }, () => t));
    troops.forEach((t, i) => {
      const m = { id: 0, phase: side * Math.PI + Math.floor(i / 2) * 0.16, lane: i % 2 };
      const [x, y] = paradeAt(m, 0);
      m.id = world.spawn(t, p.id, Math.round(x * FP), Math.round(y * FP)).id;
      marchers.push(m);
    });
  });
}

function paradeAt(m: Marcher, t: number): [number, number] {
  const a = m.phase + (2 * Math.PI * t) / LOOP_S;
  const rx = 9 + m.lane * 1.3, ry = 4.5 + m.lane * 1.3;
  return [centre[0] + Math.cos(a) * rx, centre[1] + Math.sin(a) * ry];
}

/** `leger`, every frame: the marchers moved on to time `t` (seconds), as a step of the simulation would (px, py last). */
export function paradeStep(world: World, t: number): void {
  for (const m of marchers) {
    const e = world.entities.get(m.id);
    if (!e) continue;
    const [x, y] = paradeAt(m, t);
    e.px = e.x;
    e.py = e.y;
    e.x = Math.round(x * FP);
    e.y = Math.round(y * FP);
  }
}

/** `leger`: where the camera looks at time `t`, a slow sway round the centre over the same period. */
export function paradeCamera(t: number): [number, number] {
  const a = (2 * Math.PI * t) / LOOP_S;
  return [centre[0] + Math.cos(a) * 3, centre[1] + Math.sin(a) * 2];
}
