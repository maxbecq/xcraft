import { CanvasTexture, DoubleSide, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, RepeatWrapping, type Scene, SphereGeometry, SRGBColorSpace, Vector3 } from 'three';

type Net = { mesh: Mesh<SphereGeometry, MeshStandardMaterial>; from: Vector3; at: Vector3; R: number; H: number; age: number; T: number; seen: boolean; gone: number };

/** A mesh of hemp rope, one cell, see-through between the ropes. */
function mesh(): CanvasTexture {
  const S = 64;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#c9ad74';
  g.lineWidth = 7;
  g.lineCap = 'round';
  // a diamond: its four ropes, knotted at the corners' middles
  g.beginPath();
  for (const [x1, y1, x2, y2] of [[0, S / 2, S / 2, 0], [S / 2, 0, S, S / 2], [S, S / 2, S / 2, S], [S / 2, S, 0, S / 2]]) g.moveTo(x1, y1), g.lineTo(x2, y2);
  g.stroke();
  g.fillStyle = '#8f7646';
  for (const [x, y] of [[0, S / 2], [S / 2, 0], [S, S / 2], [S / 2, S]]) g.beginPath(), g.arc(x, y, 6, 0, 6.2832), g.fill();
  const t = new CanvasTexture(c);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.repeat.set(14, 5);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/**
 * The Belluaire's net (Attraper une proie, the user 07/12: animations for the other camps' spells): a round net of
 * hemp rope thrown from his hand, flat and spinning, opening as it flies; it falls over its prey and stays draped on it
 * while it holds it, then drops to the ground and is gone. Rope lit by the scene, no light.
 */
export class Nets {
  private readonly live = new Map<number, Net>();
  private readonly geo = new SphereGeometry(1, 28, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  private mat?: MeshStandardMaterial;

  constructor(private readonly ground: Scene) {}

  /** Thrown from `from` onto the prey `id` standing at `at` (its feet): `R` the net's reach over it, `H` its height. */
  cast(id: number, from: Vector3, at: Vector3, R: number, H: number): void {
    this.mat ??= new MeshStandardMaterial({ map: mesh(), alphaTest: 0.4, side: DoubleSide, roughness: 1 });
    const old = this.live.get(id);
    if (old) this.ground.remove(old.mesh);
    const m = new Mesh(this.geo, this.mat);
    m.userData.noPick = true;
    m.castShadow = true;
    this.ground.add(m);
    this.live.set(id, { mesh: m, from: from.clone(), at: at.clone(), R, H, age: 0, T: 0.25 + from.distanceTo(at) * 0.07, seen: true, gone: 0 });
  }

  /** Still holding its prey this frame, at its feet. */
  hold(id: number, at: Vector3): void {
    const n = this.live.get(id);
    if (n) (n.seen = true), n.at.copy(at);
  }

  has(id: number): boolean {
    return this.live.has(id);
  }

  step(dt: number): void {
    for (const [id, n] of this.live) {
      n.age += dt;
      const k = Math.min(1, n.age / n.T);
      if (k < 1) {
        // flying: flat, spinning, opening, on an arc
        n.mesh.position.lerpVectors(n.from, n.at.clone().setY(n.at.y + n.H), k);
        n.mesh.position.y += Math.sin(k * Math.PI) * 1.2;
        n.mesh.scale.set(n.R * (0.25 + 0.95 * k), 0.12 + 0.1 * k, n.R * (0.25 + 0.95 * k));
        n.mesh.rotation.set(0.5 * (1 - k), n.age * 9, 0);
        continue;
      }
      if (!n.seen) n.gone += dt;
      // draped: it falls over the prey in a quarter second, then hangs; let go, it drops flat and goes
      const d = Math.min(1, (n.age - n.T) / 0.25);
      const drop = Math.min(1, n.gone / 0.35);
      const h = n.H * (1.05 - 0.05 * d) * (1 - drop) + 0.03;
      n.mesh.position.copy(n.at);
      n.mesh.rotation.x = 0;
      n.mesh.scale.set(n.R * (1.2 - 0.2 * d + 0.25 * drop), h * (0.2 + 0.8 * d), n.R * (1.2 - 0.2 * d + 0.25 * drop));
      n.seen = false;
      if (n.gone > 1.2) this.ground.remove(n.mesh), this.live.delete(id);
    }
  }
}

const MAX_DROPS = 900;
const DQ = new Quaternion();
const DM = new Matrix4();
const DS = new Vector3();
const DUP = new Vector3(0, 1, 0);
type Drop = { at: Vector3; vel: Vector3; age: number; life: number; size: number; floor: number; landed: boolean };

/**
 * Drops of a thick liquid (the Acide dissolvant, the user 07/12: « ressemble à un jet de pipi »): glossy blobs, yellow
 * green, drawn out along their flight, falling; on the ground they spread flat into a puddle and dry away. Lit by the
 * scene, no glow. One instanced mesh for all.
 */
export class Drops {
  private readonly live: Drop[] = [];
  private readonly mesh: InstancedMesh;
  constructor(scene: Scene) {
    const geo = new IcosahedronGeometry(1, 1);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) DS.fromBufferAttribute(pos, i).multiplyScalar(0.85 + Math.random() * 0.3), pos.setXYZ(i, DS.x, DS.y, DS.z);
    geo.computeVertexNormals();
    this.mesh = new InstancedMesh(geo, new MeshStandardMaterial({ color: 0xa6d02a, emissive: 0x1c2a04, roughness: 0.08, metalness: 0.15 }), MAX_DROPS);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.userData.noPick = true;
    scene.add(this.mesh);
  }

  /** Its blob shape and glossy acid, for a bigger glob thrown on its own. */
  spawn(at: Vector3, vel: Vector3, size: number, floor: number, life = 2.5): void {
    if (this.live.length < MAX_DROPS) this.live.push({ at: at.clone(), vel: vel.clone(), age: 0, life, size, floor, landed: false });
  }

  step(dt: number): void {
    let n = 0;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const d = this.live[i];
      d.age += dt;
      if (d.age >= d.life) {
        this.live.splice(i, 1);
        continue;
      }
      if (!d.landed) {
        d.vel.y -= 14 * dt;
        d.at.addScaledVector(d.vel, dt);
        if (d.at.y <= d.floor) (d.at.y = d.floor), (d.landed = true), (d.age = Math.max(d.age, d.life - 1.6));
      }
      const fade = Math.min(1, (d.life - d.age) / 1.2);
      if (d.landed) {
        DQ.identity();
        DS.set(d.size * 2.2, d.size * 0.25, d.size * 2.2).multiplyScalar(fade);
      } else {
        const sp = d.vel.length();
        DQ.setFromUnitVectors(DUP, DS.copy(d.vel).divideScalar(sp || 1));
        DS.set(d.size, d.size * (1 + sp * 0.12), d.size);
      }
      DM.compose(d.at, DQ, DS);
      this.mesh.setMatrixAt(n++, DM);
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
