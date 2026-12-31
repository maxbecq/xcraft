import { DataTexture, type Material, NearestFilter } from 'three';
import { type BuildingDef, depthOf } from '../data';
import { FP } from '../sim/fixed';
import type { Entity } from '../sim/world';
import type { GameMap } from '../map';
import { PITCH } from '../camera';
import { FOOT, overHollow } from './zfoot';

/**
 * Backlog 643. The creep's tracks give light of their own, so they came out as bright in a building's shadow and against
 * its foot as in the open, and it looked laid on them.
 * The user, 27/12: « Je retiens l'ombre, mais seulement pour les bâtiments. Le liseré de l'ombre doit être réduit et
 * limité aux deux pans faisant face aux joueurs. »
 */

/** How far in from its footprint a building's walls stand, by tile of its size. */
const INSET = 0.07;
/** How far the sun carries a building's shadow over the creep, in tiles (it comes from the north-west, main.ts). */
const CAST = 3;
/**
 * By tile. On a building's own and the row before its two faces the player sees (south and east): where its south-east
 * corner stands, from the tile's north-west one (red, green: a 32nd of a tile, one tile added), and its width (alpha, a
 * 32nd). Blue: 128 and over where a building's shadow may lie, and how much its plinth's corner is cut (a 32nd).
 */
const stands: { value: DataTexture | null } = { value: null };
/**
 * The ramps of the Z buildings, about their middle, in tiles: west and east edges, and how far south they come down
 * (their models' own feet, measured in the game). They end at the ground, under the creep's film (FILM over it): its
 * tracks ran over their foot. No creep there.
 */
export const RAMPS: Record<string, [west: number, east: number, south: number]> = {
  intelligence: [-0.61, 0.61, 2.17],
  supreme: [-0.64, 0.64, 2.01],
  centresocles: [-0.78, -0.03, 1.5],
  grandetaniere: [-0.78, -0.03, 1.5],
};
/** By tile: the part of it under a ramp, west, east, north and south edges, a 255th of a tile; nothing where east is 0. */
const ramps: { value: DataTexture | null } = { value: null };
/** How far over the ground the creep lies (power.ts), and the step along each of the ground's axes a ray of the view makes going down it. */
export const FILM = 0.08;
const UNDER = (FILM * Math.SQRT1_2) / Math.tan(PITCH);
let seen = -1;

/** A texture of a texel a tile, kept while the map's size is the same. */
function byTile(u: { value: DataTexture | null }, w: number, h: number): Uint8Array {
  if (u.value?.image.width !== w || u.value.image.height !== h) {
    u.value?.dispose();
    u.value = new DataTexture(new Uint8Array(w * h * 4), w, h);
    u.value.minFilter = u.value.magFilter = NearestFilter;
  }
  u.value.needsUpdate = true;
  return u.value.image.data as Uint8Array;
}

/** The buildings finished and in sight, laid in the texture above when they change. */
export function readStands(entities: Iterable<Entity>, sees: (e: Entity) => boolean, map: GameMap): void {
  const on: Entity[] = [];
  let key = 7;
  for (const e of entities) if (e.def.kind === 'building' && e.buildLeft <= 0 && e.hp > 0 && !e.inside && sees(e)) on.push(e), (key = (Math.imul(key, 31) + e.id * 1009 + e.x * 31 + e.y + e.type.length * 7919) | 0); // (its type: one evolved keeps its id and place)
  const { width: w, height: h } = map;
  if (stands.value && key === seen && stands.value.image.width === w && stands.value.image.height === h) return;
  seen = key;
  layRamps(on.map((e) => ({ type: e.type, x: e.x / FP, y: e.y / FP })), byTile(ramps, w, h), w, h);
  layStands(on.map((e) => {
    const def = e.def as BuildingDef, b = { x: e.x / FP, y: e.y / FP, w: def.size, d: depthOf(def) };
    if (e.host || !overHollow(map, e.type, b.x, b.y)) return b;
    const [west, east, north, south, cut] = FOOT[e.type];
    return { x: b.x + (west + east) / 2, y: b.y + (north + south) / 2, w: east - west, d: south - north, inset: 0, cut };
  }), byTile(stands, w, h), w, h);
}

/** The ramps' bytes for these buildings (their middle, in tiles). */
export function layRamps(list: { type: string; x: number; y: number }[], px: Uint8Array, w: number, h: number): void {
  px.fill(0);
  const byte = (v: number) => Math.round(Math.min(1, Math.max(0, v)) * 255);
  for (const { type, x, y } of list) {
    if (!RAMPS[type]) continue;
    const [west, east, south] = RAMPS[type];
    for (let ty = Math.max(0, Math.floor(y)); ty < Math.min(h, y + south); ty++)
      for (let tx = Math.max(0, Math.floor(x + west)); tx < Math.min(w, x + east); tx++)
        px.set([byte(x + west - tx), byte(x + east - tx), byte(y - ty), byte(y + south - ty)], (ty * w + tx) * 4);
  }
}

/** The texture's bytes for these buildings (middle, width, depth, in tiles; a plinth's edge, where there is one). */
export function layStands(list: { x: number; y: number; w: number; d: number; inset?: number; cut?: number }[], px: Uint8Array, w: number, h: number): void {
  px.fill(0);
  // the rows before them first: a building's own ground is never another's
  for (const own of [false, true])
    for (const b of list) {
      const x0 = Math.floor(b.x - b.w / 2), y0 = Math.floor(b.y - b.d / 2), x1 = Math.ceil(b.x + b.w / 2), y1 = Math.ceil(b.y + b.d / 2);
      const inset = b.inset ?? INSET * Math.min(b.w, b.d);
      const reach = own ? 0 : CAST;
      for (let y = Math.max(0, y0); y < Math.min(h, y1 + reach); y++)
        for (let x = Math.max(0, x0); x < Math.min(w, x1 + reach); x++) {
          const i = (y * w + x) * 4;
          px[i + 2] ||= 128;
          if (x > x1 || y > y1 || (!own && x < x1 && y < y1)) continue;
          px[i] = Math.round((b.x + b.w / 2 - inset - x + 1) * 32);
          px[i + 1] = Math.round((b.y + b.d / 2 - inset - y + 1) * 32);
          px[i + 2] = 128 + Math.round((b.cut ?? 0) * 32);
          px[i + 3] = Math.round((Math.min(b.w, b.d) - 2 * inset) * 32);
        }
    }
}

type Shader = Parameters<Material['onBeforeCompile']>[0];

/** The creep's own shader (power.ts), after its patch. */
export function anchorCreep(sh: Shader): void {
  sh.uniforms.stands = stands;
  sh.uniforms.ramps = ramps;
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vStand;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvStand = (modelMatrix * vec4(transformed, 1.0)).xz;');
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <shadowmap_pars_fragment>', `#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
varying vec2 vStand;
uniform sampler2D stands;
uniform sampler2D ramps;`)
    // a narrow rim, dark against the two faces the player sees, gone at their far ends; the tracks go out in it and in a
    // building's shadow, a unit's leaves them as they are
    .replace('#include <lights_lambert_fragment>', `// the ground the eye would see here through the film: under a ramp, the film would lie over the ramp's foot
      vec2 under = vStand - ${UNDER.toFixed(4)}, in1 = fract(under);
      vec4 ramp = texelFetch(ramps, clamp(ivec2(floor(under)), ivec2(0), textureSize(ramps, 0) - 1), 0);
      if (in1.x > ramp.r && in1.x < ramp.g && in1.y > ramp.b && in1.y < ramp.a) discard;
      vec4 stand = texelFetch(stands, clamp(ivec2(floor(vStand)), ivec2(0), textureSize(stands, 0) - 1), 0) * (255.0 / 32.0);
      vec2 off = fract(vStand) + 1.0 - stand.rg; // from the building's near corner, its walls' own
      float near = stand.a > 0.0 ? (1.0 - smoothstep(0.0, 0.33, max(length(max(off, 0.0)), (off.x + off.y + stand.b - 4.0) * 0.7071))) * smoothstep(0.0, 0.5, min(off.x, off.y) + stand.a) : 0.0;
      diffuseColor.rgb *= mix(1.0, 0.18, near);
      diffuseColor.a = mix(diffuseColor.a, 1.0, near * 0.8 * step(0.02, diffuseColor.a));
      totalEmissiveRadiance *= mix(1.0, mix(0.14, 1.0, getShadowMask()), step(0.5, stand.b)) * mix(1.0, 0.08, near);
      #include <lights_lambert_fragment>`);
}
