import { readSet } from './corpus.ts';
import { CELL_TIMEOUT_MS, createCellRunner } from './cell-runner.ts';
import {
  COMPILERS,
  getCellKey,
  TARGETS,
  type CaseResult,
  type Cell,
  type Compiler,
  type CorpusCase,
  type Target,
} from './types.ts';

export interface CollectOptions {
  sets: string[];
  /** Restricts the compilers. The default is all four. */
  compilers?: Compiler[];
  /** Restricts the targets. The default is both. */
  targets?: Target[];
  /** Restricts the cases by name. */
  only?: string[];
  /** Cases read from outside the corpus, such as a test fixture. They run after the sets. */
  extraCases?: CorpusCase[];
  /** Time limit of one cell in milliseconds. The default is `CELL_TIMEOUT_MS`. */
  timeoutMs?: number;
}

/** React Compiler only supports React. Every compiler is skipped for a target the case does not list. */
function isSupported(compiler: Compiler, target: Target, testCase: CorpusCase): boolean {
  if (!testCase.meta.targets.includes(target)) {
    return false;
  }
  return !(compiler === 'react-compiler' && target === 'preact');
}

/**
 * Compiles and runs every case of the chosen sets with each compiler on each target.
 * A cell that runs past `timeoutMs` is ended and reported as a timeout.
 */
export async function collect(options: CollectOptions): Promise<CaseResult[]> {
  const compilers = options.compilers ?? COMPILERS;
  const targets = options.targets ?? TARGETS;
  const runner = createCellRunner({
    withNext: compilers.includes('next'),
    timeoutMs: options.timeoutMs ?? CELL_TIMEOUT_MS,
  });
  try {
    const testCases: CorpusCase[] = [];
    for (const set of options.sets) {
      testCases.push(...readSet(set));
    }
    testCases.push(...(options.extraCases ?? []));

    const results: CaseResult[] = [];
    for (const testCase of testCases) {
      if (options.only && !options.only.includes(testCase.name)) {
        continue;
      }
      const cells = new Map<string, Cell>();
      for (const target of targets) {
        for (const compiler of compilers) {
          if (isSupported(compiler, target, testCase)) {
            cells.set(getCellKey(compiler, target), await runner.run(compiler, target, testCase));
          }
        }
      }
      results.push({ set: testCase.set, name: testCase.name, cells });
    }
    return results;
  } finally {
    await runner.close();
  }
}
