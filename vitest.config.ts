import { readFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { defineConfig, mergeConfig } from 'vitest/config';
import { BaseSequencer, type TestSpecification } from 'vitest/node';
import viteConfig from './vite.config.ts';

// Each file's time on the CI runner (scripts/test-durations.mjs); a file not in it counts 1 s.
const SECONDS: Record<string, number> = JSON.parse(readFileSync('test-durations.json', 'utf8'));

/** ci.yml's shards (--shard=i/3) by time, not by the file's hash as vitest does: the longest file first to the least
 * loaded shard, so the three end together (by hash, 0.9.284: 92 s against 50 s). Same order on every runner. */
class ByTime extends BaseSequencer {
  async shard(files: TestSpecification[]): Promise<TestSpecification[]> {
    const { index, count } = this.ctx.config.shard!;
    const cost = (s: TestSpecification) => SECONDS[relative(this.ctx.config.root, s.moduleId).split(sep).join('/')] ?? 1;
    const load = new Array<number>(count).fill(0);
    const mine: TestSpecification[] = [];
    for (const s of [...files].sort((a, b) => cost(b) - cost(a) || (a.moduleId < b.moduleId ? -1 : 1))) {
      const i = load.indexOf(Math.min(...load));
      load[i] += cost(s);
      if (i === index - 1) mine.push(s);
    }
    return mine;
  }
}

export default mergeConfig(viteConfig, defineConfig({ test: { sequence: { sequencer: ByTime } } }));
