import { AdditiveBlending, BufferAttribute, BufferGeometry, Mesh, ShaderMaterial, Vector3 } from 'three';

/**
 * The Sphinx's breath (the user, 06/12: "plus continu et dense", after his pictures of gold dust): a ribbon of fine gold
 * grains from its mouth to its foe, dense in its heart, widening as it goes and winding in three strands round its line,
 * a thin gold haze about it. Drawn in a shader on a strip turned to the camera: the grains are cells of a fine grid
 * running down the strip, each lit or not by a hash, so thousands of them cost one draw call. One mesh per breath
 * pouring (a pool, reused); `lite` (low graphics) keeps one strand and fewer grains.
 */
const SEGMENTS = 48;
const STRANDS = 3;

function strip(): BufferGeometry {
  const g = new BufferGeometry();
  const a: number[] = [];
  const index: number[] = [];
  for (let s = 0; s < STRANDS; s++)
    for (let i = 0; i <= SEGMENTS; i++) {
      const u = i / SEGMENTS;
      a.push(u, -1, s, u, 1, s);
      if (i < SEGMENTS) {
        const k = (s * (SEGMENTS + 1) + i) * 2;
        index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
    }
  g.setAttribute('position', new BufferAttribute(new Float32Array(a), 3)); // u, side, strand (the shader places it)
  g.setIndex(index);
  return g;
}

export class SandRibbon {
  readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  busy = false;

  constructor() {
    const mat = new ShaderMaterial({
      uniforms: {
        p0: { value: new Vector3() },
        p1: { value: new Vector3() },
        p2: { value: new Vector3() },
        time: { value: 0 },
        head: { value: 0 },
        fade: { value: 1 },
        reach: { value: 1 },
        lite: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform vec3 p0, p1, p2;
        uniform float time, reach;
        varying vec3 vA;
        vec3 at(float u) { return p0 * (1.0 - u) * (1.0 - u) + p1 * 2.0 * u * (1.0 - u) + p2 * u * u; }
        void main() {
          float u = position.x, s = position.z;
          vec3 c = at(u);
          vec3 tan = normalize(at(min(1.0, u + 0.01)) - at(max(0.0, u - 0.01)));
          vec3 view = normalize(cameraPosition - c);
          vec3 side = normalize(cross(tan, view));
          vec3 up = normalize(cross(side, tan));
          // the strands wind round the line, wider downstream: volutes rolling towards the foe
          float ph = s * 2.094;
          float amp = (s == 0.0 ? 0.25 : 1.0) * (0.02 + 0.16 * u) * min(1.6, reach / 3.0 + 0.4);
          c += side * sin(u * 7.0 - time * 5.0 + ph) * amp + up * cos(u * 5.0 - time * 4.0 + ph) * amp * 0.7;
          // a cone: thin at the mouth, wide at the foe; the side strands thinner
          float w = mix(0.07, 0.42, sqrt(u)) * (s == 0.0 ? 1.0 : 0.55);
          c += side * position.y * w;
          vA = vec3(u, position.y, s);
          gl_Position = projectionMatrix * viewMatrix * vec4(c, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float time, head, fade, reach, lite;
        varying vec3 vA;
        float h1(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        // grains on a grid of cells, one per cell at a random spot, lit with odds 'keep', running down the stream
        float grains(vec2 p, float keep, float size) {
          vec2 c = floor(p), f = fract(p);
          vec2 o = vec2(h1(c), h1(c + 3.7)) * 0.7 + 0.15;
          float g = 1.0 - smoothstep(size * 0.4, size, length(f - o));
          return g * step(h1(c + 9.1), keep) * (0.5 + h1(c + 5.3));
        }
        void main() {
          float u = vA.x, across = abs(vA.y), s = vA.z;
          if (lite > 0.5 && s > 0.0) discard;
          // the stream's front reaching the foe, its end fading as the breath stops
          float front = 1.0 - smoothstep(head - 0.08, head, u);
          float body = exp(-across * across * 3.5) * front * fade * (0.55 + 0.45 * smoothstep(0.0, 0.15, u));
          if (body < 0.01) discard;
          float run = time * 9.0;
          vec2 q = vec2(u * reach * 34.0 - run, (vA.y * 0.5 + 0.5) * 9.0 + s * 13.0);
          float keep = (lite > 0.5 ? 0.6 : 0.95) * body;
          float g = grains(q, keep, 0.42) + 0.8 * grains(q * vec2(1.9, 1.7) + 17.0, keep * 0.9, 0.38) + (lite > 0.5 ? 0.0 : 0.6 * grains(q * vec2(3.1, 2.9) + 41.0, keep, 0.36));
          // a twinkle: each grain catching the light now and then, as gold scales do
          float tw = 0.7 + 0.6 * sin(time * 11.0 + h1(floor(q)) * 40.0);
          vec3 gold = mix(vec3(1.0, 0.42, 0.06), vec3(1.0, 0.7, 0.28), h1(floor(q) + 1.3));
          vec3 col = gold * g * tw * 1.2 * body + vec3(1.0, 0.6, 0.18) * body * 0.08 * (s == 0.0 ? 1.0 : 0.5);
          // less dazzling (the user, 06/12): each channel held under a warm gold, so the grains piled up at the mouth
          // stay gold instead of burning white and blooming
          gl_FragColor = vec4(min(col, vec3(0.95, 0.68, 0.3)), 1.0);
        }`,
    });
    this.mesh = new Mesh(strip(), mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 5;
  }

  /** Lays the breath along its curve: `head` how far down it the front has got (0..1), `fade` its strength. */
  set(p0: Vector3, p1: Vector3, p2: Vector3, time: number, head: number, fade: number, lite: boolean): void {
    const u = this.mesh.material.uniforms;
    u.p0.value.copy(p0);
    u.p1.value.copy(p1);
    u.p2.value.copy(p2);
    u.time.value = time;
    u.head.value = head;
    u.fade.value = fade;
    u.reach.value = p0.distanceTo(p2);
    u.lite.value = lite ? 1 : 0;
  }
}
