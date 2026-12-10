import { AdditiveBlending, Box3, CylinderGeometry, DoubleSide, Group, Matrix4, Mesh, type Object3D, ShaderMaterial, Vector3 } from 'three';

/**
 * The Portail's lights at work (board C, its two mock-ups validated by the user 10/12: « Pour le portail, je valide tes
 * deux animations »), over its slit (`fx_fente`) and its ring (`fx_cyan_cercle`):
 * - producing a unit: the slit and the ring brighten and throb, glints climbing the slit;
 * - linked to another Portail: the two throb together, and a column of deep blue light rises from the slit's top into
 *   the sky, rings climbing it, lost high up with no end seen. Each Portail has its own column, nothing on the ground
 *   from one to the other (the user, 07/12: « il ne faut pas de fil entre les portails parce que ça pourrait permettre
 *   de révéler leur position »). A unit walking through sends a pulse up the first column and down the second (`pulse`).
 * `slit`: the slit's front, its foot and its top, in the model's root's frame, where a unit goes in and comes out.
 */
/** Length of the column (world units): far past the top of the view, fading out long before its end. */
const SKY = 40;

/** The slit and the ring's light: `uGlow` its strength, glints running up (`uLo`..`uHi`: the part's height). */
const glowMat = (t: { value: number }, glow: { value: number }, lo: number, hi: number, glints: boolean) =>
  new ShaderMaterial({
    uniforms: { uT: t, uGlow: glow },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    vertexShader: `varying float vY; void main() { vY = (position.y - ${lo.toFixed(4)}) / ${Math.max(1e-4, hi - lo).toFixed(4)}; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uT; uniform float uGlow; varying float vY;
void main() {
  float throb = 0.6 + 0.4 * sin(uT * 5.0);
  ${glints ? 'float up = smoothstep(0.82, 1.0, sin(vY * 18.0 - uT * 7.0)) + smoothstep(0.9, 1.0, sin(vY * 7.0 - uT * 4.3));' : 'float up = 0.0;'}
  vec3 c = vec3(0.05, 0.3, 1.0) * throb + vec3(0.35, 0.6, 1.0) * up;
  gl_FragColor = vec4(c * uGlow, 1.0);
}`,
  });

/** The column: soft-edged, rings climbing it, a brighter pulse sent by `pulse` (uPulse, 0..1 along). */
const beamMat = (t: { value: number }, on: { value: number }, pulse: { value: number }, core: boolean) =>
  new ShaderMaterial({
    uniforms: { uT: t, uOn: on, uPulse: pulse },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    vertexShader: `varying vec2 vUv; varying float vEdge;
void main() {
  vUv = uv;
  vec3 n = normalize(normalMatrix * normal);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vEdge = abs(dot(n, normalize(-mv.xyz)));
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `uniform float uT; uniform float uOn; uniform float uPulse; varying vec2 vUv; varying float vEdge;
void main() {
  float y = vUv.y * ${SKY.toFixed(1)};
  // rings climbing, a little over a world unit apart
  float ring = smoothstep(0.86, 1.0, sin(y * 4.5 - uT * 7.0));
  float pulse = smoothstep(0.05, 0.0, abs(vUv.y - uPulse)) * step(0.0, uPulse);
  // rising softly out of the slit, thinning out into the sky, gone well before its end
  float foot = smoothstep(0.0, 0.04, vUv.y);
  float fade = foot * (1.0 - smoothstep(0.08, 0.5, vUv.y));
  ${core
    ? 'vec3 c = vec3(0.3, 0.65, 1.0); float a = vEdge * 0.35 + ring * 0.25 + pulse * 1.2;'
    : 'vec3 c = vec3(0.04, 0.42, 1.0); float a = pow(vEdge, 1.4) * 0.28 + ring * 0.6 + pulse;'}
  gl_FragColor = vec4(c * a * fade * uOn, 1.0);
}`,
  });

export class Uplink {
  readonly group = new Group();
  /** The slit's front at its foot (where a unit steps out), and its foot and top on its axis: the root's frame. */
  readonly slit = { front: new Vector3(), lo: new Vector3(), hi: new Vector3() };
  private readonly t = { value: 0 };
  private readonly on = { value: 0 };
  private readonly glow = { value: 0 };
  private readonly pulseAt = { value: -1 };
  private readonly overlays: Mesh[] = [];
  private readonly mats: ShaderMaterial[] = [];
  private readonly beam = new Group();
  /** Link strength: rises to 1 while linked, falls to 0 after. */
  private level = 0;
  /** Production's: the same, while a unit is being made. */
  private work = 0;
  /** A pulse running: its direction (1 up, -1 down) and time left (s). */
  private pulsing?: { dir: number; t: number };

  /** `model`: the Portail's model, `root`: what it hangs on (the view's root). */
  constructor(model: Object3D, root: Object3D) {
    root.updateMatrixWorld(true);
    const inv = new Matrix4().copy(root.matrixWorld).invert();
    const whole = new Box3().setFromObject(model).applyMatrix4(inv);
    const fente = model.getObjectByName('fx_fente');
    const box = fente ? new Box3().setFromObject(fente).applyMatrix4(inv) : whole.clone();
    const c = box.getCenter(new Vector3());
    const size = box.getSize(new Vector3());
    // The front: along the slit's depth (its longer side across), toward the ramp, which pulls the whole box's middle.
    const alongX = size.x > size.z;
    const away = whole.getCenter(new Vector3()).sub(c);
    const sign = (alongX ? away.x : away.z) < 0 ? -1 : 1;
    const half = (alongX ? size.x : size.z) / 2 + 0.08;
    this.slit.front.set(c.x + (alongX ? sign * half : 0), box.min.y, c.z + (alongX ? 0 : sign * half));
    this.slit.lo.set(c.x, box.min.y, c.z);
    this.slit.hi.set(c.x, box.max.y, c.z);

    // The slit and the ring: an additive copy over each, its own child so it follows it.
    for (const name of ['fx_fente', 'fx_cyan_cercle']) {
      const meshes: Mesh[] = [];
      model.getObjectByName(name)?.traverse((o) => void (o instanceof Mesh && meshes.push(o)));
      for (const o of meshes) {
        o.geometry.computeBoundingBox();
        const b = o.geometry.boundingBox!;
        const mat = glowMat(this.t, this.glow, b.min.y, b.max.y, name === 'fx_fente');
        this.mats.push(mat);
        const m = new Mesh(o.geometry, mat);
        m.userData.noPick = true;
        m.renderOrder = 4;
        o.add(m);
        this.overlays.push(m);
      }
    }

    // The column, from the slit's top up into the sky.
    for (const [r, core] of [[0.32, false], [0.07, true]] as const) {
      const mat = beamMat(this.t, this.on, this.pulseAt, core);
      this.mats.push(mat);
      const g = new CylinderGeometry(r, r, SKY, 24, 1, true);
      g.translate(0, SKY / 2, 0);
      const m = new Mesh(g, mat);
      m.userData.noPick = true;
      m.renderOrder = 5;
      this.beam.add(m);
    }
    this.beam.position.copy(this.slit.hi);
    this.group.add(this.beam);
    this.beam.visible = false;
  }

  /** A walk through: a bright pulse up this column (1) or down it (-1). */
  pulse(dir: number): void {
    this.pulsing = { dir, t: 0 };
  }

  /** One frame, linked or not, producing or not; false once all faded out. */
  step(linked: boolean, producing: boolean, dt: number): boolean {
    this.t.value += dt;
    this.level = Math.min(1, Math.max(0, this.level + (linked ? dt / 0.8 : -dt / 0.6)));
    this.work = Math.min(1, Math.max(0, this.work + (producing ? dt / 0.5 : -dt / 0.8)));
    const ease = (x: number) => x * x * (3 - 2 * x);
    const [k, w] = [ease(this.level), ease(this.work)];
    this.on.value = k;
    // linked, the slit and the ring throb a little; producing, much brighter, glints climbing
    this.glow.value = Math.max(0.5 * k, 1.7 * w);
    this.beam.visible = k > 0;
    // the column shoots up from the slit as the link forms
    this.beam.scale.set(1, Math.max(0.001, this.level), 1);
    for (const o of this.overlays) o.visible = this.glow.value > 0;
    if (this.pulsing) {
      this.pulsing.t += dt / 0.6;
      const u = this.pulsing.t;
      this.pulseAt.value = u > 1 ? -1 : this.pulsing.dir > 0 ? u : 1 - u;
      if (u > 1) this.pulsing = undefined;
    }
    return linked || producing || this.level > 0 || this.work > 0;
  }

  dispose(): void {
    for (const o of this.overlays) o.removeFromParent();
    this.group.removeFromParent();
    this.group.traverse((o) => o instanceof Mesh && o.geometry.dispose());
    for (const m of this.mats) m.dispose();
  }
}
