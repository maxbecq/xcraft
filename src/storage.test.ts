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
});
