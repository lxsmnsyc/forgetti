# Expectations: family-2 (reviewer, written before seeing the branch)

Sources read: `nodes/family-2/brief.md`, `debate-2/debate.md` (Overruled), `nodes/family-1/outcome.md`, `packages/forgetti/src/next/plan/baseline.ts` at `7b7cc76` (and `ownership/methods.ts` for `PURE_MEMBERS` and `READ_METHODS`).

Contract in force: a child or call that changes a value reached through props is out of contract. An inline component may stay mounted. New ruling: a caller that changes a value returned from a hook is out of contract. Nothing else is. A change made inside the hook or component itself, in render, in a handler, in an effect or through an unknown callee, stays in contract and must not differ from plain.

## 1. What a sound rule D looks like

### Which defaults qualify

- The default is a fresh literal: `{}`, `[]`, or an object or array literal whose leaves are primitive literals (string, number, boolean, `null`, a template literal with no expressions). Exclude RegExp literals: `/x/g` is a `Literal` node in ESTree but an object with a mutable `lastIndex` (`test` and `exec` change it). `PLAIN_INITIALIZERS` already lets `Literal` through, so a regex default has to be refused by name.
- Function literals (`onChange = () => {}`) only if the worker states it as part of the rule and keys every captured binding. I expect them left out.
- No getters, setters, methods, computed keys, spreads or `__proto__:` keys in the literal. Any of these runs code or reaches other objects.
- A literal that reads another binding (`b = { a }`, `b = [a]`, `opts = { size: DEFAULT_SIZE }`) either keys on that binding too or is refused. Saying "keyed on the parameter only" is right only for literals with constant contents.
- Calls inside the default (`opts = { id: makeId() }`) are refused. Caching would skip a call that plain runs on every render.
- Only units that get a cache: components (capital name, including `memo`/`forwardRef` render functions) and hooks (`HOOK_NAME`). A plain `createStore(opts = {})` gets nothing.

### When it is allowed

All of these must hold, checked on every reference of the parameter binding, closures included:

- No write to the binding (`opts = ...`, `opts ??= ...`, `opts ||= ...`).
- No member write anywhere in the unit, in render or in a nested function: `opts.a = 1`, `opts.a++`, `delete opts.a`, `opts[k] = v`, `opts.list.push(v)` (nested literal), `opts.sort()`, `Object.assign(opts, ...)`, `Object.assign(opts.nested, ...)`, `Object.defineProperty(opts, ...)`, destructuring targets (`({ x: opts.a } = y)`), `for (opts.a of xs)`.
- No escape: no alias (`const o = opts`), no store into a literal or array, no argument to an unknown callee, no method call outside `READ_METHODS`.
- The brief says "the same read-only check as call results" (`isResultReadOnly` / `isReadOnlyUse`). As written, that check already refuses returns, spreads, aliases and every call except `Object.keys`. If the worker uses it unchanged, D is narrow and sound except for the `ref` hole below. If they widen it, every widened case needs a test of its own (sections 3 and 4).

### Imports are not trusted for D

`isEscapingArgument` returns "not escaping" for every imported callee ("imports are assumed pure"). For a default parameter that is wrong: `merge(opts, x)`, `defaults(opts, x)`, `produce`-like helpers and `Object.assign` wrappers from a utils module all change their first argument. The brief's mutant "passed to an unknown call" has to include an imported callee, not only a same-module function or a global. If the worker reuses `isEscapingUse` as it is, I expect the import variant to fail, or the operator to have no import variant. Either one is a finding.

React hooks given the parameter (`useEffect(fn, [opts])`, `useMemo(() => f(opts), [opts])`, `useState(opts)`, `useRef(opts)`) need explicit handling. The dependency array is a store into a literal (an escape under the family-1 rule), but React only compares its items. The worker may allow import-hook dependency arrays by name. `useRef(opts)` followed by `ref.current.a = 1` is an alias write that the check must see.

### JSX `ref` hole

`isReadOnlyUse` treats any `JSXExpressionContainer` as a read. `<input ref={opts} />` with `opts = {}` makes React (and Preact) write `opts.current` at commit. Cached: the next render reads the old node through `opts.current`. Plain: a fresh `{}` with no `current`. A `ref` attribute on a host element, and on a `forwardRef` child, must count as a write, or D must refuse it. A prop given to a child component is out of contract (props ruling). A host `ref` is not, because React does the write and no user code changes props.

### Cache shape

- One block per qualifying parameter, keyed on the raw incoming value: `$[i] !== _p` gives `$[i+1] = _p === undefined ? {…} : _p`. The default applies to `undefined` only, so `null` and `0` pass through and the explicit `undefined` case matches the absent case.
- Switching undefined, then a value, then undefined gives a new literal on the third call. That is correct, since plain gives a new one every time.
- Each call site of a hook keeps its own cache, as before.

## 2. Emit: rewriting `x = {}` for every parameter shape

Each case below should have a compile-output test, a runtime test against plain, or a stated refusal.

- Plain identifier `function useX(opts = {})`. Rewrite to a renamed parameter and a body `const opts = ...` placed after the cache call. Keep `fn.length`: a default stops the count, so `function f(a, b = {})` has length 1. A rewrite to `function f(a, _b)` makes it 2. Write `_b = undefined` or keep a trailing default to preserve it, or state that `length` is not kept. Low risk, but it is observable.
- Destructured prop defaults `function C({ style = {}, ...rest })`. Rewrite to `{ style: _style, ...rest }` so that `rest` still leaves out `style`. Key on `props.style` as received. The renamed key must keep a computed key's expression (`{ [k]: v = {} }`) evaluated once, in the same order.
- Nested defaults `function C({ a: { b } = {} })` and `({ items = [] } = {})`. A default that is destructured at once never shows its identity, so it should be left alone. Rewriting it only costs size. Only a default bound straight to a name qualifies. A nested `{ a: { list = [] } = {} }` binds `list` to a fresh array and does qualify; the rewrite must not change how the outer pattern behaves when `a` is absent.
- Array patterns `function useX([first = {}] = [])`. Same rules.
- Defaults that read earlier parameters (`function useX(a, b = { a })`). Key on `a` too, or refuse.
- Later defaults that read the rewritten parameter (`function useX(opts = {}, size = opts.size)` or `ref = [opts]`). If `opts` moves into the body and `size` stays in the parameter list, `size` reads `undefined` or the raw argument. Fix: move every later default into the body in source order, or refuse. I expect a test for this.
- Earlier defaults that read the parameter (`a = opts, opts = {}`). Plain throws a TDZ error. Once `opts` is a body `const`, the parameter scope cannot see it, so `a = opts` resolves to an outer `opts` or a global. Refuse.
- Closures in other defaults (`cb = () => opts`). They capture the parameter-scope binding, which a body `const` does not replace. Refuse.
- A body that redeclares the name (`var opts`, `function opts() {}`). With non-simple parameters the body `var` is a separate binding initialised from the parameter. A body `const opts` next to `var opts` is a SyntaxError. Refuse or handle.
- `arguments`. In sloppy code, a parameter list with no defaults maps `arguments[i]` to the parameter. Removing the last default makes the list simple and turns the mapping on. ES modules are strict, so this is harmless only if every compiled input is a module. Any `arguments` read in the unit should refuse D, or the worker should state why the output is strict. `arguments[0]` is the raw argument in both versions, so a read is otherwise fine.
- A body `"use strict"` directive cannot appear next to non-simple parameters. It is irrelevant to the input, but the emit must never add one while a default stays.
- Hooks vs components. For components, a top-level `props = {}` default never fires under React or Preact (both always pass props), so D only matters there for destructured prop defaults. For hooks the caller controls absence. Both need tests.
- Preact. Same output through the Preact preset and cache runtime. `defaultProps` is applied before the call in Preact and in React's class path, so the key sees the filled value. Mutants must run on both targets, as the brief says.
- Names. The new parameter name goes through `createLocal` and must not shadow a name a default reads.

## 3. How D can be unsound

1. Mutation in render or a handler not seen: a closure write (`onClick={() => { opts.n++ }}`), an effect write, a nested member (`opts.list.push`), `Object.assign`, `Object.defineProperty`, or a destructuring target. Cached, the change lasts across renders. Plain resets it.
2. An escape to a callee that writes: an import (section 1), a same-module helper taking it as a rest or pattern parameter (`isEscapingArgument` refuses those, keep that), a `READ_METHODS` callback that gets the array as its third argument (`opts.forEach((v, i, arr) => arr.push(v))`, `map`, `reduce`, `filter`). The last one is a hole in the shared check today, for module consts too. The callback's third parameter is the receiver.
3. Through a ref: `useRef(opts).current.a = 1`, or a host `ref={opts}`.
4. Through a return in a hook. By the new ruling the caller may not change it. But a hook that returns `opts` and also changes it itself (in an effect, or through a returned method such as `return { opts, reset() { opts.a = 0 } }`) is a change by the hook, so it is in contract. A rule that sees "returned" and stops looking is unsound.
5. A key that leaves out an input (section 1, defaults that read other bindings).
6. Emit order or scope bugs (section 2).
7. A default that gets cached when the argument is present, for example a key on `opts` after the default is applied instead of on the raw argument. Then a caller passing a new object each render would get the first one back.

## 4. Widening the shared escape check for module consts

`isEscapingUse` and `isChangingBinding` are shared by render purity, `isStableOuter` and family-1 rule A. Note that `isStableOuter` today returns false for an `ObjectExpression` or `ArrayExpression` initializer (`PLAIN_INITIALIZERS`), but `readsChangingState` already treats a non-changing module object as pure. So any widening also changes which components count as pure. Holes I will check:

- "Of primitives" decided from the initializer alone. A top-level `X.list = [];` or `Object.assign(X, { list: [] })` (both allowed at load) puts an object inside. Spreading `{ ...X }` then copies a shared reference, and `copy.list.push(v)` changes `X`. Top-level `Object.defineProperty(X, 'a', { get: () => Date.now() })` turns a member read into a clock read. The primitive check must cover every top-level member write and every `Object` writer, not only the literal.
- A later member write in a function: `X.a = 2`, `X[k] = v`, `delete X.a`, `X.a++`. Today `isMemberWriteTarget` runs before `isEscapingUse` in `isChangingBinding`, so these are caught. A widening must not move the spread or member-read case ahead of it, or skip it for literals.
- `Object.assign` shapes: `Object.assign(X, v)` in a function is caught. `Object.assign(X as T, v)`, `Object.assign(X!, v)`, `Object.assign(c ? X : Y, v)` and `Object.assign((0, X), v)` are caught today only because their default branch ends in "not read-only, so escaping". If spread or member-read is allowed through a general "read-only" widening (for example by adding `SpreadElement` or `Property` to `isReadOnlyUse`), check that these wrappers still land on escaping. `Object.assign({}, X)` with `X` second is fine for `X`. `Reflect.set(X, ...)`, `Reflect.defineProperty` and `Array.prototype.push.call(X, v)` are escapes today (not in `PURE_MEMBERS`) and must stay so.
- A mutating import: `import merge from 'lodash/merge'; function reset() { merge(X, patch); }`. `isEscapingArgument` trusts imports, so `X` stays "not changing" and a component that renders `X.a` is cached on stale contents. This hole exists today for module objects read in render. A widening that makes more module literals stable inputs makes it reachable from more blocks. I expect either a fix (a module literal passed to any import escapes) or an explicit statement that it stays open, plus an operator that shows which.
- An exported literal: other modules may write it. Family-1 trusts exports. A wider rule makes exported config objects stable inputs. Accept it only if stated.
- `READ_METHODS` callbacks with a third argument (section 3.2) and `X.reduce(fn, X)` (the value as an argument is a separate use, so it is caught).
- Inherited members: `X.constructor`, `X.__proto__`. A member read only counts as non-escaping when the read value is itself only read (`isReadOnlyUse(parent)`). Calling a member `X.toString()` stays limited to `READ_METHODS` because `hasOwnMethods` is true for object literals.
- Arrays of primitives: `X.sort()`, `X.reverse()`, `X.fill()`, `X.length = 0` are member writes, caught. `[...X]` and `f(...X)` copy primitives and are fine. `X.forEach((v, i, a) => a.pop())` is not caught (above).
- Rule A interplay: `isComponentWrapper` uses `isReadOnlyUse` per member. A widened `isReadOnlyUse` that counts a spread as a read would let `{ ...View }` through for a wrapper. That is harmless for identity, but check that rule A still refuses `Object.assign(View, ...)` in a function.

I expect the worker to add each widened shape as a test that fails before the change where possible, and a mutation operator for module consts (member write in a handler, `Object.assign` in a handler, passed to an import that writes), on React and Preact. A widening with no new operator for module consts is a finding.

## 5. A hook-result allowance in the mutation check

The ruling allows one thing: a caller writing to a value that a hook returned. Ways an allowance can swallow real failures:

- Classifying by value instead of by site. If the oracle marks a difference allowed because the changed object is reachable from a hook's return, then rule D's own in-contract mutants are hidden whenever the hook returns its default parameter. These are "default changed in render, in a handler, passed to an unknown call", and the write happens inside the hook. The allowance must require the write to sit in the caller's code, outside the hook body and outside anything the hook passed it to.
- Refs and stores. `useRef()` returns an object whose `.current` is meant to be written. Custom hooks often return stores with mutating methods. An allowance on "a write to a hook result" must exclude `useRef` results and `.current`, and must not cover method calls on returned stores. Those are in contract, and the existing `identity-write` and ref operators must keep failing when broken. React's `useState` value is out of contract as state mutation, not under this ruling.
- Breadth. If the allowance is per unit or per file ("this unit calls a hook and something differed"), it hides unrelated failures in the same unit. It must be per difference, tied to the operator that makes the caller write.
- Old operators. Compare allowed counts against `mutate-branch.txt` from family-1 (96 memo, 16 props). Any old operator that moves from failing or 0 into "allowed (hook result)" needs an explanation for each entry. New allowances should come only from the new operators that make a caller write to a hook result.
- Proof it still catches. Expect at least one run with a deliberately unsound D (no read-only check, or imports trusted, or the cache keyed on the defaulted value), showing failing counts in the new operators with the allowance on. With no such run, the allowance is unproven.

## What I will run

- `pnpm --filter forgetti test`, `pnpm --filter compare mutate` (counts against family-1's `mutate-branch.txt`), typecheck, lint (`rtk proxy pnpm lint`), format.
- Scratch probes on the shapes above: a closure write, an import merge, a host `ref`, a later default reading the parameter, a body `var` redeclare, `arguments`, `length`, a destructured default with rest, a nested pattern default, and module consts with a top-level member set to an object followed by a spread write. Each is compiled and compared with plain on React and Preact.
- The gate on the dev sets for the 13 of 25 line and the 1.15 gzip line, never on `heldout3`.
