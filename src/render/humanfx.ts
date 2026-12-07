import { AdditiveBlending, CanvasTexture, DoubleSide, Group, IcosahedronGeometry, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, RepeatWrapping, type Scene, SphereGeometry, SRGBColorSpace, Vector3 } from 'three';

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

/**
 * One layer of the sky chart, drawn as thin lines of light on black (its light is added to the scene): 'ring' the
 * graduated limb and the circles of the tropics, 'sky' the ecliptic, constellations of small stars joined by lines.
 * Lines only, no sheet nor fill (the user 07/12: « uniquement sous forme de filaments halo… Pas de texture »).
 */
function chartLayer(kind: 'ring' | 'sky'): CanvasTexture {
  const S = 1024;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, S, S);
  g.translate(S / 2, S / 2);
  const R = S / 2 - 24;
  g.strokeStyle = g.fillStyle = '#fff';
  g.shadowColor = '#fff';
  g.lineCap = 'round';
  // (the user 07/12, again: « filaments halo »): every line drawn twice, a wide soft halo, then its fine bright core;
  // nothing dotted or dashed, the stars little crosses of light, not dots
  let k = 1;
  const line = (w: number, path: () => void) => (g.beginPath(), path(), (g.lineWidth = w * k), g.stroke());
  const circle = (r: number, w: number, x = 0, y = 0) => line(w, () => g.arc(x, y, r, 0, 6.2832));
  const ray = (a: number, r0: number, r1: number, w: number) => line(w, () => (g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0), g.lineTo(Math.cos(a) * r1, Math.sin(a) * r1)));
  const star = (x: number, y: number, s: number) => {
    line(1.1, () => (g.moveTo(x - s, y), g.lineTo(x + s, y), g.moveTo(x, y - s), g.lineTo(x, y + s)));
    line(0.8, () => (g.moveTo(x - s * 0.45, y - s * 0.45), g.lineTo(x + s * 0.45, y + s * 0.45), g.moveTo(x - s * 0.45, y + s * 0.45), g.lineTo(x + s * 0.45, y - s * 0.45)));
  };
  const draw = () => {
    let seed = kind === 'ring' ? 5 : 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    if (kind === 'ring') {
      // the graduated limb: two circles, a degree scale between them
      circle(R * 0.98, 2.4);
      circle(R * 0.9, 1.4);
      for (let d = 0; d < 360; d += 5) ray((d * Math.PI) / 180, R * 0.9, R * (d % 30 === 0 ? 0.98 : d % 10 === 0 ? 0.945 : 0.925), d % 30 === 0 ? 1.8 : 1);
      // the zodiac band, twelve signs, and the tropics inside it
      circle(R * 0.8, 1.2);
      for (let i = 0; i < 12; i++) ray((i * Math.PI) / 6, R * 0.8, R * 0.9, 1.2);
      circle(R * 0.6, 1.1);
      circle(R * 0.36, 1.1);
      // the wind rose of the old charts: 8 long rays and 8 short, thin, from the middle to the band
      for (let i = 0; i < 16; i++) ray((i * Math.PI) / 8 + Math.PI / 16, R * 0.08, R * (i % 2 ? 0.6 : 0.8), i % 2 ? 0.8 : 1.1);
      circle(R * 0.08, 1.2);
    } else {
      // the ecliptic, off the middle as on the old charts, and a meridian arc through the pole
      circle(R * 0.55, 1.6, R * 0.12, -R * 0.06);
      line(1, () => g.arc(-R * 0.9, 0, R * 1.05, -0.7, 0.7));
      // constellations: a few stars each, joined by thin lines
      for (let n = 0; n < 9; n++) {
        const a0 = rnd() * 6.2832;
        const d0 = R * (0.18 + rnd() * 0.55);
        const stars: [number, number][] = [];
        let [x, y] = [Math.cos(a0) * d0, Math.sin(a0) * d0];
        for (let i = 0; i < 4 + Math.floor(rnd() * 3); i++) {
          stars.push([x, y]);
          const a = rnd() * 6.2832;
          x += Math.cos(a) * R * (0.06 + rnd() * 0.07);
          y += Math.sin(a) * R * (0.06 + rnd() * 0.07);
          if (Math.hypot(x, y) > R * 0.78) [x, y] = [x * 0.8, y * 0.8];
        }
        line(1, () => stars.forEach(([sx, sy], i) => (i ? g.lineTo(sx, sy) : g.moveTo(sx, sy))));
        for (const [sx, sy] of stars) star(sx, sy, 6 + rnd() * 5);
      }
      for (let i = 0; i < 26; i++) {
        const a = rnd() * 6.2832;
        const d = Math.sqrt(rnd()) * R * 0.8;
        star(Math.cos(a) * d, Math.sin(a) * d, 3 + rnd() * 3);
      }
    }
  };
  // (the user 07/12: « Plus de halo sans être éblouissant »): a wide faint glow first, then the halo, then the core,
  // which stays fine; the material's opacity keeps the whole from going white
  g.globalAlpha = 0.12;
  g.shadowBlur = 60;
  k = 8;
  draw();
  g.globalAlpha = 0.34;
  g.shadowBlur = 32;
  k = 4;
  draw();
  g.globalAlpha = 1;
  g.shadowBlur = 5;
  k = 1;
  draw();
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

type Chart = { group: Group; ring: Mesh; sky: Mesh; mats: MeshBasicMaterial[]; age: number; seen: boolean };

/**
 * Observation céleste (the user 07/12: a circle drawn « inspiré des cartes célestes du 16e siècle, et uniquement sous
 * forme de filaments halo »): a sky chart in thin lines of pale gold light laid on the zone it reveals, its graduated
 * limb and tropics turning one way, the ecliptic and the constellations the other; both open out from the middle.
 */
export class Charts {
  private readonly geo = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  private tex?: Record<'ring' | 'sky', CanvasTexture>;
  private readonly live = new Map<object, Chart>();
  constructor(private readonly scene: Scene) {}

  /** The chart over a zone still revealed, centre p, reach R (tiles); `left` seconds before it ends. Call every frame. */
  put(key: object, p: Vector3, R: number, left: number): void {
    let c = this.live.get(key);
    if (!c) {
      const group = new Group();
      const mats: MeshBasicMaterial[] = [];
      const layer = (kind: 'ring' | 'sky', y: number) => {
        const m = this.material(kind);
        mats.push(m);
        const mesh = new Mesh(this.geo, m);
        mesh.position.y = y;
        mesh.renderOrder = 2;
        group.add(mesh);
        return mesh;
      };
      const sky = layer('sky', 0);
      const ring = layer('ring', 0.01);
      this.scene.add(group);
      c = { group, ring, sky, mats, age: 0, seen: true };
      this.live.set(key, c);
    }
    c.seen = true;
    c.group.position.copy(p);
    c.group.scale.setScalar(R);
    const open = Math.min(1, c.age / 0.9);
    const ease = 1 - (1 - open) ** 3;
    c.ring.scale.setScalar(0.35 + 0.65 * ease);
    c.sky.scale.setScalar(0.1 + 0.9 * Math.min(1, Math.max(0, (c.age - 0.2) / 0.9)) ** 0.5);
    const fade = Math.min(open, Math.max(0, Math.min(1, left / 0.8)));
    // a slow breath in their light
    const breath = 0.85 + 0.15 * Math.sin(c.age * 2.4);
    c.mats[0].opacity = 0.68 * fade * breath;
    c.mats[1].opacity = 0.8 * fade;
  }

  private material(kind: 'ring' | 'sky'): MeshBasicMaterial {
    this.tex ??= { ring: chartLayer('ring'), sky: chartLayer('sky') };
    return new MeshBasicMaterial({ map: this.tex[kind], color: 0xffe6b0, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide, opacity: 0 });
  }

  /** For the warm-up (render/prewarm.ts): the charts' two pictures drawn and sent, their program compiled behind the
   * loading screen, not at the first Observation céleste (a frame held 0.18 to 0.3 s, QA 0.9.248). Kept: freeing its
   * material would free the program. */
  samples(): Mesh[] {
    return (['ring', 'sky'] as const).map((kind) => Object.assign(new Mesh(this.geo, this.material(kind)), { userData: { keep: true } }));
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
      c.sky.rotation.y -= dt * 0.2;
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
