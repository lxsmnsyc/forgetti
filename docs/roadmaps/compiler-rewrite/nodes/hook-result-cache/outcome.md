# Outcome: hook-result-cache

Acceptance not met soundly. One of the three files improves; the other two cannot without skipping bare call statements. This branch lands only the log and this outcome. The code for the one improvement is on branch `feat/hook-result-cache-partial`, commit `feat: cache hook call results returned in a literal`.

## Built

- Nothing on this branch except `log.md` and this file.
- On `feat/hook-result-cache-partial`: `packages/forgetti/src/plan/hook-result.ts` (`isHookResultKept`), one call in `packages/forgetti/src/plan/groups.ts` (`GroupPlanner.isKeptInHook`), and `packages/forgetti/test/plan/groups/hook-result.test.ts` (6 tests). In a unit of kind `hook`, `const x = call(...)` stays cached when its only non-read uses are members of an object or array literal that the hook itself returns. React's rules forbid changing a hook's return value, and the returned object is already cached on its members.

## Proof

Work per file, `pnpm --filter compare gate --set base --set tuning`, React (Preact equal):

| file | base | React Compiler | plain | branch (partial) |
| --- | --- | --- | --- | --- |
| `base/hook` | 6 | 6 | 6 | 2 |
| `tuning/hook_nested` | 11 | 11 | 15 | 11 |
| `tuning/hook_object` | 5 | 5 | 5 | 5 |
| total, all sets | 187 | 255 (adjusted) | | 183 |

- Base: `03437a8`.
- Partial branch soundness: 0 differences on React and Preact. `pnpm --filter compare mutate`: exit 0, only the allowed "hook result mutation" difference in `heldout2/toaster_store` (same as before). 1 hung mutant, as before.
- No other file changed in work, gzip total 16166 to 16222 (ratio 0.699).
- The gate line "no file above React Compiler" fails on `tuning/callback_globals` (8 against 3) on base and on the branch. It is not caused by this node.

## Deviations

- Acceptance needs two of three files below React Compiler. Only `base/hook` can be.
- `tuning/hook_object` runs `bump('total')` and `tuning/hook_nested` runs `bump('label')` and `bump('double')` as bare call statements with constant arguments inside hooks. Every render runs the hook, so only skipping those statements lowers the count. forgetti 0.8 does that, which is why it shows 0 and 4. The planner keeps such statements in every other file (for example `bump('build')` in `alias_closure`), because a call with no inputs may have a visible effect and skipping it differs from uncompiled output. A rule that skips them for imported callees would rest on "imports are pure", and would also drop `console.log` and similar calls. Not done.

## Stubs left

- None.

## Gotchas

- `findCandidate` in `groups.ts` refuses any call result that is stored in an object literal, to avoid sharing a value that a receiver could change. That is why `useThing` ran both calls on every render.
- `tuning/hook_nested` is at its floor under the current rules: each render runs both hooks, and `Child` renders only on `one_other` and mount.

## Proposed learnings

- A hook may keep a call result that only its returned literal holds | React forbids changing hook results and the literal is already cached | packages/forgetti/src/plan | yes (`hook-result.test.ts` on the partial branch)
- Bare call statements are never cached | skipping them changes visible effects, and 0.8 did it | packages/forgetti/src/plan | yes (corpus counts)

## Verification

- `pnpm --filter forgetti test test/plan` on the partial branch: 9 files, 126 tests pass.
- `pnpm build`, gate and mutate as above on the partial branch.
- Full check (`typecheck`, `lint`, `format:check`, `test`) not run: the code is not landed here.

## Size

- Estimated M, actual S for the code, with the rest spent on finding that two files have a floor.
- Risk estimated medium, measured low for the partial change (0 differences, mutants allowed as before). A consumer that changes a returned member would see shared state, which React's rules exclude.
