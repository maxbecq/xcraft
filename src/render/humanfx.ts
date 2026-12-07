import { CanvasTexture, DoubleSide, Group, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, RepeatWrapping, type Scene, SphereGeometry, SRGBColorSpace, Vector3 } from 'three';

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

const INK = '#3a2614';
const BRASS = '#b0802c';

/** One layer of the sea chart, drawn on a transparent square: 'ring' the astrolabe's graduated limb, 'rose' the
 * compass rose and its rhumb lines, 'sheet' the parchment under them. */
function chartLayer(kind: 'ring' | 'rose' | 'sheet'): CanvasTexture {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.translate(S / 2, S / 2);
  const R = S / 2 - 6;
  const circle = (r: number, w: number, col: string) => (g.beginPath(), g.arc(0, 0, r, 0, 6.2832), (g.lineWidth = w), (g.strokeStyle = col), g.stroke());
  if (kind === 'sheet') {
    const grad = g.createRadialGradient(0, 0, R * 0.2, 0, 0, R);
    grad.addColorStop(0, 'rgba(236,220,178,0.55)');
    grad.addColorStop(0.85, 'rgba(226,204,156,0.45)');
    grad.addColorStop(1, 'rgba(210,186,136,0)');
    g.fillStyle = grad;
    g.beginPath(), g.arc(0, 0, R, 0, 6.2832), g.fill();
  } else if (kind === 'ring') {
    // the limb: a band between two brass circles, ticks every 2 degrees, longer every 10, a lozenge every 30
    circle(R * 0.98, 7, BRASS);
    circle(R * 0.86, 5, BRASS);
    circle(R * 0.83, 2, INK);
    g.strokeStyle = INK;
    for (let d = 0; d < 360; d += 2) {
      const a = (d * Math.PI) / 180;
      const l = d % 10 === 0 ? 0.09 : 0.045;
      g.lineWidth = d % 10 === 0 ? 3 : 1.6;
      g.beginPath(), g.moveTo(Math.cos(a) * R * 0.97, Math.sin(a) * R * 0.97), g.lineTo(Math.cos(a) * R * (0.97 - l), Math.sin(a) * R * (0.97 - l)), g.stroke();
    }
    g.fillStyle = BRASS;
    for (let d = 0; d < 360; d += 30) {
      g.save(), g.rotate((d * Math.PI) / 180), g.translate(R * 0.79, 0);
      g.beginPath(), g.moveTo(-14, 0), g.lineTo(0, -7), g.lineTo(14, 0), g.lineTo(0, 7), g.closePath(), g.fill();
      g.restore();
    }
    circle(R * 0.75, 1.6, INK);
  } else {
    // the rhumb lines of a portolan: 32 thin ones, every fourth in brass
    for (let i = 0; i < 32; i++) {
      const a = (i * Math.PI) / 16;
      g.lineWidth = i % 4 === 0 ? 2.6 : 1.2;
      g.strokeStyle = i % 4 === 0 ? BRASS : INK;
      g.beginPath(), g.moveTo(0, 0), g.lineTo(Math.cos(a) * R * 0.72, Math.sin(a) * R * 0.72), g.stroke();
    }
    circle(R * 0.72, 2.4, INK);
    circle(R * 0.2, 2, INK);
    // the rose: 16 points, the 8 winds long, halves in ink and in brass, the north one longest with a fleur on it
    const point = (a: number, len: number, w: number) => {
      g.save(), g.rotate(a);
      g.fillStyle = INK, g.beginPath(), g.moveTo(0, 0), g.lineTo(len, 0), g.lineTo(0, -w), g.closePath(), g.fill();
      g.fillStyle = BRASS, g.beginPath(), g.moveTo(0, 0), g.lineTo(len, 0), g.lineTo(0, w), g.closePath(), g.fill();
      g.restore();
    };
    for (let i = 0; i < 16; i++) if (i % 2) point((i * Math.PI) / 8, R * 0.32, R * 0.035);
    for (let i = 0; i < 8; i++) if (i % 2) point((i * Math.PI) / 4, R * 0.46, R * 0.055);
    for (let i = 0; i < 8; i += 2) point((i * Math.PI) / 4, i === 6 ? R * 0.68 : R * 0.6, R * 0.07);
    g.fillStyle = BRASS;
    g.save(), g.translate(0, -R * 0.7);
    g.beginPath(), g.moveTo(0, -26), g.quadraticCurveTo(14, -6, 0, 6), g.quadraticCurveTo(-14, -6, 0, -26), g.fill();
    g.beginPath(), g.ellipse(-14, -2, 10, 5, -0.6, 0, 6.2832), g.ellipse(14, -2, 10, 5, 0.6, 0, 6.2832), g.fill();
    g.restore();
    circle(R * 0.05, 3, INK);
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

type Chart = { group: Group; ring: Mesh; rose: Mesh; mats: MeshBasicMaterial[]; age: number; seen: boolean };

/**
 * Observation céleste (the user 07/12: « une animation de cercle inspirée de l'astrolabe et de l'esthétique des cartes
 * maritimes du 16e siècle », in place of the column of light): a sea chart laid on the zone it reveals, a parchment
 * sheet, an astrolabe's graduated limb and a compass rose with its rhumb lines, in ink and brass; the limb and the rose
 * open out from the middle and turn slowly, each its own way, for as long as the zone is seen. No light.
 */
export class Charts {
  private readonly geo = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  private tex?: Record<'ring' | 'rose' | 'sheet', CanvasTexture>;
  private readonly live = new Map<object, Chart>();
  constructor(private readonly scene: Scene) {}

  /** The chart over a zone still revealed, centre p, reach R (tiles); `left` seconds before it ends. Call every frame. */
  put(key: object, p: Vector3, R: number, left: number): void {
    let c = this.live.get(key);
    if (!c) {
      this.tex ??= { ring: chartLayer('ring'), rose: chartLayer('rose'), sheet: chartLayer('sheet') };
      const group = new Group();
      const mats: MeshBasicMaterial[] = [];
      const layer = (kind: 'ring' | 'rose' | 'sheet', y: number) => {
        const m = new MeshBasicMaterial({ map: this.tex![kind], transparent: true, depthWrite: false, side: DoubleSide, opacity: 0 });
        mats.push(m);
        const mesh = new Mesh(this.geo, m);
        mesh.position.y = y;
        mesh.renderOrder = 2;
        group.add(mesh);
        return mesh;
      };
      layer('sheet', 0);
      const rose = layer('rose', 0.01);
      const ring = layer('ring', 0.02);
      this.scene.add(group);
      c = { group, ring, rose, mats, age: 0, seen: true };
      this.live.set(key, c);
    }
    c.seen = true;
    c.group.position.copy(p);
    c.group.scale.setScalar(R);
    const open = Math.min(1, c.age / 0.9);
    const ease = 1 - (1 - open) ** 3;
    c.ring.scale.setScalar(0.35 + 0.65 * ease);
    c.rose.scale.setScalar(0.1 + 0.9 * Math.min(1, Math.max(0, (c.age - 0.2) / 0.9)) ** 0.5);
    const fade = Math.min(open, Math.max(0, Math.min(1, left / 0.8)));
    c.mats[0].opacity = 0.8 * fade;
    c.mats[1].opacity = 0.85 * fade;
    c.mats[2].opacity = 0.9 * fade;
  }

  /** Turns the charts and takes away those not put this frame. */
  step(dt: number): void {
    for (const [key, c] of this.live) {
      if (!c.seen) {
        this.scene.remove(c.group);
        for (const m of c.mats) m.dispose();
        this.live.delete(key);
        continue;
      }
      c.seen = false;
      c.age += dt;
      c.ring.rotation.y += dt * 0.12;
      c.rose.rotation.y -= dt * 0.2;
    }
  }
}
