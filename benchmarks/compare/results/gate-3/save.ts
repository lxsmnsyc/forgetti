// Runs the gate and the table on one collected result and writes both to a folder.
// The output equals `pnpm --filter compare gate` and `table` for the same sets, which call
// the same `collect`, `runGate` and report functions. Copied from `results/regate/save.ts`,
// with `--clean <set>` (default `heldout3`) and `--compiler <name>` passed on.
// Usage, from benchmarks/compare:
//   node results/gate-3/save.ts <out dir> [--clean <set>] [--compiler <name>]... <set>...
import fs from 'node:fs';
import path from 'node:path';
import { collect } from '../../src/collect.ts';
import { formatChecks, runGate } from '../../src/gate.ts';
import { formatCompileTable, formatDifferences, formatRuntimeTable } from '../../src/report.ts';
import type { Compiler } from '../../src/types.ts';

async function main(): Promise<number> {
  const [out, ...args] = process.argv.slice(2);

  // Split the flags from the set names.
  const sets: string[] = [];
  const compilers: Compiler[] = [];
  let clean: string | undefined;
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i] ?? '';
    if (arg === '--clean') {
      clean = args[i + 1];
      i += 1;
    } else if (arg === '--compiler') {
      compilers.push(args[i + 1] as Compiler);
      i += 1;
    } else {
      sets.push(arg);
    }
  }
  if (out === undefined || sets.length === 0) {
    console.error('Usage: node save.ts <out dir> [--clean <set>] [--compiler <name>]... <set>...');
    return 2;
  }

  // One collect serves both outputs, so the gate and the table read the same run.
  const selected: Compiler[] = ['plain'];
  for (const compiler of compilers) {
    if (compiler !== 'plain') {
      selected.push(compiler);
    }
  }
  const results = await collect({
    sets,
    compilers: compilers.length > 0 ? selected : undefined,
  });
  const checks = runGate(results, sets, clean);
  const table = [
    formatCompileTable(results),
    formatRuntimeTable(results),
    formatDifferences(results),
  ].join('\n\n');

  // Write both files, and print the gate lines.
  fs.mkdirSync(out, { recursive: true });
  const checksText = formatChecks(checks);
  fs.writeFileSync(path.join(out, 'checks.txt'), `${checksText}\n`);
  fs.writeFileSync(path.join(out, 'table.txt'), `${table}\n`);
  console.log(checksText);
  for (const check of checks) {
    if (!check.passed) {
      return 1;
    }
  }
  return 0;
}

process.exitCode = await main();
