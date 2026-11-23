# Review: fix-mutant-soundness

Branch `fix/mutant-soundness` at `2cc4930`, against `batch/compiler-rewrite` at `7518ad1`. Expectations were written first, in `expectations.md`.

## Verdict

Acceptance is met, and no regression was found. The A, C and D fixes are general rules in one place (`baseline.ts`), not per-file patterns. Every nearby hole found below is also present on base (checked). The C and D rules still miss several shapes of the same hazard. Two of them are cheap to close here (findings 1 and 2). The rest can be follow-ups.

## Reproduced

- New tests on base: copied `mutant-soundness.test.ts` and the branch `harness.ts` into the base worktree as scratch files and ran them. 6 of 17 fail, the same 6 the worker lists (A write, A unknown call, C module method, D own member write, D `forwardRef` grandchild, D prop function). Scratch files deleted.
- `pnpm --filter forgetti test` on the branch: 26 files, 563 tests pass.
- `pnpm --filter compare test`: 42 pass, 6 skipped. `pnpm typecheck`, `pnpm format:check`: pass. Lint was not rerun.
- `pnpm --filter compare mutate`: 2320 mutants, 1990 live, 329 inert, 0 broken, 1 hung (`toaster_store` `alias-prop-call/call#14`, plain), 0 failing, 53 memo, 19 props. Exit 0, 96 s. The allowed counts fall from 56 and 22 because next now re-renders children it used to skip. Note: the per-operator live counts in the `mutation-check` outcome table add up to 2010, not 1990. The branch table adds up correctly, so this is a stale table in that outcome, not a branch issue.
- Gate on the four development sets: 0 differences on both targets. Work: React 633, Preact 611. Gzip 57790 (0.741). The FAIL lines (per-file vs React Compiler, and heldout2 total) are identical to `gate-base.txt`. The gzip changes (`cart_summary` down, `callback_globals` up) match the worker's list.

## Nearby shapes (scratch tests on the branch, then the same shapes compiled on base)

Each test renders plain and next with the step clock and compares the output. Shapes that pass on the branch:

- A: `filter`, `slice` and `concat` results that are written or pushed into later. A `map(...).sort()`. A map result written through an alias, through `Object.assign`, through a local arrow that returns it, and through a list it was pushed into.
- C: a local object with a method in a root block, a module getter read in a root block, and a module method inside a `filter` callback in a child.
- D: a prop function read through body destructuring, through a nested member (`props.api.read()`) or through a module helper. A plain arrow child. `ref.current` in a grandchild's render. A conditional spread child. A write through a module alias. `Object.defineProperty(X, ...)` in render.
- Caching kept: a top-level conditional `X.displayName`, and `ref.current` used only in an effect.

Shapes that fail on the branch. Each one also fails on base: base caches `<div><X ids={ids} /></div>` the same way.

1. **Medium. C: class static method and a function with method properties.** `baseline.ts:519` returns stable for any `class` binding before any check. `hasOwnMethods` (`baseline.ts:364`) returns false for any binding that has a function node. So `class S { static read() { return g; } }` and `function o() {}; o.read = () => g;` are treated as pure.
   Scenario: `function X() { return <i>{S.read()}</i>; }`, rendered by `P` as `<X ids={ids} />`. Plain shows `0,1,2` and next shows `0,0,0`. X's own block is cached on `EMPTY` too: `if ($[0] === EMPTY) { $[0] = <i>{S.read()}</i>; }`.
   This is the cause C hazard ("method call on a module object treated as pure"), so the rule is not complete for it. Fix: treat a method call (`isReceiver`) on a class binding, or on a function binding with member writes, like `hasOwnMethods`.
2. **Medium. D: a same-module class component.** `class C extends Component { render() { return <b>{g}</b>; } }`, used as `<C ids={ids} />`, is cached: plain shows `0,1,2`, next `0,0,0`. It fails both as a direct child and as a grandchild. The same line, `baseline.ts:519`, makes every class stable, and `findFunctionNode` never reaches `render`. Brief D covers "a same-module child used as a tag". Fix: a class used as a tag counts as an impure render (cheap and conservative), or follow its `render` method.
3. **Low to medium. D: tags that the transitive walk cannot resolve.** These are member tags (`const UI = { Item: Imp }; <UI.Item />` in X) and same-module HOC results (`const W = hoc(Imp); <W />` in X). `readsChangingState` (`baseline.ts:445`) follows only bindings that `findFunctionNode` resolves. Any other module binding used as a JSX tag is skipped. The same tag directly in P is refused, because `isStableOuter` fails. Only the transitive path is open. Fix: in `readsChangingState`, a module binding read as a JSX tag (or as a JSX member tag root) that `findFunctionNode` cannot resolve, and that is not a `memo` wrapper, makes the render impure.
4. **Low to medium. Identity: `Object.assign(X, {...})` inside render.** `isMemberWriteTarget` (`baseline.ts:293`) sees only `X.a = v`, `X.a++`, `delete X.a` and `X.push(...)`, not `X` passed as an argument to `Object.assign`. Plain shows `1,2,3`, next `1,1,1`. `Object.defineProperty(X, ...)` happens to pass. This is the rule `family-1` will extend, so it should treat `X` as the first argument of `Object.assign`/`defineProperty`/`defineProperties`/`setPrototypeOf` as a member write.
5. **Low. Follow-up: a child that renders a component from its props.** `function X({ As }) { return <i><As /></i>; }` caches on `As`, so an impure `As` passed by a pure parent goes stale. This is the same class as the worker's open gap (a stable prop function called in render). Both need one decision on whether a prop used as a function or a component is a cacheable input.
6. **Low. `memo(fn, compare)` is not followed transitively.** `findFunctionNode` follows `forwardRef` only, and `memo(fn, () => false)` is neither a wrapper nor followed. A parent of X, where X renders such an `M`, is cached. With a comparator that returns false, React re-renders `M`. The debate keeps `memo` exempt, so this is noted and not asked for.

## Rules checked against the expectations

- No special-casing of names, files or `__mutG` in the diff.
- A covers any `.map` keep site through `isResultChanged`. Other result-returning calls were already refused through ownership on base (verified above).
- D is transitive through plain functions and `forwardRef`, not `memo`.
- Conditional top-level member writes count as stable (`isChangingBinding`, `baseline.ts:326`). I accept this. Top-level module code runs once at load whatever the condition, so the value cannot change between renders. Census rule A says "unconditional", and this rule is looser but still sound. A write in any function body, including a top-level callback, is unstable.
- Prop-function rule (rule (a) in the expectations): applied only to tag bindings, with deferred closures skipped. The cost is limited to `callback_globals` (+8 gzip, work unchanged).
- Over-refusal: work is unchanged in every file, and gzip is down overall. The base check still uses `walkNodes`, so a global in a child's effect or handler marks it impure. That was already so on base and costs nothing new here.
- `mutate-memo.test.ts` now uses a stub stale compiler for the oracle check, plus a next-passes test. This is a fair replacement, because next can no longer show the hazard.

## Cleanup

Scratch tests in both worktrees and the `packages/forgetti/.vitest/` report folder were deleted. `git status` is clean in the branch worktree. In the batch worktree, only this review and `expectations.md` are new. `benchmarks/corpus/heldout3/` was not opened.
