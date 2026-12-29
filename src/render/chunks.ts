import { Box3, BufferAttribute, BufferGeometry, Mesh, Object3D, Sphere, Vector3 } from 'three';

/**
 * Cuts the big still meshes under `root` (the terrain's ground: one mesh over the whole
 * map) into squares of `size` tiles, so the camera and the sun's shadow box skip the squares they do not see: whole,
 * each was drawn every frame, twice (picture and shadow map), wherever the view stood. The squares share the mesh's
 * vertices and material; only its triangle list is split. Left whole: meshes with groups, bones, morphs, children or
 * a hook before drawing, and those that would give squares of under `perSquare` triangles on average (each square is
 * one more draw call). Call it before the first drawing (the vertices are not yet on the graphics chip). The number
 * of meshes cut. `own`: a mesh without a triangle list gives each square its own copy of its vertices, no list made (the
 * pool rooms' 3.2 M vertices: 13 MB of lists spared); for a mesh nothing else shares its vertices with.
 */
/** `inner`: the map's own width and height, of a map drawn with its border round it (terrain.ts withBorder). Each mesh is cut or left whole
 * as the map alone would have it (by its triangles inside the map), and what lies in the border is cut off in squares either way: left in, it
 * was drawn wherever the view stood. */
export function chunkStatic(root: Object3D, size: number, perSquare = 3000, own = false, inner?: [number, number]): number {
  const meshes: Mesh[] = [];
  root.traverse((o) => {
    if (!(o instanceof Mesh) || (o as { isInstancedMesh?: boolean }).isInstancedMesh || (o as { isSkinnedMesh?: boolean }).isSkinnedMesh) return;
    const g = o.geometry as BufferGeometry;
    if (Array.isArray(o.material) || g.groups.length || Object.keys(g.morphAttributes).length || o.children.length) return;
    if (!o.frustumCulled || o.onBeforeRender !== Object3D.prototype.onBeforeRender || g.drawRange.start !== 0 || g.drawRange.count !== Infinity) return;
    if (o.parent) meshes.push(o);
  });
  let cut = 0;
  for (const m of meshes) {
    const squares = split(m.geometry, size, perSquare, own, inner);
    if (!squares) continue;
    const parent = m.parent!;
    const at = parent.children.indexOf(m);
    const parts = squares.map((g) => {
      const p = new Mesh(g, m.material);
      p.name = m.name;
      p.userData = { ...m.userData };
      p.position.copy(m.position);
      p.quaternion.copy(m.quaternion);
      p.scale.copy(m.scale);
      p.matrixAutoUpdate = m.matrixAutoUpdate;
      p.matrix.copy(m.matrix);
      p.layers.mask = m.layers.mask;
      Object.assign(p, { castShadow: m.castShadow, receiveShadow: m.receiveShadow, renderOrder: m.renderOrder, visible: m.visible, customDepthMaterial: m.customDepthMaterial, customDistanceMaterial: m.customDistanceMaterial });
      p.parent = parent;
      return p;
    });
    parent.children.splice(at, 1, ...parts);
    m.parent = null;
    cut++;
  }
  return cut;
}

/** Added to the square's number of a triangle in a map's border: squares of their own. */
const OUT = 2 ** 30;

/** The geometry's triangles by square of `size` (by their centre), or null when not worth it. */
function split(g: BufferGeometry, size: number, perSquare: number, own = false, inner?: [number, number]): BufferGeometry[] | null {
  const pos = g.attributes.position;
  if (!pos) return null;
  const n = g.index ? g.index.count : pos.count;
  const vertex = (i: number) => (g.index ? g.index.getX(i) : i);
  const cells = new Map<number, number[]>();
  for (let t = 0; t + 2 < n; t += 3) {
    const a = vertex(t), b = vertex(t + 1), c = vertex(t + 2);
    const x = (pos.getX(a) + pos.getX(b) + pos.getX(c)) / 3;
    const z = (pos.getZ(a) + pos.getZ(b) + pos.getZ(c)) / 3;
    const key = (Math.floor(x / size) + 4096) * 8192 + Math.floor(z / size) + 4096 + (inner && (x < 0 || z < 0 || x >= inner[0] || z >= inner[1]) ? OUT : 0);
    let list = cells.get(key);
    if (!list) cells.set(key, (list = []));
    list.push(a, b, c);
  }
  if (inner) {
    // The squares inside the map, and the triangles in them: worth cutting or not as on the map alone; if not, they stay one piece.
    const own_ = [...cells.keys()].filter((key) => key < OUT);
    if (own_.length === cells.size) return own_.length < 2 || n / 3 / own_.length < perSquare ? null : pieces();
    if (own_.length < 2 || own_.reduce((t, k) => t + cells.get(k)!.length / 3, 0) / own_.length < perSquare) {
      const whole = own_.flatMap((k) => cells.get(k)!);
      for (const k of own_) cells.delete(k);
      if (whole.length) cells.set(-1, whole);
    }
    return pieces();
  }
  if (cells.size < 2 || n / 3 / cells.size < perSquare) return null;
  return pieces();
  function pieces(): BufferGeometry[] {
  return [...cells.values()].map((list) => {
    const part = new BufferGeometry();
    const apart = own && !g.index;
    for (const [name, attr] of Object.entries(g.attributes)) part.setAttribute(name, apart ? taken(attr as BufferAttribute, list) : attr);
    if (!apart) part.setIndex(new BufferAttribute(pos.count > 65535 ? new Uint32Array(list) : new Uint16Array(list), 1));
    // Its own bounds: three's would take every vertex of the shared list, the whole map.
    let [x0, y0, z0, x1, y1, z1] = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const i of list) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      if (z < z0) z0 = z;
      if (z > z1) z1 = z;
    }
    const box = new Box3(new Vector3(x0, y0, z0), new Vector3(x1, y1, z1));
    const sphere = box.getBoundingSphere(new Sphere());
    const { x: cx, y: cy, z: cz } = sphere.center;
    let r2 = 0;
    for (const i of list) r2 = Math.max(r2, (pos.getX(i) - cx) ** 2 + (pos.getY(i) - cy) ** 2 + (pos.getZ(i) - cz) ** 2);
    sphere.radius = Math.sqrt(r2);
    part.boundingBox = box;
    part.boundingSphere = sphere;
    part.userData = g.userData;
    return part;
  });
  }
}

/** The attribute's values at these vertices only, of the same kind. */
function taken(attr: BufferAttribute, vertices: number[]): BufferAttribute {
  const { array, itemSize } = attr;
  const out = new (array.constructor as Float32ArrayConstructor)(vertices.length * itemSize);
  let at = 0;
  for (const v of vertices) for (let c = 0; c < itemSize; c++) out[at++] = array[v * itemSize + c];
  return new BufferAttribute(out, itemSize, attr.normalized);
}

/**
 * A copy of `root`'s still meshes for rays only (the ground under a click or a tap), in squares of `size` tiles: the
 * same triangles, so a ray meets the same points, but tested only in the squares it crosses. On the whole cliff mesh,
 * a ray tried every one of its triangles: three rays a tap, a fifth of a second on a slowed phone (input.mjs). Never
 * drawn: not in the scene. Built once, `root` standing still from then on.
 */
export function pickCopy(root: Object3D, size: number): Object3D {
  const copy = new Object3D();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    // A mesh for the eye only (a natural bridge's wing) is no ground: rays go through it.
    if (!(o instanceof Mesh) || o.userData.noPick || (o as { isSkinnedMesh?: boolean }).isSkinnedMesh || (o as { isInstancedMesh?: boolean }).isInstancedMesh) return;
    const g = o.geometry as BufferGeometry;
    const plain = !Array.isArray(o.material) && !g.groups.length && g.drawRange.start === 0 && g.drawRange.count === Infinity;
    for (const part of (plain && split(g, size, 0)) || [g]) {
      const m = new Mesh(part, o.material);
      m.matrixAutoUpdate = false;
      m.matrix.copy(o.matrixWorld);
      m.matrixWorld.copy(o.matrixWorld);
      m.layers.mask = o.layers.mask;
      copy.add(m);
    }
  });
  copy.matrixAutoUpdate = false;
  return copy;
}

/**
 * `root` and all under it, which never move again, left out of each frame's walk through the scene: its world matrices
 * worked out once, then the renderer passes it by without going through what it holds (backlog 152 c). What is added
 * straight under it later (a model that comes in after the match has begun) gets its own as it comes.
 */
export function still(root: Object3D): void {
  root.updateMatrixWorld(true);
  root.updateMatrixWorld = () => {};
  root.addEventListener('childadded', ({ child }) => child.updateMatrixWorld(true));
}
