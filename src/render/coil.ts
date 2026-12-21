import { AdditiveBlending, BufferAttribute, BufferGeometry, Mesh, NormalBlending, type Scene, ShaderMaterial, Vector3 } from 'three';

/**
 * The Baliste gathering its shot (backlog 414, the user 23/12: « comme une bobine de lumière laser », after the banded
 * cyan sphere of a VFX pack): a ribbon of light wound round its barrel, base to mouth, laid on the barrel like a band.
 * A real mesh, not streaks, so its edges stay sharp: saturated cyan, a paler core, a thin dark rim, drawn with normal
 * blending so the white barrel under it does not wash it out; a second, wider strip adds a cyan halo about it.
 * The shader places the strip on the helix from a few uniforms; `draw` each frame it charges, `endFrame` drops the rest.
 */
const SEG = 320; // along the helix, enough for 8 turns

function strip(): BufferGeometry {
  const g = new BufferGeometry();
  const a: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= SEG; i++) {
    a.push(i / SEG, -1, 0, i / SEG, 1, 0);
    if (i < SEG) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  g.setAttribute('position', new BufferAttribute(new Float32Array(a), 3)); // s along the helix, across the band (-1..1)
  g.setIndex(index);
  return g;
}

const VERTEX = /* glsl */ `
  uniform vec3 mouth, axis, side, up;
  uniform float len, radius, turns, phase, width;
  varying float vAcross, vS;
  void main() {
    float s = position.x;
    float a = 6.2832 * turns * s - phase;
    vec3 p = mouth - axis * len * (1.0 - s) + axis * (position.y * width * 0.5) + (side * cos(a) + up * sin(a)) * radius;
    vAcross = position.y;
    vS = s;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

const RIBBON = /* glsl */ `
  uniform float k;
  varying float vAcross, vS;
  void main() {
    float t = abs(vAcross);
    float aa = fwidth(t) * 1.5;
    vec3 core = vec3(0.78, 0.98, 1.0), cyan = vec3(0.0, 0.8, 1.0), rim = vec3(0.01, 0.16, 0.36);
    vec3 c = mix(core, cyan, smoothstep(0.28 - aa, 0.28 + aa, t));
    c = mix(c, rim, smoothstep(0.8 - aa, 0.8 + aa, t));
    float glow = 0.9 + 1.0 * k; // brighter and brighter up to the shot (no tone mapping here: cyan stays cyan)
    c *= mix(glow, 1.0, step(0.8, t));
    float ends = smoothstep(0.0, 0.03, vS) * smoothstep(1.0, 0.97, vS);
    gl_FragColor = vec4(c, (1.0 - smoothstep(1.0 - aa, 1.0, t)) * ends);
  }
`;

const HALO = /* glsl */ `
  uniform float k;
  varying float vAcross, vS;
  void main() {
    float t = abs(vAcross);
    float a = exp(-t * t * 4.0) * (0.3 + 0.5 * k) * smoothstep(0.0, 0.03, vS) * smoothstep(1.0, 0.97, vS);
    gl_FragColor = vec4(vec3(0.0, 0.62, 1.0) * a, 0.0);
  }
`;

type Pair = { ribbon: Mesh<BufferGeometry, ShaderMaterial>; halo: Mesh<BufferGeometry, ShaderMaterial> };

export class Coils {
  private readonly geometry = strip();
  private readonly live = new Map<number, Pair>();
  private readonly seen = new Set<number>();

  constructor(private readonly scene: Scene) {}

  private make(fragment: string, additive: boolean, order: number): Mesh<BufferGeometry, ShaderMaterial> {
    const mat = new ShaderMaterial({
      uniforms: {
        mouth: { value: new Vector3() }, axis: { value: new Vector3() }, side: { value: new Vector3() }, up: { value: new Vector3() },
        len: { value: 1 }, radius: { value: 0.2 }, turns: { value: 5 }, phase: { value: 0 }, width: { value: 0.2 }, k: { value: 0 },
      },
      vertexShader: VERTEX,
      fragmentShader: fragment,
      transparent: true,
      depthWrite: false,
      blending: additive ? AdditiveBlending : NormalBlending,
      premultipliedAlpha: additive,
    });
    const m = new Mesh(this.geometry, mat);
    m.frustumCulled = false;
    m.renderOrder = order;
    return m;
  }

  /** Wind the coil of entity `id` round a barrel `len` long, back from `mouth` along -`axis` (unit, horizontal). */
  draw(id: number, mouth: Vector3, axis: Vector3, len: number, radius: number, turns: number, phase: number, width: number, k: number): void {
    let pair = this.live.get(id);
    if (!pair) {
      pair = { halo: this.make(HALO, true, 9), ribbon: this.make(RIBBON, false, 10) };
      this.scene.add(pair.halo, pair.ribbon);
      this.live.set(id, pair);
    }
    this.seen.add(id);
    for (const [m, w] of [[pair.ribbon, width], [pair.halo, width * 2.6]] as const) {
      const u = m.material.uniforms;
      u.mouth.value.copy(mouth);
      u.axis.value.copy(axis);
      u.side.value.set(-axis.z, 0, axis.x);
      u.up.value.set(0, 1, 0);
      u.len.value = len;
      u.radius.value = radius;
      u.turns.value = turns;
      u.phase.value = phase;
      u.width.value = w;
      u.k.value = k;
    }
  }

  /** Drop the coils not drawn this frame (their Baliste fired, died or is out of sight). */
  endFrame(): void {
    for (const [id, p] of this.live)
      if (!this.seen.has(id)) {
        this.scene.remove(p.halo, p.ribbon);
        p.halo.material.dispose();
        p.ribbon.material.dispose();
        this.live.delete(id);
      }
    this.seen.clear();
  }
}
