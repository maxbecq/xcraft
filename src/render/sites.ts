import {
  AdditiveBlending, BufferAttribute, CircleGeometry, ConeGeometry, DoubleSide, CanvasTexture, SRGBColorSpace, Color, PlaneGeometry, BoxGeometry, LineBasicMaterial, Vector3, CylinderGeometry, Group, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, RepeatWrapping, RingGeometry, TextureLoader, TorusGeometry, Quaternion, InstancedMesh, LatheGeometry, Matrix4, Vector2, type Scene, BufferGeometry, type Material, type Texture,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { owned, SHARED } from './models';
import type { View } from './views';
import { canvas2d } from './canvas';

export const scaffoldMaterial = new LineBasicMaterial({ color: 0xd9a420 });
const timber = new MeshStandardMaterial({ vertexColors: true, roughness: 1 });
const canvasCloth = new MeshStandardMaterial({ vertexColors: true, roughness: 1, side: DoubleSide });
const footing = new MeshStandardMaterial({ vertexColors: true, roughness: 1 });

/**
 * Low walls of weathered rubble stone along segments [x0, z0, x1, z1]: two or three courses of uneven blocks,
 * each its own shade of grey-brown, a little askew. Seeded by `seed`, so a site looks the same every time.
 */
function rubbleWalls(lines: [number, number, number, number][], seed: number): BufferGeometry {
  let r = (seed * 9301 + 49297) % 233280;
  const rand = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  const stones: BufferGeometry[] = [];
  const shade = new Color();
  for (const [x0, z0, x1, z1] of lines) {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const yaw = Math.atan2(-(z1 - z0), x1 - x0);
    const courses = 2 + (rand() < 0.4 ? 1 : 0);
    for (let c = 0; c < courses; c++) {
      let t = c % 2 ? 0.07 : 0;
      while (t < len) {
        const l = 0.12 + rand() * 0.12;
        const h = 0.07 + rand() * 0.05;
        const g = new BoxGeometry(Math.min(l, len - t + 0.02), h, 0.13 + rand() * 0.07);
        g.rotateX((rand() - 0.5) * 0.25).rotateZ((rand() - 0.5) * 0.3).rotateY(yaw + (rand() - 0.5) * 0.25);
        const k = (t + l / 2) / len;
        g.translate(x0 + (x1 - x0) * k, c * 0.085 + h / 2, z0 + (z1 - z0) * k);
        // Old stone: greys and ochres, darker low down where the damp gets in.
        shade.setHSL(0.07 + rand() * 0.05, 0.12 + rand() * 0.18, 0.06 + rand() * 0.12 + c * 0.02);
        const n = g.getAttribute('position').count;
        g.setAttribute('color', new BufferAttribute(new Float32Array(Array.from({ length: n * 3 }, (_, i) => [shade.r, shade.g, shade.b][i % 3])), 3));
        stones.push(g);
        t += l + 0.015;
      }
    }
  }
  return mergeGeometries(stones);
}

/**
 * Human building site: a stone footing the size of the footprint, and scaffolding round the model's bounds,
 * one group per storey (poles, ledgers, a plank deck and a few canvas sheets), so storeys can go up and come down.
 */
export function buildingSite(footprint: number, size: Vector3): { footing: Mesh; storeys: Object3D[] } {
  // Built once per shape (its hundreds of boards are drawn from the size alone, so two sites of a type are the same):
  // merging them held a frame for 50 ms each time a building was begun, 190 ms on a slow machine. The copies share
  // the geometries, which are never freed with a view.
  const key = `${footprint}|${Math.round(size.x * 1000)}|${Math.round(size.y * 1000)}|${Math.round(size.z * 1000)}`;
  let made = SITES.get(key);
  if (!made) {
    made = makeSite(footprint, size);
    for (const o of [made.footing, ...made.storeys]) o.traverse((m) => (m as Mesh).geometry && SHARED.add((m as Mesh).geometry));
    SITES.set(key, made);
  }
  return { footing: made.footing.clone(), storeys: made.storeys.map((s) => s.clone()) };
}
const SITES = new Map<string, { footing: Mesh; storeys: Object3D[] }>();

function makeSite(footprint: number, size: Vector3): { footing: Mesh; storeys: Object3D[] } {
  // Footing: low rubble-stone walls along the outline and across the middle, as old dug foundations.
  const half = footprint * 0.46;
  const lines: [number, number, number, number][] = [[-half, -half, half, -half], [-half, half, half, half], [-half, -half, -half, half], [half, -half, half, half]];
  lines.push(footprint >= 3 ? [-half, -half / 3, half, -half / 3] : [-half, 0, half, 0]);
  if (footprint >= 3) lines.push([half / 4, -half / 3, half / 4, half]);
  const slab = new Mesh(rubbleWalls(lines, footprint), footing);
  const w = size.x / 2 + 0.18;
  const d = size.z / 2 + 0.18;
  const count = Math.max(2, Math.min(5, Math.round(size.y / 0.75)));
  const step = (size.y + 0.15) / count;
  const bays = (len: number) => Math.max(1, Math.round((2 * len) / 1.1));
  const storeys: Object3D[] = [];
  let r = (Math.round(size.x * 1000) * 7919 + Math.round(size.y * 1000)) % 233280;
  const rand = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  const shade = new Color();
  for (let k = 0; k < count; k++) {
    const parts: BufferGeometry[] = [];
    const y0 = k * step;
    // Old timber: each piece its own weathered shade (grey-brown, sun-bleached or dark with damp), a little out of true.
    const add = (g: BufferGeometry, x: number, y: number, z: number, rotY = 0, rotZ = 0) => {
      g.rotateX((rand() - 0.5) * 0.05).rotateZ(rotZ + (rand() - 0.5) * 0.05).rotateY(rotY).translate(x, y, z);
      shade.setHSL(0.06 + rand() * 0.035, 0.22 + rand() * 0.25, 0.035 + rand() * 0.08);
      // Grain and stains: every vertex a little lighter or darker than the piece.
      const n = g.getAttribute('position').count;
      const colors = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const k = 0.6 + rand() * 0.7;
        colors.set([shade.r * k, shade.g * k, shade.b * k], i * 3);
      }
      g.setAttribute('color', new BufferAttribute(colors, 3));
      parts.push(g);
    };
    // A run of boards end to end along x (or z), each its own length, sagging, warped and a little out of line.
    const boards = (len: number, wid: number, thick: number, x: number, y: number, z: number, alongZ = false) => {
      for (let t = 0; t < len - 0.05; ) {
        const l = Math.min(len - t, 0.5 + rand() * 0.5);
        const g = new BoxGeometry(Math.max(0.05, l - 0.025), thick, wid, 5, 1, 1);
        const pos = g.getAttribute('position');
        const sag = 0.006 + rand() * 0.02;
        for (let i = 0; i < pos.count; i++) {
          const u = pos.getX(i) / l + 0.5;
          pos.setY(i, pos.getY(i) - sag * 4 * u * (1 - u) + (rand() - 0.5) * 0.006);
          pos.setZ(i, pos.getZ(i) + (rand() - 0.5) * 0.006);
        }
        const c = -len / 2 + t + l / 2;
        add(g, alongZ ? x : x + c, y + (rand() - 0.5) * 0.02, alongZ ? z + c : z, alongZ ? Math.PI / 2 : 0, (rand() - 0.5) * 0.025);
        t += l;
      }
    };
    // Poles round the outline, one bay apart.
    const nx = bays(w);
    const nz = bays(d);
    const pole = () => new CylinderGeometry(0.028 + rand() * 0.012, 0.035 + rand() * 0.012, step + 0.04, 6, 3);
    for (let i = 0; i <= nx; i++) for (const z of [-d, d]) add(pole(), -w + (2 * w * i) / nx, y0 + step / 2, z);
    for (let i = 1; i < nz; i++) for (const x of [-w, w]) add(pole(), x, y0 + step / 2, -d + (2 * d * i) / nz);
    // Ledgers on top of the storey, a plank deck on each long side, and a cross brace on two faces.
    boards(2 * w + 0.1, 0.05, 0.05, 0, y0 + step, -d);
    boards(2 * w + 0.1, 0.05, 0.05, 0, y0 + step, d);
    boards(2 * d + 0.1, 0.05, 0.05, -w, y0 + step, 0, true);
    boards(2 * d + 0.1, 0.05, 0.05, w, y0 + step, 0, true);
    // Walkways of three loose boards on the two camera-facing sides.
    for (const o of [0.03, 0.135, 0.24]) {
      boards(2 * w + 0.2, 0.095, 0.03, 0, y0 + step - 0.01, d + o);
      boards(2 * d + 0.2, 0.095, 0.03, w + o, y0 + step - 0.01, 0, true);
    }
    const brace = Math.hypot(2 * w / nx, step);
    add(new BoxGeometry(brace, 0.04, 0.04), -w + w / nx, y0 + step / 2, d + 0.02, 0, Math.atan2(step, (2 * w) / nx));
    add(new BoxGeometry(brace, 0.04, 0.04), w + 0.02, y0 + step / 2, -d + d / nz, Math.PI / 2, Math.atan2(step, (2 * d) / nz));
    const storey = new Group();
    storey.add(new Mesh(mergeGeometries(parts), timber));
    // Canvas sheets hang on the camera-facing sides, alternating, so the work behind is half hidden.
    // Old canvas: billowing, faded in patches, stained darker towards the hem.
    const sheet = (len: number) => {
      const g = new PlaneGeometry(len * 0.92, step * 0.8, 6, 3);
      const pos = g.getAttribute('position');
      const cloth = new Color().setHSL(0.14 + rand() * 0.04, 0.18 + rand() * 0.12, 0.13 + rand() * 0.06);
      const colors = new Float32Array(pos.count * 3);
      for (let i = 0; i < pos.count; i++) {
        const low = 0.5 - pos.getY(i) / (step * 0.8);
        pos.setZ(i, Math.sin((pos.getX(i) / len) * 9 + k) * 0.03 + (rand() - 0.5) * 0.02);
        const f = (0.7 + rand() * 0.5) * (1 - 0.35 * low);
        colors.set([cloth.r * f, cloth.g * f, cloth.b * f], i * 3);
      }
      g.setAttribute('color', new BufferAttribute(colors, 3));
      return g;
    };
    const front = new Mesh(sheet(2 * w), canvasCloth);
    front.position.set(0, y0 + step * 0.5, d + 0.03);
    const side = new Mesh(sheet(2 * d), canvasCloth);
    side.position.set(w + 0.03, y0 + step * 0.5, 0);
    side.rotation.y = Math.PI / 2;
    storey.add(k % 2 ? side : front);
    storeys.push(storey);
  }
  return { footing: slab, storeys };
}
/** Pools of light on the ground around glowing things: [x, z offset, radius, colour]. */
export const POOLS: Record<string, [number, number, number, number][]> = {
  conseil: [[0, 1.4, 1.6, 0xffa040]], // its door and lit windows, on its front
  caserne: [[0, 1.6, 1.3, 0xffb050]],
  grenier: [[0, 1.0, 0.8, 0xffc070]],
  mine: [[1.0, -0.9, 1.0, 0xff8030], [0.3, 0.6, 1.0, 0xb060ff]],
  obelisque: [[0, 0, 2.6, 0x40d8ff]],
  emetteur: [[0, 0, 1.6, 0x40d8ff]],
  reservepsy: [[0, 0, 1.5, 0x40d8ff]], // cyan as its vat since Fable's model (was violet)
  recepteur: [[0, 0, 1.6, 0x40d8ff]], // cyan as its lights since Fable's model (was violet)
  minerai: [[0, 0, 1.6, 0xb06020]], // the geodes' halo
  puits: [[0, 0, 2.4, 0xb060ff]],
};
let poolTexture: Texture | null = null;
/** Buildings standing on a paved plaza wider than their model: [plaza width, raised inner step width]. */
// The Obélisque stood on one; its Blender model (Fable) has its own terrace and stairs.
export const PLAZAS: Record<string, [number, number]> = {};
let plazaMaterials: [MeshStandardMaterial, MeshStandardMaterial] | null = null;

/** An Art Deco forecourt: ivory slabs with gold inlays, a sunburst and blue enamel corners, in two low steps. */
export function plaza(width: number, inner: number): Group {
  if (!plazaMaterials) {
    const [c, g] = canvas2d(512);
    g.fillStyle = '#e4d9c1';
    g.fillRect(0, 0, 512, 512);
    // Slab joints.
    g.strokeStyle = 'rgba(120, 100, 70, 0.35)';
    g.lineWidth = 2;
    for (let i = 64; i < 512; i += 64) {
      g.beginPath();
      g.moveTo(i, 0);
      g.lineTo(i, 512);
      g.moveTo(0, i);
      g.lineTo(512, i);
      g.stroke();
    }
    // Sunburst from the centre, then concentric gold frames.
    g.strokeStyle = '#c9a23e';
    g.lineWidth = 5;
    for (let a = 0; a < 16; a++) {
      const ang = (a / 16) * Math.PI * 2;
      g.beginPath();
      g.moveTo(256 + Math.cos(ang) * 70, 256 + Math.sin(ang) * 70);
      g.lineTo(256 + Math.cos(ang) * 230, 256 + Math.sin(ang) * 230);
      g.stroke();
    }
    for (const [m, w] of [[14, 10], [40, 5], [150, 6]] as const) {
      g.lineWidth = w;
      g.strokeRect(m, m, 512 - 2 * m, 512 - 2 * m);
    }
    // Blue enamel corners.
    g.fillStyle = '#2a4ea8';
    for (const [x, y, dx, dy] of [[0, 0, 1, 1], [512, 0, -1, 1], [0, 512, 1, -1], [512, 512, -1, -1]] as const) {
      g.beginPath();
      g.moveTo(x + dx * 22, y + dy * 22);
      g.lineTo(x + dx * 110, y + dy * 22);
      g.lineTo(x + dx * 22, y + dy * 110);
      g.closePath();
      g.fill();
    }
    const map = new CanvasTexture(c);
    map.colorSpace = SRGBColorSpace;
    map.anisotropy = 4;
    plazaMaterials = [
      new MeshStandardMaterial({ map, color: 0x9a927f, roughness: 0.8 }),
      new MeshStandardMaterial({ color: 0x8e8572, roughness: 0.85 }),
    ];
  }
  const [top, side] = plazaMaterials;
  const group = new Group();
  for (const [w, y, h] of [[width, 0, 0.14], [inner, 0.14, 0.1]] as const) {
    // Top face textured, sides plain stone.
    const slab = new Mesh(new BoxGeometry(w, h, w), [side, side, top, side, side, side]);
    slab.position.y = y + h / 2;
    slab.receiveShadow = true;
    group.add(slab);
  }
  return group;
}

export function pool(radius: number, color: number): Mesh {
  if (!poolTexture) {
    const [c, g] = canvas2d(128);
    const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
    grad.addColorStop(0, 'rgba(255,255,255,0.9)');
    grad.addColorStop(0.4, 'rgba(255,255,255,0.35)');
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 128, 128);
    poolTexture = new CanvasTexture(c);
  }
  const m = new Mesh(
    new PlaneGeometry(radius * 2, radius * 2).rotateX(-Math.PI / 2),
    owned(new MeshBasicMaterial({ map: poolTexture, color, transparent: true, opacity: 0.45, blending: AdditiveBlending, depthWrite: false })),
  );
  m.renderOrder = 1;
  return m;
}
let contactMaterial: MeshBasicMaterial | undefined;
function contactMat(): MeshBasicMaterial {
  if (!contactMaterial) {
    const [c, g] = canvas2d(128);
    const r = g.createRadialGradient(64, 64, 20, 64, 64, 64);
    r.addColorStop(0, 'rgba(0,0,0,0.55)');
    r.addColorStop(0.6, 'rgba(0,0,0,0.35)');
    r.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 128, 128);
    contactMaterial = new MeshBasicMaterial({ map: new CanvasTexture(c), transparent: true, depthWrite: false });
  }
  return contactMaterial;
}
/**
 * A soft dark disc under a building's foot, `size` tiles across, so its base meets the ground. Only a marker: every
 * disc of a scene is drawn by its ContactShadows in one draw (a Quadripode alone had five, one a foot and its body's).
 */
export function contactShadow(size: number): Object3D {
  const m = new Object3D();
  m.position.y = 0.03;
  m.userData.contact = size * 1.25;
  m.userData.noPick = true;
  return m;
}

const _disc = new Matrix4();
/**
 * The contact discs (contactShadow) of the views added, drawn as one instanced mesh: each frame, right after the
 * scene's matrices are worked out, each disc seen (its view and every parent shown) takes its marker's place. A view
 * taken off the scene drops its discs.
 */
export class ContactShadows {
  private readonly discs = new Set<Object3D>();
  private mesh: InstancedMesh;
  private readonly prev: Scene['onBeforeRender'];
  private readonly hook: Scene['onBeforeRender'];

  constructor(private readonly scene: Scene) {
    this.mesh = this.make(256);
    const prev = (this.prev = scene.onBeforeRender);
    scene.onBeforeRender = this.hook = (...a) => {
      prev.apply(scene, a);
      this.update();
    };
  }

  /** Off the scene for good (the warm-up's throwaway views, made on the match's own scene). */
  dispose(): void {
    if (this.scene.onBeforeRender === this.hook) this.scene.onBeforeRender = this.prev;
    else this.update = () => {}; // another hook wraps this one: left in place, doing nothing
    this.discs.clear();
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }

  private make(size: number): InstancedMesh {
    const m = new InstancedMesh(new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), contactMat(), size);
    m.renderOrder = -1;
    m.frustumCulled = false; // the discs are spread over the map: their box would have to follow them
    m.userData.noPick = true;
    m.count = 0;
    this.scene.add(m);
    return m;
  }

  /** The discs under a view's root. */
  add(root: Object3D): void {
    root.traverse((o) => void (o.userData.contact && this.discs.add(o)));
  }

  private update = (): void => {
    let n = 0;
    for (const d of this.discs) {
      let shown = true;
      let top: Object3D = d;
      for (let o: Object3D | null = d; o; o = o.parent) {
        shown &&= o.visible;
        top = o;
      }
      if (top !== this.scene) {
        // Not yet on the scene, or taken off for good.
        if (d.userData.onScene) this.discs.delete(d);
        continue;
      }
      d.userData.onScene = true;
      if (!shown) continue;
      if (n === this.mesh.instanceMatrix.count) {
        const bigger = this.make(n * 2);
        bigger.instanceMatrix.array.set(this.mesh.instanceMatrix.array);
        this.mesh.removeFromParent();
        this.mesh.geometry.dispose();
        this.mesh.dispose();
        this.mesh = bigger;
      }
      const s = d.userData.contact as number;
      this.mesh.setMatrixAt(n++, _disc.copy(d.matrixWorld).multiply(_scale.makeScale(s, s, s)));
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
  };
}
const _scale = new Matrix4();
const DOCK_CYAN = new MeshBasicMaterial({ color: 0x5ff3ff });
/** A faint additive glow round the vérin arm's cyan parts (the user, 20/12: « un léger halo aux parties cyan qui doivent
 * être moins larges »). */
const DOCK_HALO = new MeshBasicMaterial({ color: 0x5ff3ff, transparent: true, opacity: 0.22, blending: AdditiveBlending, depthWrite: false });
/** The dock's metal, in the Pod v12's matter (the user chose its flush sockets, 20/12): dark steel and worn copper as
 * vertex colours on one material, so the ports and an arm stay one draw for the metal and one for the cyan. */
const DOCK_METAL = new MeshStandardMaterial({ vertexColors: true, metalness: 0.7, roughness: 0.5 });
const DARK = new Color(0x3b3531);
const COPPER = new Color(0x6b3d20);
/** The vérin arm's own metal (the user, 20/12: « texturer le vérin avec une texture acier similaire à celle de la carapace
 * du pod »; then « demande plutôt à Mistral qui a fait la texture du pod »): a Mistral tile briefed as the Pod's hull, riveted
 * rust-brown bands wrapped round a tube (xcraft-revues z/peinture-1912/mistral/verin/verin-2.png, mirrored seamless), under
 * vertex colours that only shade it (HULL) or warm it to copper on the bands and collars (CLAD). Loaded with the first arm. */
const ARM_METAL = new MeshStandardMaterial({ vertexColors: true, metalness: 0.55, roughness: 0.55 });
const HULL = new Color().setRGB(0.95, 0.92, 0.9);
const CLAD = new Color().setRGB(0.95, 0.66, 0.48);
function armMetal(): MeshStandardMaterial {
  if (!ARM_METAL.map && typeof document !== 'undefined') {
    const map = new TextureLoader().load(`${import.meta.env.BASE_URL}textures/z-verin.jpg`);
    map.colorSpace = SRGBColorSpace;
    map.wrapS = map.wrapT = RepeatWrapping;
    map.repeat.set(1, 1); // the UVs are laid out at the arm's true size (bendDock tubeUv)
    ARM_METAL.map = map;
    ARM_METAL.needsUpdate = true;
  }
  return ARM_METAL;
}
/** `g` painted `c` all over (its vertex colours), for DOCK_METAL. */
function paint(g: BufferGeometry, c: Color): BufferGeometry {
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let k = 0; k < n; k++) a.set([c.r, c.g, c.b], k * 3);
  g.setAttribute('color', new BufferAttribute(a, 3));
  return g;
}

/** The breath of a flat mouth, over the model's own cyan ring: under the Pod supérieur's two big lens rings. */
const MOUTH_GLOW = 0.35;

/** A Z Pod's docking gear (see View.dock): four flush sockets, one a side at the model's edge (`reach`), each a worn
 * copper rim round a dark iris with four rivets and a cyan ring that breathes while the port is free, and a gantry
 * along +x from the Pod's centre. As cheap as the boxes they replace: 2 draws, 328 triangles (dock.test.ts).
 * `mouths`: the height of the model's own two mouths lying flat (the Pod supérieur's, under its front and right lenses,
 * the user 23/12: « Reprendre le socle »): no socket of its own then, only the breathing light on their cyan rings. */
export function podDock(reach: number, height: number, y = Math.min(height * 0.4, 0.55), mouths?: number): NonNullable<View['dock']> {
  const glow = owned(new MeshBasicMaterial({ color: 0x5ff3ff, transparent: true, depthWrite: false, side: DoubleSide }));
  if (mouths !== undefined) {
    const band = () => new LatheGeometry([new Vector2(0.08, mouths - 0.015), new Vector2(0.07, mouths - 0.003), new Vector2(0.05, mouths + 0.004)], 16);
    glow.color.multiplyScalar(MOUTH_GLOW);
    glow.blending = AdditiveBlending;
    const ports = new Group().add(new Mesh(mergeGeometries([band().translate(reach, 0, 0), band().translate(0, 0, reach)]), glow));
    const arm = dockArm(y);
    for (const o of [ports, arm]) o.traverse((m) => (m.userData.noPick = true));
    return { ports, arm, arms: [arm], glow, y, reach };
  }
  // One socket facing +x at (reach, y, 0), in its own parts; turned to each side, then merged per material.
  const face = (g: BufferGeometry, x: number) => g.rotateY(Math.PI / 2).translate(x, y, 0);
  const metal: BufferGeometry[] = [
    paint(face(new RingGeometry(0.075, 0.12, 10), reach + 0.02), COPPER),
    paint(new CylinderGeometry(0.12, 0.12, 0.04, 10, 1, true).rotateZ(Math.PI / 2).translate(reach, y, 0), COPPER),
    paint(face(new CircleGeometry(0.075, 10), reach + 0.012), DARK),
    ...[0, 1, 2, 3].map((k) => {
      const t = Math.PI / 4 + (k * Math.PI) / 2;
      return paint(new ConeGeometry(0.014, 0.012, 3, 1, true).rotateZ(-Math.PI / 2).translate(reach + 0.026, y + 0.098 * Math.cos(t), 0.098 * Math.sin(t)), DARK);
    }),
  ];
  const ring = face(new RingGeometry(0.05, 0.075, 10), reach + 0.022);
  const byMaterial = new Map<Material, BufferGeometry[]>([[DOCK_METAL, []], [glow, []]]);
  for (let k = 0; k < 4; k++) {
    const turn = new Matrix4().makeRotationY((k * Math.PI) / 2);
    for (const g of metal) byMaterial.get(DOCK_METAL)!.push((g.index ? g.toNonIndexed() : g.clone()).applyMatrix4(turn));
    byMaterial.get(glow)!.push((ring.index ? ring.toNonIndexed() : ring.clone()).applyMatrix4(turn));
  }
  const ports = new Group();
  for (const [material, list] of byMaterial) ports.add(new Mesh(mergeGeometries(list), material));
  const arm = dockArm(y);
  for (const o of [ports, arm]) o.traverse((m) => (m.userData.noPick = true));
  return { ports, arm, arms: [arm], glow, y, reach };
}

/**
 * A short articulated arm out to an add-on (its vérin design, 20/12): two octagonal riveted segments bent at a copper hub,
 * a cyan-lit collar at the Pod, at the elbow and at the add-on, and a flange plate where it clamps onto a flat side
 * (the Plate-forme's deck). Laid out along +x by bendDock to the gap's length; one per add-on.
 */
export function dockArm(y: number): Object3D {
  const arm = new Group();
  const METAL = armMetal();
  // The vérin arm (the user, 20/12): octagonal dark steel tubes with a riveted copper band near each end and a cyan
  // strip along the top, copper collars round cyan cores, a copper hub on the hinge with cyan discs on its faces.
  const rivets = (h: number, r: number, n: number) =>
    Array.from({ length: n }, (_, k) => {
      const t = (k / n) * Math.PI * 2 + Math.PI / n;
      return paint(new ConeGeometry(0.014, 0.014, 3, 1, true).rotateZ(-Math.PI / 2).rotateY(-t).translate(r * Math.cos(t), h, -r * Math.sin(t)), DARK);
    });
  const segment = () => {
    const g = new Group();
    g.add(new Mesh(mergeGeometries([paint(new CylinderGeometry(0.1, 0.1, 1, 8, 1, true).translate(0, 0.5, 0), HULL),
      ...[0.15, 0.85].flatMap((h) => [paint(new CylinderGeometry(0.118, 0.118, 0.07, 8, 1, true).translate(0, h, 0), CLAD), ...rivets(h, 0.12, 4)])]), METAL),
      new Mesh(new BoxGeometry(0.012, 0.7, 0.012).translate(0, 0.5, 0.1), DOCK_CYAN),
      new Mesh(new BoxGeometry(0.045, 0.72, 0.02).translate(0, 0.5, 0.1), DOCK_HALO));
    return g;
  };
  const collar = () => {
    const g = new Group();
    g.add(new Mesh(paint(cylUv(new CylinderGeometry(0.15, 0.15, 0.1, 10)), CLAD), METAL), new Mesh(new CylinderGeometry(0.105, 0.105, 0.04, 10, 1, true).translate(0, 0.07, 0), DOCK_CYAN),
      new Mesh(new CylinderGeometry(0.118, 0.118, 0.07, 10, 1, true).translate(0, 0.07, 0), DOCK_HALO));
    return g;
  };
  const elbow = new Group();
  elbow.add(new Mesh(paint(cylUv(new CylinderGeometry(0.15, 0.15, 0.26, 10)).rotateX(Math.PI / 2), CLAD), METAL),
    new Mesh(mergeGeometries([-1, 1].map((d) => new RingGeometry(0.075, 0.1, 10).rotateY(d > 0 ? 0 : Math.PI).translate(0, 0, d * 0.132))), DOCK_CYAN),
    new Mesh(mergeGeometries([-1, 1].map((d) => new RingGeometry(0.06, 0.12, 10).rotateY(d > 0 ? 0 : Math.PI).translate(0, 0, d * 0.135))), DOCK_HALO));
  // The flange: a square steel plate flat against the side it clamps, a cyan ring round the arm's end. Faces -x.
  const plate = new Group();
  const ring = new Mesh(new CylinderGeometry(0.2, 0.2, 0.03, 16).rotateZ(Math.PI / 2), DOCK_CYAN);
  ring.position.x = -0.03;
  plate.add(new Mesh(paint(new BoxGeometry(0.05, 0.42, 0.42), DARK), METAL), ring);
  plate.visible = false;
  const parts = { a: segment(), b: segment(), from: collar(), to: collar(), elbow, plate };
  // The parts move only while the arm unfolds: once still, bendDock shows them as one mesh per material (`baked`).
  const live = new Group();
  live.add(parts.a, parts.b, parts.from, parts.to, parts.elbow, plate);
  arm.add(live);
  arm.userData.parts = parts;
  arm.userData.live = live;
  arm.position.y = y;
  arm.visible = false;
  arm.traverse((m) => (m.userData.noPick = true));
  return arm;
}

/** A short cylinder of the arm (collar, elbow) textured at its true size, as the tubes (tubeUv): one tile per turn of
 * the tube's radius, so its side and its caps take the vérin's plates square, not squeezed into their thin height. */
function cylUv(g: CylinderGeometry): CylinderGeometry {
  const { radiusTop: r, height: h, radialSegments, heightSegments } = g.parameters;
  const tile = 2 * Math.PI * 0.1;
  const uv = g.attributes.uv;
  const side = (radialSegments + 1) * (heightSegments + 1);
  for (let i = 0; i < uv.count; i++) {
    const [su, sv] = i < side ? [(2 * Math.PI * r) / tile, h / tile] : [(2 * r) / tile, (2 * r) / tile];
    uv.setXY(i, uv.getX(i) * su, uv.getY(i) * sv);
  }
  return g;
}

/**
 * The vérin tube's UVs at its true size (the user, 20/12: « la texture du vérin est mal posée, étirée »): its unit
 * height is stretched to `length`, so v runs over length / circumference, one turn of the tile round it, square.
 */
function tubeUv(g: BufferGeometry, length: number): void {
  if (g.userData.uvLength === length) return;
  g.userData.uvLength = length;
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  const turn = 2 * Math.PI * 0.1;
  for (let i = 0; i < pos.count; i++) uv.setY(i, (pos.getY(i) * length) / turn); // u: the cylinder's own, once round
  uv.needsUpdate = true;
}

/** Lays a dock arm out along its +x to `length`, its far end `rise` higher; the elbow raised a little between. */
export function bendDock(arm: Object3D, length: number, rise: number): void {
  const p = arm.userData.parts as { a: Object3D; b: Object3D; from: Object3D; to: Object3D; elbow: Object3D };
  const a = new Vector3(0, 0, 0);
  const b = new Vector3(length, rise, 0);
  const m = a.clone().lerp(b, 0.5).add(new Vector3(0, 0.04 + 0.05 * length, 0));
  const up = new Vector3(0, 1, 0);
  for (const [seg, s, e] of [[p.a, a, m], [p.b, m, b]] as const) {
    const d = e.clone().sub(s);
    seg.position.copy(s);
    seg.quaternion.setFromUnitVectors(up, d.clone().normalize());
    seg.scale.set(1, Math.max(0.01, d.length()), 1);
    tubeUv((seg.children[0] as Mesh).geometry, Math.max(0.01, d.length()));
  }
  p.elbow.position.copy(m);
  (arm.userData.parts as { plate: Object3D }).plate.position.copy(b);
  for (const [c, at, toward] of [[p.from, a, m], [p.to, b, m]] as const) {
    c.position.copy(at);
    c.quaternion.setFromUnitVectors(up, toward.clone().sub(at).normalize());
  }
  bakeDock(arm, `${length}|${rise}|${(arm.userData.parts as { plate: Object3D }).plate.visible}|${(arm.userData.parts as { plate: Object3D }).plate.rotation.y}`);
}

/**
 * An arm laid out as on the frame before is drawn as one mesh per material, its parts hidden: two draws instead of
 * eight to ten, a Pod holding up to four. Any change (unfolding, the flange shown) shows the parts again.
 */
function bakeDock(arm: Object3D, key: string): void {
  const live = arm.userData.live as Object3D;
  let baked = arm.userData.baked as Object3D | undefined;
  if (key !== arm.userData.key) {
    arm.userData.key = key;
    if (baked) {
      baked.traverse((o) => (o as Mesh).geometry?.dispose());
      baked.removeFromParent();
      arm.userData.baked = undefined;
    }
    live.visible = true;
    return;
  }
  if (baked) return;
  const byMaterial = new Map<Material, BufferGeometry[]>();
  for (const part of live.children) {
    if (!part.visible) continue;
    part.updateMatrix();
    for (const o of part.children) {
      if (!(o instanceof Mesh) || !o.visible) continue;
      o.updateMatrix();
      const g = o.geometry.clone().applyMatrix4(_bake.multiplyMatrices(part.matrix, o.matrix));
      (byMaterial.get(o.material) ?? byMaterial.set(o.material, []).get(o.material)!).push(g.index ? g.toNonIndexed() : g);
    }
  }
  baked = new Group();
  baked.userData.noPick = true;
  for (const [material, list] of byMaterial) {
    const mesh = new Mesh(mergeGeometries(list), material);
    mesh.userData.noPick = true;
    baked.add(mesh);
    list.forEach((g) => g.dispose());
  }
  arm.add(baked);
  arm.userData.baked = baked;
  live.visible = false;
}
const _bake = new Matrix4();

/** Weathered timber: grain running along the beams (a canvas, light and dark streaks, a few knots), tinted by the colour. */
let grain: Texture | null = null;
function woodGrain(): Texture {
  if (grain) return grain;
  const [c, g] = canvas2d(64, 256);
  g.fillStyle = '#b89a76';
  g.fillRect(0, 0, 64, 256);
  let r = 7;
  const rand = () => (r = (r * 9301 + 49297) % 233280) / 233280;
  for (let x = 0; x < 64; x += 1 + Math.floor(rand() * 3)) {
    const l = 0.55 + rand() * 0.5;
    g.fillStyle = `rgba(${Math.round(70 * l)},${Math.round(48 * l)},${Math.round(30 * l)},${0.25 + rand() * 0.35})`;
    g.fillRect(x, 0, 1 + rand() * 1.5, 256);
  }
  for (let i = 0; i < 4; i++) {
    const x = 8 + rand() * 48, y = rand() * 256;
    g.fillStyle = 'rgba(60,38,22,0.7)';
    g.beginPath();
    g.ellipse(x, y, 2.5 + rand() * 2, 6 + rand() * 5, 0, 0, Math.PI * 2);
    g.fill();
  }
  grain = new CanvasTexture(c);
  grain.colorSpace = SRGBColorSpace;
  return grain;
}

/** A round timber from `p` to `q`, octagonal, a little thinner at its top end. */
function log(p: Vector3, q: Vector3, r: number): BufferGeometry {
  const d = q.clone().sub(p);
  const g = new CylinderGeometry(r * 0.88, r, d.length(), 8);
  return g.applyMatrix4(new Matrix4().compose(p.clone().add(q).multiplyScalar(0.5), new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), d.normalize()), new Vector3(1, 1, 1)));
}

/**
 * A builders' crane of the old kind (the user 08/12: the first one « fait trop moderne. Elle est trop basique dans son
 * design et ses textures »): a round timber mast bound with iron, four raking shores on a cross of sills, a jib braced
 * from below with a short tail and a stone counterweight, a great treadwheel behind it whose rope runs up the mast and
 * out along the jib to a wooden sheave; the hook iron. Its materials its own (fadeable, `mats`), the grain shared.
 * Lies along +x from its foot at the origin; `tip`: the sheave.
 */
export function crane(height: number, reach: number): { group: Group; rope: Mesh; hook: Object3D; tip: Vector3; wheel: Mesh; mats: Material[] } {
  const wood = owned(new MeshStandardMaterial({ map: woodGrain(), color: 0x9a7a58, roughness: 0.92 }));
  const dark = owned(new MeshStandardMaterial({ map: woodGrain(), color: 0x6e5238, roughness: 0.95 }));
  const iron = owned(new MeshStandardMaterial({ color: 0x3a3530, metalness: 0.55, roughness: 0.55 }));
  const hemp = owned(new MeshStandardMaterial({ color: 0x8c7552, roughness: 1 }));
  const stone = owned(new MeshStandardMaterial({ color: 0x8a8273, roughness: 1 }));
  const V = (x: number, y: number, z: number) => new Vector3(x, y, z);
  const T = 2.3; // its timbers' thickness, for a building's scale
  const timbers: BufferGeometry[] = [];
  const sills: BufferGeometry[] = [];
  const bands: BufferGeometry[] = [];
  const cords: BufferGeometry[] = [];
  // the cross of sills, squared, on the ground, and the shores raking up from their ends to the mast
  const foot = 0.8;
  for (const a of [Math.PI / 4, -Math.PI / 4]) sills.push(new BoxGeometry(2 * foot + 0.2, 0.14, 0.18).rotateY(a).translate(0, 0.05, 0));
  for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const end = V((x * foot) / Math.SQRT2, 0.1, (z * foot) / Math.SQRT2);
    timbers.push(log(end, V(0, Math.min(1.1, height * 0.35), 0), 0.042 * T));
  }
  // the mast, bound with iron at its joints
  timbers.push(log(V(0, 0, 0), V(0, height + 0.12, 0), 0.085 * T));
  for (const y of [0.25, Math.min(1.1, height * 0.35), height * 0.62, height - 0.12]) bands.push(new CylinderGeometry(0.094 * T, 0.094 * T, 0.06, 10).translate(0, y, 0));
  // the jib and its tail, a brace under it, a king post with its stays
  const tip = V(reach, height + 0.08, 0);
  timbers.push(log(V(-0.55, height - 0.02, 0), V(reach + 0.12, height + 0.09, 0), 0.06 * T));
  timbers.push(log(V(0, height - Math.min(1.2, height * 0.3), 0), V(reach * 0.5, height + 0.03, 0), 0.045 * T));
  timbers.push(log(V(0, height, 0), V(0, height + 0.5, 0), 0.055 * T));
  cords.push(log(V(0, height + 0.48, 0), V(reach + 0.05, height + 0.1, 0), 0.012 * T), log(V(0, height + 0.48, 0), V(-0.5, height + 0.02, 0), 0.012 * T));
  bands.push(new BoxGeometry(0.16, 0.05, 0.16).translate(0, height, 0));
  // the treadwheel behind, on two A-frames, its axle level with its middle
  const R = 0.72, wx = -1.35, wy = R + 0.08, wz = 0.2;
  // its rims, spokes and rungs turn about the axle (the user 08/12: « La roue pourrait tourner »)
  const spokes: BufferGeometry[] = [];
  for (const z of [-wz, wz]) {
    spokes.push(new TorusGeometry(R, 0.05, 6, 28).translate(0, 0, z));
    for (let i = 0; i < 4; i++) spokes.push(new BoxGeometry(2 * R, 0.07, 0.07).rotateZ((i * Math.PI) / 4).translate(0, 0, z));
    for (const sx of [-1, 1]) timbers.push(log(V(wx + sx * 0.32, 0, z * 1.6), V(wx, wy, z * 1.6), 0.035 * T));
  }
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    spokes.push(new CylinderGeometry(0.03, 0.03, 2 * wz, 5).rotateX(Math.PI / 2).translate(Math.cos(a) * R, Math.sin(a) * R, 0));
  }
  bands.push(new CylinderGeometry(0.03, 0.03, 4 * wz, 8).rotateX(Math.PI / 2).translate(wx, wy, 0));
  // the hoisting rope: off the wheel's axle, up the mast, along the jib to the sheave
  cords.push(log(V(wx, wy, 0), V(-0.1, height - 0.05, 0.1), 0.014 * T), log(V(-0.1, height + 0.12, 0.1), V(reach, height + 0.14, 0.1), 0.014 * T));
  const group = new Group();
  const meshes = [new Mesh(mergeGeometries(timbers), wood), new Mesh(mergeGeometries(sills), dark), new Mesh(mergeGeometries(bands), iron), new Mesh(mergeGeometries(cords), hemp)];
  const weight = new Mesh(new BoxGeometry(0.42, 0.34, 0.38), stone);
  weight.position.set(-0.5, height - 0.2, 0);
  const sheave = new Mesh(new CylinderGeometry(0.15, 0.15, 0.1, 12).rotateX(Math.PI / 2), dark);
  sheave.position.copy(tip);
  // the hanging rope (scaled to its length) and its block and hook, in iron
  const rope = new Mesh(new CylinderGeometry(0.03, 0.03, 1, 6).translate(0, -0.5, 0), hemp);
  rope.position.copy(tip);
  const hook = new Mesh(
    mergeGeometries([
      new BoxGeometry(0.11, 0.13, 0.08),
      new CylinderGeometry(0.018, 0.018, 0.12, 6).translate(0, -0.12, 0),
      new TorusGeometry(0.06, 0.018, 6, 12, Math.PI * 1.4).rotateZ(Math.PI * 0.8).translate(0, -0.22, 0),
    ]),
    iron,
  );
  const wheel = new Mesh(mergeGeometries(spokes), wood);
  wheel.position.set(wx, wy, 0);
  group.add(...meshes, wheel, weight, sheave, rope, hook);
  group.traverse((o) => ((o.userData.noPick = true), (o.castShadow = true)));
  return { group, rope, hook, tip, wheel, mats: [wood, dark, iron, hemp, stone] };
}
