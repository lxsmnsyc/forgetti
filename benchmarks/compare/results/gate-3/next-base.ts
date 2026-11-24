// Runs next at an older commit as an extra compiler cell of the current harness, next to
// next at the current commit and the uncompiled run. The harness at that commit cannot load
// sibling modules, so its `packages/forgetti/src/next/` source is loaded from a checkout of
// that commit through the current harness's loader. Compiled output still imports the
// current `runtime/next.ts`.
// Usage, from benchmarks/compare:
//   node results/gate-3/next-base.ts <checkout of the old commit> <out file> <set>...
import fs from 'node:fs';
import path from 'node:path';
import { compileCase, type NextCompile } from '../../src/compilers.ts';
import { readSet } from '../../src/corpus.ts';
import { createLoader, loadNextCompile } from '../../src/loader.ts';
import { findDifferences, sumWork } from '../../src/metrics.ts';
import { runScenarios, writeModule } from '../../src/run.ts';
import type { Cell, CompileInfo, CorpusCase, Target } from '../../src/types.ts';

const TARGETS: Target[] = ['react', 'preact'];

async function runCell(
  loader: Awaited<ReturnType<typeof createLoader>>,
  compile: NextCompile | null,
  compiler: 'plain' | 'next',
  target: Target,
  testCase: CorpusCase,
): Promise<Cell> {
  const info: CompileInfo = compileCase(compiler, testCase, target, compile);
  const file = writeModule(compiler, target, testCase, info);
  try {
    return { compile: info, steps: await runScenarios(loader, target, testCase, file) };
  } catch (error) {
    return { compile: info, steps: [], failure: String(error).slice(0, 300) };
  }
}

async function main(): Promise<number> {
  const [oldRepo, out, ...sets] = process.argv.slice(2);
  if (oldRepo === undefined || out === undefined || sets.length === 0) {
    console.error('Usage: node next-base.ts <old checkout> <out file> <set>...');
    return 2;
  }
  const loader = await createLoader();
  const lines: string[] = [];
  try {
    const current = (await loadNextCompile(loader)) as NextCompile;
    const oldEntry = path.resolve(oldRepo, 'packages/forgetti/src/next/index.ts');
    const old = (await loader.load(oldEntry)).compile as NextCompile;

    // Totals per target: old next, current next, uncompiled.
    const totals = new Map<Target, { old: number; now: number; plain: number }>();
    for (const target of TARGETS) {
      totals.set(target, { old: 0, now: 0, plain: 0 });
    }
    let oldGz = 0;
    let nowGz = 0;

    for (const set of sets) {
      for (const testCase of readSet(set)) {
        // The old cell is written under its own set name, so its modules get their own paths.
        const oldCase: CorpusCase = { ...testCase, set: `${testCase.set}-next-5308757` };
        const parts: string[] = [];
        for (const target of TARGETS) {
          if (!testCase.meta.targets.includes(target)) {
            continue;
          }
          const plain = await runCell(loader, null, 'plain', target, testCase);
          const now = await runCell(loader, current, 'next', target, testCase);
          const before = await runCell(loader, old, 'next', target, oldCase);
          const oldWork = sumWork(before, plain);
          const nowWork = sumWork(now, plain);
          const plainWork = sumWork(plain, plain);
          const total = totals.get(target);
          if (total !== undefined) {
            total.old += oldWork;
            total.now += nowWork;
            total.plain += plainWork;
          }
          const oldDiff = before.failure ?? String(findDifferences(before, plain).length);
          const nowDiff = now.failure ?? String(findDifferences(now, plain).length);
          parts.push(
            `${target} next@5308757 ${oldWork} (${oldDiff} differences), next ${nowWork} (${nowDiff} differences), plain ${plainWork}`,
          );
          if (target === 'react') {
            oldGz += before.compile.gz;
            nowGz += now.compile.gz;
            parts.push(
              `gzip next@5308757 ${before.compile.gz}, next ${now.compile.gz}; compiled next@5308757 ${before.compile.compiled}/${before.compile.units}, next ${now.compile.compiled}/${now.compile.units}`,
            );
          }
        }
        lines.push(`file ${testCase.set}/${testCase.name}: ${parts.join('; ')}`);
      }
    }
    for (const [target, total] of totals) {
      lines.push(
        `total ${target}: next@5308757 ${total.old}, next ${total.now}, plain ${total.plain}`,
      );
    }
    lines.push(`total gzip react: next@5308757 ${oldGz}, next ${nowGz}`);
  } finally {
    await loader.close();
  }
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, `${lines.join('\n')}\n`);
  console.log(lines.join('\n'));
  return 0;
}

process.exitCode = await main();
