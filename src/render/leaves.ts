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
  const m = new MeshLambertMaterial({ map: robe ? sprigAtlas() : leafAtlas(), alphaTest: 0.45, side: DoubleSide, vertexColors: true });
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
 * Gaïa's robe leaves (the user, 03/12: "la même méthode que l'Yggdrasil"): small sprigs, a stem hanging from the top of
 * each cell with willow blades (cells 0, 1) or lobed ivy (cells 2, 3) along it, veined; white so the vertex colour tints
 * them. 2×2 atlas.
 */
function sprigAtlas(): CanvasTexture {
  const S = 512, C = S / 2;
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d')!;
  let seed = 23;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const willow = (len: number) => {
    const w = len * 0.34;
    g.beginPath();
    g.moveTo(0, 0);
    g.quadraticCurveTo(w, len * 0.45, 0, len);
    g.quadraticCurveTo(-w, len * 0.45, 0, 0);
  };
  const ivy = (len: number) => {
    // Five lobes round the stalk's end: three forward, two at the base.
    g.beginPath();
    g.moveTo(0, 0);
    for (const [a, r] of [[-1.6, 0.45], [-0.8, 0.75], [0, 1], [0.8, 0.75], [1.6, 0.45]] as const) {
      const x = Math.sin(a) * len * r, y = Math.cos(a) * len * r;
      g.quadraticCurveTo(Math.sin(a - 0.35) * len * r * 0.55, Math.cos(a - 0.35) * len * r * 0.55, x, y);
      g.quadraticCurveTo(Math.sin(a + 0.35) * len * r * 0.55, Math.cos(a + 0.35) * len * r * 0.55, 0, len * 0.18);
    }
    g.closePath();
  };
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell % 2) * C, oy = Math.floor(cell / 2) * C;
    const lobed = cell >= 2;
    g.save();
    g.beginPath();
    g.rect(ox, oy, C, C);
    g.clip();
    // Three stems hanging from the top edge, fanning out, leaves on both sides down each.
    for (let s = 0; s < 3; s++) {
      const x0 = ox + C * (0.3 + 0.2 * s + (rnd() - 0.5) * 0.08), bend = (s - 1) * C * 0.12;
      const at = (k: number) => [x0 + bend * k * k, oy + C * (0.02 + 0.92 * k)] as const;
      g.strokeStyle = 'rgb(150,150,150)';
      g.lineWidth = 2;
      g.beginPath();
      for (let k = 0; k <= 1.001; k += 0.1) g[k ? 'lineTo' : 'moveTo'](...at(k));
      g.stroke();
      const n = lobed ? 5 : 7;
      for (let i = 0; i < n; i++) {
        const k = (i + 0.5 + rnd() * 0.3) / n, [x, y] = at(k);
        const side = i % 2 ? 1 : -1, len = C * (lobed ? 0.17 : 0.26) * (0.75 + rnd() * 0.4);
        // Paler toward the top, as lit from above; each leaf its own shade.
        const v = Math.round(150 + 90 * (1 - k * 0.5) * (0.8 + rnd() * 0.2));
        g.save();
        g.translate(x, y);
        g.rotate(side * (0.5 + rnd() * 0.5) - 0.1);
        lobed ? ivy(len) : willow(len);
        g.fillStyle = `rgb(${v},${v},${v})`;
        g.fill();
        g.strokeStyle = 'rgba(0,0,0,0.12)';
        g.lineWidth = 1;
        g.stroke();
        // The midrib and a few side veins.
        g.strokeStyle = 'rgba(0,0,0,0.14)';
        g.lineWidth = 1;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(0, len * (lobed ? 0.85 : 0.95));
        for (let j = 1; j < 4; j++) {
          const y1 = len * j * 0.22;
          g.moveTo(0, y1);
          g.lineTo(len * 0.12, y1 + len * 0.1);
          g.moveTo(0, y1);
          g.lineTo(-len * 0.12, y1 + len * 0.1);
        }
        g.stroke();
        g.restore();
      }
    }
    g.restore();
  }
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/** Whether a texel (sRGB 0–255) is the robe's leaves: green over red and blue, not the pale face, gold, roots or cape. */
export const robeGreen = (r: number, g: number, b: number): boolean => g > r * 1.08 && g > b * 1.15 && Math.max(r, g, b) < 200;

/**
 * Gaïa's robe as leaves (tools/meshy Gaïa F, Meshy t2.5): sprig cards strewn over the textured body where its texture is
 * green, each hanging from its top edge with its lower edge lifted off like a scale, tinted from the texel under it.
 * Added to the scene before procRig, which skins them with the body (sleeves with the arms). The cape, in the team
 * colour, and the glowing face keep the model's own surface. Render only.
 */
export function robeLeaves(scene: Object3D, perArea = 10, size = 0.45): Mesh | undefined {
  let body: Mesh | undefined;
  scene.traverse((o) => o instanceof Mesh && (o.material as MeshStandardMaterial).name === 'meshy' && (body ??= o));
  const map = body && (body.material as MeshStandardMaterial).map;
  const img = map?.image as CanvasImageSource & { width: number; height: number } | undefined;
  if (!body || !img?.width) return undefined;
  const W = 256;
  const cv = document.createElement('canvas');
  cv.width = cv.height = W;
  const cx = cv.getContext('2d', { willReadFrequently: true })!;
  cx.drawImage(img, 0, 0, W, W);
  const px = cx.getImageData(0, 0, W, W).data;
  const texel = (u: number, v: number) => {
    // glTF textures are not flipped: v down the image.
    const x = Math.min(W - 1, Math.max(0, Math.floor(u * W))), y = Math.min(W - 1, Math.max(0, Math.floor(v * W)));
    const i = (y * W + x) * 4;
    return [px[i], px[i + 1], px[i + 2]] as const;
  };
  scene.updateMatrixWorld(true);
  const into = scene.matrixWorld.clone().invert().multiply(body.matrixWorld);
  const geo = body.geometry as BufferGeometry;
  const P = geo.getAttribute('position'), UV = geo.getAttribute('uv');
  if (!UV) return undefined;
  const ix = geo.index ? Array.from(geo.index.array) : Array.from({ length: P.count }, (_, i) => i);
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), n = new Vector3();
  const tris: { a: Vector3; b: Vector3; c: Vector3; n: Vector3; area: number; t: number[] }[] = [];
  let total = 0;
  for (let t = 0; t < ix.length; t += 3) {
    a.fromBufferAttribute(P, ix[t]).applyMatrix4(into);
    b.fromBufferAttribute(P, ix[t + 1]).applyMatrix4(into);
    c.fromBufferAttribute(P, ix[t + 2]).applyMatrix4(into);
    n.subVectors(b, a).cross(c.clone().sub(a));
    const area = n.length() / 2;
    if (area < 1e-6) continue;
    tris.push({ a: a.clone(), b: b.clone(), c: c.clone(), n: n.normalize().clone(), area, t: [ix[t], ix[t + 1], ix[t + 2]] });
    total += area;
  }
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], phase: number[] = [], inner: number[] = [], idx: number[] = [];
  const count = Math.min(1200, Math.round(total * perArea));
  const tint = new Color(), down = new Vector3(), side = new Vector3(), p = new Vector3(), lit = new Vector3();
  // Area-weighted picks: a sorted running sum, searched.
  const sums: number[] = [];
  tris.reduce((s, x) => (sums.push(s + x.area), s + x.area), 0);
  for (let k = 0; k < count; k++) {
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
    const u = UV.getX(tr.t[0]) * (1 - s1 - s2) + UV.getX(tr.t[1]) * s1 + UV.getX(tr.t[2]) * s2;
    const v = UV.getY(tr.t[0]) * (1 - s1 - s2) + UV.getY(tr.t[1]) * s1 + UV.getY(tr.t[2]) * s2;
    const [R, G, B] = texel(u, v);
    if (!robeGreen(R, G, B)) continue;
    p.copy(tr.a).multiplyScalar(1 - s1 - s2).addScaledVector(tr.b, s1).addScaledVector(tr.c, s2);
    // Hanging down the surface; on a near-flat part (the hem's top), any way along it.
    down.set(0, -1, 0).addScaledVector(tr.n, tr.n.y);
    if (down.lengthSq() < 0.05) down.set(rnd() - 0.5, 0, rnd() - 0.5).addScaledVector(tr.n, -0.5);
    down.normalize();
    side.crossVectors(tr.n, down).normalize();
    const h = size * (0.8 + rnd() * 0.45), w = h * (0.85 + rnd() * 0.3);
    const lift = 0.25 + rnd() * 0.35; // the lower edge off the surface
    const shade = 1.15 + rnd() * 0.35 - (rnd() < 0.12 ? 0.25 : 0);
    tint.setRGB((R / 255) * shade, (G / 255) * shade, (B / 255) * shade, SRGBColorSpace);
    // A few yellowing leaves, as on the board.
    if (rnd() < 0.06) tint.lerp(new Color(0.55, 0.5, 0.12), 0.5);
    lit.copy(tr.n).addScaledVector(down, -0.35).normalize();
    const cell = Math.floor(rnd() * 4), u0 = (cell % 2) * 0.5, v0 = Math.floor(cell / 2) * 0.5;
    const base = pos.length / 3;
    const ph = rnd() * 6.28;
    for (const [x, y] of [[-1, 1], [1, 1], [1, -1], [-1, -1]]) {
      // y 1 at the top edge (on the surface), -1 at the bottom (lifted)
      const q = p.clone().addScaledVector(side, (x * w) / 2).addScaledVector(down, (-y * h) / 2).addScaledVector(tr.n, 0.02 + ((1 - y) / 2) * h * lift);
      pos.push(q.x, q.y, q.z);
      nor.push(lit.x, lit.y, lit.z);
      // The atlas cell's top (canvas top, v high) at the card's top edge.
      uv.push(u0 + ((x + 1) / 2) * 0.5, 1 - v0 - ((1 - y) / 2) * 0.5);
      col.push(tint.r, tint.g, tint.b);
      phase.push(ph);
      inner.push(0);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  if (!idx.length) return undefined;
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setAttribute('aPhase', new BufferAttribute(new Float32Array(phase), 1));
  g.setAttribute('aInner', new BufferAttribute(new Float32Array(inner), 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  const mesh = new Mesh(g, leafMaterial('gaialeaves'));
  mesh.name = 'fx_robeleaves';
  mesh.castShadow = true;
  mesh.userData.noAo = true;
  scene.add(mesh);
  return mesh;
}
