# Log: family-2

## Prediction (written before building)

- Census rule D: 25 React units, 25 Preact units, all in `heldout2/toaster_store` (74 to 49, React Compiler 45). Stop line: 13 React units.
- Baseline on the batch head `7b7cc76` (`gate-base.txt`): React 531, Preact 509, `toaster_store` 74 on both targets, 0 differences. Files above React Compiler: `callback_globals` 8 > 3, `toaster_store` 74 > 45.

## Finding before building: the census variant no longer saves anything on the batch head

- The census measured the `toaster_default` variant (`toastOptions = NO_OPTIONS`) at `8af5311`, before `family-1`. There, `useStore` got a block on `[state, toastOptions]` and `same/same` cost 0.
- On the batch head, the same variant compiles to the same code as the real file: `useStore` has no cache at all (`scratch` dumps, not committed).
- Cause: `family-1` review F2 (`isChangingBinding` with `isEscapingUse`). `mergeToasts` reads `defaultTimeouts[t.type]` and stores it in a new object. A member value that is not only read counts as an escape, so `defaultTimeouts` is "changing", `mergeToasts` reads changing state, and the block that calls it is refused. With `defaultTimeouts[t.type]` replaced by `4000` in a scratch copy of the variant, the block comes back.
- Second gap: rule D as briefed ("the same read-only and escape checks used for call results and bindings") also refuses `toastOptions` itself, because `mergeToasts` spreads its parameter (`...toastOptions`) and stores member reads (`toastOptions[t.type]?.duration`) in a new object. Both count as escapes today.
- So rule D with today's checks closes 0 units on the dev sets.

## Plan

One general precision in the shared escape check, which rule D needs for its own read-only check and which also covers `defaultTimeouts`:

- A "shallow" value: an object or array literal whose entries are all primitives (`{}`, `[]`, `{ a: 1, b: Infinity }`). A member read of a shallow value gives a primitive (or a prototype member shared with uncompiled code), so no member read and no spread (`{ ...x }`, `[...x]`, `f(...x)`) can hand out a part of it to be changed. Writes to the value itself (`x.a = v`, `x.push()`, `Object.assign(x)`), aliases, returns, stores of `x` itself and unknown calls stay escapes.
- `isChangingBinding` takes a `shallow` flag and passes it down through `isEscapingUse` and `isEscapingArgument`, so a same-module callee is checked for what it gets.
- A module `const` is shallow when its initializer is a shallow literal and no code writes any member of it (top level included).
- Rule D (`plan/defaults.ts`): a parameter name with a default (`x = {}`, or `{ x = [] }` inside a destructuring parameter) whose default is a constant literal (object and array literals of primitives and nested such literals, no names other than `undefined`, `NaN`, `Infinity`) gets a block with no inputs. It applies only when `isChangingBinding(ctx, x, ..., shallow)` is false and no other part of the parameter list reads `x`.
- Emit: the default in the parameter list becomes `void 0` (the function's `length` and parameter scope stay the same), and the unit's header gets `if (x === void 0) { <block>; x = $[k]; }`. Every later block reads `x` as before.
- Function defaults (`fn = () => {}`) are out of scope: moving a closure from the parameter scope to the body changes what its names resolve to. This is a scope choice made before building.
- Measure D alone (shallow off) and D with the shallow check, both before writing outcome.md.

## Results

- Gate after (`gate-branch.txt`): React 506, Preact 484, `toaster_store` 49 on both. 25 of 25 closed on each target. 0 differences. Only `toaster_store` changed, in work and in size (gzip 2991 to 3064).
- D alone was not run through the gate: the census variant, which stands for a perfect D, compiles on the head to the same code as the real file, so it closes 0.
- Unsound checks, run then reverted: read-only check off fails 3 tests and 671 `kept-default` mutants (`mutate-unsound-d.txt`). Member writes ignored in `isShallowBinding` fails 1 test.
- Full mutate: 1 failing mutant, `toaster_store` `callback-mutate/map#0`. A caller writes into toast objects that `useStore` now hands back from its cache. React Compiler fails it too. A minimal shape with no default fails on the branch as well, so the hazard class is older than this node. Left for a ruling, described in outcome.md.
- Ruling (user, 2026-11-24): a component that changes a hook's result is out of contract, as props mutation is. Built the `hookMutation` flag in the mutation check (`getHookRoots`, `isHookValue`, `isHookArray` in `mutate/ast.ts`), set by `callback-mutate`, `result-mutate/find` and `kept-default/hook-return`, reported as its own allowance. Copies the component makes (`map`, spreads) are not flagged.

## Review round 1

- Tests first: 8 runtime and compile tests for F1 to F4 in `default-params.test.ts`. 6 fail on `effbbfa`.
- F1: under `shallow`, member chains count as reads only through `isMemberRead`, a positive list of reading positions. Pattern targets and `for-in`/`for-of` heads escape.
- F2, F3: `EscapeMode.fresh` for kept defaults. A `ref` attribute value and any import argument escape.
- F4: `passesReceiver` makes a `READ_METHODS` receiver escape when the callback takes a third or rest parameter.
- Operators `host-ref`, `hook-pattern`, `hook-for-of`, `const-pattern`. The first `const-pattern` counted renders across the module and failed for a legal reason (renders skipped behind `memo` in earlier steps). It now writes the step clock and is read by a new child.

## Review round 2

- Tests first: member, `.bind` and imported array callbacks on a kept `list = [0]`, and a `JSON.stringify` replacer on a kept `box = {}`. All 4 fail on `4a9130e`.
- R2-F1: `passesReceiver` looks only at array callback methods and their first argument. An unresolved callback counts as taking the receiver, for every binding. Known pure globals do not.
- R2-F2: under `fresh`, a pure global call with a function argument besides the value escapes.
- R2-F3: recorded as a follow-up in outcome.md.
