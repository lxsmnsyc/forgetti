# Outcome: fix-mutant-soundness

## Built

- `packages/forgetti/src/next/plan/baseline.ts`:
  - `isChangingBinding(ctx, binding)`: the one identity rule for module bindings. A binding changes when code assigns it, or when a function body writes one of its members (`x.a = v`, `x.a++`, `delete x.a`, `x.a.push(v)`, or `x` as the first argument of `Object.assign`, `defineProperty`, `defineProperties`, `setPrototypeOf` on the global `Object`, through `isObjectWriteCall`). A member write at the top level of the module keeps it stable. `isStableOuter` and `readsChangingState` both call it.
  - `readsChangingState(ctx, fn, visited, isRender)`: the one render purity check. New:
    - it sees a function declaration's own name, and member writes (through `isChangingBinding`);
    - a method call on a module binding with methods this module made is impure (`hasOwnMethods`): a class (static methods), a function with members set on it (`o.read = () => g`), or a variable whose initializer is not an array or string literal;
    - it follows `forwardRef(fn)` and classes, `render` included (`findFunctionNode`); `memo` is not followed;
    - a same-module tag it cannot resolve to a function or class (`<UI.Item />` with `UI = { Item: Imp }`, a same-module HOC result) makes the render impure, unless the binding is the result of an imported call such as `memo(...)` or `createContext()` (`isImportCallResult`);
    - with `isRender` (the binding is used as a JSX tag, `isTagBinding`), a call in render of a function from props (`fn()` on a parameter, `props.fn()`) counts too (`callsPropFunction`); deferred closures such as event handlers are skipped.
  - `isStableOuter`: a class is no longer stable by kind; it goes through the same purity check as a function. A binding with own methods that some code calls a method on is not stable (`isMethodCalled`).
  - `getWrapperName`: the `memo`/`forwardRef` import check, split out of `isWrapperCall`.
  - `isUnitLocal`: a module binding is never a unit local, even when its declaration (a function declaration's name) sits inside the unit's range. Used by `isPlainInput` and four checks in `groups.ts`.
  - `isResultChanged(ctx, call)`: true when code after a `.map` call may change its array. Kept uses: reads, non-mutating method calls, a return, destructuring, and `list.push(r)` into a local list that is only filled, read or returned (`isStoredInList`).
- `packages/forgetti/src/next/plan/loops.ts`: `createMapSite` skips a `.map` whose result is changed after the call, so no keep block hands back the previous array.
- `packages/forgetti/test/next/emit/mutant-soundness.test.ts`: 25 tests (19 runtime tests against plain with React, 6 compile-output tests).
- `benchmarks/compare/test/mutate-memo.test.ts`: see Deviations.
- `packages/forgetti/test/next/emit/harness.ts`: `runSteps` takes an optional `beforeStep(index)`.
- Node folder: `gate-base.txt`, `gate-branch.txt`, `mutate-branch.txt`, `log.md`.

## Proof

- base: `7518ad1`, `pnpm --filter forgetti exec vitest run test/next/emit/mutant-soundness.test.ts` with base sources: 6 of 17 fail.
  - A: `renders a write into a map result as plain does` (plain `1,1,1`, next `1,2,3`), `... passed to an unknown call ...` (same).
  - C: `renders a module method read inside map as plain does` (plain `0,1,2`, next `0,0,0`).
  - D: `own member write` (plain `1,2,3`, next `1,1,1`), `an impure forwardRef grandchild` (plain `0,1,2`, next `0,0,0`), `does not cache the element of a child that calls a function from its props` (compile output).
  - Mutants on base: `pnpm --filter compare mutate --case list_filters --operator map-method` fails `Footer:93` (C); `--case cart_summary --case modal_effects --operator result-mutate` fails both sites (A).
- review round: the fresh review found 7 more shapes of C and D, all unsound on base too. Tests added first, on `2cc4930`: 7 of 25 fail.
  - C: a class static method (`S.read()`), a method set on a function (`o.read = () => g`). Plain `0,1,2`, next `0,0,0`.
  - D: a class component child and grandchild, a member tag grandchild (`<UI.Item />`), a same-module HOC grandchild (`hoc(Imp)`), all plain `0,1,2`, next `0,0,0`. `Object.assign(X, ...)` in render, plain `1,2,3`, next `1,1,1`.
- branch: same command, 25 of 25 pass. `pnpm --filter compare mutate`: 0 failing, exit 0.

Gate on the four development sets (`--set base --set tuning --set heldout --set heldout2`), before and after:

- Soundness: 0 differences, React and Preact, both runs.
- Work: React 633, Preact 611, before and after. No file changed in work on either target. `heldout2/discussions_table` stays at 64 (equal to plain), so the D holes there showed only in mutants.
- Gzip total: 57875 to 57772 (0.742 to 0.741 of React Compiler). Changed files:
  - `heldout/cart_summary` 2006 to 1913 (0.844 to 0.805). `lines = state.addedIds.map(...)` reaches `onCheckout(lines)`, an unknown call, so the map has no keep block or row cache. Work stays 19.
  - `tuning/callback_globals` 569 to 577 (0.663 to 0.672). `<Call fn={fn} />` is not cached, because `Call` calls its `fn` prop in render. `fn` is a fresh closure, so work stays 8.
  - `tuning/throw_boundary_swap` 619 to 601 (0.733 to 0.712). `<Swap inner={props} />` is not cached: the class `Swap` writes `globalThis.__reset` in its constructor. `props` is new each render, so work stays 3.
- Compiled share: unchanged (97/101 on held-out files against React Compiler's 91/103).
- The gate exits 1 on both runs, on the same per-file lines against React Compiler (`callback_globals`, `discussions_table`, `form_check`, `toast_stack`, `toaster_store`).

## Deviations

- The brief's cause A test shape (`map` result changed) needs a callback that returns an object: a primitive row has no iteration cache and no keep block. A mutating method call on the result (`r.push`) was already refused on base; its test is kept as a guard.
- The "calls a closure from props" rule applies to bindings used as JSX tags only, so plain helpers that call a callback argument keep their caching. A child that calls a stable prop function (`useCallback` over a changing global) still caches `fn()` on `fn` inside its own render; this node stops only the parent from caching the element. No mutant reaches that case.
- `benchmarks/compare/test/mutate-memo.test.ts` changed, outside the owned paths (allowed by the orchestrator). It proves that a `memo` stamp cannot hide a stale value outside a skipped `memo` body, so it needs a compiler that goes stale on its tree. next is sound there now (cause D), and forgetti 0.8 does not fail `HazardA` either (0 failing). The test now uses `compileStale`, a test-only stub passed as the `next` compile function, which caches each `<Mid {...cfg} />` on `cfg` in a module `WeakMap`. The stub fails both trees, and `HazardB` has no allowed difference. A third test asserts that next has 0 failing on both trees. Each run gets its own Vite server, because every run writes `next` output to the same path and Vite keeps the first module loaded from a path. The mutate pool is not affected: each mutant has its own output folder.

## Stubs left

- None.

## Follow-ups

- A child that calls a stable function from its props caches the call on the function's identity, so it goes stale when the function reads changing state. No mutant reaches it: closure-child mutants pass a fresh closure. Minimal shape:

  ```jsx
  import { useCallback } from 'react';
  function X({ read }) { return <b>{read()}</b>; }
  export function P() {
    const read = useCallback(() => globalThis.g, []);
    return <X read={read} />;
  }
  ```

  Plain re-renders `X` and shows the new `g`. next no longer caches `<X read={read} />` in `P`, but `X` compiles to `if (!Object.is($[0], read)) { $[1] = <b>{read()}</b>; ... }`, so it keeps the first value. A fix must decide whether a call of a parameter is a cacheable input. That costs work wherever children call render props or formatters.
- A child that renders a component from its props caches the element on the component's identity (review finding 5). Same decision as above: is a prop used as a function or a component a cacheable input? Minimal shape:

  ```jsx
  function Imp() { return <b>{globalThis.g}</b>; }
  function X({ As }) { return <i><As /></i>; }
  export function P() { return <X As={Imp} />; }
  ```

  `P` does not cache `<X As={Imp} />` (`Imp` is impure, so not a stable input), but `X` caches `<i><As /></i>` on `As`, so `Imp` is skipped.
- `memo(fn, compare)` is not followed by the purity walk (review finding 6). With a comparator that can return false, React re-renders `M` on equal props, but a cached parent element skips it. `memo` stays exempt by the debate, so this is noted only. Minimal shape:

  ```jsx
  import { memo } from 'react';
  const M = memo(function M() { return <b>{globalThis.g}</b>; }, () => false);
  function X() { return <i><M /></i>; }
  export function P({ ids }) { return <div><X ids={ids} /></div>; }
  ```

## Gotchas

- For family-1: `isChangingBinding` is the place to extend identity. It already treats every top-level member write as stable, conditional or not, since top-level code runs once at load. `isComponentWrapper` still refuses any member access on a `memo`/`forwardRef` binding; relaxing it to `!isChangingBinding(...)` plus an unconditional-write check is the family-1 rule.
- `hasOwnMethods` treats a method call on any module class, object literal, `new` value, call result, or function with members set on it as impure, even when the method is pure. `const STYLES = {...}; STYLES.x` (a read) is fine, `utils.format(x)` on a module object is not.
- A same-module tag the walk cannot resolve makes a render impure. Results of imported calls are trusted, so `const Ctx = createContext(); <Ctx.Provider>` and `styled.div(...)` still cache.
- The per-operator table in `nodes/mutation-check/outcome.md` adds up to 2010 live, not 1990 (review). That table is not this node's; this node's `mutate-branch.txt` adds up.
- A function declaration's name is inside the unit's range. Code that decides "local or outer" by range alone treats it as a local; use `isUnitLocal`.
- The `.out/mutate` sources of a `--case` run are overwritten by the next run.

## Proposed learnings

- A module binding is stable only when no function body assigns it or writes its members | a member write in render made `X.n` and `<X>` stale | packages/forgetti/src/next/plan | yes (`mutant-soundness.test.ts`)
- A keep block may hand back last render's array, so the array must not be changed after the call | a write into a reused `map` result carried into the next render | packages/forgetti/src/next/plan | yes (`mutant-soundness.test.ts`)
- Render purity must follow `forwardRef` bodies and classes and stop at `memo` | a `forwardRef` or class grandchild that read a global was skipped under a cached element | packages/forgetti/src/next/plan | yes (`mutant-soundness.test.ts`)
- A tag the purity walk cannot resolve is impure, not skipped | member tags and same-module HOC results hid impure renders | packages/forgetti/src/next/plan | yes (`mutant-soundness.test.ts`)

## Verification

- `pnpm install`, `pnpm build`: pass.
- `pnpm --filter forgetti test` (alone): 26 files, 571 tests pass.
- `pnpm --filter compare mutate`: 2320 mutants, 1990 live, 329 inert, 0 broken, 1 hung (plain, as before), 0 failing, 53 allowed (memo), 19 allowed (props mutation). Exit 0, 97 s.
- `pnpm --filter compare test`: 42 passed, 6 skipped (`mutate-memo.test.ts` updated, see Deviations).
- `rtk proxy pnpm lint`: 0 errors, warnings as before.
- `pnpm format:check`, `pnpm typecheck`: pass.
- `pnpm --filter compare gate --set base --set tuning --set heldout --set heldout2` on base and branch: see Proof.

## Size

- Estimated M, actual M.
