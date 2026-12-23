import { Group, LatheGeometry, Mesh, MeshStandardMaterial, Vector2 } from 'three';

/**
 * The Baliste's Tir d'obus énergétique (backlog 550, the user 23/12: « Proposer cet obus »): the shell itself, an ogive of
 * white Isdaris marble on a blue base, two cyan bands let into it, nose to +z, about 0.9 long. What lives round it (its
 * electric sheath, its wake, the light under it) is drawn by Effects.obusFlight.
 */
const lathe = (points: [number, number][]) => new LatheGeometry(points.map(([r, z]) => new Vector2(r, z)), 20).rotateX(Math.PI / 2);
let parts: [LatheGeometry, MeshStandardMaterial][] | undefined;

export function obusMesh(): Group {
  parts ??= [
    [lathe([[0, 0.5], [0.05, 0.43], [0.1, 0.31], [0.14, 0.15], [0.155, 0], [0.155, -0.24]]), new MeshStandardMaterial({ color: 0xd8dce2, roughness: 0.45 })],
    [lathe([[0.155, -0.24], [0.17, -0.27], [0.15, -0.4], [0, -0.4]]), new MeshStandardMaterial({ color: 0x1c5fd0, roughness: 0.35 })],
    [lathe([[0.158, 0.02], [0.168, 0], [0.168, -0.04], [0.158, -0.06]]), new MeshStandardMaterial({ color: 0x0aa0d8, emissive: 0x18c8ff, emissiveIntensity: 1.6 })],
    [lathe([[0.158, -0.13], [0.168, -0.15], [0.168, -0.19], [0.158, -0.21]]), new MeshStandardMaterial({ color: 0x0aa0d8, emissive: 0x18c8ff, emissiveIntensity: 1.6 })],
  ];
  const g = new Group();
  for (const [geometry, material] of parts) g.add(new Mesh(geometry, material));
  return g;
}
