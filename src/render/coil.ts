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

// value noise and a small fbm, shared by the shaders
const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
  }
  float fbm(vec2 p) { return 0.5 * noise(p) + 0.3 * noise(p * 2.1 + 3.7) + 0.2 * noise(p * 4.3 + 7.1); }
`;

// the strip on the helix, its width breathing and its path trembling a little; vFace: how much it faces the camera
const VERTEX = /* glsl */ `
  uniform vec3 mouth, axis, side, up;
  uniform float len, radius, turns, phase, width, time, k;
  varying float vAcross, vS, vFace;
  ${NOISE}
  void main() {
    float s = position.x;
    float a = 6.2832 * turns * s - phase;
    float breathe = 1.0 + 0.35 * (noise(vec2(s * 30.0 - time * 3.0, time * 2.0)) - 0.5);
    float shake = (noise(vec2(s * 60.0, time * 25.0)) - 0.5) * (0.02 + 0.03 * k);
    vec3 n = side * cos(a) + up * sin(a);
    vec3 p = mouth - axis * len * (1.0 - s) + axis * (position.y * width * 0.5 * breathe + shake) + n * (radius + shake * 0.6);
    vAcross = position.y;
    vS = s;
    vFace = max(0.0, dot(n, normalize(cameraPosition - p)));
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;

// the band itself: fine strands running along it, edges torn by noise, a thin bright heart, lit more where it faces
// the camera; normal blending, so the white barrel under it does not wash its cyan out
const RIBBON = /* glsl */ `
  uniform float k, time, turns;
  varying float vAcross, vS, vFace;
  ${NOISE}
  void main() {
    float t = abs(vAcross);
    float along = vS * turns * 14.0; // ~ per tile along the band
    float strands = fbm(vec2(along * 1.5 - time * 9.0, vAcross * 7.0 + time * 0.7));
    float fine = noise(vec2(along * 6.0 - time * 20.0, vAcross * 18.0));
    float edge = 0.72 + 0.3 * fbm(vec2(along * 2.5 + time * 4.0, time * 3.0)); // torn: where the band ends, frame by frame
    float body = 1.0 - smoothstep(edge - 0.22, edge, t);
    float heart = exp(-t * t * 40.0) * (0.7 + 0.6 * noise(vec2(along * 3.0 - time * 14.0, 1.0)));
    float flicker = 0.75 + 0.5 * noise(vec2(time * 18.0, vS * 9.0));
    float light = min(1.7, (0.5 + 0.8 * vFace) * flicker * (1.0 + 0.8 * k));
    vec3 cyan = vec3(0.0, 0.72, 1.0), pale = vec3(0.75, 0.98, 1.0), deep = vec3(0.0, 0.25, 0.6);
    vec3 c = mix(deep, cyan, smoothstep(0.15, 0.55, strands)) * light;
    c += pale * (0.55 * heart + 0.35 * fine * fine * body) * min(light, 1.3);
    float alpha = body * (0.8 + 0.6 * strands) * smoothstep(0.0, 0.03, vS) * smoothstep(1.0, 0.97, vS);
    gl_FragColor = vec4(c, clamp(alpha, 0.0, 1.0));
  }
`;

// the veil: a wider, softer, streaky glow about the band, added to what is behind
const HALO = /* glsl */ `
  uniform float k, time, turns;
  varying float vAcross, vS, vFace;
  ${NOISE}
  void main() {
    float t = abs(vAcross);
    float along = vS * turns * 14.0;
    float wisps = fbm(vec2(along * 0.8 - time * 6.0, vAcross * 4.0 - time));
    float a = exp(-t * t * 3.0) * wisps * (0.25 + 0.55 * k) * (0.5 + 0.7 * vFace) * smoothstep(0.0, 0.03, vS) * smoothstep(1.0, 0.97, vS);
    gl_FragColor = vec4(vec3(0.0, 0.6, 1.0) * a, 0.0);
  }
`;

type Pair = { ribbon: Mesh<BufferGeometry, ShaderMaterial>; halo: Mesh<BufferGeometry, ShaderMaterial> };

export class Coils {
  private readonly geometry = strip();
  private readonly live = new Map<number, Pair>();
  private readonly seen = new Set<number>();
  /** Pairs no longer drawn, hidden and kept for the next coil: their programs are not thrown away and rebuilt at each shot (Fable review 22/12). */
  private readonly spare: Pair[] = [];

  constructor(private readonly scene: Scene) {
    // One hidden in the scene from the start: the warm-up compiles its programs, not the first shot gathered.
    const pair = this.pair();
    pair.halo.visible = pair.ribbon.visible = false;
    this.spare.push(pair);
  }

  private pair(): Pair {
    const pair = { halo: this.make(HALO, true, 9), ribbon: this.make(RIBBON, false, 10) };
    this.scene.add(pair.halo, pair.ribbon);
    return pair;
  }

  private make(fragment: string, additive: boolean, order: number): Mesh<BufferGeometry, ShaderMaterial> {
    const mat = new ShaderMaterial({
      uniforms: {
        mouth: { value: new Vector3() }, axis: { value: new Vector3() }, side: { value: new Vector3() }, up: { value: new Vector3() },
        len: { value: 1 }, radius: { value: 0.2 }, turns: { value: 5 }, phase: { value: 0 }, width: { value: 0.2 }, k: { value: 0 }, time: { value: 0 },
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
      pair = this.spare.pop() ?? this.pair();
      pair.halo.visible = pair.ribbon.visible = true;
      this.live.set(id, pair);
    }
    this.seen.add(id);
    for (const [m, w] of [[pair.ribbon, width], [pair.halo, width * 3]] as const) {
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
      u.time.value = performance.now() / 1000;
    }
  }

  /** Drop the coils not drawn this frame (their Baliste fired, died or is out of sight). */
  endFrame(): void {
    for (const [id, p] of this.live)
      if (!this.seen.has(id)) {
        p.halo.visible = p.ribbon.visible = false;
        this.spare.push(p);
        this.live.delete(id);
      }
    this.seen.clear();
  }
}
