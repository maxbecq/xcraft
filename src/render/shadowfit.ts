import { Matrix4, OrthographicCamera, Vector3 } from 'three';

const P = new Vector3();
const INV = new Matrix4();

/**
 * Fits the sun's shadow box to what the camera sees: the ground under the screen's corners and the same corners `rise`
 * tiles up their view rays (tall models whose feet are off screen), plus `margin`, never wider than `reach` either
 * side of the light's axis. A caster off screen whose shadow falls on screen lies on the same light ray as that
 * shadow, so it stays in the box. Before, the box was a fixed 68 by 68 tiles: on a phone held upright the view covers
 * about a tenth of it, and the whole box's scenery was drawn into the shadow map every frame. `toCamera` is the unit
 * vector from the ground towards the camera. True when the box changed.
 */
export function fitShadow(cam: OrthographicCamera, from: Vector3, to: Vector3, ground: Vector3[], toCamera: Vector3, rise: number, margin: number, reach: number): boolean {
  cam.position.copy(from);
  cam.lookAt(to);
  cam.updateMatrixWorld();
  INV.copy(cam.matrixWorld).invert();
  let [x0, x1, y0, y1] = [Infinity, -Infinity, Infinity, -Infinity];
  for (const g of ground) {
    for (const up of [0, rise / toCamera.y]) {
      P.copy(toCamera).multiplyScalar(up).add(g).applyMatrix4(INV);
      [x0, x1, y0, y1] = [Math.min(x0, P.x), Math.max(x1, P.x), Math.min(y0, P.y), Math.max(y1, P.y)];
    }
  }
  const clip = (v: number) => Math.max(-reach, Math.min(reach, v));
  const box = { left: clip(x0 - margin), right: clip(x1 + margin), bottom: clip(y0 - margin), top: clip(y1 + margin) };
  if (box.left === cam.left && box.right === cam.right && box.bottom === cam.bottom && box.top === cam.top) return false;
  Object.assign(cam, box);
  return true;
}
