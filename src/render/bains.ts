import { signUnitCasts } from './shadowdepth';
import { castDepth, deepenCast } from './unit-shade';
import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, RingGeometry, LinearFilter, CanvasTexture, DoubleSide, ExtrudeGeometry, Group, AdditiveBlending, NormalBlending, type LightShadow, type Material, Matrix4, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, OctahedronGeometry, PlaneGeometry, RepeatWrapping, SRGBColorSpace, Path, Shape, ShapeGeometry, type Texture, TextureLoader, Vector2, Vector3, DataTexture, CircleGeometry, BufferAttribute, Camera, Scene, ShaderMaterial, WebGLRenderTarget, LinearMipmapLinearFilter, Euler, Object3D, RedFormat
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, toCreasedNormals } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CORNER_DIR, DIAGONAL_LENGTH, type Dir, type GameMap, TIERS_R, RAMP_STEP, cutCorner, diagonal, cutLevel, heightAt, LEVEL_HEIGHT, setLip } from '../map';
import { PITCH } from '../camera';
import { sign } from './module-places';
import { alive, churning, falling, ofLife } from './waterlife';
import { evenRuns, beside, eightWay, endsApart, evenly, noHook, noSpur, paving, straighten, unjog } from './bains-lines';
import { around, broken, BROKEN_PAVED, type Hole, type Tile } from './bains-holes';
import { BATHS, baths, bow, EDGE_H, EDGE_W, fountain, FOUNTAIN, GROOVE_D, GROOVE_W, leafMaterial, LIP_H, LIP_W, HOOP, hoop, monument, obelisk, parapet, plants, SPOUT_ENDS, type Kit } from './bains-decor';
import { arcade, bankLeft, dug, dugProfiles, loggia, type Placed } from './bains-edicules';
import { bay, belvedere, diamond, gallery, plinth, PLINTH_H, spout, vault } from './bains-pavilions';
import { currentBiome, EDGE_FADE, FOG_AT } from '../terrain';
import { chunkStatic } from './chunks';
import { SMALL } from './gltf';
import { KeptTexture } from './kept';

/** The side of the squares a map's decor is cut into on a phone, in tiles (render/chunks.ts). */
const SQUARE = 24;

/*
 * The pool rooms (planet « bains », the test of xcraft-revues/biomes/pool-rooms, piste A6 a): over the map's middle, a
 * white tiled floor, connected basins of turquoise water (octagonal under a floating octahedron, round cut by a bridge,
 * concentric squares, cross- and L-shaped, a cascade of three terraces), the channels that link them, a plateau with
 * stairs and one narrow waterfall, half-arches with rounded edges, a tilted ring, lintel gateways and monoliths, a few
 * royal blue bands and rare cyan grooves. Decoration only: units walk through it, the simulation never sees it.
 * Offsets in tiles from the map's middle: -x -z is the top of the screen, +x -z its right.
 */
/** The bands of blue glass, pale periwinkle as on the mockup. */
const BLUE = 0x6491ec;
const CYAN = 0x9ff6ff;
const WATER = 0xe4fcee;
/** The depth under the water, laid twice, deeper toward the middle. */
const DEEP = 0x1f7f8c;
/** The mockup's tile, a cool lavender white (piste A6 a, measured on its floor). */
const STONE = 0xe8eaf6;
/** The mockup's camera, a 2:1 isometric (30° down; the game's is 35°), and its scale: K pixels a tile. */
const K = 20;
const MOCK = { x: 836, y: 470.5, pitch: Math.PI / 6 };
/** A pixel of the mockup (piste-A6-vue.png, 1672×941) seen at height `h`: the ground under it, in tiles from the middle. */
export function at(px: number, py: number, h = 0): [number, number] {
  const sx = (px - MOCK.x) / K;
  const dy = (MOCK.y - py) / K - h * Math.cos(MOCK.pitch);
  const b = -dy / Math.sin(MOCK.pitch);
  return [(sx + b) / Math.SQRT2, (b - sx) / Math.SQRT2];
}
/**
 * The game looks down at 35°, the mockup at 30°: seen in the game, heights come out short against the ground. The
 * decor is stretched upward by this much (sin 35 / sin 30 · cos 30 / cos 35) so its proportions on screen are the
 * mockup's; the tiles on its walls are drawn shorter in step, so they stay square.
 */
const HS = (Math.sin((35 * Math.PI) / 180) / Math.sin(Math.PI / 6)) * (Math.cos(Math.PI / 6) / Math.cos((35 * Math.PI) / 180));
/** The mockup's tile, 10.6 pixels a side: 0.53 of a game tile. */
const TILE = 0.53;

/**
 * How far out into the water a ledge stands by a resource, past the edge (tiles): its crystals spill over the tile's
 * side (the user, 22/12: « Reculer encore. Il y a un gemme incrusté dans la balustrade »).
 */
const LEDGE_OUT = 0.45;
/** How far a cliff's cornice stands out over its face (tiles). */
const CORNICE_OUT = 0.07;
/**
 * How thick the skin of marble over a tall cliff's face, into which its niches are cut (tiles): the user, 22/12, « le
 * renfoncement doit être plus appuyé ».
 */
const RECESS = 0.3;
const SKIN_UNDER = 0.006; // a cliff's skin stops this far under the floor it runs on into at a corner (level, white bits showed through)
/** Height of a basin's rim and of its water, over the floor. */
const RIM = 0.5;
const LEVEL = 0.4;

/**
 * The mockup's stone, drawn in the shader so it stays sharp at every zoom (a texture's thin grout melts in its
 * mipmaps): square tiles TILE a side on every face, their grout a thin grey line one pixel at least, each tile a shade
 * off its neighbours, and marble veins (the edges of a cellular noise) running across them. In the decor's own units
 * (heights divided back by HS), so a tile is square as the mockup draws it.
 */
/**
 * `grid`: 1, the floor's small tiles on level faces and big staggered marble blocks on upright ones (the mockup's walls
 * and pillars); 2, the blocks on upright faces and plain marble on top (rims, curbs, lintels); 3, the blocks and
 * hexagonal flags on top (a map's own ground); 0, plain marble.
 */
function marble(m: MeshStandardMaterial, veins: number, grid: 0 | 1 | 2 | 3 | 4 | 5 | 6 | 7 = 1): MeshStandardMaterial {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uVeins = { value: veins };
    sh.uniforms.uGrid = { value: grid };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBw;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvBw = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vBw;
uniform float uVeins;
uniform float uGrid;
${VALUE_NOISE}
vec2 h22(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
// Distance to the nearest edge between cells of a cellular noise: thin cracks.
float cracks(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 9.0, d2 = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y));
    float d = length(o + h22(i + o) - f);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return d2 - d1;
}
// Coverage of the joints of a grid of unit cells over g (0 in a cell, 1 on a joint), w its half width in cells.
float joint(vec2 g, float w) {
  vec2 fw = max(fwidth(g), vec2(1e-4));
  vec2 d = abs(fract(g - 0.5) - 0.5) / fw;
  return (1.0 - clamp(min(d.x, d.y) - max(0.5, w / max(fw.x, fw.y)) + 0.5, 0.0, 1.0)) * smoothstep(2.0, 5.0, 1.0 / max(fw.x, fw.y));
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 q = vec3(vBw.x, vBw.y / ${HS.toFixed(4)}, vBw.z);
  vec3 n = abs(normalize(cross(dFdx(vBw), dFdy(vBw))));
  vec2 uvT = n.y > max(n.x, n.z) ? q.xz : (n.x > n.z ? q.zy : q.xy);
  bool up = n.y < 0.5;
  // Upright: blocks 2.1 by 1.25, every other course shifted half a block; level: the tiles.
  vec2 g = up ? uvT / vec2(2.1, 1.25) : uvT / ${TILE.toFixed(3)};
  if (up) g.x += 0.5 * mod(floor(g.y), 2.0);
  float on = uGrid > 0.5 && (up || uGrid < 1.5) ? 1.0 : 0.0;
  vec2 fw = max(fwidth(g), vec2(1e-4));
  vec2 dpx = abs(fract(g - 0.5) - 0.5) / fw;            // pixels to the nearest joint
  float half_ = max(0.5, (up ? 0.012 : 0.045) / max(fw.x, fw.y)); // a tenth of a tile, a fine seam between blocks
  float line = 1.0 - clamp(min(dpx.x, dpx.y) - half_ + 0.5, 0.0, 1.0);
  line *= on * smoothstep(2.5, 6.0, 1.0 / max(fw.x, fw.y)) * (up ? 0.6 : 1.0);   // under a few pixels: only the tone
  float shade = 1.0 + (h22(floor(g)).x - 0.5) * (up ? 0.035 : 0.05) * on;
  // 3: hexagonal flags on level faces (the C3 board, inspiration-pavages): pointy hexes 3.2 tiles across, a dark
  // grout and a bevel shading each flag's rim, each flag a shade off its neighbours.
  if (uGrid > 2.5 && uGrid < 3.5 && !up) {
    vec2 p = uvT / 1.6;
    vec2 r = vec2(1.0, 1.7320508), hr = r * 0.5;
    vec2 a = mod(p, r) - hr, b = mod(p - hr, r) - hr;
    vec2 gv = dot(a, a) < dot(b, b) ? a : b;
    vec2 av = abs(gv);
    float edge = 0.5 - max(dot(av, vec2(0.5, 0.8660254)), av.x);   // 0 on the rim
    float px = edge / max(fwidth(p.x), 1e-4);
    float far = smoothstep(2.5, 6.0, 1.0 / max(fwidth(p.x), 1e-4));
    line = (1.0 - clamp(px - max(0.7, 0.018 / max(fwidth(p.x), 1e-4)) + 0.5, 0.0, 1.0)) * far * 1.6;
    float bevel = 1.0 - 0.07 * (1.0 - smoothstep(0.0, 0.07, edge)) * far;
    shade = (1.0 + (h22(floor((p - gv) * 2.0 + 0.5)).x - 0.5) * 0.09) * bevel;
  }
  // 4-5: the floors of their own (variant 1 of 20/12; levels 1 and 2 have the vignette's validated hexagonal marble,
  // painted()). 4, level 0: the turquoise mosaic (piste B), dug (the user, 20/12: « creuser ce sol turquoise »): its
  // small tiles a deeper teal each, its joints hollows lit on one side and shaded on the other, a white band every
  // three tiles and a blue rosette where two cross. 5, level 3: plain white tiles, their grooves grey and well drawn,
  // cut in (the user, 20/12: « carrelage purement blanc, avec des rainures grises bien dessinées en relief inversé »).
  if (uGrid > 3.5 && !up) {
    // A square grid's hollow joints over g (cells), gw the joint's half-width in cells: x the hollow's cover, y the
    // shading of its walls (+ lit, − shaded, the light from −x −z as the vignette's).
    // 6: big slabs, two units across; 7: the white tiles with a band of the turquoise mosaic (two tesserae) every six.
    vec2 g = uGrid < 4.5 ? uvT / 0.25 : uGrid > 5.5 && uGrid < 6.5 ? uvT / 2.0 : uvT;
    float gw = uGrid < 4.5 ? 0.07 : uGrid > 5.5 && uGrid < 6.5 ? 0.02 : 0.04;
    vec2 f = fract(g) - 0.5;
    vec2 af = abs(f);
    float e = 0.5 - max(af.x, af.y);                  // 0 on the joint's line, in cells
    float aa = max(fwidth(g.x) + fwidth(g.y), 1e-4);
    float far = smoothstep(0.12, 0.3, aa);             // the cells under a few pixels: only a soft line left
    float grout = 1.0 - smoothstep(gw * 0.6 - aa * 0.5, gw + aa * 0.5, e);
    vec2 toEdge = af.x > af.y ? vec2(sign(f.x), 0.0) : vec2(0.0, sign(f.y));
    float side = dot(toEdge, vec2(-0.6, -0.8));
    float t = clamp(e / gw, 0.0, 1.0);
    float wall = smoothstep(0.2, 0.65, t);
    float bev = (1.0 - smoothstep(gw, gw * 2.2, e)) * (1.0 - grout);   // the tile's rim rounding into the joint
    vec2 cell = floor(g);
    if (uGrid < 4.5) {
      // Piste B's left panel (the user, 20/12: « ce dallage, quasi photographique, brillant »): small glazed tesserae
      // of many teals, a band of white marble two tesserae wide every twenty-four, here and there a tessera gone, the
      // sandy bed under it showing.
      vec2 m = mod(cell, 24.0);
      float band = (m.x < 2.0 || m.y < 2.0) ? 1.0 : 0.0;
      vec2 r = h22(cell);
      vec3 teal = (r.x < 0.33 ? vec3(0.10, 0.46, 0.52) : r.x < 0.75 ? vec3(0.17, 0.60, 0.64) : vec3(0.36, 0.76, 0.76)) * 0.62;
      teal *= 1.0 + (r.y - 0.5) * 0.22;
      // Each tessera's glaze a little uneven: lighter toward one corner, as fired.
      teal *= 1.0 + dot(f, normalize(r - 0.5)) * 0.18;
      vec3 col = mix(teal, vec3(0.90, 0.92, 0.93) * (1.0 + (r.y - 0.5) * 0.06), band);
      float gone = band < 0.5 && h22(cell + 91.7).x > 0.988 ? 1.0 : 0.0;
      vec3 joint = vec3(0.30, 0.36, 0.33) * mix(0.62, 1.0 + side * 0.35, wall);
      col *= 1.0 + bev * side * 0.3;
      col = mix(col, mix(joint, vec3(0.30, 0.44, 0.45), far), grout);
      diffuseColor.rgb = mix(col, vec3(0.62, 0.56, 0.44) * (0.85 + bn(uvT * 9.0) * 0.2), gone * (1.0 - far));
    } else if (uGrid > 6.5) {
      vec2 m = mod(cell, 6.0);
      vec2 tq = uvT / 0.25;                            // the band's tesserae: four to a tile
      vec2 mt = mod(floor(tq), 24.0);
      float band = (mt.x < 2.0 || mt.y < 2.0) ? 1.0 : 0.0;
      vec2 r = h22(band > 0.5 ? floor(tq) : cell);
      vec3 col = vec3(0.97, 0.975, 1.0) * (1.0 + (r.x - 0.5) * 0.025);
      vec3 teal = r.x < 0.33 ? vec3(0.10, 0.46, 0.52) : r.x < 0.75 ? vec3(0.17, 0.60, 0.64) : vec3(0.36, 0.76, 0.76);
      if (band > 0.5) {
        vec2 ft = fract(tq) - 0.5;
        float et = 0.5 - max(abs(ft.x), abs(ft.y));
        float gt = 1.0 - smoothstep(0.05, 0.09 + aa * 2.0, et);
        col = mix(teal, vec3(0.30, 0.44, 0.45), gt * (1.0 - far));
        grout = 0.0;
      }
      col *= 1.0 + bev * side * 0.25;
      vec3 joint = vec3(0.52, 0.53, 0.58) * mix(0.7, 1.0 + side * 0.5, wall);
      diffuseColor.rgb = mix(col, mix(joint, vec3(0.58, 0.59, 0.64), far), grout);
    } else {
      vec2 r = h22(cell);
      vec3 col = vec3(0.97, 0.975, 1.0) * (1.0 + (r.x - 0.5) * (uGrid > 5.5 ? 0.05 : 0.025));
      col *= 1.0 + bev * side * 0.25;
      vec3 joint = vec3(0.52, 0.53, 0.58) * mix(0.7, 1.0 + side * 0.5, wall);
      diffuseColor.rgb = mix(col, mix(joint, vec3(0.58, 0.59, 0.64), far), grout);
    }
    line = 0.0;
    shade = 1.0;
  }
  vec2 c = uvT * 1.3;
  float cw = max(fwidth(c).x, 1e-4);
  float vein = 1.0 - smoothstep(0.0, cw * 0.9, cracks(c) - 0.004);
  // Only some of the cells' edges, in wandering runs: sparse veins, not a crackle.
  float runs = smoothstep(0.55, 0.8, fract(sin(dot(floor(c * 0.5 + cracks(c * 0.31) * 1.7), vec2(12.9898, 78.233))) * 43758.5453));
  vein *= uVeins * runs * smoothstep(4.0, 8.0, 1.0 / cw); // cells under a few pixels: none
  diffuseColor.rgb *= shade * (1.0 - 0.2 * line) * (1.0 - vein);
}`);
  };
  return m;
}

/**
 * Level 3's mosaic (the user, 22/12, on the 2D studies: piste A « OK », piste C « moins voir les veines »,
 * the floor « pareil »; the tiles' size: « Cette taille me paraît la bonne. Elle doit être reprise par tous les décors en
 * carrelage »): small square tiles, on level 3's walls, arches, balustrade and
 * floor alike, so they meet. Drawn here, not a picture: a picture's thin joints went grey and shimmered in its mipmaps;
 * here they fade into the tiles' mean tone where a tile is a few pixels.
 */
/**
 * Level 3's tiles to a map tile (the user, 22/12: « Préférence pour le A », level 2's white, twice as large). « Le dallage
 * des escaliers doit également être adapté »: as large on their steps, whole ones to a tread, their landing on the floor's grid.
 */
const [N3_TILES, N3_STEP, N3_RISER] = [5, 6, 2];
const [N3_COL, N3_JOINT] = ['vec3(0.66, 0.69, 0.75)', 'vec3(0.40, 0.41, 0.47)'];
const MOSAIC = 1 / N3_TILES;
/** How far level 3's arcades over a basin go on under its water (the user, 22/12: « Les arcades doivent plonger dans l'eau »):
 * down to the basin's floor (« Les piliers devraient aller jusqu'au fond de la piscine »). */
const SUNK = 1.1;
const MOSAIC_GLSL = `
vec3 mosaicTile(vec2 g, vec2 cell) {
  vec2 r = fract(sin(vec2(dot(cell, vec2(127.1, 311.7)), dot(cell, vec2(269.5, 183.3)))) * 43758.5453);
  vec3 c = ${N3_COL} * 1.2;
  return c * (1.0 + (r.x - 0.5) * 0.07);
}
// The grout's cover over g (cells): its half-width gw, faded to its mean cover where the cells are small on screen.
float mosaicGrout(vec2 g, float gw) {
  vec2 f = abs(fract(g) - 0.5);
  float e = 0.5 - max(f.x, f.y);
  float aa = max(max(fwidth(g.x), fwidth(g.y)), 1e-4); // cells a pixel
  float w = min(max(gw, 0.35 * aa), 0.5);             // a joint never much under a pixel wide
  float line = 1.0 - clamp(e / aa - w / aa + 0.5, 0.0, 1.0);
  float mean = (1.0 - (1.0 - 2.0 * gw) * (1.0 - 2.0 * gw)) * 0.6; // seen from afar the joints hardly darken it
  return mix(line, mean, smoothstep(0.3, 0.5, aa));   // tiles under three pixels: their mean tone
}
const vec3 MOSAIC_JOINT = ${N3_JOINT};`;

/**
 * `stair`: the stairs' (the user, 22/12: each step must read, as the reference's): the tiles on the steps' own grid,
 * a joint on each nose, the risers darker and in the nose's shadow at their top. 1: a straight ramp's (three steps a
 * tile, risers a third of a level), 2: one in biais (twelve steps, the tiles along the diagonal).
 */
function smallTiles(stair: 0 | 1 | 2 = 0, shade = 1, teal = false): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 0.32, metalness: 0 });
  m.customProgramCacheKey = () => `bains-mosaique-${stair}-${shade}-${teal}`;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, polished(3));
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBw;\nvarying float vStep;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvBw = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvStep = uv.x;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBw;\nvarying float vStep;\n${VALUE_NOISE}\n${MOSAIC_GLSL}\n${POLISH}`)
      .replace('void main() {', 'void main() {\n  float mGrout = 0.0;\n  vec3 polish = vec3(0.0);')
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 q = vec3(vBw.x, vBw.y / ${HS.toFixed(4)}, vBw.z);
  vec3 nn = normalize(cross(dFdx(vBw), dFdy(vBw)));
  vec3 n = abs(nn);
  // Upright: along the face (a cliff in biais too, its tiles kept square), and up. The face's way snapped to the
  // nearest eighth: read from the pixels' derivatives, a face in biais flipped between two ways pixel by pixel, its
  // tiles torn in specks and diagonals (the user, 22/12: « Pourquoi les textures ne sont pas propres ? »).
  float fa = round(atan(nn.z, nn.x) / 0.7853982) * 0.7853982;
  vec2 uvT = n.y > max(n.x, n.z) ? q.xz : vec2(dot(q.xz, vec2(-sin(fa), cos(fa))), q.y);
  vec2 g = uvT / ${MOSAIC.toFixed(3)};
${stair ? `  // The steps' grid: a joint along each nose and at each riser's foot.
  float rows = ${stair === 1 ? N3_RISER.toFixed(1) : '1.0'};
${stair === 1 ? `  g = n.y > 0.5 ? vBw.xz * ${N3_STEP.toFixed(1)} : vec2(n.x > n.z ? vBw.z : vBw.x, vBw.y) * vec2(${N3_STEP.toFixed(1)}, rows * 3.0 / ${LEVEL_HEIGHT.toFixed(3)});`
  : `  vec2 dg = vec2(vBw.x + vBw.z, vBw.x - vBw.z) * 6.0;
  g = n.y > 0.5 ? dg : vec2(nn.x * nn.z > 0.0 ? dg.y : dg.x, vBw.y * rows * ${(2 * DIAGONAL_LENGTH).toFixed(1)} / ${LEVEL_HEIGHT.toFixed(3)});
  // Larger tiles: across the climb alone, a whole one still to each tread.
  vec2 ds = vec2(dFdx(vStep), dFdy(vStep)), dx1 = vec2(dFdx(dg.x), dFdy(dg.x)), dy1 = vec2(dFdx(dg.y), dFdy(dg.y));
  g *= n.y <= 0.5 || abs(ds.x * dx1.y - ds.y * dx1.x) > abs(ds.x * dy1.y - ds.y * dy1.x) ? vec2(0.5, 1.0) : vec2(1.0, 0.5);`}
  if (n.y > 0.5 && (vStep <= 0.0 || vStep >= ${stair === 1 ? '18.0' : (12 * DIAGONAL_LENGTH).toFixed(1)})) g = uvT / ${MOSAIC.toFixed(3)}; // its landing: the floor's own grid
` : ''}  // A white glaze, a shade apart from a tile to the next, the joints a pale hairline: at this size the light makes the
  // matter, not a picture's grain (the user, 22/12: « Le rendu n'est pas encore idéal »).
  vec2 h = hash22(floor(g));
  mGrout = mosaicGrout(g, 0.02);
  vec3 col = ${N3_COL} * (1.0 + (h.x - 0.5) * 0.10);
  col = mix(col, ${N3_JOINT}, mGrout * 0.8);
${teal ? '  col = mix(vec3(0.13, 0.50, 0.54) * (1.0 + (h.x - 0.5) * 0.38), vec3(0.62, 0.86, 0.87), mGrout * 0.8);\n' : ''}  diffuseColor.rgb = col * ${shade.toFixed(2)};
  // The glaze: each tile set a hair off its neighbours' plane, domed at its rim.
  vec2 dome = pow(abs(fract(g) - 0.5) * 2.0, vec2(6.0)) * sign(fract(g) - 0.5);
  float near = 1.0 - smoothstep(0.15, 0.4, max(fwidth(g.x), fwidth(g.y)));
  if (n.y > 0.9) {${teal ? '} else if (false) {' : ''}
    vec4 pl = polishAt(vBw, ((h - 0.5) * 0.16 + dome * 0.3) * near, 3.75, 0.3);
    float gl = 1.0 - mGrout * 0.5;
    diffuseColor.rgb *= 1.0 - pl.a * gl * 0.7; // it goes grey under more
    polish = pl.rgb * vec3(0.79, 0.80, 0.82) * gl * (1.0 + (h.y - 0.5) * 0.35 * near) * ${shade.toFixed(2)};
  } else if (n.y < 0.3) {
    // A wall's glaze: the floor's light at its foot, the sky's at its top, a glint a tile.
    float up = fract(vBw.y / 1.25);
    diffuseColor.rgb *= 1.02;
    polish = vec3(1.0, 0.98, 0.94) * (1.0 - mGrout) * (0.08 * (1.0 - up) * (1.0 - up) + 0.09 * up * up + 0.03 * h.y * h.y * near) * ${shade.toFixed(2)};
  }
${stair ? `  if (n.y < 0.5) diffuseColor.rgb *= 0.6 * (1.0 - 0.45 * smoothstep(0.8, 0.97, fract(g.y / rows))); // the riser, and the nose's shadow over it
  // On the treads (uv.x: up the climb, six units a tread), the steps' edges even where the risers stand edge-on to the
  // view: the shade in each tread's back corner, and a dark joint along each nose.
  else if (vStep > 0.0 && vStep < ${stair === 1 ? '18.0' : (12 * DIAGONAL_LENGTH).toFixed(1)}) {
    float f = fract(vStep / 6.0), fw = fwidth(vStep) / 6.0;
    diffuseColor.rgb *= 1.0 - 0.28 * smoothstep(0.5, 1.0, f) - 0.4 * (1.0 - smoothstep(0.0, 0.05 + fw, f));
  }
` : ''}}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.28, 0.8, mGrout);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += polish;');
  };
  return m;
}

/** A generated picture of the validated look (public/textures/bains-a2-*.webp), repeating. */
const photos = new Map<string, Texture>();
function photoTex(name: string): Texture {
  const t = photos.get(name) ?? paintedTex(`a2-${name}`);
  photos.set(name, t);
  return t;
}

/** The decor mirrored in levels 2 and 3's floors (mirror()), and the map's size it spans. */
const mirrors: Record<2 | 3, { value: Texture }> = { 2: { value: new DataTexture(new Uint8Array(4), 1, 1) }, 3: { value: new DataTexture(new Uint8Array(4), 1, 1) } };
const mirrorSpan = { value: new Vector2(1, 1) };
const polished = (lv: 2 | 3) => ({ uMirror: mirrors[lv], uSpan: mirrorSpan });

/**
 * The validated look's polish (the user, 22/12, on A2: « le rendu et l'ambiance de cette image […] en termes de matière, de
 * brillance, de lumière »): wide soft reflections of light drawn out toward the eye, and the decor mirrored, both broken
 * from a tile to the next by `tilt`, its own slant. The view never turns (camera.ts, orthographic): what a point of the
 * floor mirrors never changes. `deep`: how strong the mirror is. rgb: the light to add; a: how much of the floor's own colour gives way to it.
 */
const POLISH = `
uniform sampler2D uMirror;
uniform vec2 uSpan;
vec2 hash22(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
vec4 polishAt(vec3 p, vec2 tilt, float floorY, float deep) {
  vec4 mir = vec4(0.0);
  if (abs(p.y - floorY) < 0.08) {
    // Smeared toward the eye, as in a honed floor.
    vec2 at = p.xz + tilt * 0.3;
    for (int i = 0; i < 4; i++) mir += texture2D(uMirror, (at + (float(i) - 1.5) * 0.07) / uSpan, 0.5) * 0.25;
  }
  vec2 q = vec2(p.x - p.z, (p.x + p.z) * 0.2) * 0.7071 + tilt;
  float pool = bn(q * 0.3 + 3.7) * 0.5 + bn(q * vec2(0.9, 0.9) + 11.0) * 0.5;
  pool = smoothstep(0.3, 0.9, pool);
  return vec4(vec3(0.97, 0.98, 1.0) * pool * 0.36 * (1.0 - mir.a * deep) + mir.rgb * deep, mir.a * deep);
}`;

/**
 * Level 1's walkable band (photoStone()'s `d` across, `u` along, `o` with its square ends): turquoise tesserae flush with
 * the floor, no light of its own (the user, 22/12: « une bordure marchable décorative pour le niveau N1, qui pourrait être
 * plus mosaïque turquoise », then « OK pour A »): mixed greens in the blue band's marble course.
 */
const mosaicBand = () => `  const float T = ${(BAND_W / 4).toFixed(4)}; // eight tesserae across
  vec2 q = vec2(u, d) / T, id = floor(q), f = 0.5 - abs(fract(q) - 0.5);
  float px = w / T;
  vec2 h = hash22(id);
  tilt = (h - 0.5) * 0.5;
  vec3 col = mix(vec3(0.0, 0.33, 0.33), vec3(0.08, 0.68, 0.60), h.x);
  float frame = smoothstep(${BAND_W.toFixed(2)} - w * 0.5, ${BAND_W.toFixed(2)} + w * 0.5, o);
  float joint = (1.0 - smoothstep(0.05, 0.05 + px, min(f.x, f.y))) * (1.0 - smoothstep(0.35, 0.9, px));
  col = mix(col, vec3(0.45, 0.60, 0.58), joint * 0.6);
  vec2 hf = hash22(vec2(floor(u * 0.5 + 0.25), sign(d) * 3.0));
  col = mix(col, vec3(0.64, 0.67, 0.73) * (0.97 + hf.y * 0.05) + (texture2D(uFrame, vec2(u, d) * 0.17 + hf).g - 0.745) * 0.4, frame);
  float rim = max(1.0 - smoothstep(0.008, 0.008 + w, abs(o - ${BAND_W.toFixed(2)})), smoothstep(${(BAND_W + 0.108).toFixed(3)} - w, ${(BAND_W + 0.108).toFixed(3)}, o));
  col = mix(col, vec3(0.42, 0.40, 0.47), rim * 0.75);
  mGrout = max(joint * (1.0 - frame), rim);
`;

/**
 * Level 1's paths (paving(): `edge` how far to its stone's side, whether of the border, its seed; `uv` along and across),
 * after a picture of a flagged walk between two darker borders (the user, 22/12: « Prendre l'idée pour le niveau N1 »,
 * 23/12: « OK pour A »): big pale marble flags between two rows of the turquoise band's tesserae. Flush with the floor, no
 * light of their own.
 */
function pathStone(): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 0.4, metalness: 0, transparent: true, depthWrite: false });
  m.customProgramCacheKey = () => 'bains-path';
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, polished(2), { uStone: { value: photoTex('marbre') } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 edge;\nvarying vec3 vEdge;\nvarying vec2 vAt;\nvarying vec3 vBw;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvBw = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvEdge = edge;\nvAt = uv;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vEdge;\nvarying vec2 vAt;\nvarying vec3 vBw;\nuniform sampler2D uStone;\n${VALUE_NOISE}\n${POLISH}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 col;
  vec2 own = hash22(vec2(vEdge.z * 53.0, 5.0));
  if (vEdge.y > 0.5) {
    vec2 q = vAt / ${(BAND_W / 4).toFixed(4)}, f = 0.5 - abs(fract(q) - 0.5);
    float px = max(fwidth(q.x), fwidth(q.y));
    vec2 h = hash22(floor(q) + floor(vEdge.z * 97.0));
    col = mix(vec3(0.0, 0.33, 0.33), vec3(0.08, 0.68, 0.60), h.x);
    float joint = (1.0 - smoothstep(0.05, 0.05 + px, min(f.x, f.y))) * (1.0 - smoothstep(0.35, 0.9, px));
    col = mix(col, vec3(0.45, 0.60, 0.58), joint * 0.6);
  } else {
    col = vec3(0.50, 0.59, 0.64) * (0.92 + own.y * 0.14) + (texture2D(uStone, vAt * 0.15 + own).g - 0.745) * 0.6;
  }
  float w = fwidth(vEdge.x) + 1e-4;
  float seam = 1.0 - smoothstep(0.018, 0.018 + w, vEdge.x);
  col = mix(col, vec3(0.20, 0.27, 0.32), seam * 0.8);
  vec4 pl = polishAt(vBw, (own - 0.5) * 0.2, 9.0, 0.0);
  diffuseColor.rgb = col + pl.rgb * 0.25 * (1.0 - seam);
}`);
  };
  return m;
}

/**
 * The validated look's level 2: `band` false, the hexagonal flags, each cut from its own place in a picture of polished
 * marble; true, the blue band along the terraces' edges (A2's: blue glazed slabs, a cyan thread down the middle), over
 * the floor, its attribute `edge` the place across it, along it, and how far from its end (tiles).
 */
function photoStone(band: boolean, mosaic = false): MeshStandardMaterial {
  const m = new MeshStandardMaterial({ roughness: 0.3, metalness: 0, transparent: band, depthWrite: !band });
  m.customProgramCacheKey = () => `bains-a2-${band}-${mosaic}`;
  const cyan = new Color(CYAN);
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, polished(2), { uStone: { value: photoTex(band ? 'bleu' : 'marbre') }, uFrame: { value: photoTex('marbre') } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBw;${band ? '\nattribute vec3 edge;\nvarying vec3 vEdge;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\nvBw = (modelMatrix * vec4(transformed, 1.0)).xyz;${band ? '\nvEdge = edge;' : ''}`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBw;${band ? '\nvarying vec3 vEdge;' : ''}\nuniform sampler2D uStone${band ? ', uFrame' : ''};\n${VALUE_NOISE}\n${POLISH}`)
      .replace('void main() {', 'void main() {\n  float mGrout = 0.0;\n  vec3 polish = vec3(0.0);')
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec2 tilt;
${band ? `  float d = vEdge.x, u = vEdge.y, w = fwidth(d) + 1e-4;
  // Its end square by a resource: the course turns round it, the thread stops short.
  float o = max(abs(d), ${BAND_W.toFixed(2)} - vEdge.z);
  diffuseColor.a = 1.0 - smoothstep(${(BAND_W + 0.12).toFixed(2)}, ${(BAND_W + 0.12).toFixed(2)} + w, o);
  if (diffuseColor.a < 0.01) discard;
${mosaic ? mosaicBand() : `  // Which way it is across, on the map: the light comes over one rim. Cut in slabs a tile long.
  vec2 gx = vec2(dFdx(vBw.x), dFdy(vBw.x)), gz = vec2(dFdx(vBw.z), dFdy(vBw.z)), gd = vec2(dFdx(d), dFdy(d));
  vec2 way = vec2(gd.x * gz.y - gd.y * gz.x, gx.x * gd.y - gx.y * gd.x) * sign(gx.x * gz.y - gx.y * gz.x);
  vec2 h = hash22(vec2(floor(u), 3.0));
  tilt = (h - 0.5) * 0.4;
  vec3 col = texture2D(uStone, vec2(u, d) * 0.22 + h).rgb * (0.94 + h.x * 0.12);
  col *= 1.0 - 0.45 * (1.0 - smoothstep(0.012, 0.012 + w, 0.5 - abs(fract(u) - 0.5))); // dark between two slabs
  // Let into the paving (the user, 22/12: the band « incrustée » in the flags): a course of the flags' marble frames it,
  // a thin joint either side of the course, and the blue lies a hair lower, in the shade of the rim the light comes over.
  float frame = smoothstep(${BAND_W.toFixed(2)} - w * 0.5, ${BAND_W.toFixed(2)} + w * 0.5, o);
  float over = smoothstep(0.1, 0.6, dot(way / max(length(way), 1e-9) * sign(d), vec2(-0.6, -0.8)));
  col *= 1.0 - 0.5 * over * (1.0 - smoothstep(0.0, 0.05, ${BAND_W.toFixed(2)} - abs(d)));
  float v = u * 0.5 + 0.25;
  vec2 hf = hash22(vec2(floor(v), sign(d) * 3.0));
  vec3 course = vec3(0.64, 0.67, 0.73) * (0.97 + hf.y * 0.05) + (texture2D(uFrame, vec2(u, d) * 0.17 + hf).g - 0.745) * 0.4;
  col = mix(col, course, frame);
  float rim = max(1.0 - smoothstep(0.008, 0.008 + w, abs(o - ${BAND_W.toFixed(2)})), smoothstep(${(BAND_W + 0.108).toFixed(3)} - w, ${(BAND_W + 0.108).toFixed(3)}, o));
  rim = max(rim, frame * (1.0 - smoothstep(0.004, 0.004 + w * 0.5, 0.5 - abs(fract(v) - 0.5))));
  col = mix(col, vec3(0.42, 0.40, 0.47), rim * 0.75);
  mGrout = rim;
  // The thread, set in the slab: a pale core, its light on the glaze either side.
  float core = 1.0 - smoothstep(0.022, 0.022 + w, max(abs(d), 0.27 - vEdge.z));
  float halo = exp(-max(abs(d), 0.27 - vEdge.z) * 16.0);
  col = mix(col, vec3(0.0), core);
  polish += vec3(${cyan.r.toFixed(3)}, ${cyan.g.toFixed(3)}, ${cyan.b.toFixed(3)}) * (core * 1.7 + halo * 0.32 * (1.0 - rim));
`}` : `  vec2 g = vBw.xz * ${HEX.toFixed(2)};
  const vec2 hr = vec2(1.0, 1.7320508);
  vec2 ha = mod(g, hr) - hr * 0.5, hb = mod(g - hr * 0.5, hr) - hr * 0.5;
  vec2 gv = dot(ha, ha) < dot(hb, hb) ? ha : hb;
  vec2 cell = floor((g - gv) * 2.0 + 0.5);
  vec2 av = abs(gv);
  bool flank = av.x > dot(av, vec2(0.5, 0.8660254));
  float e = 0.5 - max(dot(av, vec2(0.5, 0.8660254)), av.x);
  float aa = max(fwidth(g.x), fwidth(g.y));
  vec2 h = hash22(cell);
  tilt = (h - 0.5) * 0.3;
  // Cut from the slab at its own place, turned its own way. A2's marble: a cold, light white, nearly plain; a few long
  // pale veins, on one flag in two.
  float a = hash22(cell + 7.0).x * 6.2831853;
  mat2 rot = mat2(cos(a), -sin(a), sin(a), cos(a));
  float vein = textureGrad(uStone, rot * gv * 0.17 + h, rot * dFdx(g) * 0.1, rot * dFdy(g) * 0.1).g - 0.745;
  vec3 col = vec3(0.64, 0.67, 0.73) * (0.98 + h.y * 0.04) + vein * vec3(1.0, 0.97, 0.9) * 0.65 * smoothstep(0.45, 0.8, h.x);
  // The joint: a thin cut, warm grey, its lip lit on the light's side.
  const float gw = 0.014;
  mGrout = 1.0 - smoothstep(gw - aa * 0.6, gw + aa * 0.6, e);
  vec2 toEdge = flank ? vec2(sign(gv.x), 0.0) : vec2(0.5 * sign(gv.x), 0.8660254 * sign(gv.y));
  float bev = (1.0 - smoothstep(gw, gw * 3.0 + aa, e)) * (1.0 - mGrout);
  col *= 1.0 + bev * dot(toEdge, vec2(-0.6, -0.8)) * 0.1;
  col = mix(col, vec3(0.40, 0.41, 0.47), mGrout * 0.75 * (1.0 - smoothstep(0.1, 0.3, aa) * 0.6));
`}  float gl = 1.0 - mGrout;
  vec4 pl = polishAt(vBw, tilt, 2.5, ${band ? 'mix(0.25, 0.55, frame)' : '0.55'});
  polish += pl.rgb * gl * ${band ? 'mix(0.75, 1.0, frame)' : '1.0'};
  diffuseColor.rgb = col * (1.0 - pl.a * gl);
}`)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.3, 0.85, mGrout);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += polish;');
  };
  return m;
}
/**
 * The map as this room draws it: the tiles a statue blocks are its floor like the ones round them, so the parapets and the
 * blue band keep their way beside it.
 */
export function openUnderStatues(map: GameMap): GameMap {
  const statues = (map.decor ?? []).filter((d) => d.kind === 'creature' || d.kind === 'druid');
  if (!statues.length || !map.chasm || !map.block) return map;
  const [chasm, block] = [map.chasm.slice(), map.block.slice()];
  for (const { kind, at: [x, z], dir } of statues) for (const k of kind === 'druid' ? [0] : [-0.5, 0.5]) {
    const [i, j] = dir === 'E' || dir === 'W' ? [Math.floor(x + k), Math.floor(z)] : [Math.floor(x), Math.floor(z + k)];
    if (block[j * map.width + i]) chasm[j * map.width + i] = block[j * map.width + i] = 0;
  }
  return { ...map, chasm, block };
}
/** The scenery that stands on `block` tiles of its own (pieces()). */
const STANDING = new Set<string>(['obelisk', 'bow', 'baths', 'monument', 'fountain']);
/** Level 2's flags to a map tile (across the flats); its blue band's middle from the edge, and half its width (tiles). */
const HEX = 1.385;
const BAND_AT = 1.15;
/** Half a path's width on level 1, its borders with it (tiles). */
const PATH_W = 1.05;
const BAND_W = 0.27;
/** The width of the pale course either side of the blue band, its joints with it. */
const CURB_W = 0.13;
/** Level 3's border: its middle from the edge, and its lines from its middle (tiles). */
const N3_AT = 1.4;
const N3_HALF = 0.45;

/**
 * The niches' glass and their reveals (cliffDress()): the vertex colours their own shade, and over it the light painted
 * per pixel after the cour v4 (the user, 22/12: « l'effet de lueur [doit] être peint de manière beaucoup plus fine et
 * réaliste. Là, ce sont de simples bâtons juxtaposés »): each thread a narrow white core in a halo that widens and fades
 * smoothly, brightest low and dying out upward, a glow along the sill, and that light spilt onto the reveals, dimmer
 * the further from the glass. `nl`: across the niche from its end, up from its sill, depth off the glass, the threads'
 * set; `nw`: the niche's width and height.
 */
function nicheGlass(): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ vertexColors: true });
  m.customProgramCacheKey = () => 'bains-niche';
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 nl;\nattribute vec2 nw;\nvarying vec4 vNl;\nvarying vec2 vNw;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvNl = nl;\nvNw = nw;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vNl;\nvarying vec2 vNw;')
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float x = vNl.x, y = vNl.y, d = vNl.z, W = vNw.x, h = vNw.y;
  int id = int(vNl.w + 0.5);
  // The threads: across the niche (fraction of its width), their top (fraction of its height). Uneven, as the reference.
  vec2 th[4];
  if (id == 0) { th[0] = vec2(0.2, 0.55); th[1] = vec2(0.43, 0.9); th[2] = vec2(0.58, 0.62); th[3] = vec2(0.8, 0.78); }
  else if (id == 1) { th[0] = vec2(0.22, 0.6); th[1] = vec2(0.5, 0.92); th[2] = vec2(0.78, 0.5); th[3] = vec2(-1.0); }
  else { th[0] = vec2(0.3, 0.82); th[1] = vec2(0.66, 0.55); th[2] = vec2(-1.0); th[3] = vec2(-1.0); }
  float core = 0.0, halo = 0.0, wide = 0.0;
  for (int i = 0; i < 4; i++) {
    if (th[i].x < 0.0) continue;
    float dx = x - th[i].x * W;
    float y1 = th[i].y * h;
    // The halo bright low, dying out upward; the core thinner at both ends, so the thread tapers instead of a stick.
    float env = smoothstep(-0.02, 0.05, y) * (1.0 - smoothstep(0.15 * y1, y1, y)) * (1.0 + exp(-y / 0.06));
    float taper = smoothstep(-0.02, 0.06, y) * (1.0 - smoothstep(0.1 * y1, 0.9 * y1, y));
    core += exp(-dx * dx / (0.00012 * (0.4 + taper))) * taper * (1.0 + 1.5 * exp(-y / 0.1));
    halo += (0.7 * exp(-dx * dx / 0.004) + 0.35 * exp(-dx * dx / 0.03)) * env;
    wide += exp(-dx * dx / 0.09) * (1.0 - smoothstep(0.0, 1.3 * y1, y));
  }
  float ends = smoothstep(0.0, 0.15, x) * smoothstep(0.0, 0.15, W - x);
  float sill = (2.2 * exp(-y / 0.012) + 0.3 * exp(-y / 0.12)) * (0.35 + 0.65 * ends);
  float spill = exp(-d / 0.08); // on the reveals, dying out toward the face
  // The sill: a narrow strip of blue lit by the glass, then the stone (the user, 22/12: « trop large et trop pâle »).
  // The glow cyan (the user, 22/12: « il faut que la lueur soit cyan ») on the glass's blue.
  if (y < 0.01 && d > 0.002) diffuseColor.rgb = mix(vec3(0.1, 0.5, 0.8), vec3(0.46, 0.49, 0.7), smoothstep(0.03, 0.13, d));
  diffuseColor.rgb += vec3(0.02, 0.75, 0.95) * (halo + 0.12 * wide) * spill + vec3(0.1, 0.95, 1.1) * sill * exp(-d / 0.035)
    + vec3(0.85, 1.7, 1.7) * core * (1.0 - step(0.002, d));
}`);
  };
  return m;
}

/**
 * The validated look's marks flat on the ground (fiche L9, the user 22/12 after SC2: « Les emplacements de départ sont
 * matérialisés », « des bordures agrémentées de cyan, mais marchables »): no volume, walked and built over.
 * `site`: a base's spot, 6×6 (uv over it): a darker disc on a fine triangular grid, cyan dashes round it (no grey between: the user, 22/12), a ring of
 * cyan arcs inside. `line`: level 3's lines (its attribute `edge` the place across, tiles), a cyan thread at the bottom
 * of a groove in the tiles.
 */
function groundMark(kind: 'site' | 'line'): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ transparent: true, depthWrite: false });
  m.customProgramCacheKey = () => `bains-marque-${kind}`;
  const cyan = new Color(CYAN).multiplyScalar(2.15);
  const C = `vec3(${cyan.r.toFixed(3)}, ${cyan.g.toFixed(3)}, ${cyan.b.toFixed(3)})`;
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float edge;\nvarying vec2 vM;\nvarying float vEdge;\nvarying vec3 vMw;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvM = uv;\nvEdge = edge;\nvMw = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vM;\nvarying float vEdge;\nvarying vec3 vMw;')
      .replace('#include <color_fragment>', `{
  vec4 o = vec4(0.0);
${kind === 'site' ? `  vec2 q = (vM - 0.5) * 6.0;
  float r = length(q), aw = fwidth(r) + 1e-4;
  float a = atan(q.y, q.x) / 6.2831853 + 0.5;
  float disc = 1.0 - smoothstep(2.72 - aw, 2.72, r);
  // The triangular grid, half a tile.
  vec2 t = vec2(q.x + q.y * 0.57735, q.y * 1.1547) * 2.0;
  float gw = fwidth(t.x) + 1e-4;
  vec3 f = abs(fract(vec3(t, t.x - t.y)) - 0.5);
  float grid = (1.0 - smoothstep(0.0, gw * 1.2, 0.5 - max(max(f.x, f.y), f.z))) * (1.0 - smoothstep(2.6, 2.7, r));
  o = vec4(vec3(0.16, 0.17, 0.28), disc * 0.16 + grid * 0.16);
  float dash = step(fract(a * 12.0), 0.62) * (1.0 - smoothstep(0.03, 0.03 + aw, abs(r - 2.84)));
  float arcs = step(0.12, fract(a * 6.0)) * (1.0 - smoothstep(0.05, 0.05 + aw, abs(r - 1.7)));
  float hooks = step(fract(a * 6.0), 0.04) * (1.0 - smoothstep(0.0, aw, abs(r - 1.6) - 0.1));
  float c = max(max(dash, arcs), hooks);
  o = mix(o, vec4(${C}, 1.0), c);` : `  // Sunk in a groove (the user, 22/12: « Ces marques sur le carrelage N3 doivent être dans des renfoncements plus
  // visibles »): its wall toward the light in shade, the far one lit, the cyan at its bottom.
  float s = vEdge, e = abs(s), w = fwidth(s) + 1e-4;
  float lit = step(0.0, s * (dFdy(s) - dFdx(s) * 0.5)); // the side away from the screen's top left
  float lip = 1.0 - smoothstep(0.125, 0.125 + w, e);
  float groove = 1.0 - smoothstep(0.1, 0.1 + w, e);
  vec3 wallC = mix(vec3(0.72, 0.80, 0.84), vec3(0.16, 0.13, 0.10), lit);
  o = vec4(0.93, 0.98, 1.0, lip * 0.8);
  o = mix(o, vec4(mix(vec3(0.24), wallC, smoothstep(0.05, 0.05 + w, e)), 1.0), groove);
  o = mix(o, vec4(${C}, 1.0), 1.0 - smoothstep(0.025, 0.025 + w, e));`}
  diffuseColor = o;
}`);
  };
  return m;
}

/**
 * The corridor behind each arch (the user, 22/12: « donner un vrai effet de perspective et de profondeur au couloir
 * sombre »): its back a flat cap, the corridor drawn in it as seen through it along the camera's own view (interior
 * mapping): a box the arch's width
 * and height running CORRIDOR deep, its floor and walls in the mosaic, lit from the opening and dark toward its end.
 * Its attribute `arch`: the point across from the arch's middle and up from its foot, the arch's half-width and height.
 */
const CORRIDOR = 3.0;
function corridor(): MeshBasicMaterial {
  const m = new MeshBasicMaterial();
  m.customProgramCacheKey = () => 'bains-couloir';
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 arch;\nvarying vec3 vBw;\nvarying vec2 vArch;\nvarying vec2 vSize;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvBw = (modelMatrix * vec4(transformed, 1.0)).xyz;\nvArch = arch.xy;\nvSize = arch.zw;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBw;\nvarying vec2 vArch;\nvarying vec2 vSize;\n${MOSAIC_GLSL}`)
      .replace('#include <color_fragment>', `{
  // The cap's frame: T along it (the way its uv x grows), up, and I into the cliff, away from the eye.
  vec3 dp1 = dFdx(vBw), dp2 = dFdy(vBw);
  vec2 du1 = dFdx(vArch), du2 = dFdy(vArch);
  vec3 T = dp1 * du2.y - dp2 * du1.y;
  T = normalize(T * sign(du1.x * du2.y - du2.x * du1.y) + 1e-6);
  vec3 V = isOrthographic ? -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]) : normalize(vBw - cameraPosition);
  vec3 I = normalize(cross(T, vec3(0.0, 1.0, 0.0)));
  if (dot(I, V) < 0.0) I = -I;
  // Along the game's own view (the user, 22/12: a central perspective « n'est pas cohérente avec la perspective
  // générale du jeu en 3D isométrique »): the corridor drawn as the camera would see a real one, its lines parallel.
  float W = vSize.x + 0.04, Hc = vSize.y;
  // (clamped: the cap's thin sides carry the extrusion's own uv, off the arch)
  vec3 p = vec3(clamp(vArch, vec2(-W, 0.0), vec2(W, Hc)), 0.0);
  vec3 d = vec3(dot(V, T), V.y, max(dot(V, I), 1e-3));
  float tx = d.x > 0.0 ? (W - p.x) / d.x : d.x < 0.0 ? (-W - p.x) / d.x : 1e9;
  float ty = d.y < 0.0 ? -p.y / d.y : d.y > 0.0 ? (Hc - p.y) / d.y : 1e9;
  float tz = ${CORRIDOR.toFixed(1)} / d.z;
  float t = max(min(min(tx, ty), tz), 0.0);
  vec3 hit = p + d * t;
  // The surface hit and its tiles: the floor (across, deep), a side wall (deep, up), the end (across, up).
  vec2 uvT = t == ty ? hit.xz : t == tx ? vec2(hit.z, hit.y / ${HS.toFixed(4)}) : vec2(hit.x, hit.y / ${HS.toFixed(4)});
  vec2 g = uvT / ${MOSAIC.toFixed(3)};
  vec3 col = mix(mosaicTile(g, floor(g)), MOSAIC_JOINT, mosaicGrout(g, 0.06));
  // The light: from the opening, falling off deep in; the walls dimmer up toward the vault, the floor brightest by the
  // opening, the ceiling dark; the end lost in the dark.
  float fall = exp(-hit.z * 1.3);
  float k = t == ty ? (d.y < 0.0 ? 0.62 : 0.05) : t == tx ? 0.42 * (1.0 - 0.6 * hit.y / Hc) : 0.1;
  // A transverse arch every 0.8 deep, its pilasters shading the walls and vault and a line across the floor.
  float bz = abs(fract(hit.z / 0.8 + 0.5) - 0.5) * 0.8;
  float bw = fwidth(hit.z) + 1e-4;
  k *= 1.0 - (1.0 - smoothstep(0.05, 0.05 + bw, bz)) * (t == ty && d.y < 0.0 ? 0.3 : 0.55);
  diffuseColor.rgb = col * (k * fall + 0.012);
  // The basin's water running in, SUNK over the arch's foot (the user, 22/12: « l'eau doit entrer dans les couloirs »):
  // its surface where the view meets it first, the floor and walls beyond it seen through, dimmer deep in.
  if (d.y < 0.0 && p.y > ${SUNK.toFixed(2)}) {
    float tw = (${SUNK.toFixed(2)} - p.y) / d.y;
    if (tw < t) {
      vec3 hw = p + d * tw;
      vec3 wc = vec3(0.25, 0.62, 0.66) * (0.62 * exp(-hw.z * 1.1) + 0.03);
      diffuseColor.rgb = mix(diffuseColor.rgb, wc, 0.82);
    }
  }
}`);
  };
  return m;
}

/** A smooth value noise, `bn(p)` in 0..1. */
const VALUE_NOISE = `float bh(vec2 i) { return fract(sin(dot(i, vec2(12.9898, 78.233))) * 43758.5453); }
float bn(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(bh(i), bh(i + vec2(1, 0)), f.x), mix(bh(i + vec2(0, 1)), bh(i + vec2(1, 1)), f.x), f.y);
}
float bv(vec2 p) { // three octaves: the veins' flowing lines
  return (bn(p) * 0.57 + bn(p * 2.03 + 17.0) * 0.29 + bn(p * 4.1 + 51.0) * 0.14);
}
float bf(vec2 p) {
  float s = 0.0, a = 0.5;
  for (int i = 0; i < 5; i++) { s += a * bn(p); p = p * 2.03 + 17.0; a *= 0.5; }
  return s / 0.97;
}`;

/** A picture of the pool rooms' textures (public/textures/bains-*.webp), repeating. */
function paintedTex(name: string): Texture {
  const t = new TextureLoader().load(`${import.meta.env.BASE_URL}textures/bains-${name}.webp`);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/**
 * The stone: the textures painted after the mockup (marble blocks on upright faces, `level` on
 * level ones), projected from the three axes in the decor's own units, each `span` tiles across.
 */
function painted(m: MeshStandardMaterial, level: Texture, upright: Texture, span: [number, number], key: string,
  o: { contrast?: number; gloss?: boolean; rough?: Texture; sheen?: number; riser?: number; veins?: number; cold?: boolean } = {}): MeshStandardMaterial {
  m.customProgramCacheKey = () => `bains-${key}-${!!o.cold}`;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uLevel = { value: level };
    sh.uniforms.uUpright = { value: upright };
    if (o.rough) sh.uniforms.uRough = { value: o.rough };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vBw;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvBw = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vBw;\nuniform sampler2D uLevel;\nuniform sampler2D uUpright;\nuniform sampler2D uRough;\nconst vec3 COLD = vec3(0.76, 0.785, 0.85);\n${o.veins && !o.gloss ? VALUE_NOISE : ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec3 q = vec3(vBw.x, vBw.y / ${HS.toFixed(4)}, vBw.z);
  vec3 nn = normalize(cross(dFdx(vBw), dFdy(vBw)));
  vec3 n = abs(nn);
  bool lv = n.y > max(n.x, n.z);
  // Upright: along the face, its way snapped to the nearest eighth (smallTiles(): no specks on a face in biais).
  float fa = round(atan(nn.z, nn.x) / 0.7853982) * 0.7853982;
  vec2 qa = vec2(dot(q.xz, vec2(-sin(fa), cos(fa))), q.y);
  vec2 uvT = lv ? q.xz / ${span[0].toFixed(3)} : qa / ${span[1].toFixed(3)};
  vec3 t = lv ? texture2D(uLevel, uvT).rgb : texture2D(uUpright, uvT).rgb;
${o.gloss ? `  // A picture (piste B's mosaic): each repeat turned a quarter at random and mirrored, so its few missing
  // tesserae never line up; glossy, its dark joints matt.
  if (lv) {
    vec2 cb = floor(uvT);
    float k = floor(fract(sin(dot(cb, vec2(17.1, 113.7))) * 43758.5453) * 8.0);
    vec2 a = fract(uvT) - 0.5;
    mat2 rot = mod(k, 4.0) < 1.0 ? mat2(1, 0, 0, 1) : mod(k, 4.0) < 2.0 ? mat2(0, 1, -1, 0) : mod(k, 4.0) < 3.0 ? mat2(-1, 0, 0, -1) : mat2(0, -1, 1, 0);
    if (k > 3.5) rot = rot * mat2(-1, 0, 0, 1);
    t = textureGrad(uLevel, rot * a + 0.5, rot * dFdx(uvT), rot * dFdy(uvT)).rgb;
    // The joints, matt: the dark ones of the picture, or where its roughness map (ambientCG's) says rough.
    bGrout = ${o.rough ? 'smoothstep(0.45, 0.8, textureGrad(uRough, rot * a + 0.5, rot * dFdx(uvT), rot * dFdy(uvT)).r)' : '1.0 - smoothstep(0.1, 0.2, dot(t, vec3(0.333)))'};
  }
` : ''}
  const vec3 mean = vec3(0.86, 0.87, 0.94);
  // The veins and joints deepened, in lightness only (per channel, the lavender went violet).
  t += vec3(dot(t - mean, vec3(0.333))) * ${((o.contrast ?? 1) - 1).toFixed(2)};
  diffuseColor.rgb *= t;
${o.cold ? `  // Level 2's flags' cold white on every marble (the user, 22/12: « harmoniser la couleur du marbre utilisé pour les
  // autres éléments de N2 : escaliers, falaises, parapets, etc. »): the picture's light and shade kept, not its lavender.
  diffuseColor.rgb = COLD * (lv ? vec3(1.0) : vec3(1.0, 1.06, 0.99)) * mix(1.0, dot(diffuseColor.rgb, vec3(0.333)) / 0.72, 0.6);
` : ''}${o.riser ? `  if (!lv) diffuseColor.rgb *= ${o.riser.toFixed(2)}; // the risers a shade under the treads, so each step reads
` : ''}${o.veins ? `  // Marble veins drawn over the picture (the user, 22/12: « la texture marbrée n'est pas là », « rendre la texture
  // de marbre plus apparente »): soft grey-lavender drifts and a few marked threads, as the mockup's Carrara.
  {
    vec2 pv = (lv ? q.xz : qa) * 0.8;
    vec2 wv = pv + vec2(bv(pv * 0.7), bv(pv * 0.7 + 5.2)) * 1.1;
    float fv = max(fwidth(wv.x) + fwidth(wv.y), 1e-4);
    float soft = 1.0 - smoothstep(0.0, 0.08 + fv, abs(bv(wv * 0.8) - 0.5));
    float marked = (1.0 - smoothstep(0.0, 0.02 + fv, abs(bv(wv * 0.55 + 3.1) - 0.5))) * smoothstep(0.35, 0.65, bn(pv * 0.5 + 3.0));
    float vein = clamp(soft * 0.35 + marked * 0.9, 0.0, 1.0) * (1.0 - smoothstep(0.15, 0.4, fv));
    diffuseColor.rgb *= mix(vec3(1.0), vec3(0.74, 0.75, 0.85), vein * ${o.veins.toFixed(2)});
  }
` : ''}
}`);
    if (o.gloss) {
      sh.fragmentShader = sh.fragmentShader
        .replace('void main() {', `${VALUE_NOISE}\nvoid main() {\n  float bGrout = -1.0;`)
        .replace('#include <roughnessmap_fragment>',
          '#include <roughnessmap_fragment>\nif (bGrout >= 0.0) roughnessFactor = mix(0.16, 0.85, bGrout);')
        // The polish: the sun's and the sky's reflections raised on the tiles, not in the joints.
        .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nif (bGrout >= 0.0) { float sh = mix(4.5, 1.0, bGrout); reflectedLight.directSpecular *= sh; reflectedLight.indirectSpecular *= sh; }')
        // The sky in the polish: soft pale patches reflected in the tiles, sliding as the view moves.
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
if (bGrout >= 0.0) {
  vec3 r = reflect(normalize(vBw - cameraPosition), vec3(0.0, 1.0, 0.0));
  vec2 sky = vBw.xz * 0.09 + r.xz / max(r.y, 0.2) * 1.4;
  float sheen = smoothstep(0.52, 0.68, bn(sky) * 0.7 + bn(sky * 2.3) * 0.3);
  // and a broad gradient of shine across the floor, the polish seen from afar
  float broad = smoothstep(0.25, 0.85, bn(vBw.xz * 0.03 + r.xz / max(r.y, 0.2) * 0.35 + 7.0));
  totalEmissiveRadiance += vec3(0.9, 0.95, 1.0) * (sheen * 0.42 + broad * 0.22) * ${(o.sheen ?? 1).toFixed(2)} * (1.0 - bGrout);
}`);
    }
  };
  return m;
}

/** The water's clock, shared by every pool's shader (seconds). */
const waterTime = { value: 0 };

/**
 * The mockup's water, drawn in the shader (no picture: it repeated, and its streaks were not the mockup's): a pale
 * turquoise, the light's net over the pool's floor (two cellular nets drifting against each other, their edges thin
 * and soft, about a tile across), a slow mottling, and the white glints of the surface. Unlit; in world tiles.
 */
/**
 * Less glare round the central monument, on the map's axis, fading out to the rest (the user, 22/12: « Diminuer le halo en
 * général sur cette partie, qui est éblouissant », then « Réduction 1 »): the threads `m` as sharp, one point in three alone
 * still over the bloom's threshold (main.ts: 1.6).
 */
function calm(m: Material): void {
  const [compile, key] = [m.onBeforeCompile.bind(m), m.customProgramCacheKey.bind(m)()];
  m.customProgramCacheKey = () => `${key}|calme`;
  m.onBeforeCompile = (sh, renderer) => {
    compile(sh, renderer);
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCalm;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvCalm = (modelMatrix * vec4(transformed, 1.0)).xz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vCalm;')
      .replace('#include <opaque_fragment>', `#include <opaque_fragment>
{ float near = 1.0 - smoothstep(9.0, 12.0, distance(vCalm, vec2(59.0, 53.0))); if (mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 3.0) > 0.5) gl_FragColor.rgb *= 1.0 - 0.1 * near; }`);
  };
}

/**
 * The open water round the map runs on past its edges and fades out, nothing else added (the user, 28/12: « commencer simplement par étendre la zone d'eau qui entoure la carte, sans
 * ajouter d'éléments particuliers »). How far it reaches, and where it starts to fade, in tiles off the edge.
 */
// Past any view of it, the whole map on screen included: its end in the haze drew the map's limit (the user, 28/12: « la limite de carte est encore perceptible »).
const [ABORDS_REACH, ABORDS_FADE] = [240, 200];

/**
 * The fog of war carried on off the map's edges, display only: the map's own in its middle and `OUT_FOG` tiles more
 * each way, where what sees lights its disc as on the map; its last ring is never lit, and is all there is beyond it.
 * Before, the last tile's fog ran straight out to sea, a lit strip as far as the water goes (the user, 28/12: « pas
 * besoin d'une règle particulière, les bords doivent apparaître comme le reste de la carte en dehors du brouillard »).
 */
const OUT_FOG = 20;
const outFog = { value: null as DataTexture | null };

/** Past the map's edge a fogged material thins out into the sky's colour, where the others go dark. Its own program (`key`). */
function thinOut(m: Material, key: string): void {
  const fogged = m.onBeforeCompile;
  m.onBeforeCompile = (sh, r) => {
    fogged.call(m, sh, r);
    sh.fragmentShader = sh.fragmentShader.replace(EDGE_FADE, `{
  // Nearly as far off either edge at a corner as along a side, its corner rounded (a circle ran short there, under
  // 12 tiles; the farther of the two alone drew a point).
  vec2 off = abs(vFogUv - clamp(vFogUv, 0.0, 1.0)) * mapSize / ${ABORDS_REACH.toFixed(1)};
  gl_FragColor.a *= 1.0 - smoothstep(${(ABORDS_FADE / ABORDS_REACH).toFixed(3)}, 1.0, pow(pow(off.x, 8.0) + pow(off.y, 8.0), 0.125));
}`)
      .replace(FOG_AT, `texture2D(outFog, (vFogUv * mapSize + ${OUT_FOG}.0) / (mapSize + ${2 * OUT_FOG}.0)).r`)
      .replace('uniform sampler2D fogMap;', 'uniform sampler2D fogMap, outFog;');
    sh.uniforms.outFog = outFog;
  };
  m.customProgramCacheKey = () => key;
}

function waterShader(m: MeshBasicMaterial): MeshBasicMaterial {
  // Its own program: wrapped by the fog (terrain.ts), every basic material's hook reads alike, and three would share one.
  m.customProgramCacheKey = () => 'bains-eau';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = waterTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vWw;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvWw = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vWw;
uniform float uTime;
vec2 wh22(vec2 p) { p = vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3))); return fract(sin(p) * 43758.5453); }
float wnet(vec2 p, float t) {
  vec2 i = floor(p), f = fract(p);
  float d1 = 9.0, d2 = 9.0;
  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
    vec2 o = vec2(float(x), float(y));
    vec2 h = wh22(i + o);
    float d = length(o + 0.5 + 0.4 * sin(t + 6.2831 * h) - f);
    if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
  }
  return d2 - d1;
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  vec2 p = vWw.xz;
  float t = uTime * 0.6;
  vec2 c1 = p * 0.8 + vec2(0.0, t * 0.05), c2 = p * 1.1 + vec2(t * 0.04, 0.3);
  float w1 = max(fwidth(c1).x, 1e-4), w2 = max(fwidth(c2).x, 1e-4);
  float n1 = 1.0 - smoothstep(0.0, 0.05 + w1 * 1.5, wnet(c1, t));
  float n2 = 1.0 - smoothstep(0.0, 0.04 + w2 * 1.5, wnet(c2, t * 1.3));
  float net = clamp(n1 * 0.75 + n2 * 0.45, 0.0, 1.0) * smoothstep(3.0, 7.0, 1.0 / w1); // tiny on screen: only the tone
  float mott = wnet(p * 0.18, 0.0);
  vec3 base = vec3(0.25, 0.62, 0.66) * (0.93 + 0.14 * mott);
  diffuseColor.rgb = mix(base, vec3(0.62, 0.86, 0.86), net * 0.32);
}`);
  };
  return m;
}

/**
 * The mockup's falling water: turquoise, in ropes (strands across the sheet, bright crests and darker gaps, broken and
 * scrolled down), paler at the lip where it rolls over, white where it churns at the foot. Unlit; in world tiles, so
 * the big fall and the cascade's steps share it.
 */
function fallShader(m: MeshBasicMaterial, foot: number): MeshBasicMaterial {
  m.customProgramCacheKey = () => 'bains-chute';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = waterTime;
    sh.uniforms.uFoot = { value: foot };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFw;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvFw = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
varying vec3 vFw;
uniform float uTime;
uniform float uFoot;
float fh(float x) { return fract(sin(x * 127.1) * 43758.5453); }
float fn(float x) { float i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(fh(i), fh(i + 1.0), f); }
float fn2(vec2 p) {
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  float a = fh(i.x + i.y * 57.0), b = fh(i.x + 1.0 + i.y * 57.0), c = fh(i.x + (i.y + 1.0) * 57.0), d = fh(i.x + 1.0 + (i.y + 1.0) * 57.0);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
{
  float u = vFw.x + vFw.z;              // across the sheet, whichever way it faces
  float y = vFw.y;
  float t = uTime;
  float wob = (fn2(vec2(u * 1.3, y * 0.22 + t * 0.6)) - 0.5) * 0.35;
  // Big ropes about half a tile wide, rounded (bright in the middle, darker in the folds between), and in each the
  // fine strands, crinkled across by the water's grain, broken along their fall.
  float big = fract((u + wob) * 1.9 + fn(u * 0.7) * 1.5);
  float bulge = sin(big * 3.1416);
  float fine = fn((u + wob) * 5.5) * 0.65 + fn((u + wob) * 13.0 + 3.0) * 0.35;
  float crinkle = fn2(vec2(u * 14.0, y * 16.0 + t * 12.0));
  float run = fn2(vec2(u * 5.0, y * 0.5 + t * 2.2));
  float crest = smoothstep(0.5, 0.8, fine) * (0.35 + 0.65 * run) * (0.6 + 0.6 * crinkle) * (0.5 + 0.5 * bulge);
  vec3 col = vec3(0.3, 0.63, 0.67) * (0.8 + 0.25 * bulge + 0.08 * (crinkle - 0.5));
  col = mix(col, vec3(0.9, 0.97, 0.98), crest * 0.85);
  float churn = smoothstep(uFoot + 2.6, uFoot, y) * (0.6 + 0.4 * fn2(vec2(u * 4.0, y * 4.0 - t * 3.0)));
  diffuseColor.rgb = mix(col, vec3(0.93, 0.98, 0.99), churn);
}`);
  };
  return m;
}

/** Falling water: long pale streaks, scrolled down (the waterfall), or white churn (its foot). */
function streakTexture(foam: boolean): CanvasTexture {
  const [w, h] = [128, 256];
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const g = c.getContext('2d')!;
  let r = foam ? 11 : 5;
  const rand = () => (r = (r * 16807) % 2147483647) / 2147483647;
  g.fillStyle = foam ? 'rgba(255,255,255,0.0)' : 'rgba(178,228,226,0.82)';
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < (foam ? 260 : 90); i++) {
    const x = rand() * w;
    const y = rand() * h;
    g.fillStyle = `rgba(255,255,255,${foam ? 0.25 + rand() * 0.5 : 0.18 + rand() * 0.4})`;
    if (foam) {
      g.beginPath();
      g.arc(x, y, 1 + rand() * 3.5, 0, Math.PI * 2);
      g.fill();
    } else g.fillRect(x, y, 1 + rand() * 2.5, 30 + rand() * 90);
  }
  const t = new KeptTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A picture from public/textures, the drawn `standIn` shown until it loads (and kept if it is missing). */
function picture(name: string, standIn: CanvasTexture): Texture {
  const t: Texture = standIn;
  new TextureLoader().load(`${import.meta.env.BASE_URL}textures/${name}.webp`, (img) => {
    t.image = img.image;
    t.needsUpdate = true;
  });
  return t;
}

/** A polygon (x, z) shrunk by `d` on every side, or null when it would vanish (each edge moved in, corners re-met). */
export function inset(points: [number, number][], d: number): [number, number][] | null {
  const n = points.length;
  let area = 0;
  for (let i = 0; i < n; i++) area += points[i][0] * points[(i + 1) % n][1] - points[(i + 1) % n][0] * points[i][1];
  const side = area > 0 ? 1 : -1;
  const lines = points.map((a, i) => {
    const b = points[(i + 1) % n];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const [nx, nz] = [(-(b[1] - a[1]) / len) * side, ((b[0] - a[0]) / len) * side];
    return { p: [a[0] + nx * d, a[1] + nz * d], v: [b[0] - a[0], b[1] - a[1]] };
  });
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const [l0, l1] = [lines[(i + n - 1) % n], lines[i]];
    const den = l0.v[0] * l1.v[1] - l0.v[1] * l1.v[0];
    if (Math.abs(den) < 1e-9) out.push([l1.p[0], l1.p[1]]);
    else {
      const t = ((l1.p[0] - l0.p[0]) * l1.v[1] - (l1.p[1] - l0.p[1]) * l1.v[0]) / den;
      out.push([l0.p[0] + l0.v[0] * t, l0.p[1] + l0.v[1] * t]);
    }
  }
  // Vanished, or turned inside out: its area changed sign or fell near zero.
  let a2 = 0;
  for (let i = 0; i < n; i++) a2 += out[i][0] * out[(i + 1) % n][1] - out[(i + 1) % n][0] * out[i][1];
  return a2 * area > 0 && Math.abs(a2) > Math.abs(area) * 0.05 ? out : null;
}

/** A box whose faces carry the tile at its true size (`perTile` repeats of the picture per world unit). */
function tiledBox(w: number, h: number, d: number, perTile = 1 / (2 * TILE), round = 1): BoxGeometry {
  // Every edge chamfered, as the mockup's stone catches a thin light along each; `round` 2: rounded a little more (the
  // cliffs', the user 22/12: « adoucir légèrement les arêtes »), in two facets: three weighed 5.4 times a chamfer's
  // triangles over the whole map (Codex, 22/12).
  const r = Math.min(round > 1 ? 0.09 : 0.07, Math.min(w, h, d) * (round > 1 ? 0.3 : 0.2));
  const g = r > 0.01 ? new RoundedBoxGeometry(w, h, d, round > 1 ? 2 : 1, r) : new BoxGeometry(w, h, d);
  if (g instanceof RoundedBoxGeometry) return g;
  const uv = g.attributes.uv;
  // Faces in order +x, -x, +y, -y, +z, -z, four corners each: [u span, v span].
  const spans: [number, number][] = [[d, h * HS], [d, h * HS], [w, d], [w, d], [w, h * HS], [w, h * HS]];
  for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) {
    const i = f * 4 + k;
    uv.setXY(i, uv.getX(i) * spans[f][0] * perTile, uv.getY(i) * spans[f][1] * perTile);
  }
  return g;
}

/** A flat ring sector in the xy plane, extruded `depth` along z: a half-arch, a ring, or a groove on one. */
function arc(inner: number, outer: number, from: number, to: number, depth: number): ExtrudeGeometry {
  const s = new Shape();
  const n = Math.max(6, Math.round(((to - from) / Math.PI) * 32));
  for (let i = 0; i <= n; i++) {
    const a = from + ((to - from) * i) / n;
    i ? s.lineTo(Math.cos(a) * outer, Math.sin(a) * outer) : s.moveTo(Math.cos(a) * outer, Math.sin(a) * outer);
  }
  for (let i = n; i >= 0; i--) {
    const a = from + ((to - from) * i) / n;
    s.lineTo(Math.cos(a) * inner, Math.sin(a) * inner);
  }
  // A rounded edge wide enough to catch the light, as the mockup's stone; a thin groove keeps a thin one.
  const b = Math.min(0.14, (outer - inner) * 0.12, depth * 0.2);
  return new ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelThickness: b, bevelSize: b, bevelSegments: 2, steps: 1 });
}

/** One floating or turning piece: bobbing up and down from where it was put, and turning about `spin` if given. */
interface Drifter {
  node: Mesh | Group;
  y: number;
  phase: number;
  bob: number;
  spin?: Vector3;
  speed?: number;
}

/** The unit way square to p→q, on the side of it `d` is of a→b (the same edge, on the grid or as drawn). */
function square(p: Point, q: Point, a: Point, b: Point, d: Point): Point {
  const [ex, ey] = [q[0] - p[0], q[1] - p[1]];
  const k = Math.sign((b[0] - a[0]) * d[1] - (b[1] - a[1]) * d[0]) / Math.hypot(ex, ey);
  return [-ey * k, ex * k];
}

export class PoolRooms {
  readonly root = new Group();
  /** The sun's shadow, set once the sun stands: the units' own part of it lies deeper (unit-shade.ts). */
  sunShadow?: LightShadow;
  /** Static pieces, merged by material at the end: [geometry already placed, material]. */
  private readonly parts = new Map<Material, BufferGeometry[]>();
  private readonly drifters: Drifter[] = [];
  private readonly scrolled: [Texture, number, number][] = [];
  private readonly stone: MeshStandardMaterial;
  /** A map's own ground: the blocks on its walls, hexagonal flags on its tops. */
  private readonly hex: MeshStandardMaterial;
  /** The stairs' treads and risers: plain polished marble, apart from the floors round them. */
  private readonly steps: MeshStandardMaterial;
  /** A thin grey shadow along each step's nose, so the white steps read (the user, 21/12: « Oui, ombre grise »). */
  private readonly nose = new MeshStandardMaterial({ color: 0xa9abbb, roughness: 0.6, metalness: 0 });
  private readonly smooth: MeshStandardMaterial;
  /** A map's cliff faces: the mockup's marble blocks, their veins drawn out (the user, 22/12). */
  private readonly cliff: MeshStandardMaterial;
  /** Building A's marble, near level 3's cream tiles (the user, 22/12: « plus proche de la couleur crème du carrelage »). */
  private readonly marble: MeshStandardMaterial;
  /** The niches' glass: deep blue at the top, lit pale from below (vertex colours), as the v4 courtyard's. */
  private readonly glass = nicheGlass();
  /** The validated look's stairs up to level 3 (smallTiles() on the steps' grid), straight and in biais. */
  private readonly n3Stairs = smallTiles(1);
  private readonly n3Diagonal = smallTiles(2);
  /** The validated look's marks on the ground (groundMark()). */
  /** The heads of the stairs in biais: their landings' front line, and whether an edge's middle lies under one. */
  private readonly heads: Head[] = [];
  /** Where a stair's marble meets the floor it climbs to: a pale course, as the blue band's (groundMarks()). */
  private readonly curbs: Curb[] = [];
  /** Where the tiles' corners on a cliff or a bank are drawn (straighten()), by their place on the grid, and back. */
  private moved = new Map<number, Point>();
  private readonly grid = new Map<string, Point>();
  private corner(p: Point): Point {
    return this.moved.get(p[1] * 1000 + p[0]) ?? p;
  }
  private readonly marks = { site: groundMark('site'), line: groundMark('line'), border: photoStone(true), mosaic: photoStone(true, true), path: pathStone() };
  /** The resources let into the broken floor (bains-holes.ts), their slabs' sides and the rock under. */
  private readonly holes: Hole[] = [];
  /** The broken slabs round the wells, tops and sides, and those wells, for a paving laid on them (render/paving.ts). */
  readonly shards: number[] = [];
  readonly wells: Point[] = [];
  private readonly shard = new MeshStandardMaterial({ color: 0xc4c8d2, roughness: 0.8, side: DoubleSide });
  private readonly shardTeal = new MeshStandardMaterial({ color: 0x5fa3b0, roughness: 0.8, side: DoubleSide });
  private readonly rock = new MeshStandardMaterial({ vertexColors: true, roughness: 0.95, flatShading: true, side: DoubleSide });
  /** Has the resource at this point its own broken floor (no stain drawn under it, render/deposits.ts)? */
  holed(x: number, z: number): boolean {
    return this.holes.some((h) => Math.hypot(h.x - x, h.z - z) < 1);
  }
  /** Each water tile's height (ground()). */
  private waters = new Float32Array(0);
  /** The obelisk's marble, plain, no joints. */
  private readonly plain: MeshStandardMaterial;
  /** The monument's glass disc and its pool's bed. */
  private readonly lens = new MeshStandardMaterial({ color: 0x2f7bff, emissive: 0x1f6cff, emissiveIntensity: 0.7, roughness: 0.12 });
  private readonly bed = new MeshStandardMaterial({ color: 0x35bfc0, roughness: 0.5 });
  /** The alien plants (bains-decor.ts). */
  private readonly leaf = leafMaterial();
  /** The back of a closed arcade on dry ground: its tiles in the recess's shade. */
  private readonly niche = smallTiles(0, 0.55);
  /** The turquoise pavilions' tiles, and the white one's windows (bains-pavilions.ts). */
  private readonly teal = smallTiles(0, 1, true);
  private readonly pale = new MeshStandardMaterial({ color: 0xa9e2e4, roughness: 0.25, side: DoubleSide });
  /** The validated look's corridors seen through the arches (corridor()). */
  private readonly corridor = corridor();
  /** An arcade's back wall, in its shade, and the map's arcades and loggias, whose cliffs and banks make room for them. */
  private readonly recess = new MeshStandardMaterial({ color: 0x6d7596, roughness: 0.9 });
  private readonly arcades: Placed[] = [];
  private readonly loggias: Placed[] = [];
  /** How far short of each of its cliff's corners an arcade stops, where its wall turns with the parapet (cornices()). */
  private readonly turned = new Map<string, number>();
  /** Rims, curbs, parapets and lintels: plain marble on top, the blocks' seams on their sides. */
  private readonly trim: MeshStandardMaterial;
  private readonly blue: MeshStandardMaterial;
  private readonly cyan: MeshBasicMaterial;
  /** The cornices along the cliffs' tops (built last, see cornices()), and by each corner of a cliff those that stop there. */
  private readonly cornice: Cornice[] = [];
  private readonly joints = new Map<string, Cornice[]>();
  /** The level parapets along the stairs' landings (a point, its unit normal, its length along): a cornice ending by one stops on its line. */
  private readonly stops: { o: [number, number]; m: [number, number]; len: number; end?: number; joined?: boolean }[] = []; // end: where the parapet was cut short; joined: one block turns the corner past it (railCorner())
  /** The stairs' posts: their middles, their way along the stair. */
  private readonly piers: { at: [number, number]; u: [number, number] }[] = [];
  /**
   * The validated look's level 3 (its arcades, its mosaic): the tiles of the high plateaus, not of a little block of
   * level 3 standing alone on lower ground (the user, 22/12: « des bâtiments dans le style N3 n'ont pas leur place sur
   * une plate-forme de niveau N2 ou inférieur »). Its map's width; empty in the first look.
   */
  private n3 = new Set<number>();
  private n3W = 0;
  /** The small level-3 parts' tiles (the kiosks, as the édicule over the stair). */
  private kiosk = new Set<number>();
  /** Every small part standing over the ground beside it, level 3 or not. */
  private pavilion = new Set<number>();
  private readonly water: MeshBasicMaterial;
  private readonly deep: MeshBasicMaterial;
  private time = 0;
  /** The map placed the scenery (MapFile decor): the pool rooms draw the whole ground, tile by tile, and their pieces
   * where the map says (no vignette in the middle); main.ts then hides the usual terrain. */
  readonly mapped: boolean;
  /** Shallow water over the floor (`overflow`): see-through, walked on. */
  private readonly shallow: MeshBasicMaterial;
  /** The levels' floors, lowest first: turquoise mosaic, white tiles with turquoise bands, hexagonal flags, marble slabs. */
  private readonly floors: MeshStandardMaterial[];
  /** Where piece-builders put what they make, and the move applied after their own (a piece built round 0, 0, 0). */
  private host: Group = this.root;
  private xf: Matrix4 | null = null;
  private readonly x0: number;
  private readonly z0: number;
  private readonly y0: number;

  constructor(private readonly map: GameMap, private readonly fog: (m: Material) => void) {
    map = openUnderStatues(map);
    this.mapped = !!map.decor;
    this.plain = new MeshStandardMaterial({ color: this.mapped ? 0xdfe5e6 : 0xe6e0f2, roughness: 0.55, metalness: 0 });
    this.x0 = this.mapped ? 0 : Math.floor(map.width / 2);
    this.z0 = this.mapped ? 0 : Math.floor(map.height / 2);
    this.y0 = this.mapped ? 0 : heightAt(map, this.x0, this.z0);
    this.stone = marble(new MeshStandardMaterial({ color: STONE, roughness: 0.62, metalness: 0 }), 0.12);
    this.smooth = marble(new MeshStandardMaterial({ color: 0xf2f3f8, roughness: 0.5, metalness: 0 }), 0.16, 0);
    this.hex = marble(new MeshStandardMaterial({ color: STONE, roughness: 0.62, metalness: 0 }), 0.12, 3);
    // The steps in the vignette's polished marble (the user, 21/12: « ces escaliers ne reprennent pas la texture de la maquette »).
    this.steps = this.mapped
      ? painted(new MeshStandardMaterial({ roughness: 0.35 }), paintedTex('uni'), paintedTex('marbre'), [3.0, 4.2], 'marches', { cold: this.mapped, contrast: 3.2, riser: 0.8, veins: 0.45 })
      : marble(new MeshStandardMaterial({ color: 0xe8ebf3, roughness: 0.3, metalness: 0 }), 0.08, 0);
    this.trim = this.mapped
      ? painted(new MeshStandardMaterial({ roughness: 0.4 }), paintedTex('uni'), paintedTex('marbre'), [3.0, 4.2], 'bordures', { cold: this.mapped, contrast: 2.4, veins: 0.45 })
      : marble(new MeshStandardMaterial({ color: 0xf0f1f8, roughness: 0.5, metalness: 0 }), 0.1, 2);
    this.cliff = painted(new MeshStandardMaterial({ roughness: 0.42 }), paintedTex('uni'), paintedTex('marbre'), [3.0, 4.2], 'falaises', { cold: this.mapped, contrast: 3.0, veins: 0.55 });
    this.marble = painted(new MeshStandardMaterial({ roughness: 0.42 }), paintedTex('uni'), paintedTex('marbre'), [3.0, 4.2], 'batiment', { cold: this.mapped, contrast: 3.0, veins: 0.55 });
    // A band of blue glass, lit from within a little: the mockup's is pale and bright, not paint.
    this.blue = new MeshStandardMaterial({ color: BLUE, emissive: 0x3a62d0, emissiveIntensity: 0.25, roughness: 0.25, metalness: 0 });
    // Over the bloom's threshold: the circuits glow, as on the mockup.
    this.cyan = new MeshBasicMaterial({ color: new Color(CYAN).multiplyScalar(2.15), side: DoubleSide });
    // Two layers: the surface, its light's net drawn in the shader (waterShader), a little see-through; under it,
    // darker toward the middle, the depth (four inset sheets, each a shade deeper).
    // In the validated look clearer, the arcades' feet seen under it (the user, 22/12: « on ne les aperçoit pas sous l'eau »).
    this.water = waterShader(new MeshBasicMaterial({ color: WATER, transparent: true, opacity: this.mapped ? 0.72 : 0.94, depthWrite: false }));
    this.deep = new MeshBasicMaterial({ color: DEEP, transparent: true, opacity: 0.012, depthWrite: false });
    this.shallow = waterShader(new MeshBasicMaterial({ color: WATER, transparent: true, opacity: 0.55, depthWrite: false }));
    // A CC0 picture (ambientCG), glossy, its joints matt after its own roughness map; `span` units to a repeat.
    const cc0 = (name: string, span: number) => {
      const t = paintedTex(name);
      return painted(new MeshStandardMaterial({ roughness: 0.3 }), t, t, [span, span], `cc0-${name}`,
        { gloss: true, rough: paintedTex(`${name}-rugosite`), sheen: 0.3 });
    };
    // The floors by level: turquoise mosaic, white tiles (ambientCG 132A reteinted, Tiles020), the A2 picture's flags (the user,
    // 22/12: « J'aimerais bien qu'on approche de ce rendu photographique, y compris pour les carrelages »), cream mosaic.
    this.floors = this.mapped ? [cc0('tiles132a-turquoise', 3), cc0('tiles020', 7), photoStone(false), smallTiles()] : [];
    // Laid flat, the floors lie in one plane with the tops of the cliffs' skins: the floor wins.
    for (const m of this.floors.slice(2)) [m.polygonOffset, m.polygonOffsetUnits] = [true, -16];
    if (this.mapped) calm(this.cyan);
    const cast = castDepth(currentBiome());
    if (cast) {
      signUnitCasts();
      for (const m of [...Object.values(this.marks), ...this.floors, this.steps, this.n3Stairs, this.n3Diagonal]) if (m instanceof MeshStandardMaterial) deepenCast(m, cast, () => this.sunShadow);
    }
    for (const m of [this.stone, this.hex, this.smooth, this.trim, this.steps, this.nose, this.cliff, this.marble, this.glass, this.blue, this.cyan, this.water, this.deep, this.shallow, this.corridor, this.recess, this.n3Stairs, this.n3Diagonal, this.niche, this.teal, this.pale, this.leaf, this.plain, this.lens, this.bed, this.shard, this.shardTeal, this.rock, ...Object.values(this.marks), ...this.floors]) fog(m);
    if (this.mapped) thinOut(this.water, 'bains-eau-abords');
    if (this.mapped) {
      // Marble is laid flat: no worn lip as on the rocks' cliffs, up to a quarter of a tile at random, which left the
      // floor wavy by the stairs' level landings (the user, 22/12: « Le sol doit être plat, j'ai l'impression qu'il gondole »).
      setLip(null);
      this.ground(map);
      this.groundMarks(map);
      this.pieces(map);
    } else {
      this.floor(map);
      this.build();
    }
    // Only these, and a material with a picture of its own (`map`), read `uv`: the others work from the point's place on the map.
    const laid = new Set<Material>([this.n3Stairs, this.n3Diagonal, ...Object.values(this.marks)]);
    const decor = new Object3D();
    for (const [mat, list] of this.parts) {
      const mesh = new Mesh(shortNormals(mergeGeometries(list.map((g) => (g.index ? g.toNonIndexed() : g)).map((g) => {
        for (const k of Object.keys(g.attributes)) if (!['position', 'normal', ...(laid.has(mat) || (mat as MeshBasicMaterial).map ? ['uv'] : []), ...(mat === this.glass ? ['color', 'nl', 'nw'] : []), ...(mat === this.corridor ? ['arch'] : []), ...(mat === this.leaf || mat === this.rock ? ['color'] : []), ...((Object.values(this.marks) as Material[]).includes(mat) ? ['edge'] : [])].includes(k)) g.deleteAttribute(k);
        return g;
      }))), mat);
      mesh.castShadow = mat !== this.water && mat !== this.cyan && mat !== this.deep && mat !== this.glass && mat !== this.corridor;
      if (mat === this.deep) mesh.renderOrder = 1;
      if (mat.userData.under) [mesh.renderOrder, mesh.castShadow] = [-1, false]; // the outer water's bed, drawn before it
      if (mat === this.marks.path) mesh.renderOrder = -1; // under the band it runs up to
      // The lights are not shaded by the contact shadows (render/post.ts): darkened there, they lost their glow.
      if (mat === this.cyan || mat === this.blue || mat === this.glass || mat === this.corridor) mesh.userData.noAo = true;
      mesh.receiveShadow = true;
      decor.add(mesh);
    }
    if (this.mapped) {
      // One mesh a material over the whole map was sent whole each frame, twice with the shadows, whatever the view: 2.3 M
      // triangles on the user's iPhone (25/12: « FPS entre 10 et 20 »). In squares, only those seen are. Phones and tablets alone: on a computer the draws
      // it adds cost the script 0.6 to 0.85 ms a frame. (12 tiles, not 24: twice the cost, hardly more gained.)
      if (SMALL) chunkStatic(decor, SQUARE, 1000, true);
      this.mirror(map, decor.children as Mesh[]);
    }
    this.root.add(...decor.children);
    this.parts.clear(); // merged: the sources only held memory (Codex, 22/12)
    this.root.position.set(this.x0, this.y0, this.z0);
    if (!this.mapped) this.root.scale.y = HS; // the vignette's heights are the mockup's; a map's, the game's
  }

  /**
   * The decor mirrored in levels 2 and 3's floors, drawn once, at the first frame: with a view that never turns, each
   * point of a floor always mirrors the same bit of decor, so a floor's mirror is a picture laid over the map (each
   * vertex slid along the mirrored ray down to the floor). Plain colours: it is seen blurred, and out of the fog of war.
   */
  private mirror(map: GameMap, decor: Mesh[]): void {
    mirrorSpan.value.set(map.width, map.height);
    const tone = (m: Material): [number, number] | null => m === this.cyan ? [0x9ff6ff, 1.6] : m === this.blue ? [0x3f74e0, 1] : m === this.glass ? [0x3aa0ff, 1.1]
      : m === this.corridor ? [0x4a4038, 1] : m === this.floors[3] || m === this.n3Stairs || m === this.n3Diagonal || m === this.niche ? [0xdbe3ea, 1]
        : [this.cliff, this.marble, this.trim, this.steps, this.smooth, this.stone].includes(m as MeshStandardMaterial) ? [0xd9d8e6, 1] : null;
    const scene = new Scene();
    const y = { value: 0 };
    for (const mat of this.parts.keys()) {
      const t = tone(mat);
      if (!t) continue;
      const plain = new ShaderMaterial({
        side: DoubleSide,
        uniforms: { uY: y, uC: { value: new Color(t[0]).multiplyScalar(t[1]) }, uLit: { value: t[1] !== 1 ? 1 : 0 } },
        vertexShader: `uniform float uY; varying float vD; varying vec3 vN;
          void main() { vD = position.y - uY; vN = normal; vec2 at = (position.xz + vD * ${(Math.cos(PITCH) * Math.SQRT1_2 / Math.sin(PITCH)).toFixed(5)}) / vec2(${map.width.toFixed(1)}, ${map.height.toFixed(1)});
            gl_Position = vec4(at * 2.0 - 1.0, vD / 4.0 - 1.0, 1.0); }`,
        fragmentShader: `uniform vec3 uC; uniform float uLit; varying float vD; varying vec3 vN;
          void main() { if (vD < 0.02) discard; float s = mix(0.72 + 0.28 * abs(vN.x), 1.0, uLit); float a = exp(-vD * 0.55); gl_FragColor = vec4(uC * s * a, a); }`,
      });
      for (const o of decor) if (o.material === mat) scene.add(Object.assign(new Mesh(o.geometry, plain), { frustumCulled: false }));
    }
    const first = decor.find((o) => o.material === this.floors[2]);
    if (!first) return;
    first.frustumCulled = false; // drawn once wherever the view starts, for the floors' mirror
    first.onBeforeRender = (renderer) => {
      first.onBeforeRender = () => {};
      first.frustumCulled = true;
      const [target, clear, alpha, shadows] = [renderer.getRenderTarget(), renderer.getClearColor(new Color()), renderer.getClearAlpha(), renderer.shadowMap.autoUpdate];
      renderer.shadowMap.autoUpdate = false;
      renderer.setClearColor(0, 0);
      for (const lv of [2, 3] as const) {
        const side = SMALL ? 1024 : 2048; // phones: 93 MB less, iOS closes the page when it runs out
        const rt = new WebGLRenderTarget(side, side, { generateMipmaps: true, minFilter: LinearMipmapLinearFilter });
        y.value = lv * LEVEL_HEIGHT;
        renderer.setRenderTarget(rt);
        renderer.clear();
        renderer.render(scene, new Camera());
        mirrors[lv].value = rt.texture;
      }
      renderer.setRenderTarget(target);
      renderer.setClearColor(clear, alpha);
      renderer.shadowMap.autoUpdate = shadows;
      for (const o of scene.children) ((o as Mesh).material as Material).dispose();
    };
  }

  /**
   * The colour grade for render/post.ts: three curves (public/textures/bains-etalonnage.png, 256×1) that carry the
   * decor's colours onto the mockup's, worked out from the decor alone, unit-free, at the mockup's framing.
   */
  grade(): Texture {
    const t = new TextureLoader().load(`${import.meta.env.BASE_URL}textures/bains-etalonnage.png`);
    t.generateMipmaps = false;
    t.minFilter = t.magFilter = LinearFilter;
    return t;
  }

  /**
   * The fog of war off the map's edges (see OUT_FOG): `tiles` the map's own (0, 1, 2 as the sim's), `eyes` what sees
   * for the player ([x, y, radius] in tiles), `all` the whole map shown.
   */
  outerFog(tiles: Uint8Array, eyes: [number, number, number][], all: boolean): void {
    const [W, H, P] = [this.map.width, this.map.height, OUT_FOG];
    const w = W + 2 * P;
    outFog.value ??= Object.assign(new DataTexture(new Uint8Array(w * (H + 2 * P)), w, H + 2 * P, RedFormat), { magFilter: LinearFilter, minFilter: LinearFilter });
    const d = outFog.value.image.data as Uint8Array;
    // Seen a moment ago: explored now, unless still in a disc.
    for (let i = 0; i < d.length; i++) d[i] = all ? 255 : d[i] ? 128 : 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) d[(y + P) * w + x + P] = tiles[y * W + x] * 127.5;
    for (const [ex, ey, r] of all ? [] : eyes) {
      for (let y = Math.max(1 - P, Math.floor(ey - r)); y <= Math.min(H + P - 2, Math.ceil(ey + r)); y++) {
        for (let x = Math.max(1 - P, Math.floor(ex - r)); x <= Math.min(W + P - 2, Math.ceil(ex + r)); x++) {
          if ((x < 0 || y < 0 || x >= W || y >= H) && (x + 0.5 - ex) ** 2 + (y + 0.5 - ey) ** 2 <= r * r) d[(y + P) * w + x + P] = 255;
        }
      }
    }
    outFog.value.needsUpdate = true;
  }

  /** Water ripples and falls, the floating pieces bob and turn (dt in seconds). */
  update(dt: number): void {
    this.time += dt;
    waterTime.value = this.time;
    for (const [t, du, dv] of this.scrolled) t.offset.set((t.offset.x + du * dt * 60) % 1, (t.offset.y + dv * dt * 60) % 1);
    for (const d of this.drifters) {
      d.node.position.y = d.y + Math.sin(this.time * 0.6 + d.phase) * d.bob;
      if (d.spin) d.node.rotateOnAxis(d.spin, (d.speed ?? 0.2) * dt);
    }
  }

  // --- pieces, in tiles from the middle ---

  private put(g: BufferGeometry, m: Material, x: number, y: number, z: number, yaw = 0): void {
    g.applyMatrix4(new Matrix4().makeRotationY(yaw).setPosition(x, y, z));
    if (this.xf) g.applyMatrix4(this.xf);
    const list = this.parts.get(m) ?? [];
    list.push(g);
    this.parts.set(m, list);
  }

  private spout = new Map<string, { n: Point; hi: number }>(); // the two ends of the cliff's edge under the fountain's spout: its way out, its height
  private bank: BufferGeometry[] = []; // the ground's, the basins' and the cliffs' meshes as drawn, for roundBank()

  /** Is the ground over this cliff's edge (p to q, the lower ground toward d) in level 3's own look (`n3`)? */
  private inN3(p: [number, number], q: [number, number], d: [number, number]): boolean {
    return this.n3.has(this.upper(p, q, d));
  }

  /** Where a drawn corner (corner()) is on the tiles' grid. */
  private onGrid(p: Point): Point {
    return this.grid.get(p.map((v) => v.toFixed(3)).join()) ?? p;
  }

  /** The tile over this cliff's edge (p to q, the lower ground toward d), in the map's width. */
  private upper(p: [number, number], q: [number, number], d: [number, number]): number {
    [p, q, d] = [this.onGrid(p), this.onGrid(q), square(this.onGrid(p), this.onGrid(q), p, q, d)];
    const l = Math.hypot(d[0], d[1]);
    const [x, y] = [Math.floor((p[0] + q[0]) / 2 - (d[0] / l) * 0.25), Math.floor((p[1] + q[1]) / 2 - (d[1] / l) * 0.25)];
    return y * this.n3W + x;
  }

  /** Is this cliff's edge (`n` out of its face) an arcade's (bains-edicules.ts)? Its wall is the arcade's then. */
  private dug(p: [number, number], q: [number, number], n: [number, number]): boolean {
    return this.arcades.some((d) => dug(d, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2], n));
  }

  /**
   * A cliff's face along one edge (p to q, the lower ground toward dx, dy), dressed as the v4 courtyard's and arena's
   * (the user, 20-22/12): a skin of marble RECESS thick over the face, the niches cut into it so they read set back,
   * two tiles long, their outer top corner rounded, a pilaster at that end, blue glass lit pale from below and three
   * upright streaks; on the top a cornice a little over the skin, a thread of cyan along it; at the foot a blue band.
   * The skin, the band and the cornice run on past the edge's ends, so two edges meet at a corner without a notch and
   * the parapet reads as one along the cliff (« le parapet doit se poursuivre tout au long de la falaise »). `k`
   * numbers the edge along the cliff.
   */
  private cliffDress(p: [number, number], q: [number, number], lo: number, hi: number, dx: number, dy: number, k: number,
    bands: number[], wall: Wall, cornice: boolean, niches = true, skinned = true, rise = 0, wet = false, arch = true,
    goesOn: [boolean, boolean] = [true, true], tucks: [boolean, boolean] = [false, false]): boolean {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (len < 0.75) arch = false; // an edge drawn short (straightened()): no room for an opening, a slit
    const [nx, nz] = [dx / Math.hypot(dx, dy), dy / Math.hypot(dx, dy)]; // out of the face, toward the lower ground
    const [mx, mz] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    const yaw = -Math.atan2(q[1] - p[1], q[0] - p[0]);
    const [ux, uz] = [(q[0] - p[0]) / len, (q[1] - p[1]) / len];
    const at = (lx: number, out: number): [number, number] => [mx + ux * lx + nx * out, mz + uz * lx + nz * out];
    // A shape's local z after the yaw: out of the face, or into it (then the extrusion is placed at its outer end).
    const zOut = -uz * nx + ux * nz > 0;
    const tall = hi - lo > 0.9;
    const D = tall && skinned ? RECESS : 0;
    const dug = this.dug(p, q, [nx, nz]);
    const L = len / 2 + (dug ? 0 : D) - 0.003; // the skin's half length, past the edge's ends (a hair short of the next skin's face)
    const o = D + 0.015;
    const arcades = tall && niches && Math.round(hi / LEVEL_HEIGHT) === 3 && this.inN3(p, q, [dx, dy]);
    // A kiosk's face (the user, 22/12, « OK pour ce bâtiment », the glazed pavilion): a band of glass all round its top
    // storey, between piers at its corners.
    const kiosk = tall && niches && Math.round(hi / LEVEL_HEIGHT) === 3 && this.kiosk.has(this.upper(p, q, [dx, dy]));
    // Its foot's band (by the caller where the ground at its foot slopes, and no niches then).
    if (niches && !arcades && !dug) wall(bands, at(-L, o), at(L, o), [lo + 0.12, lo + 0.12], [lo + 0.02, lo + 0.02], dx, dy);
    const make = (sh: Shape, depth: number, out: number, m: Material, y: number): BufferGeometry => {
      // The skin's edges softened (the user, 22/12: « adoucir légèrement les arêtes de la falaise »), the glass kept sharp.
      const soft = (m === this.cliff || m === this.floors[3]) && depth > 0.05;
      const g = new ExtrudeGeometry(sh, soft
        ? { depth: depth - 0.04, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelOffset: -0.02, bevelSegments: 2, curveSegments: 6 }
        : { depth, bevelEnabled: false, curveSegments: 6 });
      if (soft) g.translate(0, 0, 0.02);
      const [x, z] = at(0, zOut ? out : out + depth);
      g.applyMatrix4(new Matrix4().makeRotationY(yaw).setPosition(x, y, z));
      if (this.xf) g.applyMatrix4(this.xf);
      return g;
    };
    const extrude = (sh: Shape, depth: number, out: number, m: Material, y: number): BufferGeometry => {
      const g = make(sh, depth, out, m, y);
      this.parts.set(m, [...(this.parts.get(m) ?? []), g]);
      return g;
    };
    let arcSkin: BufferGeometry | undefined;
    let unarch: (() => void) | undefined;
    let inset = false;
    if (arcades) {
      // An arch through the skin, a tile's, onto a corridor drawn in its back (corridor()); bare, no glass, no thread, no band.
      const H = hi - lo;
      const r = Math.min(0.31, len * 0.31);
      const ys = H - 0.26 - r;
      const skin = new Shape();
      if (arch) {
        skin.moveTo(-L, 0); skin.lineTo(-r, 0); skin.lineTo(-r, ys); skin.absarc(0, ys, r, Math.PI, 0, true);
        skin.lineTo(r, 0); skin.lineTo(L, 0); skin.lineTo(L, H); skin.lineTo(-L, H); skin.closePath();
      } else {
        skin.moveTo(-L, 0); skin.lineTo(L, 0); skin.lineTo(L, H); skin.lineTo(-L, H); skin.closePath();
      }
      // In level 3's own tiles (the user, 22/12: « les arcades des falaises dans le même matériau que le carrelage de N3 »),
      // a thin skin even on a cliff in biais, so its face is tiled too.
      arcSkin = extrude(skin, Math.max(D, 0.03), 0, this.floors[3] ?? this.cliff, lo);
      const hole = new Shape();
      hole.moveTo(-r, 0); hole.lineTo(r, 0); hole.lineTo(r, ys); hole.absarc(0, ys, r, 0, Math.PI, false); hole.closePath();
      // Open onto a corridor over a basin only, the water running in; on dry ground closed, a plain recess in the
      // tiles (the user, 22/12: « Ces arcades doivent être closes avec un simple renfoncement »).
      const g = arch ? extrude(hole, 0.01, 0.004, wet ? this.corridor : this.niche, lo) : null;
      // Filled in where its end turns round a parapet's arc that its wall follows (cornices()): a plain pier there.
      if (g) unarch = () => {
        const plain = new Shape();
        plain.moveTo(-L, 0); plain.lineTo(L, 0); plain.lineTo(L, H); plain.lineTo(-L, H); plain.closePath();
        const pg = make(plain, Math.max(D, 0.03), 0, this.floors[3] ?? this.cliff, lo);
        for (const k of Object.keys(arcSkin!.attributes)) arcSkin!.setAttribute(k, pg.getAttribute(k));
        for (const k of Object.keys(g.attributes)) g.setAttribute(k, new BufferAttribute(new Float32Array(0), g.getAttribute(k).itemSize));
      };
      if (g && wet) {
        // Its caps' uv are the shape's own: across from the arch's middle, up from its foot.
        const uv = g.getAttribute('uv');
        const a4 = new Float32Array(uv.count * 4);
        for (let i = 0; i < uv.count; i++) a4.set([uv.getX(i), uv.getY(i), r, ys + r], i * 4);
        g.setAttribute('arch', new BufferAttribute(a4, 4));
      }
    } else if (dug) {
      // Nothing: its own wall stands there.
    } else if (tall && niches && len >= 0.75 && (kiosk || k % 3 !== 2)) {
      const s = (q[0] - p[0]) + (q[1] - p[1]) > 0 ? 1 : -1; // along the face, the way k grows, in the face's own x
      const outer = (k % 3 === 0 ? -s : s) * (len / 2); // the niche's outer end, in local x
      const [h, yb, r, pil] = kiosk
        ? [Math.min(0.85, LEVEL_HEIGHT * 0.62), hi - lo - LEVEL_HEIGHT + 0.12, 0.3, 0.14]
        : [Math.min(0.85, (hi - lo) * 0.62), 0.12, 0.3, 0.14];
      const yt = yb + h;
      // In biais, its top a hair under the cornice, which stands out over it: past its end, it stood out of a dip in the floor.
      const H = hi - lo - (kiosk || Math.abs(nx * nz) < 0.1 ? SKIN_UNDER : 0.09);
      // A kiosk's a window to each face, closed at both ends, between two piers (shortcut: one face, one edge, as the
      // édicule's four in biais; a face of several edges would want one window over them all).
      // Its inner end open onto the next tile's niche; closed where the face stops there (at a corner turned in an arc
      // its glass stood flush, the user 22/12: « toujours rester en renfoncement, en retrait »).
      const shut = !kiosk && !(outer < 0 ? goesOn[1] : goesOn[0]);
      // In biais (no skin), by a straight face turning off its end (`tucks`, by the caller): the niche's end and its
      // pilaster where that face's skin, RECESS proud, meets this one, at the cliff's turn as seen (the user, 22/12: « Le
      // pilier devrait être ici, au niveau du changement de direction de la falaise »), not past it behind that skin.
      const tk = (end: number) => (!D && !kiosk && tucks[end < 0 ? 0 : 1] ? RECESS * Math.SQRT2 : 0);
      const outerT = outer - Math.sign(outer) * tk(outer);
      const [xa, xb] = kiosk ? [-len / 2 + pil, len / 2 - pil] : shut ? (outer < 0 ? [outerT + pil, len / 2 - pil - tk(1)] : [-len / 2 + pil + tk(-1), outerT - pil])
        : outer < 0 ? [outerT + pil, L] : [-L, outerT - pil];
      // The skin round the niche, open at its inner end (the next tile's niche goes on there).
      const skin = new Shape();
      const glassSh = new Shape();
      if (kiosk || shut) {
        const win = (sh: Shape | Path) => {
          sh.moveTo(xa, yb); sh.lineTo(xb, yb); sh.lineTo(xb, yt - r); sh.absarc(xb - r, yt - r, r, 0, Math.PI / 2, false);
          sh.lineTo(xa + r, yt); sh.absarc(xa + r, yt - r, r, Math.PI / 2, Math.PI, false); sh.closePath();
        };
        skin.moveTo(-L, 0); skin.lineTo(L, 0); skin.lineTo(L, H); skin.lineTo(-L, H); skin.closePath();
        const hole = new Path();
        win(hole);
        skin.holes.push(hole);
        win(glassSh);
      } else if (outer < 0) {
        skin.moveTo(-L, 0); skin.lineTo(L, 0); skin.lineTo(L, yb); skin.lineTo(xa, yb); skin.lineTo(xa, yt - r);
        skin.absarc(xa + r, yt - r, r, Math.PI, Math.PI / 2, true); skin.lineTo(L, yt); skin.lineTo(L, H); skin.lineTo(-L, H); skin.closePath();
        glassSh.moveTo(xa, yb); glassSh.lineTo(xb, yb); glassSh.lineTo(xb, yt); glassSh.lineTo(xa + r, yt);
        glassSh.absarc(xa + r, yt - r, r, Math.PI / 2, Math.PI, false); glassSh.closePath();
      } else {
        skin.moveTo(-L, 0); skin.lineTo(L, 0); skin.lineTo(L, H); skin.lineTo(-L, H); skin.lineTo(-L, yt); skin.lineTo(xb - r, yt);
        skin.absarc(xb - r, yt - r, r, Math.PI / 2, 0, true); skin.lineTo(xb, yb); skin.lineTo(-L, yb); skin.closePath();
        glassSh.moveTo(xa, yb); glassSh.lineTo(xb, yb); glassSh.lineTo(xb, yt - r);
        glassSh.absarc(xb - r, yt - r, r, 0, Math.PI / 2, false); glassSh.lineTo(xa, yt); glassSh.closePath();
      }
      // With no skin (a cliff in biais), the niche cut as deep into the cliff instead, a skin from the face inward: the
      // caller sets the face's own wall back at the niche's back (cliffDress() true).
      const back = D ? 0 : -RECESS;
      inset = !D;
      extrude(skin, D || RECESS, back, this.cliff, lo);
      // The glass at the niche's back: deep blue at its top, pale and bright at its sill (over the bloom's threshold).
      const g = extrude(glassSh, 0.012, back + 0.004, this.glass, lo);
      const pos = g.getAttribute('position');
      const col = new Float32Array(pos.count * 3);
      // The cour v4's deep blue, darker up under the lintel (its value matched to the reference's, side by side).
      const tint = (y: number): [number, number, number] => {
        const t = Math.min(1, Math.max(0, (y - yb) / h)); // linear: the glass's own colours run so between its corners
        return [0.1 + (0.02 - 0.1) * t, 0.26 + (0.04 - 0.26) * t, 0.88 + (0.3 - 0.88) * t];
      };
      for (let i = 0; i < pos.count; i++) col.set(tint(pos.getY(i) - lo), i * 3);
      g.setAttribute('color', new BufferAttribute(col, 3));
      // Its light (nicheGlass()): where each point is across and up the niche, and off the glass.
      const set = kiosk ? 0 : outer < 0 ? 1 : 2;
      const [W0, nl0, nw0] = [xb - xa, new Float32Array(pos.count * 4), new Float32Array(pos.count * 2)];
      for (let i = 0; i < pos.count; i++) {
        const lx = (pos.getX(i) - mx) * ux + (pos.getZ(i) - mz) * uz;
        nl0.set([lx - xa, pos.getY(i) - lo - yb, 0, set], i * 4);
        nw0.set([W0, h], i * 2);
      }
      g.setAttribute('nl', new BufferAttribute(nl0, 4));
      g.setAttribute('nw', new BufferAttribute(nw0, 2));
      // Its depth told as the cour v4's (the user, 21-22/12: « il n'y a pas l'effet de renfoncement », « Le renfoncement
      // doit être plus appuyé »): the reveals round it, the lintel's and the jambs', in the recess's shade, dark at the
      // glass and lighter out at the face; the sill blue, its light from the glass dying out toward the face (the user,
      // 22/12: the sill « trop large et trop pâle »).
      const rim = glassSh.getPoints(6);
      const [rx, ry] = [rim.reduce((t, v) => t + v.x, 0) / rim.length, rim.reduce((t, v) => t + v.y, 0) / rim.length];
      const pull = (v: (typeof rim)[number]) => { // a hair into the opening, off the skin's own faces there
        const l = Math.hypot(rx - v.x, ry - v.y) || 1;
        return v.clone().set(v.x + ((rx - v.x) / l) * 0.004, v.y + ((ry - v.y) / l) * 0.004);
      };
      const [rv, rc, rl, rw]: number[][] = [[], [], [], []];
      const depth = (D || RECESS) - 0.01;
      for (let i = 0; i < rim.length; i++) {
        const [a0, b0] = [rim[i], rim[(i + 1) % rim.length]];
        if (Math.abs(a0.x) > L - 1e-3 && Math.abs(b0.x) > L - 1e-3) continue; // the open end, on to the next tile's niche
        const sill = Math.abs(a0.y - yb) < 1e-3 && Math.abs(b0.y - yb) < 1e-3;
        const [a, b] = [pull(a0), pull(b0)];
        const [dark, front] = sill ? [[0.1, 0.22, 0.75], [0.16, 0.24, 0.6]] : [[0.22, 0.24, 0.48], [0.7, 0.72, 0.9]];
        const v = (pt: typeof a, o: number) => { const [vx, vz] = at(pt.x, o); return [vx, lo + pt.y, vz]; };
        const q = [[...v(a, back + 0.006), ...dark, a.x, a.y, 0], [...v(b, back + 0.006), ...dark, b.x, b.y, 0],
          [...v(b, back + 0.006 + depth), ...front, b.x, b.y, depth], [...v(a, back + 0.006 + depth), ...front, a.x, a.y, depth]];
        for (const j of [0, 1, 2, 0, 2, 3, 0, 2, 1, 0, 3, 2]) {
          rv.push(...q[j].slice(0, 3));
          rc.push(...q[j].slice(3, 6));
          rl.push(q[j][6] - xa, q[j][7] - yb, q[j][8], set);
          rw.push(W0, h);
        }
      }
      if (rv.length) {
        const rg = new BufferGeometry();
        rg.setAttribute('position', new BufferAttribute(new Float32Array(rv), 3));
        rg.setAttribute('color', new BufferAttribute(new Float32Array(rc), 3));
        rg.setAttribute('nl', new BufferAttribute(new Float32Array(rl), 4));
        rg.setAttribute('nw', new BufferAttribute(new Float32Array(rw), 2));
        rg.setAttribute('uv', new BufferAttribute(new Float32Array((rv.length / 3) * 2), 2));
        rg.computeVertexNormals();
        this.put(rg, this.glass, 0, 0, 0);
      }
      let [x, z] = [0, 0];
      // The pilaster at the niche's outer end, a little proud of the skin (a kiosk's at both).
      for (const e of kiosk ? [-len / 2, len / 2] : [outerT]) {
        [x, z] = at(e - Math.sign(e) * (pil / 2), (D + 0.04) / 2);
        this.put(tiledBox(pil, H - 0.02, D + 0.04, undefined, 2), this.cliff, x, lo + (H - 0.02) / 2, z, yaw);
      }
    } else if (D) {
      const [x, z] = at(0, D / 2);
      this.put(tiledBox(2 * L, hi - lo - SKIN_UNDER, D, undefined, 2), this.cliff, x, (lo + hi - SKIN_UNDER) / 2, z, yaw);
    }
    if (!cornice) return inset;
    // The skin's top in the upper floor's own tiles: where the parapet turns a corner in an arc, it shows past it (white).
    const floor = this.floors[Math.round(hi / LEVEL_HEIGHT)];
    if (D && !arcades && floor) {
      const [a, b, c, d] = [at(-len / 2, 0), at(len / 2, 0), at(len / 2, D), at(-len / 2, D)].map(([x, z]) => [x, hi - 0.003, z]);
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(zOut ? [...a, ...c, ...b, ...a, ...d, ...c] : [...a, ...b, ...c, ...a, ...c, ...d]), 3));
      g.setAttribute('normal', new BufferAttribute(new Float32Array(Array(6).fill([0, 1, 0]).flat()), 3));
      g.setAttribute('uv', new BufferAttribute(new Float32Array(12), 2));
      this.put(g, floor, 0, 0, 0);
    }
    // The cornice: built once every cliff is known (cornices()), so each end can be cut to its joint. It stands out
    // over the face by the skin's thickness and CORNICE_OUT whether this face is skinned or not, so a straight cliff's
    // and a cliff in biais's meet in line.
    // Level 3's flush with its tiled skin (the user, 22/12: « le parapet [doit] suivre précisément la falaise : pas de
    // porte-à-faux dans l'esthétique N3 pour les balustrades »).
    const R = arcades ? Math.max(D, 0.03) : (tall ? RECESS : 0) + CORNICE_OUT;
    const seg: Cornice = { p, q, n: [nx, nz] as [number, number], len, hi, H: LIP_H + rise, R, D, yaw, at, skins: arcSkin && [arcSkin], unarch, wet, dug: dug ? lo : undefined };
    this.cornice.push(seg);
    for (const e of [p, q]) {
      const key = `${e[0].toFixed(2)},${e[1].toFixed(2)}`;
      this.joints.set(key, [...(this.joints.get(key) ?? []), seg]);
    }
    return inset;
  }

  /**
   * A base's spot in level 2's blue band (the user, 22/12, on its crown of dashes: « Lui donner plutôt un aspect cohérent
   * avec les bordures marchables du niveau N2 »): the very band, let into the floor the same, in straight runs along the
   * eight ways, open on the four sides, a smaller one round the spot's rune.
   */
  private siteBand(cx: number, y: number, cz: number): void {
    const [pos, edge]: number[][] = [[], []];
    const e = BAND_W + 0.15;
    // The band from `f0` to `f1` of the way round, `at` its middle line; `round`: closed, no end.
    const run = (at: (f: number) => Point, f0: number, f1: number, round: boolean, k: number) => {
      const n = 96;
      const p = Array.from({ length: n + 3 }, (_, i) => at(f0 + ((f1 - f0) * (i - 1)) / n)); // one more either end, for its square end
      let u = 0;
      const us = p.map((q, i) => (u += i ? Math.hypot(q[0] - p[i - 1][0], q[1] - p[i - 1][1]) : 0));
      // Whole slabs round it, so none is cut where it closes.
      const [from, len] = [us[1], us[n + 1] - us[1]];
      const fit = round ? (Math.round(len / 2) * 2) / len : 1;
      const side = p.map((q, i) => {
        const [a, b] = [at(f0 + ((f1 - f0) * (i - 1.5)) / n), at(f0 + ((f1 - f0) * (i - 0.5)) / n)];
        const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const v = us[i] - from;
        return [-1, 1].map((m) => [cx + (q[0] - ((b[1] - a[1]) / l) * e * m), cz + q[1] + ((b[0] - a[0]) / l) * e * m, e * m, k * 40 + v * fit, round ? 9 : Math.min(v, len - v)]);
      });
      for (let i = round ? 1 : 0; i < (round ? n + 1 : n + 2); i++) for (const v of [side[i][0], side[i][1], side[i + 1][0], side[i][1], side[i + 1][1], side[i + 1][0]]) {
        pos.push(v[0], y + 0.016, v[1]);
        edge.push(v[2], v[3], v[4]);
      }
    };
    // An octagon's outline, its sides square to the grid's eight ways, its corners a little eased.
    const eight = (r: number) => (f: number): Point => {
      const at = (g: number): Point => {
        const a = g * 2 * Math.PI, side = Math.round(a / (Math.PI / 4)) * (Math.PI / 4);
        const d = r / Math.cos(a - side);
        return [Math.cos(a) * d, Math.sin(a) * d];
      };
      const w = [-2, -1, 0, 1, 2].map((k) => at(f + k * 0.006));
      return [w.reduce((t, q) => t + q[0], 0) / 5, w.reduce((t, q) => t + q[1], 0) / 5];
    };
    for (let k = 0; k < 4; k++) run(eight(2.5), k / 4 + 0.028, k / 4 + 0.222, false, k); // open on the four sides
    run(eight(1.2), 0, 1, true, 4);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array((pos.length / 3) * 2), 2));
    g.setAttribute('edge', new BufferAttribute(new Float32Array(edge), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).map((_, i) => +(i % 3 === 1)), 3));
    this.put(g, this.marks.border, 0, 0, 0);
  }

  /**
   * The validated look's marks on the ground (fiche L9), flat and walkable, none on a base's spot: each spot's mark;
   * bands along the cliffs' feet on level 2 and inside the terraces' edges on level 3; a few small pools let into the
   * terraces (« petits bassins », after the user's pool pictures), mirrored as the map. The grid is not touched.
   */
  private groundMarks(map: GameMap): void {
    const [W, H] = [map.width, map.height];
    const sites = map.sites ?? [];
    const lv = (x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H || map.chasm?.[y * W + x] ? -1 : map.level[y * W + x]);
    const flat = (x: number, y: number) => lv(x, y) >= 0 && !map.ramp[y * W + x];
    // A base's spot and its margin: no band nor pool there.
    const onSite = (x: number, y: number, m: number) => sites.some((s) => x >= s.hq[0] - 1 - m && x <= s.hq[0] + 4 + m && y >= s.hq[1] - 1 - m && y <= s.hq[1] + 4 + m);
    // At each spot's middle a big rune in its halo (the user, 22/12: « Il faut une grande rune avec halo au milieu »):
    // a soft cyan glow added over the floor, the rune over it, upright to the view.
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g2 = c.getContext('2d')!;
    const grad = g2.createRadialGradient(128, 128, 0, 128, 128, 128);
    for (const [at, a] of [[0, 0.95], [0.3, 0.6], [0.6, 0.2], [1, 0]]) grad.addColorStop(at, `rgba(79,230,255,${a})`);
    g2.fillStyle = grad;
    g2.fillRect(0, 0, 256, 256);
    const halo = new MeshBasicMaterial({ map: new KeptTexture(c), transparent: true, depthWrite: false, blending: AdditiveBlending });
    halo.map!.colorSpace = SRGBColorSpace;
    // Added to the white marble it washed the rune out: there a cyan tint under it.
    const tint = halo.clone();
    tint.blending = NormalBlending;
    tint.color.set(0x2ab4dc);
    for (const m of [halo, tint]) this.fog(m); // after the copy: it took the mark (userData) and not the fog, and showed through the black
    // Their signs under the fog as the floor: the shared material has none, and showed the bases through the black.
    const signs = new Map<string, Material>();
    const fogged = (ext: string) => {
      if (!signs.has(ext)) {
        const m = sign(ext, true).clone();
        this.fog(m);
        signs.set(ext, m);
      }
      return signs.get(ext)!;
    };
    for (const s of sites) {
      const [cx, cz] = [s.hq[0] + 2, s.hq[1] + 2];
      const y = heightAt(map, cx, cz);
      // On the marble the blue band round a smaller rune (the user, 22/12: « tu peux garder le cyan avec halo pour la rune
      // centrale »); on level 1's blue, arcs and their halo (« la version en halo se défend »).
      const band = lv(cx, cz) > 1;
      this.put(new PlaneGeometry(1, 1).scale(band ? 2.5 : 3.2, band ? 2.5 : 3.2, 1).rotateX(-Math.PI / 2), band ? tint : halo, cx, y + (band ? 0.014 : 0.017), cz);
      this.put(new PlaneGeometry(1, 1).scale(band ? 1.5 : 2.1, band ? 1.5 : 2.1, 1).rotateX(-Math.PI / 2).rotateY(Math.PI / 4), fogged('site-milieu'), cx, y + 0.022, cz);
      if (band) { this.siteBand(cx, y, cz); continue; }
      const g = new PlaneGeometry(6, 6).rotateX(-Math.PI / 2);
      g.setAttribute('edge', new BufferAttribute(new Float32Array(g.getAttribute('position').count), 1));
      this.put(g, this.marks.site, cx, heightAt(map, cx, cz) + 0.015, cz);
      // A ring of the Isdaris' glyphs between its arcs and its rim (the user, 22/12: « stylisé avec des runes Isdaris ou
      // des motifs extraterrestres »), the script of the modules' places (module-places.ts), each one its own, facing out.
      for (let k = 0; k < 6; k++) {
        const a = ((k + 0.5) / 6) * Math.PI * 2;
        const glyph = new PlaneGeometry(0.62, 0.62).rotateX(-Math.PI / 2).rotateY(-a - Math.PI / 2);
        this.put(glyph, fogged(`site-${k}`), cx + Math.cos(a) * 2.27, heightAt(map, cx, cz) + 0.02, cz + Math.sin(a) * 2.27);
      }
    }
    // How far a point (in or on tile `cell`) is from the nearest cliff of `upper` over `lower` ground, as drawn (a cut
    // corner's diagonal), or from a stair's top, one in biais by its landing's straight front.
    const cliffs = (upper: (x: number, y: number) => boolean, lower: (l: number) => boolean, reach: number) => {
      const edges: [number, number, number, number, boolean?][] = []; // the last: its upper ground on its right
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        if (!flat(x, y) || !upper(x, y)) continue;
        const c = cutCorner(map, x, y);
        const P = ([[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]] as Point[]).map((p) => this.corner(p));
        if (c >= 0) edges.push([...P[(c + 3) % 4], ...P[(c + 1) % 4], true]);
        for (let k = 0; k < 4; k++) {
          if (c >= 0 && (k === c || (k + 1) % 4 === c)) continue; // the sides by the cut corner: its diagonal instead
          const [a, b] = [x + [0, 1, 0, -1][k], y + [-1, 0, 1, 0][k]];
          if (a >= 0 && b >= 0 && a < W && b < H && map.chasm?.[b * W + a] && lower(map.level[b * W + a])) edges.push([...P[k], ...P[(k + 1) % 4], true]);
          else if (lv(a, b) >= 0 && (map.ramp[b * W + a] || lower(lv(a, b)) || (this.kiosk.has(b * W + a) && !this.kiosk.has(y * W + x)))) edges.push([...P[k], ...P[(k + 1) % 4], true]);
        }
      }
      for (const { a, b, over } of this.heads) {
        for (let i = edges.length - 1; i >= 0; i--) if (over((edges[i][0] + edges[i][2]) / 2, (edges[i][1] + edges[i][3]) / 2, 1)) edges.splice(i, 1);
        edges.push([...a, ...b]);
      }
      // Round a fountain's upper pool, let into the plateau, as round the cliff (the user, 22/12: « Faire en sorte que la
      // bordure marchable n'éloigne du bassin et ne passe pas dessous »).
      for (const { kind, at: [cx, cz], dir } of map.decor ?? []) {
        if (kind !== 'fountain' || !upper(Math.floor(cx - (dir === 'W' ? FOUNTAIN.back - 0.7 : 0)), Math.floor(cz + (dir === 'W' ? 0 : FOUNTAIN.back - 0.7)))) continue;
        const { half, back } = FOUNTAIN;
        const to = (x: number, z: number): [number, number] => (dir === 'W' ? [cx - z, cz - x] : [cx + x, cz + z]);
        const [a, b, c, d] = [to(-half, -1.5), to(-half, back), to(half, back), to(half, -1.5)];
        edges.push([...a, ...b], [...b, ...c], [...c, ...d]);
      }
      const near = new Map<number, typeof edges>();
      const R = Math.ceil(reach) + 1;
      for (const e of edges) for (let y = Math.floor(Math.min(e[1], e[3])) - R; y <= Math.max(e[1], e[3]) + R; y++) for (let x = Math.floor(Math.min(e[0], e[2])) - R; x <= Math.max(e[0], e[2]) + R; x++) {
        const k = y * (W + 1) + x;
        near.set(k, [...(near.get(k) ?? []), e]);
      }
      return (x: number, y: number) => {
        let [d, off] = [9, 0]; // below the edge as drawn (straightened()), over a tile of the upper ground's: negative
        for (const [x0, y0, x1, y1, sided] of near.get(Math.floor(y) * (W + 1) + Math.floor(x)) ?? []) {
          const [ex, ey] = [x1 - x0, y1 - y0];
          const t = Math.min(1, Math.max(0, ((x - x0) * ex + (y - y0) * ey) / (ex * ex + ey * ey)));
          const l = Math.hypot(x - x0 - ex * t, y - y0 - ey * t);
          const o = sided ? (ex * (y - y0) - ey * (x - x0)) / Math.hypot(ex, ey) : l;
          if (l < d - 1e-6 || (l < d + 1e-6 && Math.abs(o) > Math.abs(off))) [d, off] = [l, o]; // at a corner, the edge it is most off
        }
        return off < 0 ? -d : d;
      };
    };
    const lay = (pos: number[], edge: number[], size: number, mat: Material, uv: number[] = new Array((pos.length / 3) * 2).fill(0)) => {
      if (!pos.length) return;
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
      g.setAttribute('edge', new BufferAttribute(new Float32Array(edge), size));
      g.setAttribute('normal', new BufferAttribute(new Float32Array(pos.length).map((_, i) => +(i % 3 === 1)), 3));
      this.put(g, mat, 0, 0, 0);
    };
    // The lines `d` from a level's edge (`dist`) over its open floor (`on`).
    const contour = (dist: (x: number, y: number) => number, d: number, on: (p: Point) => boolean): { p: Point[]; loop: boolean }[] => {
      const N = 4; // points a tile
      const next = new Map<string, Point[]>();
      const key = (p: Point) => `${p[0].toFixed(4)},${p[1].toFixed(4)}`;
      const at = new Map<string, Point>();
      for (let j = 0; j < H * N; j++) for (let i = 0; i < W * N; i++) {
        // Marching triangles: the line through each half of the cell.
        const c = ([[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]] as Point[]).map(([a, b]): [number, number, number] => [a / N, b / N, dist(a / N, b / N) - d]);
        if (c.every((v) => v[2] > 0) || c.every((v) => v[2] <= 0) || c.some((v) => v[2] > 5)) continue;
        for (const t of [[0, 1, 2], [0, 2, 3]]) {
          const cross: Point[] = [];
          for (let k = 0; k < 3; k++) {
            // From the lower corner to the higher, whichever triangle asks: the same point for both.
            const [a, b] = [t[k], t[(k + 1) % 3]].sort((u, v) => c[u][0] - c[v][0] || c[u][1] - c[v][1]).map((u) => c[u]);
            if (a[2] > 0 === b[2] > 0) continue;
            const f = a[2] / (a[2] - b[2]);
            cross.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
          }
          if (cross.length < 2 || !on([(cross[0][0] + cross[1][0]) / 2, (cross[0][1] + cross[1][1]) / 2]) || key(cross[0]) === key(cross[1])) continue;
          for (const k of [0, 1]) {
            at.set(key(cross[k]), cross[k]);
            next.set(key(cross[k]), [...(next.get(key(cross[k])) ?? []), cross[1 - k]]);
          }
        }
      }
      const lines: { p: Point[]; loop: boolean }[] = [];
      const seen = new Set<string>();
      const follow = (k0: string) => {
        const p: Point[] = [];
        for (let k: string | undefined = k0; k; k = next.get(k)!.map(key).find((n) => !seen.has(n))) { seen.add(k); p.push(at.get(k)!); }
        lines.push({ p, loop: p.length > 2 && next.get(k0)!.length > 1 && next.get(k0)!.some((n) => key(n) === key(p[p.length - 1])) });
      };
      for (const [k, n] of next) if (n.length === 1 && !seen.has(k)) follow(k);
      for (const k of next.keys()) if (!seen.has(k)) follow(k);
      return lines;
    };
    const open = (level: number) => ([x, y]: Point) => lv(Math.floor(x), Math.floor(y)) === level && flat(Math.floor(x), Math.floor(y)) && !onSite(Math.floor(x), Math.floor(y), 0) && !this.heads.some((s) => s.over(x, y, 0));
    const fieldsOn = (level: number) => (map.fields ?? []).filter(([x, y]) => lv(x, y) === level).map(([x, y, size]) => [x + size / 2, y + size / 2, size / 2 + 1.2]);
    // Level 3's border (the user, 22/12: « une grille avec des orientations discrètes en modulus 45° (8 directions
    // possibles) et largeur fixe », « Les bordures marchables de N3 doivent être géométriques et pas courbes »): one line
    // along the edge redrawn on the grid (eightWay()), a cyan line either side of it, N3_HALF off, joined at its ends.
    const frame = () => {
      const on = open(3);
      const fields = fieldsOn(3);
      // Its whole width on open floor, clear of the parapets and the resources.
      const clear = ([x, y]: Point) => [-1, 0, 1].every((i) => [-1, 0, 1].every((j) => on([x + i * (N3_HALF + 0.42), y + j * (N3_HALF + 0.42)])))
        && fields.every(([a, b, d]) => Math.hypot(x - a, y - b) > d + N3_HALF);
      const pos: number[] = [];
      const edge: number[] = [];
      const ribbon = (l: Point[]) => { // closed
        const [a, b] = [beside(l, -0.14, true), beside(l, 0.14, true)];
        for (let i = 0; i + 1 < l.length; i++) for (const [q, e] of [[a[i], -0.14], [b[i], 0.14], [b[i + 1], 0.14], [a[i], -0.14], [b[i + 1], 0.14], [a[i + 1], -0.14]] as [Point, number][]) {
          pos.push(q[0], 3 * LEVEL_HEIGHT + 0.012, q[1]);
          edge.push(e);
        }
      };
      const dist = cliffs((x, y) => lv(x, y) === 3 && this.n3.has(y * W + x), (l) => l < 3, 2.5);
      for (const { p, loop } of contour(dist, N3_AT, on)) {
        const line = eightWay(p, loop);
        if (!line) continue;
        // Cut where it has no room, on the grid's quarter tiles; no stub.
        const pts = line.flatMap((q, i): Point[] => {
          if (!i) return [q];
          const [o, n] = [line[i - 1], 4 * Math.max(Math.abs(q[0] - line[i - 1][0]), Math.abs(q[1] - line[i - 1][1]))];
          return Array.from({ length: n }, (_, k) => [o[0] + ((q[0] - o[0]) * (k + 1)) / n, o[1] + ((q[1] - o[1]) * (k + 1)) / n]);
        });
        if (loop && pts.every(clear)) { ribbon(beside(line, N3_HALF, true)); ribbon(beside(line, -N3_HALF, true)); continue; }
        const from = loop ? pts.findIndex((q) => !clear(q)) : 0;
        let part: Point[] = [];
        const done = () => {
          // Back to its corners: the points where it turns.
          const c = part.filter((q, i) => !i || i === part.length - 1 || Math.abs((q[0] - part[i - 1][0]) * (part[i + 1][1] - q[1]) - (q[1] - part[i - 1][1]) * (part[i + 1][0] - q[0])) > 1e-6);
          while (c.length > 2 && Math.hypot(c[1][0] - c[0][0], c[1][1] - c[0][1]) < 2) c.shift(); // no hook at an end
          while (c.length > 2 && Math.hypot(c[c.length - 1][0] - c[c.length - 2][0], c[c.length - 1][1] - c[c.length - 2][1]) < 2) c.pop();
          // Nor down a spur and back, narrower than the border: straight across its mouth.
          noSpur(c);
          if (part.length * 0.25 >= 3) ribbon([...beside(c, N3_HALF, false), ...beside(c, -N3_HALF, false).reverse(), beside(c, N3_HALF, false)[0]]);
          part = [];
        };
        for (let i = 0; i < pts.length; i++) { const q = pts[(i + from) % pts.length]; if (clear(q)) part.push(q); else done(); }
        done();
      }
      lay(pos, edge, 1, this.marks.line);
    };
    // The validated look's blue band: one line at BAND_AT from level 2's edge, eased, laid as a ribbon (its attribute: the
    // place across, the length along, how far from its end). It stops square by a resource, a base or a stair; no stub.
    const border = (level: number, mat: Material) => {
      const edgeAt = cliffs((x, y) => lv(x, y) === level, (l) => l === level - 1, 2);
      // A canal along the cliff's foot stands for it: the band beside it, never in its water.
      const canals = (map.decor ?? []).filter((d) => d.kind === 'canal').map((d) => [...d.at, ...d.to!]);
      const dist = (x: number, y: number) => canals.reduce((m, [x0, y0, x1, y1]) => Math.min(m, Math.hypot(Math.max(x0 - x, 0, x - x1), Math.max(y0 - y, 0, y - y1)) + 0.23), edgeAt(x, y));
      const on = open(level);
      const lines = contour(dist, BAND_AT, on);
      // It stops against the Druid's plinth, standing on it (the user, 23/12: « OK »): touching it on both sides of the map.
      const fields = [...fieldsOn(level), ...(map.decor ?? []).filter((d) => d.kind === 'druid').map((d) => [...d.at, 0.5])];
      const pos: number[] = [];
      const edge: number[] = [];
      let from = 0;
      const runs: { q: Point[]; whole: boolean }[] = [];
      for (const { p: raw, loop } of lines) {
        // Even steps, then eased: the tiles' steps and the triangles' go, the turns stay.
        // Redrawn in straight runs along the eight ways, as level 3's, its corners eased (the user, 22/12: « il faut éviter
        // les ondulations du terrain »).
        // Level 1's in long runs, a curve only where it turns (the user, 23/12: « rectilignes », « Les courbes doivent être
        // réservées aux changements de direction »): no step aside under 4 tiles while the edge leaves room.
        const room = (q: Point) => on(q) && dist(...q) > BAND_W + 0.33;
        let eight: Point[] | null = null;
        if (level === 1) for (const least of [4, 3, 2, 1]) eight ??= eightWay(raw, loop, [2, 3], 20, least, room);
        else eight = eightWay(raw, loop, [0.6, 0.75, 1], 8);
        // No S either, round a kiosk: straight on over the floor.
        const straight = eight && !loop && level > 1 ? unjog(eight, 3, (q) => on(q) && dist(...q) > BAND_AT) : eight;
        let p = evenly(straight ?? (loop ? [...raw, raw[0]] : raw), 0.2);
        for (let n = 0; n < (level === 1 ? 5 : 14); n++) p = p.map((q, i) => {
          const [a, b] = loop ? [p[(i + p.length - 1) % p.length], p[(i + 1) % p.length]] : [p[i - 1], p[i + 1]];
          return a && b ? [(a[0] + 2 * q[0] + b[0]) / 4, (a[1] + 2 * q[1] + b[1]) / 4] : q;
        });
        // Its whole width on the floor: redrawn, it may run under an edge or out over a pool.
        const free = p.map((q) => on(q) && dist(...q) > BAND_W + 0.3 && fields.every(([x, y, d]) => Math.hypot(q[0] - x, q[1] - y) > d));
        const whole = loop && free.every(Boolean);
        // A loop cut somewhere: from its first cut on.
        const k0 = loop && !whole ? free.indexOf(false) : 0;
        const pieces: Point[][] = [[]];
        for (let i = 0; i < p.length; i++) {
          const k = (i + k0) % p.length;
          if (free[k]) pieces[pieces.length - 1].push(p[k]);
          else pieces.push([]);
        }
        // Nor its end, half a tile on, out over a basin under the parapet: any of its width.
        const wet = (a: Point, b: Point) => {
          const [dx, dy] = [a[0] - b[0], a[1] - b[1]]; // a step of 0.2
          return [-2, 0, 2].some((k) => lv(Math.floor(a[0] + dx * 3 - dy * k), Math.floor(a[1] + dy * 3 + dx * k)) < 0);
        };
        if (level === 1 && !whole) for (const q of pieces) {
          while (q.length > 1 && wet(q[q.length - 1], q[q.length - 2])) q.pop();
          while (q.length > 1 && wet(q[0], q[1])) q.shift();
        }
        runs.push(...pieces.map((q) => ({ q, whole })));
      }
      if (level === 1) {
        const open = runs.filter((r) => !r.whole).map((r) => r.q);
        endsApart(open, 20, 1.6);
        for (const q of open) if (q.length > 2) noHook(q, 10);
      }
      for (const { q, whole } of runs) {
        if (whole) q.push(q[0]);
        const len = (q.length - 1) * 0.2;
        if (len < (level === 1 ? 9 : 3)) continue; // level 1: no scrap on its own, between two fields or by a canal
        const out = (a: Point, b: Point): Point => [2 * a[0] - b[0], 2 * a[1] - b[1]];
        const line = whole ? q : [out(q[0], q[1]), ...q, out(q[q.length - 1], q[q.length - 2])];
        const side = line.map((m, i) => {
          const [a, b] = whole ? [line[(i + line.length - 2) % (line.length - 1)], line[(i + 1) % (line.length - 1)]] : [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
          const e = BAND_W + 0.15;
          const u = whole ? i * 0.2 : (i - 1) * 0.2;
          const s = whole ? 9 : Math.min(u, len - u);
          return [-1, 1].map((k) => [m[0] - ((b[1] - a[1]) / l) * e * k, m[1] + ((b[0] - a[0]) / l) * e * k, e * k, from + u, s]);
        });
        for (let i = 0; i + 1 < side.length; i++) for (const v of [side[i][0], side[i][1], side[i + 1][0], side[i][1], side[i + 1][1], side[i + 1][0]]) {
          pos.push(v[0], level * LEVEL_HEIGHT + 0.012, v[1]);
          edge.push(v[2], v[3], v[4]);
        }
        from += Math.ceil(len) + 10;
      }
      lay(pos, edge, 3, mat);
    };
    frame();
    // A clear line between a floor and a stair's marble (the user, 22/12: « une limite claire comme celle qui borde la
    // bordure marchable »): the blue band's own pale course.
    const curb = () => {
      const [pos, edge]: number[][] = [[], []];
      for (const { out, in: near, y } of this.curbs) {
        let u = 0;
        for (let i = 0; i + 1 < out.length; i++) {
          const v = u + Math.hypot(out[i + 1][0] - out[i][0], out[i + 1][1] - out[i][1]);
          const [a, b, c, d]: [Point, number, number][] = [[out[i], BAND_W + 0.125, u], [out[i + 1], BAND_W + 0.125, v], [near[i + 1], BAND_W - 0.005, v], [near[i], BAND_W - 0.005, u]];
          // Wound to face up.
          const up = (b[0][1] - a[0][1]) * (c[0][0] - a[0][0]) - (b[0][0] - a[0][0]) * (c[0][1] - a[0][1]) > 0;
          for (const [p, e, l] of up ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) { pos.push(p[0], y, p[1]); edge.push(e, l, 9); }
          u = v;
        }
      }
      lay(pos, edge, 3, this.marks.border);
    };
    border(2, this.marks.border);
    curb();
    // Level 1's paths, from the map's own lines, under its band, which they run up to.
    const paths = () => {
      const [pos, uv, edge]: number[][] = [[], [], []];
      const lines = (map.decor ?? []).filter((d) => d.kind === 'path').map((d): [Point, Point] => [d.at, d.to!]);
      paving(lines, PATH_W, BAND_W, 2.2).forEach(({ p, border: side, at }, i) => {
        const c: Point = [p.reduce((t, q) => t + q[0], 0) / p.length, p.reduce((t, q) => t + q[1], 0) / p.length];
        p.forEach((a, k) => {
          const b = p[(k + 1) % p.length];
          const far = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / Math.hypot(b[0] - a[0], b[1] - a[1]);
          const up = (b[1] - a[1]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[1] - a[1]) > 0;
          for (const [q, e] of (up ? [[a, 0], [b, 0], [c, far]] : [[b, 0], [a, 0], [c, far]]) as [Point, number][]) {
            pos.push(q[0], LEVEL_HEIGHT + 0.01, q[1]);
            uv.push(...at(q));
            edge.push(e, +side, (i % 89) / 89);
          }
        });
      });
      lay(pos, edge, 3, this.marks.path, uv);
    };
    paths();
    border(1, this.marks.mosaic);
    // No canal at level 1, no pool nor hemicycle (the user, 22/12: « bazar dans les textures », « Bof, pas d'intérêt »,
    // « Pas fana de l'amphithéâtre »).
  }

  /**
   * A basin's ledge along its edge from p to q, `n` toward the water: the cliffs' cornice (cornices()), level 2's
   * balustrade the user took as the model for every parapet (22/12: « le modèle validé de parapet N2 à reprendre
   * ailleurs », continuous, its corners joined, a cyan thread down its top), on the ground at the water's edge. `foot`:
   * standing in the water from the basin's floor instead, off the ground (by a resource). `deep`: an upper basin's, its
   * face a margelle's width out over the water, from `foot` (its floor) up, no slab behind.
   */
  private ledge(p0: [number, number], q0: [number, number], n: [number, number], hi: number, foot: number | null, deep = false): void {
    for (const [p, q] of bankLeft(this.loggias, p0, q0)) this.ledgeRun(p, q, n, hi, foot, deep);
  }
  private ledgeRun(p: [number, number], q: [number, number], n: [number, number], hi: number, foot: number | null, deep: boolean): void {
    const len = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const seg: Cornice = { p, q, n, len, hi, H: LIP_H, R: deep ? LIP_W : foot === null ? 0 : LIP_W + LEDGE_OUT, D: 0, yaw: 0, at: () => p, foot: foot ?? undefined, flush: deep };
    this.cornice.push(seg);
    for (const e of [p, q]) {
      const key = `${e[0].toFixed(2)},${e[1].toFixed(2)}`;
      this.joints.set(key, [...(this.joints.get(key) ?? []), seg]);
    }
  }

  /**
   * A plateau's parapet ending free at a pavilion's corner runs on along its faces, over the drop there, to the next one
   * (the user, 23/12: « la continuité du parapet doit être assurée, il doit se fondre dans le pavillon »). One running
   * into a face is cut on it as it is (cornices()), but a kiosk's: its glass set back, the end stood open before it.
   */
  private roundPavilions(topOf: (c: Cornice) => number, along: (c: Cornice) => [number, number]): void {
    const at = (e: [number, number]) => this.joints.get(`${e[0].toFixed(2)},${e[1].toFixed(2)}`) ?? [];
    // Its own top, not the ground's in its tile cut in biais.
    const small = (c: Cornice) => { const t = this.upper(c.p, c.q, c.n); return this.kiosk.has(t) ? Math.round(c.hi / LEVEL_HEIGHT) === 3 : this.pavilion.has(t); };
    const dot = (a: Point, b: Point) => a[0] * b[0] + a[1] * b[1];
    // Its two ends in the contour's order, the plateau on its left.
    const ends = (c: Cornice) => (dot(along(c), [c.q[0] - c.p[0], c.q[1] - c.p[1]]) > 0 ? [c.p, c.q] : [c.q, c.p]);
    for (const c of [...this.cornice]) {
      if (c.flush || c.R < 0.1 || small(c)) continue; // R 0: a bank's, wholly within the wall's line
      for (const k of [0, 1]) {
        const next = (e: Point) => at(e).find((s) => topOf(s) > topOf(c) + 0.5 && small(s) && dot(ends(s)[1 - k], [1, 1000]) === dot(e, [1, 1000]));
        const meets = (e: Point) => at(e).find((s) => s !== c && Math.abs(topOf(s) - topOf(c)) < 0.1);
        let e = ends(c)[k];
        const d: Point = [(e[0] - ends(c)[1 - k][0]) / c.len, (e[1] - ends(c)[1 - k][1]) / c.len];
        const enters = at(e).some((s) => {
          const far = ends(s).find((v) => Math.hypot(v[0] - e[0], v[1] - e[1]) > 0.01)!;
          return topOf(s) > topOf(c) + 0.5 && !this.kiosk.has(this.upper(s.p, s.q, s.n)) && dot(d, s.n) < -0.3 && dot([far[0] - e[0], far[1] - e[1]], c.n) > 0.1;
        });
        if (enters || meets(e)) continue;
        const faces: Cornice[] = [];
        for (let s = next(e); s && faces.length < 6 && !meets(e); s = next(e)) {
          faces.push(s);
          e = ends(s)[k];
        }
        const end = meets(e);
        if (!end || !faces.length) continue;
        for (const s of faces) {
          const like = [c, end].find((o) => dot(o.n, s.n) > 0.99) ?? (c.foot === undefined ? c : end); // as far out as the one in line with it
          this.ledge(s.p, s.q, s.n, c.hi, null);
          const band = this.cornice[this.cornice.length - 1];
          [band.R, band.foot] = [like.R, like.foot];
          if (band.foot !== undefined) [band.shore, s.shore] = [s.shore, undefined]; // the light at the water on its own face
        }
      }
    }
  }

  /**
   * The cornices along the cliffs' tops, down each one's top a groove, a thread of cyan at its bottom (the user, 22/12:
   * « le trait cyan doit être au milieu de la margelle, en léger renfoncement »); where the ground along the top rises
   * a little (the plateau's edge is not levelled), a cornice stands from the lower end and is that much taller. Each end
   * runs on to meet the next: in line, to the next one's middle (they overlap); turning square, the same and a block over
   * the joint (run on by R the two crossed in a notched plus, the user 22/12); turning by an eighth, by R.
   */
  private cornices(): void {
    // An arcade's parapet running into a taller pavilion goes on along its face to the parapet that starts at its other
    // corner, one ribbon (the user, 23/12: « la continuité du parapet doit être assurée, il doit se fondre dans le pavillon »).
    for (const f of [...this.cornice]) {
      const [a, b] = [f.p, f.q].map((e) => this.joints.get(`${e[0].toFixed(2)},${e[1].toFixed(2)}`) ?? []);
      const c = [...a, ...b].find((o) => o.dug !== undefined && Math.abs(o.n[0] * o.n[1]) > 0.1 && o.hi < f.hi - 0.5);
      if (!c || ![a, b].every((l) => l.some((o) => Math.abs(o.hi - c.hi) < 0.1))) continue;
      const belt: Cornice = { ...f, hi: c.hi, H: c.H, R: c.R, D: c.D, dug: c.dug, skins: undefined, unarch: undefined, wet: undefined };
      this.cornice.push(belt);
      // The other parapet's wall ran on past the corner by its skin: brought back to the ribbon's own, no step under it.
      for (const [e, l] of [[f.p, a], [f.q, b]] as const) for (const o of l) {
        if (o.dug !== undefined || Math.abs(o.hi - c.hi) > 0.1) continue;
        const s = o.p[0] === e[0] && o.p[1] === e[1] ? -1 / o.len : 1 / o.len;
        const d: Point = [(o.q[0] - o.p[0]) * s, (o.q[1] - o.p[1]) * s];
        const dn = d[0] * f.n[0] + d[1] * f.n[1];
        if (dn > 0.2) for (const m of [this.cliff, this.blue]) for (const g of this.parts.get(m) ?? []) {
          const pos = g.getAttribute('position');
          for (let i = 0; i < pos.count; i++) {
            const [x, z] = [pos.getX(i) - e[0], pos.getZ(i) - e[1]];
            const [u, t, over] = [x * d[0] + z * d[1], x * o.n[0] + z * o.n[1], x * f.n[0] + z * f.n[1] - RECESS];
            if (u < 0 || u > 0.5 || t < -0.02 || t > 0.4 || over < 1e-4 || pos.getY(i) > o.hi) continue;
            pos.setX(i, pos.getX(i) - (d[0] * over) / dn);
            pos.setZ(i, pos.getZ(i) - (d[1] * over) / dn);
          }
          pos.needsUpdate = true;
        }
      }
      for (const l of [a, b]) l.push(belt);
    }
    // One height for the whole of a level's balustrade (the user, 22/12: « la balustrade change de niveau sur trois
    // segments successifs : ça ne devrait pas arriver »): the level's own, whatever the worn lip under it.
    // An upper basin's margelle at the ground's own height, a pool's (the user, 22/12: « C'est une piscine, ça doit être au
    // ras du sol »).
    const topOf = (c: Cornice) => Math.round(c.hi / LEVEL_HEIGHT) * LEVEL_HEIGHT + (c.flush ? 0.03 : LIP_H);
    const along = (s: Cornice): [number, number] => [-s.n[1], s.n[0]]; // the contour's way, the plateau (−n) on its left
    const [cw, ch] = [EDGE_W, EDGE_H]; // its top edges softened (steep: a 45° bevel flickered between the floor's and the wall's texture)
    this.roundPavilions(topOf, along);
    // A basin's ledge in line with a cliff's cornice stands out as far as it, and the ledges on from it round the basin: one
    // straight parapet (the user, 22/12: « Ici le raccord n'est pas top »: a jog, one inside the edge and one outside).
    const inLine = (a: Cornice, b: Cornice) => a.n[0] * b.n[0] + a.n[1] * b.n[1] > 0.99;
    const out = this.cornice.filter((c) => c.D > 0 && !c.skins);
    for (const c of out) for (const e of [c.p, c.q]) for (const o of this.joints.get(`${e[0].toFixed(2)},${e[1].toFixed(2)}`) ?? []) {
      if (o.D || o.R || o.flush || o.still || Math.abs(topOf(o) - topOf(c)) > 0.1 || (c.D > 0 && !inLine(c, o))) continue;
      o.R = c.R;
      out.push(o);
    }
    // And a ledge out in the water by a resource takes the ones in line with it along: no step in the parapet half-way down
    // a bank (the user, 22/12: « ce souci de continuité du parapet »).
    const wet = this.cornice.filter((c) => c.foot !== undefined && !c.D && !c.flush);
    for (const c of wet) for (const e of [c.p, c.q]) for (const o of this.joints.get(`${e[0].toFixed(2)},${e[1].toFixed(2)}`) ?? []) {
      if (o.D || o.foot !== undefined || o.still || Math.abs(topOf(o) - topOf(c)) > 0.1 || !inLine(c, o)) continue;
      [o.R, o.foot] = [c.R, c.foot];
      wet.push(o);
    }
    // A basin's sharp tip, its short side no longer than the mitre cut from it: it turned inside out, the next one's end open
    // on a dark face. The two either side run on to where they cross instead, one corner there, its arc wide enough for the
    // groove to turn in, the floor run on under it.
    const tips = new Map<string, number>(); // the arc's radius there
    const key = (e: [number, number]) => `${e[0].toFixed(2)},${e[1].toFixed(2)}`;
    for (const c of [...this.cornice]) {
      if (c.foot === undefined || c.skins || c.flush) continue;
      const [a, b] = [c.p, c.q].map((e) => (this.joints.get(key(e)) ?? []).filter((o) => o !== c));
      if (a.length !== 1 || b.length !== 1) continue;
      const [o, v] = [a[0], b[0]];
      const cross = o.n[0] * v.n[1] - o.n[1] * v.n[0];
      const needs = [[o, c.p, c.q], [v, c.q, c.p]].map(([w, e, f]) => {
        const [n, x, y] = [(w as Cornice).n, e as Point, f as Point];
        const dn = ((x[0] - y[0]) * n[0] + (x[1] - y[1]) * n[1]) / c.len;
        return dn < -0.2 ? ((1 - c.n[0] * n[0] - c.n[1] * n[1]) / -dn) * c.R : 0;
      });
      if (Math.max(...needs) < c.len * 1.5 || Math.abs(cross) < 0.5 || [o, v].some((w) => w.foot === undefined || w.skins || w.flush)) continue;
      const [ro, rv] = [o.n[0] * c.p[0] + o.n[1] * c.p[1], v.n[0] * c.q[0] + v.n[1] * c.q[1]];
      const at: Point = [(ro * v.n[1] - o.n[1] * rv) / cross, (o.n[0] * rv - ro * v.n[0]) / cross];
      for (const [w, e] of [[o, c.p], [v, c.q]] as [Cornice, Point][]) {
        if (key(w.p) === key(e)) w.p = at; else w.q = at;
        w.len = Math.hypot(w.q[0] - w.p[0], w.q[1] - w.p[1]);
        this.joints.delete(key(e));
      }
      this.joints.set(key(at), [o, v]);
      this.cornice.splice(this.cornice.indexOf(c), 1);
      const rho = Math.min(c.R + 0.35, 0.7 * Math.min(o.len, v.len));
      tips.set(key(at), rho);
      const T = rho * Math.tan(Math.acos(Math.max(-1, Math.min(1, o.n[0] * v.n[0] + o.n[1] * v.n[1]))) / 2);
      const [f0, f1] = [o, v].map((w) => {
        const far = key(w.p) === key(at) ? w.q : w.p;
        return new Vector2(at[0] + ((far[0] - at[0]) * T) / w.len, at[1] + ((far[1] - at[1]) * T) / w.len);
      });
      const tip = new Vector2(...at);
      for (const tri of [[tip, f0, f1], [tip, new Vector2(...c.p), new Vector2(...c.q)]]) {
        this.put(new ExtrudeGeometry(new Shape(tri), { depth: 0.14, bevelEnabled: false }).rotateX(Math.PI / 2), this.floors[Math.round(c.hi / LEVEL_HEIGHT)] ?? this.trim, 0, c.hi - 0.025, 0);
      }
    }
    // A bank out in the water turning in square: its arc, tighter than the parapet is wide, turned inside out and cut the
    // thread. As wide as the two sides leave room for.
    for (const [k, near] of this.joints) {
      const bank = near.filter((c) => c.foot !== undefined && !c.flush && !c.skins);
      const [c, o] = bank;
      if (bank.length !== 2 || tips.has(k) || Math.abs(topOf(c) - topOf(o)) > 0.1 || Math.abs(c.R - o.R) > 1e-3) continue;
      if (Math.abs(c.n[0] * o.n[0] + c.n[1] * o.n[1]) > 0.2) continue;
      const far = key(o.p) === k ? o.q : o.p;
      const e = key(o.p) === k ? o.p : o.q;
      if ((far[0] - e[0]) * c.n[0] + (far[1] - e[1]) * c.n[1] < 0) continue; // turning out: its arc is wide enough
      let rho = Math.min(c.R + 0.35, 0.75 * Math.min(c.len, o.len));
      if (rho < 0.6) continue; // a side too short for the thread to turn in: its mitre is clean
      // A side turning square again at its other end: the two arcs share it, or they crossed there and left an open end.
      for (const w of [c, o]) {
        const f = key(w.p) === k ? key(w.q) : key(w.p);
        const v = (this.joints.get(f) ?? []).find((u) => u !== w && Math.abs(topOf(u) - topOf(w)) < 0.1 && Math.abs(u.n[0] * w.n[0] + u.n[1] * w.n[1]) < 0.2);
        if (!v || tips.has(f) || rho + Math.min(0.6, 0.45 * Math.min(w.len, v.len)) <= w.len) continue;
        rho = Math.min(rho, 0.65 * w.len);
        tips.set(f, 0.35 * w.len);
      }
      tips.set(k, rho);
    }
    // A pavilion's ring, its side on the water standing out as far as the others.
    for (const c of this.cornice) if (c.ring) for (const e of [c.p, c.q]) for (const o of this.joints.get(`${e[0].toFixed(2)},${e[1].toFixed(2)}`) ?? []) {
      if (!o.flush && Math.abs(topOf(o) - topOf(c)) < 0.1) c.R = Math.max(c.R, o.R);
    }
    // The corners turned in an arc (the user, 22/12: « continuité souples (pas d'angle brusque, toujours de l'arrondi) »):
    // the two cut short by T, the arc between drawn once, from the one whose contour runs into the corner.
    const arcs: { c: Cornice; e: [number, number]; d: [number, number]; dO: [number, number]; o: Cornice; T: number; rho: number; close?: boolean; done?: boolean }[] = [];
    const curve = (c: Cornice, o: Cornice, d: [number, number], e: [number, number]) => {
      // Not a kiosk's: the pavilion keeps its square roof (V1, « OK pour ce bâtiment »).
      if (this.kiosk.has(this.upper(c.p, c.q, c.n)) || Math.abs(o.R - c.R) > 1e-3 || Math.abs((o.foot ?? o.hi - 0.04) - (c.foot ?? c.hi - 0.04)) > 0.3) return null;
      const th = Math.acos(Math.max(-1, Math.min(1, c.n[0] * o.n[0] + c.n[1] * o.n[1])));
      if (th < 0.2 || th > Math.PI * 0.55) return null; // in line, or turning back sharp (blunted, below)
      if (c.skins && o.skins && th < 1) return null; // level 3's skins meet square on their mitre: the cornice as they
      const tan = Math.tan(th / 2);
      const rho = tips.get(key(e)) ?? Math.min(0.6, (0.45 * Math.min(c.len, o.len)) / tan);
      if (rho < 0.35) return null;
      const far = Math.hypot(o.q[0] - e[0], o.q[1] - e[1]) < 0.01 ? o.p : o.q;
      const dO: [number, number] = [(e[0] - far[0]) / o.len, (e[1] - far[1]) / o.len];
      return { c, e, d, dO, o, T: rho * tan, rho, close: tips.has(key(e)) };
    };
    // Level 3's walls follow its parapet's arcs (the user, 22/12: « Le mur doit suivre les ondulations du parapet », « un
    // mur plein qui suit l'ondulation »): round the outside of one, a skin is cut short where the arc begins, its arch
    // filled in if the cut reaches it (a plain pier at the corner), and the wall swept round the arc under the parapet.
    const follows = (c: Cornice, o: Cornice) => !!c.skins && !!o.skins && !c.wet && !o.wet;
    for (const c of this.cornice) {
      if (!c.unarch) continue;
      const d: [number, number] = [(c.q[0] - c.p[0]) / c.len, (c.q[1] - c.p[1]) / c.len];
      for (const [e, dd] of [[c.p, [-d[0], -d[1]]], [c.q, d]] as [number, number][][]) {
        const near = (this.joints.get(`${e[0].toFixed(2)},${e[1].toFixed(2)}`) ?? []).filter((o) => o !== c && Math.abs(topOf(o) - topOf(c)) < 0.1);
        const o = near[0];
        if (near.length !== 1 || !follows(c, o)) continue;
        const [tc, to] = [along(c), along(o)];
        const oIn = Math.hypot(o.q[0] - e[0], o.q[1] - e[1]) < 0.01 === (to[0] * (o.q[0] - o.p[0]) + to[1] * (o.q[1] - o.p[1]) > 0);
        if (oIn === (tc[0] * dd[0] + tc[1] * dd[1] > 0)) continue;
        const a = curve(c, o, dd, e);
        if (a && dd[0] * o.n[0] + dd[1] * o.n[1] > 0.2 && a.T > c.len / 2 - Math.min(0.31, c.len * 0.31) - 0.02) {
          c.unarch();
          c.unarch = undefined;
          break;
        }
      }
    }
    // At a sharp corner, where each one's thread stops short of the two grooves' crossing (below).
    const chamfers: { c: Cornice; e: [number, number]; k: [number, number] }[] = [];
    for (const c of this.cornice) {
      const top = topOf(c);
      const foot = c.foot ?? (c.low ?? c.hi) - 0.04;
      const [t0, t1] = [c.R - LIP_W, c.R];
      const M = c.R - LIP_W / 2;
      const [g0, g1] = [M - GROOVE_W / 2, M + GROOVE_W / 2];
      // How far past an end (`d` the way out of it) a point `t` off the face runs: to the joint's mitre with the next
      // one (the user, 22/12: « se poursuivre de manière fondue, éviter les deux blocs qui se superposent »), so the two
      // meet in one piece, groove to groove; in line, flush; at a free end, over the skin's end.
      // Its partners: those whose contour (walked with their plateau on the left) runs on from c's at e, each cut a line
      // u = k t + m. Two at a corner shared by four (two plateaus touching there, Codex 22/12): over its plateau c meets
      // the one round its own plateau's corner, over the low ground the one round the low ground's: the nearer cut of
      // the two, both sides agreeing. Where three or more meet, none runs past the corner (two overlapped there).
      const run = (e: [number, number], d: [number, number]): [number, number][] => {
        const key = `${e[0].toFixed(2)},${e[1].toFixed(2)}`;
        const spout = this.spout.get(key);
        if (spout && Math.abs(spout.hi - c.hi) < 0.3) return [[0, SPOUT_ENDS[c.n[0] * spout.n[0] + c.n[1] * spout.n[1] > 0.99 ? 0 : 1]]];
        const tc = along(c);
        const into = tc[0] * d[0] + tc[1] * d[1] > 0; // c's contour runs into e
        const near = (this.joints.get(key) ?? []).filter((o) => o !== c && Math.abs(topOf(o) - top) < 0.1);
        const cuts: [number, number][] = near.length > 1 ? [[0, 0]] : [];
        for (const o of near) {
          const to = along(o);
          const oIn = Math.hypot(o.q[0] - e[0], o.q[1] - e[1]) < 0.01 === (to[0] * (o.q[0] - o.p[0]) + to[1] * (o.q[1] - o.p[1]) > 0);
          if (oIn === into) continue; // one in, one out
          // Turning in (the other's face ahead): its skin kept off the far side of the other's wall, where an upper basin's
          // thin bank has its water, not the plateau's fill (the user, 22/12: the cascade's channel).
          const din = d[0] * o.n[0] + d[1] * o.n[1];
          if (c.skins && din < -0.2) {
            for (const g of c.skins) {
              const pos = g.getAttribute('position');
              for (let i = 0; i < pos.count; i++) {
                const [px, pz] = [pos.getX(i) - e[0], pos.getZ(i) - e[1]];
                const behind = -(px * o.n[0] + pz * o.n[1]);
                if (behind > 1e-4 && px * d[0] + pz * d[1] > -0.5) {
                  pos.setX(i, pos.getX(i) - (d[0] * behind) / -din);
                  pos.setZ(i, pos.getZ(i) - (d[1] * behind) / -din);
                }
              }
              pos.needsUpdate = true;
            }
          }
          const a = near.length === 1 ? curve(c, o, d, e) : null;
          if (a) {
            if (into) arcs.push(a);
            return [[0, -a.T]];
          }
          const dn = d[0] * o.n[0] + d[1] * o.n[1];
          const nn = c.n[0] * o.n[0] + c.n[1] * o.n[1];
          // Level 3's, standing out further than the other (its skin thicker, a straight face by one in biais): kept
          // behind the other's face, its skin too (the user, 22/12: « J'ai dit "pas de porte à faux" »).
          // As thick as the other (two of level 3's skins at a corner in biais): both cut on the other's face, they meet
          // on the corner's mitre, neither standing past it.
          if (c.skins && o.R < c.R + 1e-3 && dn > 0.2) {
            if (o.R < c.R - 1e-3) cuts.push([-nn / dn, o.R / dn]);
            for (const g of c.skins) {
              const pos = g.getAttribute('position');
              for (let i = 0; i < pos.count; i++) {
                const [px, pz] = [pos.getX(i) - e[0], pos.getZ(i) - e[1]];
                const over = px * o.n[0] + pz * o.n[1] - o.R;
                if (over > 1e-4 && px * d[0] + pz * d[1] > -0.5) {
                  pos.setX(i, pos.getX(i) - (d[0] * over) / dn);
                  pos.setZ(i, pos.getZ(i) - (d[1] * over) / dn);
                }
              }
              pos.needsUpdate = true;
            }
          }
          // Where this one's offset from its face, less its reach, is the other's: (u d + t n)·n_o − R_o = t − R_c.
          const k = Math.abs(dn) < 0.2 ? 0 : (1 - nn) / dn;
          if (k > 1.5) {
            // A sharp corner (an eighth's turn back): the mitre ran out in a long point (the user, 22/12: « Pas de pointe
            // comme ça »). Both blunted on the one plane across the corner's bisector, R out from it.
            const [bx, bz] = [c.n[0] + o.n[0], c.n[1] + o.n[1]];
            const bl = Math.hypot(bx, bz);
            const [db, nb] = [(d[0] * bx + d[1] * bz) / bl, (c.n[0] * bx + c.n[1] * bz) / bl];
            // Past the point where the two grooves' middles cross by half the margelle, so the thread turns there in an
            // elbow down the parapet's middle (the user, 22/12: « faire un coude pour rester au milieu du parapet »).
            const B = Math.max(c.R, ((c.R - LIP_W / 2) * bl) / (1 + nn) + LIP_W / 2);
            cuts.push([-nb / db, B / db]);
            // And on the mitre: running on to the plane alone, each stood over the other's groove (the user, 22/12:
            // « l'encoche cyan s'arrête »), the two grooves now meeting in a V.
            cuts.push([k, (o.R - c.R) / dn]);
            // The skins under it to that end, in one block flush with their faces (once, from the one running in): cut short
            // on the plane alone, the two skins' ends lay one on the other there, a dark streak (the user, 22/12: « ombre
            // bizarre »), and the cornice stood out over them.
            if (c.skins && o.skins && into && B > c.R + 1e-3) {
              const lo = Math.min(...c.skins.map((g) => { const p = g.getAttribute('position'); let m = Infinity; for (let i = 0; i < p.count; i++) m = Math.min(m, p.getY(i)); return m; }));
              const [ux, uz] = [bx / bl, bz / bl];
              const at = (n: [number, number], r: number, s: number): [number, number] => {
                const det = n[0] * uz - n[1] * ux;
                return [e[0] + (r * uz - n[1] * s) / det, e[1] + (n[0] * s - r * ux) / det];
              };
              const sh = new Shape();
              [at(c.n, c.R, c.R), at(c.n, c.R, B), at(o.n, o.R, B), at(o.n, o.R, c.R)].forEach(([x, z], i) => (i ? sh.lineTo(x, z) : sh.moveTo(x, z)));
              sh.closePath();
              const g = new ExtrudeGeometry(sh, { depth: c.hi - lo, bevelEnabled: false }).rotateX(Math.PI / 2);
              this.put(g, this.floors[3] ?? this.cliff, 0, c.hi, 0);
            }
            // The cyan's elbow cut across, a short segment square to the corner's bisector instead of the two threads' V (the
            // user, 22/12: « Le cyan ne doit pas faire une pointe, mais un segment intermédiaire »): each thread stops on that
            // line, the grooves' V past it filled to the top, the segment laid along it.
            const [Mc, Mo] = [c.R - LIP_W / 2, o.R - LIP_W / 2];
            const S = (Math.min(Mc, Mo) * bl) / (1 + nn) - 0.11 * Math.tan(Math.acos(Math.max(-1, Math.min(1, nn))) / 2);
            chamfers.push({ c, e, k: [-nb / db, S / db] });
            if (into) {
              const [ux, uz] = [bx / bl, bz / bl];
              const on = (n: [number, number], r: number, s: number): [number, number] => { // p·n = r on p·u = s, from e
                const det = n[0] * uz - n[1] * ux;
                return [e[0] + (r * uz - n[1] * s) / det, e[1] + (n[0] * s - r * ux) / det];
              };
              const meet = (r1: number, r2: number): [number, number] => { // p·c.n = r1 and p·o.n = r2
                const det = c.n[0] * o.n[1] - c.n[1] * o.n[0];
                return [e[0] + (r1 * o.n[1] - c.n[1] * r2) / det, e[1] + (c.n[0] * r2 - r1 * o.n[0]) / det];
              };
              const [w, gd] = [GROOVE_W / 2, GROOVE_D + 0.002];
              const slab = (pts: [number, number][], depth: number, y: number, m: Material) => {
                const sh = new Shape();
                pts.forEach(([x, z], i) => (i ? sh.lineTo(x, z) : sh.moveTo(x, z)));
                sh.closePath();
                this.put(new ExtrudeGeometry(sh, { depth, bevelEnabled: false }).rotateX(Math.PI / 2), m, 0, y, 0);
              };
              slab([on(c.n, Mc - w, S), meet(Mc - w, Mo - w), on(o.n, Mo - w, S), on(o.n, Mo + w, S), meet(Mc + w, Mo + w), on(c.n, Mc + w, S)],
                gd, top, Math.round(c.hi / LEVEL_HEIGHT) === 3 && this.inN3(c.p, c.q, c.n) ? this.floors[3] : this.trim);
              const [a1, a2] = [on(c.n, Mc, S), on(o.n, Mo, S)];
              const h = (GROOVE_W - 0.02) / 2;
              slab([[a1[0] - ux * h, a1[1] - uz * h], [a2[0] - ux * h, a2[1] - uz * h], [a2[0] + ux * h, a2[1] + uz * h], [a1[0] + ux * h, a1[1] + uz * h]],
                0.006, top + 0.002, this.cyan);
            }
            // Level 3's skin on the same plane: two skins running on past the point stood out of each other in teeth.
            for (const g of c.skins ?? []) {
              const pos = g.getAttribute('position');
              for (let i = 0; i < pos.count; i++) {
                const [px, pz] = [pos.getX(i) - e[0], pos.getZ(i) - e[1]];
                const over = (px * bx + pz * bz) / bl - B;
                if (over > 1e-4 && px * d[0] + pz * d[1] > -0.5) {
                  pos.setX(i, pos.getX(i) - (d[0] * over) / db);
                  pos.setZ(i, pos.getZ(i) - (d[1] * over) / db);
                }
              }
              pos.needsUpdate = true;
            }
          } else cuts.push(Math.abs(dn) < 0.2 ? [0, 0] : [k, (o.R - c.R) / dn]);
        }
        // A free end by a landing's level parapet stops on its middle line, under it (the user, 22/12: « Il y a toujours
        // un trou ici »: the two meet, no gap, no end through it).
        for (const { o, m, len, end, joined } of cuts.length ? [] : this.stops) {
          const [ex, ez] = [e[0] - o[0], e[1] - o[1]];
          const along = ex * m[1] - ez * m[0];
          const dm = d[0] * m[0] + d[1] * m[1];
          if (Math.abs(ex * m[0] + ez * m[1]) > 0.6 || along < -0.3 || along > len + 0.3 || Math.abs(dm) < 0.3) continue;
          const axis: [number, number] = [-(c.n[0] * m[0] + c.n[1] * m[1]) / dm, -(ex * m[0] + ez * m[1]) / dm];
          // And no further than the parapet's cut end: the two meet in one corner, thread to thread.
          const dr = d[0] * m[1] - d[1] * m[0];
          if (end === undefined || dr < 0.05) return [axis];
          const square: [number, number] = [-(c.n[0] * m[1] - c.n[1] * m[0]) / dr, (end - along) / dr];
          return joined ? [square] : [axis, square];
        }
        // A free end against a taller building's face in biais turns with it, cut on its plane, into it (the user, 22/12:
        // « Il faut que la corniche tourne et termine dans le bâtiment »): run on square it stood out past it in the air.
        if (!cuts.length) for (const o of this.joints.get(key) ?? []) {
          if (o === c || topOf(o) < top + 0.5) continue;
          const far = Math.hypot(o.q[0] - e[0], o.q[1] - e[1]) < 0.01 ? o.p : o.q;
          const [dn, nn] = [d[0] * o.n[0] + d[1] * o.n[1], c.n[0] * o.n[0] + c.n[1] * o.n[1]];
          if (dn < -0.3 && (far[0] - e[0]) * c.n[0] + (far[1] - e[1]) * c.n[1] > 0.1) return [[-nn / dn, 0.03]];
        }
        // A low bank's end under the upper ground's in line with it: on to that one's own cut, no slit between the two.
        if (!cuts.length && c.foot !== undefined) for (const s of this.joints.get(key) ?? []) {
          if (s.foot === undefined || topOf(s) < top + 0.5 || !inLine(c, s)) continue;
          const o = this.joints.get(key)!.find((v) => v !== s && Math.abs(topOf(v) - topOf(s)) < 0.1);
          const dn = o ? -d[0] * o.n[0] - d[1] * o.n[1] : 0;
          if (o && Math.abs(dn) > 0.2) return [[-(1 - s.n[0] * o.n[0] - s.n[1] * o.n[1]) / dn, (s.R - o.R) / dn]];
        }
        // A free end runs over its skin's end only: with no skin it stood out past the corner in a point (the user, 22/12:
        // « Pas de pointe comme ça »).
        if (cuts.length) return cuts;
        // By a stair's post, no further than its far faces: run on past its middle, its end's corner stood out of them (the
        // user, 23/12: « il reste cette mauvaise jonction »). Not where it runs in beside the post, past its middle's reach.
        const end = Math.max(0.02, c.D);
        let kept = end;
        for (const { at: [x, z], u: [ux, uz] } of this.piers) {
          if (Math.hypot(e[0] - x, e[1] - z) > 0.3) continue;
          for (const [ax, az] of [[ux, uz], [-uz, ux]]) for (const t of [t0, t1]) {
            const da = d[0] * ax + d[1] * az;
            if (Math.abs(da) > 0.05) kept = Math.min(kept, (Math.sign(da) * (PIER - 0.01) - (e[0] + c.n[0] * t - x) * ax - (e[1] + c.n[1] * t - z) * az) / da);
          }
        }
        return [[0, kept > 0 ? kept : end]];
      };
      const d: [number, number] = [(c.q[0] - c.p[0]) / c.len, (c.q[1] - c.p[1]) / c.len];
      const [ca, cb] = [run(c.p, [-d[0], -d[1]]), run(c.q, d)];
      const cut = (cs: [number, number][]) => (t: number) => Math.min(...cs.map(([k, m]) => k * t + m));
      const [ra, rb] = [cut(ca), cut(cb)];
      // The profile across (t off the face, y up), the groove down its middle, drawn along z from p (0) to q (len).
      const outline: [number, number][] = [[t0, foot], [t1, foot], [t1, top - ch], [t1 - cw, top], [g1, top], [g1, top - GROOVE_D],
        [g0, top - GROOVE_D], [g0, top], [t0 + cw, top], [t0, top - ch]];
      // Where an end's cut bends (two cuts crossing), the profile is split and each strip extruded apart: its end planar.
      const bends: number[] = [];
      for (const cs of [ca, cb]) for (const [k1, m1] of cs) for (const [k2, m2] of cs) {
        if (k1 === k2) continue;
        const t = (m2 - m1) / (k1 - k2);
        if (Math.abs(cut(cs)(t) - (k1 * t + m1)) < 1e-6) bends.push(t);
      }
      const extrude = (outline: [number, number][], m: Material, rA = ra, rB = rb, lift?: (u: number) => number) => {
        const ts = outline.map((v) => v[0]);
        const [lo0, hi0] = [Math.min(...ts), Math.max(...ts)];
        const cuts = [lo0, ...bends.filter((t) => t > lo0 + 1e-3 && t < hi0 - 1e-3), hi0].sort((x, y) => x - y);
        for (let s = 0; s + 1 < cuts.length; s++) {
          const [lo, hi] = [cuts[s], cuts[s + 1]];
          if (hi - lo < 1e-3) continue;
          let poly = outline;
          for (const [edge, keep] of [[lo, (t: number) => t >= lo], [hi, (t: number) => t <= hi]] as const) {
            const out: [number, number][] = [];
            poly.forEach((v, i) => {
              const w = poly[(i + 1) % poly.length];
              if (keep(v[0])) out.push(v);
              if (keep(v[0]) !== keep(w[0])) out.push([edge, v[1] + ((w[1] - v[1]) * (edge - v[0])) / (w[0] - v[0])]);
            });
            poly = out;
          }
          if (poly.length < 3) continue;
          const sh = new Shape();
          poly.forEach(([t, y], i) => (i ? sh.lineTo(t, y) : sh.moveTo(t, y)));
          sh.closePath();
          this.cornicePiece(c, sh, d, rA, rB, m, lift);
        }
      };
      // Level 3's balustrade in its mosaic in the validated look, so wall, balustrade and floor meet.
      extrude(outline, Math.round(c.hi / LEVEL_HEIGHT) === 3 && this.inN3(c.p, c.q, c.n) ? this.floors[3] : this.trim);
      if (c.dug !== undefined && Math.abs(c.n[0] * c.n[1]) > 0.1) { // its cut corner's, under the parapet to its end
        const p = dugProfiles(c.dug, foot);
        extrude(p.sill, this.trim);
        extrude(p.wall, this.cliff);
      }
      // The thread at the groove's bottom, cut as the stone across its whole width (a straight end at M stood out of
      // the stone on a cut in biais, Codex 22/12).
      const y0 = top - GROOVE_D;
      const elbow = (e: [number, number], cs: [number, number][]) => cut([...cs, ...chamfers.filter((h) => h.c === c && Math.hypot(h.e[0] - e[0], h.e[1] - e[1]) < 0.01).map((h) => h.k)]);
      extrude([[g0 + 0.01, y0], [g1 - 0.01, y0], [g1 - 0.01, y0 + 0.012], [g0 + 0.01, y0 + 0.012]], this.cyan, elbow(c.p, ca), elbow(c.q, cb));
      // The light at the water, its ends cut and its corners turned as the parapet's over it.
      const lightAt = (s: Cornice) => (s.foot === undefined ? 0 : s.R) + 0.05;
      const light = (s: Cornice): [number, number][] => [[-0.02, -0.0175], [0.02, -0.0175], [0.02, 0.0175], [-0.02, 0.0175]].map(([t, y]) => [lightAt(s) + t, s.shore! + y]);
      // To the end where the parapet turns off onto the ground, the water's edge running on under it.
      const lit = (e: Point, f: (t: number) => number) => (this.joints.get(key(e))!.some((o) => o !== c && o.shore === undefined && Math.abs(topOf(o) - top) < 0.1) ? () => 0 : f);
      if (c.shore !== undefined) extrude(light(c), this.cyan, lit(c.p, ra), lit(c.q, rb));
      // Set back into the water by a resource, the floor runs on to it over the strip between, down to the basin's floor
      // (the user, 22/12: « il faut continuer le carrelage », « sans interruption jusqu'au parapet »): swept with it, its
      // ends and corners cut as its own.
      // A pool's margelle flush with the ground: the floor's own height over a corner's dip behind its arc (with the parapet
      // gone, a hole there, the user 22/12: « Petit trou dans le sol? »).
      const strip: [number, number][] | null = c.flush ? [[-0.5, c.hi - 0.3], [0, c.hi - 0.3], [0, c.hi - 0.006], [-0.5, c.hi - 0.006]]
        : c.foot !== undefined && t0 > 0.01 && !c.skins ? [[-0.3, foot], [t0, foot], [t0, c.hi - 0.02], [-0.3, c.hi - 0.02]] : null; // under the ground's edge and its relief, so a corner's arc leaves no gap
      const stripMat = this.floors[Math.max(0, Math.min(3, Math.round(c.hi / LEVEL_HEIGHT)))] ?? this.trim;
      // Its flank under the floor in the parapet's marble, not the floor's tiles: seen where a run in the water ends.
      const under: typeof strip = strip && !c.flush ? strip.map(([t, y]) => [t - 0.001, Math.min(y, c.hi - 0.14)]) : null;
      if (strip && under) for (const v of strip) v[1] = Math.max(v[1], c.hi - 0.14);
      const strips: [[number, number][], Material][] = [...(strip ? [[strip, stripMat] as [[number, number][], Material]] : []), ...(under ? [[under, this.trim] as [[number, number][], Material]] : [])];
      // Sloping from joint to joint, at each the mean of the two it joins: each at its own height, their ends stood out of
      // the floor in dark dashes.
      const [e0, e1] = [c.p, c.q].map((e) => {
        const at = c.flush ? [c] : (this.joints.get(`${e[0].toFixed(2)},${e[1].toFixed(2)}`) ?? [c]).filter((o) => o.foot !== undefined && !o.flush && Math.abs(o.hi - c.hi) < 0.4);
        return at.length ? at.reduce((t, o) => t + o.hi, 0) / at.length - c.hi : 0;
      });
      const flat = Math.min(0.6, 0.45 * c.len); // level where a corner's arc may take over (curve())
      for (const [o, m] of strips) extrude(o, m, ra, rb, (u) => e0 + (e1 - e0) * Math.max(0, Math.min(1, (u - flat) / (c.len - 2 * flat))));
      for (const a of arcs) if (a.c === c && !a.done) {
        a.done = true;
        const lift = a.e[0] === c.p[0] && a.e[1] === c.p[1] ? e0 : e1;
        for (const [o, m] of strips) this.cornerArc(a, o.map(([t, y]) => [t, y + lift]), m);
        const ft = Math.min(foot, a.o.foot ?? (a.o.low ?? a.o.hi) - 0.04);
        // A basin's wall keeps its square corner: outside the arc it is topped in the parapet's marble, not the floor's tiles in
        // a dark wedge; inside one standing out over the water, the floor runs on to the arc (a hole there).
        const turn = a.d[0] * a.o.n[0] + a.d[1] * a.o.n[1];
        const both = (test: (s: Cornice) => boolean) => test(c) && test(a.o);
        // In the validated look, it turns with it, down to the basin's floor (the user, 23/12: « Le soubassement du parapet dans
        // le bassin doit précisément suivre les courbes du parapet »).
        if (c.shore !== undefined && a.o.shore !== undefined) this.cornerArc(a, light(c), this.cyan);
        const turned = this.roundBank(a, turn > 0);
        const [cap, over] = turned && turn > 0.2 ? [] : turn > 0.2 && both((s) => !s.R && s.foot === undefined && !s.skins) ? [this.trim, Math.max(c.hi, a.o.hi) + 0.05] // the floor's relief
          : turn < -0.2 && both((s) => s.R > LIP_W - 0.02 && s.low !== undefined) ? [stripMat, Math.min(c.low!, a.o.low!)] : [];
        if (cap && over !== undefined) {
          const [f0, f1] = [a.d, a.dO].map((v) => new Vector2(a.e[0] - v[0] * a.T, a.e[1] - v[1] * a.T));
          const g = new ExtrudeGeometry(new Shape([new Vector2(...a.e), f0, f1]), { depth: over - ft, bevelEnabled: false }).rotateX(Math.PI / 2);
          this.put(g, cap, 0, over, 0);
        }
        this.cornerArc(a, outline.map(([t, y]) => [t, y === foot ? ft : y]), Math.round(c.hi / LEVEL_HEIGHT) === 3 && this.inN3(c.p, c.q, c.n) ? this.floors[3] : this.trim);
        this.cornerArc(a, [[g0 + 0.01, y0], [g1 - 0.01, y0], [g1 - 0.01, y0 + 0.012], [g0 + 0.01, y0 + 0.012]], this.cyan);
        const lo = c.dug ?? a.o.dug;
        if (lo !== undefined) {
          this.turned.set(key(a.e), a.T);
          const p = dugProfiles(lo, ft);
          this.cornerArc(a, p.sill, this.trim);
          this.cornerArc(a, p.wall, this.cliff);
        }
        if (follows(c, a.o)) {
          const skins = [...c.skins!, ...a.o.skins!];
          if (a.d[0] * a.o.n[0] + a.d[1] * a.o.n[1] > 0.2) {
            for (const [ss, dir] of [[c.skins!, a.d], [a.o.skins!, a.dO]] as [BufferGeometry[], [number, number]][]) for (const g of ss) {
              const pos = g.getAttribute('position');
              for (let i = 0; i < pos.count; i++) {
                const past = (pos.getX(i) - a.e[0]) * dir[0] + (pos.getZ(i) - a.e[1]) * dir[1] + a.T;
                if (past > 1e-4) pos.setXYZ(i, pos.getX(i) - dir[0] * past, pos.getY(i), pos.getZ(i) - dir[1] * past);
              }
              pos.needsUpdate = true;
            }
          }
          const lo = Math.min(...skins.map((g) => { const p = g.getAttribute('position'); let m = Infinity; for (let i = 0; i < p.count; i++) m = Math.min(m, p.getY(i)); return m; }));
          this.cornerArc(a, [[0, lo], [c.R, lo], [c.R, ft], [0, ft]], this.floors[3] ?? this.cliff);
        }
      }
    }
  }

  /**
   * The corner where a landing's level parapet (its thread's end `o`, its way `r`) and a cliff's cornice (its way `c`)
   * come together in a sharp point: one block from `back` short of `o`, in one piece to its blunt end (the user, 22/12: « Il y
   * a un petit accroc dans le parapet, ici »), its top at `top`, `drop` taller over a slope. The thread turns across it square to the parapet, upright on
   * the screen, sunk in the same groove (« Le segment intermédiaire de la bordure cyan doit être vertical. Il doit être
   * dans un renfoncement »).
   */
  private railCorner(o: [number, number], r: [number, number], c: [number, number], back: number, top: number, stone: Material, drop = 0): void {
    const cos = c[0] * r[0] + c[1] * r[1];
    const across = [(cos * r[0] - c[0]), (cos * r[1] - c[1])];
    const l = Math.hypot(across[0], across[1]);
    const [t, w, g, h] = [l / cos, RAIL_W / 2, GROOVE_W / 2, LIP_W / 2];
    const at = ([s, m]: number[]) => new Vector2(o[0] + r[0] * s + (across[0] / l) * m, o[1] + r[1] * s + (across[1] / l) * m);
    const line = (s: number, off: number) => -s * t + off / cos; // the cornice's thread, and `off` outside it
    const turn = -0.25; // where the thread turns
    const E = turn + h;
    const B = 0.05; // the end's two edges blunted
    const slab = (pts: number[][], depth: number, y: number, m: Material, tops?: number[][]) => {
      const geo = new ExtrudeGeometry(new Shape(pts.map(at)), { depth, bevelEnabled: false });
      const pos = geo.getAttribute('position');
      if (tops) for (let i = 0; i < pos.count; i++) {
        if (pos.getZ(i) > 1e-4) continue;
        const k = pts.findIndex((p) => at(p).distanceTo(new Vector2(pos.getX(i), pos.getY(i))) < 1e-4);
        if (tops[k]) pos.setXY(i, ...(at(tops[k]).toArray() as [number, number]));
      }
      geo.rotateX(Math.PI / 2).computeVertexNormals();
      this.put(geo, m, 0, y, 0);
    };
    const rim = (e: number) => [[-back, e - w], [E - B - e / 2, e - w], [E - e, B - w + e / 2], [E - e, line(E, h) - B - e / 2], [E - B - e / 2, line(E - B, h) - e], [-back, line(-back, h - e)]];
    slab(rim(0), RAIL_H - EDGE_H, top - EDGE_H, stone);
    if (drop) slab([[-back, -w], [E - B, -w], [E, B - w], [E, w - B], [E - B, w], [-back, w]], drop, top - RAIL_H, stone); // under the parapet alone
    slab([...rim(0), [-back, line(-back, g)], [turn + g, line(turn + g, g)], [turn + g, -g], [-back, -g]], EDGE_H, top, stone, rim(EDGE_W));
    slab([[-back, g], [turn - g, g], [turn - g, line(turn - g, -g)], [-back, line(-back, -g)]], EDGE_H, top, stone);
    const k = g - 0.01;
    slab([[-back, -k], [turn + k, -k], [turn + k, line(turn + k, k)], [-back, line(-back, k)], [-back, line(-back, -k)], [turn - k, line(turn - k, -k)], [turn - k, k], [-back, k]],
      EDGE_H - GROOVE_D + 0.012, top - GROOVE_D + 0.012, this.cyan);
  }

  /**
   * A basin's wall under its parapet's arc `a`, swept round it from the ground to the basin's floor. Round a corner of the
   * bank (`out`), the ground's corner is cut back under the parapet, the water and its floor run on to there. False: left
   * square (its wall is the parapet itself, standing in the water, or another level's cliff stands on that corner).
   */
  private roundBank(a: Parameters<PoolRooms['cornerArc']>[0], out: boolean): boolean {
    const { c, o, e, d, dO, T } = a;
    if (c.shore === undefined || o.shore === undefined || c.foot !== undefined || o.foot !== undefined || c.skins || o.skins) return false;
    if (this.joints.get(`${e[0].toFixed(2)},${e[1].toFixed(2)}`)!.length !== 2) return false;
    const bed = Math.min(c.shore, o.shore) - 0.03 - SUNK;
    const top = Math.max(c.hi, o.hi);
    this.cornerArc(a, [[-0.02, bed], [0, bed], [0, top], [-0.02, top]], this.cliff);
    if (!out) return true;
    const f: Point[] = [d, dO].map((v) => [e[0] - v[0] * T, e[1] - v[1] * T]);
    // The arc's middle, on the corner's bisector: every level piece's corner there moved to it, the faces' to the arc's ends.
    const [bx, bz] = [c.n[0] + o.n[0], c.n[1] + o.n[1]];
    const b = Math.hypot(bx, bz);
    const cos = b / 2; // of half the turn
    const back = a.rho * (1 / cos - 1);
    const mid: Point = [e[0] - (bx / b) * back, e[1] - (bz / b) * back];
    for (const g of this.bank) {
      const pos = g.getAttribute('position');
      for (let i = 0; i < pos.count; i += 3) for (let k = 0; k < 3; k++) {
        const j = i + k;
        if (Math.abs(pos.getX(j) - e[0]) > 0.002 || Math.abs(pos.getZ(j) - e[1]) > 0.002 || pos.getY(j) > top + 0.3 || pos.getY(j) < bed - 0.05) continue;
        const ys = [0, 1, 2].map((m) => pos.getY(i + m));
        const flat = Math.max(...ys) - Math.min(...ys) < 0.3;
        // A face of c's or of o's: the one its other corners lie along.
        const off = (s: Cornice) => Math.max(...[0, 1, 2].map((m) => Math.abs((pos.getX(i + m) - e[0]) * s.n[0] + (pos.getZ(i + m) - e[1]) * s.n[1])));
        const to = flat ? mid : off(c) < 0.01 ? f[0] : off(o) < 0.01 ? f[1] : null;
        if (to) pos.setXYZ(j, to[0], pos.getY(j), to[1]);
      }
      pos.needsUpdate = true;
    }
    return true;
  }

  /**
   * A cornice's profile (t off the face, y up) swept round a corner's arc: from c's face T short of the joint e (`d` out
   * of c there) to o's T short of it (`dO` out of o), the face an arc of radius rho tangent to both.
   */
  private cornerArc(a: { c: Cornice; e: [number, number]; d: [number, number]; dO: [number, number]; o: Cornice; T: number; rho: number; close?: boolean },
    poly: [number, number][], m: Material): void {
    const { c, o, e, d, dO, T, rho } = a;
    const F0: [number, number] = [e[0] - d[0] * T, e[1] - d[1] * T];
    const F1: [number, number] = [e[0] - dO[0] * T, e[1] - dO[1] * T];
    // The centre, rho off c's face on the side where o's end of the arc lies as far.
    let s = 1;
    const cen = (k: number): [number, number] => [F0[0] + k * rho * c.n[0], F0[1] + k * rho * c.n[1]];
    if (Math.abs(Math.hypot(cen(-1)[0] - F1[0], cen(-1)[1] - F1[1]) - rho) < Math.abs(Math.hypot(cen(1)[0] - F1[0], cen(1)[1] - F1[1]) - rho)) s = -1;
    const C = cen(s);
    const D = Math.atan2(c.n[0] * o.n[1] - c.n[1] * o.n[0], c.n[0] * o.n[0] + c.n[1] * o.n[1]); // n turned from c's to o's
    const N = 8;
    const ring = (i: number): [number, number][] => {
      const f = (D * i) / N;
      const n: [number, number] = [c.n[0] * Math.cos(f) - c.n[1] * Math.sin(f), c.n[0] * Math.sin(f) + c.n[1] * Math.cos(f)];
      const F: [number, number] = [C[0] - s * rho * n[0], C[1] - s * rho * n[1]];
      return poly.map(([t]) => (a.close && s > 0 ? Math.min(t, rho) : t)).map((t) => [F[0] + n[0] * t, F[1] + n[1] * t]); // `close`: never past its centre
    };
    const pos: number[] = [];
    const uv: number[] = [];
    for (let i = 0; i < N; i++) {
      const [r0, r1] = [ring(i), ring(i + 1)];
      const [u0, u1] = [(rho * Math.abs(D) * i) / N / (2 * TILE), (rho * Math.abs(D) * (i + 1)) / N / (2 * TILE)];
      for (let k = 0; k < poly.length; k++) {
        const k2 = (k + 1) % poly.length;
        const [ya, yb] = [poly[k][1], poly[k2][1]];
        const q = [[r0[k][0], ya, r0[k][1], u0, ya], [r1[k][0], ya, r1[k][1], u1, ya], [r1[k2][0], yb, r1[k2][1], u1, yb], [r0[k2][0], yb, r0[k2][1], u0, yb]];
        // Both windings: which way faces out depends on the turn; the other is culled.
        for (const tri of [[0, 1, 2], [0, 2, 3], [0, 2, 1], [0, 3, 2]]) for (const j of tri) {
          pos.push(q[j][0], q[j][1], q[j][2]);
          uv.push(q[j][3], q[j][4] / (2 * TILE));
        }
      }
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    g.computeVertexNormals();
    this.put(g, m, 0, 0, 0);
  }

  /** One strip of a cornice's profile (t off the face, y up), extruded from end to end, each end cut by ra / rb. */
  private cornicePiece(c: Cornice, sh: Shape, d: [number, number], ra: (t: number) => number, rb: (t: number) => number, m: Material, lift: (u: number) => number = () => 0): void {
    const g = new ExtrudeGeometry(sh, { depth: c.len, bevelEnabled: false, steps: 1 });
    const pos = g.getAttribute('position');
    const uv = g.getAttribute('uv');
    for (let i = 0; i < pos.count; i++) {
      const [t, y] = [pos.getX(i), pos.getY(i)];
      const z = pos.getZ(i);
      const u = z < c.len / 2 ? -ra(t) : c.len + rb(t);
      pos.setXYZ(i, c.p[0] + d[0] * u + c.n[0] * t, y + lift(u), c.p[1] + d[1] * u + c.n[1] * t);
      uv.setXY(i, uv.getX(i) / (2 * TILE), uv.getY(i) / (2 * TILE));
    }
    // (t, y, z) to (n, up, d) turns the shape inside out where n·(up × d) < 0: its triangles rewound then.
    if (c.n[0] * d[1] - c.n[1] * d[0] < 0) {
      for (const a of [pos, uv]) {
        for (let i = 0; i < a.count; i += 3) {
          for (let k = 0; k < a.itemSize; k++) {
            const v = a.getComponent(i + 1, k);
            a.setComponent(i + 1, k, a.getComponent(i + 2, k));
            a.setComponent(i + 2, k, v);
          }
        }
      }
    }
    g.computeVertexNormals();
    this.put(g, m, 0, 0, 0);
  }



  /** A white tiled block standing on the floor (its foot at `y`). */
  private block(x: number, z: number, w: number, h: number, d: number, y = 0, band = false): void {
    this.put(tiledBox(w, h, d), this.stone, x, y + h / 2, z);
    if (band) this.put(new BoxGeometry(w + 0.03, 0.42, d + 0.03), this.blue, x, y + 0.95, z); // over a white plinth
  }

  /**
   * The Sanctuary's fall (render/sanctuary.ts, after the Fontaine du Nil's stream): a sheet curling over the lip and
   * arcing out as it falls, wider and whiter, breaking into threads; white water churning at its foot, rings of foam
   * spreading, drops thrown up and falling back. In `g`, across x from `x0` to `x1`, from `lip` down to `foot`, out +z from `z0`.
   */
  private sanctuaryFall(g: Group, x0: number, x1: number, lip: number, foot: number, z0: number): void {
    const len = lip - foot, reach = 0.25 + 0.1 * len, ox = (x0 + x1) / 2, half = (x1 - x0) / 2;
    const sheetMat = falling(new MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, side: DoubleSide }), waterTime);
    const fallCompile = sheetMat.onBeforeCompile;
    sheetMat.onBeforeCompile = (sh, r) => {
      fallCompile.call(sheetMat, sh, r);
      // the baths' pale turquoise at the lip, not the Sanctuary's green
      sh.fragmentShader = sh.fragmentShader.replace('vec3(0.13, 0.36, 0.34)', 'vec3(0.42, 0.80, 0.83)').replace('vec3(0.84, 0.96, 0.93)', 'vec3(0.93, 0.99, 1.0)')
        // a sheet many times the stream's width: its streaks and threads as close set as the stream's
        .replace('u * 15.0', 'u * 48.0').replace('u * 33.0', 'u * 96.0').replace('u * 11.0', 'u * 34.0').replace('u * 3.0)', 'u * 9.0)');
    };
    sheetMat.customProgramCacheKey = () => 'bains-chute';
    const churn = churning(new MeshBasicMaterial({ color: 0xeef8fa, transparent: true, opacity: 0.8, depthWrite: false }), waterTime);
    const rings = alive(new MeshBasicMaterial({ color: 0xeefafc, transparent: true, opacity: 0.5, depthWrite: false }), waterTime, 'ring');
    const drops = alive(new MeshBasicMaterial({ color: 0xe4f4f6, transparent: true, opacity: 0.9, depthWrite: false, side: DoubleSide }), waterTime, 'drop');
    const sheet = new PlaneGeometry(1, 1, 12, 16);
    const pos = sheet.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      const u = pos.getX(i) * 2;
      const t = 0.5 - pos.getY(i); // 0 at the lip
      const outward = reach * Math.sqrt(t) + 0.05 * (1 - u * u) * t + (t < 0.04 ? -0.15 * (1 - t / 0.04) : 0);
      pos.setXYZ(i, ox + u * half * (1 + 0.12 * t), lip - len * t, z0 + outward);
    }
    sheet.computeVertexNormals();
    // One mesh a material: sixty a fall, each drawn on its own, were two thirds of the map's draws.
    const parts = new Map<Material, BufferGeometry[]>();
    const add = (geo: BufferGeometry, m: Material) => { parts.set(m, [...(parts.get(m) ?? []), geo]); };
    add(ofLife(sheet, ox, lip, z0), sheetMat);
    const fz = z0 + reach + 0.05, fy = foot + 0.03;
    let seed = 1357;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let k = 0; k < 4; k++) {
      const fx = x0 + (k + 0.5) * (x1 - x0) / 4;
      add(ofLife(new CircleGeometry(0.62, 24).rotateX(-Math.PI / 2).translate(fx, fy, fz), fx, fy, fz, k * 0.3), churn);
      for (let n = 0; n < 2; n++) {
        add(ofLife(new RingGeometry(0.3, 0.42, 28).rotateX(-Math.PI / 2).translate(fx, fy + 0.01 + n * 0.005, fz), fx, fy + 0.01, fz, n * 0.5 + k * 0.2), rings);
      }
      for (let d = 0; d < 10; d++) {
        const [dx, dz] = [fx + (rand() - 0.5) * 0.6, fz + (rand() - 0.5) * 0.5];
        add(ofLife(new PlaneGeometry(0.032, 0.05).rotateY(Math.PI / 4).translate(dx, fy + 0.02, dz), dx, fy + 0.02, dz, rand()), drops);
      }
    }
    for (const [m, order] of [[sheetMat, 2], [churn, 3], [rings, 3], [drops, 4]] as const) {
      const mesh = new Mesh(mergeGeometries(parts.get(m)!), m);
      mesh.renderOrder = order;
      g.add(mesh);
      this.fog(m);
    }
  }

  /** The floor: tiles over the whole map and a margin. */
  private floor(map: GameMap): void {
    const [w, h] = [map.width + 80, map.height + 80];
    const m = marble(new MeshStandardMaterial({ color: STONE, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 0.12);
    this.fog(m);
    const floor = new Mesh(new PlaneGeometry(w, h), m);
    floor.rotation.x = -Math.PI / 2;
    // Over the terrain's small relief, which would poke through in grey patches.
    floor.position.set(map.width / 2 - this.x0, 0.16, map.height / 2 - this.z0);
    floor.receiveShadow = true;
    this.root.add(floor);
  }

  /** Water inside a polygon (x, z points), at `y` over the floor. */
  private waterIn(points: [number, number][], y = LEVEL): void {
    const s = new Shape(points.map(([x, z]) => new Vector2(x, -z)));
    const g = new ShapeGeometry(s);
    g.rotateX(-Math.PI / 2);
    // The caustics in world tiles, the same scale in every basin.
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i), pos.getZ(i));
    this.put(g, this.water, 0, y, 0);
    for (const d of [0.6, 1.4, 2.4, 3.6]) {
      const inner = inset(points, d);
      if (!inner) continue;
      const dg = new ShapeGeometry(new Shape(inner.map(([x, z]) => new Vector2(x, -z))));
      dg.rotateX(-Math.PI / 2);
      this.put(dg, this.deep, 0, y + 0.01, 0);
    }
  }

  /** A rim along a closed polygon: a low wall `t` thick on each edge, its top at `top`. */
  private rim(points: [number, number][], t = 0.6, top = RIM, base = 0): void {
    for (let i = 0; i < points.length; i++) {
      const [a, b] = [points[i], points[(i + 1) % points.length]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const g = tiledBox(len + t, top - base, t);
      this.put(g, this.trim, (a[0] + b[0]) / 2, base + (top - base) / 2, (a[1] + b[1]) / 2, -Math.atan2(b[1] - a[1], b[0] - a[0]));
    }
  }

  /** The thin cyan light at the water's edge, inside a basin's rim, as on the mockup. */
  private edgeLight(points: [number, number][], y: number, t = 0.6): void {
    const [cx, cz] = [points.reduce((s, p) => s + p[0], 0) / points.length, points.reduce((s, p) => s + p[1], 0) / points.length];
    for (let i = 0; i < points.length; i++) {
      const [a, b] = [points[i], points[(i + 1) % points.length]];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // Inward: the side of the edge where the polygon's middle lies.
      let [nx, nz] = [-(b[1] - a[1]) / len, (b[0] - a[0]) / len];
      const [mx, mz] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (nx * (cx - mx) + nz * (cz - mz) < 0) [nx, nz] = [-nx, -nz];
      const off = t / 2 + 0.02;
      this.put(new BoxGeometry(Math.max(0.05, len - t), 0.035, 0.035), this.cyan, mx + nx * off, y + 0.03, mz + nz * off, -Math.atan2(b[1] - a[1], b[0] - a[0]));
    }
  }

  private basin(points: [number, number][], top = RIM, base = 0): void {
    this.rim(points, 0.6, top, base);
    this.waterIn(points, top - (RIM - LEVEL));
    this.edgeLight(points, top - (RIM - LEVEL));
  }

  /** A straight channel from (x0, z0) to (x1, z1), axis-aligned, `w` wide. */
  private channel(x0: number, z0: number, x1: number, z1: number, w = 0.9): void {
    const along = Math.abs(x1 - x0) > Math.abs(z1 - z0);
    const [lo, hi] = along ? [Math.min(x0, x1), Math.max(x0, x1)] : [Math.min(z0, z1), Math.max(z0, z1)];
    const mid = (lo + hi) / 2;
    const len = hi - lo;
    const c = along ? z0 : x0;
    for (const side of [-1, 1]) {
      const o = c + side * (w / 2 + 0.1);
      if (along) this.put(tiledBox(len, 0.44, 0.2), this.trim, mid, 0.22, o);
      else this.put(tiledBox(0.2, 0.44, len), this.trim, o, 0.22, mid);
    }
    const g = new PlaneGeometry(along ? len : w, along ? w : len);
    g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv;
    const pos = g.attributes.position;
    for (let i = 0; i < pos.count; i++) uv.setXY(i, pos.getX(i) + (along ? mid : c), pos.getZ(i) + (along ? c : mid));
    // Over the floor plane (0.16, pulled forward by its polygon offset), or the floor hides it.
    this.put(g, this.water, along ? mid : c, 0.3, along ? c : mid);
    const dg = new PlaneGeometry(along ? len : w * 0.6, along ? w * 0.6 : len);
    dg.rotateX(-Math.PI / 2);
    for (let k = 0; k < 3; k++) this.put(dg.clone(), this.deep, along ? mid : c, 0.31 + k * 0.001, along ? c : mid);
    for (const side of [-1, 1]) {
      const o = c + side * (w / 2 - 0.02);
      this.put(new BoxGeometry(along ? len : 0.035, 0.03, along ? 0.035 : len), this.cyan, along ? mid : o, 0.32, along ? o : mid);
    }
  }

  private regular(cx: number, cz: number, r: number, n: number, turn = 0): [number, number][] {
    return Array.from({ length: n }, (_, i) => [cx + Math.cos(turn + (i / n) * Math.PI * 2) * r, cz + Math.sin(turn + (i / n) * Math.PI * 2) * r]);
  }

  private square(cx: number, cz: number, half: number): [number, number][] {
    return [[cx - half, cz - half], [cx + half, cz - half], [cx + half, cz + half], [cx - half, cz + half]];
  }

  /** Stairs climbing along x (`up` +1: toward +x) from `x0` to `x1`, `w` wide about `z`, from `h0` to `h1`. */
  private stairs(x0: number, x1: number, z: number, w: number, h0: number, h1: number, walls = true): void {
    const n = Math.max(2, Math.round((h1 - h0) / 0.45));
    const run = (x1 - x0) / n;
    for (let i = 0; i < n; i++) {
      const top = h0 + ((h1 - h0) * (i + 1)) / n;
      // Square boxes: chamfered, the steps' stacked sides would show as stripes down the stair's side wall.
      this.put(new BoxGeometry(Math.abs(run), top, w), this.stone, x0 + run * (i + 0.5), top / 2, z);
    }
    if (!walls) return;
    // The two slanted parapets, wedge-shaped, as on the mockup: a beam along the slope over a low wall.
    const len = Math.hypot(x1 - x0, h1 - h0);
    const tilt = Math.atan2(h1 - h0, x1 - x0);
    for (const s of [-1, 1]) {
      const g = tiledBox(len, 0.8, 0.9);
      g.applyMatrix4(new Matrix4().makeRotationZ(tilt));
      this.put(g, this.trim, (x0 + x1) / 2, (h0 + h1) / 2 + 0.4, z + s * (w / 2 + 0.45));
    }
  }

  /** A box between two corners (x, z) of its foot, from `y0` up to `y1`. */
  private slab(a: [number, number], b: [number, number], y0: number, y1: number, band = false): void {
    const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
    const [z0, z1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
    this.block((x0 + x1) / 2, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0, y0, band);
  }

  /** A basin on a rectangle (corners of its rim's outside), rim top at `top`. */
  private pool(a: [number, number], b: [number, number], top = RIM, base = 0): void {
    const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])];
    const [z0, z1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
    this.basin([[x0, z0], [x1, z0], [x1, z1], [x0, z1]], top, base);
  }

  /** A gateway between two pillar feet (x, z): pillars `p` wide and `h` high, a lintel over them. */
  private portal(a: [number, number], b: [number, number], h: number, p: number, groove: boolean): void {
    for (const [x, z] of [a, b]) {
      this.block(x, z, p, h, p, 0, true);
      if (groove) this.circuit(x, z, h, p);
    }
    const [mx, mz] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) + p;
    const yaw = -Math.atan2(b[1] - a[1], b[0] - a[0]);
    this.put(tiledBox(len + 0.3, 2, p + 0.3), this.trim, mx, h + 1, mz, yaw); // the lintel overhangs its pillars a little
    if (groove) {
      // The mockup's groove: along the lintel's face toward the view, a round stop at its end.
      const f = p / 2 + 0.17; // on the lintel's face (it overhangs by 0.15)
      const s = Math.sin(yaw) + Math.cos(yaw) > 0 ? 1 : -1; // the side toward the view (+x +z)
      const [ox, oz] = [Math.sin(yaw) * f * s, Math.cos(yaw) * f * s];
      this.put(new BoxGeometry(len * 0.7, 0.1, 0.08), this.cyan, mx + ox, h + 1.15, mz + oz, yaw);
      const end = new RingGeometry(0.12, 0.2, 20).rotateY(yaw);
      const [ex, ez] = [Math.cos(yaw) * len * 0.35, -Math.sin(yaw) * len * 0.35];
      this.put(end, this.cyan, mx + ox + ex, h + 1.15, mz + oz + ez);
    }
  }

  /**
   * A thin cyan groove on a pillar's two faces toward the view, as the mockup's circuit lines: up from a round stop
   * near the foot, a jog sideways, then up again toward the top.
   */
  private circuit(x: number, z: number, h: number, p: number, base = 0): void {
    const e = p / 2 + 0.015;
    const T = 0.1;
    const [y0, y1, y2] = [base + h * 0.2, base + h * 0.45, base + h * 0.85];
    // On the +z face (left on screen) and the +x face (right), each a little off its middle.
    for (const [ax, az, along] of [[0, e, 'x'], [e, 0, 'z']] as const) {
      const off = -p * 0.22;
      const jog = p * 0.3;
      const at3 = (u: number, y: number): [number, number, number] => along === 'x' ? [x + u, y, z + az] : [x + ax, y, z + u];
      const bar = (u: number, ya: number, yb: number) => {
        const [px, py, pz] = at3(u, (ya + yb) / 2);
        this.put(new BoxGeometry(along === 'x' ? T : 0.03, yb - ya, along === 'x' ? 0.03 : T), this.cyan, px, py, pz);
      };
      bar(off, y0, y1);
      bar(off + jog, y1, y2);
      const [hx, hy, hz] = at3(off + jog / 2, y1);
      this.put(new BoxGeometry(along === 'x' ? jog + T : 0.03, T, along === 'x' ? 0.03 : jog + T), this.cyan, hx, hy, hz);
      // Round stops, hollow, as the mockup's circuit nodes: at the foot of the line and at its top.
      for (const [u, y] of [[off, y0 - 0.2], [off + jog, y2 + 0.2]]) {
        const [dx, dy, dz] = at3(u, y);
        this.put(new RingGeometry(0.13, 0.24, 20).scale(1, 1 / HS, 1).rotateY(along === 'x' ? 0 : Math.PI / 2), this.cyan, dx, dy, dz);
      }
    }
  }

  /** An arch facing the camera (its plane across the view), centre `c` (x, z) at height `y`, from angle `from` to `to`. */
  private facingArch(c: [number, number], y: number, r: number, from: number, to: number, thick: number, depth: number, groove = true): void {
    const pieces: [BufferGeometry, Material][] = [[arc(r - thick, r, from, to, depth).translate(0, 0, -depth / 2), this.smooth]];
    if (groove) {
      // Near the outer edge, as the mockup draws it: from the crown down the left side (angle π), to a round stop.
      const [g0, g1] = [r - thick * 0.3, r - thick * 0.22];
      const a = Math.min(to, Math.PI) - 0.25;
      const face = depth / 2 + Math.min(0.14, thick * 0.12, depth * 0.2); // out past the arch's rounded edge
      pieces.push([arc(g0, g1, Math.max(from, 1.25), a, 0.04).translate(0, 0, face), this.cyan]);
      const m = (g0 + g1) / 2;
      pieces.push([new RingGeometry(0.16, 0.3, 20).translate(Math.cos(a) * m, Math.sin(a) * m, face + 0.06), this.cyan]);
    }
    // Across the view: the arc's plane holds the screen's horizontal, (1, 0, -1).
    for (const [g, m] of pieces) this.put(g, m, c[0], y, c[1], Math.PI / 4);
  }

  private floating(x: number, y: number, z: number, g: BufferGeometry, m: Material, t: number, bob = 0.3): void {
    const mesh = new Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.rotation.set(t * 0.4, t, t * 0.2);
    mesh.castShadow = true;
    this.root.add(mesh);
    this.drifters.push({ node: mesh, y, phase: t * 3, bob, spin: new Vector3(0, 1, 0), speed: 0.05 });
  }

  /*
   * The layout is the mockup's (piste-A6-vue.png), traced: every place is given by its pixel on that picture and the
   * height it stands at; at() turns it back into the ground. The plaza around the octagon is height 0.
   */
  private build(): void {
    // The arch court, raised, up-left: its basin under the big arch facing the view, the small floating diamond, the
    // monolith; the left staircase climbs to it from the plaza (rising toward -x).
    const AH = 6;
    const sl = at(655, 480, 0);
    const top = at(445, 292, AH);
    const [ax1, az1] = [top[0], at(300, 360, AH)[1]];
    this.slab([ax1 - 40, az1 - 30], [ax1, az1], 0, AH, true);
    this.stairs(sl[0], ax1, sl[1], 7, 0, AH);
    const [ba, bb] = [at(300, 150, AH + RIM), at(215, 335, AH + RIM)];
    this.pool(ba, bb, AH + RIM, AH);
    const dia = at(255, 215, AH + 3.5);
    this.floating(dia[0], AH + 3.5, dia[1], new OctahedronGeometry(1.5, 0).scale(1, 1.5, 1), this.smooth, 0.3, 0.15);
    // Its centre at the mockup's (230, 190), 10.7 over the terrace; the left leg down to it, the right one on a plinth.
    const AC = AH + 10.7;
    const ac = at(230, 190, AC);
    this.facingArch(ac, AC, 6.75, 0, Math.PI, 1.9, 2.4);
    const leg = (s: number) => [ac[0] + (s * 5.8) / Math.SQRT2, ac[1] - (s * 5.8) / Math.SQRT2] as [number, number];
    this.block(leg(-1)[0], leg(-1)[1], 2.2, AC - AH, 2.2, AH, true);
    this.block(leg(1)[0], leg(1)[1], 2.2, 2.5, 2.2, AC - 2.5, false);
    const mo = at(478, 238, AH);
    this.block(mo[0] - 1.6, mo[1] - 1.6, 3.6, 11.5, 3.6, AH, true);
    this.circuit(mo[0] - 1.6, mo[1] - 1.6, 11.5, 3.6, AH);

    // The waterfall block in front of it, along x: a channel on top pours over its front face into the sunken pool.
    // Its lip traced on the mockup, (65, 470) to (345, 605), the foam 235 px under it: 13.5 tiles over the pool.
    const TH = 13.5;
    const [xl] = at(65, 470, TH);
    const [tx1, tz1] = at(345, 605, TH);
    const L = tx1 - xl + 14; // on past the picture's left edge
    this.slab([tx1 - L, tz1 - 7], [tx1 + 4.5, tz1], 0, TH, true);
    const W0 = LEVEL; // the floor is one plane: no water below it
    this.fall((xl + tx1) / 2, tz1, tx1 - xl, TH, W0);
    // The channel feeding it, along the top, its far bank a low wall with a cyan line.
    this.waterIn([[tx1 - L, tz1 - 5.6], [tx1 - 0.3, tz1 - 5.6], [tx1 - 0.3, tz1 - 0.05], [tx1 - L, tz1 - 0.05]], TH + 0.1);
    this.put(tiledBox(L, 0.9, 0.7), this.stone, tx1 - L / 2, TH + 0.45, tz1 - 6);
    this.put(new BoxGeometry(L, 0.08, 0.08), this.cyan, tx1 - L / 2, TH + 0.92, tz1 - 5.66);
    this.put(tiledBox(4.5, 0.9, 7), this.stone, tx1 + 2.25, TH + 0.45, tz1 - 3.5); // the right end, dry
    this.put(new BoxGeometry(0.08, 0.08, 6), this.cyan, tx1 + 0.3, TH + 0.92, tz1 - 3.3);
    // The sunken pool, its water below the plaza: the corner nearest the view at the mockup's (335, 945).
    const pr = at(335, 945, RIM);
    const pts: [number, number][] = [[tx1 - 34, tz1], [pr[0], tz1], [pr[0], pr[1]], [tx1 - 34, pr[1]]];
    this.rim(pts, 0.7, RIM);
    this.waterIn(pts, W0);
    this.edgeLight(pts, W0, 0.7);
    // The bottom staircase, from the plaza up to a landing at the block's right end.
    const sb = at(690, 862, 0);
    const land = at(420, 712, 2.4);
    this.block(land[0] - 1.5, sb[1], 3, 2.4, 7, 0, true);
    this.stairs(sb[0], land[0], sb[1], 6, 0, 2.4);

    // The middle: the octagonal basin, its double rim, and the octahedron floating over it.
    const oc = at(805, 589, 0.6);
    const ring8 = this.regular(oc[0], oc[1], 10.7, 8, Math.PI / 8);
    this.rim(ring8, 0.7, 0.6);
    this.rim(this.regular(oc[0], oc[1], 9.6, 8, Math.PI / 8), 0.4, 0.3);
    this.waterIn(this.regular(oc[0], oc[1], 10.4, 8, Math.PI / 8), 0.4);
    this.edgeLight(this.regular(oc[0], oc[1], 10.0, 8, Math.PI / 8), 0.38, 0.6);
    const oh = at(840, 452, 9.6);
    // Veined marble, its twelve edges thin lines of cyan light, as the mockup draws it.
    const octa = new Group();
    // Lit but under the bloom: twelve long edges glowing would fog the middle of the view.
    const softCyan = new MeshBasicMaterial({ color: new Color(CYAN).multiplyScalar(1.1) });
    this.fog(softCyan);
    const body = new Mesh(new OctahedronGeometry(5.2, 0), this.smooth);
    body.castShadow = true;
    octa.add(body);
    const tips = [[5.2, 0, 0], [-5.2, 0, 0], [0, 5.2, 0], [0, -5.2, 0], [0, 0, 5.2], [0, 0, -5.2]].map(([x, y, z]) => new Vector3(x, y, z));
    for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) {
      if (tips[i].clone().add(tips[j]).lengthSq() < 1) continue; // opposite tips: not an edge
      const [a, b] = [tips[i], tips[j]];
      const edge = new Mesh(new BoxGeometry(0.16, 0.16, a.distanceTo(b)), softCyan); // its edges lit, as on the mockup
      edge.position.copy(a).add(b).multiplyScalar(0.5);
      edge.lookAt(b); // the group still at the origin: local and world agree
      octa.add(edge);
    }
    octa.scale.set(1, 1.25, 1);
    octa.position.set(oh[0], 9.6, oh[1]);
    this.root.add(octa);
    this.drifters.push({ node: octa, y: 9.6, phase: 0, bob: 0.15, spin: new Vector3(0, 1, 0), speed: 0.1 });
    // Its slabs floating low over the water, and the cubes standing about the plaza.
    for (const [px, py, h, t] of [[760, 540, 2.2, 0.4], [725, 580, 1.4, 1.2], [905, 600, 1.8, 2.1]] as const) {
      const p = at(px, py, h);
      this.floating(p[0], h, p[1], tiledBox(1.6, 1.0, 0.6), this.smooth, t);
    }
    for (const [px, py, s] of [[520, 560, 2.2], [720, 385, 2.4], [615, 465, 1.8], [810, 445, 1.3], [965, 445, 1.6], [1045, 500, 2.0], [1140, 560, 2.2], [310, 368, 2.0]] as const) {
      const p = at(px, py, 0);
      this.put(new BoxGeometry(s, s, s), this.smooth, p[0], s / 2, p[1]); // plain veined marble, no tiles
    }

    // Top: the concentric squares, stepping up toward their middle.
    const sq = at(735, 100, 0);
    for (const [half, top] of [[7.5, RIM], [5.8, RIM + 0.6], [4.1, RIM + 1.2], [2.4, RIM + 1.8]] as [number, number][]) this.basin(this.square(sq[0], sq[1], half), top, top - RIM);
    // The gateway in front of them, its lintel grooved.
    this.portal(at(800, 330, 0), at(965, 245, 0), 8.1, 2.6, true);

    // The cascade, right of the gateway: five pools stepping down toward +z (the bottom left of the view).
    const cs = at(1075, 290, 6);
    for (let i = 0; i < 5; i++) {
      const h = 6 - i * 1.2;
      const z = cs[1] + i * 2.4;
      this.block(cs[0], z, 7, h, 2.4, 0);
      this.pool([cs[0] - 3.5, z - 1.2], [cs[0] + 3.5, z + 1.2], h + 0.3, h);
      if (i < 4) this.fallSheetZ(cs[0], z + 1.2, 6, h + 0.2, 1.2);
    }
    // The raised plateau to the right: the oval basin cut by a bridge, the tilted ring over it, its stairs.
    const PH = 6;
    const [pa, pb] = [at(1300, 80, PH), at(1440, 455, PH)];
    this.slab(pa, pb, 0, PH, true);
    const ov = at(1360, 270, PH);
    this.put(arc(7.6, 8.2, 0, Math.PI * 2, 0.5).rotateX(-Math.PI / 2), this.stone, ov[0], PH, ov[1]);
    this.waterIn(this.regular(ov[0], ov[1], 7.7, 48), PH + 0.35);
    this.put(tiledBox(2.2, 0.9, 17), this.stone, ov[0], PH + 0.45, ov[1]);
    const sr = at(1150, 500, 0);
    this.stairsZ(sr[1], Math.max(pa[1], pb[1]), sr[0], 6.5, 0, PH);
    const rc = at(1315, 120, 22);
    const ring = new Group();
    ring.add(new Mesh(arc(9.2, 10, 0, Math.PI * 2, 0.9).translate(0, 0, -0.45), this.smooth));
    for (const a of [0.5, 2.6, 4.4]) ring.add(new Mesh(arc(9.18, 10.02, a, a + 0.22, 0.92).translate(0, 0, -0.46), this.blue));
    ring.add(new Mesh(arc(9.55, 9.65, 0.9, 2.2, 0.95).translate(0, 0, -0.47), this.cyan));
    ring.traverse((o) => o instanceof Mesh && (o.castShadow = true));
    ring.position.set(rc[0], 22, rc[1]);
    ring.rotation.set(-Math.PI / 2, 0.1, 0.1);
    this.root.add(ring);
    this.drifters.push({ node: ring, y: 22, phase: 2, bob: 0.25, spin: new Vector3(0, 0, 1), speed: 0.04 });

    // The big half-arch to the right, rising from its block and stopping in the air over the plaza.
    // Centre at the mockup's (1515, 420), 12 over the plaza; its right leg the block down to the ground.
    const HC = 12;
    const hc = at(1515, 420, HC);
    this.facingArch(hc, HC, 6.75, 0, Math.PI * 0.9, 1.9, 2.6);
    this.block(hc[0] + 5.8 / Math.SQRT2, hc[1] - 5.8 / Math.SQRT2, 2.6, HC, 2.8, 0, true);
    // The gateway below right, grooved.
    this.portal(at(1140, 790, 0), at(1350, 690, 0), 9.5, 2.8, true);

    // The low terrace along the bottom, its edge across the view.
    const bt = at(950, 790, 1.6);
    this.slab([bt[0], bt[1]], [bt[0] + 30, bt[1] + 30], 0, 1.6, true);
    // Bottom right: basins in steps, linked by channels.
    this.pool(at(1500, 565, RIM), at(1480, 745, RIM));
    this.pool(at(1330, 690, RIM), at(1300, 825, RIM));
    this.pool(at(1560, 770, RIM), at(1520, 880, RIM));
    // The channels, traced: from the octagon to the left stairs, to the cascade, to the bottom stairs and pools;
    // from the oval down toward the cascade.
    for (const line of [
      [[615, 525], [505, 470]], [[1005, 545], [1105, 492]], [[650, 660], [590, 690], [790, 790]], [[985, 650], [1100, 705], [1180, 665]],
      [[1105, 492], [1060, 470]], [[880, 690], [1000, 750]], [[1215, 300], [1105, 355]],
    ] as [number, number][][]) this.channelPx(line);

    // Pieces floating about: arch segments and slabs, as over the mockup's top.
    for (const [px, py, h, kind, t] of [[1090, 70, 12, 'arc', 0.4], [1590, 100, 13, 'arc', 2.3], [1265, 50, 13, 'slab', 1.1], [1510, 140, 11, 'slab', 0.2], [1550, 180, 10, 'slab', 0.7], [1160, 230, 9, 'slab', 1.9]] as const) {
      const p = at(px, py, h);
      this.floating(p[0], h, p[1], kind === 'slab' ? tiledBox(2.4, 0.7, 1.2) : arc(2.6, 3.6, 0, 1.0, 1.0), kind === 'slab' ? this.stone : this.smooth, t);
    }
  }

  /** A channel along a line of the mockup's pixels (on the plaza), each leg straightened onto the nearer axis. */
  private channelPx(line: [number, number][], w = 1.4): void {
    let p = at(line[0][0], line[0][1], 0);
    for (const [px, py] of line.slice(1)) {
      const q = at(px, py, 0);
      const alongX = Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1]);
      const end: [number, number] = alongX ? [q[0], p[1]] : [p[0], q[1]];
      this.channel(p[0], p[1], end[0], end[1], w);
      p = end;
    }
  }

  /** Stairs climbing along z, from `z0` to `z1`, `w` wide about `x`. */
  private stairsZ(z0: number, z1: number, x: number, w: number, h0: number, h1: number): void {
    const n = Math.max(2, Math.round((h1 - h0) / 0.45));
    const run = (z1 - z0) / n;
    for (let i = 0; i < n; i++) {
      const top = h0 + ((h1 - h0) * (i + 1)) / n;
      this.put(new BoxGeometry(w, top, Math.abs(run)), this.stone, x, top / 2, z0 + run * (i + 0.5));
    }
    const len = Math.hypot(z1 - z0, h1 - h0);
    const tilt = Math.atan2(h1 - h0, z1 - z0);
    for (const s of [-1, 1]) {
      const g = tiledBox(0.9, 0.8, len);
      g.applyMatrix4(new Matrix4().makeRotationX(-tilt));
      this.put(g, this.trim, x + s * (w / 2 + 0.45), (h0 + h1) / 2 + 0.4, (z0 + z1) / 2);
    }
  }

  // --- the map's own layout (MapFile decor): the ground tile by tile, the chasms as basins, the pieces where put ---

  /**
   * The whole ground: each tile's top (a ramp's sloped, from heightAt at its corners), an upright tiled face wherever a
   * tile stands over its neighbour (a cliff, a basin's side, the map's edge), a blue band at a cliff's foot as on the
   * mockup; each chasm a basin: its water a little under the lowest ground round it, its floor under the water, a
   * marble curb along its edge on the ground and a thin cyan light at the water's edge.
   */
  private ground(map: GameMap): void {
    const [W, H] = [map.width, map.height];
    // A block of buildings (`block`) stands on its tiles: ground, not water (pieces() raises the buildings).
    const chasm = (x: number, y: number) => !!map.chasm?.[y * W + x] && !map.block?.[y * W + x];
    const off = (x: number, y: number) => x < 0 || y < 0 || x >= W || y >= H;
    // A basin let into level 3 (the cascade, the user 22/12: variante B, « ça me plaît »): its water at the plateau's
    // floor, a channel stepping down from it to its lip, falling into the basin below.
    const TOP3 = 3 * LEVEL_HEIGHT;
    const upperT = (x: number, y: number) => !off(x, y) && chasm(x, y) && map.level[y * W + x] === 3;
    // The resources' tiles: no curb over them (the user, 22/12: « le minerai est bouffé par le décor », « Éloigner le décor »).
    const field = new Uint8Array(W * H);
    for (const [fx, fy, fs] of map.fields ?? []) for (let j = 0; j < fs; j++) for (let i = 0; i < fs; i++) if (!off(fx + i, fy + j)) field[(fy + j) * W + fx + i] = 1;
    // And the tiles round them: the ledge goes by in the water there (the user, 22/12: « Le minerai n'est toujours pas
    // dégagé », a red line along the water « là où devrait passer la corniche »).
    const nearField = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) {
      const [x, y] = [i % W, Math.floor(i / W)];
      for (let j = -1; j <= 1; j++) for (let k = -1; k <= 1; k++) if (!off(x + k, y + j) && field[(y + j) * W + x + k]) nearField[i] = 1;
    }
    // The validated look's level 3: the high plateaus (four-way connected level-3 tiles, ramps not counted), a dozen tiles or more.
    {
      this.n3W = W;
      for (const d of map.decor ?? []) if (d.kind === 'arcade' || d.kind === 'loggia') this[`${d.kind}s`].push(d);
      const seen = new Uint8Array(W * H);
      const high = (i: number) => map.level[i] === 3 && !map.ramp[i] && !chasm(i % W, Math.floor(i / W));
      for (let i0 = 0; i0 < W * H; i0++) {
        if (seen[i0] || !high(i0)) continue;
        const part = [i0];
        seen[i0] = 1;
        for (let k = 0; k < part.length; k++) {
          const [x, y] = [part[k] % W, Math.floor(part[k] / W)];
          for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
            const j = ny * W + nx;
            if (off(nx, ny) || seen[j] || !high(j)) continue;
            seen[j] = 1;
            part.push(j);
          }
        }
        if (part.length >= 12) for (const i of part) this.n3.add(i);
        else for (const i of part) this.kiosk.add(i);
      }
      for (let i = 0; i < W * H; i++) if (upperT(i % W, Math.floor(i / W))) this.n3.add(i); // its walls in level 3's look
    }
    // Each basin (four-way connected chasm tiles): its water's height, from the ground round it.
    const basin = new Int32Array(W * H).fill(-1);
    const waterY: number[] = [];
    for (let i = 0; i < W * H; i++) {
      if (!chasm(i % W, Math.floor(i / W)) || basin[i] >= 0) continue;
      const id = waterY.length;
      let low = Infinity;
      const todo = [i];
      basin[i] = id;
      while (todo.length) {
        const j = todo.pop()!;
        const [x, y] = [j % W, Math.floor(j / W)];
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const [nx, ny] = [x + dx, y + dy];
          if (off(nx, ny)) continue;
          const k = ny * W + nx;
          if (!chasm(nx, ny)) low = Math.min(low, map.block?.[k] ? map.level[k] * LEVEL_HEIGHT : heightAt(map, nx + 0.5, ny + 0.5));
          else if (basin[k] < 0 && upperT(nx, ny) === upperT(i % W, Math.floor(i / W))) { // the upper basin apart from the one it falls into
            basin[k] = id;
            todo.push(k);
          }
        }
      }
      waterY.push(upperT(i % W, Math.floor(i / W)) ? TOP3 - 0.12 : (low === Infinity ? 0 : low) - 0.3);
    }
    const DEPTH = SUNK; // the basin's floor under its water
    // Each water tile's own height and floor: an upper basin's one level of water (the user, 22/12: « faire un seul niveau
    // d'eau »), shallow, its floor 0.3 under; its lips, the tiles over a lower basin.
    const wyT = this.waters = new Float32Array(W * H);
    const floorT = new Float32Array(W * H);
    const lips: [number, number, number, number][] = []; // an upper tile, the way to the lower basin it falls into
    {
      const tiles = new Map<number, number[]>();
      for (let i = 0; i < W * H; i++) if (basin[i] >= 0) {
        wyT[i] = waterY[basin[i]];
        if (upperT(i % W, Math.floor(i / W))) tiles.set(basin[i], [...(tiles.get(basin[i]) ?? []), i]);
      }
      for (const ts of tiles.values()) {
        for (const i of ts) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const [x, y] = [i % W + dx, Math.floor(i / W) + dy];
          if (!off(x, y) && chasm(x, y) && !upperT(x, y)) lips.push([i % W, Math.floor(i / W), dx, dy]);
        }
      }
      for (let i = 0; i < W * H; i++) if (basin[i] >= 0) floorT[i] = wyT[i] - (upperT(i % W, Math.floor(i / W)) ? 0.3 : DEPTH);
    }
    // Where a ledge stands out in the water (ledge()'s `foot`): by a resource; and all along the open water round the map
    // (changing side along that bank, the parapet broke there in notches: the user, 22/12, « ce souci de continuité du
    // parapet »).
    const outer = new Set<number>();
    for (let i = 0; i < W * H; i++) if (basin[i] >= 0 && (i % W === 0 || i % W === W - 1 || i < W || i >= W * (H - 1))) outer.add(basin[i]);
    // The pavilions: a few tiles standing over the ground beside them. Their ring runs round on their own edge, water or not.
    const pavilion = this.pavilion;
    const hollow = new Set<number>(); // a few tiles lower than all the ground round them: open onto their basin
    const alone = new Set<number>(); // of one tile: whole (a corner cut off, its ring ran out in points)
    {
      const seen = new Uint8Array(W * H);
      const ground = (x: number, y: number) => !off(x, y) && !chasm(x, y) && !map.ramp[y * W + x];
      for (let i0 = 0; i0 < W * H; i0++) {
        if (seen[i0] || !ground(i0 % W, Math.floor(i0 / W))) continue;
        const part = [i0];
        seen[i0] = 1;
        let [over, under] = [false, false]; // under: a step up to a higher plateau, not a pavilion
        for (let k = 0; k < part.length; k++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const [x, y] = [part[k] % W + dx, Math.floor(part[k] / W) + dy];
          const j = y * W + x;
          if (!ground(x, y)) continue;
          if (map.level[j] < map.level[i0]) over = true;
          else if (map.level[j] > map.level[i0]) under = true;
          if (seen[j] || map.level[j] !== map.level[i0]) continue;
          seen[j] = 1;
          part.push(j);
        }
        if (under && !over && part.length < 12) for (const i of part) hollow.add(i);
        if (!over || under) continue;
        if (part.length < 12) for (const i of part) pavilion.add(i);
        if (part.length === 1) alone.add(i0);
      }
    }
    const EDGE = -4; // the foot of the map's outer walls
    // A tile's corners (nw, ne, se, sw), as the ground's height there; a chasm's, its basin's floor; off the map, the foot.
    // A plateau's corner on a staircase cliff in biais (map.ts cutCorner): cut off along the diagonal, so the cliff runs
    // straight (the user, 20/12: smooth cliffs in biais instead of tile steps). Not by a basin: its curb stays square.
    const cut = new Int8Array(W * H).fill(-1);
    const cutTo = new Uint8Array(W * H); // the level the cut part drops to
    const beside = new Set<number>(); // cut along a stair's side: its face plain, the stair's parapet over it
    const lower = (x: number, y: number, lv: number, ramp = false) => {
      const r = map.ramp[y * W + x];
      return !off(x, y) && !chasm(x, y) && !map.block?.[y * W + x] && (!r || (ramp && diagonal(r))) && map.level[y * W + x] < lv;
    };
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (chasm(x, y) || map.block?.[i] || map.ramp[i] || alone.has(i)) continue;
        const c = cutCorner(map, x, y);
        if (c >= 0) {
          const [dx, dy] = CORNER_DIR[c];
          // Between a basin and the dry ground beside it, cut as well: the ground there is (heightAt), and left square its
          // floor sloped down into a hole. All water across: below (wet). An upper basin's edge stays square.
          const across = [[x + dx, y], [x, y + dy], [x + dx, y + dy]];
          if (!across.some(([a, b]) => off(a, b) || upperT(a, b)) && !across.every(([a, b]) => chasm(a, b))) [cut[i], cutTo[i]] = [c, cutLevel(map, x, y, c)];
          continue;
        }
        // Also where the cliff steps down to two levels at once (its two sides' grounds not alike): the cut part at
        // the higher of the two, the lower side's own face below it (the user, 20/12: no tile steps left).
        const lv = map.level[i];
        const ok = [0, 1, 2, 3].filter((k) => {
          const [dx, dy] = CORNER_DIR[k];
          // The tile across the corner may be a ramp in biais: a cliff beside its side, the narrow ground between.
          return lower(x + dx, y, lv) && lower(x, y + dy, lv) && lower(x + dx, y + dy, lv, true) && map.level[(y + dy) * W + x + dx] <= Math.max(map.level[y * W + x + dx], map.level[(y + dy) * W + x]);
        });
        // Beside a stair in biais let into it: its teeth cut along the stair's side (they stood over the steps).
        const teeth = [0, 1, 2, 3].filter((k) => {
          const [dx, dy] = CORNER_DIR[k];
          return [[x + dx, y], [x, y + dy], [x + dx, y + dy]].every(([a, b]) => {
            const r = off(a, b) ? null : map.ramp[b * W + a];
            return !!r && diagonal(r) && map.level[b * W + a] === lv - 1 && RAMP_STEP[r][0] * dx + RAMP_STEP[r][1] * dy === 0;
          });
        });
        if (teeth.length === 1) {
          [cut[i], cutTo[i]] = [teeth[0], lv - 1];
          beside.add(i);
          continue;
        }
        if (ok.length !== 1) continue; // none, or a thin spike: left square
        const [dx, dy] = CORNER_DIR[ok[0]];
        [cut[i], cutTo[i]] = [ok[0], Math.max(map.level[y * W + x + dx], map.level[(y + dy) * W + x])];
      }
    }
    // The same on a basin's edge in biais: the ground's corner over the water cut off, the water reaching the diagonal
    // (wet: its basin + 1), so the curb runs straight along it.
    const wet = new Int32Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (cut[i] >= 0 || chasm(x, y) || map.block?.[i] || map.ramp[i] || alone.has(i)) continue;
        const ok = [0, 1, 2, 3].filter((k) => {
          const [dx, dy] = CORNER_DIR[k];
          const ts = [[x + dx, y], [x, y + dy], [x + dx, y + dy]];
          return ts.every(([a, b]) => !off(a, b) && chasm(a, b) && !upperT(a, b)) && new Set(ts.map(([a, b]) => basin[b * W + a])).size === 1;
        });
        if (ok.length !== 1) continue;
        const [dx, dy] = CORNER_DIR[ok[0]];
        [cut[i], wet[i]] = [ok[0], basin[(y + dy) * W + x + dx] + 1];
      }
    }
    this.straightened(map, (x, y, side) => {
      // The ground on a tile's side, as drawn: water, an upper basin's, or the level (a cut corner's low one by it).
      const i = y * W + x;
      if (off(x, y)) return -3;
      if (chasm(x, y)) return upperT(x, y) ? -2 : -1;
      const c = cut[i];
      return c >= 0 && (side === c || (side + 1) % 4 === c) ? (wet[i] ? -1 : cutTo[i]) : map.level[i];
    }, cut, lips);
    // An edge's own way out as drawn, toward the neighbour (dx, dy) on the grid.
    const facing = (p: Point, q: Point, dx: number, dy: number) => square(p, q, this.onGrid(p), this.onGrid(q), [dx, dy]);
    const corners = (x: number, y: number): [number, number, number, number] => {
      if (off(x, y)) return [EDGE, EDGE, EDGE, EDGE];
      const c = cut[y * W + x];
      if (c >= 0) {
        // The plateau's height at its three corners (its worn lip as on the tiles round it, read a hair toward its
        // highest corner, off the diagonal: level, they stood a step over their neighbours, a pale wedge between, the
        // user 22/12), the low ground's at the cut one.
        const P = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
        const top = P[(c + 2) % 4];
        const out = P.map(([px, py]) => heightAt(map, px + (x + 0.5 - px) * 0.02 + (top[0] - px) * 0.02, py + (y + 0.5 - py) * 0.02 + (top[1] - py) * 0.02)) as [number, number, number, number];
        out[c] = wet[y * W + x] ? waterY[wet[y * W + x] - 1] - DEPTH : cutTo[y * W + x] * LEVEL_HEIGHT;
        return out;
      }
      if (chasm(x, y)) {
        const f = floorT[y * W + x];
        return [f, f, f, f];
      }
      if (map.block?.[y * W + x] || alone.has(y * W + x)) {
        const h = map.level[y * W + x] * LEVEL_HEIGHT;
        return [h, h, h, h];
      }
      const e = 0.002;
      return [heightAt(map, x + e, y + e), heightAt(map, x + 1 - e, y + e), heightAt(map, x + 1 - e, y + 1 - e), heightAt(map, x + e, y + 1 - e)];
    };
    // A stair's head or foot round the tile (not a stair beside it: the parapet runs on along its side).
    const nearStair = (x: number, y: number) => [-1, 0, 1].some((j) => [-1, 0, 1].some((i) => {
      const r = off(x + i, y + j) ? 0 : map.ramp[(y + j) * W + x + i];
      return !!r && (i === 0 && j === 0 || i * RAMP_STEP[r][0] + j * RAMP_STEP[r][1] !== 0);
    }));
    // An edge by a stair, its parapet across the way: beside a stair in biais, clear of its strip, it runs on to the
    // stair's post (the user, 22/12: « Ici aussi, il y a un espace »).
    const across = (x: number, y: number, p: [number, number], q: [number, number]) => nearStair(x, y) && (
      [-1, 0, 1].some((j) => [-1, 0, 1].some((i) => { const r = off(x + i, y + j) ? null : map.ramp[(y + j) * W + x + i]; return !!r && !diagonal(r); }))
      || [0.1, 0.5, 0.9].some((f) => this.heads.some((h) => h.way(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f))));
    const top: number[] = [];
    const water: number[] = [];
    const floor: number[] = [];
    const walls: number[] = [];
    // The stairs' sides, all of one marble, the cliffs' (the user, 22/12: « les parties latérales ne sont pas bien faites. On
    // voit des ruptures de texture »: split by height between the blocks and the smooth, they changed along a side).
    const stairSides: number[] = [];
    const bands: number[] = [];
    const steps: number[] = []; // the stairs' treads and risers
    const noses: number[] = []; // the grey shadow along each step's nose
    // The validated look's stairs up to level 3, all in its mosaic, bare (the user, 22/12: « entièrement en carreaux,
    // sans rambarde, sans décoration »): treads, risers and sides; no parapet, band nor nose.
    const n3Steps: number[] = [];
    const n3Sides: number[] = [];
    const n3Diagonal: number[] = []; // the same, in biais (their own grid)
    const [n3StepsUv, n3DiagonalUv]: number[][] = [[], []]; // uv.x: tiles up the climb from the stair's foot (smallTiles)
    const feet: number[][] = [[], [], [], []]; // the ground at the foot of the stairs in biais, by its level
    const rails: Rail[] = [];
    const straight: Rail[] = []; // the straight stairs', joined tile to tile
    // The cyan light at the water, along a bank from p to q, `n` toward it.
    const shore = (p0: Point, q0: Point, n: Point, y: number, wet = false) => { for (const [p, q] of bankLeft(this.loggias, p0, q0)) this.put(new BoxGeometry(Math.hypot(q[0] - p[0], q[1] - p[1]), 0.035, 0.04), this.cyan,
      (p[0] + q[0]) / 2 + n[0] * (0.05 + (wet ? LIP_W + LEDGE_OUT : 0)), y, (p[1] + q[1]) / 2 + n[1] * (0.05 + (wet ? LIP_W + LEDGE_OUT : 0)), -Math.atan2(q[1] - p[1], q[0] - p[0])); };
    // The cliff's edge under the fountain turned to the view, its water falling over it.
    const spouted = (x: number, y: number) => !!map.block?.[y * W + x] && !!map.decor?.some((d) => {
      const [a, b] = [Math.abs(x + 0.5 - d.at[0]), Math.abs(y + 0.5 - d.at[1])];
      return d.kind === 'monument' && (d.dir === 'S' || d.dir === 'N' ? a < 2.5 && b < 1 : b < 2.5 && a < 1);
    });
    const quad = (out: number[], a: number[], b: number[], c: number[], d: number[]) => out.push(...a, ...b, ...c, ...a, ...c, ...d);
    // An upright face along a tile's side, from its neighbour's height up to its own, facing the neighbour (dx, dy).
    const wall = (out: number[], p: [number, number], q: [number, number], hi: [number, number], lo: [number, number], dx: number, dy: number) => {
      const [a, b, c, d] = [[p[0], lo[0], p[1]], [q[0], lo[1], q[1]], [q[0], hi[1], q[1]], [p[0], hi[0], p[1]]];
      // Facing out toward the neighbour: the normal of a→b→c, (b − a) × (c − a), checked against (dx, dy).
      const [u, v] = [[b[0] - a[0], b[1] - a[1], b[2] - a[2]], [c[0] - a[0], c[1] - a[1], c[2] - a[2]]];
      const nx = u[1] * v[2] - u[2] * v[1];
      const nz = u[0] * v[1] - u[1] * v[0];
      if (nx * dx + nz * dy >= 0) quad(out, a, b, c, d);
      else quad(out, a, d, c, b);
    };
    // The stairs in biais first: the tiles their landings cover (see `landing`).
    const landed = new Set<number>();
    const walks: ((x: number, y: number) => boolean)[] = [];
    diagonalStairs(map, steps, stairSides, bands, wall, rails, noses, landed, walks, feet, this.heads, this.curbs, { top: n3Diagonal, walls: n3Sides, uv: n3DiagonalUv });
    joinRails(rails);
    for (const { a, b, posts, whole } of rails) {
      if (posts || whole) continue;
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
      this.stops.push({ o: [a[0], a[2]], m: [-(b[2] - a[2]) / len, (b[0] - a[0]) / len], len });
    }
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        if (chasm(x, y)) {
          const i = y * W + x;
          const [wy, fy] = [wyT[i], floorT[i]];
          const Q = ([[x, y], [x, y + 1], [x + 1, y + 1], [x + 1, y]] as Point[]).map((p) => this.corner(p));
          for (const [out, h] of [[water, wy], [floor, fy]] as const) quad(out, [Q[0][0], h, Q[0][1]], [Q[1][0], h, Q[1][1]], [Q[2][0], h, Q[2][1]], [Q[3][0], h, Q[3][1]]);
          if (upperT(x, y)) for (const [dx, dy, p0, q0] of [[0, -1, [x, y], [x + 1, y]], [1, 0, [x + 1, y], [x + 1, y + 1]], [0, 1, [x + 1, y + 1], [x, y + 1]], [-1, 0, [x, y + 1], [x, y]]] as [number, number, [number, number], [number, number]][]) {
            const [nx, ny] = [x + dx, y + dy];
            if (off(nx, ny)) continue;
            const [p, q] = [this.corner(p0), this.corner(q0)];
            const face = facing(p, q, dx, dy);
            const n = ny * W + nx;
            const out = n3Sides;
            if (chasm(nx, ny)) {
              // A step down the channel, or the lip over the basin below: the wall under the water's edge, the water
              // falling over it (falls, below).
              if (wyT[n] < wy - 0.01) wall(out, p, q, [wy, wy], [floorT[n], floorT[n]], ...face);
              continue;
            }
            // The ground along this side only (its two corners there): a plateau's tile cut in biais beside it has its low
            // corner off this side, the floor along it (a cliff dressed there stood in a slot in the plateau).
            const cn = corners(nx, ny);
            const hn = Math.min(...(dx === 1 ? [cn[0], cn[3]] : dx === -1 ? [cn[1], cn[2]] : dy === 1 ? [cn[0], cn[1]] : [cn[3], cn[2]]));
            if (hn > TOP3 - 0.5) continue; // the plateau's floor: its own wall down into the water, a ledge along (below)
            // Over the lower ground: the plateau's cliff, dressed as level 3's, and the basin's inner side.
            wall(walls, p, q, [TOP3, TOP3], [hn, hn], ...face);
            this.cliffDress(p, q, hn, TOP3, ...face, dx === 0 ? x : y, bands, wall, true, true, true);
            wall(out, q, p, [TOP3, TOP3], [fy, fy], -face[0], -face[1]);
          }
          continue;
        }
        const [nw, ne, se, sw] = corners(x, y);
        const up = map.ramp[y * W + x];
        const plain = !!up && map.level[y * W + x] === 2; // a stair up to level 3, bare (n3Steps)
        const c = cut[y * W + x];
        // The tile's side corners as its sides are drawn: next to a cut corner, the low ground's.
        const side = [nw, ne, se, sw];
        let cutSide = (k0: number, k1: number): [number, number] => [side[k0], side[k1]];
        if (c >= 0) {
          // Corners in the ground's winding (nw, sw, se, ne): the plateau's triangle, the low one at the cut corner, and
          // the straight face between them along the diagonal, facing out over the cut corner.
          const P = ([[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]] as Point[]).map((p) => this.corner(p));
          const lo = side[c];
          const [a, b] = [(c + 1) % 4, (c + 3) % 4];
          const hi = Math.min(side[a], side[b]); // the diagonal's top, its ends' lower (the other a little over: `rise`)
          const rise = Math.abs(side[a] - side[b]);
          const v = (k: number, h: number) => [P[k][0], h, P[k][1]];
          const tri = (out: number[], ks: number[], hs: number[]) => {
            const order = [0, 3, 2, 1].filter((k) => ks.includes(k));
            out.push(...order.flatMap((k) => v(k, hs[ks.indexOf(k)])));
          };
          tri(top, [a, (c + 2) % 4, b], [side[a], side[(c + 2) % 4], side[b]]);
          const b1 = wet[y * W + x];
          // Over the water: its floor and its surface; else the low ground.
          tri(b1 ? floor : top, [a, c, b], [lo, lo, lo]);
          if (b1) tri(water, [a, c, b], [waterY[b1 - 1], waterY[b1 - 1], waterY[b1 - 1]]);
          const [dx, dy] = CORNER_DIR[c];
          const out = facing(P[a], P[b], dx, dy);
          let inset = false;
          if (b1 && this.n3.has(y * W + x) && hi - waterY[b1 - 1] > 0.9) {
            // Level 3 over a basin (the validated look): its arcades in the water, as along a straight edge.
            // Skinned as thick as the straight faces it meets, so the corner between reads as one block (the user, 22/12:
            // « Le relief n'est pas aussi simple qu'il devrait l'être ici », « l'encoche cyan s'arrête »).
            this.cliffDress(P[a], P[b], waterY[b1 - 1] - SUNK, hi, ...out, x, bands, wall, !across(x, y, P[a], P[b]), true, true, rise, true);
          } else if (b1) {
            // The ledge along the diagonal (ledge()), and the cyan light at the water, as on a straight edge.
            const inWater = outer.has(b1 - 1) || !!nearField[y * W + x];
            const lit = waterY[b1 - 1] + 0.03;
            if (!hollow.has(y * W + x)) this.ledge(P[a], P[b], out, hi, inWater ? waterY[b1 - 1] - SUNK : null);
            if (!hollow.has(y * W + x)) this.cornice[this.cornice.length - 1].shore = lit;
            else shore(P[a], P[b], out, lit, inWater);
          } else if (hi - lo > 0.5 && !beside.has(y * W + x)) {
            // The cornice on the cliff's top, its niches and its foot's band, along the diagonal.
            // No cornice at a stair's head or foot: it would stand across the way (the user, 21/12: « pas de bouts comme ça en travers du chemin »).
            // Nor under a stair's landing in biais, which reaches out over this diagonal (Codex, 22/12: a cornice stood
            // 0.3 over the landing, 0.27 of a tile into the way).
            const byStair = across(x, y, P[a], P[b]) || landed.has(y * W + x);
            // No skin on these: standing out of the diagonal it showed in wedges over the slopes beside.
            // Level 3's (its arcades) skinned all the same, as thick as its straight faces, so they meet flush and the
            // cyan groove runs on round every corner (the user, 22/12: « l'encoche cyan s'arrête »).
            // The diagonal going on past each end (the next tile along it cut the same way), its niche runs on into it.
            const [sx, sy] = [Math.sign(P[b][0] - P[a][0]), Math.sign(P[b][1] - P[a][1])];
            const on = (k: number) => !off(x + k * sx, y + k * sy) && cut[(y + k * sy) * W + x + k * sx] === c;
            // A plateau's own tile past the end, not cut: its straight face turns off there, its skin standing over this one.
            const flat = (k: number) => !on(k) && !off(x + k * sx, y + k * sy) && !chasm(x + k * sx, y + k * sy) && cut[(y + k * sy) * W + x + k * sx] < 0
              && map.level[(y + k * sy) * W + x + k * sx] >= map.level[y * W + x];
            inset = this.cliffDress(P[a], P[b], lo, hi, ...out, x, bands, wall, !byStair, true, this.n3.has(y * W + x), rise, false, true, [on(-1), on(1)], [flat(-1), flat(1)]);
          }
          // Its face, set back behind a niche cut into it.
          const back = inset ? RECESS : 0;
          if (!this.dug(P[a], P[b], out)) wall(walls, [P[a][0] - out[0] * back, P[a][1] - out[1] * back], [P[b][0] - out[0] * back, P[b][1] - out[1] * back], [side[a], side[b]], [lo, lo], ...out);
          // The two sides by the cut corner fall to the low ground; the other two keep the plateau's height at the
          // diagonal's ends (both set low, their cliff sloped down to it and lost its balustrade: a hole where the cut
          // one met the next, the user 22/12 « trou dans la balustrade »).
          cutSide = (k0, k1) => (k0 === c || k1 === c ? [lo, lo] : [side[k0], side[k1]]);
        } else if (up && diagonal(up)) {
          continue; // a ramp in biais is drawn whole, below (diagonalStairs): straight sides, its own steps
        } else if (up) {
          // A ramp drawn as wide stairs, as the mockup's: three treads a tile, each flat at its step's height, and the
          // risers between (the units still walk its slope; a third of a tile off at most).
          const [lo, hi] = up === 'N' ? [(sw + se) / 2, (nw + ne) / 2] : up === 'S' ? [(nw + ne) / 2, (sw + se) / 2] : up === 'E' ? [(nw + sw) / 2, (ne + se) / 2] : [(ne + se) / 2, (nw + sw) / 2];
          const pt = (u: number, v: number, yy: number): number[] => {
            // u along the climb, v across it, both 0..1 over the tile.
            const [px, pz] = up === 'N' ? [x + v, y + 1 - u] : up === 'S' ? [x + 1 - v, y + u] : up === 'E' ? [x + u, y + 1 - v] : [x + 1 - u, y + v];
            return [px, yy, pz];
          };
          const N = 3;
          const s0 = n3Steps.length;
          for (let k = 0; k < N; k++) {
            const h = lo + ((hi - lo) * (k + 1)) / N;
            const hb = lo + ((hi - lo) * k) / N;
            // Along the climb, from the low edge: the tread's strip [a, b] (0 at the low edge, 1 at the high).
            const [a, b] = [k / N, (k + 1) / N];
            const tread = [pt(a, 0, h), pt(b, 0, h), pt(b, 1, h), pt(a, 1, h)];
            const riser = [pt(a, 0, hb), pt(a, 1, hb), pt(a, 1, h), pt(a, 0, h)];
            const lowWay = pt(0, 0.5, 0);
            const toLow = [lowWay[0] - pt(1, 0.5, 0)[0], 0, lowWay[2] - pt(1, 0.5, 0)[2]];
            // The nose's shadow: a thin grey strip along the tread's front edge, just over it.
            const nose = [pt(a, 0, h + 0.003), pt(a + 0.035, 0, h + 0.003), pt(a + 0.035, 1, h + 0.003), pt(a, 1, h + 0.003)];
            for (const f of [tread, riser, nose]) {
              // Up for a tread, toward the low edge for a riser: wound to face so, whichever the ramp's way.
              const [u, v] = [f[1].map((c, i) => c - f[0][i]), f[2].map((c, i) => c - f[0][i])];
              const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
              const want = f === riser ? n[0] * toLow[0] + n[2] * toLow[2] : n[1];
              if (plain && f === nose) continue;
              const out = f === nose ? noses : plain ? n3Steps : steps;
              if (want >= 0) quad(out, f[0], f[1], f[2], f[3]);
              else quad(out, f[0], f[3], f[2], f[1]);
            }
            // No blue on the steps (the user, 21/12: « je ne veux pas de tranche bleue sur les escaliers, ils doivent être blancs »).
          }
          // uv.x up the climb, 18 tiles a tile (pt's u, back from the position).
          for (let k = s0; k < n3Steps.length; k += 3) {
            const [px, pz] = [n3Steps[k], n3Steps[k + 2]];
            n3StepsUv.push((up === 'N' ? y + 1 - pz : up === 'S' ? pz - y : up === 'E' ? px - x : x + 1 - px) * 18, 0);
          }
          // A parapet on each side not continued by the same ramp, a little inside.
          if (!plain) for (const [vv, out] of [[RAIL_W / 2, -0.5], [1 - RAIL_W / 2, 1.5]] as const) {
            const n = pt(0.5, out, 0);
            const [nx, ny] = [Math.floor(n[0]), Math.floor(n[2])];
            if (nx >= 0 && ny >= 0 && nx < W && ny < H && map.ramp[ny * W + nx] === up) continue;
            // One beam from the stair's foot to its head, not one a tile with its own posts (the user, 22/12: « les rampes des
            // escaliers ne sont pas conformes au modèle »).
            const [a, b] = [pt(0, vv, lo), pt(1, vv, hi)] as [Rail['a'], Rail['b']];
            const meets = (p: Rail['a'], q: Rail['a']) => p.every((v, i) => Math.abs(v - q[i]) < 0.1); // their heights read a little inside each tile
            const below = straight.find((r) => meets(r.b, a));
            const above = straight.find((r) => meets(r.a, b));
            if (below && above) {
              below.b = above.b;
              straight.splice(straight.indexOf(above), 1);
            } else if (below) below.b = b;
            else if (above) above.a = a;
            else straight.push({ a, b, posts: true });
          }
        } else {
          const [a, b, c, d] = ([[x, y], [x, y + 1], [x + 1, y + 1], [x + 1, y]] as Point[]).map((p) => this.corner(p));
          quad(top, [a[0], nw, a[1]], [b[0], sw, b[1]], [c[0], se, c[1]], [d[0], ne, d[1]]);
        }
        // Each side: this tile's two corners there, the neighbour's facing two.
        const sides: [number, number, [number, number], [number, number], number, number, number, number][] = [
          [0, -1, [x, y], [x + 1, y], ...cutSide(0, 1), 3, 2], // north: the neighbour's sw, se
          [1, 0, [x + 1, y], [x + 1, y + 1], ...cutSide(1, 2), 0, 3], // east: its nw, sw
          [0, 1, [x + 1, y + 1], [x, y + 1], ...cutSide(2, 3), 1, 0], // south: its ne, nw
          [-1, 0, [x, y + 1], [x, y], ...cutSide(3, 0), 2, 1], // west: its se, ne
        ];
        for (const [dx, dy, p0, q0, hp, hq, ip, iq] of sides) {
          const [p, q] = [this.corner(p0), this.corner(q0)];
          const face = facing(p, q, dx, dy);
          const n = corners(x + dx, y + dy);
          const [lp, lq] = [n[ip], n[iq]];
          if (hp - lp < 0.05 && hq - lq < 0.05) continue;
          if (!this.dug(p, q, face)) wall(up ? (plain ? n3Sides : stairSides) : walls, p, q, [hp, hq], [Math.min(lp, hp), Math.min(lq, hq)], ...face);
          // The blue band at a cliff's foot (not a basin's side, nor the map's edge), a little off the face.
          // Level 3 over a basin, in the validated look: its arcades stand in the water (the reference's), from its
          // surface, a cornice on top and no curb (the user, 22/12: the sunken court « devrait être un bassin d'eau »).
          if (!off(x + dx, y + dy) && chasm(x + dx, y + dy) && !up && this.inN3(p, q, face)) {
            const wy = waterY[basin[(y + dy) * W + x + dx]];
            if (Math.min(hp, hq) - wy > 0.9 && Math.abs(hp - hq) < 0.4) this.cliffDress(p, q, wy - SUNK, Math.min(hp, hq), ...face, dx === 0 ? x : y, bands, wall, true, true, true, Math.abs(hp - hq), true);
          }
          if (!off(x + dx, y + dy) && !chasm(x + dx, y + dy) && hp - lp > 0.5) {
            // The cornice on its top (where the top is flat along the edge), its niches and its foot's band; where the
            // ground at its foot slopes (beside a cut corner), the skin and the cornice still, so the parapet runs on.
            // Flat along the edge give or take the ground's own swell near the cliffs (up to a quarter of a level in the
            // game, not levelled: the user, 22/12, « la balustrade ne doit pas s'arrêter »); not a ramp's sloped side.
            // By a ramp the ground slopes for good: there only a level top.
            const byRamp = [-1, 0, 1].some((j) => [-1, 0, 1].some((i) => !off(x + i, y + j) && !!map.ramp[(y + j) * W + x + i]));
            // Nor over a stair's landing, which reaches out over the lower ground past the stair's head (a cornice there
            // climbed across it).
            // Only where the way over it crosses the edge: beside it, behind the parapet, the cornice runs on to it (the
            // user, 22/12: « Il y a toujours un trou ici »).
            const landing = (landed.has(y * W + x) || landed.has((y + dy) * W + x + dx))
              && [0.1, 0.5, 0.9].some((f) => walks.some((w) => w(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f)));
            const flatTop = !up && hq - lq > 0.5 && Math.abs(hp - hq) < (byRamp ? 0.01 : 0.4);
            const flatFoot = Math.abs(lp - lq) < 0.3;
            // No cornice at a stair's head or foot (the user, 21/12: « pas de bouts comme ça en travers du chemin »).
            // Level 3's parapet follows its cliff beside a stair too, stopping only where the stair is in front of it (the
            // user, 22/12: « le parapet ne semble pas suivre »).
            const byStair = this.inN3(p, q, face)
              ? [-1, 0, 1].some((k) => { const [i, j] = [x + dx + k * Math.abs(dy), y + dy + k * Math.abs(dx)]; return !off(i, j) && !!map.ramp[j * W + i]; }) || !!map.ramp[y * W + x]
              : across(x, y, p, q);
            // A cut tile's straight faces run into the point of its wedge: plain, no arch squeezed there (the user, 22/12:
            // « Le relief n'est pas aussi simple qu'il devrait l'être ici »).
            // Nor a niche behind the fountain's fall: its glass showed through the water.
            const fall = spouted(x, y);
            if (flatTop) this.cliffDress(p, q, Math.min(lp, lq), Math.min(hp, hq), ...face, dx === 0 ? x : y, bands, wall, !byStair && !landing, flatFoot && !fall, true, Math.abs(hp - hq), false, c < 0);
            if ((!flatTop || !flatFoot || fall) && !plain) {
              const o = (flatTop && hp - Math.min(lp, lq) > 0.9 ? RECESS : 0) + 0.015;
              wall(bands, [p[0] + face[0] * o, p[1] + face[1] * o], [q[0] + face[0] * o, q[1] + face[1] * o], [lp + 0.1, lq + 0.1], [lp + 0.03, lq + 0.03], ...face);
            }
          }
        }
      }
    }
    // Their head post in the cliff's cornice's own line, its thread through the post: the cornice runs straight into it.
    for (const { a, b } of straight) {
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
      for (const k of [0, 2]) b[k] -= ((b[k] - a[k]) / len) * (LIP_W / 2);
    }
    rails.push(...straight);
    // A cliff's cornice stopping short of a stair's head runs on to its post, thread to its middle (the user, 22/12: « la
    // continuité avec les parapets voisins n'est pas assurée »).
    for (const { b, posts, ends = [posts, posts] } of rails) {
      if (!ends[1] || !posts || rails.some((r) => !r.posts && r.a[0] === b[0] && r.a[2] === b[2])) continue;
      for (const c of [...this.cornice]) for (const [e, o] of [[c.p, c.q], [c.q, c.p]]) {
        const [ex, ez] = [b[0] - e[0], b[2] - e[1]];
        const [D, M] = [Math.hypot(ex, ez), c.R - LIP_W / 2];
        if (D < 0.35 || D > 2 || Math.abs(c.hi - b[1]) > 0.3 || (ex * (e[0] - o[0]) + ez * (e[1] - o[1])) / (D * c.len) < 0.8) continue;
        if (this.joints.get(`${e[0].toFixed(2)},${e[1].toFixed(2)}`)!.some((j) => j !== c && Math.abs(j.hi - c.hi) < 0.3)) continue;
        // The line from e whose thread, M off it, passes the post's middle: of the two, the one facing as the cliff's.
        const [k, h] = [M / D, Math.sqrt(1 - (M / D) ** 2)];
        const n = [1, -1].map((s): Point => [(ex * k - s * ez * h) / D, (ez * k + s * ex * h) / D])
          .sort((i, j) => j[0] * c.n[0] + j[1] * c.n[1] - i[0] * c.n[0] - i[1] * c.n[1])[0];
        this.ledge(e, [b[0] - n[0] * M, b[2] - n[1] * M], n, c.hi, null);
        this.cornice[this.cornice.length - 1].R = c.R;
      }
    }
    // One running in biais past the side of a stair's head post turns square into it just before, thread to its middle: its
    // end stood out past the post.
    for (const { a, b, posts, ends = [posts, posts] } of rails) {
      if (!ends[1] || !posts || rails.some((r) => !r.posts && r.a[0] === b[0] && r.a[2] === b[2])) continue;
      const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const u: Point = [(b[0] - a[0]) / len, (b[2] - a[2]) / len];
      for (const c of [...this.cornice]) for (const end of ['p', 'q'] as const) {
        const [e, o] = end === 'p' ? [c.p, c.q] : [c.q, c.p];
        const d: Point = [(e[0] - o[0]) / c.len, (e[1] - o[1]) / c.len];
        const M = c.R - LIP_W / 2;
        const past = (e[0] - b[0]) * c.n[0] + (e[1] - b[2]) * c.n[1] + M; // its thread off the post's middle
        const du = d[0] * u[0] + d[1] * u[1];
        if (Math.hypot(e[0] - b[0], e[1] - b[2]) > 0.3 || Math.abs(c.hi - b[1]) > 0.3 || Math.abs(past) < PIER || Math.abs(du) < 0.5 || Math.abs(du) > 0.9) continue;
        const key = `${e[0].toFixed(2)},${e[1].toFixed(2)}`;
        if (this.joints.get(key)!.some((j) => j !== c && Math.abs(j.hi - c.hi) < 0.3)) continue;
        const nu = Math.sign(c.n[0] * u[0] + c.n[1] * u[1]);
        const n: Point = [u[0] * nu, u[1] * nu];
        const dv = -d[0] * u[1] + d[1] * u[0];
        const w: Point = [-u[1] * Math.sign(dv), u[0] * Math.sign(dv)]; // the way into the post
        const m: Point = [b[0] - n[0] * M, b[2] - n[1] * M]; // the foot of a parapet whose thread passes the post's middle
        const r = ((m[0] - e[0]) * n[0] + (m[1] - e[1]) * n[1]) / (d[0] * n[0] + d[1] * n[1]);
        const turn: Point = [e[0] + d[0] * r, e[1] + d[1] * r];
        this.joints.set(key, this.joints.get(key)!.filter((j) => j !== c));
        c[end] = turn;
        c.len += r;
        const at = `${turn[0].toFixed(2)},${turn[1].toFixed(2)}`;
        this.joints.set(at, [...(this.joints.get(at) ?? []), c]);
        this.ledge(turn, [m[0] + w[0] * (PIER - 0.03), m[1] + w[1] * (PIER - 0.03)], n, c.hi, null);
        this.cornice[this.cornice.length - 1].R = c.R;
        // The wall's top where the parapet no longer covers it, closed by a low slab of the same marble.
        if (c.D) {
          const to = ([k, t]: Point) => new Vector2(e[0] + d[0] * k + c.n[0] * t, e[1] + d[1] * k + c.n[1] * t);
          const g = new ExtrudeGeometry(new Shape(([[r - 0.35, 0], [c.D + 0.01, 0], [c.D + 0.01, c.D + 0.05], [r - 0.35, c.D + 0.05]] as Point[]).map(to)), { depth: 0.08, bevelEnabled: false });
          this.put(g.rotateX(Math.PI / 2), this.trim, 0, c.hi + 0.02, 0);
        }
      }
    }
    // The stairs' parapets: a beam over the slope, sunk a step's rise so the steps' saw-tooth hides under it, a thread
    // of cyan along its top as on the cliffs' cornice; at each end a post, capped, ringed with cyan under its cap (the
    // user, 22/12: « affiner aussi le design des rampes latérales de l'escalier et des petits piliers, en lien avec le
    // look des falaises »).
    for (const { a, b: b0, posts, ends = [posts, posts], whole, drop = 0 } of rails) {
      let b = b0;
      let tip = 0;
      if (!posts && !whole) {
        // A landing's level parapet ends on the far side of the cliff's cornice come down to it: the two make one corner,
        // nothing of the landing's running on past it (the user, 22/12: « la continuité devrait être totale entre les
        // deux pans de parapet qui devraient former un angle sans que le parapet de l'escalier continue au delà »).
        const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
        const [rx, rz] = [(b[0] - a[0]) / len, (b[2] - a[2]) / len];
        const [m0, m1] = [-rz, rx];
        let end = len;
        let toward: [number, number] | null = null; // the cornice met, its way into the corner
        let met: Cornice | null = null;
        for (const c of this.cornice) for (const e of [c.p, c.q]) {
          const [ex, ez] = [e[0] - a[0], e[1] - a[2]];
          const off0 = ex * m0 + ez * m1;
          const al = ex * rx + ez * rz;
          const [dcx, dcz] = [(c.q[0] - c.p[0]) / c.len, (c.q[1] - c.p[1]) / c.len];
          const dm = dcx * m0 + dcz * m1;
          if (Math.abs(off0) > 0.6 || al < -0.3 || al > len + 0.3 || Math.abs(dm) < 0.3) continue;
          const nm = c.n[0] * m0 + c.n[1] * m1;
          // Where the cornice's edge at t crosses the parapet's axis (the cornice is cut there, run()): the parapet's end
          // on its middle line, where the two threads meet (the user, 22/12: « ça peut encore s'arrêter avant »).
          const cross = (t: number) => {
            const u = -(off0 + t * nm) / dm;
            return (ex + dcx * u + c.n[0] * t) * rx + (ez + dcz * u + c.n[1] * t) * rz;
          };
          const far = cross(c.R - LIP_W / 2);
          if (far > 0.3 && far < end) [end, toward, met] = [far, e === c.q ? [dcx, dcz] : [-dcx, -dcz], c];
        }
        // Meeting in a sharp point, both stop square to the parapet where their inner edges cross, and one block turns the
        // corner.
        const cos = toward ? toward[0] * rx + toward[1] * rz : 0;
        const joined = !!met && cos > 0.3 && cos < 0.95;
        if (met && toward && joined) {
          const tan = Math.sqrt(1 - cos * cos) / cos;
          const back = (RAIL_W / 2 + LIP_W / 2 / cos) / tan;
          this.railCorner([a[0] + rx * end, a[2] + rz * end], [rx, rz], toward, back, b[1] + LIP_H,
            Math.round(met.hi / LEVEL_HEIGHT) === 3 && this.inN3(met.p, met.q, met.n) ? this.floors[3] : this.trim, drop);
          tip = end - 0.06;
          end -= back;
        } else if (drop && met) tip = end += LIP_W * Math.SQRT1_2; // past the cornice's own width, cut on its axis
        for (const s of this.stops) if (s.o[0] === a[0] && s.o[1] === a[2] && end < len) [s.end, s.joined] = [end, joined];
        b = [a[0] + rx * end, a[1] + ((b[1] - a[1]) * end) / len, a[2] + rz * end];
      }
      // The cliffs' cornice's own profile, its thread sunk in a groove (the user, 22/12: « Il doit être dans un renfoncement,
      // comme pour le parapet validé. Et d'ailleurs le parapet de l'escalier doit reprendre ce code »), sheared along the
      // slope so its ends stand upright. A level one along a landing as high as the cornices it meets (no steps' saw-tooth
      // to hide).
      const run = Math.hypot(b[0] - a[0], b[2] - a[2]);
      const [ux, uz] = [(b[0] - a[0]) / run, (b[2] - a[2]) / run];
      const y1 = posts ? RAIL_H - 0.11 : LIP_H;
      const sweep = (outline: [number, number][], m: Material) => {
        const g = new ExtrudeGeometry(new Shape(outline.map(([x, y]) => new Vector2(x, y))), { depth: 1, bevelEnabled: false });
        g.applyMatrix4(new Matrix4().makeBasis(new Vector3(uz, 0, -ux), new Vector3(0, 1, 0), new Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2])));
        this.put(g, m, a[0], a[1], a[2]);
      };
      const [w, gw, gy] = [RAIL_W / 2, GROOVE_W / 2, y1 - GROOVE_D];
      sweep([[-w, y1 - RAIL_H - drop], [w, y1 - RAIL_H - drop], [w, y1 - EDGE_H], [w - EDGE_W, y1], [gw, y1], [gw, gy], [-gw, gy], [-gw, y1], [EDGE_W - w, y1], [-w, y1 - EDGE_H]], this.trim);
      sweep([[0.01 - gw, gy], [gw - 0.01, gy], [gw - 0.01, gy + 0.012], [0.01 - gw, gy + 0.012]], this.cyan);
      // Down its end to the slope's thread.
      if (drop) this.put(new BoxGeometry(0.012, drop + 0.07, GROOVE_W - 0.02), this.cyan, a[0] + ux * (tip + 0.004), b[1] + gy - (drop + 0.07) / 2, a[2] + uz * (tip + 0.004), -Math.atan2(uz, ux));
      for (const [px, py, pz] of [a, b].filter((_, k) => ends[k])) {
        // A plain pier, no cap (the user, 22/12: « Simplifier et "isdariser" le design en retirant le plateau supérieur de ce
        // pilier »): the parapet's thread climbs its end in the same groove, runs over its top and down the other end.
        this.piers.push({ at: [px, pz], u: [ux, uz] });
        const [half, y0, h, soft] = [PIER, py - 0.11, LIP_H + 0.21, 0.02];
        const side = half - gw;
        const yaw = -Math.atan2(uz, ux);
        for (const k of [-1, 1]) {
          const sh = new Shape([[soft - half, 0], [half - soft, 0], [half - soft, h - soft], [soft - half, h - soft]].map(([x, y]) => new Vector2(x, y)));
          const g = new ExtrudeGeometry(sh, { depth: side - 2 * soft, bevelThickness: soft, bevelSize: soft, bevelSegments: 2 });
          this.put(g.translate(0, 0, soft - side / 2 + k * (gw + side / 2)), this.trim, px, y0, pz, yaw);
        }
        this.put(new BoxGeometry(2 * half - 0.02, h - GROOVE_D, GROOVE_W), this.cyan, px, y0 + (h - GROOVE_D) / 2, pz, yaw);
      }
    }
    const mesh = (pos: number[], uv?: number[]) => {
      const g = new BufferGeometry();
      g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute('uv', new BufferAttribute(uv ? new Float32Array(uv) : new Float32Array((pos.length / 3) * 2), 2));
      g.computeVertexNormals();
      return g;
    };
    // Each level's flat ground on its own floor; anything else left (none on a map's own ground so far) on the flags.
    const byLevel: number[][] = this.floors.map(() => []);
    const rest: number[] = [];
    // The floor broken round the resources (level 1's too: the user, 22/12, « appliquer le même principe au N1 »).
    const cutTiles = new Map<number, Tile>();
    {
      for (const [fx, fy, size] of map.fields ?? []) {
        const lv = map.level[fy * W + fx];
        if (lv < 1 || lv > 3) continue;
        // A few of level 2's pushed up from below, the same on both sides of a mirrored map.
        const [u, v] = fx + fy < W ? [fx, fy] : [W - fy - size, W - fx - size];
        const h: Hole = { x: fx + size / 2, z: fy + size / 2, well: size > 1, raised: lv === 2 && (size > 1 ? u % 2 === 0 : (u * 3 + v) % 4 === 1), lv, y: lv * LEVEL_HEIGHT };
        this.holes.push(h);
        for (const [x, y] of around(h)) {
          const k = y * W + x;
          if (off(x, y) || chasm(x, y) || cut[k] >= 0 || map.ramp[k] || map.level[k] !== lv) continue;
          const at = ([[x, y], [x, y + 1], [x + 1, y + 1], [x + 1, y]] as Point[]).map((p) => this.corner(p));
          // Its corners moved, still a full four-sided tile.
          if (at.every((p, i) => { const [a, b] = [at[(i + 1) % 4], at[(i + 2) % 4]]; return (a[0] - p[0]) * (b[1] - a[1]) - (a[1] - p[1]) * (b[0] - a[0]) < -0.05; })) cutTiles.set(k, { lv, at });
        }
      }
    }
    const opened = new Set<number>();
    for (let k = 0; k < top.length; k += 9) {
      const tri = top.slice(k, k + 9);
      const at = [0, 3, 6].map((i) => this.onGrid([tri[i], tri[i + 2]])); // its corners' tile, drawn off the grid or not
      const tile = Math.floor((at[0][1] + at[1][1] + at[2][1]) / 3) * W + Math.floor((at[0][0] + at[1][0] + at[2][0]) / 3);
      const hl = cutTiles.get(tile)?.lv;
      if (hl !== undefined && [1, 4, 7].every((i) => Math.abs(tri[i] - hl * LEVEL_HEIGHT) < 0.01)) { opened.add(tile); continue; }
      const lv = Math.round(tri[1] / LEVEL_HEIGHT);
      const flat = tri[1] === tri[4] && tri[4] === tri[7] && Math.abs(tri[1] - lv * LEVEL_HEIGHT) < 1e-3;
      // A sloped bit (a tile's corner by a ramp's foot) on the floor of the level at its foot, not a patch of flags.
      const foot = Math.round(Math.min(tri[1], tri[4], tri[7]) / LEVEL_HEIGHT);
      // In the validated look, a block of level 3 off the plateaus (`n3`) floored as the level under it.
      const block3 = lv === 3 && !this.n3.has(tile);
      (block3 ? byLevel[2] : flat && byLevel[lv] ? byLevel[lv] : !flat && byLevel[foot] ? byLevel[foot] : rest).push(...tri);
    }
    // Lit as level: the ground swells a little near the cliffs and basins (not levelled), and each tile's two triangles
    // tilted so caught the sun and the polish each its own way, in pale wedges (the user, 22/12, N0: « ici il y a des
    // effets étranges »). A ramp's foot, truly sloped, keeps its own slant.
    const level = (g: BufferGeometry) => {
      const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
      for (let i = 0; i < p.count; i += 3) {
        const ys = [p.getY(i), p.getY(i + 1), p.getY(i + 2)];
        if (Math.max(...ys) - Math.min(...ys) < 0.3) for (let k = 0; k < 3; k++) n.setXYZ(i + k, 0, 1, 0);
      }
      return g;
    };
    if (opened.size) {
      const b = broken(this.holes, new Map([...opened].map((k) => [k, cutTiles.get(k)!])), W);
      for (const h of this.holes) if (h.well) this.wells.push([h.x, h.z]);
      for (const pos of [...b.floor, ...b.sides]) for (let k = 0; k < pos.length; k += 9)
        if (this.wells.some(([x, z]) => Math.hypot((pos[k] + pos[k + 3] + pos[k + 6]) / 3 - x, (pos[k + 2] + pos[k + 5] + pos[k + 8]) / 3 - z) < BROKEN_PAVED)) this.shards.push(...pos.slice(k, k + 9));
      b.floor.forEach((pos, lv) => { byLevel[lv] = byLevel[lv].concat(pos); });
      b.sides.forEach((pos, lv) => pos.length && this.put(mesh(pos), lv === 1 ? this.shardTeal : this.shard, 0, 0, 0));
      const rock = mesh(b.rock);
      rock.setAttribute('color', new BufferAttribute(new Float32Array(b.tint), 3));
      this.put(rock, this.rock, 0, 0, 0);
    }
    // Kept, for the basins' corners to be turned with their parapet's arcs (roundBank()).
    const kept = (g: BufferGeometry) => (this.bank.push(g), g);
    byLevel.forEach((pos, lv) => pos.length && this.put(kept(level(mesh(pos))), this.floors[lv], 0, 0, 0));
    if (rest.length) this.put(kept(mesh(rest)), this.hex, 0, 0, 0);
    if (steps.length) this.put(mesh(steps), this.steps, 0, 0, 0);
    if (noses.length) this.put(mesh(noses), this.nose, 0, 0, 0);
    // White marble faces, as the v4 mockups'; the low slivers (a slope's foot beside a cut corner) left smooth: the
    // blocks' joints and veins only darkened them.
    const [tall, low]: number[][] = [[], []];
    for (let k = 0; k < walls.length; k += 9) {
      const ys = [walls[k + 1], walls[k + 4], walls[k + 7]];
      (Math.max(...ys) - Math.min(...ys) > 0.6 ? tall : low).push(...walls.slice(k, k + 9));
    }
    if (tall.length) this.put(kept(mesh(tall)), this.cliff, 0, 0, 0);
    if (low.length) this.put(kept(mesh(low)), this.smooth, 0, -0.02, 0); // on the flat floor, their top edge showed through
    // The stairs' sides in the cliffs' veined marble, whole (the user, 22/12: « le pan latéral doit être dans la même
    // texture que les falaises »).
    if (stairSides.length) this.put(mesh(stairSides), this.cliff, 0, 0, 0);
    if (n3Steps.length) this.put(mesh(n3Steps, n3StepsUv), this.n3Stairs, 0, 0, 0);
    if (n3Diagonal.length) this.put(mesh(n3Diagonal, n3DiagonalUv), this.n3Diagonal, 0, 0, 0);
    if (n3Sides.length) this.put(mesh(n3Sides), this.floors[3], 0, 0, 0);
    feet.forEach((pos, lv) => pos.length && this.put(mesh(pos), this.floors[lv] ?? this.hex, 0, 0, 0));
    if (bands.length) this.put(mesh(bands), this.blue, 0, 0, 0);
    if (outer.size) {
      // Off each edge, a sheet at the height of the water along it, tile by tile (the outer basins stand at two heights);
      // where the ground runs to the edge it slopes from the water on one side to the other's, unseen (no light on it):
      // no step out there. Its bed at the basins' floor's own height, as pale, and in the depth: a step there, the
      // screen's shading drew the old edge as a ribbon one tile wide (the user, 28/12: « il ne faut pas que le bord de
      // la carte se voie »). The corners, a square each at their corner tile's height.
      const R = ABORDS_REACH;
      const lowest = Math.min(...[...outer].map((b) => waterY[b]));
      const wy = (x: number, y: number) => (basin[y * W + x] >= 0 ? waterY[basin[y * W + x]] : NaN);
      // A side's tiles, and a point `d` out of it at `k` along it.
      const sides: [number, (k: number) => [number, number], (k: number, d: number) => [number, number]][] = [
        [W, (k) => [k, 0], (k, d) => [k, -d]], [W, (k) => [k, H - 1], (k, d) => [k, H + d]],
        [H, (k) => [0, k], (k, d) => [-d, k]], [H, (k) => [W - 1, k], (k, d) => [W + d, k]],
      ];
      const lines = sides.map(([n, tile]) => {
        const h = Array.from({ length: n }, (_, k) => wy(...tile(k)));
        // The ground's tiles: from the water before them to the water after (one side only: level with it).
        const ends: [number, number][] = h.map((v) => [v, v]);
        for (let k = 0; k < n; k++) {
          if (!isNaN(h[k])) continue;
          let e = k;
          while (e < n && isNaN(h[e])) e++;
          const [a, b] = [k ? h[k - 1] : e < n ? h[e] : lowest, e < n ? h[e] : k ? h[k - 1] : lowest];
          for (let m = k; m < e; m++) ends[m] = [a + ((b - a) * (m - k)) / (e - k), a + ((b - a) * (m + 1 - k)) / (e - k)];
          k = e - 1;
        }
        return ends;
      });
      const under: number[] = [];
      // A triangle's corners, turned to face up.
      const tri = (out: number[], a: number[], b: number[], c: number[]) => out.push(...a, ...((b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]) > 0 ? [...b, ...c] : [...c, ...b]));
      const quad = (p: [number, number][], hs: number[]) => {
        for (const [out, dy] of [[water, 0], [under, -DEPTH]] as const) {
          const v = p.map(([x, z], m) => [x, hs[m] + dy, z]);
          tri(out, v[0], v[1], v[2]);
          tri(out, v[0], v[2], v[3]);
        }
      };
      sides.forEach(([n, , at], s) => {
        for (let k = 0; k < n; k++) quad([at(k, R), at(k, 0), at(k + 1, 0), at(k + 1, R)], [lines[s][k][0], lines[s][k][0], lines[s][k][1], lines[s][k][1]]);
      });
      for (const [x, z, sx, sz, hc] of [[0, 0, -1, -1, lines[0][0][0]], [W, 0, 1, -1, lines[0][W - 1][1]], [0, H, -1, 1, lines[1][0][0]], [W, H, 1, 1, lines[1][W - 1][1]]]) {
        quad([[x, z], [x + sx * R, z], [x + sx * R, z + sz * R], [x, z + sz * R]], [hc, hc, hc, hc]);
      }
      const bed = new MeshBasicMaterial({ color: new Color(STONE).multiplyScalar(1.08), transparent: true, userData: { under: true } }); // no light on it: a shade over the lit floor's, as bright through the water
      this.fog(bed);
      thinOut(bed, 'bains-fond-abords');
      this.put(mesh(under), bed, 0, 0, 0);
    }
    if (water.length) {
      this.put(kept(mesh(water)), this.water, 0, 0, 0);
      this.put(kept(mesh(floor)), this.stone, 0, 0, 0);
    }
    // Along each basin's edge, in runs: the ledge (ledge()) and, where it stands on the ground, the light at the water.
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
      const along = dx === 0; // the edge runs along x
      for (let line = 0; line < (along ? H : W); line++) {
        let [run, wetRun] = [-1, false];
        for (let k = 0; k <= (along ? W : H); k++) {
          const [x, y] = along ? [k, line] : [line, k];
          // Not where the ground's corner is cut over the water: the ledge runs along the diagonal there.
          const n = (y + dy) * W + x + dx;
          const faces = !off(x + dx, y + dy) && cut[n] >= 0 && (dx !== 0 ? CORNER_DIR[cut[n]][0] === -dx : CORNER_DIR[cut[n]][1] === -dy);
          const cutHere = faces && (wet[n] > 0 || map.level[n] > cutTo[n]);
          // The hollow's own floor under a bank's cut corner: its light at the water runs on there.
          if (cutHere && !wet[n] && chasm(x, y) && (hollow.has(n - 1) || hollow.has(n + 1) || hollow.has(n - W) || hollow.has(n + W))) {
            const [ex, ez] = [x + (dx > 0 ? 1 : 0), y + (dy > 0 ? 1 : 0)];
            shore([ex, ez], along ? [ex + 1, ez] : [ex, ez + 1], [-dx, -dy], wyT[y * W + x] + 0.03);
          }
          // Cut over the low ground beside the basin: that ground's own bank, to the building's wall.
          else if (cutHere && !wet[n] && chasm(x, y) && !upperT(x, y)) {
            const [ex, ez] = [x + (dx > 0 ? 1 : 0), y + (dy > 0 ? 1 : 0)];
            const inWater = outer.has(basin[y * W + x]) || !!nearField[n];
            this.ledge(this.corner([ex, ez]), this.corner(along ? [ex + 1, ez] : [ex, ez + 1]), [-dx, -dy], cutTo[n] * LEVEL_HEIGHT, inWater ? wyT[y * W + x] - SUNK : null);
            this.cornice[this.cornice.length - 1].shore = wyT[y * W + x] + 0.03;
          }
          // Level 3's: its arcades; but an upper basin's edge on the plateau's floor, its ledge.
          const edge = k < (along ? W : H) && chasm(x, y) && !off(x + dx, y + dy) && !chasm(x + dx, y + dy) && !cutHere
            && (upperT(x, y) ? heightAt(map, x + dx + 0.5, y + dy + 0.5) > TOP3 - 0.5 : !this.n3.has(n));
          // Set back by a resource, or round the corner from one that is (else the two parapets, one out in the water and
          // one on the ground, left a pit between them, the user 22/12: « sans interruption jusqu'au parapet »).
          const setBack = (j: number) => outer.has(basin[y * W + x]) || !!nearField[j] || [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) =>
            !off(x + a, y + b) && !chasm(x + a, y + b) && !!nearField[(y + b) * W + x + a]); // the same water tile's other side
          const inWater = edge && setBack(n) && !upperT(x, y) && !pavilion.has(n); // an upper basin's ledge stays on its edge, resources or not
          const [r0x, r0y] = along ? [run, line] : [line, run];
          // Not on past a change of level: the kiosk's ledge ran on a storey over the ground beside it.
          if (edge && run >= 0 && inWater === wetRun && map.level[n] === map.level[(r0y + dy) * W + r0x + dx] && Math.abs(wyT[y * W + x] - wyT[r0y * W + r0x]) < 0.01) continue;
          if (run >= 0) {
            const [x0, y0] = along ? [run, line] : [line, run];
            const len = k - run;
            const wy = wyT[y0 * W + x0];
            const g = heightAt(map, x0 + dx + 0.5, y0 + dy + 0.5);
            // The edge's line: the chasm tile's side toward the ground.
            const [ex, ez] = [x0 + (dx > 0 ? 1 : 0), y0 + (dy > 0 ? 1 : 0)];
            const [p, q]: [number, number][] = along ? [[x0, ez], [x0 + len, ez]] : [[ex, y0], [ex, y0 + len]];
            // A kiosk's own runs on over the water, a storey up, on the basin's near side (the user, 22/12: « Ce pan en
            // l'air, je l'aimais bien, reprend le »).
            if (dy > 0 && !outer.has(basin[y0 * W + x0])) while (q[0] < W && chasm(q[0], y0) && !chasm(q[0], y0 + 1) && map.level[(y0 + 1) * W + q[0]] < map.level[(y0 + 1) * W + x0]) q[0]++;
            // An upper basin's: its margelle down to the floor, out over the water, so its sides follow the margelle's
            // rounded corners to the bottom (the user, 22/12: « suivre l'ondulation du bord jusqu'au fond du bassin »).
            const deep = upperT(x0, y0);
            // One straight piece, or from corner to corner where they are drawn off the grid (straightened()).
            const at = (j: number): Point => (along ? [p[0] + j, ez] : [ex, p[1] + j]);
            const whole = Math.max(q[0] - p[0], q[1] - p[1]);
            const cuts = [0, ...Array.from({ length: whole }, (_, j) => j + 1).filter((j) => j === whole || [j - 1, j, j + 1].some((m) => m >= 0 && m <= whole && this.corner(at(m)) !== at(m) && this.moved.has(at(m)[1] * 1000 + at(m)[0])))];
            for (let c = 1; c < cuts.length; c++) {
              const [a, b] = [this.corner(at(cuts[c - 1])), this.corner(at(cuts[c]))];
              const n = facing(a, b, -dx, -dy);
              // The plants' hollow, dry, with no parapet before it (the user, 22/12: « enlever le bout de parapet »).
              if (hollow.has((y0 + dy) * W + x0 + dx)) { shore(a, b, n, wy + 0.03); continue; }
              // No ledge under the fountain's spout: the parapets either side run into its pool's rim (monument()).
              if (spouted(x0 + dx, y0 + dy)) {
                shore(a, b, n, wy + 0.03);
                for (const e of [a, b]) this.spout.set(`${e[0].toFixed(2)},${e[1].toFixed(2)}`, { n, hi: g });
                continue;
              }
              this.ledge(a, b, n, g, deep ? floorT[y0 * W + x0] : wetRun ? wy - SUNK : null, deep);
              const lit = !deep && cuts[c] <= len;
              if (lit) this.cornice[this.cornice.length - 1].shore = wy + 0.03;
              // Down to the lowest ground along it, not the run's first tile's: the worn edge dips, a dark slit under it (its own storey's alone).
              if (!deep && !wetRun) this.cornice[this.cornice.length - 1].low = Math.min(g, ...Array.from({ length: 2 * (cuts[c] - cuts[c - 1]) + 1 }, (_, i) => at(cuts[c - 1] + i / 2)).map(([x, z]) => heightAt(map, x + dx * 0.02, z + dy * 0.02)).filter((h) => h > g - LEVEL_HEIGHT / 2));
              if (pavilion.has((y0 + dy) * W + x0 + dx)) {
                this.cornice[this.cornice.length - 1].ring = true;
                // On the outer water the bank's own parapet runs on along its foot, from the ground on one side to the other's.
                const [i0, i1] = along ? [(y0 + dy) * W + x0 - 1, (y0 + dy) * W + x0 + len] : [(y0 - 1) * W + x0 + dx, (y0 + len) * W + x0 + dx];
                if (outer.has(basin[y0 * W + x0]) && map.level[i0] === map.level[i1] && map.level[i0] < map.level[(y0 + dy) * W + x0 + dx]) this.ledge(a, b, n, map.level[i0] * LEVEL_HEIGHT, wy - SUNK);
              }
              if (map.block?.[(y0 + dy) * W + x0 + dx]) this.cornice[this.cornice.length - 1].still = true;
            }
          }
          [run, wetRun] = edge ? [k, inWater] : [-1, false];
        }
      }
    }
    // Where the ground runs to the map's edge: the bank's parapet along it, from one end of the outer water to the next (a
    // bare wall there cut it in two).
    for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]] as const) {
      const tile = (k: number): Point => (dx === 0 ? [k, dy < 0 ? 0 : H - 1] : [dx < 0 ? 0 : W - 1, k]);
      const lv = (k: number) => {
        const [x, y] = tile(k);
        return off(x, y) || chasm(x, y) || map.block?.[y * W + x] || map.ramp[y * W + x] ? -1 : map.level[y * W + x];
      };
      for (let k = 0, run = 0; k < (dx === 0 ? W : H); k++) {
        if (k === 0 || lv(k) !== lv(k - 1)) run = k;
        if (lv(k) < 0 || lv(k + 1) === lv(k)) continue;
        const [[x0, y0], [x1, y1]] = [tile(run), tile(k)];
        const [ex, ey] = [dx > 0 ? 1 : 0, dy > 0 ? 1 : 0];
        this.ledge([x0 + ex, y0 + ey], dx === 0 ? [x1 + 1, y1 + ey] : [x1 + ex, y1 + 1], [dx, dy], lv(k) * LEVEL_HEIGHT, lv(k) * LEVEL_HEIGHT - 0.3 - SUNK); // as far out as the bank's own in the water
      }
    }
    // The upper basins' water over their lip into the basin below, as the Sanctuary's falls (the user, 22/12: « reprendre
    // l'animation de chute d'eau de sanctuaire abandonné »): one sheet along each run of lip tiles.
    const lipAt = new Set(lips.map(([x, y, dx, dy]) => `${x},${y},${dx},${dy}`));
    for (const [x, y, dx, dy] of lips) {
      const [ax, ay] = [Math.abs(dy), Math.abs(dx)]; // along the lip
      if (lipAt.has(`${x - ax},${y - ay},${dx},${dy}`)) continue; // not a run's first tile
      let n = 1;
      while (lipAt.has(`${x + ax * n},${y + ay * n},${dx},${dy}`)) n++;
      const g = new Group();
      // local x along the lip, +z out over the drop (the group turned so: its z the way of the fall)
      g.position.set(x + 0.5 + dx * 0.5 + ax * (n - 1) / 2, 0, y + 0.5 + dy * 0.5 + ay * (n - 1) / 2);
      g.rotation.y = Math.atan2(dx, dy);
      const [i, o] = [y * W + x, (y + dy) * W + x + dx];
      this.sanctuaryFall(g, -n / 2, n / 2, wyT[i] + 0.02, wyT[o], 0.02);
      this.root.add(g);
    }
    this.cornices();
  }

  /**
   * Where the cliffs' and banks' corners are drawn (`moved`): in straight runs (straighten()), the walked tiles as they are.
   * `ground`: what lies on a tile's side (0 north, then clockwise), an edge wherever two differ. Not by a stair, a
   * kiosk, a building or a fall, nor round a set piece, nor into a resource.
   */
  private straightened(map: GameMap, ground: (x: number, y: number, side: number) => number, cut: Int8Array, lips: [number, number, number, number][]): void {
    const [W, H] = [map.width, map.height];
    const edges: [Point, Point][] = [];
    const held = new Uint8Array((W + 1) * (H + 1));
    // Building A as drawn: the cliffs round it straighten too, clear of its walls.
    const baths = (map.decor ?? []).filter((d) => d.kind === 'baths').map(({ at: [x, y], dir }) => {
      const [w, h] = dir === 'E' || dir === 'W' ? [BATHS.half, BATHS.deep] : [BATHS.deep, BATHS.half];
      return [x - w, y - h, x + w, y + h];
    });
    const hold = (x: number, y: number, r: number) => {
      for (let j = Math.max(0, y - r); j <= Math.min(H, y + 1 + r); j++) for (let i = Math.max(0, x - r); i <= Math.min(W, x + 1 + r); i++) held[j * (W + 1) + i] = 1;
    };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const P: Point[] = [[x, y], [x + 1, y], [x + 1, y + 1], [x, y + 1]];
      if (cut[i] >= 0) edges.push([P[(cut[i] + 1) % 4], P[(cut[i] + 3) % 4]]);
      if (x + 1 < W && ground(x, y, 1) !== ground(x + 1, y, 3)) edges.push([P[1], P[2]]);
      if (y + 1 < H && ground(x, y, 2) !== ground(x, y + 1, 0)) edges.push([P[2], P[3]]);
      if (map.ramp[i]) hold(x, y, 1);
      if ((map.block?.[i] && !baths.some(([a, b, c, d]) => x + 1 > a - 1 && x < c + 1 && y + 1 > b - 1 && y < d + 1)) || this.kiosk.has(i) || this.pavilion.has(i)) hold(x, y, 0);
    }
    for (const [x, y] of lips) hold(x, y, 0);
    // The pools the user took as they are (B2's « Intégrer tel quel », the plants', « Validé ») keep their shapes.
    for (const { kind, at: [x, y] } of map.decor ?? []) if (!['baths', 'path', 'arcade', 'loggia', 'bay', 'gallery', 'belvedere', 'vault', 'diamond', 'spout', 'creature', 'druid', 'planting'].includes(kind)) hold(Math.floor(x), Math.floor(y), kind === 'monument' ? 9 : kind === 'plants' ? 3 : kind === 'canal' || kind === 'tunnel' ? 0 : 1);
    const still = ([x, y]: Point) => x === 0 || y === 0 || x === W || y === H || !!held[y * (W + 1) + x];
    let moved = new Map<number, Point>();
    for (let n = 0; n < 6; n++) {
      moved = straighten(edges, still, ([x, y]) => y * 1000 + x);
      const over = [...moved].filter(([, [x, y]]) => (map.fields ?? []).some(([a, b, s]) => x > a + 0.45 && x < a + s - 0.45 && y > b + 0.45 && y < b + s - 0.45)
        || baths.some(([a, b, c, d]) => x > a - 0.1 && x < c + 0.1 && y > b - 0.1 && y < d + 0.1));
      if (!over.length) break;
      for (const [k] of over) held[Math.floor(k / 1000) * (W + 1) + (k % 1000)] = 1;
    }
    // Level 3's straight runs: their corners at even steps, so each has room for its arch (the user, 22/12: « ouvertures
    // régulières tout le long »).
    evenRuns(edges, moved, still, ([x, y]) => y * 1000 + x, (p, q) => {
      const [mx, my] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
      return [[-0.25, -0.25], [0.25, -0.25], [0.25, 0.25], [-0.25, 0.25]].some(([a, b]) => this.n3.has(Math.floor(my + b) * W + Math.floor(mx + a)));
    });
    // The mirrored half as the first: a tie broken otherwise there would set the two sides apart.
    const twin = W === H && map.level.every((l, i) => l === map.level[(W - 1 - (i % W)) * W + W - 1 - Math.floor(i / W)]);
    for (const [k, p] of moved) {
      const [x, y] = [k % 1000, Math.floor(k / 1000)];
      const o = twin && x + y > W ? moved.get((W - x) * 1000 + W - y) : undefined;
      const to: Point = !twin || x + y < W ? p : x + y > W ? (o ? [W - o[1], W - o[0]] : [x, y]) : [(p[0] + W - p[1]) / 2, (p[1] + W - p[0]) / 2];
      this.moved.set(k, to);
      this.grid.set(to.map((v) => v.toFixed(3)).join(), [x, y]);
    }
  }

  /** The map's pieces (GameMap decor), each where the map put it, on the ground there. */
  private pieces(map: GameMap): void {
    let t = 0;
    const ground = (x: number, z: number) => heightAt(map, x, z);
    // The water's height under a point in a basin: the lowest ground round it, less the basin's drop.
    const waterAt = (x: number, z: number) => {
      let low = Infinity;
      for (let r = 1; r < 12 && low === Infinity; r++) {
        for (let dz = -r; dz <= r; dz++) for (let dx = -r; dx <= r; dx++) {
          const [tx, tz] = [Math.floor(x) + dx, Math.floor(z) + dz];
          if (tx < 0 || tz < 0 || tx >= map.width || tz >= map.height || (map.chasm?.[tz * map.width + tx] && !map.block?.[tz * map.width + tx])) continue;
          low = Math.min(low, heightAt(map, tx + 0.5, tz + 0.5));
        }
      }
      return (low === Infinity ? 0 : low) - 0.3;
    };
    const wet = (x: number, z: number) => !!map.chasm?.[Math.floor(z) * map.width + Math.floor(x)] && !map.block?.[Math.floor(z) * map.width + Math.floor(x)];
    // The neutral buildings (`block` chasms): one pavilion over each group of their tiles, its height its own.
    // Those under a set piece of its own (STANDING) carry that piece, no pavilion.
    const seen = new Uint8Array(map.width * map.height);
    const own = new Set((map.decor ?? []).filter((d) => STANDING.has(d.kind)).map((d) => Math.floor(d.at[1]) * map.width + Math.floor(d.at[0])));
    for (let i = 0; i < seen.length; i++) {
      if (!map.block?.[i] || !map.chasm?.[i] || seen[i]) continue;
      let bare = !own.has(i);
      let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
      const todo = [i];
      seen[i] = 1;
      while (todo.length) {
        const j = todo.pop()!;
        const [x, z] = [j % map.width, Math.floor(j / map.width)];
        [x0, z0, x1, z1] = [Math.min(x0, x), Math.min(z0, z), Math.max(x1, x), Math.max(z1, z)];
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = (z + dz) * map.width + x + dx;
          if (x + dx < 0 || z + dz < 0 || x + dx >= map.width || z + dz >= map.height || seen[k] || !map.block[k] || !map.chasm[k]) continue;
          if (own.has(k)) bare = false;
          seen[k] = 1;
          todo.push(k);
        }
      }
      if (!bare) continue;
      const [w, d] = [x1 - x0 + 1, z1 - z0 + 1];
      const y = map.level[i] * LEVEL_HEIGHT;
      const h = 2.2 + Math.min(w, d) * 0.35;
      const [cx, cz] = [x0 + w / 2, z0 + d / 2];
      this.block(cx, cz, w - 0.3, h, d - 0.3, y, true);
      this.put(tiledBox(w + 0.1, 0.25, d + 0.1), this.trim, cx, y + h + 0.12, cz); // its cornice
      // A smaller storey over the larger ones: a pavilion, not a crate.
      if (Math.min(w, d) >= 3) this.block(cx, cz, w - 1.6, 0.9, d - 1.6, y + h + 0.25);
    }
    const yawOf = (d: Dir | undefined) => (d === 'E' ? Math.PI / 2 : d === 'N' ? Math.PI : d === 'W' ? -Math.PI / 2 : 0);
    const at = (x: number, y: number, z: number, yaw: number, build: () => void) => {
      this.xf = new Matrix4().makeRotationY(yaw).setPosition(x, y, z);
      build();
      this.xf = null;
    };
    const kit: Kit = {
      put: (g, m, x, y, z) => this.put(g, m, x, y, z),
      trim: this.trim, plain: this.plain, tiles: this.floors[3], blue: this.blue, cyan: this.cyan, leaf: this.leaf, cliff: this.cliff, marble: this.marble, water: this.water, bed: this.bed, lens: this.lens,
      fall: (x0, x1, lip, foot, z) => {
        const g = new Group();
        g.applyMatrix4(this.xf!);
        this.sanctuaryFall(g, x0, x1, lip, foot, z);
        this.root.add(g);
      },
    };
    for (const d of map.decor ?? []) {
      const [x, z] = d.at;
      const s = d.size;
      const floorY = wet(x, z) ? waterAt(x, z) + 0.3 : ground(x, z);
      t += 0.77;
      switch (d.kind) {
        case 'gate': {
          // Across the way through (`dir`): its pillars either side, its lintel over the passage.
          const across = d.dir === 'E' || d.dir === 'W';
          const half = 3.1 * s;
          at(x, floorY, z, 0, () => this.portal(across ? [0, -half] : [-half, 0], across ? [0, half] : [half, 0], 4.6 * s, 1.1 * s, true));
          break;
        }
        case 'arch': {
          const r = 3.4 * s;
          // In the plane across the way: along z for a way east or west.
          const yaw = d.dir === 'E' || d.dir === 'W' ? Math.PI / 2 : 0;
          at(x, floorY, z, yaw, () => {
            this.put(arc(r - 0.85 * s, r, 0, Math.PI, 0.9 * s).translate(0, 0, -0.45 * s), this.smooth, 0, 0, 0);
            for (const side of [-1, 1]) this.put(arc(r - 0.5 * s, r - 0.42 * s, 0.35, 2.8, 0.04).translate(0, 0, side * (0.45 * s + 0.12) - 0.02), this.cyan, 0, 0, 0);
          });
          break;
        }
        case 'octahedron':
          this.floating(x, floorY + 5.5 * s, z, new OctahedronGeometry(1.5 * s, 0).scale(1, 1.5, 1), this.smooth, t, 0.25);
          break;
        case 'cube':
          this.floating(x, floorY + 2.6 * s, z, tiledBox(1.4 * s, 1.4 * s, 1.4 * s), this.smooth, t, 0.3);
          break;
        case 'shard':
          this.floating(x, floorY + 3 * s, z, new OctahedronGeometry(0.7 * s, 0).scale(0.45, 1.7, 0.25), this.smooth, t, 0.35);
          break;
        case 'ring':
          this.floating(x, floorY + 3.2 * s, z, arc(1.75 * s, 2.1 * s, 0, Math.PI * 2, 0.32 * s), this.smooth, t + 1.1, 0.25);
          break;
        case 'fall': {
          // Over the map's edge: the water rolls off its basin and drops the whole outer wall.
          const g = new Group();
          g.position.set(x, 0, z);
          g.rotation.y = yawOf(d.dir);
          this.host = g;
          const top = waterAt(x - (d.dir === 'E' ? 0.5 : d.dir === 'W' ? -0.5 : 0), z - (d.dir === 'S' ? 0.5 : d.dir === 'N' ? -0.5 : 0));
          this.fall(0, -0.3, s, top, -4);
          this.host = this.root;
          this.root.add(g);
          break;
        }
        case 'cascade': {
          // Three low weirs across the basin, downstream (`dir`), each a short sheet of falling water.
          const g = new Group();
          g.position.set(x, 0, z);
          g.rotation.y = yawOf(d.dir);
          const wy = waterAt(x, z);
          this.host = g;
          at(x, 0, z, yawOf(d.dir), () => {
            for (let k = 0; k < 3; k++) this.put(tiledBox(s, 0.42, 0.3), this.trim, 0, wy - 0.06 + 0.21 - k * 0.1, -1.4 + k * 1.4);
          });
          for (let k = 0; k < 3; k++) this.fallSheetZ(0, -1.4 + k * 1.4 + 0.15, s - 0.2, wy + 0.15 - k * 0.1, 0.32);
          this.host = this.root;
          this.root.add(g);
          break;
        }
        case 'overflow': {
          const [x1, z1] = d.to!;
          const g = new PlaneGeometry(x1 - x, z1 - z).rotateX(-Math.PI / 2);
          this.put(g, this.shallow, (x + x1) / 2, ground((x + x1) / 2, (z + z1) / 2) + 0.05, (z + z1) / 2);
          break;
        }
        case 'canal': {
          // A narrow basin along a cliff's foot (the mockups, biomes/pool-rooms): its water between two curbs, a cyan
          // light along each.
          const [x1, z1] = d.to!;
          const along = x1 - x >= z1 - z; // its length along x
          const [cx, cz] = [(x + x1) / 2, (z + z1) / 2];
          const [len, wid] = along ? [x1 - x, z1 - z] : [z1 - z, x1 - x];
          at(cx, ground(cx, cz), cz, along ? 0 : Math.PI / 2, () => {
            this.put(new PlaneGeometry(len, wid - 0.5).rotateX(-Math.PI / 2), this.water, 0, 0.1, 0);
            for (const side of [-1, 1]) {
              this.put(tiledBox(len, 0.24, 0.25), this.trim, 0, 0.12, side * (wid / 2 - 0.125));
              this.put(new BoxGeometry(len, 0.035, 0.04), this.cyan, 0, 0.13, side * (wid / 2 - 0.27));
            }
          });
          break;
        }
        case 'tunnel': {
          // An opening in a cliff's face, `dir` into it: a niche of blue glass framed in marble, a cyan light under
          // its lintel (local -z is into the cliff, its face at z = 0, the niche just out of it).
          const [sx, sz] = d.dir === 'E' ? [1, 0] : d.dir === 'W' ? [-1, 0] : d.dir === 'N' ? [0, -1] : [0, 1];
          const lo = ground(x - sx * 0.5, z - sz * 0.5);
          const hi = ground(x + sx * 0.5, z + sz * 0.5);
          const w = 1.8 * s;
          const h = Math.max(0.8, Math.min(1.7 * s, hi - lo - 0.45));
          at(x, lo, z, yawOf(d.dir) + Math.PI, () => {
            this.put(new PlaneGeometry(w, h), this.blue, 0, h / 2, 0.03);
            for (const side of [-1, 1]) this.put(tiledBox(0.32, h + 0.3, 0.4), this.trim, side * (w / 2 + 0.16), (h + 0.3) / 2, 0.1);
            this.put(tiledBox(w + 0.64, 0.34, 0.46), this.trim, 0, h + 0.3 + 0.17, 0.13);
            this.put(new BoxGeometry(w, 0.04, 0.04), this.cyan, 0, h - 0.02, 0.05);
          });
          break;
        }
        case 'obelisk':
          at(x, floorY, z, 0, () => obelisk(kit));
          break;
        case 'parapet':
          at(x, floorY, z, yawOf(d.dir), () => parapet(kit, s));
          break;
        case 'bow':
          // Always thrown to the south-west, across the view: a mirrored map's copy keeps that way.
          at(x, floorY, z, Math.PI / 4, () => bow(kit));
          break;
        case 'monument':
          // On a cliff's edge, `dir` its front, down the view (the user, 22/12: « pour qu'elle fasse face au joueur »); a
          // mirrored map's copy (W and E) swaps its two sides.
          at(x, floorY, z, yawOf(d.dir), () => monument(kit, d.dir === 'W' || d.dir === 'E'));
          break;
        case 'hoop':
          this.afloat(map, { ...d, at: [x + HOOP.at[0], z + HOOP.at[2]] }, floorY + HOOP.at[1], 0.25, kit, hoop, HOOP.lean);
          break;
        case 'fountain':
          // `dir`: its front, away from the cliff; a mirrored map's copy (S and W) swaps its two sides.
          at(x, floorY, z, yawOf(d.dir), () => fountain(kit, d.dir === 'W' || d.dir === 'E'));
          break;
        case 'arcade': {
          // The straight run of its cliff's edges, less what its wall turns in at each end.
          const run = this.cornice.filter((c) => c.dug !== undefined && Math.abs(c.n[0] * c.n[1]) < 0.1 && dug(d, [(c.p[0] + c.q[0]) / 2, (c.p[1] + c.q[1]) / 2], c.n));
          if (!run.length) break;
          const [nx, nz] = run[0].n;
          const ends = run.flatMap((c) => [c.p, c.q]).map((e) => [e[0] * nz - e[1] * nx, this.turned.get(`${e[0].toFixed(2)},${e[1].toFixed(2)}`) ?? 0]).sort((a, b) => a[0] - b[0]);
          const [u0, u1] = [ends[0][0] + ends[0][1], ends[ends.length - 1][0] - ends[ends.length - 1][1]];
          const [u, v, lo] = [(u0 + u1) / 2, run[0].p[0] * nx + run[0].p[1] * nz, run[0].dug!];
          at(u * nz + v * nx, lo, v * nz - u * nx, yawOf(d.dir), () => arcade(kit, (u1 - u0) / 2, run[0].hi - lo, this.recess));
          break;
        }
        case 'loggia': {
          // `dir` S or W (a mirrored map's copy): its bank down the view, or up it.
          const s = d.dir === 'W' ? -1 : 1;
          at(x, LEVEL_HEIGHT * Math.round(ground(x + 2 * s, z + 2 * s) / LEVEL_HEIGHT), z, Math.PI / 4 + (s < 0 ? Math.PI : 0), () => loggia(kit, s, this.floors[1]));
          break;
        }
        case 'bay':
        case 'gallery':
        case 'belvedere':
          // `dir` toward the land, S or E; W or N, a mirrored map's copy.
          this.across(d, 0, kit, (k) => (d.kind === 'bay' ? bay(k, this.teal) : d.kind === 'gallery' ? gallery(k, this.teal) : belvedere(k, this.pale)));
          break;
        case 'creature':
          // `dir`: S, its plinth along z, or W, along x (a mirrored map's copy); the figure along it, to the viewer on both sides.
          at(x, floorY, z, d.dir === 'W' || d.dir === 'E' ? 0 : Math.PI / 2, () => plinth(kit, 1.75, 0.88));
          void this.statue('creature', x, floorY + PLINTH_H - 0.01, z, d.dir === 'W' || d.dir === 'E' ? 0 : Math.PI / 2);
          break;
        case 'druid':
          // Its plinth square to the map, the figure to the viewer, the same on both sides.
          at(x, floorY, z, 0, () => plinth(kit, 0.9, 0.9));
          void this.statue('druid', x, floorY + PLINTH_H - 0.01, z, Math.PI / 4);
          break;
        case 'vault':
          this.afloat(map, d, 2.95, 0.06, kit, vault);
          break;
        case 'diamond':
          this.afloat(map, d, 4.6, 0.06, kit, (k) => diamond(k, s));
          break;
        case 'spout':
          this.afloat(map, d, 4.2, 0, kit, (k) => spout(k, waterAt(x, z) - 4.2));
          break;
        case 'baths':
          // `dir`: the tower's end. N and E, a mirrored map's two sides, both turn its fronts to the view.
          at(x, floorY, z, yawOf(d.dir) - Math.PI / 2, () => baths(kit));
          break;
        case 'planting':
        case 'plants': {
          // At a wall's foot, `dir` away from it (none: a wall in biais, facing the view): on a basin's water, else on the ground.
          const [dx, dz] = d.dir === 'E' ? [1, 0] : d.dir === 'W' ? [-1, 0] : d.dir === 'N' ? [0, -1] : d.dir === 'S' ? [0, 1] : [Math.SQRT1_2, Math.SQRT1_2];
          const [px, pz] = [x + dx * 0.4, z + dz * 0.4];
          const foot = wet(px, pz) ? this.waters[Math.floor(pz) * map.width + Math.floor(px)] : ground(px, pz);
          at(x, foot, z, Math.atan2(dx, dz), () => plants(kit, s, Math.min(LEVEL_HEIGHT * 1.24, ground(x - dx * 0.4, z - dz * 0.4) - foot), wet(px, pz), 1 + Math.floor(t * 1000), d.flower));
          break;
        }
        case 'islet': {
          const [x1, z1] = d.to!;
          const [cx, cz] = [(x + x1) / 2, (z + z1) / 2];
          const wy = waterAt(cx, cz);
          this.block(cx, cz, x1 - x - 0.2, 1.1 + 0.4, z1 - z - 0.2, wy - 1.1);
          break;
        }
      }
    }
  }

  /** A statue on its plinth, in its unit's own pose (the user, 23/12: « OK »), of the cliffs' veined marble. */
  private async statue(name: string, x: number, y: number, z: number, yaw: number): Promise<void> {
    const g = (await new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/bains-${name}.glb`)).scene;
    g.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      o.geometry = toCreasedNormals(o.geometry, 0.7);
      o.geometry.setAttribute('uv', new BufferAttribute(new Float32Array(o.geometry.getAttribute('position').count * 2), 2));
      o.material = this.cliff;
      o.castShadow = o.receiveShadow = true;
    });
    g.position.set(x, y, z);
    g.rotation.y = yaw;
    this.root.add(g);
    this.root.updateMatrixWorld(true);
  }

  /** Builds a piece at `d`, at height `y`, turned to its `dir`: S or E as drawn; W or N their copy on a mirrored map, x for -z. */
  private across(d: Placed, y: number, kit: Kit, build: (k: Kit) => void): void {
    const copy = d.dir === 'W' || d.dir === 'N';
    const turn = new Matrix4().makeRotationY(d.dir === 'E' || d.dir === 'N' ? Math.PI / 2 : 0);
    if (copy) turn.premultiply(new Matrix4().set(0, 0, -1, 0, 0, 1, 0, 0, -1, 0, 0, 0, 0, 0, 0, 1));
    this.xf = turn.setPosition(d.at[0], y, d.at[1]);
    build(copy ? { ...kit, put: (g, m, px, py, pz) => kit.put(rewound(g), m, px, py, pz) } : kit);
    this.xf = null;
  }

  /**
   * A piece hanging over the water, turning slowly (`speed`, the other way on a mirrored map's copy). All of it in one fog,
   * the clearest of the water's under its middle and the nearest banks' on its four sides: read under each of its points,
   * the fog cut it in two.
   */
  private afloat(map: GameMap, d: Placed, y: number, speed: number, kit: Kit, build: (k: Kit) => void, lean = new Euler()): void {
    const [x, z] = d.at;
    const near: ([number, number, number] | undefined)[] = [];
    for (let j = Math.max(0, Math.floor(z) - 9); j < Math.min(map.height, z + 9); j++) for (let i = Math.max(0, Math.floor(x) - 9); i < Math.min(map.width, x + 9); i++) {
      if (map.chasm?.[j * map.width + i]) continue;
      const [dx, dz] = [i + 0.5 - x, j + 0.5 - z];
      const side = Math.abs(dx) > Math.abs(dz) ? (dx > 0 ? 0 : 1) : dz > 0 ? 2 : 3;
      const far = Math.hypot(dx, dz);
      if (far < (near[side]?.[2] ?? Infinity)) near[side] = [i + 0.5, j + 0.5, far];
    }
    const banks = [[x, z], ...near.flatMap((n) => (n ? [[n[0], n[1]]] : []))];
    const fog = banks.map(([i, j]) => `texture2D(fogMap, vec2(${i.toFixed(2)}, ${j.toFixed(2)}) / mapSize).r`).reduce((a, b) => `max(${a}, ${b})`);
    const own = new Map<Material, Material>();
    const lit = (m: Material): Material => {
      const known = own.get(m);
      if (known) return known;
      const c = m.clone();
      own.set(m, c);
      c.onBeforeCompile = (sh, r) => {
        m.onBeforeCompile(sh, r);
        sh.fragmentShader = sh.fragmentShader.replace(FOG_AT, fog);
        // Its stone's picture turns with it: laid from the piece's own middle.
        if (speed) sh.vertexShader = sh.vertexShader.replace('vBw = (modelMatrix * vec4(transformed, 1.0)).xyz;', 'vBw = transformed;');
      };
      c.customProgramCacheKey = () => `${m.customProgramCacheKey()}|${speed}|${banks.join()}`;
      return c;
    };
    const parts = new Map<Material, BufferGeometry[]>();
    const node = new Group();
    const mine: Kit = {
      ...kit,
      put: (g, m, px, py, pz) => parts.set(m, [...(parts.get(m) ?? []), (g.index ? g.toNonIndexed() : g).applyMatrix4(new Matrix4().makeTranslation(px, py, pz)).applyMatrix4(this.xf!)]),
      fall: (...a) => {
        const g = new Group();
        this.sanctuaryFall(g, ...a);
        for (const o of g.children as Mesh[]) o.material = lit(o.material as Material);
        node.add(g);
      },
    };
    this.across({ ...d, at: [0, 0] }, 0, mine, build);
    for (const [m, list] of parts) {
      const mesh = new Mesh(mergeGeometries(list), lit(m));
      mesh.castShadow = m !== this.water && m !== this.cyan;
      mesh.receiveShadow = true;
      if (m === this.cyan || m === this.blue) mesh.userData.noAo = true;
      node.add(mesh);
    }
    node.position.set(x, y, z);
    node.rotation.copy(lean); // it turns on its own axis, so leant
    this.root.add(node);
    if (speed) this.drifters.push({ node, y, phase: 0, bob: 0, spin: new Vector3(0, 1, 0), speed: d.dir === 'W' || d.dir === 'N' ? -speed : speed });
  }

  /** The big fall: a sheet `w` wide down the face z = `z` from `top` to `bottom`, centred on `x`; churn at its foot. */
  private fall(x: number, z: number, w: number, top: number, bottom: number, foot = bottom): void {
    const mat = fallShader(new MeshBasicMaterial({ side: DoubleSide }), foot);
    this.fog(mat);
    // The sheet stands a little off the wall; at the top the water rolls over the lip (a quarter round).
    const R = 0.45;
    const sheet = new Mesh(new PlaneGeometry(w, top - bottom - R), mat);
    sheet.position.set(x, (top - R + bottom) / 2, z + R + 0.05);
    this.host.add(sheet);
    const roll = new Mesh(new CylinderGeometry(R, R, w, 24, 1, true, 0, Math.PI / 2), mat);
    roll.rotation.z = Math.PI / 2; // its axis along x
    roll.position.set(x, top - R, z + 0.05);
    this.host.add(roll);
    const foamTex = picture('bains-ecume', streakTexture(true));
    foamTex.repeat.set(3, 1.5);
    this.scrolled.push([foamTex, 0.01, 0.02]);
    const fade = document.createElement('canvas');
    fade.width = fade.height = 128;
    const fg = fade.getContext('2d')!;
    fg.scale(1, 2); // a half-ellipse along the wall, zero at every edge of the plane
    const grad = fg.createRadialGradient(64, 0, 0, 64, 0, 64);
    grad.addColorStop(0, '#fff');
    grad.addColorStop(0.45, '#aaa');
    grad.addColorStop(1, '#000');
    fg.fillStyle = grad;
    fg.fillRect(0, 0, 128, 64);
    const foamMat = new MeshBasicMaterial({ map: foamTex, alphaMap: new KeptTexture(fade), color: 0xf2fafc, transparent: true, depthWrite: false });
    this.fog(foamMat);
    const foam = new Mesh(new PlaneGeometry(w * 1.3, 5), foamMat);
    foam.rotation.x = -Math.PI / 2;
    foam.position.set(x, bottom + 0.06, z + 2.5);
    this.host.add(foam);
  }

  /** A short sheet of water `w` wide over a step `drop` high, on the face z = `z`, facing +z. */
  private fallSheetZ(x: number, z: number, w: number, top: number, drop: number): void {
    const s = new Mesh(new PlaneGeometry(w, drop), this.shortFallMat());
    s.position.set(x, top - drop / 2, z + 0.05);
    this.host.add(s);
    // A white seam of foam where it lands, as on the mockup's cascade.
    const foam = new Mesh(new PlaneGeometry(w, 0.5), this.seamMat());
    foam.rotation.x = -Math.PI / 2;
    foam.position.set(x, top - drop + 0.33, z + 0.3);
    this.host.add(foam);
  }

  private shortFall: MeshBasicMaterial | null = null;
  /** The same falling water on a short step: its picture's streaks at their size, not squeezed into the step's height. */
  private shortFallMat(): MeshBasicMaterial {
    if (this.shortFall) return this.shortFall;
    this.shortFall = fallShader(new MeshBasicMaterial({ side: DoubleSide }), -99);
    this.fog(this.shortFall);
    return this.shortFall;
  }

  private seam: MeshBasicMaterial | null = null;
  private seamMat(): MeshBasicMaterial {
    if (this.seam) return this.seam;
    const t = picture('bains-ecume', streakTexture(true));
    t.repeat.set(2, 0.5);
    this.scrolled.push([t, 0.01, 0.02]);
    this.seam = new MeshBasicMaterial({ map: t, color: 0xf4fbfd, transparent: true, opacity: 0.85, depthWrite: false });
    this.fog(this.seam);
    return this.seam;
  }
}

/** Its normals on 16 bits: 8 bytes a vertex, not 12 (the fourth number is padding: graphics chips read them by fours). */
export function shortNormals(g: BufferGeometry): BufferGeometry {
  const n = g.getAttribute('normal');
  const short = new Int16Array(n.count * 4);
  for (let i = 0; i < n.count; i++) for (let c = 0; c < 3; c++) short[i * 4 + c] = Math.round(n.getComponent(i, c) * 32767);
  return g.setAttribute('normal', new BufferAttribute(short, 4, true));
}

/** A shape whose triangles are wound the other way: right side out again once mirrored. */
function rewound(g0: BufferGeometry): BufferGeometry {
  const g = g0.index ? g0.toNonIndexed() : g0;
  for (const a of Object.values(g.attributes)) for (let i = 0; i + 2 < a.count; i += 3) for (let c = 0; c < a.itemSize; c++) {
    const v = a.getComponent(i + 1, c);
    a.setComponent(i + 1, c, a.getComponent(i + 2, c));
    a.setComponent(i + 2, c, v);
  }
  return g;
}

/** A cornice along a cliff's top, p to q, out toward n; at(along, out): a point by the edge's middle. */
type Cornice = { ring?: boolean; dug?: number; p: [number, number]; q: [number, number]; n: [number, number]; len: number; hi: number; H: number; R: number; D: number; yaw: number; at: (lx: number, out: number) => [number, number]; foot?: number; skins?: BufferGeometry[]; flush?: boolean; unarch?: () => void; wet?: boolean; still?: boolean; low?: number; shore?: number }; // dug: over an arcade, the ground at its foot; shore: a basin's edge, the height of its light at the water; still: under a set piece, kept on its edge; foot: its bottom, if not on the ground; low: the lowest ground along it; skins: level 3's tiled skin under it; flush: a pool's margelle, its top at the ground's; unarch: its skin's arch filled in
/** A stair's parapet: a beam over the slope from its foot `a` to its head `b` (x, y on the slope, z), posts at its ends. */
type Rail = { a: [number, number, number]; b: [number, number, number]; posts: boolean; ends?: [boolean, boolean]; whole?: boolean; drop?: number }; // ends: a post at a, at b (else as `posts`); whole: level, not cut at a cornice met; drop: level, over a slope this far down at b

/** Two stairs' parapets meeting square at their feet, or at their heads: both to the point where they cross, one post there. */
export function joinRails(rails: Rail[]): void {
  const along = rails.filter((r) => r.posts).map((r) => {
    const len = Math.hypot(r.b[0] - r.a[0], r.b[2] - r.a[2]);
    return { r, len, u: [(r.b[0] - r.a[0]) / len, (r.b[2] - r.a[2]) / len] };
  });
  along.forEach((i, n) => along.slice(n + 1).forEach((j) => {
    if (Math.abs(i.u[0] * j.u[0] + i.u[1] * j.u[1]) > 0.1 || Math.abs(i.r.a[1] - j.r.a[1]) > 0.1) return;
    const [ex, ez] = [j.r.a[0] - i.r.a[0], j.r.a[2] - i.r.a[2]];
    const [si, sj] = [ex * i.u[0] + ez * i.u[1], -(ex * j.u[0] + ez * j.u[1])]; // the crossing, along each from its foot
    const k = Math.abs(si) < 1 && Math.abs(sj) < 1 ? 'a' : Math.abs(si - i.len) < 1 && Math.abs(sj - j.len) < 1 ? 'b' : null;
    if (!k) return;
    const y = (q: typeof i, t: number) => q.r.a[1] + (q.r.b[1] - q.r.a[1]) * Math.min(1, Math.max(0, t / q.len));
    const at: [number, number, number] = [i.r.a[0] + i.u[0] * si, (y(i, si) + y(j, sj)) / 2, i.r.a[2] + i.u[1] * si];
    i.r[k] = at;
    j.r[k] = [...at];
    j.r.ends = k === 'a' ? [false, j.r.ends?.[1] ?? true] : [j.r.ends?.[0] ?? true, false];
  }));
}
/** The parapets' beam: its height over the slope and its width (tiles). */
const RAIL_H = 0.34;
const RAIL_W = 0.3;
/** Half a stair's post's side. */
const PIER = RAIL_W / 2 + 0.05;

type Point = [number, number];

/** A stair in biais' landing: its front line from a to b, the points it covers, `past` beyond that line, and the whole stair's strip, its ends' ground too. */
type Curb = { out: Point[]; in: Point[]; y: number }; // its edge by the floor, its edge by the marble
type Head = { a: [number, number]; b: [number, number]; over: (x: number, y: number, past: number) => boolean; way: (x: number, y: number) => boolean };

/** The width of the blue line along each stair's nosing (tiles). */

type Wall = (out: number[], p: [number, number], q: [number, number], hi: [number, number], lo: [number, number], dx: number, dy: number) => void;

/**
 * The ramps in biais (map.ts rampTiles), each drawn whole instead of tile by tile, so its sides run straight along the
 * slope (the user, 20/12: no teeth along them) and it climbs in steps as the straight ramps do: a landing at its head,
 * two treads per half-diagonal between (twelve, as a straight ramp's three a tile over four), the risers facing
 * downhill, and an upright side down to the ground beside it, with the cliffs' blue band. Its outline is the
 * rectangle round its tiles along and across the slope: the units walk its tiles' slope, half a tile off at most.
 */
function diagonalStairs(map: GameMap, top0: number[], walls0: number[], bands0: number[], wall: Wall, rails: Rail[], noses0: number[], landed: Set<number>,
  walks: ((x: number, y: number) => boolean)[], feet: number[][], heads: Head[], curbs: Curb[],
  n3?: { top: number[]; walls: number[]; uv: number[] }): void {
  const [W, H] = [map.width, map.height];
  const seen = new Uint8Array(W * H);
  const L = DIAGONAL_LENGTH;
  for (let i0 = 0; i0 < W * H; i0++) {
    const d = map.ramp[i0];
    if (!d || !diagonal(d) || seen[i0] || map.tierLevels?.has(i0)) continue;
    const [dx, dy] = RAMP_STEP[d];
    // Up to level 3 in the validated look: in its own arrays, bare (no parapet, band nor nose).
    const plain = !!n3 && map.level[i0] === 2;
    const [top, walls, bands, noses] = plain ? [n3.top, n3.walls, [], []] : [top0, walls0, bands0, noses0];
    const s0 = top.length;
    // Its tiles (eight-way, the same way up), and their extent along (t) and across (p) the slope, at the tiles' centres.
    let [T, P0, P1] = [-Infinity, Infinity, -Infinity];
    const todo = [i0];
    seen[i0] = 1;
    while (todo.length) {
      const i = todo.pop()!;
      const [x, y] = [i % W, Math.floor(i / W)];
      const [tc, pc] = [dx * (x + 0.5) + dy * (y + 0.5), -dy * (x + 0.5) + dx * (y + 0.5)];
      [T, P0, P1] = [Math.max(T, tc), Math.min(P0, pc), Math.max(P1, pc)];
      for (let ey = -1; ey <= 1; ey++)
        for (let ex = -1; ex <= 1; ex++) {
          const [nx, ny] = [x + ex, y + ey];
          if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen[ny * W + nx] || map.tierLevels?.has(ny * W + nx) || map.ramp[ny * W + nx] !== d || map.level[ny * W + nx] !== map.level[i0]) continue; // two ramps touching: two stairs
          seen[ny * W + nx] = 1;
          todo.push(ny * W + nx);
        }
    }
    // The tiers it turns into on each side (pa, pb): where its foot's line crosses the next stair's.
    const met = [-1, 1].map((s) => {
      const t = map.tiers?.find(({ at: [x, y], up, level }) => {
        const [ux, uy] = RAMP_STEP[up];
        return level === map.level[i0] && ux * dx + uy * dy > 0 && s * (uy * dx - ux * dy) > 0 && Math.abs(dx * x + dy * y - (T - L)) < 0.01;
      });
      return t ? -dy * t.at[0] + dx * t.at[1] : null;
    });
    if (met[0] !== null) P0 = met[0];
    if (met[1] !== null) P1 = met[1];
    const lo = map.level[i0] * LEVEL_HEIGHT;
    const foot = lo - LEVEL_HEIGHT; // the sides go down past the ground beside, hidden under it
    const [pa, pb] = [P0 - 1, P1 + 1];
    // (t, p) back to the map: x = (dx t − dy p) / 2, y = (dy t + dx p) / 2.
    const at = (tt: number, pp: number): [number, number] => [(dx * tt - dy * pp) / 2, (dy * tt + dx * pp) / 2];
    const v = (tt: number, pp: number, h: number) => {
      const [x, y] = at(tt, pp);
      return [x, h, y];
    };
    // How far across its steps reach on side `s`: to the tiers there.
    const reach = (s: 0 | 1) => {
      const [m, o] = [met[s], s ? 1 : -1];
      return m === null ? (s ? pb : pa) : m - o * TIERS_R * Math.SQRT2;
    };
    const face = (out: number[], t0: number, t1: number, h: number, joint = false) => {
      const f = joint ? [v(t0, reach(0), h), v(t1, reach(0), h), v(t1, reach(1), h), v(t0, reach(1), h)] : [v(t0, pa, h), v(t1, pa, h), v(t1, pb, h), v(t0, pb, h)];
      // Wound to face up.
      const [u, w] = [f[1].map((c, k) => c - f[0][k]), f[2].map((c, k) => c - f[0][k])];
      const ny = u[2] * w[0] - u[0] * w[2];
      out.push(...(ny >= 0 ? [f[0], f[1], f[2], f[0], f[2], f[3]] : [f[0], f[2], f[1], f[0], f[3], f[2]]).flat());
    };
    const flat = (t0: number, t1: number, h: number, sides = true, over = false) => {
      face(top, t0, t1, h);
      if (!sides) return;
      // The top landing, out over the lower ground: the tiles under it.
      // Its way, between the parapets (a cornice may run on beside it, not across).
      if (over) walks.push((x, y) => {
        const [tt, pp] = [dx * x + dy * y, -dy * x + dx * y];
        return tt > t0 - 0.05 && tt < t1 + 0.05 && pp > pa + 2 * RAIL_W && pp < pb - 2 * RAIL_W;
      });
      if (over) for (let tt = t0; tt <= t1 + 1e-6; tt += 0.5) for (let pp = pa; pp <= pb + 1e-6; pp += 0.5) {
        const [lx, ly] = at(tt, pp).map(Math.floor);
        if (lx >= 0 && ly >= 0 && lx < W && ly < H) landed.add(ly * W + lx);
      }
      // Its two sides, and the band at their foot where they stand tall.
      for (const [pp, sx, sy] of [[pa, dy, -dx], [pb, -dy, dx]] as const) {
        const [a, b] = [at(t0, pp), at(t1, pp)];
        wall(walls, a, b, [h, h], [foot, foot], sx, sy);
        if (h - lo > 0.05) { // all along the side, to the foot (it stopped halfway: a break more)
          const o = 0.015;
          wall(bands, [a[0] + sx * o, a[1] + sy * o], [b[0] + sx * o, b[1] + sy * o], [lo + 0.1, lo + 0.1], [lo + 0.03, lo + 0.03], sx, sy);
        }
      }
    };
    const e = 0.004; // the landings over the ground's own tiles round them, a hair above (no flicker)
    const k0 = top.length;
    flat(T - L - 1, T - L, lo + e);
    // The strip at its foot is the lower ground's own floor, up to the first riser: no step there (the user, 22/12: « Ne
    // conserve pas la marche qui est au niveau du sol du bas : cela doit déjà être le sol du bas »).
    feet[map.level[i0]].push(...top.splice(k0));
    // The top landing out to the upper ground: a strip of the lower level may lie between (the user, 20/12: « l'escalier
    // est décollé »).
    const hi = lo + LEVEL_HEIGHT;
    let end = T + 1;
    // The upper ground's edge past the ramp's head may run in steps, a tile of the lower level every other line (drawn
    // as a smooth cliff a half-diagonal further): the landing reaches out to it.
    const lower = (tt: number) => {
      for (let pp = pa + 1; pp <= pb - 1 + 1e-6; pp++) {
        const [x, y] = at(tt, pp).map(Math.floor);
        if (x >= 0 && y >= 0 && x < W && y < H && map.level[y * W + x] <= map.level[i0]) return true;
      }
      return false;
    };
    while (end < T + 4 && lower(end + 0.5)) end++;
    const k1 = top.length;
    flat(T, end, hi + e, true, true);
    // Up to level 1, the strip past the posts is that level's own floor: in marble, it jutted out over it (stair 7).
    if (map.level[i0] === 0) feet[1].push(...top.splice(k1));
    if (!plain) {
      const w = CURB_W * Math.SQRT2;
      const y = hi + 0.012;
      if (map.level[i0] === 0) curbs.push({ out: [at(T + w, reach(0)), at(T + w, reach(1))], in: [at(T, reach(0)), at(T, reach(1))], y });
      else {
        // Round the landing: its front, and its sides where they lie on the upper floor.
        const from = ([[pa, -1], [pb, 1]] as const).map(([pp, s]) => {
          let t = end;
          for (; t > T; t -= 0.5) {
            const [gx, gy] = at(t - 0.25, pp + s * 0.5).map(Math.floor);
            const g = gy * W + gx;
            if (gx < 0 || gy < 0 || gx >= W || gy >= H || map.chasm?.[g] || map.ramp[g] || map.level[g] !== map.level[i0] + 1) break;
          }
          return t;
        });
        const [ia, ib] = [from[0] < end ? pa + w : pa, from[1] < end ? pb - w : pb];
        const [o, i] = [[at(end, pa), at(end, pb)], [at(end - w, ia), at(end - w, ib)]];
        if (from[0] < end) { o.unshift(at(from[0], pa)); i.unshift(at(from[0], ia)); }
        if (from[1] < end) { o.push(at(from[1], pb)); i.push(at(from[1], ib)); }
        curbs.push({ out: o, in: i, y });
      }
    }
    if (!plain) heads.push({ a: at(end, pa), b: at(end, pb), over: (x, y, past) => {
      const [tt, pp] = [dx * x + dy * y, -dy * x + dx * y];
      return tt > T - 0.5 && tt < end + past && pp > pa && pp < pb;
    }, way: (x, y) => {
      const [tt, pp] = [dx * x + dy * y, -dy * x + dx * y];
      return tt > T - L - 2 && tt < end + 2 && pp > pa + 0.1 && pp < pb - 0.1;
    } });
    // The parapets along both sides (the vignette's: a beam along the slope, a post at each end), a little inside.
    const inset = RAIL_W * Math.SQRT1_2; // half its width, in p (a unit of p is 1/√2 of a tile)
    if (!plain) for (const [s, pp] of [pa + inset, pb - inset].entries()) {
      if (met[s] !== null) continue;
      const [a, b] = [at(T - L, pp), at(T, pp)];
      // Let into the upper ground past the cliff's line: the parapet on the slope stops at the cliff, and the cliff's own
      // turns in along the stair, level, to its head (on the slope it ran on under the ground beside).
      const out = Math.sign(pp - (pa + pb) / 2);
      const above = (tt: number) => {
        const [x, y] = at(tt, pp + out).map(Math.floor);
        return x >= 0 && y >= 0 && x < W && y < H && !map.ramp[y * W + x] && map.level[y * W + x] > map.level[i0];
      };
      let tc = T;
      while (tc > T - L && above(tc - 0.25) && above(tc - 0.5)) tc -= 0.5;
      if (T - tc > 0.9) {
        // Down to where the cliff's own parapet, past its corner cut in biais, comes to the stair: the two threads meet there
        // on the level, no gap (the user, 22/12: « sa continuité n'est pas bien assurée »).
        const drop = (LEVEL_HEIGHT * (T - tc + 1.45)) / L;
        const c = at(tc - 1.45, pp);
        rails.push({ a: [a[0], lo, a[1]], b: [c[0], hi - drop, c[1]], posts: true, ends: [true, false] });
        const past = at(tc - 2.2, pp); // cut at the cliff's parapet
        rails.push({ a: [b[0], hi, b[1]], b: [past[0], hi, past[1]], posts: false, ends: [true, false], drop });
        continue;
      }
      rails.push({ a: [a[0], lo, a[1]], b: [b[0], hi, b[1]], posts: true });
      // On along the landing, level, to the upper ground's cliff, where the landing's side stands over the lower
      // ground (the user, 22/12: « Ici il y a un trou dans le parapet »).
      const [ox, oy] = at(T + 0.5, pp + Math.sign(pp - (pa + pb) / 2)).map(Math.floor);
      if (end > T + 1 && ox >= 0 && oy >= 0 && ox < W && oy < H && map.level[oy * W + ox] <= map.level[i0]) {
        const c = at(end - 0.15, pp);
        rails.push({ a: [b[0], hi, b[1]], b: [c[0], hi, c[1]], posts: false });
      }
    }
    const N = 2 * L;
    for (let k = 0; k < N; k++) {
      const [t0, t1] = [T - L + (k * L) / N, T - L + ((k + 1) * L) / N];
      const h = lo + (LEVEL_HEIGHT * (k + 1)) / N;
      face(top, t0, t1, h, true);
      face(noses, t0, t0 + 0.05, h + 0.003, true); // the nose's grey shadow (0.05 of t: about 0.035 of a tile)
      // The riser at its low edge, facing downhill, white as the tread.
      wall(top, at(t0, reach(0)), at(t0, reach(1)), [h, h], [h - LEVEL_HEIGHT / N, h - LEVEL_HEIGHT / N], -dx, -dy);
    }
    // Each side one face, its top along the steps' noses, then level to the landing (the user, 22/12: « les parties
    // latérales ne sont pas bien faites. On voit des ruptures de texture »: a slab a step, in steps under the parapet),
    // and its band all along the foot.
    const r = LEVEL_HEIGHT / N;
    for (const [s, [pp, sx, sy]] of ([[pa, dy, -dx], [pb, -dy, dx]] as const).entries()) {
      if (met[s] !== null) continue;
      const [a, m, b] = [at(T - L, pp), at(T - L / N, pp), at(T, pp)];
      wall(walls, a, m, [lo + r, hi], [foot, foot], sx, sy);
      wall(walls, m, b, [hi, hi], [foot, foot], sx, sy);
      const o = 0.015;
      wall(bands, [a[0] + sx * o, a[1] + sy * o], [b[0] + sx * o, b[1] + sy * o], [lo + 0.1, lo + 0.1], [lo + 0.03, lo + 0.03], sx, sy);
    }
    // The tiers round the corner, drawn once, from the stair whose joint is on its pb side.
    const joint = met[1];
    if (joint !== null) {
      const c0 = at(T - L, joint);
      tiersCorner(map, c0, [dx * Math.SQRT1_2, dy * Math.SQRT1_2], [-dy * Math.SQRT1_2, dx * Math.SQRT1_2], lo, foot,
        { top, walls, noses, floor: feet[1], landed, walks, curbs, wall }, L * Math.SQRT1_2, N);
    }
    // uv.x up the climb from the first step, twelve tiles a unit of t (six a tread).
    if (plain) for (let k = s0; k < top.length; k += 3) n3.uv.push((dx * top[k] + dy * top[k + 2] - (T - L)) * 12, 0);
  }
}

/** How far back from the crossing of two stairs' feet the top of the tiers between them runs (tiles). */
const TIERS_BACK = 4.6;

/**
 * A quarter of tiers between two stairs meeting at their feet at `c0`, climbing along `a` and `b`: their steps turn
 * round it in arcs; at the top a gallery back to the edge of the basin behind.
 */
function tiersCorner(map: GameMap, c0: Point, a: Point, b: Point, lo: number, foot: number,
  o: { top: number[]; walls: number[]; noses: number[]; floor: number[]; landed: Set<number>; walks: ((x: number, y: number) => boolean)[]; curbs: Curb[]; wall: Wall }, run: number, N: number): void {
  const [W, R] = [map.width, TIERS_R];
  const c: Point = [c0[0] - R * (a[0] + b[0]), c0[1] - R * (a[1] + b[1])];
  const pt = (rho: number, th: number): Point => [c[0] + rho * (Math.cos(th) * a[0] + Math.sin(th) * b[0]), c[1] + rho * (Math.cos(th) * a[1] + Math.sin(th) * b[1])];
  const flat = (out: number[], p: Point[], h: number) => {
    for (const [i, j, k] of [[0, 1, 2], [0, 2, 3]]) {
      const [q, r, s] = [p[i], p[j], p[k]];
      const up = (r[1] - q[1]) * (s[0] - q[0]) - (r[0] - q[0]) * (s[1] - q[1]) >= 0;
      for (const [x, y] of up ? [q, r, s] : [q, s, r]) out.push(x, h, y);
    }
  };
  const rho = (k: number) => R + (run * k) / N;
  const H = (k: number) => lo + (LEVEL_HEIGHT * k) / N;
  const M = 48;
  for (let k = 0; k < N; k++) {
    const [r0, r1] = [rho(k), rho(k + 1)];
    for (let m = 0; m < M; m++) {
      const [t0, t1] = [(Math.PI / 2) * (m / M), (Math.PI / 2) * ((m + 1) / M)];
      const [p, q] = [pt(r0, t0), pt(r0, t1)];
      const y = H(k + 1) + (k === N - 1 ? 0.006 : 0); // the last over the floor's own tiles
      flat(o.top, [p, q, pt(r1, t1), pt(r1, t0)], y);
      flat(o.noses, [p, q, pt(r0 + 0.035, t1), pt(r0 + 0.035, t0)], y + 0.003);
      o.wall(o.top, p, q, [H(k + 1), H(k + 1)], [H(k), H(k)], c[0] - (p[0] + q[0]) / 2, c[1] - (p[1] + q[1]) / 2);
    }
  }
  const arc = (e: number) => Array.from({ length: M + 1 }, (_, m) => pt(rho(N) + e, (Math.PI / 2) * (m / M)));
  o.curbs.push({ out: arc(CURB_W), in: arc(0), y: lo + LEVEL_HEIGHT + 0.012 });
  // The gallery: from the last tier back to a straight edge across the corner, over the basin behind.
  const hi = lo + LEVEL_HEIGHT;
  const [m, n]: Point[] = [[(a[0] + b[0]) * Math.SQRT1_2, (a[1] + b[1]) * Math.SQRT1_2], [(b[0] - a[0]) * Math.SQRT1_2, (b[1] - a[1]) * Math.SQRT1_2]];
  const back = (f: number, e = TIERS_BACK): Point => [c0[0] + m[0] * e + n[0] * 3.2 * (2 * f - 1), c0[1] + m[1] * e + n[1] * 3.2 * (2 * f - 1)];
  for (let i = 0; i < M; i++) {
    const [f0, f1] = [i / M, (i + 1) / M];
    flat(o.floor, [pt(rho(N), (Math.PI / 2) * f0), pt(rho(N), (Math.PI / 2) * f1), back(f1), back(f0)], hi + 0.004);
  }
  // The basin's wall under its edge, on the tiles' line: the cliffs draw none under a ramp's tiles.
  o.wall(o.walls, back(0, TIERS_BACK - 0.1), back(1, TIERS_BACK - 0.1), [hi, hi], [foot - 0.15, foot - 0.15], m[0], m[1]);
  // Behind the parapet's arc at the basin's own corners on that line, a sliver of floor.
  const wet = (g: number) => !!map.chasm?.[Math.floor(c0[1] + m[1] * TIERS_BACK + n[1] * g) * W + Math.floor(c0[0] + m[0] * TIERS_BACK + n[0] * g)];
  for (let g = -2.5; g < 3; g++) {
    if (wet(g - 0.5) === wet(g + 0.5)) continue;
    const s = wet(g + 0.5) ? 0.35 : -0.35;
    const p = (e: number, h: number): Point => [c0[0] + m[0] * (TIERS_BACK - 0.1 + e) + n[0] * (g + h), c0[1] + m[1] * (TIERS_BACK - 0.1 + e) + n[1] * (g + h)];
    flat(o.floor, [p(0, 0), p(0.35, 0), p(0, s), p(0, 0)], hi + 0.004);
  }
  const over = (x: number, y: number) => {
    const [e, g] = [(x - c0[0]) * m[0] + (y - c0[1]) * m[1], (x - c0[0]) * n[0] + (y - c0[1]) * n[1]];
    return e > 0 && e < TIERS_BACK && Math.abs(g) < 2.6;
  };
  o.walks.push(over);
  for (let y = Math.floor(c0[1]) - 6; y <= c0[1] + 6; y += 0.5) for (let x = Math.floor(c0[0]) - 6; x <= c0[0] + 6; x += 0.5) if (over(x, y)) o.landed.add(Math.floor(y) * W + Math.floor(x));
}
