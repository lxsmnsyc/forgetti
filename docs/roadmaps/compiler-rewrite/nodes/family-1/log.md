# Log: family-1

## Baseline (batch head `37ae440`)

- `pnpm --filter compare gate --set base --set tuning --set heldout --set heldout2`, saved as `gate-base.txt`.
- 0 differences on React and Preact. Work React 633, Preact 611. Gzip 57772 (0.741 of React Compiler). Same as `fix-mutant-soundness` after.
- Files above React Compiler on React: `callback_globals` 8 > 3, `discussions_table` 64 > 22, `form_check` 41 > 38, `toast_stack` 27 > 21, `toaster_store` 74 > 45.

## Prediction, written before building

- Census share for A+B+C: 102 React units, 102 Preact units on the dev sets.
  - A alone: 46 (`form_check` 27, `toast_stack` 19).
  - A+B+C on `discussions_table`: 56 (64 to 8).
- Stop rule (P21): below 51 React units closed, record and stop. No narrower rule follows.
- A real rule caches less than the census variant, so the B part may save less than 56 on `discussions_table`.

## Result

- Gate after (`gate-branch.txt`): React 531 (102 closed), Preact 509 (102 closed), 0 differences. Gzip 59679 (0.765). Worst file `tree_view` 1.105, unchanged.
- First mutate run of the new operators: `clock-date/now-beside` failed 134 mutants because its oracle (object identity) flagged `new Date(0)`, which rule C may cache. Changed it to render a value. The other `clock-date` variants failed 5 each and hung on `toaster_store`: the module-wide count of distinct dates changed with renders skipped behind `memo` in earlier steps, and the changing count looped a measured element. Changed the child to compare with its own last render.
- `wrapper-write` passed even with rule A's member check removed, because the reader's probe sat in an element keyed on fresh inputs. Added a probe in its own element in the reader. With function-body writes also ignored, `render` and `nested` fail; `assign` variants bail out in ownership.
- Writing the operator found that `Object.assign(x.member, ...)` in render was not a member write. Fixed in `isMemberWriteTarget` with a test.
- Full mutate: 0 failing, exit 0.

## Review round (F1, F2, F5)

- New operators first, run on `ffef85d` before any fix: `member-tag` 120 failing (40 per variant), `alias-write` 36, `helper-write` 36. Exit 1.
- First full run after the fix failed 4 mutants, all `cart_summary` with the reader `ProductItem` behind `memo(ProductItem)`: the memo body skipped legally, the write in it did not run, and `Cart`'s `Product` showed the older value. An oracle artifact; `Product` itself was not cached. The two write operators now skip readers behind `memo`. Rerun on `ffef85d`'s planner (`mutate-review-before.txt`): `member-tag` 120, `alias-write` 31, `helper-write` 31 failing. After: 0.
- New runtime tests first: 6 of 8 fail on `ffef85d` (three F1 shapes, alias and helper writes on a `forwardRef` wrapper, a helper write on a plain function). The two compile-output guards pass.
- Fix F2: `isChangingBinding` treats a module binding as changing when a use escapes (`isEscapingUse`): an alias, a return, a store into a literal, a member value that is not only read, a method call other than a built-in reading one, or an argument of a call that is not an import, a known pure global, or a same-module function whose parameter passes the same check. Top-level `Y.m = X` and exports are kept.
- Fix F1: `readsImpureMemberTag` resolves `<X.m />` through the one write `X.m = C` and runs the purity walk on `C`. `Object.assign(X, ...)`, several writes, `<X.m.n />` and an unwritten member on anything but an imported call result count as impure. Used by `isStableOuter` and `readsChangingState`, which closes the base hole through a same-module child.
- Gate after: work unchanged (React 531, Preact 509, 102 closed each), 0 differences, gzip 59679 to 59453.
- F3 not changed, waiting on a ruling.

## Plan

- A, in `plan/baseline.ts` `isComponentWrapper`: today any member access on a `memo`/`forwardRef` binding refuses it. New rule: every member access is either an unconditional top-level statement `X.p = v;` (an expression statement whose parent is the program) or a read-only use (`isReadOnlyUse`). Writes in functions are already refused by `isChangingBinding`. Also make `isMemberWriteTarget` see `Object.assign(X.member, ...)`, which it misses today.
- C, in `plan/baseline.ts`: one helper `isStableGlobal(ctx, reference)`, true for `STABLE_GLOBALS` names and for `Date` as the callee of `new` with at least one argument whose first argument is not a spread. Used by `readsChangingState` and by `isGlobalStable` in `groups.ts`. `Date()`, `Date.now()`, `new Date()` and `new Date(...xs)` stay impure.
- B, in `plan/groups.ts` `createPiece`: an object, array or function literal that is the direct value of an attribute or a child of a component element (capital or member tag) becomes a sub-piece. `place` gives it its own block when its inputs differ from the element's, and `buildOwner` already makes the element compare the sub's output. Host elements are skipped: React does not compare a host prop's identity, so a block there saves nothing and costs size. The call-argument part of the census sketch is not planned: a literal block keyed on its own inputs changes exactly when the call's block would, so it saves no call; it only matters when the call result reaches a component, which no dev-set step shows.
- Operators (new modules under `mutate/operators/`):
  - `wrapper-write`: a member of a `memo`/`forwardRef` wrapper written in another component's render (`X.p = g`, `Object.assign(X, ...)`, `X.o.v = g`, `Object.assign(X.o, ...)` with a top-level `X.o = {}`), rendered by X.
  - `literal-input`: a literal in a new same-module child's attribute whose contents change through a changing local: a plain `const`, a `let` assigned before, a method body, a closure the child calls, a nested array, and a local object changed before the element.
  - `clock-date`: `new Date()`, `new Date(...[])`, `new Date(Date())` and `new Date(Date.now() % 2)` in a `const`, passed to a new child that counts distinct objects it receives. A planner that caches such a value keeps one object.
