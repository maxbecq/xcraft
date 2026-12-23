import { expect, it } from 'vitest';
import { tileText } from './minimap';

it('writes the tile at the centre of the view, kept on the map', () => {
  expect(tileText('X', 14.9, 96)).toBe('X 014');
  expect(tileText('Y', -0.2, 96)).toBe('Y 000');
  expect(tileText('X', 96, 96)).toBe('X 095');
  expect(tileText('Y', 127.5, 160)).toBe('Y 127');
});
