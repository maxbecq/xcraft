import { DoubleSide, Mesh, NormalBlending, type Object3D, PlaneGeometry, ShaderMaterial } from 'three';

/**
 * An Obélisque called down by Projection spatiale (Adrien 22/12, backlog 547: « Le rayon de construction doit "tomber du
 * ciel" »): an upright shaft in the gold of the Obélisques' own construction shafts (power.ts), poured from the sky onto
 * the site while it materialises, its matter falling down it, and the light it throws on the ground. Render only.
 */
const HEIGHT = 34; // its top out of any view
const HALF = 1.5; // half its width, its haze's edge
const POOL = 3.6;

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) { return 0.5 * noise(p) + 0.3 * noise(p * 2.1 + 3.7) + 0.2 * noise(p * 4.3 + 7.1); }
`;

const common = { transparent: true, depthWrite: false, side: DoubleSide, blending: NormalBlending, premultipliedAlpha: true } as const;

/** The shaft: a plane turned to the camera about its axis; the mesh's x scale is how lit it is, its y scale its height. */
export const skyShaft = (): ShaderMaterial => new ShaderMaterial({
  ...common,
  uniforms: { uT: { value: 0 } },
  vertexShader: /* glsl */ `
    varying vec2 vAt; // across (-1..1), up from its foot (tiles)
    varying float vK, vSeed;
    void main() {
      vec4 o = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      vK = modelMatrix[0][0];
      vSeed = fract(o.x * 0.37 + o.z * 0.61) * 40.0;
      float up = position.y + 0.5;
      vec3 p = o.xyz + vec3(0.0, up * modelMatrix[1][1], 0.0);
      vec3 side = normalize(cross(vec3(0.0, 1.0, 0.0), cameraPosition - p));
      vAt = vec2(position.x * 2.0, up * modelMatrix[1][1]);
      gl_Position = projectionMatrix * viewMatrix * vec4(p + side * vAt.x * ${HALF.toFixed(2)}, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uT;
    varying vec2 vAt;
    varying float vK, vSeed;
    ${NOISE}
    void main() {
      float y = vAt.y;
      // its axis wavers, its width swells and pinches, all of it running down
      float bend = (noise(vec2(y * 0.5 + uT * 2.6, vSeed)) - 0.5) * 0.16 + (noise(vec2(y * 1.7 + uT * 6.0, vSeed + 9.0)) - 0.5) * 0.08;
      float wide = 0.75 + 0.5 * noise(vec2(y * 0.8 + uT * 5.0, vSeed + 4.0));
      float x = (vAt.x - bend) / (wide * (0.35 + 0.65 * vK));
      float fall = fbm(vec2(x * 5.0 + vSeed, y * 0.7 + uT * 7.0));
      float fine = noise(vec2(x * 16.0 + vSeed, y * 1.6 + uT * 15.0));
      float beat = 0.88 + 0.24 * noise(vec2(uT * 11.0, vSeed));
      float core = exp(-x * x * 80.0) * (0.35 + 0.8 * fine);
      float body = exp(-x * x * 14.0) * smoothstep(0.25, 0.75, fall) * (0.7 + 0.5 * fine);
      float haze = exp(-x * x * 3.2) * smoothstep(1.0, 0.7, abs(vAt.x)) * (0.3 + 0.6 * fall);
      vec3 c = vec3(1.0, 0.97, 0.86) * core * 0.6 + vec3(1.0, 0.66, 0.2) * body * 0.85 + vec3(0.85, 0.45, 0.1) * haze * 0.16;
      // a gold bed, or it washes out on pale ground
      float a = clamp(core * 0.7 + body * 0.55 + haze * 0.1, 0.0, 1.0);
      float k = vK * beat * smoothstep(0.0, 0.5, y);
      gl_FragColor = vec4(c, a) * k;
    }`,
});

/** The light it throws on the ground round its foot. */
export const skyPool = (): ShaderMaterial => new ShaderMaterial({
  ...common,
  uniforms: { uT: { value: 0 } },
  vertexShader: /* glsl */ `
    varying vec2 vAt;
    varying float vK;
    void main() {
      vAt = position.xy * 2.0;
      vec4 o = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      vK = modelMatrix[1][1];
      gl_Position = projectionMatrix * viewMatrix * vec4(o.xyz + vec3(vAt.x, 0.0, vAt.y) * ${POOL.toFixed(2)}, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    uniform float uT;
    varying vec2 vAt;
    varying float vK;
    ${NOISE}
    void main() {
      float r = length(vAt);
      float ripple = fbm(vec2(atan(vAt.y, vAt.x) * 2.0, r * 4.0 - uT * 2.5));
      float light = exp(-r * r * 4.5) * smoothstep(1.0, 0.75, r) * (0.55 + 0.7 * ripple) * (0.85 + 0.3 * noise(vec2(uT * 11.0, 2.0)));
      gl_FragColor = vec4(vec3(1.0, 0.72, 0.3) * light * 0.5, light * 0.15) * vK;
    }`,
});

/** One shaft and its light on the ground: it comes down on the site, stands, and thins away. */
export class SkyBeam {
  private static readonly plane = new PlaneGeometry(1, 1);
  private readonly shaft: Mesh;
  private readonly pool: Mesh;
  private down = 0; // 0 in the sky, 1 on the ground
  private k = 0.02;
  live = true;

  constructor(parent: Object3D, private readonly x: number, private readonly y: number, private readonly z: number, shaft: ShaderMaterial, pool: ShaderMaterial) {
    this.shaft = new Mesh(SkyBeam.plane, shaft);
    this.pool = new Mesh(SkyBeam.plane, pool);
    this.pool.position.set(x, y + 0.08, z);
    this.pool.renderOrder = 2;
    this.shaft.renderOrder = 9;
    this.shaft.frustumCulled = this.pool.frustumCulled = false;
    parent.add(this.shaft, this.pool);
    this.step(0);
  }

  /** One frame; false once it is gone. */
  step(dt: number): boolean {
    this.down = Math.min(1, this.down + dt / 0.45);
    this.k = Math.max(0, Math.min(1, this.k + (this.live ? dt / 0.3 : -dt / 0.6)));
    const h = HEIGHT * Math.max(0.01, this.down * this.down);
    this.shaft.position.set(this.x, this.y + HEIGHT - h, this.z);
    this.shaft.scale.set(Math.max(1e-3, this.k), h, 1);
    this.pool.scale.setScalar(Math.max(1e-3, this.down < 1 ? 0 : this.k));
    if (this.live || this.k > 0) return true;
    this.shaft.removeFromParent();
    this.pool.removeFromParent();
    return false;
  }
}
