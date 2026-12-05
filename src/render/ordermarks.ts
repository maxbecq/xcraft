import { AdditiveBlending, Color, Mesh, PlaneGeometry, type Scene, ShaderMaterial } from 'three';
import { type GameMap, heightAt } from '../map';
import { orderColor } from '../access';

/** What an order was: each has its own mark on the ground (the user's choice of 2026-11-28, « A et B ensemble »). */
export type OrderKind = 'move' | 'attack' | 'gather' | 'rally';

/** Which mark an order leaves: an attack first (an attack-move onto a field is an attack, Codex 2026-11-29), then a
 * resource gathered, else a move; a rally point keeps its own. */
export function orderKind(rally: boolean, attack: boolean, resource: boolean): OrderKind {
  return rally ? 'rally' : attack ? 'attack' : resource ? 'gather' : 'move';
}

const COLOR: Record<OrderKind, number> = { move: 0x8dff8a, attack: 0xff5a3a, gather: 0xffd860, rally: 0x7fe8ff };
const KIND: Record<OrderKind, number> = { move: 0, attack: 1, gather: 2, rally: 3 };
/** How long a mark lasts (s). */
const LIFE = 0.6;
/** Marks at once: the oldest is taken for a new one. */
const POOL = 6;
/** Grid of the mark's square, laid over the ground point by point so it follows the relief. */
const SEGMENTS = 12;

/** A mark's square, times the radius asked: the move's arrows dive from further out (the user's wish of 05/12). */
const SPAN: Record<OrderKind, number> = { move: 2, attack: 1, gather: 1, rally: 1 };

/**
 * Drawn on the square from its centre (p, -1..1), at t (0..1) of its life:
 * move: four glowing arrows diving on the point, faster and faster, a trail behind them; where they meet, a flash and a
 * ring that spreads (the user's wish of 05/12, « des flèches avec halo qui plongent sur le point cliqué »);
 * attack: four brackets closing round the point with a short turn that stops, a thin ring locked in the middle;
 * gather: a golden wave spreading out from the resource, two thin rings and four small sparks, discreet;
 * rally: a ring closing in and four chevrons converging on the point, in cyan.
 */
const fragment = /* glsl */ `
uniform float t;
uniform int kind;
uniform vec3 color;
varying vec2 vUv;
float band(float d, float w) { return smoothstep(w, w * 0.4, abs(d)); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
float chevrons(vec2 p, float n, float d) {
  float a = atan(p.y, p.x) + 1.5708;
  float sector = 6.28318 / n;
  float k = floor(a / sector + 0.5);
  vec2 q = rot(k * sector) * p; // this chevron's axis along +y
  q = vec2(q.x, -q.y);
  float v = band((q.y - d) - abs(q.x) * 0.9, 0.06) * step(abs(q.x), 0.2);
  return v;
}
// An arrow on each diagonal, its tip at d from the centre pointing in, its trail tail long behind it; w its width
// (the core thin, the halo wide).
float arrows(vec2 p, float d, float tail, float w) {
  float a = atan(p.y, p.x) - 0.7854;
  float k = floor(a / 1.5708 + 0.5);
  vec2 q = rot(k * 1.5708 + 0.7854) * p;    // this arrow's axis along +x, outwards
  q = vec2(q.y, q.x - d);                    // x across it, y back from its tip
  float head = band(q.y - abs(q.x) * 1.6, w) * smoothstep(0.17 + w, 0.17, abs(q.x)) * smoothstep(-1.5 * w, 0.0, q.y);
  float shaft = smoothstep(w * 1.4, w * 0.3, abs(q.x)) * smoothstep(0.0, 0.08, q.y) * (1.0 - smoothstep(0.0, tail, q.y));
  return max(head, shaft * 0.8);
}
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float e = 1.0 - pow(1.0 - t, 3.0); // eased out
  float v = 0.0;
  if (kind == 0) {
    float s = min(1.0, t / 0.5);
    float d = mix(1.1, 0.08, pow(s, 1.7));                   // eased in: they dive
    float on = 1.0 - smoothstep(0.42, 0.55, t);              // gone as they strike
    float core = arrows(p, d, 0.15 + 0.35 * s, 0.05);
    float halo = arrows(p, d, 0.15 + 0.35 * s, 0.22);
    float hit = max(0.0, t - 0.45) / 0.55;                   // the strike: a flash, then a ring spreading out
    float ring = band(r - mix(0.06, 0.5, sqrt(hit)), mix(0.06, 0.02, hit)) * step(0.45, t) * (1.0 - hit);
    float flash = smoothstep(0.22, 0.0, r) * step(0.45, t) * (1.0 - smoothstep(0.0, 0.35, hit));
    float glow = max(halo * 0.6 * on, ring * 0.5 + flash * 0.6);
    float hot = max(core * on, max(ring, flash));
    float fade = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.75, 1.0, t));
    // The core goes white-hot, the halo keeps the order's colour.
    gl_FragColor = vec4((color * min(1.0, glow + hot) + vec3(0.55) * hot) * fade * 0.85, 1.0);
    return;
  }
  if (kind == 3) {
    v = band(r - mix(0.95, 0.3, e), 0.07);
    v = max(v, chevrons(p, 4.0, mix(1.0, 0.35, e)));
  } else if (kind == 1) {
    float snap = min(1.0, t * 2.2);
    float b = mix(0.95, 0.45, 1.0 - pow(1.0 - snap, 3.0));
    vec2 q = abs(rot(0.7 * (1.0 - snap) * (1.0 - snap)) * p);
    float h = band(q.y - b, 0.06) * step(b - 0.28, q.x) * step(q.x, b + 0.03);
    float w = band(q.x - b, 0.06) * step(b - 0.28, q.y) * step(q.y, b + 0.03);
    v = max(max(h, w), band(r - 0.28, 0.04) * snap);
  } else {
    // Thin and discreet (the user's choice of 2026-11-28): about half the peak of the other marks.
    v = band(r - mix(0.2, 1.0, e), 0.045) + 0.6 * band(r - mix(0.1, 0.75, max(0.0, e - 0.25) / 0.75), 0.035) * step(0.25, t);
    for (int i = 0; i < 4; i++) {
      float a = float(i) * 1.571 + 0.4 * sin(float(i) * 7.1);
      vec2 s = vec2(cos(a), sin(a)) * mix(0.25, 0.95, e);
      v += smoothstep(0.04, 0.0, length(p - s));
    }
    v = min(v, 1.0) * 0.55;
  }
  float fade = smoothstep(0.0, 0.08, t) * (1.0 - t * t);
  gl_FragColor = vec4(color * min(v, 1.0) * fade * 0.85, 1.0);
}`;

const vertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

type Mark = { mesh: Mesh<PlaneGeometry, ShaderMaterial>; t0: number };

/**
 * Where an order was given, a mark on the ground for LIFE seconds: its own shape per kind of order, laid over the
 * terrain. A pool of meshes made once; none drawn when no mark is up.
 */
export class OrderMarks {
  private readonly marks: Mark[] = [];
  private next = 0;

  constructor(scene: Scene, private readonly map: GameMap) {
    for (let i = 0; i < POOL; i++) {
      const material = new ShaderMaterial({
        uniforms: { t: { value: 0 }, kind: { value: 0 }, color: { value: new Color() } },
        vertexShader: vertex,
        fragmentShader: fragment,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        toneMapped: false,
      });
      const mesh = new Mesh(new PlaneGeometry(2, 2, SEGMENTS, SEGMENTS).rotateX(-Math.PI / 2), material);
      mesh.visible = false;
      mesh.renderOrder = 3;
      mesh.userData.noPick = true;
      mesh.frustumCulled = false;
      scene.add(mesh);
      this.marks.push({ mesh, t0: 0 });
    }
  }

  /** A mark of `kind` at x, z (tiles), `radius` tiles across its middle (what was clicked, or the bare spot). */
  show(kind: OrderKind, x: number, z: number, radius: number, now: number): void {
    const m = this.marks[this.next];
    this.next = (this.next + 1) % POOL;
    const { mesh } = m;
    mesh.position.set(x, 0, z);
    radius *= SPAN[kind];
    mesh.scale.set(radius, 1, radius);
    // Over the ground, point by point (y in world units, the mesh unscaled on that axis).
    const pos = mesh.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(this.map, x + pos.getX(i) * radius, z + pos.getZ(i) * radius) + 0.06);
    pos.needsUpdate = true;
    mesh.material.uniforms.kind.value = KIND[kind];
    mesh.material.uniforms.color.value.setHex(orderColor(kind, COLOR[kind])); // or the colour-blind palette's
    mesh.visible = true;
    m.t0 = now;
  }

  /** Once a frame. */
  update(now: number): void {
    for (const m of this.marks) {
      if (!m.mesh.visible) continue;
      const t = (now - m.t0) / 1000 / LIFE;
      if (t >= 1) m.mesh.visible = false;
      else m.mesh.material.uniforms.t.value = t;
    }
  }
}
