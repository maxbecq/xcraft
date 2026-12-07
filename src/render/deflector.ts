import { AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, FrontSide, type Box3, Mesh, type Object3D, PlaneGeometry, Points, RingGeometry, ShaderMaterial, type Side, SphereGeometry, Vector3 } from 'three';

/**
 * The Déflecteur's field (the user, 07/12, after the spirals: « Je pensais plutôt à ce type d'animation, là c'est trop
 * basique », with a clip for reference): a bubble of energy round the tower, its edge frosted white and ragged, inside it
 * a matter of violet and cyan streaks swirling as a storm seen through glass; under it a dark pool and two cyan rings on
 * the ground; fine sparks round it. Every few seconds a ring of light climbs the bubble, a tilted one sweeps round it, and
 * a white flash fills it. Built in `holder`'s space round `box` (the building, in that space); returns its frame update.
 */
const NOISE = `
float dfH(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
float dfN(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(dfH(i), dfH(i + vec3(1, 0, 0)), f.x), mix(dfH(i + vec3(0, 1, 0)), dfH(i + vec3(1, 1, 0)), f.x), f.y),
             mix(mix(dfH(i + vec3(0, 0, 1)), dfH(i + vec3(1, 0, 1)), f.x), mix(dfH(i + vec3(0, 1, 1)), dfH(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
float dfF(vec3 p) { return 0.55 * dfN(p) + 0.3 * dfN(p * 2.1 + 3.7) + 0.15 * dfN(p * 4.3 + 7.1); }`;

/** The bubble: streaks of plasma swirling inside, a ragged frosted rim, a white flash (uFlash). Back faces dimmer. */
const bubbleMat = (u: Record<string, { value: number }>, side: Side) =>
  new ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    side,
    vertexShader: `varying vec3 vP; varying float vRim;
void main() {
  vP = normalize(position);
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vRim = 1.0 - abs(dot(normalize(normalMatrix * normal), normalize(-mv.xyz)));
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `uniform float uT; uniform float uFlash; uniform float uSeed; varying vec3 vP; varying float vRim;
${NOISE}
void main() {
  // the matter turns about a tilted axis, twisted with height, as a storm inside
  float a = uT * 0.45 + vP.y * 1.3;
  float c = cos(a), s = sin(a);
  vec3 q = vec3(c * vP.x - s * vP.z, vP.y, s * vP.x + c * vP.z);
  float n = dfF(q * 2.6 + vec3(uSeed, uT * 0.12, 0.0));
  float clouds = smoothstep(0.38, 0.72, n);
  // short parallel strokes, slanted, broken by the clouds: the hatching of the clip
  float hatch = smoothstep(0.45, 1.0, sin((q.x * 0.6 + q.y * 1.0 + q.z * 0.4) * 85.0 + n * 9.0))
    * smoothstep(0.25, 0.4, fract((q.x - q.y * 0.6 + q.z * 0.3) * 11.0 + n * 3.0));
  float streak = hatch * smoothstep(0.4, 0.7, dfN(q * 6.0 + uT * 0.3));
  vec3 deep = vec3(0.03, 0.02, 0.16);
  vec3 col = mix(deep, vec3(0.16, 0.14, 0.56), clouds);
  col = mix(col, mix(vec3(0.3, 0.75, 1.0), vec3(0.8, 0.98, 1.0), clouds * clouds), streak * (0.45 + 0.55 * clouds));
  float alpha = 0.55 + 0.3 * clouds + 0.15 * streak;
  // the rim: frosted white, ragged where a noise eats into it, speckled
  float rag = dfN(vP * 9.0 + vec3(0.0, uT * 0.7, uSeed));
  float frost = pow(smoothstep(0.55 - 0.2 * rag, 0.84, vRim), 1.6) * (0.75 + 0.25 * step(0.3, dfN(vP * 40.0 + uT)));
  col = mix(col, vec3(0.97, 0.99, 1.0), frost);
  alpha = max(alpha, frost);
  col = mix(col, vec3(1.0), uFlash * 0.85);
  alpha = mix(alpha, 0.9, uFlash);
  gl_FragColor = vec4(col, alpha * ${side === BackSide ? '0.5' : '0.85'});
}`,
  });

/** The ground: a dark blue pool under the bubble, two cyan rings round it, breathing slowly. */
const groundMat = (u: Record<string, { value: number }>) =>
  new ShaderMaterial({
    uniforms: u,
    transparent: true,
    depthWrite: false,
    vertexShader: `varying vec2 vUv; void main() { vUv = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uT; uniform float uFlash; varying vec2 vUv;
void main() {
  float r = length(vUv) * 1.3; // 1 at the bubble's radius
  float pool = (1.0 - smoothstep(0.95, 1.3, r)) * 0.6;
  float b = 0.012 * sin(uT * 1.3);
  float ring = smoothstep(0.022, 0.0, abs(r - 1.06 - b)) + smoothstep(0.018, 0.0, abs(r - 1.2 + b)) * 0.8;
  vec3 col = mix(vec3(0.05, 0.07, 0.3), vec3(0.55, 1.0, 1.0), clamp(ring, 0.0, 1.0));
  gl_FragColor = vec4(col + uFlash * 0.4, clamp(pool + ring * 0.9, 0.0, 1.0));
}`,
  });

/** A ring of light passing over the bubble: thin, broken in places, its strength uOn. */
const ringMat = (t: { value: number }, on: { value: number }) =>
  new ShaderMaterial({
    uniforms: { uT: t, uOn: on },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: 2,
    vertexShader: `varying vec2 vP; void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform float uT; uniform float uOn; varying vec2 vP;
${NOISE}
void main() {
  float a = atan(vP.y, vP.x);
  float gaps = smoothstep(0.3, 0.55, dfN(vec3(a * 3.0, uT * 2.0, 0.0)));
  gl_FragColor = vec4(vec3(0.75, 0.97, 1.0) * uOn * (0.35 + 0.65 * gaps), 1.0);
}`,
  });

/** Fine sparks: tiny hard points, twinkling, a few pixels wide. */
const sparkMat = (t: { value: number }) =>
  new ShaderMaterial({
    uniforms: { uT: t },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    vertexShader: `uniform float uT; attribute float aSeed; varying float vTw;
void main() {
  vTw = pow(0.5 + 0.5 * sin(uT * (2.0 + aSeed * 3.0) + aSeed * 40.0), 3.0);
  // each drifts slowly round the axis and up, back down when it reaches the top
  float a = uT * (0.15 + 0.2 * aSeed);
  vec3 p = vec3(cos(a) * position.x - sin(a) * position.z, position.y, sin(a) * position.x + cos(a) * position.z);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_PointSize = 2.5;
  gl_Position = projectionMatrix * mv;
}`,
    fragmentShader: `varying float vTw;
void main() {
  if (length(gl_PointCoord - 0.5) > 0.5) discard;
  gl_FragColor = vec4(vec3(0.85, 0.97, 1.0) * vTw, 1.0);
}`,
  });

export function deflectorField(holder: Object3D, box: Box3, seed: number): (t: number) => void {
  const size = box.getSize(new Vector3());
  const H = size.y;
  const R = Math.max(0.56 * H, 0.72 * Math.max(size.x, size.z));
  const cx = (box.min.x + box.max.x) / 2;
  const cz = (box.min.z + box.max.z) / 2;
  const ground = box.min.y;
  const cy = ground + H * 0.5;
  const t = { value: 0 };
  const flash = { value: 0 };
  const u = { uT: t, uFlash: flash, uSeed: { value: (seed * 0.618) % 1 * 50 } };
  const own = (o: Mesh | Points, order: number) => {
    o.userData.noPick = true;
    o.userData.noShadow = true;
    o.renderOrder = order;
    holder.add(o);
    return o;
  };

  const sphere = new SphereGeometry(R, 48, 32);
  for (const [side, order] of [[BackSide, 5], [FrontSide, 7]] as const) own(new Mesh(sphere, bubbleMat(u, side)), order).position.set(cx, cy, cz);

  const pool = own(new Mesh(new PlaneGeometry(R * 2.6, R * 2.6), groundMat(u)), 4);
  pool.rotation.x = -Math.PI / 2;
  pool.position.set(cx, ground + 0.03 * H, cz);

  // the climbing ring (flat, scaled to the bubble's girth at its height) and the tilted sweeping one
  const climbOn = { value: 0 };
  const sweepOn = { value: 0 };
  const climb = own(new Mesh(new RingGeometry(0.97, 1, 96), ringMat(t, climbOn)), 8);
  climb.rotation.x = -Math.PI / 2;
  const sweep = own(new Mesh(new RingGeometry(R * 1.12, R * 1.16, 96), ringMat(t, sweepOn)), 8);
  sweep.position.set(cx, cy, cz);

  // sparks round the bubble, a little outside it
  const N = 48;
  const pos = new Float32Array(N * 3);
  const seeds = new Float32Array(N);
  let h = seed * 9301 + 49297;
  const rnd = () => ((h = (h * 9301 + 49297) % 233280) / 233280);
  for (let i = 0; i < N; i++) {
    const a = rnd() * Math.PI * 2;
    const r = R * (1.05 + 0.45 * rnd());
    pos.set([Math.cos(a) * r, (rnd() * 1.6 - 0.5) * R, Math.sin(a) * r], i * 3);
    seeds[i] = rnd();
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new BufferAttribute(seeds, 1));
  own(new Points(g, sparkMat(t)), 9).position.set(cx, cy, cz);

  const CYCLE = 5.5;
  const offset = ((seed * 0.371) % 1) * CYCLE;
  const fade = (x: number, a: number, b: number) => Math.max(0, Math.min(1, (x - a) / 0.25, (b - x) / 0.25));
  return (time: number) => {
    t.value = time;
    const k = (time + offset) % CYCLE;
    // 0..1.6 s: a ring climbs the bubble from its foot to its crown
    const up = k / 1.6;
    climbOn.value = k < 1.6 ? fade(k, 0, 1.6) * 0.9 : 0;
    const y = R * (-0.75 + 1.6 * Math.min(1, up));
    const girth = Math.sqrt(Math.max(0, R * R - y * y)) * 1.03;
    climb.visible = climbOn.value > 0 && girth > 0.01;
    climb.position.set(cx, cy + y, cz);
    climb.scale.setScalar(Math.max(0.001, girth));
    // 0.6..2.4 s: a tilted ring sweeps round it
    sweepOn.value = fade(k, 0.6, 2.4) * 0.8;
    sweep.visible = sweepOn.value > 0;
    sweep.rotation.set(1.15, time * 2.2, 0.35, 'YXZ');
    // ~2.4 s: a white flash fills it, gone in a third of a second
    const f = k - 2.4;
    flash.value = f > 0 ? Math.min(1, f / 0.06) * Math.exp(-Math.max(0, f - 0.06) * 9) : 0;
  };
}
