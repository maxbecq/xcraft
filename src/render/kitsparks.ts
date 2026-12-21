import { BoxGeometry, Color, InstancedMesh, MathUtils, Matrix4, MeshBasicMaterial, MeshStandardMaterial, OctahedronGeometry, Quaternion, type Scene, Vector3 } from 'three';

/** A grain of molten metal thrown from a weld. */
type Grain = { at: Vector3; vel: Vector3; age: number; life: number; size: number; floor: number; heat: number; landed: boolean };

const MAX = 700;
const M = new Matrix4();
const Q = new Quaternion();
const S = new Vector3();
const D = new Vector3();
const C = new Color();
const UP = new Vector3(0, 1, 0);
const AXIS = new Vector3(0, 0, 1);
/** Its colour as it cools (1 hot, 0 cold): white-yellow, yellow, orange, dark red, then the dark grey of slag. */
export const COOLING: [number, Color][] = [
  [1, new Color(1.6, 1.45, 1.1)],
  [0.75, new Color(1.3, 0.85, 0.3)],
  [0.5, new Color(1, 0.42, 0.08)],
  [0.25, new Color(0.45, 0.08, 0.02)],
  [0, new Color(0.07, 0.06, 0.055)],
];

function cooled(heat: number, out: Color, palette = COOLING): Color {
  for (let i = 1; i < palette.length; i++) {
    const [h, c] = palette[i];
    if (heat >= h) return out.copy(c).lerp(palette[i - 1][1], (heat - h) / (palette[i - 1][0] - h));
  }
  return out.copy(palette[palette.length - 1][1]);
}

/**
 * A Kit Réparateur's welding sparks (backlog 358, the user 20/12: « Améliorer le réalisme des étincelles »): grains of
 * molten metal, no glow, no halo. Thrown out of the weld in a fan about the surface's normal, fast, each drawn stretched
 * along its flight as the eye sees a hot grain go; under their weight they arc down, bounce and skid on the ground, and
 * cool as they go, white-yellow to orange to dark red, the ones that land lying there a moment as dark slag.
 */
export class KitSparks {
  private readonly live: Grain[] = [];
  readonly mesh: InstancedMesh;

  /**
   * `palette` its colour as it cools; `lit`: chips of matter lit by the sun (shards, tumbling, not drawn along their
   * flight) instead of hot grains glowing; `grain` scales their size, `rate` how many a second.
   */
  constructor(scene: Scene, private readonly palette = COOLING, private readonly lit = false, private readonly grain = 1, private readonly rate = 160) {
    this.mesh = new InstancedMesh(lit ? new OctahedronGeometry(0.7) : new BoxGeometry(1, 1, 1), lit ? new MeshStandardMaterial({ roughness: 0.25, flatShading: true }) : new MeshBasicMaterial({ toneMapped: false }), MAX);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.userData.noPick = true;
    this.mesh.setColorAt(0, C.set(0xffffff));
    scene.add(this.mesh);
  }

  /** Grains from a weld at `p` this frame, flying out about `normal`, falling to `floor`; `density` the graphics' share. */
  weld(p: Vector3, normal: Vector3, floor: number, dt: number, density: number): void {
    const rate = dt * this.rate * density;
    const n = Math.floor(rate) + (Math.random() < rate % 1 ? 1 : 0);
    for (let i = 0; i < n && this.live.length < MAX; i++) {
      // most low and wide along the surface, a few straight out; fast, as spatter is
      const d = new Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize();
      d.addScaledVector(normal, 0.55 + Math.random() * 0.6).normalize();
      const fast = Math.random() < 0.25;
      this.live.push({
        at: p.clone().addScaledVector(normal, 0.004), vel: d.multiplyScalar(fast ? 2.2 + Math.random() * 1.6 : 0.7 + Math.random() * 1.3),
        age: 0, life: 0.5 + Math.random() * 0.7, size: (0.0035 + Math.random() * 0.004) * this.grain, floor, heat: 0.85 + Math.random() * 0.15, landed: false,
      });
    }
  }

  step(dt: number): void {
    let n = 0;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const g = this.live[i];
      g.age += dt;
      if (g.age >= g.life) {
        this.live.splice(i, 1);
        continue;
      }
      if (!g.landed) {
        g.vel.y -= 9 * dt;
        g.vel.multiplyScalar(1 - 0.6 * dt);
        g.at.addScaledVector(g.vel, dt);
        g.heat -= dt * 1.1;
        if (g.at.y <= g.floor) { // a bounce, low, then it skids to a stop
          g.at.y = g.floor;
          g.vel.y = -g.vel.y * 0.3;
          g.vel.x *= 0.5;
          g.vel.z *= 0.5;
          if (g.vel.lengthSq() < 0.04) g.landed = true;
        }
      } else g.heat -= dt * 1.8;
      g.heat = Math.max(0, g.heat);
      const speed = g.landed ? 0 : g.vel.length();
      // stretched along its flight: as long as it goes in 1/60 s, at least round
      const long = this.lit ? g.size * 1.5 : Math.max(g.size, speed / 60);
      const fade = 1 - MathUtils.smoothstep(g.age / g.life, 0.8, 1);
      if (this.lit) Q.setFromAxisAngle(D.set(1, 0.6, 0.3).normalize(), g.age * 9 + g.life * 7); // a chip tumbles
      else Q.setFromUnitVectors(AXIS, speed > 1e-4 ? D.copy(g.vel).divideScalar(speed) : UP);
      S.set(g.size * fade, g.size * fade, long * fade + 1e-5);
      this.mesh.setMatrixAt(n, M.compose(g.at, Q, S));
      this.mesh.setColorAt(n++, cooled(g.heat, C, this.palette));
    }
    this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }
}
