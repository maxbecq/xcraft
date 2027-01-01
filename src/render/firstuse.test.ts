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

it("a program's two sources are emptied and unfastened as three deletes them, before the delete", async () => {
  const { freeSources } = await import('./firstuse');
  const said: string[] = [];
  const say = (what: string) => (...a: unknown[]) => void said.push([what, ...a].join(' '));
  const gl = { attachShader: say('attach'), detachShader: say('detach'), shaderSource: say('source'), linkProgram: say('link'), deleteShader: say('delete') } as unknown as WebGL2RenderingContext;
  freeSources(gl);
  const [program, shader, alone, early, other] = ['p', 's', 'a', 'e', 'o'].map((n) => ({ toString: () => n })) as [WebGLProgram, WebGLShader, WebGLShader, WebGLShader, WebGLProgram];
  gl.attachShader(program, shader);
  gl.linkProgram(program);
  gl.deleteShader(shader);
  gl.deleteShader(alone); // one that did not compile, never attached
  gl.deleteShader(null);
  gl.attachShader(other, early); // deleted before the link, which still needs it
  gl.deleteShader(early);
  gl.linkProgram(other);
  expect(said).toEqual(['attach p s', 'link p', 'source s ', 'detach p s', 'delete s', 'delete a', 'delete ', 'attach o e', 'delete e', 'link o']);
});
