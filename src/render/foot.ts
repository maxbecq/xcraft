import { InstancedMesh, Matrix4, Mesh, type Object3D, Triangle, Vector3 } from 'three';

/** How high over the ground a building's parts still count as its foot, in tiles. */
const LOW = 0.12;
/** How far in from its foot's edge a fire brought to it stands, in tiles: its tongues sway about that much round it. */
const IN = 0.1;

/**
 * The triangles of a standing model that come down to its foot, laid flat on the ground: x and z of their corners.
 * `reach`: how far off its middle its foot goes, in tiles; past it is something else touching the ground.
 */
export function footOf(model: Object3D, ground: number, reach = Infinity): number[] {
  const mid = model.getWorldPosition(new Vector3());
  const out: number[] = [], v = [new Vector3(), new Vector3(), new Vector3()], at = new Matrix4();
  model.traverseVisible((o) => {
    const m = o as Mesh;
    const pos = m.isMesh && m.geometry?.attributes.position;
    // its glows and shades on the ground are no part of it
    if (!pos || (Array.isArray(m.material) ? m.material : [m.material]).every((x) => x.transparent)) return;
    const index = m.geometry.index, n = index ? index.count : pos.count, inst = m as InstancedMesh;
    for (let k = 0; k < (inst.isInstancedMesh ? inst.count : 1); k++) {
      if (inst.isInstancedMesh) (inst.getMatrixAt(k, at), at.premultiply(m.matrixWorld));
      else at.copy(m.matrixWorld);
      for (let i = 0; i + 2 < n; i += 3) {
        v.forEach((p, c) => m.getVertexPosition(index ? index.getX(i + c) : i + c, p).applyMatrix4(at));
        // nor what is buried: a tree's roots run on under the sand
        const [lo, hi] = [Math.min(v[0].y, v[1].y, v[2].y), Math.max(v[0].y, v[1].y, v[2].y)];
        if (lo < ground + LOW && hi > ground - 0.05 && v.every((p) => Math.hypot(p.x - mid.x, p.z - mid.z) < reach)) for (const p of v) out.push(p.x, p.z);
      }
    }
  });
  return out;
}

/** `p` brought to the nearest of the building's foot, just inside its edge; where it is if it already stands on it. */
export function ontoFoot(foot: number[], p: Vector3): Vector3 {
  const t = new Triangle(), flat = new Vector3(p.x, 0, p.z), q = new Vector3(), best = new Vector3();
  let d = Infinity;
  for (let i = 0; i < foot.length && d > 0; i += 6) {
    t.a.set(foot[i], 0, foot[i + 1]);
    t.b.set(foot[i + 2], 0, foot[i + 3]);
    t.c.set(foot[i + 4], 0, foot[i + 5]);
    const e = t.closestPointToPoint(flat, q).distanceTo(flat);
    if (e < d) (d = e), best.copy(q);
  }
  if (d < 1e-3 || d === Infinity) return p.clone();
  return best.lerp(flat, -IN / d).setY(p.y);
}
