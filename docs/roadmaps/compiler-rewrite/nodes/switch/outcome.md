# Outcome: switch

## Built

The new compiler is the `forgetti` package. The 0.8 Babel compiler, its runtime and its tests are deleted. No acceptance criterion held before this node, so all of the work was done here.

### Path map

Every former path moved with `git mv`, so `git log --follow` works.

| Former path | Path now |
| --- | --- |
| `packages/forgetti/src/next/index.ts` | `packages/forgetti/src/index.ts` (the package entry, `compile()`) |
| `packages/forgetti/src/next/<dir>/<file>.ts` | `packages/forgetti/src/<dir>/<file>.ts` (`eligibility/`, `emit/`, `ownership/`, `parse/`, `plan/`) |
| `packages/forgetti/src/next/ir.ts` | `packages/forgetti/src/ir.ts` |
| `packages/forgetti/src/next/plan/index.ts` (planner pass list) | `packages/forgetti/src/plan/index.ts` |
| `packages/forgetti/runtime/next.ts` | `packages/forgetti/runtime/index.ts` (the `forgetti/runtime` entry) |
| `packages/forgetti/test/next/<path>` | `packages/forgetti/test/<path>` (for example `test/next/emit/harness.ts` is `test/emit/harness.ts`, `test/next/runtime.test.ts` is `test/runtime.test.ts`) |
| `packages/forgetti/test/next/CLAUDE.md` | `packages/forgetti/test/CLAUDE.md` |
| `packages/forgetti/src/core/**`, 0.8 `src/index.ts`, 0.8 `runtime/index.ts` | deleted |
| `packages/forgetti/test/{expressions,forgetti-skip,hooks,statements}.test.ts` and `test/__snapshots__/` | deleted |

Imports inside `src/` did not change, because the whole tree moved up one level. Test imports lost one `../` and the `/next` segment, for example `'../../../src/next/ir'` became `'../../src/ir'`.

### Public API

- `forgetti`: `compile(code, { preset, filename, sourceMap? })` returning `{ code, map, diagnostics, units }`, `PRESETS`, and the types `CompileOptions`, `CompileResult`, `Preset`, `ImportDefinition`, `RawRegExp`, `HookType`, `BailoutReason`, `Diagnostic`. No default export.
- `forgetti/runtime`: `useCache`, `branch`, `keep`, `EMPTY`. The `development` export condition and the `dist/development` build are gone, since the runtime reads no `import.meta.env.DEV`.
- `vite-plugin-forgetti` and `rollup-plugin-forgetti`: options are `{ preset, filter? }`. They strip the query from the module id, filter on the result, and call `compile()` with it as `filename` and `sourceMap: true`. So `/src/App.tsx?v=1` is compiled. A module with no plan (`map === null`) is returned untouched. The `babel` option is removed. Diagnostics are not reported.

### Other changes

- `packages/forgetti/src/emit/index.ts`: imports `{ MagicString }` by name. The default import broke the CJS build (`magic_string.default is not a constructor`), because magic-string 1.x is ESM only and tsdown's `__toESM` sets `default` to the whole module.
- `packages/forgetti/package.json`: `@babel/traverse` and `@babel/types` dependencies, the `@babel/core` peer and `@types/babel__traverse` removed. `engines.node` is `>=20` (oxc-parser does not run on 10). `babel` keyword removed.
- Plugin `package.json` files: `@babel/core` and `@types/babel__core` removed. Peer `forgetti` is `^0.9.0`. Vite peer is `^5 || ^6 || ^7 || ^8` (dev `^8.3.8`). Rollup peer stays `^3`, the only version tested. `engines.node` is `>=20`. Each plugin has a `test` script, a `vitest` devDependency and `test/index.test.ts` (default include, an id with a query, an id outside the include, a module with nothing to cache). Their tsconfig includes `test`. The tests import `forgetti` from `packages/forgetti/dist`, so they need `pnpm build` first.
- `packages/forgetti/test/package/exports.test.ts`: checks that `src/index.ts` exports exactly `compile` and `PRESETS`, then builds the CJS output with the package's `tsdown.config.ts` into `test/package/.out/` (gitignored), `require`s it and compiles a component. It fails with `magic_string.default is not a constructor` when `src/emit/index.ts` goes back to the default import (checked).
- Examples: React `19.3.1` with `@vitejs/plugin-react` `^6.3.1`, Preact `11.2.0` with `@preact/preset-vite` `^2.10.6`, Vite `^8.3.8`, TypeScript `^7.0.2`, `"type": "module"`. The React config drops the removed `fastRefresh` option. The Preact example has `@babel/core` as a devDependency, because `@preact/preset-vite` needs it as a peer. The examples are private.
- `oxlint.config.ts`: both overrides are gone (the 0.8 exemption for `src/core/**` and `src/index.ts`, and `prefer-default-export` off for `src/next/**`). Four files with one export each carry a file-level `oxlint-disable import/prefer-default-export` with the reason: `src/eligibility/index.ts`, `src/ownership/index.ts`, `src/plan/branches.ts`, `src/plan/loops.ts`.
- `test/parse/units.test.ts`: the 0.8 plugin was its oracle. It now checks fixed unit names on the edge cases and a snapshot (`test/parse/__snapshots__/units.test.ts.snap`) on the base corpus. The 0.8 comparison passed on `batch/compiler-rewrite` (583ab53) and the parse code is unchanged, so the expectations are 0.8's units.
- Comments in `src/parse/units.ts`, `src/parse/presets.ts` and `src/index.ts` no longer refer to 0.8.
- `example.js` calls `compile()`. `input.js` is a `Greeting` component with state, and `output.js` is its compiled form (`pnpm --filter forgetti optimize`, then `oxfmt`), with a `useCache(useRef, 4)` root.
- `.changeset/new-compiler.md`: `minor` for `forgetti`, `rollup-plugin-forgetti` and `vite-plugin-forgetti`, as the maintainer approved on 2026-12-17. It lists the new compiler, the runtime change, the removed `babel` option, that tools built on the 0.8 Babel plugin export (such as `forgetti-loader`) stop working, Node.js 20 or later, and Vite 3 and 4 dropped.

## Proof

Not a fix node.

## Deviations

- `benchmarks/compare/src/loader.ts` lines 10 and 11 (owned by `harness-timeout`): `NEXT_ENTRY` is `packages/forgetti/src/index.ts` and `NEXT_RUNTIME` is `packages/forgetti/runtime/index.ts`. The harness breaks without them. If `harness-timeout` also edits those two lines, keep these paths.
- `packages/forgetti/README.md` is not an owned path and still documents the 0.8 Babel plugin. The `docs` node must rewrite it.
- `@babel/core` stays a devDependency of `forgetti`, for `test/parse/scope.test.ts`, which uses Babel's scope as the oracle for reference resolution. It is not a runtime or peer dependency. If "gone from every published package" must cover devDependencies, that test needs another oracle.
- `@preact/preset-vite` 2.10.6 declares `@babel/core` `7.x` as a peer, so the Preact example depends on `@babel/core`. It is private and not published.
- `pnpm peers check` reports an unmet peer `forgetti ^0.9.0` for the plugins in the examples, because the workspace is still at 0.8.5. The changeset release brings it to 0.9.0. A plugin peer range of `^0.8` would have made changesets force a major bump on the plugins.

## Stubs left

- None.

## Gotchas

- Lint resolves `forgetti` types from `packages/forgetti/dist`. Run `pnpm build` before `pnpm lint` in a fresh worktree.
- `oxfmt --check` covers `packages/forgetti/output.js`. Run `pnpm exec oxfmt packages/forgetti/output.js` after `pnpm optimize`.
- The emitted runtime import is `forgetti/runtime`. Tests that run emitted code replace it with `test/emit/harness.ts`'s `RUNTIME`, which is now `runtime/index.ts`. `test/emit/t2.test.ts` matches `runtime/index.ts` to measure size with the published specifier.
- A new single-export module under `src/` trips `import/prefer-default-export`. Add the same file-level disable, or a second export.

## Proposed learnings

- Import ESM-only packages by named export in code that also builds to CJS | tsdown's `__toESM` gives the whole module as `default`, so a default import of magic-string fails only in the CJS build | packages/forgetti/src | yes (`test/package/exports.test.ts`)

## Verification

- `pnpm build`: pass.
- `pnpm typecheck`: pass.
- `pnpm lint` (`rtk proxy`, exit 0): pass, warnings only.
- `pnpm format:check`: pass.
- `pnpm test`: `forgetti` 25 files, 576 tests; `rollup-plugin-forgetti` 4 tests; `vite-plugin-forgetti` 4 tests. All pass.
- `pnpm --filter compare test` (loader change): 45 passed, 6 skipped.
- `pnpm --filter react-demo build` and `pnpm --filter preact-demo build`: pass. Each bundle holds compiled caches (`Object.is` checks from `compile()`).
- Render check: each built bundle was loaded in happy-dom (a scratch script, deleted). Both render the app, add two items through the form and toggle the first. The list shows `first` complete and `second` pending on React and Preact.
- CJS smoke test: `require('./dist/index.cjs').compile(...)` returns cached output and a map.

## Size

- Estimated L, actual L.
- Risk estimated high, measured medium. The compiler code only moved. The new parts are the plugin bodies, package metadata and the examples, and the CJS magic-string bug was found by the example build.
