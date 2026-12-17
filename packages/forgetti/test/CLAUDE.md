# test

- Assert phase output as binding names and source text, not ids and offsets. The expectations then read like the code and survive id renumbering.
- The runtime matrix lives in `test/runtime/matrix.ts` and runs from one file per row in `test/runtime/`, so vitest runs the rows in parallel. `test/runtime.test.ts` keeps only the write-order tests. React Suspense steps wait with the adapter's `hold` (400 ms on React, 100 ms on Preact), because React 19 holds back resolved content for about 300 ms after a fallback.
