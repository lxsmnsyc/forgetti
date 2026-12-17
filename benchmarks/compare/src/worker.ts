import { parentPort, workerData } from 'node:worker_threads';
import { runCell } from './cell.ts';
import type { NextCompile } from './compilers.ts';
import { createLoader, loadNextCompile } from './loader.ts';
import type { CellRequest, CellResponse } from './cell-runner.ts';

// Runs cells for the main thread. It lives in its own thread so a cell stuck in a
// synchronous loop can be killed without stopping the run.
async function main(): Promise<void> {
  const port = parentPort;
  if (port === null) {
    throw new Error('worker.ts must run as a worker thread');
  }
  const loader = await createLoader();
  const compileNext = (workerData as { withNext: boolean }).withNext
    ? ((await loadNextCompile(loader)) as NextCompile)
    : null;

  port.on('message', (request: CellRequest) => {
    void runCell(request.compiler, request.target, request.testCase, compileNext, loader).then(
      (cell) => {
        const response: CellResponse = { type: 'cell', id: request.id, cell };
        port.postMessage(response);
      },
    );
  });
  const ready: CellResponse = { type: 'ready' };
  port.postMessage(ready);
}

await main();
