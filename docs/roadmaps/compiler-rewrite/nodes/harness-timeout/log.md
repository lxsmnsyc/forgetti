# Log: harness-timeout

- Baseline `pnpm --filter compare test` on `583ab53` (batch/compiler-rewrite): 8 files passed, 3 skipped, 45 tests passed, 7.06 s. A fresh worktree needs `pnpm install --frozen-lockfile` first.
- No timeout exists in `benchmarks/compare/src`. Acceptance criteria do not hold.
- Proof on `583ab53`: `test/timeout.test.ts` (a step that runs `while (props.hang) {}`) run with `pnpm --filter compare exec vitest run test/timeout.test.ts`. It printed `RUN` and gave no result after 60 s. The loop is synchronous, so the vitest test timeout cannot stop it. Stopped the task by id, `pgrep -fl vitest` found nothing left.
- Design: run each cell in a worker thread (`src/worker.ts`) managed by `src/cell-runner.ts`. On timeout the worker is terminated and the next cell starts a fresh one. A timed out cell has `timedOut: true` and `findDifferences` reports `timeout`.
