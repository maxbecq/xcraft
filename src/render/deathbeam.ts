import { AdditiveBlending, BufferAttribute, Color, DoubleSide, MathUtils, Mesh, NormalBlending, PlaneGeometry, type Scene, ShaderMaterial, SphereGeometry, Vector3 } from 'three';

/**
 * Hadès's Rayon de mort after the user's reference (19/12, xcraft-revues/effets/sorts/rayon-mort-1912/: « remplacer
 * notre rayon par celui de la vidéo, en reprenant sa texture et ses couleurs »), from his staff to his foe as before:
 * a flat ribbon always facing the camera, a very thin white heart, electric blue round it, a blue-violet haze going
 * clear fast, no hard edge, a grain streaming along it, its width and glow alive. Where it strikes, a bluish shock
 * shell (the colours' burst and the sparks are Effects.deathBeam's). Added to the ground scene, as the gods' other
 * marks (godfx.ts). Render only.
 */

const BEAM_VERT = /* glsl */ `uniform vec3 uA; uniform vec3 uB; uniform float uW;
varying vec2 vUv;
varying float vLen;
void main() {
  // the quad's x across (-1..1), y along (0 at uA, 1 at uB); turned round the axis to face the camera
  vec3 axis = uB - uA;
  vec3 p = uA + axis * position.y;
  vec3 toEye = normalize(cameraPosition - p);
  vec3 side = normalize(cross(axis, toEye));
  p += side * position.x * uW;
  vUv = vec2(position.x, position.y);
  vLen = length(axis);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

const NOISE = /* glsl */ `
float dH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float dN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(dH(i), dH(i + vec2(1, 0)), f.x), mix(dH(i + vec2(0, 1)), dH(i + vec2(1, 1)), f.x), f.y); }
float dF(vec2 p) { return 0.55 * dN(p) + 0.3 * dN(p * 2.2 + 5.3) + 0.15 * dN(p * 4.7 + 9.1); }
`;

/** Where its axis wanders across (in half-widths) and how wide it is there, at `along` (world units from Hadès) and
 * `y` (0..1): waves of several lengths running up it toward the foe, pinches and swells moving along; held at its two
 * ends. The reference's beam (rayon-mort-1912/images f001-f044) sways, breathes and pulses this way. */
const LIVE = /* glsl */ `
float bend(float along, float y) {
  // no clean wave: noise of several lengths and unequal heights, the shortest trembling fast
  float w = 0.16 * (dN(vec2(along * 0.7 - uT * 6.0, uSeed)) - 0.5)
          + 0.12 * (dN(vec2(along * 1.9 - uT * 13.0, uSeed + 7.0)) - 0.5)
          + 0.09 * (dN(vec2(along * 4.3 - uT * 27.0, uSeed + 13.0)) - 0.5)
          + 0.06 * (dN(vec2(along * 9.7 - uT * 48.0, uSeed + 21.0)) - 0.5)
          + 0.04 * sin(along * 1.3 - uT * 10.0 + uSeed);
  return w * 2.0 * smoothstep(0.0, 0.12, y) * smoothstep(0.0, 0.08, 1.0 - y);
}
float swell(float along) {
  return 0.75 + 0.4 * dN(vec2(along * 1.6 - uT * 20.0, uSeed + 4.0)) + 0.15 * dN(vec2(along * 5.0 - uT * 36.0, uSeed + 8.0));
}
// a matter streaming along it toward the foe (v5, the user: « l'autre ressemble davantage à un fluide »): two layers
// of streaks, long along it and fine across, at two speeds
float stream(float x, float along) {
  float a = dF(vec2(x * 5.0 + uSeed, along * 0.9 - uT * 30.0));
  float b = dF(vec2(x * 9.0 + uSeed + 4.0, along * 2.3 - uT * 52.0));
  return 0.6 * a + 0.4 * b;
}
// how bright it beats: a quick pulse and a flicker
float pulse() { return 0.85 + 0.12 * sin(uT * 23.0 + uSeed) + 0.12 * (dN(vec2(uT * 14.0, uSeed)) - 0.5); }
`

/** Its flanks: night blue near black along its sides, softening into a blue-violet haze going clear (normal blending,
 * so that it reads dark on light ground as the reference's does on its own). */
const BODY_FRAG = /* glsl */ `uniform float uK; uniform float uT; uniform float uFront; uniform float uSeed;
varying vec2 vUv;
varying float vLen;
${NOISE}
${LIVE}
void main() {
  if (vUv.y > uFront) discard;
  float along = vUv.y * vLen;
  float sw = swell(along);
  float x = (vUv.x * 2.4 - bend(along, vUv.y)) / sw;
  float a = abs(x);
  float flow = stream(x * 0.4, along);
  // its edges torn and changing all the time, the tears running along it
  float tear = dF(vec2(x * 1.6 + uSeed, along * 1.8 - uT * 26.0));
  // a deep blue bed under its light (so the ground does not wash its blue out), going night blue near black on its
  // flanks and fading softly
  float bed = exp(-pow(max(a - 0.45 - 0.5 * (tear - 0.5), 0.0), 2.0) * 1.5) * (0.65 + 0.55 * flow);
  float dark = smoothstep(0.08, 0.45, a);
  vec3 c = mix(vec3(0.0, 0.07, 0.32), vec3(0.0, 0.006, 0.04), dark);
  float alpha = min(bed, 1.0) * 0.95 * uK * smoothstep(0.0, 0.03, vUv.y) * smoothstep(0.0, 0.02, uFront - vUv.y + 0.005);
  if (alpha <= 0.003) discard;
  gl_FragColor = vec4(c, alpha);
}`;

/** Its light: a thin white heart that wavers and breaks in places, electric blue round it, two thin threads winding
 * round the heart and coming away from it, a grain streaming toward the foe. */
const FILAMENT_FRAG = /* glsl */ `uniform float uK; uniform float uT; uniform float uFront; uniform float uSeed;
varying vec2 vUv;
varying float vLen;
${NOISE}
${LIVE}
void main() {
  if (vUv.y > uFront) discard;
  float along = vUv.y * vLen;
  float sw = swell(along);
  float x = (vUv.x * 2.4 - bend(along, vUv.y)) / sw;
  float flow = stream(x, along);
  // the heart flickering and broken in places, the breaks running along it
  float breaks = smoothstep(0.25, 0.55, dN(vec2(along * 2.2 - uT * 26.0, uSeed + 9.0)));
  float flick = 0.7 + 0.3 * dN(vec2(uT * 30.0, along * 0.5));
  float heart = exp(-x * x * 420.0) * breaks * flick;
  vec3 c = vec3(0.45, 0.75, 1.0) * heart * 0.75
         + vec3(0.0, 0.28, 0.95) * exp(-x * x * 13.0) * (0.2 + 1.1 * flow * flow) * (0.6 + 0.4 * breaks)
         + vec3(0.0, 0.08, 0.45) * exp(-x * x * 6.0) * (0.1 + 0.4 * flow);
  // two threads winding round it, now near, now further off, fading in and out
  for (int i = 0; i < 2; i++) {
    float fi = float(i);
    float off = 0.8 * (dN(vec2(along * 1.7 - uT * (9.0 + 3.0 * fi), fi * 7.0 + uSeed)) - 0.5) + 0.35 * (dN(vec2(along * 4.1 - uT * 15.0, fi * 11.0 + uSeed)) - 0.5);
    float on = smoothstep(0.35, 0.7, dN(vec2(along * 1.2 - uT * 9.0, fi * 3.0 + uSeed + 2.0)));
    c += vec3(0.1, 0.45, 1.0) * exp(-pow(x - off, 2.0) * 260.0) * on * 0.6;
  }
  float k = uK * pulse() * smoothstep(0.0, 0.03, vUv.y) * smoothstep(0.0, 0.02, uFront - vUv.y + 0.005);
  c *= k;
  if (max(c.r, max(c.g, c.b)) <= 0.003) discard;
  gl_FragColor = vec4(c, 1.0);
}`;

/** The ball of energy on the staff's head the beam is born from (v5, the user: « il faut une boule autour de la tête
 * du bâton d'énergie de la même couleur du rayon »): a camera-facing disc at uA, uW across, its matter swirling and
 * streaming out, its edge torn. */
const ORB_VERT = /* glsl */ `uniform vec3 uA; uniform float uW;
varying vec2 vUv;
void main() {
  vec3 right = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vUv = vec2(position.x, position.y * 2.0 - 1.0);
  gl_Position = projectionMatrix * viewMatrix * vec4(uA + (right * vUv.x + up * vUv.y) * uW, 1.0);
}`;
const ORB_SHAPE = /* glsl */ `
float orbR() {
  float r = length(vUv);
  float ang = atan(vUv.y, vUv.x);
  float swirl = dF(vec2(ang * 1.6 + uT * 7.0 + r * 3.0, r * 3.0 - uT * 11.0 + uSeed));
  return r + 0.35 * (swirl - 0.5);
}
`;
const ORB_BED = /* glsl */ `uniform float uK; uniform float uT; uniform float uSeed;
varying vec2 vUv;
${NOISE}
${ORB_SHAPE}
void main() {
  float r = orbR();
  float a = smoothstep(0.85, 0.35, r) * 0.9 * uK;
  if (a <= 0.003) discard;
  gl_FragColor = vec4(mix(vec3(0.0, 0.07, 0.32), vec3(0.0, 0.006, 0.04), smoothstep(0.2, 0.7, r)), a);
}`;
const ORB_LIGHT = /* glsl */ `uniform float uK; uniform float uT; uniform float uSeed;
varying vec2 vUv;
${NOISE}
${ORB_SHAPE}
float pulse() { return 0.85 + 0.12 * sin(uT * 23.0 + uSeed) + 0.12 * (dN(vec2(uT * 14.0, uSeed)) - 0.5); }
void main() {
  float r = orbR();
  float n = dF(vec2(atan(vUv.y, vUv.x) * 2.0 - uT * 9.0, length(vUv) * 5.0 - uT * 16.0 + uSeed));
  vec3 c = vec3(0.45, 0.75, 1.0) * exp(-r * r * 30.0) * 0.9
         + vec3(0.0, 0.28, 0.95) * exp(-r * r * 6.0) * (0.3 + 0.9 * n)
         + vec3(0.0, 0.08, 0.45) * exp(-r * r * 2.5) * 0.4;
  c *= uK * pulse();
  if (max(c.r, max(c.g, c.b)) <= 0.003) discard;
  gl_FragColor = vec4(c, 1.0);
}`;

/** A soft ray of light (the Prêtresse's heal, after the Paladin's Holy Light): tapered at both ends, its width and glow
 * alive along it, twinkling; warm gold round a fine pale heart. y is 0 at its top, 1 at its foot. */
const SHAFT_FRAG = /* glsl */ `uniform float uK; uniform float uT; uniform float uSeed; uniform float uI; uniform float uHalo;
varying vec2 vUv;
varying float vLen;
${NOISE}
void main() {
  float y = vUv.y;
  float along = y * vLen;
  // melting into the air at its top (y 0), set firm on the head at its foot (y 1)
  float ends = smoothstep(0.0, 0.6, y) * smoothstep(0.0, 0.12, 1.0 - y);
  // its width and glow alive along it, over its own length however short it is: no even tube; wider toward its top
  float wide = (0.45 + 0.55 * dN(vec2(y * 3.5 + along * 1.2 - uT * 4.0, uSeed))) * mix(1.0, 0.55, y);
  float x = vUv.x / wide;
  float tw = 0.55 + 0.45 * dN(vec2(y * 5.0 + along * 2.0 - uT * 9.0, uSeed + 5.0)) * (0.75 + 0.25 * sin(uT * 31.0 + uSeed));
  // v6 (the vigie: a bright gold beam as WC3's, not thin threads): a white-gold heart in a gold glow; as its halo
  // (uHalo 1) a wide soft gold light round it
  vec3 c = uHalo > 0.5
    ? vec3(1.0, 0.68, 0.22) * exp(-x * x * 2.2) * 0.45
    : vec3(1.0, 0.7, 0.2) * exp(-x * x * 6.0) * 0.6 + vec3(1.0, 0.95, 0.8) * exp(-x * x * 40.0) * 1.1;
  c *= ends * tw * uK * uI;
  if (max(c.r, max(c.g, c.b)) <= 0.003) discard;
  gl_FragColor = vec4(c, 1.0);
}`;

/** A ribbon of light winding up round one cleansed (the Prêtresse's Dissipation, after LoL's Cleanse; v2 after the
 * vigie's notes: « des bandes plates gris-blanc, comme du papier »): a strip always facing the camera along a helix,
 * tapered to nothing at both ends, its stretch sliding up from the foot to above the head. aS runs 0 (tail) to 1 (head)
 * along it, position.x across (-1..1). */
const SWIRL_VERT = /* glsl */ `uniform float uT; uniform float uR; uniform float uH; uniform float uFront; uniform float uLen; uniform float uPh; uniform float uW;
attribute float aS;
varying vec2 vUv;
vec3 helix(float s) {
  float a = uPh + s * 7.5 + uT * 2.0;
  float r = uR * mix(1.0, 0.55, s) * (1.0 + 0.12 * sin(s * 9.0 + uT * 6.0 + uPh));
  return vec3(cos(a) * r, s * uH, sin(a) * r);
}
void main() {
  float s = uFront - uLen * (1.0 - aS);
  vec3 p = helix(s);
  vec3 tan = helix(s + 0.01) - p;
  vec4 w = modelMatrix * vec4(p, 1.0);
  vec3 side = normalize(cross(mat3(modelMatrix) * tan, cameraPosition - w.xyz));
  // tapered to nothing at both ends, widest a little behind its head
  float taper = pow(sin(3.14159 * clamp(aS, 0.0, 1.0)), 0.8) * smoothstep(-0.05, 0.05, s);
  w.xyz += side * position.x * uW * taper;
  vUv = vec2(position.x, aS);
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
/** Its pale blue edge, in normal blending so that it reads on light sand. */
const SWIRL_EDGE = /* glsl */ `uniform float uK;
varying vec2 vUv;
void main() {
  float a = exp(-vUv.x * vUv.x * 2.2) * 0.8 * uK * smoothstep(0.0, 0.3, vUv.y);
  if (a <= 0.003) discard;
  gl_FragColor = vec4(mix(vec3(0.1, 0.38, 0.95), vec3(0.45, 0.72, 1.0), vUv.y), a);
}`;
/** Its light heart: a narrow white-blue core, brightest toward its head. */
const SWIRL_CORE = /* glsl */ `uniform float uK;
varying vec2 vUv;
void main() {
  vec3 c = vec3(0.8, 0.92, 1.0) * exp(-vUv.x * vUv.x * 16.0) * (0.35 + 0.75 * vUv.y) * uK;
  if (max(c.r, max(c.g, c.b)) <= 0.003) discard;
  gl_FragColor = vec4(c, 1.0);
}`;
const SWIRL_N = 40;
const SWIRL = (() => {
  const g = new PlaneGeometry(2, 1, 1, SWIRL_N);
  // PlaneGeometry's rows run y from 0.5 down to -0.5: aS from 1 (head) to 0 (tail)
  const pos = g.getAttribute('position');
  const s = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) s[i] = pos.getY(i) + 0.5;
  g.setAttribute('aS', new BufferAttribute(s, 1));
  return g;
})();

/** A sharp thin shard of what was rid of (the Dissipation, v2: « des éclats fins et pointus »): a camera-facing
 * diamond from uA (its tail) to uB (its point), longest behind the point, a pale heart in its colour. */
const SHARD_FRAG = /* glsl */ `uniform float uK; uniform vec3 uC;
varying vec2 vUv;
void main() {
  float y = vUv.y;
  float hw = y < 0.75 ? y / 0.75 : (1.0 - y) / 0.25;
  float x = abs(vUv.x) / max(hw, 0.001);
  if (x > 1.0) discard;
  float core = exp(-x * x * 6.0);
  // its own colour first, a thin pale heart only near its axis
  vec3 c = (uC * 1.2 * (1.0 - x * 0.5) + vec3(1.0) * pow(core, 3.0) * 0.35) * uK;
  gl_FragColor = vec4(c, 1.0);
}`;

/** The bluish shell where it strikes: a sphere lit at its rim only. */
const SHELL_VERT = /* glsl */ `varying float vRim; void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vec3 n = normalize(mat3(modelMatrix) * normal);
  vRim = 1.0 - abs(dot(n, normalize(cameraPosition - w.xyz)));
  gl_Position = projectionMatrix * viewMatrix * w;
}`;
const SHELL_FRAG = /* glsl */ `uniform float uK; varying float vRim;
void main() {
  float k = pow(vRim, 3.0) * uK;
  if (k <= 0.003) discard;
  gl_FragColor = vec4(vec3(0.35, 0.6, 1.0) * k, 1.0);
}`;

/** A comet's quad, as BEAM_VERT's, bowed. */
const COMET_VERT = /* glsl */ `uniform vec3 uA; uniform vec3 uB; uniform float uW;
varying vec2 vUv;
varying float vLen;
void main() {
  // as BEAM_VERT, but bowed up on a shallow arc
  vec3 axis = uB - uA;
  vLen = length(axis);
  vec3 p = uA + axis * position.y + vec3(0.0, 1.0, 0.0) * sin(3.14159 * position.y) * vLen * 0.2;
  vec3 toEye = normalize(cameraPosition - p);
  vec3 side = normalize(cross(axis, toEye));
  p += side * position.x * uW;
  vUv = vec2(position.x, position.y);
  gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
}`;

/** Where across a comet's soft mass lies, at `h` (0 at its tail, 1 at its head) and `along` (world units): its axis
 * waving more toward the tail, its width swelling there as it frays (as Soraka's Astral Infusion). */
const COMET_SHAPE = /* glsl */ `
float cometX(float x, float h, float along) {
  // its tail twisting as smoke does (v5, the vigie: « une queue qui se tord en fumée lumineuse »), more so further back
  float t = (1.0 - h) * (1.0 - h);
  float wave = t * 0.55 * sin(along * 2.6 - uT * 11.0 + uSeed) + t * 0.45 * (dN(vec2(along * 1.8 - uT * 6.0, uSeed)) - 0.5);
  float wide = mix(1.25, 0.55, h) * (0.85 + 0.3 * dN(vec2(along * 2.0 - uT * 9.0, uSeed + 3.0)));
  return (x - wave) / wide;
}
// volutes turning inside it (v5: « des volutes qui tournent dans la comète »): noise whose domain is itself turned by
// noise, the whole carried along
float volute(float x, float along) {
  vec2 q = vec2(x * 1.6, along * 1.4 - uT * 7.0);
  float a = dF(q * 1.3 + vec2(uT * 2.0, uSeed)) * 6.2832;
  q += 0.6 * vec2(cos(a + uT * 4.0), sin(a + uT * 4.0));
  return dF(q * 1.8 + uSeed);
}
`;

/** A comet's dark-green body under its light (normal blending, so its green reads on light ground). */
const COMET_BODY = /* glsl */ `uniform float uK; uniform float uT; uniform float uFront; uniform float uBack; uniform float uSeed;
varying vec2 vUv;
varying float vLen;
${NOISE}
${COMET_SHAPE}
void main() {
  float y = vUv.y;
  if (y > uFront || y < uBack) discard;
  float h = (y - uBack) / max(uFront - uBack, 0.001); // 0 at its tail, 1 at its head
  float along = y * vLen;
  float a = abs(cometX(vUv.x, h, along));
  float fray = dF(vec2(vUv.x * 3.0 + uSeed, along * 2.0 - uT * 6.0));
  float v = volute(vUv.x, along);
  // its edge ragged as smoke further back, tearing and closing
  float edge = mix(0.75 + 0.9 * (v - 0.5), 1.0, h);
  float body = exp(-a * a * 3.0 / max(edge, 0.2)) * (0.65 + 0.6 * v) * smoothstep(0.0, 0.4, h + 0.3 * (fray - 0.5)) * smoothstep(0.0, 0.04, uFront - y + 0.01);
  float alpha = min(body, 1.0) * 0.85 * min(uK, 1.0);
  if (alpha <= 0.003) discard;
  gl_FragColor = vec4(mix(vec3(0.0, 0.3, 0.1), vec3(0.04, 0.62, 0.22), h), alpha);
}`;

/** Its light: a wide soft emerald to mint mass, no hard edge, brightest toward its round head, fraying into soft
 * grains toward its tail. */
const COMET_LIGHT = /* glsl */ `uniform float uK; uniform float uT; uniform float uFront; uniform float uBack; uniform float uSeed; uniform float uW;
varying vec2 vUv;
varying float vLen;
${NOISE}
${COMET_SHAPE}
void main() {
  float y = vUv.y;
  if (y > uFront || y < uBack) discard;
  float h = (y - uBack) / max(uFront - uBack, 0.001);
  float along = y * vLen;
  float a = abs(cometX(vUv.x, h, along));
  // soft grains further back, solid near its head
  // on a turned, warped domain and never cut hard, so it frays as soft smoke rather than square cells
  vec2 g = mat2(0.8, -0.6, 0.6, 0.8) * vec2(vUv.x * 4.0 + uSeed, along * 3.5 - uT * 12.0);
  float grain = dF(g + 0.8 * vec2(dN(g * 0.7 + 3.1), dN(g * 0.7 + 7.7)));
  float fray = mix(smoothstep(0.2, 0.9, grain + 0.35 * h), 1.0, smoothstep(0.3, 0.85, h));
  float flow = smoothstep(0.3, 0.72, volute(vUv.x, along)); // stretched so its swirls read as light and shade
  // a round head: the distance to it in world units
  vec2 d = vec2(vUv.x * uW, (uFront - y) * vLen);
  float head = exp(-dot(d, d) * 9.0 / (uW * uW));
  vec3 c = vec3(0.0, 0.6, 0.18) * exp(-a * a * 2.5) * (0.2 + 0.45 * h) * (0.35 + 1.1 * flow * flow)
         + vec3(0.2, 1.0, 0.5) * exp(-a * a * 12.0) * (0.15 + 0.45 * h) * (0.6 + 0.8 * flow)
         + vec3(0.25, 1.0, 0.5) * head * 0.7;
  c *= fray * uK * smoothstep(0.0, 0.03, uFront - y + 0.01 * head);
  if (max(c.r, max(c.g, c.b)) <= 0.003) discard;
  gl_FragColor = vec4(c, 1.0);
}`;

type Comet = { body: Mesh; light: Mesh; age: number; flight: number; life: number };

type Beam = { body: Mesh; line: Mesh; orb: Mesh[]; age: number; life: number; reach: number; from?: () => Vector3 | undefined };
type Mark = { mesh: Mesh; age: number; life: number; size: number };

type Shaft = { mesh: Mesh; age: number; life: number };

type Ribbon = { meshes: Mesh[]; age: number; life: number };
type Shard = { mesh: Mesh; age: number; life: number; from: Vector3; dir: Vector3; reach: number; length: number };

const QUAD = new PlaneGeometry(2, 1, 1, 1).translate(0, 0.5, 0);
const SHELL = new SphereGeometry(1, 32, 16);

export class DeathBeams {
  private readonly beams: Beam[] = [];
  private readonly marks: Mark[] = [];
  private readonly comets: Comet[] = [];
  private readonly shafts: Shaft[] = [];
  private readonly ribbons: Ribbon[] = [];
  private readonly shards: Shard[] = [];

  constructor(private readonly ground: Scene) {}

  /** A beam from `a` to `b`, `width` across its haze, drawn from `a` over `reach` s, lingering `life` s. */
  beam(a: Vector3, b: Vector3, width: number, life: number, reach: number, from?: () => Vector3 | undefined): void {
    const uni = { uA: { value: a.clone() }, uB: { value: b.clone() }, uW: { value: width / 2 }, uK: { value: 0 }, uT: { value: Math.random() * 10 }, uFront: { value: 0 }, uSeed: { value: Math.random() * 30 } };
    const make = (frag: string, additive: boolean) => {
      const m = new Mesh(
        QUAD,
        new ShaderMaterial({ vertexShader: BEAM_VERT, fragmentShader: frag, uniforms: uni, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false, blending: additive ? AdditiveBlending : NormalBlending }),
      );
      m.frustumCulled = false;
      m.renderOrder = additive ? 4 : 3;
      m.userData.noPick = true;
      this.ground.add(m);
      return m;
    };
    // the ball on the staff's head it is born from, the same blue, so that it starts with no clean cut
    const ball = { uA: uni.uA, uW: { value: width * 0.32 }, uK: uni.uK, uT: uni.uT, uSeed: uni.uSeed };
    const orb = [ORB_BED, ORB_LIGHT].map((frag, i) => {
      const m = new Mesh(QUAD, new ShaderMaterial({ vertexShader: ORB_VERT, fragmentShader: frag, uniforms: ball, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false, blending: i ? AdditiveBlending : NormalBlending }));
      m.frustumCulled = false;
      m.renderOrder = i ? 5 : 3;
      m.userData.noPick = true;
      this.ground.add(m);
      return m;
    });
    this.beams.push({ body: make(BODY_FRAG, false), line: make(FILAMENT_FRAG, true), orb, age: 0, life, reach, from });
  }

  /** A comet from `a` to `b` (Gaïa's Transfusion), `width` across: its head gets there in `flight` s, its tail following
   * from `a` on and gone by `life` s. */
  comet(a: Vector3, b: Vector3, width: number, flight: number, life: number): void {
    const uni = { uA: { value: a.clone() }, uB: { value: b.clone() }, uW: { value: width / 2 }, uK: { value: 1 }, uT: { value: 0 }, uFront: { value: 0 }, uBack: { value: 0 }, uSeed: { value: Math.random() * 30 } };
    const make = (frag: string, additive: boolean) => {
      const m = new Mesh(QUAD, new ShaderMaterial({ vertexShader: COMET_VERT, fragmentShader: frag, uniforms: uni, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false, blending: additive ? AdditiveBlending : NormalBlending }));
      m.frustumCulled = false;
      m.renderOrder = additive ? 4 : 3;
      m.userData.noPick = true;
      this.ground.add(m);
      return m;
    };
    this.comets.push({ body: make(COMET_BODY, false), light: make(COMET_LIGHT, true), age: 0, flight, life });
  }

  /** A soft ray of light from `a` (its top) down to `b`, `width` across, `light` bright, gone in `life` s; `halo`: its wide soft glow alone. */
  shaft(a: Vector3, b: Vector3, width: number, life: number, light = 1, halo = false): void {
    const uni = { uA: { value: a.clone() }, uB: { value: b.clone() }, uW: { value: width / 2 }, uK: { value: 0 }, uT: { value: 0 }, uSeed: { value: Math.random() * 30 }, uI: { value: light }, uHalo: { value: halo ? 1 : 0 } };
    const m = new Mesh(QUAD, new ShaderMaterial({ vertexShader: BEAM_VERT, fragmentShader: SHAFT_FRAG, uniforms: uni, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false, blending: AdditiveBlending }));
    m.frustumCulled = false;
    m.renderOrder = 4;
    m.userData.noPick = true;
    this.ground.add(m);
    this.shafts.push({ mesh: m, age: 0, life });
  }

  /** `n` ribbons of light winding up round `at`, `radius` round its foot and `height` high, climbing and gone in `life` s. */
  ribbon(at: Vector3, radius: number, height: number, life: number, n = 3, width = 0.09): void {
    const meshes: Mesh[] = [];
    for (let k = 0; k < n; k++) {
      const uni = { uK: { value: 0 }, uT: { value: 0 }, uR: { value: radius * (0.85 + Math.random() * 0.3) }, uH: { value: height }, uFront: { value: 0 }, uLen: { value: 0.45 }, uPh: { value: (k / n) * 6.2832 + Math.random() }, uW: { value: width } };
      for (const [frag, additive] of [[SWIRL_EDGE, false], [SWIRL_CORE, true]] as const) {
        const m = new Mesh(SWIRL, new ShaderMaterial({ vertexShader: SWIRL_VERT, fragmentShader: frag, uniforms: uni, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false, blending: additive ? AdditiveBlending : NormalBlending }));
        m.position.copy(at);
        m.frustumCulled = false;
        m.renderOrder = additive ? 4 : 3;
        m.userData.noPick = true;
        this.ground.add(m);
        meshes.push(m);
      }
    }
    this.ribbons.push({ meshes, age: 0, life });
  }

  /** A shard of `color` thrown from `from` along `dir` (normalised), `reach` far, `length` long, gone in `life` s. */
  shard(from: Vector3, dir: Vector3, reach: number, length: number, width: number, color: number, life: number): void {
    const uni = { uA: { value: from.clone() }, uB: { value: from.clone().addScaledVector(dir, length) }, uW: { value: width / 2 }, uK: { value: 1 }, uC: { value: new Color(color) } };
    const m = new Mesh(QUAD, new ShaderMaterial({ vertexShader: BEAM_VERT, fragmentShader: SHARD_FRAG, uniforms: uni, transparent: true, depthWrite: false, side: DoubleSide, toneMapped: false, blending: AdditiveBlending }));
    m.frustumCulled = false;
    m.renderOrder = 4;
    m.userData.noPick = true;
    this.ground.add(m);
    this.shards.push({ mesh: m, age: 0, life, from: from.clone(), dir: dir.clone(), reach, length });
  }

  /** The bluish shock sphere round `at`, spreading to `size` across. */
  shell(at: Vector3, size: number, life: number): void {
    const m = new Mesh(SHELL, new ShaderMaterial({ vertexShader: SHELL_VERT, fragmentShader: SHELL_FRAG, uniforms: { uK: { value: 0 } }, transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false }));
    m.position.copy(at);
    m.scale.setScalar(0.01);
    m.renderOrder = 4;
    m.userData.noPick = true;
    this.ground.add(m);
    this.marks.push({ mesh: m, age: 0, life, size });
  }

  step(dt: number): void {
    for (let i = this.beams.length - 1; i >= 0; i--) {
      const b = this.beams[i];
      b.age += dt;
      const u = (b.body.material as ShaderMaterial).uniforms;
      if (b.age >= b.life) {
        for (const m of [b.body, b.line, ...b.orb]) m.removeFromParent(), (m.material as ShaderMaterial).dispose();
        this.beams.splice(i, 1);
        continue;
      }
      u.uT.value += dt;
      // its start held on the staff's head as Hadès moves
      const at = b.from?.();
      if (at) u.uA.value.copy(at);
      u.uFront.value = Math.min(1.02, b.age / b.reach);
      // in at once, narrowing a little and thinning out over its last third
      const out = MathUtils.smoothstep(b.age, b.life * 0.6, b.life);
      u.uK.value = MathUtils.smoothstep(b.age, 0, 0.05) * (1 - out);
      u.uW.value *= 1 - dt * 1.2 * out;
    }
    for (let i = this.comets.length - 1; i >= 0; i--) {
      const c = this.comets[i];
      c.age += dt;
      if (c.age >= c.life) {
        for (const m of [c.body, c.light]) m.removeFromParent(), (m.material as ShaderMaterial).dispose();
        this.comets.splice(i, 1);
        continue;
      }
      const u = (c.body.material as ShaderMaterial).uniforms;
      u.uT.value += dt;
      u.uFront.value = Math.min(1, c.age / c.flight);
      // its tail leaves Gaïa a beat after it, then catches up with its head where it has struck
      u.uBack.value = MathUtils.smoothstep(c.age, c.flight * 0.45, c.life);
      // a sudden flare as it sets off, then dying down (v5: « une montée brusque puis une décroissance »)
      u.uK.value = (1 + 0.6 * Math.exp(-c.age * 7)) * (1 - MathUtils.smoothstep(c.age, c.life * 0.55, c.life));
    }
    for (let i = this.ribbons.length - 1; i >= 0; i--) {
      const f = this.ribbons[i];
      f.age += dt;
      if (f.age >= f.life) {
        for (const m of f.meshes) m.removeFromParent(), (m.material as ShaderMaterial).dispose();
        this.ribbons.splice(i, 1);
        continue;
      }
      // rising fast past the head, in at once and fading over its second half
      const p = f.age / f.life;
      for (const m of f.meshes) {
        const u = (m.material as ShaderMaterial).uniforms;
        u.uT.value += dt / 2;
        u.uFront.value = 1.45 * (1 - (1 - p) ** 2);
        u.uK.value = MathUtils.smoothstep(p, 0, 0.08) * (1 - MathUtils.smoothstep(p, 0.45, 1));
      }
    }
    for (let i = this.shards.length - 1; i >= 0; i--) {
      const f = this.shards[i];
      f.age += dt;
      if (f.age >= f.life) {
        f.mesh.removeFromParent();
        (f.mesh.material as ShaderMaterial).dispose();
        this.shards.splice(i, 1);
        continue;
      }
      // thrown out fast and slowing, shrinking to nothing as it breaks into grains
      const p = f.age / f.life;
      const u = (f.mesh.material as ShaderMaterial).uniforms;
      const tip = f.from.clone().addScaledVector(f.dir, f.reach * (1 - (1 - p) ** 3) + f.length);
      const len = f.length * (1 - p * 0.85);
      u.uB.value.copy(tip);
      u.uA.value.copy(tip).addScaledVector(f.dir, -len);
      u.uK.value = 1 - MathUtils.smoothstep(p, 0.55, 1);
    }
    for (let i = this.shafts.length - 1; i >= 0; i--) {
      const f = this.shafts[i];
      f.age += dt;
      if (f.age >= f.life) {
        f.mesh.removeFromParent();
        (f.mesh.material as ShaderMaterial).dispose();
        this.shafts.splice(i, 1);
        continue;
      }
      const u = (f.mesh.material as ShaderMaterial).uniforms;
      u.uT.value += dt;
      // in fast, out slowly over its second half
      u.uK.value = MathUtils.smoothstep(f.age, 0, 0.1) * (1 - MathUtils.smoothstep(f.age, f.life * 0.4, f.life));
    }
    for (let i = this.marks.length - 1; i >= 0; i--) {
      const m = this.marks[i];
      m.age += dt;
      const u = (m.mesh.material as ShaderMaterial).uniforms;
      if (m.age >= m.life) {
        m.mesh.removeFromParent();
        (m.mesh.material as ShaderMaterial).dispose();
        this.marks.splice(i, 1);
        continue;
      }
      const p = m.age / m.life;
      m.mesh.scale.setScalar(m.size * 0.5 * (0.15 + 0.85 * Math.sqrt(p)));
      u.uK.value = 0.9 * (1 - p) ** 1.6 * MathUtils.smoothstep(p, 0, 0.08);
    }
  }
}
