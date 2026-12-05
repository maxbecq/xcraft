import { CanvasTexture, CircleGeometry, Color, InstancedBufferAttribute, InstancedMesh, Matrix4, MeshBasicMaterial, type Scene } from 'three';

/** At most this many lights on the ground at once. */
const MAX = 300;
/** How strongly the light lays its colour over the ground (0–1, at its brightest ring). */
const ALPHA = 0.55;
/** Its colour: the team's, a little towards white, so it reads as light on the ground and not as paint. */
const WHITEN = 0.12;

/**
 * The light each Dieux unit casts on the ground under it, in its player's colour (the user, 05/12, after a reference
 * of a soft team-coloured disc with a brighter edge): a flat disc laid on the relief under its body as drawn, blended
 * over the ground towards the light's colour (it tints and lightens the ground, dark or pale; not added, which cannot
 * show on pale ground), faint in the middle and brighter towards its rim, which fades out softly. Drawn with the
 * ground (main scene: the effects' pass after the ambient occlusion has no depth). One instanced mesh, one draw;
 * `begin`, an `add` per unit, `end` each frame.
 */
export class GroundGlow {
  readonly mesh: InstancedMesh;
  private readonly alpha: InstancedBufferAttribute;
  private n = 0;
  private readonly m = new Matrix4();
  private readonly c = new Color();
  private readonly white = new Color(1, 1, 1);

  constructor(scene: Scene, private readonly ground: (x: number, z: number) => number) {
    const geo = new CircleGeometry(1, 40).rotateX(-Math.PI / 2);
    geo.setAttribute('aAlpha', (this.alpha = new InstancedBufferAttribute(new Float32Array(MAX), 1)));
    const mat = new MeshBasicMaterial({ map: typeof document === 'undefined' ? null : new CanvasTexture(glowTexture()), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    mat.name = 'groundglow';
    // Each light's own strength (aAlpha): fainter under a selected unit, whose ring draws the edge.
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = `attribute float aAlpha;\nvarying float vAlpha;\n${shader.vertexShader}`.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vAlpha = aAlpha;');
      shader.fragmentShader = `varying float vAlpha;\n${shader.fragmentShader}`.replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.a *= vAlpha;');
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
   * A light of radius `r` (world) under a body at world x, z, in `color`; `selected`, fainter (its ring then draws the
   * edge). Laid at the highest ground under it, so it never sinks into a gentle rise; a cliff wall it ignores.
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
    this.mesh.setColorAt(this.n, this.c.setHex(color).lerp(this.white, WHITEN));
    this.alpha.setX(this.n, ALPHA * (selected ? 0.5 : 1));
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
    (this.mesh.material as MeshBasicMaterial).map?.dispose();
    (this.mesh.material as MeshBasicMaterial).dispose();
    this.mesh.dispose();
  }
}

/** The light's shape, white: faint in the middle, rising to a bright ring near the rim, then fading out softly. */
export function glowProfile(t: number): number {
  const rise = 0.12 + 0.88 * Math.min(1, t / 0.82) ** 2.5;
  const fade = t <= 0.82 ? 1 : Math.max(0, 1 - (t - 0.82) / 0.18) ** 1.5;
  return rise * fade;
}

function glowTexture(size = 128): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (let i = 0; i <= 20; i++) g.addColorStop(i / 20, `rgba(255,255,255,${glowProfile(i / 20).toFixed(3)})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return c;
}
