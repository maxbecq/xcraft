import { CanvasTexture, Color, type Material, Mesh, MeshStandardMaterial, PlaneGeometry, type Scene, SRGBColorSpace, type Texture } from 'three';
import { cutCorner, type GameMap, heightAt, tileAt } from '../map';
import { FP } from '../sim/fixed';
import type { World } from '../sim/world';
import { bumpAt } from '../terrain';
import { canvas2d } from './canvas';

/**
 * Ground under resources: a dark, cracked stain with glowing veins, so a mineral line reads as a
 * glowing geode bed and a well as a scorched fissure field. Rendering only. `skip`: those with a ground of their own.
 */
export function addDeposits(scene: Scene, map: GameMap, world: World, fog: (m: Material) => void, skip?: (x: number, z: number) => boolean): void {
  const mineral = deposit('#2a2018', '#c06a28', 11);
  const well = deposit('#24162e', '#c070ff', 23);
  const geo = new PlaneGeometry(1, 1);
  geo.rotateX(-Math.PI / 2);
  for (const e of world.entities.values()) {
    if (e.type !== 'minerai' && e.type !== 'puits') continue;
    if (skip?.(e.x / FP, e.y / FP)) continue;
    const [maps, color] = e.type === 'minerai' ? [mineral, 0xb0581c] : [well, 0xb060ff];
    const m = new MeshStandardMaterial({
      map: maps[0], emissiveMap: maps[1], emissive: new Color(color), emissiveIntensity: 1.6,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, roughness: 1,
    });
    fog(m);
    const mesh = new Mesh(geo, m);
    const size = e.type === 'minerai' ? 3.2 : 6;
    const x = e.x / FP;
    const z = e.y / FP;
    mesh.scale.set(size, 1, size);
    mesh.rotation.y = (e.id * 1.7) % (Math.PI * 2);
    mesh.position.set(x, heightAt(map, x, z) + 0.02, z);
    mesh.receiveShadow = true;
    // Laid over the ground's bumps, which came out through it in pale triangles.
    if (e.type === 'minerai') overBumps(mesh, map, size);
    // Ground: among the see-through things, drawn before all that stands or floats on it (at 1 it was drawn over the
    // Esprits' veils, which write no depth, and wiped them out where they passed over it, the user 06/12). After the
    // Esprits' light pools (effects.ts, -2) as before, and before the Dieux units' light (groundglow.ts, -1), which brightens it.
    mesh.renderOrder = -1.5;
    // Never moved again: its matrices worked out once, then left out of each frame's update (backlog 152 c; 156 of
    // a match's 620 nodes so updated each frame, on Carrefour).
    mesh.updateMatrix();
    mesh.matrixWorld.copy(mesh.matrix);
    mesh.matrixAutoUpdate = mesh.matrixWorldAutoUpdate = false;
    scene.add(mesh);
  }
}

/**
 * Gives a flat stain points of its own, each as high as the ground there: its dunes, and its bumps read between the tiles'
 * corners. Level past a cliff's edge, never hung down it.
 */
function overBumps(mesh: Mesh, map: GameMap, size: number): void {
  mesh.geometry = new PlaneGeometry(1, 1, 10, 10).rotateX(-Math.PI / 2);
  const pos = mesh.geometry.getAttribute('position');
  const here = heightAt(map, mesh.position.x, mesh.position.z);
  const level = tileAt(map, Math.floor(mesh.position.x), Math.floor(mesh.position.z))?.level;
  const [cos, sin] = [Math.cos(mesh.rotation.y) * size, Math.sin(mesh.rotation.y) * size];
  for (let i = 0; i < pos.count; i++) {
    const [px, pz] = [pos.getX(i), pos.getZ(i)];
    const [x, z] = [mesh.position.x + px * cos + pz * sin, mesh.position.z - px * sin + pz * cos];
    const [ix, iz] = [Math.floor(x), Math.floor(z)];
    const [u, v] = [x - ix, z - iz];
    const rise = tileAt(map, ix, iz)?.level === level && cutCorner(map, ix, iz) < 0 ? heightAt(map, x, z) - here : 0;
    pos.setY(i, rise + (bumpAt(map, ix, iz) * (1 - u) + bumpAt(map, ix + 1, iz) * u) * (1 - v) + (bumpAt(map, ix, iz + 1) * (1 - u) + bumpAt(map, ix + 1, iz + 1) * u) * v);
  }
}

/** [stain colour with soft ragged edges, glowing cracks] canvases. */
function deposit(stain: string, glow: string, seed: number): [Texture, Texture] {
  const size = 256;
  let s = seed;
  const r = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  const [base, b] = canvas2d(size);
  const [cracks, c] = canvas2d(size);
  // Ragged stain: overlapping soft blobs, denser towards the middle.
  for (let i = 0; i < 70; i++) {
    const a = r() * Math.PI * 2;
    const d = Math.pow(r(), 0.7) * size * 0.32;
    const x = size / 2 + Math.cos(a) * d;
    const y = size / 2 + Math.sin(a) * d;
    const rad = size * (0.05 + r() * 0.12);
    const g = b.createRadialGradient(x, y, 0, x, y, rad);
    g.addColorStop(0, stain + 'b0');
    g.addColorStop(1, stain + '00');
    b.fillStyle = g;
    b.fillRect(0, 0, size, size);
  }
  // Rock chips.
  for (let i = 0; i < 120; i++) {
    const a = r() * Math.PI * 2;
    const d = r() * size * 0.38;
    b.fillStyle = `rgba(${r() < 0.5 ? '20,18,16' : '120,110,100'},${0.3 + r() * 0.4})`;
    b.fillRect(size / 2 + Math.cos(a) * d, size / 2 + Math.sin(a) * d, 1 + r() * 3, 1 + r() * 3);
  }
  // Branching cracks from the middle outwards: drawn dark on the stain, glowing in the emissive map.
  c.fillStyle = '#000';
  c.fillRect(0, 0, size, size);
  const branch = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
    let px = x;
    let py = y;
    for (let k = 0; k < 6; k++) {
      a += (r() - 0.5) * 0.9;
      const nx = px + Math.cos(a) * len / 6;
      const ny = py + Math.sin(a) * len / 6;
      for (const [ctx, col, extra] of [[b, 'rgba(10,8,8,0.8)', 2], [c, glow, 0]] as const) {
        ctx.strokeStyle = col;
        ctx.lineWidth = w + extra;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(px, py);
        ctx.lineTo(nx, ny);
        ctx.stroke();
      }
      px = nx;
      py = ny;
      if (depth > 0 && r() < 0.3) branch(px, py, a + (r() - 0.5) * 2, len * 0.5, w * 0.6, depth - 1);
    }
  };
  for (let i = 0; i < 7; i++) branch(size / 2 + (r() - 0.5) * 30, size / 2 + (r() - 0.5) * 30, r() * Math.PI * 2, size * (0.25 + r() * 0.15), 2.5, 2);
  // Fade the glow towards the rim.
  const fade = c.createRadialGradient(size / 2, size / 2, size * 0.15, size / 2, size / 2, size * 0.48);
  fade.addColorStop(0, 'rgba(0,0,0,0)');
  fade.addColorStop(1, 'rgba(0,0,0,1)');
  c.fillStyle = fade;
  c.fillRect(0, 0, size, size);
  const tex = (cv: HTMLCanvasElement) => {
    const t = new CanvasTexture(cv);
    t.colorSpace = SRGBColorSpace;
    return t;
  };
  return [tex(base), tex(cracks)];
}
