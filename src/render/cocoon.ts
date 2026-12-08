import { Color, FrontSide, type Material, MathUtils, Mesh, MeshStandardMaterial, type Object3D, SphereGeometry, type WebGLProgramParametersWithUniforms, type WebGLRenderer } from 'three';
import { owned } from './models';

/**
 * A Jeune Drake's Mutation cocoon (the user, 06/12: « un cocon comme un oeuf translucide de dinosaure qui enfle et
 * bouge »; then « le drake doit être immobile dedans et n'apparaitre que comme une onde. Le mouvement de l'oeuf doit
 * être doux et continu »): an egg of pale shell in the air where it flies (08/12: « En l'air ») round the curled-up Drake, its veins dark, its edges lit,
 * a warm glow breathing inside, a little quicker as the hatching nears; it swells over the 40 s, breathing and rocking
 * slowly, never with a start. The Drake inside, still (render/units.ts stops its clip), is only a shape guessed in the
 * light: its materials swapped for a dark see-through silhouette that wavers (LOOK 'ombre'), or one seen only where
 * bands of light rise through it (LOOK 'onde'). One mesh, its shell's material this egg's own; the silhouette's copies
 * freed with it.
 */
/** How the Drake shows through the shell: a wavering shadow, or a shadow lit by rising waves. */
const LOOK: 'ombre' | 'onde' = 'ombre';

/** The Drake's materials while in the egg: copies drawn as its silhouette, wavering on the screen. */
function veiled(m: Material, time: { value: number }, veil: { value: number }): Material {
  const c = m.clone();
  const prev = c.onBeforeCompile;
  const key = m.customProgramCacheKey.bind(m);
  c.transparent = true;
  c.depthWrite = false;
  c.onBeforeCompile = (sh: WebGLProgramParametersWithUniforms, r: WebGLRenderer) => {
    prev.call(c, sh, r);
    sh.uniforms.uVeilTime = time;
    sh.uniforms.uVeil = veil;
    sh.vertexShader = `uniform float uVeilTime;\nvarying float vVeilY;\n${sh.vertexShader}`.replace(
      '#include <project_vertex>',
      `#include <project_vertex>
  vVeilY = (modelMatrix * vec4(transformed, 1.0)).y;
  // Wavering as seen through moving glass: a slow ripple across the screen, up its height.
  gl_Position.x += sin(vVeilY * 9.0 + uVeilTime * 2.2) * 0.012 * gl_Position.w;
  gl_Position.y += sin(vVeilY * 7.0 - uVeilTime * 1.7) * 0.006 * gl_Position.w;`,
    );
    sh.fragmentShader = `uniform float uVeilTime;\nuniform float uVeil;\nvarying float vVeilY;\n${sh.fragmentShader}`.replace(
      /}\s*$/,
      LOOK === 'ombre'
        ? `  gl_FragColor = mix(gl_FragColor, vec4(0.05, 0.025, 0.015, 0.9), uVeil);\n}`
        : `  float veilBand = smoothstep(0.35, 0.0, abs(fract(vVeilY * 2.2 - uVeilTime * 0.45) - 0.5));
  gl_FragColor = mix(gl_FragColor, vec4(mix(vec3(0.05, 0.025, 0.015), vec3(0.95, 0.55, 0.18), veilBand * 0.7), 0.25 + 0.65 * veilBand), uVeil);\n}`,
    );
  };
  c.customProgramCacheKey = () => `${key()}-veil-${LOOK}`;
  return c;
}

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
  private breath = 0;
  private readonly phase = Math.random() * 10;
  private readonly time = { value: 0 };
  /** How far the Drake is veiled (0 itself, 1 its shadow), with the egg closing round it. */
  private readonly veil = { value: 0 };
  /** The cracks across the shell (0 none, 1 all over), in its last seconds (the user 08/12: « que l'œuf se lézarde »). */
  private readonly crack = { value: 0 };
  /** How far the egg has closed round the Drake (0 to 1). */
  form = 0;
  private readonly saved: [Mesh, Material | Material[], number][] = [];

  /** `radius`: the egg's half width once grown (world units); `drake`: the model inside, veiled while it lasts. */
  constructor(
    private readonly radius: number,
    drake: Object3D,
    /** Its centre's height: in the air where the Drake flies (the user 08/12: « En l'air »), or 0 to sit on the ground. */
    private readonly height = 0,
  ) {
    drake.traverse((o) => {
      if (!(o instanceof Mesh)) return;
      this.saved.push([o, o.material, o.renderOrder]);
      o.material = Array.isArray(o.material) ? o.material.map((m) => veiled(m, this.time, this.veil)) : veiled(o.material, this.time, this.veil);
      o.renderOrder = 2;
    });
    const mat = owned(
      new MeshStandardMaterial({ color: new Color(0xd8d49a), emissive: new Color(0x6a5a18), emissiveIntensity: 0.2, roughness: 0.22, metalness: 0, transparent: true, opacity: 0.32, depthWrite: false, side: FrontSide }),
    );
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uBeat = this.beat;
      sh.uniforms.uCrack = this.crack;
      sh.vertexShader = `varying vec3 vEggP;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vEggP = position;');
      sh.fragmentShader = `uniform float uBeat;\nuniform float uCrack;\nvarying vec3 vEggP;\nfloat eggH(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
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
  diffuseColor.a = clamp(diffuseColor.a + vein * 0.6, 0.0, 1.0);
  // Cracks: jagged dark lines spreading over it from one side, wider as they spread; the shell opaque along them.
  float crackReach = 1.0 - smoothstep(uCrack * 1.7 - 0.5, uCrack * 1.7 - 0.25, eggN(vEggP * 1.3 + 5.0) + 0.35 * (vEggP.x + 1.0));
  float crackD = min(abs(eggN(vEggP * 3.0 + 11.0) - 0.5), abs(eggN(vEggP * 6.0 + 23.0) - 0.5) * 1.4) + 0.03 * (eggN(vEggP * 30.0) - 0.5);
  float crackLine = 1.0 - smoothstep(0.015 + 0.035 * uCrack, 0.03 + 0.045 * uCrack, crackD);
  float eggCrack = crackLine * crackReach * step(0.001, uCrack);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.08, 0.04, 0.02), eggCrack);
  diffuseColor.a = clamp(diffuseColor.a + eggCrack, 0.0, 1.0);`,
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

  /** One frame at mutation progress p (0..1), `left` seconds before it hatches. */
  step(p: number, dt: number, left = Infinity): void {
    this.age += dt;
    this.time.value += dt;
    // closes round it as it starts, slowly enough to be seen (the user 08/12: the change from Drake to egg too quick):
    // faded in, a little wider than it will be and drawn in round it, never grown out of nothing
    const form = (this.form = MathUtils.smootherstep(this.age, 0, 2.2));
    this.veil.value = MathUtils.smoothstep(this.age, 0.6, 2.0);
    this.mesh.material.opacity = 0.32 * form;
    this.crack.value = 1 - MathUtils.smoothstep(left, 0.3, 3.5);
    // A slow even breath, a little quicker near the end (a period from 3.2 s to 2.2 s, its phase carried on smoothly),
    // the glow inside rising and falling with it.
    this.breath += (dt * Math.PI * 2) / (3.2 - p);
    const breath = 0.5 + 0.5 * Math.sin(this.breath);
    this.beat.value = 0.35 + 0.45 * breath;
    const s = this.radius * (1 + 0.35 * (1 - form)) * (0.78 + 0.32 * MathUtils.smoothstep(p, 0, 1)) * (1 + 0.035 * breath);
    this.mesh.scale.set(s * (1 + 0.015 * breath), s * (1 - 0.01 * breath), s);
    this.mesh.position.y = this.height || s * 1.28 * 0.97;
    const t = this.age + this.phase;
    this.mesh.rotation.z = 0.04 * Math.sin(t * 0.7);
    this.mesh.rotation.x = 0.03 * Math.sin(t * 0.5 + 1.3);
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
    for (const [o, m, order] of this.saved) {
      for (const c of Array.isArray(o.material) ? o.material : [o.material]) c.dispose();
      o.material = m;
      o.renderOrder = order;
    }
    this.saved.length = 0;
  }
}
