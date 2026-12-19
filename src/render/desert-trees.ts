import { BufferAttribute, BufferGeometry, CanvasTexture, Color, DoubleSide, type Material, Mesh, MeshLambertMaterial, type MeshStandardMaterial, SRGBColorSpace, Vector3 } from 'three';
import { canvas2d } from './canvas';
import { cards, type Clump } from './leaves';

/**
 * The desert's alien tree (doodads.glb dead_tree) dressed by the Yggdrasill's technique (the user, 19/12: « Pour les
 * arbres, C2. Enrichir le modèle actuel (à gauche) en utilisant la technique des feuillages de l'yggdrasil. »): its
 * bark kept, its glowing cube buds taken off and a crown of alpha cards put at each branch tip where they were.
 * `cristal` (piste C2): fans of amber and rose-quartz crystal blades glowing at the tips, a few dead grey ones hanging,
 * the bark darkened to basalt, a glowing heart at the foot of each fan; `feuilles`: the Yggdrasill's painted leaf clumps, dusty sage. Trial, chosen by the
 * localStorage key `xcraft-arbre` until one is validated. Render only.
 */
export type TreeLook = 'cristal' | 'feuilles';

export function treeLook(): TreeLook | null {
  try {
    const v = localStorage.getItem('xcraft-arbre');
    return v === 'cristal' || v === 'feuilles' ? v : null;
  } catch {
    return null;
  }
}

/** The branch tips: the buds (the glass part) grouped by nearness, in the doodad's own space. */
function tips(glass: Mesh): Vector3[] {
  const pos = glass.geometry.getAttribute('position');
  const pts: Vector3[] = [];
  for (let i = 0; i < pos.count; i++) pts.push(new Vector3().fromBufferAttribute(pos, i).applyMatrix4(glass.matrixWorld));
  const groups: { sum: Vector3; n: number }[] = [];
  for (const p of pts) {
    const g = groups.find((k) => k.sum.clone().divideScalar(k.n).distanceTo(p) < 0.32);
    if (g) g.sum.add(p), g.n++;
    else groups.push({ sum: p.clone(), n: 1 });
  }
  return groups.filter((g) => g.n >= 6).map((g) => g.sum.divideScalar(g.n));
}

/** One crystal blade, white (the vertex colour tints it): a long lance, a pale ridge down its middle, darker edges. */
function bladeTexture(): CanvasTexture {
  const [cv, g] = canvas2d(128, 512);
  const W = 128, H = 512;
  g.clearRect(0, 0, W, H);
  g.beginPath();
  g.moveTo(W / 2, H * 0.01);
  g.quadraticCurveTo(W * 0.98, H * 0.35, W * 0.62, H);
  g.lineTo(W * 0.38, H);
  g.quadraticCurveTo(W * 0.02, H * 0.35, W / 2, H * 0.01);
  const grad = g.createLinearGradient(0, 0, W, 0);
  grad.addColorStop(0, 'rgb(120,120,120)');
  grad.addColorStop(0.42, 'rgb(215,215,215)');
  grad.addColorStop(0.5, 'rgb(255,255,255)');
  grad.addColorStop(0.58, 'rgb(200,200,200)');
  grad.addColorStop(1, 'rgb(110,110,110)');
  g.fillStyle = grad;
  g.fill();
  const t = new CanvasTexture(cv);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

let crystal: MeshLambertMaterial | undefined;
/** Alpha-tested like the Yggdrasill's leaves (nothing sorted); lit from within at the tip and at the fan's heart (uv.y 0 at the tip). */
function crystalMaterial(): MeshLambertMaterial {
  if (crystal) return crystal;
  const m = new MeshLambertMaterial({ map: bladeTexture(), alphaTest: 0.4, side: DoubleSide, vertexColors: true });
  m.name = 'desert_crystal';
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = `attribute float aGlow;\nvarying float vGlow;\nvarying float vTip;\n${shader.vertexShader}`.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vGlow = aGlow;
      vTip = 1.0 - uv.y;`,
    );
    shader.fragmentShader = `varying float vGlow;\nvarying float vTip;\n${shader.fragmentShader}`
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n      normal *= faceDirection;`)
      .replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
      totalEmissiveRadiance += diffuseColor.rgb * vGlow * (0.25 + 1.1 * vTip * vTip + 0.9 * (1.0 - vTip) * (1.0 - vTip) * (1.0 - vTip));`,
      );
  };
  m.customProgramCacheKey = () => 'desert_crystal';
  crystal = m;
  return m;
}

const AMBER = new Color(0xf08a2a), ROSE = new Color(0xf4b4b0), DEAD = new Color(0x8a8078);

/** Per tip a doum-palm fan of crystal blades sprayed up and out from the trunk, three dead ones hanging under it. */
function crystalCrowns(at: Vector3[], axis: Vector3): Mesh {
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], col: number[] = [], glow: number[] = [], idx: number[] = [];
  let seed = 17;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const blade = (c: Vector3, dir: Vector3, len: number, w: number, tint: Color, lit: number) => {
    const side = new Vector3().crossVectors(dir, new Vector3(0, 1, 0));
    if (side.lengthSq() < 1e-4) side.set(1, 0, 0);
    side.normalize().multiplyScalar(w / 2);
    const n = new Vector3().crossVectors(side, dir).normalize();
    if (n.y < 0) n.negate();
    const tip = c.clone().addScaledVector(dir, len);
    const base = pos.length / 3;
    for (const [p, u, v] of [[c.clone().sub(side), 0, 1], [c.clone().add(side), 1, 1], [tip.clone().add(side), 1, 0], [tip.clone().sub(side), 0, 0]] as [Vector3, number, number][]) {
      pos.push(p.x, p.y, p.z);
      nor.push(n.x, n.y, n.z);
      uv.push(u, v);
      col.push(tint.r, tint.g, tint.b);
      glow.push(lit);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (const c of at) {
    const out = c.clone().sub(axis).setY(0);
    const d = (out.lengthSq() > 1e-4 ? out.normalize().multiplyScalar(0.55) : new Vector3()).add(new Vector3(0, 1, 0)).normalize();
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2 + rnd() * 0.3;
      const tilt = 0.45 + rnd() * 0.6; // how far from the crown's axis: a wide round fan
      const r = new Vector3(Math.cos(a), 0, Math.sin(a));
      const dir = d.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(r, Math.sin(tilt)).normalize();
      const tint = AMBER.clone().lerp(ROSE, rnd());
      blade(c, dir, 0.44 + rnd() * 0.1, 0.13, tint, 1);
    }
    for (let i = 0; i < 3; i++) {
      const a = rnd() * Math.PI * 2;
      const dir = new Vector3(Math.cos(a) * 0.45, -1, Math.sin(a) * 0.45).normalize();
      blade(c.clone().add(new Vector3(0, -0.02, 0)), dir, 0.24 + rnd() * 0.06, 0.09, DEAD, 0);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('color', new BufferAttribute(new Float32Array(col), 3));
  g.setAttribute('aGlow', new BufferAttribute(new Float32Array(glow), 1));
  g.setIndex(idx);
  g.computeBoundingSphere();
  return new Mesh(g, crystalMaterial());
}

const SAGE = new Color(0x9aa07a);

/**
 * Dresses the dead_tree's parts (as decor.ts loads them: one mesh per material) in `look`: hides the glass buds, may
 * darken the bark, and returns the crown (a mesh in the doodad's space) for the caller to instance like the rest.
 */
export function dressTree(parts: Mesh[], look: TreeLook): Mesh | null {
  const glass = parts.find((p) => (p.material as Material).name.startsWith('alien_glass'));
  const bark = parts.find((p) => (p.material as Material).name.startsWith('alien_bark'));
  if (!glass || !bark) return null;
  const at = tips(glass);
  if (!at.length) return null;
  glass.visible = false;
  bark.geometry.computeBoundingBox();
  const box = bark.geometry.boundingBox!.clone().applyMatrix4(bark.matrixWorld);
  const axis = box.getCenter(new Vector3());
  if (look === 'cristal') {
    (bark.material as MeshStandardMaterial).color.multiply(new Color(0.42, 0.4, 0.42));
    // C2's few wide fans: only the upper tips, gathered wider
    const high = box.min.y + (box.max.y - box.min.y) * 0.55;
    const fans: { sum: Vector3; n: number }[] = [];
    for (const c of at.filter((q) => q.y > high)) {
      const f = fans.find((k) => k.sum.clone().divideScalar(k.n).distanceTo(c) < 0.42);
      if (f) f.sum.add(c), f.n++;
      else fans.push({ sum: c.clone(), n: 1 });
    }
    return crystalCrowns(fans.map((f) => f.sum.divideScalar(f.n)), axis);
  }
  const clumps: Clump[] = at.map((c) => ({ c: c.clone().add(new Vector3(0, 0.05, 0)), r: 0.17, tint: SAGE.clone() }));
  return cards(clumps, box.min.y, new Color(0xc8e0a0), false);
}
