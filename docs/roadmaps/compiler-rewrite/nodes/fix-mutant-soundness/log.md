# Log: fix-mutant-soundness

## Setup

- `git branch -m fix/mutant-soundness`, `git reset --hard batch/compiler-rewrite` (head `7518ad1`).

## Proof on the batch head

Test file: `packages/forgetti/test/next/emit/mutant-soundness.test.ts`. Each runtime test renders the same source uncompiled and compiled with React, three steps with the same props, and moves `globalThis.__mutG` before each step (the mutation check's clock). `runSteps` in `test/next/emit/harness.ts` got an optional `beforeStep` callback for that.

Command: `pnpm --filter forgetti exec vitest run test/next/emit/mutant-soundness.test.ts`, with `packages/forgetti/src` reset to the batch head (`git checkout -- packages/forgetti/src`, fix kept as a patch in `scratch/`).

Base result: 6 of 17 fail.

- A, `renders a write into a map result as plain does`: plain `1, 1, 1`, next `1, 2, 3`. The keep block hands back the previous `ids.map(...)` array and `r.k` grows on it.
- A, `renders a map result passed to an unknown call as plain does`: same, through `touch(r)`.
- C, `renders a module method read inside map as plain does`: plain `0, 1, 2`, next `0, 0, 0`. `App` caches `<Footer>`, whose `.map` row calls `o.read()` on a module object.
- D, `own member write`: plain `1, 2, 3`, next `1, 1, 1`. `P` caches `<X>`, and `X` caches `<i>{X.n}</i>` on `X`.
- D, `an impure forwardRef grandchild`: plain `0, 1, 2`, next `0, 0, 0`. `X` renders a `forwardRef` child that reads the global; the purity walk did not follow `forwardRef(...)`.
- D, `does not cache the element of a child that calls a function from its props` (compile output): `P` caches `<X read={read}>` where `read` is a `useCallback` over the global.

Passing on base already (kept as guards): A with `r.push(...)` (a mutator call was already refused), D with a global, a free global, `Date.now()`, `new Date()`, `ref.current`, an impure plain grandchild; pure child, memo child and event-handler child still cached.

Mutants on base: `pnpm --filter compare mutate --case list_filters --operator map-method` (C: `Footer:93` fails both targets) and `--case cart_summary --case modal_effects --operator result-mutate` (A: both fail, both targets). The A shape needs a map callback that returns an object; a primitive row has no iteration cache and no keep block.

## Causes

- A: `loops.ts` `createMapSite` attached a keep block to any `.map` call. Fix: `isResultChanged` in `baseline.ts`. The map site is skipped when a use of the result is not a read, a non-mutating method call, a return, or a `push` into a local list that is only read or rendered.
- C: `readsChangingState` followed module functions but not module objects. Fix: a method call on a module variable whose initializer is not an array or string literal (`hasOwnMethods`) makes the function impure.
- D:
  - `readsChangingState` skipped any binding declared inside the function's range, which drops a function declaration's own name. Fix: skip only non-module bindings.
  - Member writes were not seen. Fix: `isChangingBinding`, the one identity rule: a module binding changes when code assigns it or a function body writes one of its members (`x.a = v`, `x.a++`, `delete x.a`, `x.a.push(v)`). Top-level member writes keep it stable. `isStableOuter` and `readsChangingState` both use it.
  - The walk did not follow `forwardRef(fn)`. Fix: `findFunctionNode` returns the `forwardRef` call; `memo` is not followed (exempt).
  - The unit's own function name sat inside `unitRange`, so `X` inside `X` was a plain local. Fix: `isUnitLocal` (module bindings are never unit locals), used in `isPlainInput` and four places in `groups.ts`.
  - A render that calls a function from its props (`fn()` on a parameter, `props.fn()`) in render, not in a deferred closure, is impure for a binding used as a JSX tag (`callsPropFunction`, `isTagBinding`).

## Branch

- `mutant-soundness.test.ts`: 17 of 17 pass.
- `loops.test.ts` `plans a map inside a loop body` failed on the first version (`out.push(kids)` counted as a pass to a call). Added `isStoredInList`.
- Gate before and after: `gate-base.txt`, `gate-branch.txt` in this folder (`pnpm --filter compare gate --set base --set tuning --set heldout --set heldout2`, stderr dropped). Work is the same on every file, both targets. Gzip: total 57875 to 57790; `heldout/cart_summary` 2006 to 1913 (`lines` reaches `onCheckout(lines)`, so its `.map` lost the keep block and its row cache), `tuning/callback_globals` 569 to 577 (`<Call fn={fn} />` is no longer cached: `Call` calls its `fn` prop). Both gates exit 1 on the same per-file lines against React Compiler as before.
- `pnpm --filter compare mutate` (`mutate-branch.txt`): 2320 mutants, 0 failing, 53 allowed behind memo, 19 allowed as props mutation, 1 hung (`toaster_store` `alias-prop-call/call#14`, plain never ends, as before). Exit 0, 111 s.
- `pnpm --filter compare test`: `test/mutate-memo.test.ts` now fails (2 tests). It asserts that next fails on the review's counter-example (a `forwardRef` hazard under a cached `<Mid {...cfg} />`). That was cause D; next is sound on it now. The file is outside this node's paths.
- Orchestrator allowed the change. Tried forgetti 0.8 as the stale compiler: 0 failing on `HazardA`, so it cannot serve. Added the `compileStale` stub instead. The first run with the stub showed next failing 6 on `HazardA`: Vite served the stub's module, since both runs write `next` output to the same path. Each `runSite` now gets its own loader. `pnpm --filter compare test`: 42 passed, 6 skipped.
- Lint: one error on the first run (`no-unnecessary-condition` on `args[0]`), fixed with a length check.

## Review round

- Fresh review (`review.md` in the batch worktree): 7 more shapes of C and D, all unsound on base too, plus two follow-ups.
- Tests first, on `2cc4930`: 8 new tests in `mutant-soundness.test.ts` (class static method, method set on a function, class component child and grandchild, member tag grandchild, HOC grandchild, `Object.assign(X, ...)`, and a guard that a pure class child stays cached). 7 of 25 fail, the guard passes.
- Fixes in `baseline.ts`: `findFunctionNode` returns classes; `isStableOuter` drops the class shortcut and refuses a binding with own methods that some code calls a method on; `hasOwnMethods` covers classes and functions with members set on them; `readsChangingState` refuses a same-module tag it cannot resolve unless it is an imported call's result; `isMemberWriteTarget` sees `Object.assign` and the like.
- First try refused any unresolved tag except `memo`. Changed to trust every imported call's result, so `createContext()` providers and styled components keep caching.
- After: 25 of 25 pass. Gate: work unchanged on every file; gzip total 57772; new change `tuning/throw_boundary_swap` 619 to 601 (class `Swap` writes a global in its constructor). Mutate: 0 failing, exit 0, 97 s. `pnpm --filter forgetti test`: 571 pass. Compare test 42 pass. Lint 0 errors, format and typecheck pass.
