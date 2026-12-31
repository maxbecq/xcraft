import { Box3, type BufferGeometry, Group, CanvasTexture, type Color, type MeshStandardMaterial, LinearMipmapLinearFilter, RepeatWrapping, type Material, Matrix4, Mesh, type Object3D, type ShaderMaterial, Vector3, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { YAW } from '../camera';
import { canvas2d } from './canvas';
import { KeptTexture } from './kept';
import { owned } from './models';
import { isLite } from './textures';
import { ZDust } from './zdust';
import { CURVE, eggHold, eggSeam, paintEgg } from './zeggpaint';
import { ZShell } from './zshell';

/**
 * The Z buildings' evolution (backlog 254, transition 09, validated by the user 19/12 with its smoke and debris; on track A: « ce n'est pas dans l'esprit Z d'avoir un bâtiment qui
 * "gonfle" par magie. Peut-être reprendre la métaphore du cocon utilisée pour les socles Z. D'abord l'invasion des
 * motifs de circuits imprimés. Puis des pans métalliques surgissent du sol pour se refermer sur le bâtiment. A la fin,
 * le cocon se rétracte dans le sol. Et le bâtiment définitif apparaît »): the Intelligence centrale become Intelligence
 * suprême over the sim's whole morph. Green circuit traces climb its shell from the ground; then the Z socles' steel egg
 * (zshell.ts), its plates splayed, comes up out of the ground round it and shuts over it, its LCD band filling; hidden
 * in it, the old building gives way to the new one; the egg sinks back into the ground, showing the Suprême, its traces
 * dying out. The same for the Pod into the Pod supérieur (the user 20/12: « La transition entre le pod et la version
 * supérieure reprendra celle de l'intelligence, en plus petit évidemment »; validated 20/12). Always on. And the
 * Nid, the Tanière, the Centre A and the Centre O into what they become (745, the user 31/12: « OK »), in the Intelligence's egg at their size.
 */

type U = { value: number };
export interface ZMorph {
  oldBody: Object3D;
  pivot: Object3D;
  shell: ZShell;
  /** Its plates' own paints (zeggpaint.ts), freed at the end; its cells alight so far. */
  paint?: MeshStandardMaterial[];
  lit: U;
  lo: number;
  hi: number;
  base: { value: Vector3 };
  clock: U;
  /** The traces' front (world height) and how bright they are. */
  trace: U;
  glow: U;
  saved: [Mesh, Material | Material[]][];
  /** The buildings' materials with their traces, freed at the end. */
  traced: Material[];
  /** The world in the shut egg's frame, how far in it the building is drawn, and how far up each column of plates stands (its lower one, its upper one shut). */
  egg: { value: Matrix4 };
  hold: U;
  up: { value: Float32Array };
  glows: [Object3D, boolean][];
  /** Smoke and debris where its plates come out of the ground and go back in (zdust.ts); each column's last rise, and its share of a chip not yet thrown. */
  dust: ZDust;
  rose: number[];
  /** How far its plates were shut the last frame. */
  shut: number;
  /** Share of the debris thrown (the smoke is not cut with it). */
  debris: number;
  /** The new building's own materials, drawn tiny inside the egg all along so their programs are made before it shows
   * (render/firstdraw.ts would hide it the frame it comes, a blink at the morph's end: the user 20/12, « Il y a une saute
   * d'image vers 0.09 »). */
  warm: Group;
  owed: number[];
}

const isOwn = (m: Material) => (m as ShaderMaterial).isShaderMaterial;

/** Size of the circuit board's tile on the building (world units). */
const PCB_TILE = 2.2;

let pcb: CanvasTexture | undefined;
/**
 * A printed circuit board's copper, white on black, tiling (the user 19/12: « améliorer le réalisme des circuits
 * imprimés »): buses of parallel traces running straight then bending at 45°, ending on via rings; chips' footprints
 * ringed with pins; rows of small pads; lone vias. Drawn once, wrapped round its edges.
 */
function pcbTexture(): CanvasTexture {
  if (pcb) return pcb;
  const N = 1024;
  const [cv, g] = canvas2d(N);
  g.fillStyle = '#000';
  g.fillRect(0, 0, N, N);
  let seed = 9;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const tiled = (draw: (dx: number, dy: number) => void) => {
    for (const dx of [-N, 0, N]) for (const dy of [-N, 0, N]) draw(dx, dy);
  };
  g.strokeStyle = g.fillStyle = '#fff';
  g.lineCap = 'round';
  g.lineJoin = 'round';
  const via = (x: number, y: number, r: number) =>
    tiled((dx, dy) => {
      g.lineWidth = r * 0.55;
      g.beginPath();
      g.arc(x + dx, y + dy, r, 0, Math.PI * 2);
      g.stroke();
    });
  const DIRS = [[1, 0], [0, 1], [-1, 0], [0, -1]];
  // buses: 2 to 7 traces side by side, a run, a 45° bend, another run, vias at both ends
  for (let b = 0; b < 26; b++) {
    const n = 2 + Math.floor(rnd() * 6), gap = 9 + Math.floor(rnd() * 3), w = 2.5 + rnd() * 1.5;
    const x = Math.round((rnd() * N) / 8) * 8, y = Math.round((rnd() * N) / 8) * 8;
    const [ux, uy] = DIRS[Math.floor(rnd() * 4)];
    const turn = rnd() < 0.5 ? 1 : -1;
    const [jx, jy] = [(ux - turn * uy) * Math.SQRT1_2, (uy + turn * ux) * Math.SQRT1_2];
    // the bus's middle: a run, a 45° jog, a run on the way it set out
    const r0 = 80 + rnd() * 260, r1 = 30 + rnd() * 90, r2 = 60 + rnd() * 240;
    const mid = [[x, y], [x + ux * r0, y + uy * r0]];
    mid.push([mid[1][0] + jx * r1, mid[1][1] + jy * r1]);
    mid.push([mid[2][0] + ux * r2, mid[2][1] + uy * r2]);
    // each trace beside it, kept at its spacing through the bends (mitred corners)
    const lines = Array.from({ length: n }, (_, i) => {
      const o = (i - (n - 1) / 2) * gap;
      return mid.map(([px, py], j) => {
        const seg = (k: number) => {
          const [ax, ay] = mid[k], [bx, by] = mid[k + 1];
          const l = Math.hypot(bx - ax, by - ay);
          return [-(by - ay) / l, (bx - ax) / l];
        };
        const na = seg(Math.max(0, j - 1)), nb = seg(Math.min(mid.length - 2, j));
        const nx = na[0] + nb[0], ny = na[1] + nb[1], k = (nx * na[0] + ny * na[1]) || 1;
        return [px + (nx / k) * o, py + (ny / k) * o];
      });
    });
    g.lineWidth = w;
    for (const l of lines)
      tiled((dx, dy) => {
        g.beginPath();
        l.forEach(([px, py], j) => (j ? g.lineTo(px + dx, py + dy) : g.moveTo(px + dx, py + dy)));
        g.stroke();
      });
    for (const l of lines) {
      via(l[0][0], l[0][1], 4.5);
      via(l[l.length - 1][0], l[l.length - 1][1], 4.5);
    }
  }
  // chips' footprints: pads along all four sides, a thin outline
  for (let c = 0; c < 7; c++) {
    const x = rnd() * N, y = rnd() * N, sx = 50 + rnd() * 70, sy = 40 + rnd() * 70;
    tiled((dx, dy) => {
      g.lineWidth = 1.5;
      g.strokeRect(x + dx, y + dy, sx, sy);
      for (let p = 6; p < sx - 4; p += 8) g.fillRect(x + dx + p, y + dy - 9, 4, 7), g.fillRect(x + dx + p, y + dy + sy + 2, 4, 7);
      for (let p = 6; p < sy - 4; p += 8) g.fillRect(x + dx - 9, y + dy + p, 7, 4), g.fillRect(x + dx + sx + 2, y + dy + p, 7, 4);
    });
  }
  // rows of small pads, and lone vias
  for (let r = 0; r < 14; r++) {
    const x = rnd() * N, y = rnd() * N, n = 3 + Math.floor(rnd() * 6), v = rnd() < 0.5;
    tiled((dx, dy) => {
      for (let i = 0; i < n; i++) v ? g.fillRect(x + dx, y + dy + i * 10, 9, 5) : g.fillRect(x + dx + i * 10, y + dy, 5, 9);
    });
  }
  for (let i = 0; i < 60; i++) via(rnd() * N, rnd() * N, 3 + rnd() * 2.5);
  pcb = new KeptTexture(cv);
  pcb.wrapS = pcb.wrapT = RepeatWrapping;
  pcb.minFilter = LinearMipmapLinearFilter;
  pcb.anisotropy = 4;
  return pcb;
}

/** Further out than any corner of the buildings, of the egg's shell. */
const JUT = 1.4;

/** A printed circuit board lit on a model below the front, wrapped round it (pcbTexture). */
function traced(m: Material, z: ZMorph): Material {
  const c = owned(m.clone());
  const prev = m.onBeforeCompile.bind(m);
  const key = m.customProgramCacheKey.bind(m);
  c.onBeforeCompile = (sh: WebGLProgramParametersWithUniforms, r: WebGLRenderer) => {
    prev(sh, r);
    Object.assign(sh.uniforms, { uZBase: z.base, uZClock: z.clock, uZTrace: z.trace, uZGlow: z.glow, uZPcb: { value: pcbTexture() }, uZEgg: z.egg, uZHold: z.hold, uZUp: z.up });
    sh.vertexShader = `varying vec3 vZW;\n${sh.vertexShader}`.replace('#include <project_vertex>', '#include <project_vertex>\n  vZW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = `uniform vec3 uZBase;\nuniform float uZClock;\nuniform float uZTrace;\nuniform float uZGlow;\nuniform sampler2D uZPcb;\nuniform mat4 uZEgg;\nuniform float uZHold;\nuniform float uZUp[16];\nvarying vec3 vZW;
const float Z_CURVE[${CURVE.length}] = float[](${CURVE.map((v) => v.toFixed(4)).join(', ')});
/** How far out it is, of the egg's shell once shut (1 on it). */
float zOut(vec3 q) {
  float x = clamp(atan(q.y, length(q.xz)) / 3.14159265 + 0.5, 0.0, 1.0) * ${(CURVE.length - 1).toFixed(1)};
  int i = min(int(x), ${CURVE.length - 2});
  return length(q) / mix(Z_CURVE[i], Z_CURVE[i + 1], x - float(i));
}
float zh(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
${sh.fragmentShader}`.replace(
      '#include <clipping_planes_fragment>',
      `#include <clipping_planes_fragment>
  {
    // what juts out of the egg (the corners of its foot, a screen) drawn in as its plates come round it, back out as they leave
    vec3 q = (uZEgg * vec4(vZW, 1.0)).xyz;
    int col = int(mod(atan(q.z, -q.x) / 6.28318531 * 8.0 + 8.0, 8.0));
    float up = uZUp[q.y > 0.0 ? col + 8 : col];
    if (up > 0.0 && zOut(q) > mix(${JUT.toFixed(2)}, uZHold, up)) discard;
  }`,
    ).replace(
      '#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
  {
    vec3 d = vZW - uZBase;
    // round its sides, and straight down on what faces up (its dome), so it does not swirl to a point there
    vec2 zp = vec2(atan(d.z, d.x) * max(length(d.xz), 0.6), d.y);
    vec3 zn = normalize(cross(dFdx(vZW), dFdy(vZW)));
    float tr = mix(texture2D(uZPcb, zp / ${PCB_TILE.toFixed(2)}).r, texture2D(uZPcb, d.xz / ${PCB_TILE.toFixed(2)}).r, smoothstep(0.55, 0.8, abs(zn.y)));
    // a ragged front: a tile at a time a little ahead or behind
    tr *= step(zp.y + 0.25 * zh(floor(zp / 0.4)), uZTrace - uZBase.y);
    // the copper dulled, a signal running along it now and then
    float run = smoothstep(0.9, 1.0, sin(zp.x * 3.0 + zp.y * 2.0 - uZClock * 4.0));
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.45 + vec3(0.06, 0.12, 0.07), tr * uZGlow);
    totalEmissiveRadiance += vec3(0.25, 1.0, 0.45) * (0.55 + 0.6 * run) * tr * uZGlow;
  }`,
    );
  };
  c.customProgramCacheKey = () => `${key()}-z09pcb`;
  return c;
}

/** Starts it: `oldBody` the Intelligence's model in `root`, `pivot` the Suprême's (its body inside), just added to `root`; `r` the building's radius. */
/** `kind`: what it becomes, for its egg's paint; `grow`: the egg widened and heightened past its fit by these factors, for a building whose parts reach far out at its
 * top (the Pod's crane arm, the Pod supérieur's crown: the user 20/12, « La coque n'est pas assez grande pour contenir le
 * pod initial et son bras et le pod supérieur »). */
export function zmorphStart(root: Object3D, oldBody: Object3D, pivot: Object3D, r: number, earth: Color, kind: string, grow: readonly [number, number] = [1, 1], debris = 1): ZMorph {
  root.updateMatrixWorld(true);
  // (its own materials, before the traces are laid on them)
  const skin = oldBody.clone();
  const shell = new ZShell(pivot, r, root);
  root.add(shell.mesh);
  const z: ZMorph = { oldBody, pivot, shell, lit: { value: 0 }, lo: -0.4, hi: 0, base: { value: root.getWorldPosition(new Vector3()) }, clock: { value: 0 }, trace: { value: -1e4 }, glow: { value: 1 }, saved: [], traced: [], egg: { value: new Matrix4() }, hold: { value: eggHold(kind) }, up: { value: new Float32Array(16) }, glows: [], dust: new ZDust(root, earth), rose: Array<number>(8).fill(0), shut: 0, owed: Array<number>(8).fill(0), debris, warm: new Group() };
  z.warm.scale.setScalar(1e-3);
  z.warm.userData.noPick = true;
  root.add(z.warm);
  const back = root.matrixWorld.clone().invert();
  const v = new Vector3();
  for (const [body, old] of [[oldBody, true], [pivot, false]] as const)
    body.traverse((o) => {
      const mesh = o as Mesh;
      if (!mesh.isMesh) return;
      if ([mesh.material].flat().some(isOwn)) return void z.glows.push([mesh, old]);
      z.saved.push([mesh, mesh.material]);
      if (!old) {
        const w = new Mesh(mesh.geometry, mesh.material);
        w.frustumCulled = false;
        z.warm.add(w);
      }
      const lit = Array.isArray(mesh.material) ? mesh.material.map((m) => traced(m, z)) : traced(mesh.material, z);
      z.traced.push(...[lit].flat());
      if (old) {
        // the one in sight keeps its own till these have been drawn, tiny, once: the building was gone from the picture
        // while their programs compiled (render/firstdraw.ts)
        const w = new Mesh(mesh.geometry, lit);
        w.receiveShadow = mesh.receiveShadow;
        w.frustumCulled = false;
        // (out of sight meanwhile, all of it is grey, these too (views.ts toGhost): not over the grey, but once it is seen again)
        w.onAfterRender = () => {
          if (w.material !== lit) return;
          mesh.material = lit;
          w.visible = false;
        };
        z.warm.add(w);
      } else mesh.material = lit;
      const pos = mesh.geometry.getAttribute('position');
      for (let i = 0; i < pos.count; i += 50) z.hi = Math.max(z.hi, v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld).applyMatrix4(back).y);
    });
  // just round both at their foot and just over the Suprême, its bowl half sunk in the ground (SEAT): widened and
  // heightened apart, so it keeps close to the building
  // (not the lights laid on it, a lamp's beam turning (unitfx.ts): two of a kind would have eggs of two sizes)
  const box = new Box3(), part = new Box3();
  for (const body of [oldBody, pivot])
    body.traverse((o) => {
      const g = (o as Mesh).geometry as BufferGeometry | undefined;
      if (!g || o.userData.noPick) return;
      if (!g.boundingBox) g.computeBoundingBox();
      box.union(part.copy(g.boundingBox!).applyMatrix4(o.matrixWorld));
    });
  box.applyMatrix4(back);
  const half = Math.max(box.max.x, -box.min.x, box.max.z, -box.min.z);
  const tall = (z.hi + 0.1) / (SEAT + 1.2);
  shell.mesh.scale.set(half * 1.2 * grow[0], tall * grow[1], half * 1.2 * grow[0]);
  pivot.visible = false;
  z.paint = paintEgg(shell.mesh, skin, kind, z.lit, z.warm);
  return z;
}

/** How high the egg's waist stands, of its size: low, its bowl sunk, so it is wide where the building meets the ground. */
const SEAT = 0.3;

const S = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** How far shut its plates are when they meet: the last of their way is too slow and too small to be seen. */
const MEET = 0.985;

/** One frame at the morph's progress p (0..1); dt for its lights. `root` is the view's root. */
export function zmorphStep(z: ZMorph, p: number, dt: number, root: Object3D): void {
  z.clock.value += dt;
  root.getWorldPosition(z.base.value);
  // the traces climb it over the first third; on the new one, they die out as the egg sinks off it
  z.trace.value = z.base.value.y + z.lo + (z.hi - z.lo + 0.6) * S(p, 0, 0.3);
  z.glow.value = 1 - S(p, 0.8, 1);
  // the egg: up out of the ground, plates splayed; shut; held while the building changes in it; sunk back
  // each column of plates comes up slowly on its own, one after another round it, and goes back down the same way
  const order = [0, 4, 2, 6, 1, 5, 3, 7];
  const rise = (i: number) => {
    const o = order.indexOf(i) / 8;
    return Math.min(S(p, 0.12 + 0.2 * o, 0.32 + 0.2 * o), 1 - S(p, 0.72 + 0.12 * o, 0.86 + 0.12 * o));
  };
  z.lit.value = S(p, 0.5, 0.75);
  const close = Math.min(S(p, 0.5, 0.62), 1 - S(p, 0.68, 0.74));
  z.shell.drive(rise, close, S(p, 0.5, 0.75), dt, SEAT);
  z.shell.mesh.updateWorldMatrix(true, false);
  z.egg.value.copy(z.shell.mesh.matrixWorld).invert();
  for (let i = 0; i < 8; i++) {
    z.up.value[i] = S(rise(i), 0.35, 0.75);
    z.up.value[i + 8] = Math.min(z.up.value[i], close);
  }
  // where a column of plates moves through the ground: earth thrown up and dust (the user 19/12: « de la fumée ou de
  // l'éjection de débris lorsque les pans sortent et rentrent du sol »), as much as it moved
  const at = new Vector3(), out = new Vector3(), along = new Vector3();
  for (let i = 0; i < 8; i++) {
    const f = rise(i);
    z.owed[i] += Math.abs(f - z.rose[i]) * (isLite() ? 20 : 40);
    z.rose[i] = f;
    if (z.owed[i] < 1) continue;
    const n = Math.floor(z.owed[i]);
    z.owed[i] -= n;
    z.shell.foot(i, at);
    out.copy(at).setY(0).normalize();
    along.set(-out.z, 0, out.x);
    z.dust.emit(at, out, along, at.length() * 0.6, Math.round(n * z.debris), Math.max(1, Math.round(n * 0.4)));
  }
  // its plates meet: dust squeezed out all along their joints (the user 23/12: « ajoute un coup de fumée de poussière sur
  // les fentes de l'oeuf lorsque les pans se rejoignent d'un coup »)
  if (z.shut < MEET && close >= MEET) {
    const { scale, position } = z.shell.mesh, n = isLite() ? 10 : 18, foot = -Math.asin(Math.min(1, SEAT / 0.9));
    for (let i = 0; i < 8; i++) {
      // not behind it, where the egg hides them
      eggSeam(i, 0, out).transformDirection(root.matrixWorld);
      if (out.x * Math.sin(YAW) + out.z * Math.cos(YAW) < -0.4) continue;
      for (let k = 0; k < n; k++) {
        eggSeam(i, foot + ((k + 0.5) / n) * (Math.PI / 2 - 0.12 - foot), at).multiply(scale);
        out.copy(at).normalize();
        z.dust.squeeze(at.add(position), out, along.set(-out.z, 0, out.x).normalize(), scale.x);
      }
    }
  }
  z.shut = close;
  z.dust.step(dt);
  const swapped = p >= 0.64;
  z.oldBody.visible = !swapped;
  z.pivot.visible = swapped;
  for (const [o, old] of z.glows) o.visible = old ? !swapped : swapped;
}

/** Ends it (morph done or given up): the materials back, the egg gone, the old one shown; its dust too, unless `keepDust`
 * (the caller then steps it till it has settled, ZDust.idle, and disposes of it). */
export function zmorphEnd(z: ZMorph, keepDust = false): void {
  for (const [mesh, m] of z.saved) mesh.material = m;
  for (const m of z.traced) m.dispose();
  for (const [o] of z.glows) o.visible = true;
  z.shell.dispose();
  z.paint?.forEach((m) => m.dispose());
  if (!keepDust) z.dust.dispose();
  z.warm.removeFromParent();
  z.oldBody.visible = true;
  z.pivot.visible = true;
}
