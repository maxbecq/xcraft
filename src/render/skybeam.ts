import { type Camera, DoubleSide, MathUtils, Mesh, NormalBlending, type Object3D, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { NOISE } from './glsl';

/**
 * An Obélisque called down by Projection spatiale (Adrien 22/12, backlog 547: « Le rayon de construction doit "tomber du
 * ciel" »): an upright shaft in the gold of the Obélisques' own construction shafts (power.ts), poured from the sky onto
 * the site while it materialises, its matter falling down it, and the light it throws on the ground. Render only.
 */
const HEIGHT = 34; // where it falls from; drawn on up to the screen's top edge and past it (reach)
/** An Obélisque's tip above its foot. */
export const OBELISK_TOP = 6.6;
const HALF = 1.5; // half its width, its haze's edge
/** Zoomed far out it gets no thinner on the screen than this share of its height (backlog 689, the user, 28/12: « que le
 * rayon ait une taille minimale en cas de fort dézoom »): its width where 120 tiles show, the board he chose. */
const THIN = (2 * HALF) / 120;
const POOL = 3.6;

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
      vec3 side = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]); // across the screen, wherever the site is on it
      float half_ = max(${HALF.toFixed(2)}, ${THIN.toFixed(4)} / projectionMatrix[1][1]);
      vAt = vec2(position.x * 2.0, up * modelMatrix[1][1]);
      gl_Position = projectionMatrix * viewMatrix * vec4(p + side * vAt.x * half_, 1.0);
      // zoomed out, its top stands behind the camera: kept in front of it, or the near plane cuts the shaft mid-screen
      gl_Position.z = max(gl_Position.z, -gl_Position.w);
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

const foot = new Vector3();
const top = new Vector3();

/**
 * How tall a shaft standing at (x, y, z), `h` tall, is drawn: on past the screen's top edge, never ending in the middle
 * of it (the user, Discord 27/12, backlog 689: « ne s'arrête jamais au milieu de l'écran lorsqu'on le voit »). For the
 * game's camera, orthographic.
 */
export function reach(camera: Camera, x: number, y: number, z: number, h: number): number {
  foot.set(x, y, z).project(camera);
  top.set(x, y + h, z).project(camera);
  return h * Math.max(1, (1.1 - foot.y) / (top.y - foot.y));
}

/**
 * How lit the shaft on a site at (x, y, z) is: whole while any of its Obélisque is on the screen, gone once its tip is
 * an eighth of the screen below the bottom edge, as the other shafts (power.ts, WARP_NEAR). It crossed every view north
 * of the site before (Discord 30/12, backlog 740: « Lorsque je suis loin au dessus de l’obélisque en train d’être
 * invoqué [...] je ne devrais pas voir son rayon d’invocation »).
 */
export function litFrom(camera: Camera, x: number, y: number, z: number): number {
  return MathUtils.smoothstep(top.set(x, y + OBELISK_TOP, z).project(camera).y, -1.25, -1);
}

/** One shaft and its light on the ground: it comes down on the site, stands, and thins away. */
export class SkyBeam {
  private static readonly plane = new PlaneGeometry(1, 1);
  private readonly shaft: Mesh;
  private readonly pool: Mesh;
  private down = 0; // 0 in the sky, 1 on the ground
  private k = 0.02;
  private h = 0; // from its foot up to HEIGHT
  live = true;

  constructor(parent: Object3D, private readonly x: number, private readonly y: number, private readonly z: number, shaft: ShaderMaterial, pool: ShaderMaterial) {
    this.shaft = new Mesh(SkyBeam.plane, shaft);
    this.pool = new Mesh(SkyBeam.plane, pool);
    this.pool.position.set(x, y + 0.08, z);
    this.pool.renderOrder = 2;
    this.shaft.renderOrder = 9;
    this.shaft.frustumCulled = this.pool.frustumCulled = false;
    this.shaft.onBeforeRender = (_r, _s, camera) => {
      const { position: p, scale } = this.shaft;
      // lit by where its site is, not by its lower end, still in the sky as it falls
      scale.set(Math.max(1e-3, this.k * litFrom(camera, this.x, this.y, this.z)), reach(camera, p.x, p.y, p.z, this.h), 1);
      this.shaft.updateMatrixWorld();
    };
    parent.add(this.shaft, this.pool);
    this.step(0);
  }

  /** One frame; false once it is gone. */
  step(dt: number): boolean {
    this.down = Math.min(1, this.down + dt / 0.45);
    this.k = Math.max(0, Math.min(1, this.k + (this.live ? dt / 0.3 : -dt / 0.6)));
    this.h = HEIGHT * Math.max(0.01, this.down * this.down);
    this.shaft.position.set(this.x, this.y + HEIGHT - this.h, this.z);
    this.pool.scale.setScalar(Math.max(1e-3, this.down < 1 ? 0 : this.k));
    if (this.live || this.k > 0) return true;
    this.shaft.removeFromParent();
    this.pool.removeFromParent();
    return false;
  }
}
