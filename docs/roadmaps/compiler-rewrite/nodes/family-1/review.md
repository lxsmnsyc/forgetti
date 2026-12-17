# Review: family-1 (`feat/family-1`, ffef85d on 37ae440)

Verdict: **changes requested**. The worker's numbers all reproduce, and rule C is correct. Rule A has three new unsound shapes, all on React. Rule B changes remount behavior for function literals that a child uses as a component type. None of these four shapes is in the corpus or the mutants. Expectations were written before the diff: `expectations.md`.

## Reproduced

| Check | Result |
| --- | --- |
| `pnpm --filter forgetti test` | 27 files, 587 tests pass |
| `pnpm --filter compare mutate` | 3942 mutants, 3592 live, 0 failing, 92 memo-allowed, 26 props-allowed, 1 hung (plain, `toaster_store` `alias-prop-call/call#14`) |
| Gate, 4 dev sets | 0 differences, React and Preact; React 531 (RC 723); Preact 509; gzip 0.765; worst per file `heldout/tree_view` 1.105; `discussions_table` 64→8 (0.873), `form_check` 41→14, `toast_stack` 27→8; `heldout2` React 157 (RC 186); files above RC: `callback_globals` 8>3, `toaster_store` 74>45 |
| `pnpm typecheck` | pass |

- Every mutate number and gate line the worker reported reproduces exactly.
- 102 of 102 predicted React units are closed.
- The 6 new props-allowed entries in `discussions_table` (`Table:data`, `Table:columns`, `Table:pagination`) all come from the `alias-prop-call` operator: the child `Table` hands its own props to a call that changes them. These are real props mutations, which the user ruled out of contract. No parent-side mutation is hidden among them.

How I checked: runtime probes ran each shape through plain, base (`37ae440`, imported from the batch worktree) and branch with the React harness `runSteps`, moving `globalThis.__mutG` before each step. The scratch test is deleted, and the worktree is clean.

## Findings

### F1. Introduced, high: a member tag on a wrapper is now cached when the member's component is impure

- Where: `packages/forgetti/src/next/plan/baseline.ts:664` (`isComponentWrapper`), together with `baseline.ts:614` (the pre-existing `isImportCallResult` exemption).
- Scenario:
  ```jsx
  import { memo } from 'react';
  function Impure() { return <b>{globalThis.g}</b>; }
  const View = memo(function View() { return <i>v</i>; });
  View.Item = Impure;
  export function P({ other }) { return <div>{other}<View.Item /></div>; }
  ```
  - plain `0,1,2`
  - base `0,1,2` (correct)
  - branch `0,0,0`
- Cause: the top-level write `View.Item = Impure` no longer refuses `View`, so `<View.Item />` caches with no inputs. Nothing checks the render of `View.Item`.
- Pre-existing variants, wrong on base too (`0,0,0`):
  - the same component reached through a same-module child (`function Mid() { return <p><View.Item /></p>; }`): `readsChangingState` exempts the tag because `View` is an imported call result;
  - `Object.assign(View, { Item: Impure })` at the top level: base never refused a call-argument use.
- Fix direction: a tag `<X.m />` on a wrapper should resolve `X.m` through its top-level writes and run the purity walk on it, or refuse. The same change closes the pre-existing exemption at `baseline.ts:614`.

### F2. Introduced, high: wrapper member reads are now trusted, but writes through an alias or a helper go unseen

- Where: `baseline.ts:664` (`isComponentWrapper` accepts `isReadOnlyUse` member reads) and `baseline.ts:392` (`isChangingBinding` follows only the binding's own references).
- Scenarios, all on React:
  - `forwardRef` body reads `Label.extra`; `const alias = Label;` and `alias.extra = g` in the parent's render. plain `a:0,a:1,a:2`, base correct, branch `a:0,a:0,a:0`.
  - Same, with `function setExtra(c, v) { c.extra = v; }` called in render. Base correct, branch stale.
  - `memo` wrapper; the parent renders `<b>{Label.extra}</b>` after an alias write in render. plain `0,1,2`, base correct, branch `0,0,0`. The stale value is in the parent's own element, so the memo exemption does not cover it.
- Pre-existing: the same helper-write shape on a plain function component (`function Label() { ... Label.extra ... }`) is stale on base too. `isChangingBinding` has never followed aliases or arguments. Base kept wrappers safe only because it refused any member access on them.
- Not a hole: a direct write in an effect (`useEffect(() => { Label.extra = other; })`) matches plain on the branch.
- Fix direction: treat a binding as changing when it escapes. That means any reference that is not a member read, a tag, a top-level write, or a call of the binding itself, such as `const alias = X`, `f(X)` with a same-module `f`, or `Object.assign` outside the top level. Or keep base's refusal of member reads, and allow only top-level writes of members that no code reads. The second is narrower but enough for `displayName` and `defaultProps`.

### F3. Introduced, medium (needs a ruling): rule B keeps a function literal's identity, so a child that renders it as a component no longer remounts it

- Where: `packages/forgetti/src/next/plan/groups.ts:528` (`findPropLiterals` sub-pieces in `createPiece`).
- Scenario: this is the `discussions_table` `Cell` shape, minimal.
  ```jsx
  function Inner({ t }) { const [n, setN] = useState(0); useEffect(() => { setN((v) => v + 1); }, [t]); return <b>{n}</b>; }
  function Table({ columns, t }) { return <ul>{columns.map((c, i) => <c.Cell key={i} t={t} />)}</ul>; }
  export function P({ t }) { return <div><Table t={t} columns={[{ Cell: (p) => <Inner t={p.t} /> }]} /></div>; }
  ```
  - plain remounts `Cell` on every render: `1,1,1`
  - branch keeps it: `1,2,3`
  - The render-prop form `<Box As={(p) => <Inner t={p.t} />} />` gives the same result.
  - base matches plain in both.
- This is a difference from plain output, the project's oracle. Plain's remount is arguably a bug in the user's code, and React Compiler probably keeps the identity too (not checked: it would need a harness run). That would make this a policy question, not a code bug.
- The orchestrator or user should rule whether "a function prop used as a component type keeps its identity" is in contract, like the props-mutation ruling. If it is not, rule B must skip function literals, including ones nested in an object or array literal. That would likely cost most of the `discussions_table` gain. If it is in contract, the mutation check needs an operator that reports it as allowed, so the ruling is recorded.

### F4. Low: rule B is narrower than the brief, and the stand-in match is by construction

- Rule B covers only a literal written directly in a component element's attribute or child (`groups.ts:192`). It does not cover cached call arguments. The worker records this as a deviation.
- No name, shape or file match: a grep of the diff for `displayName`, `columns`, `Cell`, `toast`, `createdAt`, `discussions` and `form_check` finds no hits in `src/`.
- The rule is general in form. The exact 102/102 match follows from the census stand-in doing the same thing, so the share says nothing about code the census did not see.

### F5. Low: the new operators do not reach the holes above

- `wrapper-write` writes `X.member` directly, which `isChangingBinding` already catches. The worker says so.
- No operator covers:
  - alias or helper writes (F2);
  - member sub-components on a wrapper (F1);
  - function literals used as component types (F3).

  I suggest adding one operator per finding once the fixes land.

## Checked and fine

- Rule C (`isStableGlobal`, `baseline.ts:69`). These stay uncached: `Date(x)`, `new Date()`, `new Date(...xs)`, `new Date(Date.now())`, `class Now extends Date` with `new Now(x)`, and `new globalThis.Date(x)`. `new Date(ts)` caches on `ts`.
  - An imported `Date` caches, under the existing rule that imports are pure.
  - `d.setDate(...)` and `d.setUTCHours(...)` after `new Date(ts)` match plain: the value gets no block.
  - A child that changes a `Date` prop matches plain in the probe.
- The extra `Object.assign(x.member, ...)` write detection is correct, and it tightens soundness.
- Rule B also matches plain on:
  - a literal behind a guard (`x && <C o={{ v: x.y }} />`) and in a `.map` row;
  - a literal holding a local box filled in render;
  - a render-prop closure reading a module object changed in render, or a `let` local;
  - `Object.assign({}, obj)` in a prop: rule B does not touch call arguments, so no keys leak;
  - a parent changing `el.props.o` after building the element.
- Rule A refuses a conditional top-level write. That is conservative but sound, and the code and the tests agree.

## Not done

- Preact runtime probes: the unit-test harness is React only. Preact is covered only by the gate and mutate runs.
- React Compiler's behavior on the F3 shape: not run.
- `pnpm lint` and `pnpm format:check`.

# Round 2 (3b9d768)

Verdict: **approve, with one low note**. F1 and F2 are fixed. F3 is ruled in contract by the user. 26 runtime probes all match plain on the branch, React harness. They include every round-1 probe and the new escape shapes below. No new hole was found.

## Reproduced

| Check | Result |
| --- | --- |
| `pnpm --filter forgetti test` | 27 files, 595 tests pass |
| Gate, 4 dev sets | 0 differences, React and Preact; React 531, Preact 509, `heldout2` React 157; gzip 0.762; no file above 1.15; files above RC: `callback_globals`, `toaster_store` (unchanged from round 1) |
| `pnpm --filter compare mutate` | 4298 mutants, 3944 live, 353 inert, 0 broken, 1 hung (plain, `toaster_store` `alias-prop-call/call#14`, as before), 0 failing, 96 memo-allowed, 16 props-allowed; exit 0 |

## Probes (plain / base / branch, React)

Round-1 shapes:

| Shape | Base | Branch |
| --- | --- | --- |
| F1 `<View.Item />`, `View.Item = Impure` at the top level | ok | ok |
| F1 `Object.assign(View, { Item: Impure })` at the top level | stale | ok |
| F1 member tag reached through a same-module child | stale | ok |
| `UI = {}; UI.Item = Impure; <UI.Item />` | ok | ok |
| F2 alias write, `forwardRef` reads the member | ok | ok |
| F2 helper write, `forwardRef` | ok | ok |
| F2 helper write, plain function component | stale | ok |
| F2 `memo` wrapper, parent reads the member after an alias write | ok | ok |

New escape shapes. In each, a `forwardRef` `Label` reads `Label.extra` or `Label.box.n`, and the write happens in the parent's render:

| Shape | Branch |
| --- | --- |
| `const c = { ...Label }; c.extra = g` (harmless copy) | ok |
| `const c = { ...Label }; c.box.n = g` (the copy shares `box`) | ok |
| `const o = { L: Label }; o.L.extra = g` | ok |
| `Object.entries(Label)`, then write the `box` value | ok |
| `const b = Label.box; b.n = g` | ok |
| `bump(Label.box)` with a same-module `bump` that writes | ok |
| a helper that aliases its parameter (`const a = c; a.extra = v`) | ok |
| a helper that returns its parameter (`id(Label).extra = g`) | ok |
| a parameter handed on to a second helper | ok |
| `arguments[0].extra = g` | ok |
| `setIt.call(Label)` writing `this.extra` | ok |
| `Label.forEach = function () { this.extra = g }` at the top level, called in render (`forEach` is a read-method name) | ok |
| `export function setExtra(v) { Label.extra = v; }`, called in render | ok |
| `export const L2 = Label;` and `L2.extra = g` | ok |
| `Object.defineProperty(Label, 'extra', { get })` at the top level | ok |
| `Label.cfg = { get v() { return g; } }` at the top level | ok |
| `const cfg = { get v() {...} }` read by a plain child | ok (stale on base, so the round-2 change also fixes a pre-existing hole) |

- Several shapes pass because the branch refuses caching, not because it resolves the shape. Examples are `Object.defineProperty` at the top level, and any `Object` call outside `is`, `keys` and `hasOwn`. That is sound and costs only work.
- The gate shows no work lost against round 1.

## Exports

- Exports are trusted the way imports are: only `export { X }` and `export default X` are exempt (`isEscapingUse`, the `ExportSpecifier` and `ExportDefaultDeclaration` cases).
- Inside one module, an exported setter is still a function body that writes `X.m`, so `isChangingBinding` catches it (probe E4).
- `export const L2 = X` is an alias, so `X` escapes (probe E4b).
- The only shape left open is another module importing `X` and writing its members. That is the same assumption as "imports are pure", and the debate accepts it.

## Low: the memo skip in `alias-write` and `helper-write` is wider than needed

- Where: `benchmarks/compare/mutate/operators/escape-write.ts:26`.
- It skips every reader in `file.behindMemo`, and that set holds any component reached through a `memo` node on any path (`ast.ts`, `findBehindMemo`).
- A reader that renders both behind `memo` and directly is never mutated. Other operators keep such readers and mark the run instead: `addMemoMarks` in `generate.ts:71` stamps the `memo` bodies, so only differences inside a skipped `memo` body are allowed.
- In the current run, `cart_summary` still shows the stamp path working for these operators: its `Product` target is marked "may render behind memo".
- Using the stamp path for the reader instead of skipping it would test more readers. This is not a soundness problem in the compiler. It is a coverage gap in the check.

## Not done

- Preact runtime probes (the unit harness is React only). `pnpm lint` and `pnpm format:check`.
