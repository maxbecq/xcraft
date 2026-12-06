import { Color, FrontSide, MathUtils, Mesh, MeshStandardMaterial, SphereGeometry } from 'three';
import { owned } from './models';

/**
 * A Jeune Drake's Mutation cocoon (the user, 06/12: « un cocon comme un oeuf translucide de dinosaure qui enfle et
 * bouge »): an egg of pale shell on the ground round the curled-up Drake, its veins dark, its edges lit, a warm glow
 * beating inside, faster as the hatching nears; it swells over the 40 s, rocks gently and now and then gives a start.
 * One mesh, its shell's material this egg's own.
 */
const EGG = (() => {
  const g = new SphereGeometry(1, 32, 24);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const k = y > 0 ? 1 - 0.22 * y : 1 + 0.04 * y; // narrower at the top
    p.setXYZ(i, p.getX(i) * k, y * 1.28, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
})();

export class Cocoon {
  readonly mesh: Mesh<SphereGeometry, MeshStandardMaterial>;
  private readonly beat = { value: 0 };
  private age = 0;
  private twitch = 0;
  private nextTwitch = 2 + Math.random() * 2;

  /** `radius`: the egg's half width once grown (world units). */
  constructor(private readonly radius: number) {
    const mat = owned(
      new MeshStandardMaterial({ color: new Color(0xd8d49a), emissive: new Color(0x6a5a18), emissiveIntensity: 0.2, roughness: 0.22, metalness: 0, transparent: true, opacity: 0.26, depthWrite: false, side: FrontSide }),
    );
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uBeat = this.beat;
      sh.vertexShader = `varying vec3 vEggP;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vEggP = position;');
      sh.fragmentShader = `uniform float uBeat;\nvarying vec3 vEggP;\nfloat eggH(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float eggN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(eggH(i), eggH(i + vec3(1, 0, 0)), f.x), mix(eggH(i + vec3(0, 1, 0)), eggH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(eggH(i + vec3(0, 0, 1)), eggH(i + vec3(1, 0, 1)), f.x), mix(eggH(i + vec3(0, 1, 1)), eggH(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
${sh.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
  // Veins: thin dark lines where a noise crosses its middle; speckles of the shell.
  float vein = smoothstep(0.05, 0.0, abs(eggN(vEggP * 3.2) - 0.5)) + smoothstep(0.03, 0.0, abs(eggN(vEggP * 7.0 + 3.1) - 0.5)) * 0.5;
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.42, 0.16, 0.08), clamp(vein, 0.0, 1.0));
  diffuseColor.rgb *= 0.9 + 0.2 * eggN(vEggP * 18.0);
  diffuseColor.a = clamp(diffuseColor.a + vein * 0.6, 0.0, 1.0);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
  // Lit along its edges, and a warm glow from inside on each beat, through the shell where it is thin.
  float eggRim = pow(1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))), 2.5);
  totalEmissiveRadiance += vec3(0.75, 0.85, 0.45) * eggRim * 0.22 + vec3(1.0, 0.5, 0.15) * uBeat * 0.5 * (1.0 - eggRim) * (1.0 - clamp(vein, 0.0, 1.0));`,
        );
    };
    mat.customProgramCacheKey = () => 'cocoon';
    this.mesh = new Mesh(EGG, mat);
    this.mesh.renderOrder = 3;
    this.mesh.userData.noPick = true;
  }

  /** One frame at mutation progress p (0..1), t seconds. */
  step(p: number, t: number, dt: number): void {
    this.age += dt;
    const form = MathUtils.smootherstep(this.age, 0, 0.9); // closes round it as it starts
    // Heartbeats, from one every 1.5 s to one every 0.6 s: a quick double throb.
    const period = 1.5 - 0.9 * p;
    const ph = (t % period) / period;
    const beat = Math.exp(-((ph - 0.08) ** 2) / 0.002) + 0.6 * Math.exp(-((ph - 0.22) ** 2) / 0.002);
    this.beat.value = 0.3 + 0.7 * beat;
    // Now and then a start, stronger near the end.
    if ((this.nextTwitch -= dt) <= 0) {
      this.twitch = 1;
      this.nextTwitch = (2.5 + Math.random() * 3) * (1 - 0.5 * p);
    }
    this.twitch = Math.max(0, this.twitch - dt * 3);
    const jolt = this.twitch * Math.sin(this.twitch * 40) * (0.05 + 0.08 * p);
    const s = this.radius * form * (0.78 + 0.32 * MathUtils.smoothstep(p, 0, 1)) * (1 + 0.035 * beat);
    this.mesh.scale.set(s * (1 + 0.02 * beat), s * (1 - 0.015 * beat), s);
    this.mesh.position.y = s * 1.28 * 0.97;
    this.mesh.rotation.z = 0.05 * Math.sin(t * 1.1) + jolt;
    this.mesh.rotation.x = 0.04 * Math.sin(t * 0.8 + 1.3) + jolt * 0.6;
  }

  /** The egg's centre height and size now, for the Drake curled inside. */
  get centre(): number {
    return this.mesh.position.y;
  }

  get size(): number {
    return this.mesh.scale.x;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.material.dispose();
  }
}
