import { compileCase, type NextCompile } from './compilers.ts';
import type { Loader } from './loader.ts';
import { runScenarios, writeModule } from './run.ts';
import type { Cell, CompileInfo, Compiler, CorpusCase, Target } from './types.ts';

/** The compile info of a cell that never compiled: the source, unchanged, and no counts. */
export function createEmptyCompile(testCase: CorpusCase): CompileInfo {
  return {
    code: testCase.source,
    siblings: [],
    raw: 0,
    gz: 0,
    slots: 0,
    ms: 0,
    units: 0,
    compiled: 0,
    bailouts: [],
  };
}

/** Compiles and runs one case with one compiler on one target. */
export async function runCell(
  compiler: Compiler,
  target: Target,
  testCase: CorpusCase,
  compileNext: NextCompile | null,
  loader: Loader,
): Promise<Cell> {
  // A compiler that throws on any file is a failed cell, not a crash of the whole run.
  let compile: CompileInfo;
  try {
    compile = compileCase(compiler, testCase, target, compileNext);
  } catch (error) {
    return {
      compile: createEmptyCompile(testCase),
      steps: [],
      failure: `compile: ${String(error).slice(0, 300)}`,
    };
  }
  try {
    const file = writeModule(compiler, target, testCase, compile);
    const steps = await runScenarios(loader, target, testCase, file);
    return { compile, steps };
  } catch (error) {
    return { compile, steps: [], failure: String(error).slice(0, 300) };
  }
}
