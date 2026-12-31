import { AdditiveBlending, Color, DoubleSide, MeshStandardMaterial, ShaderMaterial, type Texture } from 'three';
import { onPalette, TEAM_COLORS } from '../access';

/**
 * The Humans' tubes of light (point 754; the user, 31/12: « qu'on perçoive un fluide circuler en leur sein, donc que la
 * variation de luminosité ne soit pas uniforme sur l'ensemble du tuyau », « que leur halo soit du coup beaucoup mieux fait
 * et réaliste »): a glass tube in the player's colour (`team_tuyau`), and one mesh for all its halo (`team_tuyau_air`):
 * the glow in the air and the light on the walls beside it, both as strong as the fluid is there. Made for one
 * building by sources-3d/humains-tuyaux-754; its uv, as that script lays them:
 * tube: uv = (place along the loop 0..1, or -1: the armillary's core, lit as before; round it 0..1)
 * halo: uv.y = 0 in the air (a round glow turned to the eye; uv1: its corner), 1 the core's shell, 2 and more a wall (its share of
 * the light; uv1: across and off from the axis; uv2: the building's own picture).
 */

/** The fluid's lengths of light and dark round the loop (whole numbers: it closes on itself), and how many go by a second. */
const CELLS = [37, 83], RATE = [1.37, 2.45];
/** The light in the fluid at a place of the loop, 0.2 to about 1.15; `blur`: how much of its fine detail is lost (0..1). */
const FLUID = `
  float tubeHash(float i, float k) { return fract(sin(i * 12.9898 + k * 78.233) * 43758.5453); }
  float tubeNoise(float x, float n, float k) {
    float i = floor(x), f = x - i;
    return mix(tubeHash(mod(i, n), k), tubeHash(mod(i + 1.0, n), k), f * f * (3.0 - 2.0 * f));
  }
  float tubeCurl(vec2 p, vec2 n, float k) { // closed both ways: along the loop and round the tube
    vec2 i = floor(p), f = p - i;
    f = f * f * (3.0 - 2.0 * f);
    vec2 a = mod(i, n), b = mod(i + 1.0, n);
    return mix(mix(tubeHash(a.x, k + a.y), tubeHash(b.x, k + a.y), f.x), mix(tubeHash(a.x, k + b.y), tubeHash(b.x, k + b.y), f.x), f.y);
  }
  float tubeFluid(float s, float t, float blur) {
    float a = tubeNoise(s * ${CELLS[0]}.0 - mod(t * ${RATE[0].toFixed(3)}, ${CELLS[0]}.0) + ${CELLS[0]}.0, ${CELLS[0]}.0, 1.0);
    float b = tubeNoise(s * ${CELLS[1]}.0 - mod(t * ${RATE[1].toFixed(3)}, ${CELLS[1]}.0) + ${CELLS[1]}.0, ${CELLS[1]}.0, 4.0);
    float v = smoothstep(0.14, 0.86, a + (b - 0.5) * 0.7 * (1.0 - blur));
    return 0.2 + 0.95 * v;
  }`;
/** The seconds a building runs ahead of the clock, by its place: no two flow alike, and one that flies off (the Caserne volante) shows no jump. */
const AHEAD = `dot(modelMatrix[3].xz, vec2(0.9, 1.3))`;
/** The light the veins had, for the armillary's core (models.ts VEIN_PULSE). */
type Pulse = string;

const tubes: MeshStandardMaterial[][] = [];
const halos = new Map<Texture | null, ShaderMaterial[]>();

/** The tube's glass and its fluid, one material a seat, all of one program. */
export function fluidTube(seat: number, time: { value: number }, pulse: Pulse): MeshStandardMaterial {
  tubes[0] ??= TEAM_COLORS.map((c) => {
    const m = new MeshStandardMaterial({ color: new Color(c).multiplyScalar(0.07), roughness: 0.22, metalness: 0, emissive: c });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.veinTime = time;
      shader.vertexShader = `varying vec2 vTube;\nvarying float vClock;\nvarying float vCore;\nuniform float veinTime;\n${pulse}\n${shader.vertexShader}`.replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
        vTube = uv;
        vClock = veinTime + ${AHEAD};
        vCore = uv.x < -0.5 ? veinPulse(modelMatrix, position, veinTime) : 0.0;`);
      shader.fragmentShader = `varying vec2 vTube;\nvarying float vClock;\nvarying float vCore;\n${FLUID}\n${shader.fragmentShader}`.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (vTube.x < -0.5) totalEmissiveRadiance *= 1.6 * vCore;
        else {
          // curls of mixed sizes, drawn out along the current and bent by it, so it reads as a liquid, not a lamp
          float bend = tubeNoise(vTube.x * 97.0 - mod(vClock * 3.1, 97.0) + 97.0, 97.0, 9.0) - 0.5;
          float big = tubeCurl(vec2(vTube.x * 71.0 - mod(vClock * 2.5, 71.0) + 71.0, vTube.y * 3.0 + bend * 2.2 + 3.0), vec2(71.0, 3.0), 2.0);
          float small = tubeCurl(vec2(vTube.x * 173.0 - mod(vClock * 7.3, 173.0) + 173.0, vTube.y * 5.0 - bend * 3.0 + 5.0), vec2(173.0, 5.0), 7.0);
          float thread = smoothstep(0.28, 0.78, big * 0.62 + small * 0.38);
          float lit = tubeFluid(vTube.x, vClock, 0.0) * (0.4 + 1.1 * thread);
          // deepest through the middle, the glass's edge darker
          float deep = pow(clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 1.3);
          totalEmissiveRadiance = emissive * (0.05 + (0.2 + 0.4 * thread) * deep + 1.05 * lit * (0.3 + 0.7 * deep)) + mix(emissive, vec3(1.0), 0.5) * pow(max(lit - 0.45, 0.0), 2.0) * deep * 0.5;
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
    set = TEAM_COLORS.map((c) => new ShaderMaterial({
      name: 'team_tuyau_air',
      uniforms: { color: { value: new Color(c) }, map: { value: map }, veinTime: time },
      vertexShader: `uniform float veinTime;
        attribute vec2 uv1;
        attribute vec2 uv2;
        varying vec3 vAt;
        varying vec2 vOff;
        varying vec2 vPic;
        varying float vClock;
        ${pulse}
        ${FLUID}
        void main() {
          vAt = vec3(uv, 0.0);
          vOff = uv1;
          vPic = uv2;
          vClock = veinTime + ${AHEAD};
          vec4 world = modelMatrix * vec4(position, 1.0);
          vec3 n = normalize(mat3(modelMatrix) * normal);
          float near = 0.0;
          if (uv.y < 0.5) { // the air: as wide as the fluid is bright
            float wide = 0.2 + 0.12 * tubeFluid(uv.x, vClock, 1.0);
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
        ${FLUID}
        void main() {
          vec3 light;
          if (vAt.y < 0.5) {
            float r = dot(vOff, vOff);
            float lit = tubeFluid(vAt.x, vClock, 0.7);
            light = color * exp(-r * 4.5) * max(1.0 - r, 0.0) * lit * lit * 0.15; // no edge
          } else if (vAt.y < 1.5) {
            light = color * 1.8 * 0.65 * vAt.z * vAt.z;
          } else {
            float r = length(vOff);
            float lit = tubeFluid(vAt.x, vClock, smoothstep(0.03, 0.25, r));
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
