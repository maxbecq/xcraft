import { CatmullRomCurve3, TubeGeometry, Vector3 } from 'three';

/**
 * A liana or a branch for the Furieux's attack (the user, 09/12): a tube along `points`, `r0` thick at its first point
 * tapering to `r1` at its last, drawn from its first point as far as `vineGrow` says. Render only.
 */
export function vineGeometry(points: Vector3[], r0: number, r1: number, segs = 48, radial = 6): TubeGeometry {
  const path = new CatmullRomCurve3(points);
  const g = new TubeGeometry(path, segs, 1, radial, false);
  const pos = g.getAttribute('position');
  const v = new Vector3();
  const c = new Vector3();
  // each ring of radial + 1 vertices, round its point on the path, scaled to its thickness there
  for (let j = 0; j <= segs; j++) {
    const u = j / segs;
    path.getPointAt(u, c);
    const r = r0 + (r1 - r0) * u;
    for (let i = 0; i <= radial; i++) {
      const k = j * (radial + 1) + i;
      v.fromBufferAttribute(pos, k).sub(c).multiplyScalar(r).add(c);
      pos.setXYZ(k, v.x, v.y, v.z);
    }
  }
  // (the tube's own normals kept: still the way out from the path, and no seam)
  g.userData.vine = { segs, radial };
  return g;
}

/** Shows the first `f` (0 to 1) of a vine from its foot. */
export function vineGrow(g: TubeGeometry, f: number): void {
  const { segs, radial } = g.userData.vine as { segs: number; radial: number };
  g.setDrawRange(0, Math.round(Math.max(0, Math.min(1, f)) * segs) * radial * 6);
}
