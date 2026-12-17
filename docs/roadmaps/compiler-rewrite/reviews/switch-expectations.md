# Expectations: switch

Written from the brief, `GOAL.md`, the roadmap `CLAUDE.md` and the base (`4c65005`) only, before reading the diff.

## Premise

- Goal: users who install `forgetti`, `vite-plugin-forgetti` or `rollup-plugin-forgetti` 0.9.0 get the new oxc-parser compiler and `useRef` runtime instead of the 0.8 Babel plugin.
- Problem is real: yes. On the base, `packages/forgetti/src/index.ts` default-exports the 0.8 Babel plugin, `runtime/index.ts` is the 0.8 runtime (`$$cache`, `$$memo`), and both plugins call `babel.transformAsync`. The new compiler (`src/next/`, `runtime/next.ts`) is unexported, by the GOAL constraint "Neither is exported until `switch`".
- Cause or need: planned release step. `gate-3` passed as a sound, within-size work miss, which ships per debate-2 Q1 (`nodes/gate-3/outcome.md`).
- Options:
  1. Do nothing: the rewrite never ships.
  2. Use what exists: `compile()` in `src/next/index.ts` already takes `{ preset, filename, sourceMap }` with 0.8-shaped presets and returns `{ code, map, diagnostics, units }`. The plugins need only call it. No new compiler code is needed.
  3. Smallest change: re-export `compile` and the types from `src/index.ts` and `runtime/next.ts` from the runtime entry, delete `src/core/` and the 0.8 tests, swap the plugins' `babel.transformAsync` for `compile()`. Leaves the `next/` folder name in place.
  4. Full move as the brief says: move `src/next/*` to `src/`, `runtime/next.ts` to `runtime/index.ts`, `test/next/*` to `test/`, delete 0.8.
- My pick: 4, because the brief's first criterion says `src/` holds only the new compiler, and a `next/` name with no other compiler beside it would be misleading. Option 3 is acceptable only if the maintainer agrees. Either way the change should be moves plus deletions plus plugin wiring, with almost no new compiler logic.

## Behavior

- `import { compile } from 'forgetti'` works from ESM and CJS builds; the types `CompileOptions`, `CompileResult`, `Preset`, `Diagnostic`, `BailoutReason`, `ImportDefinition`, `HookType`, `RawRegExp` are exported.
- The 0.8 default export (Babel plugin) is gone. Whether a named or default export is used for `compile`, the README and plugins agree.
- `forgetti/runtime` serves the new runtime (`useCache`, `branch`, `keep`, `EMPTY`), and the emitted code imports from the path the package actually exports (built output must resolve `forgetti/runtime`, not `runtime/next`).
- The `development` export condition for the runtime either still points at a real file or is removed consistently in `package.json` and `tsdown.config.ts`.
- The `react` and `preact` presets inside the compiler import the runtime from `forgetti/runtime`, not a source path.
- Vite plugin: `transform` calls `compile(code, { preset, filename: id, sourceMap: true })` and returns `{ code, map }`. Keeps `filter` include/exclude, `enforce: 'pre'` and the plugin reordering before `vite:react-babel`, `vite:react-jsx`, `vite:preact-jsx`, `astro:jsx`.
- Rollup plugin: same, with the same filter defaults.
- Plugins return nothing (or null) for files with no compiled unit, or return code unchanged, rather than breaking source maps.
- Plugins surface `diagnostics` (warn via `this.warn`, or document that they are dropped).
- A syntax error from `compile()` reaches the bundler as an error with the file id.
- TypeScript and TSX files compile (the 0.8 plugin added the `typescript` parser plugin by extension; `compile()` must pick the language from `filename`).

## Edge cases

- Files the plugin filter matches that contain no component or hook: output equals input or the plugin skips.
- `/* @forgetti skip */` still works (there was a 0.8 test, `forgetti-skip.test.ts`); check the new compiler has an equivalent test after 0.8 tests are deleted.
- Custom preset object passed through plugin options still works (preset shape kept from 0.8).
- `.mjs`/`.cjs`/`.jsx` files in the default include glob.

## Callers

- `packages/vite/src/index.ts` and `packages/rollup/src/index.ts` import `Options` and the default export from `forgetti`: both must move to `compile` / `CompileOptions` (or a plugin-local options type).
- `benchmarks/compare/src/loader.ts` hard-codes `packages/forgetti/src/next/index.ts` and `packages/forgetti/runtime/next.ts`. A move breaks `pnpm --filter compare gate` and the harness tests. `benchmarks/**` is NOT in the brief's owned paths, so either the loader is updated (outside owns, needs a note in the outcome or a change request) or the move is not done. Must not be silently broken.
- `benchmarks/compare/results/**` and `census/instrument.patch` mention `src/next/` paths: historical records, may stay.
- `packages/forgetti/example.js`, `input.js`, `output.js` and the `optimize` script use the Babel plugin today; they should call `compile()` or be removed.
- External: `forgetti-loader` (webpack, linked from README) uses the Babel default export and will break. The changeset or README should say so.

## Public surface

- `packages/forgetti/package.json`: `@babel/traverse`, `@babel/types` leave `dependencies`; the `@babel/core` peer dependency and `@babel/core`, `@types/babel__*` dev dependencies go. `magic-string`, `oxc-parser` stay as dependencies. `keywords` drop `babel`. `files` still covers `dist`, `src`, `runtime`.
- `packages/vite/package.json`, `packages/rollup/package.json`: `@babel/core` and `@types/babel__core` gone; peer `forgetti` range moves from `^0.8` to `^0.9` (with `fixed` versioning the packages go 0.9.0 together); `babel` keyword dropped. Vite peer range may widen to the vite version the examples use.
- Plugin option `babel?: babel.TransformOptions` removed (breaking, mention in the changeset).
- `tsdown.config.ts` entries point at the new `src/index.ts` and runtime file.
- No `@babel/*` anywhere in a published package's `dependencies`, `peerDependencies` or built `dist`.
- `engines.node` (`>=10` today) is likely wrong for oxc-parser's native binding; a question if left unchanged.

## Docs

- Root `README.md` and `packages/forgetti/README.md` say "auto-memoization Babel plugin": should describe the new compiler and `compile()`.
- `docs/configuration.md` documents a preset with `runtime.useMemo`, `memo` and other 0.8 fields; the new `Preset` has only `runtime.useRef` and `imports.hooks` with types `ref|memo|callback|effect|state|use|effect-event` plus `hocs`. Must be updated or it is stale.
- `docs/optimizations.md` describes 0.8 output (`$$cache`, `$$memo`, branched caching shape); stale after the switch unless rewritten or marked.
- `packages/vite/README.md` and `packages/rollup/README.md` usage blocks: still valid if options keep `preset` and `filter`; must drop any `babel` option mention.
- `packages/forgetti/runtime/CLAUDE.md` and `test/next/CLAUDE.md` name `next.ts` and `test/next/`; update after the move.
- `oxlint.config.ts` comments and the `src/next/**` override path updated or removed.

## Tests

- 0.8 tests removed: `test/expressions.test.ts`, `statements.test.ts`, `hooks.test.ts`, `forgetti-skip.test.ts`, `test/__snapshots__/`.
- `test/next/**` moved under `test/` with imports fixed; the 400-byte runtime size test still runs against the moved runtime file.
- A test that imports from the package entry (`src/index.ts`) to pin the public export list.
- Plugin tests: at least one test (or an example build) per plugin that runs `transform` on a component and checks the output imports `forgetti/runtime`. Packages had no tests before, so the example builds may stand in; a question, not blocking.
- Examples: `pnpm --filter react-demo build` and `pnpm --filter preact-demo build` succeed, and "render" is shown somehow (dev run, or a happy-dom smoke test).

## Examples

- `examples/react`: React 19 (`react`, `react-dom`, `@types/*` 19), `@vitejs/plugin-react` compatible with the Vite version, `fastRefresh` option removed if no longer supported; still uses `vite-plugin-forgetti`.
- `examples/preact`: Preact 11 and a `@preact/preset-vite` that supports it.
- Example `version` fields untouched by hand (changesets ignores them).

## Release

- One changeset with `'forgetti': minor`, `'vite-plugin-forgetti': minor`, `'rollup-plugin-forgetti': minor` (the `fixed` group would bump them together anyway). It says what breaks: Babel plugin export gone, new `compile()` API, new runtime exports, `babel` plugin option gone, React 19 / Preact 11 targets, and how to migrate.
- `pnpm-lock.yaml` updated and consistent (`pnpm install --frozen-lockfile` passes).

## Checks

- `oxlint.config.ts`: the `src/core/**` / `src/index.ts` exemption block removed, and lint passes without new per-line disables added to dodge it.
- Full check: `pnpm build && pnpm lint && pnpm format:check && pnpm typecheck && pnpm test`, then `pnpm --filter compare gate` (needs the loader fix above).
- Soundness gate still at 0 differences after the move (pure moves should not change it).

## Out of scope

- No planner, eligibility or emit logic changes; a move must not hide behavior edits. Diffs inside moved files should be import-path changes only.
- No edits to `GOAL.md`, other briefs, contracts, `benchmarks/corpus/**`, especially nothing opened in `heldout3`.
- No Babel plugin entry point (non-goal J8).
- No `react/compiler-runtime` import.
