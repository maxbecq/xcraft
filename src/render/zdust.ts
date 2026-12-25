import { BufferAttribute, Color, DodecahedronGeometry, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry, InstancedMesh, Matrix4, Mesh, MeshStandardMaterial, Quaternion, ShaderMaterial, Vector3, type Object3D } from 'three';
import { owned } from './models';
import { isLite } from './textures';

/**
 * Smoke and debris where the Z egg's plates come up out of the ground and go back into it (backlog 254, the user
 * 19/12 on the 09: « il faudrait de la fumée ou de l'éjection de débris lorsque les pans sortent et rentrent du sol »).
 * Debris: chips of the local earth and stone, lit as the ground, thrown up and out, falling back and lying a moment
 * before sinking away. Smoke: puffs of the same earth's dust, swelling, drifting out and up, thinning; it covers what
 * is behind it and does not glow (matter, not light). In the view's root frame, from the ground (y 0). Render only.
 */

// Enough for the quickest egg, a Pod's (zmorph.test.ts): one still in the air was taken back for the next, and vanished.
const debris = () => (isLite() ? 190 : 360);
const puffs = () => (isLite() ? 190 : 360);
const G = 9;

type Chip = { p: Vector3; v: Vector3; axis: Vector3; turn: number; size: number; age: number; rest: number };
type Puff = { p: Vector3; v: Vector3; size: number; age: number; life: number; drag: number; thick: number };

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

export class ZDust {
  readonly group = new Group();
  private readonly debris: InstancedMesh;
  private readonly smoke: Mesh;
  private readonly chips: (Chip | undefined)[];
  private readonly puffs: (Puff | undefined)[];
  private nextChip = 0;
  private nextPuff = 0;
  /** Per puff: its place; and its size, opacity and a seed for its shape (1 more: it thins out by the ground, not cut by it). */
  private readonly iPos: InstancedBufferAttribute;
  private readonly iLook: InstancedBufferAttribute;

  /** `earth`: the ground's colour there. `quick`: a small puff over within a second (a building site's, sites.ts). */
  constructor(root: Object3D, earth: Color, private readonly quick = false) {
    this.chips = Array(quick ? 48 : debris());
    this.puffs = Array(quick ? 48 : puffs());
    this.group.name = 'fx_zdust';
    this.group.userData.noPick = true;
    const rock = owned(new MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0, flatShading: true }));
    this.debris = new InstancedMesh(new DodecahedronGeometry(1, 0), rock, this.chips.length);
    this.debris.instanceMatrix.setUsage(DynamicDrawUsage);
    this.debris.castShadow = true;
    this.debris.frustumCulled = false;
    this.debris.userData.noAo = true;
    this.debris.userData.noPick = true;
    const c = new Color(), stone = new Color(0.32, 0.31, 0.3), none = new Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < this.chips.length; i++) {
      // the earth's own colour, some darker clods, some grey stone
      this.debris.setColorAt(i, c.copy(earth).multiplyScalar(0.55 + 0.35 * rnd()).lerp(stone, rnd() < 0.3 ? 0.7 : 0));
      this.debris.setMatrixAt(i, none);
    }

    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    this.iPos = new InstancedBufferAttribute(new Float32Array(this.puffs.length * 3), 3).setUsage(DynamicDrawUsage);
    this.iLook = new InstancedBufferAttribute(new Float32Array(this.puffs.length * 3), 3).setUsage(DynamicDrawUsage);
    g.setAttribute('iPos', this.iPos);
    g.setAttribute('iLook', this.iLook);
    g.instanceCount = this.puffs.length;
    const m = owned(new ShaderMaterial({
      uniforms: { uDust: { value: earth.clone().lerp(new Color(0.85, 0.82, 0.76), 0.15).multiplyScalar(0.85) } },
      transparent: true,
      depthWrite: false,
      vertexShader: `attribute vec3 iPos;
        attribute vec3 iLook;
        varying vec2 vC;
        varying float vA;
        varying float vSeed;
        varying float vUp;
        void main() {
          vC = position.xy;
          vUp = iLook.z < 1.0 ? 1.0 : (iPos.y + position.y * iLook.x * viewMatrix[1].y) * 4.0;
          vA = iLook.y;
          vSeed = iLook.z;
          vec4 mv = modelViewMatrix * vec4(iPos, 1.0);
          mv.xy += position.xy * iLook.x * length(modelMatrix[0].xyz);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: `uniform vec3 uDust;
        varying vec2 vC;
        varying float vA;
        varying float vSeed;
        varying float vUp;
        float h(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
        float n(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        void main() {
          if (vA <= 0.003) discard;
          // a ragged blot: its edge broken by noise, thicker in its middle
          vec2 q = vC * 2.2 + vSeed * 17.0;
          float edge = length(vC) + 0.35 * (n(q) - 0.5) + 0.2 * (n(q * 2.3) - 0.5);
          float a = smoothstep(1.0, 0.35, edge) * vA * smoothstep(0.0, 1.0, vUp);
          if (a <= 0.003) discard;
          // lit from above: lighter on top, shaded under
          vec3 c = uDust * (0.72 + 0.38 * (vC.y * 0.5 + 0.5)) * (0.9 + 0.2 * n(q * 1.7));
          gl_FragColor = vec4(c, a);
          #include <colorspace_fragment>
        }`,
    }));
    m.name = 'zdustpuffs';
    this.smoke = new Mesh(g, m);
    this.smoke.frustumCulled = false;
    this.smoke.userData.noPick = true;
    this.smoke.userData.noAo = true;
    this.smoke.renderOrder = 2;
    this.group.add(this.debris, this.smoke);
    root.add(this.group);
  }

  /** Throws up debris and smoke along the ground from `at`, `out` the way out from the egg, `along` its rim's tangent, over `width`. */
  emit(at: Vector3, out: Vector3, along: Vector3, width: number, chips: number, puffs: number): void {
    for (let i = 0; i < chips; i++) {
      const p = at.clone().addScaledVector(along, (rnd() - 0.5) * width).setY(0.03);
      const v = out.clone().multiplyScalar(0.6 + 1.6 * rnd()).addScaledVector(along, (rnd() - 0.5) * 0.8).setY(1.4 + 2.6 * rnd()).multiplyScalar(this.quick ? 0.55 : 1);
      const axis = new Vector3(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).normalize();
      this.chips[this.nextChip] = { p, v, axis, turn: 6 + 10 * rnd(), size: 0.035 + 0.08 * rnd() ** 2, age: 0, rest: 0 };
      this.nextChip = (this.nextChip + 1) % this.chips.length;
    }
    for (let i = 0; i < puffs; i++) {
      const p = at.clone().addScaledVector(along, (rnd() - 0.5) * width).addScaledVector(out, 0.1).setY(0.1 + 0.15 * rnd());
      const v = out.clone().multiplyScalar(0.3 + 0.5 * rnd()).addScaledVector(along, (rnd() - 0.5) * 0.4).setY(0.35 + 0.5 * rnd());
      this.puffs[this.nextPuff] = { p, v, size: 0.22 + 0.2 * rnd(), age: 0, life: (1.8 + 1.6 * rnd()) * (this.quick ? 0.27 : 1), drag: 1.2, thick: 0.55 };
      this.nextPuff = (this.nextPuff + 1) % this.puffs.length;
    }
  }

  /** A brief puff squeezed out of the joint of two plates at `at`: `out` the way out from the egg, `across` the joint, `r` the egg's radius. */
  squeeze(at: Vector3, out: Vector3, across: Vector3, r: number): void {
    // some shot out, the others left hanging on the joint
    const far = rnd() < 0.45 ? 1 : 0.25;
    const v = out.clone().multiplyScalar(0.6 + 1.2 * rnd()).addScaledVector(across, (rnd() - 0.5) * 1.3).multiplyScalar(r * far);
    this.puffs[this.nextPuff] = { p: at.clone().addScaledVector(out, 0.04 * r), v, size: (0.05 + 0.04 * rnd()) * r * (isLite() ? 1.25 : 1), age: 0, life: 1 + 1.3 * rnd(), drag: 3.5, thick: 0.95 };
    this.nextPuff = (this.nextPuff + 1) % this.puffs.length;
  }

  step(dt: number): void {
    const m = new Matrix4(), q = new Quaternion(), s = new Vector3(), at = new Vector3();
    this.chips.forEach((c, i) => {
      if (!c) return;
      c.age += dt;
      if (!c.rest) {
        c.v.y -= G * dt;
        c.p.addScaledVector(c.v, dt);
        if (c.p.y <= c.size * 0.6) {
          // lands: the quick ones bounce a little, then it lies
          c.p.y = c.size * 0.6;
          if (c.v.y < -2.5) (c.v.y *= -0.3), c.v.multiplyScalar(0.5);
          else c.rest = c.age;
        }
      }
      // lies a moment, then sinks into the ground
      const sink = c.rest ? Math.max(0, c.age - c.rest - (this.quick ? 0.1 : 1.2)) * (this.quick ? 0.7 : 0.08) : 0;
      if (sink > c.size * 1.5) {
        this.chips[i] = undefined;
        return void this.debris.setMatrixAt(i, m.makeScale(0, 0, 0));
      }
      q.setFromAxisAngle(c.axis, c.turn * (c.rest || c.age));
      this.debris.setMatrixAt(i, m.compose(at.copy(c.p).setY(c.p.y - sink), q, s.setScalar(c.size)));
    });
    this.debris.instanceMatrix.needsUpdate = true;
    const pos = this.iPos.array as Float32Array, look = this.iLook.array as Float32Array;
    this.puffs.forEach((p, i) => {
      if (p && (p.age += dt) >= p.life) this.puffs[i] = p = undefined;
      if (!p) return void look.fill(0, i * 3, i * 3 + 3);
      const k = p.age / p.life;
      p.v.multiplyScalar(Math.exp(-dt * p.drag));
      p.p.addScaledVector(p.v, dt);
      pos.set([p.p.x, p.p.y, p.p.z], i * 3);
      look.set([p.size * (1 + 2.2 * Math.sqrt(k)), p.thick * Math.min(1, p.age / (p.drag > 2 ? 0.05 : 0.15)) * (1 - k) ** 1.5, ((i * 0.618) % 1) + (p.drag > 2 ? 1 : 0)], i * 3);
    });
    this.iPos.needsUpdate = this.iLook.needsUpdate = true;
  }

  /** No debris left lying and no smoke left in the air. */
  get idle(): boolean {
    return this.chips.every((c) => !c) && this.puffs.every((p) => !p);
  }

  dispose(): void {
    this.group.removeFromParent();
    this.debris.geometry.dispose();
    (this.debris.material as MeshStandardMaterial).dispose();
    this.debris.dispose();
    this.smoke.geometry.dispose();
    (this.smoke.material as ShaderMaterial).dispose();
  }
}
