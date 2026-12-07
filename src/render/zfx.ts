import { AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, CircleGeometry, ConeGeometry, CylinderGeometry, DoubleSide, EdgesGeometry, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, LineBasicMaterial, MathUtils, Matrix4, NearestFilter, PlaneGeometry, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, Quaternion, RepeatWrapping, type Scene, SRGBColorSpace, Sprite, SpriteMaterial, TorusGeometry, Vector3 } from 'three';

/**
 * Rings of force sent from a caster to where its spell lands (the user 07/12, Impulsion magnétique and Gel électronique:
 * « un envoi comme des cercles concentriques envoyés plutôt qu'un éclair »): thin rings of light, each square to the
 * way it goes, flying one after the other and widening as they go.
 */
export class Pulses {
  private readonly geo = new TorusGeometry(1, 0.035, 6, 48);
  private live: { mesh: Mesh<TorusGeometry, MeshBasicMaterial>; from: Vector3; to: Vector3; age: number; T: number; r0: number; r1: number; rise: number }[] = [];
  constructor(private readonly scene: Scene) {}

  /** `n` rings from → to, `gap` seconds apart, each taking `T`, widening from r0 to r1 (world units); `rise`: how fast
   * each lights up as it leaves (a high one is seen leaving its source). */
  send(from: Vector3, to: Vector3, color: number, n: number, gap: number, T: number, r0: number, r1: number, rise = 6): void {
    for (let i = 0; i < n; i++) {
      const mesh = new Mesh(this.geo, new MeshBasicMaterial({ color, transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }));
      mesh.visible = false;
      this.scene.add(mesh);
      this.live.push({ mesh, from: from.clone(), to: to.clone(), age: -i * gap, T, r0, r1, rise });
    }
  }

  step(dt: number): void {
    this.live = this.live.filter((p) => {
      p.age += dt;
      if (p.age < 0) return true;
      const k = p.age / p.T;
      if (k >= 1) {
        this.scene.remove(p.mesh);
        p.mesh.material.dispose();
        return false;
      }
      p.mesh.visible = true;
      p.mesh.position.lerpVectors(p.from, p.to, k);
      p.mesh.lookAt(p.to);
      p.mesh.scale.setScalar(p.r0 + (p.r1 - p.r0) * k);
      p.mesh.material.opacity = Math.min(1, k * p.rise) * (1 - k * k) * 0.95;
      return true;
    });
  }
}

/** Lines of field running over a shell, pole to pole, as one geometry of loops (a meridian each). */
function meridians(n: number): BufferGeometry {
  const pts: number[] = [];
  for (let m = 0; m < n; m++) {
    const a = (m / n) * Math.PI;
    for (let i = 0; i < 48; i++) {
      const [u, w] = [(i / 48) * Math.PI * 2, ((i + 1) / 48) * Math.PI * 2];
      for (const v of [u, w]) pts.push(Math.cos(a) * Math.sin(v) * 1.04, Math.cos(v) * 1.04, Math.sin(a) * Math.sin(v) * 1.04);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pts, 3));
  return g;
}

type Shell = { group: Group; skin: MeshStandardMaterial; cage: LineBasicMaterial; field: LineBasicMaterial; age: number; seen: boolean; gone: number; seed: number; halo?: { edges: LineSegments<BufferGeometry, LineBasicMaterial>; faces: Mesh<BufferGeometry, MeshBasicMaterial> } };

/** Where a halo is on a unit shell at time t (seconds): a point wandering over it, never still (Stasis' Gel halo). */
const HALO_AT = new Vector3();
const HALO_V = new Vector3();
function haloAt(t: number, seed: number, k: number): Vector3 {
  const a = t * 1.7 + seed + k * 2.1;
  const b = Math.sin(t * 0.9 + seed * 2 + k) * 1.2;
  return HALO_AT.set(Math.cos(a) * Math.cos(b), Math.sin(b), Math.sin(a) * Math.cos(b));
}

/**
 * A shell of magnetic stasis round what a Z spell holds (the user 07/12: « une gangue de stase magnétique autour de
 * chaque unité », and round the building the Gel électronique freezes): a faceted shell of dull green-grey metal
 * glass you see through, a cage of its edges, lines of field running over it pole to pole; it snaps shut round its
 * holder and stands still, its lines flickering a little, and falls away when the hold ends. Matter, no glow.
 */
export class Stasis {
  private readonly geo = new IcosahedronGeometry(1, 1);
  private readonly edges = new EdgesGeometry(this.geo);
  private readonly lines = meridians(6);
  private readonly live = new Map<number, Shell>();
  constructor(private readonly scene: Scene) {}

  /** The shell round one held, by id: its foot, its half-width and its height (world). Call every frame it holds.
   * `halo`: a glow running over its facets and edges (the Gel électronique's, the user 07/12). */
  put(id: number, foot: Vector3, r: number, h: number, color: number, halo = false): void {
    let s = this.live.get(id);
    if (!s) {
      const group = new Group();
      const skin = new MeshStandardMaterial({ color: 0x8aa8a0, metalness: 0.85, roughness: 0.25, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide, flatShading: true });
      const cage = new LineBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false });
      const field = new LineBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending });
      group.add(new Mesh(this.geo, skin), new LineSegments(this.edges, cage), new LineSegments(this.lines, field));
      this.scene.add(group);
      s = { group, skin, cage, field, age: 0, seen: true, gone: 0, seed: id * 1.37 };
      if (halo) {
        // its own copies, coloured vertex by vertex as the glow passes (« un halo évolutif dans les facettes et filaments »)
        const eg = this.edges.clone();
        eg.setAttribute('color', new Float32BufferAttribute(new Float32Array(eg.getAttribute('position').count * 3), 3));
        const fg = this.geo.toNonIndexed();
        fg.setAttribute('color', new Float32BufferAttribute(new Float32Array(fg.getAttribute('position').count * 3), 3));
        s.halo = {
          edges: new LineSegments(eg, new LineBasicMaterial({ color, vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending })),
          faces: new Mesh(fg, new MeshBasicMaterial({ color, vertexColors: true, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide })),
        };
        s.halo.faces.scale.setScalar(1.005);
        group.add(s.halo.edges, s.halo.faces);
      }
      this.live.set(id, s);
    }
    s.seen = true;
    s.gone = 0;
    // snaps shut: wide, then in past its size, then held
    const k = Math.min(1, s.age / 0.3);
    const snap = 1 + 0.35 * (1 - k) * Math.cos(k * Math.PI * 1.5);
    s.group.position.copy(foot).setY(foot.y + h * 0.5);
    s.group.scale.set(r * snap, h * 0.58 * snap, r * snap);
    s.group.rotation.y = s.seed;
    this.shade(s, Math.min(1, s.age / 0.2));
  }

  private shade(s: Shell, k: number): void {
    const flicker = 0.75 + 0.25 * Math.sin(s.age * 23 + s.seed) * Math.sin(s.age * 7.1);
    s.skin.opacity = 0.3 * k;
    s.cage.opacity = 0.7 * k;
    s.field.opacity = 0.55 * k * flicker;
    if (!s.halo) return;
    // two glows wandering over the shell; each edge and facet lights as one passes over it and dims behind it
    for (const part of [s.halo.edges, s.halo.faces]) {
      const pos = part.geometry.getAttribute('position');
      const col = part.geometry.getAttribute('color') as Float32BufferAttribute;
      const faces = part === s.halo.faces;
      for (let i = 0; i < pos.count; i++) {
        HALO_V.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize();
        let v = 0;
        for (let w = 0; w < 2; w++) v += Math.exp(-(((1 - HALO_V.dot(haloAt(s.age, s.seed, w))) / 0.12) ** 2));
        // a facet lights whole, by its first corner's share, so the glow steps from facet to facet
        const lit = faces ? Math.min(1, v) * 0.55 : Math.min(1, v * 1.4);
        col.setXYZ(i, lit, lit, lit);
      }
      if (faces) for (let i = 0; i < pos.count; i += 3) { const m = Math.max(col.getX(i), col.getX(i + 1), col.getX(i + 2)); for (let j = 0; j < 3; j++) col.setXYZ(i + j, m, m, m); }
      col.needsUpdate = true;
      part.material.opacity = k;
    }
  }

  /** Ages the shells; those not put this frame fall away, swelling and fading, then are taken out. */
  step(dt: number): void {
    for (const [id, s] of this.live) {
      s.age += dt;
      if (!s.seen) {
        s.gone += dt;
        const k = 1 - s.gone / 0.3;
        if (k <= 0) {
          this.scene.remove(s.group);
          s.skin.dispose();
          s.cage.dispose();
          s.field.dispose();
          if (s.halo) for (const part of [s.halo.edges, s.halo.faces]) part.geometry.dispose(), part.material.dispose();
          this.live.delete(id);
          continue;
        }
        s.group.scale.multiplyScalar(1 + dt * 1.2);
        this.shade(s, k);
      }
      s.seen = false;
    }
  }
}

/** Each beacon model's geometry cut once in two: its body, and its horns over `cut` of its height, centred on their axis. */
const cuts = new WeakMap<BufferGeometry, { body: BufferGeometry; horns: BufferGeometry; cx: number; cz: number }>();
function cutHorns(g: BufferGeometry, cut: number) {
  let c = cuts.get(g);
  if (c) return c;
  const pos = g.getAttribute('position');
  g.computeBoundingBox();
  const box = g.boundingBox!;
  const y0 = box.min.y + (box.max.y - box.min.y) * cut;
  const index = g.index ? Array.from(g.index.array) : [...Array(pos.count).keys()];
  const low: number[] = [];
  const high: number[] = [];
  let [sx, sz, n] = [0, 0, 0];
  for (let i = 0; i < index.length; i += 3) {
    const tri = [index[i], index[i + 1], index[i + 2]];
    const up = tri.reduce((s, v) => s + pos.getY(v), 0) / 3 > y0;
    (up ? high : low).push(...tri);
    if (up) for (const v of tri) (sx += pos.getX(v)), (sz += pos.getZ(v)), n++;
  }
  const [cx, cz] = n ? [sx / n, sz / n] : [0, 0];
  const body = g.clone();
  body.setIndex(low);
  const horns = g.clone();
  horns.setIndex(high);
  horns.translate(-cx, 0, -cz);
  c = { body, horns, cx, cz };
  cuts.set(g, c);
  return c;
}

const CLAW_METAL = new MeshStandardMaterial({ color: 0x5a645e, metalness: 0.75, roughness: 0.4 });
const CLAW_DARK = new MeshStandardMaterial({ color: 0x2a302c, metalness: 0.6, roughness: 0.55 });
const CLAW_LIGHT = new MeshStandardMaterial({ color: 0x1a2a14, emissive: 0x8cff5a, emissiveIntensity: 1.2 });

/**
 * The Kit Patte ultramécanique fitted (the user 07/12: « pas une icône, mais un vrai ajout, comme une grande patte
 * greffée à côté de l'arme, comme une sorte de bras agrippeur »): a long arm of Z metal on a socle's flank, shoulder,
 * upper arm, forearm and a claw of three hooked fingers, a green light at its joints; built once, laid on the socle's
 * model (render/units.ts), a little over its height in reach. Its pose: poseClaw.
 */
export function clawArm(size: number): Group {
  const g = new Group();
  g.name = 'clawArm';
  const part = (geo: BufferGeometry, mat: MeshStandardMaterial, parent: Object3D, x = 0, y = 0, z = 0) => {
    const m = new Mesh(geo, mat);
    m.position.set(x, y, z);
    m.castShadow = true;
    m.userData.noPick = true;
    parent.add(m);
    return m;
  };
  const joint = (name: string, parent: Object3D, y: number) => {
    const j = new Group();
    j.name = name;
    j.position.y = y;
    parent.add(j);
    part(new CylinderGeometry(0.075, 0.075, 0.13, 12).rotateZ(Math.PI / 2), CLAW_DARK, j);
    part(new CylinderGeometry(0.03, 0.03, 0.14, 8).rotateZ(Math.PI / 2), CLAW_LIGHT, j);
    return j;
  };
  // its mount, bolted to the flank, and the shoulder turning on it
  part(new BoxGeometry(0.1, 0.22, 0.26), CLAW_DARK, g);
  const shoulder = joint('clawShoulder', g, 0);
  part(new BoxGeometry(0.09, 0.62, 0.1).translate(0, 0.31, 0), CLAW_METAL, shoulder);
  part(new BoxGeometry(0.03, 0.5, 0.12).translate(0.05, 0.31, 0), CLAW_DARK, shoulder); // a piston along it
  const elbow = joint('clawElbow', shoulder, 0.62);
  part(new BoxGeometry(0.08, 0.56, 0.085).translate(0, 0.28, 0), CLAW_METAL, elbow);
  const wrist = joint('clawWrist', elbow, 0.56);
  part(new CylinderGeometry(0.06, 0.08, 0.1, 10).translate(0, 0.05, 0), CLAW_DARK, wrist);
  // three hooked fingers round the wrist, each two links
  for (let i = 0; i < 3; i++) {
    const f = new Group();
    f.name = `clawFinger${i}`;
    f.rotation.y = (i * Math.PI * 2) / 3;
    f.position.y = 0.09;
    wrist.add(f);
    const base = new Group();
    base.position.z = 0.05;
    f.add(base);
    part(new BoxGeometry(0.035, 0.2, 0.035).translate(0, 0.1, 0), CLAW_METAL, base);
    const tip = new Group();
    tip.position.y = 0.2;
    tip.rotation.x = -0.9;
    base.add(tip);
    part(new ConeGeometry(0.022, 0.14, 6).translate(0, 0.07, 0), CLAW_DARK, tip);
  }
  g.scale.setScalar(size);
  return g;
}

/**
 * The claw's pose: folded along the flank at rest (`reach` 0), its fingers half shut and stirring now and then; reaching
 * forward and down to grip a cliff's edge as the socle climbs (`reach` 1), its fingers shut on it.
 */
export function poseClaw(g: Object3D, t: number, reach: number): void {
  const s = g.getObjectByName('clawShoulder');
  const e = g.getObjectByName('clawElbow');
  const w = g.getObjectByName('clawWrist');
  if (!s || !e || !w) return;
  const k = MathUtils.smoothstep(reach, 0, 1);
  // folded: the upper arm back and up, the forearm folded forward over it; reaching: ahead and down, its claw kept
  // close in front of the body so it grips the edge and does not plunge into the cliff (the user 07/12)
  s.rotation.x = MathUtils.lerp(-0.93, 0.72, k) + 0.04 * Math.sin(t * 1.3);
  e.rotation.x = MathUtils.lerp(2.8, 1.75, k);
  w.rotation.x = MathUtils.lerp(0.3, 0.6, k);
  const stir = Math.max(0, Math.sin(t * 0.9)) ** 8; // a flex of the fingers every few seconds
  for (let i = 0; i < 3; i++) {
    const f = g.getObjectByName(`clawFinger${i}`)?.children[0];
    if (f) f.rotation.x = MathUtils.lerp(0.45 - 0.35 * stir, 0.15, k);
  }
}

/**
 * The Balise de vacarme's loudspeakers turning on their axis (the user 07/12: « il faut que les hauts parleurs
 * tournent »): its one model is cut in code over 62 % of its height, the horns turned there; `dt` seconds on.
 */
export function spinHorns(model: Object3D, dt: number): void {
  let horns = model.getObjectByName('vacarmeHorns') as Mesh | undefined;
  if (!horns) {
    let mesh: Mesh | undefined;
    model.traverse((o) => void (!mesh && o instanceof Mesh && (mesh = o)));
    if (!mesh) return;
    const c = cutHorns(mesh.geometry, 0.62);
    mesh.geometry = c.body;
    horns = new Mesh(c.horns, mesh.material);
    horns.name = 'vacarmeHorns';
    horns.castShadow = mesh.castShadow;
    horns.position.set(c.cx, 0, c.cz);
    mesh.add(horns);
  }
  horns.rotation.y += dt * 1.6;
}

/**
 * Fronts of pressure off a Balise de vacarme (the user 07/12: « une animation d'air montre l'intensité du son émis »):
 * a band of troubled air rising off the ground, pale and see-through, running out from the beacon to its reach, as tall
 * as the cry is loud, thinning as it goes. Air, no light.
 */
export class Fronts {
  private readonly geo = new CylinderGeometry(1, 1, 1, 96, 1, true).translate(0, 0.5, 0);
  private readonly tex = Fronts.stripes();
  private live: { mesh: Mesh<CylinderGeometry, MeshBasicMaterial>; age: number; T: number; R: number; h: number }[] = [];
  constructor(private readonly scene: Scene) {}

  /** Fine horizontal lines of troubled air, fading to nothing at the band's top and foot (the user 07/12, Z04: « quelque
   * chose de plus fin »): white, the material tints it. */
  private static stripes(): CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 4;
    c.height = 128;
    const g = c.getContext('2d')!;
    for (let y = 0; y < 128; y++) {
      const fade = Math.sin((Math.PI * (y + 0.5)) / 128);
      const line = y % 11 < 2 ? 1 : y % 11 === 2 ? 0.4 : 0.06;
      g.fillStyle = `rgba(255,255,255,${line * fade * fade})`;
      g.fillRect(0, y, 4, 1);
    }
    const t = new CanvasTexture(c);
    t.wrapT = RepeatWrapping;
    return t;
  }

  /** A cry: three thin bands one after the other, the first the tallest, out to R. */
  send(at: Vector3, R: number, h: number, T: number): void {
    for (let i = 0; i < 3; i++) {
      const mesh = new Mesh(this.geo, new MeshBasicMaterial({ color: 0xf4f0e4, map: this.tex, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide }));
      mesh.position.copy(at);
      mesh.visible = false;
      this.scene.add(mesh);
      this.live.push({ mesh, age: -i * 0.09, T, R, h: h * (1 - i * 0.28) });
    }
  }

  step(dt: number): void {
    this.live = this.live.filter((f) => {
      const k = (f.age += dt) / f.T;
      if (k < 0) return true;
      if (k >= 1) {
        this.scene.remove(f.mesh);
        f.mesh.material.dispose();
        return false;
      }
      f.mesh.visible = true;
      const r = 0.3 + f.R * Math.sqrt(k);
      f.mesh.scale.set(r, f.h * (1 - k * 0.7), r);
      // the lines slide up the band as it runs, the air shimmering
      f.mesh.material.map!.offset.y = -f.age * 0.6;
      f.mesh.material.opacity = 0.7 * Math.min(1, k * 8) * (1 - k);
      return true;
    });
  }
}

/** Preview only: ?nanites=b shows the Nuage de nanites' second track (a mesh of hexagonal plates), else the swarm in formation. */
const NANITES = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('nanites') ?? 'a' : 'a';
const MAX_FLAKES = 2400;
const GOLDEN = Math.PI * (3 - Math.sqrt(5));

/**
 * The Nuage de nanites round each machine it covers (the user 07/12: « une idée plus technologique et moins
 * basique/magique »): micro-machines, small flakes of dull metal, no glow. Two tracks to choose from:
 * - a, a swarm in formation: three bands of flakes orbiting the machine, closing every two seconds into a lattice
 *   shell over it, then opening into bands again;
 * - b, a mesh of hexagonal plates fitting themselves together over it one by one, a few flakes crawling over it.
 */
export class Nanites {
  private readonly flakes = new InstancedMesh(new BoxGeometry(0.12, 0.12, 0.02), new MeshStandardMaterial({ color: 0x8a9290, metalness: 0.7, roughness: 0.6 }), MAX_FLAKES);
  private readonly plates = new InstancedMesh(new CylinderGeometry(1, 1, 0.012, 6).rotateX(Math.PI / 2), new MeshStandardMaterial({ color: 0x3e4644, metalness: 0.9, roughness: 0.3, transparent: true, opacity: 0.85 }), MAX_FLAKES);
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly s = new Vector3();
  private readonly at = new Vector3();
  private readonly ages = new Map<number, { age: number; seen: boolean }>();
  private nf = 0;
  private np = 0;
  constructor(scene: Scene) {
    for (const im of [this.flakes, this.plates]) {
      im.count = 0;
      im.frustumCulled = false;
      im.castShadow = false;
      scene.add(im);
    }
  }

  /** Called every frame for each machine it covers: its foot, half-width, height. */
  put(id: number, foot: Vector3, r: number, h: number, t: number): void {
    const a = this.ages.get(id) ?? { age: 0, seen: true };
    a.seen = true;
    this.ages.set(id, a);
    const centre = this.at.copy(foot).setY(foot.y + h * 0.5);
    const R = r + 0.25;
    const H = h * 0.6 + 0.15;
    const grow = Math.min(1, a.age / 0.6);
    const point = (i: number, n: number, out: Vector3) => {
      // a point of a lattice over the shell (fibonacci sphere), squashed to its height
      const y = 1 - (2 * (i + 0.5)) / n;
      const rr = Math.sqrt(1 - y * y);
      return out.set(Math.cos(i * GOLDEN) * rr * R, y * H, Math.sin(i * GOLDEN) * rr * R);
    };
    if (NANITES === 'b') {
      const n = 46;
      for (let i = 0; i < n && this.np < MAX_FLAKES; i++) {
        const k = Math.min(1, Math.max(0, (a.age - i * 0.035) / 0.25));
        if (k <= 0) continue;
        const p = point(i, n, this.s);
        const dir = p.clone().normalize();
        this.q.setFromUnitVectors(new Vector3(0, 0, 1), dir);
        // each plate flies in from further out and settles
        const pos = p.multiplyScalar(1 + (1 - k) * 0.8).add(centre);
        const size = 0.17 * Math.min(R, 1.2) * (0.6 + 0.4 * k);
        this.m.compose(pos, this.q, new Vector3(size, size, 1));
        this.plates.setMatrixAt(this.np++, this.m);
      }
      for (let i = 0; i < 14 && this.nf < MAX_FLAKES; i++) {
        const lat = Math.sin(t * 0.7 + i) * 0.8;
        const lon = t * (0.8 + (i % 3) * 0.3) + i * 2.1;
        const pos = new Vector3(Math.cos(lon) * Math.cos(lat) * R * 1.05, Math.sin(lat) * H * 1.05, Math.sin(lon) * Math.cos(lat) * R * 1.05);
        this.q.setFromUnitVectors(new Vector3(0, 0, 1), pos.clone().normalize());
        this.m.compose(pos.add(centre), this.q, this.s.set(grow, grow, 1));
        this.flakes.setMatrixAt(this.nf++, this.m);
      }
    } else {
      const n = 96;
      // 0: three orbiting bands, 1: the lattice shell; two seconds each, closing and opening in half a second
      const phase = (a.age + id * 0.37) % 4;
      const shell = MathUtils.smoothstep(phase, 1.6, 2.1) * (1 - MathUtils.smoothstep(phase, 3.6, 4.1));
      for (let i = 0; i < n && this.nf < MAX_FLAKES; i++) {
        const band = i % 3;
        const ang = (Math.floor(i / 3) / (n / 3)) * Math.PI * 2 + t * (band === 1 ? -1.6 : 1.3);
        const ring = new Vector3(Math.cos(ang) * R * (1 + band * 0.12), (band - 1) * H * 0.55, Math.sin(ang) * R * (1 + band * 0.12));
        const lat = point(i, n, new Vector3()).applyAxisAngle(new Vector3(0, 1, 0), t * 0.4);
        const pos = ring.lerp(lat, shell).multiplyScalar(0.3 + 0.7 * grow);
        this.q.setFromUnitVectors(new Vector3(0, 0, 1), pos.clone().normalize());
        this.m.compose(pos.add(centre), this.q, this.s.set(1, 1, 1));
        this.flakes.setMatrixAt(this.nf++, this.m);
      }
    }
  }

  /** Ages the swarms, forgets those not put, and shows this frame's flakes. Call once a frame, after the puts. */
  step(dt: number): void {
    for (const [id, a] of this.ages) {
      if (!a.seen) this.ages.delete(id);
      else (a.age += dt), (a.seen = false);
    }
    this.flakes.count = this.nf;
    this.plates.count = this.np;
    this.flakes.instanceMatrix.needsUpdate = this.plates.instanceMatrix.needsUpdate = true;
    this.nf = this.np = 0;
  }
}

/** The Balise de révélation's look: its LCD (the user 07/12: « La version LCD »), or ?balise=radar for the old sweep (Effects.zSpells). */
export const BALISE = typeof location !== 'undefined' ? new URLSearchParams(location.search).get('balise') ?? '' : '';
const CELLS = 40;
const PX = 256;
// the seven segments (a b c d e f g) lit for each digit

/**
 * The Balise de révélation as an LCD screen laid on the ground (the user 07/12: « tente une version un peu plus
 * inventive, LCD »): a disc of square pixels on a grid, a scan line running down it and leaving lit cells fading
 * behind, a few cells blinking where it finds something, the seconds left in big seven-segment digits, the whole
 * flickering now and then. It switches on from the centre out once the beacon is down.
 */
/** A soft green glow round the LCD's rim and over its face (the user 07/12: « pas assez de halo »). */
function lcdHalo(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(120,255,90,0)');
  r.addColorStop(0.66, 'rgba(120,255,90,0.04)');
  r.addColorStop(0.78, 'rgba(140,255,100,0.6)');
  r.addColorStop(1, 'rgba(120,255,90,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export class Lcd {
  private readonly halo = lcdHalo();
  private readonly screens = new Map<string, { mesh: Mesh; ctx: CanvasRenderingContext2D; tex: CanvasTexture; lit: Float32Array; age: number; seen: boolean; next: number; max: number }>();
  private readonly geo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  constructor(private readonly scene: Scene) {}

  put(key: string, at: Vector3, R: number, left: number): void {
    let s = this.screens.get(key);
    if (!s) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = PX;
      const ctx = canvas.getContext('2d')!;
      const tex = new CanvasTexture(canvas);
      tex.magFilter = NearestFilter;
      const mesh = new Mesh(this.geo, new MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }));
      mesh.renderOrder = 2;
      // its halo, a little wider than the screen (1 / 0.78 of it, so the bright band sits on the rim)
      const glow = new Mesh(this.geo, new MeshBasicMaterial({ map: this.halo, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false, opacity: 0.4 }));
      glow.scale.set(1.28, 1, 1.28);
      glow.position.y = -0.01;
      mesh.add(glow);
      this.scene.add(mesh);
      s = { mesh, ctx, tex, lit: new Float32Array(CELLS * CELLS), age: 0, seen: true, next: 0, max: 0 };
      this.screens.set(key, s);
    }
    s.seen = true;
    s.mesh.position.copy(at).setY(at.y + 0.07);
    s.mesh.scale.set(R * 2, 1, R * 2);
    if (s.age < s.next) return;
    s.next = s.age + 1 / 15; // an LCD's refresh, not the game's
    const { ctx, lit } = s;
    const c = CELLS / 2;
    const on = Math.min(1, s.age / 0.7) * (c + 1); // switching on from the centre out
    const row = Math.floor(((s.age * 0.6) % 1) * CELLS);
    for (let i = 0; i < lit.length; i++) lit[i] *= 0.55;
    for (let x = 0; x < CELLS; x++) lit[row * CELLS + x] = 1;
    if (Math.random() < 0.2) lit[Math.floor(Math.random() * lit.length)] = 1;
    // The time left as a gauge of five plain bars stacked in the centre, the top ones going out as it runs down
    // (no digits: two of them side by side could read as an ugly symbol; the vigie 07/12).
    const digits = new Set<number>();
    s.max = Math.max(s.max, left);
    const bars = Math.ceil((5 * Math.max(0, left)) / Math.max(1, s.max));
    for (let b = 0; b < bars; b++) {
      const y = c + 5 - b * 3;
      for (let x = c - 6; x < c + 6; x++) digits.add(y * CELLS + x).add((y + 1) * CELLS + x);
    }
    const flicker = Math.random() < 0.08 ? 0.55 : 1;
    const cell = PX / CELLS;
    ctx.clearRect(0, 0, PX, PX);
    for (let y = 0; y < CELLS; y++)
      for (let x = 0; x < CELLS; x++) {
        const d = Math.hypot(x + 0.5 - c, y + 0.5 - c);
        if (d > c || d > on) continue;
        const i = y * CELLS + x;
        const v = digits.has(i) ? 0.85 : lit[i] * 0.45;
        // the panel's dark green ground, its cells lit in LCD green, a black gap between cells
        // (the user 07/12: « un chouilla chargé (clair) »: fewer cells lit, and dimmer)
        ctx.fillStyle = v > 0.05 ? `rgba(${90 + 80 * v},230,${60 + 50 * v},${(0.25 + 0.5 * v) * flicker})` : `rgba(30,70,24,${0.22 * flicker})`;
        ctx.fillRect(x * cell + 0.6, y * cell + 0.6, cell - 1.2, cell - 1.2);
      }
    s.tex.needsUpdate = true;
  }

  step(dt: number): void {
    for (const [key, s] of this.screens) {
      if (s.seen) {
        s.age += dt;
        s.seen = false;
        continue;
      }
      this.scene.remove(s.mesh);
      (s.mesh.material as MeshBasicMaterial).dispose();
      ((s.mesh.children[0] as Mesh).material as MeshBasicMaterial).dispose();
      s.tex.dispose();
      this.screens.delete(key);
    }
  }
}

/** What a small LCD readout shows (Badges): the weight of a Gravité alourdie, a repair bar, the Patte's leg. */
export type Readout = 'weight' | 'repair' | 'patte';
const BC = 16; // cells a side
const BPX = 128;

/**
 * Small LCD readouts hanging over a Z-touched unit (the user 07/12: « des choses plus en rapport avec l'électronique et
 * le LCD pour les machines »): a square screen of green cells, refreshed at an LCD's pace. Gravité alourdie: chevrons
 * running down, the weight on it; Kit auto-réparateur: a cross and a bar of its health filling segment by segment;
 * Kit Patte ultramécanique: a mechanical leg drawn joint by joint, arrows up and down for the cliffs. put() every
 * frame while it shows; it goes when put() stops.
 */
export class Badges {
  private readonly live = new Map<string, { sprite: Sprite; ctx: CanvasRenderingContext2D; tex: CanvasTexture; age: number; seen: boolean; next: number; kind: Readout; f: number }>();
  constructor(private readonly scene: Scene) {}

  /** f: the repair bar's fill (0..1). Returns how long it has shown (s). */
  put(key: string, kind: Readout, at: Vector3, f = 0): number {
    let b = this.live.get(key);
    if (!b) {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = BPX;
      const tex = new CanvasTexture(canvas);
      tex.magFilter = NearestFilter;
      tex.colorSpace = SRGBColorSpace;
      const sprite = new Sprite(new SpriteMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false }));
      sprite.renderOrder = 3;
      this.scene.add(sprite);
      b = { sprite, ctx: canvas.getContext('2d')!, tex, age: 0, seen: true, next: 0, kind, f };
      this.live.set(key, b);
    }
    b.seen = true;
    b.f = f;
    b.sprite.position.copy(at);
    const on = Math.min(1, b.age / 0.25); // switching on: grows from a line
    b.sprite.scale.set(0.95, 0.95 * on, 1);
    if (b.age >= b.next) {
      b.next = b.age + 1 / 15;
      this.draw(b);
    }
    return b.age;
  }

  private draw(b: { ctx: CanvasRenderingContext2D; tex: CanvasTexture; age: number; kind: Readout; f: number }): void {
    const lit = new Float32Array(BC * BC);
    const set = (x: number, y: number, v = 1) => {
      if (x >= 0 && y >= 0 && x < BC && y < BC) lit[y * BC + x] = Math.max(lit[y * BC + x], v);
    };
    const line = (x0: number, y0: number, x1: number, y1: number, v = 1) => {
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
      for (let i = 0; i <= n; i++) set(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), v);
    };
    const t = b.age;
    if (b.kind === 'weight') {
      // three chevrons sliding down, the lowest brightest, and a floor bar pressed under them
      const ph = (t * 2.2) % 1;
      for (let k = 0; k < 3; k++) {
        const y = Math.round(1 + (k + ph) * 3.6);
        const v = 0.35 + 0.22 * (k + ph);
        line(3, y, 8, y + 4, v);
        line(12, y, 8, y + 4, v);
      }
      line(2, 14, 13, 14, 1);
    } else if (b.kind === 'repair') {
      // a cross, blinking, and a bar of 12 segments, the last one being filled blinking
      const blink = Math.floor(t * 3) % 2 ? 1 : 0.55;
      for (let i = 0; i < 7; i++) set(7, 2 + i, blink), set(8, 2 + i, blink);
      for (let i = 0; i < 7; i++) set(4 + i, 5, blink), set(4 + i, 6, blink);
      const segs = Math.round(b.f * 12);
      for (let s = 0; s < 12; s++) {
        const v = s < segs ? (s === segs - 1 ? blink : 0.95) : 0.12;
        set(2 + s, 12, v), set(2 + s, 13, v);
      }
    } else {
      // the leg drawn hip to foot as it is fitted, joints blinking, arrows up and down for the cliffs
      const d = Math.min(1, t / 0.8);
      const parts: [number, number, number, number][] = [[3, 2, 6, 7], [6, 7, 3, 12], [3, 12, 7, 13]];
      parts.forEach(([x0, y0, x1, y1], i) => {
        const k = Math.max(0, Math.min(1, d * 3 - i));
        if (k > 0) line(x0, y0, Math.round(x0 + (x1 - x0) * k), Math.round(y0 + (y1 - y0) * k));
      });
      const j = Math.floor(t * 4) % 2 ? 1 : 0.4;
      if (d > 0.3) set(6, 7, j), set(7, 7, j);
      if (t > 0.8) {
        const up = Math.floor(t * 1.5) % 2 === 0;
        const ay = up ? 3 : 12;
        const dir = up ? 1 : -1;
        line(12, 2, 12, 13, 0.4);
        line(12, ay, 10, ay + 2 * dir), line(12, ay, 14, ay + 2 * dir);
      }
    }
    const flicker = Math.random() < 0.06 ? 0.6 : 1;
    const cell = BPX / BC;
    const { ctx } = b;
    ctx.clearRect(0, 0, BPX, BPX);
    ctx.fillStyle = `rgba(8,22,6,${0.75 * flicker})`;
    ctx.fillRect(0, 0, BPX, BPX);
    for (let y = 0; y < BC; y++)
      for (let x = 0; x < BC; x++) {
        const v = lit[y * BC + x];
        ctx.fillStyle = v > 0.05 ? `rgba(${110 + 90 * v},255,${70 + 60 * v},${(0.3 + 0.7 * v) * flicker})` : `rgba(40,90,30,${0.3 * flicker})`;
        ctx.fillRect(x * cell + 0.8, y * cell + 0.8, cell - 1.6, cell - 1.6);
      }
    // the screen's bezel
    ctx.strokeStyle = 'rgba(70,82,76,1)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, BPX - 4, BPX - 4);
    b.tex.needsUpdate = true;
  }

  step(dt: number): void {
    for (const [key, b] of this.live) {
      if (b.seen) {
        b.age += dt;
        b.seen = false;
        continue;
      }
      this.scene.remove(b.sprite);
      b.sprite.material.dispose();
      b.tex.dispose();
      this.live.delete(key);
    }
  }
}

/**
 * A Gravité alourdie's field round its socle as an instrument would draw it (no more glows): a ring of LCD-green dashes
 * at its reach turning slowly, and rings of dashes sweeping in from the reach to the socle one after the other, the
 * field pulled in. put() every frame while it lasts.
 */
export class GravityField {
  private readonly dash: BufferGeometry;
  private readonly fields = new Map<string, { group: Group; rings: Mesh[]; age: number; seen: boolean }>();
  constructor(private readonly scene: Scene) {
    // 48 dashes on a unit circle, each a flat quad 0.6 of its arc long
    const pos: number[] = [];
    const N = 48;
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2;
      const a1 = a0 + (Math.PI * 2 * 0.6) / N;
      const [r0, r1] = [0.985, 1];
      const P = (a: number, r: number) => [Math.cos(a) * r, 0, Math.sin(a) * r];
      pos.push(...P(a0, r0), ...P(a0, r1), ...P(a1, r1), ...P(a0, r0), ...P(a1, r1), ...P(a1, r0));
    }
    this.dash = new BufferGeometry();
    this.dash.setAttribute('position', new Float32BufferAttribute(pos, 3));
  }

  put(key: string, at: Vector3, R: number): void {
    let f = this.fields.get(key);
    if (!f) {
      const group = new Group();
      const rings: Mesh[] = [];
      for (let i = 0; i < 4; i++) {
        const m = new Mesh(this.dash, new MeshBasicMaterial({ color: 0x8cff5a, transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
        m.renderOrder = 2;
        group.add(m);
        rings.push(m);
      }
      this.scene.add(group);
      f = { group, rings, age: 0, seen: true };
      this.fields.set(key, f);
    }
    f.seen = true;
    f.group.position.copy(at).setY(at.y + 0.12);
    const on = Math.min(1, f.age / 0.6);
    // the reach: still, turning slowly
    const outer = f.rings[0];
    outer.scale.setScalar(R * on);
    outer.rotation.y = f.age * 0.08;
    (outer.material as MeshBasicMaterial).opacity = 0.55 * on;
    // three sweeping in, a third of a cycle apart
    for (let i = 1; i < 4; i++) {
      const k = (f.age / 2.4 + (i - 1) / 3) % 1;
      const r = Math.max(1.2, R * (1 - k));
      const m = f.rings[i];
      m.scale.set(r, 1, r);
      m.rotation.y = -f.age * 0.3 + i;
      (m.material as MeshBasicMaterial).opacity = on * 0.6 * Math.sin(k * Math.PI);
    }
  }

  step(dt: number): void {
    for (const [key, f] of this.fields) {
      if (f.seen) {
        f.age += dt;
        f.seen = false;
        continue;
      }
      this.scene.remove(f.group);
      for (const m of f.rings) (m.material as MeshBasicMaterial).dispose();
      this.fields.delete(key);
    }
  }
}

/**
 * The Kit Détection's radar over its socle (the user 07/12: « L'icône radar doit être en 3D comme les cercles de
 * sélection et avoir une animation radar/sonar »): a small scope laid flat in the air above it, drawn like the selection
 * circles, thin rings in the Z's LCD green: its rim and cross-hairs, a sweep turning round it, sonar rings running out
 * from its middle. put() every frame while the socle carries the kit.
 */
export class Radars {
  private readonly rim = new TorusGeometry(1, 0.045, 4, 48).rotateX(Math.PI / 2);
  private readonly fine = new TorusGeometry(1, 0.025, 4, 48).rotateX(Math.PI / 2);
  private readonly wedge = new CircleGeometry(1, 16, 0, 0.9).rotateX(-Math.PI / 2);
  private readonly hair = new BoxGeometry(2, 0.01, 0.03);
  private readonly live = new Map<number, { group: Group; sweep: Mesh; sonar: Mesh[]; mats: MeshBasicMaterial[]; age: number; seen: boolean }>();
  constructor(private readonly scene: Scene) {}

  put(id: number, at: Vector3, r: number): void {
    let d = this.live.get(id);
    if (!d) {
      const mat = (o: number) => new MeshBasicMaterial({ color: 0x8cff5a, transparent: true, opacity: o, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
      const mats = [mat(0.95), mat(0.5), mat(0.45), mat(0), mat(0)];
      const group = new Group();
      const sweep = new Mesh(this.wedge, mats[2]);
      const sonar = [new Mesh(this.fine, mats[3]), new Mesh(this.fine, mats[4])];
      const h1 = new Mesh(this.hair, mats[1]);
      const h2 = new Mesh(this.hair, mats[1]);
      h2.rotation.y = Math.PI / 2;
      group.add(new Mesh(this.rim, mats[0]), h1, h2, sweep, ...sonar);
      for (const c of group.children) c.renderOrder = 3;
      this.scene.add(group);
      d = { group, sweep, sonar, mats, age: 0, seen: true };
      this.live.set(id, d);
    }
    d.seen = true;
    d.group.position.copy(at);
    d.group.scale.setScalar(r * Math.min(1, d.age / 0.3));
    d.sweep.rotation.y = -d.age * 3;
    d.sonar.forEach((m, i) => {
      const k = (d!.age / 1.4 + i / 2) % 1;
      m.scale.setScalar(0.08 + k * 0.92);
      d!.mats[3 + i].opacity = 0.9 * (1 - k);
    });
  }

  step(dt: number): void {
    for (const [id, d] of this.live) {
      if (d.seen) {
        d.age += dt;
        d.seen = false;
        continue;
      }
      this.scene.remove(d.group);
      for (const m of d.mats) m.dispose();
      this.live.delete(id);
    }
  }
}
