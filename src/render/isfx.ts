import { AdditiveBlending, BufferGeometry, CanvasTexture, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial, type Scene, Vector3 } from 'three';

/** A ribbon's length round its orbit (radians), and how many segments draw it. */
const ARC = 2.4;
const SEG = 40;
const RIBBONS = 10;

/** A strip along a unit circle's arc in the XZ plane, `w` wide, its u running from tail (0) to head (1). */
function arcStrip(w: number): BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  for (let j = 0; j <= SEG; j++) {
    const a = (j / SEG) * ARC;
    for (const r of [1 - w / 2, 1 + w / 2]) pos.push(Math.cos(a) * r, 0, Math.sin(a) * r);
    uv.push(j / SEG, 0, j / SEG, 1);
    if (j) index.push(2 * j - 2, 2 * j - 1, 2 * j + 1, 2 * j - 2, 2 * j + 1, 2 * j);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** A trail's fade: nothing at its tail, brightening to a white-hot head, soft at both edges. */
function trailMap(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 16;
  const g = c.getContext('2d')!;
  const along = g.createLinearGradient(0, 0, 128, 0);
  along.addColorStop(0, 'rgba(255,255,255,0)');
  along.addColorStop(0.75, 'rgba(255,255,255,0.55)');
  along.addColorStop(0.97, 'rgba(255,255,255,1)');
  along.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = along;
  g.fillRect(0, 0, 128, 16);
  g.globalCompositeOperation = 'destination-in';
  const across = g.createLinearGradient(0, 0, 0, 16);
  across.addColorStop(0, 'rgba(0,0,0,0)');
  across.addColorStop(0.5, 'rgba(0,0,0,1)');
  across.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = across;
  g.fillRect(0, 0, 128, 16);
  return new CanvasTexture(c);
}

type Shell = { group: Group; spins: { mesh: Mesh; speed: number }[]; mats: MeshBasicMaterial[]; age: number; seen: boolean; gone: number };

/**
 * The Bouclier de plasma (the user 07/12: « S'inspirer des VFX avec des flux de lumière tournoyants »): ribbons of
 * plasma whirling round the building on orbits at different tilts and speeds, each a bright head trailing off; their
 * paths together draw the shield's shell, never a solid sphere. Kept per entity: put() each frame it holds.
 */
export class Flux {
  private readonly shells = new Map<number, Shell>();
  private readonly map = trailMap();
  private readonly geo = arcStrip(0.11);
  constructor(private readonly scene: Scene) {}

  put(id: number, foot: Vector3, R: number, H: number, dt: number): void {
    let s = this.shells.get(id);
    if (!s) {
      const group = new Group();
      const mats: MeshBasicMaterial[] = [];
      const spins: Shell['spins'] = [];
      for (let i = 0; i < RIBBONS; i++) {
        const mat = new MeshBasicMaterial({ map: this.map, color: i % 3 === 2 ? 0x9a6aff : 0x3ac8ff, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
        const mesh = new Mesh(this.geo, mat);
        mesh.userData.noPick = true;
        const orbit = new Group();
        // each orbit its own tilt (spread round so the paths cover the shell) and way round
        orbit.rotation.set(((i * 0.9) % 1.4) - 0.7, (i * 2.4) % 6.28, ((i * 1.7) % 1.2) - 0.6);
        mesh.rotation.y = i * 1.3;
        orbit.add(mesh);
        group.add(orbit);
        mats.push(mat);
        spins.push({ mesh, speed: (i % 2 ? -1 : 1) * (2.2 + (i % 3) * 0.9) });
      }
      this.scene.add(group);
      s = { group, spins, mats, age: 0, seen: true, gone: 0 };
      this.shells.set(id, s);
    }
    s.seen = true;
    s.gone = 0;
    s.group.position.copy(foot).setY(foot.y + H * 0.42);
    s.group.scale.set(R, H * 0.62, R);
    s.age += dt;
  }

  step(dt: number): void {
    for (const [id, s] of this.shells) {
      if (!s.seen) s.gone += dt;
      s.seen = false;
      const k = Math.min(1, s.age / 0.5) * Math.max(0, 1 - s.gone / 0.4);
      // they spin up from slow as it comes on
      for (const r of s.spins) r.mesh.rotation.y += r.speed * dt * (0.4 + 0.6 * Math.min(1, s.age / 0.8));
      for (const m of s.mats) m.opacity = k;
      if (k > 0 || s.gone === 0) continue;
      this.scene.remove(s.group);
      for (const m of s.mats) m.dispose();
      this.shells.delete(id);
    }
  }
}
