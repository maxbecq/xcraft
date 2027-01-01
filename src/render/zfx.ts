import { AdditiveBlending, BoxGeometry, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry, DoubleSide, EdgesGeometry, Euler, Float32BufferAttribute, Group, IcosahedronGeometry, InstancedMesh, LineBasicMaterial, MathUtils, Matrix4, NearestFilter, PlaneGeometry, LineSegments, Mesh, MeshBasicMaterial, MeshStandardMaterial, type Object3D, Quaternion, RepeatWrapping, type Scene, SRGBColorSpace, TorusGeometry, Vector3 } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { canvas2d } from './canvas';
import { KeptTexture } from './kept';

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

/** How far over its ground the claw's shoulder is drawn (tools/blender/z_patte.py FOOT). */
const CLAW_FOOT = 0.4;
/** The claw's rams: the joint whose bending slides each. */
const CLAW_RAMS = ['clawElbow', 'clawWrist'] as const;

/**
 * The Kit Patte ultramécanique fitted (the user 07/12: « pas une icône, mais un vrai ajout, comme une grande patte
 * greffée à côté de l'arme, comme une sorte de bras agrippeur »): an arm built as the walkers' legs (`kit`, a copy of
 * tools/blender/z_patte.py's model; the user 26/12: « il faut la détailler et la texturer mieux, en s'inspirant du design
 * des pattes existantes »), its shoulder at the group's origin, laid on the socle's model (render/units.ts). The model
 * holds one finger, set here three times round the wrist, and its rams' rods beside it, hung here on their pins. Its
 * pose: poseClaw.
 */
export function clawArm(size: number, kit: Object3D): Group {
  const g = new Group();
  g.name = 'clawArm';
  g.add(kit);
  kit.position.y = -CLAW_FOOT;
  const at = (name: string) => kit.getObjectByName(name)!;
  const wrist = at('clawWrist'), finger = at('clawFinger');
  finger.removeFromParent();
  const fingers = [0, 1, 2].map((i) => {
    const turn = new Group();
    turn.position.y = finger.position.y;
    turn.rotation.y = (i * Math.PI * 2) / 3;
    const f = i ? finger.clone() : finger;
    f.position.y = 0;
    turn.add(f);
    wrist.add(turn);
    return f;
  });
  const rams = CLAW_RAMS.map((joint, k) => {
    const rod = at(`clawRod${k}`), pin = at(`clawPin${k}`);
    pin.add(rod);
    rod.position.set(0, 0, 0);
    return { joint: at(joint), ram: at(`clawRam${k}`), pin, rod };
  });
  g.userData.claw = { kit, shoulder: at('clawShoulder'), elbow: at('clawElbow'), wrist, fingers, rams };
  g.traverse((o) => (o.userData.noPick = true));
  g.scale.setScalar(size);
  return g;
}

/** Scratch for its rams, which lie along +y. */
const [RAM_WAY, RAM_UP, RAM_Q] = [new Vector3(), new Vector3(0, 1, 0), new Quaternion()];

/**
 * The claw's pose: folded along the flank at rest (`reach` 0), its fingers half shut and stirring now and then; reaching
 * forward and down to grip a cliff's edge as the socle climbs (`reach` 1), its fingers shut on it. Its rams follow.
 */
export function poseClaw(g: Object3D, t: number, reach: number): void {
  const { kit, shoulder, elbow, wrist, fingers, rams } = g.userData.claw as {
    kit: Object3D; shoulder: Object3D; elbow: Object3D; wrist: Object3D; fingers: Object3D[]; rams: Record<'joint' | 'ram' | 'pin' | 'rod', Object3D>[];
  };
  const k = MathUtils.smoothstep(reach, 0, 1);
  // turned outwards on its round base, its wrist up at rest: straight ahead, its fingers went into the hull at rest and
  // into the hull and the legs as it reached out (634, measured on the three socles)
  kit.rotation.y = MathUtils.lerp(-0.6, -0.9, k);
  // leaning out from the shoulder, further as the arm swings over: upright, its elbow went through the radar's dish,
  // which turns all the way round, and at rest a finger through the Octopode's rockets
  shoulder.rotation.order = 'ZXY';
  shoulder.rotation.z = MathUtils.lerp(0.38, 0.2, k) + 0.65 * Math.sin(Math.PI * k);
  // folded: the upper arm back and up, the forearm folded forward over it; reaching: ahead and down, its claw kept
  // close in front of the body so it grips the edge and does not plunge into the cliff (the user 07/12)
  shoulder.rotation.x = MathUtils.lerp(-0.93, 0.9, k) + 0.04 * Math.sin(t * 1.3);
  elbow.rotation.x = MathUtils.lerp(2.8, 1.5, k);
  wrist.rotation.x = MathUtils.lerp(-0.2, 0.6, k);
  const stir = Math.max(0, Math.sin(t * 0.9)) ** 8; // a flex of the fingers every few seconds
  for (const f of fingers) f.rotation.x = MathUtils.lerp(0.45 - 0.35 * stir, 0.15, k);
  // each ram on the line from its foot to its pin, which turns with the joint; its rod back along that line
  for (const { joint, ram, pin, rod } of rams) {
    const way = RAM_WAY.copy(pin.position).applyQuaternion(joint.quaternion).add(joint.position).sub(ram.position).normalize();
    ram.quaternion.setFromUnitVectors(RAM_UP, way);
    rod.quaternion.setFromUnitVectors(RAM_UP, way.negate().applyQuaternion(RAM_Q.copy(joint.quaternion).invert()));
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
 * The Pod supérieur's cooling fins turning slowly round it, without end (the user 20/12: « ailettes de refroidissement en
 * biais, en lente rotation constante »): its model's node zfins (tools/blender/z_podsup.py), its origin on the axis.
 * The Intelligence suprême's fan as well (753, the user 01/01: « Le ventilateur doit tourner lentement en animation permanente »), at its own `rate` (rad/s).
 */
export function spinFins(model: Object3D, dt: number, rate = 0.35): void {
  const fins = model.getObjectByName('zfins');
  if (fins) fins.rotation.y += dt * rate;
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
    const [c, g] = canvas2d(4, 128);
    for (let y = 0; y < 128; y++) {
      const fade = Math.sin((Math.PI * (y + 0.5)) / 128);
      const line = y % 11 < 2 ? 1 : y % 11 === 2 ? 0.4 : 0.06;
      g.fillStyle = `rgba(255,255,255,${line * fade * fade})`;
      g.fillRect(0, y, 4, 1);
    }
    const t = new KeptTexture(c);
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

const SWARM = 340; // flies of one cloud, on high quality
const MAX_FLIES = SWARM * 6;
const FLY = 0.32; // tiles, nose to tail
const JET = 1.3; // seconds the caster spits them for
const REACH = 3.9; // tiles the jet carries before it opens

/** A small mechanical fly, one tile long, nose to +Z: its steel body, and its two wings (hinged on x = 0). */
function flyParts(): [BufferGeometry, BufferGeometry] {
  const part = (g: BufferGeometry, x: number, y: number, z: number, color: number) => {
    const out = g.index ? g.toNonIndexed() : g;
    out.translate(x, y, z);
    const c = new Color(color);
    const n = out.getAttribute('position').count;
    out.setAttribute('color', new Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => (i % 3 === 0 ? c.r : i % 3 === 1 ? c.g : c.b)), 3));
    out.deleteAttribute('uv');
    return out;
  };
  const legs = [-1, 1].flatMap((side) => [-0.12, 0.06, 0.24].map((z) => part(new BoxGeometry(0.03, 0.26, 0.03).rotateZ(side * 0.6), side * 0.2, -0.17, z, 0x15181b)));
  const body = mergeGeometries([
    part(new IcosahedronGeometry(0.17, 0), 0, 0, 0.36, 0x465059), // head
    part(new IcosahedronGeometry(0.21, 0).scale(1, 0.95, 1.15), 0, 0.02, 0.08, 0x2a3239), // thorax
    part(new ConeGeometry(0.19, 0.52, 6).rotateX(-Math.PI / 2), 0, -0.01, -0.28, 0x1c2126), // abdomen
    ...legs,
  ]);
  const wing = (side: number) => {
    const rim = [[0.05, 0.14], [0.3, 0.06], [0.52, -0.12], [0.6, -0.34], [0.5, -0.46], [0.28, -0.32], [0.05, 0]];
    return rim.slice(1, -1).flatMap((p, i) => [rim[0], p, rim[i + 2]].flatMap(([x, z]) => [x * side, 0.17, z]));
  };
  const wings = new BufferGeometry();
  wings.setAttribute('position', new Float32BufferAttribute([...wing(1), ...wing(-1)], 3));
  wings.computeVertexNormals();
  return [body, wings];
}

/**
 * The Nuage de nanites: a swarm of small mechanical flies whirling round the caster, out to the spell's reach, and
 * nothing on the machines it covers (Adrien 22/12: « il faut plutôt faire un nuage d'insectes mécaniques volant autour
 * du lancer de sort »; the user 23/12 picked « essaim qui tourbillonne »). Lit steel, no glow, no haze; thickest
 * round the caster. At the cast they leave it in a tight jet that opens into the cloud (the user 23/12: « Pas d'effet de
 * gonflement. Il faut que ça sorte en jet et que ça se diffuse en nuage. »); at the end they scatter one by one.
 */
export class Nanites {
  private readonly beat = { value: 0 };
  private readonly bodies: InstancedMesh;
  private readonly wings: InstancedMesh;
  private readonly m = new Matrix4();
  private readonly q = new Quaternion();
  private readonly e = new Euler(0, 0, 0, 'YXZ');
  private readonly s = new Vector3();
  private readonly p = new Vector3();
  private readonly swarms = new Map<number, { at: Vector3; from: Vector3; jet: number; R: number; h: number; n: number; age: number; left: number; seen: boolean; ground: Float32Array }>();
  constructor(scene: Scene, private readonly groundAt: (x: number, z: number) => number) {
    const [body, wing] = flyParts();
    this.bodies = new InstancedMesh(body, new MeshStandardMaterial({ vertexColors: true, metalness: 0.4, roughness: 0.7, flatShading: true }), MAX_FLIES);
    const glass = new MeshStandardMaterial({ color: 0x6f7c86, metalness: 0, roughness: 1, transparent: true, opacity: 0.5, side: DoubleSide, depthWrite: false });
    // the wings beat about their hinge, each fly at its own moment
    glass.onBeforeCompile = (sh) => {
      sh.uniforms.beat = this.beat;
      sh.vertexShader = `uniform float beat;\n${sh.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        float lift = 0.35 + 0.75 * sin(beat * 75.0 + float(gl_InstanceID) * 2.4);
        transformed.y += abs(position.x) * sin(lift);
        transformed.x *= cos(lift);`,
      );
    };
    this.wings = new InstancedMesh(wing, glass, MAX_FLIES);
    for (const im of [this.bodies, this.wings]) {
      im.count = 0;
      im.frustumCulled = false;
      scene.add(im);
    }
    this.bodies.castShadow = true;
  }

  /** Called every frame for each caster in sight: its foot, the spell's reach, its height, the share of flies drawn, how
   * long ago it cast (s: a cloud come into sight later is already open), its nozzle from its foot, and its heading. */
  put(id: number, foot: Vector3, R: number, h: number, density: number, since: number, from: Vector3, heading: number): void {
    let w = this.swarms.get(id);
    if (!w || (w.left < 1 && since < 1)) {
      w = { at: foot.clone(), from: from.clone(), jet: heading, R, h, n: 0, age: since, left: 1, seen: true, ground: new Float32Array(SWARM).fill(foot.y) };
      this.swarms.set(id, w);
    }
    w.seen = true;
    w.at.copy(foot);
    w.h = h;
    w.n = Math.round(SWARM * density);
  }

  /** Flies the swarms and scatters those not put any more. Call once a frame, after the puts. `px`: a pixel's size. */
  step(dt: number, px: number): void {
    this.beat.value = (this.beat.value + dt) % 1000;
    let k = 0;
    for (const [id, w] of this.swarms) {
      w.age += dt;
      w.left = w.seen ? 1 : w.left - dt / 0.9;
      if (w.left <= 0) {
        this.swarms.delete(id);
        continue;
      }
      w.seen = false;
      const size = Math.max(FLY, 9 * px);
      for (let i = 0; i < w.n && k < MAX_FLIES; i++, k++) {
        const h1 = (i * 0.61803) % 1, h2 = (i * 0.75488 + 0.31) % 1, h3 = (i * 0.56984 + 0.77) % 1;
        const t = w.age - (i / w.n) * JET;
        if (t <= 0) {
          // not out yet
          this.m.makeScale(0, 0, 0);
          this.bodies.setMatrixAt(k, this.m);
          this.wings.setMatrixAt(k, this.m);
          continue;
        }
        const d0 = w.R * (0.1 + 0.86 * h1 ** 0.72);
        // round the caster all one way, the inner ones faster, each weaving across its lane, bobbing and darting
        const speed = 2.3 / (1.2 + d0 * 0.55);
        const wa = 1.1 + h2 * 1.7, wb = 1.9 + h3 * 2.3;
        const place = (at: number, v: Vector3) => {
          // the jet: straight out of the nozzle, up and ahead, slowing in the air, barely wider at its end
          const u = 1 - Math.exp(-at / 0.3);
          const thick = 0.06 + 0.75 * u * u;
          const j = REACH * u;
          // then each fly leaves it at its own moment and wanders off to its place, the farthest round the last
          const leave = 0.35 + h2 * 0.45;
          const open = MathUtils.smoothstep(at, leave, leave + 1.2 + Math.abs(h3 - 0.5) * 2.4);
          const a = w.jet + ((h1 - 0.5) * thick) / Math.max(1, j) + open * ((h3 - 0.5) * 6.283 + (at - leave) * speed + 0.22 * Math.sin(at * wb + i));
          const cloud = Math.min(w.R, d0 + 0.45 * Math.sin(at * wa + i * 1.7) + 0.2 * Math.sin(at * 5.3 + i));
          const d = MathUtils.lerp(j, cloud, open);
          const low = 1 - 0.45 * (d0 / w.R);
          const y = 0.35 + (h2 * (w.h + 1.1) + 0.25 * Math.sin(at * wb * 1.3 + i * 2.1)) * low;
          const high = w.from.y + 1.7 * u + (h2 - 0.5) * thick;
          return v.set(Math.cos(a) * d + w.from.x * (1 - u), MathUtils.lerp(high, Math.max(0.25, y), open), Math.sin(a) * d + w.from.z * (1 - u));
        };
        place(t, this.p);
        const x = this.p.x, y = this.p.y, z = this.p.z;
        place(t + 0.05, this.p);
        const dx = this.p.x - x, dz = this.p.z - z;
        const g = Math.max(w.at.y, this.groundAt(w.at.x + x, w.at.z + z));
        w.ground[i] += (g - w.ground[i]) * Math.min(1, dt * 6); // over a cliff's edge it climbs, it does not jump
        this.e.set(-Math.atan2(this.p.y - y, Math.hypot(dx, dz)) * 0.6, Math.atan2(dx, dz), 0.35 * Math.sin(t * wa + i));
        this.m.compose(this.p.set(w.at.x + x, w.ground[i] + y, w.at.z + z), this.q.setFromEuler(this.e), this.s.setScalar(size * (0.8 + 0.4 * h3) * Math.min(1, 0.3 + t * 12) * MathUtils.clamp((w.left - h2 * 0.7) / 0.3, 0, 1)));
        this.bodies.setMatrixAt(k, this.m);
        this.wings.setMatrixAt(k, this.m);
      }
    }
    for (const im of [this.bodies, this.wings]) {
      im.count = k;
      im.visible = k > 0;
      if (k) im.instanceMatrix.needsUpdate = true;
    }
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
  const [c, g] = canvas2d(128);
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(120,255,90,0)');
  r.addColorStop(0.66, 'rgba(120,255,90,0.04)');
  r.addColorStop(0.78, 'rgba(140,255,100,0.6)');
  r.addColorStop(1, 'rgba(120,255,90,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  const t = new KeptTexture(c);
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
      const [canvas, ctx] = canvas2d(PX);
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

/**
 * A Gravité alourdie's field round its socle as an instrument would draw it (no more glows): rings of LCD-green dashes
 * going out of the socle one after the other, and a ring at its reach turning slowly. (The user 07/12: « Cercles
 * concentriques plus discrets : leur épaisseur et leur alpha doit être l'inverse de leur distance »: a ring's dashes
 * are as thick, and as opaque, as 1 over its radius.) put() every frame while it lasts.
 */
export class GravityField {
  private readonly fields = new Map<string, { group: Group; rings: Mesh[]; age: number; seen: boolean }>();
  constructor(private readonly scene: Scene) {}

  /** Lays ring m's 48 dashes on radius r (tiles), each 0.6 of its arc long, as thick as 1/r and as opaque. */
  private static lay(m: Mesh, r: number, alpha: number): void {
    const N = 48;
    const w = MathUtils.clamp(0.24 / r, 0.012, 0.2);
    const pos = (m.geometry.getAttribute('position') as Float32BufferAttribute).array as Float32Array;
    let o = 0;
    const P = (a: number, rr: number) => ((pos[o++] = Math.cos(a) * rr), (pos[o++] = 0), (pos[o++] = Math.sin(a) * rr));
    for (let i = 0; i < N; i++) {
      const a0 = (i / N) * Math.PI * 2;
      const a1 = a0 + (Math.PI * 2 * 0.6) / N;
      P(a0, r - w), P(a0, r), P(a1, r), P(a0, r - w), P(a1, r), P(a1, r - w);
    }
    m.geometry.getAttribute('position').needsUpdate = true;
    m.geometry.computeBoundingSphere();
    (m.material as MeshBasicMaterial).opacity = alpha * MathUtils.clamp(0.9 / r, 0.04, 0.75);
  }

  put(key: string, at: Vector3, R: number): void {
    let f = this.fields.get(key);
    if (!f) {
      const group = new Group();
      const rings: Mesh[] = [];
      for (let i = 0; i < 4; i++) {
        const geo = new BufferGeometry();
        geo.setAttribute('position', new Float32BufferAttribute(new Float32Array(48 * 6 * 3), 3));
        const m = new Mesh(geo, new MeshBasicMaterial({ color: 0x8cff5a, transparent: true, depthWrite: false, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2 }));
        m.renderOrder = 2;
        m.frustumCulled = false;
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
    GravityField.lay(f.rings[0], Math.max(1.2, R * on), on);
    f.rings[0].rotation.y = f.age * 0.08;
    // three going out of the socle, a third of a cycle apart
    for (let i = 1; i < 4; i++) {
      const k = (f.age / 2.4 + (i - 1) / 3) % 1;
      GravityField.lay(f.rings[i], 1.2 + (R - 1.2) * k, on * Math.min(1, k * 10));
      f.rings[i].rotation.y = -f.age * 0.3 + i;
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
      for (const m of f.rings) (m.material as MeshBasicMaterial).dispose(), m.geometry.dispose();
      this.fields.delete(key);
    }
  }
}

