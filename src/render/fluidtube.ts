import { AdditiveBlending, Color, DoubleSide, MeshStandardMaterial, ShaderMaterial, type Texture } from 'three';
import { onPalette, TEAM_COLORS } from '../access';

/**
 * The Humans' tubes of light (point 754; the user, 31/12: « qu'on perçoive un fluide circuler en leur sein, donc que la
 * variation de luminosité ne soit pas uniforme sur l'ensemble du tuyau », « que leur halo soit du coup beaucoup mieux fait
 * et réaliste »): a glass tube in the player's colour (`team_tuyau`), and one mesh for all its halo (`team_tuyau_air`):
 * the glow in the air and the light on the walls beside it, both as strong as the fluid is there. Made for
 * each building by sources-3d/humains-tuyaux-754; its uv, as that script lays them:
 * tube: uv = (place along the loop 0..1, or -1: the armillary's core, lit as before; round it 0..1); uv1.x: 1 in an elbow
 * halo: uv.y = 0 in the air (a round glow turned to the eye; uv1: its corner), 1 the core's shell, 2 and more a wall (its share of
 * the light; uv1: across and off from the axis; uv2: the building's own picture).
 */

/** The lines that never took the player's colour: a cyan as light as the players' own, a purer one burnt white. */
const CYAN = 0x2cc8d2;
/** Its place after the seats of the players. */
export const CYAN_SEAT = TEAM_COLORS.length;

/** The loop's length in tiles: only the bubbles' roundness asks for it. */
const LOOP = 11;
/**
 * The fluid (the user, 31/12, of one drawing sliding along: « ça fait motif qui défile plutôt que fluide qui circule »).
 * `at`: along the loop 0..1 and round the tube 0..1; whole numbers of cells, so it closes on itself. Every cell swings on a
 * clock of its own, so a curl is born, drawn out and gone on its way; three currents of unlike speeds bend one another.
 */
const FLUID = `
  float tubeHash(float i, float k) { return fract(sin(i * 12.9898 + k * 78.233) * 43758.5453); }
  float tubeSwing(vec2 c, float t, float k) { float h = tubeHash(c.x, k + c.y); return 0.5 + 0.5 * sin(43.98 * h + t * (0.35 + 0.95 * fract(h * 41.0))); }
  float tubeCurl(vec2 p, vec2 n, float t, float k) {
    vec2 i = floor(p), f = p - i;
    f = f * f * (3.0 - 2.0 * f);
    vec2 a = mod(i, n), b = mod(i + 1.0, n);
    return mix(mix(tubeSwing(a, t, k), tubeSwing(vec2(b.x, a.y), t, k), f.x), mix(tubeSwing(vec2(a.x, b.y), t, k), tubeSwing(b, t, k), f.x), f.y);
  }
  float tubeWave(float x, float n, float t, float k) {
    float i = floor(x), f = x - i;
    return mix(tubeSwing(vec2(mod(i, n), 0.0), t, k), tubeSwing(vec2(mod(i + 1.0, n), 0.0), t, k), f * f * (3.0 - 2.0 * f));
  }
  // how far the three currents have run (against the glass, between, in the middle): in slow uneven pushes, never back
  vec3 tubeRun(float t) { return fract(vec3(0.021, 0.029, 0.041) * (t - 0.54 * cos(0.71 * t) - 0.17 * cos(1.63 * t + 1.0))); }
  // the light at a place of the loop, 0.14 to about 1.15; blur: how much of its fine detail is lost (0..1)
  float tubeFluid(float s, float t, vec3 run, float blur) {
    float b = tubeWave((s - run.z) * 71.0, 71.0, t, 4.0) - 0.5;
    float a = tubeWave((s - run.y) * 31.0 + b * 0.5, 31.0, t * 0.7, 1.0);
    return 0.14 + 1.0 * smoothstep(0.16, 0.84, a + b * 0.7 * (1.0 - blur));
  }`;
/** What only the glass shows: x, the curls' light 0..1; y, the few threads and bubbles. `deep`: 1 through the middle; `bend`: 1 in an elbow. */
const CURLS = `
  vec2 tubeCurls(vec2 at, float t, vec3 run, float deep, float bend) {
    float drift = tubeCurl(vec2((at.x - run.y) * 47.0, at.y * 2.0), vec2(47.0, 2.0), t, 9.0) - 0.5;
    float eddy = bend * (tubeCurl(vec2(at.x * 113.0, at.y * 3.0), vec2(113.0, 3.0), t * 1.7, 5.0) - 0.5); // stays in its elbow
    vec2 q = vec2(at.x + 0.007 * drift + 0.008 * eddy, at.y + 0.4 * drift + 0.6 * eddy);
    float heart = tubeCurl(vec2((q.x - run.z) * 83.0, q.y * 2.0), vec2(83.0, 2.0), t * 1.1, 2.0);
    float skin = tubeCurl(vec2((q.x - run.x) * 149.0 + heart * 0.9, (q.y + 0.25 * heart) * 4.0), vec2(149.0, 4.0), t * 0.9, 7.0);
    float curls = smoothstep(0.26, 0.76, mix(skin * 0.65 + heart * 0.35, heart * 0.65 + skin * 0.35, deep));
    curls *= 1.0 - 0.5 * pow(1.0 - abs(2.0 * skin - 1.0), 4.0); // dark veins, so no bright length is one blank mass
    // a thread where two shades meet, only where a rare wide cell lets it
    float rare = smoothstep(0.72, 0.95, tubeWave((at.x - run.y) * 23.0, 23.0, t * 0.8, 12.0));
    float thread = pow(1.0 - abs(2.0 * heart - 1.0), 10.0) * rare;
    // a bubble in one length out of eight, at a place, a size and a side of its own
    float x = (at.x - run.z) * 53.0, i = floor(x), h = tubeHash(mod(i, 53.0), 21.0);
    float round = fract(at.y - fract(h * 91.0) - 0.35 * drift + 0.5) - 0.5;
    float far = length(vec2((x - i - 0.2 - 0.6 * fract(h * 57.0)) * ${LOOP}.0 / 53.0, round * 0.25)) / (0.006 + 0.014 * fract(h * 23.0));
    float bubble = step(0.875, h) * (smoothstep(1.0, 0.45, far) * (0.45 + 0.55 * smoothstep(0.1, 0.7, far)));
    return vec2(curls, 0.7 * thread + bubble);
  }`;
/** The seconds a building runs ahead of the clock, by its place: no two flow alike, and one that flies off (the Caserne volante) shows no jump. */
const AHEAD = `dot(modelMatrix[3].xz, vec2(0.9, 1.3))`;
/** The light the veins had, for the armillary's core (models.ts VEIN_PULSE). */
type Pulse = string;

const tubes: MeshStandardMaterial[][] = [];
const halos = new Map<Texture | null, ShaderMaterial[]>();

/** The tube's glass and its fluid, one material a seat, all of one program. */
export function fluidTube(seat: number, time: { value: number }, pulse: Pulse): MeshStandardMaterial {
  tubes[0] ??= [...TEAM_COLORS, CYAN].map((c) => {
    const m = new MeshStandardMaterial({ color: new Color(c).multiplyScalar(0.07), roughness: 0.22, metalness: 0, emissive: c });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.veinTime = time;
      shader.vertexShader = `attribute vec2 uv1;\nvarying vec3 vTube;\nvarying float vClock;\nvarying vec3 vRun;\nvarying float vCore;\nuniform float veinTime;\n${pulse}\n${FLUID}\n${shader.vertexShader}`.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vTube = vec3(uv, uv1.x);
        vClock = veinTime + ${AHEAD};
        vRun = tubeRun(vClock);
        vCore = uv.x < -0.5 ? veinPulse(modelMatrix, position, veinTime) : 0.0;`);
      shader.fragmentShader = `varying vec3 vTube;\nvarying float vClock;\nvarying vec3 vRun;\nvarying float vCore;\n${FLUID}\n${CURLS}\n${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vTube.x < -0.5) totalEmissiveRadiance *= 1.6 * vCore;
        else {
          // deepest through the middle, the glass's edge darker
          float deep = pow(clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 1.3);
          vec2 curls = tubeCurls(vTube.xy, vClock, vRun, deep, vTube.z);
          float lit = tubeFluid(vTube.x, vClock, vRun, 0.0) * (0.4 + 1.2 * curls.x);
          lit /= 1.0 + 0.14 * lit * lit; // a push that comes on another does not go white
          totalEmissiveRadiance = emissive * (0.05 + (0.2 + 0.4 * curls.x) * deep + 1.05 * lit * (0.3 + 0.7 * deep)) + mix(emissive, vec3(1.0), 0.5) * pow(max(lit - 0.45, 0.0), 2.0) * deep * 0.5 + mix(emissive, vec3(1.0), 0.4) * curls.y * deep * 0.45;
        }`);
    };
    m.customProgramCacheKey = () => 'fluid-tube';
    m.name = 'team_tuyau';
    return m;
  });
  return tubes[0][seat];
}

/** Its halo, over the building's own picture, so the light on a wall shows its stones. */
export function fluidHalo(seat: number, map: Texture | null, time: { value: number }, pulse: Pulse): ShaderMaterial {
  let set = halos.get(map);
  if (!set) {
    set = [...TEAM_COLORS, CYAN].map((c) => new ShaderMaterial({
      name: 'team_tuyau_air',
      uniforms: { color: { value: new Color(c) }, map: { value: map }, veinTime: time },
      vertexShader: `uniform float veinTime;
        attribute vec2 uv1;
        attribute vec2 uv2;
        varying vec3 vAt;
        varying vec2 vOff;
        varying vec2 vPic;
        varying float vClock;
        varying vec3 vRun;
        ${pulse}
        ${FLUID}
        void main() {
          vAt = vec3(uv, 0.0);
          vOff = uv1;
          vPic = uv2;
          vClock = veinTime + ${AHEAD};
          vRun = tubeRun(vClock);
          vec4 world = modelMatrix * vec4(position, 1.0);
          vec3 n = normalize(mat3(modelMatrix) * normal);
          float near = 0.0;
          if (uv.y < 0.5) { // the air: as wide as the fluid is bright
            float wide = 0.2 + 0.12 * tubeFluid(uv.x, vClock, vRun, 1.0);
            world.xyz += (vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]) * uv1.x + vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * uv1.y) * wide;
            near = 0.2; // before the wall it stands against, which cut it in half
          } else if (uv.y < 1.5) { // the armillary's core: the veins' shell
            world.xyz += n * 0.13;
            vAt.z = pow(abs(dot(n, normalize(cameraPosition - world.xyz))), 1.5) * veinPulse(modelMatrix, position, veinTime);
          }
          vec4 view = viewMatrix * world;
          gl_Position = projectionMatrix * view;
          vec4 closer = projectionMatrix * (view + vec4(0.0, 0.0, near, 0.0));
          gl_Position.z = closer.z / closer.w * gl_Position.w;
        }`,
      fragmentShader: `uniform vec3 color;
        uniform sampler2D map;
        varying vec3 vAt;
        varying vec2 vOff;
        varying vec2 vPic;
        varying float vClock;
        varying vec3 vRun;
        ${FLUID}
        void main() {
          vec3 light;
          if (vAt.y < 0.5) {
            float r = dot(vOff, vOff);
            float lit = tubeFluid(vAt.x, vClock, vRun, 0.7);
            light = color * exp(-r * 4.5) * max(1.0 - r, 0.0) * lit * lit * 0.15; // no edge
          } else if (vAt.y < 1.5) {
            light = color * 1.8 * 0.65 * vAt.z * vAt.z;
          } else {
            float r = length(vOff);
            float lit = tubeFluid(vAt.x, vClock, vRun, smoothstep(0.03, 0.25, r));
            vec3 stone = texture2D(map, vPic).rgb;
            float grey = dot(stone, vec3(0.3, 0.59, 0.11));
            light = color * mix(vec3(grey), stone, 0.3) * (vAt.y - 2.0) * lit * (0.075 / (0.016 + r * r)) * smoothstep(0.36, 0.12, r);
          }
          // no more cover than light: the portrait's see-through ground went black round it
          float cover = clamp(max(light.r, max(light.g, light.b)), 1e-4, 1.0);
          gl_FragColor = vec4(light / cover, cover);
        }`,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      blending: AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    }));
    halos.set(map, set);
  }
  return set[seat];
}

onPalette(() => TEAM_COLORS.forEach((c, i) => {
  for (const set of tubes) set[i].color.setHex(c).multiplyScalar(0.07), set[i].emissive.setHex(c);
  for (const set of halos.values()) (set[i].uniforms.color.value as Color).setHex(c);
}));
