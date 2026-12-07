import { Box3, Color, MathUtils, Mesh, MeshStandardMaterial, type Object3D, Vector3 } from 'three';
import { EGG } from './cocoon';
import { owned } from './models';

/**
 * A Z socle evolving (the balancer, 05/12: « socle en amélioration enfermé dans un œuf métallique »): an egg of dark
 * steel plates rises round it from the ground and shuts; its seams glow in the Z phosphor green, a scan line climbs it,
 * and a band of LCD cells round its waist fills as the evolution goes on. When it is done the shell sinks back into the
 * ground. Opaque: the machine inside is not seen.
 */
export class ZShell {
  readonly mesh: Mesh<typeof EGG, MeshStandardMaterial>;
  private readonly uni = { uP: { value: 0 }, uT: { value: 0 }, uOpen: { value: 0 } };
  private age = 0;
  /** Its full size: half width (world units). */
  private readonly r: number;
  /** Time since the evolution ended (s), while the shell sinks; undefined before. */
  private gone?: number;

  constructor(machine: Object3D, minR: number) {
    machine.updateMatrixWorld(true);
    const s = new Box3().setFromObject(machine).getSize(new Vector3());
    // wide and tall enough to swallow the machine (the egg is 1.28 high for 1 wide, narrower up top)
    this.r = Math.max(minR, Math.max(s.x, s.z) * 0.6, s.y * 0.44);
    const mat = owned(new MeshStandardMaterial({ color: new Color(0x2a2f33), metalness: 0.85, roughness: 0.38, emissive: new Color(0x000000) }));
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.uni);
      sh.vertexShader = `varying vec3 vShellP;\n${sh.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vShellP = position;');
      sh.fragmentShader = `uniform float uP; uniform float uT; uniform float uOpen; varying vec3 vShellP;\n${sh.fragmentShader}`
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
  float shA = atan(vShellP.z, vShellP.x) / 6.28318 + 0.5;
  // eight plates round it, two rings across them: dark grooves between
  float shSeam = max(smoothstep(0.035, 0.0, abs(fract(shA * 8.0 + 0.5) - 0.5)), max(smoothstep(0.03, 0.0, abs(vShellP.y - 0.62)), smoothstep(0.03, 0.0, abs(vShellP.y + 0.45))));
  // the LCD band round the waist: 40 cells, lit up to the progress
  float shBand = step(abs(vShellP.y - 0.08), 0.11);
  float shCell = fract(shA * 40.0);
  float shCellOn = shBand * step(0.14, shCell) * step(shCell, 0.86) * step(abs(vShellP.y - 0.08), 0.085);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.02, 0.03, 0.025), max(shSeam, shBand));
  // plates: a slight unevenness, brushed
  diffuseColor.rgb *= 0.88 + 0.12 * fract(sin(floor(shA * 8.0) * 12.9898 + floor(vShellP.y * 3.0) * 78.233) * 43758.5453);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
  vec3 shG = vec3(0.35, 1.0, 0.5);
  float shLit = step(shA, uP);
  float shPulse = 0.55 + 0.45 * sin(uT * 3.0);
  // a scan line climbing the shell, the seams lit by it as it passes
  float shScan = smoothstep(0.06, 0.0, abs(vShellP.y - (fract(uT * 0.35) * 2.6 - 1.3)));
  totalEmissiveRadiance += shG * (shSeam * (0.12 + 0.2 * shPulse + 0.9 * shScan) + shCellOn * (0.06 + 0.8 * shLit) + shScan * 0.08) * (1.0 - uOpen);`,
        );
    };
    mat.customProgramCacheKey = () => 'zshell';
    this.mesh = new Mesh(EGG, mat);
    this.mesh.userData.noPick = true;
  }

  /** One frame at evolution progress p (0..1), or done (it sinks away); false once gone. */
  step(p: number, done: boolean, dt: number): boolean {
    this.age += dt;
    this.uni.uT.value = this.age;
    if (done) this.gone = (this.gone ?? 0) + dt;
    this.uni.uP.value = done ? 1 : p;
    // rises from the ground over 0.7 s, sinks back over 0.6 s
    const up = MathUtils.smootherstep(this.age, 0, 0.7) * (1 - MathUtils.smootherstep(this.gone ?? 0, 0, 0.6));
    this.uni.uOpen.value = MathUtils.smoothstep(this.gone ?? 0, 0, 0.4);
    const h = this.r * 1.28;
    this.mesh.scale.set(this.r, this.r, this.r);
    this.mesh.position.y = h * 0.8 - 2 * h * (1 - up);
    return (this.gone ?? 0) < 0.6;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.material.dispose();
  }
}
