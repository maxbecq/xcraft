import { BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshStandardMaterial } from 'three';

/** The bolt's outline from nock to point: radius, place along +z, and the colour of the stretch that starts there. */
const SHAFT: [number, number, number][] = [
  [0, -0.425, 0x3a2a1c], [0.02, -0.425, 0x3a2a1c], [0.02, -0.395, 0x7a5c34], [0.024, -0.39, 0x7a5c34], [0.024, -0.375, 0x5c432c],
  [0.02, -0.37, 0x5c432c], [0.026, 0.1, 0x5c432c], [0.023, 0.34, 0x7a5c34], [0.031, 0.345, 0x7a5c34], [0.031, 0.375, 0x4c4f55], [0.027, 0.38, 0x4c4f55], [0.022, 0.42, 0x4c4f55],
];
/** The iron head, four-sided: the socket's end, its shoulder, its point. */
const HEAD: [number, number, number][] = [[0.022, 0.42, 0x5a5d63], [0.046, 0.455, 0x6c7077], [0, 0.6, 0]];
/** A leather vane, from the shaft out: [along, out], low and swept back so it never stands up over the crossbow. */
const VANE: [number, number][] = [[-0.36, 0.018], [-0.375, 0.05], [-0.325, 0.05], [-0.17, 0.02]];

/**
 * The Plésiosaure's crossbow bolt (backlog 612, the user 25/12: « Il faut revoir le modèle du carreau »): a dark wooden
 * shaft, a forged point on its socket, two bronze rings, three low leather vanes, one down in the rail's groove. It
 * points along +z. Its light is painted in its colours: paler on top, darker below.
 */
export function carreau(): Mesh {
  const pos: number[] = [];
  const col: number[] = [];
  const c = new Color();
  const tri = (hex: number, ...p: [number, number, number][]) => {
    const up = p.reduce((s, q) => s + q[1], 0) / 3;
    c.setHex(hex).multiplyScalar(Math.min(1.35, Math.max(0.55, 1 + up * 14)));
    for (const q of p) pos.push(...q), col.push(c.r, c.g, c.b);
  };
  const turn = (line: [number, number, number][], sides: number) => {
    const at = (i: number, k: number): [number, number, number] => {
      const a = ((k + 0.5) / sides) * Math.PI * 2;
      return [Math.cos(a) * line[i][0], Math.sin(a) * line[i][0], line[i][1]];
    };
    for (let i = 0; i + 1 < line.length; i++)
      for (let k = 0; k < sides; k++) {
        if (line[i + 1][0]) tri(line[i][2], at(i, k), at(i + 1, k + 1), at(i + 1, k));
        if (line[i][0]) tri(line[i][2], at(i, k), at(i, k + 1), at(i + 1, k + 1));
      }
  };
  turn(SHAFT, 8);
  turn(HEAD, 4);
  for (const a of [-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6]) {
    const at = ([z, r]: [number, number], side: number): [number, number, number] => [Math.cos(a) * r - Math.sin(a) * side, Math.sin(a) * r + Math.cos(a) * side, z];
    for (const s of [0.004, -0.004]) {
      const [p, q, u, v] = VANE.map((x) => at(x, s));
      if (s > 0) tri(0x6a3f28, p, u, q), tri(0x6a3f28, p, v, u);
      else tri(0x6a3f28, p, q, u), tri(0x6a3f28, p, u, v);
    }
    for (let i = 0; i < 3; i++) {
      const [p, q, u, v] = [at(VANE[i], 0.004), at(VANE[i + 1], 0.004), at(VANE[i + 1], -0.004), at(VANE[i], -0.004)];
      tri(0x9a7048, p, q, u), tri(0x9a7048, p, u, v);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return new Mesh(g, new MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.1 }));
}
