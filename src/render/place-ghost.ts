/**
 * The building being placed, as a ghost under the cursor (the user's remark on 0.9.196): its own model see-through,
 * green where it can stand and red where not, wrapped in the soft halo the hovered buildings wore before 2026-11-28
 * (a shell pushed out along smoothed normals, seen from inside, so only a fringe past the silhouette glows); and on the
 * ground the area its sight will reveal, a pale disc with a dashed rim turning slowly, told apart from the weapon's
 * solid gold ring (PlaceGrid.zone). One ghost, rebuilt only when the type changes; nothing here touches the simulation.
 */
import { AdditiveBlending, BackSide, Color, type Group, type Material, Mesh, NormalBlending, RingGeometry, type Scene, ShaderMaterial, type SkinnedMesh } from 'three';
import { FACES_US } from '../camera';
import { type BuildingDef, DEFS, depthOf, LOOK_SCALE, LOOKS, MODULES } from '../data';
import { free, haloShape, hasModel, model, SHARED, teamMaterials } from './models';

const OK = new Color(0x55ff66);
const NO = new Color(0xff4444);
/** A module whose place is taken (the user 15/12: « On pourrait les passer en orange »): the building may still stand. */
const SHUT = new Color(0xff9a1a);
/** The sight disc's colour: a pale sky blue, far from the gold of the weapon's ring and the grid's green and red. */
const SIGHT = new Color(0xa8dcff);
/** World units the halo's shell stands out from the walls (as the old hover halo). */
const HALO_PUSH = 0.22;

const tint = { value: new Color().copy(OK) };
const pulse = { value: 0.3 };
const brightness = { value: 1 };

/** The model itself: see-through, brightest at its silhouette, in the tint. */
const bodyMaterial = (tint: { value: Color }) => new ShaderMaterial({
  uniforms: { tint, brightness },
  vertexShader: `#include <common>
#include <skinning_pars_vertex>
varying vec3 vNormal;
void main() {
  #include <skinbase_vertex>
  #include <begin_vertex>
  #include <beginnormal_vertex>
  #include <skinnormal_vertex>
  #include <skinning_vertex>
  vNormal = normalize(normalMatrix * objectNormal);
  gl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);
}`,
  fragmentShader: `uniform vec3 tint;
uniform float brightness;
varying vec3 vNormal;
void main() {
  float edge = pow(1.0 - abs(normalize(vNormal).z), 1.5);
  gl_FragColor = vec4(tint * ((0.22 + 0.4 * edge) * brightness), 0.3 + 0.35 * edge);
}`,
  transparent: true,
  // Its nearest faces only: layers seen through one another added up to a white blob under the bloom.
  depthWrite: true,
});

/** The hover halo of old, in the tint, gently pulsing. */
const haloMaterial = (additive: boolean, tint: { value: Color }) => new ShaderMaterial({
  uniforms: { tint, strength: pulse },
  vertexShader: `varying vec3 vNormal;
void main() {
  vec4 world = modelMatrix * vec4(position, 1.0);
  vec3 n = normalize(mat3(modelMatrix) * normal);
  world.xyz += n * ${HALO_PUSH.toFixed(2)};
  vNormal = normalize((viewMatrix * vec4(n, 0.0)).xyz);
  gl_Position = projectionMatrix * viewMatrix * world;
}`,
  // The camera is orthographic, looking along -z in view space: the shell is side-on (z near 0) at the silhouette.
  fragmentShader: `uniform vec3 tint;
uniform float strength;
varying vec3 vNormal;
void main() {
  float edge = pow(1.0 - abs(normalize(vNormal).z), 2.0);
  gl_FragColor = ${additive ? 'vec4(tint * strength * edge, 1.0)' : 'vec4(tint * 0.62, strength * edge)'};
}`,
  side: BackSide,
  transparent: true,
  depthWrite: false,
  blending: additive ? AdditiveBlending : NormalBlending,
});

const body = bodyMaterial(tint);
const shut = { value: SHUT };
const shutBody = bodyMaterial(shut);
const shutHalo = haloMaterial(true, shut);
const halo = haloMaterial(true, tint);
// Alpha blending keeps overlapping Z shells from building up to a glare.
const zHalo = haloMaterial(false, tint);

/** The sight's disc, radius 1 (scaled to the sight): a faint fill, deeper towards the rim, and a dashed rim that turns. */
const sight = new ShaderMaterial({
  uniforms: { color: { value: SIGHT }, radius: { value: 10 }, turn: { value: 0 } },
  vertexShader: `varying vec2 vP;
void main() {
  vP = position.xz;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`,
  fragmentShader: `uniform vec3 color;
uniform float radius;
uniform float turn;
varying vec2 vP;
void main() {
  float d = length(vP);
  if (d > 1.0) discard;
  // In tiles from the rim: a line about 0.14 wide, cut in dashes about half a tile long.
  float fromRim = (1.0 - d) * radius;
  float a = atan(vP.y, vP.x) + turn;
  float dash = step(0.5, fract(a * radius));
  float rim = (1.0 - smoothstep(0.0, 0.14, fromRim)) * (0.35 + 0.55 * dash);
  float fill = 0.05 + 0.11 * d * d * d;
  gl_FragColor = vec4(color, max(rim, fill));
}`,
  transparent: true,
  depthTest: false,
  depthWrite: false,
});

export class PlaceGhost {
  private type: string | null = null;
  /** Which of its models (itself, then its modules) were in when it was built: rebuilt as each comes in. */
  private loaded = '';
  private shape: Group | null = null;
  /** The ghost's modules, by type, and whether each is drawn as shut. */
  private mods = new Map<string, { g: Group; shut: boolean }>();
  private shell: ShaderMaterial = halo;
  /** The model's own materials, swapped out for the ghost's: freed with it. */
  private own: Material[] = [];
  private readonly disc = new Mesh(new RingGeometry(0, 1, 96, 1).rotateX(-Math.PI / 2), sight);

  constructor(private readonly scene: Scene) {
    this.disc.visible = false;
    this.disc.renderOrder = 3; // under the weapon's ring (4), over the grid (2)
    this.disc.userData.noPick = true;
    scene.add(this.disc);
  }

  /** The ghost of `type` standing at (x, y, z) (its footprint's centre), green or red, its sight round it; its modules
   * whose place is taken (`shut`, by module type) in orange. */
  show(type: string, x: number, y: number, z: number, ok: boolean, now: number, shut: ReadonlySet<string> = new Set()): void {
    const def = DEFS[type] as BuildingDef;
    const isZ = def.faction === 'z';
    // Built again once a model it was drawn without (a placeholder) comes in.
    const loaded = [type, ...(MODULES[type] ?? []).map(([, m]) => m)].map((t) => +(hasModel(t) || (!!LOOKS[t] && hasModel(LOOKS[t])))).join('');
    if (type !== this.type || loaded !== this.loaded) {
      this.loaded = loaded;
      this.build(type, isZ ? zHalo : halo);
    }
    const g = this.shape!;
    g.visible = true;
    g.position.set(x, y, z);
    tint.value.copy(ok ? OK : NO);
    for (const [m, v] of this.mods) {
      const off = shut.has(m);
      if (off === v.shut) continue;
      v.shut = off;
      v.g.traverse((o) => {
        if ((o as Mesh).isMesh) (o as Mesh).material = o.userData.shell ? (off ? shutHalo : this.shell) : off ? shutBody : body;
      });
    }
    pulse.value = 0.22 * (1 + 0.3 * Math.sin((now / 1000) * Math.PI * 2));
    brightness.value = isZ ? 0.65 : 1;
    const r = def.sight;
    this.disc.visible = r > 0;
    if (r > 0) {
      this.disc.position.set(x, y + 0.12, z);
      this.disc.scale.set(r, 1, r);
      sight.uniforms.radius.value = r;
      sight.uniforms.turn.value = (now / 1000) * (0.5 / r); // half a tile a second along the rim
    }
  }

  hide(): void {
    if (this.shape) this.shape.visible = false;
    this.disc.visible = false;
  }

  /** The model of `type` again, its materials swapped for the ghost's, its halo shells added; the old one dropped. */
  private build(type: string, shellMaterial: ShaderMaterial): void {
    if (this.shape) {
      this.shape.removeFromParent();
      // Its own geometries (a module's marble link, a placeholder) and their halo shells, kept by haloShape as shared.
      this.shape.traverse((o) => o.userData.shell && !SHARED.has((o.parent as Mesh).geometry) && (o as Mesh).geometry.dispose());
      free(this.shape, this.own);
    }
    this.own = [];
    this.type = type;
    this.shell = shellMaterial;
    this.mods.clear();
    const g = model(type, teamMaterials[0]);
    g.scale.multiplyScalar(LOOK_SCALE[type] ?? 1);
    g.rotation.y = FACES_US[type] ?? 0; // as it will stand (units.ts)
    // Its modules, always at the same places, lit as it is (Adrien, Discord 14/12: « les futurs addons apparaissent en
    // surbrillance au même titre que le bâtiment principal »).
    const hs = (DEFS[type] as BuildingDef).size;
    for (const [, m, [dx, dy]] of MODULES[type] ?? []) {
      const ms = (DEFS[m] as BuildingDef).size;
      const k = g.scale.x;
      const mg = model(m, teamMaterials[0]);
      mg.scale.multiplyScalar((LOOK_SCALE[m] ?? 1) / k);
      mg.position.set((dx + ms / 2 - hs / 2) / k, 0, (dy + depthOf(DEFS[m] as BuildingDef) / 2 - hs / 2) / k);
      g.add(mg);
      this.mods.set(m, { g: mg, shut: false });
    }
    const shells: [Mesh, Mesh][] = [];
    g.traverse((o) => {
      const m = o as Mesh;
      // Its lights, sprites and sparks stay out: the ghost is its shape alone.
      if ((o as { isLight?: boolean; isSprite?: boolean; isPoints?: boolean }).isLight || (o as { isSprite?: boolean }).isSprite || (o as { isPoints?: boolean }).isPoints) o.visible = false;
      if (!m.isMesh) return;
      this.own.push(...[m.material].flat());
      // The sparks of the Porte d'Asgaard, a mesh of quads placed by its own shader: with no normals the ghost's shader gave
      // NaN, which the bloom spread over the whole picture, black on the graphics chips that keep it (Adrien 28/12, 704).
      // A tube of fluid's halo too: round glows its shader opens, spikes under the ghost's (fluidtube.ts).
      if (!m.geometry.attributes.normal || [m.material].flat()[0].name === 'team_tuyau_air') o.visible = false;
      m.material = body as Material;
      m.castShadow = m.receiveShadow = false;
      m.renderOrder = 3;
      m.userData.noPick = true;
      if ((m as SkinnedMesh).isSkinnedMesh || !m.geometry.attributes.normal) return;
      const shell = new Mesh(haloShape(m.geometry), shellMaterial);
      shell.renderOrder = 3;
      shell.userData.noPick = true;
      shell.userData.shell = true;
      shells.push([m, shell]);
    });
    for (const [m, shell] of shells) m.add(shell); // after the walk, which they would join
    this.shape = g;
    this.scene.add(g);
  }
}
