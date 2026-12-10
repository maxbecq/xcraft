import { BufferAttribute, BufferGeometry, DoubleSide, MeshBasicMaterial, type Object3D, RepeatWrapping, SkinnedMesh, type Texture, TextureLoader } from 'three';
import { veinTime } from './models';

/**
 * Thor's energy cape (the user, 10/12: « je choisis de partir sur la variante avec la cape d'énergie »), an effect,
 * not cloth: one sheet from his shoulders down his back, on his rig's chest and hips so it follows his body. Made of
 * painted blue energy (the user, 11/12, after Frigg's Soumission v7, render/godfx.ts Tethers: painted textures, not
 * computed noise): its painted shape (dense and broad at the shoulders, folds down it, rags at its hem) and a painted
 * flow streaming down it at two paces, eroding its sides and hem into rags with a thin lit rim; one hue, deep blue; sharp arcs of lightning running down it, its edges rippling (in the vertex shader: no cloth
 * simulation). No additive balls of light (the spells' style). Render only; one draw more a Thor (models.ts model,
 * per copy).
 */

/** One sheet (the smoke frays its sides itself), filling its slot across the back. */
const BANDS = 1;
const FILL = 1;
/** Where they hang from (model frame: the shoulders' height, half the span across the back there) and down to. */
const TOP = 2.92;
const HEM = 0.3;
const SPAN_TOP = 0.46; // as broad at the shoulders as the v4's overlapping bands
const SPAN_HEM = 1;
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
}`;

/**
 * Its colour (the user, 11/12: blue is the players' colour, « ça pourrait être une cape dorée ou de lumière »): its thin
 * parts, its folds, its rags' rims, its arcs of lightning.
 */
const TINTS = {
  bleu: { deep: [0.0, 0.06, 0.42], main: [0.04, 0.28, 0.9], rim: [0.3, 0.62, 1.0], bolt: [0.7, 0.9, 1.0] },
  or: { deep: [0.42, 0.2, 0.02], main: [0.92, 0.58, 0.1], rim: [1.0, 0.84, 0.42], bolt: [0.7, 0.9, 1.0] },
  lumiere: { deep: [0.78, 0.55, 0.24], main: [1.0, 0.86, 0.56], rim: [1.0, 0.94, 0.76], bolt: [0.6, 0.82, 1.0] },
  // a storm cloud: anthracite, barely blue, lit by white-blue lightning (no player palette holds a grey, render/access)
  orage: { deep: [0.07, 0.08, 0.1], main: [0.26, 0.28, 0.33], rim: [0.55, 0.6, 0.68], bolt: [0.78, 0.9, 1.0] },
  // dark copper, amber: away from the players' red (c8402f) and the yellows
  cuivre: { deep: [0.28, 0.09, 0.02], main: [0.72, 0.32, 0.08], rim: [0.95, 0.58, 0.28], bolt: [0.7, 0.9, 1.0] },
};
const TINT = Object.fromEntries(Object.entries(TINTS.orage).map(([k, c]) => [k, `vec3(${c.join(', ')})`])) as Record<keyof typeof TINTS.or, string>;

let material: MeshBasicMaterial | undefined;
const textures = new Map<string, Texture>();

/** A painted texture (public/textures), loaded the first time, tiling down the cape, its values as painted (data). */
function painted(name: string): Texture {
  let t = textures.get(name);
  if (!t) {
    t = new TextureLoader().load(`${import.meta.env.BASE_URL}textures/${name}`);
    t.wrapS = t.wrapT = RepeatWrapping;
    textures.set(name, t);
  }
  return t;
}

function capeMaterial(): MeshBasicMaterial {
  if (material) return material;
  const m = new MeshBasicMaterial({ transparent: true, depthWrite: false, side: DoubleSide });
  m.onBeforeCompile = (shader) => {
    shader.uniforms.veinTime = veinTime;
    shader.uniforms.uForme = { value: painted('fx-cape-forme.png') };
    shader.uniforms.uFlux = { value: painted('fx-cape-flux.png') };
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
    shader.fragmentShader = `uniform float veinTime;\nuniform sampler2D uForme;\nuniform sampler2D uFlux;\nvarying vec3 vCape;\n${NOISE}\n${shader.fragmentShader}`.replace(
      '#include <opaque_fragment>',
      `{
        float u = vCape.x, v = vCape.y, b = vCape.z;
        float t = veinTime;
        // across the sheet (X, -1..1 from its middle); the painted textures' rows run top down (flipped: v 0 at the top)
        float X = (u - 0.5) * 2.0;
        // the cape's painted shape (public/textures/fx-cape-forme.png: dense at the shoulders, folds down it, rags at
        // its hem), still on the sheet; the painted flow (fx-cape-flux.png) streaming down it at two paces, the second
        // mirrored (the doubling of Frigg's Soumission v7, render/godfx.ts); no computed noise
        // (the painting's dense part drawn down to the hem: its rags left below it, the user 11/12: no trailing strands)
        float shape = texture2D(uForme, vec2(u, 1.0 - v * 0.68)).r;
        float f1 = texture2D(uFlux, vec2(u, (1.0 - v) * 1.1 + t * 0.42)).r;
        float f2 = texture2D(uFlux, vec2(1.0 - u, (1.0 - v) * 0.75 + t * 0.26 + 0.37)).r;
        // dense and broad at the shoulders whatever the painting holds there, its sides soft
        float across = 1.0 - smoothstep(0.72, 1.0, abs(X));
        float top = (1.0 - smoothstep(0.2, 0.95, v)) * across;
        float body = clamp(shape * (0.55 + 0.45 * f1) + 0.45 * top, 0.0, 1.0);
        // eroded by the second flow, the more so down it and out to its sides, a thin lit rim on its rags
        float th = 0.06 + 0.12 * v + 0.1 * abs(X);
        float e = 0.35 * f2 + 0.8 * body + 0.1;
        float keep = smoothstep(th, th + 0.25, e);
        float rim = smoothstep(th, th + 0.04, e) - smoothstep(th + 0.06, th + 0.12, e);
        // its hem, at the robe's: undone into a few broad rags (a coarse, slow read of the flow), fading softly
        float broad = texture2D(uFlux, vec2(u * 0.35 + 0.2, 0.3 + t * 0.05)).r;
        float hem = smoothstep(0.8, 1.0, v + (broad - 0.5) * 0.22);
        float a = min(0.97, max(keep * (0.78 + 0.2 * body), 0.95 * top) * (1.0 - hem) * smoothstep(0.0, 0.04, v));
        // one hue (TINT): deeper in its thin parts, brighter on its folds and its rags' rims
        vec3 col = mix(${TINT.deep}, ${TINT.main}, body * (0.6 + 0.4 * f1));
        col = mix(col, ${TINT.rim}, clamp(rim * 0.6, 0.0, 1.0));
        a = max(a, rim * 0.45 * (1.0 - v) * (1.0 - hem));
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
          bolt = max(bolt, line * stretch * flicker * (0.4 + 0.6 * keep));
        }
        col = mix(col, ${TINT.bolt}, bolt);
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
