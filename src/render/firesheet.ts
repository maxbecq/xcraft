import { InstancedBufferAttribute, InstancedMesh, Matrix4, PlaneGeometry, Quaternion, type Scene, ShaderMaterial, Vector3 } from 'three';

/**
 * Flames drawn, not pasted (the user 08/12: « on voit que ce sont des gros sprites collés dessus »; fire B: « un
 * enflammement encore plus réaliste »): tongues of fire, each an upright quad turned to the camera whose shader cuts a
 * flame out of two layers of noise rising through it, ragged at its edges and broken up at its top, white-yellow at its
 * foot, orange, then dark red where it tears off; swaying, each on its own beat. One instanced mesh per fire.
 */
const GEO = new PlaneGeometry(1, 1).translate(0, 0.5, 0);

const VERT = /* glsl */ `
attribute float aSeed;
uniform float uTime;
varying vec2 vUv;
varying float vSeed;
void main() {
  vUv = uv;
  vSeed = aSeed;
  mat4 m = modelMatrix * instanceMatrix;
  vec3 base = (m * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
  float w = length(m[0].xyz), h = length(m[1].xyz);
  // turned to the camera about the vertical: a flame stands up
  vec3 right = normalize(vec3(viewMatrix[0][0], 0.0, viewMatrix[2][0]));
  float sway = (sin(uTime * 2.7 + aSeed * 7.0) + 0.5 * sin(uTime * 5.3 + aSeed * 3.0)) * 0.18 * uv.y * uv.y;
  vec3 p = base + right * (position.x + sway) * w + vec3(0.0, position.y * h, 0.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const FRAG = /* glsl */ `
uniform float uTime;
uniform float uK;
uniform float uGreen;
varying vec2 vUv;
varying float vSeed;
float h21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float n2(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) { return 0.5 * n2(p) + 0.25 * n2(p * 2.03 + 1.7) + 0.125 * n2(p * 4.01 + 3.1) + 0.0625 * n2(p * 8.1 + 5.3); }
void main() {
  vec2 uv = vUv;
  float t = uTime + vSeed * 13.0;
  float a = fbm(vec2(uv.x * 2.6 + vSeed * 5.0, uv.y * 2.0 - t * 1.7));
  float b = fbm(vec2(uv.x * 5.5 - vSeed * 3.0, uv.y * 4.2 - t * 2.9));
  // the tongue: narrowing as it rises, bent and frayed by the noise, soft at its edges
  float x = (uv.x - 0.5) * 2.0 + (a - 0.5) * 1.6 * uv.y + (b - 0.5) * 0.5 * uv.y;
  float width = pow(1.0 - uv.y, 0.6) * (0.55 + 0.5 * b);
  float body = 1.0 - smoothstep(0.0, width, abs(x));
  float top = 1.0 - smoothstep(0.25 + 0.4 * a, 0.95, uv.y + (b - 0.5) * 0.5);
  float f = body * top * smoothstep(0.0, 0.12, uv.y);
  f *= smoothstep(0.2, 0.55, b + (1.0 - uv.y) * 0.5); // torn into licks towards its top
  f = clamp(f * 1.6, 0.0, 1.0);
  float heat = f * (1.0 - uv.y * 0.8);
  // deep red where it tears off, orange in its body, yellow low in it, a little white at its very foot
  vec3 col = mix(vec3(0.5, 0.06, 0.01), vec3(0.95, 0.32, 0.03), smoothstep(0.05, 0.4, heat));
  col = mix(col, vec3(1.0, 0.62, 0.12), smoothstep(0.45, 0.8, heat));
  col = mix(col, vec3(1.0, 0.9, 0.6), smoothstep(0.9, 1.0, heat) * 0.7);
  // the Dieux' green: their drawn flames' recipe (tools/fx-flammes-teintes.py), set to give the same hue on screen
  float l = max(col.r, max(col.g, col.b));
  vec3 n = col / l;
  col = mix(col, l * pow(vec3(0.2 * n.g + 0.6 * n.b, 0.62 + 0.3 * n.g, 0.17 + 0.6 * n.b), vec3(1.4)), uGreen);
  float alpha = f * f * (3.0 - 2.0 * f) * uK;
  if (alpha < 0.01) discard;
  gl_FragColor = vec4(col * 0.92, alpha);
}`;

const M = new Matrix4();
const P = new Vector3();
const Q = new Quaternion();
const S = new Vector3();

export class FireSheets {
  readonly mesh: InstancedMesh;
  private readonly time = { value: Math.random() * 10 };
  private readonly k = { value: 0 };
  /** Each tongue's place in the fire: bearing, distance (0-1 of the fire's radius), height and width (parts of its height). */
  private readonly tongues: { a: number; d: number; h: number; w: number }[] = [];

  constructor(scene: Scene, n: number, green = false) {
    const mat = new ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uTime: this.time, uK: this.k, uGreen: { value: green ? 1 : 0 } }, transparent: true, depthWrite: false, toneMapped: false });
    this.mesh = new InstancedMesh(GEO, mat, n);
    const seeds = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      seeds[i] = Math.random();
      // the tall ones in the middle, smaller round them
      const d = Math.sqrt(Math.random());
      this.tongues.push({ a: Math.random() * Math.PI * 2, d, h: (1.05 - 0.55 * d) * (0.75 + 0.4 * Math.random()), w: 0.5 + 0.3 * Math.random() });
    }
    this.mesh.geometry = GEO.clone();
    this.mesh.geometry.setAttribute('aSeed', new InstancedBufferAttribute(seeds, 1));
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.userData.noPick = true;
    scene.add(this.mesh);
  }

  /** One frame: the fire at `at` (its foot), `r` wide, flames `h` high, at strength k (0-1: their height and opacity). */
  place(at: Vector3, r: number, h: number, k: number, dt: number): void {
    this.time.value += dt;
    this.k.value = Math.min(1, k * 1.5);
    this.tongues.forEach((t, i) => {
      const hh = h * t.h * (0.35 + 0.65 * k);
      P.set(at.x + Math.cos(t.a) * t.d * r, at.y, at.z + Math.sin(t.a) * t.d * r);
      S.set(hh * t.w, hh, 1);
      this.mesh.setMatrixAt(i, M.compose(P, Q, S));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    (this.mesh.material as ShaderMaterial).dispose();
  }
}
