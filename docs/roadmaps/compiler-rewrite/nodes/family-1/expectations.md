# Expectations: family-1 review (written before seeing the branch)

Read before writing: the brief, `debate-2/debate.md`, the `census` and `fix-mutant-soundness` outcomes, and `packages/forgetti/src/next/plan/` at the batch head (`baseline.ts`, `groups.ts`). I did not read the census variants or `census.md`.

## Base facts that shape the review

- `isComponentWrapper` (baseline.ts) refuses a `memo`/`forwardRef` binding on any `MemberExpression` parent, so a read like `View.Item` or `View.displayName` refuses it too, not only writes.
- `isChangingBinding` already treats every top-level member write as stable, conditional or not, and every member write inside a function body (also `Object.assign`, `defineProperty`, `defineProperties`, `setPrototypeOf` on the global `Object`) as changing. It follows only the binding's own references. Aliases are not followed.
- `getWrapperName` requires exactly one argument, so `memo(fn, compare)` is not a wrapper. `forwardRef(fn)` must pass `readsChangingState(..., isRender=true)`.
- In `readsChangingState`, a same-module tag with no function node is exempt when `isImportCallResult` is true. So `<View.Item />` with `View = memo(...)` and `View.Item = Impure` at the top level may already be trusted on base. I will test this on base and on the branch.
- `Date` is not in `STABLE_GLOBALS`, so any global `Date` reference fails `isGlobalStable` and `readsChangingState`. `IMPURE_MEMBERS` catches `.now`. `FRESH_LITERALS` includes `NewExpression`.

## Rule A: wrapper identity

What a correct general rule looks like:

- It is one change in one place: `isComponentWrapper` stops refusing on member access and uses `isChangingBinding` (plus an unconditional or top-level check). It does not add a second identity rule beside `isChangingBinding`.
- It works for any member name (`displayName`, `defaultProps`, `propTypes`, `Item`, any made-up name), any right-hand side, `memo` and `forwardRef`, named, aliased (`memo as m`), `React.memo` from a default or namespace import, React and Preact (`preact/compat`).
- Member reads (`View.displayName` in render) do not refuse the binding.
- `forwardRef` bodies still go through `readsChangingState` with `isRender`. `memo` stays exempt, and `memo(fn, compare)` stays refused.

How it could be unsound (each one I will try as a runtime test against plain, React and Preact):

1. A member write in a function body: in render, in an event handler, in `useEffect`, in a module function called from render. `View.defaultProps = { label: g }` changes what `createElement` reads, so a cached `<View />` keeps old props. Expected: refused.
2. A nested member write: `View.defaultProps.label = x` in a handler. Expected: refused (`isMemberWriteTarget` climbs the member chain; I check the branch keeps that).
3. `Object.assign(View, { defaultProps: ... })` and `Object.defineProperty(View, ...)` inside a function. Expected: refused. At the top level: allowed.
4. Writes through an alias: `const V = View; function f() { V.defaultProps = ... }`, or `View` passed to a same-module function that writes its argument (`function tag(c) { c.defaultProps = ... }` called in render or a handler). Base did not track aliases either, but base refused member access on `View` directly, so it never relied on this. If the branch now relies on `isChangingBinding`, this becomes a live hole. I will test both.
5. A conditional top-level write (`if (cond) View.displayName = 'x'`). Sound, since it runs once at load. The brief says "unconditional". Either is fine, but the code and the brief must agree, and a write inside a top-level arrow or IIFE must count as a function body.
6. Member sub-components added to the wrapper: `View.Item = Impure` or `Object.assign(View, { Item: Impure })` at the top level, where `Impure` reads a changing global, and the parent renders `<View.Item />`. A cached element skips `Impure`. Expected: not cached.
7. A `forwardRef` whose body reads `Date.now()`, a changing global or `ref.current` from a module binding, with a `displayName` write beside it. Expected: still refused. The relaxation must not skip the purity walk.
8. A wrapper with an impure body used as a tag in a same-module child: `memo` is exempt by the debate, `forwardRef` is not.

## Rule B: nested fresh literal blocks

What a correct general rule looks like:

- Any `ObjectExpression`, `ArrayExpression`, arrow or function expression at any depth inside an element attribute, an element child, or a cached call's argument gets a block keyed on all the inputs it reads, closures' captured bindings included. The element then compares the block's output.
- Inputs go through the same checks as any other block (`isPlainInput`, `ctx.unsafe`, `isSettledLocal`, `isHiddenState`). No new input check.
- It does not depend on the attribute name, the member name inside the literal, the nesting shape, or a fixed depth.

How it could be unsound:

1. Contents depend on a changing input: a prop, state, a module `let`, a changing global, `ref.current`. The block must key on each, or refuse.
2. Contents read a mutable local: `const o = {}; o.a = x; <C v={[o]} />`, or a local assigned after the literal, or in a loop. The block must not key on an identity that hides a changed member.
3. Function members called in the child's render (`columns = [{ Cell: () => <b>{g}</b> }]`, where `g` is a changing global, module state or `ref.current`). The function body must pass `readsChangingState` with `isRender`, because the child calls or renders it.
4. Component identity: a `Cell` function that is a stable type keeps its state where plain remounts it every render. A `Cell` with `useState` seeded from a changing value, or a mount effect counter, shows a difference. I will test this. If it shows a difference, the rule needs a decision recorded in the outcome, not silence.
5. Hoisting past a guard: `x && <C o={{ v: x.y }} />`, `cond ? <C o={[a]} /> : null`, a literal inside `.map` that reads the callback parameter. The block must not run where the original would not, and must not read loop parameters outside the iteration cache.
6. Parent mutation, in contract. A literal passed to a call that changes it: `Object.assign({}, props.obj)`, `merge({}, a)`, a same-module `function fill(o) { o.n = (o.n ?? 0) + 1; return o; }`. If the inner `{}` gets its own block and the call runs again, the old object keeps old keys (plain `{b:2}`, broken `{a:1,b:2}`). Expected: a literal that is the first argument of an `OBJECT_WRITERS` call, or handed to any call not known to only read it, gets no own block.
7. Child mutation, out of contract. A child that writes into a literal prop. This is a props mutation, and the mutation check already reports it as "allowed (props mutation)". I will check the count of allowed props mutations did not grow beyond what the new blocks explain, and that none of them is a parent-side mutation relabelled.
8. Inline callback refs (`ref={(el) => ...}`) and handlers. Stabilizing them changes when React calls the ref. I will check whether any corpus or mutant case reads this, and note it.
9. Spread in a literal (`{ ...props }`, `[...list]`) reads every member. Keyed on `props` as a whole only if `props` is read only (`findPropsId`).

## Rule C: `new Date(arg)`

What a correct general rule looks like:

- Only `new Date(a, ...)` with at least one non-spread argument, where `Date` resolves to the global (no binding in `ctx.scope`), is clock-free. The arguments are checked like any other expression. `Date` stays out of `STABLE_GLOBALS`, so `Date.now()`, `Date()`, `new Date()` and every other `Date` read stay refused.

How it could be unsound:

1. `new Date()` with no argument. Expected: refused.
2. `new Date(...args)`, where `args` may be empty. Expected: refused.
3. `Date(x)` without `new`, which ignores its argument and returns the current time as a string. Expected: refused.
4. `new Date(Date.now())`, `new Date(Date.now() - ms)`, or `Date.now()` in the same expression as `new Date(x)`. Expected: refused.
5. A shadowed `Date`: `import { Date } from './x'`, `const Date = ...`, a parameter named `Date`. These are bindings, not the global. Expected: handled by the binding rules, not by rule C.
6. A subclass: `class Now extends Date { constructor() { super(); } }`, then `new Now(x)`. Expected: refused, since the `Date` reference in `extends` is not in the `new Date(arg)` position.
7. `globalThis.Date`, `window.Date`: already refused as changing globals. Must stay so.
8. A cached `Date` changed later by the parent: `const d = new Date(props.ts); d.setDate(d.getDate() + 1);`. Plain advances once per render, a reused object advances again. Expected: the ownership pass treats `set*` methods on a `Date` as mutation, or the value gets no block. `MUTATORS` has no `setDate`, so I will test this one on base and branch.

## Overfitting the census stand-ins

Signs I will look for in the diff:

- String matches on `displayName`, `defaultProps`, `columns`, `Cell`, `header`, `accessor`, `toast`, `createdAt`, or file names `discussions_table`, `form_check`, `toast_stack`.
- Rule A that only accepts a string literal right-hand side, only `memo`, or only `X.displayName = '...'` as the next statement after the declaration.
- Rule B that only fires on arrays of objects, on depth 2, on an attribute that receives `.map` output, or on literals with method members.
- Rule C that only fires on `new Date(<member expression>)`.
- Tests that copy the corpus files instead of minimal shapes, or tests that only assert compile output and never runtime output against plain.
- A share that matches the census stand-ins exactly while the code is narrower than the stand-ins' rules. The orchestrator notes say a real rule that caches less saves less, so an exact match is a reason to check, not a proof.

## What I will reproduce

1. Base vs branch: `pnpm --filter forgetti test` and `pnpm --filter compare mutate` on both. Mutate must be 0 failing, and the new operators must produce live mutants (not only inert ones) on React and Preact.
2. `pnpm --filter compare gate --set base --set tuning --set heldout --set heldout2` on base and branch. Check: 0 differences on both targets; React lost units closed at least 51 of 102 (per file: `discussions_table`, `form_check`, `toast_stack`); Preact gain; no file above 1.15 times React Compiler gzip; no file got worse in work.
3. Probes for every hazard above, as runtime tests against plain (React and Preact), in a scratch folder inside the worktree, deleted after. Each probe runs on base and branch, so I can tell a new hole from an old one.
4. Rename probes for overfitting: the census shapes with other member names (`displayName` to `tag`, `Cell` to `Render`, `columns` to `fields`), `forwardRef` instead of `memo`, depth 3 literals, Preact imports. The branch must cache these the same way.
5. A grep of the diff for the names in the overfitting list.
6. `pnpm lint` (through `rtk proxy`), `pnpm typecheck`, `pnpm format:check`.

I will not open `benchmarks/corpus/heldout3/` and will not read React Compiler source.
