import { AdditiveBlending, BufferAttribute, BufferGeometry, DoubleSide, Group, Mesh, ShaderMaterial, Vector3 } from 'three';
import { veinTime } from './models';
import { isLite } from './textures';

/**
 * A shell of magic round the Yggdrasill's trunk while it turns from the Protecteur's into the Furieux's (backlog 254,
 * the user 19/12: « est-ce possible de créer une sorte de "gangue de magie" à la Gaïa autour du tronc pendant qu'il
 * mute? »), in Gaïa's manner (gaia.ts): small water-green and white lights a little way out from the bark, turning dark red as it becomes the Furieux (the user 19/12: « peut-elle l'entourer d'un petit peu plus loin? … la couleur de la magie change progressivement pour du rouge sombre ») (fine
 * dust hovering, brief sparkles, motes drifting up and away), riding the trunk as it changes shape, and soft lights
 * winding up round it as fine trails, and a water-green sheen running over the bark's rims (reshape.ts). Children of the morphing trunk (reshape.ts), in its frame, following its
 * shape by the same `t`; all of it by `fade`. Render only.
 */

type U = { value: number };

/** How many of each kind: fine dust, brief sparkles, motes drifting up; and the winding lights, and each one's trail. */
const MOTES = isLite() ? [130, 60, 50] : [320, 150, 120];
const WINDS = 5;
const TRAIL = isLite() ? 14 : 36;

const quads = (n: number, each: (i: number, corner: [number, number]) => void) => {
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    for (const c of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as [number, number][]) each(i, c);
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  return idx;
};

/** `trunk`: the morphing trunk's geometry (position, aEnd, normal, aNormalEnd); `unit`: its frame's length of one root unit. */
/** `red`: how far its magic has turned dark red (0 to 1). */
export function gangue(trunk: BufferGeometry, unit: number, t: U, fade: U, red: U): Group {
  const group = new Group();
  group.name = 'fx_gangue';
  group.add(...motes(trunk, unit, t, fade, red), ...winds(trunk, unit, t, fade, red));
  return group;
}

function motes(trunk: BufferGeometry, unit: number, t: U, fade: U, red: U): Mesh[] {
  const pos = trunk.getAttribute('position'), end = trunk.getAttribute('aEnd');
  const nrm = trunk.getAttribute('normal'), nEnd = trunk.getAttribute('aNormalEnd');
  const idx = trunk.index!;
  const a = new Vector3(), b = new Vector3(), c = new Vector3();
  const tris: [number, number][] = [];
  let total = 0;
  for (let f = 0; f < idx.count / 3; f++) {
    // weighed by its area at both ends, so the motes cover both trunks
    let area = 0;
    for (const at of [pos, end]) {
      a.fromBufferAttribute(at, idx.getX(f * 3)), b.fromBufferAttribute(at, idx.getX(f * 3 + 1)), c.fromBufferAttribute(at, idx.getX(f * 3 + 2));
      area += b.sub(a).cross(c.sub(a)).length() / 2;
    }
    total += area;
    tris.push([f, total]);
  }
  let seed = 31;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const P: number[] = [], E: number[] = [], N: number[] = [], NE: number[] = [], C: number[] = [], M: number[] = [];
  const n = MOTES.reduce((s, x) => s + x, 0);
  const kinds = MOTES.flatMap((count, kind) => Array<number>(count).fill(kind));
  let mote: number[] = [], at: number[][] = [];
  const index = quads(n, (i, corner) => {
    if (corner[0] === -1 && corner[1] === -1) {
      const pick = rnd() * total;
      let lo = 0, hi = tris.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (tris[mid][1] < pick) lo = mid + 1;
        else hi = mid;
      }
      const f = tris[lo][0];
      let r1 = rnd(), r2 = rnd();
      if (r1 + r2 > 1) [r1, r2] = [1 - r1, 1 - r2];
      const w = [1 - r1 - r2, r1, r2];
      at = [pos, end, nrm, nEnd].map((attr) => {
        const v = [0, 0, 0];
        for (let k = 0; k < 3; k++) for (let d = 0; d < 3; d++) v[d] += w[k] * attr.getComponent(idx.getX(f * 3 + k), d);
        return v;
      });
      const kind = kinds[i];
      // phase, pace (a life every 1/pace s), size (root units), kind and white or water-green (as Gaïa's)
      mote = [rnd(), [0.25, 0.35, 0.18][kind] * (0.7 + rnd() * 0.6), [0.034, 0.075, 0.045][kind] * (0.8 + rnd() * 0.4), kind + rnd() * 0.5];
    }
    P.push(...at[0]), E.push(...at[1]), N.push(...at[2]), NE.push(...at[3]), C.push(...corner), M.push(...mote);
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(P), 3));
  g.setAttribute('aEnd', new BufferAttribute(new Float32Array(E), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(N), 3));
  g.setAttribute('aNormalEnd', new BufferAttribute(new Float32Array(NE), 3));
  g.setAttribute('aCorner', new BufferAttribute(new Float32Array(C), 2));
  g.setAttribute('aMote', new BufferAttribute(new Float32Array(M), 4));
  g.setIndex(index);
  const m = new ShaderMaterial({
    uniforms: { veinTime, uT: t, uFade: fade, uRed: red, uUnit: { value: unit } },
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    toneMapped: false,
    vertexShader: `uniform float veinTime;
      uniform float uT;
      uniform float uUnit;
      attribute vec3 aEnd;
      attribute vec3 aNormalEnd;
      attribute vec2 aCorner;
      attribute vec4 aMote;
      varying vec2 vCorner;
      varying float vMote;
      varying float vWhite;
      void main() {
        vec3 p = mix(position, aEnd, uT);
        vec3 n = normalize(mix(normal, aNormalEnd, uT));
        float life = fract(veinTime * aMote.y + aMote.x);
        float kind = floor(aMote.w);
        float sway = sin(veinTime * 1.1 + aMote.x * 23.0);
        // as Gaïa's: dust hovers a little way out, swaying; sparkles stay; drifting motes lift off and rise
        p += n * uUnit * (0.3 + (kind > 1.5 ? 0.14 * life : 0.04 * sway));
        p.y += uUnit * (kind > 1.5 ? 0.3 * life : 0.025 * sin(veinTime * 0.8 + aMote.x * 17.0));
        float flare = sin(3.14159 * life);
        vMote = kind < 0.5 ? 0.45 + 0.3 * sway : kind < 1.5 ? pow(max(flare, 0.0), 14.0) * 1.6 : flare * 0.8;
        vWhite = fract(aMote.w) > 0.3 ? 0.65 : 0.0;
        vCorner = aCorner;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        mv.xy += aCorner * length(modelMatrix[0].xyz) * uUnit * aMote.z;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `uniform float uFade;
      uniform float uRed;
      varying vec2 vCorner;
      varying float vMote;
      varying float vWhite;
      void main() {
        float r = length(vCorner);
        if (r > 1.0 || vMote * uFade <= 0.01) discard;
        // water-green and white; as it becomes the Furieux, only a faint red glint over a garnet speck (garnet)
        vec3 c = mix(mix(vec3(0.42, 1.0, 0.8), vec3(1.0, 0.12, 0.06), uRed), mix(vec3(1.0), vec3(1.0, 0.3, 0.15), uRed), vWhite);
        float light = mix(exp(-r * r * 7.0) * 0.45 + exp(-r * r * 30.0), exp(-r * r * 9.0) * 0.35, uRed);
        gl_FragColor = vec4(c * light * vMote * uFade * ${isLite() ? '0.9' : '1.2'}, 1.0);
      }`,
  });
  m.name = 'ganguemotes';
  return [fx(new Mesh(g, m)), garnet(g, m)];
}

/**
 * Soft lights winding up round the trunk, each drawing a continuous ribbon behind it, tapered and of varying width (as
 * Gaïa's light round her waist): each wanders up from its foot to its top and goes out near the top. Its light, then,
 * as it turns red, a garnet ribbon in normal blending under a thin bright red rim (the vigie's notes on v5: « traînées en
 * rubans continus, effilés et de largeur variable … grenat ou bordeaux dominant … un rouge vif seulement en liseré »).
 */
function winds(trunk: BufferGeometry, unit: number, t: U, fade: U, red: U): Mesh[] {
  trunk.computeBoundingBox();
  const box = trunk.boundingBox!;
  const pos: number[] = [], trail: number[] = [], side: number[] = [], index: number[] = [];
  for (let w = 0; w < WINDS; w++)
    for (let j = 0; j < TRAIL; j++) {
      for (const sd of [-1, 1]) pos.push(0, 0, 0), trail.push(w / WINDS, j / (TRAIL - 1)), side.push(sd);
      const v = (w * TRAIL + j) * 2;
      if (j < TRAIL - 1) index.push(v, v + 1, v + 2, v + 1, v + 3, v + 2);
    }
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aTrail', new BufferAttribute(new Float32Array(trail), 2));
  g.setAttribute('aSide', new BufferAttribute(new Float32Array(side), 1));
  g.setIndex(index);
  const uniforms = { veinTime, uT: t, uFade: fade, uRed: red, uUnit: { value: unit }, uFoot: { value: box.min.y }, uTop: { value: box.max.y } };
  const vertexShader = `uniform float veinTime;
      uniform float uT;
      uniform float uUnit;
      uniform float uFoot;
      uniform float uTop;
      attribute vec2 aTrail;
      attribute float aSide;
      varying float vAcross;
      varying float vFade;
      varying float vAlong;
      vec3 at(float s) {
        // a wandering climb, not a clean spiral: its turning, its height and its round all stirred by slow waves
        float a = s * 13.0 + aTrail.x * 6.283 + 0.9 * sin(s * 7.0 + aTrail.x * 11.0 + veinTime * 0.7) + 0.4 * sin(s * 17.0 + aTrail.x * 5.0);
        float h = mix(uFoot, uTop * 0.85, s + 0.04 * sin(s * 9.0 + aTrail.x * 3.0 + veinTime));
        // wide at the foot, narrower up the trunk; wider as the Furieux's broad trunk grows
        float r = uUnit * mix(0.85, 0.5, s) * mix(1.0, 1.6, uT) * (1.0 + 0.22 * sin(s * 11.0 + aTrail.x * 7.0 + veinTime * 1.3));
        return vec3(cos(a) * r, h, sin(a) * r);
      }
      void main() {
        // a climb every 6 s, the lights a fifth of it apart; the ribbon behind on the same path
        float s = fract(veinTime / 6.0 + aTrail.x) - aTrail.y * 0.3;
        vec4 p0 = modelViewMatrix * vec4(at(s), 1.0);
        vec4 p1 = modelViewMatrix * vec4(at(s + 0.004), 1.0);
        vec2 d = p1.xy - p0.xy;
        vec2 n = length(d) > 1e-6 ? normalize(vec2(-d.y, d.x)) : vec2(0.0, 1.0);
        // tapered to nothing at its tail, its width breathing along it
        float wide = mix(1.0, 0.05, pow(aTrail.y, 0.8)) * (0.7 + 0.3 * sin(aTrail.y * 19.0 - veinTime * 3.0 + aTrail.x * 9.0));
        p0.xy += n * aSide * length(modelMatrix[0].xyz) * uUnit * 0.15 * wide;
        vAcross = aSide;
        vAlong = aTrail.y;
        vFade = pow(1.0 - aTrail.y, 1.2) * smoothstep(0.0, 0.08, s) * (1.0 - smoothstep(0.8, 1.0, s));
        gl_Position = projectionMatrix * p0;
      }`;
  const light = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: AdditiveBlending,
    toneMapped: false,
    vertexShader,
    fragmentShader: `uniform float uFade;
      uniform float uRed;
      varying float vAcross;
      varying float vFade;
      varying float vAlong;
      void main() {
        float x = abs(vAcross);
        // water-green light filling it; as it turns red, only a thin bright red rim on its edges
        float green = exp(-x * x * 2.5) * (0.6 + 0.6 * smoothstep(0.15, 0.0, vAlong)) * (1.0 - 0.85 * uRed);
        float rim = smoothstep(0.55, 0.82, x) * smoothstep(1.0, 0.82, x) * 0.9;
        vec3 c = mix(vec3(0.3, 0.95, 0.75) * green * 1.0, vec3(1.0, 0.15, 0.08) * rim, uRed);
        c *= vFade * uFade;
        if (max(c.r, max(c.g, c.b)) <= 0.003) discard;
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  light.name = 'ganguewinds';
  const dark = new ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    toneMapped: false,
    vertexShader,
    fragmentShader: `uniform float uFade;
      uniform float uRed;
      uniform float veinTime;
      varying float vAcross;
      varying float vFade;
      varying float vAlong;
      void main() {
        float x = abs(vAcross);
        // soft-edged, streaked along its length, thinning toward its tail
        float streak = 0.65 + 0.35 * sin(vAlong * 40.0 - veinTime * 6.0 + vAcross * 2.0);
        float a = exp(-x * x * 1.6) * streak * min(vFade * 1.6, 1.0) * uFade * min(uRed * 1.4, 1.0);
        if (a <= 0.01) discard;
        // without the bloom of the higher settings it would read near black: a little lighter there
        gl_FragColor = vec4(mix(vec3(0.12, 0.0, 0.02), vec3(0.24, 0.005, 0.04), 1.0 - x) * ${isLite() ? '1.9' : '1.0'}, min(a * 1.1, 0.95));
      }`,
  });
  dark.name = 'ganguegarnet';
  const under = fx(new Mesh(g, dark));
  under.renderOrder = -1;
  return [fx(new Mesh(g, light)), under];
}

/** The motes' dark twin (normal blending, so a dark red reads on the pale bark): each grain a small soft garnet
 * speck as the shell turns red, no ring round it. */
function garnet(g: BufferGeometry, light: ShaderMaterial): Mesh {
  const m = new ShaderMaterial({
    uniforms: light.uniforms,
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    vertexShader: light.vertexShader,
    fragmentShader: `uniform float uFade;
      uniform float uRed;
      varying vec2 vCorner;
      varying float vMote;
      varying float vWhite;
      void main() {
        float r = length(vCorner);
        float a = smoothstep(0.6, 0.0, r) * min(vMote * 1.6, 1.0) * uFade * uRed;
        if (a <= 0.01) discard;
        gl_FragColor = vec4(mix(vec3(0.1, 0.0, 0.02), vec3(0.18, 0.01, 0.03), vWhite), a * 0.9);
      }`,
  });
  m.name = 'ganguegarnet';
  const mesh = fx(new Mesh(g, m));
  mesh.renderOrder = -1;
  return mesh;
}

function fx(mesh: Mesh): Mesh {
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.userData.noPick = true;
  mesh.userData.noShadow = true;
  mesh.userData.noAo = true;
  return mesh;
}
