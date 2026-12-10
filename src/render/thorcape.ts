import { BufferAttribute, BufferGeometry, DoubleSide, MeshBasicMaterial, type Object3D, SkinnedMesh } from 'three';
import { veinTime } from './models';

/**
 * Thor's energy cape (the user, 10/12: « je choisis de partir sur la variante avec la cape d'énergie »), an effect,
 * not cloth: one sheet from his shoulders down his back, on his rig's chest and hips so it follows his body. Made of
 * blue smoke and energy (the user, 11/12, after Frigg's Soumission v6, render/godfx.ts Tethers: « la technique de la
 * V6 est très jolie »): curls of smoke streaming down it in two layers at their own paces, dense and nearly opaque at
 * the shoulders, eaten into rags at its sides and hem, see-through low down like a comet's tail, a milky heart down
 * its middle; sharp arcs of lightning running down it, its edges rippling (in the vertex shader: no cloth
 * simulation). No additive balls of light (the spells' style). Render only; one draw more a Thor (models.ts model,
 * per copy).
 */

/** One sheet (the smoke frays its sides itself), filling its slot across the back. */
const BANDS = 1;
const FILL = 1;
/** Where they hang from (model frame: the shoulders' height, half the span across the back there) and down to. */
const TOP = 2.92;
const HEM = 0.3;
const SPAN_TOP = 0.4;
const SPAN_HEM = 0.92;
/** How far off the back they stand, at the shoulders and at the hem (model units). */
const OFF_TOP = 0.06;
const OFF_HEM = 0.68;
const ROWS = 16;
const COLS = 12;

/** Value noise, straight between its lattice points: a line bent by it bends in kinks, as lightning does. */
const NOISE = `float cHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cLin(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x);
  return mix(mix(mix(cHash(i), cHash(i + vec3(1, 0, 0)), f.x), mix(cHash(i + vec3(0, 1, 0)), cHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(cHash(i + vec3(0, 0, 1)), cHash(i + vec3(1, 0, 1)), f.x), mix(cHash(i + vec3(0, 1, 1)), cHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
// Smooth value noise for the smoke, and its curls: four octaves, the field bent by a coarser noise so its streaks
// curl and come apart (after Frigg's Soumission v6, render/godfx.ts).
float cN(vec2 p) {
  vec2 i = floor(p); vec2 f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(cHash(vec3(i, 0.0)), cHash(vec3(i + vec2(1, 0), 0.0)), f.x), mix(cHash(vec3(i + vec2(0, 1), 0.0)), cHash(vec3(i + vec2(1, 1), 0.0)), f.x), f.y);
}
float cCurl(vec2 p, float t) {
  vec2 q = vec2(cN(p * 0.7 + vec2(0.0, t * 0.35)), cN(p * 0.7 + vec2(5.2, -t * 0.3)));
  p += (q - 0.5) * 1.6;
  return 0.5 * cN(p) + 0.25 * cN(p * 2.03 + 1.7) + 0.15 * cN(p * 4.01 + 3.1) + 0.1 * cN(p * 8.07 + 5.9);
}`;

let material: MeshBasicMaterial | undefined;

function capeMaterial(): MeshBasicMaterial {
  if (material) return material;
  const m = new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.veinTime = veinTime;
    shader.vertexShader = `attribute vec3 aCape;\nuniform float veinTime;\nvarying vec3 vCape;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      {
        float u = aCape.x, v = aCape.y, b = aCape.z;
        float t = veinTime;
        // the whole band sways a little, more towards its hem; its edges ripple, waves running down them
        float edge = abs(u - 0.5) * 2.0;
        transformed.z -= (0.04 + 0.05 * sin(t * 1.3 + b * 1.9)) * v * v;
        transformed.z += sin(v * 9.0 - t * 3.2 + b * 2.1) * 0.05 * v * (0.35 + 0.65 * edge);
        transformed.x += sign(u - 0.5) * sin(v * 7.0 - t * 2.6 + b * 2.7) * 0.045 * edge * (0.25 + v);
      }
      vCape = aCape;`,
    );
    shader.fragmentShader = `uniform float veinTime;\nvarying vec3 vCape;\n${NOISE}\n${shader.fragmentShader}`.replace(
      '#include <opaque_fragment>',
      `{
        float u = vCape.x, v = vCape.y, b = vCape.z;
        float t = veinTime;
        // where on the sheet, in model units: across (X, -1..1 from its middle; px), down from the shoulders (py)
        float X = (u - 0.5) * 2.0;
        float px = X * (${SPAN_TOP.toFixed(2)} + ${(SPAN_HEM - SPAN_TOP).toFixed(2)} * v);
        float py = v * ${(TOP - HEM).toFixed(2)};
        // the smoke, stretched down the flow, its two layers streaming down at their own paces, a little against each
        // other across; spread out again (fbm gathers round its middle) so its dense and thin parts show
        float sa = cCurl(vec2(px * 3.2 + t * 0.12, py * 0.75 - t * 0.7), t);
        float sb = cCurl(vec2(px * 5.0 - t * 0.2 + 7.0, py * 1.4 - t * 1.5), t);
        float smoke = smoothstep(0.3, 0.7, 0.55 * sa + 0.45 * sb);
        // solid down its middle, its sides eaten into rags by the smoke, the more so down it
        float across = 1.0 - smoothstep(0.55 - 0.2 * v, 1.0, abs(X));
        float dense = smoke * 0.6 + across * (0.9 + 0.5 * (1.0 - v)) - 0.3 * abs(X) - 0.3 * v;
        float rags = smoothstep(0.25, 0.65, dense);
        // the comet: nearly opaque at the shoulders, see-through low down, its hem frayed by the smoke too
        float comet = 1.0 - smoothstep(0.5, 1.05, v + (smoke - 0.5) * 0.4);
        // (a thin veil under the rags, so the sheet holds together down its middle)
        float a = min(0.97, max(rags, 0.3 * across * (1.0 - v)) * comet * smoothstep(0.0, 0.05, v) * (0.8 + 0.2 * smoke));
        // deep blue in its thin smoke, brighter blue in its dense smoke, a milky heart down its middle
        float milk = exp(-X * X * 5.0) * (0.15 + 0.85 * smoke) * comet;
        vec3 col = mix(vec3(0.0, 0.05, 0.42), vec3(0.2, 0.55, 1.0), smoothstep(0.2, 0.9, smoke));
        col = mix(col, vec3(0.55, 0.78, 1.0), milk * 0.2);
        // arcs of lightning running down it in jolts, over the smoke: thin kinked lines, each lit for a stretch
        float bolt = 0.0;
        for (int i = 0; i < 4; i++) {
          float fi = float(i);
          float jolt = floor(t * 9.0 + fi * 3.7);
          vec3 at = vec3(v * 6.0 - t * 1.6 + fi * 11.0, fi * 2.3 + jolt * 0.37, fi);
          float x = (fi + 0.5) / 4.0 + (cLin(at) - 0.5) * 0.3 + (cLin(at * 3.1) - 0.5) * 0.08;
          float line = 1.0 - smoothstep(0.004, 0.012, abs(u - x) * ${(2 * SPAN_TOP).toFixed(2)} * (1.0 + v));
          float s = fract(v * 1.2 - t * 0.85 + fi * 0.37);
          float stretch = smoothstep(0.0, 0.06, s) * smoothstep(0.55, 0.35, s);
          float flicker = step(0.3, cHash(vec3(jolt, 1.0, fi)));
          bolt = max(bolt, line * stretch * flicker * (0.4 + 0.6 * rags));
        }
        col = mix(col, vec3(0.7, 0.9, 1.0), bolt);
        a = max(a, bolt * 0.9 * pow(1.0 - v, 0.6));
        outgoingLight = col;
        diffuseColor.a = a * opacity;
      }
      #include <opaque_fragment>`,
    );
  };
  m.customProgramCacheKey = () => 'thor-energy-cape';
  return (material = m);
}

/** The bands, made once for a body's mesh (shared by its copies): set off its back, read off its rest pose. */
const made = new WeakMap<BufferGeometry, BufferGeometry>();

function capeGeometry(body: BufferGeometry, torso: number, hips: number): BufferGeometry {
  const done = made.get(body);
  if (done) return done;
  // The back's depth at each row: the furthest back the body reaches there, within the span across it.
  const pos = body.getAttribute('position');
  const back = new Float32Array(ROWS + 1).fill(0);
  // the robe's middle across (the model is centred on its bounds, arms and all: the robe is a little off its x = 0)
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < pos.count; i++) if (pos.getY(i) > 0.6 && pos.getY(i) < 1.5) (lo = Math.min(lo, pos.getX(i))), (hi = Math.max(hi, pos.getX(i)));
  const mid = Number.isFinite(lo) ? (lo + hi) / 2 : 0;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const v = (TOP - y) / (TOP - HEM);
    if (v < -0.05 || v > 1.05) continue;
    const r = Math.round(Math.max(0, Math.min(1, v)) * ROWS);
    if (Math.abs(pos.getX(i) - mid) < SPAN_TOP + (SPAN_HEM - SPAN_TOP) * v) back[r] = Math.min(back[r], pos.getZ(i));
  }
  // smoothed, and never coming back in further down: the bands fall clear of the robe's folds
  for (let r = 1; r <= ROWS; r++) back[r] = Math.min(back[r], back[r - 1] + 0.02);
  const n = BANDS * (ROWS + 1) * (COLS + 1);
  const xyz = new Float32Array(n * 3);
  const cape = new Float32Array(n * 3);
  const skinIndex = new Uint8Array(n * 4);
  const skinWeight = new Float32Array(n * 4);
  const index: number[] = [];
  let k = 0;
  for (let b = 0; b < BANDS; b++) {
    const base = k;
    for (let r = 0; r <= ROWS; r++) {
      const v = r / ROWS;
      const span = SPAN_TOP + (SPAN_HEM - SPAN_TOP) * v;
      const y = TOP + (HEM - TOP) * v;
      for (let c = 0; c <= COLS; c++) {
        const u = c / COLS;
        // across its slot, on an arc round the back
        const s = (b + 0.5 + (u - 0.5) * FILL) / BANDS;
        const x = (s * 2 - 1) * span;
        const z = back[r] - (OFF_TOP + (OFF_HEM - OFF_TOP) * v) + Math.abs(x) * 0.25;
        xyz.set([mid + x, y, z], k * 3);
        cape.set([u, v, b], k * 3);
        // on the chest at the shoulders, handing over to the hips down the back
        const h = Math.min(1, Math.max(0, (v - 0.2) / 0.5));
        skinIndex.set([torso, hips, 0, 0], k * 4);
        skinWeight.set([1 - h, h, 0, 0], k * 4);
        k++;
      }
    }
    for (let r = 0; r < ROWS; r++)
      for (let c = 0; c < COLS; c++) {
        const a = base + r * (COLS + 1) + c;
        index.push(a, a + COLS + 1, a + 1, a + 1, a + COLS + 1, a + COLS + 2);
      }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(xyz, 3));
  g.setAttribute('aCape', new BufferAttribute(cape, 3));
  g.setAttribute('skinIndex', new BufferAttribute(skinIndex, 4));
  g.setAttribute('skinWeight', new BufferAttribute(skinWeight, 4));
  g.setIndex(index);
  g.computeBoundingSphere();
  made.set(body, g);
  return g;
}

/** Hangs the energy cape on a Thor's copy, on its body's skeleton (render/godrig.ts procRig). */
export function energyCape(g: Object3D): void {
  let body: SkinnedMesh | undefined;
  g.traverse((o) => void (!body && (o as SkinnedMesh).isSkinnedMesh && o.userData.godRig && !o.name.startsWith('marteau') && !o.name.startsWith('aura') && (body = o as SkinnedMesh)));
  if (!body?.parent) return;
  const bones = body.skeleton.bones;
  const torso = bones.findIndex((b) => b.name === 'grig_torso');
  const hips = bones.findIndex((b) => b.name === 'grig_hips');
  if (torso < 0 || hips < 0) return;
  const cape = new SkinnedMesh(capeGeometry(body.geometry, torso, hips), capeMaterial());
  cape.name = 'cape-energie';
  cape.position.copy(body.position);
  cape.quaternion.copy(body.quaternion);
  cape.scale.copy(body.scale);
  cape.bindMode = body.bindMode; // the rig's skins are detached (godrig): bound the same, it sits where the body is
  cape.bind(body.skeleton, body.bindMatrix);
  cape.frustumCulled = false;
  cape.castShadow = false;
  cape.renderOrder = 4; // after his halo (thorhammer.ts, 2) and the strike's flash (3): their additive light washed it out
  cape.userData.noPick = true;
  body.parent.add(cape);
}
