# Outcome: family-1

## Built

- `packages/forgetti/src/next/plan/baseline.ts`:
  - Rule A, `isComponentWrapper`: a `memo`/`forwardRef` binding stays identity-stable when every member use is either an unconditional top-level statement `X.p = v;` (`isTopLevelMemberWrite`: an expression statement whose parent is the program) or a read-only use (`isReadOnlyUse`). A conditional top-level write, a member handed to a call, and any write in a function body still refuse it. `forwardRef` bodies still go through the purity walk.
  - Rule C, `isStableGlobal(ctx, reference)`: true for `STABLE_GLOBALS` names and for `Date` as the callee of `new` with a first argument that is not a spread. `Date()`, `Date.now()`, `new Date()` and `new Date(...xs)` stay impure. `readsChangingState` uses it.
  - `isMemberWriteTarget` also sees `Object.assign(x.member, ...)` (and the other `Object` writers) on a member chain. Before, this write was missed for any module binding, so a function with a member changed this way in render stayed stable. The new test `renders a function member changed by Object.assign in render as plain does` fails without it.
  - Review F2, `isChangingBinding` with `isEscapingUse`: a non-import module binding is changing when a use lets its value escape. Escapes are an alias (`const a = X`), a return, a store into a literal, a member value that is not only read, a method call other than a built-in reading one (`READ_METHODS`), and an argument of a call that is not an import, a known pure global (`PURE_FUNCTIONS`, `PURE_MEMBERS`) or a same-module function whose parameter passes the same check (`isEscapingArgument`, followed recursively). Kept: tags, calls of the binding, read-only uses, exports, and `Y.m = X` as a top-level statement.
  - Review F1, `readsImpureMemberTag` and `isImpureMember`: a tag `<X.m />` resolves through the one write `X.m = C` outside any function, and `C` goes through the same purity walk. `Object.assign(X, ...)`, more than one write, `<X.m.n />`, and an unwritten member of anything but an imported call result (`Ctx.Provider` stays pure) count as impure. `isStableOuter` and `readsChangingState` both call it, so the base hole through a same-module child is closed too.
- `packages/forgetti/src/next/plan/groups.ts`:
  - Rule B, `findPropLiterals` and `createPiece`: an object, array or function literal written straight into an attribute or a child of a component element (capital or member tag) becomes a sub-piece. `place` gives it its own block when its inputs differ from the element's, and the element compares the block's output (existing `buildOwner`). Host elements get none.
  - `isGlobalStable` uses `isStableGlobal`.
- `packages/forgetti/test/next/emit/component-identity.test.ts`: 24 tests (13 runtime tests against plain, 11 compile-output tests) for A, B, C and review findings F1 and F2.
- Mutation operators in `benchmarks/compare/mutate/operators/` (listed in `index.ts`):
  - `wrapper-write` (`render`, `assign`, `nested`, `nested-assign`): a member of a `memo`/`forwardRef` wrapper X written in another component's render, shown in X and in its own element in the reader.
  - `literal-input` (`local`, `let`, `nested`, `method`, `closure`, `changed`): a literal in a prop of a new same-module child whose contents change through a changing local, a method body, a closure the child calls, or a local object changed before the element.
  - `clock-date` (`no-arg`, `spread`, `call`, `now-beside`): `new Date()`, `new Date(...[])`, `new Date(Date())` in a `const` handed to a child that says whether it got a new object since its last render; `new Date(0).getTime() + Date.now()` rendered as a value.
  - `member-tag` (`direct`, `assign`, `via-child`): a wrapper member that holds an impure component, set at the top level or by `Object.assign`, rendered as `<X.MutantItem />` in an exported component, directly or through a new child (review F1).
  - `alias-write` and `helper-write` (`render`, `handler`, in `escape-write.ts`): a component member written through a local alias or a same-module helper, in render or in a ref callback, and shown in the component and in the reader (review F2). Readers that can render behind `memo` are skipped: a skipped body also skips the write, and other components then show an older value for a legal reason.
- Node folder: `gate-base.txt`, `gate-branch.txt`, `mutate-branch.txt`, `mutate-review-before.txt`, `log.md`.

## Proof

Predicted share (census, written in `log.md` before building): 102 React units, 102 Preact units; stop line 51 React.

Gate on the dev sets (`--set base --set tuning --set heldout --set heldout2`), base `37ae440` against branch:

| | base | branch | closed |
| --- | --- | --- | --- |
| React work, all dev sets | 633 | 531 | 102 |
| Preact work, all dev sets | 611 | 509 | 102 |
| `heldout2/discussions_table` (A+B+C) | 64 | 8 | 56 |
| `heldout2/form_check` (A) | 41 | 14 | 27 |
| `heldout2/toast_stack` (A) | 27 | 8 | 19 |
| `heldout2` React total (React Compiler 186) | 259 | 157 | 102 |

- Per rule: A alone accounts for `form_check` and `toast_stack`, 46 units, as the census measured. `discussions_table` needs all three rules (census: each part alone saves at most 6); its 56 units are counted for the bundle, not split.
- Closed share: 102 of 102 predicted on React and on Preact (100%). P21 verdict: kept.
- No other file changed in work on either target. Soundness: 0 differences, React and Preact.
- Files above React Compiler on React: 5 before, 2 after (`callback_globals` 8 > 3, `toaster_store` 74 > 45; both outside this family). `heldout2` React total passes now (157 < 186).
- Gzip total 57772 to 59453 (0.741 to 0.762 of React Compiler; 59679, 0.765, before the review fixes). Worst file `heldout/tree_view` 1.105, unchanged. Changed files against base: `discussions_table` 0.694 to 0.873, `form_check` 0.592 to 0.753, `toast_stack` 0.627 to 0.681, `accordion` 0.730 to 0.767, `pagination` 0.606 to 0.648, `otp_input` 0.873 to 0.896, `table_sort` 0.832 to 0.845, `pricing_plans` 0.870 to 0.881, `modal_effects` 0.723 to 0.729. The review fixes made `list_filters` (0.847 to 0.781) and `toaster_store` (0.825 to 0.819) smaller, with no work change.
- Review round: the numbers above are after the F1 and F2 fixes. Work did not move: 102 of 102 closed on both targets.
  - Tests first: 6 of the 8 new review tests fail on `ffef85d` (three F1 shapes, alias and helper writes on a `forwardRef` wrapper, a helper write on a plain function). All pass after.
  - Operators first, on `ffef85d` with the final operator code (`mutate-review-before.txt`): `member-tag` 120 failing (40 per variant), `alias-write` 31, `helper-write` 31. After: 0.
- Operators catch unsound versions (each run, then reverted):
  - `Date` stable in every shape: `clock-date` 415 failing (`no-arg`, `spread`, `call` 137 each, `now-beside` 14).
  - Rule B literal block with no inputs: `literal-input` 828 failing (138 per variant).
  - Rule A without the member check and without the `Object.assign` fix: 0 failing, because `isChangingBinding` and ownership still stop those shapes. With function-body writes also ignored: `wrapper-write/render` 33 and `nested` 22 failing (with `identity-write/cond` and `fn` 14 each). `assign` and `nested-assign` reader units bail out in ownership (a fresh object stored into a module value), so they guard that path only.

## Deviations

- Rule B is built for component elements only, not host elements and not call arguments. A host prop's identity is not compared by React, so a block there saves nothing and costs size. A literal block in a cached call argument changes exactly when the call's own block would, so it saves no call; no dev-set step depends on it. This is a scope choice stated before building, not a narrowing after a miss.
- Rule A refuses a conditional top-level member write, which `isChangingBinding` allows. The orchestrator's rule says "unconditional"; no dev-set file has a conditional one.
- The `Object.assign(x.member, ...)` fix in `isMemberWriteTarget` is a soundness fix found while writing the `wrapper-write` operator. It is on base too, for plain functions (shape in the new test). It changed no gate number.
- The brief's example "a wrapper member write moved into a handler" is covered by the existing `identity-write/handler`; `wrapper-write` adds render, `Object.assign` and nested writes.
- F2 is fixed by escape analysis (the review's first direction), not by refusing member reads, so `displayName` reads and helpers that only read a component, such as `hasChildOfType(children, FormCheckLabel)`, keep their caching. Exports are trusted as imports are: another module that writes a member of an exported component is not seen.
- F3 (rule B keeps a function literal's identity where plain remounts it) is not changed, pending a ruling.
- `clock-date` checks object identity for the no-argument shapes, because the runner steps `Date.now` but not `new Date()`. A module-wide count was tried first and gave false failures behind `memo` (renders skipped in earlier steps changed later counts); the final child compares with its own last render.

## Stubs left

- None.

## Gotchas

- Before the review fixes, allowed differences grew for old operators: `memo` 53 to 57 (`child-impure/memo-*`), props mutation 19 to 26, all new props entries in `discussions_table` `Table`, which changes its own props. After the fixes the run has 96 memo and 16 props allowances in total, new operators included.
- `isChangingBinding` now costs a scan of every binding per call argument (`findBindingAt`). Compile time was not measured.
- `findPropLiterals` decides "component" by tag name (capital or member tag), like `cost.ts` `isComponentElement`.
- `isStableGlobal` takes `Pick<Context, 'index'>` so `groups.ts` and `loops.ts`/`branches.ts` (through `isGlobalStable`) share it.
- The census predicted exactly what the real rules close here; that is because the variant (`columns` as a statement) is what rule B does for this file. Unseen files may differ.

## Proposed learnings

- A literal handed to a component keeps its identity on its own inputs, not on the element's | `discussions_table` re-created `Cell` component types when only `pagination` changed | packages/forgetti/src/next/plan | yes (`component-identity.test.ts`)
- A member write through `Object.assign(x.member, ...)` is a write to `x` | a function with a member changed this way in render stayed a stable input | packages/forgetti/src/next/plan | yes (`component-identity.test.ts`)
- A module binding is stable only when no use lets its value escape to code that can write it | an alias or a helper wrote a wrapper member that render then read | packages/forgetti/src/next/plan | yes (`component-identity.test.ts`, `alias-write`, `helper-write`)
- A member tag renders the member's value, so it needs the purity walk on that value | `<View.Item />` with an impure `Item` was cached | packages/forgetti/src/next/plan | yes (`member-tag`)
- An identity oracle in a mutant must compare per instance, not count across the module | renders legitimately skipped behind `memo` in earlier steps changed later counts | benchmarks/compare/mutate | no

## Verification

- `pnpm install`, `pnpm build`: pass.
- `pnpm --filter forgetti test` (alone): 27 files, 595 tests pass.
- `pnpm --filter compare mutate`: 4298 mutants, 3944 live, 353 inert, 0 broken, 1 hung (plain, `toaster_store` `alias-prop-call#14`, as before), 0 failing, 96 allowed (memo), 16 allowed (props mutation). Exit 0, 276 s. Saved as `mutate-branch.txt`.
- `pnpm --filter compare test`: 42 passed, 6 skipped.
- `pnpm --filter compare typecheck`: pass.
- `rtk proxy pnpm lint`: 0 errors, warnings as before.
- `pnpm format:check`, `pnpm typecheck`: pass.
- Gate before and after: see Proof. Both exit 1 on the per-file React lines (`callback_globals`, `toaster_store` after).

## Size

- Estimated M, actual M.

## Orchestrator notes

- F3 (an inline component stays mounted where plain remounts) is in contract by user ruling, 2026-11-24; see `debate-2/debate.md` Overruled.
- Follow-up from the round-2 review: `alias-write` and `helper-write` drop every reader in `file.behindMemo` (`mutate/operators/escape-write.ts:26`), so a reader that also renders outside `memo` is never mutated. Use `addMemoMarks` like the other operators.
