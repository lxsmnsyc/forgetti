# Reviewer expectations: fix-mutant-soundness

Written before seeing the change. Sources: the brief, `nodes/mutation-check/outcome.md`, and the base planner (`plan/baseline.ts`, `plan/loops.ts`, the `getBindingDeps` and purity checks in `plan/groups.ts`).

## Where the holes are on the base

- A: `loops.ts` `attachMap` adds a `keep` block for every `.map` site that has a useful iteration node. Nothing checks how the result is used afterwards. `const r = xs.map(f); r.k = ...` writes into the array that `keep` handed back from the previous render.
- C: `isPureSyntax` and the purity scan in `groups.ts` accept any call with a fixed callee name that is not a hook or a mutator. `walkEager` skips function bodies that are not call arguments, so the body of `o.read()` (an object method) is never looked at. The object itself passes as an input (a frozen group with no inputs, or a stable outer), so the element is cached forever.
- D, impure child: `isStableOuter` -> `readsChangingState` follows same-module functions only through `findFunctionNode`, which returns nothing for `const X = forwardRef(fn)` or `memo(fn)`. So a plain parent that renders a `forwardRef` child that reads a global is treated as pure, and the parent's element is cached. In `discussions_table`, `<TablePagination {...pagination}>` is cached, and `PaginationContent`/`PaginationItem` go stale.
- D, closure from props: a closure passed as a prop is deferred, so its body is never read. The element `<Child f={() => g}/>` can be cached, and the child calls `f()` in render.
- D, identity writes: `isStableOuter` looks only at `reference.write` on the binding itself. `X.p = v` inside X's render (or inside an `if` in it) is a member write, not a binding write, so `X.p` stays a "stable" read.

## What a correct general fix looks like

### A

- A `.map` result gets a `keep` block only when every use of the result only reads it. Reuse `isResultReadOnly` / `isAssignedReadOnly` (or one shared helper) on the binding the call is stored in, and follow aliases (`const s = r`).
- A result used directly is checked too: `xs.map(f).sort()`, `xs.map(f).reverse()`, `Object.assign(xs.map(f), ...)`, a map result passed to a same-module function that writes to it.
- The same rule covers any cached call result, not only `keep`: `filter`, `slice`, `concat`, `Object.keys`, `Array.from`, and a same-module helper that returns a new array. If the ordinary block path already marks a mutated binding unsafe through ownership, the fix must say so and show a test for it rather than assume it.
- Passing the result as a prop to a child is not a write (a child changing its props is out of contract, cause E).

### C

- A call is pure only when its callee is known not to read changing state. For a callee that resolves to a same-module or local function or object method (`o.read()`, `const f = () => g; f()`, `helpers.fmt(x)` with `helpers` a module object literal), the planner follows the function body with the same transitive check used for D (globals that are not in `STABLE_GLOBALS`, `now`/`random`/`current`, assigned bindings, other same-module functions).
- The check applies wherever a call may be cached: the `.map` callback (iteration node), ordinary root blocks, loop bodies, and `filter`/`reduce`/`forEach`/`find` callbacks. The mutant is in `.map`, but the hole is in the call purity check, so a fix scoped to iteration nodes is incomplete.
- Calls on values the planner cannot resolve (props, parameters, imports) keep today's contract. That keeps `s.toUpperCase()`, `n.toFixed()`, `date.getTime()` cacheable.

### D

- One place in `baseline.ts` decides whether a same-module component is pure to render. It is used for a tag binding (`<X/>`), and it:
  - unwraps `forwardRef(fn)` and plain functions alike, and follows `const Y = X` aliases;
  - is transitive: X's render body, the same-module functions it calls, and the same-module components it renders as tags, including tags behind `forwardRef`;
  - looks only at code that runs during render, but counts a closure defined in the body that the body calls (`const f = () => g; f()`), and helpers declared outside;
  - counts `globalThis`/free globals not in `STABLE_GLOBALS`, `Date.now()`, `Math.random()`, `ref.current` in render, and a call of a function the component received through props.
- `memo(fn)` stays exempt, but only for the `memo` tag itself. The exemption does not extend to the inner function when it is also rendered directly, nor to a plain component that renders a `memo` child next to an impure plain child.
- Identity writes, kept in one helper so `family-1` can extend it: an unconditional member write at module top level (`X.displayName = 'X'`) keeps the binding stable. A member write inside any function body (render, `if` in render, handler, ref callback, effect) makes `X.p` reads unstable. That includes `X[k] = v`, `X.p++`, `delete X.p`, `Object.assign(X, ...)`, `Object.defineProperty(X, ...)`, and a write through an alias.
- Closure from props, either rule is acceptable if stated: (a) a same-module child that calls a prop during render is impure, or (b) the element may be cached only when every closure it passes reads no changing state. (b) costs less.

## How a fix could pass the mutants and stay unsound nearby

- Special-casing names: matching `__mutG`, `globalThis`, `Pagination*`, `displayName` only, `read`, or the `heldout` file shapes. I will grep the diff for these names.
- A: only `keep` blocks or only `.map`. A `filter`/`slice`/`concat` result, or `xs.map(f).sort()`, still cached and then written. Only member assignment checked, not `push`/`sort`/`Object.assign` or a write through an alias or a same-module helper.
- C: only inside `.map` callbacks, not in root blocks or `for` bodies. Only object-literal methods, not `const f = () => g` called in render, or a module helper that calls another helper that reads the global (one level instead of transitive).
- D: only direct children, not grandchildren. Only `forwardRef`, not plain `function X` / arrow children of a `forwardRef`, or the reverse. Only the tag of the element itself, not a child reached through `{...spread}` props or a conditional `{c && <X/>}`. Only `Date.now` and globals, not `ref.current` in render. A `displayName` rule that only looks at the `if` form or only at `X.displayName`.
- Memo exemption too wide: exempting any tag whose name or binding mentions `memo`, any `CallExpression` initializer, a local function named `memo`, `memo(fn, compare)`, or a plain parent because one of its children is `memo`.

## How a fix could over-refuse and cost work

- Using `walkNodes` (not render-only code) for the child check, so `ref.current`, `window`, `document` or `console` inside effects and event handlers mark the child impure. Most corpus components have handlers, so that would drop most element caches.
- Treating every same-module tag as impure, or every component that uses hooks.
- Dropping every `keep` block, or every cached call result, instead of only those written later.
- Treating every member call as impure (`s.trim()`, `n.toFixed()`), or every call on an object.
- Treating any `X.p` write, top-level ones included, as unstable. That would undo the `displayName` wrappers that `family-1` is meant to relax.

Work and gzip before and after should rise only in files where the old output was unsound: `cart_summary`, `modal_effects`, `list_filters`, `discussions_table`, and files with the same shapes. I will look for a rise in other files and ask why.

## What I will reproduce

1. On the batch head, without the change: the per-cause unit tests fail. On the branch they pass.
2. `pnpm --filter forgetti test`, typecheck, lint (build first in a fresh worktree), format check.
3. `pnpm --filter compare mutate` exits 0 with no new allowed or hung entries hiding failures. Compare the allowed counts (56 memo, 22 props) with the base and explain any change.
4. The corpus comparison: 0 differences on base, tuning, heldout and heldout2, React and Preact.
5. `gate --set base --set tuning --set heldout --set heldout2` before and after. Check the per-file deltas against the worker's list.
6. Nearby shapes, in a scratch folder inside the worktree, compiled with next and compared with plain through the harness or by reading the output:
   - A: `filter`, `slice`, `concat` results written after the call; `xs.map(f).sort()`; `push` into a map result; a write through an alias and through a same-module helper.
   - C: a module helper called in a root block (no `.map`); a local arrow called in render; two-level helpers.
   - D: a grandchild impure through a pure plain child; a plain child of a `forwardRef`; `ref.current` read in render versus only in an effect (the latter must stay cached); a conditional and a spread child; `delete X.p` and `Object.assign(X, ...)` in render; a top-level `X.displayName` (must stay cached); a closure prop that is pure (should stay cached under rule (b)).
   - Memo: `memo(fn)` exempt; the inner `fn` rendered directly is not; `memo(fn, compare)` is not.
7. Read the diff for name-based special cases and for one shared D rule.

I will not open `benchmarks/corpus/heldout3/` or run any compiler on it.
