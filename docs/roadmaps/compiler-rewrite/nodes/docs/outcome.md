# Outcome: docs

## Built

No acceptance criterion held before this node: all six owned pages still described the 0.8 Babel plugin. All of the work was done here.

- `docs/optimizations.md` (`type: concept`, "How forgetti compiles a component"): what counts as a unit, `@forgetti skip`, the five phases (parse and scope, eligibility, ownership, cache plan, emit), each with compiled examples. It covers bailout diagnostics with their JSON, grouped slots, constants and `EMPTY`, branch caches, a returned ternary split into an `if`, positional list caches with `keep`, and what never gets a slot (hook calls including `use()`, statements with effects, `Date.now()`, `Math.random()`, `ref.current`). It also covers the slot shape, the runtime exports, a "Changes from 0.8" section and Limits.
- "Changes from 0.8" names: no outlined JSX (`runtime.memo`, `runtime.useMemo` gone from presets), no caching of `use()`, no caching of impure statements, hooks no longer rewritten, bailouts, the new runtime (`useCache`, `branch`, `keep`, `EMPTY`; no `development` condition), the hook filter `^use[A-Z0-9]`, no Babel plugin (`forgetti-loader` stops working, plugin `babel` option dropped), Node.js 20 or later.
- `docs/configuration.md` (`type: reference`): plugin options `{ preset, filter }` with defaults, `compile`, `CompileOptions`, `CompileResult`, `Diagnostic`, `BailoutReason` (every reason; `unsupported-syntax` marked reserved, since no phase reports it), `PRESETS` (React 19 and Preact 11 hook and HOC lists), `Preset` with a custom preset example, `HookType`, `ImportDefinition`, `RawRegExp`, `forgetti/runtime`.
- `README.md`, `packages/forgetti/README.md`: what forgetti is, install, a compiled example, Node.js 20, the Vite 5 to 8 and Rollup 3 plugins, direct `compile()` use, upgrading from 0.8, links. The airbnb style badge is removed. The CodeSandbox demo links became repo links to `examples/`.
- `packages/vite/README.md`, `packages/rollup/README.md`: install, usage (React and Preact for Vite), options table, supported versions, query stripping, the removed `babel` option, and that the plugins do not print diagnostics.
- Diagnostics are documented as returned by `compile()`. No page says the plugins print them.
- `packages/forgetti/test/docs/examples.test.ts`: reads the six pages. An HTML comment on the last non-blank line before a fence marks a block:
  - `<!-- forgetti: react -->` or `<!-- forgetti: preact -->`: an input, compiled with that preset and `example.<lang>` as filename.
  - `<!-- forgetti: output -->`: compared with the compiled `code` of the input before it, after `oxfmt` `format()` with `singleQuote` on both sides.
  - `<!-- forgetti: diagnostics -->`: a JSON block compared with `diagnostics`.
  - Any other `js`, `jsx`, `ts` or `tsx` block must parse with `oxc-parser`, and its value imports from `forgetti` must be real exports.
  - It also asserts more than 10 compiled inputs exist, so deleted markers fail the test.

## Proof

Not a fix node.

## Deviations

- None. Only owned paths and `nodes/docs/` changed.

## Stubs left

- None.

## Gotchas

- Any change to compiled output breaks `test/docs/examples.test.ts` when a docs example covers it. Update the doc block from the test's diff. Blank lines count, since the formatter keeps them.
- The test imports `oxfmt`, a root devDependency, through Node's parent `node_modules` lookup. `packages/forgetti/package.json` does not list it.
- In this package's tests, happy-dom replaces `URL`, and `readFileSync(new URL(...))` throws "The URL must be of scheme file". Use `node:path`.
- `oxfmt --check` formats the READMEs (tables are aligned), but `docs/**` is in its ignore list.
- Diagnostic offsets in `docs/optimizations.md` are exact. Changing the input text of the `Cart` or `Panel` example changes `start` and `end`.

## Proposed learnings

- Mark docs code blocks with a `<!-- forgetti: ... -->` comment so the docs test compiles them | the docs then cannot drift from the compiler output | docs/, packages/*/README.md | yes (`test/docs/examples.test.ts`)

## Verification

- `pnpm --filter forgetti test test/docs`: 45 tests pass. The first run failed on two real drifts (a missing blank line, a TS `const` without `declare`), which shows the comparison is exact.
- `check_prose.py` on the six pages and `log.md`: `prose: ok` (long-sentence warnings only). `--comments` on the test: ok.
- `docs_check.py docs --repo .`: no findings for `configuration.md` or `optimizations.md` (the roadmap pages under `docs/roadmaps/` have their own findings, not from this node).
- `surface.py --base batch/compiler-rewrite`: nothing outside the diff mentions what changed. `git grep` for `babel`, `0.8` and `src/next` outside roadmaps finds only intended mentions in the pages and unowned files (`package.json` versions, the Preact example's `@babel/core`, `vite:react-babel` plugin name).
- Full check, once: `pnpm build` pass, `pnpm typecheck` pass, `pnpm lint` exit 0 (warnings only, none in changed files), `pnpm format:check` pass, `pnpm test` pass (`forgetti` 26 files, 621 tests; rollup 4; vite 4).

## Size

- Estimated M, actual M.
- Risk estimated low, measured low. Docs and one test file. No shipped code changed.
