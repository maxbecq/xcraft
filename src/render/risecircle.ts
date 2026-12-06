import { AdditiveBlending, CylinderGeometry, DoubleSide, Mesh, MathUtils, PlaneGeometry, type Scene, ShaderMaterial, type Vector3 } from 'three';

/**
 * Isis's Résurrection circle (the user 06/12, after a sheet of magic circles, its right-hand columns: « une animation
 * mieux travaillée … notamment ceux de droite avec des rayons verticaux »): a disc of light on the ground, two soft
 * rings with a band of energy turning between them, a strong halo, and over it a column of vertical rays rising, fading
 * upward, in Isis's gold and turquoise. Two meshes a circle, both with the ground (the fx pass did not show the column), each its
 * own small shader material, freed when it ends.
 */
const NOISE = /* glsl */ `
float rcH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rcN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rcH(i), rcH(i + vec2(1, 0)), f.x), mix(rcH(i + vec2(0, 1)), rcH(i + vec2(1, 1)), f.x), f.y); }
const vec3 GOLD = vec3(1.0, 0.62, 0.12);
const vec3 TURQ = vec3(0.05, 0.85, 0.75);
`;

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

const DISC = /* glsl */ `uniform float uK; uniform float uTime; varying vec2 vUv;
${NOISE}
void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p), a = atan(p.y, p.x) / 6.2832;
  // The band of energy between the rings: noise wound round the circle, turning, flowing outward.
  float swirl = rcN(vec2(a * 14.0 + uTime * 1.6, r * 6.0 - uTime * 2.2)) * rcN(vec2(a * 9.0 - uTime * 0.9, r * 3.0 + 7.0));
  float band = smoothstep(0.5, 0.62, r) * smoothstep(0.92, 0.8, r) * (0.25 + 2.2 * swirl * swirl);
  float outer = exp(-pow((r - 0.86) / 0.035, 2.0));
  float inner = exp(-pow((r - 0.56) / 0.025, 2.0)) * (0.6 + 0.4 * sin(a * 6.2832 * 12.0 + uTime * 3.0));
  float heart = (1.0 - smoothstep(0.0, 0.85, r)) * 0.45;
  float halo = exp(-pow((r - 0.86) / 0.16, 2.0)) * 0.4;
  vec3 c = GOLD * (outer * 1.3 + band + halo) + TURQ * (inner + heart + band * 0.35);
  gl_FragColor = vec4(c * 0.4 * uK * (1.0 - smoothstep(0.94, 1.0, r)), 1.0);
}`;

const COLUMN = /* glsl */ `uniform float uK; uniform float uTime; varying vec2 vUv;
${NOISE}
void main() {
  // Rays: noise stretched up the wall, drifting upward; a thin bright one now and then.
  float n = rcN(vec2(vUv.x * 42.0, vUv.y * 1.4 - uTime * 1.3));
  float rays = 0.06 + 2.4 * pow(n, 3.0) + 0.8 * pow(rcN(vec2(vUv.x * 90.0, 3.0 - uTime * 0.6)), 8.0);
  float fade = pow(1.0 - vUv.y, 1.7) * smoothstep(0.0, 0.06, vUv.y);
  vec3 c = mix(TURQ, GOLD, 0.35 + 0.5 * n) * rays + TURQ * 0.5 * pow(1.0 - vUv.y, 4.0);
  gl_FragColor = vec4(c * fade * uK * 0.42, 1.0);
}`;

type Circle = { disc: Mesh; column: Mesh | undefined; mats: ShaderMaterial[]; age: number; life: number; R: number; H: number };

const material = (frag: string, column: boolean) =>
  new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: frag,
    uniforms: { uK: { value: 0 }, uTime: { value: Math.random() * 10 } },
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    side: column ? DoubleSide : undefined,
    toneMapped: false,
  });

export class RaiseCircles {
  private readonly live: Circle[] = [];
  private readonly discGeo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private readonly columnGeo = new CylinderGeometry(1.12, 1, 1, 48, 1, true).translate(0, 0.5, 0);

  constructor(private readonly ground: Scene) {}

  /** A circle of radius R at `at` (ground), its column H tall (0: none), for `life` seconds. */
  add(at: Vector3, R: number, H: number, life: number): void {
    const dm = material(DISC, false);
    const disc = new Mesh(this.discGeo, dm);
    disc.position.copy(at).setY(at.y + 0.06);
    disc.renderOrder = 2;
    this.ground.add(disc);
    const mats = [dm];
    let column: Mesh | undefined;
    if (H > 0) {
      const cm = material(COLUMN, true);
      column = new Mesh(this.columnGeo, cm);
      column.position.copy(at).setY(at.y + 0.02);
      column.renderOrder = 3;
      this.ground.add(column);
      mats.push(cm);
    }
    this.live.push({ disc, column, mats, age: 0, life, R, H });
  }

  step(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const c = this.live[i];
      c.age += dt;
      if (c.age >= c.life) {
        c.disc.removeFromParent();
        c.column?.removeFromParent();
        for (const m of c.mats) m.dispose();
        this.live.splice(i, 1);
        continue;
      }
      // Opens out fast, holds, fades over its last third; the column shoots up behind the disc.
      const k = MathUtils.smoothstep(c.age, 0, 0.15) * (1 - MathUtils.smoothstep(c.age, c.life * 0.65, c.life));
      const open = 0.35 + 0.65 * MathUtils.smootherstep(c.age, 0, 0.3);
      c.disc.scale.setScalar(c.R * 2 * open);
      if (c.column) c.column.scale.set(c.R * 0.62 * open, c.H * MathUtils.smootherstep(c.age, 0.05, 0.5), c.R * 0.62 * open);
      for (const m of c.mats) {
        m.uniforms.uK.value = k;
        m.uniforms.uTime.value += dt;
      }
    }
  }
}
