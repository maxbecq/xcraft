import { BufferAttribute, BufferGeometry, DoubleSide, MeshBasicMaterial, type Object3D, SkinnedMesh } from 'three';
import { veinTime } from './models';

/**
 * Thor's energy cape (the user, 10/12: « je choisis de partir sur la variante avec la cape d'énergie »), an effect,
 * not cloth: a few bands from his shoulders down his back, on his rig's chest and hips so they follow his body; a
 * translucent blue fading out towards the ground, sharp arcs of lightning running down them and flickering, their
 * edges rippling (in the vertex shader: no cloth simulation). Sharp lines, no additive balls of light (the spells'
 * style). Render only; one draw more a Thor (models.ts model, per copy).
 */

/** How many bands, and each one's share of its slot across the back (the rest, the gap to the next). */
const BANDS = 5;
const FILL = 1.25; // over 1: each band overlaps its neighbours, no gap to see the body through (v4)
/** Where they hang from (model frame: the shoulders' height, half the span across the back there) and down to. */
const TOP = 2.92;
const HEM = 0.3;
const SPAN_TOP = 0.4;
const SPAN_HEM = 0.92;
/** How far off the back they stand, at the shoulders and at the hem (model units). */
const OFF_TOP = 0.06;
const OFF_HEM = 0.68;
const ROWS = 16;
const COLS = 4;

/** Value noise, straight between its lattice points: a line bent by it bends in kinks, as lightning does. */
const NOISE = `float cHash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
float cLin(vec3 x) {
  vec3 i = floor(x); vec3 f = fract(x);
  return mix(mix(mix(cHash(i), cHash(i + vec3(1, 0, 0)), f.x), mix(cHash(i + vec3(0, 1, 0)), cHash(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(cHash(i + vec3(0, 0, 1)), cHash(i + vec3(1, 0, 1)), f.x), mix(cHash(i + vec3(0, 1, 1)), cHash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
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
        // deep blue, dense (the user, 10/12: « trop translucide », make it more solid), fading out only low down to the hem and soft where it leaves the shoulders; its edges brighter
        float fade = (1.0 - smoothstep(0.4, 1.0, v)) * smoothstep(0.0, 0.05, v); // v4: nearly solid down to mid-back
        float rim = smoothstep(0.3, 0.5, abs(u - 0.5));
        // energy flowing down it: soft streaks of brighter blue, sliding down and drifting across
        float flow = 0.5 + 0.5 * sin(v * 18.0 - t * 4.0 + sin(u * 6.2832 + b * 1.7 + t * 0.7) * 1.5 + b * 2.0);
        vec3 col = mix(vec3(0.0, 0.07, 0.55), vec3(0.1, 0.45, 1.0), max(rim, flow * 0.4));
        float a = min(0.97, fade * (0.9 + 0.06 * flow + 0.1 * rim));
        // two arcs of lightning on each band, running down it in jolts: thin kinked lines, each lit for a stretch
        float bolt = 0.0;
        for (int i = 0; i < 2; i++) {
          float fi = float(i);
          float jolt = floor(t * 9.0 + fi * 3.7 + b * 5.3);
          vec3 at = vec3(v * 6.0 - t * 1.6 + b * 3.1 + fi * 11.0, b + jolt * 0.37, fi);
          float x = 0.5 + (cLin(at) - 0.5) * 0.7 + (cLin(at * 3.1) - 0.5) * 0.18;
          float line = 1.0 - smoothstep(0.012, 0.04, abs(u - x));
          float s = fract(v * 1.2 - t * 0.85 + fi * 0.5 + b * 0.23);
          float stretch = smoothstep(0.0, 0.06, s) * smoothstep(0.55, 0.35, s);
          float flicker = step(0.3, cHash(vec3(jolt, b, fi)));
          bolt = max(bolt, line * stretch * flicker);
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
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const v = (TOP - y) / (TOP - HEM);
    if (v < -0.05 || v > 1.05) continue;
    const r = Math.round(Math.max(0, Math.min(1, v)) * ROWS);
    if (Math.abs(pos.getX(i)) < SPAN_TOP + (SPAN_HEM - SPAN_TOP) * v) back[r] = Math.min(back[r], pos.getZ(i));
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
        xyz.set([x, y, z], k * 3);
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
