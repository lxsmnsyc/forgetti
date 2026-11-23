import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { generateMutants } from '../mutate/generate.ts';
import { globalRead } from '../mutate/operators/global-read.ts';
import { installClock, runCell, runMutant, uninstallClock } from '../mutate/run.ts';
import type { NextCompile } from '../src/compilers.ts';
import { readCase } from '../src/corpus.ts';
import { createLoader, loadNextCompile, type Loader } from '../src/loader.ts';
import type { Cell, Target } from '../src/types.ts';

// Review round 2, R1: a `memo` boundary that re-renders does not excuse a stale value
// below it. `cfg` stays the same object, so a compiler that caches `<Mid {...cfg} />`
// keeps the hazard under it at its old value although `Box` rendered in that step.
// next did that until fix-mutant-soundness (cause D); the stub below still does.
const FIXTURE = path.resolve(import.meta.dirname, 'fixtures/mutate/memo_gap');
const testCase = readCase('fixture', 'memo_gap', FIXTURE);

let loader: Loader;
let compileNext: NextCompile;
const originals = new Map<Target, Cell>();

beforeAll(async () => {
  installClock();
  loader = await createLoader();
  compileNext = (await loadNextCompile(loader)) as NextCompile;
  for (const target of testCase.meta.targets) {
    originals.set(target, await runCell(loader, 'plain', target, testCase, compileNext));
  }
});

afterAll(async () => {
  await loader.close();
  uninstallClock();
});

const STALE_HELPER = `
const __staleCache = new WeakMap();
function __stale(key, make) {
  if (!__staleCache.has(key)) {
    __staleCache.set(key, make());
  }
  return __staleCache.get(key);
}
`;

/**
 * A test-only compiler that is unsound on this tree on purpose: it caches each
 * `<Mid {...cfg} />` element on `cfg` alone, as next did before fix-mutant-soundness.
 * The oracle needs a compiler that still goes stale here; next and forgetti 0.8 do not.
 */
const compileStale: NextCompile = (code) => ({
  code: `${code.replaceAll(/<(Mid[AB]) \{\.\.\.cfg\} \/>/g, '__stale(cfg, () => <$1 {...cfg} />)')}${STALE_HELPER}`,
  diagnostics: [],
  units: [],
});

async function runSite(
  site: string,
  compile: NextCompile,
): Promise<{ failing: number; allowed: number }> {
  const generated = generateMutants(testCase, [globalRead], 100);
  for (const mutant of generated.mutants) {
    if (mutant.variant === 'member' && mutant.site === site) {
      // Every run writes `next` output to the same path, and Vite keeps the first module
      // it loaded from a path. Each run gets its own server.
      const own = await createLoader();
      const result = await runMutant(own, testCase, mutant, originals, ['next'], compile);
      await own.close();
      let failing = 0;
      let allowed = 0;
      for (const difference of result.differences) {
        if (difference.allowance === null) {
          failing += 1;
        } else {
          allowed += 1;
        }
      }
      return { failing, allowed };
    }
  }
  throw new Error(`no global-read/member mutant at ${site}`);
}

describe('mutate memo marks', () => {
  it('fails a stale value under a memo body that rendered in the step', async () => {
    const stale = await runSite('HazardA', compileStale);
    expect(stale.failing).toBeGreaterThan(0);
  });

  it('fails the same stale value with no memo above it', async () => {
    const stale = await runSite('HazardB', compileStale);
    expect(stale.failing).toBeGreaterThan(0);
    expect(stale.allowed).toBe(0);
  });

  it('passes next on both trees, which no longer caches the impure child', async () => {
    const withMemo = await runSite('HazardA', compileNext);
    const noMemo = await runSite('HazardB', compileNext);
    expect(withMemo.failing).toBe(0);
    expect(noMemo.failing).toBe(0);
  });
});
