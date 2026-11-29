import { describe, expect, it } from 'vitest';
import { shortCount } from './settings';

describe('top bar counts', () => {
  it('stay whole up to 9999, then shorten, rounded down', () => {
    expect(shortCount(0)).toBe('0');
    expect(shortCount(9999)).toBe('9999');
    expect(shortCount(12_500)).toBe('12,5k');
    expect(shortCount(99_999)).toBe('99,9k');
    expect(shortCount(100_000)).toBe('100k');
    expect(shortCount(1_250_000)).toBe('1,2M');
  });
});
