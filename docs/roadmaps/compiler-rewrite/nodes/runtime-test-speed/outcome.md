# Outcome: runtime-test-speed

## Built

- `pnpm --filter forgetti test` takes 18.2 s instead of 84.1 s. All 576 tests still run, the same count as before.
- `packages/forgetti/test/runtime/adapters.ts` and `scenarios.ts`: `Adapter` has a new `hold` field. It is the wait after a suspended or throttled step, 400 ms on React and 100 ms on Preact. Every `sleep(400)` in `scenarios.ts` is now `sleep(adapter.hold)`. The 50 ms waits are unchanged.
- `packages/forgetti/test/runtime/matrix.ts`: `describeMatrix(adapter, scenarios, strict)`, `silenceRenderErrors()`, `REACT_SCENARIOS` (without `update`) and `PREACT_SCENARIOS`. `expectReached` lives here and is unchanged.
- Five new test files in `packages/forgetti/test/runtime/`, so vitest runs the matrix rows in parallel workers: `react.test.ts`, `react-strict.test.ts`, `react-update.test.ts`, `react-strict-update.test.ts`, `preact.test.ts`.
- `packages/forgetti/test/runtime.test.ts` keeps only the two `write order` tests.
- Matrix rows are the same as before: React 6 scenarios plus `update`, each plain and in StrictMode, Preact 6 scenarios, and 2 write-order tests. Each file has its own module state, so the shared `log` in `scenarios.ts` is safe.
- The per-test timeout is 60 s (was 120 s). The slowest test now takes about 17.7 s on React.

## Proof

- base: `91abbdc`, `pnpm --filter forgetti test`. Durations 86.2 s, 84.1 s, 84.1 s, median 84.1 s, load average 3.2, 2.3, 3.3. The verbose run (84.0 s) places 99% of the time in `test/runtime.test.ts`. `update` took 17.7 s on each of 3 rows (53 s), `interrupt` 4.0 s x2, `mount` 3.2 s x3.
- branch: same command. Durations 20.1 s, 18.1 s, 18.2 s, median 18.2 s, load average 2.1, 3.3, 3.8.
- Load was within the same range on both sides. The two React `update` files bound the wall time (about 17.7 s each, in parallel).

## Deviations

- None to config. No vitest config change was needed, since vitest runs test files in parallel by default.
- `test/CLAUDE.md` (not owned) still says `test/runtime.test.ts` renders on React and Preact and that waits are over 300 ms. The waits are still over 300 ms on React, but the matrix now lives in `test/runtime/*.test.ts`. The orchestrator can update that line.

## Stubs left

- None.

## Gotchas

- Preact waits are 100 ms. If a Preact scenario starts to need a longer settle, raise `hold` in `adapters.ts`.
- A new React scenario that waits 400 ms several times should get its own file, as `update` did, because one file runs its tests one after another.
- Do not run variants concurrently inside one file: `scenarios.ts` has a shared module-level `log`.

## Proposed learnings

- Put a long scenario in its own test file | vitest parallelizes files, not tests in one file, and the slowest file sets the wall time | packages/forgetti/test/runtime | no

## Verification

- `pnpm --filter forgetti test` x3: 576 pass each time (30 files).
- `pnpm typecheck`: pass. `pnpm format:check`: pass.
- `rtk proxy pnpm lint`: exit 0, 9 warnings, none in owned files (the first run found 3 `sort-imports` errors in the new files, fixed).

## Size

- Estimated S, actual S.
- Risk estimated low, measured low. Only test code changed, and the matrix and assertions are the same.
