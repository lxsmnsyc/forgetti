# Outcome: harness-timeout

## Built

Every compile-and-render cell of `benchmarks/compare` now runs in a worker thread with a time limit. A cell that runs past the limit is reported as a difference named `timeout`, and the command exits normally.

- `src/cell-runner.ts`: `createCellRunner({ withNext, timeoutMs })` and the constant `CELL_TIMEOUT_MS` (10000 ms). One worker serves all cells. On timeout the worker is terminated and the next cell starts a new one. Worker start-up (Vite server, new compiler load) is not timed.
- `src/worker.ts`: the worker. It creates the Vite loader once and runs `runCell` for each request.
- `src/cell.ts`: `runCell` (moved from `collect.ts`, unchanged logic) and `createEmptyCompile`.
- `src/collect.ts`: `CollectOptions.timeoutMs` (default `CELL_TIMEOUT_MS`). `collect()` no longer creates a loader in the main thread.
- `src/cli.ts`: flag `--timeout <ms>` for `table` and `gate`.
- `src/types.ts`: `Cell.timedOut?: true`. A timed out cell has `failure: 'timeout after <ms> ms'`, no steps and the empty compile info.
- `src/metrics.ts`: `findDifferences` returns `['timeout']` for a timed out cell. `src/report.ts` prints `TIMEOUT` in the runtime table. The gate already charges a failed cell as the uncompiled run, so a timeout cannot lower the work total.
- `test/timeout.test.ts`: writes a case whose step runs `while (props.hang) {}`, plus a normal case, under `.out/timeout-fixture/`. It checks that both cells of the hung case time out with the difference `timeout`, and that the next case runs on a fresh worker and matches.

## Proof

- base: `583ab53`, `pnpm --filter compare exec vitest run test/timeout.test.ts`. Printed `RUN` and gave no result after 60 s, so the harness hung. The vitest test timeout cannot stop a synchronous loop. The task was stopped by id and `pgrep -fl vitest` found nothing left.
- branch: same command, 1 test passed in 5.1 s (limit 1500 ms at the time, now 700 ms).

## Deviations

- None. All edits are in `benchmarks/compare/src/**`, `benchmarks/compare/test/timeout.test.ts` and this node's folder.
- `benchmarks/compare/mutate/` has its own worker and loader and is unchanged. It has no timeout.

## Stubs left

- None.

## Gotchas

- A fresh worktree needs `pnpm install --frozen-lockfile` before `pnpm --filter compare test`. The filter alone installs only the root.
- Console output of the corpus cases (React warnings) now goes to the process stderr from the worker, not through vitest's per-test capture. The output is noisier. Results are the same.
- A timed out `plain` cell makes `sumWork` throw ("The uncompiled cell failed to load"), as any failed `plain` cell did before.
- The worker is a `.ts` file run by Node type stripping, as `src/cli.ts` already is.
- The limit covers one cell: compile, write, load and all scenarios of one case for one compiler and target. A slow but finite case that needs more than 10 s needs `--timeout`.

## Proposed learnings

- Run any harness cell that executes corpus code in a killable worker | a synchronous loop cannot be interrupted in the same thread | benchmarks/compare | yes

## Verification

- `pnpm --filter compare test`: pass, 9 files, 46 tests (45 before plus the new one).
- Duration of the tests that existed before: base `583ab53` 7.18 s and 7.84 s, branch 7.63 s (with `--exclude test/timeout.test.ts`). That is inside the noise and below the 20% limit. The new test adds about 2 s, so the full run took 9.67 s.
- `pnpm --filter compare typecheck`: pass.
- `pnpm exec oxfmt --check` on the changed files: pass. `pnpm lint` ignores `benchmarks/**`.
- `check_prose.py --comments` on the changed files: ok.

## Size

- Estimated S, actual S.
- Risk estimated low, measured low. The change moves existing cell logic into a worker. The existing 45 tests pass unchanged.
