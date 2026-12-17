# Log: switch

- Branch `feat/switch`, reset to `batch/compiler-rewrite` (583ab53).
- Verify before work: `src/` still held the 0.8 compiler and the plugins still used Babel, so no criterion held. Full work.
- Moved `src/next/**` to `src/**`, `test/next/**` to `test/**`, `runtime/next.ts` to `runtime/index.ts` with `git mv`. Removed `src/core/**`, the 0.8 `src/index.ts`, the 0.8 `runtime/index.ts` and the 0.8 tests and snapshots.
- `test/parse/units.test.ts` used the 0.8 plugin as its oracle. Replaced with fixed expectations and a snapshot. The 0.8 comparison passed on the batch and the parse code is unchanged, so the current output equals 0.8's.
- `test/parse/scope.test.ts` keeps `@babel/core` as a reference-resolution oracle, so `@babel/core` stays a devDependency of `forgetti` (not published as a dependency).
- `benchmarks/compare/src/loader.ts` pointed at `src/next/index.ts` and `runtime/next.ts`. Changed those two lines (deviation, owned by `harness-timeout`).
- Plugin peer range on `forgetti` is `^0.9.0`. With `^0.8`, changesets would force a major bump on the plugins once forgetti leaves the range.
- Dropped the `development` runtime build and export condition: the new runtime reads no `import.meta.env.DEV`.
