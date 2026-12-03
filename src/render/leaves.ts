import { AdditiveBlending, Box3, BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, Mesh, MeshLambertMaterial, type MeshStandardMaterial, type Object3D, ShaderMaterial, SRGBColorSpace, Vector3 } from 'three';
import { veinTime } from './models';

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
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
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
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

const MATERIALS = new Map<string, MeshLambertMaterial>();
/** The tree's leaves (yggleaves) or Gaïa's robe (gaialeaves, its own atlas and a smaller sway). */
function leafMaterial(name = 'yggleaves'): MeshLambertMaterial {
  const had = MATERIALS.get(name);
  if (had) return had;
  const robe = name === 'gaialeaves';
  // Lambert: no sheen at grazing angles, which turned the crown's sunlit side a pale grey.
  const m = new MeshLambertMaterial({ map: robe ? gaiaAtlas() : leafAtlas(), alphaTest: 0.45, side: DoubleSide, vertexColors: true });
  m.name = name;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.veinTime = veinTime;
    shader.vertexShader = `uniform float veinTime;\nattribute float aPhase;\nattribute float aInner;\nvarying float vInner;\nvarying float vPhase;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vInner = aInner;
      vPhase = aPhase;
      float sway = ${robe ? '0.012' : '0.035 * (0.4 + uv.y)'};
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

interface Clump { c: Vector3; r: number; tint: Color }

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

/** The cards: per clump three upright planes crossed round it and one lying nearly flat on top. */
function cards(clumps: Clump[], floor: number, glow: Color): Mesh {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], phase: number[] = [], inner: number[] = [];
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
  g.setIndex(idx);
  g.computeBoundingSphere();
  const mesh = new Mesh(g, leafMaterial());
  mesh.name = 'fx_leaves';
  mesh.castShadow = true;
  mesh.receiveShadow = false;
  mesh.userData.noAo = true;
  mesh.add(sparkles(clumps, mid, floor, glow));
  return mesh;
}

const SPARKLE = new Map<number, ShaderMaterial>();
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
      uniforms: { veinTime, glow: { value: glow.clone() }, floor: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
      vertexShader: `uniform float veinTime;
        uniform float floor;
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
  const mesh = new Mesh(g, m);
  // The ground under this tree, in its own space (uniforms are shared per tint, so set before each draw).
  mesh.onBeforeRender = () => void (m.uniforms.floor.value = floor);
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

/** The planted Branche (one textured mesh, tools/meshy/ygghybrid.py): its gold crown's clumps, above the trunk. */
export function plantedLeaves(scene: Object3D): void {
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
  const clumps = takeClumps(scene, meshes, () => GOLD, box.min + (box.max - box.min) * 0.55);
  if (clumps.length) scene.add(cards(clumps, box.min, new Color(0xffc850)));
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
 * Gaïa's leaf atlas (the user, 03/12: "plus de variété"), 4×2 cells, white so the vertex colour tints them: willow
 * sprig, ivy sprig, oak cluster, round leaves, fern frond, dry curled leaves, small flowers, moss tuft. Each hangs or
 * grows from the cell's top edge (the card's top lies on its branch).
 */
export const SPECIES = ['willow', 'ivy', 'oak', 'round', 'fern', 'dry', 'flower', 'moss'] as const;
function gaiaAtlas(): CanvasTexture {
  const C = 256, cv = document.createElement('canvas');
  cv.width = C * 4;
  cv.height = C * 2;
  const g = cv.getContext('2d')!;
  let seed = 23;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const grey = (v: number, a = 1) => `rgba(${v},${v},${v},${a})`;
  const blade = (len: number, w: number) => {
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(w, len * 0.45, 0, len);
    g.quadraticCurveTo(-w, len * 0.45, 0, 0);
  };
  const lobes = (len: number, n: number, deep: number) => {
    g.beginPath();
    g.moveTo(0, 0);
    for (let i = 0; i <= n; i++) {
      const a = -1.5 + (3 * i) / n, r = len * (0.55 + 0.45 * Math.cos(a * 0.9));
      g.lineTo(Math.sin(a) * r * deep, Math.cos(a) * r);
      if (i < n) g.lineTo(Math.sin(a + 1.5 / n) * r * 0.55 * deep, Math.cos(a + 1.5 / n) * r * 0.75);
    }
    g.closePath();
  };
  const leaf = (x: number, y: number, rot: number, draw: () => void, v: number, vein = true, len = 0) => {
    g.save();
    g.translate(x, y);
    g.rotate(rot);
    draw();
    g.fillStyle = grey(v);
    g.fill();
    g.strokeStyle = grey(0, 0.12);
    g.lineWidth = 1;
    g.stroke();
    if (vein && len) {
      g.strokeStyle = grey(0, 0.16);
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(0, len * 0.9);
      for (let j = 1; j < 4; j++) {
        g.moveTo(0, len * j * 0.22);
        g.lineTo(len * 0.12, len * (j * 0.22 + 0.1));
        g.moveTo(0, len * j * 0.22);
        g.lineTo(-len * 0.12, len * (j * 0.22 + 0.1));
      }
      g.stroke();
    }
    g.restore();
  };
  const stem = (pts: (k: number) => readonly [number, number], w: number) => {
    g.strokeStyle = grey(140);
    g.lineWidth = w;
    g.beginPath();
    for (let k = 0; k <= 1.001; k += 0.1) g[k ? 'lineTo' : 'moveTo'](...pts(k));
    g.stroke();
  };
  SPECIES.forEach((kind, cell) => {
    const ox = (cell % 4) * C, oy = Math.floor(cell / 4) * C;
    g.save();
    g.beginPath();
    g.rect(ox, oy, C, C);
    g.clip();
    const shade = (k: number) => Math.round(160 + 80 * (1 - k * 0.5) * (0.8 + rnd() * 0.2));
    if (kind === 'willow' || kind === 'ivy' || kind === 'dry') {
      for (let s = 0; s < (kind === 'dry' ? 2 : 3); s++) {
        const x0 = ox + C * (0.3 + 0.2 * s), bend = (s - 1) * C * 0.14;
        const at = (k: number) => [x0 + bend * k * k, oy + C * (0.02 + 0.9 * k)] as const;
        stem(at, 2);
        const n = kind === 'ivy' ? 5 : 7;
        for (let i = 0; i < n; i++) {
          const k = (i + 0.5 + rnd() * 0.3) / n, [x, y] = at(k), side = i % 2 ? 1 : -1;
          const len = C * (kind === 'ivy' ? 0.17 : 0.25) * (0.75 + rnd() * 0.4);
          const draw = kind === 'ivy' ? () => lobes(len, 5, 1) : kind === 'dry' ? () => blade(len, len * (0.12 + rnd() * 0.15)) : () => blade(len, len * 0.32);
          leaf(x, y, side * (0.5 + rnd() * 0.5) - 0.1 + (kind === 'dry' ? side * 0.6 : 0), draw, shade(k), kind !== 'dry', len);
        }
      }
    } else if (kind === 'oak' || kind === 'round') {
      // A loose cluster on a short twig, fanning down.
      stem((k) => [ox + C * 0.5, oy + C * (0.02 + 0.35 * k)] as const, 3);
      for (let i = 0; i < 9; i++) {
        const a = -1.3 + (2.6 * i) / 8 + (rnd() - 0.5) * 0.3, len = C * (kind === 'oak' ? 0.3 : 0.2) * (0.75 + rnd() * 0.35);
        const x = ox + C * 0.5 + Math.sin(a) * C * 0.08, y = oy + C * 0.3 + Math.cos(a) * C * 0.08;
        leaf(x, y, -a, kind === 'oak' ? () => lobes(len, 7, 0.55) : () => blade(len, len * 0.5), shade(i / 9), true, len);
      }
    } else if (kind === 'fern') {
      for (let s = 0; s < 2; s++) {
        const x0 = ox + C * (0.35 + 0.3 * s), bend = (s ? 1 : -1) * C * 0.1;
        const at = (k: number) => [x0 + bend * k * k, oy + C * (0.02 + 0.94 * k)] as const;
        stem(at, 2);
        for (let i = 0; i < 16; i++) {
          const k = (i + 0.5) / 16, [x, y] = at(k), len = C * 0.16 * (1 - k * 0.7);
          for (const side of [-1, 1]) leaf(x, y, side * 1.2, () => blade(len, len * 0.22), shade(k), false);
        }
      }
    } else if (kind === 'flower') {
      for (let i = 0; i < 6; i++) {
        const x = ox + C * (0.2 + rnd() * 0.6), y = oy + C * (0.15 + rnd() * 0.6), r = C * (0.06 + rnd() * 0.04);
        for (let p = 0; p < 5; p++) leaf(x, y, (p / 5) * Math.PI * 2 + rnd() * 0.2, () => blade(r, r * 0.55), 245, false);
        g.fillStyle = grey(120);
        g.beginPath();
        g.arc(x, y, r * 0.28, 0, Math.PI * 2);
        g.fill();
      }
    } else {
      // moss: a tuft of small blobs, thickest at the top edge
      for (let i = 0; i < 160; i++) {
        const k = Math.pow(rnd(), 1.6), x = ox + C * (0.08 + rnd() * 0.84), y = oy + C * (0.02 + k * 0.6);
        g.fillStyle = grey(Math.round(150 + rnd() * 90));
        g.beginPath();
        g.arc(x, y, C * (0.015 + rnd() * 0.025) * (1 - k * 0.5), 0, Math.PI * 2);
        g.fill();
      }
    }
    g.restore();
  });
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Whether a texel (sRGB 0–255) is the robe's leaves: green over red and blue, not the pale face, gold, roots or cape. */
export const robeGreen = (r: number, g: number, b: number): boolean => g > r * 1.08 && g > b * 1.15 && Math.max(r, g, b) < 200;

interface Spot { p: Vector3; n: Vector3; a: number }

/** Points over the textured body where its texture is the robe's green, area-weighted, in `scene`'s space. */
function robeSpots(scene: Object3D, body: Mesh, count: number, rnd: () => number): Spot[] {
  const map = (body.material as MeshStandardMaterial).map;
  const img = map?.image as (CanvasImageSource & { width: number }) | undefined;
  const geo = body.geometry as BufferGeometry;
  const P = geo.getAttribute('position'), UV = geo.getAttribute('uv');
  if (!img?.width || !UV) return [];
  const W = 256, cv = document.createElement('canvas');
  cv.width = cv.height = W;
  const cx = cv.getContext('2d', { willReadFrequently: true })!;
  cx.drawImage(img, 0, 0, W, W);
  const px = cx.getImageData(0, 0, W, W).data;
  scene.updateMatrixWorld(true);
  const into = scene.matrixWorld.clone().invert().multiply(body.matrixWorld);
  const ix = geo.index ? Array.from(geo.index.array) : Array.from({ length: P.count }, (_, i) => i);
  const tris: { a: Vector3; b: Vector3; c: Vector3; n: Vector3; t: number[] }[] = [];
  const sums: number[] = [];
  let total = 0;
  for (let t = 0; t < ix.length; t += 3) {
    const a = new Vector3().fromBufferAttribute(P, ix[t]).applyMatrix4(into);
    const b = new Vector3().fromBufferAttribute(P, ix[t + 1]).applyMatrix4(into);
    const c = new Vector3().fromBufferAttribute(P, ix[t + 2]).applyMatrix4(into);
    const n = b.clone().sub(a).cross(c.clone().sub(a));
    const area = n.length() / 2;
    if (area < 1e-6) continue;
    tris.push({ a, b, c, n: n.normalize(), t: [ix[t], ix[t + 1], ix[t + 2]] });
    sums.push((total += area));
  }
  const out: Spot[] = [];
  for (let k = 0; k < count * 3 && out.length < count; k++) {
    const r = rnd() * total;
    let lo = 0, hi = sums.length - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (sums[m] < r) lo = m + 1;
      else hi = m;
    }
    const tr = tris[lo];
    let s1 = rnd(), s2 = rnd();
    if (s1 + s2 > 1) (s1 = 1 - s1), (s2 = 1 - s2);
    const w0 = 1 - s1 - s2;
    const u = UV.getX(tr.t[0]) * w0 + UV.getX(tr.t[1]) * s1 + UV.getX(tr.t[2]) * s2;
    const v = UV.getY(tr.t[0]) * w0 + UV.getY(tr.t[1]) * s1 + UV.getY(tr.t[2]) * s2;
    // glTF textures are not flipped: v down the image.
    const i = (Math.min(W - 1, Math.max(0, Math.floor(v * W))) * W + Math.min(W - 1, Math.max(0, Math.floor(u * W)))) * 4;
    if (!robeGreen(px[i], px[i + 1], px[i + 2])) continue;
    const p = tr.a.clone().multiplyScalar(w0).addScaledVector(tr.b, s1).addScaledVector(tr.c, s2);
    out.push({ p, n: tr.n, a: Math.atan2(p.x, p.z) });
  }
  return out;
}

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * A path over the robe from `from`: each step to a spot about `step` up (or down, step < 0) and `turn` radians round,
 * standing `lift` off the surface. Stops where the robe's green ends.
 */
function creep(spots: Spot[], from: Spot, steps: number, step: number, turn: number, lift: number, rnd: () => number): { p: Vector3; n: Vector3 }[] {
  const path = [{ p: from.p.clone().addScaledVector(from.n, lift), n: from.n }];
  let at = from;
  for (let k = 0; k < steps; k++) {
    let best: Spot | undefined, score = Infinity;
    const want = at.a + turn * (0.6 + rnd() * 0.8);
    for (const s of spots) {
      const dy = s.p.y - at.p.y;
      if (step > 0 ? dy < step * 0.5 || dy > step * 1.6 : dy > step * 0.5 || dy < step * 1.6) continue;
      const flat = Math.hypot(s.p.x - at.p.x, s.p.z - at.p.z);
      if (flat > Math.abs(step) * 1.8) continue;
      const sc = Math.abs(wrap(s.a - want)) * 2 + flat + rnd() * 0.15;
      if (sc < score) (score = sc), (best = s);
    }
    if (!best) break;
    at = best;
    path.push({ p: best.p.clone().addScaledVector(best.n, lift * (0.7 + rnd() * 0.6)), n: best.n });
  }
  return path;
}

/** A tube along `path`, radius from `r0` to `r1`, with knots; its vertices in `pos`/`nor`/`col`, triangles in `idx`. */
function tube(path: { p: Vector3; n: Vector3 }[], r0: number, r1: number, bark: Color, rnd: () => number, out: { pos: number[]; nor: number[]; col: number[]; idx: number[] }): void {
  if (path.length < 2) return;
  const SIDES = 6;
  const t = new Vector3(), s = new Vector3(), b = new Vector3(), q = new Vector3(), c = new Color();
  // Smooth the path with a midpoint per segment, so it bends rather than kinks.
  const pts: { p: Vector3; n: Vector3 }[] = [];
  path.forEach((x, i) => {
    pts.push(x);
    if (i < path.length - 1) pts.push({ p: x.p.clone().add(path[i + 1].p).multiplyScalar(0.5).addScaledVector(x.n, 0.02), n: x.n });
  });
  const base = out.pos.length / 3;
  pts.forEach((x, i) => {
    const k = i / (pts.length - 1);
    t.copy(pts[Math.min(pts.length - 1, i + 1)].p).sub(pts[Math.max(0, i - 1)].p).normalize();
    s.crossVectors(t, x.n).normalize();
    if (s.lengthSq() < 0.5) s.set(1, 0, 0);
    b.crossVectors(s, t).normalize();
    const knot = rnd() < 0.18 ? 1.5 + rnd() * 0.4 : 0.9 + rnd() * 0.2;
    const r = (r0 + (r1 - r0) * k) * knot;
    // Bark, some rings mossy.
    const moss = rnd() < 0.25 ? 0.6 : 0;
    c.copy(bark).multiplyScalar(0.8 + rnd() * 0.4).lerp(new Color(0.16, 0.24, 0.06), moss);
    for (let j = 0; j < SIDES; j++) {
      const a = (j / SIDES) * Math.PI * 2;
      q.copy(s).multiplyScalar(Math.cos(a)).addScaledVector(b, Math.sin(a));
      out.pos.push(x.p.x + q.x * r, x.p.y + q.y * r, x.p.z + q.z * r);
      out.nor.push(q.x, q.y, q.z);
      // the side facing up catches moss
      const up = Math.max(0, q.y) * 0.4;
      out.col.push(c.r + up * 0.05, c.g + up * 0.12, c.b);
    }
  });
  for (let i = 0; i < pts.length - 1; i++)
    for (let j = 0; j < SIDES; j++) {
      const p0 = base + i * SIDES + j, p1 = base + i * SIDES + ((j + 1) % SIDES);
      out.idx.push(p0, p1, p1 + SIDES, p0, p1 + SIDES, p0 + SIDES);
    }
}

const TINT: Record<(typeof SPECIES)[number], string[]> = {
  willow: ['#5a8a2c', '#6f9a34', '#4c7a2a'],
  ivy: ['#2f5a26', '#3d6b30', '#47782e'],
  oak: ['#587a24', '#6a8a2a', '#4a6a22'],
  round: ['#7fa63a', '#8fb04a', '#6e9a34'],
  fern: ['#4f8a3a', '#5e9a40'],
  dry: ['#b08a36', '#a06a2e', '#c4a040'],
  flower: ['#f4e6ee', '#fff2c4', '#e8d0f0'],
  moss: ['#6a8a2a', '#7a9a30'],
};
const WEIGHT: [(typeof SPECIES)[number], number][] = [['willow', 26], ['ivy', 24], ['oak', 14], ['round', 12], ['fern', 9], ['dry', 7], ['flower', 3], ['moss', 5]];

/**
 * Gaïa's robe as a growth (the user, 03/12: "moins un rideau de feuilles, plus des branches noueuses, des lianes, plus
 * de variété"): knotted branches climbing her robe from the hem round her body, side twigs, lianas hanging from her
 * shoulders and belt, leaf clumps of eight kinds along them with gaps between that show her darker robe and its inner
 * light. Bark tubes and leaf cards, both added to `scene` before procRig, which skins them with her body. Render only.
 */
export function gaiaFoliage(scene: Object3D): Mesh[] {
  let body: Mesh | undefined;
  scene.traverse((o) => o instanceof Mesh && (o.material as MeshStandardMaterial).name === 'meshy' && (body ??= o));
  if (!body) return [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const spots = robeSpots(scene, body, 2600, rnd);
  if (spots.length < 200) return [];
  const top = Math.max(...spots.map((s) => s.p.y));
  const bark = { pos: [] as number[], nor: [] as number[], col: [] as number[], idx: [] as number[] };
  const nodes: { p: Vector3; n: Vector3; liana: boolean }[] = [];
  const pick = (lo: number, hi: number) => {
    const ok = spots.filter((s) => s.p.y >= lo && s.p.y <= hi);
    return ok[Math.floor(rnd() * ok.length)];
  };
  // Trunks from the hem, spiralling up; side twigs off them.
  // A few more from the waist up to the hood.
  for (let i = 0; i < 22; i++) {
    const from = i < 14 ? pick(0.05, 0.5) : pick(top * 0.35, top * 0.6);
    if (!from) continue;
    const path = creep(spots, from, 6 + Math.floor(rnd() * 8), 0.22, (rnd() < 0.5 ? -1 : 1) * 0.16, 0.07, rnd);
    tube(path, 0.1, 0.035, new Color(0.3, 0.2, 0.11), rnd, bark);
    path.forEach((x) => nodes.push({ ...x, liana: false }));
    for (let j = 2; j < path.length - 1; j += 3) {
      if (rnd() < 0.5) continue;
      const near = spots.reduce((b, s) => (s.p.distanceToSquared(path[j].p) < b.p.distanceToSquared(path[j].p) ? s : b));
      const twig = creep(spots, near, 2 + Math.floor(rnd() * 3), rnd() < 0.5 ? 0.12 : -0.1, (rnd() < 0.5 ? -1 : 1) * 0.35, 0.06, rnd);
      tube(twig, 0.045, 0.015, new Color(0.3, 0.2, 0.11), rnd, bark);
      twig.forEach((x) => nodes.push({ ...x, liana: false }));
    }
  }
  // Lianas: thin, hanging from high on the robe, loose off it.
  for (let i = 0; i < 14; i++) {
    const from = pick(top * 0.45, top * 0.85);
    if (!from) continue;
    const path = creep(spots, from, 5 + Math.floor(rnd() * 7), -0.2, (rnd() - 0.5) * 0.2, 0.09, rnd);
    tube(path, 0.022, 0.01, new Color(0.17, 0.2, 0.09), rnd, bark);
    path.forEach((x) => nodes.push({ ...x, liana: true }));
  }
  // Leaf clumps along them: irregular, a few cards each, gaps between.
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], phase: number[] = [], inner: number[] = [], idx: number[] = [];
  const total = WEIGHT.reduce((s, [, w]) => s + w, 0);
  const species = (low: boolean) => {
    let r = rnd() * total;
    for (const [k, w] of WEIGHT) if ((r -= w) < 0) return k === 'moss' && !low ? 'ivy' : k;
    return 'willow';
  };
  // Clumps of their own over the whole robe too, more toward the shoulders and hood, so no part of it is bare.
  for (let i = 0; i < 240; i++) {
    const s = pick(rnd() < 0.5 ? top * 0.45 : 0.1, top);
    if (s) nodes.push({ p: s.p.clone().addScaledVector(s.n, 0.04), n: s.n, liana: false });
  }
  const tint = new Color(), u = new Vector3(), v = new Vector3(), c = new Vector3();
  for (const node of nodes) {
    if (rnd() < (node.liana ? 0.45 : 0.35)) continue;
    // The glowing face stays clear: nothing on the hood's front round it.
    if (node.p.y > top * 0.78 && node.p.z > 0 && Math.abs(node.p.x) < 0.5) continue;
    // Gaïa P (03/12): her bust, arms and hood are modelled; leaves only on the robe, so they read as on the board.
    if (node.p.y > top * 0.6) continue;
    const n = 1 + Math.floor(rnd() * (node.liana ? 2 : 4));
    for (let k = 0; k < n; k++) {
      const kind = node.liana ? (rnd() < 0.7 ? 'ivy' : 'willow') : species(node.p.y < top * 0.25);
      const cell = SPECIES.indexOf(kind), u0 = (cell % 4) * 0.25, v0 = Math.floor(cell / 4) * 0.5;
      const size = (kind === 'flower' ? 0.16 : kind === 'moss' ? 0.28 : 0.3 + rnd() * 0.25) * (node.liana ? 0.75 : 1);
      // Hanging from the node, turned a little round it, leaning out.
      v.set(0, -1, 0).addScaledVector(node.n, 0.35 + rnd() * 0.4).normalize();
      u.crossVectors(node.n, v).normalize();
      u.applyAxisAngle(v, (rnd() - 0.5) * 1.2);
      c.copy(node.p).addScaledVector(node.n, 0.03 + rnd() * 0.05).addScaledVector(u, (rnd() - 0.5) * 0.12);
      tint.setStyle(TINT[kind][Math.floor(rnd() * TINT[kind].length)], SRGBColorSpace).multiplyScalar(0.85 + rnd() * 0.3);
      const lit = node.n.clone().addScaledVector(v, -0.3).normalize();
      const base = pos.length / 3, ph = rnd() * 6.28;
      for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
        const q = c.clone().addScaledVector(u, (x * size) / 2).addScaledVector(v, y * size);
        pos.push(q.x, q.y, q.z);
        nor.push(lit.x, lit.y, lit.z);
        // the cell's top edge (canvas top, v high) on the node
        uv.push(u0 + ((x + 1) / 2) * 0.25, 1 - v0 - y * 0.5);
        col.push(tint.r, tint.g, tint.b);
        phase.push(ph);
        inner.push(node.liana ? 0 : 0.3); // the soft light from inside her robe, on the clumps against it
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }
  const out: Mesh[] = [];
  if (bark.idx.length) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(bark.pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(bark.nor), 3));
    g.setAttribute('color', new BufferAttribute(new Float32Array(bark.col), 3));
    g.setIndex(bark.idx);
    g.computeBoundingSphere();
    const m = new Mesh(g, new MeshLambertMaterial({ vertexColors: true }));
    m.material.name = 'gaiabark';
    m.name = 'fx_branches';
    m.castShadow = true;
    out.push(m);
  }
  if (idx.length) {
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
    g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
    g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
    g.setAttribute('aPhase', new BufferAttribute(new Float32Array(phase), 1));
    g.setAttribute('aInner', new BufferAttribute(new Float32Array(inner), 1));
    g.setIndex(idx);
    g.computeBoundingSphere();
    const m = new Mesh(g, leafMaterial('gaialeaves'));
    m.name = 'fx_robeleaves';
    m.castShadow = true;
    m.userData.noAo = true;
    out.push(m);
  }
  for (const m of out) scene.add(m);
  return out;
}
