import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerWorker } from './storage';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe('registerWorker', () => {
  it('an idle tab says its build again, to a worker the browser stopped since (point 149)', () => {
    vi.useFakeTimers();
    vi.stubEnv('PROD', true);
    const said: unknown[] = [];
    vi.stubGlobal('navigator', { serviceWorker: { controller: { postMessage: (m: unknown) => said.push(m) }, addEventListener: () => {} } });
    vi.stubGlobal('document', { readyState: 'loading', querySelector: () => ({ content: '000000000002' }) });
    vi.stubGlobal('addEventListener', () => {});
    registerWorker();
    expect(said).toHaveLength(1);
    // Nothing happens in the page: no file asked for, no pageshow.
    vi.advanceTimersByTime(60_000);
    expect(said).toEqual([{ xcraftBuild: '000000000002' }, { xcraftBuild: '000000000002' }]);
  });

  it('a tab whose build the server no longer has stops asking, not one whose manifest is late or out of reach', () => {
    vi.useFakeTimers();
    vi.stubEnv('PROD', true);
    let said = 0;
    let answer: ((e: unknown) => void) | undefined;
    let other = false;
    const postMessage = () => {
      said++;
      if (other) answer?.({ data: { xcraftOther: '000000000002' } });
    };
    vi.stubGlobal('navigator', { serviceWorker: { controller: { postMessage }, addEventListener: (kind: string, f: (e: unknown) => void) => void (kind === 'message' && (answer = f)) } });
    vi.stubGlobal('document', { readyState: 'loading', querySelector: () => ({ content: '000000000002' }) });
    vi.stubGlobal('addEventListener', () => {});
    registerWorker();
    const minutes = (n: number) => {
      const before = said;
      vi.advanceTimersByTime(n * 60_000);
      return said - before;
    };
    expect(minutes(120)).toBe(120); // offline, or the server down: nothing said of its build
    other = true;
    expect(minutes(20)).toBe(20); // the CDN still giving the previous one
    expect(minutes(120)).toBe(10);
    expect(minutes(120)).toBe(0);
  });
});
