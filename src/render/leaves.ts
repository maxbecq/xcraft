import { AdditiveBlending, Box3, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, ExtrudeGeometry, Group, type Material, Mesh, MeshBasicMaterial, MeshLambertMaterial, MeshStandardMaterial, Object3D, PlaneGeometry, RepeatWrapping, ShaderMaterial, Shape, SRGBColorSpace, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { veinTime } from './models';
import { canvas2d } from './canvas';
import { KeptTexture } from './kept';

/**
 * The Yggdrasill's foliage as alpha cards (the user, 03/12: "on tente le plan texturé"): its round leaf clumps, which
 * read as polygon balls, are taken out of the model and each replaced by a few crossed planes painted with leaf
 * clusters. One material for every tree (tint in the vertex colour), alpha-tested so nothing is sorted; a sway in the
 * wind, a soft light from inside the crown in its shader;
 * glowing pollen falling from under it (sparkles). Render only.
 */

/** Painted leaf clusters, four variants in a 2×2 atlas, white so the vertex colour tints them. */
function leafAtlas(): CanvasTexture {
  const S = 512, C = S / 2;
  const [cv, g] = canvas2d(S);
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell % 2) * C, oy = Math.floor(cell / 2) * C;
    g.save();
    g.beginPath();
    g.rect(ox, oy, C, C);
    g.clip();
    const leaves = [];
    for (let i = 0; i < 85; i++) {
      const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * C * 0.4;
      leaves.push({ x: ox + C / 2 + Math.cos(a) * r, y: oy + C / 2 + Math.sin(a) * r * 0.85, rot: rnd() * Math.PI * 2, len: C * (0.09 + rnd() * 0.07) });
    }
    // Lower leaves first, so the ones nearer the top (lit) lie over them.
    leaves.sort((p, q) => q.y - p.y);
    for (const l of leaves) {
      const up = 1 - (l.y - oy) / C; // 1 at the top of the clump
      const v = Math.round(105 + 125 * Math.min(1, 0.35 + up * 0.75) * (0.8 + rnd() * 0.2));
      const w = l.len * 0.42;
      g.save();
      g.translate(l.x, l.y);
      g.rotate(l.rot);
      g.beginPath();
      g.moveTo(-l.len / 2, 0);
      g.quadraticCurveTo(0, -w, l.len / 2, 0);
      g.quadraticCurveTo(0, w, -l.len / 2, 0);
      g.fillStyle = `rgb(${v},${v},${v})`;
      g.fill();
      g.strokeStyle = `rgba(0,0,0,0.25)`;
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(-l.len / 2, 0);
      g.lineTo(l.len / 2, 0);
      g.stroke();
      g.restore();
    }
    g.restore();
  }
  const t = new KeptTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const MATERIALS = new Map<string, MeshLambertMaterial>();
/** The tree's leaves. */
function leafMaterial(name = 'yggleaves'): MeshLambertMaterial {
  const had = MATERIALS.get(name);
  if (had) return had;
  // Lambert: no sheen at grazing angles, which turned the crown's sunlit side a pale grey.
  const m = new MeshLambertMaterial({ map: leafAtlas(), alphaTest: 0.45, side: DoubleSide, vertexColors: true });
  m.name = name;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.veinTime = veinTime;
    shader.vertexShader = `uniform float veinTime;\nattribute float aPhase;\nattribute float aInner;\nvarying float vInner;\nvarying float vPhase;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vInner = aInner;
      vPhase = aPhase;
      float sway = 0.035 * (0.4 + uv.y);
      transformed += vec3(sin(veinTime * 1.6 + aPhase), 0.0, cos(veinTime * 1.25 + aPhase * 1.7)) * sway;`,
    );
    shader.fragmentShader = `uniform float veinTime;\nvarying float vInner;\nvarying float vPhase;\n${shader.fragmentShader}`.replace(
      '#include <lights_fragment_end>',
      // full sun took a gold card past white under the tone mapping, a pale grey patch on the crown's sunlit side
      `#include <lights_fragment_end>
      reflectedLight.directDiffuse *= 0.55;`,
    ).replace(
      '#include <normal_fragment_begin>',
      // both faces lit as the crown's outside: a back face's turned normal lit it from the pale ground, a cream patch
      `#include <normal_fragment_begin>
      normal *= faceDirection;`,
    ).replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
      // a soft light from inside the crown
      totalEmissiveRadiance += diffuseColor.rgb * (0.1 + 0.35 * vInner);`,
    );
  };
  m.customProgramCacheKey = () => name;
  MATERIALS.set(name, m);
  return m;
}

export interface Clump { c: Vector3; r: number; tint: Color }

/**
 * Takes the round clumps out of `meshes` (parts made of welded triangles whose box is roughly as deep as it is wide,
 * the size of a leaf clump), leaving their other parts (hanging strands, trunk) as they were. Positions in `scene`'s
 * space. `above`: only clumps whose middle is higher than this.
 */
export function takeClumps(scene: Object3D, meshes: Mesh[], tint: (m: Mesh) => Color, above = -Infinity): Clump[] {
  scene.updateMatrixWorld(true);
  const into = scene.matrixWorld.clone().invert();
  const out: Clump[] = [];
  const p = new Vector3();
  for (const o of meshes) {
    const geo = o.geometry as BufferGeometry;
    const pos = geo.getAttribute('position');
    const n = pos.count;
    const index = geo.index ? Array.from(geo.index.array) : Array.from({ length: n }, (_, i) => i);
    const toScene = into.clone().multiply(o.matrixWorld);
    const at: Vector3[] = [];
    for (let i = 0; i < n; i++) at.push(p.fromBufferAttribute(pos, i).applyMatrix4(toScene).clone());
    // Weld by position (flat-shaded parts have a vertex per face corner), then join each triangle's corners.
    const key = new Map<string, number>();
    const parent: number[] = [];
    const id = at.map((v) => {
      const k = `${Math.round(v.x * 400)},${Math.round(v.y * 400)},${Math.round(v.z * 400)}`;
      let x = key.get(k);
      if (x === undefined) key.set(k, (x = parent.push(parent.length) - 1));
      return x;
    });
    const find = (x: number): number => (parent[x] === x ? x : (parent[x] = find(parent[x])));
    for (let t = 0; t < index.length; t += 3) {
      const a = find(id[index[t]]);
      parent[find(id[index[t + 1]])] = a;
      parent[find(id[index[t + 2]])] = a;
    }
    const boxes = new Map<number, { min: Vector3; max: Vector3; tris: number[] }>();
    for (let t = 0; t < index.length; t += 3) {
      const root = find(id[index[t]]);
      let b = boxes.get(root);
      if (!b) boxes.set(root, (b = { min: new Vector3(Infinity, Infinity, Infinity), max: new Vector3(-Infinity, -Infinity, -Infinity), tris: [] }));
      for (let k = 0; k < 3; k++) b.min.min(at[index[t + k]]), b.max.max(at[index[t + k]]);
      b.tris.push(t);
    }
    const drop = new Set<number>();
    for (const b of boxes.values()) {
      const e = b.max.clone().sub(b.min);
      const s = [e.x, e.y, e.z].sort((x, y) => x - y);
      const c = b.min.clone().add(b.max).multiplyScalar(0.5);
      if (b.tris.length < 20 || s[0] / s[2] < 0.3 || s[2] < 0.12 || s[2] > 1.4 || c.y < above) continue;
      out.push({ c, r: (s[0] + s[1] + s[2]) / 6, tint: tint(o) });
      for (const t of b.tris) drop.add(t);
    }
    if (!drop.size) continue;
    const keep: number[] = [];
    for (let t = 0; t < index.length; t += 3) if (!drop.has(t)) keep.push(index[t], index[t + 1], index[t + 2]);
    if (!keep.length) o.removeFromParent();
    else geo.setIndex(keep);
  }
  return out;
}

/** The cards: per clump three upright planes crossed round it and one lying nearly flat on top; `pollen`, the sparkles under them. */
export function cards(clumps: Clump[], floor: number, glow: Color, pollen = true): Mesh {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], phase: number[] = [], inner: number[] = [], centre: number[] = [];
  const mid = clumps.reduce((s, k) => s.add(k.c), new Vector3()).divideScalar(clumps.length);
  const reach = Math.max(...clumps.map((k) => k.c.distanceTo(mid) + k.r));
  const low = Math.min(...clumps.map((k) => k.c.y)), high = Math.max(...clumps.map((k) => k.c.y));
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const idx: number[] = [];
  for (const k of clumps) {
    // Lit as part of one round crown, not as flat cards: each card's normal is its clump's way out of the crown, upward.
    const out = k.c.clone().sub(mid).setY(0).normalize().add(new Vector3(0, 0.6, 0)).normalize();
    // The light inside glows under the crown, not on its sunlit top.
    const lift = (1 - Math.min(1, k.c.distanceTo(mid) / reach)) * (1 - 0.8 * (k.c.y - low) / Math.max(1e-3, high - low));
    const shade = 0.85 + rnd() * 0.25;
    const ph = rnd() * 6.28;
    const quad = (u: Vector3, v: Vector3) => {
      const cell = Math.floor(rnd() * 4);
      const u0 = (cell % 2) * 0.5, v0 = Math.floor(cell / 2) * 0.5;
      const base = pos.length / 3;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const q = k.c.clone().addScaledVector(u, a).addScaledVector(v, b);
        pos.push(q.x, q.y, q.z);
        nor.push(out.x, out.y, out.z);
        uv.push(u0 + (a + 1) * 0.25, v0 + (b + 1) * 0.25);
        col.push(k.tint.r * shade, k.tint.g * shade, k.tint.b * shade);
        phase.push(ph);
        inner.push(lift);
        centre.push(k.c.x, k.c.y, k.c.z); // its clump's middle, which it opens from while the tree grows (grow.ts)
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    };
    const w = k.r * 1.55, h = k.r * 1.3;
    const turn = rnd() * Math.PI;
    for (let i = 0; i < 3; i++) {
      const a = turn + (i * Math.PI) / 3;
      quad(new Vector3(Math.cos(a) * w, 0, Math.sin(a) * w), new Vector3(0, h, 0));
    }
    const a = rnd() * Math.PI * 2;
    quad(new Vector3(Math.cos(a), 0.15, Math.sin(a)).multiplyScalar(w * 1.1), new Vector3(-Math.sin(a), 0.08, Math.cos(a)).multiplyScalar(w * 1.1));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setAttribute('aPhase', new BufferAttribute(new Float32Array(phase), 1));
  g.setAttribute('aInner', new BufferAttribute(new Float32Array(inner), 1));
  g.setAttribute('aCentre', new BufferAttribute(new Float32Array(centre), 3));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const mesh = new Mesh(g, leafMaterial());
  mesh.name = 'fx_leaves';
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.userData.noAo = true;
  if (pollen) mesh.add(sparkles(clumps, mid, floor, glow));
  return mesh;
}

const SPARKLE = new Map<number, ShaderMaterial>();
/**
 * A tree's falling pollen. Its uniforms are shared per tint, so set before each draw: the ground under this tree (in
 * its own space) and when this copy first showed (its rain starts then). A method, not an `onBeforeRender` property:
 * clones keep it (Object3D.copy drops the property), and each clone takes its own `born` (userData is copied).
 */
class Pollen extends Mesh {
  override onBeforeRender(): void {
    const m = this.material as ShaderMaterial;
    // The build-placement ghost (place-ghost.ts) swaps in a plain material without these uniforms.
    if (!m.uniforms?.floor) return;
    this.userData.born ??= veinTime.value;
    m.uniforms.floor.value = this.userData.floor;
    m.uniforms.born.value = this.userData.born;
    m.uniformsNeedUpdate = true;
  }
}
/**
 * The old Yggdrasill's ether lights (the user, 03/12: "reprendre les scintillements de l'arbre d'origine", then: they
 * fall; then: only under the foliage, never on it). Specks fade in just under the crown's lower edge and sink slowly
 * to the ground like glowing pollen, drifting with the leaves' sway and a wind of their own, fading out near the
 * ground. In the tree's tint.
 * All in the shader: one mesh of camera-facing quads per tree, each quad's start and pace in its attributes; render
 * only. Shader effects go dark on a fogged ghost (views.ts toGhost) and stay hidden while it is built (materialise.ts).
 */
function sparkles(clumps: Clump[], mid: Vector3, floor: number, glow: Color): Mesh {
  const pos: number[] = [], corner: number[] = [], life: number[] = [], drift: number[] = [], idx: number[] = [];
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  // The crown's lower edge over a point: the lowest card bottom (cards() makes them 1.3 r below their clump's middle)
  // among the clumps over it.
  const under = (x: number, z: number) => {
    let y = Infinity;
    for (const k of clumps) if (Math.hypot(x - k.c.x, z - k.c.z) < k.r * 1.3) y = Math.min(y, k.c.y - k.r * 1.3);
    return y;
  };
  for (const k of clumps) {
    const out = k.c.clone().sub(mid).setY(0).normalize();
    for (let n = rnd() < 0.4 ? 1 : 2; n > 0; n--) {
      // Under the clump, leaning to the crown's outside so they fall clear of the trunk; born just below the leaves.
      const a = rnd() * Math.PI * 2, d = k.r * Math.sqrt(rnd()) * 0.9;
      const q = new Vector3(k.c.x + Math.cos(a) * d + out.x * k.r * 0.4, 0, k.c.z + Math.sin(a) * d + out.z * k.r * 0.4);
      q.y = Math.min(under(q.x, q.z), k.c.y - k.r * 1.3) - k.r * 0.15;
      if (q.y <= floor) continue;
      const seconds = 7 + rnd() * 5; // a fall
      const offset = rnd(); // where in it this one is at time 0
      const way = rnd() * Math.PI * 2; // its own wind
      const reach = 0.15 + rnd() * 0.35; // how far it drifts by the ground, in model units per unit of fall
      const base = pos.length / 3;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        pos.push(q.x, q.y, q.z);
        corner.push(a, b);
        life.push(seconds, offset);
        drift.push(Math.cos(way) * reach, Math.sin(way) * reach, rnd() * 6.28);
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aCorner', new BufferAttribute(new Float32Array(corner), 2));
  g.setAttribute('aLife', new BufferAttribute(new Float32Array(life), 2));
  g.setAttribute('aDrift', new BufferAttribute(new Float32Array(drift), 3));
  g.setIndex(idx);
  let m = SPARKLE.get(glow.getHex());
  if (!m) {
    m = new ShaderMaterial({
      uniforms: { veinTime, glow: { value: glow.clone() }, floor: { value: 0 }, born: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
      vertexShader: `uniform float veinTime;
        uniform float floor;
        uniform float born;
        attribute vec2 aCorner;
        attribute vec2 aLife;
        attribute vec3 aDrift;
        varying vec2 vCorner;
        varying float vGlow;
        void main() {
          float k = fract(veinTime / aLife.x + aLife.y);
          float fall = max(0.0, position.y - floor);
          vec3 p = position;
          p.y -= fall * k;
          // Its own wind, growing as it falls, and the leaves' sway (leafMaterial), gentle.
          p.xz += aDrift.xy * fall * k * k;
          p.xz += vec2(sin(veinTime * 1.6 + aDrift.z), cos(veinTime * 1.25 + aDrift.z * 1.7)) * 0.12 * smoothstep(0.0, 0.15, k);
          // Lit as it comes loose, out near the ground; a faint shimmer on the way down.
          float h = p.y - floor;
          vGlow = smoothstep(0.0, 0.06, k) * smoothstep(0.0, 0.6, h) * (0.75 + 0.25 * sin(veinTime * 5.0 + aDrift.z * 9.0));
          // A new tree's rain starts at the crown: none whose fall began before the tree showed (the user, 06/12).
          if (k * aLife.x > veinTime - born) vGlow = 0.0;
          vCorner = aCorner;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          mv.xy += aCorner * length(modelMatrix[0].xyz) * 0.08;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 glow;
        varying vec2 vCorner;
        varying float vGlow;
        void main() {
          float r = length(vCorner);
          if (r > 1.0 || vGlow <= 0.0) discard;
          float core = exp(-r * r * 16.0);
          float halo = exp(-r * r * 4.0) * 0.55;
          gl_FragColor = vec4((glow * halo + mix(glow, vec3(1.0), 0.7) * core) * vGlow * 1.9, 1.0);
        }`,
    });
    SPARKLE.set(glow.getHex(), m);
  }
  const mesh = new Pollen(g, m);
  mesh.userData.floor = floor;
  mesh.name = 'fx_sparkles';
  mesh.frustumCulled = false; // placed by its shader, down to the ground
  mesh.userData.noPick = true;
  mesh.userData.noShadow = true;
  mesh.userData.noAo = true;
  mesh.castShadow = false;
  return mesh;
}

const GOLD = new Color(0xf0b420);
const TINTS: Record<string, Color> = { leaf: new Color(0x80c860), leafglow: new Color(0x96e6c0) };

const EMBER = new Color(0xe0702a);

const SILVER = new Color(0xa8c0e8);

/** The Yggdrasills (one textured mesh each, tools/meshy/ygghybrid.py): their crown's clumps, above the trunk. Gold the
 * Branche; `ember` the Furieux, one clump in five glowing deep orange, no pollen; `silver` the
 * planted Protecteur, its three tiers silver-blue (the user, 04/12: a colour for each rank), the lowest one lower down. */
export function plantedLeaves(scene: Object3D, tone: 'gold' | 'ember' | 'silver' = 'gold'): void {
  const meshes: Mesh[] = [];
  scene.traverse((o) => o instanceof Mesh && meshes.push(o));
  const box = { min: Infinity, max: -Infinity };
  scene.updateMatrixWorld(true);
  for (const o of meshes) {
    o.geometry.computeBoundingBox();
    const b = o.geometry.boundingBox!.clone().applyMatrix4(o.matrixWorld);
    box.min = Math.min(box.min, b.min.y);
    box.max = Math.max(box.max, b.max.y);
  }
  // The Furieux Ent (tools/blender/dieux/furieux_ent.py): its clumps a part of their own, down to its wrist, none from its body.
  const own = meshes.filter((o) => (o.material as Material).name === 'ent_feuilles');
  const clumps = own.length
    ? takeClumps(scene, own, () => GOLD)
    : takeClumps(scene, meshes, () => (tone === 'silver' ? SILVER : GOLD), box.min + (box.max - box.min) * (tone === 'silver' ? 0.4 : 0.55));
  if (tone === 'ember') clumps.forEach((k, i) => i % 5 === 2 && (k.tint = EMBER));
  // none of the pollen under the Furieux's crown (the user, 09/12: « enlever l'effet de pollen magique »)
  if (clumps.length) scene.add(cards(clumps, box.min, tone === 'ember' ? EMBER : tone === 'silver' ? new Color(0xc8e0ff) : new Color(0xffc850), tone !== 'ember'));
}

/** Rune glyphs (ansuz, algiz, othala, tiwaz) cut into the stone: a dark groove, a pale blue stroke in it, a soft halo. */
function runeAtlas(): CanvasTexture {
  const W = 128, H = 256;
  const [cv, g] = canvas2d(W * 4, H);
  const runes = [
    [[40, 30, 40, 226], [40, 40, 95, 88], [40, 98, 95, 146]],
    [[64, 30, 64, 226], [64, 112, 24, 40], [64, 112, 104, 40]],
    [[64, 30, 100, 90], [64, 30, 28, 90], [100, 90, 24, 226], [28, 90, 104, 226]],
    [[64, 30, 64, 226], [64, 30, 22, 88], [64, 30, 106, 88]],
  ];
  g.lineCap = g.lineJoin = 'round';
  runes.forEach((lines, i) => {
    const pass = (style: string, width: number, blur: number) => {
      g.strokeStyle = style;
      g.lineWidth = width;
      g.shadowColor = blur ? '#7fd0ff' : 'transparent';
      g.shadowBlur = blur;
      g.beginPath();
      for (const [x0, y0, x1, y1] of lines) {
        g.moveTo(i * W + x0, y0);
        g.lineTo(i * W + x1, y1);
      }
      g.stroke();
    };
    pass('rgba(18,22,30,0.85)', 17, 0); // the groove
    pass('rgba(120,205,255,0.55)', 16, 28); // the halo
    pass('#bfe8ff', 8, 16);
    pass('#f4fcff', 3.5, 0);
  });
  const t = new KeptTexture(cv);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A fine stone grain, grey speckle with lighter flecks, for the stones' colour and bump. */
function grainTexture(): CanvasTexture {
  const S = 128;
  const [cv, g] = canvas2d(S);
  const img = g.createImageData(S, S);
  let seed = 5;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const r = rnd();
    const v = r > 0.97 ? 225 : 160 + (r - 0.5) * 60;
    const k = (y * S + x) * 4;
    img.data[k] = v - 6;
    img.data[k + 1] = v;
    img.data[k + 2] = v + 10;
    img.data[k + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  const t = new KeptTexture(cv);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(2, 2);
  t.colorSpace = SRGBColorSpace;
  return t;
}

let runeKit: { stone: BufferGeometry; stoneMat: MeshStandardMaterial; glyphs: BufferGeometry[]; glyphMat: MeshBasicMaterial } | undefined;

/** Shared by every Protecteur: the standing stone, chamfered; its four glyph planes; their materials. */
function runeParts(): NonNullable<typeof runeKit> {
  if (runeKit) return runeKit;
  const outline = new Shape();
  outline.moveTo(-0.15, -0.25);
  outline.lineTo(0.15, -0.25);
  outline.lineTo(0.13, 0.16);
  outline.lineTo(0.06, 0.25);
  outline.lineTo(-0.08, 0.24);
  outline.lineTo(-0.14, 0.14);
  outline.closePath();
  const stone = new ExtrudeGeometry(outline, { depth: 0.09, bevelEnabled: true, bevelThickness: 0.025, bevelSize: 0.022, bevelSegments: 1 });
  stone.translate(0, 0, -0.045); // its faces at z ±0.07
  const grain = grainTexture();
  const stoneMat = new MeshStandardMaterial({ color: 0x9aa2b0, map: grain, bumpMap: grain, bumpScale: 2, roughness: 0.85, flatShading: true });
  const glyphs = [0, 1, 2, 3].map((i) => {
    const q = new PlaneGeometry(0.19, 0.36);
    const uv = q.getAttribute('uv') as BufferAttribute;
    for (let k = 0; k < uv.count; k++) uv.setX(k, (uv.getX(k) + i) / 4);
    q.translate(0, -0.02, 0.0705);
    return q;
  });
  const glyphMat = new MeshBasicMaterial({ map: runeAtlas(), transparent: true, depthWrite: false, toneMapped: false });
  return (runeKit = { stone, stoneMat, glyphs, glyphMat });
}

/**
 * The planted Protecteur's guard runes (the user, 04/12, in place of its gold hoop; refined the same day: cut stones,
 * engraved runes glowing pale blue with a slow pulse): four standing stones, each with its rune facing out, round the
 * trunk a third of the way up. Named armillary_0, so the game turns the ring slowly (life.ts armillaries).
 */
export function runeRing(scene: Object3D): void {
  const box = new Box3().setFromObject(scene);
  const { stone, stoneMat, glyphs, glyphMat } = runeParts();
  const ring = new Group();
  ring.name = 'armillary_0';
  // The four stones as one mesh and the four runes as another, each placed in its vertices: two draws a pass, not eight.
  const stones: BufferGeometry[] = [];
  const runes: BufferGeometry[] = [];
  const g = new Object3D();
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    g.scale.setScalar(1.15);
    g.position.set(Math.cos(a) * 0.95, box.min.y + (box.max.y - box.min.y) * 0.27 + (i % 2) * 0.15, Math.sin(a) * 0.95);
    g.rotation.y = Math.atan2(Math.cos(a), Math.sin(a)); // its +z, the rune's face, out from the trunk
    g.updateMatrix();
    stones.push(stone.clone().applyMatrix4(g.matrix));
    runes.push(glyphs[i].clone().applyMatrix4(g.matrix));
  }
  const rune = new Mesh(mergeGeometries(runes), glyphMat);
  rune.onBeforeRender = () => glyphMat.color.setScalar(0.78 + 0.22 * Math.sin(veinTime.value * 2.1));
  ring.add(new Mesh(mergeGeometries(stones), stoneMat), rune);
  ring.traverse((o) => (o.userData.noPick = true));
  scene.add(ring);
}

/** The Blender Branche and Protecteur (tools/blender/dieux/buildings.py tree()): their leaf balls, not the hanging strands. */
export function blenderLeaves(scene: Object3D): Mesh | undefined {
  const meshes: Mesh[] = [];
  scene.traverse((o) => o instanceof Mesh && TINTS[(o.material as MeshStandardMaterial).name] && meshes.push(o));
  const floor = new Box3().setFromObject(scene).min.y;
  const clumps = takeClumps(scene, meshes, (o) => TINTS[(o.material as MeshStandardMaterial).name]);
  // Added by the caller once the model's own weathering and rim are on: they would dust the shared leaves pale.
  return clumps.length ? cards(clumps, floor, new Color(0x8ff5d0)) : undefined;
}

/**
 * A model's own flat leaves (the Branche's maple quads, material `mat`) made the tree's leaves for its growth
 * (grow.ts): named fx_leaves, each leaf given its middle (aCentre) to open from.
 */
export function ownLeaves(scene: Object3D, mat: string): void {
  scene.traverse((o) => {
    if (!(o instanceof Mesh) || (o.material as MeshStandardMaterial).name !== mat || !o.geometry.index) return;
    o.name = 'fx_leaves';
    o.userData.noAo = true; // as the cards': the ambient occlusion draws each card whole, a pale patch round its leaves
    const m = o.material as MeshStandardMaterial;
    m.onBeforeCompile = (shader) => {
      // as the cards' above: both faces lit as the crown's outside, a little light from within
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n      normal *= faceDirection;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n      totalEmissiveRadiance += diffuseColor.rgb * 0.25;');
    };
    m.customProgramCacheKey = () => 'ownleaves';
    const pos = o.geometry.getAttribute('position');
    const index = o.geometry.index.array;
    // each leaf is its own island of vertices: joined over its triangles
    const up = Array.from({ length: pos.count }, (_, i) => i);
    const find = (i: number): number => (up[i] === i ? i : (up[i] = find(up[i])));
    for (let t = 0; t < index.length; t += 3) {
      const a = find(index[t]);
      up[find(index[t + 1])] = a;
      up[find(index[t + 2])] = a;
    }
    const sum = new Map<number, [number, number, number, number]>();
    for (let i = 0; i < pos.count; i++) {
      const s = sum.get(find(i)) ?? [0, 0, 0, 0];
      s[0] += pos.getX(i); s[1] += pos.getY(i); s[2] += pos.getZ(i); s[3]++;
      sum.set(find(i), s);
    }
    const centre = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      const s = sum.get(find(i))!;
      centre.set([s[0] / s[3], s[1] / s[3], s[2] / s[3]], i * 3);
    }
    o.geometry.setAttribute('aCentre', new BufferAttribute(centre, 3));
  });
}
