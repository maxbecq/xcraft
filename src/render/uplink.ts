import { AdditiveBlending, Box3, BoxGeometry, Color, CylinderGeometry, DoubleSide, Group, Matrix4, Mesh, MeshStandardMaterial, type Object3D, OctahedronGeometry, ShaderMaterial, TorusGeometry, Vector3 } from 'three';

/**
 * Two Portails bound (the user, 07/12: « il ne faut pas de fil entre les portails parce que ça pourrait permettre de
 * révéler leur position [...] une animation particulière du portail, lui-même de la vitre du portail, et un rayon
 * d'énergie qui monte vers le ciel et qui semble connecté à un vaisseau spatial »). While a Portail is linked:
 * - its glass (the model's `fx_voile` and `fx_verre_*`) ripples with bands of violet and cyan light climbing it;
 * - a tube of energy leaves the top of its arch straight up, pulses of light running up it, to a relay satellite in
 *   orbit high above, its ring turning, its panels lit, its emitter glowing where the tube meets it.
 * Each Portail has its own, so nothing on the ground points from one to the other. A unit walking through sends a pulse
 * up the first tube and down the second (`pulse`).
 */
/** Height of the satellite above the Portail's top (world units): low enough to be seen in the game's view. */
const ORBIT = 9;
const VIOLET = new Color(0xa070ff);
const CYAN = new Color(0x70f0ff);

const glassMat = (t: { value: number }, on: { value: number }) =>
  new ShaderMaterial({
    uniforms: { uT: t, uOn: on },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    vertexShader: `varying vec3 vP; void main() { vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uT; uniform float uOn; varying vec3 vP;
void main() {
  // bands of light climbing the glass, crossed by a slow interference, brighter where they meet
  float up = 0.5 + 0.5 * sin(vP.y * 6.0 - uT * 4.0);
  float wave = 0.5 + 0.5 * sin(vP.x * 14.0 + vP.y * 4.0 + uT * 2.3);
  float ring = smoothstep(0.75, 1.0, up * wave);
  vec3 c = mix(vec3(0.63, 0.44, 1.0), vec3(0.44, 0.94, 1.0), wave);
  float band = smoothstep(0.55, 1.0, up);
  gl_FragColor = vec4((c * (0.04 + 0.6 * band) + vec3(1.0) * ring * 0.35) * uOn, 1.0);
}`,
  });

/** The tube: soft-edged, pulses running along it (uDir 1 up), a brighter one sent by `pulse` (uPulse, 0..1 along). */
const beamMat = (t: { value: number }, on: { value: number }, height: number, pulse: { value: number }, core: boolean) =>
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
  float y = vUv.y * ${height.toFixed(1)};
  float bands = 0.55 + 0.45 * smoothstep(0.6, 1.0, sin(y * 1.3 - uT * 9.0));
  float twist = 0.5 + 0.5 * sin(vUv.x * 37.7 + y * 0.9 - uT * 4.0);
  float pulse = smoothstep(0.06, 0.0, abs(vUv.y - uPulse)) * step(0.0, uPulse);
  // the tube's own fade: full at its foot, thinning into the sky, then solid again just under the satellite
  float fade = mix(1.0, 0.55, smoothstep(0.0, 0.7, vUv.y)) + smoothstep(0.9, 1.0, vUv.y) * 0.4;
  ${core
    ? 'vec3 c = vec3(0.8, 0.85, 1.0); float a = vEdge * (0.35 + 0.2 * bands) + pulse;'
    : 'vec3 c = mix(vec3(0.6, 0.38, 1.0), vec3(0.4, 0.92, 1.0), twist); float a = pow(vEdge, 1.6) * (0.22 + 0.35 * bands) + pulse * 0.8;'}
  gl_FragColor = vec4(c * a * fade * uOn, 1.0);
}`,
  });

export class Uplink {
  readonly group = new Group();
  private readonly t = { value: 0 };
  private readonly on = { value: 0 };
  private readonly pulseAt = { value: -1 };
  private readonly overlays: Mesh[] = [];
  private readonly mats: (ShaderMaterial | MeshStandardMaterial)[] = [];
  private readonly beam = new Group();
  private readonly ship = new Group();
  private readonly ring: Mesh;
  private readonly blink: MeshStandardMaterial;
  /** Link strength: rises to 1 while linked, falls to 0 after. */
  private level = 0;
  /** A pulse running: its direction (1 up, -1 down) and time left (s). */
  private pulsing?: { dir: number; t: number };

  /** `model`: the Portail's model, `root`: what it hangs on (the view's root). */
  constructor(model: Object3D, root: Object3D) {
    root.updateMatrixWorld(true);
    const inv = new Matrix4().copy(root.matrixWorld).invert();
    const box = new Box3().setFromObject(model).applyMatrix4(inv);
    const top = box.isEmpty() ? 3 : box.max.y;
    const centre = box.isEmpty() ? new Vector3() : box.getCenter(new Vector3());

    // The glass: an additive copy of each pane over it, its own child so it follows it.
    const glass = glassMat(this.t, this.on);
    this.mats.push(glass);
    model.traverse((o) => {
      if (!(o instanceof Mesh) || !/^fx_(voile|verre)/.test(o.name)) return;
      const m = new Mesh(o.geometry, glass);
      m.userData.noPick = true;
      m.renderOrder = 4;
      o.add(m);
      this.overlays.push(m);
    });

    // The tube, from the arch's top to the satellite.
    for (const [r, core] of [[0.5, false], [0.1, true]] as const) {
      const mat = beamMat(this.t, this.on, ORBIT, this.pulseAt, core);
      this.mats.push(mat);
      const g = new CylinderGeometry(r, r * 1.15, ORBIT, 24, 1, true);
      g.translate(0, ORBIT / 2, 0);
      const m = new Mesh(g, mat);
      m.userData.noPick = true;
      m.renderOrder = 5;
      this.beam.add(m);
    }
    this.beam.position.set(centre.x, top - 0.4, centre.z);
    this.group.add(this.beam);

    // The relay satellite: an ivory hull, gold trim, cyan panels; its emitter pointing down at the Portail.
    const hull = new MeshStandardMaterial({ color: 0xf2eee4, metalness: 0.35, roughness: 0.35 });
    const gold = new MeshStandardMaterial({ color: 0xd8b25a, metalness: 0.9, roughness: 0.3 });
    const panel = new MeshStandardMaterial({ color: 0x0c1830, metalness: 0.6, roughness: 0.3, emissive: CYAN.clone().multiplyScalar(0.35) });
    this.blink = new MeshStandardMaterial({ color: 0xffffff, emissive: VIOLET.clone(), emissiveIntensity: 2 });
    this.mats.push(hull, gold, panel, this.blink);
    const body = new Mesh(new OctahedronGeometry(0.9, 0), hull);
    body.scale.set(1, 1.5, 1);
    const emitter = new Mesh(new CylinderGeometry(0.55, 0.12, 0.5, 16), this.blink);
    emitter.position.y = -1.45;
    this.ring = new Mesh(new TorusGeometry(1.6, 0.1, 8, 40), gold);
    this.ring.rotation.x = Math.PI / 2;
    this.ship.add(body, emitter, this.ring);
    for (const s of [-1, 1]) {
      const arm = new Mesh(new BoxGeometry(1.2, 0.12, 0.12), gold);
      arm.position.x = s * 1.5;
      const wing = new Mesh(new BoxGeometry(2.6, 0.06, 1.1), panel);
      wing.position.x = s * 3.2;
      this.ship.add(arm, wing);
    }
    this.ship.scale.setScalar(0.8);
    this.ship.traverse((o) => (o.userData.noPick = true));
    this.ship.position.set(centre.x, top - 0.4 + ORBIT + 1.5, centre.z);
    this.group.add(this.ship);
    this.group.visible = false;
  }

  /** A walk through: a bright pulse up this tube (1) or down it (-1). */
  pulse(dir: number): void {
    this.pulsing = { dir, t: 0 };
  }

  /** One frame, linked or not; false once faded out after the link is gone. */
  step(linked: boolean, dt: number): boolean {
    this.t.value += dt;
    this.level = Math.min(1, Math.max(0, this.level + (linked ? dt / 0.8 : -dt / 0.6)));
    const k = this.level * this.level * (3 - 2 * this.level);
    this.on.value = k;
    this.group.visible = k > 0;
    // the tube shoots up from the arch as the link forms, the satellite showing as it arrives
    this.beam.scale.set(1, Math.max(0.001, Math.min(1, this.level * 1.4)), 1);
    this.ship.scale.setScalar(0.8 * Math.max(0.001, Math.min(1, (this.level - 0.5) * 2)));
    this.ship.rotation.y += dt * 0.15;
    this.ring.rotation.z += dt * 0.8;
    this.ship.position.y += Math.sin(this.t.value * 0.7) * 0.002;
    this.blink.emissiveIntensity = 1.2 + 1.2 * Math.max(0, Math.sin(this.t.value * 3));
    for (const o of this.overlays) o.visible = k > 0;
    if (this.pulsing) {
      this.pulsing.t += dt / 0.6;
      const u = this.pulsing.t;
      this.pulseAt.value = u > 1 ? -1 : this.pulsing.dir > 0 ? u : 1 - u;
      if (u > 1) this.pulsing = undefined;
    }
    return linked || this.level > 0;
  }

  dispose(): void {
    for (const o of this.overlays) o.removeFromParent();
    this.group.removeFromParent();
    this.group.traverse((o) => o instanceof Mesh && o.geometry.dispose());
    for (const m of this.mats) m.dispose();
  }
}
