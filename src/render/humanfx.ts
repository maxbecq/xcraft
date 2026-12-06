import { CanvasTexture, DoubleSide, Mesh, MeshStandardMaterial, RepeatWrapping, type Scene, SphereGeometry, SRGBColorSpace, Vector3 } from 'three';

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
