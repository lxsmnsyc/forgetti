# Outcome: drop-babel

## Built

- `packages/forgetti/test/parse/scope.test.ts` uses `eslint-scope` as its oracle for reference resolution. It is an independent implementation, so the compiler is still checked against a second scope analyzer. All 40 cases are kept, and the 16 oracle cases (15 corpus files and the stress module) compare the same read-reference tables as before.
- The oracle parses with oxc-parser (`range: true`) and runs `eslint-scope` `analyze` with the visitor keys of `eslint-visitor-keys`. `eslint-scope` makes no references for JSX tags, so the test walks the tree a second time and resolves each opening-tag name against the scope manager. Intrinsic tags (a lowercase first letter), `this` and closing tags are not references, as in the old Babel oracle.
- `packages/forgetti/package.json`: `@babel/core` and `@types/babel__core` removed. `eslint-scope`, `eslint-visitor-keys` and `@types/estree` added as devDependencies.
- `examples/preact`: `@babel/core` and `@preact/preset-vite` removed. `vite.config.js` sets `oxc.jsx` to the automatic runtime with `importSource: 'preact'` and keeps `vite-plugin-forgetti`. Vite 8 transforms JSX with Oxc, so no `esbuild` option is needed.
- The Preact example lost Prefresh (component hot reload) and the `preact/compat` aliasing that the preset adds. The example imports only `preact` and `preact/hooks`, so nothing else changes. A change to a component now reloads the page.
- `grep -rn "@babel" packages examples --include=package.json` finds nothing.

## Proof

Not a fix node.

## Deviations

- `pnpm-lock.yaml` still has `@babel/core` entries. They come from `benchmarks/compare`, which runs React Compiler 1.0 as a black box (`babel-plugin-react-compiler`) and installs the 0.8 `forgetti` tarball. That package is outside this node and outside the acceptance grep (`packages`, `examples`). The orchestrator must decide whether the maintainer's "no Babel anywhere" covers it. React Compiler is distributed only as a Babel plugin, so removing Babel there removes the comparison.
- No file outside the owned paths changed.

## Stubs left

- None.

## Gotchas

- `eslint-scope` rejects `ecmaVersion: 'latest'` for module code (`ImportDeclaration should appear when the mode is ES6`). The test passes `2025`.
- `eslint-scope` reports `arguments` as a variable with no identifiers. The test treats it as a global, as the compiler does.
- The repo lint rule `no-unsafe-type-assertion` rejects casts of oxc nodes, so the test narrows with type guards and `Reflect.get`.

## Proposed learnings

- Use `eslint-scope` as the independent scope oracle, with a separate walk for JSX | it replaces Babel without adding a Babel package | packages/forgetti/test/parse | yes (`scope.test.ts`)

## Verification

- Acceptance grep on the base found two hits (`packages/forgetti/package.json`, `examples/preact/package.json`). It finds none on the branch.
- `pnpm --filter forgetti test test/parse/scope`: 40 passed.
- `pnpm --filter preact-demo build`: pass. The bundle holds compiled caches (`Object.is`). A happy-dom scratch script (deleted) loaded the built bundle and rendered the app markup (`Todo List`, the form and an empty list).
- `pnpm build`, `pnpm typecheck`, `pnpm format:check`: pass.
- `pnpm lint` (`rtk proxy`): exit 0, warnings only, none in changed files.
- `pnpm test`: `forgetti` 30 files, 576 tests; `rollup-plugin-forgetti` 4; `vite-plugin-forgetti` 4. All pass.

## Size

- Estimated S, actual S.
- Risk estimated low, measured low. Only a test and example configuration changed. No shipped code changed.
