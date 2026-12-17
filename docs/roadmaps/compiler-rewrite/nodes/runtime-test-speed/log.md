# Log: runtime-test-speed

## Base measurement

- Command: `pnpm --filter forgetti test`, on `batch/compiler-rewrite` at `91abbdc`.
- Durations: 86.2 s, 84.1 s, 84.1 s. Median 84.1 s.
- Load average (1 min, before each run): 3.19, 2.31, 3.28.
- Per file (`vitest run test/runtime/ test/runtime.test.ts --reporter=verbose`, 84.0 s total): `test/runtime.test.ts` holds 99% of the time. `update` takes 17.7 s per matrix row (react, react StrictMode, preact), 53 s together. `interrupt` 4.0 s x2, `mount` 3.2 s x3, `transition` 1.8 s x3.
- The cost is in the runtime matrix. Proceeding.

## Plan

- Waits depend on the adapter: `hold` is 400 ms on React and 100 ms on Preact.
- Split the matrix into files, so vitest runs them in parallel: React, React StrictMode, Preact, and `update` apart for the two React rows.
