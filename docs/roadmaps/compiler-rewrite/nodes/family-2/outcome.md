# Outcome: family-2

User ruling applied (2026-11-24): a component that changes a value returned by a hook call is out of contract (Rules of React), the same as props mutation. The mutation check now flags such mutants and reports them as "allowed (hook result mutation)". The one mutant that failed before, `heldout2/toaster_store` `callback-mutate/map#0`, is allowed under that flag. See "Hook result mutation".

## Built

- `packages/forgetti/src/next/plan/defaults.ts`, `findKeptDefaults(ctx, fn)`: rule D. A plain parameter name with a constant literal default (`x = {}`, `{ x = [] }` in a destructuring parameter) is kept when:
  - the default is an object or array literal of primitive constants and nested such literals (`isConstantLiteral`), so it reads no name;
  - no other part of the parameter list reads the name;
  - `isChangingBinding(ctx, x, ..., { shallow, fresh: true })` is false. That is the one identity and escape rule of family-1 and fix-mutant-soundness: no assignment, no member write anywhere (render or closure), no alias, return, store into a literal, non-reading method call, or unknown call argument. Same-module callees are followed through their parameter.
  - `fresh` (review F2, F3): the default is new on every render in plain code, so it gets no import trust. Passing it to any import or imported hook (`useRef(box)`, `useState(box)`) is an escape, unless the callee is a known pure global. Using it as a `ref` attribute value is an escape, since React writes `current`.
- `packages/forgetti/src/next/plan/groups.ts`, `GroupPlanner.planDefault`: a block with no inputs whose one output is the default literal. `runGroups` adds one per kept default before the body's candidates.
- `packages/forgetti/src/next/emit/index.ts`, `findDefaultName` and `createDefaultCode`: the default in the parameter list becomes `void 0` (the function's `length` and parameter scope stay as written), and the root header gets `if (x === void 0) { if ($[k] === EMPTY) { $[k] = {}; } x = $[k]; }`. Later blocks read `x` as before.
- `packages/forgetti/src/next/plan/baseline.ts`, shallow literals in the escape check:
  - `isShallowLiteral`: an object or array literal whose entries are all primitive constants (`{}`, `{ a: 1, b: Infinity }`).
  - `isShallowBinding`: a `const` that holds a shallow literal and whose members no code writes, top level included.
  - `isChangingBinding` takes an `EscapeMode` (`{ shallow, fresh }`, default `{ shallow: isShallowBinding, fresh: false }`) and passes it through `isEscapingUse` and `isEscapingArgument` to callee parameters. With `shallow`, a member chain (`x.a`, `x[k].b`) that `isMemberRead` knows is only read, and a spread into an object, array or call (`{ ...x }`, `[...x]`, `f(...x)`), are not escapes. They copy primitives, or a prototype member that uncompiled code shares too.
  - `isMemberRead` (review F1): a positive list. The chain's position must be a read: the right side of an assignment or default, a declarator's `init`, the `right` of a `for-in`/`for-of`, a property value of an object literal, a spread into a literal or call, an operand, a condition, a call argument, a return, and the like. Any other position escapes, including destructuring targets (`({ n: S.n } = v)`, `[S.n] = v`) and loop heads (`for (box.n of xs)`, `for (box.k in o)`).
  - `isRefValue` (review F2): with `shallow` or `fresh`, a value given as a `ref` attribute escapes.
  - `passesReceiver` (review F4, pre-existing, and round 2 R2-F1): an array callback method (`forEach`, `map`, `filter`, `find`, `reduce` and the like, `CALLBACK_METHODS`) can hand its receiver to the callback as the third argument (`L.forEach((v, i, a) => a.push(1))`). The receiver escapes when the callback takes a third or rest parameter. `findCallback` resolves a function literal, a module function or a local `const` function. Any other callback counts as taking the receiver: an import, a member (`helpers.third`), a call result (`third.bind(null)`), a parameter. A known pure global (`xs.map(String)`) does not. This holds for every binding, module consts included.
  - `hasCallbackArgument` (round 2 R2-F2): with `fresh`, a known pure global that also gets a function, such as `JSON.stringify(box, replacer)`, is an escape: the replacer receives the value. Primitive arguments (`JSON.stringify(box, null, 2)`) do not count.
- `packages/forgetti/test/next/emit/default-params.test.ts`: 25 tests (20 runtime tests against plain on React, 5 compile-output tests). The 4 round 2 tests (member, `.bind` and imported callbacks, a `JSON.stringify` replacer) were written first and all 4 fail on `4a9130e`. The 8 review tests were written first. On `effbbfa` 6 of them fail (F1 destructuring target, F1 array target, F1 `for-of` head, F2 host `ref`, F3 imported writer, F4 `forEach` third argument). F1 `for-in` in an effect and F3 `useRef` passed on `effbbfa` as well, for a reason not traced. They stay as guards.
- `benchmarks/compare/mutate/operators/kept-default.ts` (`kept-default`, listed in `operators/index.ts`), on a new default in every component with a probe:
  - `helper`: a destructured prop default `__mutOpt = {}` changed in render by a same-module function.
  - `unknown`: the same default passed to `globalThis.__mutTouch`, a global set at load that changes it.
  - `handler`: the same default changed in a ref callback on the probe's host element.
  - `hook-helper`, `hook-unknown`: a new hook with a whole-parameter default `__mutValue = {}`, changed by a same-module function or the unknown global, called with no argument.
  - `hook-return`: the new hook returns its default and the component changes it. Since the hook-result ruling it is flagged as hook result mutation, so it no longer tests rule D. `hook-helper` and `hook-unknown` still cover the in-hook cases.
  - `host-ref` (review F2): the prop default is the `ref` of the probe's host element, and the probe shows whether `current` is set.
  - `hook-pattern`, `hook-for-of` (review F1): a new hook changes its default through a destructuring target or a `for-of` head.
  - `const-pattern` (review F1): a module object of primitives is changed through a destructuring target in render, and a new child with no props renders it. The value is the step clock, so a render that `memo` skipped earlier cannot shift later values.
  - Run on `effbbfa` with the new operator file (`mutate-review-before.txt`): `const-pattern` 137 failing, `hook-pattern` 138, `hook-for-of` 138, `host-ref` 91. On the branch: 0.
- `docs/roadmaps/compiler-rewrite/contracts/phase-ir.family-2.change-request.md`: the default block's placement, outside any statement.
- Node folder: `gate-base.txt`, `gate-branch.txt`, `mutate-branch.txt`, `mutate-unsound-d.txt`, `mutate-review-before.txt`, `log.md`.

## Proof

Prediction (census, in `log.md` before building): 25 React units and 25 Preact units, all in `heldout2/toaster_store` (74 to 49). Stop line 13 React units.

Gate on the dev sets (`--set base --set tuning --set heldout --set heldout2`), batch head `7b7cc76` against the branch:

| | base | branch | closed |
| --- | --- | --- | --- |
| React work, all dev sets | 531 | 506 | 25 |
| Preact work, all dev sets | 509 | 484 | 25 |
| `heldout2/toaster_store`, React | 74 | 49 | 25 |
| `heldout2/toaster_store`, Preact | 74 | 49 | 25 |
| `heldout2` React total (React Compiler 186) | 157 | 132 | 25 |

- Closed: 25 of 25 predicted on React and on Preact (100%). P21 verdict: kept.
- Rule D alone, with the escape check as it was, closes 0 units. The census measured its variant at `8af5311`, before family-1. On the batch head the variant itself (`toastOptions = NO_OPTIONS`) compiles to the same code as the real file, with no cache in `useStore`. Two escapes stop it:
  - `mergeToasts` spreads its parameter and stores member reads of it in new objects, so `toastOptions` escapes.
  - `mergeToasts` stores `defaultTimeouts[t.type]` in a new object, so the module object `defaultTimeouts` counts as changing (family-1 review F2), `mergeToasts` reads changing state, and the block that calls it is refused. With `defaultTimeouts[t.type]` replaced by `4000` in a scratch copy of the variant, the block comes back.
  - The shallow precision removes both escapes. The 25 units need D and the precision together. The split was found by compiling the variant and the scratch copy, not by a separate gate run.
- No other file changed in work on either target. Soundness: 0 differences, React and Preact.
- `heldout2/pricing_plans` `style = {}` is not kept: its use there does not pass the escape check. Its work and size did not change.
- Files above React Compiler on React: 2 before, 2 after. `toaster_store` 49 > 45 (the 4 `pause/pause` units, see Follow-ups) and `tuning/callback_globals` 8 > 3 (outside this family).
- Gzip total 59453 to 59526 (0.762 to 0.763 of React Compiler). Only `toaster_store` changed, 2991 to 3064 (0.819 to 0.839). Worst file `heldout/tree_view` 1.105, unchanged. No file above 1.15.
- Tests catch unsound versions (each run, then reverted):
  - Read-only check off in `findKeptDefaults`: 3 of the first 13 tests fail (same-module helper, unknown call, hook default changed by the caller). `pnpm --filter compare mutate --operator kept-default --operator default-param` with the current runner fails 897 mutants, saved as `mutate-unsound-d.txt`. The variants of the first round fail 530 (`helper` 124, `unknown` 124, `hook-helper` 141, `hook-unknown` 141). The review variants fail 367 (`hook-pattern` 138, `hook-for-of` 138, `host-ref` 91). `hook-return` (141) is now reported as allowed hook result mutation, so the earlier figure of 671 counted it and no longer holds. `const-pattern` does not depend on rule D and does not fail here.
  - Member writes ignored in `isShallowBinding`: the test `renders a module object whose member is set to an object at load as plain does` fails (plain `1,2,3`, next `1,1,1`).
  - `kept-default/handler` and `default-param/added` do not fail with the check off: the component writes a prop, so eligibility refuses it (`mutates-props`) before rule D runs.

## Hook result mutation

- Flag, built after the ruling:
  - `benchmarks/compare/mutate/ast.ts`, `getHookRoots(info)`: the names a component binds from hook calls (`const { toasts } = useToaster()`, destructured or not), plus locals read from them through member reads, `find`, `findLast` or `at` (`values`), and locals that hold a list of their elements through `filter`, `slice`, `sort`, `reverse`, `toSorted` or `toReversed` (`arrays`). `isHookValue` and `isHookArray` test an expression against them. A `map` result, a spread copy or any other new value is the component's own.
  - `callback-mutate` sets `hookMutation` when the list holds a hook result's elements. `result-mutate/find` sets it when the found element comes from such a list. `filter` and `map` results are new arrays and are never flagged. Props mutation wins when both apply.
  - `kept-default/hook-return` is flagged: the component changes the hook's returned default.
  - `types.ts` (`MutantSpec.hookMutation`, `Mutant.hookMutation`), `generate.ts`, `run.ts` (allowance `hook`) and `report.ts` (a `hook` column and its own section). A load failure still fails.
  - Test: `benchmarks/compare/test/mutate.test.ts`, `flags mutants that write to values reached through a hook result`. Writes to `toasts.map((t) => ({ ...t }))` copies and to elements found in them stay unflagged.
- History of the case, kept for the record:
- Failing mutant before the ruling: `heldout2/toaster_store` `callback-mutate/map#0` (`Toaster:215`). The mutant writes a mark into each `t` inside `toasts.map((t) => ...)` in `Toaster` and renders it. `toasts` comes from `useToaster`, which takes it from `useStore`. On the branch `useStore` caches `{ ...state, toasts: mergeToasts(...) }`, so the same toast objects come back on `same/same` and the mark grows. Plain `1`, next `2`. React steps: `same/same`, `same_seed`, `bottom`, `gutter`, `reverse`, `class_name`, `pause/same`. Preact adds `store/add`.
- React Compiler 1.0 fails the same mutant (`pnpm --filter compare mutate --set heldout2 --case toaster_store --operator callback-mutate --compiler react-compiler`: 1 failing, 8 steps).
- The hazard does not depend on rule D or on `shallow`. This shape fails on the branch, where neither applies (scratch test, not committed). Plain renders `a1, a1, b1`, next `a1, a2, b3`:

  ```jsx
  function useBox(list) { return { first: list[0], all: list.slice() }; }
  export function P({ list, text }) {
    const box = useBox(list);
    box.all.n = (box.all.n || 0) + 1;
    return <b>{text}{box.all.n}</b>;
  }
  ```

- Before this node no step reached it on the corpus, because `useStore` had no cache.
- The user ruled the first option of two: a caller changing a hook's result is out of contract. The other option, refusing to cache any hook's returned value, was not taken.

## Deviations

- The brief asks for rule D with "the same read-only check as call results". That check alone closes 0 units (see Proof). The node adds one general precision to the shared escape check (`shallow`) instead of narrowing D. It also applies to module bindings, not only to defaults.
- `isChangingBinding` trusts imports, as it does for module bindings: a kept default passed to an imported function that changes it would go stale. The strict call-result check (`isResultReadOnly`) refuses every call argument, so it would refuse `mergeToasts` too.
- Function defaults (`fn = () => {}`) and defaults that read a name (`x = { n: BASE }`) are not kept. Moving them from the parameter scope to the body could change what their names resolve to. This scope was fixed before building.
- Defaults inside a destructuring default (`{ a: { b = {} } = {} }`) are kept only for the inner plain name. A pattern default stays in the parameter list.
- After the user ruling, the node changed files outside `mutate/operators/**`, as the ruling allowed: `benchmarks/compare/mutate/ast.ts`, `types.ts`, `generate.ts`, `run.ts`, `report.ts`, and `benchmarks/compare/test/mutate.test.ts` (one new test).
- The IR types did not change. The default block's placement is written as a change request (`contracts/phase-ir.family-2.change-request.md`), not in `contracts/phase-ir.md`.

## Stubs left

- None.

## Follow-ups

- `toaster_store` `pause/pause`, 4 React units over React Compiler, not built. Measured by reading the branch output: `useStore` now caches `{ ...state, toasts: mergeToasts(state.toasts, toastOptions) }` on `[state, toastOptions]`. `START_PAUSE` makes a new `state` with only `pausedAt` changed, so the block misses, `mergeToasts` runs (`merge` 1) and makes new toast objects, so the three `memo` `ToastBar` children render again (`Child` 3). A rule that closes it needs both:
  - a block of its own for a call nested in a fresh literal (`mergeToasts(...)` inside the returned object), as rule B does for component props;
  - member inputs on a value that is never changed in render, such as a `useState` value (`state.toasts`), as today only `props` gets.
  Both look general. The second must hold the Rules of React that state is not changed in place. No source variant was run for it.

- Round 2 R2-F3 (pre-existing, not fixed): `isInFunction` treats a class instance field initializer (`class C { f = X.n++ }`) as load-time code, because a field is not a function node. Such a write runs at each `new C()`, so `isChangingBinding` misses it for a module binding.

## Gotchas

- A default block's output range is in the parameter list. `emit` finds it by its parent `AssignmentPattern`, before `findAnchor`, which would throw on it. A plan that puts any other block there breaks emit.
- `isMemberRead` is a list of reading positions. A new syntax form that reads a member, if it is not in the list, makes a shallow value escape. That costs caching, not soundness.
- `passesReceiver` applies to every binding, module bindings included, not only to shallow ones. An array callback the check cannot resolve makes the receiver escape.
- `shallow` follows the value along one query. A same-module callee parameter is checked as shallow only when the argument is. The `visited` set does not record the flag, which is safe because one root query never changes it.
- Prototype members: `x[k]` of a shallow `x` can return `Object.prototype` itself (`k === '__proto__'`). That object is shared with uncompiled code, and no block keys on it.

## Proposed learnings

- Recheck a census prediction against the current batch head before building | the rule D variant saved 25 units at `8af5311` and 0 after family-1's escape rule | benchmarks/compare/results | no
- A member read or spread of a literal of primitives hands out nothing that can change | the escape check refused `defaultTimeouts[t.type]` and `...toastOptions` | packages/forgetti/src/next/plan | yes (`default-params.test.ts`)

## Verification

- `pnpm install`, `pnpm build`: pass.
- `pnpm --filter forgetti test` (alone): 28 files, 620 tests pass.
- `pnpm --filter compare mutate`: 5634 mutants, 5268 live, 365 inert, 0 broken, 1 hung (plain, `toaster_store` `alias-prop-call#14`, as before), 0 failing, 120 allowed (memo), 16 allowed (props mutation), 1 allowed (hook result mutation: `toaster_store` `callback-mutate/map#0`). Exit 0, 662 s (the machine was also running other checks). Saved as `mutate-branch.txt`. 18 memo allowances are new in `toaster_store`, under the `memo` `ToastBar` that the branch now skips, and 6 are `kept-default/const-pattern` under `memo` bodies. `kept-default`: 1336 mutants, 0 failing.
- Review rounds 1 and 2: the gate after the fixes (`gate-branch.txt`) is the same as before them, so treating unresolved array callbacks as taking the receiver costs no work on module consts either: React 506, Preact 484, 25 of 25 closed on each, 0 differences, gzip 59526 (0.763), no file above 1.15.
- `pnpm --filter compare test`: 43 passed, 6 skipped.
- `pnpm --filter compare typecheck`: pass.
- `rtk proxy pnpm lint`: 0 errors, warnings as before.
- `pnpm format:check`, `pnpm typecheck`: pass.
- Gate before and after: see Proof. Both exit 1 on the per-file React lines (`callback_globals`, `toaster_store`).

## Size

- Estimated S, actual S to M. The escape-check precision was not in the brief.
