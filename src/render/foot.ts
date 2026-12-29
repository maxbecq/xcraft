import { Box3, type BufferAttribute, InstancedMesh, Matrix4, Mesh, type Object3D, Triangle, Vector3 } from 'three';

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

/** Where the Porte temporelle burns, by flame (effects.ts WRECKS): across its almond and up it, -1 to 1 (it floats: the user 29/12, « mettre les flammes sur le bâtiment et pas au pied »). */
const ALMOND: Record<number, [across: number, up: number]> = { 0: [-0.8, -0.22], 1: [0.74, 0.28], 2: [0.42, 0.62], 3: [-0.16, 0.78], 7: [-0.16, 0.78], 8: [-0.5, 0.54], 9: [0.2, 0.76], 10: [0.46, 0.58], 11: [0.1, -0.86] };
/** The Porte temporelle's flames on its marble, going with it as it floats. The almond is modelled across +x, -z (units.ts foldStart). */
export function onAlmond(model: Object3D): (i: number, p: Vector3) => Vector3 {
  const slit = model.getObjectByName('float_porte') ?? model;
  const box = new Box3(), inv = slit.matrixWorld.clone().invert();
  slit.traverse((o) => {
    const m = o as Mesh;
    if (m.isMesh) box.union(new Box3().setFromBufferAttribute(m.geometry.attributes.position as BufferAttribute).applyMatrix4(m.matrixWorld.clone().premultiply(inv)));
  });
  const c = box.getCenter(new Vector3()), d = box.getSize(new Vector3()).multiplyScalar(0.5);
  return (i) => {
    const [x, y] = ALMOND[i] ?? ALMOND[3];
    return slit.localToWorld(new Vector3(c.x + d.x * x, c.y + d.y * y, c.z - d.z * x));
  };
}

/** Each Isdaris module's body: from the top of its socle, steps and all, up to its roof, in tiles over the ground. A model redone: measure it again. */
export const BODIES: Record<string, [socle: number, roof: number] | undefined> = {
  modassembleur: [0.26, 1.08], modbalise: [0.38, 1], modtotem: [0.26, 1.26], modobservatoire: [0.17, 1.42], modpyramide: [0.17, 0.75], modautel: [0.17, 0.98],
  modconcentrateur: [0.62, 1.5], modporte: [0.17, 1.18], modrelais: [0.42, 1.42], modminiportail: [0.7, 1.98], modcuvegenetique: [0.53, 2.1], modlaboratoire: [0.53, 2.66],
};
/** Where a module burns, by flame (effects.ts WRECKS): across it on screen, -1 to 1, and up it from its socle to its roof, 0 to 1: most of them along its roof, where they show against the ground. */
const BODY: Record<number, [across: number, up: number]> = { 0: [-0.75, 0.3], 1: [0.75, 0.35], 2: [0.6, 0.7], 3: [-0.15, 0.93], 7: [-0.15, 0.95], 8: [-0.6, 0.9], 9: [0.3, 0.93], 10: [0.75, 0.8], 11: [-0.85, 0.6] };
/**
 * A module's flames on the face it turns to the camera (looking from +x +z), over its socle and never on it (the user
 * 29/12: « les flammes doivent être sur l'add on lui-même mais pas son socle »); on a floating part, going with it.
 */
export function onBody(model: Object3D, ground: number, [socle, roof]: [number, number]): (i: number, p: Vector3) => Vector3 {
  const tris: { o: Mesh; v: Vector3[] }[] = [], spots = new Map<number, () => Vector3>();
  model.traverseVisible((o) => {
    const m = o as Mesh, pos = m.isMesh && m.geometry?.attributes.position;
    if (!pos || (Array.isArray(m.material) ? m.material : [m.material]).every((x) => x.transparent)) return;
    const index = m.geometry.index, n = index ? index.count : pos.count;
    for (let i = 0; i + 2 < n; i += 3) {
      const v = [0, 1, 2].map((c) => m.getVertexPosition(index ? index.getX(i + c) : i + c, new Vector3()).applyMatrix4(m.matrixWorld));
      if (Math.max(v[0].y, v[1].y, v[2].y) > ground + socle) tris.push({ o: m, v });
    }
  });
  const side = (p: Vector3) => p.x - p.z, near = (p: Vector3) => p.x + p.z;
  const spot = ([across, up]: [number, number]): (() => Vector3) | undefined => {
    const y = ground + socle + (roof - socle) * up;
    // the module cut level at that height: the cut's nearest point to the camera, that far across it
    const cut: { o: Mesh; a: Vector3; b: Vector3 }[] = [];
    for (const { o, v } of tris) {
      const ends = [0, 1, 2].flatMap((i) => {
        const p = v[i], q = v[(i + 1) % 3];
        return p.y > y === q.y > y ? [] : [p.clone().lerp(q, (y - p.y) / (q.y - p.y))];
      });
      if (ends.length === 2) cut.push({ o, a: ends[0], b: ends[1] });
    }
    const all = cut.flatMap(({ a, b }) => [side(a), side(b)]);
    const lo = Math.min(...all), hi = Math.max(...all), at = lo + ((hi - lo) * (across + 1)) / 2;
    let best: { o: Mesh; p: Vector3; off: number } | undefined;
    for (const { o, a, b } of cut) {
      const w = side(b) - side(a), p = a.clone().lerp(b, Math.abs(w) < 1e-6 ? 0 : Math.min(1, Math.max(0, (at - side(a)) / w)));
      const off = Math.abs(side(p) - at);
      if (!best || off < best.off - 1e-4 || (off < best.off + 1e-4 && near(p) > near(best.p))) best = { o, p, off };
    }
    if (!best) return;
    let part: Object3D | null = best.o;
    while (part && !part.name.startsWith('float_')) part = part.parent;
    const p = part ? part.worldToLocal(best.p.clone()) : best.p;
    return () => (part ? part.localToWorld(p.clone()) : p.clone());
  };
  return (i, p) => (spots.get(i) ?? spots.set(i, spot(BODY[i] ?? BODY[3]) ?? spot(BODY[3]) ?? (() => p.clone())).get(i)!)();
}
