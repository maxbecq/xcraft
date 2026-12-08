import { AdditiveBlending, BufferGeometry, CanvasTexture, Color, CylinderGeometry, ShaderMaterial, DoubleSide, EdgesGeometry, Float32BufferAttribute, Group, IcosahedronGeometry, LineBasicMaterial, LineSegments, type Material, Mesh, MeshBasicMaterial, PlaneGeometry, type Scene, Vector3, BoxGeometry, InstancedMesh, Matrix4, Quaternion, TorusGeometry, type Camera } from 'three';

/**
 * What a hologram draws (the user 07/12: « des choses plus science-fiction » for the Isdaris, no dot rings, no balls of
 * light). hexdisc: a disc of hexagonal grid on the ground; scan: that disc climbing a body; dome / sphere: a geodesic
 * shell in thin lines; halo: two rings of dashes turning round a head; reticle: target brackets closing and locking;
 * bands: thin rings sliding up a body out of phase; phase: a faint hexagonal grid under a thin hexagon turning (the
 * Porte de déphasage's own mark, the user 07/12).
 */
export type HoloKind = 'hexdisc' | 'scan' | 'dome' | 'sphere' | 'halo' | 'reticle' | 'bands' | 'phase' | 'mark' | 'veil';

/** A transmission bug's slide (GLSL, after begin_vertex; uniforms holoShift, holoSeed): bands of the shape, by height
 * in the world, shifted sideways each by its own amount. Shared by the phased Béhémoth (views.ts setPhaseHolo) and the
 * Manteau's dome. */
export const HOLO_SLIDE = `  {
    // A bug: bands of the body slid sideways, each by its own amount (world bands, the shift in world units).
    float hy = (modelMatrix * vec4(transformed, 1.0)).y;
    float band = floor(hy * 4.0 + holoSeed * 7.0);
    float on = step(0.45, fract(sin(band * 12.9898 + holoSeed * 78.233) * 43758.5453));
    float by = fract(sin(band * 39.346 + holoSeed) * 11.135) - 0.5;
    transformed.x += holoShift * on * by * 2.0 / max(length(modelMatrix[0].xyz), 1e-4);
  }`;

/** A hexagonal grid drawn white on a transparent disc, fading out toward its edge, no rim drawn (the user 07/12 on the
 * Observatoire: « Enlève le cercle »), tinted by the material. */
function hexTexture(): CanvasTexture {
  const P = 512;
  const c = document.createElement('canvas');
  c.width = c.height = P;
  const g = c.getContext('2d')!;
  const s = 18; // a hexagon's side (px)
  const w = Math.sqrt(3) * s;
  g.lineWidth = 2;
  for (let row = -1; row * s * 1.5 < P + s; row++)
    for (let col = -1; col * w < P + w; col++) {
      const cx = col * w + (row % 2 ? w / 2 : 0);
      const cy = row * s * 1.5;
      const d = Math.hypot(cx - P / 2, cy - P / 2) / (P / 2);
      if (d > 1) continue;
      g.strokeStyle = `rgba(255,255,255,${(1 - d * d) * (0.55 + 0.45 * ((row * 7 + col * 3) % 5 === 0 ? 1 : 0))})`;
      g.beginPath();
      for (let k = 0; k <= 6; k++) {
        const a = Math.PI / 6 + (k * Math.PI) / 3;
        const [x, y] = [cx + Math.cos(a) * (s - 2), cy + Math.sin(a) * (s - 2)];
        if (k) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.stroke();
    }
  return new CanvasTexture(c);
}

/** Dashes round a unit circle in the XZ plane: n flat quads, each `fill` of its arc, `w` wide. */
function dashRing(n: number, fill: number, w: number): BufferGeometry {
  const pos: number[] = [];
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = a0 + (Math.PI * 2 * fill) / n;
    const P = (a: number, r: number) => [Math.cos(a) * r, 0, Math.sin(a) * r];
    pos.push(...P(a0, 1 - w), ...P(a0, 1), ...P(a1, 1), ...P(a0, 1 - w), ...P(a1, 1), ...P(a1, 1 - w));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  return g;
}

/** A geodesic shell's edges; `half`: only its upper half (a dome). */
function geodesic(half: boolean): BufferGeometry {
  const e = new EdgesGeometry(new IcosahedronGeometry(1, 2));
  const src = e.getAttribute('position');
  const pos: number[] = [];
  for (let i = 0; i < src.count; i += 2) {
    if (half && (src.getY(i) < -0.02 || src.getY(i + 1) < -0.02)) continue;
    pos.push(src.getX(i), src.getY(i), src.getZ(i), src.getX(i + 1), src.getY(i + 1), src.getZ(i + 1));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  return g;
}

/** Soft ribbons of light along a shell's edges (lying in its surface, `w` wide, u across 0..1), for a blurred thread. */
function ribbons(src: BufferGeometry, w: number): BufferGeometry {
  const p = src.getAttribute('position');
  const pos: number[] = [];
  const uv: number[] = [];
  const a = new Vector3();
  const b = new Vector3();
  const n = new Vector3();
  const side = new Vector3();
  for (let i = 0; i < p.count; i += 2) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1);
    n.addVectors(a, b).normalize();
    side.subVectors(b, a).cross(n).normalize().multiplyScalar(w);
    const q = [a.clone().sub(side), a.clone().add(side), b.clone().add(side), b.clone().sub(side)];
    for (const k of [0, 1, 2, 0, 2, 3]) pos.push(q[k].x, q[k].y, q[k].z), uv.push(k === 0 || k === 3 ? 0 : 1, 0);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  return g;
}

/** Across a ribbon: a soft core and a wide halo fading to nothing at its sides. */
function haloTexture(): CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 1;
  const g = c.getContext('2d')!;
  const d = g.createImageData(64, 1);
  for (let x = 0; x < 64; x++) {
    const u = Math.abs(x / 63 - 0.5) * 2;
    // a fine, defined core (the user 07/12: « rendre les arêtes un peu plus précises, même si le halo est bien ») in its halo
    const v = Math.min(1, 0.75 * Math.exp(-u * u * 90) + 0.22 * Math.exp(-u * u * 7) + 0.18 * Math.exp(-u * u * 2) * (1 - u));
    d.data.set([255, 255, 255, Math.round(v * 255)], x * 4);
  }
  g.putImageData(d, 0, 0);
  return new CanvasTexture(c);
}

type VeilU = { time: { value: number }; holoShift: { value: number }; holoSeed: { value: number } };

/**
 * The Manteau's threads (the user 07/12: « faire vivre le dôme avec des variations de lumière le long des arêtes, des
 * effets d'interférence comme sur l'effet déphasage »): pulses of light running up and round along them, and while a
 * bug plays, the Béhémoth's slide (HOLO_SLIDE), gentler.
 */
function veilMaterial(color: number, map: CanvasTexture, u: VeilU): MeshBasicMaterial {
  const m = new MeshBasicMaterial({ color, map, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = 'uniform float holoShift;\nuniform float holoSeed;\nvarying vec3 vVeil;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
  vVeil = position;
${HOLO_SLIDE}`,
    );
    shader.fragmentShader = 'uniform float time;\nvarying vec3 vVeil;\n' + shader.fragmentShader.replace(
      '#include <map_fragment>',
      `#include <map_fragment>
  {
    // two trains of pulses climbing the threads at their own paces, round the dome the other way
    float a = atan(vVeil.z, vVeil.x);
    float p1 = pow(0.5 + 0.5 * sin(vVeil.y * 9.0 - time * 1.8 + a * 3.0), 6.0);
    float p2 = pow(0.5 + 0.5 * sin(vVeil.y * 5.0 - time * 1.1 - a * 5.0 + 1.7), 8.0);
    diffuseColor.rgb *= 0.45 + 1.3 * p1 + 0.9 * p2;
  }`,
    );
  };
  m.customProgramCacheKey = () => 'veil';
  return m;
}

type Holo = { obj: Group; kind: HoloKind; age: number; life: number; seen: boolean; at: Vector3; r: number; h: number };

export class Holos {
  private readonly hex = hexTexture();
  /** A hexagon's outline, radius 1, in the XZ plane. */
  /** A square's outline, a band of 0.22, lying flat: Ciblage's mark over a head, turning (a diamond from the camera). */
  private readonly diamond = dashRing(4, 1, 0.32);
  /** Its halo: the same square, wider and faint (the user 07/12: « Carré de cible plus visible »). */
  private readonly diamondHalo = dashRing(4, 1, 0.75);
  private readonly hexagon = new BufferGeometry().setAttribute('position', new Float32BufferAttribute(Array.from({ length: 6 }, (_, k) => [k, k + 1]).flatMap(([a, b]) => [a, b].flatMap((i) => [Math.cos((i * Math.PI) / 3), 0, Math.sin((i * Math.PI) / 3)])), 3));
  private readonly plane = new PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  private readonly dome = geodesic(true);
  /** The Manteau's dome, its threads soft and haloed (the user 07/12: « plus de halo et … moins définis »). */
  private readonly veil = ribbons(geodesic(true), 0.1);
  private readonly glow = haloTexture();
  private readonly ball = geodesic(false);
  // solid, never dotted (the user: no dot rings)
  private readonly dashes = dashRing(96, 1, 0.05);
  private readonly fine = dashRing(96, 1, 0.03);
  private readonly bracket: BufferGeometry;
  private readonly live = new Map<string, Holo>();
  private n = 0;
  constructor(private readonly scene: Scene) {
    // four corner brackets of a target square (side 2), in the XZ plane
    const pos: number[] = [];
    for (const [sx, sz] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) pos.push(sx, 0, sz, sx * 0.55, 0, sz, sx, 0, sz, sx, 0, sz * 0.55);
    this.bracket = new BufferGeometry();
    this.bracket.setAttribute('position', new Float32BufferAttribute(pos, 3));
  }

  /** Shows while put() is called each frame. r: its radius; h: a body's height (scan, bands) or a dome's. */
  put(key: string, kind: HoloKind, at: Vector3, r: number, h: number, color: number): void {
    const o = this.live.get(key) ?? this.make(key, kind, color, Infinity);
    o.seen = true;
    o.at.copy(at);
    o.r = r;
    o.h = h;
  }

  /** Shows once for `life` seconds. */
  flash(kind: HoloKind, at: Vector3, r: number, h: number, color: number, life: number): void {
    const o = this.make(`~${this.n++}`, kind, color, life);
    o.at.copy(at);
    o.r = r;
    o.h = h;
  }

  private make(key: string, kind: HoloKind, color: number, life: number): Holo {
    const mat = () => new MeshBasicMaterial({ color, map: null, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
    const lines = () => new LineBasicMaterial({ color, transparent: true, depthWrite: false, blending: AdditiveBlending });
    const obj = new Group();
    const hexMat = () => new MeshBasicMaterial({ color, map: this.hex, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
    if (kind === 'hexdisc' || kind === 'scan') obj.add(new Mesh(this.plane, hexMat()));
    // (no edge ring of its own: the grid's fine rim is enough, the user 07/12: « deux cercles de bord … enlever le plus visible »)
    if (kind === 'mark') obj.add(new Mesh(this.diamond, mat()), new Mesh(this.diamondHalo, mat()));
    if (kind === 'phase') obj.add(new Mesh(this.plane, new MeshBasicMaterial({ color, map: this.hex, transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide })), new LineSegments(this.hexagon, lines()));
    if (kind === 'dome') obj.add(new LineSegments(this.dome, lines()), new Mesh(this.fine, mat()));
    if (kind === 'veil') {
      // the dome and its ring on the ground (no ghost copy split off any more: « Enlever la copie rose », the user 07/12)
      const us: VeilU[] = [{ time: { value: 0 }, holoShift: { value: 0 }, holoSeed: { value: 0 } }];
      obj.add(new Mesh(this.veil, veilMaterial(color, this.glow, us[0])), new Mesh(this.fine, mat()));
      obj.userData.veil = { us, next: 1 + Math.random() * 2, left: 0 };
    }
    if (kind === 'sphere') obj.add(new LineSegments(this.ball, lines()));
    if (kind === 'halo') obj.add(new Mesh(this.dashes, mat()), new Mesh(this.fine, mat()));
    if (kind === 'reticle') obj.add(new LineSegments(this.bracket, lines()), new Mesh(this.dashes, mat()));
    if (kind === 'bands') for (let i = 0; i < 3; i++) obj.add(new Mesh(this.fine, mat()));
    for (const c of obj.children) c.renderOrder = 3;
    this.scene.add(obj);
    const o: Holo = { obj, kind, age: 0, life, seen: true, at: new Vector3(), r: 1, h: 1 };
    this.live.set(key, o);
    return o;
  }

  private draw(o: Holo): void {
    const { obj, age, r, h } = o;
    const kids = obj.children as (Mesh | LineSegments)[];
    const op = (i: number, v: number) => ((kids[i].material as Material & { opacity: number }).opacity = Math.max(0, v));
    // switching on and off: quick in, quick out, a flicker now and then
    const fin = Number.isFinite(o.life) ? Math.min(1, (o.life - age) / 0.35) : 1;
    const on = Math.min(1, age / 0.3) * fin * (Math.random() < 0.04 ? 0.5 : 1);
    obj.position.copy(o.at);
    obj.rotation.set(0, 0, 0);
    obj.scale.set(1, 1, 1);
    for (const k of kids) k.position.set(0, 0, 0), k.rotation.set(0, 0, 0), k.scale.set(1, 1, 1);
    switch (o.kind) {
      case 'hexdisc': {
        const grow = Math.min(1, age / 0.6);
        kids[0].scale.setScalar(r * grow);
        kids[0].rotation.y = age * 0.05;
        obj.position.y += 0.08;
        op(0, 0.55 * on);
        break;
      }
      case 'mark': {
        obj.position.y += h + 0.04 * Math.sin(age * 2.5);
        kids[0].scale.setScalar(r);
        kids[0].rotation.y = age * 1.6;
        kids[1].scale.setScalar(r * 1.3);
        kids[1].rotation.y = age * 1.6;
        op(0, 1 * on), op(1, 0.3 * on);
        break;
      }
      case 'phase': {
        const grow = Math.min(1, age / 0.5);
        kids[0].scale.setScalar(r * grow);
        kids[1].scale.setScalar(r * (0.6 + 0.4 * grow));
        kids[1].rotation.y = age * 0.4;
        obj.position.y += 0.06;
        op(0, 0.25 * on), op(1, 0.45 * on);
        break;
      }
      case 'scan': {
        // the disc climbs the body foot to head, twice over its life
        const k = (age / (Number.isFinite(o.life) ? o.life / 2 : 1)) % 1;
        kids[0].scale.setScalar(r);
        kids[0].position.y = k * h;
        op(0, 0.8 * on * Math.sin(Math.PI * Math.min(1, k * 1.2)));
        break;
      }
      case 'dome':
      case 'sphere': {
        obj.scale.set(r * Math.min(1, age / 0.4 + 0.3), o.kind === 'dome' ? h : r, r * Math.min(1, age / 0.4 + 0.3));
        if (o.kind === 'sphere') obj.position.y += h * 0.5;
        kids[0].rotation.y = age * 0.25;
        op(0, (o.kind === 'dome' ? 0.45 : 0.75) * on);
        if (kids[1]) {
          // a band of light running up the dome
          kids[1].scale.setScalar(1.0);
          const k = (age * 0.4) % 1;
          kids[1].position.y = Math.sin(k * Math.PI * 0.5);
          kids[1].scale.set(Math.cos(k * Math.PI * 0.5), 1, Math.cos(k * Math.PI * 0.5));
          op(1, 0.7 * on * (1 - k));
        }
        break;
      }
      case 'veil': {
        // the Manteau's dome while it lasts: let down over 0.6 s, its threads turning slowly, breathing a little
        const k = Math.min(1, age / 0.6);
        obj.scale.set(r * (0.3 + 0.7 * k), h * k, r * (0.3 + 0.7 * k));
        kids[0].rotation.y = age * 0.08;
        // now and then a bug of transmission, as on the phased Béhémoth but its own, gentler (the user 07/12: « atténuer
        // l'effet de glitch (décalage moins marqué) »): bands slide a little, the whole flickers; no colour cast
        const v = obj.userData.veil as { us: VeilU[]; next: number; left: number };
        const dt = age - (obj.userData.was ?? age);
        obj.userData.was = age;
        v.next -= dt;
        if (v.next <= 0 && v.left <= 0) {
          v.left = 0.1 + Math.random() * 0.2;
          v.next = 1.2 + Math.random() * 2.8;
          for (const x of v.us) x.holoSeed.value = Math.random() * 10;
        }
        const bug = v.left > 0;
        if (bug) v.left -= dt;
        v.us.forEach((x, i) => {
          x.time.value = age;
          x.holoShift.value = bug ? (0.06 + 0.08 * Math.random()) * (i ? -1 : 1) : 0;
        });
        const flick = bug && Math.random() < 0.3 ? 0.6 : 1;
        op(0, 0.4 * on * flick * (0.85 + 0.15 * Math.sin(age * 1.7)));
        op(1, 0.2 * on);
        break;
      }
      case 'halo': {
        obj.position.y += h;
        kids[0].scale.setScalar(r);
        kids[0].rotation.set(0.35, age * 2.2, 0);
        kids[1].scale.setScalar(r * 0.75);
        kids[1].rotation.set(-0.3, -age * 3.1, 0.2);
        op(0, 0.95 * on), op(1, 0.8 * on);
        break;
      }
      case 'reticle': {
        // brackets close from twice its size and lock, then blink
        const k = Math.min(1, age / 0.45);
        const s = r * (2.2 - 1.2 * k * k);
        obj.position.y += 0.08;
        kids[0].scale.setScalar(s);
        kids[0].rotation.y = (1 - k) * 0.8;
        kids[1].scale.setScalar(r * 0.75);
        kids[1].rotation.y = age * 1.5;
        const lock = k < 1 ? 0.9 : Math.floor(age * 6) % 2 ? 1 : 0.45;
        op(0, lock * on), op(1, (k < 1 ? 0.3 : 0.8) * on);
        break;
      }
      case 'bands': {
        for (let i = 0; i < 3; i++) {
          const k = (age * 0.7 + i / 3) % 1;
          kids[i].scale.setScalar(r);
          kids[i].position.y = k * h;
          op(i, 0.85 * on * Math.sin(Math.PI * k));
        }
        break;
      }
    }
  }

  step(dt: number): void {
    for (const [key, o] of this.live) {
      const done = Number.isFinite(o.life) ? o.age >= o.life : !o.seen;
      if (done) {
        this.scene.remove(o.obj);
        for (const c of o.obj.children as (Mesh | LineSegments)[]) (c.material as Material).dispose();
        this.live.delete(key);
        continue;
      }
      this.draw(o);
      o.age += dt;
      o.seen = false;
    }
  }
}

/**
 * Enfouissement, for its owner only (the user 07/12, « repère piste B »): a fine outline round the mound in the
 * player's colour, pulsing slowly. An enemy sees the mound alone.
 */
export class Burrows {
  /** Segments round the outline; each of its points laid on the ground under it. */
  private static readonly N = 96;
  private readonly live = new Map<number, { mesh: Mesh; seen: boolean }>();
  /** `ground(x, z)`: the terrain's height there (world units). */
  constructor(
    private readonly scene: Scene,
    private readonly ground: (x: number, z: number) => number,
  ) {}

  /** `at`: the mound's foot; `r`: the outline's radius (world units). */
  put(id: number, at: Vector3, r: number, color: number, t: number): void {
    let o = this.live.get(id);
    if (!o) {
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(new Float32Array((Burrows.N + 1) * 2 * 3), 3));
      const index: number[] = [];
      for (let i = 0; i < Burrows.N; i++) index.push(2 * i, 2 * i + 1, 2 * i + 3, 2 * i, 2 * i + 3, 2 * i + 2);
      g.setIndex(index);
      const mat = new MeshBasicMaterial({ color, transparent: true, depthWrite: false, depthTest: false, toneMapped: false, side: DoubleSide });
      o = { mesh: new Mesh(g, mat), seen: true };
      o.mesh.renderOrder = 10; // over the mound's dust
      o.mesh.frustumCulled = false;
      this.scene.add(o.mesh);
      this.live.set(id, o);
    }
    o.seen = true;
    // It follows the ground and its relief (the user 07/12: « il faut que le repère suive le sol et son relief »): each
    // point at the terrain's height under it, a hair above it.
    o.mesh.position.copy(at);
    const pos = o.mesh.geometry.getAttribute('position') as Float32BufferAttribute;
    const R = r * 0.8;
    for (let i = 0; i <= Burrows.N; i++) {
      const a = (i / Burrows.N) * Math.PI * 2;
      for (const [k, rr] of [[0, R * 0.94], [1, R]] as const) {
        const x = Math.cos(a) * rr;
        const z = Math.sin(a) * rr;
        pos.setXYZ(2 * i + k, x, this.ground(at.x + x, at.z + z) - at.y + 0.04, z);
      }
    }
    pos.needsUpdate = true;
    const m = o.mesh.material as MeshBasicMaterial;
    m.color.setHex(color);
    m.opacity = 0.55 + 0.2 * Math.sin(t * 1.6);
  }

  step(): void {
    for (const [id, o] of this.live) {
      if (o.seen) { o.seen = false; continue; }
      o.mesh.removeFromParent();
      (o.mesh.material as Material).dispose();
      o.mesh.geometry.dispose();
      this.live.delete(id);
    }
  }
}

/** A wall of light lit by drifting smoke (first the Silence des ions', the user 07/12: « un cylindre … laser traversant de
 * la fumée »; now the Bouclier de plasma's round each building it covers): a straight wall standing on a circle, lit
 * only where smoke drifts through it — slow curling volutes, uneven, a sharp line at the ground fading out upward. */
export class SmokeWalls {
  private readonly geo = new CylinderGeometry(1, 1, 1, 120, 1, true).translate(0, 0.5, 0);
  private readonly live = new Map<string, { mesh: Mesh; mat: ShaderMaterial; age: number; seen: boolean }>();
  constructor(private readonly scene: Scene) {}

  /** Shows while called each frame: the zone's centre on the ground, its radius and the wall's height. */
  put(key: string, at: Vector3, r: number, h: number, color: number): void {
    let o = this.live.get(key);
    if (!o) {
      const mat = new ShaderMaterial({
        uniforms: { time: { value: 0 }, color: { value: new Color(color) }, on: { value: 0 }, around: { value: r } },
        vertexShader: `varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: `uniform float time; uniform vec3 color; uniform float on; uniform float around; varying vec2 vUv;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int k = 0; k < 5; k++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; } return v; }
void main() {
  // around the wall in world-ish units (its circumference), so the volutes keep their size whatever the zone
  float c = floor(around * 6.2832 / 1.6 + 0.5);
  vec2 p = vec2(vUv.x * c, vUv.y * 1.4);
  // smoke drifting up and sideways, curled by a second, slower noise
  vec2 warp = vec2(fbm(p * 0.8 + vec2(time * 0.05, -time * 0.08)), fbm(p * 0.8 + vec2(5.2, 1.3) - time * 0.06));
  float d = fbm(p * 1.3 + warp * 1.8 + vec2(time * 0.04, -time * 0.12));
  d = smoothstep(0.38, 0.75, d);
  float fade = pow(1.0 - vUv.y, 1.6);
  float base = smoothstep(0.035, 0.0, vUv.y);
  float a = (d * 0.75 * fade + base * 0.9) * on;
  gl_FragColor = vec4(color * a, 1.0);
}`,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
      });
      const mesh = new Mesh(this.geo, mat);
      mesh.renderOrder = 3;
      this.scene.add(mesh);
      o = { mesh, mat, age: 0, seen: true };
      this.live.set(key, o);
    }
    o.seen = true;
    o.mesh.position.copy(at);
    o.mesh.scale.set(r, h, r);
    o.mat.uniforms.around.value = r;
  }

  step(dt: number): void {
    for (const [k, o] of this.live) {
      if (!o.seen) {
        this.scene.remove(o.mesh);
        o.mat.dispose();
        this.live.delete(k);
        continue;
      }
      o.seen = false;
      o.age += dt;
      o.mat.uniforms.time.value = o.age;
      // up from the ground over 0.8 s
      o.mat.uniforms.on.value = Math.min(1, o.age / 0.8);
      o.mesh.scale.y *= Math.min(1, 0.2 + o.age / 0.8);
    }
  }
}

type Bar = { from: Vector3; to: Vector3; at: number };
type Scaffold = { mesh: InstancedMesh; bars: Bar[]; age: number; seen: boolean; spark: number; sparkLeft: number };

/**
 * Silence des ions (the user 07/12: « comme un champ magnétique qui gèle la zone. Comme un échafaudage carré cyan qui
 * s'établit sur la zone et gèle tous les sorts »): a scaffold of thin cyan bars on a square lattice over the zone, put up
 * bar by bar from the middle out in under a second, then standing still while the zone lasts; a faint shiver of light
 * running along its bars, now and then a bar flaring as a charge runs down it. (then « beaucoup plus discret »: a wider
 * mesh, no middle rail, bars half as thick and dim.)
 */
export class Scaffolds {
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly live = new Map<string, Scaffold>();
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly v = new Vector3();
  private readonly c = new Color();
  constructor(private readonly scene: Scene) {}

  /** Shows while called each frame: the zone's centre on the ground, its radius, the scaffold's height. */
  put(key: string, at: Vector3, r: number, h: number): void {
    let o = this.live.get(key);
    if (!o) {
      const bars: Bar[] = [];
      const step = 2.2;
      const n = Math.floor(r / step);
      const inside = (i: number, j: number) => Math.hypot(i * step, j * step) <= r - 0.2;
      const levels = [0.04, h];
      for (let i = -n; i <= n; i++)
        for (let j = -n; j <= n; j++) {
          if (!inside(i, j)) continue;
          const d = Math.hypot(i, j) * step / r;
          const p = (y: number, di = 0, dj = 0) => new Vector3((i + di) * step, y, (j + dj) * step);
          // the post, then the rails to its neighbours east and south at each level, from the middle outward
          bars.push({ from: p(0), to: p(h), at: d * 0.55 + Math.random() * 0.12 });
          for (const [k, y] of levels.entries()) {
            if (inside(i + 1, j)) bars.push({ from: p(y), to: p(y, 1, 0), at: d * 0.55 + 0.08 + k * 0.06 + Math.random() * 0.1 });
            if (inside(i, j + 1)) bars.push({ from: p(y), to: p(y, 0, 1), at: d * 0.55 + 0.08 + k * 0.06 + Math.random() * 0.1 });
          }
        }
      const mat = new MeshBasicMaterial({ color: 0xffffff, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false });
      const mesh = new InstancedMesh(this.box, mat, bars.length);
      mesh.renderOrder = 3;
      mesh.frustumCulled = false;
      mesh.userData.noPick = true;
      this.scene.add(mesh);
      o = { mesh, bars, age: 0, seen: true, spark: -1, sparkLeft: 0 };
      this.live.set(key, o);
    }
    o.seen = true;
    o.mesh.position.copy(at);
  }

  /** How long a scaffold has stood (s), 0 if none: its bars reach a point `d` of its radius out at d * 0.55 s. */
  age(key: string): number {
    return this.live.get(key)?.age ?? 0;
  }

  step(dt: number): void {
    for (const [k, o] of this.live) {
      if (!o.seen) {
        this.scene.remove(o.mesh);
        (o.mesh.material as Material).dispose();
        o.mesh.dispose();
        this.live.delete(k);
        continue;
      }
      o.seen = false;
      o.age += dt;
      // now and then a charge runs down one bar
      o.sparkLeft -= dt;
      if (o.sparkLeft <= -0.6 - Math.random() * 1.5) (o.spark = Math.floor(Math.random() * o.bars.length)), (o.sparkLeft = 0.14);
      o.bars.forEach((b, i) => {
        const grow = Math.max(0, Math.min(1, (o.age - b.at) / 0.12));
        const len = b.from.distanceTo(b.to);
        // the bar grows from its start toward its end, as it is put up
        this.v.subVectors(b.to, b.from).normalize();
        this.q.setFromUnitVectors(UP, this.v);
        const mid = this.v.multiplyScalar(len * grow * 0.5).add(b.from);
        this.m.compose(mid, this.q, SIZE.set(0.022, Math.max(1e-4, len * grow), 0.022));
        o.mesh.setMatrixAt(i, this.m);
        // a faint shiver of light along the lattice, never agitated; a flare on the bar a charge runs down
        const shiver = 0.16 + 0.05 * Math.sin(o.age * 2.3 + (b.from.x + b.to.z) * 1.7) + 0.03 * Math.sin(o.age * 7.1 + i);
        const flare = i === o.spark && o.sparkLeft > 0 ? 0.6 : 0;
        const fresh = grow < 1 ? 1 + (1 - grow) * 0.8 : 1;
        this.c.setHex(0x3ae6ff).multiplyScalar((shiver + flare) * fresh * Math.min(1, grow * 3));
        o.mesh.setColorAt(i, this.c);
      });
      o.mesh.instanceMatrix.needsUpdate = true;
      if (o.mesh.instanceColor) o.mesh.instanceColor.needsUpdate = true;
    }
  }
}
const UP = new Vector3(0, 1, 0);
const SIZE = new Vector3();

/**
 * Silence des ions, who it holds (the user 07/12: « je retiens l'idée du cadenas sur chaque unité concernée »): a small
 * cyan padlock over each unit or building with a spell of its own standing in the zone, for as long as it stands there,
 * turned to the camera so its shape reads; it closes with a snap as it comes and fades as it goes.
 */
export class Locks {
  private readonly body = new BoxGeometry(0.34, 0.27, 0.06);
  private readonly hole = new BoxGeometry(0.05, 0.1, 0.065);
  private readonly shackle = new TorusGeometry(0.11, 0.032, 8, 20, Math.PI);
  private readonly live = new Map<number, { g: Group; mats: MeshBasicMaterial[]; age: number; seen: boolean; out: number }>();
  constructor(private readonly scene: Scene) {}

  /** Shows while called each frame: the one held, and the point over its head. */
  put(id: number, at: Vector3): void {
    let o = this.live.get(id);
    if (!o) {
      const mat = (c: number, a: number) => new MeshBasicMaterial({ color: c, transparent: true, opacity: a, depthWrite: false, depthTest: false, toneMapped: false });
      const mats = [mat(0x3ae6ff, 0.9), mat(0x8af0ff, 0.95), mat(0x06343e, 0.95)];
      const g = new Group();
      const body = new Mesh(this.body, mats[0]);
      const shackle = new Mesh(this.shackle, mats[1]);
      shackle.position.y = 0.135;
      shackle.name = 'shackle';
      const hole = new Mesh(this.hole, mats[2]);
      hole.position.set(0, -0.02, 0.01);
      body.renderOrder = shackle.renderOrder = 5;
      hole.renderOrder = 6;
      g.add(body, shackle, hole);
      g.userData.noPick = true;
      this.scene.add(g);
      o = { g, mats, age: 0, seen: true, out: 0 };
      this.live.set(id, o);
    }
    o.seen = true;
    o.out = 0;
    o.g.position.copy(at);
  }

  step(dt: number, eye: Camera | null): void {
    for (const [k, o] of this.live) {
      if (!o.seen) o.out += dt;
      o.seen = false;
      if (o.out > 0.3) {
        this.scene.remove(o.g);
        for (const m of o.mats) m.dispose();
        this.live.delete(k);
        continue;
      }
      o.age += dt;
      // it drops in open, its shackle snapping shut at 0.2 s; then it turns slowly and bobs a hair
      const k2 = Math.min(1, o.age / 0.2);
      o.g.getObjectByName('shackle')!.position.y = 0.135 + 0.08 * (1 - k2);
      o.g.position.y += 0.15 * (1 - k2) + 0.02 * Math.sin(o.age * 2.2);
      if (eye) o.g.quaternion.copy(eye.quaternion);
      const fade = Math.min(1, o.age / 0.15) * (1 - o.out / 0.3);
      o.mats[0].opacity = 0.9 * fade;
      o.mats[1].opacity = 0.95 * fade;
      o.mats[2].opacity = 0.95 * fade;
    }
  }
}
