import { AddEquation, CircleGeometry, Color, CustomBlending, DstColorFactor, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, type Scene, SrcAlphaFactor } from 'three';
import { type Entity, flies } from '../sim/world';

/** Whether a unit casts this light: a Dieux unit on the ground; the flyers none (the user, 05/12: not under the
 * air units). The game's own test of flight (sim/world.ts flies). */
export const castsGlow = (e: Entity): boolean => (e.def as { faction?: string }).faction === 'dieux' && !flies(e);

/** At most this many lights on the ground at once. */
const MAX = 300;
/** How much the light brightens the ground at its middle, in its colour: the ground times 1 + TINT × the colour. */
const TINT = 3.5;
/** And untinted: the ground times LIFT more (a lamp's light is pale at its heart). */
const LIFT = 0.3;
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
  private n = 0;
  private readonly m = new Matrix4();
  private readonly c = new Color();

  constructor(scene: Scene, private readonly ground: (x: number, z: number) => number) {
    const geo = new CircleGeometry(1, 40).rotateX(-Math.PI / 2);
    geo.setAttribute('aAlpha', (this.alpha = new InstancedBufferAttribute(new Float32Array(MAX), 1)));
    // ground × (TINT colour × light + 1 + LIFT × light); aAlpha: this light's strength
    const mat = new MeshBasicMaterial({ transparent: true, depthWrite: false, fog: false, toneMapped: false, blending: CustomBlending, blendEquation: AddEquation, blendSrc: DstColorFactor, blendDst: SrcAlphaFactor, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    mat.name = 'groundglow';
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = `attribute float aAlpha;\nvarying float vAlpha;\nvarying float vR;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vAlpha = aAlpha;\n  vR = length(position.xz);');
      shader.fragmentShader = `varying float vAlpha;\nvarying float vR;\n${shader.fragmentShader}`.replace(
        '#include <opaque_fragment>',
        `float light = (exp(-${SPREAD.toFixed(1)} * vR * vR) - exp(-${SPREAD.toFixed(1)})) / (1.0 - exp(-${SPREAD.toFixed(1)}));
        light = max(light, 0.0) * vAlpha;
        gl_FragColor = vec4(diffuseColor.rgb * light * ${TINT.toFixed(2)}, 1.0 + light * ${LIFT.toFixed(2)});`,
      );
    };
    mat.customProgramCacheKey = () => 'groundglow';
    this.mesh = new InstancedMesh(geo, mat, MAX);
    this.mesh.name = 'fx_groundglow';
    this.mesh.count = 0;
    this.mesh.frustumCulled = false; // spread over the map
    this.mesh.userData.noPick = true;
    this.mesh.userData.noAo = true;
    scene.add(this.mesh);
  }

  begin(): void {
    this.n = 0;
  }

  /**
   * A light reaching `r` (world) under a body at world x, z, in `color`; `selected`, fainter (its ring is drawn over it). Laid at the highest ground under it, so it never sinks into a gentle rise; a cliff wall it ignores.
   */
  add(x: number, z: number, r: number, color: number, selected: boolean): void {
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
    this.alpha.setX(this.n, selected ? 0.6 : 1);
    this.n++;
  }

  end(): void {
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
