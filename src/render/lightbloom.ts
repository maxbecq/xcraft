import { type ShaderMaterial, Vector2, Vector3, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';

/** How many times smaller each blur's picture is than the bright one, and its blur's reach in its own points. */
const STAGES = [[1, 6], [2, 13], [8, 15]];
/** What of each of three's five blurs (rows) goes to each of ours: the least squares of a thin line's halo. */
const SHARES = [[1, 0, 0], [0.05, 1.158, -0.336], [-0.017, 0.302, 0.966], [0.002, -0.031, 0.893], [0.003, -0.037, 0.443]];

const ACROSS = new Vector2(1, 0);
const DOWN = new Vector2(0, 1);

/** Our blurs' weights for the halo three's five would give at this strength and radius (its lerpBloomFactor). */
export function glowWeights(strength: number, radius: number, to: Vector3): Vector3 {
  const sum = [0, 0, 0];
  SHARES.forEach((row, i) => {
    const factor = 1 - 0.2 * i;
    const own = factor + (1.2 - 2 * factor) * radius;
    row.forEach((share, k) => (sum[k] += 3 * strength * own * share));
  });
  return to.set(sum[0], sum[1], sum[2]);
}

/**
 * The bloom for phones and tablets: three's with three blurs in the stead of five, and the halos added by the pass that
 * comes after (`addTo`) instead of two passes of their own: 7 passes, not 13. Its pictures are tiny there (126 x 254 on
 * an iPhone): the passes cost, not their points (point 617). A thin line's halo stays within 1.5 %
 * of its peak of what it was, its faint far edge up to a fifth fainter or stronger.
 */
export class LightBloom extends UnrealBloomPass {
  private readonly quad = new FullScreenQuad();
  private readonly glow = { value: new Vector3() };

  constructor(resolution: Vector2, strength: number, radius: number, threshold: number) {
    super(resolution, strength, radius, threshold);
    this.nMips = STAGES.length;
    const blur = (this as unknown as { _getSeparableBlurMaterial(reach: number): ShaderMaterial })._getSeparableBlurMaterial;
    this.separableBlurMaterials.forEach((m) => m.dispose());
    this.separableBlurMaterials = STAGES.map(([, reach]) => blur(reach));
    this.setSize(resolution.x, resolution.y);
  }

  /** The halos added to the picture `material` reads (`tDiffuse`): the next pass's, before it is first drawn. */
  addTo(material: ShaderMaterial): void {
    const source = 'texture2D( tDiffuse, vUv )';
    if (!material.fragmentShader.includes(source)) throw new Error('LightBloom: no picture to add the halos to');
    STAGES.forEach((_, k) => (material.uniforms[`tGlow${k}`] = { value: this.renderTargetsVertical[k].texture }));
    material.uniforms.uGlow = this.glow;
    material.fragmentShader = material.fragmentShader.replace(source, `( ${source} + vec4( uGlow.x * texture2D( tGlow0, vUv ).rgb + uGlow.y * texture2D( tGlow1, vUv ).rgb + uGlow.z * texture2D( tGlow2, vUv ).rgb, 0.0 ) )`)
      .replace('void main()', 'uniform sampler2D tGlow0;\nuniform sampler2D tGlow1;\nuniform sampler2D tGlow2;\nuniform vec3 uGlow;\nvoid main()');
  }

  override setSize(width: number, height: number): void {
    const [w, h] = [Math.round(width / 2), Math.round(height / 2)];
    this.renderTargetBright.setSize(w, h);
    STAGES.forEach(([by], k) => {
      const [x, y] = [Math.max(1, Math.round(w / by)), Math.max(1, Math.round(h / by))];
      this.renderTargetsHorizontal[k].setSize(x, y);
      this.renderTargetsVertical[k].setSize(x, y);
      this.separableBlurMaterials[k].uniforms.invSize.value = new Vector2(1 / x, 1 / y);
    });
  }

  override render(renderer: WebGLRenderer, _write: WebGLRenderTarget, read: WebGLRenderTarget): void {
    const draw = (material: ShaderMaterial, into: WebGLRenderTarget) => {
      this.quad.material = material;
      renderer.setRenderTarget(into);
      this.quad.render(renderer);
    };
    const uniforms = this.highPassUniforms as Record<string, { value: unknown }>;
    uniforms.tDiffuse.value = read.texture;
    uniforms.luminosityThreshold.value = this.threshold;
    draw(this.materialHighPassFilter, this.renderTargetBright);
    let from = this.renderTargetBright;
    this.separableBlurMaterials.forEach((m, k) => {
      const [across, down] = [this.renderTargetsHorizontal[k], this.renderTargetsVertical[k]];
      m.uniforms.colorTexture.value = from.texture;
      m.uniforms.direction.value = ACROSS;
      draw(m, across);
      m.uniforms.colorTexture.value = across.texture;
      m.uniforms.direction.value = DOWN;
      draw(m, down);
      from = down;
    });
    glowWeights(this.strength, this.radius, this.glow.value);
  }
}
