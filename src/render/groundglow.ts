import { AddEquation, CircleGeometry, Color, CustomBlending, DstColorFactor, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, type Scene, SrcAlphaFactor } from 'three';
import { type Entity, flies } from '../sim/world';

/** The uprooted Yggdrasills, walking trees: no light under them (the user 23/12: « Supprime la pour les arbres »). */
const TREES = new Set(['branchemob', 'protecteurmob', 'furieuxmob']);

/** Whether a unit casts this light: a Dieux unit on the ground; the flyers none (the user, 05/12: not under the
 * air units), nor the trees. The game's own test of flight (sim/world.ts flies). */
export const castsGlow = (e: Entity): boolean => (e.def as { faction?: string }).faction === 'dieux' && !flies(e) && !TREES.has(e.type);

/** At most this many lights on the ground at once. */
const MAX = 300;
/** How much the light brightens the ground at its middle, in its colour: the ground times 1 + TINT × the colour. */
const TINT = 3.5;
/** And untinted: the ground times LIFT more (a lamp's light is pale at its heart). */
const LIFT = 0.3;
/** On a floor already near white (the Thermes), a filter instead: how much of the other colours it takes out at its middle (at most half: see its alpha). */
const FILTER = 0.5;
/** The profile's steepness: exp(-SPREAD r²), r from 0 at the middle to 1 at its reach. */
const SPREAD = 3;

/**
 * The light each Dieux unit casts on the ground under it, in its player's colour, as from a lamp in its body (the
 * user, 05/12: a pool of light, not a circle): brightest under it, falling off smoothly (a Gaussian) to nothing, no
 * edge. The ground under it is lit, not painted: multiplied by 1 + TINT × the light's colour + LIFT (its texture
 * stays, lighter and tinted; a lamp brightens what is there). One blend, src × dst + dst × alpha: the tint in the
 * colour, 1 + the untinted part in the alpha; the scene is drawn in half floats (post.ts' composer), where it may pass
 * 1 (on the low level, the 8-bit screen, it stops there: the tint only). The team's colour taken at its full brightness, as a lamp's. Laid flat on the relief under its body as drawn,
 * with the ground (main scene: the effects' pass after the ambient occlusion has no depth). One instanced mesh, one
 * draw; `begin`, an `add` per unit, `end` each frame.
 */
export class GroundGlow {
  readonly mesh: InstancedMesh;
  private readonly alpha: InstancedBufferAttribute;
  private readonly weight: InstancedBufferAttribute;
  /** This frame's lights: x, z, reach. */
  private readonly at = new Float32Array(MAX * 3);
  private n = 0;
  private readonly m = new Matrix4();
  private readonly c = new Color();

  constructor(scene: Scene, private readonly ground: (x: number, z: number) => number) {
    const geo = new CircleGeometry(1, 40).rotateX(-Math.PI / 2);
    geo.setAttribute('aAlpha', (this.alpha = new InstancedBufferAttribute(new Float32Array(MAX), 1)));
    geo.setAttribute('aWeight', (this.weight = new InstancedBufferAttribute(new Float32Array(MAX).fill(1), 1)));
    // ground × (TINT colour × light + 1 + LIFT × light); aAlpha: this light's strength
    const mat = new MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: DstColorFactor, blendDst: SrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    mat.name = 'groundglow';
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = `attribute float aAlpha;\nattribute float aWeight;\nvarying float vAlpha;\nvarying float vWeight;\nvarying float vR;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vAlpha = aAlpha;\n  vWeight = aWeight;\n  vR = length(position.xz);');
      shader.fragmentShader = `varying float vAlpha;\nvarying float vWeight;\nvarying float vR;\n${shader.fragmentShader}`.replace(
        '#include <opaque_fragment>',
        `float light = (exp(-${SPREAD.toFixed(1)} * vR * vR) - exp(-${SPREAD.toFixed(1)})) / (1.0 - exp(-${SPREAD.toFixed(1)}));
        light = max(light, 0.0) * abs(vAlpha);
        // Its factor on the ground, 1 + light × (TINT colour + LIFT), raised to its weight (glowWeights): lights piled up
        // multiply to no more than one alone. Weight 1: as before, the tint in the colour, the lift in the alpha.
        float lift = 1.0 + light * ${LIFT.toFixed(2)} * vWeight;
        vec3 f = pow(vec3(1.0) + light * (diffuseColor.rgb * ${TINT.toFixed(2)} + ${LIFT.toFixed(2)}), vec3(vWeight));
        gl_FragColor = vec4(max(f - lift, 0.0), lift);`,
      ).replace(
        '#include <dithering_fragment>',
        `// A filter (aAlpha below 0): the ground times this, never over 1. Brightened, a near white floor went past white and
        // lost its tiles: a flat, opaque patch (603). After the colour space, which would lighten it on the low level; half of
        // it in the alpha, so the picture's own alpha stays 1.
        if (vAlpha < 0.0) gl_FragColor = vec4(pow(vec3(1.0) - light * ${FILTER.toFixed(2)} * (vec3(1.0) - diffuseColor.rgb), vec3(vWeight)) - 0.5, 0.5);`,
      );
    };
    mat.customProgramCacheKey = () => 'groundglow';
    this.mesh = new InstancedMesh(geo, mat, MAX);
    this.mesh.name = 'fx_groundglow';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false; // spread over the map
    // First of the see-through things: sorted by its own place (the world's origin), it was drawn after the translucent
    // bodies farther away than that and multiplied them too, an Esprit burnt white (the user, 06/12).
    this.mesh.renderOrder = -1;
    this.mesh.userData.noPick = true;
    this.mesh.userData.noAo = true;
    scene.add(this.mesh);
  }

  begin(): void {
    this.n = 0;
  }

  /**
   * A light reaching `r` (world) under a body at world x, z, in `color`; `selected`, fainter (its ring is drawn over it); `strength`, 0 to 1, for one that comes and goes; `pale`, on a floor near white: a filter of its colour, not a light. Laid at the highest ground under it, so it never sinks into a gentle rise; a cliff wall it ignores.
   */
  add(x: number, z: number, r: number, color: number, selected: boolean, strength = 1, pale = false): void {
    if (this.n >= MAX) return;
    const g = this.ground(x, z);
    let top = g;
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const h = this.ground(x + Math.cos(a) * r * 0.8, z + Math.sin(a) * r * 0.8);
      if (h - g < 0.5) top = Math.max(top, h);
    }
    this.m.makeScale(r, 1, r).setPosition(x, top + 0.04, z);
    this.mesh.setMatrixAt(this.n, this.m);
    this.c.setHex(color);
    this.mesh.setColorAt(this.n, this.c.multiplyScalar(1 / Math.max(this.c.r, this.c.g, this.c.b, 1e-3)));
    this.alpha.setX(this.n, (selected ? 0.6 : 1) * strength * (pale ? -1 : 1));
    this.at.set([x, z, r], this.n * 3);
    this.n++;
  }

  end(): void {
    glowWeights(this.at, this.n, this.weight.array as Float32Array);
    this.weight.needsUpdate = true;
    this.mesh.count = this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    this.alpha.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshBasicMaterial).dispose();
    this.mesh.dispose();
  }
}

/** The light's profile at `t` (0 under the unit, 1 at its reach): 1 at the middle, falling smoothly to 0, no edge. */
export function glowProfile(t: number): number {
  return Math.max(0, (Math.exp(-SPREAD * t * t) - Math.exp(-SPREAD)) / (1 - Math.exp(-SPREAD)));
}

/**
 * Each light's weight (`out`), for `n` lights at x, z, reach in `at`: one over how many lights stand round it, each
 * counted by the profile at its distance over twice the reach (itself 1). The lights multiply the ground: Esprits
 * gathered at a mineral field or a drop-off burnt it white (the user, 06/12). Raised to these weights, n lights on one
 * spot multiply to one alone's, and lights partly over each other stay under one alone's peak; a lone light keeps 1.
 */
export function glowWeights(at: ArrayLike<number>, n: number, out: Float32Array): void {
  for (let i = 0; i < n; i++) {
    let d = 1;
    for (let j = 0; j < n; j++) {
      if (j === i) continue;
      const reach = 2 * Math.max(at[i * 3 + 2], at[j * 3 + 2]);
      const dx = at[i * 3] - at[j * 3], dz = at[i * 3 + 1] - at[j * 3 + 1];
      if (dx * dx + dz * dz < reach * reach) d += glowProfile(Math.hypot(dx, dz) / reach);
    }
    out[i] = 1 / d;
  }
}
