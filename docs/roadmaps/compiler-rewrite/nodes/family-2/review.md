# Review: family-2 (`feat/family-2`, `effbbfa` on `7b7cc76`)

Reviewer expectations, written before the branch: `expectations.md`.

## Verdict

Changes requested. Rule D, its emit and the hook-result flag are built as planned and their own tests are sound. But the `shallow` precision in the shared escape check opens a write hole: a member written as an assignment target in a pattern or a `for-in`/`for-of` head. The hole hits module consts and kept defaults, both introduced by this branch. Rule D also has two smaller holes, a host `ref` and `useRef`, through uses that were never escapes before.

Evidence: scratch probes in the reviewed worktree (`packages/forgetti/test/next/emit/review-scratch/`, deleted after). Each probe renders plain, base `7b7cc76` and the branch on the React test harness (`createRoot`, `act`). Steps: `{text:'a'}`, `{text:'a'}`, `{text:'b'}`.

## Findings

### F1, high, introduced: member writes through patterns and loop heads are missed under `shallow`

- `packages/forgetti/src/next/plan/baseline.ts:709`, `return !shallow && !isReadOnlyUse(ctx, parent);`. `isMemberWriteTarget` (`:354`) only sees `=`/update/`delete`/mutator calls/`Object` writers. Before, a member in any other spot fell through to "not read-only, so escaping". With `shallow` that fallback is gone, so every member use that is not one of those forms counts as a read, writes included.
- Scenarios:
  - Module const (`B`): `const S = { n: 0 }; function Show({text}) { return <i>{text}{S.n}</i> }`, with `({ n: S.n } = { n: S.n + 1 })` in `P`'s render. Plain `a1 | a2 | b3`, base `a1 | a2 | b3` (same), branch `a1 | a1 | b3`.
  - Kept default in render (`A2`): `function useBox(box = {}) { for (box.n of [(box.n || 0) + 1]) {} return box.n; }`. Plain `a1 | a1 | b1`, branch `a1 | a2 | b3`.
  - Kept default in an effect (`L`): `useLayoutEffect(() => { for (box.k in { x: 1 }) {} })`, then `return box.k`. Plain `aundefined | aundefined | bundefined`, base the same, branch `aundefined | ax | bx`.
  - The same applies to `[S.a] = v`, `({ ...S.rest } = v)` targets and `for (S.k of ...)`.
- Fix direction: under `shallow`, keep a member use only when it is not an assignment target. Either extend `isMemberWriteTarget` to members inside `ObjectPattern`/`ArrayPattern`/`AssignmentPattern`/`RestElement` targets and `ForIn`/`ForOf` `left`, which fixes base's write check for every caller, or keep `isReadOnlyUse` for those parent types. Add the three shapes as tests and as `kept-default` and module-const operator variants. No operator on the branch writes through a pattern, so the 0 failing does not cover this.

### F2, medium, introduced: host `ref={default}` lets React write the kept default

- `baseline.ts:1282` (`isReadOnlyUse`, `JSXExpressionContainer` counts as a read), reached from `isEscapingUse`'s default case. The family-1 rule never applied to a value that is fresh in plain.
- Scenario (`C`): `export function P({ text, box = {} }) { return <div ref={box}>{text}{String(box.current !== undefined)}</div>; }`. React sets `box.current` at commit. Plain `afalse | afalse | bfalse`, branch `afalse | atrue | btrue`. Here the write is React's, not a child's, so the props ruling does not cover it.
- Fix: a `ref` attribute (and `ref` on any element) is an escape for a kept default. One test.

### F3, medium, introduced (wider reach of the import trust): `useRef(default)` and writes through the ref

- `baseline.ts:625`: an imported callee is never an escape. Per the coordinator, the import trust itself is not counted. What is new is where it now applies: before this branch it covered module bindings, which are one object for the module's life. Rule D applies it to a value that plain makes new on every render, so any import that keeps its argument now changes behaviour. React's own `useRef` is one such import, and writing `ref.current`'s contents in an effect is in contract.
- Scenario (`D2`): `function useBox(box = {}) { const r = useRef(box); useLayoutEffect(() => { r.current.n = (r.current.n || 0) + 1; }); return box.n; }`. Plain `aundefined | aundefined | bundefined`, base the same, branch `aundefined | a1 | b2`.
- The general case (`F`): an imported writer `bumpN(box)` in render gives plain `a1 | a1 | b1`, branch `a1 | a2 | b3`. On a module const the same shape already differs on base (`F2`: plain `a1 | a2 | b3`, base and branch `a1 | a1 | b3`), so that part is pre-existing, as the coordinator noted.
- Fix direction: for a kept default, treat an argument to `useRef`, `useState`, `useReducer` (initial values the hook stores) and to any import as an escape, at least until a ruling says otherwise. On `toaster_store` the default reaches only `mergeToasts`, a same-module function, so I expect no gate change. Re-run the gate to confirm.

### F4, low, pre-existing: `READ_METHODS` callbacks get the receiver as their third argument

- `baseline.ts` `isEscapingUse`, method-call branch (`READ_METHODS.has(name)`).
- Scenario (`E2`): `const L = [0]`, with `L.forEach((v, i, a) => { if (i === 0) a.push(1); })` in render and `Show` rendering `L.length`. Plain `a2 | a3 | b4`, base and branch `a2 | a2 | b4`. Pre-existing, unchanged by this branch. The same shape on a kept default (`E`) was not kept on the branch, so no difference there. Worth a follow-up.

### F5, low, introduced: evidence for `kept-default/hook-return` is now self-allowed

- `benchmarks/compare/mutate/operators/kept-default.ts:100` sets `hookMutation: true` on `hook-return`. `mutate-unsound-d.txt` was run before the flag existed (no `hook` column). Its 141 `hook-return` failures would now be reported as allowed, so the "671 fail with the check off" claim holds as 530 under the current runner. The ruling makes this correct: a caller changing a hook's return is out of contract. But `hook-return` now proves nothing about D, and the outcome should say so. The other two hook variants (`hook-helper` and `hook-unknown`, 282) still prove the in-hook cases.

## Checked and sound

- Hook-result flag (`benchmarks/compare/mutate/ast.ts` `getHookRoots`, `run.ts:317`): static and per mutant. It is set only by `callback-mutate`, `result-mutate/find` and `kept-default/hook-return`, and only for writes in the component's own render code to values bound from hook calls. A write inside the hook body is never flagged, and props takes precedence. On the branch run, 1 mutant is allowed and 0 old operators moved into it. It does not swallow `kept-default/hook-helper` or `hook-unknown`: neither variant sets the flag.
- In-hook writes are caught: an effect writing `box.n` (`H`), a same-module helper that spreads and writes its copy (`K`), and a later or inner default that reads the name (`I`, not kept).
- Emit: `x = void 0` keeps `fn.length` (`I`: `useBox.length` 0 on both) and non-simple parameters, so `arguments` is unmapped as before (`arguments.length` matches). A body `var box` redeclare works (`J`). An arrow with an expression body gets a block body (`G`). The fill runs right after the cache header, before any block.
- `isShallowBinding` refuses top-level member writes and `Object` writers, so "of primitives" is not judged from the initializer alone. RegExp literals are excluded (`isPrimitiveConstant`).
- `pnpm --filter forgetti test`: 30 files, 626 tests pass (608 plus 18 scratch probes, which only log). `pnpm --filter compare mutate` re-run: see the result line below.

## Mutate re-run

`pnpm --filter compare mutate` on the branch: 5098 mutants, 4738 live, 359 inert, 0 broken, 1 hung (plain, `toaster_store` `alias-prop-call/call#14`, as before), 0 failing, 114 memo, 16 props, 1 hook. Exit 0, 286.5 s. This matches the worker's `mutate-branch.txt`. The run is clean because no operator writes through a pattern or loop head (F1), a host `ref` (F2), or `useRef` (F3).

# Round 2: `4a9130e`

## Verdict

Approve with one change. F1 to F5 are fixed. One new shape fails, R2-F1 below: rule D is meant to distrust imports, but a kept array's callback still escapes the check when it is an import, a member or a bound function. The fix is a few lines and the outcome already records the gap. Everything else I tried passes.

Evidence: the 18 round-1 probes plus 15 new ones, rendered plain, base `7b7cc76` and branch `4a9130e` on the React harness. The scratch folder was deleted after.

## Round-1 findings, re-checked

| Probe | Shape | Base | Branch |
| --- | --- | --- | --- |
| `A2`, `L` | `for-of`/`for-in` member target on a kept default | SAME | SAME (was DIFF) |
| `B` | `({ n: S.n } = ...)` on a module const | SAME | SAME (was DIFF) |
| `C` | host `ref={box}` | SAME | SAME (was DIFF) |
| `D2` | `useRef(box)`, effect writes `r.current.n` | SAME | SAME (was DIFF) |
| `F` | kept default passed to an imported writer | SAME | SAME (was DIFF) |
| `E2` | `L.forEach((v, i, a) => a.push(1))` on a module array | DIFF | SAME (pre-existing hole fixed) |
| `F2` | module const passed to an imported writer | DIFF | DIFF (import trust, not counted) |
| `A`, `A3`, `D`, `E`, `G`, `G2`, `H`, `I`, `J`, `K` | as in round 1 | SAME | SAME |

## New shapes

| Probe | Shape | Base | Branch |
| --- | --- | --- | --- |
| `R1` | `delete S.n` in render | SAME | SAME |
| `R2` | `S.n++` in render | SAME | SAME |
| `R3` | `Object.keys(S).forEach((k) => { S[k] = S[k] + 1; })` in render | SAME | SAME |
| `R3b` | the same on a kept default `box = { n: 0 }` | SAME | SAME |
| `R4c` | class getter/setter writing `Box.v.n`, with `static v = S` | SAME | SAME |
| `R9` | `ref={box}` on a `forwardRef` child | SAME | SAME |
| `R10` | `ref` through a spread object `{...{ ref: box }}` | SAME | SAME |
| `R5` | kept `list = [0]`, `list.forEach(importedPushThird)` | SAME | DIFF |
| `R6` | kept list, `list.forEach(helpers.third)` (member callback) | SAME | DIFF |
| `R8` | kept list, `list.forEach(third.bind(null))` | SAME | DIFF |
| `R5b` | module array, `L.forEach(importedPushThird)` | DIFF | DIFF |
| `R7` | kept `box = {}`, `JSON.stringify(box, function (k, v) { this[''].n = ... })` | SAME | DIFF |
| `R7b` | the same on a module const | DIFF | DIFF |
| `R4` | `class Tick { x = (S.n = S.n + 1); }`, `new Tick()` in render | DIFF | DIFF |
| `R4b` | `class Tick { x = Object.assign(S, {...}); }` | DIFF | DIFF |

## Round-2 findings

### R2-F1, medium, introduced (recorded by the worker, not fixed): an unresolved callback hides the receiver from rule D

- `packages/forgetti/src/next/plan/baseline.ts:808` `passesReceiver`:
  - `:816` skips any argument that is not an identifier, such as a member or a call like `.bind`.
  - `:820` skips an import.
  - The doc comment above it says the opposite: "A callback the check cannot see counts as one that takes it."
- Scenarios, all on a kept `list = [0]` in a hook, rendering `list.length`. Plain gives `a2 | a2 | b2`, the branch gives `a2 | a3 | b4`:
  - `R5`: `list.forEach(pushThird)`, where `pushThird` is an import.
  - `R6`: `list.forEach(helpers.third)`, a member of a module object.
  - `R8`: `list.forEach(third.bind(null))`.
- Base is SAME in all three because base keeps no default. `fresh` mode (`EscapeMode`) exists so that imports are not trusted with a kept default, and this path still trusts them. On module arrays (`R5b`) the hole was there before the branch.
- Fix: an argument that is neither an inline function nor a resolved same-module function counts as taking the receiver, at least under `mode.fresh`. Then recheck the gate: if `toaster_store` passes an unresolved callback to a reading method of a kept value, units may move.

### R2-F2, low, introduced reach: `JSON.stringify` replacer reaches the value through `this`

- `baseline.ts:596` `isPureGlobalCall`: `JSON.stringify` is in `PURE_MEMBERS`, and a non-arrow replacer runs with `this` set to the object that holds the value. `R7` (kept default): plain `a1 | a1 | b1`, branch `a1 | a2 | b3`. The module-const form (`R7b`) fails on base too. Exotic. One line fixes it: treat `JSON.stringify` with a second argument that is a non-arrow function, or an unresolved one, as escaping.

### R2-F3, low, pre-existing (not caused by this branch): a class instance field initializer counts as code that runs at load

- `baseline.ts:569` `isInFunction` only climbs through `FUNCTION_TYPES`. A `PropertyDefinition` value that is not static runs on every `new C()`, but is treated as a top-level write. `R4` and `R4b`: plain `a1 | a2 | b3`, base and branch `a1 | a1 | b3`. Unchanged by the branch, because `isShallowBinding` already refuses any member write target, so it is not made worse. Follow-up for a later node: count an instance `PropertyDefinition` and a class `StaticBlock` inside a function as function code.

## Checks on `4a9130e`

- `pnpm --filter forgetti test`: 29 files, 649 tests pass. That is 616 of the repo's plus 33 scratch probes, which only log.
- `pnpm typecheck`, run after the scratch folder was removed, to cover the last type-only edit in `isMemberRead`: pass.
- `pnpm --filter compare mutate`: 5634 mutants, 5268 live, 365 inert, 0 broken, 1 hung (plain, `toaster_store` `alias-prop-call/call#14`, as before), 0 failing, 120 memo, 16 props, 1 hook. Exit 0, 526.8 s. This matches the worker's `mutate-branch.txt`.
- Not re-run: the gate (the worker reports it unchanged), lint and format.
