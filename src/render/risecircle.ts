import { AdditiveBlending, CylinderGeometry, DoubleSide, Mesh, MathUtils, PlaneGeometry, type Scene, ShaderMaterial, type Vector3 } from 'three';

/**
 * Isis's Résurrection light (the user 06/12, after a sheet of magic circles, its right-hand columns with vertical rays;
 * then « pas besoin des cercles oranges. Le cylindre de rayons blancs/bleu suffit. A la limite, une légère onde de halo
 * d'impact qui s'élargit vite au moment de l'apparition du cylindre »): a column of white and pale blue vertical rays
 * rising round the soldier, fading upward, and as it appears a soft wave of halo on the ground, widening fast and gone.
 * Two meshes, both with the ground (the fx pass did not show the column), each its own small shader material, freed
 * when it ends.
 */
const NOISE = /* glsl */ `
float rcH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float rcN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(rcH(i), rcH(i + vec2(1, 0)), f.x), mix(rcH(i + vec2(0, 1)), rcH(i + vec2(1, 1)), f.x), f.y); }
const vec3 WHITE = vec3(0.95, 0.97, 1.0);
const vec3 BLUE = vec3(0.45, 0.72, 1.0);
`;

const VERT = /* glsl */ `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/** The wave: a soft ring of light with a faint glow inside it. */
const WAVE = /* glsl */ `uniform float uK; uniform float uTime; varying vec2 vUv;
${NOISE}
void main() {
  float r = length((vUv - 0.5) * 2.0);
  float ring = exp(-pow((r - 0.82) / 0.1, 2.0));
  float inside = (1.0 - smoothstep(0.0, 0.85, r)) * 0.25;
  gl_FragColor = vec4((BLUE * ring + WHITE * inside) * uK * (1.0 - smoothstep(0.92, 1.0, r)), 1.0);
}`;

const COLUMN = /* glsl */ `uniform float uK; uniform float uTime; varying vec2 vUv;
${NOISE}
void main() {
  // Rays: noise stretched up the wall, drifting upward; a thin bright one now and then.
  float n = rcN(vec2(vUv.x * 42.0, vUv.y * 1.4 - uTime * 1.3));
  float rays = 0.06 + 2.4 * pow(n, 3.0) + 0.8 * pow(rcN(vec2(vUv.x * 90.0, 3.0 - uTime * 0.6)), 8.0);
  float fade = pow(1.0 - vUv.y, 1.7) * smoothstep(0.0, 0.06, vUv.y);
  vec3 c = mix(BLUE, WHITE, 0.3 + 0.6 * n) * rays + BLUE * 0.5 * pow(1.0 - vUv.y, 4.0);
  gl_FragColor = vec4(c * fade * uK * 0.42, 1.0);
}`;

type Raise = { wave: Mesh; column: Mesh; waveM: ShaderMaterial; columnM: ShaderMaterial; age: number; life: number; R: number; H: number };

const material = (frag: string, column: boolean) =>
  new ShaderMaterial({
    vertexShader: VERT,
    fragmentShader: frag,
    uniforms: { uK: { value: 0 }, uTime: { value: Math.random() * 10 } },
    blending: AdditiveBlending,
    transparent: true,
    depthWrite: false,
    ...(column ? { side: DoubleSide } : {}),
    toneMapped: false,
  });

/** Seconds the wave takes to widen and go. */
const WAVE_S = 0.4;

export class RaiseCircles {
  private readonly live: Raise[] = [];
  private readonly discGeo = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  private readonly columnGeo = new CylinderGeometry(1.12, 1, 1, 48, 1, true).translate(0, 0.5, 0);

  constructor(private readonly ground: Scene) {}

  /** A column of radius R, H tall, at `at` (ground), for `life` seconds, its wave widening to 2.5 R. */
  add(at: Vector3, R: number, H: number, life: number): void {
    const waveM = material(WAVE, false);
    const wave = new Mesh(this.discGeo, waveM);
    wave.position.copy(at).setY(at.y + 0.06);
    wave.renderOrder = 2;
    const columnM = material(COLUMN, true);
    const column = new Mesh(this.columnGeo, columnM);
    column.position.copy(at).setY(at.y + 0.02);
    column.renderOrder = 3;
    this.ground.add(wave, column);
    this.live.push({ wave, column, waveM, columnM, age: 0, life, R, H });
  }

  step(dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const c = this.live[i];
      c.age += dt;
      if (c.age >= c.life) {
        c.wave.removeFromParent();
        c.column.removeFromParent();
        c.waveM.dispose();
        c.columnM.dispose();
        this.live.splice(i, 1);
        continue;
      }
      // The column opens out fast, holds, fades over its last third, shooting up; the wave out and gone at its start.
      const open = 0.35 + 0.65 * MathUtils.smootherstep(c.age, 0, 0.3);
      c.column.scale.set(c.R * 0.62 * open, c.H * MathUtils.smootherstep(c.age, 0.05, 0.5), c.R * 0.62 * open);
      c.columnM.uniforms.uK.value = MathUtils.smoothstep(c.age, 0, 0.15) * (1 - MathUtils.smoothstep(c.age, c.life * 0.65, c.life));
      const w = Math.min(1, c.age / WAVE_S);
      c.wave.visible = w < 1;
      c.wave.scale.setScalar(c.R * 5 * (0.15 + 0.85 * (1 - (1 - w) ** 3)));
      c.waveM.uniforms.uK.value = 0.55 * (1 - w) ** 1.5;
      c.columnM.uniforms.uTime.value += dt;
    }
  }
}
