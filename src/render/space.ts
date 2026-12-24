import {
  AdditiveBlending, type Blending, type DataTexture, Group, type Material, Mesh, MeshBasicMaterial,
  NormalBlending, PlaneGeometry, Sprite, SpriteMaterial, Vector2, Vector3,
} from 'three';
import { isoOffset } from '../camera';
import type { GameMap } from '../map';
import { FOG_AT, FOG_GLSL } from '../terrain';
import { picture } from './textures';

/**
 * The player's fog on what is seen far below the map, through it: read where the view line crosses the ground (y = 0), not
 * straight above the point as fogMaterial() does. Past the map's edges, the nearest edge tile's.
 */
export function fogBelow<M extends Material>(m: M, fog: DataTexture | undefined, map: GameMap): M {
  if (!fog) return m;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.fogMap = { value: fog };
    shader.uniforms.mapSize = { value: new Vector2(map.width, map.height) };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFogUv;\nuniform vec2 mapSize;')
      .replace('#include <fog_vertex>', `#include <fog_vertex>
        vec3 fogAt = (inverse(viewMatrix) * mvPosition).xyz;
        vFogUv = (fogAt.xz - fogAt.y * vec2(viewMatrix[0][2], viewMatrix[2][2]) / viewMatrix[1][2]) / mapSize;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFogUv;\nuniform sampler2D fogMap;\nuniform vec2 mapSize;')
      .replace('#include <fog_fragment>', `#include <fog_fragment>
        vec2 fogLo = 0.5 / mapSize;
        ${FOG_GLSL(FOG_AT)}`);
  };
  return m;
}

/** The point at depth `d` that shows on screen where the ground point (x, z) is: straight down the view line from it. */
function under(x: number, z: number, d: number): Vector3 {
  const view = isoOffset(1);
  return new Vector3(x - (view.x / view.y) * d, -d, z - (view.z / view.y) * d);
}

/**
 * A sheet of the background's colour under the map, in the fog: the background itself has none, and where it is pale
 * (the Thermes) it showed as bright dots in the unexplored black, through the hair's breadth between two pieces.
 */
export function backSheet(map: GameMap, fog: DataTexture, color: number): Mesh {
  const m = new Mesh(new PlaneGeometry(map.width, map.height).rotateX(-Math.PI / 2), fogBelow(new MeshBasicMaterial({ color, toneMapped: false }), fog, map));
  m.position.copy(under(map.width / 2, map.height / 2, 30));
  m.userData.noPick = true;
  return m;
}

/**
 * Space under the Astéroïdes planet, seen through the chasms and past the map's edges: painted stars and nebulae, a painted gas giant and
 * nothing else floating in it. The camera is orthographic, so depth gives no parallax by itself: each
 * layer follows the camera by part of its moves (`update`), the deepest the most, and so seems to slide by slower.
 * Rendering only.
 */
export class Space {
  readonly root = new Group();
  private readonly layers: { group: Group; follow: number }[] = [];

  /** `fog`: the player's; none in the editor and the previews. */
  constructor(map: GameMap, fog?: DataTexture) {
    this.root.userData.noPick = true;
    const [cx, cz] = [map.width / 2, map.height / 2];

    // Painted stars (recherches-visuelles/asteroides-espace, seamless): a wide sheet far down, nearly still, one picture
    // over about a screen so the stars stay fine points.
    const sheet = (name: string, repeat: number, depth: number, blending: Blending) => {
      const m = new Mesh(new PlaneGeometry(1600, 1600).rotateX(-Math.PI / 2), fogBelow(new MeshBasicMaterial({ map: picture(name, true, repeat), depthWrite: false, fog: false, blending, transparent: blending !== NormalBlending }), fog, map));
      m.position.copy(under(cx, cz, depth));
      return m;
    };
    const stars = sheet('espace-etoiles', 40, 400, NormalBlending);
    stars.renderOrder = -3;
    this.layer([stars], 0.96);
    // Faint painted nebulae over them, nearer, so they slide by a little faster than the stars.
    const nebula = sheet('espace-nebuleuse', 10, 330, AdditiveBlending);
    nebula.renderOrder = -2;
    this.layer([nebula], 0.92);

    // The painted gas giant, far down beyond the map's north corner (the top of the screen), always facing the view.
    const giant = new Sprite(fogBelow(new SpriteMaterial({ map: picture('espace-geante', true, 1, 'png'), depthWrite: false, fog: false }), fog, map));
    giant.scale.set(26, 26, 1);
    giant.position.copy(under(-28, -28, 260)); // follows the camera almost wholly: always up the view, beyond the map's far side
    giant.renderOrder = -1;
    this.layer([giant], 0.97);

    // No drifting rocks: the camera is orthographic, so a rock far below keeps its size and reads as one floating
    // beside the islands. The painted sky's layers give the depth.
  }

  private layer(objects: (Mesh | Sprite)[], follow: number): void {
    const group = new Group();
    group.add(...objects);
    this.root.add(group);
    this.layers.push({ group, follow });
  }

  /** Each frame, with the point the camera looks at: the layers follow it by their share. */
  update(target: Vector3): void {
    for (const { group, follow } of this.layers) group.position.set(target.x * follow, 0, target.z * follow);
  }
}
