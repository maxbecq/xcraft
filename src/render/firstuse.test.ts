import { Group, Mesh, MeshStandardMaterial, NoColorSpace, SRGBColorSpace, Texture } from 'three';
import { expect, it, vi } from 'vitest';

it('a warm-up without pictures draws with one-pixel stand-ins alike in all a program is made of, then puts the pictures back', async () => {
  class Canvas {
    width = 300;
    height = 150;
  }
  vi.stubGlobal('HTMLCanvasElement', Canvas);
  vi.stubGlobal('document', { createElement: () => new Canvas() });
  const { withoutPictures } = await import('./firstuse');
  const picture = (w: number, colorSpace: string) => Object.assign(new Texture(Object.assign(new Canvas(), { width: w, height: w }) as never), { colorSpace, channel: 1 });
  const map = Object.assign(picture(512, SRGBColorSpace), { isVideoTexture: true, update: () => {} });
  const normal = picture(512, NoColorSpace);
  const data = new Texture({ width: 4, height: 4 } as never); // not an image: left alone
  const shared = new MeshStandardMaterial({ map, normalMap: normal, roughnessMap: data });
  const root = new Group().add(new Mesh(undefined, shared), new Mesh(undefined, shared));
  let seen: Texture[] = [];
  withoutPictures(root, () => (seen = [shared.map!, shared.normalMap!, shared.roughnessMap!]));
  const [m, n, d] = seen;
  expect([m === map, n === normal, d === data]).toEqual([false, false, true]);
  expect([m.colorSpace, m.channel, (m as { isVideoTexture?: boolean }).isVideoTexture, n.colorSpace]).toEqual([SRGBColorSpace, 1, true, NoColorSpace]);
  expect([(m.image as { width: number }).width, (n.image as { width: number }).width, m.version > 0]).toEqual([1, 1, true]);
  expect([shared.map, shared.normalMap, shared.roughnessMap]).toEqual([map, normal, data]);
  withoutPictures(root, () => expect(shared.map).toBe(m)); // the same stand-in each time
  expect(shared.map).toBe(map);
  vi.unstubAllGlobals();
});
