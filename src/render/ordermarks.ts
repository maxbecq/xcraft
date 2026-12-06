import { AdditiveBlending, BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Mesh, PlaneGeometry, type Scene, ShaderMaterial } from 'three';
import { type GameMap, heightAt } from '../map';
import { orderColor } from '../access';
import { RUNE_GLSL } from '../game/pose-runes';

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

/** A mark's square, times the radius asked: the move's arrows land from further out (the user's wish of 05/12), a
 * fifth less far than at first (1.6, was 2: provisional, the user's request of 05/12). */
const SPAN: Record<OrderKind, number> = { move: 1.6, attack: 1, gather: 1, rally: 1 };

/**
 * Drawn on the square from its centre (p, -1..1), at t (0..1) of its life:
 * move: under the four arrows diving on the point (ARROW_VERTEX), their light on the ground, wide and faint while they
 * are high, closing in and brightening as they come down; where they strike, a flash and a ring that spreads (the
 * user's wishes of 05/12: « des flèches avec halo qui plongent sur le point cliqué », a dive « en 3D », « départ à
 * l'horizontale puis plongeon et trajectoire verticale au point d'impact »);
 * attack: four brackets closing round the point with a short turn that stops, a thin ring locked in the middle;
 * gather: a golden wave spreading out from the resource, two thin rings and four small sparks, discreet;
 * rally: a ring closing in and four chevrons converging on the point, in cyan.
 */
/** Share of the mark's life the arrows take to dive; where they start, out from the point and up (in mark radii). */
const FALL = 0.5;
const REACH = 1.0;
const HEIGHT = 0.9;
const DEFINES = { FALL: FALL.toFixed(2), REACH: REACH.toFixed(2), HEIGHT: HEIGHT.toFixed(2) };

/**
 * The held mark (a ring and three chevrons, breathing a little), lit as the move's mark lights its strike: a white-hot
 * core in a halo of the order's colour. The move's mark ends on exactly this, so the held one takes over without a
 * seam (the user's request of 05/12: same size, place, colour and halo; the move's mark is the reference).
 * p: in held-mark radii; now: seconds.
 */
const HELD_GLSL = /* glsl */ `
${RUNE_GLSL}
float band(float d, float w) { return smoothstep(w, w * 0.4, abs(d)); }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
// A rune of the pose's circle (pose-runes.ts) standing at c, its foot towards -up, s tall, w its strokes' half-width.
float runeMark(vec2 p, vec2 c, vec2 up, float s, float id, float w) {
  vec2 q = p - c;
  vec2 g = vec2(dot(q, vec2(up.y, -up.x)), dot(q, up)) / s + vec2(0.0, 0.5);
  return band(runeGlyph(g, id), w / s) * step(abs(g.x), 0.45 + w / s) * step(-w / s, g.y) * step(g.y, 1.0 + w / s);
}
float heldShape(vec2 p, float w) {
  float v = band(length(p) - 0.45, w);
  if (runes > 0.5) {
    // A Dieux player's: three runes stand out of the ring where the chevrons were, apart from it (no bars, 06/12).
    for (int i = 0; i < 3; i++) {
      float a = 1.5708 + float(i) * 2.0944;
      vec2 o = vec2(cos(a), sin(a));
      v = max(v, runeMark(p, o * 0.72, o, 0.5, float(i) * 5.0 + 2.0, w));
    }
    return v;
  }
  float a = atan(p.y, p.x) + 1.5708;
  float k = floor(a / 2.0944 + 0.5);
  vec2 q = rot(k * 2.0944) * p;
  q = vec2(q.x, -q.y);
  return max(v, band((q.y - 0.62) - abs(q.x) * 0.9, w) * step(abs(q.x), 0.26 + w));
}
vec3 heldLight(vec2 p, vec3 color, float now) {
  float core = heldShape(p, 0.06), halo = heldShape(p, 0.18);
  return (color * min(1.0, halo * 0.6 + core) + vec3(0.55) * core) * (0.85 + 0.15 * sin(now * 4.0)) * 0.85;
}`;

const fragment = /* glsl */ `
uniform float t;
uniform int kind;
uniform vec3 color;
uniform float now;
uniform float land;
uniform float keep;
uniform float runes;
varying vec2 vUv;
${HELD_GLSL}
float chevrons(vec2 p, float n, float d) {
  float a = atan(p.y, p.x) + 1.5708;
  float sector = 6.28318 / n;
  float k = floor(a / sector + 0.5);
  vec2 q = rot(k * sector) * p; // this chevron's axis along +y
  q = vec2(q.x, -q.y);
  float v = band((q.y - d) - abs(q.x) * 0.9, 0.06) * step(abs(q.x), 0.2);
  return v;
}
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float e = 1.0 - pow(1.0 - t, 3.0); // eased out
  float v = 0.0;
  if (kind == 0) {
    float s = min(1.0, t / FALL), f = s * s;                 // eased in, as the arrows fall
    float on = 1.0 - smoothstep(FALL - 0.06, FALL + 0.04, t);
    float uu = pow(s, 1.6), mm = 1.0 - uu;
    float d = REACH * (mm * mm * mm + 0.9 * mm * mm * uu);   // right under each arrow (its curve, seen from above)
    float sig = mix(0.32, 0.07, f);
    float lit = 0.0;
    for (int i = 0; i < 4; i++) {
      float a = 0.7854 + float(i) * 1.5708;
      vec2 q = p - vec2(cos(a), sin(a)) * d;
      lit += exp(-dot(q, q) / (sig * sig));
    }
    lit *= mix(0.12, 0.8, f) * on;
    if (runes > 0.5) {
      // A Dieux player's: no arrows; a circle of runes draws itself round wide, turning, and closes onto the point.
      float rr = mix(1.0, 0.45 * land, f);
      float turn = fract((atan(p.y, p.x) + 3.14159) / 6.28318);
      float drawn = smoothstep(min(1.0, s * 2.2), min(1.0, s * 2.2) - 0.05, turn) + step(0.45, s);
      float circ = band(r - rr, 0.05) * drawn;
      for (int i = 0; i < 3; i++) {
        float a = 1.5708 + float(i) * 2.0944 + 1.6 * (1.0 - f);
        vec2 o = vec2(cos(a), sin(a));
        circ = max(circ, runeMark(p, o * (rr + 0.3 * mix(1.0, land, f)), o, 0.5 * mix(1.0, land, f), float(i) * 5.0 + 2.0, 0.06) * smoothstep(0.1, 0.35, s));
      }
      lit = circ * mix(0.45, 0.9, f) * on;
    }
    // The strike: a flash, then a ring spreading out to the held mark's ring (land: its radius here, in mark radii,
    // over 0.45), whose look it turns into, so the held mark taking over at the end changes nothing.
    float hit = max(0.0, t - FALL) / (1.0 - FALL);
    float go = 1.0 - pow(1.0 - min(1.0, hit / 0.6), 2.0);
    float ring = band(r - mix(0.06, 0.45 * land, go), mix(0.06, 0.06 * land, go)) * step(FALL, t);
    float flash = smoothstep(0.25, 0.0, r) * step(FALL, t) * (1.0 - smoothstep(0.0, 0.35, hit));
    float glow = max(lit, ring * 0.5 + flash * 0.6);
    float hot = max(ring, flash);
    // The core goes white-hot, the halo keeps the order's colour.
    vec3 strike = (color * min(1.0, glow + hot) + vec3(0.55) * hot) * 0.85;
    float held = smoothstep(0.35, 1.0, hit);
    vec3 c = mix(strike, heldLight(p / land, color, now), held);
    // Handed to the held mark (keep): no fade at the end; else it goes out (the units already there).
    float fade = smoothstep(0.0, 0.06, t) * (1.0 - (1.0 - keep) * smoothstep(0.75, 1.0, t));
    gl_FragColor = vec4(c * fade, 1.0);
    return;
  }
  if (kind == 3) {
    v = band(r - mix(0.95, 0.3, e), 0.07);
    if (runes > 0.5) for (int i = 0; i < 4; i++) {
      float a = 0.7854 + float(i) * 1.5708;
      vec2 o = vec2(cos(a), sin(a));
      v = max(v, runeMark(p, o * mix(1.0, 0.6, e), -o, 0.5, float(i) * 3.0 + 1.0, 0.06)); // runes converging, apart from the ring
    }
    else v = max(v, chevrons(p, 4.0, mix(1.0, 0.35, e)));
  } else if (kind == 1) {
    float snap = min(1.0, t * 2.2);
    float b = mix(0.95, 0.45, 1.0 - pow(1.0 - snap, 3.0));
    vec2 q = abs(rot(0.7 * (1.0 - snap) * (1.0 - snap)) * p);
    float h = band(q.y - b, 0.06) * step(b - 0.28, q.x) * step(q.x, b + 0.03);
    float w = band(q.x - b, 0.06) * step(b - 0.28, q.y) * step(q.y, b + 0.03);
    v = max(max(h, w), band(r - 0.28, 0.04) * snap);
    if (runes > 0.5) {
      // A Dieux player's: four runes close round the point with the brackets' turn, pointing in, clear of the ring.
      v = band(r - 0.28, 0.04) * snap;
      for (int i = 0; i < 4; i++) {
        float a = 0.7854 + float(i) * 1.5708 + 0.7 * (1.0 - snap) * (1.0 - snap);
        vec2 o = vec2(cos(a), sin(a));
        v = max(v, runeMark(p, o * (b + 0.12), -o, 0.5, float(i) * 7.0 + 4.0, 0.08));
      }
    }
  } else {
    // Thin and discreet (the user's choice of 2026-11-28): about half the peak of the other marks.
    v = band(r - mix(0.2, 1.0, e), 0.045) + 0.6 * band(r - mix(0.1, 0.75, max(0.0, e - 0.25) / 0.75), 0.035) * step(0.25, t);
    for (int i = 0; i < 4; i++) {
      float a = float(i) * 1.571 + 0.4 * sin(float(i) * 7.1);
      vec2 s = vec2(cos(a), sin(a)) * mix(0.25, 0.95, e);
      if (runes > 0.5) v += runeMark(p, s, normalize(s), 0.32, float(i) * 2.0 + 9.0, 0.045); // small runes for sparks
      else v += smoothstep(0.04, 0.0, length(p - s));
    }
    v = min(v, 1.0) * 0.55;
  }
  float fade = smoothstep(0.0, 0.08, t) * (1.0 - t * t);
  gl_FragColor = vec4(color * min(v, 1.0) * fade * 0.85, 1.0);
}`;

const vertex = /* glsl */ `
varying vec2 vUv;
void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;

/**
 * The move's arrows, in the air: one quad each (position: x across, y back from the tip, in mark radii; z which arrow),
 * turned towards the eye along its flight. Each flies a curve on its diagonal (a cubic Bézier): level at first, from
 * REACH out and HEIGHT up, towards the point, then bending down to strike it upright, faster and faster, its trail
 * longer with its speed.
 */
const ARROW_VERTEX = /* glsl */ `
uniform float t;
varying vec2 vQ;
varying float vTail;
void main() {
  float s = min(1.0, t / FALL), u = pow(s, 1.6);
  float a = 0.7854 + position.z * 1.5708;
  vec2 o = vec2(cos(a), sin(a));
  // In the arrow's vertical plane: (out from the point, up). Level at the start, upright at the end.
  vec2 p0 = vec2(REACH, HEIGHT), p1 = vec2(REACH * 0.3, HEIGHT), p2 = vec2(0.0, HEIGHT * 0.45), p3 = vec2(0.0);
  float m = 1.0 - u;
  vec2 b = m * m * m * p0 + 3.0 * m * m * u * p1 + 3.0 * m * u * u * p2 + u * u * u * p3;
  vec2 d = 3.0 * m * m * (p1 - p0) + 6.0 * m * u * (p2 - p1) + 3.0 * u * u * (p3 - p2);
  vec4 tip = modelMatrix * vec4(o.x * b.x, b.y, o.y * b.x, 1.0);
  vec3 dir = normalize(mat3(modelMatrix) * vec3(o.x * d.x, d.y, o.y * d.x));
  float k = length(modelMatrix[0].xyz);
  vec3 side = normalize(cross(dir, cameraPosition - tip.xyz));
  vTail = 0.15 + 0.35 * s;
  vQ = vec2(position.x, position.y * (vTail + 0.1) / 0.75);
  gl_Position = projectionMatrix * viewMatrix * vec4(tip.xyz + (side * vQ.x - dir * vQ.y) * k, 1.0);
}`;

/** An arrow as the ground mark drew it before (the user prefers it, 05/12): a chevron head, a trail fading behind it;
 * a white-hot core in a halo of the order's colour. */
const ARROW_FRAGMENT = /* glsl */ `
uniform float t;
uniform vec3 color;
varying vec2 vQ;
varying float vTail;
float band(float d, float w) { return smoothstep(w, w * 0.4, abs(d)); }
float arrow(vec2 q, float w) {
  float head = band(q.y - abs(q.x) * 1.6, w) * smoothstep(0.17 + w, 0.17, abs(q.x)) * smoothstep(-1.5 * w, 0.0, q.y);
  float shaft = smoothstep(w * 1.4, w * 0.3, abs(q.x)) * smoothstep(0.0, 0.08, q.y) * (1.0 - smoothstep(0.0, vTail, q.y));
  return max(head, shaft * 0.8);
}
void main() {
  float core = arrow(vQ, 0.05), halo = arrow(vQ, 0.22);
  float on = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(FALL - 0.06, FALL + 0.02, t));
  gl_FragColor = vec4((color * min(1.0, halo * 0.6 + core) + vec3(0.55) * core) * on * 0.85, 1.0);
}`;

/** The four arrows' quads, shared by every mark. */
const arrowQuads = (): BufferGeometry => {
  const pos: number[] = [];
  for (let k = 0; k < 4; k++) for (const [x, y] of [[-0.5, -0.35], [0.5, -0.35], [0.5, 0.75], [-0.5, -0.35], [0.5, 0.75], [-0.5, 0.75]]) pos.push(x, y, k);
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(pos, 3));
};

/** The held mark's radius (tiles, before the zoom's widening). */
export const HELD_RADIUS = 0.6;
/** Destinations held at once (a draw each). */
const HELD = 16;
/** Destinations nearer than this (tiles) are one: a group's move spreads its units round the point clicked. */
const GROUP = 3;

/**
 * Where the picked units are going, one point per group of destinations closer than `gap` (their middle): a group
 * sent somewhere shows one mark, two groups sent apart two. The points are the destinations of the orders under way
 * only, not those queued behind them with Shift (the user's request of 05/12: the mark stays while the order runs).
 */
export function destinations(points: [number, number][], gap = GROUP): [number, number][] {
  const groups: { x: number; z: number; n: number }[] = [];
  for (const [x, z] of points) {
    const g = groups.find((g) => Math.hypot(g.x / g.n - x, g.z / g.n - z) < gap);
    if (g) (g.x += x), (g.z += z), g.n++;
    else groups.push({ x, z, n: 1 });
  }
  return groups.map((g) => [g.x / g.n, g.z / g.n]);
}

/**
 * A mark on the ground: its draped square, the move's arrows, when it was given. `holding`: a destination it stands for
 * (hold), which keeps it up past its life, frozen on its last image: the held mark is the move's mark itself, so the
 * two match on any relief (the user's report of 05/12: on rough ground the flat held mark did not meet it).
 */
type Mark = { mesh: Mesh<PlaneGeometry, ShaderMaterial>; arrows: Mesh<BufferGeometry, ShaderMaterial>; t0: number; move: boolean; r: number; holding?: Kept };
/** A held destination: where its units go (x, z), where its mark shows (at, from the move's mark it took over), since when. */
type Kept = { x: number; z: number; at: [number, number]; since: number; from?: Mark };
/** Whether a mark's life (since `t0`) is over at `now` (ms): one sum for the move's mark ending and the held one starting. */
const over = (now: number, t0: number) => (now - t0) / 1000 / LIFE >= 1;

/** Shared by every mark: 1 for a Dieux player, whose marks are drawn in runes (the user, 06/12), else 0. */
const RUNES = { value: 0 };

export class OrderMarks {
  /** The player plays Dieux: runes in place of the arrows, brackets, chevrons and sparks. Set once by main.ts. */
  set runes(on: boolean) {
    RUNES.value = on ? 1 : 0;
  }

  private readonly marks: Mark[] = [];
  /** The destinations held, each since when (its mark shows once its order's arrows have struck). */
  private kept: Kept[] = [];

  constructor(scene: Scene, private readonly map: GameMap) {
    const quads = arrowQuads();
    // Enough for every held destination besides the marks of orders just given.
    for (let i = 0; i < POOL + HELD; i++) {
      const material = new ShaderMaterial({
        uniforms: { t: { value: 0 }, kind: { value: 0 }, color: { value: new Color() }, now: { value: 0 }, land: { value: 1 }, keep: { value: 0 }, runes: RUNES },
        vertexShader: vertex,
        fragmentShader: fragment,
        defines: DEFINES,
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
      // The move's arrows: one more draw while a move's mark is up, none otherwise.
      const arrows = new Mesh(quads, new ShaderMaterial({
        uniforms: { t: { value: 0 }, color: material.uniforms.color },
        vertexShader: ARROW_VERTEX,
        fragmentShader: ARROW_FRAGMENT,
        defines: DEFINES,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        toneMapped: false,
        side: DoubleSide, // turned to the eye, either face may show
      }));
      arrows.visible = false;
      arrows.renderOrder = 4;
      arrows.userData.noPick = true;
      arrows.frustumCulled = false;
      scene.add(arrows);
      this.marks.push({ mesh, arrows, t0: 0, move: false, r: 0 });
    }
  }

  /**
   * A mark of `kind` at x, z (tiles), `radius` tiles across its middle (what was clicked, or the bare spot); a move's
   * ends on the held mark, `held` tiles across (hold's radius).
   */
  show(kind: OrderKind, x: number, z: number, radius: number, now: number, held = radius): void {
    const m = this.free();
    const { mesh } = m;
    radius *= SPAN[kind];
    this.drape(m, x, z, radius);
    mesh.material.uniforms.kind.value = KIND[kind];
    mesh.material.uniforms.color.value.setHex(orderColor(kind, COLOR[kind])); // or the colour-blind palette's
    mesh.visible = true;
    m.arrows.visible = kind === 'move' && !RUNES.value;
    m.arrows.position.set(x, heightAt(this.map, x, z) + 0.06, z);
    m.arrows.scale.setScalar(radius);
    mesh.material.uniforms.land.value = Math.min(1, held / radius);
    mesh.material.uniforms.keep.value = 0;
    m.t0 = now;
    m.move = kind === 'move';
  }

  /** A mark to draw with: one not up, else the oldest of those not holding a destination (always one: HELD at most). */
  private free(): Mark {
    const idle = this.marks.find((m) => !m.mesh.visible && !m.holding);
    if (idle) return idle;
    return this.marks.filter((m) => !m.holding).reduce((a, b) => (b.t0 < a.t0 ? b : a));
  }

  /** A mark's square at x, z, `radius` tiles across its middle, laid over the ground point by point. */
  private drape(m: Mark, x: number, z: number, radius: number): void {
    const { mesh } = m;
    mesh.position.set(x, 0, z);
    mesh.scale.set(radius, 1, radius);
    // y in world units, the mesh unscaled on that axis.
    const pos = mesh.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(this.map, x + pos.getX(i) * radius, z + pos.getZ(i) * radius) + 0.06);
    pos.needsUpdate = true;
    m.r = radius;
  }

  /**
   * Once a frame: the destinations of the picked units' moves (destinations), `radius` tiles across. A new one shows
   * once its order's arrows have struck; one no longer there (reached, replaced, the unit unpicked or dead) goes.
   */
  hold(points: [number, number][], radius: number, now: number): void {
    // A new one takes over the move's mark struck near it (where that shows, from when it was given), if there is one.
    const live = this.marks.filter((m) => m.move && m.mesh.visible && !m.holding);
    this.kept = points.slice(0, HELD).map(([x, z]): Kept => {
      const old = this.kept.find((k) => Math.hypot(k.x - x, k.z - z) < 0.5);
      if (old) return { ...old, x, z };
      const m = live.find((m) => Math.hypot(m.mesh.position.x - x, m.mesh.position.z - z) < GROUP);
      return m ? { x, z, at: [m.mesh.position.x, m.mesh.position.z], since: m.t0, from: m } : { x, z, at: [x, z], since: now };
    });
    // Each mark stands for the destination that took it over, or none: one whose destination went goes out (faded if
    // still in its life, at once if already frozen).
    for (const m of this.marks) {
      const k = this.kept.find((k) => k.from === m && k.since === m.t0);
      m.holding = k;
      if (m.move && m.mesh.visible) m.mesh.material.uniforms.keep.value = k ? 1 : 0;
      if (!k && m.move && m.mesh.visible && over(now, m.t0)) m.mesh.visible = false;
    }
    for (const k of this.kept) {
      if (!over(now, k.since)) continue;
      let m = k.from && k.from.holding === k ? k.from : undefined;
      if (!m) {
        // No move's mark of its own (picked while already on its way): a mark of its own, at its end from the start.
        m = this.free();
        this.drape(m, k.at[0], k.at[1], radius);
        const u = m.mesh.material.uniforms;
        u.kind.value = KIND.move;
        u.color.value.setHex(orderColor('move', COLOR.move));
        u.land.value = 1;
        u.keep.value = 1;
        m.t0 = k.since;
        m.move = true;
        m.arrows.visible = false;
        m.mesh.visible = true;
        k.from = m;
        m.holding = k;
      }
      // Frozen on its last image; widened or narrowed with the zoom as the held mark always was (no change the frame it
      // takes over: the same zoom as when it was given).
      const r = radius / m.mesh.material.uniforms.land.value;
      if (Math.abs(r - m.r) > 1e-4) this.drape(m, k.at[0], k.at[1], r);
      m.mesh.material.uniforms.t.value = 1;
      m.mesh.material.uniforms.now.value = now / 1000;
    }
  }

  /** Once a frame. */
  update(now: number): void {
    for (const m of this.marks) {
      if (!m.mesh.visible) continue;
      // Over: out, unless it holds a destination (then frozen on its last image, its arrows gone).
      if (over(now, m.t0)) {
        m.arrows.visible = false;
        if (m.holding) m.mesh.material.uniforms.t.value = 1;
        else m.mesh.visible = false;
      } else m.mesh.material.uniforms.t.value = m.arrows.material.uniforms.t.value = (now - m.t0) / 1000 / LIFE;
      m.mesh.material.uniforms.now.value = now / 1000;
    }
  }
}
