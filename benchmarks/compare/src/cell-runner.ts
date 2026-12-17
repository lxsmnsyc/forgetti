import { Worker } from 'node:worker_threads';
import { createEmptyCompile } from './cell.ts';
import type { Cell, Compiler, CorpusCase, Target } from './types.ts';

/** Time limit of one cell, in milliseconds. `--timeout` and `CollectOptions.timeoutMs` override it. */
export const CELL_TIMEOUT_MS = 10_000;

export interface CellRequest {
  id: number;
  compiler: Compiler;
  target: Target;
  testCase: CorpusCase;
}

export type CellResponse = { type: 'ready' } | { type: 'cell'; id: number; cell: Cell };

export interface CellRunner {
  run(compiler: Compiler, target: Target, testCase: CorpusCase): Promise<Cell>;
  close(): Promise<void>;
}

interface Running {
  worker: Worker;
  ready: Promise<void>;
}

function startWorker(withNext: boolean): Running {
  const worker = new Worker(new URL('./worker.ts', import.meta.url), { workerData: { withNext } });
  const ready = new Promise<void>((resolve, reject) => {
    function onMessage(message: CellResponse): void {
      if (message.type === 'ready') {
        worker.off('message', onMessage);
        worker.off('error', reject);
        resolve();
      }
    }
    worker.on('message', onMessage);
    worker.once('error', reject);
  });
  return { worker, ready };
}

/**
 * Runs each cell in a worker thread and ends the thread when the cell takes longer than
 * `timeoutMs`. A synchronous endless loop cannot be interrupted in place, so the thread is
 * terminated and the next cell starts a new one. The start of a worker is not timed.
 */
export function createCellRunner(options: { withNext: boolean; timeoutMs: number }): CellRunner {
  let running: Running | null = null;
  let nextId = 0;

  async function runInWorker(current: Running, request: CellRequest): Promise<Cell> {
    await current.ready;

    return await new Promise<Cell>((resolve, reject) => {
      const worker = current.worker;

      // Every way the request ends clears the timer and the listeners once.
      function finish(settle: () => void): void {
        clearTimeout(timer);
        worker.off('message', onMessage);
        worker.off('error', onError);
        worker.off('exit', onExit);
        settle();
      }
      function onMessage(message: CellResponse): void {
        if (message.type === 'cell' && message.id === request.id) {
          finish(() => {
            resolve(message.cell);
          });
        }
      }
      function onError(error: Error): void {
        finish(() => {
          reject(error);
        });
      }
      function onExit(code: number): void {
        finish(() => {
          reject(new Error(`The cell worker exited with code ${code}`));
        });
      }

      // The thread is ended first, so the loop stops before the result is read.
      const timer = setTimeout(() => {
        finish(() => {
          running = null;
          void worker.terminate().then(() => {
            const cell: Cell = {
              compile: createEmptyCompile(request.testCase),
              steps: [],
              failure: `timeout after ${options.timeoutMs} ms`,
              timedOut: true,
            };
            resolve(cell);
          });
        });
      }, options.timeoutMs);

      worker.on('message', onMessage);
      worker.once('error', onError);
      worker.once('exit', onExit);
      worker.postMessage(request);
    });
  }

  return {
    async run(compiler, target, testCase) {
      running ??= startWorker(options.withNext);
      nextId += 1;
      return await runInWorker(running, { id: nextId, compiler, target, testCase });
    },
    async close() {
      const current = running;
      running = null;
      if (current !== null) {
        await current.worker.terminate();
      }
    },
  };
}
